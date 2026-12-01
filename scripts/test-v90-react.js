"use strict";
/* v90 · 评委六项改进第一批断言（CommonJS）
 *   ① Agent：条件分支 classifyAnswer / decideRoute 的实际行为（沙盒执行源码）
 *   ② Agent：ReAct 决策日志与状态机图接线
 *   ③ 多模态：声学特征入报告请求与服务端评分证据展示
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const rd = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let pass = 0,
  fail = 0;
const ok = (cond, msg) => {
  if (cond) {
    pass++;
    console.log("  ✅ " + msg);
  } else {
    fail++;
    console.log("  ❌ " + msg);
  }
};

const iv = rd("frontend/js/features/interview.js");
const doc = rd("docs/technical-doc.html");
const api = rd("frontend/js/core/api.js");
const rep = rd("frontend/js/features/report.js");

console.log("\n== A. 条件分支：从轮转流水线到有向状态机 ==");
/* 从生产源码中切出纯函数段落，在沙盒里真实执行——不是只查字符串。 */
const start = iv.indexOf("const UNKNOWN_RE");
const end = iv.indexOf("function observerNote(answer)");
ok(start > 0 && end > start, "branch 纯函数段落可从生产源码定位");
const sandbox = {
  SKILL_DICT: ["Redis", "MySQL", "React"],
  SPEAKERS: [
    { id: "hr", name: "HR 面试官" },
    { id: "tech", name: "技术面试官" },
    { id: "pressure", name: "压力面试官" },
  ],
  KB: [
    {
      title: "Redis 缓存穿透（合成题库）",
      content: "穿透用布隆过滤器或空值缓存；击穿用互斥锁；雪崩用随机 TTL",
      tags: ["Redis"],
    },
  ],
};
if (start > 0 && end > start) {
  vm.createContext(sandbox);
  vm.runInContext(iv.slice(start, end), sandbox);
}
const classify = sandbox.classifyAnswer;
const decide = sandbox.decideRoute;
ok(typeof classify === "function" && typeof decide === "function", "classifyAnswer / decideRoute 已定义");
if (typeof classify === "function") {
  ok(classify("我不知道，这个没接触过", "讲讲 Redis 缓存").kind === "unknown", "「我不知道」→ unknown 分支");
  const off = classify("昨天去吃了火锅，天气真不错，我们聊点别的吧", "讲讲 MySQL B+ 树索引");
  ok(off.kind === "offtopic", "无关长回答 → offtopic 分支");
  const normal = classify("我用 Redis 缓存做了限流，QPS 从 200 提升到 2000", "讲讲 Redis 缓存");
  ok(normal.kind === "normal", "有量化锚点的相关回答 → 维持正常轮转");
}
if (typeof decide === "function") {
  const clsUnknown = { kind: "unknown", evidence: "知识断点" };
  const base = { id: "tech", name: "技术面试官" };
  const u = decide(base, clsUnknown, "tech", "Redis 缓存");
  ok(u.speaker.id === "tech" && /自我纠错/.test(u.instruction), "unknown：同 Agent 降级追问，注入自我纠错指令");
  ok(/布隆过滤器|拆成三步/.test(u.hint), "unknown：知识库工具召回基础提示（真实执行）");
  const o = decide(base, { kind: "offtopic", evidence: "偏题" }, "general", "MySQL");
  ok(o.speaker.id === "pressure", "offtopic：动态调度压力面 Agent 介入");
  ok(decide(base, { kind: "normal", evidence: "" }, "general", "x").speaker === base, "normal：不篡改轮转骨架");
}

console.log("\n== B. ReAct 日志与状态机图 ==");
ok(iv.includes('stage: "策略纠偏"'), "纠偏决策写入决策日志（Thought/Action 同源）");
ok(iv.includes("logAgentDecision({") && iv.includes("observe: cls.evidence"), "纠偏记录含观察字段（Observation）");
ok(iv.includes("session.branch = route"), "分支结果驱动实际出题（非装饰性日志）");
ok(iv.includes("branchHint") && iv.includes("session.branch.instruction"), "纠偏指令注入真实模型 system 提示");
ok(iv.includes("我们把「") && iv.includes("session.branch.hint"), "Mock 通道同样按基础提示改写追问");
ok(doc.includes("7.1.2.1 v90 状态机"), "技术文档含状态机小节");
ok(
  doc.includes('<svg viewBox="0 0 660 300"') && doc.includes("知识断点") && doc.includes("偏题"),
  "状态机图含两条条件分支与标签"
);
ok(doc.includes("自我纠错回边"), "图中明确标注自我纠错回边（有向闭环）");

console.log("\n== C. 声学特征 → 评分 → 报告 ==");
ok(api.includes("voice_features:") && api.includes("rhythmSummary"), "报告请求携带声学特征");
ok(rep.includes("function voiceFusionCard") && rep.includes("voiceFusionCard("), "报告展示服务端评分修正证据");
ok(doc.includes("4.4.1 声学特征") && doc.includes("180→90"), "技术文档写明语速骤降硬指标与修正值");
ok(
  rd("backend/app/scoring.py").includes("def voice_adjustments") &&
    rd("backend/tests/test_voice_fusion.py").includes("test_pressure_speed_drop_penalizes_stress_with_evidence"),
  "评分引擎与 pytest 双落地"
);

