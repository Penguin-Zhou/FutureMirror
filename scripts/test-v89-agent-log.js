/* ============================================================
 * test-v89-agent-log.js —— v89 冲刺批断言（CommonJS）
 *   ① Agent 决策日志：结构化 O-T-A 落盘 + 开发者模式板块
 *   ② 流式视觉打磨：三点呼吸 / 打字光标 / 入场动效 / reduced-motion 兜底
 *   ③ 离线单文件醒目标注：技术文档封面 + README + 视频（脚本文件不进仓库，不查）
 *   ④ RAG 实证：50 问评测集存在且与 KB 对得上，结果文件数值一致
 *   ⑤ 探活：keepalive workflow 存在且口径正确
 * ============================================================ */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
let pass = 0,
  fail = 0;
function ok(cond, msg) {
  if (cond) {
    pass++;
    console.log("  ✅ " + msg);
  } else {
    fail++;
    console.log("  ❌ " + msg);
  }
}
function rd(p) {
  return fs.readFileSync(path.join(ROOT, p), "utf8");
}

console.log("\n== A. Agent 决策日志（interview.js 结构化落盘）==");
const iv = rd("frontend/js/features/interview.js");
ok(iv.includes("function logAgentDecision"), "决策记录器 logAgentDecision 已定义");
ok(iv.includes("observe:"), "决策含「观察」字段（Observe）");
ok(iv.includes("thought:"), "决策含「思考」字段（Thought）");
ok(iv.includes("action:"), "决策含「行动」字段（Action）");
ok(iv.includes('stage: "派发规划"'), "埋点①：派发规划（真实通道）");
ok(iv.split('stage: "派发规划"').length === 3, "埋点①：派发规划在真实/Mock 双通道各一处");
ok(iv.includes('stage: "工具调用"') && iv.includes("search_kb("), "埋点②：工具调用（search_kb）");
ok(iv.includes('stage: "追问策略"'), "埋点③：追问策略（锚定原话时收紧）");
ok(iv.includes('stage: "人格参数"'), "埋点④：人格参数留痕");
ok(iv.includes("length > 60") && iv.includes("splice"), "决策日志最多保留 60 条（内存）");

console.log("\n== B. 决策日志开发者板块（devmode.js + index.html）==");
const dev = rd("frontend/js/dev/devmode.js");
ok(dev.includes("function renderDecisionLog"), "renderDecisionLog 渲染函数已定义");
ok(dev.includes("session.decisions"), "数据源与面试引擎同源（session.decisions）");
ok(dev.includes("👁 观察") && dev.includes("💡 思考") && dev.includes("⚙️ 行动"), "渲染为观察/思考/行动三段");
ok(dev.includes("renderDecisionLog();"), "enterEvaluator 进入时自动渲染决策日志");
const html = rd("frontend/index.html");
ok(html.includes('id="eval-decisions"'), "开发者模式含「Agent 决策日志」板块容器");
ok(html.includes('id="decision-log"'), "决策日志渲染容器就位");
ok(html.includes('onclick="renderDecisionLog()"'), "板块内提供手动刷新按钮");

console.log("\n== C. 流式视觉打磨（assistant.js / interview.js / pages.css）==");
const as = rd("frontend/js/features/assistant.js");
ok(
  as.includes("function aiThinkingHTML") && as.includes("typing-dots"),
  "思考态改为三点墨点呼吸（复用 v24 typing-dots）"
);
ok(as.split("aiStreamPaint(bubble, full)").length >= 4, "三条 SSE 通道流式绘制统一走 aiStreamPaint");
ok(as.split("aiStreamDone(bubble, full)").length >= 4, "三条 SSE 通道流结束统一走 aiStreamDone");
ok(iv.includes("ai-caret") && iv.includes("撤掉打字光标"), "面试流式挂光标，结束后还原纯文本");
const pages = rd("frontend/css/pages.css");
ok(pages.includes("@keyframes aiMsgIn"), "消息入场浮现动效（160ms）");
ok(pages.includes(".ai-caret") && pages.includes("@keyframes aiCaret"), "打字光标样式与闪烁动画就位");
ok(
  /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.ai-msg \{ animation: none; \}/.test(pages),
  "reduced-motion 下入场动效关闭"
);
ok(
  (pages.match(/box-shadow:(?!\s*(none|inset))/g) || []).length === 0,
  "零投影纪律不破（box-shadow 仅允许 :none 声明）"
);

