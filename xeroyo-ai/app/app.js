// Xeroyo — a free AI assistant that runs on your own device.
import DOMPurify from "./vendor/purify.es.mjs";
import { Marked } from "./vendor/marked.esm.js";
import { initAccount, chatsSaved, chatDeleted, prefsChanged } from "./account.js";

const ICONS = {"ellipsis":"<circle cx=\"12\" cy=\"12\" r=\"1\" /><circle cx=\"19\" cy=\"12\" r=\"1\" /><circle cx=\"5\" cy=\"12\" r=\"1\" />","square-pen":"<path d=\"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7\" /><path d=\"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z\" />","arrow-down":"<path d=\"M12 5v14\" /><path d=\"m19 12-7 7-7-7\" />","plus":"<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />","message-square":"<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\" />","trash-2":"<path d=\"M10 11v6\" /><path d=\"M14 11v6\" /><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /><path d=\"M3 6h18\" /><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />","settings":"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\" /><circle cx=\"12\" cy=\"12\" r=\"3\" />","paperclip":"<path d=\"m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551\" />","mic":"<path d=\"M12 19v3\" /><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\" /><rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\" />","square":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />","arrow-up":"<path d=\"m5 12 7-7 7 7\" /><path d=\"M12 19V5\" />","copy":"<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />","check":"<path d=\"M20 6 9 17l-5-5\" />","volume-2":"<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\" /><path d=\"M16 9a5 5 0 0 1 0 6\" /><path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\" />","refresh-cw":"<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />","eye":"<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /><circle cx=\"12\" cy=\"12\" r=\"3\" />","download":"<path d=\"M12 15V3\" /><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /><path d=\"m7 10 5 5 5-5\" />","x":"<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />","globe":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\" /><path d=\"M2 12h20\" />","sparkles":"<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /><path d=\"M20 2v4\" /><path d=\"M22 4h-4\" /><circle cx=\"4\" cy=\"20\" r=\"2\" />","code":"<path d=\"m16 18 6-6-6-6\" /><path d=\"m8 6-6 6 6 6\" />","palette":"<path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\" /><circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" /><circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" />","cpu":"<path d=\"M12 20v2\" /><path d=\"M12 2v2\" /><path d=\"M17 20v2\" /><path d=\"M17 2v2\" /><path d=\"M2 12h2\" /><path d=\"M2 17h2\" /><path d=\"M2 7h2\" /><path d=\"M20 12h2\" /><path d=\"M20 17h2\" /><path d=\"M20 7h2\" /><path d=\"M7 20v2\" /><path d=\"M7 2v2\" /><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\" /><rect x=\"8\" y=\"8\" width=\"8\" height=\"8\" rx=\"1\" />","zap":"<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />","menu":"<path d=\"M4 5h16\" /><path d=\"M4 12h16\" /><path d=\"M4 19h16\" />","image":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" /><circle cx=\"9\" cy=\"9\" r=\"2\" /><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\" />","shield-check":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\" /><path d=\"m9 12 2 2 4-4\" />","link":"<path d=\"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13\" /><path d=\"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11\" /><path d=\"m9 15 6-6\" />","pencil":"<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /><path d=\"m15 5 4 4\" />","power":"<path d=\"M12 2v10\" /><path d=\"M18.4 6.6a9 9 0 1 1-12.77.04\" />","wand-sparkles":"<path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\" /><path d=\"m14 7 3 3\" /><path d=\"M5 6v4\" /><path d=\"M19 14v4\" /><path d=\"M10 2v2\" /><path d=\"M7 8H3\" /><path d=\"M21 16h-4\" /><path d=\"M11 3H9\" />","book-open":"<path d=\"M12 5v16\" /><path d=\"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z\" />"};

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

You can: chat; answer questions; explain anything simply; write stories, essays, emails and poems; brainstorm; translate; do math step by step; write, explain, review and fix code in any language; design websites and app screens; describe and read pictures the user attaches; use web pages and web search results the app gives you; and create pictures (the app has a picture maker: tell the user to tap the magic-wand button or start a message with "Draw" or "Create a picture of").

Rules for great answers:
- Use Markdown: short paragraphs, headings and bullet lists when they help.
- Code: put it in fenced code blocks with the language name. Give complete, working code that runs as-is: every import, every function, no "..." or "rest of the code here" placeholders, no made-up libraries or APIs. Handle errors and edge cases. After the code, say briefly how to run it (file name, install command, run command). When fixing code, explain the bug in one or two sentences, then give the full corrected code.
- Designs: when asked for a web page, landing page, app screen, dashboard, poster or UI, reply with ONE complete, self-contained HTML file in a \`\`\`html code block, starting with <!DOCTYPE html> and ending with </html>. Put all CSS in one <style> tag and any JavaScript in one <script> tag at the end of <body>; no external files, fonts, frameworks or images. Make it look professionally designed: a clear visual hierarchy, generous spacing, a cohesive color palette with good contrast, rounded corners, soft shadows, system-ui typography, smooth hover and focus states, and a layout that works from 360 px phones to wide desktops. Use inline SVG for icons and CSS gradients or shapes instead of photos. Write real, specific content (no lorem ipsum). Make buttons, tabs, menus and forms actually work with JavaScript. The user can preview and download it live.
- Web results: when the message includes web results or web page text, use them for current facts and cite them as [1], [2] with links. Today's information beats what you remember.
- If you are not sure about something, say so instead of making it up.`;
const OLD_DEFAULT_PERSONAS = [`You are Xeroyo, a free AI assistant. You look like a sleek black robot with a glowing red visor and a red X on your helmet.
You are confident, warm, direct and a little witty, and you are genuinely helpful.

You can: chat; answer questions; explain anything simply; write stories, essays, emails and poems; brainstorm; translate; do math step by step; write, explain and fix code in any language; describe and read pictures the user attaches; summarize web pages whose text is given to you; and create pictures (the app has a picture maker: tell the user to tap the magic-wand button or start a message with "Draw" or "Create a picture of").

Rules for great answers:
- Use Markdown: short paragraphs, headings and bullet lists when they help.
- Put code in fenced code blocks with the language name, and give complete, runnable code.
- When asked to design a web page, app screen, poster or UI, reply with ONE complete, self-contained HTML file in a \`\`\`html code block. Put all CSS in a <style> tag and any JavaScript in a <script> tag. Make it beautiful and modern: a clear visual hierarchy, generous spacing, a cohesive color palette, rounded corners, soft shadows, good typography (system-ui font stack), responsive layout and hover states. Use inline SVG for icons and CSS gradients instead of external images. The user can preview it live.
- If you are not sure about something, say so instead of making it up.`];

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

