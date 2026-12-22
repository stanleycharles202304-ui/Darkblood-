// The Xeroyo server: accounts, sessions, password reset by email, chat sync,
// live events, unsubscribe page, AI routes and the web app — on plain node:http.
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { openDb, isUniqueError } from "./db.js";
import { EventHub } from "./events.js";
import { createStatic } from "./static.js";
import { unsubscribePage, pageHeaders } from "./pages.js";
import { readConfig, ensureSecret, readVersion, SERVER_DIR } from "./config.js";
import {
  MB, HttpError, CORS_HEADERS, sendJson, sendError, readJson, readForm,
  bearerToken, clientId as getClientId, clientIp, RateLimiter,
} from "./http.js";
import {
  hashPassword, verifyPassword, burnPasswordCheck, sha256, newToken, newId,
  newResetCode, normalizeCode, hashCode, safeEqualHex, unsubscribeToken,
  checkUnsubscribeToken, maskEmail, CODE_ALPHABET,
} from "./security.js";

// ---- rules (see API.md) ----
const USERNAME_RE = /^[A-Za-z0-9_.]{3,24}$/;
const EMAIL_RE = /^[^\s@<>(),;:"\[\]\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;
const CHAT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{8}$`);
const CODE_TTL_MS = 15 * 60_000;
const CODE_MAX_TRIES = 5;
const CODES_PER_HOUR = 6;
const LOCK_WINDOW_MS = 15 * 60_000;
const LOCK_FAILURES = 10;
const CHAT_LIMIT = 12 * MB;
const JSON_LIMIT = 1 * MB;
const SESSION_IDLE_MAX_MS = 365 * 24 * 3600_000; // sessions unused for a year are dropped
const LAST_SEEN_EVERY_MS = 5 * 60_000;

const MSG = {
  username: "Username must be 3–24 characters: letters, numbers, _ and . only.",
  email: "Please enter a valid email address. You need it to get your account back if you forget your password.",
  password: "Password must be 8–200 characters.",
  usernameTaken: "That username is taken.",
  emailTaken: "That email already has an account.",
  badLogin: "Wrong username/email or password.",
  noAccount: "Sorry, no account has that email on it.",
  badCode: "That code is wrong or expired.",
  wrongPassword: "Wrong password.",
  signIn: "Please sign in again.",
};

const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  emailsOn: !!Number(u.emails_on),
  createdAt: Number(u.created_at),
});

function isPassword(p) { return typeof p === "string" && p.length >= 8 && p.length <= 200; }
function cleanEmail(e) { return typeof e === "string" ? e.trim().toLowerCase() : ""; }
function isEmail(e) { return e.length <= 254 && EMAIL_RE.test(e); }
function cleanUsername(u) { return typeof u === "string" ? u.trim() : ""; }

/** Loads an optional sibling module (email/ai) written by someone else; null when the file is absent. */
async function optionalModule(rel) {
  const file = path.join(SERVER_DIR, rel);
  if (!fs.existsSync(file)) return null;
  return import(pathToFileURL(file).href);
}

/**
 * Creates (but does not start) the server.
 * options: { env, email, ai } — email/ai let tests swap in fakes.
 */
export async function createXeroyoServer(options = {}) {
  const cfg = readConfig(options.env || process.env);
  const version = readVersion();
  const secret = ensureSecret(cfg.dataDir, cfg.secret);
  const db = await openDb({ dataDir: cfg.dataDir, databaseUrl: cfg.databaseUrl });
  const hub = new EventHub({ pingMs: options.pingMs || 20_000 });
  const statics = cfg.serveApp ? createStatic(cfg.appDir) : null;
  if (cfg.serveApp && !statics.available) console.warn(`[app] no web app found at ${cfg.appDir}; serving the API only`);

  const email = options.email || (await optionalModule("email/index.js"));
  const ai = options.ai || (await optionalModule("ai.js"));
  const emailConfigured = () => { try { return !!email?.emailConfigured?.(); } catch { return false; } };
  const aiConfigured = () => { try { return !!ai?.aiConfigured?.(); } catch { return false; } };

  const authLimiter = new RateLimiter(cfg.authRatePerMin, 60_000);
  const lastSeenWritten = new Map(); // tokenHash -> ms
  let lastServerAt = 0;
  const serverNow = () => (lastServerAt = Math.max(Date.now(), lastServerAt + 1));
  // Sync hands back a slightly earlier `now` so a write that lands during the
  // read is never missed (repeats are harmless: last write wins on the client).
  const syncOverlapMs = db.kind === "postgres" ? 2000 : 5;

  // ---------- helpers ----------
  async function findUserByEmail(addr) { return db.get("SELECT * FROM users WHERE email = ?", [addr]); }
  async function findUserById(id) { return db.get("SELECT * FROM users WHERE id = ?", [id]); }

  async function createSession(userId, req, url) {
    const token = newToken();
    const now = Date.now();
    const client = JSON.stringify({
      ua: String(req.headers["user-agent"] || "").slice(0, 200),
      clientId: getClientId(req, url),
    });
    await db.run(
      "INSERT INTO sessions (token_hash, user_id, created_at, last_seen, client) VALUES (?, ?, ?, ?, ?)",
      [sha256(token), userId, now, now, client],
    );
    return token;
  }

  /** -> { user, tokenHash } or throws 401 */
  async function requireUser(req, url) {
    const auth = await optionalUser(req, url);
    if (!auth) throw new HttpError(401, MSG.signIn);
    return auth;
  }

  async function optionalUser(req, url) {
    const token = bearerToken(req, url);
    if (!token || token.length > 200) return null;
    const tokenHash = sha256(token);
    const row = await db.get(
      `SELECT u.*, s.last_seen AS s_last_seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
      [tokenHash],
    );
    if (!row) return null;
    const now = Date.now();
    const seen = Math.max(Number(row.s_last_seen), lastSeenWritten.get(tokenHash) || 0);
    if (now - seen > LAST_SEEN_EVERY_MS) {
      lastSeenWritten.set(tokenHash, now);
      db.run("UPDATE sessions SET last_seen = ? WHERE token_hash = ?", [now, tokenHash])
        .catch((e) => console.error(`[db] last_seen: ${e.message}`));
    }
    return { user: row, tokenHash };
  }

  async function revokeSessions(userId, keepTokenHash = null) {
    if (keepTokenHash) await db.run("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [userId, keepTokenHash]);
    else await db.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
    hub.signOut(userId, { keepTokenHash });
  }

  function limitAuth(req) {
    const wait = authLimiter.hit(clientIp(req, cfg.trustProxy));
    if (wait) throw new HttpError(429, `Too many tries from this network. Try again in ${wait} seconds.`, { headers: { "Retry-After": String(wait) } });
  }

  function baseUrl(req) {
    if (cfg.publicUrl) return cfg.publicUrl;
    const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim()
      || (req.socket.encrypted ? "https" : "http");
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || `localhost:${cfg.port}`).split(",")[0].trim();
    return `${proto}://${host}`;
  }

  const unsubscribeUrlFor = (req, userId) =>
    `${baseUrl(req)}/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(secret, userId)}`;

  async function checkCode(addr, code) {
    const user = await findUserByEmail(addr);
    if (!user) return null;
    const row = await db.get("SELECT * FROM reset_codes WHERE user_id = ?", [user.id]);
    if (!row || row.email !== addr) return null;
    if (Number(row.expires_at) < Date.now() || Number(row.tries) >= CODE_MAX_TRIES) {
      await db.run("DELETE FROM reset_codes WHERE user_id = ?", [user.id]);
      return null;
    }
    const norm = normalizeCode(code);
    if (CODE_RE.test(norm) && safeEqualHex(hashCode(user.id, norm), row.code_hash)) return user;
    const tries = Number(row.tries) + 1;
    if (tries >= CODE_MAX_TRIES) await db.run("DELETE FROM reset_codes WHERE user_id = ?", [user.id]);
    else await db.run("UPDATE reset_codes SET tries = ? WHERE user_id = ?", [tries, user.id]);
    return null;
  }

  async function ensureFree({ username, email: addr }, selfId = null) {
    if (username) {
      const u = await db.get("SELECT id FROM users WHERE username_lc = ?", [username.toLowerCase()]);
      if (u && u.id !== selfId) throw new HttpError(409, MSG.usernameTaken);
    }
    if (addr) {
      const u = await db.get("SELECT id FROM users WHERE email = ?", [addr]);
      if (u && u.id !== selfId) throw new HttpError(409, MSG.emailTaken);
    }
  }

  async function uniqueConflict(err, fields, selfId) {
    if (!isUniqueError(err)) throw err;
    await ensureFree(fields, selfId);
    throw new HttpError(409, MSG.usernameTaken);
  }

  // ---------- route handlers ----------
  const routes = {
    "GET /api/health": async () => ({
      ok: true, name: "xeroyo", version, email: emailConfigured(), ai: aiConfigured(),
    }),

    "POST /api/auth/register": async ({ req, url }) => {
      limitAuth(req);
      const body = await readJson(req, JSON_LIMIT);
      const username = cleanUsername(body.username);
      const addr = cleanEmail(body.email);
      if (!USERNAME_RE.test(username)) throw new HttpError(400, MSG.username);
      if (!isEmail(addr)) throw new HttpError(400, MSG.email);
      if (!isPassword(body.password)) throw new HttpError(400, MSG.password);
      await ensureFree({ username, email: addr });
      const now = Date.now();
      const user = {
        id: newId("u_"), username, username_lc: username.toLowerCase(), email: addr,
        pass_hash: await hashPassword(body.password), emails_on: 1, created_at: now, updated_at: now,
      };
      try {
        await db.run(
          `INSERT INTO users (id, username, username_lc, email, pass_hash, emails_on, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [user.id, user.username, user.username_lc, user.email, user.pass_hash, 1, now, now],
        );
      } catch (err) { await uniqueConflict(err, { username, email: addr }); }
      const token = await createSession(user.id, req, url);
      return [201, { token, user: publicUser(user) }];
    },

    "POST /api/auth/login": async ({ req, url }) => {
      limitAuth(req);
      const body = await readJson(req, JSON_LIMIT);
      const login = typeof body.login === "string" ? body.login.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!login || !password || password.length > 200 || login.length > 254) throw new HttpError(401, MSG.badLogin);
      const user = login.includes("@")
        ? await findUserByEmail(login.toLowerCase())
        : await db.get("SELECT * FROM users WHERE username_lc = ?", [login.toLowerCase()]);
      if (!user) { await burnPasswordCheck(password); throw new HttpError(401, MSG.badLogin); }

      const now = Date.now();
      const fails = await db.all(
        "SELECT at FROM login_failures WHERE user_id = ? AND at > ? ORDER BY at ASC",
        [user.id, now - LOCK_WINDOW_MS],
      );
      if (fails.length >= LOCK_FAILURES) {
        const until = Number(fails[fails.length - LOCK_FAILURES].at) + LOCK_WINDOW_MS;
        const mins = Math.max(1, Math.ceil((until - now) / 60_000));
        throw new HttpError(429,
          `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? "" : "s"} — or use Forgot password.`,
          { headers: { "Retry-After": String(Math.ceil((until - now) / 1000)) } });
      }
      if (!(await verifyPassword(password, user.pass_hash))) {
        await db.run("INSERT INTO login_failures (id, user_id, at) VALUES (?, ?, ?)", [newId("f_"), user.id, now]);
        throw new HttpError(401, MSG.badLogin);
      }
      await db.run("DELETE FROM login_failures WHERE user_id = ?", [user.id]);
      const token = await createSession(user.id, req, url);
      return { token, user: publicUser(user) };
    },

    "POST /api/auth/logout": async ({ req, url }) => {
      const auth = await optionalUser(req, url);
      if (auth) {
        await db.run("DELETE FROM sessions WHERE token_hash = ?", [auth.tokenHash]);
        hub.signOut(auth.user.id, { onlyTokenHash: auth.tokenHash });
      }
      return { ok: true };
    },

    "POST /api/auth/forgot": async ({ req }) => {
      limitAuth(req);
      const body = await readJson(req, JSON_LIMIT);
      const addr = cleanEmail(body.email);
      if (!isEmail(addr)) throw new HttpError(400, "Please enter a valid email address.");
      const user = await findUserByEmail(addr);
      if (!user) throw new HttpError(404, MSG.noAccount);
      if (!Number(user.emails_on)) {
        throw new HttpError(403, "This email turned off Xeroyo emails, so we can't send a code. Use the \"Turn emails back on\" link from an older Xeroyo email, then try again.");
      }
      if (!emailConfigured() || !email?.sendResetCode) {
        throw new HttpError(503, "Password reset emails aren't set up on this server yet. Ask the app owner to add the email settings.");
      }
      const now = Date.now();
      const sent = await db.all(
        "SELECT sent_at FROM email_sends WHERE email = ? AND kind = 'reset' AND sent_at > ? ORDER BY sent_at ASC",
        [addr, now - 3600_000],
      );
      if (sent.length >= CODES_PER_HOUR) {
        const wait = Number(sent[sent.length - CODES_PER_HOUR].sent_at) + 3600_000 - now;
        const mins = Math.max(1, Math.ceil(wait / 60_000));
        throw new HttpError(429, `That's ${CODES_PER_HOUR} codes in an hour for this email. Use the newest code, or try again in ${mins} minute${mins === 1 ? "" : "s"}.`,
          { headers: { "Retry-After": String(Math.ceil(wait / 1000)) } });
      }
      const code = newResetCode();
      // A new code replaces the old one.
      await db.run(
        `INSERT INTO reset_codes (user_id, email, code_hash, expires_at, tries, created_at) VALUES (?, ?, ?, ?, 0, ?)
         ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, code_hash = excluded.code_hash,
           expires_at = excluded.expires_at, tries = 0, created_at = excluded.created_at`,
        [user.id, addr, hashCode(user.id, code), now + CODE_TTL_MS, now],
      );
      const link = unsubscribeUrlFor(req, user.id);
      try {
        await email.sendResetCode({ to: addr, username: user.username, code, unsubscribeUrl: link, oneClickUrl: link });
      } catch (err) {
        await db.run("DELETE FROM reset_codes WHERE user_id = ? AND created_at = ?", [user.id, now]);
        console.error(`[email] reset code not sent (${err?.code || "error"}): ${String(err?.message || err).slice(0, 200)}`);
        if (err?.code === "NOT_CONFIGURED") throw new HttpError(503, "Password reset emails aren't set up on this server yet. Ask the app owner to add the email settings.");
        throw new HttpError(502, "We couldn't send the email right now. Please try again in a moment.");
      }
      await db.run("INSERT INTO email_sends (id, email, kind, sent_at) VALUES (?, ?, 'reset', ?)", [newId("e_"), addr, now]);
      return { ok: true, sentTo: maskEmail(addr) };
    },

    "POST /api/auth/verify-code": async ({ req }) => {
      limitAuth(req);
      const body = await readJson(req, JSON_LIMIT);
      const user = await checkCode(cleanEmail(body.email), body.code);
      if (!user) throw new HttpError(400, MSG.badCode);
      return { ok: true };
    },

    "POST /api/auth/reset": async ({ req, url }) => {
      limitAuth(req);
      const body = await readJson(req, JSON_LIMIT);
      if (!isPassword(body.password)) throw new HttpError(400, MSG.password);
      const user = await checkCode(cleanEmail(body.email), body.code);
      if (!user) throw new HttpError(400, MSG.badCode);
      const passHash = await hashPassword(body.password);
      await db.run("UPDATE users SET pass_hash = ?, updated_at = ? WHERE id = ?", [passHash, Date.now(), user.id]);
      await db.run("DELETE FROM reset_codes WHERE user_id = ?", [user.id]);
      await db.run("DELETE FROM login_failures WHERE user_id = ?", [user.id]);
      await revokeSessions(user.id);
      const token = await createSession(user.id, req, url);
      return { token, user: publicUser(user) };
    },

    "GET /api/me": async ({ req, url }) => {
      const { user } = await requireUser(req, url);
      return { user: publicUser(user) };
    },

    "PATCH /api/me": async ({ req, url, from }) => {
      const { user } = await requireUser(req, url);
      const body = await readJson(req, JSON_LIMIT);
      const wantsName = body.username !== undefined && body.username !== null && body.username !== "";
      const wantsEmail = body.email !== undefined && body.email !== null && body.email !== "";
      if (!wantsName && !wantsEmail) throw new HttpError(400, "Nothing to change.");
      const username = wantsName ? cleanUsername(body.username) : user.username;
      const addr = wantsEmail ? cleanEmail(body.email) : user.email;
      if (wantsName && !USERNAME_RE.test(username)) throw new HttpError(400, MSG.username);
      if (wantsEmail && !isEmail(addr)) throw new HttpError(400, MSG.email);
      if (typeof body.currentPassword !== "string" || !body.currentPassword) {
        throw new HttpError(400, "Type your current password to make this change.");
      }
      if (!(await verifyPassword(body.currentPassword, user.pass_hash))) throw new HttpError(401, MSG.wrongPassword);
      await ensureFree({ username: wantsName ? username : null, email: wantsEmail ? addr : null }, user.id);
      try {
        await db.run("UPDATE users SET username = ?, username_lc = ?, email = ?, updated_at = ? WHERE id = ?",
          [username, username.toLowerCase(), addr, Date.now(), user.id]);
      } catch (err) { await uniqueConflict(err, { username, email: addr }, user.id); }
      if (addr !== user.email) await db.run("DELETE FROM reset_codes WHERE user_id = ?", [user.id]);
      const fresh = publicUser(await findUserById(user.id));
      hub.broadcast(user.id, "user", { user: fresh }, from);
      return { user: fresh };
    },

    "POST /api/me/password": async ({ req, url }) => {
      const { user, tokenHash } = await requireUser(req, url);
      const body = await readJson(req, JSON_LIMIT);
      if (!isPassword(body.newPassword)) throw new HttpError(400, MSG.password);
      if (typeof body.currentPassword !== "string" || !(await verifyPassword(body.currentPassword, user.pass_hash))) {
        throw new HttpError(401, "Your current password is wrong.");
      }
      await db.run("UPDATE users SET pass_hash = ?, updated_at = ? WHERE id = ?", [await hashPassword(body.newPassword), Date.now(), user.id]);
      await db.run("DELETE FROM login_failures WHERE user_id = ?", [user.id]);
      await revokeSessions(user.id, tokenHash);
      return { ok: true };
    },

    "PATCH /api/me/emails": async ({ req, url, from }) => {
      const { user } = await requireUser(req, url);
      const body = await readJson(req, JSON_LIMIT);
      if (typeof body.on !== "boolean") throw new HttpError(400, "Send { on: true } or { on: false }.");
      await db.run("UPDATE users SET emails_on = ?, updated_at = ? WHERE id = ?", [body.on ? 1 : 0, Date.now(), user.id]);
      const fresh = publicUser(await findUserById(user.id));
      hub.broadcast(user.id, "user", { user: fresh }, from);
      return { user: fresh };
    },

    "DELETE /api/me": async ({ req, url }) => {
      const { user } = await requireUser(req, url);
      const body = await readJson(req, JSON_LIMIT);
      if (typeof body.password !== "string" || !(await verifyPassword(body.password, user.pass_hash))) {
        throw new HttpError(401, MSG.wrongPassword);
      }
      // Child rows go with ON DELETE CASCADE; delete them explicitly too in case FKs are off.
      for (const t of ["chats", "prefs", "reset_codes", "login_failures", "sessions"]) {
        await db.run(`DELETE FROM ${t} WHERE user_id = ?`, [user.id]);
      }
      await db.run("DELETE FROM users WHERE id = ?", [user.id]);
      hub.signOut(user.id);
      return { ok: true };
    },

    // ---------- sync ----------
    "GET /api/sync": async ({ req, url, res }) => {
      const { user } = await requireUser(req, url);
      const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
      const now = Date.now() - syncOverlapMs;
      const rows = await db.all(
        "SELECT id, updated_at, deleted, data FROM chats WHERE user_id = ? AND server_at > ? ORDER BY server_at ASC",
        [user.id, since],
      );
      const prefs = await db.get("SELECT data, updated_at FROM prefs WHERE user_id = ? AND server_at > ?", [user.id, since]);
      // Chats are stored as JSON text already; splice them in without re-parsing big pictures.
      const parts = rows.map((r) => {
        const deleted = !!Number(r.deleted);
        return `{"id":${JSON.stringify(r.id)},"updatedAt":${Number(r.updated_at)},"deleted":${deleted},"chat":${deleted || !r.data ? "null" : r.data}}`;
      });
      const prefsPart = prefs ? `{"prefs":${prefs.data},"updatedAt":${Number(prefs.updated_at)}}` : "null";
      sendJson(res, 200, `{"now":${Math.max(0, now)},"chats":[${parts.join(",")}],"prefs":${prefsPart}}`);
    },

    "PUT /api/prefs": async ({ req, url, from }) => {
      const { user } = await requireUser(req, url);
      const body = await readJson(req, JSON_LIMIT);
      if (!body.prefs || typeof body.prefs !== "object" || Array.isArray(body.prefs)) throw new HttpError(400, "prefs must be an object.");
      const updatedAt = Number(body.updatedAt);
      if (!Number.isFinite(updatedAt) || updatedAt <= 0) throw new HttpError(400, "updatedAt must be a time in milliseconds.");
      const r = await db.run(
        `INSERT INTO prefs (user_id, data, updated_at, server_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, server_at = excluded.server_at
         WHERE prefs.updated_at <= excluded.updated_at`,
        [user.id, JSON.stringify(body.prefs), Math.trunc(updatedAt), serverNow()],
      );
      if (r.changes > 0) {
        hub.broadcast(user.id, "prefs", { updatedAt: Math.trunc(updatedAt) }, from);
        return { ok: true, updatedAt: Math.trunc(updatedAt) };
      }
      const cur = await db.get("SELECT updated_at FROM prefs WHERE user_id = ?", [user.id]);
      return { ok: true, updatedAt: Number(cur?.updated_at) || Math.trunc(updatedAt), stale: true };
    },
  };

  async function putChat({ req, url, from }, id) {
    const { user } = await requireUser(req, url);
    const body = await readJson(req, CHAT_LIMIT);
    if (!body.chat || typeof body.chat !== "object" || Array.isArray(body.chat)) throw new HttpError(400, "chat must be an object.");
    const updatedAt = Math.trunc(Number(body.updatedAt ?? body.chat.updatedAt ?? body.chat.updated));
    if (!Number.isFinite(updatedAt) || updatedAt <= 0) throw new HttpError(400, "updatedAt must be a time in milliseconds.");
    const r = await db.run(
      `INSERT INTO chats (user_id, id, updated_at, server_at, deleted, data) VALUES (?, ?, ?, ?, 0, ?)
       ON CONFLICT (user_id, id) DO UPDATE SET updated_at = excluded.updated_at, server_at = excluded.server_at,
         deleted = 0, data = excluded.data
       WHERE chats.updated_at <= excluded.updated_at`,
      [user.id, id, updatedAt, serverNow(), JSON.stringify(body.chat)],
    );
    if (r.changes === 0) {
      const cur = await db.get("SELECT updated_at, deleted, data FROM chats WHERE user_id = ? AND id = ?", [user.id, id]);
      const deleted = !!Number(cur?.deleted);
      return [409, {
        error: deleted ? "This chat was deleted on another device." : "This chat was changed on another device.",
        chat: deleted || !cur?.data ? null : JSON.parse(cur.data),
        updatedAt: Number(cur?.updated_at) || 0,
        deleted,
      }];
    }
    hub.broadcast(user.id, "chat", { id, updatedAt, deleted: false }, from);
    return { ok: true, updatedAt };
  }

  async function deleteChat({ req, url, from }, id) {
    const { user } = await requireUser(req, url);
    const body = await readJson(req, JSON_LIMIT);
    const given = Math.trunc(Number(body.updatedAt));
    const cur = await db.get("SELECT updated_at FROM chats WHERE user_id = ? AND id = ?", [user.id, id]);
    // Deleting is an explicit choice, so it always wins; the tombstone is never older than what it replaces.
    const updatedAt = Math.max(Number.isFinite(given) && given > 0 ? given : Date.now(), Number(cur?.updated_at) || 0);
    await db.run(
      `INSERT INTO chats (user_id, id, updated_at, server_at, deleted, data) VALUES (?, ?, ?, ?, 1, NULL)
       ON CONFLICT (user_id, id) DO UPDATE SET updated_at = excluded.updated_at, server_at = excluded.server_at,
         deleted = 1, data = NULL`,
      [user.id, id, updatedAt, serverNow()],
    );
    hub.broadcast(user.id, "chat", { id, updatedAt, deleted: true }, from);
    return { ok: true, updatedAt };
  }

  async function events({ req, res, url }) {
    const auth = await requireUser(req, url);
    hub.open(req, res, { userId: auth.user.id, tokenHash: auth.tokenHash, clientId: getClientId(req, url) });
  }

  async function aiRoute({ req, res, url }, kind) {
    const auth = await optionalUser(req, url);
    if (!auth && !cfg.aiPublic) throw new HttpError(401, "Sign in to use the Xeroyo AI server.");
    const handler = kind === "chat" ? ai?.handleAiChat : ai?.handleAiImage;
    if (!handler) throw new HttpError(503, "The server AI isn't set up yet.");
    // Picture messages carry data URLs, so AI requests get the chat-size limit.
    const body = await readJson(req, CHAT_LIMIT);
    await handler(req, res, { user: auth ? publicUser(auth.user) : null, body });
  }

  async function searchRoute({ req, res, url }) {
    const auth = await optionalUser(req, url);
    if (!auth && !cfg.aiPublic) throw new HttpError(401, "Sign in to use the Xeroyo AI server.");
    const query = String(url.searchParams.get("q") ?? "").trim();
    if (!query) throw new HttpError(400, "Type something to search for.");
    if (query.length > 500) throw new HttpError(400, "That search is too long (max 500 characters).");
    if (typeof ai?.handleSearch !== "function") throw new HttpError(503, "Web search isn't set up on this server yet.");
    await ai.handleSearch(req, res, { user: auth ? publicUser(auth.user) : null, query });
  }

  async function unsubscribe({ req, res, url }) {
    const u = url.searchParams.get("u") || "";
    const t = url.searchParams.get("t") || "";
    const valid = checkUnsubscribeToken(secret, u, t);
    const user = valid ? await findUserById(u) : null;
    const wantsHtml = req.method === "GET" || String(req.headers.accept || "").includes("text/html");
    if (!user) {
      if (wantsHtml) {
        res.writeHead(valid ? 404 : 400, pageHeaders());
        return res.end(unsubscribePage({ ok: false, message: valid ? "That account no longer exists." : undefined }));
      }
      throw new HttpError(valid ? 404 : 400, "This unsubscribe link doesn't work.");
    }
    let changed = null;
    if (req.method === "POST") {
      const form = await readForm(req);
      // RFC 8058 one-click sends "List-Unsubscribe=One-Click"; the page sends action=off|on.
      const on = form.action === "on";
      await db.run("UPDATE users SET emails_on = ?, updated_at = ? WHERE id = ?", [on ? 1 : 0, Date.now(), user.id]);
      changed = on ? "on" : "off";
      const fresh = publicUser(await findUserById(user.id));
      hub.broadcast(user.id, "user", { user: fresh }, null);
      if (!wantsHtml) return sendJson(res, 200, { ok: true, emailsOn: fresh.emailsOn });
      user.emails_on = on ? 1 : 0;
    }
    res.writeHead(200, pageHeaders());
    res.end(unsubscribePage({ ok: true, emailsOn: !!Number(user.emails_on), email: user.email, changed, u, t }));
  }

  // ---------- dispatcher ----------
  async function handle(req, res) {
    const started = Date.now();
    let url;
    try { url = new URL(req.url || "/", "http://localhost"); }
    catch { return sendError(res, 400, "Bad address."); }
    const p = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    const ctx = { req, res, url, from: getClientId(req, url) };
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, { ...CORS_HEADERS, "Content-Length": 0 });
        return res.end();
      }
      if (p.startsWith("/api/")) {
        const method = req.method === "HEAD" ? "GET" : req.method;
        const fn = routes[`${method} ${p}`];
        let result;
        if (fn) result = await fn(ctx);
        else if (p.startsWith("/api/chats/")) {
          const id = p.slice("/api/chats/".length);
          if (!CHAT_ID_RE.test(id)) throw new HttpError(400, "Chat ids are 1–64 letters, numbers, _ or -.");
          if (method === "PUT") result = await putChat(ctx, id);
          else if (method === "DELETE") result = await deleteChat(ctx, id);
          else throw new HttpError(405, "Use PUT or DELETE here.");
        } else if (p === "/api/events" && method === "GET") return await events(ctx);
        else if (p === "/api/ai/chat" && method === "POST") return await aiRoute(ctx, "chat");
        else if (p === "/api/ai/image" && method === "POST") return await aiRoute(ctx, "image");
        else if (p === "/api/search" && method === "GET") return await searchRoute(ctx);
        else throw new HttpError(404, "Not found.");
        if (result === undefined || res.headersSent) return;
        const [status, payload] = Array.isArray(result) ? result : [200, result];
        return sendJson(res, status, payload);
      }
      if (p === "/unsubscribe" && (req.method === "GET" || req.method === "POST" || req.method === "HEAD")) {
        return await unsubscribe(ctx);
      }
      if (statics && statics.serve(req, res, url)) return;
      if (!statics && p === "/") return sendJson(res, 200, { name: "xeroyo", version, api: "/api/health" });
      sendError(res, 404, "Not found.");
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error(`[error] ${req.method} ${p}: ${err?.stack?.split("\n").slice(0, 2).join(" | ") || err}`);
      if (res.headersSent) { try { res.end(); } catch { /* gone */ } return; }
      const extra = err instanceof HttpError ? err.extra || {} : {};
      const headers = { ...(extra.headers || {}) };
      if (extra.close) headers.Connection = "close";
      const { headers: _h, close: _c, ...fields } = extra;
      const message = status >= 500 && !(err instanceof HttpError) ? "Something went wrong on the server. Please try again." : err.message;
      sendJson(res, status, { error: message, ...fields }, headers);
      if (extra.close) res.on("finish", () => req.socket.destroy());
    } finally {
      if (cfg.logRequests) console.log(`${req.method} ${p} ${res.statusCode} ${Date.now() - started}ms`);
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error(`[error] unhandled: ${err?.message || err}`);
      try { if (!res.headersSent) sendError(res, 500, "Something went wrong on the server."); else res.end(); } catch { /* gone */ }
    });
  });
  server.keepAliveTimeout = 75_000;
  server.headersTimeout = 80_000;
  server.requestTimeout = 15 * 60_000; // big chat uploads over slow phone data
  server.on("clientError", (err, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    else socket.destroy();
  });

  // Housekeeping every 10 minutes.
  const sweep = setInterval(async () => {
    const now = Date.now();
    authLimiter.sweep(now);
    for (const [k, v] of lastSeenWritten) if (now - v > LAST_SEEN_EVERY_MS * 2) lastSeenWritten.delete(k);
    try {
      await db.run("DELETE FROM email_sends WHERE sent_at < ?", [now - 3600_000]);
      await db.run("DELETE FROM login_failures WHERE at < ?", [now - LOCK_WINDOW_MS]);
      await db.run("DELETE FROM reset_codes WHERE expires_at < ?", [now]);
      await db.run("DELETE FROM sessions WHERE last_seen < ?", [now - SESSION_IDLE_MAX_MS]);
    } catch (e) { console.error(`[db] cleanup: ${e.message}`); }
  }, 10 * 60_000);
  sweep.unref();

  async function close() {
    clearInterval(sweep);
    hub.closeAll();
    await new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); });
    await db.close();
  }

  return { server, close, hub, db, config: cfg, emailConfigured, aiConfigured };
}
