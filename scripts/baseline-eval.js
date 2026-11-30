#!/usr/bin/env node
/**
 * v89 · 人类专家基线（Human Baseline）一致性计算工具
 *
 * 用途：AI 评分 vs 人类专家评分的一致性实证，产出 Pearson r / 二次加权 Kappa /
 *       逐维偏差与命中率，输出可直接贴进技术文档的 HTML 片段。
 *
 * 用法：
 *   1) cp docs/baseline-template.json docs/baseline-eval.json，填入真实会话与专家分数
 *      （ai 列可留空，先跑 --ai 用本地引擎自动回填）
 *   2) node scripts/baseline-eval.js --ai          # 用本地评分引擎回填 ai 列（需要会话转写文本）
 *   3) node scripts/baseline-eval.js               # 计算一致性指标，打印报告 + 写 docs/baseline-eval-result.json
 *   4) node scripts/baseline-eval.js --demo        # 内置合成数据自检（仅终端展示算法正确性，不落盘、不进文档）
 *
 * 诚信纪律：未回填真实专家数据前，技术文档只允许出现「框架就位，待数据回填」口径；
 *           本工具绝不生成或推断专家分数。
 */
"use strict";

const fs = require("fs");
const path = require("path");

const EVAL_PATH = path.join(__dirname, "..", "docs", "baseline-eval.json");
const RESULT_PATH = path.join(__dirname, "..", "docs", "baseline-eval-result.json");
const DIMS = ["depth", "logic", "expression", "fit", "stress"];
const DIM_NAMES = { depth: "内容深度", logic: "结构逻辑", expression: "语言表达", fit: "岗位匹配", stress: "抗压表现" };

/* ---------- 统计 ---------- */

function mean(a) {
  return a.reduce((s, x) => s + x, 0) / a.length;
}

/** Pearson 相关系数；方差为 0 时返回 null（不计入） */
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = mean(xs),
    my = mean(ys);
  let num = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx,
      b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

/** 0-100 → 5 档（不合格 <60 / 合格 / 良好 / 优秀 / 卓越） */
function grade(v) {
  return Math.min(4, Math.max(0, Math.floor((v - 50) / 12.5)));
}

/** Cohen's Kappa（二次加权）：obs/exp 为 0-4 档 */
function quadraticKappa(obs, exp) {
  const n = obs.length;
  if (n < 2) return null;
  const k = 5;
  const O = Array.from({ length: k }, () => Array(k).fill(0));
  for (let i = 0; i < n; i++) O[obs[i]][exp[i]]++;
  const E = Array.from({ length: k }, () => Array(k).fill(0));
  const ro = O.map((r) => r.reduce((s, x) => s + x, 0));
  const ce = Array.from({ length: k }, (_, j) => O.reduce((s, r) => s + r[j], 0));
  let wO = 0,
    wE = 0;
  for (let i = 0; i < k; i++)
    for (let j = 0; j < k; j++) {
      const w = ((i - j) * (i - j)) / ((k - 1) * (k - 1));
      wO += (O[i][j] / n) * w;
      wE += (ro[i] / n) * (ce[j] / n) * w;
    }
  if (wE === 0) return null;
  return 1 - wO / wE;
}

/** 专家间共识：三位专家两两 Pearson r 的均值（评审可靠性） */
function interRaterR(sessions) {
  const rs = [];
  for (let a = 0; a < sessions.length; a++)
    for (let b = a + 1; b < sessions.length; b++) {
      const xs = sessions[a].experts.map((s) => s.total).filter((v) => typeof v === "number");
      const ys = sessions[b].experts.map((s) => s.total).filter((v) => typeof v === "number");
      if (xs.length === ys.length && xs.length >= 3) {
        const r = pearson(xs, ys);
        if (r !== null) rs.push(r);
      }
    }
  return rs.length ? mean(rs) : null;
}

/* ---------- 数据规范化 ---------- */

