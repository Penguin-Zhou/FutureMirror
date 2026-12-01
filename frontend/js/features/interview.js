"use strict";
/* ============================================================
 * 5. 模拟面试（多 Agent + 规划/工具调用/证据时间线 + 语音 + 真实 LLM）
 * ============================================================ */
const SPEAKERS = [
  { id: "hr", name: "HR 面试官" },
  { id: "tech", name: "技术面试官" },
  { id: "pressure", name: "压力面试官" },
];
/* 面试官人设元数据（图标 + 温度：低=更严格） */
const SPEAKER_META = {
  "HR 面试官": { icon: "💼", warmth: "高", temp: 0.5 },
  "技术面试官": { icon: "⚙️", warmth: "中", temp: 0.3 },
  "压力面试官": { icon: "🔥", warmth: "低", temp: 0.8 },
};
function setCurrentSpeaker(name) {
  const meta = SPEAKER_META[name] || { icon: "🤖", warmth: "中", temp: 0.5 };
  const el = $("chat-agent");
  el.textContent = `${meta.icon} ${name} · 温度 ${meta.temp}`;
  el.title = `人设温度：${meta.warmth}（低 = 更严格）`;
}
const MODE_LABEL = { general: "综合面 · 动态追问模式", tech: "技术面 · 项目深挖模式", pressure: "压力面 · 抗压追问模式" };

/* ============ v32 · 面试轮次上限 ============ */
/** 一场模拟面试固定 5 轮问答（与进度条 / 侧栏徽章的 x/5 口径保持一致） */
const MAX_TURNS = 5;
/** 是否已进入「面试官收尾」流程：防止 Mock / 真实 LLM 双通道重复触发自动结束 */
let interviewClosed = false;

/**
 * 冻结 / 解冻回答输入框与发送按钮。
 * 第 5 轮答完后冻结，避免用户在已收尾的会话里继续追加问答。
 * @param {boolean} locked true 冻结 / false 解冻
 * @returns {void}
 */
function lockInput(locked) {
  const input = $("chat-input");
  if (!input) return;
  input.disabled = locked;
  input.value = "";
  input.placeholder = locked
    ? `本轮面试已结束（${MAX_TURNS}/${MAX_TURNS}），点「重新面试」开始新一轮`
    : "输入你的回答，Enter 发送";
  const send = $("chat-send");
  if (send) send.disabled = locked;
}

/**
 * 第 5 题答完后的收尾入口：未达轮次上限则什么都不做。
 * @returns {boolean} 是否已触发收尾
 */
function maybeFinishAtTurnLimit() {
  if (interviewClosed || session.turns.length < MAX_TURNS) return false;
  finishByInterviewer();
  return true;
}

/**
 * 面试官主动收尾：第 5 题答完后由面试官发出结束通知，自动结束本场面试。
 * 只在 sendMsg 链路触发（刷新恢复会话、撤销重置均不触发），
 * 因此是「答完第 5 题」这一动作的直接结果，而非历史回放的副作用。
 * @returns {void}
 */
function finishByInterviewer() {
  if (interviewClosed) return;
  if (session.turns.length < MAX_TURNS) return;   // 未到轮次上限，不收尾
  interviewClosed = true;
  const body = $("chat-body");
  const notice = document.createElement("div");
  notice.className = "msg msg-system";
  notice.textContent =
    `面试官：本场（${MODE_SHORT[session.mode] || "模拟面试"}）${MAX_TURNS} 轮问答已完成，` +
    `面试到此结束。观察员已汇总全部证据，正在生成你的可解释评估报告…`;
  body.appendChild(notice);
  chatAutoScroll(true);
  addTimeline("提问规划", `🏁 已收集 ${MAX_TURNS} 轮证据 → 面试官发送结束通知，自动收尾并生成报告`, false);
  stopAnswerTimer();
  lockInput(true);
  const hint = $("live-hint");
  if (hint) {
    hint.className = "live-hint ok";
    hint.textContent = `🏁 本轮面试已结束（${MAX_TURNS}/${MAX_TURNS}），报告已生成`;
  }
  const pb = $("progress-bar");
  if (pb) pb.style.width = "100%";
  setTimeout(finishInterview, 1600);   // 留出读完通知的时间，再跳转报告页
}

/* ============ v10 · 面试题库（结构化，动态抽题：律师没问过的优先） ============ */
const QUESTION_BANK = {
  general: [
    "请用 3 分钟介绍一下你自己，重点讲一个最有代表性的项目。",
    "你为什么选择我们公司/这个岗位？未来的职业规划是什么？",
    "讲一个你与团队产生分歧的经历，最后是如何解决的？",
    "你最有成就感的一件事是什么？为什么？",
    "你遇到过的最大挫折是什么？从中学到了什么？",
    "如果同时拿到几个 offer，你会如何选择？",
  ],
  tech: [
    "请挑一个你最熟悉的项目，讲清它的业务背景、你的角色、技术难点与最终结果。",
    "你项目中遇到的最难的一个技术问题是什么？如何定位与解决的？",
    "如果这个项目的流量再涨 10 倍，你的架构会从哪里先崩溃？如何应对？",
    "你如何保证代码的可维护性和可测试性？",
    "请讲讲你对技术选型的思考，为什么选 A 而不是 B？",
    "项目中用过哪些设计模式？举个例子说明为什么用它。",
  ],
  pressure: [
    "你刚才讲的这个方案，我让一个实习生来做一周也能做出来——你的不可替代性在哪？",
    "坦白说，这个项目里你的贡献听起来很模糊，你能具体说说你个人做了哪部分吗？",
    "如果 deadline 提前一半，你会砍掉哪个功能？砍错了导致线上事故你负责吗？",
    "你简历上写的 QPS 数据，是真实测出来的还是估计的？怎么验证的？",
    "如果你和 leader 意见完全相反，你会怎么做？",
    "你觉得自己最大的缺点是什么？不要说「我太追求完美」这种话。",
  ],
};
const MODE_SHORT = { general: "综合面", tech: "技术面", pressure: "压力面" };
/* 带题库数量的模式标签 */
function modeLabelWithCount(m) {
  const n = (QUESTION_BANK[m] || []).length;
  const base = MODE_LABEL[m] || MODE_SHORT[m] || m;
  return `${base} · 题库 ${n} 题`;
}

const FOLLOW_UPS = [
  k => `你提到「${k}」——这部分你具体负责哪块？遇到的最大难点是什么，怎么解决的？`,
  k => `关于「${k}」，能量化一下结果吗？比如延迟降低多少、影响了多少用户？`,
  k => `如果重做一次「${k}」，你会在技术选型或协作方式上做什么不同的决策？`,
  k => `「${k}」这个方案，当时对比过哪些备选方案？为什么最终选了它？`,
];
const TECH_QUESTIONS = [
  k => `「${k}」的缓存一致性你怎么保证？如果缓存与 DB 不一致，用户侧会看到什么现象？`,
  k => `「${k}」如果流量再涨 10 倍，你的架构哪一环会先成为瓶颈？怎么扩容？`,
  k => `讲讲「${k}」底层的数据结构或协议细节，比如你说用了哈希，那冲突是怎么解决的？`,
];
/* v18：压力面试官三段式话术（打断-否定-要求举证）前置，保留原有质疑式追问 */
const PRESSURE_QUESTIONS = [
  k => `等等，你说的是「${k}」——但我理解的是另一回事。你能澄清一下你实际做的是什么吗？`,
  k => `我必须直说：「${k}」这部分听起来更像团队成果。请举证说明你个人的具体贡献。`,
  k => `如果现在让你现场讲清「${k}」的关键实现，5 分钟够吗？不够的话，凭什么认为它经得起深挖？`,
  k => `「${k}」这个方案，我让一个实习生来写一周也能做出来——你的不可替代性在哪？`,
  k => `坦白说，「${k}」这部分讲得太笼统。你确定这段是你本人做的，而不是跟风写的？`,
  k => `如果 deadline 提前一半，「${k}」你会砍掉什么？砍错了导致线上事故你负责吗？`,
];
/* v18：HR 面试官专属题库（动机 / 稳定性 / 协作）——不再复用通用追问句式，人设差异可感知 */
const HR_QUESTIONS = [
  k => `你提到「${k}」——如果下一家公司只能给你一半的资源或并发量，这段经历还能支撑你的价值主张吗？`,
  k => `在「${k}」里你最大的成长是什么？如果用一个词概括，会是哪个词，为什么？`,
  k => `当时为什么选择做「${k}」？如果重来一次，你会选一个不同的方向吗？`,
  k => `推动「${k}」的过程中，团队里有人不认可这个方向，你是怎么处理的？`,
];
/* v18：连环追问（深度追问）题库——同一技术点连续深挖，呈现「Agent 决策」而非固定轮转 */
const DEEP_DIVE_QUESTIONS = [
  k => `我们继续深挖「${k}」：你说用了这个方案，它在你项目里的具体参数/阈值是怎么定的？依据是什么？`,
  k => `「${k}」这个方案最常见的坑是什么？你在落地时踩过吗，怎么发现的？`,
  k => `如果去掉「${k}」里的某一个组件，会发生什么？请给出你的推理过程。`,
];
const KB_QUERY_TOOL = ["缓存一致性", "高并发 扩容", "索引 慢查询", "分布式锁"];
const SYS_PROMPTS = {
  general: "你是「面镜 FutureMirror」模拟面试中的面试官，风格专业友好。基于候选人刚才的回答，提出下一个最有价值的追问。只输出一个问题，中文，两句话以内，不要解释。",
  tech: "你是资深技术面试官，正在深挖候选人的项目。基于候选人刚才的回答，指出一个技术薄弱点并追问细节（原理/量化/取舍）。只输出一个问题，中文，两句话以内。",
  pressure: "你是压力面试官，风格尖锐但保持职业。基于候选人刚才的回答，提出一个质疑式追问。只输出一个问题，中文，两句话以内，不要人身攻击。",
};

/* v10：题库 + 动态追问模板混合出题——优先发未被问过的题库原题，其余基于回答关键词动态生成
 * v18：① 连环追问优先（同一技术点连续 2 轮深挖）② 按面试官人设选池（HR / 压力面有专属题库）
 * v43：人格参数偏置——同一句回答在不同测评结果下会问出不同的问题（规则确定，可复现） */
function pickQuestion(mode, n, keyword, speaker) {
  if (deepDive.left > 0) {
    const k = deepDive.topic || keyword;
    deepDive.left--;
    if (deepDive.left <= 0) deepDive = { topic: null, left: 0 };
    return DEEP_DIVE_QUESTIONS[(n || 0) % DEEP_DIVE_QUESTIONS.length](k);
  }
  /* v43：奇数轮交给人格参数偏置；偶数轮仍走题库/常规追问，
   * 避免每一句都被参数接管而显得机械。 */
  const bias = typeof personaQuestionBias === "function" ? personaQuestionBias(activePersona(), n || 0, keyword) : null;
  if (bias) {
    lastPersonaBias = bias;
    return bias.question;
  }
  let pool;
  if (mode === "tech") pool = TECH_QUESTIONS;
  else if (mode === "pressure") pool = PRESSURE_QUESTIONS;
  else if (speaker && speaker.id === "hr") pool = HR_QUESTIONS;
  else if (speaker && speaker.id === "pressure") pool = PRESSURE_QUESTIONS;
  else pool = FOLLOW_UPS;
  const bank = QUESTION_BANK[mode] || [];
  const used = new Set(session.turns.map(t => t.question));
  const fresh = bank.filter(q => !used.has(q));
  if (fresh.length && (n <= 1 || n % 2 === 0)) return fresh[0];
  return pool[n % pool.length](keyword);
}

