"""v88 · 编程实练的 AI 逐步检测服务端部分。

分工与 assistant.py 一致：限流与提示词装配必须在服务端做——
前端限流改一行 JS 就能绕过；提示词由服务端拼装保证「发给模型的内容」
与产品口径一致。前端把题目（题面 + 内置用例）序列化成 JSON 一起传来，
服务端不理解题目内容，只负责把材料装进固定格式并流式转发——
题目在数据层演进不用改后端。

限流复用 assistant.py 的 DbRateLimiter（落库记账，镜像多进程共用一份
额度），但配额独立：代码检测单次消耗的 token 远大于小助手问答，
默认额度必须更紧。
"""
from __future__ import annotations

import json

from .assistant import DbRateLimiter, client_key

SYSTEM_PROMPT = (
    "你是「面镜 FutureMirror」编程实练的代码审查面试官。用户在做一道 JavaScript 编程题，"
    "你会收到题目（含内置测试用例）与用户代码。\n"
    "请按以下结构逐步输出（用简体中文）：\n"
    "1. 代码逐段拆解：按代码块顺序，每段先说这段在做什么，再判定该段是否正确（✓/✗/△）；\n"
    "2. 用例推演：挑 2-3 个代表性测试用例，把用户代码当作程序在纸面上走一遍，"
    "给出每一步变量变化与最终返回值，对照期望输出判定；\n"
    "3. 问题清单：按严重程度列出发现的问题（正确性 > 边界 > 命名与风格），"
    "没有问题就明确说没有；\n"
    "4. 修复建议：给出最小修改方案，必要时给一小段示例代码（不要整题重写）；\n"
    "5. 结论：一行明确判定「可通过全部用例 / 存在问题需修复」，不要含糊。\n"
    "注意：判定必须基于用户实际代码逐行推理，禁止臆造代码里没有的行为；"
    "不确定的点明确说「需要运行确认」。"
)

# 单次代码检测比小助手问答贵（长 prompt + 长输出），额度收紧：
# 访客每分钟 3 次 / 每日 15 次；登录用户每分钟 6 次 / 每日 60 次。
QUOTA_ANON = {"per_min": 3, "per_day": 15}
QUOTA_USER = {"per_min": 6, "per_day": 60}

MAX_CODE_LEN = 8000
MAX_PROBLEM_LEN = 4000

anon_limiter = DbRateLimiter(QUOTA_ANON["per_min"], QUOTA_ANON["per_day"])
user_limiter = DbRateLimiter(QUOTA_USER["per_min"], QUOTA_USER["per_day"])


def build_messages(problem_json: str, code: str, lang: str = "javascript") -> list[dict]:
    """把题面 JSON 与用户代码装进固定格式。

    problem_json 原样内嵌——前端序列化时已做过长度与内容控制，
    服务端不再解析，避免两边对题目结构的理解发生漂移。
    """
    user = (
        f"【题目信息】\n{problem_json}\n\n"
        f"【用户代码】（{lang}）\n```{lang}\n{code}\n```\n\n"
        "请按系统提示的结构逐步检测。"
    )
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user},
    ]
