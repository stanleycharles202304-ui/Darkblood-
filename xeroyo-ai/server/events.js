// Live events over Server-Sent Events. One hub per server:
// userId -> set of open streams. Changes are pushed to every device of the
// user except the one that made them (matched by X-Client-Id).
import { CORS_HEADERS } from "./http.js";

export class EventHub {
  constructor({ pingMs = 20_000 } = {}) {
    this.byUser = new Map();
    this.timer = setInterval(() => this.pingAll(), pingMs);
    this.timer.unref?.();
  }

  get size() {
    let n = 0;
    for (const set of this.byUser.values()) n += set.size;
    return n;
  }

  /** Opens a stream on `res` for a signed-in session. */
  open(req, res, { userId, tokenHash, clientId }) {
    req.socket.setKeepAlive?.(true);
    req.socket.setNoDelay?.(true);
    req.socket.setTimeout?.(0);
    res.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    });
    const conn = { userId, tokenHash, clientId, res, closed: false };
    let set = this.byUser.get(userId);
    if (!set) { set = new Set(); this.byUser.set(userId, set); }
    set.add(conn);
    const cleanup = () => this.remove(conn);
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
    res.write("retry: 2000\n\n");
    this.write(conn, "hello", { now: Date.now() });
    return conn;
  }

  remove(conn) {
    if (conn.closed) return;
    conn.closed = true;
    const set = this.byUser.get(conn.userId);
    if (set) {
      set.delete(conn);
      if (!set.size) this.byUser.delete(conn.userId);
    }
    try { conn.res.end(); } catch { /* already gone */ }
  }

  write(conn, event, data) {
    if (conn.closed) return;
    try { conn.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
    catch { this.remove(conn); }
  }

  /** Sends to every stream of the user, skipping the device whose client id is `from`. */
  broadcast(userId, event, data, from = null) {
    const set = this.byUser.get(userId);
    if (!set) return 0;
    let n = 0;
    for (const conn of [...set]) {
      if (from && conn.clientId === from) continue;
      this.write(conn, event, { ...data, from: from || null });
      n++;
    }
    return n;
  }

  /**
   * Tells streams of revoked sessions they were signed out, then closes them.
   * `keepTokenHash` = the one session that stays signed in (or null for all).
   */
  signOut(userId, { keepTokenHash = null, onlyTokenHash = null } = {}) {
    const set = this.byUser.get(userId);
    if (!set) return 0;
    let n = 0;
    for (const conn of [...set]) {
      if (keepTokenHash && conn.tokenHash === keepTokenHash) continue;
      if (onlyTokenHash && conn.tokenHash !== onlyTokenHash) continue;
      this.write(conn, "logout", {});
      this.remove(conn);
      n++;
    }
    return n;
  }

  pingAll() {
    for (const set of this.byUser.values()) {
      for (const conn of [...set]) {
        if (conn.closed) continue;
        try { conn.res.write(": ping\n\n"); } catch { this.remove(conn); }
      }
    }
  }

  closeAll() {
    clearInterval(this.timer);
    for (const set of [...this.byUser.values()]) for (const conn of [...set]) this.remove(conn);
  }
}
