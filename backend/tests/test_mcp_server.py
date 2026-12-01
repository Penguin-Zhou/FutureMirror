# -*- coding: utf-8 -*-
"""MCP Server（backend/mcp_server.py）协议与工具单测。"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import mcp_server  # noqa: E402


def _rpc(method, params=None, msg_id=None):
    req = {"jsonrpc": "2.0", "method": method}
    if params is not None:
        req["params"] = params
    if msg_id is not None:
        req["id"] = msg_id
    return req


def test_initialize():
    r = mcp_server.handle(_rpc("initialize", {}, msg_id=1))
    assert r["result"]["protocolVersion"] == "2024-11-05"
    assert r["result"]["serverInfo"]["name"] == "futuremirror"
    assert r["result"]["capabilities"]["tools"] == {}


def test_notification_no_reply():
    assert mcp_server.handle(_rpc("notifications/initialized", {})) is None


def test_tools_list():
    r = mcp_server.handle(_rpc("tools/list", {}, msg_id=2))
    names = [t["name"] for t in r["result"]["tools"]]
    assert names == ["futuremirror_kb_search", "futuremirror_score_session"]
    for t in r["result"]["tools"]:
        assert t["inputSchema"]["type"] == "object"
        assert t["description"]


def test_kb_search_call():
    r = mcp_server.handle(_rpc("tools/call", {"name": "futuremirror_kb_search",
                                              "arguments": {"query": "MySQL 索引为什么用 B+ 树", "k": 2}}, msg_id=3))
    assert r["result"]["isError"] is False
    data = json.loads(r["result"]["content"][0]["text"])
    assert data["hits"] and len(data["hits"]) <= 2
    assert all(h["score"] >= 0 for h in data["hits"])


def test_score_session_call():
    turns = [{"agent": "tech", "question": "介绍项目",
              "answer": "背景是实习期间的 React 重构，最终 QPS 从 120 提到 460，因此沉淀了文档"},
             {"agent": "pressure", "question": "换个人也能做",
              "answer": "我理解，不过消息队列削峰是我设计的，有压测记录"}]
    r = mcp_server.handle(_rpc("tools/call", {"name": "futuremirror_score_session",
                                              "arguments": {"turns": turns}}, msg_id=4))
    data = json.loads(r["result"]["content"][0]["text"])
    assert isinstance(data["total"], int)
    assert len(data["dims"]) == 5
    assert all(0 <= d["score"] <= 100 for d in data["dims"])


def test_unknown_tool_is_error():
    r = mcp_server.handle(_rpc("tools/call", {"name": "nope", "arguments": {}}, msg_id=5))
    assert r["error"]["code"] == -32602


def test_empty_query_is_tool_error():
    r = mcp_server.handle(_rpc("tools/call", {"name": "futuremirror_kb_search",
                                              "arguments": {"query": "  "}}, msg_id=6))
    assert r["result"]["isError"] is True
    assert "参数错误" in r["result"]["content"][0]["text"]


def test_unknown_method():
    r = mcp_server.handle(_rpc("foo/bar", msg_id=7))
    assert r["error"]["code"] == -32601


def test_bad_json_line():
    import io
    from unittest.mock import patch

    with patch("sys.stdin", io.StringIO("{bad json\n")):
        import contextlib
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            try:
                mcp_server.main()
            except SystemExit:
                pass
    out = json.loads(buf.getvalue().strip())
    assert out["error"]["code"] == -32700
