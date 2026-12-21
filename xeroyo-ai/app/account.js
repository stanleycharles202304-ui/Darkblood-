// Xeroyo accounts and live sync.
// One account works on every device (Windows, iPhone, iPad, web). Chats are
// saved on the Xeroyo server and pushed to the person's other devices the
// moment they change (Server-Sent Events). See server/API.md.

const LS = "xeroyo.";
const get = (k, d) => { try { const v = localStorage.getItem(LS + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch {} };
const del = (k) => localStorage.removeItem(LS + k);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (id) => document.getElementById(id);

const ACCT_ICONS = {
"chevron-right": '<path d="m9 18 6-6-6-6" />',
"user": '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />',
"key-round": '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
"arrow-left": '<path d="m12 19-7-7 7-7" /><path d="M19 12H5" />',
"mail": '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width="20" height="16" rx="2" />',
"log-out": '<path d="m16 17 5-5-5-5" /><path d="M21 12H9" /><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />',
"eye-off": '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49" /><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" /><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" /><path d="m2 2 20 20" />',
"eye": '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" />',
};
const ic = (name) => ACCT_ICONS[name]
  ? `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ACCT_ICONS[name]}</svg>`
  : app.icon(name);

const CFG = window.XEROYO_CONFIG || {};
const clientId = get("clientId", null) || (() => {
  const id = "c_" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  set("clientId", id); return id;
})();

// Preferences that follow the account to every device. Device-only things
// (which brain, model downloads, local server addresses, API keys) stay put.
const SHARED_PREFS = ["persona", "readLinks", "imageSize"];

let app = null;              // hooks from app.js
let token = get("token", null);
let user = get("user", null);
let detectedUrl = "";        // set when this page is served by a Xeroyo server
let lastSync = get("lastSync", 0);
let queue = new Set(get("syncQueue", []));     // chat ids waiting to upload
let deletes = get("syncDeletes", {});          // id -> updatedAt waiting to delete
const sentSig = new Map();   // id -> JSON last sent / received
let events = null, live = "off", flushTimer = null, pulling = null, prefsTimer = null;

export function getServerUrl() {
  const s = (get("serverUrl", "") || CFG.serverUrl || detectedUrl || "").trim();
  return s.replace(/\/+$/, "");
}
export const isSignedIn = () => !!(token && user);
export function authHeaders() {
  const h = { "X-Client-Id": clientId };
  if (token) h.Authorization = "Bearer " + token;
  return h;
}
globalThis.xeroyoAccount = { getServerUrl, authHeaders, isSignedIn, getUser: () => user };

// ---------------------------------------------------------------- requests
class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }

async function api(path, { method = "GET", body, timeout = 20000, auth = true } = {}) {
  const base = getServerUrl();
  if (!base) throw new ApiError("Add your Xeroyo server address first (Settings → Account).", 0);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(auth ? authHeaders() : { "X-Client-Id": clientId }) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new ApiError(e.name === "AbortError" ? "The Xeroyo server took too long to answer." : "Can't reach the Xeroyo server. Check your internet connection.", 0);
  } finally { clearTimeout(timer); }
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && auth && token && !path.startsWith("/api/auth/")) signedOutRemotely("Your session ended. Please sign in again.");
    throw new ApiError(data?.error || `The server answered ${res.status}.`, res.status, data);
  }
  return data;
}

