"use strict";
/* v88 · 知识库页（quiz 合并升级）：知识手册 + 编程实练 + 题库扩充 + AI 检测链路。
 * 断言分五组：数据完整性 / 页面结构 / 引擎与编辑器 / API 通道 / 后端联动与口径诚实。 */
const fs = require("fs");
const path = require("path");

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

const kbData = rd("frontend/js/data/kb.js");
const quiz = rd("frontend/js/features/quiz.js");
const html = rd("frontend/index.html");
const api = rd("frontend/js/core/api.js");
const css = rd("frontend/css/pages.css");
const mainPy = rd("backend/app/main.py");
const codecheckPy = rd("backend/app/codecheck.py");
const testPy = rd("backend/tests/test_codecheck.py");

/* ---------- 1) 数据完整性：手册 ---------- */
console.log("=== 1) 知识手册数据（KB_MANUAL）===");
ok(/const KB_MANUAL = \[/.test(kbData), "KB_MANUAL 数据层存在");
{
  const ids = [...kbData.matchAll(/^\s{4}id: "([a-z]+)", icon/gm)].map((m) => m[1]);
  ok(ids.length >= 6, "六大主题齐全（实际 " + ids.length + "）");
  ok(
    ["ds", "algo", "os", "net", "db", "js"].every((t) => ids.includes(t)),
    "主题覆盖：数据结构/算法/OS/网络/数据库/JS"
  );
  const items = (kbData.match(/^\s+\{ t: /gm) || []).length;
  ok(items >= 28, "手册条目 ≥28（实际 " + items + "）");
  const qas = (kbData.match(/^\s+\{ q: /gm) || []).length;
  ok(qas >= 6, "每个主题带面试问答（共 " + qas + " 条）");
}
ok(/KB_MANUAL|\{\{t\.items\.length\}\}|kbToggleTopic/.test(quiz), "quiz.js 引用了手册数据");

/* ---------- 2) 数据完整性：编程题与题库扩充 ---------- */
console.log("=== 2) 编程题与题库扩充 ====");
{
  const probs = [...kbData.matchAll(/^\s+id: "([a-z-]+)", title:/gm)].map((m) => m[1]);
  ok(probs.length === 10, "内置编程题 10 道（实际 " + probs.length + "）");
  ok(new Set(probs).size === probs.length, "编程题 id 无重复");
  ok((kbData.match(/hints: \[/g) || []).length === 10, "每题 3 条渐进提示");
  ok((kbData.match(/solution: "/g) || []).length === 10, "每题附参考实现");
  ok((kbData.match(/tests: \[/g) || []).length === 10, "每题带本地测试用例");
}
{
  const ids = [...quiz.matchAll(/id: "([a-z]+)-(\d+)"/g)].map((m) => m[1] + m[2]);
  ok(ids.length === 60, "选择题题库扩充至 60 题（实际 " + ids.length + "）");
  ok(new Set(ids).size === ids.length, "题库 id 无重复");
  const cats = {};
  ids.forEach((x) => {
    const c = x.replace(/\d+$/, "");
    cats[c] = (cats[c] || 0) + 1;
  });
  ok(Object.keys(cats).length === 5, "五个分类齐全");
  ok(
    Object.values(cats).every((n) => n >= 10),
    "每分类 ≥10 题（sql14/net14/os11/algo11/star10）"
  );
  ok(/v88 扩充/.test(quiz), "扩充块有版本注释可溯源");
}

/* ---------- 3) 页面结构：合并而非新增页面 ---------- */
console.log("=== 3) quiz 页结构与路由口径 ====");
ok((html.match(/data-page="quiz"/g) || []).length === 1, "仍只有一个 quiz 页（合并，不新增页面）");
ok(
  (html.match(/class="sb-item" href="#\/quiz" data-nav="quiz"/g) || []).length === 1,
  "侧栏入口唯一（窄屏底栏另有入口不计）"
);
ok(/data-ic="quiz">📚<\/span> 知识库/.test(html), "侧栏更名「知识库」");
ok(/📚<\/span> 知识库<\/h2>/.test(html), "页头标题改为知识库");
ok(/页面内实练（本地测试 \+ AI 逐步检测）/.test(html), "页头描述覆盖三大板块");
ok(/data-quiz="manual"/.test(html) && /data-quiz="lab"/.test(html), "手册与实练两个页签在场");
ok(/id="quiz-pane-manual"/.test(html) && /id="quiz-pane-lab"/.test(html), "两个新 pane 容器在场");
ok(
  /quiz-pane-manual"><\/div>\s*<div class="quiz-pane" id="quiz-pane-lab" hidden/.test(html),
  "默认页签是手册（manual 不带 hidden）"
);
ok(/data-quiz="learn"/.test(html) && /id="quiz-pane-learn" hidden/.test(html), "原知识点学习页签保留");
ok(/data-quiz="exam"/.test(html), "限时小测页签保留");
ok(/\["manual", "lab", "learn", "exam", "stats", "wrong", "fav"\]/.test(quiz), "switchQuizTab 收录全部 7 个页签");
ok(/quiz: "知识库"/.test(rd("frontend/js/core/router.js")), "路由标题改「知识库」");
ok(/label: "知识库"/.test(rd("frontend/js/core/command.js")), "命令面板同步更名");

/* ---------- 4) 引擎与编辑器 ---------- */
console.log("=== 4) 编程实练引擎 ====");
ok(/function ensureLabPane\(/.test(quiz), "lab pane 惰性渲染（编辑器内容不被页签切换覆盖）");
ok(/if \(!pane\.childElementCount\) pane\.innerHTML/.test(quiz), "ensureLabPane 只在空时重建");
ok(/function kbEditorKeydown\(/.test(quiz), "编辑器键盘处理存在");
ok(/e\.key === "Tab"[\s\S]{0,120}preventDefault/.test(quiz), "Tab 被拦截为缩进（不跳出编辑器）");
ok(/e\.ctrlKey \|\| e\.metaKey\) && e\.key === "Enter"/.test(quiz), "Ctrl/⌘+Enter 快捷运行");
ok(/function kbRunTests\(/.test(quiz), "本地测试运行器存在");
ok(/new Function\(ta\.value \+ "\\n;return typeof "/.test(quiz), "用户代码经 new Function 编译执行");
ok(/function kbDeepEq\(/.test(quiz), "用例深比较存在");
ok(/labDone\[p\.id\] = true; labSaveDone\(\)/.test(quiz), "全过用例落盘通过状态（fm_lab）");
ok(/store\.get\("fm_lab", \{\}\)/.test(quiz), "通过状态从 store 恢复");
ok(/function kbLocalAudit\(/.test(quiz), "无模型时的本地静态检查兜底存在");
ok(/非 AI 结论/.test(quiz), "兜底检查明确标注「非 AI 结论」——口径诚实");
ok(/assistantReady\(\)/.test(quiz) && /fmApi\.codeCheck\(/.test(quiz), "AI 检测走 fmApi 且先探活模型");
ok(/labState\.aiBusy/.test(quiz) && /btn\.disabled = true/.test(quiz), "AI 检测防重入（busy 时禁用按钮）");
ok(/kbShowHint|hintsShown/.test(quiz), "提示渐进揭示（先提示后答案）");
ok(/lab-solution/.test(quiz) && /先自己试，再看答案/.test(quiz), "参考实现折叠默认不可见");

/* ---------- 5) 样式与规范 ---------- */
console.log("=== 5) 样式层 ====");
ok(/⑩ 知识库（v88）/.test(css), "样式块有版本注释");
ok(/\.lab-editor \{/.test(css) && /var\(--mono\)/.test(css), "编辑器等宽字体");
ok(/\.lab-problem:hover \{ border-color: var\(--ink\); \}/.test(css), "hover 只动描边（规矩不破）");
{
  const sec = css.slice(css.indexOf("⑩ 知识库"));
  ok(!/box-shadow/.test(sec), "新样式零投影");
  ok(/max-width: 720px/.test(sec), "窄屏回落规则在场");
}

/* ---------- 6) API 通道 ---------- */
console.log("=== 6) 前后端通道 ====");
ok(/async codeCheck\(problem, code, onDelta, onMeta, signal\)/.test(api), "fmApi.codeCheck 存在");
ok(/\/api\/kb\/codecheck/.test(api), "端点路径正确");
ok(/err\.code = "quota"/.test(api), "429 区分「额度」错误");
ok(/json\.meta/.test(api), "流首 meta 帧解析（模型名上屏）");
ok(/\[DONE\]/.test(api), "SSE 终止帧处理");

/* ---------- 7) 后端联动 ---------- */
console.log("=== 7) 后端 codecheck ====");
ok(/@app\.post\("\/api\/kb\/codecheck"\)/.test(mainPy), "后端端点注册");
ok(/class CodeCheckIn\(BaseModel\)/.test(mainPy), "入参模型（长度闸门）");
ok(
  /codecheck_mod\.user_limiter if user is not None else codecheck_mod\.anon_limiter/.test(mainPy),
  "访客 / 登录双额度"
);
ok(/temperature=0\.2/.test(mainPy), "检测低温采样（判定的确定性）");
ok(/"mode": "codecheck"/.test(mainPy), "meta 标注模式");
ok(/校验顺序|if not llm_ready/.test(mainPy), "llm 探活在场");
ok(/DbRateLimiter\(QUOTA_ANON\["per_min"\]/.test(codecheckPy), "复用落库限流器（镜像多进程共账）");
ok(/QUOTA_ANON = \{"per_min": 3, "per_day": 15\}/.test(codecheckPy), "访客额度独立且更紧（3/分钟 15/天）");
ok(/QUOTA_USER = \{"per_min": 6, "per_day": 60\}/.test(codecheckPy), "登录额度放宽");
ok(/MAX_CODE_LEN = 8000/.test(codecheckPy), "代码长度上限");
ok(/禁止臆造/.test(codecheckPy), "提示词要求「禁止臆造代码里没有的行为」");
ok(/逐步|逐段/.test(codecheckPy), "提示词要求逐段拆解");
ok(/(400, 422)/.test(testPy), "超长输入断言覆盖 pydantic 与显式两条闸门");

/* ---------- 8) 交付一致性 ---------- */
console.log("=== 8) 交付一致性 ====");
ok((html.match(/data-page="/g) || []).length >= 13, "页面容器完整（13 个 app-page 含 dashboard）");

console.log("\n结果：" + pass + " 通过，" + fail + " 失败（知识库合并 · test-v88）");
process.exit(fail ? 1 : 0);
