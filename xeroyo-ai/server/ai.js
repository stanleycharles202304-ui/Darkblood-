// Xeroyo server brain: one AI for every device (Windows, iPhone, iPad, web).
//
// POST /api/ai/chat  -> handleAiChat   (OpenAI chat request in, OpenAI-style SSE out)
// POST /api/ai/image -> handleAiImage  ({ prompt, width, height, seed } in, image bytes out)
//
// Providers are tried in order and the next one is used straight away when one
// is busy (429), out of credit (402), refuses (401/403), breaks (5xx), times out
// or can't be reached, so people never see a "wait and try again" cooldown while
// any provider works:
//   1. AI_BASE_URL + AI_API_KEY (+ AI_MODEL / AI_VISION_MODEL)  - any OpenAI-compatible service
//   2. Pollinations with POLLINATIONS_KEY (gen.pollinations.ai, secret sk_ key)
//   3. Anonymous Pollinations (legacy text.pollinations.ai / image.pollinations.ai, heavily rate-limited)
//   4. Anonymous LLM7 (api.llm7.io, text only)
// Set AI_ANON_FALLBACK=0 to turn off 3 and 4.
//
// Never logs message contents, prompts or keys.

import net from "node:net";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";

const POLLINATIONS_V1 = "https://gen.pollinations.ai/v1";
const POLLINATIONS_IMAGE = "https://gen.pollinations.ai/image";
const LEGACY_TEXT = "https://text.pollinations.ai/openai";
const LEGACY_IMAGE = "https://image.pollinations.ai/prompt";
const LLM7_V1 = "https://api.llm7.io/v1";

const MAX_MESSAGES = 200;
const MAX_PROMPT = 2000;
const MIN_SIDE = 256, MAX_SIDE = 1536;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PING_MS = 15000;

const env = (name) => String(process.env[name] ?? "").trim();
const falsy = (v) => /^(0|false|no|off)$/i.test(v);
const timeoutMs = () => Number(env("AI_TIMEOUT_MS")) || 60000;
const imageTimeoutMs = () => Number(env("AI_IMAGE_TIMEOUT_MS")) || 120000;
const isPollinations = (url) => /(^|\.)pollinations\.ai$/i.test(hostOf(url));
function hostOf(url) { try { return new URL(url).hostname; } catch { return ""; } }
function chatUrl(base) {
  const b = base.replace(/\/+$/, "");
  return /\/chat\/completions$|\/openai$/.test(b) ? b : b + "/chat/completions";
}

/** True when the server has its own AI key (so the AI isn't relying on anonymous free tiers). */
export function aiConfigured() {
  return !!(env("AI_API_KEY") || env("POLLINATIONS_KEY"));
}

function textProviders(vision) {
  const list = [];
  const key = env("AI_API_KEY");
  if (key) {
    list.push({
      name: "configured",
      url: chatUrl(env("AI_BASE_URL") || POLLINATIONS_V1),
      key,
      model: (vision && env("AI_VISION_MODEL")) || env("AI_MODEL") || undefined,
    });
  }
  const pk = env("POLLINATIONS_KEY");
  if (pk) {
    list.push({
      name: "pollinations",
      url: chatUrl(env("POLLINATIONS_TEXT_URL") || POLLINATIONS_V1),
      key: pk,
      // No model = Pollinations' default chat model, which also reads pictures.
      model: (vision && env("POLLINATIONS_VISION_MODEL")) || env("POLLINATIONS_MODEL") || undefined,
    });
  }
  if (!falsy(env("AI_ANON_FALLBACK"))) {
    list.push({ name: "pollinations-anon", url: chatUrl(env("POLLINATIONS_LEGACY_TEXT_URL") || LEGACY_TEXT), model: "openai" });
    if (!vision) list.push({ name: "llm7", url: chatUrl(env("LLM7_BASE_URL") || LLM7_V1), key: env("LLM7_TOKEN") || undefined, model: "default" });
  }
  return list;
}