async function detectServer() {
  if (getServerUrl() || !/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch(location.origin + "/api/health", { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    if (j?.name === "xeroyo") { detectedUrl = location.origin; renderSlot(); }
  } catch {}
}

// ---------------------------------------------------------------- session
function setSession(t, u) {
  token = t; user = u;
  set("token", t); set("user", u);
  renderSlot(); renderSettingsSection();
}
function clearSession() {
  token = null; user = null;
  del("token"); del("user"); del("lastSync"); del("syncQueue"); del("syncDeletes");
  lastSync = 0; queue = new Set(); deletes = {}; sentSig.clear();
  stopEvents();
  renderSlot(); renderSettingsSection();
}
function signedOutRemotely(msg) {
  if (!token) return;
  clearSession();
  app.replaceChats([]);
  app.toast(msg, 5000);
}

async function afterSignIn(data, msg) {
  const guestChats = app.getChats().filter((c) => c.messages?.length);
  setSession(data.token, data.user);
  closeAuth();
  app.toast(msg);
  // Chats made before signing in on this device join the account.
  for (const c of guestChats) queue.add(c.id);
  saveQueue();
  lastSync = 0;
  await pull();
  flush();
  startEvents();
}

export async function signOut() {
  try { await api("/api/auth/logout", { method: "POST" }); } catch {}
  clearSession();
  app.replaceChats([]);
  app.toast("Signed out. Your chats are safe in your account.");
}

// ---------------------------------------------------------------- sync
const sig = (c) => JSON.stringify(c);
function saveQueue() { set("syncQueue", [...queue]); set("syncDeletes", deletes); }

// app.js calls this after every save.
export function chatsSaved() {
  if (!isSignedIn()) return;
  for (const c of app.getChats()) {
    if (!c.messages?.length) continue;                 // empty "New chat" stays local
    const { updatedAt, ...body } = c;
    const s = sig(body);
    if (sentSig.get(c.id) === s) continue;
    sentSig.set(c.id, s);
    c.updatedAt = Date.now();
    queue.add(c.id);
  }
  saveQueue();
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, app.isBusy() ? 1500 : 250);
}

export function chatDeleted(id) {
  if (!isSignedIn()) return;
  queue.delete(id); sentSig.delete(id);
  deletes[id] = Date.now();
  saveQueue(); flush();
}

export function prefsChanged() {
  if (!isSignedIn()) return;
  clearTimeout(prefsTimer);
  prefsTimer = setTimeout(async () => {
    const prefs = {}; const s = app.getSettings();
    for (const k of SHARED_PREFS) prefs[k] = s[k];
    const updatedAt = Date.now();
    set("prefsAt", updatedAt);
    try { await api("/api/prefs", { method: "PUT", body: { prefs, updatedAt } }); } catch {}
  }, 400);
}

let flushing = false;
async function flush() {
  if (!isSignedIn() || flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const [id, updatedAt] of Object.entries(deletes)) {
      await api(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE", body: { updatedAt } });
      delete deletes[id]; saveQueue();
    }
    for (const id of [...queue]) {
      if (app.isBusy(id)) continue;                    // upload once the reply finishes
      const c = app.getChats().find((x) => x.id === id);
      if (!c) { queue.delete(id); continue; }
      if (!c.updatedAt) c.updatedAt = Date.now();
      try {
        await api(`/api/chats/${encodeURIComponent(id)}`, { method: "PUT", body: { chat: c, updatedAt: c.updatedAt }, timeout: 60000 });
        sentSig.set(id, sig((({ updatedAt, ...b }) => b)(c)));
      } catch (e) {
        if (e.status === 409 && e.data?.chat) applyRemote([{ id, updatedAt: e.data.updatedAt, deleted: false, chat: e.data.chat }]);
        else if (e.status === 413) app.toast("This chat is too big to sync. Delete some pictures from it.");
        else throw e;
      }
      queue.delete(id); saveQueue();
    }
    setLive(events ? "live" : "synced");
  } catch (e) {
    setLive("offline");
  } finally {
    flushing = false;
    if (queue.size || Object.keys(deletes).length) {
      clearTimeout(flushTimer);
      flushTimer = setTimeout(flush, live === "offline" ? 5000 : 1200);
    }
  }
}

function applyRemote(items) {
  if (!items?.length) return;
  let list = app.getChats().slice();
  let changed = false;
  for (const it of items) {
    if (app.isBusy(it.id)) continue;                   // don't yank a chat mid-reply
    const i = list.findIndex((c) => c.id === it.id);
    const local = i >= 0 ? list[i] : null;
    if (it.deleted) {
      if (local && (local.updatedAt || 0) <= it.updatedAt) { list.splice(i, 1); changed = true; queue.delete(it.id); }
      continue;
    }
    if (!it.chat) continue;
    if (local && (local.updatedAt || 0) >= it.updatedAt) continue;   // ours is the same or newer
    const chat = { ...it.chat, updatedAt: it.updatedAt };
    sentSig.set(it.id, sig((({ updatedAt, ...b }) => b)(chat)));
    queue.delete(it.id);
    if (i >= 0) list[i] = chat; else list.push(chat);
    changed = true;
  }
  saveQueue();
  if (changed) app.replaceChats(list);
}

async function pull() {
  if (!isSignedIn()) return;
  if (pulling) return pulling;
  pulling = (async () => {
    try {
      const since = lastSync ? lastSync - 2000 : 0;        // small overlap for clock skew
      const data = await api(`/api/sync?since=${since}`, { timeout: 60000 });
      applyRemote(data.chats);
      if (data.prefs && data.prefs.updatedAt > get("prefsAt", 0)) {
        set("prefsAt", data.prefs.updatedAt);
        app.applyPrefs(Object.fromEntries(Object.entries(data.prefs.prefs || {}).filter(([k]) => SHARED_PREFS.includes(k))));
      }
      lastSync = data.now || Date.now(); set("lastSync", lastSync);
      setLive(events ? "live" : "synced");
    } catch (e) {
      if (e.status !== 401) setLive("offline");
    } finally { pulling = null; }
  })();
  return pulling;
}

function startEvents() {
  stopEvents();
  if (!isSignedIn() || typeof EventSource === "undefined") return;
  const url = `${getServerUrl()}/api/events?token=${encodeURIComponent(token)}&client=${encodeURIComponent(clientId)}`;
  events = new EventSource(url);
  events.addEventListener("hello", () => { setLive("live"); pull(); flush(); });
  events.addEventListener("chat", (e) => { const d = parse(e); if (d && d.from !== clientId) pull(); });
  events.addEventListener("prefs", (e) => { const d = parse(e); if (d && d.from !== clientId) pull(); });
  events.addEventListener("user", (e) => {
    const d = parse(e);
    if (d?.user) { user = d.user; set("user", user); renderSlot(); renderSettingsSection(); }
  });
  events.addEventListener("logout", () => signedOutRemotely("You were signed out on this device."));
  events.onerror = () => { if (events?.readyState !== 1) setLive("offline"); };
}
function stopEvents() { if (events) { events.close(); events = null; } setLive("off"); }
const parse = (e) => { try { return JSON.parse(e.data); } catch { return null; } };

function setLive(state) {
  live = state;
  const dot = document.querySelector("#accountSlot .acct-dot");
  if (dot) { dot.dataset.state = state; dot.title = liveText(); }
  const line = $("acctSyncLine");
  if (line) line.textContent = liveText();
}
const liveText = () => ({ live: "Live · syncing on all your devices", synced: "Synced", offline: "Offline · will sync when you're back online", off: "Not syncing" }[live]);

// ---------------------------------------------------------------- UI: sidebar slot
function initials(name) { return esc((name || "?").slice(0, 1).toUpperCase()); }
function renderSlot() {
  const slot = $("accountSlot");
  if (!slot) return;
  if (isSignedIn()) {
    slot.innerHTML = `<button class="acct-chip" id="acctChip" type="button" aria-label="Your account">
      <span class="acct-avatar">${initials(user.username)}<span class="acct-dot" data-state="${live}"></span></span>
      <span class="acct-meta"><span class="acct-name">${esc(user.username)}</span><span class="acct-mail">${esc(user.email)}</span></span>
      ${ic("chevron-right")}</button>`;
    $("acctChip").onclick = () => openManage();
  } else {
    slot.innerHTML = `<button class="btn btn-ghost btn-block acct-signin" id="acctSignIn" type="button">${ic("user")}Sign in or create account</button>`;
    $("acctSignIn").onclick = () => openAuth("signin");
  }
}

// ---------------------------------------------------------------- UI: dialogs
function field(id, label, type = "text", attrs = "") {
  const pw = type === "password";
  return `<label class="acct-field"><span>${label}</span>
    <span class="acct-input${pw ? " has-eye" : ""}"><input id="${id}" type="${type}" ${attrs}>${pw ? `<button type="button" class="acct-eye" data-eye="${id}" aria-label="Show password">${ic("eye")}</button>` : ""}</span></label>`;
}

function ensureDialogs() {
  if ($("authDialog")) return;
  const d = document.createElement("div");
  d.innerHTML = `
  <dialog class="acct-dialog" id="authDialog" aria-labelledby="authTitle">
    <form method="dialog" class="acct-card" id="authForm" novalidate>
      <button type="button" class="icon-btn acct-close" data-close aria-label="Close">${ic("x")}</button>
      <div class="acct-hero"><img src="icons/xeroyo.svg" alt=""><h2 id="authTitle">Welcome back</h2><p id="authLead">Sign in to get your chats on every device.</p></div>
      <div class="acct-tabs" id="authTabs" role="tablist">
        <button type="button" role="tab" data-view="signin">Sign in</button>
        <button type="button" role="tab" data-view="register">Create account</button>
      </div>
      <div class="acct-server" id="authServer" hidden>
        ${field("authServerUrl", "Xeroyo server address", "url", 'placeholder="https://your-xeroyo-server.com" autocomplete="url" inputmode="url" autocapitalize="off" spellcheck="false"')}
        <p class="acct-hint">Accounts live on your Xeroyo server, so every device sees the same account. Ask the person who runs Xeroyo for this address.</p>
      </div>
      <section data-pane="signin">
        ${field("siLogin", "Username or email", "text", 'autocomplete="username" autocapitalize="off" spellcheck="false" enterkeyhint="next"')}
        ${field("siPass", "Password", "password", 'autocomplete="current-password" enterkeyhint="go"')}
        <button type="submit" class="btn btn-primary btn-block acct-submit" id="siBtn">Sign in</button>
        <button type="button" class="btn acct-forgot btn-block" data-go="forgot">${ic("key-round")}Forgot password?</button>
      </section>
      <section data-pane="register" hidden>
        ${field("reUser", "Username", "text", 'autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" placeholder="3–24 letters, numbers, _ or ."')}
        ${field("reEmail", "Email", "email", 'autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email" placeholder="you@example.com"')}
        <p class="acct-hint">${ic("shield-check")}Your email is required: it's how you get your account back if you forget your password.</p>
        ${field("rePass", "Password", "password", 'autocomplete="new-password" placeholder="At least 8 characters"')}
        ${field("rePass2", "Confirm password", "password", 'autocomplete="new-password"')}
        <button type="submit" class="btn btn-primary btn-block acct-submit" id="reBtn">Create account</button>
      </section>
      <section data-pane="forgot" hidden>
        <div data-step="email">
          ${field("fgEmail", "Your account's email", "email", 'autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email"')}
          <button type="submit" class="btn btn-primary btn-block acct-submit" id="fgSend">Send me a code</button>
        </div>
        <div data-step="code" hidden>
          <p class="acct-sent" id="fgSent"></p>
          <label class="acct-field"><span>8-character code</span>
            <input id="fgCode" class="acct-code" maxlength="8" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" inputmode="text" placeholder="XXXXXXXX"></label>
          <button type="submit" class="btn btn-primary btn-block acct-submit" id="fgVerify">Continue</button>
          <button type="button" class="btn btn-ghost btn-block" id="fgResend">${ic("refresh-cw")}Send a new code</button>
        </div>
        <div data-step="password" hidden>
          ${field("fgPass", "New password", "password", 'autocomplete="new-password" placeholder="At least 8 characters"')}
          ${field("fgPass2", "Confirm new password", "password", 'autocomplete="new-password"')}
          <button type="submit" class="btn btn-primary btn-block acct-submit" id="fgSave">Save password and sign in</button>
        </div>
        <button type="button" class="btn btn-ghost btn-block" data-go="signin">${ic("arrow-left")}Back to sign in</button>
      </section>
      <p class="acct-error" id="authError" role="alert" hidden></p>
    </form>
  </dialog>

  <dialog class="acct-dialog" id="manageDialog" aria-labelledby="manageTitle">
    <div class="acct-card">
      <button type="button" class="icon-btn acct-close" data-close aria-label="Close">${ic("x")}</button>
      <div class="acct-profile">
        <span class="acct-avatar big" id="mgAvatar"></span>
        <div><h2 id="manageTitle"></h2><p id="mgEmail"></p><p class="acct-sync" id="acctSyncLine"></p></div>
      </div>
      <details class="acct-group" open>
        <summary>${ic("user")}Username</summary>
        ${field("mgUser", "New username", "text", 'autocapitalize="off" spellcheck="false" maxlength="24"')}
        ${field("mgUserPass", "Your password", "password", 'autocomplete="current-password"')}
        <button type="button" class="btn btn-primary" id="mgUserSave">Save username</button>
      </details>
      <details class="acct-group">
        <summary>${ic("mail")}Email</summary>
        ${field("mgEmailNew", "New email", "email", 'autocapitalize="off" spellcheck="false" inputmode="email"')}
        ${field("mgEmailPass", "Your password", "password", 'autocomplete="current-password"')}
        <button type="button" class="btn btn-primary" id="mgEmailSave">Save email</button>
        <label class="acct-toggle"><input type="checkbox" id="mgEmailsOn"><span>Send me emails (password reset codes)</span></label>
      </details>
      <details class="acct-group">
        <summary>${ic("key-round")}Password</summary>
        ${field("mgPassOld", "Current password", "password", 'autocomplete="current-password"')}
        ${field("mgPassNew", "New password", "password", 'autocomplete="new-password" placeholder="At least 8 characters"')}
        ${field("mgPassNew2", "Confirm new password", "password", 'autocomplete="new-password"')}
        <button type="button" class="btn btn-primary" id="mgPassSave">Change password</button>
        <p class="acct-hint">Changing your password signs out your other devices.</p>
      </details>
      <details class="acct-group">
        <summary>${ic("globe")}Server</summary>
        ${field("mgServer", "Xeroyo server address", "url", 'autocapitalize="off" spellcheck="false" inputmode="url"')}
        <button type="button" class="btn btn-ghost" id="mgServerSave">Save address</button>
      </details>
      <details class="acct-group acct-group-danger">
        <summary>${ic("trash-2")}Delete account</summary>
        <p class="acct-hint">This deletes your account and all its chats on every device. It can't be undone.</p>
        ${field("mgDelPass", "Type your password to confirm", "password", 'autocomplete="current-password"')}
        <button type="button" class="btn acct-danger" id="mgDelete">${ic("trash-2")}Delete my account</button>
      </details>
      <p class="acct-error" id="manageError" role="alert" hidden></p>
      <div class="acct-actions">
        <button type="button" class="btn btn-ghost" id="mgSignOut">${ic("log-out")}Sign out</button>
      </div>
    </div>
  </dialog>`;
  document.body.append(...d.children);

  for (const dlg of [$("authDialog"), $("manageDialog")]) {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
      const eye = e.target.closest("[data-eye]");
      if (eye) {
        const inp = $(eye.dataset.eye);
        inp.type = inp.type === "password" ? "text" : "password";
        eye.innerHTML = ic(inp.type === "password" ? "eye" : "eye-off");
      }
    });
  }
  $("authTabs").onclick = (e) => { const b = e.target.closest("[data-view]"); if (b) showView(b.dataset.view); };
  $("authDialog").addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) showView(g.dataset.go); });
  $("authForm").addEventListener("submit", (e) => { e.preventDefault(); submitAuth(); });
  $("fgResend").onclick = () => sendCode(true);
  $("fgCode").addEventListener("input", (e) => {
    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (e.target.value !== v) e.target.value = v;
  });
  wireManage();
}