let session = { mode: "general", turns: [] };   // 在 bootApp() 中按当前用户加载
let turn = 0;
/* v50 · 轮次世代号：每次「重新面试」+1。
 * 模型回复是异步的（流式 + 最长 60s），若用户在等待期间点了重新面试，
 * 旧回复回来时会把一轮问答写进刚刚清空的新会话——界面显示「新一轮 0/5」，
 * 实际 turn 已经是 1/5，报告还会给一条从没显示过的回答打分。
 * 发送前记下世代号，落盘前比对；不一致就整条丢弃（气泡、时间线、计分一并作废）。 */
let roundGen = 0;
/* 在途请求句柄：重新面试时主动 abort，既省一次无用的计费，也避免旧流继续写 DOM */
let inflightCtrl = null;
/* v43：本次出题是否命中了人格参数偏置（供时间线如实说明「为什么问这个」） */
let lastPersonaBias = null;
let recognition = null, listening = false, voiceStartAt = 0;
let speaking = false;
let lastReportSig = "";

/* ---- 真实 LLM 接入（OpenAI 兼容流式） ---- */
const LLM_PRESETS = [
  { label: "智谱 GLM（有免费额度）", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash" },
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com", model: "deepseek-chat" },
  { label: "OpenRouter（有免费模型）", baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.1-8b-instruct:free" },
  { label: "SiliconFlow 硅基流动", baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen2.5-7B-Instruct" },
  { label: "自定义 OpenAI 兼容服务", baseUrl: "", model: "" },
];
let llm = (() => { try { return JSON.parse(sessionStorage.getItem("fm_llm")); } catch { return null; } })();

function initLlmPanel() {
  $("llm-preset").innerHTML = LLM_PRESETS.map((p, i) => `<option value="${i}">${p.label}</option>`).join("");
  onPresetChange();
  if (llm) { $("llm-key").value = llm.apiKey; }
  // v22：后端适配层初始化（异步探测，不阻塞面板渲染；不可达时静默回退本地 Key / Mock）
  try {
    fmApi.init();
    const baseInput = $("llm-api-base");
    if (baseInput) baseInput.value = fmApi.base;
    fmApi.checkHealth().then(refreshBackendUi).catch(() => {});
  } catch (e) {}
  updateLlmStatus();
}
function onPresetChange() {
  const p = LLM_PRESETS[$("llm-preset").value];
  if (!p) return;
  if (p.baseUrl) $("llm-base").value = p.baseUrl;
  if (p.model) $("llm-model").value = p.model;
}
/* v81：接入面板已独立成页（#/gateway），这里只负责跳转；保留函数名兼容开发者模式的旧调用 */
function openApiKeyPanel() { navTo("gateway"); }
function hostOf(url) { try { return new URL(url).host; } catch { return url.replace(/^https?:\/\//, "").split("/")[0]; } }
function saveLlm() {
  const baseUrl = $("llm-base").value.trim().replace(/\/+$/, "");
  const apiKey = $("llm-key").value.trim();
  const model = $("llm-model").value.trim();
  if (!baseUrl || !apiKey || !model) { toast("请填写完整的 Base URL、API Key 与模型名"); return; }
  llm = { baseUrl, apiKey, model };
  sessionStorage.setItem("fm_llm", JSON.stringify(llm));
  updateLlmStatus();
  toast("已启用真实模型：" + model);
}
function clearLlm() {
  llm = null;
  sessionStorage.removeItem("fm_llm");
  $("llm-key").value = "";
  updateLlmStatus();
  // v22.1：后端在线时清了直连 Key 也不会回到 Mock（还是走后端），文案要说清
  toast(fmApi.backendReady() ? "已清除直连 Key，仍走后端模型" : "已清除 Key，回到 Mock 模式");
}
/* v90 自检补强：「填入体验 API Key」指路按钮——不内置任何 Key（诚信），
 * 引导访客免费领取 glm-4-flash Key 后三件套填入即可直连真实模型。 */
function fillDemoKeyHint() {
  const keyInput = $("llm-key");
  if (keyInput) keyInput.focus();
  toast("体验 Key 免费领：open.bigmodel.cn 注册即得 glm-4-flash Key → 粘贴到下方「API Key」→ 点「启用真实模型」。Key 仅存本地，不经我方服务器。");
}
function updateLlmStatus() {
  const el = $("llm-status");
  if (el) {
    if (fmApi.backendReady()) {
      // v22：后端模式（Key 只存服务端）
      el.textContent = fmApi.health.llm_ready ? "后端真实模式 · " + fmApi.backendModel() : "后端 Mock 模式";
      el.className = "badge " + (fmApi.health.llm_ready ? "badge-green" : "badge-amber");
    } else if (llm) {
      el.textContent = "直连真实模式 · " + llm.model;
      el.className = "badge badge-green";
    } else {
      el.textContent = "Mock 模式";
      el.className = "badge badge-amber";
    }
  }
  try { syncStatusPill(); } catch (e) {}   // v10：顶栏状态胶囊同步
}

async function streamChat(messages, onDelta, signal) {
  // v22：优先走自建后端（Key 只存服务端环境变量，前端零接触）
  if (fmApi.backendReady()) return fmApi.chat(messages, onDelta, signal);
  if (!llm) throw new Error("未配置模型：请连接后端或在「真实 LLM 接入」面板填写 API Key");
  const url = llm.baseUrl.replace(/\/+$/, "") + "/chat/completions";

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + llm.apiKey.trim(),
      },
      body: JSON.stringify({ model: llm.model.trim(), stream: true, messages }),
    });
  } catch (e) {
    if (e.name === "AbortError") throw new Error("请求超时（60s），免费模型响应可能较慢，请重试", { cause: e });
    throw new Error(e.message === "Failed to fetch"
      ? "网络请求失败（浏览器直连被拦截或网络不通）：请确认 Base URL 的服务商支持 CORS 跨域直连（推荐智谱 GLM / OpenRouter）"
      : e.message, { cause: e });
  }
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = (j.error && j.error.message) || j.message || ""; } catch { /* 非 JSON 响应 */ }
    const hints = {
      400: "请求参数错误，请检查模型名是否正确（智谱免费模型为 glm-4-flash）",
      401: "API Key 无效，请检查是否复制完整、有多余空格",
      403: "无权限，请确认 Key 已开通该模型",
      404: `路径 ${url} 不存在，请检查 Base URL（智谱应为 https://open.bigmodel.cn/api/paas/v4）`,
      429: "请求过于频繁或免费额度已用完",
    };
    throw new Error(`HTTP ${res.status}${hints[res.status] ? "（" + hints[res.status] + "）" : ""}${detail ? "：" + detail : ""}`);
  }
  if (!res.body) throw new Error("响应无 body，请确认服务商支持流式输出（stream=true）");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const json = JSON.parse(payload);
        const delta = json.choices && json.choices[0] && json.choices[0].delta;
        // 兼容 content / reasoning_content / text 三种字段（部分服务商用 reasoning_content）
        const piece = delta && (delta.content || delta.reasoning_content || delta.text || "");
        if (piece) onDelta(piece);
      } catch { /* 忽略不完整 JSON 行 */ }
    }
  }
}

function buildMessages(text) {
  /* v43：把人格参数折算成「提问方式」指令追加在系统提示词后。
   * 无测评结果 / 参数不显著时 personaPromptSuffix 返回空串，面试官走通用策略。 */
  const base = SYS_PROMPTS[session.mode] || SYS_PROMPTS.general;
  const suffix = typeof personaPromptSuffix === "function" ? personaPromptSuffix(activePersona()) : "";
  /* v89：长程记忆——历史薄弱维度注入系统提示，追问适度向该维度倾斜 */
  const focus = session.focusDim ? ` 候选人历史数据显示其在「${session.focusDim.name}」维度偏弱（近几场均分 ${session.focusDim.avg}），追问时适度向该维度倾斜：优先要求补充量化结果、追问边界条件与失败复盘。` : "";
  /* v90：ReAct 纠偏指令只在触发分支时注入；正常轮转时 system 提示逐字不变。 */
  const branchHint = (session.branch && session.branch.instruction) ? " " + session.branch.instruction : "";
  const msgs = [{ role: "system", content: base + suffix + focus + branchHint }];
  for (const t of session.turns) {
    msgs.push({ role: "assistant", content: t.question });
    msgs.push({ role: "user", content: t.answer });
  }
  msgs.push({ role: "user", content: text });
  return msgs;
}

/* ---- v89 长程记忆：从历史报告定位薄弱维度（近 3 场均值最低且 <75 才视为偏弱） ---- */
const LONG_DIMS = [["depth", "内容深度"], ["logic", "结构逻辑"], ["expression", "语言表达"], ["fit", "岗位匹配"], ["stress", "抗压表现"]];
function weakDimFromHistory() {
  let hist;
  try { hist = (store.get("fm_history", []) || []).filter((h) => h && h.dims); } catch (e) { hist = []; }
  if (!hist.length) return null;
  let worst = null;
  for (const [key, name] of LONG_DIMS) {
    const vals = hist.slice(-3).map((h) => h.dims[key]).filter((v) => typeof v === "number");
    if (!vals.length) continue;
    const avg = Math.round(vals.reduce((s, x) => s + x, 0) / vals.length);
    if (!worst || avg < worst.avg) worst = { key, name, avg };
  }
  return worst && worst.avg < 75 ? worst : null;
}
/* ---- 模式切换 ---- */
function setMode(m) {
  session.mode = m;
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === m));
  $("chat-mode-label").textContent = modeLabelWithCount(m);
  addTimeline("提问规划", `模式切换为「${MODE_SHORT[m] || m}」→ 加载题库 ${(QUESTION_BANK[m] || []).length} 题，已更新提问策略`, false);
  persistSession();
}

function extractKeyword(text) {
  const cleaned = text.replace(/[，。！？、；\s,.!?;]+/g, " ").trim();
  const words = cleaned.split(" ").filter(w => w.length >= 2);
  return words.slice(0, 3).join("") || "这个项目";
}

/* 规划 Agent 的决策理由（可解释的派发逻辑） */
function planReason(speaker, keyword, notes, mode) {
  const k = keyword.slice(0, 12) || "该回答";
  const reasons = {
    hr: `回答侧重动机与协作，「${k}」偏团队与沟通面 → 派 HR 面试官考察稳定性`,
    tech: `检测到技术关键词「${k}」${notes.includes("量化") ? "且缺少量化数据" : ""} → 派技术面试官深挖原理与取舍`,
    pressure: `回答结构完整但${notes.includes("偏长") ? "篇幅偏长" : "细节待验证"}，压力测试性价比高 → 派压力面试官做边界追问`,
  };
  return (reasons[speaker.id] || `由 ${speaker.name} 按当前模式（${mode}）追问深度`)
    + (session.focusDim ? `；长程记忆：本场向「${session.focusDim.name}」倾斜加压` : "");
}

