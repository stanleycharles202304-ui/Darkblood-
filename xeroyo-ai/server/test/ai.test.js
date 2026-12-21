// Tests for the server brain (server/ai.js) against a fake upstream AI service.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { aiConfigured, handleAiChat, handleAiImage, ThinkStripper } from "../ai.js";

// ---------------------------------------------------------------- fake upstream
// routes[path] = async (req, res, body) => {}
let routes = {};
let seen = [];        // { path, auth, body } for every upstream request
let upstreamClosed = []; // paths whose connection closed before the response finished
const upstream = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  const path = req.url.split("?")[0];
  let body = null; try { body = JSON.parse(raw); } catch { /* GET */ }
  seen.push({ path, url: req.url, auth: req.headers.authorization || "", body });
  res.on("close", () => { if (!res.writableFinished) upstreamClosed.push(path); });
  const handler = Object.entries(routes).find(([p]) => path.startsWith(p))?.[1];
  if (!handler) { res.writeHead(404); res.end(); return; }
  await handler(req, res, body);
});

// ---------------------------------------------------------------- Xeroyo side
const xeroyo = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body = null; try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* bad json */ }
  if (req.url === "/api/ai/chat") return handleAiChat(req, res, { user: null, body });
  if (req.url === "/api/ai/image") return handleAiImage(req, res, { user: null, body });
  res.writeHead(404); res.end();
});