function imageProviders() {
  const list = [];
  const aiKey = env("AI_API_KEY");
  const key = env("POLLINATIONS_KEY") || (aiKey && isPollinations(env("AI_BASE_URL") || POLLINATIONS_V1) ? aiKey : "");
  if (key) list.push({ name: "pollinations", base: (env("POLLINATIONS_IMAGE_URL") || POLLINATIONS_IMAGE).replace(/\/+$/, ""), key, model: env("AI_IMAGE_MODEL") || "flux" });
  if (!falsy(env("AI_ANON_FALLBACK"))) list.push({ name: "pollinations-anon", base: (env("POLLINATIONS_LEGACY_IMAGE_URL") || LEGACY_IMAGE).replace(/\/+$/, ""), model: "flux" });
  return list;
}

// ---------------------------------------------------------------- helpers
function sendJson(res, status, obj) {
  if (res.headersSent) { try { res.end(); } catch { /* gone */ } return; }
  const body = JSON.stringify(obj);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store" };
  if (!res.hasHeader("Access-Control-Allow-Origin")) headers["Access-Control-Allow-Origin"] = "*";
  res.writeHead(status, headers);
  res.end(body);
}

class ProviderError extends Error {
  constructor(provider, why) { super(`${provider}: ${why}`); this.provider = provider; this.why = why; }
}

/** Removes <think>…</think> blocks from streamed text, even when tags are split across chunks. */
export class ThinkStripper {
  constructor() { this.buf = ""; this.inThink = false; this.started = false; }
  push(text) {
    this.buf += text;
    let out = "";
    for (;;) {
      if (this.inThink) {
        const i = this.buf.indexOf("</think>");
        if (i < 0) { this.buf = this.buf.slice(this.buf.length - partialSuffix(this.buf, "</think>")); break; }
        this.buf = this.buf.slice(i + 8); this.inThink = false;
      } else {
        const i = this.buf.indexOf("<think>");
        if (i >= 0) { out += this.buf.slice(0, i); this.buf = this.buf.slice(i + 7); this.inThink = true; continue; }
        const keep = partialSuffix(this.buf, "<think>");
        out += this.buf.slice(0, this.buf.length - keep); this.buf = this.buf.slice(this.buf.length - keep);
        break;
      }
    }
    return this.lead(out);
  }
  flush() { const out = this.inThink ? "" : this.buf; this.buf = ""; return this.lead(out); }
  lead(out) { // drop the blank lines a model leaves after its thinking
    if (!this.started) { out = out.replace(/^\s+/, ""); if (out) this.started = true; }
    return out;
  }
}
function partialSuffix(s, tag) {
  for (let k = Math.min(tag.length - 1, s.length); k > 0; k--) if (s.endsWith(tag.slice(0, k))) return k;
  return 0;
}

function validateChat(body) {
  if (!body || typeof body !== "object") return "Send a JSON chat request.";
  const { messages } = body;
  if (!Array.isArray(messages) || !messages.length) return "messages must be a non-empty list.";
  if (messages.length > MAX_MESSAGES) return "Too many messages.";
  for (const m of messages) {
    if (!m || typeof m !== "object" || !["system", "user", "assistant"].includes(m.role)) return "Each message needs a role of system, user or assistant.";
    if (typeof m.content !== "string" && !Array.isArray(m.content)) return "Each message needs text content.";
  }
  return null;
}
const hasImages = (messages) => messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p?.type === "image_url"));

function cleanMessages(messages) {
  return messages.map((m) => {
    if (typeof m.content === "string") return { role: m.role, content: m.content };
    const parts = m.content.filter((p) => p && (p.type === "text" || p.type === "image_url")).map((p) =>
      p.type === "text" ? { type: "text", text: String(p.text ?? "") } : { type: "image_url", image_url: { url: String(p.image_url?.url ?? p.image_url ?? "") } });
    return { role: m.role, content: parts };
  });
}

