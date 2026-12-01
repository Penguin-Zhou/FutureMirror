from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

from .llm import LLM_BASE_URL, LLM_MODEL, LLM_API_KEY, llm_ready

# 富集调用的最长等待：评分接口是同步端点，过长会拖住工作线程；
# 25s 足够 GLM-4-Flash 返回，且失败时直接回退规则评语，绝不影响主链路。
ENRICH_TIMEOUT = float(os.getenv("ENRICH_TIMEOUT", "25"))

_SYSTEM = (
    "你是资深的面试评估专家。下面会给一名候选人在模拟面试中各维度的"
    "「确定性评分（0-100，不要修改）」与「现有规则评语」，以及其部分回答原文。"
    "请为每个维度写一句更专业、具体、可执行的改进评语（中文，不超过 42 字），"
    "并为整体写一句总评（中文，不超过 60 字）。"
    "要求：只基于给定原文，不编造数据，不修改分数。"
    "仅输出 JSON，格式：{\"comments\":[\"维度1评语\",...5项顺序与输入一致],"
    "\"narrative\":\"总体一句话建议\"}。"
)


# v90 · Prompt V3：两阶段 CoT（草稿分析 → 最终评语）
# V1 直接让模型给评语 → 容易「虚高且空泛」；V2 加规则约束与字数上限；
# V3 强制先逐维写「证据 + 缺口」草稿，再让模型基于草稿复核定稿，分数仍不交给模型。
_SYSTEM_DRAFT = (
    "你是面试评估记录员。先逐维做证据草稿，不要写评语、不要打分、不要给建议。"
    "对给定维度各写一条：原文里能支持该分数的证据（引用原话片段）与该维度最明显的缺口。"
    "只基于原文，不编造数据。仅输出 JSON："
    "{\"drafts\":[{\"evidence\":\"原文证据\",\"gap\":\"主要缺口\"}, ... 与维度数一致]}。"
)
_SYSTEM_FINAL = (
    "你是资深的面试评估专家。下面有确定性评分（不要修改）、现有规则评语，"
    "以及你第一步逐维写出的证据草稿。请先核对草稿中的证据是否真在原文出现，"
    "再为每个维度写一句更专业、具体、可执行的改进评语（中文，不超过 42 字），"
    "并为整体写一句总评（中文，不超过 60 字）。若草稿证据不在原文中，忽略它并直接依据原文。"
    "不编造数据、不修改分数。仅输出 JSON：{\"comments\":[\"维度1评语\",...],\"narrative\":\"总体一句话建议\"}。"
)


def _call_llm(system: str, user: str, timeout: float | None = None) -> str | None:
    """单次 JSON 模式调用；失败/非 200 返回 None，由调用方决定回退层级。"""
    try:
        with httpx.Client(timeout=httpx.Timeout(timeout or ENRICH_TIMEOUT, connect=10.0)) as client:
            resp = client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {LLM_API_KEY}",
                         "Content-Type": "application/json"},
                json={
                    "model": LLM_MODEL,
                    "temperature": 0.4,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                },
            )
            if resp.status_code != 200:
                return None
            return str(payload["choices"][0]["message"]["content"]) if (payload := resp.json()) else None
    except Exception:  # noqa: BLE001
        return None


def _extract_json(text: str) -> dict | None:
    """从模型输出里抠出第一个 JSON 对象；失败返回 None。"""
    if not text:
        return None
    try:
        m = re.search(r"\{.*\}", text, re.S)
        if m:
            return json.loads(m.group(0))
    except Exception:  # noqa: BLE001
        return None
    return None


def enrich_report(dims: list[dict[str, Any]],
                  turns: list[dict[str, Any]],
                  match_info: dict | None = None) -> dict | None:
    """用 LLM 为确定性评分补充逐维质性点评与总评。

    返回 {"comments":[str*N], "narrative":str}；任何异常/不可信结果返回 None，
    调用方据此回退到规则评语。分数始终来自确定性引擎，本函数只动文字。
    """
    if not llm_ready():
        return None

    evidence = "\n".join(
        f"[{t.get('agent', '')}] {t.get('question', '')}\n答：{(t.get('answer', '') or '')[:200]}"
        for t in turns[-6:]
    )
    dim_block = "\n".join(
        f"{i + 1}. {d['dimension']}（{d['score']}分）：{d.get('comment', '')}"
        for i, d in enumerate(dims)
    )
    user = f"维度与现有评语：\n{dim_block}\n\n候选人部分回答原文：\n{evidence}"
    if match_info:
        user += f"\n\n岗位匹配信息：{json.dumps(match_info, ensure_ascii=False)}"

    # 第一步（CoT 草稿）：逐维写证据与缺口，不打分、不写评语。
    # 草稿超时更短（最多 10s），避免同步端点被两段调用拖住；失败则走 V2 单阶段。
    drafts = []
    draft_raw = _call_llm(_SYSTEM_DRAFT, user, timeout=min(10.0, ENRICH_TIMEOUT))
    draft_json = _extract_json(draft_raw or "")
    if draft_json and isinstance(draft_json.get("drafts"), list):
        cand = draft_json["drafts"]
        if len(cand) == len(dims) and all(isinstance(x, dict) for x in cand):
            drafts = [{"evidence": str(x.get("evidence", ""))[:120],
                       "gap": str(x.get("gap", ""))[:120]} for x in cand]

    final_user = user
    if drafts:
        final_user += "\n\n【第一步证据草稿（供复核，不必然正确）】\n" + json.dumps(drafts, ensure_ascii=False)
    content = _call_llm(_SYSTEM_FINAL if drafts else _SYSTEM, final_user)
    if content is None:
        return None

    parsed = _extract_json(content)
    if not parsed or not isinstance(parsed.get("comments"), list):
        return None

    comments = [str(x) for x in parsed["comments"]]
    # 数量必须对齐、长度必须合理，否则视为不可信，回退规则评语。
    if len(comments) != len(dims):
        return None
    clean = [c for c in comments if 0 < len(c) <= 80]
    if len(clean) != len(dims):
        return None

    narrative = str(parsed.get("narrative", ""))[:120]
    if not (0 < len(narrative) <= 120):
        narrative = ""

    return {"comments": clean, "narrative": narrative,
            "prompt_version": "v3-cot-two-pass" if drafts else "v2-single-pass",
            "drafts": drafts}