let UP = "", XE = "";
const listen = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${srv.address().port}`)));
before(async () => { UP = await listen(upstream); XE = await listen(xeroyo); });
after(() => { upstream.closeAllConnections?.(); xeroyo.closeAllConnections?.(); upstream.close(); xeroyo.close(); });

const ENV_KEYS = ["AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "AI_VISION_MODEL", "POLLINATIONS_KEY", "POLLINATIONS_TEXT_URL", "POLLINATIONS_MODEL",
  "POLLINATIONS_VISION_MODEL", "POLLINATIONS_LEGACY_TEXT_URL", "POLLINATIONS_IMAGE_URL", "POLLINATIONS_LEGACY_IMAGE_URL", "LLM7_BASE_URL", "LLM7_TOKEN",
  "AI_ANON_FALLBACK", "AI_TIMEOUT_MS", "AI_IMAGE_TIMEOUT_MS", "AI_IMAGE_MODEL", "SEARCH_ALLOW_PRIVATE", "SEARCH_DDG_URL", "SEARCH_WIKI_URL",
  "SEARCH_API_KEY", "SEARCH_PROVIDER", "SEARCH_BRAVE_URL", "SEARCH_TAVILY_URL"];
beforeEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.AI_ANON_FALLBACK = "0"; // no real internet in tests
  routes = {}; seen = []; upstreamClosed = [];
});

const sse = (res, events, { delay = 0 } = {}) => (async () => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const e of events) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    res.write(e === "[DONE]" ? "data: [DONE]\n\n" : "data: " + JSON.stringify(e) + "\n\n");
  }
  res.end();
})();
const delta = (content, extra = {}) => ({ choices: [{ delta: { content, ...extra } }] });

async function chat(body) {
  const r = await fetch(XE + "/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  let answer = "", done = false, error = null;
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const d = line.slice(5).trim();
    if (d === "[DONE]") { done = true; continue; }
    const j = JSON.parse(d);
    if (j.error) error = j.error.message;
    answer += j.choices?.[0]?.delta?.content || "";
  }
  return { status: r.status, type: r.headers.get("content-type") || "", text, answer, done, error };
}
const hello = { messages: [{ role: "system", content: "Be nice." }, { role: "user", content: "Hi" }], temperature: 0.7 };

// ---------------------------------------------------------------- tests
test("aiConfigured follows AI_API_KEY / POLLINATIONS_KEY", () => {
  assert.equal(aiConfigured(), false);
  process.env.AI_API_KEY = "sk-test";
  assert.equal(aiConfigured(), true);
  delete process.env.AI_API_KEY;
  process.env.POLLINATIONS_KEY = "sk_test";
  assert.equal(aiConfigured(), true);
});

test("streams the answer through as OpenAI SSE and hides thinking", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  process.env.AI_MODEL = "chat-model";
  routes["/a/v1/chat/completions"] = (req, res) => sse(res, [
    delta("", { reasoning_content: "secret plan" }),
    delta("<thi"), delta("nk>hidden</th"), delta("ink>\n\nHel"), delta("lo "), delta("world"), "[DONE]",
  ]);
  const r = await chat(hello);
  assert.equal(r.status, 200);
  assert.match(r.type, /text\/event-stream/);
  assert.equal(r.answer, "Hello world");
  assert.ok(r.done);
  assert.doesNotMatch(r.text, /secret plan|hidden/);
  const up = seen[0];
  assert.equal(up.auth, "Bearer sk-one");
  assert.equal(up.body.model, "chat-model");
  assert.equal(up.body.stream, true);
  assert.equal(up.body.temperature, 0.7);
  assert.deepEqual(up.body.messages, hello.messages);
});

test("moves to the next provider right away after a 429", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  process.env.POLLINATIONS_KEY = "sk_poll";
  process.env.POLLINATIONS_TEXT_URL = UP + "/b/v1";
  routes["/a/"] = (req, res) => { res.writeHead(429, { "Retry-After": "15" }); res.end('{"error":"slow down"}'); };
  routes["/b/"] = (req, res) => sse(res, [delta("From B"), "[DONE]"]);
  const t0 = Date.now();
  const r = await chat(hello);
  assert.equal(r.status, 200);
  assert.equal(r.answer, "From B");
  assert.ok(Date.now() - t0 < 3000, "no waiting between providers");
  assert.deepEqual(seen.map((s) => s.path), ["/a/v1/chat/completions", "/b/v1/chat/completions"]);
  assert.equal(seen[1].auth, "Bearer sk_poll");
  assert.equal(seen[1].body.model, undefined, "Pollinations default model when none is set");
});

test("falls back after 5xx, network errors and a slow first byte, and uses anonymous providers last", async () => {
  process.env.AI_ANON_FALLBACK = "1";
  process.env.AI_TIMEOUT_MS = "300";
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = "http://127.0.0.1:1/v1"; // nothing listens there
  process.env.POLLINATIONS_KEY = "sk_poll";
  process.env.POLLINATIONS_TEXT_URL = UP + "/slow/v1";
  process.env.POLLINATIONS_LEGACY_TEXT_URL = UP + "/legacy/openai";
  process.env.LLM7_BASE_URL = UP + "/llm7/v1";
  routes["/slow/"] = () => { /* never answers */ };
  routes["/legacy/"] = (req, res) => { res.writeHead(502); res.end(); };
  routes["/llm7/"] = (req, res) => sse(res, [delta("anon ok"), "[DONE]"]);
  const r = await chat(hello);
  assert.equal(r.answer, "anon ok");
  assert.deepEqual(seen.map((s) => s.path), ["/slow/v1/chat/completions", "/legacy/openai", "/llm7/v1/chat/completions"]);
  assert.equal(seen[1].body.model, "openai");
  assert.equal(seen[1].auth, "");
  assert.equal(seen[2].body.model, "default");
});

test("switches to the vision model when a message has a picture", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  process.env.AI_MODEL = "chat-model";
  process.env.AI_VISION_MODEL = "eyes-model";
  routes["/a/"] = (req, res) => sse(res, [delta("A red car."), "[DONE]"]);
  const msg = { role: "user", content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } }] };
  const r = await chat({ messages: [msg] });
  assert.equal(r.answer, "A red car.");
  assert.equal(seen[0].body.model, "eyes-model");
  assert.deepEqual(seen[0].body.messages[0], msg);
  await chat(hello);
  assert.equal(seen[1].body.model, "chat-model");
});

test("handles services that ignore stream:true and answer with JSON", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  routes["/a/"] = (req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: { content: "<think>x</think>Plain JSON answer" } }] })); };
  const r = await chat(hello);
  assert.equal(r.answer, "Plain JSON answer");
  assert.ok(r.done);
});

test("stops the upstream request when the app disconnects", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  let upstreamGone;
  const closed = new Promise((r) => { upstreamGone = r; });
  routes["/a/"] = (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: " + JSON.stringify(delta("first ")) + "\n\n");
    const t = setInterval(() => res.write("data: " + JSON.stringify(delta("more ")) + "\n\n"), 50);
    res.on("close", () => { clearInterval(t); upstreamGone(); });
  };
  const ctrl = new AbortController();
  const r = await fetch(XE + "/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(hello), signal: ctrl.signal });
  const reader = r.body.getReader();
  const { value } = await reader.read();
  assert.match(new TextDecoder().decode(value), /first/);
  ctrl.abort();
  const result = await Promise.race([closed.then(() => "closed"), new Promise((res) => setTimeout(() => res("still open"), 3000))]);
  assert.equal(result, "closed");
});

test("says clearly when every provider fails, without a cooldown", async () => {
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  routes["/a/"] = (req, res) => { res.writeHead(429); res.end(); };
  const r = await chat(hello);
  assert.equal(r.status, 503);
  const j = JSON.parse(r.text);
  assert.match(j.error, /configured \(HTTP 429\)/);
  assert.doesNotMatch(j.error, /wait/i);
});

test("rejects bad chat requests", async () => {
  process.env.AI_API_KEY = "sk-one";
  assert.equal((await chat({})).status, 400);
  assert.equal((await chat({ messages: [{ role: "robot", content: "x" }] })).status, 400);
  assert.equal(seen.length, 0);
});

test("never logs message contents or keys", async () => {
  process.env.AI_API_KEY = "sk-very-secret";
  process.env.AI_BASE_URL = UP + "/a/v1";
  routes["/a/"] = (req, res) => { res.writeHead(500); res.end(); };
  const logs = [];
  const orig = { warn: console.warn, log: console.log, error: console.error };
  console.warn = console.log = console.error = (...a) => logs.push(a.join(" "));
  try { await chat({ messages: [{ role: "user", content: "my private diary" }] }); }
  finally { Object.assign(console, orig); }
  const all = logs.join("\n");
  assert.doesNotMatch(all, /private diary|sk-very-secret/);
});

test("ThinkStripper handles tags split anywhere", () => {
  const s = new ThinkStripper();
  const text = "<think>abc</think>\nAnswer <b>bold</b> < 3";
  let out = "";
  for (const ch of text) out += s.push(ch);
  out += s.flush();
  assert.equal(out, "Answer <b>bold</b> < 3");
});

// ---------------------------------------------------------------- pictures
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);

test("makes a picture with the key and safe defaults", async () => {
  process.env.POLLINATIONS_KEY = "sk_poll";
  process.env.POLLINATIONS_IMAGE_URL = UP + "/img";
  routes["/img/"] = (req, res) => { res.writeHead(200, { "Content-Type": "image/jpeg" }); res.end(JPEG); };
  const r = await fetch(XE + "/api/ai/image", { method: "POST", body: JSON.stringify({ prompt: "a red car", width: 768, height: 1344, seed: 42 }) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), JPEG);
  const u = new URL(UP + seen[0].url);
  assert.equal(decodeURIComponent(u.pathname), "/img/a red car");
  assert.equal(seen[0].auth, "Bearer sk_poll");
  for (const [k, v] of Object.entries({ model: "flux", width: "768", height: "1344", seed: "42", nologo: "true", private: "true", safe: "true" })) assert.equal(u.searchParams.get(k), v, k);
});

test("picture falls back to anonymous Pollinations after a 402, and errors clearly when all fail", async () => {
  process.env.AI_ANON_FALLBACK = "1";
  process.env.POLLINATIONS_KEY = "sk_poll";
  process.env.POLLINATIONS_IMAGE_URL = UP + "/img";
  process.env.POLLINATIONS_LEGACY_IMAGE_URL = UP + "/legacy/prompt";
  routes["/img/"] = (req, res) => { res.writeHead(402, { "Content-Type": "application/json" }); res.end("{}"); };
  routes["/legacy/"] = (req, res) => { res.writeHead(200, { "Content-Type": "image/png" }); res.end(JPEG); };
  let r = await fetch(XE + "/api/ai/image", { method: "POST", body: JSON.stringify({ prompt: "cat" }) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  assert.equal(seen[1].auth, "");
  assert.equal(new URL(UP + seen[1].url).searchParams.get("width"), "1024");

  routes["/legacy/"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<html>busy</html>"); };
  r = await fetch(XE + "/api/ai/image", { method: "POST", body: JSON.stringify({ prompt: "cat" }) });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /not a picture/);
});

test("validates picture requests", async () => {
  process.env.POLLINATIONS_KEY = "sk_poll";
  const bad = [{}, { prompt: "" }, { prompt: "x".repeat(2001) }, { prompt: "x", width: 100 }, { prompt: "x", height: 2048 }, { prompt: "x", width: 512.5 }];
  for (const b of bad) {
    const r = await fetch(XE + "/api/ai/image", { method: "POST", body: JSON.stringify(b) });
    assert.equal(r.status, 400, JSON.stringify(b).slice(0, 40));
    assert.ok((await r.json()).error);
  }
  assert.equal(seen.length, 0);
});

// ---------------------------------------------------------------- web search
import { handleSearch, wantsSearch, isPrivateIp, fetchPublicPage, htmlToText, parseDuckDuckGo } from "../ai.js";

const searchServer = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  handleSearch(req, res, { user: null, query: u.searchParams.get("q") });
});
let SE = "";
before(async () => { SE = await listen(searchServer); });
after(() => { searchServer.closeAllConnections?.(); searchServer.close(); });

const ddgPage = (items) => "<html><body>" + items.map((it) =>
  `<div class="result results_links"><h2><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(it.url)}&amp;rut=abc">${it.title}</a></h2>` +
  `<a class="result__snippet" href="#">${it.snippet}</a></div>`).join("") + "</body></html>";