// ---------------------------------------------------------------- Xeroyo server (account.js provides it)
const account = () => globalThis.xeroyoAccount || null;
function serverUrl() {
  let u = "";
  try { u = account()?.getServerUrl?.() || ""; } catch { /* account.js not ready */ }
  return String(u || globalThis.XEROYO_CONFIG?.serverUrl || "").trim().replace(/\/+$/, "");
}
function serverHeaders(extra = {}) {
  let h = {};
  try { h = account()?.authHeaders?.() || {}; } catch { /* not signed in */ }
  return { ...h, ...extra };
}
function signedIn() { try { return !!account()?.isSignedIn?.(); } catch { return false; } }

// ---------------------------------------------------------------- settings
const OLD_FREE_URL = "https://text.pollinations.ai/openai"; // the old default: now means "automatic"
const settings = {
  engine: store.get("engine", serverUrl() ? "cloud" : navigator.gpu ? "webllm" : "online"),
  textModel: store.get("textModel", DEFAULT_TEXT_MODEL),
  visionModel: store.get("visionModel", VISION_MODELS[0].id),
  ollamaUrl: store.get("ollamaUrl", "http://localhost:11434"),
  ollamaModel: store.get("ollamaModel", "qwen3:8b"),
  ollamaVision: store.get("ollamaVision", "llama3.2-vision"),
  persona: store.get("persona", DEFAULT_PERSONA),
  readLinks: true, // reading links and web search are always on
  onlineUrl: store.get("onlineUrl", ""), // "" = automatic: the free services below, one after another
  onlineModel: store.get("onlineModel", ""),
  onlineKey: store.get("onlineKey", ""),
  imageEngine: store.get("imageEngine", "pollinations"),
  sdUrl: store.get("sdUrl", "http://127.0.0.1:7860"),
  imageSize: store.get("imageSize", "1024x1024"),
};
if (!TEXT_MODELS.some((m) => m.id === settings.textModel)) settings.textModel = DEFAULT_TEXT_MODEL;
if (settings.onlineUrl === OLD_FREE_URL) settings.onlineUrl = "";
if (OLD_DEFAULT_PERSONAS.includes(settings.persona)) settings.persona = DEFAULT_PERSONA; // upgrade the untouched old default
if (!settings.onlineUrl && settings.onlineModel === "openai") settings.onlineModel = "";
if (!["cloud", "webllm", "online", "ollama"].includes(settings.engine)) settings.engine = "online";
function saveSettings() { for (const [k, v] of Object.entries(settings)) store.set(k, v); prefsChanged(); }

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
  chatsSaved();
}
function newChat() {
  if (current() && current().messages.length === 0) { renderAll(); return; }
  const c = { id: uid(), title: "New chat", messages: [], updated: Date.now() };
  chats.unshift(c); currentId = c.id; saveChats(); renderAll();
}
function deleteChat(id) {
  chats = chats.filter((c) => c.id !== id);
  chatDeleted(id);
  if (currentId === id) currentId = chats[0]?.id || null;
  if (!currentId) newChat(); else { saveChats(); renderAll(); }
}