/** Links an outer abort signal to a per-attempt controller with an inactivity timeout. */
function attemptSignal(outer, ms) {
  const ctrl = new AbortController();
  let timedOut = false, timer = null;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms); };
  const onOuter = () => ctrl.abort();
  if (outer.aborted) ctrl.abort(); else outer.addEventListener("abort", onOuter, { once: true });
  arm();
  return {
    signal: ctrl.signal, arm,
    timedOut: () => timedOut,
    done() { clearTimeout(timer); outer.removeEventListener("abort", onOuter); },
  };
}

/**
 * Calls one provider and feeds clean answer text to onDelta.
 * onOpen() runs once the provider has answered 2xx (before any text).
 * Throws ProviderError on any failure.
 */
async function callChatProvider(p, body, vision, { signal, onOpen, onDelta }) {
  const payload = { messages: cleanMessages(body.messages), stream: true };
  if (p.model) payload.model = p.model;
  if (typeof body.temperature === "number" && isFinite(body.temperature)) payload.temperature = Math.min(2, Math.max(0, body.temperature));
  const maxTokens = body.max_tokens ?? body.max_completion_tokens;
  if (Number.isInteger(maxTokens) && maxTokens > 0) payload.max_tokens = Math.min(maxTokens, 16384);
  const headers = { "Content-Type": "application/json", Accept: "text/event-stream, application/json" };
  if (p.key) headers.Authorization = "Bearer " + p.key;

  const a = attemptSignal(signal, timeoutMs());
  const strip = new ThinkStripper();
  let sent = 0;
  const emit = (t) => { if (t) { sent += t.length; onDelta(t); } };
  try {
    let r;
    try { r = await fetch(p.url, { method: "POST", headers, body: JSON.stringify(payload), signal: a.signal }); }
    catch { throw new ProviderError(p.name, a.timedOut() ? "timeout" : signal.aborted ? "aborted" : "network"); }
    if (!r.ok) {
      r.body?.cancel().catch(() => {});
      throw new ProviderError(p.name, "HTTP " + r.status);
    }
    a.arm();
    onOpen();
    const type = r.headers.get("content-type") || "";
    try {
      if (!/event-stream/i.test(type)) { // some services ignore stream:true
        const text = await r.text();
        let j = null; try { j = JSON.parse(text); } catch { /* plain text */ }
        if (j?.error) throw new ProviderError(p.name, "error reply");
        emit(strip.push(j ? (j.choices?.[0]?.message?.content ?? "") : text));
        emit(strip.flush());
        if (!sent) throw new ProviderError(p.name, "empty answer");
        return;
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        a.arm();
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") { emit(strip.flush()); if (!sent) throw new ProviderError(p.name, "empty answer"); reader.cancel().catch(() => {}); return; }
          let j; try { j = JSON.parse(data); } catch { continue; }
          if (j.error) throw new ProviderError(p.name, "error event");
          const choice = j.choices?.[0];
          // reasoning_content / reasoning are the model's private thinking: never forwarded.
          const piece = choice?.delta?.content ?? choice?.message?.content ?? "";
          if (typeof piece === "string" && piece) emit(strip.push(piece));
        }
      }
      emit(strip.flush());
      if (!sent) throw new ProviderError(p.name, "empty answer");
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      throw new ProviderError(p.name, a.timedOut() ? "timeout" : signal.aborted ? "aborted" : "stream broke");
    }
  } finally { a.done(); }
}