const articleHtml = (title, words) => `<html><head><title>${title}</title><script>var secret=1</script><style>p{}</style></head><body><nav>Menu Home About</nav><main><h1>${title}</h1><p>${words}</p><p>${"More real text. ".repeat(60)}</p></main><footer>Footer junk</footer></body></html>`;

function searchEnv() {
  process.env.SEARCH_ALLOW_PRIVATE = "1"; // the fake pages live on 127.0.0.1
  process.env.SEARCH_DDG_URL = UP + "/ddg/html/";
  process.env.SEARCH_WIKI_URL = UP + "/wiki/w/api.php";
}

test("wantsSearch picks fresh/factual questions and skips code, designs and pictures", () => {
  for (const t of ["Who won the Super Bowl in 2026?", "latest iPhone price", "what's the weather in Paris today", "Who is the CEO of OpenAI?", "search for cheap flights to Tokyo", "news about SpaceX"]) assert.equal(wantsSearch(t), true, t);
  for (const t of ["hi", "thanks!", "Write a Python script that renames photos", "Design a landing page for a coffee shop", "Draw a red car", "What is a closure in JavaScript?", "2+2", "Explain how black holes work like I'm 12", "write a poem about rain"]) assert.equal(wantsSearch(t), false, t);
});

test("isPrivateIp blocks private, loopback and link-local addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.10", "172.16.5.4", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "not-an-ip"]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("page fetching refuses private addresses and non-http schemes", async () => {
  routes["/page"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<p>x</p>"); };
  await assert.rejects(fetchPublicPage(UP + "/page"), /blocked|port/);
  await assert.rejects(fetchPublicPage("http://127.0.0.1/page"), /blocked/);
  await assert.rejects(fetchPublicPage("http://[::1]/page"), /blocked/);
  await assert.rejects(fetchPublicPage("http://localhost/x"), /blocked/);
  await assert.rejects(fetchPublicPage("file:///etc/passwd"), /bad address/);
  await assert.rejects(fetchPublicPage("http://169.254.169.254/latest/meta-data"), /blocked/);
  assert.equal(seen.length, 0);
  process.env.SEARCH_ALLOW_PRIVATE = "1";
  const ok = await fetchPublicPage(UP + "/page");
  assert.match(ok.body, /<p>x<\/p>/);
});

test("htmlToText keeps the main text and drops scripts, menus and footers", () => {
  const { title, text } = htmlToText(articleHtml("Big News", "The answer is 42 &amp; more."));
  assert.equal(title, "Big News");
  assert.match(text, /The answer is 42 & more\./);
  assert.doesNotMatch(text, /secret|Menu Home|Footer junk/);
  assert.ok(text.length <= 3000);
});

test("parseDuckDuckGo reads result links and skips ads", () => {
  const html = ddgPage([{ url: "https://example.com/a", title: "A &amp; B", snippet: "Snip <b>one</b>" }]) +
    `<a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x.com&u3=1">Ad</a>`;
  assert.deepEqual(parseDuckDuckGo(html), [{ title: "A & B", url: "https://example.com/a", snippet: "Snip one" }]);
});

test("/api/search returns results and readable pages (DuckDuckGo)", async () => {
  searchEnv();
  routes["/ddg/"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(ddgPage([
    { url: UP + "/p1", title: "Page One", snippet: "first" }, { url: UP + "/p2", title: "Page Two", snippet: "second" }, { url: UP + "/p3", title: "Page Three", snippet: "third" }, { url: UP + "/p4", title: "Page Four", snippet: "fourth" },
  ])); };
  routes["/p"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(articleHtml("Title " + req.url, "Facts from " + req.url)); };
  const r = await fetch(SE + "/api/search?q=" + encodeURIComponent("latest news"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.results.length, 4);
  assert.deepEqual(j.results[0], { title: "Page One", url: UP + "/p1", snippet: "first" });
  assert.equal(j.pages.length, 3, "reads the top 3 pages");
  assert.match(j.pages[0].text, /Facts from \/p1/);
  assert.equal(new URL(UP + seen[0].url).searchParams.get("q"), "latest news");
});

test("/api/search falls back to Wikipedia when DuckDuckGo fails, and validates the query", async () => {
  searchEnv();
  routes["/ddg/"] = (req, res) => { res.writeHead(403); res.end(); };
  routes["/wiki/"] = (req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ query: { search: [{ title: "Black hole", snippet: 'A <span class="searchmatch">black hole</span> is…' }] } })); };
  const j = await (await fetch(SE + "/api/search?q=black+hole")).json();
  assert.deepEqual(j.results, [{ title: "Black hole", url: UP + "/wiki/wiki/Black_hole", snippet: "A black hole is…" }]);
  assert.equal((await fetch(SE + "/api/search?q=")).status, 400);
  assert.equal((await fetch(SE + "/api/search?q=" + "x".repeat(401))).status, 400);
});