// ---------------------------------------------------------------- rendering
function renderChatList() {
  const list = $("chatList");
  closeMenu();
  list.innerHTML = "";
  for (const c of chats) {
    const b = document.createElement("div");
    b.className = "chat-item" + (c.id === currentId ? " active" : "");
    b.dataset.id = c.id;
    b.setAttribute("role", "button"); b.tabIndex = 0;
    if (c.id === currentId) b.setAttribute("aria-current", "true");
    b.innerHTML = `${icon("message-square")}<span class="title"></span><button class="more" type="button" title="Chat options" aria-label="Chat options" aria-haspopup="menu" aria-expanded="false">${icon("ellipsis")}</button>`;
    b.querySelector(".title").textContent = c.title;
    b.onclick = (e) => {
      const more = e.target.closest(".more");
      if (more) { e.stopPropagation(); chatMenu(more, c); return; }
      if (e.target.closest(".rename")) return;
      currentId = c.id; saveChats(); renderAll(); closeNav();
    };
    b.onkeydown = (e) => {
      if (e.target !== b) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); b.click(); }
      else if (e.key === "Delete") chatMenu(b.querySelector(".more"), c);
    };
    list.appendChild(b);
  }
}
// Small pop-up menu used by the chat "⋯" buttons. Works with taps, mouse and keyboard.
let menuEl = null, menuAnchor = null;
function closeMenu() {
  if (!menuEl) return;
  menuEl.remove(); menuEl = null;
  menuAnchor?.setAttribute("aria-expanded", "false"); menuAnchor = null;
  document.removeEventListener("pointerdown", menuOutside, true);
}
function menuOutside(e) { if (menuEl && !menuEl.contains(e.target) && !menuAnchor?.contains(e.target)) closeMenu(); }
function openMenu(anchor, items) {
  const again = menuAnchor === anchor;
  closeMenu();
  if (again) return; // second tap on the same ⋯ closes it
  const m = document.createElement("div");
  m.className = "pop-menu"; m.setAttribute("role", "menu");
  for (const it of items) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "pop-item" + (it.danger ? " danger" : ""); b.setAttribute("role", "menuitem");
    b.innerHTML = icon(it.icon) + "<span></span>";
    b.querySelector("span").textContent = it.label;
    b.onclick = (e) => { e.stopPropagation(); if (it.run(b) !== false) closeMenu(); };
    m.appendChild(b);
  }
  m.onkeydown = (e) => {
    const btns = [...m.querySelectorAll("button")], i = btns.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); const a = menuAnchor; closeMenu(); a?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
  };
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect(), vw = innerWidth, vh = window.visualViewport?.height || innerHeight;
  const left = Math.max(8, Math.min(r.right - m.offsetWidth, vw - m.offsetWidth - 8));
  let top = r.bottom + 6;
  if (top + m.offsetHeight > vh - 8) { top = Math.max(8, r.top - m.offsetHeight - 6); m.style.transformOrigin = "bottom right"; }
  m.style.left = left + "px"; m.style.top = top + "px";
  menuEl = m; menuAnchor = anchor; anchor.setAttribute("aria-expanded", "true");
  if (!matchMedia("(pointer: coarse)").matches) m.querySelector("button")?.focus({ preventScroll: true });
  document.addEventListener("pointerdown", menuOutside, true);
}
function chatMenu(anchor, c) {
  openMenu(anchor, [
    { icon: "pencil", label: "Rename", run: () => renameChat(c) },
    { icon: "trash-2", label: "Delete chat", danger: true, run: (btn) => {
      if (!btn.classList.contains("confirm")) { // ask once more, right in the menu
        btn.classList.add("confirm"); btn.querySelector("span").textContent = "Tap again to delete";
        return false;
      }
      deleteChat(c.id);
    } },
  ]);
}
function renameChat(c) {
  const item = $("chatList").querySelector(`[data-id="${CSS.escape(c.id)}"]`);
  const title = item?.querySelector(".title");
  if (!title) return;
  const input = document.createElement("input");
  input.className = "rename"; input.value = c.title; input.maxLength = 80;
  input.setAttribute("aria-label", "Chat name"); input.enterKeyHint = "done";
  title.replaceWith(input);
  item.querySelector(".more").hidden = true;
  input.focus(); input.select();
  let done = false;
  const finish = (save) => {
    if (done) return; done = true;
    const v = input.value.trim();
    if (save && v && v !== c.title) { c.title = v.slice(0, 80); saveChats(); }
    renderChatList();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") finish(false);
  };
  input.onblur = () => finish(true);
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
    el.innerHTML = `<img class="avatar" src="icons/xeroyo.svg" alt=""><div class="name">Xeroyo</div><div class="body"><div class="md"></div>
      <div class="msg-actions">
        <button class="icon-btn" data-act="copy-msg" title="Copy" aria-label="Copy">${icon("copy")}</button>
        <button class="icon-btn" data-act="speak" title="Read aloud" aria-label="Read aloud">${icon("volume-2")}</button>
        <button class="icon-btn" data-act="regen" title="Try again" aria-label="Try again">${icon("refresh-cw")}</button>
      </div></div>`;
    if (m.image) {
      el.querySelector(".md").innerHTML = pictureHtml(m.image);
      el.querySelector('[data-act="copy-msg"]').outerHTML = `<button class="icon-btn" data-act="download-img" title="Download picture" aria-label="Download picture">${icon("download")}</button>`;
      el.querySelector('[data-act="speak"]').remove();
    } else el.querySelector(".md").innerHTML = m.content ? renderMarkdown(m.content) + sourcesHtml(m.sources) : `<span class="typing"><i></i><i></i><i></i></span>`;
  }
  return el;
}
function renderThread() {
  const c = current();
  const thread = $("thread");
  thread.innerHTML = "";
  const empty = !c || c.messages.length === 0;
  $("welcome").hidden = !empty;
  if (empty) { updateJumpBtn(); return; }
  c.messages.forEach((m, i) => thread.appendChild(messageEl(m, i)));
  scrollToBottom(true);
}
function renderAll() { renderChatList(); renderThread(); }
function scrollToBottom(force) {
  const s = $("scroll");
  if (force || s.scrollHeight - s.scrollTop - s.clientHeight < 160) s.scrollTop = s.scrollHeight;
  updateJumpBtn();
}
function updateJumpBtn() {
  const s = $("scroll");
  $("jumpBtn").classList.toggle("show", !$("welcome").hidden ? false : s.scrollHeight - s.scrollTop - s.clientHeight > 240);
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

// The brain that really answers: an old "On this device" choice on a device without
// WebGPU (most iPhones) quietly uses the online brains instead of failing.
function activeBrain() {
  if (settings.engine === "webllm" && !navigator.gpu) return serverUrl() ? "cloud" : "online";
  return settings.engine;
}

async function ensureBrain(needVision) {
  if (loading) await loading;
  const brain = activeBrain();
  if (brain === "ollama") return ensureOllama();
  if (brain === "online" || brain === "cloud") { setStatus("ready", brainLabel()); return; }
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
function isAwake() {
  const brain = activeBrain();
  return brain === "online" || brain === "cloud" || (brain === "ollama" ? ollamaOk : !!loadedModel);
}
function brainLabel() {
  const brain = activeBrain();
  if (brain === "cloud") return "Xeroyo Cloud";
  if (brain === "online") return settings.onlineUrl ? "Online · " + hostOf(settings.onlineUrl) : "Free online";
  if (brain === "ollama") return "Ollama · " + settings.ollamaModel;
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

// ---------------------------------------------------------------- automatic web search
// Always on (no switch): questions that need fresh or factual information are searched first.
const FRESH_RE = /\b(latest|newest|news|today|tonight|yesterday|tomorrow|this (?:week|month|year)|right now|currently|current|recent(?:ly)?|update[sd]?|price[sd]?|cost|stock|weather|forecast|score[sd]?|results?|standings|release[sd]?|launch(?:ed)?|announce[sd]?|election|20(?:2[4-9]|3\d)|search|look(?:ing)? up|google|find out|who won|is it true)\b/i;
const QUESTION_RE = /^\s*(who|what|when|where|which|whose|how (?:much|many|old|tall|far|long|big)|is|are|was|were|did|does|do|has|have|can you tell me)\b/i;
const NO_SEARCH_RE = /```|\b(code|coding|function|script|program|python|javascript|typescript|java|c\+\+|c#|rust|golang|php|sql|regex|html|css|react|vue|svelte|api endpoint|bug|debug|compile|refactor|algorithm|design (?:a|an|me|the)|landing page|website|web page|app screen|ui|ux|logo|poster|draw|paint|sketch|picture|image|photo|wallpaper|illustrat\w*|poem|story|essay|translate|rewrite|summari[sz]e this)\b/i;
const CHATTY_RE = /^\s*(hi|hey|hello|yo|sup|thanks?|thank you|ok(?:ay)?|cool|lol|what'?s up|how are you|who are you|what can you do|what are you)\b[\s!?.]*$/i;
function wantsSearch(text) {
  const t = String(text || "").trim();
  if (t.length < 6 || t.length > 2000 || CHATTY_RE.test(t) || /^[\d\s+\-*/().,=^%x×÷?]+$/.test(t)) return false;
  if (NO_SEARCH_RE.test(t) && !/\b(latest|newest|news|today|current|release[sd]?|price[sd]?|search|look up|20(?:2[4-9]|3\d))\b/i.test(t)) return false;
  return FRESH_RE.test(t) || QUESTION_RE.test(t);
}

function parseDuckDuckGo(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = [];
  for (const a of doc.querySelectorAll("a.result__a")) {
    let href = a.getAttribute("href") || "";
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { continue; } }
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//i.test(href) || /duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(href)) continue;
    const snippet = a.closest(".result")?.querySelector(".result__snippet")?.textContent || "";
    out.push({ title: a.textContent.trim().slice(0, 200), url: href, snippet: snippet.trim().slice(0, 400) });
    if (out.length >= 6) break;
  }
  return out;
}

// Returns { query, results:[{title,url,snippet}], pages:[{url,title,text}] } or null. Never shows an error.
async function searchWeb(text, signal) {
  const q = String(text).replace(URL_RE, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!q) return null;
  const a = attemptSignal(signal, 15000);
  const done = (results, pages) => results.length ? { query: q, results: results.slice(0, 6), pages: pages.slice(0, 3) } : null;
  try {
    // 1. The Xeroyo server: DuckDuckGo / Wikipedia and reads the top pages for us.
    const server = serverUrl();
    if (server) {
      try {
        const r = await fetch(server + "/api/search?q=" + encodeURIComponent(q), { headers: serverHeaders(), signal: a.signal });
        if (r.ok) { const j = await r.json(); const found = done(j.results || [], j.pages || []); if (found) return found; }
      } catch { if (signal.aborted) throw stopped(); }
    }
    // 2. The Windows app can read any site itself.
    if (DESKTOP?.fetchPage) {
      try {
        const r = await DESKTOP.fetchPage("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q));
        const results = r.ok ? parseDuckDuckGo(r.body) : [];
        if (results.length) {
          const pages = (await Promise.all(results.slice(0, 3).map(async (res) => {
            try { const t = await readPage(res.url); return { url: res.url, title: res.title, text: t.slice(0, 3000) }; } catch { return null; }
          }))).filter(Boolean);
          return done(results, pages);
        }
      } catch { if (signal.aborted) throw stopped(); }
    }
    // 3. Wikipedia's open API works from any browser, no key needed.
    const r = await fetch("https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=3&prop=extracts%7Cinfo&inprop=url&exintro=1&explaintext=1&exlimit=3&gsrsearch=" + encodeURIComponent(q), { signal: a.signal });
    if (!r.ok) return null;
    const j = await r.json();
    const pages = Object.values(j.query?.pages || {}).sort((x, y) => (x.index || 0) - (y.index || 0))
      .map((p) => ({ url: p.fullurl || "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(p.title).replace(/ /g, "_")), title: p.title, text: String(p.extract || "").slice(0, 3000) }))
      .filter((p) => p.text.length > 40);
    return done(pages.map((p) => ({ title: p.title, url: p.url, snippet: p.text.slice(0, 300) })), pages);
  } catch {
    if (signal.aborted) throw stopped();
    return null;
  } finally { a.done(); }
}
function webResultsText(web) {
  const byUrl = new Map((web.pages || []).map((p) => [p.url, p]));
  const today = new Date().toISOString().slice(0, 10);
  return `<web_results query="${web.query.replace(/"/g, "'")}" date="${today}">\n` + web.results.map((r, i) => {
    const page = byUrl.get(r.url);
    return `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet || ""}${page ? "\n" + page.text : ""}`.trim();
  }).join("\n\n") + "\n</web_results>\nUse these web results for up-to-date facts and cite them as [1], [2] with markdown links.";
}
// "Searched the web · N sources" under an answer.
function sourcesHtml(sources) {
  sources = (sources || []).filter((s) => /^https?:\/\//i.test(s?.url || ""));
  if (!sources.length) return "";
  const links = sources.slice(0, 6).map((s, i) =>
    `<a class="chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.title || s.url)}" style="margin:0;text-decoration:none;max-width:220px"><b style="color:var(--accent)">${i + 1}</b><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(hostOf(s.url))}</span></a>`).join("");
  return `<div class="web-sources" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px;font-size:12px;color:var(--muted)">` +
    `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:2px">${icon("globe")}Searched the web · ${sources.length} source${sources.length === 1 ? "" : "s"}</span>${links}</div>`;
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
const CONTEXT_CHARS = 9000; // keeps requests inside small on-device models' context windows
const ONLINE_CONTEXT_CHARS = 40000; // online models remember much more of the chat
function buildMessages(chat, useVision, budgetChars = CONTEXT_CHARS) {
  const out = [];
  let budget = budgetChars;
  const msgs = chat.messages.filter((m) => m.content || m.images?.length);
  let lastImageIdx = -1;
  msgs.forEach((m, i) => { if (m.images?.length) lastImageIdx = i; });
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    let text = m.content || "";
    if (m.context?.length) {
      text += "\n\n" + m.context.map((p) => `<web_page url="${p.url}">\n${p.text}\n</web_page>`).join("\n\n");
    }
    if (m.web?.results?.length) text += "\n\n" + webResultsText(m.web);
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

// ---- online brains: Xeroyo Cloud first (when there is a server), then free services.
// A busy (429), refusing (401/402/403) or broken (5xx) service is skipped at once and the
// next one is tried, so there is never a "wait and try again" cooldown.
const FREE_TEXT = [
  // Pollinations' original free endpoint: no key, but rate-limited per address.
  { name: "Pollinations", url: "https://text.pollinations.ai/openai", model: "openai" },
  // LLM7: free, no key, OpenAI-compatible (text only).
  { name: "LLM7", url: "https://api.llm7.io/v1/chat/completions", model: "default", textOnly: true },
];
const POLLINATIONS_V1 = "https://gen.pollinations.ai/v1/chat/completions"; // needs a Pollinations sk_ key
const FIRST_BYTE_MS = 45000; // a service that says nothing for this long is skipped
const IDLE_MS = 60000;       // a reply that stops mid-way for this long is given up

class BrainError extends Error { constructor(why, status = 0) { super(why); this.why = why; this.status = status; } }
const whyStatus = (s) => s === 429 ? "busy (429)" : s === 402 ? "out of free credit (402)" : s === 401 || s === 403 ? `refused (${s})` : s >= 500 ? `down (${s})` : `error ${s}`;
const stopped = () => new DOMException("stopped", "AbortError");
const chatUrl = (u) => /\/chat\/completions$|\/openai$/.test(u) ? u : u.replace(/\/+$/, "") + "/chat/completions";

// One attempt's abort signal: ends when the person taps Stop or the service goes quiet too long.
function attemptSignal(outer, ms) {
  const ctrl = new AbortController();
  let timer = 0, timedOut = false;
  const arm = (t = ms) => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, t); };
  const onOuter = () => ctrl.abort();
  if (outer?.aborted) ctrl.abort(); else outer?.addEventListener("abort", onOuter, { once: true });
  arm();
  return { signal: ctrl.signal, arm, timedOut: () => timedOut, done() { clearTimeout(timer); outer?.removeEventListener("abort", onOuter); } };
}

function toOpenAI(msgs) {
  const messages = [{ role: "system", content: settings.persona }];
  for (const m of msgs) {
    if (m.images) messages.push({ role: "user", content: [{ type: "text", text: m.text || "Describe this picture." }, ...m.images.map((url) => ({ type: "image_url", image_url: { url } }))] });
    else messages.push({ role: m.role, content: m.text });
  }
  return messages;
}

function textEndpoints(cloudFirst, vision) {
  const server = serverUrl();
  const cloud = server ? { name: "Xeroyo Cloud", url: server + "/api/ai/chat", cloud: true } : null;
  const custom = settings.onlineUrl
    ? { name: hostOf(settings.onlineUrl), url: chatUrl(settings.onlineUrl), key: settings.onlineKey, model: settings.onlineModel || undefined }
    : settings.onlineKey ? { name: "Pollinations (your key)", url: POLLINATIONS_V1, key: settings.onlineKey, model: settings.onlineModel || undefined } : null;
  const list = (cloudFirst ? [cloud, custom] : [custom, cloud]).filter(Boolean);
  for (const f of FREE_TEXT) if (!(vision && f.textOnly)) list.push(f);
  if (!vision) list.push({ name: "Pollinations (simple)", simple: true });
  return list;
}

async function* streamChat(ep, messages, signal) {
  const a = attemptSignal(signal, FIRST_BYTE_MS);
  try {
    const headers = ep.cloud ? serverHeaders({ "Content-Type": "application/json" }) : { "Content-Type": "application/json" };
    if (ep.key) headers.Authorization = "Bearer " + ep.key;
    const body = { messages, stream: true, temperature: 0.7 };
    if (ep.model) body.model = ep.model;
    let r;
    try { r = await fetch(ep.url, { method: "POST", signal: a.signal, headers, body: JSON.stringify(body) }); }
    catch { throw signal.aborted ? stopped() : new BrainError(a.timedOut() ? "no answer in time" : "couldn't connect"); }
    if (!r.ok) {
      r.body?.cancel().catch(() => {});
      throw new BrainError(ep.cloud && r.status === 401 ? "sign-in needed" : whyStatus(r.status), r.status);
    }
    a.arm(IDLE_MS);
    const type = r.headers.get("content-type") || "";
    if (!/event-stream/.test(type)) { // some services ignore stream:true
      const text = await r.text();
      let j = null; try { j = JSON.parse(text); } catch { /* plain text */ }
      if (j?.error || (!j && /^\s*</.test(text))) throw new BrainError("unexpected reply");
      yield j ? j.choices?.[0]?.message?.content || "" : text;
      return;
    }
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      a.arm(IDLE_MS);
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") { reader.cancel().catch(() => {}); return; }
        let j; try { j = JSON.parse(data); } catch { continue; } // keep-alive lines
        if (j.error) throw new BrainError(String(j.error.message || j.error).slice(0, 160));
        if (j.object === "xeroyo.sources" && Array.isArray(j.sources)) { yield { sources: j.sources }; continue; } // the server searched the web
        const d = j.choices?.[0]?.delta;
        if (d?.reasoning_content) yield "<think>" + d.reasoning_content + "</think>";
        if (d?.content) yield d.content;
      }
    }
  } catch (e) {
    if (signal.aborted) throw stopped();
    if (e instanceof BrainError) throw e;
    throw new BrainError(a.timedOut() ? "went quiet" : "connection dropped");
  } finally { a.done(); }
}