// ---------------------------------------------------------------- chat
export async function handleAiChat(req, res, { user, body } = {}) { // eslint-disable-line no-unused-vars
  const bad = validateChat(body);
  if (bad) return sendJson(res, 400, { error: bad });
  const vision = hasImages(body.messages);
  const providers = textProviders(vision);
  if (!providers.length) return sendJson(res, 503, { error: "The AI isn't set up on this server yet." });

  const gone = new AbortController();
  const onClose = () => { if (!res.writableEnded) gone.abort(); };
  res.on("close", onClose);
  req?.on?.("aborted", onClose);

  // Automatic web search / link reading for questions that need fresh facts.
  const sources = await addWebContext(body, gone.signal);
  if (gone.signal.aborted) { res.off?.("close", onClose); req?.off?.("aborted", onClose); return; }

  let open = false, ping = null;
  const openStream = () => {
    if (open) return;
    open = true;
    const headers = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" };
    if (!res.hasHeader("Access-Control-Allow-Origin")) headers["Access-Control-Allow-Origin"] = "*";
    res.writeHead(200, headers);
    res.flushHeaders?.();
    // Keeps phones and proxies from dropping the connection while a model thinks.
    ping = setInterval(() => { if (!res.writableEnded) res.write(": ping\n\n"); }, PING_MS);
    // Tells the app which pages were searched, so it can show "Searched the web · N sources".
    if (sources.length) res.write("data: " + JSON.stringify({ object: "xeroyo.sources", choices: [], sources }) + "\n\n");
  };
  const write = (obj) => { openStream(); res.write("data: " + JSON.stringify(obj) + "\n\n"); };
  const finish = () => { clearInterval(ping); if (!res.writableEnded) { res.write("data: [DONE]\n\n"); res.end(); } };

  const failures = [];
  try {
    for (const p of providers) {
      if (gone.signal.aborted) return;
      let sent = 0;
      try {
        await callChatProvider(p, body, vision, {
          signal: gone.signal,
          onOpen: openStream,
          onDelta: (t) => { sent += t.length; write({ object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: t } }] }); },
        });
        write({ object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
        return finish();
      } catch (e) {
        if (gone.signal.aborted) return;
        const why = e instanceof ProviderError ? e.why : "failed";
        failures.push(`${p.name} (${why})`);
        console.warn(`[ai] chat provider ${p.name} failed: ${why}`);
        if (sent > 0) { // the answer had already started: say it was cut off instead of mixing two answers
          write({ choices: [{ index: 0, delta: { content: "\n\n_(The answer was cut off. Tap “Try again”.)_" } }] });
          return finish();
        }
      }
    }
    const error = "All AI services are busy or unreachable right now: " + failures.join(", ") + ".";
    if (open) { write({ error: { message: error } }); return finish(); }
    return sendJson(res, 503, { error });
  } finally {
    clearInterval(ping);
    res.off?.("close", onClose);
    req?.off?.("aborted", onClose);
  }
}

// ---------------------------------------------------------------- pictures
function validateImage(body) {
  if (!body || typeof body !== "object") return { error: "Send a JSON picture request." };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) return { error: "Describe the picture you want." };
  if (prompt.length > MAX_PROMPT) return { error: `Keep the description under ${MAX_PROMPT} characters.` };
  const side = (v, name) => {
    if (v === undefined || v === null || v === "") return 1024;
    const n = Number(v);
    if (!Number.isInteger(n) || n < MIN_SIDE || n > MAX_SIDE) throw new Error(`${name} must be a whole number from ${MIN_SIDE} to ${MAX_SIDE}.`);
    return n;
  };
  let width, height;
  try { width = side(body.width, "width"); height = side(body.height, "height"); } catch (e) { return { error: e.message }; }
  let seed = Number(body.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) seed = Math.floor(Math.random() * 2147483647);
  return { prompt, width, height, seed };
}

