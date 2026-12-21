// Xeroyo — a free AI assistant that runs on your own device.
import DOMPurify from "./vendor/purify.es.mjs";
import { Marked } from "./vendor/marked.esm.js";

const ICONS = {"plus":"<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />","message-square":"<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\" />","trash-2":"<path d=\"M10 11v6\" /><path d=\"M14 11v6\" /><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /><path d=\"M3 6h18\" /><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />","settings":"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\" /><circle cx=\"12\" cy=\"12\" r=\"3\" />","paperclip":"<path d=\"m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551\" />","mic":"<path d=\"M12 19v3\" /><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\" /><rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\" />","square":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />","arrow-up":"<path d=\"m5 12 7-7 7 7\" /><path d=\"M12 19V5\" />","copy":"<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />","check":"<path d=\"M20 6 9 17l-5-5\" />","volume-2":"<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\" /><path d=\"M16 9a5 5 0 0 1 0 6\" /><path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\" />","refresh-cw":"<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />","eye":"<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /><circle cx=\"12\" cy=\"12\" r=\"3\" />","download":"<path d=\"M12 15V3\" /><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /><path d=\"m7 10 5 5 5-5\" />","x":"<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />","globe":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\" /><path d=\"M2 12h20\" />","sparkles":"<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /><path d=\"M20 2v4\" /><path d=\"M22 4h-4\" /><circle cx=\"4\" cy=\"20\" r=\"2\" />","code":"<path d=\"m16 18 6-6-6-6\" /><path d=\"m8 6-6 6 6 6\" />","palette":"<path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\" /><circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" />","cpu":"<path d=\"M12 20v2\" /><path d=\"M12 2v2\" /><path d=\"M17 20v2\" /><path d=\"M17 2v2\" /><path d=\"M2 12h2\" /><path d=\"M2 17h2\" /><path d=\"M2 7h2\" /><path d=\"M20 12h2\" /><path d=\"M20 17h2\" /><path d=\"M20 7h2\" /><path d=\"M7 20v2\" /><path d=\"M7 2v2\" /><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\" /><rect x=\"8\" y=\"8\" width=\"8\" height=\"8\" rx=\"1\" />","zap":"<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />","menu":"<path d=\"M4 5h16\" /><path d=\"M4 12h16\" /><path d=\"M4 19h16\" />","image":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" /><circle cx=\"9\" cy=\"9\" r=\"2\" /><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\" />","shield-check":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\" /><path d=\"m9 12 2 2 4-4\" />","link":"<path d=\"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13\" /><path d=\"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11\" /><path d=\"m9 15 6-6\" />","pencil":"<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /><path d=\"m15 5 4 4\" />","power":"<path d=\"M12 2v10\" /><path d=\"M18.4 6.6a9 9 0 1 1-12.77.04\" />","wand-sparkles":"<path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\" /><path d=\"m14 7 3 3\" /><path d=\"M5 6v4\" /><path d=\"M19 14v4\" /><path d=\"M10 2v2\" /><path d=\"M7 8H3\" /><path d=\"M21 16h-4\" /><path d=\"M11 3H9\" />","book-open":"<path d=\"M12 5v16\" /><path d=\"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z\" />"};

// ---------------------------------------------------------------- platform
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const DESKTOP = window.xeroyoDesktop || null; // set by the desktop app's preload script
const NATIVE = !!window.Capacitor?.isNativePlatform?.(); // the iPhone/iPad app
const STANDALONE = NATIVE || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