let view = "signin", fgStep = "email", fgEmail = "", fgCode = "";
function showView(v) {
  view = v;
  const d = $("authDialog");
  d.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== v));
  d.querySelectorAll("#authTabs [data-view]").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === v));
  $("authTabs").hidden = v === "forgot";
  $("authTitle").textContent = { signin: "Welcome back", register: "Create your account", forgot: "Forgot password" }[v];
  $("authLead").textContent = {
    signin: "Sign in to get your chats on every device.",
    register: "One account for Xeroyo on your PC, iPhone and iPad.",
    forgot: "We'll email you an 8-character code to reset it.",
  }[v];
  if (v === "forgot") setStep("email");
  authError("");
  setTimeout(() => {
    const first = d.querySelector(`[data-pane="${v}"] input:not([hidden])`);
    if (first && !matchMedia("(pointer: coarse)").matches) first.focus();
  }, 30);
}
function setStep(s) {
  fgStep = s;
  $("authDialog").querySelectorAll("[data-step]").forEach((x) => (x.hidden = x.dataset.step !== s));
}
function authError(msg, ok) {
  const el = $("authError");
  el.textContent = msg || ""; el.hidden = !msg; el.classList.toggle("ok", !!ok);
}
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="acct-spin"></span>${label || "Please wait…"}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

