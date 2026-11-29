/* v86 · 封面星流：整页滚动叙事（不升版，仍是 1.0.0）
 *
 * v85 那版是自研的 32k 粒子着色器，只管封面那一块；这一版换成 starflow
 * （MIT）的星群引擎，星星跟着滚动走完整页：首屏螺旋星系 → 绕 X 轴翻转、
 * 散成两侧星轨给正文让位 → 收尾处沿笔画聚成 ∞ → 落进 CTA 面板前散回星尘。
 *
 * 断言分八组：
 * ① 结构：画布在落地页里、只做装饰、脚本顺序（引擎在前、控制层在后）
 * ② 引擎：本地 vendor + 许可证，不外链 CDN；旧的 32k 着色器已拆干净
 * ③ 静水区：正文矩形喂给引擎，盒内星点衰减
 * ④ 聚形：落点是「CTA 面板上方的空档」（面板是实底色，压在下面就白做）
 * ⑤ 主题：暗色深空 / 亮色纸面墨点，两套口径都在配置里
 * ⑥ 性能：落地页不在屏就停帧、窄屏减量、reduced-motion 定格
 * ⑦ 降级：无 WebGL 退成同构图 2D 星图
 * ⑧ 层级：画布是 fixed + z-index 0，正文必须逐块抬到它之上（含页脚）
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const rd = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) {
    pass++;
    console.log("  ✅ " + name);
  } else {
    fail++;
    console.log("  ❌ " + name);
  }
}

const indexHtml = rd("frontend/index.html");
const starfield = rd("frontend/js/features/starfield.js");
const appfx = rd("frontend/js/features/appfx.js");
const manifest = JSON.parse(rd("frontend/build-manifest.json"));
const css = rd("frontend/css/tech-layer.css").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(cssText, selector) {
  const i = cssText.indexOf(selector + " {");
  if (i < 0) return "";
  const j = cssText.indexOf("}", i);
  return cssText.slice(i, j + 1);
}

/* ---------- ① 结构 ---------- */
const cvAt = indexHtml.indexOf('class="lp-starfield"');
ok(cvAt > 0, "落地页里有星流画布");
ok(cvAt > 0 && indexHtml.slice(cvAt, cvAt + 140).includes('aria-hidden="true"'), "画布是装饰层，不进阅读顺序");
ok(
  indexHtml.slice(0, cvAt).lastIndexOf('id="view-landing"') > indexHtml.slice(0, cvAt).lastIndexOf('id="view-app"'),
  "画布挂在落地页视图里，不跟着应用页跑"
);
ok(starfield.indexOf('document.querySelector("#view-landing .lp-starfield")') > 0, "控制层按落地页作用域取画布");
const vendorAt = indexHtml.indexOf("js/vendor/starflow.iife.js");
const ctrlAt = indexHtml.indexOf("js/features/starfield.js");
const appAt = indexHtml.indexOf("js/features/appfx.js");
ok(vendorAt > 0 && ctrlAt > vendorAt && appAt > ctrlAt, "脚本顺序：引擎 → 控制层 → appfx");
ok(
  starfield.indexOf("if (!Engine || typeof Engine.createAstraScene") > 0 && starfield.indexOf("if (!cv) return") > 0,
  "缺画布或缺引擎就静默退出，不抛错连累其他交互"
);

