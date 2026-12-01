/* ============================================================
 * rag-eval.js —— RAG 检索层离线评测（v89，技术文档「混合检索实证」数据源）
 *   评测集：docs/rag-eval.json（50 问 → 40 条知识库文档的唯一标准答案）
 *   指标  ：Recall@1 / Recall@3 / Recall@5 / MRR（标题精确匹配算命中）
 *   对比  ：
 *     A. BM25 单路      —— 复用生产 scoreAll，queryVec 传 null（纯词面）
 *     B. BM25 + hash 向量 —— 生产默认离线路（256 维 n-gram hashing + 余弦门限）
 *     两者共用同一套重排（rerank），差异只来自向量路的加入。
 *   运行  ：node scripts/rag-eval.js
 *   产物  ：stdout 汇总表 + docs/rag-eval-result.json（落盘供文档引用）
 *   口径  ：评测不修改任何生产代码路径；kb.js 以原样加载，只打桩
 *           localStorage / document / $（浏览器侧 UI 渲染与缓存壳）。
 * ============================================================ */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const stubs = `
  global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  global.window = global;
  global.document = { createElement: () => ({}), addEventListener: () => {} };
  global.$ = () => null;
`;
const src = fs.readFileSync(path.join(ROOT, "frontend/js/data/kb.js"), "utf8");
const M = new Function(
  stubs + src + `; return { KB, hybridRetrieve, scoreAll, tokenize, hashEmbed, rerank, RERANK_CFG, vecIndex, VEC_CFG };`
)();

const evalSet = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/rag-eval.json"), "utf8"));
const items = evalSet.items;
const titleSet = new Set(M.KB.map((e) => e.title));
const bad = items.filter((it) => !titleSet.has(it.title));
if (bad.length) {
  console.error("❌ 评测集存在 KB 中不存在的标准文档：");
  bad.forEach((it) => console.error("   " + it.title + " ← " + it.q));
  process.exit(1);
}
if (items.length !== 50) {
  console.error("❌ 评测集应为 50 题，实际 " + items.length + " 题");
  process.exit(1);
}

/* 生产同款打分：A 路 queryVec=null（BM25 单路），B 路走生产 hybridRetrieve（hash 混合） */
function run(mode) {
  const ranks = [];
  items.forEach((it) => {
    let hits;
    if (mode === "bm25") {
      const qTokens = M.tokenize(it.q);
      const pool = M.scoreAll(qTokens, null).slice(0, M.RERANK_CFG.topN);
      hits = M.rerank(it.q, pool).slice(0, 5);
    } else {
      hits = M.hybridRetrieve(it.q, 5);
    }
    const titles = hits.map((h) => (h.entry ? h.entry.title : h.title));
    ranks.push(titles.indexOf(it.title) + 1); // 0 = 未进 Top5
  });
  const at = (k) => ranks.filter((r) => r > 0 && r <= k).length / items.length;
  const mrr = ranks.reduce((s, r) => s + (r > 0 ? 1 / r : 0), 0) / items.length;
  return { ranks, r1: at(1), r3: at(3), r5: at(5), mrr };
}

const A = run("bm25");
const B = run("hybrid");

console.log("== RAG 检索评测（" + items.length + " 问 / " + M.KB.length + " 库）==");
console.log("");
console.log("  指标        BM25 单路   BM25+hash向量混合   增量");
console.log("  Recall@1     " + pct(A.r1) + "      " + pct(B.r1) + "                " + delta(A.r1, B.r1));
console.log("  Recall@3     " + pct(A.r3) + "      " + pct(B.r3) + "                " + delta(A.r3, B.r3));
console.log("  Recall@5     " + pct(A.r5) + "      " + pct(B.r5) + "                " + delta(A.r5, B.r5));
console.log(
  "  HitRate@3    " +
    pct(A.r3) +
    "      " +
    pct(B.r3) +
    "                " +
    delta(A.r3, B.r3) +
    "   （标准文档进入 Top3 的题数占比）"
);
console.log(
  "  MRR          " +
    A.mrr.toFixed(3) +
    "      " +
    B.mrr.toFixed(3) +
    "                " +
    (B.mrr - A.mrr >= 0 ? "+" : "") +
    (B.mrr - A.mrr).toFixed(3)
);
console.log("");

const misses = items.filter((it, i) => B.ranks[i] === 0).map((it, j) => ({ q: it.q, title: it.title }));
if (misses.length) {
  console.log("混合路 Top5 未命中的题（" + misses.length + "）：");
  misses.forEach((m) => console.log("  ✗ " + m.q + "  →  " + m.title));
}

function pct(x) {
  return (x * 100).toFixed(1) + "%";
}
function delta(a, b) {
  const d = b - a;
  return (d >= 0 ? "+" : "") + (d * 100).toFixed(1) + "pp";
}

/* 保留既有 MiniLM 结果（由 scripts/_sf/minilm-eval.js 合并写入，复跑本脚本不冲掉） */
let prevMinilm = null;
try {
  prevMinilm = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/rag-eval-result.json"), "utf8")).bm25PlusMinilm || null;
} catch (e) {
  /* 首次运行无结果文件 */
}

fs.writeFileSync(
  path.join(ROOT, "docs/rag-eval-result.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      questions: items.length,
      kbDocs: M.KB.length,
      bm25Only: {
        recallAt1: A.r1,
        recallAt3: A.r3,
        recallAt5: A.r5,
        mrr: +A.mrr.toFixed(4),
        hitRateAt1: A.r1,
        hitRateAt3: A.r3,
        hitRateAt5: A.r5,
      },
      bm25PlusHashVec: {
        recallAt1: B.r1,
        recallAt3: B.r3,
        recallAt5: B.r5,
        mrr: +B.mrr.toFixed(4),
        hitRateAt1: B.r1,
        hitRateAt3: B.r3,
        hitRateAt5: B.r5,
      },
      bm25PlusMinilm: prevMinilm,
      hybridMissTop5: misses.map((m) => m.q),
    },
    null,
    2
  )
);
console.log(
  "📄 结果已写入 docs/rag-eval-result.json" +
    (prevMinilm ? "（保留既有 MiniLM 档）" : "（MiniLM 档待 minilm-eval 合并）")
);