console.log("\n== D. 简历事实校验与审计面板 ==");
const res = rd("frontend/js/features/resume.js");
const dm = rd("frontend/js/dev/devmode.js");
const idx = rd("frontend/index.html");
const s0 = res.indexOf("const RESUME_METRIC_RE");
const s1 = res.indexOf("/* ============================================================\n * v36");
ok(s0 > 0 && s1 > s0, "事实校验纯函数可从生产源码定位");
const sb = { console };
if (s0 > 0 && s1 > s0) {
  vm.createContext(sb);
  vm.runInContext(res.slice(s0, s1), sb);
}
if (typeof sb.factCheckResume === "function") {
  const good = sb.factCheckResume("我把延迟从 200ms 优化到 50ms", "延迟从 200ms 优化到 50ms，效果显著");
  ok(good.ok && good.corrected.includes("200ms"), "原文已有的量化数字原样保留");
  const bad = sb.factCheckResume("负责缓存模块开发", "负责缓存模块，QPS 提升 300%，带宽降低 40GB");
  ok(!bad.ok && bad.fabricated.length === 2, "原文没有的量化数字被识别为虚构（2 处）");
  ok(bad.corrected.includes("[待核实]") && !/\d+\s*%/.test(bad.corrected), "虚构数字落屏前替换为 [待核实]");
}
ok(res.includes("严禁编造任何数字"), "Prompt 层禁止编造（替代旧的「必须含量化占位符」）");
ok(dm.includes("const safetyAudit") && dm.includes("function renderSafetyAudit"), "安全审计计数与渲染器已定义");
ok(idx.includes('id="eval-safety"') && idx.includes('id="safety-audit"'), "开发者模式含隐藏安全审计面板");
ok(rd("backend/app/assistant.py").includes("detect_injection"), "服务端注入检测已接线");
ok(rd("backend/app/main.py").includes("/api/safety/audit"), "审计计数 API 已暴露");

console.log("\n== E. RAG 引用核验与 Hit Rate ==");
const asst = rd("backend/app/assistant.py");
const mpy = rd("backend/app/main.py");
const ragres = JSON.parse(rd("docs/rag-eval-result.json"));
ok(asst.includes("def groundedness_check") && asst.includes("missing_numbers"), "引用核验小 Agent 已实现");
ok(mpy.includes("/api/kb/grounded"), "核验 API 已暴露");
ok(asst.includes('SAFETY_AUDIT["groundedness_rejects"] += 1'), "不实引用计入安全审计");
ok(
  ragres.bm25PlusHashVec.hitRateAt1 === 0.96 && ragres.bm25PlusHashVec.hitRateAt3 === 1,
  "Hit Rate@1/3 已落盘（96% / 100%）"
);
ok(ragres.questions === 50 && ragres.bm25PlusHashVec.mrr === 0.98, "50 题评测与 MRR 0.98 保持");

console.log("\n== F. CoT 两阶段评语与 MCP SSE ==");
const enr = rd("backend/app/enrich.py");
ok(enr.includes("_SYSTEM_DRAFT") && enr.includes("_SYSTEM_FINAL"), "CoT 双阶段 Prompt 已定义");
ok(enr.includes("v3-cot-two-pass") && enr.includes("v2-single-pass"), "报告标注实际 Prompt 版本（含回退）");
ok(enr.includes("min(10.0, ENRICH_TIMEOUT)"), "草稿阶段超时收紧，保护同步端点");
ok(
  rd("prompts/CHANGELOG.md").includes("V1") && rd("prompts/CHANGELOG.md").includes("未做项"),
  "Prompt 迭代记录含诚实边界（未做 LoRA）"
);
ok(mpy.includes("/api/mcp/sse") && mpy.includes("/api/mcp/messages"), "MCP SSE 双端点已注册");
ok(mpy.includes("mcp_mod.handle(body)"), "SSE 与 stdio 共用协议分发 handle()");
ok(doc.includes("没有外部客户端录屏"), "文档如实声明缺少外部 MCP 客户端录屏");

console.log("\n== G. 评委自检三处补强 ==");
const asstG = rd("backend/app/assistant.py");
ok(asstG.includes('"snippet"') && asstG.includes("悬浮原文片段"), "citations_of 下发 120 字悬浮原文片段");
ok(
  rd("frontend/js/features/assistant.js").includes('title="${escHtml(`[${i + 1}] ${tip}`)}"'),
  "引用条悬停 title 展示知识库原文片段"
);
const ivG = rd("frontend/js/features/interview.js");
ok(ivG.includes("decision-count") && iv.includes("fillDemoKeyHint"), "侧栏决策计数徽标 + BYOK 指路按钮已接线");
const idxG = rd("frontend/index.html");
ok(idxG.includes("decision-trace-hint") && idx.includes("openEvaluatorGate()"), "决策指路入口在面试侧栏可见");
ok(idxG.includes("填入体验 API Key") && idx.includes("fillDemoKeyHint()"), "「填入体验 API Key」按钮已上页面");
ok(ivG.includes("open.bigmodel.cn"), "BYOK 引导写明免费领 Key 途径（不内置假 Key）");

console.log(`\n合计 ${pass + fail} 项：通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