export async function handleAiImage(req, res, { user, body } = {}) { // eslint-disable-line no-unused-vars
  const v = validateImage(body);
  if (v.error) return sendJson(res, 400, { error: v.error });
  const providers = imageProviders();
  if (!providers.length) return sendJson(res, 503, { error: "The picture maker isn't set up on this server yet." });

  const gone = new AbortController();
  const onClose = () => { if (!res.writableEnded) gone.abort(); };
  res.on("close", onClose);
  req?.on?.("aborted", onClose);
  const failures = [];
  try {
    for (const p of providers) {
      if (gone.signal.aborted) return;
      const q = new URLSearchParams({ model: p.model, width: String(v.width), height: String(v.height), seed: String(v.seed), nologo: "true", private: "true", safe: "true" });
      const url = `${p.base}/${encodeURIComponent(v.prompt)}?${q}`;
      const a = attemptSignal(gone.signal, imageTimeoutMs());
      try {
        let r;
        try { r = await fetch(url, { headers: p.key ? { Authorization: "Bearer " + p.key } : {}, signal: a.signal }); }
        catch { throw new ProviderError(p.name, a.timedOut() ? "timeout" : "network"); }
        const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (!r.ok || !type.startsWith("image/")) { r.body?.cancel().catch(() => {}); throw new ProviderError(p.name, r.ok ? "not a picture" : "HTTP " + r.status); }
        const len = Number(r.headers.get("content-length") || 0);
        if (len > MAX_IMAGE_BYTES) { r.body?.cancel().catch(() => {}); throw new ProviderError(p.name, "too big"); }
        let buf;
        try { buf = Buffer.from(await r.arrayBuffer()); } catch { throw new ProviderError(p.name, a.timedOut() ? "timeout" : "download broke"); }
        if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw new ProviderError(p.name, buf.length ? "too big" : "empty");
        if (gone.signal.aborted) return;
        const headers = { "Content-Type": type, "Content-Length": buf.length, "Cache-Control": "private, max-age=86400", "X-Image-Seed": String(v.seed) };
        if (!res.hasHeader("Access-Control-Allow-Origin")) headers["Access-Control-Allow-Origin"] = "*";
        res.writeHead(200, headers);
        res.end(buf);
        return;
      } catch (e) {
        if (gone.signal.aborted) return;
        const why = e instanceof ProviderError ? e.why : "failed";
        failures.push(`${p.name} (${why})`);
        console.warn(`[ai] image provider ${p.name} failed: ${why}`);
      } finally { a.done(); }
    }
    return sendJson(res, 503, { error: "The picture services are busy or unreachable right now: " + failures.join(", ") + "." });
  } finally {
    res.off?.("close", onClose);
    req?.off?.("aborted", onClose);
  }
}

// ---------------------------------------------------------------- web search
// GET /api/search?q= -> handleSearch. Also used automatically by handleAiChat when a
// question needs fresh or factual information. Free and keyless by default
// (DuckDuckGo HTML, then Wikipedia); SEARCH_API_KEY + SEARCH_PROVIDER=brave|tavily
// uses a paid/free-key search API first. Pages are read directly with SSRF protection.

const SEARCH_TIMEOUT_MS = 6000;
const PAGE_TIMEOUT_MS = 6000;
const PAGE_MAX_BYTES = 1.5 * 1024 * 1024;
const PAGE_TEXT_CHARS = 3000;
const MAX_QUERY = 400;
const UA = "Mozilla/5.0 (compatible; XeroyoBot/1.0; +https://github.com/)";