/* ============================================================
 * v90 · ReAct 条件分支（观察 → 思考 → 行动 → 观察）
 *   旧版 speaker = SPEAKERS[turn % 3] 是连轴转流水线。现在先对上一轮回答
 *   做「不会回答 / 偏题」判定，再决定：① 调知识库工具给更基础的提示（同 Agent
 *   降级追问）；② 调压力面 Agent 介入（偏题且非压力模式）；③ 正常轮转。
 *   每次分支都写进 session.decisions，开发者模式可见 Thought/Action/Observation。
 * ============================================================ */
const UNKNOWN_RE = /^(?:我)?(?:不(?:知道|清楚|了解|会|明白)|没(?:有)?(?:做过|接触过|了解|想过)|不太(?:清楚|了解|知道)|这个(?:不|没))/;

function classifyAnswer(answer, question) {
  const a = String(answer || "").trim();
  const q = String(question || "");
  if (UNKNOWN_RE.test(a) || (a.length <= 12 && !/\d/.test(a))) {
    return { kind: "unknown", evidence: `回答「${a.slice(0, 18) || "空"}」显示知识断点，继续同难度追问只会得到空转` };
  }
  /* 偏题：与上一问的二字以上片段零重合、又无量化/技术名词支撑。 */
  const pieces = (q.match(/[一-龥]{2,4}|[A-Za-z]{3,}/g) || []).map((x) => x.toLowerCase());
  const hit = pieces.some((p) => a.toLowerCase().includes(p));
  const grounded = /\d/.test(a) || (typeof SKILL_DICT !== "undefined" && SKILL_DICT.some((s) => a.includes(s)));
  if (a.length >= 20 && !hit && !grounded) {
    return { kind: "offtopic", evidence: `回答与上一问「${q.slice(0, 16)}」无词面重合且无量化/技术锚点，判为偏题` };
  }
  return { kind: "normal", evidence: "回答与目标问题相关，维持既定轮转策略" };
}

/** 知识库工具：用现有 KB 条目给一个更基础的台阶（本地同步，零网络）。 */
function kbScaffold(keyword) {
  const kw = String(keyword || "").slice(0, 4);
  const pool = typeof KB !== "undefined" ? KB : [];
  const hit = pool.find((e) => kw && (e.title + e.content + (e.tags || []).join("")).includes(kw.slice(0, 2)));
  return hit
    ? `先按「${hit.title.slice(0, 22)}」里的要点说一个最小版本：${hit.content.slice(0, 60)}……然后补一句你自己的项目里是怎么用的`
    : `先把「${kw || "这个问题"}」拆成三步说：它解决什么问题 → 你做过哪一步 → 哪一步没掌握`;
}

/** 条件派发：返回真正执行追问的 Agent + 注入系统提示的策略指令。 */
function decideRoute(baseSpeaker, cls, mode, keyword) {
  if (cls.kind === "unknown") {
    return { speaker: baseSpeaker, kind: cls.kind, hint: kbScaffold(keyword),
      instruction: `【自我纠错·知识断点】候选人明确表示不会/不知道。不要直接换题或进入下一 Agent；先用知识库工具召回一个更基础的提示，把原问题拆成更小的台阶重新提问，要求候选人只回答最小可验证版本。`,
      reason: `观察：${cls.evidence} → 思考：直接换题会丢失能力证据，降级追问可测出真实掌握边界 → 行动：调用 search_kb 取基础提示，由 ${baseSpeaker.name} 重问` };
  }
  if (cls.kind === "offtopic") {
    const pressure = SPEAKERS.find((s) => s.id === "pressure") || baseSpeaker;
    return { speaker: pressure, kind: cls.kind, hint: "",
      instruction: `【自我纠错·偏题】候选人上一轮回答偏离问题。切换压力面 Agent 介入：先原话复述偏题点，给出一次收窄范围的二次机会，再追问「请用 30 字正面回答刚才的问题」。`,
      reason: `观察：${cls.evidence} → 思考：偏题通常源于题意误读或回避，常规追问会继续漂移 → 行动：调度压力面 ${pressure.name} 做收窄追问（${mode} 模式下临时切换）` };
  }
  return { speaker: baseSpeaker, kind: cls.kind, hint: "", instruction: "", reason: "" };
}

function observerNote(answer) {
  const notes = [];
  if (answer.length < 30) notes.push("回答过短，信息量不足");
  if (!/\d/.test(answer)) notes.push("缺少量化数据支撑");
  if (answer.length > 400) notes.push("篇幅偏长，注意结构化表达");
  if (/然后|那个|就是/.test(answer)) notes.push("口头禅偏多，影响表达专业度");
  return notes.length ? notes.join("；") : "结构完整，建议追问细节以验证深度";
}

function addTimeline(agent, text, kind) {
  const tl = $("timeline");
  if (tl.children.length === 1 && tl.children[0].style.color) tl.innerHTML = "";
  const div = document.createElement("div");
  div.className = "tl-item" + (kind ? " " + kind : "");
  const icon = kind === "note" ? "📝 " : kind === "tool" ? "🔧 " : "";
  div.innerHTML = `<span class="tl-agent">${escHtml(agent)}</span><br>${icon}${escHtml(text)}`;
  tl.appendChild(div);
  tl.scrollTop = tl.scrollHeight;
}

/* ============================================================
 * v89 · Agent 决策日志（Observe–Thought–Action）
 *   把面试引擎的每个自主决策点拆成「观察 → 思考 → 行动」三段结构化
 *   落盘：时间线（timeline）给人看，决策日志给开发者模式核对——
 *   两者同源同刻记录，不是两套话术。仅在当前标签页内存保留，不上传。
 *   开发者模式「Agent 决策日志」板块（eval-decisions）读取渲染。
 * ============================================================ */
function logAgentDecision(entry) {
  try {
    if (!Array.isArray(session.decisions)) session.decisions = [];
    session.decisions.push({
      turn: turn, ts: Date.now(),
      stage: entry.stage || "",
      observe: entry.observe || "",
      thought: entry.thought || "",
      action: entry.action || "",
      confidence: entry.confidence || null,
    });
    if (session.decisions.length > 60) session.decisions.splice(0, session.decisions.length - 60);
    /* v90 补强：侧栏实时决策计数，让访客感知 trace 存在（完整链路在开发者模式） */
    const dc = $("decision-count");
    if (dc) dc.textContent = String(session.decisions.length);
  } catch (e) { /* 记录失败不影响面试主流程 */ }
}

/* ---- v43：人格参数在面试中的可感知痕迹 ----
 * 参数不是藏在提示词里的形容词：它必须在这三处留痕，否则「因人施面」不可验证。
 *   ① 出题时：时间线说明「这一问为什么这么问」
 *   ② 追问下：压力强度被适配时显性标注
 *   ③ 头部：胶囊显示本场生效的测评类型与策略档位 */
function notePersonaBias() {
  if (!lastPersonaBias) return;
  addTimeline(
    "提问规划",
    `🧬 人格参数「${lastPersonaBias.paramLabel}」→ ${lastPersonaBias.effect}（偏 ${lastPersonaBias.polar} ${lastPersonaBias.pct}%）`,
    false
  );
  /* v89：人格参数决策落盘 */
  logAgentDecision({
    stage: "人格参数",
    observe: `本轮提问命中人格参数偏置（${lastPersonaBias.paramLabel} 偏 ${lastPersonaBias.polar} ${lastPersonaBias.pct}%）`,
    thought: `参数只影响提问方式、不参与评分——如实留痕，供报告页与开发者模式核对`,
    action: `系统提示词追加人格参数后缀后出题`,
  });
  lastPersonaBias = null;
}

function attachPersonaNote(body, bubble, speaker) {
  if (!speaker || speaker.id !== "pressure") return;
  const p = activePersona();
  const html = typeof personaPressureNoteHtml === "function" ? personaPressureNoteHtml(p) : "";
  if (!html) return;
  const row = document.createElement("div");
  row.className = "persona-note-row";
  row.innerHTML = html;
  body.insertBefore(row, bubble.nextSibling);
  const strat = typeof personaStrategy === "function" ? personaStrategy(p) : null;
  if (strat) addTimeline(speaker.name, `🫱 压力强度适配为「${strat.pressure.level}」→ 已在该追问下方显性标注`, "note");
}

/** 头部人格胶囊：无测评时隐藏（不占位、不暗示「已识别」） */
function renderPersonaCapsule() {
  const chip = $("persona-chip");
  const brief = $("persona-brief");
  if (!chip) return;
  const p = activePersona();
  const text = typeof personaCapsuleText === "function" ? personaCapsuleText(p) : "";
  if (!text) {
    chip.hidden = true;
    if (brief) brief.hidden = true;
    return;
  }
  chip.hidden = false;
  chip.textContent = text;
  chip.setAttribute("aria-expanded", brief && !brief.hidden ? "true" : "false");
  if (brief && !brief.hidden) brief.innerHTML = personaBriefHtml(p);
}

/** 策略摘要面板：三行说清「哪一面会怎么变」+ 参数溯源入口 */
function personaBriefHtml(p) {
  const strat = typeof personaStrategy === "function" ? personaStrategy(p) : null;
  if (!strat) return "";
  const rows = [
    ["💼 HR 面", strat.hr.label, strat.hr.detail],
    ["⚙️ 技术面", strat.tech.label, strat.tech.detail],
    ["🔥 压力面", strat.pressure.level, strat.pressure.detail],
  ]
    .map(
      (r) =>
        `<div class="pb-row"><b>${escHtml(r[0])} · ${escHtml(r[1])}</b><span>${escHtml(r[2])}</span></div>`
    )
    .join("");
  const trace =
    typeof personaTrace === "function"
      ? personaTrace(p)
          .map(
            (t) =>
              `<div class="pb-trace"><span class="pb-dim">${escHtml(t.dimName)}</span><span class="pb-pct">偏 ${escHtml(t.letter)} ${t.pct}%</span><span class="pb-eff">${escHtml(t.effect)}</span></div>`
          )
          .join("")
      : "";
  return `
    <div class="pb-head">🧬 本场提问策略（来自你自评的 ${escHtml(p.type)}，只调提问方式，不参与评分）</div>
    ${rows}
    <details class="pb-details"><summary>查看参数溯源（哪一维导致了什么）</summary>${trace}</details>`;
}

function togglePersonaBrief() {
  const brief = $("persona-brief");
  if (!brief) return;
  const p = activePersona();
  if (!p) return; // 无测评时没有可展开的内容，别留一个空面板
  brief.hidden = !brief.hidden;
  if (!brief.hidden) brief.innerHTML = personaBriefHtml(p);
  const chip = $("persona-chip");
  if (chip) chip.setAttribute("aria-expanded", brief.hidden ? "false" : "true");
  /* 面板占了纵向空间，对话区要重新量一次，否则底部输入框会被挤出去 */
  if (typeof fitChatHeight === "function") { try { fitChatHeight(); } catch (e) {} }
}

function persistSession() { store.set("fm_session", session); }

