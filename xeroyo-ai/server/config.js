// Settings come only from environment variables (and an optional .env file).
// Never put real passwords or keys in this file.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Tiny .env reader: KEY=VALUE lines, # comments, optional quotes. Never overrides real env vars. */
export function loadDotEnv(file = path.join(SERVER_DIR, ".env"), env = process.env) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return false; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let [, key, value] = m;
    if (/^"(.*)"$/s.test(value)) value = value.slice(1, -1).replace(/\\n/g, "\n").replace(/\\"/g, '"');
    else if (/^'(.*)'$/s.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    if (env[key] === undefined) env[key] = value;
  }
  return true;
}

const truthy = (v) => /^(1|true|yes|on)$/i.test(String(v ?? "").trim());
const falsy = (v) => /^(0|false|no|off)$/i.test(String(v ?? "").trim());

export function readConfig(env = process.env) {
  const dataDir = path.resolve(env.DATA_DIR || path.join(SERVER_DIR, "data"));
  return {
    port: env.PORT !== undefined && env.PORT !== "" && Number.isInteger(Number(env.PORT)) ? Number(env.PORT) : 8787,
    host: env.HOST || "0.0.0.0",
    publicUrl: (env.PUBLIC_URL || "").trim().replace(/\/+$/, ""),
    dataDir,
    databaseUrl: (env.DATABASE_URL || "").trim(),
    secret: (env.SECRET || "").trim(),
    aiPublic: truthy(env.AI_PUBLIC),
    serveApp: !falsy(env.SERVE_APP),
    appDir: path.resolve(env.APP_DIR || path.join(SERVER_DIR, "..", "app")),
    // Light limit for sign-in style requests only (register/login/forgot/verify/reset).
    authRatePerMin: Number(env.AUTH_RATE_PER_MIN) || 60,
    // How many proxies sit in front of the server (Render, Fly, nginx...). 0 = use the socket address.
    trustProxy: env.TRUST_PROXY === undefined ? 1 : Math.max(0, Number(env.TRUST_PROXY) || 0),
    logRequests: truthy(env.LOG_REQUESTS),
  };
}

/** Returns SECRET, or creates one and stores it in DATA_DIR/secret (mode 600). */
export function ensureSecret(dataDir, given) {
  if (given) return given;
  const file = path.join(dataDir, "secret");
  try {
    const s = fs.readFileSync(file, "utf8").trim();
    if (s.length >= 32) return s;
  } catch { /* create below */ }
  fs.mkdirSync(dataDir, { recursive: true });
  const s = crypto.randomBytes(48).toString("base64url");
  fs.writeFileSync(file, s + "\n", { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* not supported everywhere */ }
  return s;
}

export function readVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(SERVER_DIR, "package.json"), "utf8")).version || "0.0.0"; }
  catch { return "0.0.0"; }
}