const FRESH_RE = /\b(latest|newest|news|today|tonight|yesterday|tomorrow|this (?:week|month|year)|right now|currently|current|recent(?:ly)?|update[sd]?|price[sd]?|cost|stock|weather|forecast|score[sd]?|results?|standings|release[sd]?|launch(?:ed)?|announce[sd]?|election|20(?:2[4-9]|3\d)|search|look(?:ing)? up|google|find out|who won|is it true)\b/i;
const QUESTION_RE = /^\s*(who|what|when|where|which|whose|how (?:much|many|old|tall|far|long|big)|is|are|was|were|did|does|do|has|have|can you tell me)\b/i;
const SKIP_RE = /```|\b(code|coding|function|script|program|python|javascript|typescript|java|c\+\+|c#|rust|golang|php|sql|regex|html|css|react|vue|svelte|api endpoint|bug|debug|compile|refactor|algorithm|design (?:a|an|me|the)|landing page|website|web page|app screen|ui|ux|logo|poster|draw|paint|sketch|picture|image|photo|wallpaper|illustrat\w*|poem|story|essay|translate|rewrite|summari[sz]e this)\b/i;
const CHATTY_RE = /^\s*(hi|hey|hello|yo|sup|thanks?|thank you|ok(?:ay)?|cool|lol|what'?s up|how are you|who are you|what can you do|what are you)\b[\s!?.]*$/i;
const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/gi;

/** Does this message need a web search? (fresh/factual questions, not code, designs or pictures). */
export function wantsSearch(text) {
  const t = String(text || "").trim();
  if (t.length < 6 || t.length > 2000 || CHATTY_RE.test(t)) return false;
  if (/^[\d\s+\-*/().,=^%x×÷?]+$/.test(t)) return false; // plain math
  const fresh = FRESH_RE.test(t);
  if (SKIP_RE.test(t) && !/\b(latest|newest|news|today|current|release[sd]?|price[sd]?|search|look up|20(?:2[4-9]|3\d))\b/i.test(t)) return false;
  return fresh || QUESTION_RE.test(t);
}

// ---- SSRF protection

export function isPrivateIp(ip) {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const x = ip.toLowerCase().replace(/^\[|\]$/g, "");
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(x)) return true; // mapped, hex form: just refuse
    return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || /^64:ff9b:/.test(x) || /^2001:db8:/.test(x);
  }
  return true; // not an IP at all: refuse
}
const allowPrivate = () => env("SEARCH_ALLOW_PRIVATE") === "1"; // tests only

function safeLookup(hostname, options, cb) {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const list = (addrs || []).filter((a) => allowPrivate() || !isPrivateIp(a.address));
    if (!list.length) return cb(Object.assign(new Error("blocked address"), { code: "EBLOCKED" }));
    if (options?.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

/** Fetches a public web page (http/https only, no private addresses, 6 s, 1.5 MB, 3 redirects). */
export function fetchPublicPage(url, { signal, redirects = 3 } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(new Error("bad address")); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return reject(new Error("bad address"));
    if (u.port && !["80", "443", "8080", "8443"].includes(u.port) && !allowPrivate()) return reject(new Error("port not allowed"));
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host) && !allowPrivate()) return reject(new Error("blocked address"));
    if (net.isIP(host) && isPrivateIp(host) && !allowPrivate()) return reject(new Error("blocked address"));
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(u, { lookup: safeLookup, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5", "Accept-Language": "en" }, timeout: PAGE_TIMEOUT_MS }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume(); cleanup();
        if (redirects <= 0) return reject(new Error("too many redirects"));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return reject(new Error("bad redirect")); }
        return fetchPublicPage(next, { signal, redirects: redirects - 1 }).then(resolve, reject);
      }
      const type = String(res.headers["content-type"] || "").toLowerCase();
      if (status < 200 || status >= 300) { res.resume(); cleanup(); return reject(new Error("HTTP " + status)); }
      if (type && !/text\/html|application\/xhtml|text\/plain|application\/xml|text\/xml/.test(type)) { res.resume(); cleanup(); return reject(new Error("not a page")); }
      const chunks = []; let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > PAGE_MAX_BYTES) { chunks.push(c.subarray(0, c.length - (size - PAGE_MAX_BYTES))); res.destroy(); finish(); return; }
        chunks.push(c);
      });
      res.on("end", finish);
      res.on("error", () => finish());
      let done = false;
      function finish() {
        if (done) return; done = true; cleanup();
        const buf = Buffer.concat(chunks);
        const cs = (type.match(/charset=([\w-]+)/) || [])[1] || "utf-8";
        let text; try { text = new TextDecoder(cs).decode(buf); } catch { text = buf.toString("utf8"); }
        resolve({ url: u.href, type, body: text });
      }
    });
    const timer = setTimeout(() => req.destroy(new Error("timeout")), PAGE_TIMEOUT_MS);
    const onAbort = () => req.destroy(new Error("aborted"));
    signal?.addEventListener("abort", onAbort, { once: true });
    function cleanup() { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => { cleanup(); reject(e); });
  });
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®" };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return m; } }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
const stripTags = (s) => decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Turns an HTML page into readable text (title + main content). */
export function htmlToText(html, max = PAGE_TEXT_CHARS) {
  const title = stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  let body = html.replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template|nav|footer|header|form|aside|button|select)\b[\s\S]*?<\/\1>/gi, " ");
  const main = body.match(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i);
  if (main && main[2].length > 500) body = main[2];
  body = body.replace(/<\/(p|div|h[1-6]|li|tr|section|article|br|blockquote|pre)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n");
  const text = decodeEntities(body.replace(/<[^>]*>/g, " "))
    .split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter((l) => l.length > 1).join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return { title, text: text.slice(0, max) };
}

async function getJson(url, init, signal) {
  const a = attemptSignal(signal || new AbortController().signal, SEARCH_TIMEOUT_MS);
  try {
    const r = await fetch(url, { ...init, signal: a.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return init?.text ? await r.text() : await r.json();
  } finally { a.done(); }
}

async function searchKeyed(q, signal) {
  const key = env("SEARCH_API_KEY");
  if (!key) return [];
  const provider = (env("SEARCH_PROVIDER") || "brave").toLowerCase();
  if (provider === "tavily") {
    const j = await getJson(env("SEARCH_TAVILY_URL") || "https://api.tavily.com/search", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify({ query: q, max_results: 6 }) }, signal);
    return (j.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
  }
  const j = await getJson((env("SEARCH_BRAVE_URL") || "https://api.search.brave.com/res/v1/web/search") + "?count=6&q=" + encodeURIComponent(q), { headers: { Accept: "application/json", "X-Subscription-Token": key } }, signal);
  return (j.web?.results || []).map((r) => ({ title: stripTags(r.title || ""), url: r.url, snippet: stripTags(r.description || "") }));
}

export function parseDuckDuckGo(html) {
  const out = [];
  const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="[^"]*result__a|$)/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    let href = decodeEntities(m[1]);
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { continue; } }
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//i.test(href) || /duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(href)) continue; // skip ads
    const snip = (m[3].match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/i) || [])[1] || "";
    out.push({ title: stripTags(m[2]), url: href, snippet: stripTags(snip) });
  }
  return out;
}

async function searchDuckDuckGo(q, signal) {
  const html = await getJson((env("SEARCH_DDG_URL") || "https://html.duckduckgo.com/html/") + "?q=" + encodeURIComponent(q), { text: true, headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.8" } }, signal);
  return parseDuckDuckGo(html);
}

async function searchWikipedia(q, signal) {
  const base = env("SEARCH_WIKI_URL") || "https://en.wikipedia.org/w/api.php";
  const j = await getJson(base + "?action=query&list=search&format=json&srlimit=5&utf8=1&srsearch=" + encodeURIComponent(q), { headers: { "User-Agent": UA, Accept: "application/json" } }, signal);
  const site = base.replace(/\/w\/api\.php.*$/, "");
  return (j.query?.search || []).map((r) => ({ title: r.title, url: site + "/wiki/" + encodeURIComponent(r.title.replace(/ /g, "_")), snippet: stripTags(r.snippet || "") }));
}

/** Searches the web and reads the top pages. Never throws: returns empty lists when nothing works. */
export async function webSearch(query, { signal, pagesToRead = 3 } = {}) {
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
  if (!q) return { results: [], pages: [] };
  let results = [];
  for (const fn of [searchKeyed, searchDuckDuckGo, searchWikipedia]) {
    if (signal?.aborted) break;
    try { results = (await fn(q, signal)).filter((r) => r.url && /^https?:\/\//i.test(r.url)); } catch (e) { console.warn(`[ai] search via ${fn.name} failed: ${e.message}`); }
    if (results.length) break;
  }
  const seen = new Set();
  results = results.filter((r) => !seen.has(r.url) && seen.add(r.url)).slice(0, 6)
    .map((r) => ({ title: (r.title || r.url).slice(0, 200), url: r.url, snippet: (r.snippet || "").slice(0, 400) }));
  const pages = await readPages(results.slice(0, pagesToRead).map((r) => r.url), signal);
  return { results, pages };
}

async function readPages(urls, signal) {
  const got = await Promise.all(urls.map(async (url) => {
    try {
      const p = await fetchPublicPage(url, { signal });
      const { title, text } = /html|xml/.test(p.type) || /^\s*</.test(p.body) ? htmlToText(p.body) : { title: "", text: p.body.slice(0, PAGE_TEXT_CHARS) };
      return text.length > 80 ? { url, title: title || url, text } : null;
    } catch { return null; }
  }));
  return got.filter(Boolean);
}

export async function handleSearch(req, res, { user, query } = {}) { // eslint-disable-line no-unused-vars
  const q = String(query ?? "").trim();
  if (!q) return sendJson(res, 400, { error: "Type something to search for." });
  if (q.length > MAX_QUERY) return sendJson(res, 400, { error: `Keep searches under ${MAX_QUERY} characters.` });
  const gone = new AbortController();
  const onClose = () => { if (!res.writableEnded) gone.abort(); };
  res.on("close", onClose);
  try {
    const out = await webSearch(q, { signal: gone.signal });
    if (!gone.signal.aborted) sendJson(res, 200, out);
  } finally { res.off?.("close", onClose); }
}

// ---- automatic search inside /api/ai/chat
const textOf = (m) => typeof m?.content === "string" ? m.content : Array.isArray(m?.content) ? m.content.filter((p) => p?.type === "text").map((p) => p.text).join("\n") : "";

/** Adds web results to the chat when the newest question needs them. Returns the sources used. */
async function addWebContext(body, signal) {
  const messages = body.messages;
  const lastIdx = messages.map((m) => m.role).lastIndexOf("user");
  if (lastIdx < 0 || body.web_search === false) return [];
  const text = textOf(messages[lastIdx]);
  if (/<web_results|<web_page/.test(text)) return []; // the app already searched / read the links
  if (Array.isArray(messages[lastIdx].content) && messages[lastIdx].content.some((p) => p?.type === "image_url")) return []; // about a picture
  const urls = [...new Set(text.match(URL_IN_TEXT) || [])].slice(0, 3);
  if (!urls.length && !wantsSearch(text)) return [];
  const budget = new AbortController();
  const onOuter = () => budget.abort();
  signal.addEventListener("abort", onOuter, { once: true });
  const timer = setTimeout(() => budget.abort(), 12000);
  try {
    let results = [], pages = [];
    if (urls.length) {
      pages = await readPages(urls, budget.signal);
      results = pages.map((p) => ({ title: p.title, url: p.url, snippet: "" }));
    } else {
      ({ results, pages } = await webSearch(text.slice(0, 300), { signal: budget.signal }));
    }
    if (!results.length) return [];
    const byUrl = new Map(pages.map((p) => [p.url, p]));
    const today = new Date().toISOString().slice(0, 10);
    const block = results.map((r, i) => {
      const page = byUrl.get(r.url);
      return `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet || ""}${page ? "\n" + page.text : ""}`.trim();
    }).join("\n\n");
    const note = `Web results (today is ${today}). Use them for up-to-date facts and cite sources as [1], [2] with markdown links to their URLs. If they don't answer the question, say so and answer from what you know.\n\n${block}`;
    const first = messages[0];
    if (first?.role === "system" && typeof first.content === "string") messages[0] = { ...first, content: first.content + "\n\n" + note };
    else messages.unshift({ role: "system", content: note });
    return results.map((r) => ({ title: r.title, url: r.url }));
  } catch { return []; }
  finally { clearTimeout(timer); signal.removeEventListener("abort", onOuter); }
}