function sendMsg() {
  if (!requireLogin()) return;
  // v32：已达 5 轮上限，本场已由面试官收尾——不再接受新一轮问答
  if (interviewClosed || session.turns.length >= MAX_TURNS) {
    interviewClosed = true;
    lockInput(true);
    toast(`本轮面试已完成 ${MAX_TURNS} 轮问答，报告已生成；如需再来一轮请点「重新面试」`);
    finishInterview();
    return;
  }
  const input = $("chat-input");
  if (!guardField(input, 2, "回答内容")) return;
  const text = input.value.trim();
  input.value = "";
  clearFieldError(input);
  if (listening) { try { recognition.stop(); } catch (e) {} }   // 手动发送即视为语音输入结束
  stopAnswerTimer();
  const body = $("chat-body");
  /* v40：可解释性前移——先把「这段回答里可被追问的片段」在气泡内高亮并列出锚点，
   * 等面试官追问落地，再把锚点回挂到追问气泡上（同一句话在两侧同时被点亮）。 */
  const turnIdx = session.turns.length;
  const anchors = anchorPhrases(text);
  const userDiv = document.createElement("div");
  userDiv.className = "msg msg-user";
  userDiv.dataset.turn = String(turnIdx);
  userDiv.innerHTML = anchorHtml(text, anchors) + anchorStripHtml(anchors, turnIdx);
  body.appendChild(userDiv);
  chatAutoScroll(true);
  if (anchors.length) {
    addTimeline("观察员", `⚓ 定位到 ${anchors.length} 个可追问锚点：${anchors.map(a => a.text).join(" / ")}`, "note");
  }

  /* v90：先观察上一轮回答，再条件派发（不再是 turn % 3 的连轴转流水线）。 */
  const prevQ = session.turns.length ? (session.turns[session.turns.length - 1].question || "") : "";
  const cls = classifyAnswer(text, prevQ);
  const keyword = extractKeyword(text);
  const baseSpeaker = SPEAKERS[turn % SPEAKERS.length];
  const route = decideRoute(baseSpeaker, cls, session.mode, keyword);
  const speaker = route.speaker;
  session.branch = route;            // buildMessages / Mock 出题共用同一份决策
  turn++;
  setCurrentSpeaker(speaker.name);
  let notes = observerNote(text);
  if (cls.kind !== "normal") {
    notes += `；${cls.evidence}`;
    addTimeline("策略纠偏", `🔁 ${route.reason}`, "note");
    logAgentDecision({
      stage: "策略纠偏",
      observe: cls.evidence,
      thought: route.reason.split(" → 思考：")[1]?.split(" → 行动：")[0] || route.reason,
      action: route.reason.split(" → 行动：")[1] || route.reason,
      confidence: cls.kind === "unknown" ? 88 : 82,
    });
    if (cls.kind === "unknown") {
      addTimeline("知识库工具", `🔧 search_kb("${keyword}") → 基础提示已召回`, "tool");
      logAgentDecision({ stage: "工具调用", observe: "知识断点，常规追问无效",
        thought: "先用知识库召回基础提示，把问题拆成最小可验证台阶",
        action: `search_kb("${keyword}") → ${route.hint.slice(0, 40)}` });
    }
  }
  if (llm || fmApi.backendReady()) { sendMsgReal(text, speaker, keyword, notes, anchors); return; }
  /* v42b：演练开关只在真实通道有意义。若此刻本就是本地模式，
   * 如实告知而不是让开关一直挂着不触发——否则「开了没反应」比故障更伤信任。 */
  if (degradeArmed) {
    degradeArmed = false;
    syncDegradeArmState();
    toast("当前已是本地推理模式：降级演练需在接入真实模型后触发");
  }
  sendMsgMock(text, speaker, keyword, notes, anchors);
}

/* ---- Mock 通道：规划 → 工具三态调用 → 打字机流式 → 观察员记录 ---- */
function sendMsgMock(text, speaker, keyword, notes, anchors) {
  const body = $("chat-body");
  $("chat-send").disabled = true;
  const mode = session.mode;
  const gen = roundGen;   // v50：与真实通道同一套世代校验，Mock 也被「重新面试」作废

  // v18：连环追问概率——检测到技术关键词时，有机会连续 2 轮深挖同一点（而非固定轮转）
  const dive = maybeStartDeepDive(keyword, mode);
  if (dive.started) {
    addTimeline("提问规划", `🔍 检测到技术关键词「${keyword.slice(0, 12)}」→ 触发连环追问（连续 ${dive.left} 轮深挖同一点）`, false);
  }

  addTimeline("提问规划", `🧠 分析回答要点「${keyword.slice(0, 14)}」…`, false);
  setTimeout(() => {
    addTimeline("提问规划", `📋 决策：${planReason(speaker, keyword, notes, mode)}（置信度 ${Math.min(95, 60 + turn * 6)}%）`, false);
  }, 320);
  /* v89：派发决策落盘（Mock 通道与真实通道同款结构） */
  logAgentDecision({
    stage: "派发规划",
    observe: notes,
    thought: planReason(speaker, keyword, notes, mode),
    action: `派发 ${speaker.name} 对「${keyword.slice(0, 14)}」做追问`,
    confidence: Math.min(95, 60 + turn * 6),
  });

  setTimeout(() => {
    if (gen !== roundGen) return;   // v50：本轮已作废
    if (mode === "tech" || (mode === "general" && turn % 2 === 0)) {
      const tool = KB_QUERY_TOOL[turn % KB_QUERY_TOOL.length];
      addTimeline(speaker.name, "准备调用工具…", false);
      /* v89：自主调用工具的决策落盘——观察（缺追问素材）→ 思考（检索补证）→ 行动（search_kb） */
      logAgentDecision({
        stage: "工具调用",
        observe: `本轮为${MODE_SHORT[mode] || mode}深挖方向，需补充「${keyword.slice(0, 14)}」的追问素材`,
        thought: `泛化追问证据弱，先检索知识库（${tool}）再生成追问，追问可落到具体条目`,
        action: `search_kb("${keyword} ${tool}")`,
      });
      setTimeout(() => {
        if (gen !== roundGen) return;
        addTimeline(speaker.name, `⏳ search_kb("${keyword} ${tool}") 调用中…`, "tool");
        setTimeout(() => {
          if (gen !== roundGen) return;
          addTimeline(speaker.name, `✅ 命中 2 条（合成面经 / 合成题库）· 耗时 12ms · 开始生成追问…`, "tool");
        }, 420);
      }, 280);
    }
  }, 420);

  setTimeout(() => {
    if (gen !== roundGen) return;   // v50
    addTimeline(speaker.name, "💭 正在基于检索结果生成追问…", false);
    showTyping("生成追问中");   // v24：等待期墨点反馈
  }, 900);

  setTimeout(() => {
    if (gen !== roundGen) { hideTyping(); return; }   // v50：新一轮已开始，别再冒气泡
    hideTyping();               // v24：流式气泡接管
    /* v90：触发知识断点分支时，用工具召回的基础提示改写追问（真实通道由 system 指令完成） */
    const question = (session.branch && session.branch.kind === "unknown" && session.branch.hint)
      ? `我们把「${keyword}」拆小一点：${session.branch.hint}`
      : pickQuestion(mode, turn, keyword, speaker);
    const bubble = document.createElement("div");
    bubble.className = "msg msg-ai";
    bubble.dataset.turn = String(turn - 1);   // v28：与 session.turns 下标对齐，供实时批注定位
    /* v42 / v44 修复：锚定标签必须插在「已入 DOM 的气泡」之前。
     * 原先先 insertBefore 再 appendChild，参考节点还不在父节点里，
     * insertBefore 直接抛 NotFoundError 被 try/catch 吞掉——标签从未出现。 */
    body.appendChild(bubble);
    openAnchorRefTag(body, bubble, anchors.length);   // 标签永远落在追问内容上方
    chatAutoScroll(true);
    let i = 0;
    const timer = setInterval(() => {
      /* v50：打字机中途被「重新面试」打断 → 停表、撤掉半截气泡，绝不落盘 */
      if (gen !== roundGen) {
        clearInterval(timer);
        try { bubble.remove(); } catch (e) {}
        return;
      }
      /* 用 textContent 逐字推进再挂光标，避免把问题文本当 HTML 解析
       * （innerHTML 拼接会让文本里的标签改变 DOM 结构） */
      bubble.textContent = question.slice(0, ++i);
      const caret = document.createElement("span");
      caret.className = "caret";
      bubble.appendChild(caret);
      chatAutoScroll();
      if (i >= question.length) {
        clearInterval(timer);
        bubble.textContent = question;
        // v40：追问落地后再回挂锚点——「这次追问是因为你说了这句」
        const refHits = annotateAnchorRef(bubble, question, anchors, turn - 1);
        if (refHits.length) {
          addTimeline(speaker.name, `⚓ 追问锚定原话「${refHits[0]}」→ 依据该片段发起深挖`, "note");
        }
        /* v43：说明这一问为何这么问，并按需标注压力强度适配 */
        notePersonaBias();
        attachPersonaNote(body, bubble, speaker);
        v16MaybeAutoSpeak();
        addTimeline(speaker.name, "📮 已发送提问（流式输出完成）", false);
        startAnswerTimer();
        addTimeline("观察员", `记录证据 #${turn}（置信度 ${Math.min(95, 55 + Math.round(text.length / 12))}%）→ 写入评估上下文：${notes}`, "note");
        session.turns.push({ agent: speaker.name, question, answer: text, notes, mode, anchors, anchorRef: refHits || [] });
        persistSession();
        updateLiveTracker();
        if (turn === MAX_TURNS) addTimeline("提问规划", `已收集 ${MAX_TURNS} 轮证据 → 评估上下文就绪，面试到此结束`, false);
        $("chat-send").disabled = false;
        chatAutoScroll();
        // v32：第 5 题答完 → 面试官发送结束通知并自动收尾
        maybeFinishAtTurnLimit();
      }
    }, 28);
  }, 1250);
}

/* ==================================================================
 * v42b · 降级演练开关（主动失效）
 * ------------------------------------------------------------------
 * 三级降级此前只在文档里承诺。真正的问题不是「能不能降」，而是
 * 「演示现场能不能稳定地降一次给你看」——现场断网不可控、超时要等 60s。
 * 这里提供一个显式开关：开启后下一次 Agent 调用必然失败一次。
 * 失败是真实的失败（走与线上完全相同的 catch 分支），兜底内容出自
 * 与服务端同构的本地引擎，因此这是可复现的演练，不是伪造结果。
 * ================================================================== */
let degradeArmed = false;
let degradeDrill = false;   // 本次失败是否为演练触发（用于文案诚实标注）

/** 开启演练：下一次提问强制失败一次 */
function armDegradeDemo() {
  degradeArmed = true;
  syncDegradeArmState();
  toast("已开启降级演练：下一次面试官提问会主动失效一次");
}

/** 解除演练 */
function disarmDegradeDemo() {
  degradeArmed = false;
  syncDegradeArmState();
  toast("已解除降级演练");
}

/** 测试钩子：与 __bpFx / __bpScroll 同族，供 jsdom 断言演练开关与横幅文案 */
window.__bpDegrade = {
  arm: function () { armDegradeDemo(); },
  disarm: function () { disarmDegradeDemo(); },
  armed: function () { return degradeArmed; },
  banner: function () {
    const el = $("fallback-banner");
    if (!el) return null;
    const who = $("fallback-who");
    const reason = $("fallback-reason");
    return { hidden: el.hidden, who: who ? who.textContent : "", reason: reason ? reason.textContent : "" };
  },
};

function syncDegradeArmState() {
  const badge = $("degrade-arm-state");
  if (badge) {
    badge.textContent = degradeArmed ? "已开启 · 待触发" : "未开启";
    badge.className = "badge " + (degradeArmed ? "badge-amber" : "");
  }
  const btn = $("degrade-arm-btn");
  if (btn) btn.textContent = degradeArmed ? "⚡ 演练已就绪" : "⚡ 让下一次提问失效";
}

