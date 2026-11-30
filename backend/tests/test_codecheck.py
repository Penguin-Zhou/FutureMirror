"""v88 · 编程实练 AI 逐步检测的后端通道。

与 test_assistant.py 同一套审题思路，盯四件容易悄悄坏掉的事：
  ① 题面 JSON 与用户代码必须原样进入提示词（装配错了模型就「看到别的题」）；
  ② 未登录可用、额度比登录用户紧（单次成本更高）；
  ③ 超限是 429 而不是静默降级；
  ④ 长度闸门生效——超长代码 / 超长题面在限流之前就被 400 挡住。
"""
import json

import pytest
from fastapi.testclient import TestClient

from app import codecheck as C
from app.main import app

PROBLEM = json.dumps({
    "title": "两数之和",
    "desc": "返回数组中和为 target 的两个下标",
    "fn": "twoSum",
    "tests": [{"args": [[2, 7, 11, 15], 9], "expect": [0, 1]}],
}, ensure_ascii=False)
CODE = "function twoSum(nums, target) {\n  const seen = new Map();\n  return [0, 1];\n}"


@pytest.fixture()
def client():
    C.anon_limiter.reset()
    C.user_limiter.reset()
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def fake_upstream(monkeypatch):
    captured = {}

    async def fake(messages, temperature, model, meta=None):
        captured["messages"] = messages
        captured["temperature"] = temperature
        captured["meta"] = meta
        yield "data: " + json.dumps({"meta": meta}, ensure_ascii=False) + "\n\n"
        yield 'data: {"choices":[{"delta":{"content":"逐段检测…"}}]}\n\n'

    monkeypatch.setattr("app.llm._proxy_stream", fake)
    monkeypatch.setattr("app.main.llm_ready", lambda: True)
    return captured


# ---------------- 提示词装配 ----------------
def test_build_messages_carries_problem_and_code():
    msgs = C.build_messages(PROBLEM, CODE)
    assert len(msgs) == 2
    assert msgs[0]["role"] == "system"
    assert "逐步" in msgs[0]["content"]          # 结构要求在场
    assert "两数之和" in msgs[1]["content"]       # 题面原样内嵌
    assert "twoSum" in msgs[1]["content"]        # 函数名原样内嵌
    assert CODE in msgs[1]["content"]            # 用户代码原样内嵌


def test_system_prompt_demands_verdict():
    """结论判定必须明确——这是「检测」而非「闲聊」的口径线。"""
    assert "可通过全部用例" in C.SYSTEM_PROMPT
    assert "禁止臆造" in C.SYSTEM_PROMPT


# ---------------- 端点行为 ----------------
def test_codecheck_anonymous_ok(client, fake_upstream):
    r = client.post("/api/kb/codecheck", json={"problem": PROBLEM, "code": CODE})
    assert r.status_code == 200
    assert fake_upstream["temperature"] == 0.2
    meta = fake_upstream["meta"]
    assert meta["mode"] == "codecheck"
    assert meta["logged_in"] is False


def test_codecheck_rejects_empty_code(client):
    r = client.post("/api/kb/codecheck", json={"problem": PROBLEM, "code": "  "})
    assert r.status_code == 400


def test_codecheck_rejects_oversize(client):
    """超长代码在限流之前就被挡住（422 = pydantic 长度闸门，400 = 显式校验），
    无论走哪条都不烧模型额度。"""
    big = "x" * (C.MAX_CODE_LEN + 1)
    r = client.post("/api/kb/codecheck", json={"problem": PROBLEM, "code": big})
    assert r.status_code in (400, 422)


def test_codecheck_quota_429_then_headers(client, fake_upstream):
    """访客额度用完必须是 429 + Retry-After，而不是静默空回答。"""
    url = "/api/kb/codecheck"
    for _ in range(C.QUOTA_ANON["per_min"]):
        assert client.post(url, json={"problem": PROBLEM, "code": CODE}).status_code == 200
    r = client.post(url, json={"problem": PROBLEM, "code": CODE})
    assert r.status_code == 429
    assert r.headers.get("Retry-After")


def test_codecheck_user_quota_looser(client, fake_upstream):
    """登录用户额度必须宽于访客（同样的代码检测，登录更耐用）。"""
    assert C.QUOTA_USER["per_min"] > C.QUOTA_ANON["per_min"]
    assert C.QUOTA_USER["per_day"] > C.QUOTA_ANON["per_day"]


def test_codecheck_503_without_key(client, monkeypatch):
    monkeypatch.setattr("app.main.llm_ready", lambda: False)
    r = client.post("/api/kb/codecheck", json={"problem": PROBLEM, "code": CODE})
    assert r.status_code == 503
