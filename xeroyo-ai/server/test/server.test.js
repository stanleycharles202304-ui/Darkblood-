import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { startServer, api, rawGet, openEvents, sleep, latestPreview } from "./_server.js";

let srv;
let call;

before(async () => {
  srv = await startServer();
  call = api(srv.base);
});
after(async () => { await srv?.stop(); });

let n = 0;
const uniq = (p = "user") => `${p}${Date.now().toString(36).slice(-5)}${n++}`;
async function register(overrides = {}) {
  const username = overrides.username || uniq();
  const body = { username, email: `${username.toLowerCase()}@example.com`, password: "correct horse 1", ...overrides };
  const r = await call("POST", "/api/auth/register", { body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...body, token: r.body.token, user: r.body.user };
}

describe("basics", () => {
  test("health", async () => {
    const r = await call("GET", "/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.name, "xeroyo");
    assert.equal(typeof r.body.version, "string");
    assert.equal(r.body.email, true); // preview transport counts as configured
    assert.equal(typeof r.body.ai, "boolean");
    assert.equal(r.headers.get("access-control-allow-origin"), "*");
  });

  test("CORS preflight from the iPhone and Windows apps", async () => {
    for (const origin of ["capacitor://localhost", "app://xeroyo", "https://example.com"]) {
      const res = await fetch(`${srv.base}/api/chats/abc`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "authorization,content-type,x-client-id" },
      });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      assert.match(res.headers.get("access-control-allow-headers"), /Authorization/);
      assert.match(res.headers.get("access-control-allow-headers"), /X-Client-Id/);
      assert.match(res.headers.get("access-control-allow-methods"), /PATCH/);
    }
  });

  test("bad JSON never crashes the server", async () => {
    const r = await call("POST", "/api/auth/login", { raw: "{not json", headers: { "Content-Type": "application/json" } });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /JSON/);
    const r2 = await call("POST", "/api/auth/register", { raw: "[1,2]", headers: { "Content-Type": "application/json" } });
    assert.equal(r2.status, 400);
    assert.equal((await call("GET", "/api/health")).status, 200);
  });

  test("unknown API path is a JSON 404", async () => {
    const r = await call("GET", "/api/nope");
    assert.equal(r.status, 404);
    assert.equal(typeof r.body.error, "string");
  });
});