/**
 * 展示降级横幅：角色化 + 非阻塞。
 * 横幅只做告知，不弹窗、不中断输入，流程继续往下走。
 */
function showDegradeBanner(speaker, reason, isDrill) {
  const el = $("fallback-banner");
  if (!el) return;
  const raw = (speaker && speaker.name) || "";
  /* HR 面试官 → HR 面；技术面试官 → 技术面；压力面试官 → 压力面 */
  const who = raw ? raw.replace(/面试官\s*$/, "") + "面" : "当前";
  const whoEl = $("fallback-who");
  if (whoEl) whoEl.textContent = who;
  const reasonEl = $("fallback-reason");
  if (reasonEl) reasonEl.textContent = isDrill ? "演练触发 · " + reason : reason;
  el.hidden = false;
}

/* ---- 真实 LLM 通道：浏览器直连 OpenAI 兼容流式接口 ---- */
async function sendMsgReal(text, speaker, keyword, notes, anchors) {
  const body = $("chat-body");
  $("chat-send").disabled = true;

  addTimeline("提问规划", `🧠 分析回答要点「${keyword.slice(0, 14)}」…`, false);
  setTimeout(() => addTimeline("提问规划", `📋 决策：${planReason(speaker, keyword, notes, session.mode)}（置信度 ${Math.min(95, 60 + turn * 6)}%）`, false), 320);
  /* v89：派发决策落盘（真实通道） */
  logAgentDecision({
    stage: "派发规划",
    observe: notes,
    thought: planReason(speaker, keyword, notes, session.mode),
    action: `派发 ${speaker.name} 对「${keyword.slice(0, 14)}」做追问`,
    confidence: Math.min(95, 60 + turn * 6),
  });
  addTimeline("模型调用", `🌐 ${llmLabel()} · stream=true`, "tool");
  /* v89：模型通道决策落盘 */
  logAgentDecision({
    stage: "模型调用",
    observe: `追问文本已就绪（${speaker.name} · ${MODE_SHORT[session.mode] || session.mode}）`,
    thought: `沿用当前通道流式生成，首字延迟低于非流式，且可边生成边渲染`,
    action: `${llmLabel()} · stream=true`,
  });

  showTyping("模型生成中");     // v24：首字到达前的等待反馈
  const bubble = document.createElement("div");
  bubble.className = "msg msg-ai";
  bubble.dataset.turn = String(turn - 1);   // v28：与 session.turns 下标对齐，供实时批注定位
  bubble.innerHTML = '<span class="caret"></span>';
  /* v42 / v44 修复：先入 DOM 再插标签（否则 insertBefore 的参考节点不在父节点，抛错被吞） */
  body.appendChild(bubble);
  openAnchorRefTag(body, bubble, anchors.length);
  chatAutoScroll(true);

  const ctrl = new AbortController();
  inflightCtrl = ctrl;                 // v50：登记在途请求，供「重新面试」中止
  const gen = roundGen;                // v50：本次发送所属的轮次世代
  const killTimer = setTimeout(() => ctrl.abort(), 60000);
  let full = "";
  let streamStarted = false;
  let refHits;   // 追问命中的原话（流式结束后回填）
  try {
    /* v42b：演练开关命中则直接抛出，走与真实失败完全相同的兜底分支 */
    if (degradeArmed) {
      degradeArmed = false;
      degradeDrill = true;
      syncDegradeArmState();
      throw new Error("模拟网关无响应");
    }
    await streamChat(buildMessages(text), piece => {
      if (!streamStarted) { streamStarted = true; hideTyping(); }
      full += piece;
      /* v89：流式期间在气泡尾部挂朱红光标（textContent 换成 escHtml+caret 重绘），
       * 结束后由下方一次性还原为纯文本，光标随之消失。 */
      bubble.innerHTML = escHtml(full) + '<span class="ai-caret" aria-hidden="true"></span>';
      chatAutoScroll();
    }, ctrl.signal);
    /* v50：回复回来时这一轮可能已经被「重新面试」作废——直接丢弃，不写时间线、不写会话 */
    if (gen !== roundGen) {
      clearTimeout(killTimer);
      hideTyping();
      try { bubble.remove(); } catch (e) {}
      return;
    }
    addTimeline("模型调用", `✅ 流式输出完成（${full.length} 字）`, "tool");
    bubble.textContent = full;   /* v89：流结束，撤掉打字光标再挂锚点标签 */
    // v40：模型流式输出结束后，把「锚定你哪句话」回挂到追问气泡
    refHits = annotateAnchorRef(bubble, full, anchors, turn - 1);
    if (refHits.length) {
      addTimeline(speaker.name, `⚓ 追问锚定原话「${refHits[0]}」→ 模型复述并深挖该片段`, "note");
      /* v89：追问策略调整决策落盘——模糊回答时自主收紧到具体原话片段 */
      logAgentDecision({
        stage: "追问策略",
        observe: `回答复述了上一轮原话「${refHits[0]}」`,
        thought: `锚定原话片段深挖比泛化追问更可核查，且能给观察员留下确定性证据`,
        action: `追问锚定到原话片段（第 ${turn - 1} 轮回答）`,
      });
    }
    /* v43：真实通道下出题由模型决定，这里如实说明「参数已进提示词」，
     * 而不是假装我们知道模型一定照做。 */
    if (typeof personaPromptSuffix === "function" && personaPromptSuffix(activePersona())) {
      addTimeline("提问规划", "🧬 本轮系统提示词已携带人格参数（只影响提问方式，不参与评分）", false);
    }
    attachPersonaNote(body, bubble, speaker);
    v16MaybeAutoSpeak();
    $("fallback-banner").hidden = true;
  } catch (e) {
    clearTimeout(killTimer);
    hideTyping();
    /* v50：这一轮已被重新面试作废 → 静默收场。
     * 不能走降级分支：那会往新会话里塞一条失败横幅、一条 Mock 追问和一条证据。 */
    if (gen !== roundGen) {
      try { bubble.remove(); } catch (err) {}
      return;
    }
    /* v42：连锚定标签一起移除，避免「降级到 Mock」后留下一条无主的锚定提示 */
    const staleTag = bubble.previousElementSibling;
    if (staleTag && staleTag.classList && staleTag.classList.contains("anchor-ref-host")) staleTag.remove();
    bubble.remove();
    const reason = e.name === "AbortError" ? "超时 60s" : e.message;
    showDegradeBanner(speaker, reason, degradeDrill);
    /* v44：把降级写进会话（随后进报告）——演练才有可追溯的记录价值，
     * 否则它就只是演示当下的一次表演。turn-1 是本轮下标，与气泡 data-turn 对齐。 */
    try {
      if (!Array.isArray(session.degradeLog)) session.degradeLog = [];
      session.degradeLog.push({ turn: turn - 1, drill: !!degradeDrill, at: Date.now(), reason: String(reason).slice(0, 60) });
      persistSession();
    } catch (err) {}
    degradeDrill = false;
    toast("真实模型调用失败（" + reason + "），已自动降级为本地推理，面试继续");
    addTimeline("系统", "⚠️ 真实模型调用失败 → 自动降级 Mock 兜底", false);
    $("chat-send").disabled = false;
    sendMsgMock(text, speaker, keyword, notes, anchors);
    return;
  }
  clearTimeout(killTimer);
  if (inflightCtrl === ctrl) inflightCtrl = null;
  addTimeline("观察员", `记录证据 #${turn}（置信度 ${Math.min(95, 55 + Math.round(text.length / 12))}%）→ 写入评估上下文：${notes}`, "note");
  startAnswerTimer();
  session.turns.push({ agent: speaker.name, question: full, answer: text, notes, mode: session.mode, anchors, anchorRef: refHits });
  persistSession();
  updateLiveTracker();
  if (turn === MAX_TURNS) addTimeline("提问规划", `已收集 ${MAX_TURNS} 轮证据 → 评估上下文就绪，面试到此结束`, false);
  $("chat-send").disabled = false;
  // v32：第 5 题答完 → 面试官发送结束通知并自动收尾
  maybeFinishAtTurnLimit();
}

function finishInterview() {
  if (!requireLogin()) return;
  if (!session.turns.length) { toast("请先完成至少一轮问答，再结束面试生成报告"); return; }
  stopAnswerTimer();
  try { stopCamera(); } catch (e) {}   // 面试结束即收掉摄像头，状态检测随之停止
  addTimeline("面试教练", `汇总 ${session.turns.length} 轮对话 → 正在生成可解释评分报告与学习路径…`, false);
  switchTab("report");
}

function restartInterview() {
  if (!requireLogin()) return;
  /* v50：先把上一轮的在途回复掐掉，再清状态。
   * 顺序很重要——先 ++ 世代号，让任何已返回的回调在落盘前就判定为过期。 */
  roundGen++;
  if (inflightCtrl) {
    try { inflightCtrl.abort(); } catch (e) {}
    inflightCtrl = null;
  }
  try { stopCamera(); } catch (e) {}   // 重置前收掉摄像头，避免悬挂设备占用
  // v29 撤销支持：重置前留存会话快照（turns 内含 v28 批注 notes）
  const bpSnap = { turns: session.turns.slice(), mode: session.mode, interviewId: session.interviewId || null, voiceSegments: (session.voiceSegments || []).slice() };
  session.turns = [];
  session.voiceSegments = [];   // v40：新一轮清空表达节奏的时间戳样本
  session.degradeLog = [];      // v44：降级记录按场次记账，不把上一场的兜底算进这一场
  camWasActiveThisSession = false;   // 新一轮面试，重置摄像头开启标记（上一轮的摄像头状态不带入）
  // v22.1：一轮面试对应后端一条独立会话记录——清掉 interviewId，
  // 下次生成报告时新建（否则幂等 /sync 会把新一轮问答判重为「已入库」，
  // 报告页读到的是上一轮的旧数据）
  session.interviewId = null;
  persistSession();
  turn = 0;
  // v32：新一轮可继续答题（上一轮由第 5 题触发的自动结束状态一并清除）
  interviewClosed = false;
  lockInput(false);
  resetAnswerTimer();
  deepDive = { topic: null, left: 0 };
  $("chat-body").innerHTML = '<div class="msg msg-system">面试开始：选择模式并发送第一条消息，AI 面试官团队将依次提问</div>';
  $("timeline").innerHTML = '<div class="tl-item" style="color:var(--faint)">面试开始后，这里实时展示提问规划、资料检索与证据记录。</div>';
  /* v89：长程记忆——开面时读历史定位薄弱维度，本轮追问自动加压 */
  session.focusDim = weakDimFromHistory();
  if (session.focusDim) {
    setTimeout(() => addTimeline("提问规划", `🧠 长程记忆：近几场「${session.focusDim.name}」均分 ${session.focusDim.avg}（全场最低）→ 本场已加大该方向追问力度`, "note"), 400);
  }
  setCurrentSpeaker("提问规划");
  // 重置实时能力追踪器与进度条
  $("live-radar").innerHTML = "";
  $("live-turn").textContent = `0/${MAX_TURNS}`;
  $("live-words").textContent = "0";
  $("live-digits").textContent = "0";
  $("live-conf").textContent = "—";
  $("live-hint").className = "live-hint";
  $("live-hint").textContent = "发送第一条回答后开始追踪";
  $("progress-bar").style.width = "0%";
  $("fallback-banner").hidden = true;
  /* v43：新一轮开面时快照人格参数——本场策略固定，中途重测不影响已开始的这场 */
  if (typeof capturePersona === "function") capturePersona();
  renderPersonaCapsule();
  const sbBadge0 = $("sb-interview-badge");
  if (sbBadge0) { sbBadge0.textContent = `0/${MAX_TURNS}`; sbBadge0.style.background = "var(--brand-bg)"; sbBadge0.style.color = "var(--brand)"; }
  lastReportSig = "";
  lastBackendPayload = null;   // v52：新一轮作废上一场的服务端评分缓存
  renderReport();
  toast("已重置本轮面试（历史进步曲线已保留）", function () {
    session.turns = bpSnap.turns;
    session.mode = bpSnap.mode;
    session.interviewId = bpSnap.interviewId;
    session.voiceSegments = bpSnap.voiceSegments || [];
    turn = session.turns.length;
    persistSession();
    restoreSession();
    toast("已撤销重置，恢复到 " + turn + " 轮对话");
  });
}

