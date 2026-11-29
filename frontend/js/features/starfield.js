/* ============================================================
 * 封面星流（v86）
 * ------------------------------------------------------------
 * 一整片星空接管落地页：首屏是一座螺旋星系，往下滚时绕 X 轴
 * 翻转、散成两侧星轨给正文让位，走到收尾处星群沿笔画聚成 ∞，
 * 再由页脚散回尘埃。星点的分布、辉光、镜头光晕来自 starflow
 * （MIT，见 js/vendor/starflow-LICENSE.txt），本文件只负责
 * 「量 DOM、算进度」，阻尼与混合都在引擎里。
 *
 * 三条纪律：
 *   ① 没有 WebGL 或没有引擎：画一张同构图的静态星图，不空着；
 *   ② prefers-reduced-motion：构图保留，动画定格（引擎自带）；
 *   ③ 落地页不在屏：停帧，别让后台的 rAF 白烧 GPU。
 * ============================================================ */
(function initStarfield() {
  "use strict";

  const cv = document.querySelector("#view-landing .lp-starfield");
  if (!cv) return;
  const Engine = window.Starflow;
  if (!Engine || typeof Engine.createAstraScene !== "function") return;

  const view = cv.closest(".view");
  /* jsdom 与老浏览器没有 matchMedia：给一个恒不匹配的空壳，
   * 免得装饰层在加载期抛错，连带把后面的模块全带停 */
  const mq = (q) =>
    typeof window.matchMedia === "function"
      ? window.matchMedia(q)
      : { matches: false, addEventListener: null, removeEventListener: null };
  const narrowQuery = mq("(max-width: 720px)");
  const reduceQuery = mq("(prefers-reduced-motion: reduce)");

  /* ∞：两条闭合曲线在正中相交。viewBox 定宽高比，采样由引擎做 */
  const INF_PATH = "M 100 50 C 100 20 40 20 40 50 C 40 80 100 80 100 50 C 100 20 160 20 160 50 C 160 80 100 80 100 50";
  const INF_VIEWBOX = [0, 0, 200, 100];

  /* 静水区：这些元素所在的矩形里星点衰减到一成，保证字比星重 */
  const QUIET_SELECTOR = [
    "#view-landing .hero-title",
    "#view-landing .hero-sub",
    "#view-landing .hero-cta",
    "#view-landing .hero-kbd-hint",
    "#view-landing .fm-voice-cap",
    "#view-landing .landing-section-head",
    "#view-landing .lp-cta-title",
    "#view-landing .lp-cta-sub",
    "#view-landing .lp-devfoot",
  ].join(",");

  let scene = null;
  let samples = null;
  let theme = "";
  let still = false;
  let frame = 0;
  let paused = false;
  let quietNodes = [];
  let cueNode = null;
  let cueSamples = null;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (v, a, b) => {
    const t = clamp01((v - a) / (b - a || 1));
    return t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a + (b - a) * t;

  function readTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  /* ---------- 配置：两套主题各一套口径 ---------- */
  function sceneConfig(mode) {
    const dark = mode === "dark";
    const narrow = narrowQuery.matches;
    return {
      /* 暗色走深空（加性混合 + 辉光），亮色走纸面墨点（常规合成、关辉光）。
       * 浅底上做加性混合等于什么都不画，这一档必须在引擎里换掉 */
      mode: dark ? "dark" : "ink",
      background: dark ? "#131311" : "#fcfaf8",
      quality: dark ? (narrow ? "lite" : "full") : "none",
      bloomIntensity: dark ? 0.5 : 0,
      bloomRadius: 0.5,
      bloomThreshold: 0.18,
      intensity: dark ? 1.24 : 1.62,
      ambientColor: dark ? "#26343a" : "#000000",
      ambientOpacity: dark ? 0.42 : 0,
      vignette: dark ? 1 : 0,
      autoRotate: false,
      pointerRepel: !narrow,
      scrollEffects: true,
      reducedMotion: reduceQuery.matches,
      /* 入场只用 1.6s：这是落地页，不是发布片头 */
      introDuration: 1.6,
      /* 聚形时星带的宽度倍率：默认 1 是一团雾，压到 .32 才看得出笔画 */
      shapeScatter: 0.32,
      shapeBrightRetention: 0.8,
      /* 星系压在中线偏下：上面留给标题，下面正好被面试面板盖住核 */
      center: [0, -0.14],
      fillX: 0.95,
      fillY: 0.95,
    };
  }

  function fieldOptions(mode) {
    const dark = mode === "dark";
    const narrow = narrowQuery.matches;
    if (narrow) {
      /* 手机上少一个数量级的粒子，尺寸相应放大，免得糊成一团 */
      return {
        starCount: dark ? 2000 : 2200,
        size: dark ? 2.2 : 1.5,
        scatter: 0.035,
        backgroundRatio: 0.08,
        rotationDepth: 1.1,
        palette: dark ? "mirror" : "ink",
      };
    }
    return dark
      ? { starCount: 4600, size: 2.05, scatter: 0.041, backgroundRatio: 0.12, rotationDepth: 1.4, palette: "mirror" }
      : { starCount: 5600, size: 1.3, scatter: 0.03, backgroundRatio: 0.08, rotationDepth: 1.2, palette: "ink" };
  }

  /* ---------- 量 DOM：元素位置只在 resize / 字体就绪时重算 ---------- */
  function measure() {
    const top = window.scrollY;
    quietNodes = Array.prototype.map.call(document.querySelectorAll(QUIET_SELECTOR), (el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top + top, left: r.left, width: r.width, height: r.height };
    });
    /* 收尾聚形的落点：CTA 面板上方那条空档。面板是实底色，
     * 形状要是压在面板底下就一点也看不见，所以量的是「面板上沿到本节顶部」这一段 */
    const end = document.querySelector("#view-landing #landing-end");
    const card = end && end.querySelector(".landing-cta");
    if (end && card) {
      const re = end.getBoundingClientRect();
      const rc = card.getBoundingClientRect();
      cueNode = { top: re.top + top, band: Math.max(0, rc.top - re.top), left: re.left, width: re.width };
    } else {
      cueNode = null;
    }
  }

  /* ---------- 每帧只算数字，不读样式 ---------- */
  function inputs() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const y = window.scrollY;
    const docHeight = document.documentElement.scrollHeight;
    const narrow = vw < 720;

    /* 散开距离跟着一屏走：小屏滚得少，大屏滚得多，观感一致 */
    const disperse = Math.max(560, vh * 0.92);
    const progress = y / disperse;
    const scatterProgress = smooth(y, disperse * 0.12, disperse * 0.95);
    const tiltProgress = clamp01(y / disperse);

    /* 星轨贴边的宽度：正文列之外才是星星的地盘 */
    const contentBounds = narrow ? { left: 0.06, right: 0.94 } : { left: 0.19, right: 0.81 };

    /* 中段密集文字区把整体亮度压下来，收尾聚形时再亮回去 */
    const endTop = cueNode ? cueNode.top : docHeight - vh * 2.1;
    let starsOpacity = 1;
    starsOpacity = mix(starsOpacity, 0.74, smooth(y, vh * 0.7, vh * 1.7));
    starsOpacity = mix(starsOpacity, 1, smooth(y, endTop - vh * 0.5, endTop + vh * 0.3));
    starsOpacity = mix(starsOpacity, 0.34, smooth(y, docHeight - vh * 1.15, docHeight - vh * 0.75));

    /* 静水区：只留屏幕上最大的四块，NDC 中心 + 半宽 */
    const quiet = [];
    for (let i = 0; i < quietNodes.length; i += 1) {
      const b = quietNodes[i];
      const top = b.top - y;
      if (top > vh || top + b.height < 0 || !b.width) continue;
      quiet.push({
        area: b.width * b.height,
        box: {
          cx: ((b.left + b.width / 2) / vw) * 2 - 1,
          cy: 1 - ((top + b.height / 2) / vh) * 2,
          hx: ((b.width / 2) * 1.06 / vw) * 2,
          hy: ((b.height / 2) * 1.7 / vh) * 2,
        },
      });
    }
    quiet.sort((a, b) => b.area - a.area);
    const boxes = quiet.slice(0, 4).map((q) => q.box);

    /* ∞：只有走到收尾才成形，离开就散 */
    let shape = { strength: 0 };
    if (cueNode && cueSamples && cueNode.band > 0) {
      const band = cueNode.band;
      const top = cueNode.top - y;
      const entered = (vh - top) / (vh + band);
      const strength = smooth(entered, 0.26, 0.46) * (1 - smooth(entered, 0.72, 0.92));
      if (strength > 0.001) {
        const width = Math.min(vw * 0.4, Math.max(band * 2.1, 260));
        const height = width / 2;
        shape = {
          id: "inf",
          samples: cueSamples,
          strength,
          centerNdc: [0, 1 - ((top + band / 2) / vh) * 2],
          sizeNdc: [(width / vw) * 2, (height / vh) * 2],
        };
      }
    }

    return { progress, tiltProgress, scatterProgress, contentBounds, starsOpacity, quiet: boxes, shape };
  }

  function update() {
    frame = 0;
    if (!scene || still || paused) return;
    scene.setScroll(inputs());
  }

  function schedule() {
    /* 静态帧与停帧都不排帧：排了也是一进去就返回，白占一次 rAF */
    if (frame || still || paused) return;
    frame = window.requestAnimationFrame(update);
  }

  /* ---------- 无 WebGL：同一构图的 2D 星图 ---------- */
  function paintStill() {
    still = true;
    const mode = readTheme();
    const options = Object.assign(fieldOptions(mode), { mode: mode === "dark" ? "dark" : "ink", background: mode === "dark" ? "#131311" : "#fcfaf8" });
    try {
      Engine.renderStaticFallback(cv, { type: "galaxy" }, options);
    } catch (e) {
      cv.style.display = "none";
    }
  }

  /* ---------- 启动 / 换主题 ---------- */
  function boot() {
    theme = readTheme();
    still = false;
    if (!Engine.detectWebGL()) {
      paintStill();
      return;
    }
    try {
      scene = Engine.createAstraScene(cv, sceneConfig(theme));
      samples = Engine.createShapeSamples([INF_PATH], INF_VIEWBOX);
      cueSamples = samples;
      scene.setSource({ type: "galaxy" }, fieldOptions(theme));
      measure();
      update();
    } catch (e) {
      scene = null;
      paintStill();
    }
  }

  function dispose() {
    if (!scene) return;
    try {
      scene.dispose();
    } catch (e) {
      /* 引擎已在销毁流程里，忽略重复释放 */
    }
    scene = null;
  }

  function rebuild() {
    dispose();
    if (still) paintStill();
    else boot();
  }

  /* ---------- 落地页在屏才跑 ---------- */
  function watchView() {
    if (!view) return;
    const apply = () => {
      const next = view.classList.contains("active");
      if (next === !paused) return;
      paused = !next;
      if (scene) scene.setPaused(paused);
      if (!paused) {
        measure();
        schedule();
        if (still) paintStill();
      }
    };
    new MutationObserver(apply).observe(view, { attributes: true, attributeFilter: ["class"] });
    apply();
  }

  function watchTheme() {
    new MutationObserver(() => {
      const next = readTheme();
      if (next === theme) return;
      theme = next;
      rebuild();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", () => {
    if (still) paintStill();
    measure();
    schedule();
  });
  if (reduceQuery.addEventListener) {
    reduceQuery.addEventListener("change", () => {
      if (scene) scene.setConfig({ reducedMotion: reduceQuery.matches });
    });
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measure();
      schedule();
    });
  }

  boot();
  watchTheme();
  watchView();
  schedule();
})();