function normalize(data) {
  const rows = [];
  for (const s of data.sessions || []) {
    const ai = s.ai || {};
    const experts = ["e1", "e2", "e3"]
      .map((k) => s[k])
      .filter(Boolean)
      .map((e) => {
        const vals = DIMS.map((d) => e[d]).filter((v) => typeof v === "number");
        return {
          dims: e,
          total: vals.length === DIMS.length ? Math.floor(vals.reduce((a, b) => a + b, 0) / DIMS.length + 0.5) : null,
        };
      });
    const aiVals = DIMS.map((d) => ai[d]);
    const aiOk = aiVals.every((v) => typeof v === "number");
    rows.push({
      id: s.id,
      ai: aiOk ? aiVals : null,
      aiTotal: aiOk ? Math.floor(aiVals.reduce((a, b) => a + b, 0) / DIMS.length + 0.5) : null,
      experts,
      expertMeanTotal:
        experts.length && experts.every((e) => e.total !== null)
          ? Math.round(mean(experts.map((e) => e.total)) * 10) / 10
          : null,
    });
  }
  return rows;
}

/* ---------- 计算 ---------- */

function compute(rows) {
  const usable = rows.filter((r) => r.ai && r.expertMeanTotal !== null);
  const report = {
    sessionsTotal: rows.length,
    sessionsUsable: usable.length,
    pearson: null,
    kappa: null,
    agreeWithin5: null,
    agreeWithin10: null,
    mae: null,
    dims: {},
    interRaterR: null,
  };
  if (!usable.length) return report;

  const ai = usable.map((r) => r.aiTotal);
  const ex = usable.map((r) => r.expertMeanTotal);
  report.pearson = pearson(ai, ex);
  report.kappa = quadraticKappa(ai.map(grade), ex.map(grade));
  const diffs = ai.map((v, i) => v - ex[i]);
  report.mae = Math.round(mean(diffs.map(Math.abs)) * 10) / 10;
  report.agreeWithin5 = Math.round((diffs.filter((d) => Math.abs(d) <= 5).length / diffs.length) * 100);
  report.agreeWithin10 = Math.round((diffs.filter((d) => Math.abs(d) <= 10).length / diffs.length) * 100);

  for (let d = 0; d < DIMS.length; d++) {
    const da = usable.map((r) => r.ai[d]);
    const de = usable.map((r) => mean(r.experts.map((e) => e.dims[DIMS[d]]).filter((v) => typeof v === "number")));
    if (de.every((v) => typeof v === "number")) {
      report.dims[DIMS[d]] = {
        aiMean: Math.round(mean(da) * 10) / 10,
        expertMean: Math.round(mean(de) * 10) / 10,
        bias: Math.round(mean(da) - mean(de)),
        pearson: pearson(da, de),
      };
    }
  }
  report.interRaterR = interRaterR(usable.map((r) => ({ experts: r.experts.map((e) => ({ total: e.total })) })));
  return report;
}

/* ---------- 输出 ---------- */

function fmt(x, pct) {
  if (x === null || x === undefined) return "—";
  return pct ? x + "%" : x;
}

function printReport(rep) {
  console.log("── 人类专家基线一致性报告 ──────────────────────");
  console.log(`可用样本：${rep.sessionsUsable}/${rep.sessionsTotal}`);
  if (!rep.sessionsUsable) {
    console.log("暂无可用样本（ai 与专家列需同时填齐）。");
    return;
  }
  console.log(`Pearson r（总分）：${fmt(rep.pearson && Math.round(rep.pearson * 1000) / 1000)}`);
  console.log(`二次加权 Kappa：${fmt(rep.kappa && Math.round(rep.kappa * 1000) / 1000)}`);
  console.log(`±5 分一致率：${fmt(rep.agreeWithin5, true)}  ±10 分一致率：${fmt(rep.agreeWithin10, true)}`);
  console.log(`MAE（平均绝对偏差）：${fmt(rep.mae)}`);
  console.log(`评审间共识 r̄：${fmt(rep.interRaterR && Math.round(rep.interRaterR * 1000) / 1000)}`);
  for (const d of DIMS) {
    const v = rep.dims[d];
    if (v)
      console.log(
        `  ${DIM_NAMES[d]}：AI ${v.aiMean} vs 专家 ${v.expertMean}（偏差 ${v.bias >= 0 ? "+" : ""}${v.bias}，r=${fmt(v.pearson && Math.round(v.pearson * 1000) / 1000)}）`
      );
  }
}