describe("accounts", () => {
  test("register validates input", async () => {
    const ok = { username: uniq(), email: `${uniq()}@example.com`, password: "longenough" };
    const cases = [
      { ...ok, username: "ab" },
      { ...ok, username: "has space" },
      { ...ok, username: "x".repeat(25) },
      { ...ok, username: "bad-dash" },
      { ...ok, email: "" },
      { ...ok, email: undefined },
      { ...ok, email: "not-an-email" },
      { ...ok, email: "a@b" },
      { ...ok, password: "short" },
      { ...ok, password: "x".repeat(201) },
    ];
    for (const body of cases) {
      const r = await call("POST", "/api/auth/register", { body });
      assert.equal(r.status, 400, `expected 400 for ${JSON.stringify(body)}`);
      assert.equal(typeof r.body.error, "string");
    }
  });

  test("register returns token + user, rejects duplicates case-insensitively", async () => {
    const name = uniq("Al.ex_");
    const a = await register({ username: name, email: `${name}@Example.COM` });
    assert.equal(a.user.username, name);
    assert.equal(a.user.email, `${name.toLowerCase()}@example.com`);
    assert.equal(a.user.emailsOn, true);
    assert.match(a.user.id, /^u_/);
    assert.equal(typeof a.user.createdAt, "number");
    assert.ok(a.token.length >= 40);
    assert.equal(a.user.pass_hash, undefined);

    const dupName = await call("POST", "/api/auth/register", { body: { username: name.toUpperCase(), email: `${uniq()}@example.com`, password: "longenough" } });
    assert.equal(dupName.status, 409);
    assert.equal(dupName.body.error, "That username is taken.");
    const dupEmail = await call("POST", "/api/auth/register", { body: { username: uniq(), email: `${name.toUpperCase()}@EXAMPLE.com`, password: "longenough" } });
    assert.equal(dupEmail.status, 409);
    assert.equal(dupEmail.body.error, "That email already has an account.");
  });

  test("login by username or email, from any device", async () => {
    const a = await register();
    const byName = await call("POST", "/api/auth/login", { body: { login: a.username.toUpperCase(), password: a.password } });
    assert.equal(byName.status, 200);
    assert.equal(byName.body.user.id, a.user.id);
    const byEmail = await call("POST", "/api/auth/login", { body: { login: `  ${a.email.toUpperCase()} `, password: a.password } });
    assert.equal(byEmail.status, 200);
    assert.notEqual(byEmail.body.token, byName.body.token);
    // all three sessions work at the same time
    for (const t of [a.token, byName.body.token, byEmail.body.token]) {
      const me = await call("GET", "/api/me", { token: t });
      assert.equal(me.status, 200);
      assert.equal(me.body.user.username, a.username);
    }
  });

  test("wrong password -> 401, 10 failures lock the account (429)", async () => {
    const a = await register();
    const unknown = await call("POST", "/api/auth/login", { body: { login: "nobody_here_x", password: "whatever1" } });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error, "Wrong username/email or password.");
    for (let i = 0; i < 10; i++) {
      const r = await call("POST", "/api/auth/login", { body: { login: a.username, password: "wrong-password" } });
      assert.equal(r.status, 401);
      assert.equal(r.body.error, "Wrong username/email or password.");
    }
    const locked = await call("POST", "/api/auth/login", { body: { login: a.username, password: a.password } });
    assert.equal(locked.status, 429);
    assert.match(locked.body.error, /locked/i);
    assert.ok(Number(locked.headers.get("retry-after")) > 0);
    // existing sessions keep working
    assert.equal((await call("GET", "/api/me", { token: a.token })).status, 200);
  });

  test("me, logout and bad tokens", async () => {
    const a = await register();
    assert.equal((await call("GET", "/api/me")).status, 401);
    assert.equal((await call("GET", "/api/me", { token: "nope" })).status, 401);
    const login = await call("POST", "/api/auth/login", { body: { login: a.username, password: a.password } });
    const out = await call("POST", "/api/auth/logout", { token: login.body.token });
    assert.deepEqual(out.body, { ok: true });
    assert.equal((await call("GET", "/api/me", { token: login.body.token })).status, 401);
    assert.equal((await call("GET", "/api/me", { token: a.token })).status, 200);
  });

  test("PATCH /api/me changes username/email with the current password", async () => {
    const a = await register();
    const other = await register();
    const noPw = await call("PATCH", "/api/me", { token: a.token, body: { username: uniq() } });
    assert.equal(noPw.status, 400);
    const wrong = await call("PATCH", "/api/me", { token: a.token, body: { username: uniq(), currentPassword: "nope-nope" } });
    assert.equal(wrong.status, 401);
    const taken = await call("PATCH", "/api/me", { token: a.token, body: { username: other.username.toUpperCase(), currentPassword: a.password } });
    assert.equal(taken.status, 409);
    const takenEmail = await call("PATCH", "/api/me", { token: a.token, body: { email: other.email, currentPassword: a.password } });
    assert.equal(takenEmail.status, 409);
    const bad = await call("PATCH", "/api/me", { token: a.token, body: { email: "nope", currentPassword: a.password } });
    assert.equal(bad.status, 400);

    const newName = uniq("New");
    const newEmail = `${newName}@Mail.example.org`;
    const ok = await call("PATCH", "/api/me", { token: a.token, body: { username: newName, email: newEmail, currentPassword: a.password } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.username, newName);
    assert.equal(ok.body.user.email, newEmail.toLowerCase());
    const login = await call("POST", "/api/auth/login", { body: { login: newEmail, password: a.password } });
    assert.equal(login.status, 200);
    // changing only the case of your own username is fine
    const caseOnly = await call("PATCH", "/api/me", { token: a.token, body: { username: newName.toLowerCase(), currentPassword: a.password } });
    assert.equal(caseOnly.status, 200);
  });

  test("password change signs out other devices (with a logout event) and keeps this one", async () => {
    const a = await register();
    const pc = await call("POST", "/api/auth/login", { body: { login: a.username, password: a.password } });
    const phoneStream = await openEvents(srv.base, { token: pc.body.token, client: "phone-1" });
    await phoneStream.next("hello", 1000, 0);
    const userEv = phoneStream.next("logout", 1500);

    const wrong = await call("POST", "/api/me/password", { token: a.token, body: { currentPassword: "wrong-one", newPassword: "brand new pass" } });
    assert.equal(wrong.status, 401);
    const short = await call("POST", "/api/me/password", { token: a.token, body: { currentPassword: a.password, newPassword: "short" } });
    assert.equal(short.status, 400);
    const ok = await call("POST", "/api/me/password", { token: a.token, client: "pc-1", body: { currentPassword: a.password, newPassword: "brand new pass" } });
    assert.deepEqual(ok.body, { ok: true });

    const ev = await userEv;
    assert.deepEqual(ev.data, {});
    await sleep(50);
    assert.equal(phoneStream.ended, true, "stream closed after logout");
    assert.equal((await call("GET", "/api/me", { token: pc.body.token })).status, 401);
    assert.equal((await call("GET", "/api/me", { token: a.token })).status, 200);
    assert.equal((await call("POST", "/api/auth/login", { body: { login: a.username, password: a.password } })).status, 401);
    assert.equal((await call("POST", "/api/auth/login", { body: { login: a.username, password: "brand new pass" } })).status, 200);
  });

  test("emails setting and user event", async () => {
    const a = await register();
    const s = await openEvents(srv.base, { token: a.token, client: "other" });
    await s.next("hello", 1000, 0);
    const p = s.next("user", 1000);
    const r = await call("PATCH", "/api/me/emails", { token: a.token, client: "me", body: { on: false } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.emailsOn, false);
    const ev = await p;
    assert.equal(ev.data.user.emailsOn, false);
    assert.equal(ev.data.from, "me");
    assert.equal((await call("PATCH", "/api/me/emails", { token: a.token, body: { on: "yes" } })).status, 400);
    s.close();
  });

  test("delete account", async () => {
    const a = await register();
    const s = await openEvents(srv.base, { token: a.token, client: "x" });
    await s.next("hello", 1000, 0);
    await call("PUT", "/api/chats/c1", { token: a.token, body: { chat: { id: "c1", title: "t", messages: [] }, updatedAt: 1 } });
    assert.equal((await call("DELETE", "/api/me", { token: a.token, body: { password: "wrong-wrong" } })).status, 401);
    const logout = s.next("logout", 1000);
    const r = await call("DELETE", "/api/me", { token: a.token, body: { password: a.password } });
    assert.deepEqual(r.body, { ok: true });
    await logout;
    assert.equal((await call("GET", "/api/me", { token: a.token })).status, 401);
    assert.equal((await call("POST", "/api/auth/login", { body: { login: a.username, password: a.password } })).status, 401);
    // username and email are free again
    await register({ username: a.username, email: a.email });
  });
});

describe("forgot password by email", () => {
  test("no account -> 404 with the owner's message; bad email -> 400", async () => {
    const r = await call("POST", "/api/auth/forgot", { body: { email: "nobody-at-all@example.com" } });
    assert.equal(r.status, 404);
    assert.equal(r.body.error, "Sorry, no account has that email on it.");
    assert.equal((await call("POST", "/api/auth/forgot", { body: { email: "nope" } })).status, 400);
  });

  test("full flow: code goes only to the email, verify, reset, other sessions signed out", async () => {
    const a = await register();
    const s = await openEvents(srv.base, { token: a.token, client: "dev-a" });
    await s.next("hello", 1000, 0);

    const r = await call("POST", "/api/auth/forgot", { body: { email: a.email.toUpperCase() } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.ok, true);
    assert.equal(r.body.sentTo, `${a.email.slice(0, 2)}***@example.com`);
    const mail = latestPreview(srv.previewDir, a.email);
    assert.ok(mail, "email preview written");
    const code = mail.code;
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    assert.ok(!r.text.includes(code), "code never in the API answer");
    assert.ok(!srv.logs().includes(code), "code never logged");
    assert.match(mail.eml, /List-Unsubscribe:/i);

    assert.equal((await call("POST", "/api/auth/verify-code", { body: { email: a.email, code: "AAAAAAAA" } })).status, 400);
    const v = await call("POST", "/api/auth/verify-code", { body: { email: a.email, code: code.toLowerCase().replace(/(....)/, "$1-") } });
    assert.deepEqual(v.body, { ok: true });

    const short = await call("POST", "/api/auth/reset", { body: { email: a.email, code, password: "short" } });
    assert.equal(short.status, 400);
    const logout = s.next("logout", 1500);
    const reset = await call("POST", "/api/auth/reset", { body: { email: a.email, code, password: "fresh password 9" } });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.body.user.id, a.user.id);
    assert.ok(reset.body.token);
    await logout;
    assert.equal((await call("GET", "/api/me", { token: a.token })).status, 401);
    assert.equal((await call("GET", "/api/me", { token: reset.body.token })).status, 200);
    // code is single-use
    assert.equal((await call("POST", "/api/auth/reset", { body: { email: a.email, code, password: "another pass 1" } })).status, 400);
    assert.equal((await call("POST", "/api/auth/login", { body: { login: a.email, password: "fresh password 9" } })).status, 200);
  });

  test("a new code replaces the old one; 5 wrong tries kill a code", async () => {
    const a = await register();
    await call("POST", "/api/auth/forgot", { body: { email: a.email } });
    const first = latestPreview(srv.previewDir, a.email).code;
    await sleep(5);
    await call("POST", "/api/auth/forgot", { body: { email: a.email } });
    const second = latestPreview(srv.previewDir, a.email).code;
    if (first !== second) {
      assert.equal((await call("POST", "/api/auth/verify-code", { body: { email: a.email, code: first } })).status, 400);
    }
    for (let i = 0; i < 4; i++) {
      // (the possible wrong try above counts too, so stop at 4 more)
      const wrongCode = second === "ZZZZZZZZ" ? "YYYYYYYY" : "ZZZZZZZZ";
      await call("POST", "/api/auth/verify-code", { body: { email: a.email, code: wrongCode } });
    }
    assert.equal((await call("POST", "/api/auth/verify-code", { body: { email: a.email, code: second } })).status, 400);
  });

  test("max 6 codes per email per hour, no wait between presses", async () => {
    const a = await register();
    for (let i = 0; i < 6; i++) {
      const r = await call("POST", "/api/auth/forgot", { body: { email: a.email } });
      assert.equal(r.status, 200, `press ${i + 1}: ${JSON.stringify(r.body)}`);
    }
    const r = await call("POST", "/api/auth/forgot", { body: { email: a.email } });
    assert.equal(r.status, 429);
    // the newest code still works
    const code = latestPreview(srv.previewDir, a.email).code;
    assert.equal((await call("POST", "/api/auth/verify-code", { body: { email: a.email, code } })).status, 200);
  });

  test("unsubscribe link: page, one-click POST, 403 on forgot, turn back on", async () => {
    const a = await register();
    await call("POST", "/api/auth/forgot", { body: { email: a.email } });
    const mail = latestPreview(srv.previewDir, a.email);
    const m = mail.html.match(/https?:\/\/[^"'\s<>]+\/unsubscribe\?u=[^"'\s<>]+/);
    assert.ok(m, "unsubscribe link in the email");
    const link = new URL(m[0].replace(/&amp;/g, "&"));
    assert.equal(link.searchParams.get("u"), a.user.id);
    const local = `${srv.base}/unsubscribe${link.search}`;

    const page = await fetch(local);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.ok(page.headers.get("referrer-policy"));
    const html = await page.text();
    assert.match(html, /Stop all Xeroyo emails/);
    assert.match(html, /Turn emails back on/);
    assert.doesNotMatch(html, /<script/i);

    const bad = await fetch(`${srv.base}/unsubscribe?u=${a.user.id}&t=${"0".repeat(64)}`);
    assert.equal(bad.status, 400);

    // RFC 8058 one-click, the way Gmail sends it
    const one = await fetch(local, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
    assert.equal(one.status, 200);
    assert.deepEqual(await one.json(), { ok: true, emailsOn: false });
    const me = await call("GET", "/api/me", { token: a.token });
    assert.equal(me.body.user.emailsOn, false);
    const blocked = await call("POST", "/api/auth/forgot", { body: { email: a.email } });
    assert.equal(blocked.status, 403);

    // the page's "Turn emails back on" button
    const on = await fetch(local, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/html" }, body: "action=on" });
    assert.equal(on.status, 200);
    assert.match(await on.text(), /back on/);
    assert.equal((await call("GET", "/api/me", { token: a.token })).body.user.emailsOn, true);
  });
});

describe("sync", () => {
  test("PUT/GET/409/DELETE tombstone/prefs", async () => {
    const a = await register();
    const t0 = (await call("GET", "/api/sync?since=0", { token: a.token })).body;
    assert.deepEqual(t0.chats, []);
    assert.equal(t0.prefs, null);
    assert.equal(typeof t0.now, "number");

    const chat = { id: "chat_1", title: "Hello", messages: [{ role: "user", text: "hi" }], updated: 1000 };
    const put = await call("PUT", "/api/chats/chat_1", { token: a.token, body: { chat, updatedAt: 1000 } });
    assert.deepEqual(put.body, { ok: true, updatedAt: 1000 });

    const all = (await call("GET", "/api/sync?since=0", { token: a.token })).body;
    assert.equal(all.chats.length, 1);
    assert.deepEqual(all.chats[0], { id: "chat_1", updatedAt: 1000, deleted: false, chat });

    // older write loses
    const stale = await call("PUT", "/api/chats/chat_1", { token: a.token, body: { chat: { ...chat, title: "old" }, updatedAt: 900 } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.updatedAt, 1000);
    assert.deepEqual(stale.body.chat, chat);
    assert.equal(typeof stale.body.error, "string");

    // newer write wins
    const newer = { ...chat, title: "Renamed" };
    assert.equal((await call("PUT", "/api/chats/chat_1", { token: a.token, body: { chat: newer, updatedAt: 2000 } })).status, 200);
    // Postgres hands back `now` 2 s early on purpose (so no write is ever missed), so wait past that.
    const settle = process.env.TEST_DATABASE_URL ? 2100 : 15;
    await sleep(settle);
    const since = (await call("GET", "/api/sync?since=0", { token: a.token })).body.now;
    await sleep(15);
    // nothing changed since -> empty
    assert.deepEqual((await call("GET", `/api/sync?since=${since}`, { token: a.token })).body.chats, []);

    const del = await call("DELETE", "/api/chats/chat_1", { token: a.token, body: { updatedAt: 3000 } });
    assert.equal(del.body.ok, true);
    const after = (await call("GET", `/api/sync?since=${since}`, { token: a.token })).body;
    assert.deepEqual(after.chats, [{ id: "chat_1", updatedAt: 3000, deleted: true, chat: null }]);
    const stillTomb = (await call("GET", "/api/sync?since=0", { token: a.token })).body.chats;
    assert.equal(stillTomb.length, 1);
    assert.equal(stillTomb[0].deleted, true);
    // an older edit cannot bring it back
    const zombie = await call("PUT", "/api/chats/chat_1", { token: a.token, body: { chat: newer, updatedAt: 2500 } });
    assert.equal(zombie.status, 409);
    assert.equal(zombie.body.deleted, true);
    assert.equal(zombie.body.chat, null);

    // prefs
    const pr = await call("PUT", "/api/prefs", { token: a.token, body: { prefs: { theme: "dark" }, updatedAt: 5 } });
    assert.equal(pr.body.ok, true);
    const withPrefs = (await call("GET", "/api/sync?since=0", { token: a.token })).body;
    assert.deepEqual(withPrefs.prefs, { prefs: { theme: "dark" }, updatedAt: 5 });

    // users never see each other's chats
    const b = await register();
    assert.deepEqual((await call("GET", "/api/sync?since=0", { token: b.token })).body.chats, []);
  });

  test("validation, auth and the 12 MB limit", async () => {
    const a = await register();
    assert.equal((await call("PUT", "/api/chats/ok", { body: { chat: {}, updatedAt: 1 } })).status, 401);
    assert.equal((await call("PUT", "/api/chats/bad%20id", { token: a.token, body: { chat: {}, updatedAt: 1 } })).status, 400);
    assert.equal((await call("PUT", `/api/chats/${"x".repeat(65)}`, { token: a.token, body: { chat: {}, updatedAt: 1 } })).status, 400);
    assert.equal((await call("PUT", "/api/chats/ok", { token: a.token, body: { chat: "nope", updatedAt: 1 } })).status, 400);
    assert.equal((await call("PUT", "/api/chats/ok", { token: a.token, body: { chat: {} } })).status, 400);

    // ~8 MB picture is fine
    const pic = "data:image/png;base64," + "A".repeat(8 * 1024 * 1024);
    const big = await call("PUT", "/api/chats/pic", { token: a.token, body: { chat: { id: "pic", messages: [{ images: [pic] }] }, updatedAt: 1 } });
    assert.equal(big.status, 200);
    const got = (await call("GET", "/api/sync?since=0", { token: a.token })).body;
    assert.equal(got.chats[0].chat.messages[0].images[0].length, pic.length);

    const huge = "A".repeat(13 * 1024 * 1024);
    const tooBig = await call("PUT", "/api/chats/huge", { token: a.token, body: { chat: { huge }, updatedAt: 1 } });
    assert.equal(tooBig.status, 413);
    // other JSON is limited to 1 MB
    const prefsBig = await call("PUT", "/api/prefs", { token: a.token, body: { prefs: { x: "A".repeat(1100 * 1024) }, updatedAt: 1 } });
    assert.equal(prefsBig.status, 413);
  });
});

describe("live events", () => {
  test("a change on the PC reaches the iPhone within 1 s and skips the PC itself", async () => {
    const a = await register();
    const login = await call("POST", "/api/auth/login", { body: { login: a.email, password: a.password } });
    const pc = await openEvents(srv.base, { token: a.token, client: "pc" });
    const phone = await openEvents(srv.base, { token: login.body.token, client: "iphone", useHeader: true });
    assert.equal(pc.status, 200);
    assert.match(pc.contentType, /text\/event-stream/);
    const hello = await phone.next("hello", 1000, 0);
    assert.equal(typeof hello.data.now, "number");
    await pc.next("hello", 1000, 0);

    const pcGotIt = pc.next("chat", 400).then(() => true, () => false);
    const phoneGets = phone.next("chat", 1000);
    const sent = Date.now();
    await call("PUT", "/api/chats/live1", { token: a.token, client: "pc", body: { chat: { id: "live1", messages: [] }, updatedAt: 42 } });
    const ev = await phoneGets;
    assert.ok(ev.at - sent < 1000, `took ${ev.at - sent} ms`);
    assert.deepEqual(ev.data, { id: "live1", updatedAt: 42, deleted: false, from: "pc" });
    assert.equal(await pcGotIt, false, "origin device does not get its own event");

    // deletes and prefs too, the other way round
    const pcDel = pc.next("chat", 1000);
    await call("DELETE", "/api/chats/live1", { token: login.body.token, client: "iphone", body: { updatedAt: 50 } });
    const d = await pcDel;
    assert.equal(d.data.deleted, true);
    assert.equal(d.data.from, "iphone");
    const pcPrefs = pc.next("prefs", 1000);
    await call("PUT", "/api/prefs", { token: login.body.token, client: "iphone", body: { prefs: { a: 1 }, updatedAt: 7 } });
    assert.deepEqual((await pcPrefs).data, { updatedAt: 7, from: "iphone" });

    // another user's streams hear nothing
    const b = await register();
    const bStream = await openEvents(srv.base, { token: b.token, client: "b" });
    await bStream.next("hello", 1000, 0);
    const bHeard = bStream.next("chat", 300).then(() => true, () => false);
    await call("PUT", "/api/chats/live2", { token: a.token, client: "pc", body: { chat: {}, updatedAt: 1 } });
    assert.equal(await bHeard, false);

    pc.close(); phone.close(); bStream.close();
  });

  test("events need a valid token", async () => {
    const s = await openEvents(srv.base, { token: "bad" });
    assert.equal(s.status, 401);
  });
});

describe("web app and AI routes", () => {
  test("serves the app with the right types and headers", async () => {
    const res = await fetch(`${srv.base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(await res.text(), /<html/i);
    const etag = res.headers.get("etag");
    const again = await fetch(`${srv.base}/index.html`, { headers: { "If-None-Match": etag } });
    assert.equal(again.status, 304);

    const mani = await fetch(`${srv.base}/manifest.webmanifest`);
    assert.match(mani.headers.get("content-type"), /application\/manifest\+json/);
    const js = await fetch(`${srv.base}/app.js`);
    assert.match(js.headers.get("content-type"), /text\/javascript/);
    const mjs = await fetch(`${srv.base}/vendor/purify.es.mjs`);
    assert.match(mjs.headers.get("content-type"), /text\/javascript/);
    assert.equal((await fetch(`${srv.base}/nope.png`)).status, 404);
  });

  test("directory traversal is blocked", async () => {
    const pkg = fs.readFileSync(new URL("../package.json", import.meta.url), "utf8");
    for (const p of [
      "/../server/package.json",
      "/..%2fserver%2fpackage.json",
      "/%2e%2e/server/package.json",
      "/%2e%2e%2fserver%2fpackage.json",
      "/icons/..%2f..%2fserver%2fpackage.json",
      "/..%5cserver%5cpackage.json",
      "/.git/config",
      "/%00index.html",
    ]) {
      const r = await rawGet(srv.port, p);
      assert.ok(r.status === 404 || r.status === 400, `${p} -> ${r.status}`);
      assert.ok(!r.body.includes('"xeroyo-server"'), `${p} leaked package.json`);
      assert.notEqual(r.body, pkg);
    }
  });

  test("AI routes need sign-in unless AI_PUBLIC=1", async () => {
    const r = await call("POST", "/api/ai/chat", { body: { messages: [{ role: "user", content: "hi" }] } });
    assert.equal(r.status, 401);
    const r2 = await call("POST", "/api/ai/image", { body: { prompt: "cat" } });
    assert.equal(r2.status, 401);
    assert.equal((await call("GET", "/api/search?q=cats")).status, 401);
  });

  test("search route: signed-in only, q must be 1-500 chars", async () => {
    const a = await register();
    assert.equal((await call("GET", "/api/search", { token: a.token })).status, 400);
    assert.equal((await call("GET", "/api/search?q=%20%20", { token: a.token })).status, 400);
    assert.equal((await call("GET", `/api/search?q=${"a".repeat(501)}`, { token: a.token })).status, 400);
    // With q valid we only check it is wired (503 until ai.js exports handleSearch); never hits the network here.
    const aiMod = await import("../ai.js").catch(() => ({}));
    if (typeof aiMod.handleSearch !== "function") {
      const r = await call("GET", "/api/search?q=hello", { token: a.token });
      assert.equal(r.status, 503);
    }
  });
});

describe("separate servers", () => {
  test("forgot answers 503 when email is not set up", async () => {
    const s = await startServer({}, { preview: false });
    try {
      const c = api(s.base);
      assert.equal((await c("GET", "/api/health")).body.email, false);
      const u = uniq();
      await c("POST", "/api/auth/register", { body: { username: u, email: `${u}@example.com`, password: "longenough" } });
      const r = await c("POST", "/api/auth/forgot", { body: { email: `${u}@example.com` } });
      assert.equal(r.status, 503);
      // still 404 for unknown addresses
      assert.equal((await c("POST", "/api/auth/forgot", { body: { email: "zz-nobody@example.com" } })).status, 404);
    } finally { await s.stop(); }
  });

  test("light per-IP limit only on sign-in routes; data survives a restart; SERVE_APP=0", async () => {
    const s = await startServer({ AUTH_RATE_PER_MIN: "3", SERVE_APP: "0" });
    const u = uniq();
    try {
      const c = api(s.base);
      const reg = await c("POST", "/api/auth/register", { body: { username: u, email: `${u}@example.com`, password: "longenough" } });
      assert.equal(reg.status, 201);
      await c("POST", "/api/auth/login", { body: { login: u, password: "x-wrong-x" } });
      await c("POST", "/api/auth/login", { body: { login: u, password: "x-wrong-x" } });
      const limited = await c("POST", "/api/auth/login", { body: { login: u, password: "longenough" } });
      assert.equal(limited.status, 429);
      // normal use has no limit
      for (let i = 0; i < 20; i++) {
        const r = await c("PUT", `/api/chats/c${i}`, { token: reg.body.token, body: { chat: { i }, updatedAt: i + 1 } });
        assert.equal(r.status, 200);
      }
      const root = await c("GET", "/");
      assert.equal(root.body.name, "xeroyo");
      assert.equal((await c("GET", "/index.html")).status, 404);
      const secretFile = `${s.dataDir}/secret`;
      assert.ok(fs.existsSync(secretFile));
      assert.equal(fs.statSync(secretFile).mode & 0o777, 0o600);
    } finally {
      s.child.kill("SIGTERM");
      await new Promise((r) => s.child.once("exit", r));
    }
    // restart on the same data folder
    const s2 = await startServer({ DATA_DIR: s.dataDir, SERVE_APP: "0" });
    try {
      const c = api(s2.base);
      const login = await c("POST", "/api/auth/login", { body: { login: u, password: "longenough" } });
      assert.equal(login.status, 200, "account still there after restart");
      const sync = await c("GET", "/api/sync?since=0", { token: login.body.token });
      assert.equal(sync.body.chats.length, 20);
    } finally {
      await s2.stop();
      fs.rmSync(s.tmp, { recursive: true, force: true });
    }
  });
});
