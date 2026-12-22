// Small HTTP helpers: JSON answers, body reading with size limits, CORS, errors.

export const MB = 1024 * 1024;

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Client-Id",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

export function sendJson(res, status, body, headers = {}) {
  if (res.headersSent) { try { res.end(); } catch { /* ignore */ } return; }
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(text),
    ...headers,
  });
  res.end(text);
}

export const sendError = (res, status, message, extra = {}) =>
  sendJson(res, status, { error: message, ...extra });

const HARD_MAX = 64 * MB; // past this we stop listening and close the connection

/** Reads the whole body. Over `limit` -> HttpError 413 (after draining, so the client sees the answer). */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > HARD_MAX) {
      req.resume();
      return reject(new HttpError(413, tooBigMessage(limit), { close: true }));
    }
    const chunks = [];
    let size = 0;
    let over = false;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        over = true;
        chunks.length = 0;
        if (size > HARD_MAX) {
          req.removeAllListeners("data");
          req.resume();
          reject(new HttpError(413, tooBigMessage(limit), { close: true }));
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (over) return reject(new HttpError(413, tooBigMessage(limit)));
      resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
    req.on("aborted", () => reject(new HttpError(400, "The upload was cut off.")));
  });
}

const tooBigMessage = (limit) => `That's too big (the limit is ${Math.round(limit / MB)} MB).`;

/** Reads a JSON object body. Empty body -> {}. */
export async function readJson(req, limit = 1 * MB) {
  const buf = await readBody(req, limit);
  if (buf.length === 0) return {};
  let value;
  try { value = JSON.parse(buf.toString("utf8")); }
  catch { throw new HttpError(400, "That request isn't valid JSON."); }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "The request body must be a JSON object.");
  }
  return value;
}

/** Reads a urlencoded or JSON body into a plain object, for the unsubscribe page. */
export async function readForm(req, limit = 64 * 1024) {
  const buf = await readBody(req, limit);
  const text = buf.toString("utf8");
  const type = String(req.headers["content-type"] || "");
  if (type.includes("application/json")) {
    try { const v = JSON.parse(text || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

export function bearerToken(req, url) {
  const h = String(req.headers.authorization || "");
  const m = h.match(/^Bearer\s+(\S+)$/i);
  if (m) return m[1];
  return url?.searchParams.get("token") || null;
}

export function clientId(req, url) {
  const v = req.headers["x-client-id"] || url?.searchParams.get("client") || "";
  return String(v).trim().slice(0, 100) || null;
}

/** Client IP, honouring `trustProxy` hops of X-Forwarded-For. */
export function clientIp(req, trustProxy) {
  const socketIp = req.socket?.remoteAddress || "unknown";
  if (!trustProxy) return socketIp;
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!xff.length) return socketIp;
  return xff[Math.max(0, xff.length - trustProxy)] || socketIp;
}

/** Fixed-window per-key counter, in memory. */
export class RateLimiter {
  constructor(limit, windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.map = new Map();
  }
  hit(key, now = Date.now()) {
    let e = this.map.get(key);
    if (!e || now - e.start >= this.windowMs) { e = { start: now, n: 0 }; this.map.set(key, e); }
    e.n++;
    return e.n <= this.limit ? 0 : Math.ceil((e.start + this.windowMs - now) / 1000);
  }
  sweep(now = Date.now()) {
    for (const [k, e] of this.map) if (now - e.start >= this.windowMs) this.map.delete(k);
  }
}