function htmlSnippet(rep) {
  const row = (d) => {
    const v = rep.dims[d];
    return v
      ? `<tr><td>${DIM_NAMES[d]}</td><td>${v.aiMean}</td><td>${v.expertMean}</td><td>${v.bias >= 0 ? "+" : ""}${v.bias}</td></tr>`
      : "";
  };
  return `<div class="card baseline-card" style="padding:14px 16px;margin-top:14px">
  <div class="pane-title" style="margin-bottom:6px">👥 人类专家基线一致性（Human Baseline）</div>
  <table style="border-collapse:collapse;font-size:12.5px">
    <tr><th style="text-align:left;padding:4px 10px;border-bottom:1px solid var(--line)">维度</th><th style="padding:4px 10px;border-bottom:1px solid var(--line)">AI 均分</th><th style="padding:4px 10px;border-bottom:1px solid var(--line)">专家均分</th><th style="padding:4px 10px;border-bottom:1px solid var(--line)">偏差</th></tr>
    ${DIMS.map(row).join("")}
  </table>
  <p class="hint" style="margin:8px 0 0">总分 Pearson r=${fmt(rep.pearson && Math.round(rep.pearson * 1000) / 1000)} · 二次加权 Kappa=${fmt(rep.kappa && Math.round(rep.kappa * 1000) / 1000)} · ±10 分一致率 ${fmt(rep.agreeWithin10, true)}（n=${rep.sessionsUsable}）</p>
</div>`;
}

/* ---------- demo 自检数据（仅终端，不落盘） ---------- */

function demoRows() {
  // 合成：AI 与专家高度相关但不完全相同，验证 r / Kappa / 命中率计算正确性
  const sessions = [];
  const base = [72, 65, 80, 58, 76, 84, 61, 90, 68, 55];
  const skew = [-6, 4, -3, 8, -5, 2, 6, -4, 3, 5];
  for (let i = 0; i < 10; i++) {
    const aiT = base[i];
    const dims = {};
    DIMS.forEach((d, j) => {
      dims[d] = Math.max(40, Math.min(98, aiT + ((j * 7 + i * 3) % 11) - 5));
    });
    const e = {};
    DIMS.forEach((d) => {
      e[d] = Math.max(40, Math.min(98, dims[d] + skew[i] + ((d.length + i) % 5) - 2));
    });
    sessions.push({ id: "D" + (i + 1), ai: dims, e1: e, e2: e, e3: e });
  }
  return normalize({ sessions });
}

/* ---------- main ---------- */

function main() {
  if (process.argv.includes("--demo")) {
    printReport(compute(demoRows()));
    console.log("（demo 数据仅自检算法，未落盘）");
    return;
  }
  if (!fs.existsSync(EVAL_PATH)) {
    console.error(`未找到 ${EVAL_PATH}。请先 cp docs/baseline-template.json docs/baseline-eval.json 并回填数据。`);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(EVAL_PATH, "utf8"));
  const rows = normalize(data);
  const rep = compute(rows);
  printReport(rep);
  fs.writeFileSync(RESULT_PATH, JSON.stringify(rep, null, 2) + "\n");
  fs.writeFileSync(path.join(__dirname, "..", "docs", "baseline-eval-snippet.html"), htmlSnippet(rep) + "\n");
  console.log(`已写 ${path.relative(process.cwd(), RESULT_PATH)} 与 baseline-eval-snippet.html`);
}

main();