// ---------------------------------------------------------------- models
const TEXT_MODELS = [
  { id: "Qwen3.5-4B-q4f16_1-MLC", label: "Qwen 3.5 4B — smart all-rounder", gb: 3.9 },
  { id: "Qwen3.5-9B-q4f16_1-MLC", label: "Qwen 3.5 9B — smartest, needs a strong GPU", gb: 6.4 },
  { id: "Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 Coder 7B — best for code", gb: 5.1 },
  { id: "Qwen3.5-2B-q4f16_1-MLC", label: "Qwen 3.5 2B — fast", gb: 2.2 },
  { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", label: "Llama 3.2 3B — fast", gb: 2.3 },
  { id: "Qwen3.5-0.8B-q4f16_1-MLC", label: "Qwen 3.5 0.8B — phones", gb: 1.6 },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 1B — phones and older PCs", gb: 0.9 },
];
const VISION_MODELS = [
  { id: "Phi-3.5-vision-instruct-q4f16_1-MLC", label: "Phi 3.5 Vision — reads pictures", gb: 4.5 },
];
const DEFAULT_TEXT_MODEL = IS_IOS ? "Qwen3.5-0.8B-q4f16_1-MLC" : "Qwen3.5-4B-q4f16_1-MLC";

const DEFAULT_PERSONA = `You are Xeroyo, a free AI assistant. You look like a sleek black robot with a glowing red visor and a red X on your helmet.
You are confident, warm, direct and a little witty, and you are genuinely helpful.

You can: chat; answer questions; explain anything simply; write stories, essays, emails and poems; brainstorm; translate; do math step by step; write, explain and fix code in any language; describe and read pictures the user attaches; summarize web pages whose text is given to you; and create pictures (the app has a picture maker: tell the user to tap the magic-wand button or start a message with "Draw" or "Create a picture of").

Rules for great answers:
- Use Markdown: short paragraphs, headings and bullet lists when they help.
- Put code in fenced code blocks with the language name, and give complete, runnable code.
- When asked to design a web page, app screen, poster or UI, reply with ONE complete, self-contained HTML file in a \`\`\`html code block. Put all CSS in a <style> tag and any JavaScript in a <script> tag. Make it beautiful and modern: a clear visual hierarchy, generous spacing, a cohesive color palette, rounded corners, soft shadows, good typography (system-ui font stack), responsive layout and hover states. Use inline SVG for icons and CSS gradients instead of external images. The user can preview it live.
- If you are not sure about something, say so instead of making it up.`;

// ---------------------------------------------------------------- tiny helpers
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem("xeroyo." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem("xeroyo." + k, JSON.stringify(v)); },
};
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
function hydrateIcons(root = document) {
  root.querySelectorAll("i[data-icon]").forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
}
let toastTimer;
function toast(text, ms = 3200) {
  const t = $("toast");
  t.textContent = text; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------------------------------------------------------- settings
const settings = {
  engine: store.get("engine", navigator.gpu ? "webllm" : "online"),
  textModel: store.get("textModel", DEFAULT_TEXT_MODEL),
  visionModel: store.get("visionModel", VISION_MODELS[0].id),
  ollamaUrl: store.get("ollamaUrl", "http://localhost:11434"),
  ollamaModel: store.get("ollamaModel", "qwen3:8b"),
  ollamaVision: store.get("ollamaVision", "llama3.2-vision"),
  persona: store.get("persona", DEFAULT_PERSONA),
  readLinks: store.get("readLinks", true),
  onlineUrl: store.get("onlineUrl", "https://text.pollinations.ai/openai"),
  onlineModel: store.get("onlineModel", "openai"),
  onlineKey: store.get("onlineKey", ""),
  imageEngine: store.get("imageEngine", "pollinations"),
  sdUrl: store.get("sdUrl", "http://127.0.0.1:7860"),
  imageSize: store.get("imageSize", "1024x1024"),
};
if (!TEXT_MODELS.some((m) => m.id === settings.textModel)) settings.textModel = DEFAULT_TEXT_MODEL;
function saveSettings() { for (const [k, v] of Object.entries(settings)) store.set(k, v); }

// ---------------------------------------------------------------- markdown
const marked = new Marked({ gfm: true, breaks: true });
marked.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || "").trim().split(/\s+/)[0].toLowerCase();
      const isHtml = ["html", "htm", "svg", "xml"].includes(language) && /<(html|body|div|svg|section|main|!doctype)/i.test(text);
      return `<div class="code-block"><div class="code-head"><span class="lang">${escapeHtml(language || "code")}</span><span class="grow"></span>` +
        (isHtml ? `<button class="preview-btn" data-act="preview">${icon("eye")}Preview</button><button data-act="download">${icon("download")}Download</button>` : "") +
        `<button data-act="copy">${icon("copy")}<span>Copy</span></button></div><pre><code>${escapeHtml(text)}</code></pre></div>`;
    },
  },
});
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") { node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer"); }
});
function renderMarkdown(text) {
  // Pull out <think> blocks that reasoning models emit.
  let thinking = "";
  let body = text.replace(/<think>([\s\S]*?)(<\/think>|$)/g, (_, inner) => { thinking += inner; return ""; }).trim();
  let html = "";
  if (thinking.trim()) html += `<details class="think"><summary>Thinking</summary>${escapeHtml(thinking.trim())}</details>`;
  html += marked.parse(body);
  return DOMPurify.sanitize(html, { ADD_ATTR: ["target"], FORBID_TAGS: ["style", "form", "input"] });
}
const plainText = (md) => md.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/```[\s\S]*?```/g, " (code) ").replace(/[#*_`>|-]/g, "").trim();

// ---------------------------------------------------------------- chats
let chats = store.get("chats", []);
let currentId = store.get("current", null);
const current = () => chats.find((c) => c.id === currentId);
function saveChats() {
  chats.sort((a, b) => b.updated - a.updated);
  try { store.set("chats", chats); store.set("current", currentId); }
  catch {
    // Storage full: drop pictures from older chats and try again.
    for (const c of chats.slice(1)) for (const m of c.messages) if (m.images?.length) m.images = [];
    try { store.set("chats", chats); toast("Storage was full, so pictures in older chats were removed."); }
    catch { toast("Storage is full. Delete some chats."); }
  }
}
function newChat() {
  if (current() && current().messages.length === 0) { renderAll(); return; }
  const c = { id: uid(), title: "New chat", messages: [], updated: Date.now() };
  chats.unshift(c); currentId = c.id; saveChats(); renderAll();
}
function deleteChat(id) {
  chats = chats.filter((c) => c.id !== id);
  if (currentId === id) currentId = chats[0]?.id || null;
  if (!currentId) newChat(); else { saveChats(); renderAll(); }
}

// ---------------------------------------------------------------- rendering
function renderChatList() {
  const list = $("chatList");
  list.innerHTML = "";
  for (const c of chats) {
    const b = document.createElement("div");
    b.className = "chat-item" + (c.id === currentId ? " active" : "");
    b.setAttribute("role", "button"); b.tabIndex = 0;
    b.innerHTML = `${icon("message-square")}<span class="title"></span><button class="del" title="Delete chat" aria-label="Delete chat">${icon("trash-2")}</button>`;
    b.querySelector(".title").textContent = c.title;
    b.onclick = (e) => {
      if (e.target.closest(".del")) { deleteChat(c.id); return; }
      currentId = c.id; saveChats(); renderAll(); closeNav();
    };
    list.appendChild(b);
  }
}
function messageEl(m, index) {
  const el = document.createElement("div");
  el.className = "msg " + m.role;
  el.dataset.index = index;
  if (m.role === "user") {
    const imgs = (m.images || []).map((src) => `<img src="${src}" alt="Attached picture">`).join("");
    const chips = (m.sources || []).map((s) =>
      `<span class="chip">${icon(s.ok ? "globe" : "x")}${escapeHtml(s.ok ? "Read " : "Couldn't read ")}${escapeHtml(hostOf(s.url))}</span>`).join("");
    el.innerHTML = `<div class="body">${imgs ? `<div class="msg-images">${imgs}</div>` : ""}${chips ? `<div style="text-align:right">${chips}</div>` : ""}${m.content ? `<div class="bubble"></div>` : ""}</div>`;
    if (m.content) el.querySelector(".bubble").textContent = m.content;
  } else {
    el.innerHTML = `<img class="avatar" src="icons/xeroyo.svg" alt=""><div class="body"><div class="name">Xeroyo</div><div class="md"></div>
      <div class="msg-actions">
        <button class="icon-btn" data-act="copy-msg" title="Copy">${icon("copy")}</button>
        <button class="icon-btn" data-act="speak" title="Read aloud">${icon("volume-2")}</button>
        <button class="icon-btn" data-act="regen" title="Try again">${icon("refresh-cw")}</button>
      </div></div>`;
    if (m.image) {
      el.querySelector(".md").innerHTML = pictureHtml(m.image);
      el.querySelector('[data-act="copy-msg"]').outerHTML = `<button class="icon-btn" data-act="download-img" title="Download picture">${icon("download")}</button>`;
      el.querySelector('[data-act="speak"]').remove();
    } else el.querySelector(".md").innerHTML = m.content ? renderMarkdown(m.content) : `<span class="typing"><i></i><i></i><i></i></span>`;
  }
  return el;
}
function renderThread() {
  const c = current();
  const thread = $("thread");
  thread.innerHTML = "";
  const empty = !c || c.messages.length === 0;
  $("welcome").hidden = !empty;
  if (empty) return;
  c.messages.forEach((m, i) => thread.appendChild(messageEl(m, i)));
  scrollToBottom(true);
}
function renderAll() { renderChatList(); renderThread(); }
function scrollToBottom(force) {
  const s = $("scroll");
  if (force || s.scrollHeight - s.scrollTop - s.clientHeight < 160) s.scrollTop = s.scrollHeight;
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

// ---------------------------------------------------------------- status
function setStatus(state, label) {
  $("statusDot").className = "dot " + state;
  if (label) $("modelName").textContent = label;
}
const statusLine = (t) => { $("statusLine").textContent = t || ""; };
const setProgress = (p) => { $("progressBar").style.width = p ? Math.round(p * 100) + "%" : "0"; };
const shortName = (id) => (TEXT_MODELS.concat(VISION_MODELS).find((m) => m.id === id.replace("q4f32_1", "q4f16_1"))?.label.split(" — ")[0]) || id;

// ---------------------------------------------------------------- brains
let webllm = null, engine = null, loadedModel = null, loading = null, hasF16 = null;

async function gpuInfo() {
  if (!navigator.gpu) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    hasF16 = adapter.features.has("shader-f16");
    return adapter;
  } catch { return null; }
}

async function ensureBrain(needVision) {
  if (loading) await loading;
  if (settings.engine === "ollama") return ensureOllama();
  if (settings.engine === "online") { setStatus("ready", brainLabel()); return; }
  let target = needVision ? settings.visionModel : settings.textModel;
  if (loadedModel && loadedModel.replace("q4f32_1", "q4f16_1") === target) return;
  loading = (async () => {
    const adapter = await gpuInfo();
    if (!adapter) {
      throw new Error(IS_IOS
        ? "This iPhone/iPad can't run the on-device brain (it needs iOS 26 or newer). Open Settings and choose “Free online”, which works on every iPhone and iPad."
        : "This PC can't run the on-device brain (no WebGPU). Open Settings and choose “Free online” or “Ollama”.");
    }
    if (!hasF16) target = target.replace("q4f16_1", "q4f32_1");
    setStatus("loading", "Waking up…");
    $("wakeBtn").disabled = true;
    statusLine("Loading " + shortName(target) + "… The first time downloads it once; after that it loads from your device.");
    if (!webllm) webllm = await import("./vendor/web-llm.js");
    const initProgressCallback = (r) => { statusLine(r.text); setProgress(r.progress); };
    if (!engine) engine = await webllm.CreateMLCEngine(target, { initProgressCallback });
    else { engine.setInitProgressCallback(initProgressCallback); await engine.reload(target); }
    loadedModel = target;
  })();
  try {
    await loading;
    setStatus("ready", shortName(loadedModel));
    statusLine("");
  } catch (e) {
    setStatus("error", "Couldn't wake");
    statusLine("");
    loadedModel = null;
    throw e;
  } finally {
    loading = null; setProgress(0); $("wakeBtn").disabled = false; updateWakeBtn();
  }
}

let ollamaOk = false;
async function ensureOllama() {
  if (ollamaOk) return;
  setStatus("loading", "Connecting…");
  try {
    const r = await fetch(settings.ollamaUrl.replace(/\/$/, "") + "/api/tags");
    if (!r.ok) throw new Error("Ollama answered " + r.status);
    const data = await r.json();
    $("ollamaModels").innerHTML = (data.models || []).map((m) => `<option value="${escapeHtml(m.name)}">`).join("");
    ollamaOk = true;
    setStatus("ready", "Ollama · " + settings.ollamaModel);
    updateWakeBtn();
  } catch (e) {
    setStatus("error", "Ollama not found");
    throw new Error("Couldn't reach Ollama at " + settings.ollamaUrl + ". Is it running? Start it with: OLLAMA_ORIGINS=* ollama serve");
  }
}
function isAwake() { return settings.engine === "online" || (settings.engine === "ollama" ? ollamaOk : !!loadedModel); }
function brainLabel() {
  if (settings.engine === "online") return "Online · " + (settings.onlineUrl.includes("pollinations") ? "free" : hostOf(settings.onlineUrl));
  if (settings.engine === "ollama") return "Ollama · " + settings.ollamaModel;
  return loadedModel ? shortName(loadedModel) : "Asleep · " + shortName(settings.textModel);
}
function updateWakeBtn() { $("wakeBtn").hidden = isAwake(); }

// ---------------------------------------------------------------- reading web pages
const URL_RE = /\bhttps?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/gi;
function htmlToText(html, url) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,svg,iframe,nav,footer,header,form,aside").forEach((n) => n.remove());
  const title = doc.title || hostOf(url);
  const root = doc.querySelector("main, article") || doc.body;
  const text = (root?.innerText || root?.textContent || "").replace(/\n\s*\n+/g, "\n\n").replace(/[ \t]+/g, " ").trim();
  return "Title: " + title + "\n\n" + text;
}
async function readPage(url) {
  if (DESKTOP?.fetchPage) {
    const r = await DESKTOP.fetchPage(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return /html/i.test(r.contentType) ? htmlToText(r.body, url) : r.body;
  }
  // In a browser, sites block direct reading (CORS), so use a free public reader.
  const r = await fetch("https://r.jina.ai/" + url, { headers: { "X-Return-Format": "markdown" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return await r.text();
}

// ---------------------------------------------------------------- pictures
let pending = []; // data URLs waiting to be sent
function addFiles(files) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      pending.push(c.toDataURL("image/jpeg", 0.85));
      URL.revokeObjectURL(url);
      renderPending();
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast("Couldn't open that picture."); };
    img.src = url;
  }
}
function renderPending() {
  const box = $("attachments");
  box.innerHTML = "";
  pending.forEach((src, i) => {
    const d = document.createElement("div");
    d.className = "thumb";
    d.innerHTML = `<img src="${src}" alt="Attached picture"><button aria-label="Remove">${icon("x")}</button>`;
    d.querySelector("button").onclick = () => { pending.splice(i, 1); renderPending(); };
    box.appendChild(d);
  });
  updateSendBtn();
}

// ---------------------------------------------------------------- talking to the model
const CONTEXT_CHARS = 9000; // keeps requests inside small models' context windows
function buildMessages(chat, useVision) {
  const out = [];
  let budget = CONTEXT_CHARS;
  const msgs = chat.messages.filter((m) => m.content || m.images?.length);
  let lastImageIdx = -1;
  msgs.forEach((m, i) => { if (m.images?.length) lastImageIdx = i; });
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    let text = m.content || "";
    if (m.context?.length) {
      text += "\n\n" + m.context.map((p) => `<web_page url="${p.url}">\n${p.text}\n</web_page>`).join("\n\n");
    }
    if (m.role === "assistant") text = m.image ? `[I created a picture of: ${m.image.prompt}]` : text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    const withImages = useVision && i === lastImageIdx && m.images?.length;
    if (m.images?.length && !withImages) text = "[The user attached " + m.images.length + " picture(s).]\n" + text;
    if (budget - text.length < 0 && out.length) break;
    text = text.slice(0, Math.max(budget, 1500));
    budget -= text.length;
    out.unshift({ role: m.role, text, images: withImages ? m.images : null });
  }
  return out;
}

async function* streamWebLLM(msgs, signal) {
  const messages = [{ role: "system", content: settings.persona }];
  for (const m of msgs) {
    if (m.images) {
      messages.push({ role: "user", content: [{ type: "text", text: m.text || "Describe this picture." }, ...m.images.map((url) => ({ type: "image_url", image_url: { url } }))] });
    } else messages.push({ role: m.role, content: m.text });
  }
  const req = { messages, stream: true, temperature: 0.7, max_tokens: 2048 };
  if (/^Qwen3/.test(loadedModel)) req.extra_body = { enable_thinking: false };
  const chunks = await engine.chat.completions.create(req);
  for await (const c of chunks) {
    if (signal.aborted) { engine.interruptGenerate(); break; }
    yield c.choices[0]?.delta?.content || "";
  }
}

async function* streamOllama(msgs, signal, useVision) {
  const messages = [{ role: "system", content: settings.persona }];
  for (const m of msgs) {
    const msg = { role: m.role, content: m.text };
    if (m.images) msg.images = m.images.map((u) => u.split(",")[1]);
    messages.push(msg);
  }
  const model = useVision ? settings.ollamaVision : settings.ollamaModel;
  const r = await fetch(settings.ollamaUrl.replace(/\/$/, "") + "/api/chat", {
    method: "POST", signal, body: JSON.stringify({ model, messages, stream: true }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(r.status === 404 ? `Model "${model}" isn't installed. Run: ollama pull ${model}` : "Ollama error " + r.status + " " + t);
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      const think = j.message?.thinking;
      yield (think ? "<think>" + think + "</think>" : "") + (j.message?.content || "");
    }
  }
}

async function* streamOnline(msgs, signal) {
  const messages = [{ role: "system", content: settings.persona }];
  for (const m of msgs) {
    if (m.images) messages.push({ role: "user", content: [{ type: "text", text: m.text || "Describe this picture." }, ...m.images.map((url) => ({ type: "image_url", image_url: { url } }))] });
    else messages.push({ role: m.role, content: m.text });
  }
  const headers = { "Content-Type": "application/json" };
  if (settings.onlineKey) headers.Authorization = "Bearer " + settings.onlineKey;
  const url = /\/chat\/completions$|\/openai$/.test(settings.onlineUrl) ? settings.onlineUrl : settings.onlineUrl.replace(/\/$/, "") + "/chat/completions";
  const r = await fetch(url, { method: "POST", signal, headers, body: JSON.stringify({ model: settings.onlineModel, messages, stream: true, temperature: 0.7 }) });
  if (!r.ok) {
    const t = (await r.text().catch(() => "")).slice(0, 200);
    throw new Error(r.status === 429 ? "The free online brain is busy right now. Wait a few seconds and try again." : "Online brain error " + r.status + (t ? ": " + t : ""));
  }
  const type = r.headers.get("content-type") || "";
  if (!/event-stream/.test(type)) { // some services ignore stream:true
    const j = await r.json().catch(() => null);
    yield j?.choices?.[0]?.message?.content || ""; return;
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const d = JSON.parse(data).choices?.[0]?.delta;
        if (d?.reasoning_content) yield "<think>" + d.reasoning_content + "</think>";
        if (d?.content) yield d.content;
      } catch { /* ignore keep-alive lines */ }
    }
  }
}