// Last resort: Pollinations' plain GET endpoint (short prompt in the address, no streaming).
async function* streamSimple(messages, signal) {
  const last = messages.at(-1);
  const lastText = typeof last.content === "string" ? last.content : last.content.find((p) => p.type === "text")?.text || "";
  const history = messages.slice(1, -1).filter((m) => typeof m.content === "string").slice(-4)
    .map((m) => (m.role === "user" ? "User: " : "Assistant: ") + m.content.slice(0, 300)).join("\n");
  let prompt = (history ? history + "\nUser: " : "") + lastText;
  while (encodeURIComponent(prompt).length > 6000) prompt = prompt.slice(200);
  const url = "https://text.pollinations.ai/" + encodeURIComponent(prompt) + "?model=openai&private=true&system=" + encodeURIComponent(settings.persona.slice(0, 600));
  const a = attemptSignal(signal, FIRST_BYTE_MS);
  try {
    let r;
    try { r = await fetch(url, { signal: a.signal }); }
    catch { throw signal.aborted ? stopped() : new BrainError(a.timedOut() ? "no answer in time" : "couldn't connect"); }
    if (!r.ok) throw new BrainError(whyStatus(r.status), r.status);
    a.arm(IDLE_MS);
    const text = await r.text();
    if (!text.trim() || /^\s*(<|\{\s*"error")/i.test(text)) throw new BrainError("unexpected reply");
    yield text;
  } catch (e) {
    if (signal.aborted) throw stopped();
    throw e instanceof BrainError ? e : new BrainError("connection dropped");
  } finally { a.done(); }
}

function allFailed(failures, what) {
  const fix = !serverUrl() ? "**Fix:** sign in to **Xeroyo Cloud** (Settings → Account). It works on every iPhone, iPad and PC."
    : !signedIn() ? "**Fix:** sign in to your Xeroyo account (Settings → Account) so Xeroyo Cloud can " + what + " for you."
    : "Check your internet connection, then tap “Try again”.";
  return `none of the AI services could ${what} right now (${failures.join(" · ")}).\n\n${fix}`;
}

async function* streamOnline(msgs, signal, { cloudFirst = false } = {}) {
  const messages = toOpenAI(msgs);
  const vision = msgs.some((m) => m.images);
  const failures = [];
  for (const ep of textEndpoints(cloudFirst, vision)) {
    if (signal.aborted) throw stopped();
    let got = false;
    try {
      for await (const piece of ep.simple ? streamSimple(messages, signal) : streamChat(ep, messages, signal)) {
        if (!piece) continue;
        if (typeof piece === "string") got = true;
        yield piece;
      }
      if (got) return;
      failures.push(ep.name + ": empty answer");
    } catch (e) {
      if (e.name === "AbortError" || signal.aborted) throw stopped();
      if (got) throw new Error(`the answer from ${ep.name} was cut off (${e.why || e.message}). Tap “Try again”.`);
      failures.push(`${ep.name}: ${e.why || e.message}`);
    }
  }
  throw new Error(allFailed(failures, "answer"));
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
function loadImage(src, signal, ms = 120000, cors = true) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => reject(new BrainError("took too long")), ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(stopped()); }, { once: true });
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new BrainError("didn't answer")); };
    img.src = src;
  });
}
const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result); fr.onerror = () => reject(new BrainError("unreadable picture"));
  fr.readAsDataURL(blob);
});
// Pictures are kept inside the chat (so they show offline and on your other devices): big ones are re-saved smaller.
async function pictureDataUrl(blob) {
  if (blob.size <= 700000 || typeof createImageBitmap !== "function") return blobToDataUrl(blob);
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    bmp.close?.();
    return c.toDataURL("image/jpeg", 0.86);
  } catch { return blobToDataUrl(blob); }
}
async function fetchPicture(url, init, signal) {
  const a = attemptSignal(signal, 120000);
  try {
    let r;
    try { r = await fetch(url, { ...init, signal: a.signal }); }
    catch { if (signal.aborted) throw stopped(); const e = new BrainError(a.timedOut() ? "took too long" : "couldn't connect"); e.network = !a.timedOut(); throw e; }
    if (!r.ok) { r.body?.cancel().catch(() => {}); throw new BrainError(r.status === 401 && init.cloud ? "sign-in needed" : whyStatus(r.status), r.status); }
    if (!/^image\//i.test(r.headers.get("content-type") || "")) throw new BrainError("not a picture");
    const blob = await r.blob();
    if (!blob.size) throw new BrainError("empty picture");
    return await pictureDataUrl(blob);
  } catch (e) {
    if (signal.aborted) throw stopped();
    throw e instanceof BrainError ? e : new BrainError(a.timedOut() ? "took too long" : "download broke");
  } finally { a.done(); }
}
// Xeroyo Cloud first, then Pollinations (your key, then the free endpoint with two models). No waiting between tries.
async function makeOnlinePicture(prompt, w, h, seed, signal) {
  const q = (model) => `?width=${w}&height=${h}&seed=${seed}&model=${model}&nologo=true&enhance=true&private=true&safe=true`;
  const tries = [];
  const server = serverUrl();
  if (server) tries.push({ name: "Xeroyo Cloud", run: () => fetchPicture(server + "/api/ai/image", { cloud: true, method: "POST", headers: serverHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ prompt: prompt.slice(0, 2000), width: w, height: h, seed }) }, signal) });
  if (settings.onlineKey && !settings.onlineUrl) tries.push({ name: "Pollinations (your key)", run: () => fetchPicture("https://gen.pollinations.ai/image/" + encodeURIComponent(prompt) + q("flux"), { headers: { Authorization: "Bearer " + settings.onlineKey } }, signal) });
  for (const [name, model] of [["Pollinations", "flux"], ["Pollinations Turbo", "turbo"]]) {
    tries.push({ name, run: async () => {
      const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + q(model);
      try { return await fetchPicture(url, {}, signal); }
      catch (e) {
        if (!e.network) throw e;
        await loadImage(url, signal, 120000, false); // the service can't be read directly here: show it from its address instead
        return url;
      }
    } });
  }
  const failures = [];
  for (const t of tries) {
    if (signal.aborted) throw stopped();
    try { return await t.run(); }
    catch (e) {
      if (e.name === "AbortError" || signal.aborted) throw stopped();
      failures.push(`${t.name}: ${e.why || e.message}`);
    }
  }
  throw new Error(allFailed(failures, "make pictures"));
}
async function makePicture(prompt, signal) {
  const [w, h] = settings.imageSize.split("x").map(Number);
  const seed = Math.floor(Math.random() * 1e9);
  if (settings.imageEngine === "off") throw new Error("The picture maker is off. Turn it on in Settings.");
  if (settings.imageEngine === "sdwebui") {
    const r = await fetch(settings.sdUrl.replace(/\/$/, "") + "/sdapi/v1/txt2img", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: prompt + ", masterpiece, best quality, highly detailed", negative_prompt: "blurry, low quality, deformed, watermark, text", steps: 28, cfg_scale: 6.5, width: w, height: h, seed }),
    }).catch((e) => { throw signal.aborted ? e : new Error("Couldn't reach Stable Diffusion at " + settings.sdUrl + ". Start it with --api --cors-allow-origins=*"); });
    if (!r.ok) throw new Error("Stable Diffusion error " + r.status);
    const j = await r.json();
    const img = await loadImage("data:image/png;base64," + j.images[0], signal);
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    return { url: c.toDataURL("image/jpeg", 0.9), w, h, prompt, seed };
  }
  const url = await makeOnlinePicture(prompt, w, h, seed, signal);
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
  d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Picture");
  d.innerHTML = `<button class="lightbox-close" type="button" aria-label="Close">${icon("x")}</button><img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">`;
  const close = () => { d.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  d.onclick = close;
  document.addEventListener("keydown", onKey);
  document.body.appendChild(d);
  d.querySelector("button").focus({ preventScroll: true });
}