export function openAuth(v = "signin") {
  ensureDialogs();
  const needServer = !getServerUrl();
  $("authServer").hidden = !needServer;
  $("authServerUrl").value = get("serverUrl", "");
  showView(v);
  if (!$("authDialog").open) $("authDialog").showModal();
}
function closeAuth() { $("authDialog")?.close(); }

function saveServerFromForm() {
  if ($("authServer").hidden) return true;
  let u = $("authServerUrl").value.trim();
  if (!u) { authError("Enter your Xeroyo server address."); return false; }
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try { u = new URL(u).origin; } catch { authError("That server address doesn't look right."); return false; }
  set("serverUrl", u);
  return true;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
async function submitAuth() {
  authError("");
  if (!saveServerFromForm()) return;
  try {
    if (view === "signin") {
      const login = $("siLogin").value.trim(), password = $("siPass").value;
      if (!login || !password) return authError("Enter your username or email and your password.");
      busy($("siBtn"), true, "Signing in…");
      try { await afterSignIn(await api("/api/auth/login", { method: "POST", body: { login, password }, auth: false }), "Signed in. Your chats are syncing."); }
      finally { busy($("siBtn"), false); }
    } else if (view === "register") {
      const username = $("reUser").value.trim(), email = $("reEmail").value.trim(), password = $("rePass").value;
      if (!/^[A-Za-z0-9_.]{3,24}$/.test(username)) return authError("Username: 3–24 letters, numbers, _ or .");
      if (!EMAIL_RE.test(email)) return authError("Enter a real email. You need it to get your account back.");
      if (password.length < 8) return authError("Password: at least 8 characters.");
      if (password !== $("rePass2").value) return authError("The two passwords don't match.");
      busy($("reBtn"), true, "Creating account…");
      try { await afterSignIn(await api("/api/auth/register", { method: "POST", body: { username, email, password }, auth: false }), `Welcome to Xeroyo, ${username}!`); }
      finally { busy($("reBtn"), false); }
    } else if (view === "forgot") {
      if (fgStep === "email") await sendCode(false);
      else if (fgStep === "code") await verifyCode();
      else await resetPassword();
    }
  } catch (e) { authError(e.message); }
}

async function sendCode(again) {
  authError("");
  const email = again ? fgEmail : $("fgEmail").value.trim();
  if (!EMAIL_RE.test(email)) return authError("Enter the email on your account.");
  const btn = again ? $("fgResend") : $("fgSend");
  busy(btn, true, "Sending…");
  try {
    const r = await api("/api/auth/forgot", { method: "POST", body: { email }, auth: false });
    fgEmail = email;
    $("fgSent").innerHTML = `${ic("mail")}<span>We sent a code to <b>${esc(r.sentTo || email)}</b>. Check your inbox (and spam, just in case).</span>`;
    $("fgCode").value = "";
    setStep("code");
    if (again) authError("A new code is on its way. The old one no longer works.", true);
    setTimeout(() => $("fgCode").focus(), 30);
  } catch (e) { authError(e.message); }
  finally { busy(btn, false); }
}
async function verifyCode() {
  const code = $("fgCode").value.trim().toUpperCase();
  if (code.length !== 8) return authError("The code has 8 characters.");
  busy($("fgVerify"), true, "Checking…");
  try {
    await api("/api/auth/verify-code", { method: "POST", body: { email: fgEmail, code }, auth: false });
    fgCode = code; setStep("password");
  } finally { busy($("fgVerify"), false); }
}
async function resetPassword() {
  const password = $("fgPass").value;
  if (password.length < 8) return authError("Password: at least 8 characters.");
  if (password !== $("fgPass2").value) return authError("The two passwords don't match.");
  busy($("fgSave"), true, "Saving…");
  try { await afterSignIn(await api("/api/auth/reset", { method: "POST", body: { email: fgEmail, code: fgCode, password }, auth: false }), "Password changed. You're signed in."); }
  finally { busy($("fgSave"), false); }
}

// ---------------------------------------------------------------- manage account
function manageError(msg, ok) {
  const el = $("manageError");
  el.textContent = msg || ""; el.hidden = !msg; el.classList.toggle("ok", !!ok);
}
function fillManage() {
  $("mgAvatar").innerHTML = initials(user.username);
  $("manageTitle").textContent = user.username;
  $("mgEmail").textContent = user.email;
  $("mgUser").value = user.username;
  $("mgEmailNew").value = user.email;
  $("mgEmailsOn").checked = user.emailsOn !== false;
  $("mgServer").value = getServerUrl();
  for (const id of ["mgUserPass", "mgEmailPass", "mgPassOld", "mgPassNew", "mgPassNew2", "mgDelPass"]) $(id).value = "";
  setLive(live);
  manageError("");
}
export function openManage() {
  if (!isSignedIn()) return openAuth("signin");
  ensureDialogs(); fillManage();
  if (!$("manageDialog").open) $("manageDialog").showModal();
}
function wireManage() {
  const run = async (btn, label, fn) => {
    manageError(""); busy(btn, true, label);
    try { await fn(); } catch (e) { manageError(e.message); } finally { busy(btn, false); }
  };
  $("mgUserSave").onclick = () => run($("mgUserSave"), "Saving…", async () => {
    const username = $("mgUser").value.trim();
    if (!/^[A-Za-z0-9_.]{3,24}$/.test(username)) throw new Error("Username: 3–24 letters, numbers, _ or .");
    const r = await api("/api/me", { method: "PATCH", body: { username, currentPassword: $("mgUserPass").value } });
    setSession(token, r.user); fillManage(); manageError("Username saved.", true);
  });
  $("mgEmailSave").onclick = () => run($("mgEmailSave"), "Saving…", async () => {
    const email = $("mgEmailNew").value.trim();
    if (!EMAIL_RE.test(email)) throw new Error("Enter a real email.");
    const r = await api("/api/me", { method: "PATCH", body: { email, currentPassword: $("mgEmailPass").value } });
    setSession(token, r.user); fillManage(); manageError("Email saved.", true);
  });
  $("mgEmailsOn").onchange = async (e) => {
    try { const r = await api("/api/me/emails", { method: "PATCH", body: { on: e.target.checked } }); setSession(token, r.user); }
    catch (err) { e.target.checked = !e.target.checked; manageError(err.message); }
  };
  $("mgPassSave").onclick = () => run($("mgPassSave"), "Saving…", async () => {
    const newPassword = $("mgPassNew").value;
    if (newPassword.length < 8) throw new Error("New password: at least 8 characters.");
    if (newPassword !== $("mgPassNew2").value) throw new Error("The two new passwords don't match.");
    await api("/api/me/password", { method: "POST", body: { currentPassword: $("mgPassOld").value, newPassword } });
    fillManage(); manageError("Password changed. Your other devices were signed out.", true);
  });
  $("mgServerSave").onclick = () => {
    let u = $("mgServer").value.trim();
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    try { u = u ? new URL(u).origin : ""; } catch { return manageError("That server address doesn't look right."); }
    if (u !== getServerUrl()) {
      set("serverUrl", u);
      clearSession(); app.replaceChats([]);
      $("manageDialog").close();
      app.toast("Server changed. Sign in again.");
      openAuth("signin");
    }
  };
  $("mgSignOut").onclick = async () => { $("manageDialog").close(); await signOut(); };
  $("mgDelete").onclick = () => run($("mgDelete"), "Deleting…", async () => {
    const password = $("mgDelPass").value;
    if (!password) throw new Error("Type your password to delete your account.");
    await api("/api/me", { method: "DELETE", body: { password } });
    $("manageDialog").close();
    clearSession(); app.replaceChats([]);
    app.toast("Your account was deleted.");
  });
}

// ---------------------------------------------------------------- settings section
function renderSettingsSection() {
  const form = document.querySelector("#settingsForm") || document.querySelector("#settings form");
  if (!form) return;
  let sec = $("acctSettings");
  if (!sec) {
    sec = document.createElement("section");
    sec.id = "acctSettings"; sec.className = "acct-settings";
    const head = form.querySelector(".modal-head");
    head ? head.after(sec) : form.prepend(sec);
    sec.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acct]");
      if (!b) return;
      e.preventDefault();
      if (b.dataset.acct === "manage") openManage();
      else openAuth(b.dataset.acct);
    });
  }
  sec.innerHTML = isSignedIn()
    ? `<div class="acct-settings-row"><span class="acct-avatar">${initials(user.username)}</span>
         <div class="acct-meta"><b>${esc(user.username)}</b><span>${esc(user.email)}</span></div>
         <button type="button" class="btn btn-ghost" data-acct="manage">${ic("settings")}Manage</button></div>
       <p class="acct-hint">Change your username, email or password, or sign out. Your chats sync live on every device.</p>`
    : `<div class="acct-settings-row"><span class="acct-avatar">${ic("user")}</span>
         <div class="acct-meta"><b>Account</b><span>Sign in to use Xeroyo on all your devices.</span></div></div>
       <div class="acct-settings-btns">
         <button type="button" class="btn btn-primary" data-acct="signin">Sign in</button>
         <button type="button" class="btn btn-ghost" data-acct="register">Create account</button>
         <button type="button" class="btn acct-forgot" data-acct="forgot">${ic("key-round")}Forgot password</button>
       </div>`;
}

// ---------------------------------------------------------------- start
export function initAccount(hooks) {
  app = hooks;
  renderSlot();
  renderSettingsSection();
  detectServer();
  if (isSignedIn()) {
    // Make sure everything already on this device is known before the first pull.
    for (const c of app.getChats()) if (c.messages?.length && c.updatedAt) sentSig.set(c.id, sig((({ updatedAt, ...b }) => b)(c)));
    pull().then(flush);
    startEvents();
    api("/api/me").then((r) => { if (r?.user) { user = r.user; set("user", user); renderSlot(); renderSettingsSection(); } }).catch(() => {});
  }
  addEventListener("online", () => { if (isSignedIn()) { pull(); flush(); if (!events || events.readyState === 2) startEvents(); } });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isSignedIn()) {
      pull(); flush();
      if (!events || events.readyState === 2) startEvents();
    }
  });
}