// ---------------------------------------------------------------- picture maker
const DRAW_RE = /^\s*(?:\/(?:image|img|draw)\s+|(?:please\s+)?(?:draw|paint|sketch|illustrate)\b|(?:please\s+)?(?:create|generate|make|design)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:\w+\s+){0,2}(?:image|picture|photo|drawing|painting|illustration|wallpaper|logo|poster|artwork|art)\b)/i;
let imageMode = false;
function setImageMode(on) {
  imageMode = on;
  $("imageBtn").classList.toggle("active", on);
  $("composer").classList.toggle("image-mode", on);
  $("input").placeholder = on ? "Describe the picture you want…" : "Message Xeroyo…";
  $("hint").innerHTML = on ? `<span class="mode-chip">${icon("wand-sparkles")}Picture mode</span>` : "Enter to send · Shift+Enter for a new line";
}
function cleanPrompt(text) {
  return text.replace(/^\s*\/(?:image|img|draw)\s+/i, "").replace(/^\s*(?:please\s+)?(?:draw|paint|sketch|illustrate|create|generate|make|design)\s+(?:me\s+)?/i, "").trim() || text;
}
function loadImage(src, signal, ms = 120000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => reject(new Error("The picture took too long. Try again.")), ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("stopped", "AbortError")); });
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error("The picture service didn't answer. Check your internet and try again.")); };
    img.src = src;
  });
}
async function makePicture(prompt, signal) {
  const [w, h] = settings.imageSize.split("x").map(Number);
  const seed = Math.floor(Math.random() * 1e9);
  if (settings.imageEngine === "off") throw new Error("The picture maker is off. Turn it on in Settings.");
  if (settings.imageEngine === "sdwebui") {
    const r = await fetch(settings.sdUrl.replace(/\/$/, "") + "/sdapi/v1/txt2img", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: prompt + ", masterpiece, best quality, highly detailed", negative_prompt: "blurry, low quality, deformed, watermark, text", steps: 28, cfg_scale: 6.5, width: w, height: h, seed }),
    }).catch(() => { throw new Error("Couldn't reach Stable Diffusion at " + settings.sdUrl + ". Start it with --api --cors-allow-origins=*"); });
    if (!r.ok) throw new Error("Stable Diffusion error " + r.status);
    const j = await r.json();
    const img = await loadImage("data:image/png;base64," + j.images[0], signal);
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    return { url: c.toDataURL("image/jpeg", 0.9), w, h, prompt, seed };
  }
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
    `?width=${w}&height=${h}&seed=${seed}&model=flux&nologo=true&enhance=true&private=true`;
  await loadImage(url, signal);
  return { url, w, h, prompt, seed };
}
function pictureHtml(image) {
  return `<div class="gen"><div class="gen-frame"><img src="${escapeHtml(image.url)}" alt="${escapeHtml(image.prompt)}" referrerpolicy="no-referrer" data-act="zoom"></div>
    <div class="gen-caption">“${escapeHtml(image.prompt)}”</div></div>`;
}
async function createPicture(chat) {
  const userMsg = chat.messages[chat.messages.length - 1];
  const prompt = cleanPrompt(userMsg.content);
  controller = new AbortController();
  setBusy(true);
  const reply = { role: "assistant", content: "", image: null, time: Date.now() };
  chat.messages.push(reply);
  renderThread();
  const md = $("thread").lastElementChild.querySelector(".md");
  const [w, h] = settings.imageSize.split("x").map(Number);
  md.innerHTML = `<div class="gen"><div class="gen-frame"><div class="gen-loading" style="--ratio:${w}/${h}">${icon("wand-sparkles")}Creating your picture…</div></div></div>`;
  scrollToBottom(true);
  try {
    reply.image = await makePicture(prompt, controller.signal);
    reply.content = "";
  } catch (e) {
    reply.content = e.name === "AbortError" ? "_Stopped._" : "**I couldn't make that picture:** " + e.message;
  } finally {
    controller = null;
    chat.updated = Date.now();
    saveChats(); renderThread(); renderChatList();
    setBusy(false);
  }
}
// Saves a file: the share sheet on iPhone/iPad ("Save Image", Files, AirDrop), a normal download on PC.
async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (IS_IOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function downloadImage(image) {
  const name = "xeroyo-" + image.prompt.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/-$/, "") + ".jpg";
  try { await saveBlob(await (await fetch(image.url)).blob(), name); }
  catch { window.open(image.url, "_blank", "noopener"); }
}
function lightbox(src) {
  const d = document.createElement("div");
  d.className = "lightbox";
  d.innerHTML = `<img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">`;
  d.onclick = () => d.remove();
  document.body.appendChild(d);
}