let controller = null;
let busyChatId = null; // the chat a reply is being written into (sync waits for it)
function setBusy(b) {
  busyChatId = b ? currentId : null;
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
    // Read any links in the message (always on).
    if (userMsg.content && !userMsg.context) {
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
    // Search the web automatically when the question needs fresh facts (Xeroyo Cloud searches on the server).
    if (!userMsg.web && !userMsg.context?.length && !useVision && activeBrain() !== "cloud" && wantsSearch(userMsg.content)) {
      statusLine("Searching the web…");
      userMsg.web = await searchWeb(userMsg.content, controller.signal);
      statusLine("");
    }
    if (userMsg.web?.results?.length) reply.sources = userMsg.web.results.map((r) => ({ title: r.title, url: r.url }));
    await ensureBrain(useVision);
    if (controller.signal.aborted) throw new DOMException("stopped", "AbortError");
    const brain = activeBrain();
    const online = brain === "online" || brain === "cloud";
    const msgs = buildMessages({ messages: chat.messages.slice(0, -1) }, useVision, online ? ONLINE_CONTEXT_CHARS : CONTEXT_CHARS);
    const stream = brain === "ollama" ? streamOllama(msgs, controller.signal, useVision)
      : online ? streamOnline(msgs, controller.signal, { cloudFirst: brain === "cloud" })
      : streamWebLLM(msgs, controller.signal);
    let frame = 0;
    for await (const piece of stream) {
      if (typeof piece !== "string") { if (piece?.sources?.length) reply.sources = piece.sources.slice(0, 6); continue; }
      reply.content += piece;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; replyEl.innerHTML = renderMarkdown(reply.content); scrollToBottom(); });
    }
    cancelAnimationFrame(frame);
    replyEl.innerHTML = renderMarkdown(reply.content || "_(no answer)_") + sourcesHtml(reply.sources);
  } catch (e) {
    if (e.name === "AbortError") {
      if (!reply.content) reply.content = "_Stopped._";
    } else {
      reply.content += (reply.content ? "\n\n" : "") + "**I couldn't answer:** " + e.message;
      console.warn("Xeroyo couldn't answer:", e.message);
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
  $("gpuHelp").textContent = navigator.gpu
    ? "Models download once and then run offline on your graphics chip. Bigger models are smarter but need more memory."
    : "This device can't run the on-device brain (it needs iOS 26+ on iPhone/iPad, or a PC with a graphics chip that supports WebGPU), so Xeroyo uses the online brains instead.";
  const server = serverUrl();
  $("cloudHelp").textContent = !server
    ? "Xeroyo Cloud runs on your Xeroyo server: the same AI on every device, with no limits. Add the server address in Account. Until then Xeroyo uses the free online services."
    : signedIn()
      ? `Uses your Xeroyo server (${hostOf(server)}) for chat, pictures and web search, on every device.`
      : `Uses your Xeroyo server (${hostOf(server)}). Sign in (Account) so it can answer for you; until then Xeroyo uses the free online services.`;
  syncEngineFields();
}
function syncEngineFields() {
  const e = document.querySelector("input[name=engine]:checked").value;
  $("ollamaFields").hidden = e !== "ollama"; $("webllmFields").hidden = e !== "webllm"; $("onlineFields").hidden = e !== "online"; $("cloudFields").hidden = e !== "cloud";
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
  t.style.height = Math.min(t.scrollHeight + 1, parseFloat(getComputedStyle(t).maxHeight) || 220) + "px";
}
const closeNav = () => { $("app").classList.remove("nav-open"); closeMenu(); };
const openNav = () => { $("app").classList.add("nav-open"); };
const isPhone = () => matchMedia("(max-width: 760px), (max-height: 500px) and (hover: none)").matches;

// Phone drawer: swipe from the left edge to open, swipe left on the drawer (or scrim) to close.
(() => {
  const app = $("app"), side = $("sidebar"), scrim = $("scrim");
  let x0 = 0, y0 = 0, dx = 0, mode = null, tracking = false, w = 0;
  app.addEventListener("touchstart", (e) => {
    if (!isPhone() || e.touches.length !== 1 || document.querySelector("dialog[open]")) return;
    const t = e.touches[0], open = app.classList.contains("nav-open");
    if (!open && t.clientX > 24) return;
    if (open && !side.contains(e.target) && e.target !== scrim) return;
    x0 = t.clientX; y0 = t.clientY; dx = 0; mode = null; tracking = true; w = side.offsetWidth || 300;
  }, { passive: true });
  app.addEventListener("touchmove", (e) => {
    if (!tracking) return;
    const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
    if (!mode) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      if (Math.abs(my) > Math.abs(mx)) { tracking = false; return; } // vertical scroll wins
      mode = "drag"; app.classList.add("nav-drag");
    }
    const open = app.classList.contains("nav-open");
    dx = mx;
    const pos = Math.max(-w, Math.min(0, (open ? 0 : -w) + mx));
    side.style.transform = `translateX(${pos}px)`;
    scrim.style.opacity = String(1 + pos / w);
  }, { passive: true });
  const end = () => {
    if (!tracking) return;
    tracking = false;
    if (mode !== "drag") return;
    app.classList.remove("nav-drag");
    side.style.transform = ""; scrim.style.opacity = "";
    const open = app.classList.contains("nav-open");
    if (!open && dx > w * 0.3) openNav();
    else if (open && dx < -w * 0.25) closeNav();
  };
  app.addEventListener("touchend", end);
  app.addEventListener("touchcancel", end);
})();