/* ---------- ② 引擎与许可 ---------- */
const vendorFile = path.join(ROOT, "frontend/js/vendor/starflow.iife.js");
ok(fs.existsSync(vendorFile), "引擎产物在本仓库里（vendor）");
ok(fs.existsSync(path.join(ROOT, "frontend/js/vendor/starflow-LICENSE.txt")), "随包附许可证，MIT 的署名义务");
ok(
  !/<script[^>]*src="https?:\/\//.test(indexHtml.slice(0, indexHtml.indexOf("</head>"))),
  "首屏不引外链脚本，离线也能跑"
);
const vendorSize = fs.statSync(vendorFile).size;
ok(vendorSize > 400000 && vendorSize < 900000, "引擎体积在预期区间（含 three，未做二次裁剪）");
ok(!/function initGalaxy\(\)/.test(appfx), "旧的 32k 粒子着色器已整段拆除");
ok(!/gl_VertexID/.test(appfx), "不再自己写 GLSL，位置推导交给引擎");
const order = manifest.jsLoadOrder;
ok(
  order.indexOf("js/vendor/starflow.iife.js") > -1 &&
    order.indexOf("js/features/starfield.js") > order.indexOf("js/vendor/starflow.iife.js"),
  "拼接清单按同一顺序登记，演示包不会漏掉引擎"
);
const demo = rd("public/futuremirror-demo.html");
ok(/var Starflow=/.test(demo), "演示包已内联引擎");
ok(/initStarfield/.test(demo), "演示包已内联控制层");

/* ---------- ③ 静水区 ---------- */
ok(
  /QUIET_SELECTOR/.test(starfield) && /hero-title/.test(starfield) && /lp-cta-title/.test(starfield),
  "静水区覆盖标题、副标题、CTA 文案"
);
ok(/quiet\.sort\(\(a, b\) => b\.area - a\.area\)/.test(starfield), "只取面积最大的几块，框一多边界会碎");
ok(/quiet\.slice\(0, 4\)\.map\(\(q\) => q\.box\)/.test(starfield), "每帧最多喂四块，uniform 有定长");
ok(/hy: \(\(b\.height \/ 2\) \* 1\.7 \/ vh\) \* 2/.test(starfield), "竖直方向多留一截：行距下沿也要干净");
ok(/if \(top > vh \|\| top \+ b\.height < 0 \|\| !b\.width\) continue;/.test(starfield), "不在屏的框不参与计算");
ok(/contentBounds = narrow \? \{ left: 0\.06, right: 0\.94 \}/.test(starfield), "窄屏星轨贴得更靠边，正文列不放星");

