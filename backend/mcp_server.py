# -*- coding: utf-8 -*-
"""面镜 FutureMirror MCP Server（零依赖 · stdio）。

把生产环境的两套核心能力以标准 MCP（Model Context Protocol）工具形式暴露，
可被 Claude Desktop、Cursor 等支持 MCP 的客户端直接连接复用：

  - futuremirror_kb_search    知识库混合检索（BM25 召回 + 五特征重排，与线上 /api/kb/search 同一实现）
  - futuremirror_score_session 五维评分（backend/app/scoring.py 生产引擎，规则确定可复现）

协议：JSON-RPC 2.0 over stdio，按行分隔（MCP stdio 传输约定）。
支持 initialize / notifications/initialized / ping / tools/list / tools/call。
零第三方依赖，仅用 Python 标准库。

配置示例（Claude Desktop / Cursor 的 mcpServers）：
  {
    "mcpServers": {
      "futuremirror": {
        "command": "python3",
        "args": ["/绝对路径/futuremirror/backend/mcp_server.py"]
      }
    }
  }

冒烟验证（stdio 会话实录）：
  echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' | python backend/mcp_server.py
"""
import json
import sys
from pathlib import Path

# 允许直接以脚本方式运行：把 backend/ 加入 import 路径
_ROOT = Path(__file__).resolve().parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from app import kbsearch, scoring  # noqa: E402

SERVER_NAME = "futuremirror"
SERVER_VERSION = "1.0.0-beta.1"
PROTOCOL_VERSION = "2024-11-05"

# ---------------------------------------------------------------- 工具定义

TOOLS = [
    {
        "name": "futuremirror_kb_search",
        "description": (
            "面镜 FutureMirror 面试知识库混合检索。输入自然语言面试问题，"
            "返回最相关的知识条目（含标题、来源、相关度评分与打分信号）。"
            "与线上演示的 /api/kb/search 使用同一套 BM25 召回 + 五特征重排实现。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "面试问题，如「MySQL 索引为什么用 B+ 树」"},
                "k": {"type": "integer", "description": "返回条数，1-8，默认 3"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "futuremirror_score_session",
        "description": (
            "面镜 FutureMirror 五维面试评分引擎（与线上演示同一生产实现，规则确定可复现）。"
            "输入多轮面试对话，返回内容深度/结构逻辑/语言表达/岗位匹配/抗压表现五个 0-100 维度分、"
            "总分与逐维评语。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "turns": {
                    "type": "array",
                    "description": "面试对话轮次数组",
                    "items": {
                        "type": "object",
                        "properties": {
                            "agent": {"type": "string", "description": "面试官标识，如 tech / general / pressure"},
                            "question": {"type": "string"},
                            "answer": {"type": "string"},
                            "mode": {"type": "string", "description": "tech / general / pressure"},
                        },
                        "required": ["question", "answer"],
                    },
                },
                "match_score": {"type": "integer", "description": "可选：简历匹配报告分（0-100），进入岗位匹配维度"},
            },
            "required": ["turns"],
        },
    },
]

# ---------------------------------------------------------------- 工具实现


def _tool_kb_search(args: dict) -> str:
    query = str(args.get("query") or "").strip()
    if not query:
        raise ValueError("query 不能为空")
    try:
        k = int(args.get("k") or 3)
    except (TypeError, ValueError):
        k = 3
    hits = kbsearch.search(query, k=k)
    if not hits:
        return json.dumps({"query": query, "hits": [], "note": "知识库无命中"}, ensure_ascii=False)
    return json.dumps({
        "query": query,
        "kbDocs": kbsearch.stats()["count"],
        "hits": [
            {
                "title": h["title"],
                "source": h["source"],
                "score": h["score"],
                "snippet": (h["content"] or "")[:160],
            }
            for h in hits
        ],
    }, ensure_ascii=False, indent=2)


def _tool_score_session(args: dict) -> str:
    turns = args.get("turns")
    if not isinstance(turns, list) or not turns:
        raise ValueError("turns 必须是非空数组")
    norm = []
    for t in turns[:40]:
        if not isinstance(t, dict):
            continue
        norm.append({
            "agent": str(t.get("agent") or t.get("mode") or "general"),
            "question": str(t.get("question") or ""),
            "answer": str(t.get("answer") or ""),
            "mode": str(t.get("mode") or t.get("agent") or "general"),
        })
    if not norm:
        raise ValueError("turns 中没有有效对话轮次")
    match_score = args.get("match_score")
    if match_score is not None:
        try:
            match_score = max(0, min(100, int(match_score)))
        except (TypeError, ValueError):
            match_score = None
    res = scoring.score_session(norm, match_score=match_score)
    out = {
        "total": res.get("total"),
        "dims": [
            {"key": d["key"], "dimension": d["dimension"], "score": d["score"], "comment": d["comment"]}
            for d in res.get("dims", [])
        ],
    }
    plan = res.get("plan") or res.get("study_plan")
    if plan:
        out["study_plan"] = plan
    return json.dumps(out, ensure_ascii=False, indent=2)


_TOOL_IMPL = {
    "futuremirror_kb_search": _tool_kb_search,
    "futuremirror_score_session": _tool_score_session,
}

# ---------------------------------------------------------------- JSON-RPC 分发


def _reply(msg_id, result):
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _error(msg_id, code, message):
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


def handle(req: dict) -> dict | None:
    method = req.get("method", "")
    msg_id = req.get("id")

    if method == "initialize":
        return _reply(msg_id, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
        })
    # notifications/initialized 等通知：无 id，不回包
    if "id" not in req:
        return None
    if method == "ping":
        return _reply(msg_id, {})
    if method == "tools/list":
        return _reply(msg_id, {"tools": TOOLS})
    if method == "tools/call":
        params = req.get("params") or {}
        name = str(params.get("name") or "")
        impl = _TOOL_IMPL.get(name)
        if impl is None:
            return _error(msg_id, -32602, f"未知工具：{name}")
        try:
            text = impl(params.get("arguments") or {})
            return _reply(msg_id, {"content": [{"type": "text", "text": text}], "isError": False})
        except (ValueError, TypeError) as e:
            return _reply(msg_id, {"content": [{"type": "text", "text": f"参数错误：{e}"}], "isError": True})
        except Exception as e:  # noqa: BLE001 —— 工具内部故障按 MCP 约定回 isError
            return _reply(msg_id, {"content": [{"type": "text", "text": f"工具执行失败：{e}"}], "isError": True})
    return _error(msg_id, -32601, f"未知方法：{method}")


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            sys.stdout.write(json.dumps(_error(None, -32700, "JSON 解析失败")) + "\n")
            sys.stdout.flush()
            continue
        resp = handle(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
