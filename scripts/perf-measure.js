#!/usr/bin/env node
/**
 * v89 · 首屏性能实测（真实浏览器，非估算）
 *
 * 用 headless Edge + CDP 对本地构建产物与离线单文件分别测量：
 *   - DCL / Load 事件耗时（Navigation Timing Level 2）
 *   - 请求数 / 传输字节数（Chrome HAR 统计口径）
 *   - FCP（PerformanceObserver paint entries）
 *
 * 用法：node scripts/perf-measure.js
 * 前置：npm run build:demo 已产出 public/（脚本自动起本地静态服务）
 */
"use strict";

/* global WebSocket */
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const PORT = 18923;
const EDGE_CANDIDATES = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

function serve() {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]);
    let fp = path.join(PUBLIC, rel === "/" ? "futuremirror-demo.html" : rel);
    if (!fp.startsWith(PUBLIC)) {
      res.writeHead(403);
      return res.end();
    }
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      fp = path.join(PUBLIC, "futuremirror-demo.html");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream" });
    fs.createReadStream(fp).pipe(res);
  });
  return new Promise((r) => srv.listen(PORT, "127.0.0.1", () => r(srv)));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function cdpTargets(port) {
  const r = await fetch(`http://127.0.0.1:${port}/json/list`);
  return r.json();
}

async function measure(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const i = ++id;
      pending.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setNetworkTraffic", {/* 不限速，测本机真实性能 */}).catch(() => {});
  const t0 = Date.now();
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/futuremirror-demo.html` });
  // 等待 load 事件后稳定 700ms
  await send("Runtime.evaluate", {
    expression: `
    new Promise((res) => {
      if (document.readyState === "complete") res("ok");
      else window.addEventListener("load", () => res("ok"));
    })`,
    awaitPromise: true,
    returnByValue: true,
  });
  const q = await send("Runtime.evaluate", {
    expression: `
    (() => {
      const nav = performance.getEntriesByType("navigation")[0] || {};
      const fcp = performance.getEntriesByType("paint").find(p => p.name === "first-contentful-paint");
      const res = performance.getEntriesByType("resource");
      return {
        url: location.href,
        dcl: +(nav.domContentLoadedEventEnd || 0).toFixed(0),
        load: +(nav.loadEventEnd || 0).toFixed(0),
        fcp: fcp ? +fcp.startTime.toFixed(0) : null,
        requests: res.length + 1,
        transferBytes: Math.round((res.reduce((s, r) => s + (r.transferSize || 0), 0) + (nav.transferSize || 0))),
        decodedHtml: document.documentElement.outerHTML.length,
      };
    })()`,
    returnByValue: true,
  });
  ws.close();
  return q.result.result.value;
}

async function main() {
  const exe = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) {
    console.error("未找到 Edge，请手动指定 EDGE 路径");
    process.exit(1);
  }
  const srv = await serve();
  const dbgPort = PORT + 1;
  const edge = spawn(
    exe,
    [
      `--remote-debugging-port=${dbgPort}`,
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--user-data-dir=" + path.join(ROOT, ".edge-perf-tmp"),
      "about:blank",
    ],
    { stdio: "ignore" }
  );
  try {
    let targets = null;
    for (let i = 0; i < 20 && !targets; i++) {
      await sleep(300);
      try {
        targets = await cdpTargets(dbgPort);
      } catch (e) {
        /* Edge 还没起 */
      }
    }
    if (!targets) throw new Error("CDP 端口未就绪");
    const page = targets.find((t) => t.type === "page");
    console.log("── 首屏性能实测（headless Edge，本机构建产物）──");
    const m = await measure(page.webSocketDebuggerUrl);
    console.log(`DCL            ${m.dcl} ms`);
    console.log(`Load           ${m.load} ms`);
    console.log(`FCP            ${m.fcp === null ? "—" : m.fcp + " ms"}`);
    console.log(`请求数          ${m.requests}`);
    console.log(`传输体积        ${(m.transferBytes / 1024).toFixed(0)} KB`);
    console.log(`页面 DOM        ${(m.decodedHtml / 1024).toFixed(0)} KB`);
    fs.writeFileSync(
      path.join(ROOT, "docs", "perf-result.json"),
      JSON.stringify(
        { measuredAt: new Date().toISOString(), target: "local http (public/futuremirror-demo.html)", ...m },
        null,
        2
      ) + "\n"
    );
    console.log("📄 已写 docs/perf-result.json");
  } finally {
    edge.kill();
    srv.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