console.log("\n== D. 离线单文件醒目标注 ==");
const doc = rd("docs/technical-doc.html");
ok(doc.includes("即使断网，也可通过离线单文件体验完整交互"), "技术文档封面含醒目离线标注");
ok(/class="cover page"[\s\S]*?callout info[\s\S]*?离线单文件/.test(doc), "离线标注位于封面页（cover 区块内）");
ok(doc.includes("断网时自动切换本地 Mock 模式"), "口径诚实：标注降级行为而非夸大全功能");
const readme = rd("README.md");
ok(readme.includes("即使断网，也可通过离线单文件体验完整交互"), "README 同步离线标注");

console.log("\n== E. RAG 实证（评测集 + 结果 + 文档）==");
const evalSet = JSON.parse(rd("docs/rag-eval.json"));
ok(Array.isArray(evalSet.items) && evalSet.items.length === 50, "评测集 50 题");
const dup = new Set(evalSet.items.map((i) => i.q));
ok(dup.size === 50, "评测集问题无重复");
const kbSrc = rd("frontend/js/data/kb.js");
const kbTitles = new Set();
kbSrc.replace(/title:\s*"([^"]+)"/g, (m, t) => {
  kbTitles.add(t);
  return m;
});
const badTitles = evalSet.items.filter((i) => !kbTitles.has(i.title));
ok(badTitles.length === 0, "每题标准文档都在知识库中（" + evalSet.items.length + " 题全对上）");
const evalJs = rd("scripts/rag-eval.js");
ok(evalJs.includes("Recall@1") && evalJs.includes("MRR"), "评测脚本产出 Recall@K / MRR");
ok(evalJs.includes("hybridRetrieve") && evalJs.includes("scoreAll"), "评测复用生产检索路径（非另造一套）");
const res = JSON.parse(rd("docs/rag-eval-result.json"));
ok(res.bm25Only && res.bm25PlusHashVec && res.bm25PlusMinilm, "三档配置结果均已落盘");
ok(res.bm25Only.recallAt1 === 0.94 && res.bm25PlusHashVec.recallAt1 === 0.96, "Recall@1：94% → 96%（与文档口径一致）");
ok(res.bm25PlusMinilm.recallAt3 === 1, "MiniLM 混合 Recall@3 = 100%");
ok(doc.includes("7.2.8 检索效果实证") && doc.includes("94.0%") && doc.includes("96.0%"), "技术文档 7.2.8 含实证数据表");

console.log("\n== F. 镜像探活 workflow ==");
const wf = rd(".github/workflows/keepalive.yml");
ok(wf.includes('cron: "*/10 * * * *"'), "每 10 分钟定时探活");
ok(wf.includes("sharecode=ZU6FKJDEK7"), "探活请求带分享码");
ok(wf.includes('"ok":true'), "存活判定读 health.ok");
ok(wf.includes("gh issue create") && wf.includes("gh issue comment"), "失败上报：单 issue 开/追评（不刷屏）");

console.log("\n== G. 演示包内联（构建产物）==");
const demo = rd("public/futuremirror-demo.html");
ok(demo.includes("renderDecisionLog") && demo.includes("eval-decisions"), "决策日志板块已内联进单文件演示包");
ok(demo.includes("aiThinkingHTML") && demo.includes("ai-caret"), "流式视觉打磨已内联进单文件演示包");

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