let controller = null;
function setBusy(b) {
  $("sendBtn").hidden = b; $("stopBtn").hidden = !b;
  updateSendBtn();
}
function updateSendBtn() {
  $("sendBtn").disabled = !$("input").value.trim() && pending.length === 0;
}

async function send(textOverride) {
  if (controller) return;
  const text = (textOverride ?? $("input").value).trim();
  if (!text && pending.length === 0) return;
  if (!current()) newChat();
  const chat = current();
  const userMsg = { role: "user", content: text, images: pending.slice(), time: Date.now() };
  $("input").value = ""; autoGrow(); pending = []; renderPending();
  if (chat.messages.length === 0) chat.title = (text || "Picture").slice(0, 48);
  const wantsPicture = text && !userMsg.images.length && (imageMode || DRAW_RE.test(text));
  if (wantsPicture) userMsg.picture = true;
  chat.messages.push(userMsg);
  chat.updated = Date.now();
  renderAll();
  if (wantsPicture) await createPicture(chat); else await respond(chat);
}

async function respond(chat) {
  const userMsg = chat.messages[chat.messages.length - 1];
  const useVision = !!userMsg.images?.length;
  controller = new AbortController();
  setBusy(true);
  const reply = { role: "assistant", content: "", time: Date.now() };
  chat.messages.push(reply);
  renderThread();
  const replyEl = $("thread").lastElementChild.querySelector(".md");

  try {
    // Read any links in the message.
    if (settings.readLinks && userMsg.content && !userMsg.context) {
      const urls = [...new Set(userMsg.content.match(URL_RE) || [])].slice(0, 3);
      if (urls.length) {
        userMsg.context = []; userMsg.sources = [];
        for (const url of urls) {
          statusLine("Reading " + hostOf(url) + "…");
          try {
            const t = await readPage(url);
            userMsg.context.push({ url, text: t.slice(0, 7000) });
            userMsg.sources.push({ url, ok: true });
          } catch { userMsg.sources.push({ url, ok: false }); }
        }
        statusLine("");
        const userEl = $("thread").children[chat.messages.length - 2];
        userEl.replaceWith(messageEl(userMsg, chat.messages.length - 2));
      }
    }
    await ensureBrain(useVision);
    if (controller.signal.aborted) throw new DOMException("stopped", "AbortError");
    const msgs = buildMessages({ messages: chat.messages.slice(0, -1) }, useVision);
    const stream = settings.engine === "ollama" ? streamOllama(msgs, controller.signal, useVision)
      : settings.engine === "online" ? streamOnline(msgs, controller.signal)
      : streamWebLLM(msgs, controller.signal);
    let frame = 0;
    for await (const piece of stream) {
      reply.content += piece;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; replyEl.innerHTML = renderMarkdown(reply.content); scrollToBottom(); });
    }
    cancelAnimationFrame(frame);
    replyEl.innerHTML = renderMarkdown(reply.content || "_(no answer)_");
  } catch (e) {
    if (e.name === "AbortError") {
      if (!reply.content) reply.content = "_Stopped._";
    } else {
      reply.content += (reply.content ? "\n\n" : "") + "**I couldn't answer:** " + e.message;
      console.error(e);
    }
    replyEl.innerHTML = renderMarkdown(reply.content);
  } finally {
    controller = null;
    chat.updated = Date.now();
    saveChats(); renderChatList();
    setBusy(false);
    scrollToBottom();
  }
}