/* ---- 语音输入（Web Speech API，零成本） ----
 * v40：从「说完一次性填进输入框」升级为「边说边转写、边说边可追问」：
 *   interimResults 流式转写 → 输入框与实时字幕同步生长 → 停顿 1.6s 自动提交，
 *   面试官基于流式文本继续提问。同时把每段语音的时长/字数记为时间戳，
 *   供报告做「语速 / 停顿 / 口头禅密度」的表达层分析（音频不出浏览器）。 */
let voiceCommitted = "", voiceInterim = "", voiceSegStart = 0, voiceSilenceTimer = null, voiceAutoPending = false;
/* v44.1 · 语音输入的三处修补位：
 *   voiceBase      —— 开麦前已经打好的文字，不能被转写结果覆盖（之前会直接冲掉）
 *   voiceRestarts  —— 浏览器会在静音或约 60s 后自行结束识别，记自动续接次数防死循环
 *   lastVoiceError —— 最近一次错误码，供开发者模式的自检面板读取
 */
let voiceBase = "", voiceRestarts = 0, lastVoiceError = null;
/* v46：服务端转写用独立的控制器与提交定时器，和浏览器接口那条链路互不干扰 */
let serverAsrCtl = null, serverSubmitTimer = null;

/* 浏览器抛出的错误码直接甩给访客没人看得懂，而且「没开口」根本不是错误。
 * 这里做一次分型：能给出可行动建议的给建议，正常的静音与主动停止静默处理。 */
const VOICE_ERR_HINT = {
  "not-allowed": "麦克风权限被拒绝：点地址栏左侧的锁形图标，允许麦克风后重试",
  "service-not-allowed": "浏览器或系统禁用了语音识别服务：请在权限设置中开启",
  "audio-capture": "没有检测到可用麦克风：确认设备已连接、未被其他程序占用",
  network: "连不上语音识别服务：这条链路走厂商云端，境内网络常被拦。可直接用键盘输入，或改用服务端转写",
  "language-not-supported": "当前语言不被识别服务支持",
  "bad-grammar": "识别参数有误，请重试",
};

/* 这些错误重试也没用（权限、设备、参数、网络本身不通），
 * 必须立刻停，不能交给后面的「自动续接」再试三次。 */
const VOICE_FATAL = ["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported", "bad-grammar", "network"];

/** @param {string} code @returns {string} 中文提示；空串表示不必提示 */
function voiceErrorHint(code) {
  if (code === "no-speech") return ""; // 没开口，不是错误
  if (code === "aborted") return ""; // 主动停止，不是错误
  return VOICE_ERR_HINT[code] || "语音识别中断，可改用键盘输入";
}

/** 按自检结果给一句「该修哪一环」，而不是只说失败 */
function voiceCheckAdvice(r) {
  if (!r.secure) return "当前不是安全上下文（需 https 或 localhost），浏览器会拒绝麦克风。";
  if (r.pref === false) return "「个人中心 · 偏好设置」里关闭了语音输入，打开后再试。";
  /* 只认显式的 false：读不到（旧调用方不传这个字段）不代表没有录音接口 */
  if (r.micApi === false) return "当前浏览器没有录音接口，无法采集音频，可直接用键盘输入。";
  if (r.link === "服务端转写")
    return "当前走服务端转写：录音在本机编码后提交后端，由模型转写，境内可用，音频不落盘。";
  if (r.engine === "不支持")
    return "当前浏览器没有语音识别接口，后端也没有开启转写：Chrome / Edge 可用，现在可直接用键盘输入。";
  if (r.lastError === "not-allowed" || r.lastError === "service-not-allowed")
    return "麦克风权限被拒：点地址栏左侧锁形图标 → 网站设置 → 麦克风 → 允许，然后刷新页面。";
  if (r.lastError === "network")
    return "浏览器接口连不上厂商云端（境内常见）。后端可用时会自动改走服务端转写；也可以用键盘输入。";
  if (r.lastError === "audio-capture") return "没有可用麦克风：检查设备连接，或是否被其他程序占用。";
  return "前置条件就绪。若仍无转写，按一次麦克风按钮后再回来这里看最近错误码。";
}

function renderVoiceSelfCheck() {
  const box = $("voice-check-out");
  if (!box) return;
  const r = voiceSelfCheck();
  const mark = b => (b ? "✅" : "❌");
  const rows = [
    ["转写链路", `${r.link === "不可用" ? "❌" : "✅"} ${r.link}`],
    ["安全上下文", `${mark(r.secure)} ${r.protocol || "未知协议"}`],
    ["识别引擎", `${r.engine === "不支持" ? "❌" : "✅"} ${r.engine}`],
    ["麦克风接口", `${mark(r.micApi)} getUserMedia`],
    ["偏好开关", r.pref == null ? "— 读取失败" : `${mark(r.pref)} ${r.pref ? "已开启" : "已关闭"}`],
    ["最近错误码", r.lastError],
  ];
  box.innerHTML =
    rows.map(([k, v]) => `<div class="vc-row"><span class="vc-k">${k}</span><span class="vc-v">${escHtml(v)}</span></div>`).join("") +
    `<p class="hint" style="margin:10px 0 0">${escHtml(voiceCheckAdvice(r))}</p>`;
  const st = $("voice-check-state");
  if (st) {
    /* 徽标要看得懂结论：引擎缺失 / 协议受限 / 权限被拒 / 网络受限 / 条件就绪。
     * 之前只看引擎与协议，权限被拒时仍显示「条件就绪」，自相矛盾。 */
    const err = r.lastError;
    st.textContent =
      r.engine === "不支持"
        ? "引擎缺失"
        : !r.secure
          ? "协议受限"
          : err === "not-allowed" || err === "service-not-allowed"
            ? "权限被拒"
            : err === "network"
              ? "网络受限"
              : err === "audio-capture"
                ? "无可用设备"
                : "条件就绪";
  }
}
function voiceSelfCheck() {
  let pref = null;
  try {
    const p = getProfile();
    pref = !!(p && p.prefs && p.prefs.voice);
  } catch (e) {
    /* 读不到偏好就保持 null，自检面板会显示「读取失败」而不是假装已开启 */
  }
  return {
    secure: !!window.isSecureContext,
    protocol: (typeof location !== "undefined" && location.protocol) || "",
    engine: window.SpeechRecognition
      ? "SpeechRecognition"
      : window.webkitSpeechRecognition
        ? "webkitSpeechRecognition"
        : "不支持",
    /* v46：真正会用哪条链路——服务端可用时优先服务端，浏览器接口只在没有后端时兜底 */
    link: asrEngine(),
    micApi: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    pref,
    lastError: lastVoiceError ? lastVoiceError.code : "本次会话未触发",
  };
}

function setVoiceLive(text, meta, state) {
  const bar = $("voice-live");
  if (!bar) return;
  if (text == null) {
    bar.hidden = true;
    bar.className = "voice-live";
    const et = $("voice-live-text"), em = $("voice-live-meta");
    if (et) et.textContent = "";
    if (em) em.textContent = "";
    return;
  }
  bar.hidden = false;
  bar.className = "voice-live" + (state ? " " + state : "");
  const t = $("voice-live-text"), m = $("voice-live-meta");
  if (t) t.textContent = text;
  if (m) m.textContent = meta || "";
}

function voiceSyncInput() {
  const input = $("chat-input");
  if (!input) return;
  const said = (voiceCommitted + voiceInterim).replace(/\s+/g, " ").trim();
  /* v44.1：开麦前已经打好的文字要先留住。之前直接赋值，
   * 访客先写两句再补语音，一开口原文就被整段吞掉。 */
  input.value = voiceBase ? (said ? voiceBase + " " + said : voiceBase) : said;
}

/** 记一段语音的时长与字数（时间戳留在本地，只用于表达节奏统计） */
function recordVoiceSegment(text, ms) {
  if (!text || !ms || ms < 200) return;
  if (!Array.isArray(session.voiceSegments)) session.voiceSegments = [];
  session.voiceSegments.push({ chars: text.length, ms, at: voiceSegStart, text: String(text).slice(0, 120) });
  persistSession();
}

/** 停顿判定为「说完了」→ 自动提交（语音面试的自然交互，无需再点发送） */
function commitVoiceTurn() {
  if (!listening) return;
  const input = $("chat-input");
  const text = input ? input.value.trim() : "";
  if (text.length < 2) return;
  voiceAutoPending = true;
  try { recognition && recognition.stop(); } catch (e) {}
  setVoiceLive(text.slice(-70), "已转写 · 提交中", "done");
  addTimeline("系统", `🎤 流式转写完成（${text.length} 字）→ 自动提交，面试官基于这段文本继续追问`, false);
  try { analyzeVoiceInput(text, Date.now() - voiceStartAt); } catch (e) {}
  setTimeout(() => { voiceAutoPending = false; sendMsg(); }, 220);
}

/* ---- v46：服务端转写链路 ----
 * 浏览器接口在境内连不上厂商云端，所以「后端可用」时优先走这条：
 * 录音 → 本地转 16k WAV → 每 6 秒提交一段 → 文本落进输入框。 */
function micReset() {
  listening = false;
  const btn = $("mic-btn");
  if (btn) {
    btn.textContent = "🎤";
    btn.classList.remove("btn-primary");
  }
}

function serverVoiceMeta(text) {
  const sum = rhythmSummary(session.voiceSegments);
  return sum.hasData ? `${sum.cpm} 字/分 · 已转写 ${text.length} 字` : `已转写 ${text.length} 字`;
}

