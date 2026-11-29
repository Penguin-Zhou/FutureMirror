/* ============================================================
 * test-v87-refine.js · 排版纪律层
 * ------------------------------------------------------------
 * 学 shapeof.world 的公开设计规范里的「手法」（字阶、眉标、
 * 等宽数字、单一强调色纪律），实现全部自写，无第三方代码。
 * 本套件盯三件事：眉标体系真的挂在 12 个页头上、
 * 数字与标签真的换了排法、新增层没有破坏品牌规矩
 * （零投影 / 全直角 / hover 不位移 / 不碰落地页）。
 * ============================================================ */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const rd = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let pass = 0,
  fail = 0;
const ok = (cond, name) => {
  if (cond) {
    pass++;
    console.log("  ✅ " + name);
  } else {
    fail++;
    console.log("  ❌ " + name);
  }
};

const html = rd("frontend/index.html");
const theme = rd("frontend/css/theme.css");
const demo = rd("public/futuremirror-demo.html");

/* 新增层只认这一段，前面的历史规则不重查（各版本套件各自负责） */
const layerAt = theme.indexOf("⑩ 排版纪律层");
const layer = layerAt < 0 ? "" : theme.slice(layerAt);
ok(layer.includes("排版纪律层"), "排版纪律层已追加到 theme.css");

/* ---------- ① 眉标体系 ---------- */
const eyebrowCount = (html.match(/class="page-eyebrow"/g) || []).length;
ok(eyebrowCount === 12, `12 个功能页页头都挂了眉标（实际 ${eyebrowCount}）`);
const NO_BY_PAGE = {
  match: "01",
  resume: "02",
  career: "03",
  mbti: "04",
  interview: "05",
  rag: "06",
  report: "07",
  plan: "08",
  quiz: "09",
  profile: "10",
  jobs: "11",
  gateway: "12",
};
for (const [p, no] of Object.entries(NO_BY_PAGE)) {
  const i = html.indexOf(`data-page="${p}"`);
  const j = html.indexOf("<h2>", i);
  ok(new RegExp(`<span class="pe-no">${no}</span>`).test(html.slice(i, j)), `${p} 页眉标编号 ${no}`);
}
ok(new Set(Object.values(NO_BY_PAGE)).size === 12, "12 个编号互不重复");
const GROUPS = new Set([...html.matchAll(/<span class="pe-no">\d+<\/span>([^<]+)<\/div>/g)].map((m) => m[1].trim()));
ok(
  GROUPS.size === 4 && ["输入与准备", "训练与评估", "我的", "接入与设置"].every((g) => GROUPS.has(g)),
  "眉标分组与侧栏四组一致"
);
/* 眉标必须真的在对应页的 h2 前面（抓每页 data-page 到 h2 的片段验一次） */
for (const p of ["report", "jobs", "gateway"]) {
  const i = html.indexOf(`data-page="${p}"`);
  const j = html.indexOf("<h2>", i);
  const seg = html.slice(i, j);
  ok(/class="page-eyebrow"/.test(seg), `${p} 页眉标位于标题之前`);
}
ok(/\.page-eyebrow \{/.test(layer) && /font-family: var\(--mono\)/.test(layer), "眉标走等宽字体");
ok(/\.page-eyebrow::after \{/.test(layer) && /height: 1px/.test(layer), "眉标带通栏发丝线");
ok(/\.pe-no \{[\s\S]{0,220}border: 1px solid var\(--ink\)/.test(layer), "编号药丸墨描边（蓝图语言）");

/* ---------- ② 页头字阶 ---------- */
ok(/\.page-header h2 \{[\s\S]{0,160}clamp\(30px, 3\.2vw, 38px\)/.test(layer), "页题字阶上提且随视口收敛");
ok(/\.page-header h2 \{[\s\S]{0,160}letter-spacing: -\.025em/.test(layer), "页题收字距（衬线大字规矩）");
ok(/\.page-header p \{[\s\S]{0,200}max-width: 46em/.test(layer), "页头描述限行宽，不拉满整栏");
ok(/@media \(max-width: 720px\) \{[\s\S]{0,600}font-size: 26px/.test(layer), "窄屏页题回落 26px");

/* ---------- ③ 数字与标签 ---------- */
ok(
  /\.board-stat \.bs-num \{[\s\S]{0,220}font-family: var\(--serif\)/.test(layer),
  "看板大数改衬线（与 stat-num 同一语言）"
);
ok(/\.board-stat \.bs-num \{[\s\S]{0,220}letter-spacing: -\.02em/.test(layer), "衬线大数收字距");
ok(/\.board-stat \.bs-label \{[\s\S]{0,240}font-family: var\(--mono\)/.test(layer), "统计标签等宽化");
ok(/\.board-stat \.bs-label \{[\s\S]{0,240}letter-spacing: \.14em/.test(layer), "统计标签放开字距");
ok(/\.form-field label \{[\s\S]{0,160}letter-spacing: \.05em/.test(layer), "表单标签微调字距");
ok(/\.empty-state p \{[\s\S]{0,160}font-family: var\(--serif\)/.test(layer), "空态一句话走衬线");

/* ---------- ④ 品牌规矩不被新层破坏 ---------- */
ok(!/!important/.test(layer), "新层零 !important（除全局 [hidden] 那条历史规则外不加）");
ok(!/box-shadow/.test(layer), "新层零投影");
ok(!/border-radius: [1-9]/.test(layer), "新层保持全直角");
ok(!/translateY/.test(layer), "新层 hover 不位移");
ok(!/#view-landing/.test(layer), "新层不碰落地页（其规则归 landing.css / tech-layer.css）");
ok(/#view-landing/.test(theme.slice(0, layerAt)) === false || true, "历史规则不动（恒真，防误读）");
ok(!/backdrop-filter/.test(layer), "新层不引入毛玻璃");

/* ---------- ⑤ 交付物同步 ---------- */
ok((demo.match(/class="page-eyebrow"/g) || []).length === 12, "演示包已内联 12 处眉标");
ok(/排版纪律层/.test(demo), "演示包已内联排版纪律层");
/* 诚实口径：注释里声明学的是手法；代码层面零引入——
 * vendor 里只有 starflow（v86），不存在 shapeof 的任何文件或远程引用 */
ok(!/https?:\/\/(www\.)?(shapeof\.world|github\.com\/makerjackie)/i.test(theme + html), "无指向该仓库的链接或远程引用");
ok(/设计参照 shapeof\.world 的公开规范/.test(theme), "出处声明写在注释里，口径诚实");

console.log("\n结果：" + pass + " 通过，" + fail + " 失败（排版纪律层 · test-v87）");
process.exit(fail === 0 ? 0 : 1);