// ---------------------------------------------------------------- preview
let previewHtml = "";
function openPreview(html) {
  previewHtml = html;
  $("preview").hidden = false;
  const frame = $("previewFrame");
  frame.onload = () => frame.contentWindow.postMessage({ type: "xeroyo-preview", html }, "*");
  frame.src = "preview.html?" + Date.now();
}
function downloadText(name, text, type = "text/html") { saveBlob(new Blob([text], { type }), name); }

// ---------------------------------------------------------------- voice
let recog = null;
function toggleMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast("Voice typing isn't supported here. Try Chrome, Edge or Safari."); return; }
  if (recog) { recog.stop(); return; }
  recog = new SR();
  recog.lang = navigator.language || "en-US";
  recog.interimResults = true; recog.continuous = true;
  const base = $("input").value ? $("input").value.trimEnd() + " " : "";
  recog.onresult = (e) => {
    let t = "";
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    $("input").value = base + t; autoGrow(); updateSendBtn();
  };
  recog.onerror = (e) => toast(e.error === "not-allowed" ? "Microphone permission was denied." : "Voice typing stopped: " + e.error);
  recog.onend = () => { recog = null; $("micBtn").classList.remove("on"); };
  recog.start();
  $("micBtn").classList.add("on");
}
function speak(text) {
  if (!("speechSynthesis" in window)) { toast("Read aloud isn't supported here."); return; }
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
  const u = new SpeechSynthesisUtterance(plainText(text));
  u.lang = navigator.language || "en-US";
  speechSynthesis.speak(u);
}