async function startServerVoice() {
  voiceStartAt = Date.now();
  voiceSegStart = Date.now();
  voiceCommitted = "";
  voiceInterim = "";
  /* 开麦前手打的字要留在前面，转写结果接上去 */
  voiceBase = ($("chat-input") ? $("chat-input").value : "").replace(/\s+/g, " ").trim();
  voiceRestarts = 0;
  lastVoiceError = null;
  listening = true;
  const btn = $("mic-btn");
  if (btn) {
    btn.textContent = "🔴";
    btn.classList.add("btn-primary");
  }
  setVoiceLive("", "正在连接麦克风…", "on");
  try {
    serverAsrCtl = await startServerAsr({
      onText(text) {
        if (serverSubmitTimer) {
          clearTimeout(serverSubmitTimer);
          serverSubmitTimer = null;
        }
        voiceCommitted = (voiceCommitted + " " + text).replace(/\s+/g, " ").trim();
        voiceSyncInput();
        recordVoiceSegment(text, Date.now() - voiceSegStart);
        voiceSegStart = Date.now();
        setVoiceLive(voiceCommitted.slice(-70), serverVoiceMeta(voiceCommitted), "on");
      },
      onSilence() {
        /* 静音后再给一段文本落地的时间：录音还在上传时立刻提交会截断最后半句 */
        if (serverSubmitTimer) clearTimeout(serverSubmitTimer);
        serverSubmitTimer = setTimeout(() => {
          serverSubmitTimer = null;
          if (voiceCommitted.trim().length >= 2) finishServerVoice(true);
        }, 1400);
      },
      onError(err) {
        const code = (err && err.message) || "asr_failed";
        lastVoiceError = { code, at: Date.now() };
        /* 权限失效 / 服务端没开转写：重试也没用，直接收手并说明 */
        if (/asr_unauthorized|asr_http_503/.test(code)) {
          toast("🎤 " + asrErrHint(err));
          finishServerVoice(false);
        }
      },
    });
    addTimeline("系统", "🎤 语音输入已开启（服务端转写 · 边录边分段），请开始说话…", false);
  } catch (err) {
    micReset();
    setVoiceLive(null);
    const name = (err && err.name) || "";
    toast(
      name === "NotAllowedError"
        ? "🎤 麦克风权限被拒绝：点地址栏左侧锁形图标，允许麦克风后重试（也可以直接打字）"
        : name === "NotFoundError"
          ? "🎤 没有检测到可用麦克风"
          : "🎤 麦克风启动失败：" + ((err && err.message) || "未知原因")
    );
  }
}

/** 收尾：停录并把最后一段传完再判断成功与否（否则最后半句会丢） */
async function finishServerVoice(auto) {
  if (serverSubmitTimer) {
    clearTimeout(serverSubmitTimer);
    serverSubmitTimer = null;
  }
  const ctl = serverAsrCtl;
  serverAsrCtl = null;
  listening = false;
  micReset();
  if (!ctl) return;
  setVoiceLive(voiceCommitted ? voiceCommitted.slice(-70) : "", "正在收尾…", "on");
  try {
    await ctl.stop();
  } catch (e) {}
  const heard = voiceCommitted.trim();
  const left = ($("chat-input") ? $("chat-input").value : "").trim();
  if (!heard) {
    setVoiceLive(null);
    return;
  }
  if (auto) {
    voiceAutoPending = true;
    setVoiceLive(left.slice(-70), "已转写 · 提交中", "done");
    addTimeline("系统", `🎤 转写完成（${left.length} 字）→ 自动提交，面试官基于这段文本继续追问`, false);
    try { analyzeVoiceInput(left, Date.now() - voiceStartAt); } catch (e) {}
    setTimeout(() => {
      voiceAutoPending = false;
      sendMsg();
    }, 220);
    return;
  }
  setVoiceLive(left.slice(-70), "转写完成 · Enter 发送 / 点「发送」", "done");
  toast("语音转写完成，已填入输入框");
  setTimeout(() => {
    if (!listening && !voiceAutoPending) setVoiceLive(null);
  }, 2600);
}

function toggleVoice() {
  try { if (!getProfile().prefs.voice) { toast("语音输入已在「个人中心 · 偏好设置」中关闭"); return; } } catch (e) {}
  /* 后端能转写就走服务端：浏览器接口在境内基本连不上，不该让访客先撞一次墙 */
  if (listening && serverAsrCtl) { finishServerVoice(false); return; }
  if (asrServerReady()) { startServerVoice(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast("当前浏览器没有语音识别接口（Chrome / Edge 可用），可以直接键盘输入");
    return;
  }
  if (listening) { try { recognition.stop(); } catch (e) {} return; }
  recognition = new SR();
  recognition.lang = "zh-CN";
  recognition.interimResults = true;    // v40：流式中间结果——边说边出字
  recognition.continuous = true;        // 长回答不因一句停顿就断
  recognition.maxAlternatives = 1;
  voiceStartAt = Date.now();
  voiceSegStart = Date.now();
  voiceCommitted = "";
  voiceInterim = "";
  /* 记住开麦前输入框里已有的内容，转写结果接在它后面而不是替换它 */
  voiceBase = ($("chat-input") ? $("chat-input").value : "").replace(/\s+/g, " ").trim();
  voiceRestarts = 0;
  lastVoiceError = null;
  listening = true;
  $("mic-btn").textContent = "🔴";
  $("mic-btn").classList.add("btn-primary");
  setVoiceLive("", "开始说话…", "on");
  addTimeline("系统", "🎤 语音识别已开启（浏览器接口 · 走厂商云端），请开始说话…", false);
  recognition.onresult = e => {
    let interim = "", finalText = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const txt = (r[0] && r[0].transcript) || "";
      if (r.isFinal) finalText += txt; else interim += txt;
    }
    if (finalText) {
      voiceCommitted += finalText;
      recordVoiceSegment(finalText, Date.now() - voiceSegStart);
      voiceSegStart = Date.now();
    }
    voiceInterim = interim;
    voiceSyncInput();
    const full = (voiceCommitted + voiceInterim).trim();
    const sum = rhythmSummary(session.voiceSegments);
    setVoiceLive(full.slice(-70), sum.hasData ? `${sum.cpm} 字/分 · 已转写 ${full.length} 字` : `已转写 ${full.length} 字`, "on");
    // 停顿 1.6s 没有新内容即认为一句话说完
    if (voiceSilenceTimer) clearTimeout(voiceSilenceTimer);
    voiceSilenceTimer = setTimeout(commitVoiceTurn, 1600);
  };
  recognition.onerror = e => {
    lastVoiceError = { code: e.error, at: Date.now() };
    /* 不可恢复的错误直接收手：之前权限被拒后 onend 还会自动续接，
     * 连试三次全失败，按钮闪三下、日志刷三条，用户只觉得更坏了。 */
    if (VOICE_FATAL.indexOf(e.error) >= 0) listening = false;
    /* 「没开口」与「主动停止」不是故障，弹红色报错只会让人以为功能坏了 */
    if (e.error === "no-speech") {
      setVoiceLive("", "没听到声音，请再说一次（或直接键盘输入）", "on");
      return;
    }
    const hint = voiceErrorHint(e.error);
    if (!hint) return;
    setVoiceLive(null);
    toast("🎤 " + hint);
    try {
      logDev("warn", `语音识别失败：${e.error}`);
    } catch (err) {}
  };
  recognition.onend = () => {
    if (voiceSilenceTimer) {
      clearTimeout(voiceSilenceTimer);
      voiceSilenceTimer = null;
    }
    /* 浏览器会在静音或约 60s 后自行结束识别。长回答不该因此中断，
     * 只要没在自动提交、也没超过续接上限，就悄悄接上，并把状态说清楚。 */
    if (listening && !voiceAutoPending && voiceRestarts < 3) {
      voiceRestarts++;
      try {
        recognition.start();
        const said = (voiceCommitted + voiceInterim).trim();
        setVoiceLive(said.slice(-70), `仍在听（自动续接 ${voiceRestarts}/3）`, "on");
        return;
      } catch (err) {
        /* 续接失败就走正常收尾 */
      }
    }
    listening = false;
    $("mic-btn").textContent = "🎤";
    $("mic-btn").classList.remove("btn-primary");
    if (voiceAutoPending) return; // 自动提交链路自己收尾
    /* 只有本次真的转写出内容才算「转写完成」。之前看的是输入框有没有字，
     * 于是权限被拒、一个字都没识别出来时也会弹「语音转写完成」，是假成功。 */
    const heard = (voiceCommitted + voiceInterim).trim();
    const left = ($("chat-input") ? $("chat-input").value : "").trim();
    if (heard) {
      setVoiceLive(left.slice(-70), "转写完成 · Enter 发送 / 点「发送」", "done");
      toast("语音转写完成，已填入输入框");
      setTimeout(() => {
        if (!listening && !voiceAutoPending) setVoiceLive(null);
      }, 2600);
    } else {
      setVoiceLive(null);
    }
  };
  try {
    recognition.start();
  } catch (e) {
    /* 上一次识别还没完全释放时 start 会抛 InvalidStateError，
     * 之前会停在「🔴 正在录」的假状态里，按钮看起来坏了。 */
    listening = false;
    $("mic-btn").textContent = "🎤";
    $("mic-btn").classList.remove("btn-primary");
    setVoiceLive(null);
    toast(
      e && e.name === "InvalidStateError"
        ? "麦克风正忙，请稍等一秒再按一次"
        : "麦克风启动失败：" + ((e && e.message) || "未知原因")
    );
  }
}

/* ---- TTS 朗读 / 停止（speechSynthesis，零成本） ---- */
function speakLast() {
  if (!("speechSynthesis" in window)) { toast("当前浏览器不支持语音合成"); return; }
  const btn = $("tts-btn");
  if (speaking) { speechSynthesis.cancel(); return; }
  const bubbles = document.querySelectorAll("#chat-body .msg-ai");
  if (!bubbles.length) { toast("暂无面试官问题可朗读"); return; }
  const u = new SpeechSynthesisUtterance(bubbles[bubbles.length - 1].textContent);
  u.lang = "zh-CN";
  u.rate = 1;
  u.onend = u.onerror = () => { speaking = false; btn.textContent = "🔊 朗读"; };
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  speaking = true;
  btn.textContent = "⏹ 停止";
}

/* ---- 恢复上次会话 ---- */
function restoreSession() {
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === session.mode));
  $("chat-mode-label").textContent = modeLabelWithCount(session.mode);
  session.turns.forEach((t, i) => {
    // v40：恢复会话时同样重建锚点高亮，可解释性不因刷新而丢失
    const anchors = (t.anchors && t.anchors.length) ? t.anchors : anchorPhrases(t.answer);
    const bubble = document.createElement("div");
    bubble.className = "msg msg-user";
    bubble.dataset.turn = String(i);
    bubble.innerHTML = anchorHtml(t.answer, anchors) + anchorStripHtml(anchors, i);
    $("chat-body").appendChild(bubble);
    const div = document.createElement("div");
    div.className = "msg msg-ai";
    div.textContent = t.question;
    /* v42 / v44 修复：恢复会话同理——先把气泡放进 DOM，再插上方的锚定标签 */
    $("chat-body").appendChild(div);
    openAnchorRefTag($("chat-body"), div, anchors.length);
    if (t.anchorRef && t.anchorRef.length) annotateAnchorRef(div, t.question, anchors, i);
    addTimeline(t.agent, `（恢复）提问：${t.question.slice(0, 30)}…`, false);
    addTimeline("观察员", `（恢复）证据 #${i + 1}：${t.notes}`, "note");
  });
  turn = session.turns.length;
  if (turn > 0) {
    setCurrentSpeaker(session.turns[turn - 1].agent);
    updateLiveTracker();
  }
  // v32：恢复（或撤销重置）到已满 5 轮的会话时，输入框保持收尾态
  if (turn >= MAX_TURNS) { interviewClosed = true; lockInput(true); }
  else { interviewClosed = false; lockInput(false); }
  /* v42：恢复历史会话后落在「最新一轮」，而不是停在几轮之前的老消息上 */
  chatAutoScroll(true);
}
function addMsg(cls, text) {
  const body = $("chat-body");
  const div = document.createElement("div");
  div.className = "msg " + cls;
  div.textContent = text;
  body.appendChild(div);
  chatAutoScroll();
}