test("chat searches automatically for fresh questions and tells the app the sources", async () => {
  searchEnv();
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  routes["/ddg/"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(ddgPage([{ url: UP + "/p1", title: "Score page", snippet: "Team A won 3-1" }])); };
  routes["/p"] = (req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(articleHtml("Match report", "Team A beat Team B 3-1 on Sunday.")); };
  routes["/a/"] = (req, res) => sse(res, [delta("Team A won [1]."), "[DONE]"]);
  const r = await chat({ messages: [{ role: "system", content: "Be nice." }, { role: "user", content: "Who won the match yesterday?" }] });
  assert.equal(r.answer, "Team A won [1].");
  const sourcesLine = r.text.split("\n").find((l) => l.includes("xeroyo.sources"));
  assert.ok(sourcesLine, "sources event sent");
  assert.deepEqual(JSON.parse(sourcesLine.slice(5)).sources, [{ title: "Score page", url: UP + "/p1" }]);
  const up = seen.find((s) => s.path === "/a/v1/chat/completions");
  assert.equal(up.body.messages.length, 2);
  assert.match(up.body.messages[0].content, /^Be nice\.\n\nWeb results/);
  assert.match(up.body.messages[0].content, /\[1\] Score page\n.*\/p1\nTeam A won 3-1\n[\s\S]*Team B 3-1 on Sunday/);
});

test("chat does not search for code questions or when the app already added web results", async () => {
  searchEnv();
  process.env.AI_API_KEY = "sk-one";
  process.env.AI_BASE_URL = UP + "/a/v1";
  routes["/a/"] = (req, res) => sse(res, [delta("ok"), "[DONE]"]);
  await chat({ messages: [{ role: "user", content: "Write a JavaScript function that sorts numbers" }] });
  await chat({ messages: [{ role: "user", content: "What is the latest news?\n\n<web_results>[1] x</web_results>" }] });
  assert.deepEqual(seen.map((s) => s.path), ["/a/v1/chat/completions", "/a/v1/chat/completions"]);
  assert.doesNotMatch(r2s(seen[0].body), /Web results/);
});
const r2s = (b) => JSON.stringify(b);

test("page fetching checks the address after DNS lookup (no DNS-rebinding to private IPs)", async () => {
  const dns = (await import("node:dns")).default;
  const orig = dns.lookup;
  dns.lookup = (host, opts, cb) => (host === "evil.example" ? cb(null, [{ address: "10.0.0.5", family: 4 }]) : orig(host, opts, cb));
  try { await assert.rejects(fetchPublicPage("http://evil.example/"), /blocked/); }
  finally { dns.lookup = orig; }
});