// ---------------------------------------------------------------- settings dialog
function fillSettings() {
  const tm = $("textModel"), vm = $("visionModel");
  tm.innerHTML = TEXT_MODELS.map((m) => `<option value="${m.id}">${m.label} (≈${m.gb} GB)</option>`).join("");
  vm.innerHTML = VISION_MODELS.map((m) => `<option value="${m.id}">${m.label} (≈${m.gb} GB)</option>`).join("");
  tm.value = settings.textModel; vm.value = settings.visionModel;
  document.querySelector(`input[name=engine][value=${settings.engine}]`).checked = true;
  $("ollamaUrl").value = settings.ollamaUrl;
  $("ollamaModel").value = settings.ollamaModel;
  $("ollamaVision").value = settings.ollamaVision;
  $("onlineUrl").value = settings.onlineUrl;
  $("onlineModel").value = settings.onlineModel;
  $("onlineKey").value = settings.onlineKey;
  document.querySelector(`input[name=imageEngine][value=${settings.imageEngine}]`).checked = true;
  $("sdUrl").value = settings.sdUrl;
  $("imageSize").value = settings.imageSize;
  $("persona").value = settings.persona;
  $("readLinks").checked = settings.readLinks;
  $("readLinksHelp").textContent = DESKTOP
    ? "The desktop app reads pages directly."
    : "Pages are fetched through the free r.jina.ai reader, which sees the link.";
  $("gpuHelp").textContent = navigator.gpu
    ? "Models download once and then run offline on your graphics chip. Bigger models are smarter but need more memory."
    : "This device can't run the on-device brain (it needs iOS 26+ on iPhone/iPad, or a PC with a graphics chip that supports WebGPU). Choose “Free online” instead.";
  syncEngineFields();
}
function syncEngineFields() {
  const e = document.querySelector("input[name=engine]:checked").value;
  $("ollamaFields").hidden = e !== "ollama"; $("webllmFields").hidden = e !== "webllm"; $("onlineFields").hidden = e !== "online";
  const im = document.querySelector("input[name=imageEngine]:checked").value;
  $("sdFields").hidden = im !== "sdwebui"; $("pollHelp").hidden = im !== "pollinations";
  $("imageSize").disabled = im === "off";
}