/* ---------- ④ 聚形 ---------- */
ok(/const INF_PATH = "M 100 50 C/.test(starfield), "∞ 是两条闭合贝塞尔在正中相交");
ok(/Engine\.createShapeSamples\(\[INF_PATH\], INF_VIEWBOX\)/.test(starfield), "形状采样交给引擎，滚动时只换数据");
ok(
  /const card = end && end\.querySelector\("\.landing-cta"\);/.test(starfield) &&
    /band: Math\.max\(0, rc\.top - re\.top\)/.test(starfield),
  "落点量的是「CTA 面板上沿到本节顶部」这条空档"
);
ok(!/centerNdc: \[\(\(cueNode\.left/.test(starfield), "不再按面板中心摆位——面板是实底色，压在下面等于没画");
ok(
  /const width = Math\.min\(vw \* 0\.4, Math\.max\(band \* 2\.1, 260\)\);/.test(starfield),
  "尺寸锁在空档里，别顶到面板"
);
ok(
  /const strength = smooth\(entered, 0\.26, 0\.46\) \* \(1 - smooth\(entered, 0\.72, 0\.92\)\);/.test(starfield),
  "成形与消散各有一段缓动，滚到底时已经散回星尘"
);
ok(/shapeScatter: 0\.32/.test(starfield), "星带宽度压到三成，笔画才看得出——默认值是一团雾");
ok(/if \(strength > 0\.001\)/.test(starfield), "强度归零就退回散开态，不留一个空形状");

/* ---------- ⑤ 主题 ---------- */
ok(/mode: dark \? "dark" : "ink"/.test(starfield), "暗色走深空、亮色走纸面墨点");
ok(/background: dark \? "#131311" : "#fcfaf8"/.test(starfield), "画布不透传页面底色，清屏色自带");
ok(/bloomIntensity: dark \? 0\.5 : 0/.test(starfield), "亮色关辉光：浅底上加性混合等于不画");
ok(/quality: dark \? \(narrow \? "lite" : "full"\) : "none"/.test(starfield), "亮色不需要后处理，直接省掉整条链");
ok(/vignette: dark \? 1 : 0/.test(starfield), "暗角只属于深空");
ok(/ambientColor: dark \? "#26343a" : "#000000"/.test(starfield), "暗色环境光偏青，和强调色同族");
ok(/palette: dark \? "mirror" : "ink"/.test(starfield), "两套色板各归各的主题");
const lightCv = rule(css, ':root:not([data-theme="dark"]) #view-landing .lp-starfield');
ok(/filter:\s*none/.test(lightCv), "亮色不做模糊：糊了就是噪点");

/* ---------- ⑥ 性能 ---------- */
ok(/paused = !next;/.test(starfield) && /scene\.setPaused\(paused\)/.test(starfield), "落地页不在屏就停帧");
ok(/attributeFilter: \["class"\]/.test(starfield), "只盯视图切换的 class，不全局监听 DOM");
ok(/starCount: dark \? 2000 : 2200/.test(starfield), "窄屏少一个数量级的粒子");
ok(/reducedMotion: reduceQuery\.matches/.test(starfield), "reduced-motion 从系统设置一路传进引擎");
ok(/scene\.setConfig\(\{ reducedMotion: reduceQuery\.matches \}\)/.test(starfield), "系统设置中途变了也跟");
ok(/pointerRepel: !narrow/.test(starfield), "触屏不做斥力，手指位置不是光标");
ok(/frame = 0;\n\s{4}if \(!scene \|\| still \|\| paused\) return;/.test(starfield), "停帧时不再算数字");
ok(/window\.addEventListener\("scroll", schedule, \{ passive: true \}\)/.test(starfield), "滚动监听被动，不卡合成");
ok(/introDuration: 1\.6/.test(starfield), "入场 1.6s，落地页不是发布会片头");

/* ---------- ⑦ 降级 ---------- */
ok(/if \(!Engine\.detectWebGL\(\)\) \{\n\s{6}paintStill\(\);/.test(starfield), "没有 WebGL 先判再建场");
ok(
  /Engine\.renderStaticFallback\(cv, \{ type: "galaxy" \}, options\)/.test(starfield),
  "降级画同一构图的 2D 星图，不空着"
);
ok(
  /try \{\n\s{6}scene = Engine\.createAstraScene/.test(starfield) &&
    /catch \(e\) \{\n\s{6}scene = null;\n\s{6}paintStill\(\);/.test(starfield),
  "建场失败也走降级，不白屏"
);
ok(/if \(still\) paintStill\(\);/.test(starfield), "降级态下换主题 / 改尺寸要重画，否则停在旧底色");

/* ---------- ⑧ 层级 ---------- */
ok(/^#view-landing \{\n\s{2}background: transparent;/m.test(css), "落地页底色让给画布，否则纸色会盖死它");
const cvRule = rule(css, "#view-landing .lp-starfield");
ok(/position:\s*fixed/.test(cvRule) && /inset:\s*0/.test(cvRule), "画布铺满视口：整页叙事不能只在首屏");
ok(/pointer-events:\s*none/.test(cvRule), "画布不接事件，按钮照常点");
ok(/z-index:\s*0/.test(cvRule), "画布在内容之下");
const liftAt = css.indexOf("#view-landing > .landing-hero");
const lift = liftAt < 0 ? "" : css.slice(liftAt, css.indexOf("}", liftAt) + 1);
ok(/position:\s*relative/.test(lift) && /z-index:\s*1/.test(lift), "正文逐块抬到画布之上");
ok(
  /\.site-foot \{/.test(css.slice(liftAt, css.indexOf("}", liftAt) + 40)),
  "页脚也在抬升名单里（fixed 画布会盖住静态块）"
);
ok(/\.landing-nav \{\n\s{2}z-index: 60;/.test(css), "导航条在画布之上，不留半透明缝");
ok(/@media print \{[\s\S]{0,120}\.lp-starfield \{\n\s{4}display: none;/.test(css), "打印时不画星，省墨");

console.log("\n结果：" + pass + " 通过，" + fail + " 失败（封面星流 · test-v86）");
process.exit(fail === 0 ? 0 : 1);