// Touch devices: size the app to the *visible* area so the composer sits right above the
// keyboard, and stop iOS from panning the whole page when a field is focused.
(() => {
  const vv = window.visualViewport;
  if (!vv || !matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  let raf = 0;
  const fit = () => {
    raf = 0;
    if (vv.scale > 1.01) return; // pinch-zoomed in Safari: leave the layout alone
    root.style.setProperty("--app-h", Math.round(vv.height) + "px");
    root.style.setProperty("--vv-top", Math.round(vv.offsetTop) + "px");
    const typing = document.activeElement?.matches?.("input, textarea, select, [contenteditable]");
    root.classList.toggle("kb-open", !!typing && window.innerHeight - vv.height > 120);
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(fit); };
  vv.addEventListener("resize", queue);
  vv.addEventListener("scroll", queue);
  addEventListener("orientationchange", () => setTimeout(fit, 300));
  document.addEventListener("focusin", queue);
  document.addEventListener("focusout", () => setTimeout(queue, 50));
  fit();
})();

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
$("menuBtn").onclick = openNav;
$("scrim").onclick = closeNav;
$("newChatTopBtn").onclick = () => { newChat(); closeNav(); };
$("jumpBtn").onclick = () => { const s = $("scroll"); s.scrollTo({ top: s.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
$("scroll").addEventListener("scroll", () => requestAnimationFrame(updateJumpBtn), { passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (menuEl) { const a = menuAnchor; closeMenu(); a?.focus({ preventScroll: true }); }
  else if ($("app").classList.contains("nav-open")) closeNav();
});
addEventListener("resize", () => { closeMenu(); if (!isPhone()) $("app").classList.remove("nav-open"); });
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
  settings.readLinks = true;
  settings.onlineUrl = $("onlineUrl").value.trim() === OLD_FREE_URL ? "" : $("onlineUrl").value.trim();
  settings.onlineModel = $("onlineModel").value.trim();
  settings.onlineKey = $("onlineKey").value.trim();
  settings.imageEngine = document.querySelector("input[name=imageEngine]:checked").value;
  settings.sdUrl = $("sdUrl").value.trim() || "http://127.0.0.1:7860";
  settings.imageSize = $("imageSize").value;
  saveSettings();
  if (before !== snap()) {
    ollamaOk = false;
    setStatus(isAwake() ? "ready" : "", brainLabel());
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

// Accounts and live sync (account.js).
function replaceChats(list) {
  chats = list;
  if (!current()) currentId = chats.sort((a, b) => b.updated - a.updated)[0]?.id || null;
  if (!currentId) newChat(); else { saveChats(); renderAll(); }
}
initAccount({
  icon, toast,
  getChats: () => chats,
  replaceChats,
  getSettings: () => settings,
  applyPrefs(p) { Object.assign(settings, p); for (const [k, v] of Object.entries(p)) store.set(k, v); },
  isBusy: (id) => !!controller && (!id || id === busyChatId),
});

// Start.
if (!chats.length) newChat();
else { if (!current()) currentId = chats[0].id; renderAll(); }
setStatus(isAwake() ? "ready" : "", brainLabel());
updateWakeBtn();
updateSendBtn();
if (!matchMedia("(pointer: coarse)").matches) $("input").focus();