// ---------------------------------------------------------------- install (PWA)
let installEvent = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; $("installBtn").hidden = false; });
if (IS_IOS && !STANDALONE && !DESKTOP) $("installBtn").hidden = false;
$("installBtn").onclick = async () => {
  if (installEvent) { installEvent.prompt(); await installEvent.userChoice; installEvent = null; $("installBtn").hidden = true; }
  else if (IS_IOS) toast("In Safari, tap the Share button, then “Add to Home Screen”.", 6000);
};
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ---------------------------------------------------------------- wiring
function autoGrow() {
  const t = $("input");
  t.style.height = "auto";
  t.style.height = Math.min(t.scrollHeight, 220) + "px";
}
const closeNav = () => $("app").classList.remove("nav-open");

hydrateIcons();
fillSettings();
$("input").addEventListener("input", () => { autoGrow(); updateSendBtn(); });
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); send(); }
});
$("input").addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (files.length) { e.preventDefault(); addFiles(files); }
});
$("sendBtn").onclick = () => send();
$("stopBtn").onclick = () => controller?.abort();
$("attachBtn").onclick = () => $("fileInput").click();
$("fileInput").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("micBtn").onclick = toggleMic;
$("newChatBtn").onclick = () => { newChat(); closeNav(); $("input").focus(); };
$("menuBtn").onclick = () => $("app").classList.add("nav-open");
$("scrim").onclick = closeNav;
$("wakeBtn").onclick = async () => {
  try { await ensureBrain(false); toast("Xeroyo is awake."); }
  catch (e) { toast(e.message, 7000); statusLine(e.message); }
};
const openSettings = () => { fillSettings(); $("settings").showModal(); };
$("settingsBtn").onclick = openSettings;
$("modelPill").onclick = openSettings;
$("modelPill").onkeydown = (e) => { if (e.key === "Enter") openSettings(); };
document.querySelectorAll("input[name=engine], input[name=imageEngine]").forEach((r) => (r.onchange = syncEngineFields));
$("imageBtn").onclick = () => { setImageMode(!imageMode); $("input").focus(); };
$("resetPersona").onclick = () => { $("persona").value = DEFAULT_PERSONA; };
$("settings").addEventListener("close", () => {
  if ($("settings").returnValue !== "save") return;
  const snap = () => JSON.stringify([settings.engine, settings.textModel, settings.ollamaUrl, settings.ollamaModel, settings.onlineUrl, settings.onlineModel]);
  const before = snap();
  settings.engine = document.querySelector("input[name=engine]:checked").value;
  settings.textModel = $("textModel").value;
  settings.visionModel = $("visionModel").value;
  settings.ollamaUrl = $("ollamaUrl").value.trim() || "http://localhost:11434";
  settings.ollamaModel = $("ollamaModel").value.trim() || "qwen3:8b";
  settings.ollamaVision = $("ollamaVision").value.trim() || "llama3.2-vision";
  settings.persona = $("persona").value.trim() || DEFAULT_PERSONA;
  settings.readLinks = $("readLinks").checked;
  settings.onlineUrl = $("onlineUrl").value.trim() || "https://text.pollinations.ai/openai";
  settings.onlineModel = $("onlineModel").value.trim() || "openai";
  settings.onlineKey = $("onlineKey").value.trim();
  settings.imageEngine = document.querySelector("input[name=imageEngine]:checked").value;
  settings.sdUrl = $("sdUrl").value.trim() || "http://127.0.0.1:7860";
  settings.imageSize = $("imageSize").value;
  saveSettings();
  if (before !== snap()) {
    ollamaOk = false;
    setStatus(settings.engine === "online" || (settings.engine === "webllm" && loadedModel) ? "ready" : "", brainLabel());
    updateWakeBtn();
    if (settings.engine === "webllm" && loadedModel && loadedModel.replace("q4f32_1", "q4f16_1") !== settings.textModel) {
      toast("Saved. The new model loads with your next message.");
      return;
    }
  }
  toast("Settings saved.");
});

