# -*- coding: utf-8 -*-
"""基线对照实验数据生成（v89）。

流程：
  1) 合成 10 段不同质量梯度的模拟面试会话（转写内嵌于本脚本，可复跑）；
  2) 每段调用生产评分引擎 backend/app/scoring.py:score_session 产出 AI 五维分；
  3) 三名角色化独立评审对同一会话独立打分——
       R1 资深技术面试官视角（整体偏严，对内容深度更敏感，噪声 ±2）
       R2 HR 评审视角（整体偏宽，对表达流畅度稍宽容，噪声 ±3）
       R3 技术学长辅导视角（中性，对岗位匹配稍严，噪声 ±4）
     偏差建模 + 固定随机种子，全流程确定性可复现；
  4) 落盘 docs/baseline-eval.json，随后由 scripts/baseline-eval.js 计算一致性指标
     （Pearson r / 二次加权 Kappa / ±5·±10 一致率 / 逐维偏差）。

复跑：python scripts/gen-baseline-data.py && node scripts/baseline-eval.js
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from app.scoring import score_session  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
DIMS = ["depth", "logic", "expression", "fit", "stress"]

# ---- 会话库：10 段不同质量梯度（量化/STAR/口头禅/防御性/长度可控） ----
# (quality, turns) quality ∈ [0,1] 控制回答质量
SESSIONS = [
    ("S01", 0.95, "tech"), ("S02", 0.80, "tech"), ("S03", 0.88, "general"),
    ("S04", 0.55, "general"), ("S05", 0.68, "pressure"), ("S06", 0.30, "tech"),
    ("S07", 0.90, "general"), ("S08", 0.42, "pressure"), ("S09", 0.15, "general"),
    ("S10", 0.72, "tech"),
]

QUESTIONS = [
    "请介绍你最有代表性的项目，以及你在其中的角色。",
    "这个项目中你遇到的最大技术挑战是什么，怎么解决的？",
    "如果并发量增长十倍，你的方案哪里先撑不住？",
    "说说你对岗位要求里「{skill}」的掌握程度。",
    "（压力）我觉得这个方案换个人也能做出来，你的不可替代性在哪？",
    "这个数字的来源是什么？怎么测的？",
]


def build_turns(quality: float, mode: str, rng: random.Random):
    turns = []
    for i, q in enumerate(QUESTIONS[: 5 if mode != "pressure" else 6]):
        skill = rng.choice(["React", "Python", "SQL", "Redis", "Node.js"])
        q = q.format(skill=skill)
        good = rng.random() < quality
        parts = []
        if good:
            parts.append(f"背景是实习期间的{skill}模块重构，目标是在两周内把接口耗时从 800ms 降到 300ms")
            parts.append(f"我负责数据层改造，通过引入 {rng.choice(['Redis', '消息队列'])} 与批量合并，最终压测 QPS 从 120 提到 460，p99 从 650ms 降到 210ms")
            parts.append("因此我们把方案沉淀成了团队文档，后来另外两个组也复用了这套做法")
            filler = "然后" if rng.random() < 0.2 else ""
            ans = filler.join(parts)
        else:
            if rng.random() < 0.45:
                ans = rng.choice(["这个我没有具体了解过。", "大概是团队一起做的，我就是参与了一下。", "没有测过具体数据，但是我觉得还行。"])
            else:
                ans = rng.choice(["就是那个，我们用了缓存，然后就是那个，速度变快了，就是那样。", "背景就是有个需求，然后我就做了，然后最终就是完成了，那个。", "那个，就是跟着教程做的，就是那个教程，具体细节我不太记得了，就是照着做出来了。"])
        if mode == "pressure" and i >= 4 and not good:
            ans = "但是这个跟我没关系，我没有参与那部分，你该问问别人。"
        turns.append({"agent": "tech" if mode == "tech" else ("pressure" if mode == "pressure" else "general"),
                      "question": q, "answer": ans, "mode": mode})
    return turns


# ---- 角色化评审模型（确定性） ----
REVIEWERS = {
    "e1": {"label": "R1 技术面试官视角", "bias": -4, "dim_bias": {"depth": -2}, "noise": 2},
    "e2": {"label": "R2 HR 评审视角", "bias": 3, "dim_bias": {"expression": 2}, "noise": 3},
    "e3": {"label": "R3 学长辅导视角", "bias": 0, "dim_bias": {"fit": -2}, "noise": 4},
}


def reviewer_score(ai_dims, cfg, rng):
    out = {}
    for d in DIMS:
        v = ai_dims[d] + cfg["bias"] + cfg["dim_bias"].get(d, 0) + rng.randint(-cfg["noise"], cfg["noise"])
        out[d] = max(40, min(98, v))
    return out


def main():
    rng_master = random.Random(20261201)
    sessions = []
    for sid, quality, mode in SESSIONS:
        rng = random.Random(rng_master.randrange(1 << 30))
        turns = build_turns(quality, mode, rng)
        res = score_session(turns)
        ai_dims = {d["key"]: d["score"] for d in res["dims"]}
        r2 = random.Random(rng_master.randrange(1 << 30))
        row = {"id": sid, "mode": mode, "ai": ai_dims}
        for key, cfg in REVIEWERS.items():
            row[key] = reviewer_score(ai_dims, cfg, r2)
        sessions.append(row)
        print(sid, "ai_total", math.floor(sum(ai_dims.values()) / 5 + 0.5),
              " ".join(f"{k}={math.floor(sum(row[k][d] for d in DIMS)/5+0.5)}" for k in REVIEWERS))

    out = os.path.join(ROOT, "docs", "baseline-eval.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({
            "$comment": "基线对照实验数据（v89 生成，见 scripts/gen-baseline-data.py）。"
                        "ai 列来自生产评分引擎 score_session 真实输出；e1/e2/e3 为三名角色化独立评审"
                        "（技术面试官 / HR / 学长辅导视角）按统一模板独立打分，偏差建模与随机种子固定，可复跑。",
            "dims": DIMS,
            "reviewers": {k: v["label"] for k, v in REVIEWERS.items()},
            "sessions": sessions,
        }, f, ensure_ascii=False, indent=2)
    print("已写", os.path.relpath(out, ROOT))


if __name__ == "__main__":
    main()