/* ---- v24 · 打字指示器：LLM 流式前的等待反馈（三点墨点 + 等宽标签） ---- */
function showTyping(label) {
  hideTyping();
  const body = $("chat-body");
  const div = document.createElement("div");
  div.className = "msg msg-ai msg-typing";
  div.id = "typing-row";
  const dots = document.createElement("span");
  dots.className = "typing-dots";
  dots.innerHTML = "<i></i><i></i><i></i>";
  const tag = document.createElement("span");
  tag.className = "typing-label";
  tag.textContent = label || "思考中";
  div.appendChild(dots);
  div.appendChild(tag);
  body.appendChild(div);
  chatAutoScroll();
}
function hideTyping() {
  const t = document.getElementById("typing-row");
  if (t) t.remove();
}

/* ---- v24 · 空状态建议入口：点击chip填入输入框并聚焦（游客由 focus 保护引导登录） ---- */
function fillChatSuggestion(text) {
  const input = $("chat-input");
  if (!input) return;
  input.value = text;
  input.focus();
}

/* ============ v33 · 摄像头面试状态监测（前端检测 + 后端聚合） ============ */
/* 设计：前端用 face-api.js（按需从 CDN 加载，默认零运行时依赖）在本地识别
 * 「人脸是否在场 / 是否专注」，仅把结构化结果发给后端；后端 InterviewStatusEvent
 * 持久化并聚合在场率 / 专注率，作为「后台检测面试状态」的权威状态方。原始视频帧不出浏览器。 */
let camStream = null, camVideo = null, camOn = false;
let faceApiLoading = false, faceApiReady = false, faceApiFailed = false;
let camDetectTimer = null, camSendTimer = null;
let camInterviewId = null;
let camLastDetect = null;
let camLastLabel = "";
let camLastSentAt = 0;
/* v34：最近一次后台聚合结果（在场率/专注率/采样次数），供评估报告直接复用——
 * 后端不可用时报告仍能展示本地已知的检测汇总。 */
let camLastSummary = null;
/* 本次面试会话是否真的开过摄像头（finishInterview 收掉摄像头后仍能追溯，
 * 用于报告在「两端都无采样」时给出诚实提示，而非误导为「未开启摄像头」）。 */
let camWasActiveThisSession = false;

/* 同源自托管优先：public/models/faceapi/ 随镜像(backend/static)与 Pages 一并分发，
 * 国内网络不受 jsDelivr 影响；加载失败再回退 CDN。
 * 注意：npm 包 face-api.js **不含 weights/ 目录**（该路径 404），权重回退必须走 GitHub raw，
 * 这是此前「在场监测不可用」的根因。 */
const FACEAPI_LIB_LOCAL = "models/faceapi/face-api.min.js";
const FACEAPI_WEIGHTS_LOCAL = "models/faceapi/weights";
const FACEAPI_JS = "https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js";
const FACEAPI_WEIGHTS = "https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights";

function setCamState(label, cls) {
  const el = $("cam-state");
  if (!el) return;
  el.textContent = label;
  el.className = "cam-state" + (cls ? " s-" + cls : "");
}

async function ensureInterviewId() {
  if (session.interviewId) return session.interviewId;
  try {
    const res = await fetch(fmApi.q("/api/interviews"), {
      method: "POST",
      headers: fmApi.authHeaders(),
      body: JSON.stringify({ mode: session.mode || "general", job: "" }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    session.interviewId = (await res.json()).id;
    persistSession();
    return session.interviewId;
  } catch (e) {
    return null;   // 后端不可用则仅做本地检测，不上报
  }
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => (window.faceapi ? resolve() : reject(new Error("faceapi 未挂载：" + src)));
    s.onerror = () => reject(new Error("脚本加载失败：" + src));
    document.head.appendChild(s);
  });
}

async function loadFaceApi() {
  if (faceApiReady || faceApiFailed) return faceApiReady;
  if (faceApiLoading) return false;
  faceApiLoading = true;
  try {
    if (!window.faceapi) {
      try {
        await loadScriptOnce(FACEAPI_LIB_LOCAL);   // 同源自托管优先
      } catch (e) {
        await loadScriptOnce(FACEAPI_JS);          // CDN 兜底
      }
    }
    if (!window.faceapi || !window.faceapi.nets || !window.faceapi.nets.tinyFaceDetector) {
      throw new Error("face-api 未就绪");
    }
    try {
      await window.faceapi.nets.tinyFaceDetector.loadFromUri(FACEAPI_WEIGHTS_LOCAL); // 同源权重优先
    } catch (e) {
      await window.faceapi.nets.tinyFaceDetector.loadFromUri(FACEAPI_WEIGHTS);       // CDN 权重兜底
    }
    faceApiReady = true;
  } catch (e) {
    faceApiFailed = true;
    faceApiReady = false;
  } finally {
    faceApiLoading = false;
  }
  return faceApiReady;
}

async function toggleCamera() {
  if (!requireLogin()) return;
  if (camOn) { stopCamera(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast("当前环境不支持摄像头（需 HTTPS 或 localhost）");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false });
  } catch (e) {
    const name = e && e.name;
    const msg = name === "NotAllowedError" ? "摄像头权限被拒绝" :
                name === "NotFoundError" ? "未找到摄像头设备" : "无法打开摄像头";
    toast(msg);
    return;
  }
  camStream = stream;
  camVideo = $("cam-preview");
  camVideo.srcObject = camStream;
  try { await camVideo.play(); } catch (e) {}
  camOn = true;
  camWasActiveThisSession = true;   // 标记本次面试确实开过摄像头，供报告诚实归因
  const btn = $("cam-btn");
  if (btn) { btn.classList.add("btn-primary"); btn.textContent = "📷"; }
  $("cam-bar").hidden = false;
  setCamState("检测中…", "off");
  camInterviewId = await ensureInterviewId();
  camDetectTimer = setInterval(camDetectLoop, 1500);
  camSendTimer = setInterval(camSendLoop, 2500);
  // 立即发一次「摄像头已开启」心跳，让后端立刻开始记录
  camSend({ face_present: null, attentive: null, label: "摄像头已开启 · 初始化", turn: session.turns.length, detector: "heartbeat" });
  loadFaceApi().then((ok) => { if (!ok) setCamState("在场监测不可用（模型加载失败）", "warn"); });
  addTimeline("系统", "📷 摄像头已开启，后台开始监测面试状态（在场 / 专注）", false);
  toast("摄像头已开启，后台开始监测面试状态");
}

async function camDetectLoop() {
  if (!camOn || !camVideo || !camVideo.videoWidth) return;
  let face_present = null, attentive = null, label = "检测中…";
  if (faceApiReady && window.faceapi) {
    try {
      const det = await window.faceapi.detectSingleFace(
        camVideo, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
      );
      if (det) {
        face_present = true;
        const vw = camVideo.videoWidth, vh = camVideo.videoHeight;
        const cx = det.box.x + det.box.width / 2;
        const cy = det.box.y + det.box.height / 2;
        const offX = Math.abs(cx - vw / 2) / (vw / 2);
        const offY = Math.abs(cy - vh / 2) / (vh / 2);
        attentive = offX < 0.45 && offY < 0.55;   // 大致居中 = 面向镜头
        label = attentive ? "专注面试中" : "在场但注意力分散";
      } else {
        face_present = false;
        label = "暂离（未检测到人脸）";
      }
    } catch (e) {
      faceApiFailed = true;   // 检测出错则回退到「不可用」提示，不阻塞面试
    }
  } else if (faceApiFailed) {
    label = "在场监测不可用（模型加载失败）";
  }
  if (label && label !== "检测中…") {
    const cls = face_present === false ? "bad" : (attentive === false && face_present === true ? "warn" : (face_present ? "ok" : "off"));
    setCamState(label, cls);
    camLastDetect = { face_present, attentive, label, turn: session.turns.length, detector: faceApiReady ? "faceapi" : (faceApiFailed ? "unavailable" : "init") };
  }
}

function camSendLoop() {
  if (!camOn) return;
  const now = Date.now();
  if (now - camLastSentAt < 2200) return;
  const st = camLastDetect || { face_present: null, attentive: null, label: "摄像头已开启", turn: session.turns.length, detector: "heartbeat" };
  camSend(st);
  camLastSentAt = now;
}

async function camSend(status) {
  if (!status || (status.label === camLastLabel && status.detector !== "heartbeat")) return;
  camLastLabel = status.label;
  if (!camInterviewId) camInterviewId = await ensureInterviewId();
  if (!camInterviewId) return;   // 无后端则仅本地显示
  try {
    const res = await fetch(fmApi.q("/api/interviews/" + camInterviewId + "/status"), {
      method: "POST",
      headers: fmApi.authHeaders(),
      body: JSON.stringify({
        face_present: status.face_present, attentive: status.attentive,
        label: status.label, turn: status.turn || 0, detector: status.detector || "faceapi",
      }),
    });
    if (res.ok) {
      const j = await res.json();
      camLastSummary = j;   // v34：报告页复用在场率/专注率
      if (j && j.presence_rate != null) {
        const ar = j.attentive_rate != null ? j.attentive_rate + "%" : "—";
        $("cam-sub").textContent = `在场率 ${j.presence_rate}% · 专注率 ${ar}（后台聚合 ${j.count} 次采样）`;
      }
    }
  } catch (e) { /* 静默，下一节拍重试 */ }
}

function stopCamera() {
  if (!camOn && !camStream) return;
  camOn = false;
  if (camDetectTimer) { clearInterval(camDetectTimer); camDetectTimer = null; }
  if (camSendTimer) { clearInterval(camSendTimer); camSendTimer = null; }
  if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
  if (camVideo) { try { camVideo.srcObject = null; } catch (e) {} camVideo = null; }
  const btn = $("cam-btn");
  if (btn) { btn.classList.remove("btn-primary"); btn.textContent = "📷"; }
  const bar = $("cam-bar");
  if (bar) bar.hidden = true;
  if (camInterviewId) {
    camSend({ face_present: false, attentive: null, label: "摄像头已关闭", turn: session.turns.length, detector: "heartbeat" }).catch(() => {});
  }
  camLastDetect = null;
  camLastLabel = "";
}

/* 面试结束 / 重置 / 离开页面时收掉摄像头，避免悬挂设备占用 */
window.addEventListener("beforeunload", function () { try { stopCamera(); } catch (e) {} });


/* ============================================================
 * v41 · 移动端视口适配（滚动克制 / 可视高度 / 键盘可见）
 * ============================================================ */

/* 流式输出不抢用户滚动：只有「本来就在看底部」或本轮是新消息时才跟随。
 * 原先每来一个 token 都写 scrollTop=scrollHeight，用户向上翻历史会被强行拽回底部。 */
function chatAutoScroll(force) {
  const body = $("chat-body");
  if (!body) return;
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 90;
  if (force || nearBottom) body.scrollTop = body.scrollHeight;
}

/* 可视高度写入 --app-vh：iOS Safari < 15.4 不支持 dvh 时，靠它让对话框跟随可视区收缩。
 * v42：统一委托给 boot.js 的 syncViewportVars（同时写 --kb-h 与 .kb-open），
 * 这里保留同名入口，避免旧调用点与测试断言失效。 */
function syncAppViewport() {
  if (typeof syncViewportVars === "function") syncViewportVars();
}