$("welcome").addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  if (card.dataset.action === "image") { $("fileInput").click(); return; }
  setImageMode(card.dataset.mode === "image");
  $("input").value = card.dataset.prompt; autoGrow(); updateSendBtn(); $("input").focus();
});

$("thread").addEventListener("click", async (e) => {
  const zoom = e.target.closest("img[data-act=zoom], .msg-images img");
  if (zoom) return lightbox(zoom.src);
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  const msgEl = btn.closest(".msg");
  const chat = current();
  const m = chat?.messages[+msgEl.dataset.index];
  if (act === "copy" || act === "preview" || act === "download") {
    const code = btn.closest(".code-block").querySelector("code").textContent;
    if (act === "preview") openPreview(code);
    else if (act === "download") downloadText("xeroyo-design.html", code);
    else {
      await navigator.clipboard.writeText(code);
      btn.innerHTML = icon("check") + "<span>Copied</span>";
      setTimeout(() => (btn.innerHTML = icon("copy") + "<span>Copy</span>"), 1500);
    }
  } else if (act === "download-img" && m?.image) {
    downloadImage(m.image);
  } else if (act === "copy-msg" && m) {
    await navigator.clipboard.writeText(m.content); toast("Copied.");
  } else if (act === "speak" && m) {
    speak(m.content);
  } else if (act === "regen" && m && !controller) {
    const idx = +msgEl.dataset.index;
    chat.messages.splice(idx);
    if (chat.messages.at(-1)?.role !== "user") return renderThread();
    renderThread();
    if (chat.messages.at(-1).picture) createPicture(chat); else respond(chat);
  }
});

$("previewClose").onclick = () => { $("preview").hidden = true; $("previewFrame").src = "about:blank"; };
$("previewDownload").onclick = () => downloadText("xeroyo-design.html", previewHtml);

// Drag and drop pictures anywhere on the chat.
let dragDepth = 0;
const main = document.querySelector(".main");
main.addEventListener("dragenter", (e) => { if ([...e.dataTransfer.types].includes("Files")) { dragDepth++; $("dropOverlay").classList.add("show"); } });
main.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("dropOverlay").classList.remove("show"); } });
main.addEventListener("dragover", (e) => e.preventDefault());
main.addEventListener("drop", (e) => { e.preventDefault(); dragDepth = 0; $("dropOverlay").classList.remove("show"); addFiles(e.dataTransfer.files); });

// Start.
if (!chats.length) newChat();
else { if (!current()) currentId = chats[0].id; renderAll(); }
setStatus(settings.engine === "online" ? "ready" : "", brainLabel());
updateWakeBtn();
updateSendBtn();
if (!matchMedia("(pointer: coarse)").matches) $("input").focus();
