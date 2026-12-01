"""v90 · 语音声学特征融合测试

不变量：
  ① 无语音数据 / hasData=false → 评分与未传参逐位一致（保护双引擎对拍）
  ② 压力面语速骤降（180→90，>35%）→ 抗压维度下降且评语引用实测值
  ③ 语速过慢 + 长停顿 + 高口头禅密度 → 语言表达维度下降并给出实测信号
  ④ 所有修正封顶且分数落在 [30, 96]
  ⑤ 正常语速无长停顿 → 不产生虚假信号（不伪造指标）
"""
from __future__ import annotations

from app.scoring import score_session, voice_adjustments

TURNS = [
    {"agent": "技术官", "question": "讲一下你的项目", "answer": "我用 Redis 缓存降低延迟，QPS 从 200 提升到 2000", "mode": "pressure"},
    {"agent": "压力面", "question": "方案有缺陷吧？", "answer": "这是我的问题，但当时时间很紧", "mode": "pressure"},
]


def dim(result, key):
    return next(d for d in result["dims"] if d["key"] == key)["score"]


def test_no_voice_data_is_neutral():
    base = score_session(TURNS)
    for vf in (None, {}, {"hasData": False, "cpm": 80, "cpmStart": 180, "cpmEnd": 90}):
        got = score_session(TURNS, voice_features=vf)
        assert got["total"] == base["total"]
        assert dim(got, "stress") == dim(base, "stress")
        assert dim(got, "expression") == dim(base, "expression")
        assert got["voice_fusion"]["applied"] is False


def test_pressure_speed_drop_penalizes_stress_with_evidence():
    base = score_session(TURNS)
    vf = {"hasData": True, "cpm": 135, "cpmStart": 180, "cpmEnd": 90,
          "longPauses": 3, "pauseAvg": 1.2, "fillerRate": 2}
    got = score_session(TURNS, voice_features=vf)
    assert dim(got, "stress") < dim(base, "stress")
    fusion = got["voice_fusion"]
    assert fusion["applied"] is True
    assert fusion["stress_delta"] == -7
    assert "180 → 90" in fusion["stress_signal"]
    stress_comment = next(d for d in got["dims"] if d["key"] == "stress")["comment"]
    assert "语音实测" in stress_comment


def test_slow_speech_and_fillers_penalize_expression():
    base = score_session(TURNS)
    vf = {"hasData": True, "cpm": 110, "cpmStart": 120, "cpmEnd": 115,
          "longPauses": 3, "pauseAvg": 2.8, "fillerRate": 12}
    got = score_session(TURNS, voice_features=vf)
    assert dim(got, "expression") < dim(base, "expression")
    expr_comment = next(d for d in got["dims"] if d["key"] == "expression")["comment"]
    assert "语速 110 字/分" in expr_comment
    assert "口头禅密度 12‰" in expr_comment


def test_normal_rhythm_has_no_false_signal():
    vf = {"hasData": True, "cpm": 210, "cpmStart": 200, "cpmEnd": 215,
          "longPauses": 0, "pauseAvg": 0.4, "fillerRate": 1}
    adj = voice_adjustments(vf)
    assert adj["expression_delta"] == 0
    assert adj["stress_delta"] == 0
    assert adj["signals"] == []


def test_adjustments_are_bounded():
    vf = {"hasData": True, "cpm": 60, "cpmStart": 400, "cpmEnd": 60,
          "longPauses": 20, "pauseAvg": 9, "fillerRate": 90}
    adj = voice_adjustments(vf)
    assert adj["expression_delta"] >= -9
    assert adj["stress_delta"] >= -9
    got = score_session(TURNS, voice_features=vf)
    assert all(30 <= d["score"] <= 96 for d in got["dims"])
