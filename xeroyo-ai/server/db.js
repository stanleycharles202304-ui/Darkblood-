// One small async storage interface over SQLite (built-in node:sqlite, default)
// or Postgres (when DATABASE_URL is set). Queries are written with `?`
// placeholders; they are turned into $1, $2... for Postgres.
//
//   const db = await openDb({ dataDir, databaseUrl });
//   await db.get(sql, params)  -> first row or undefined
//   await db.all(sql, params)  -> rows
//   await db.run(sql, params)  -> { changes }
//   await db.close()
import fs from "node:fs";
import path from "node:path";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_lc TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    emails_on INTEGER NOT NULL DEFAULT 1,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at BIGINT NOT NULL,
    last_seen BIGINT NOT NULL,
    client TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS reset_codes (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_sends (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    kind TEXT NOT NULL,
    sent_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS email_sends_email ON email_sends(email, sent_at)`,
  `CREATE TABLE IF NOT EXISTS login_failures (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS login_failures_user ON login_failures(user_id, at)`,
  `CREATE TABLE IF NOT EXISTS chats (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    updated_at BIGINT NOT NULL,
    server_at BIGINT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    data TEXT,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS chats_user_server ON chats(user_id, server_at)`,
  `CREATE TABLE IF NOT EXISTS prefs (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    updated_at BIGINT NOT NULL,
    server_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
];

const normParam = (v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

export async function openDb({ dataDir, databaseUrl }) {
  const db = databaseUrl ? await openPostgres(databaseUrl) : await openSqlite(dataDir);
  for (const sql of SCHEMA) await db.run(sql);
  await db.run(
    "INSERT INTO meta (key, value) VALUES ('schema', '1') ON CONFLICT (key) DO NOTHING",
  );
  return db;
}

/** True when the error is a unique-constraint violation (both databases). */
export function isUniqueError(err) {
  return err?.code === "23505" || /UNIQUE constraint failed/i.test(err?.message || "");
}

async function openSqlite(dataDir) {
  // node:sqlite prints an "experimental" warning on Node 22; hide only that one.
  const origEmit = process.emitWarning;
  process.emitWarning = function (warning, ...rest) {
    const text = typeof warning === "string" ? warning : warning?.message;
    if (/SQLite is an experimental feature/i.test(text || "")) return;
    return origEmit.call(process, warning, ...rest);
  };
  let DatabaseSync;
  try { ({ DatabaseSync } = await import("node:sqlite")); }
  finally { process.emitWarning = origEmit; }

  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "xeroyo.db");
  const conn = new DatabaseSync(file);
  conn.exec("PRAGMA journal_mode = WAL");
  conn.exec("PRAGMA synchronous = NORMAL");
  conn.exec("PRAGMA foreign_keys = ON");
  conn.exec("PRAGMA busy_timeout = 5000");

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = conn.prepare(sql); cache.set(sql, s); }
    return s;
  };
  return {
    kind: "sqlite",
    file,
    async get(sql, params = []) { return stmt(sql).get(...params.map(normParam)); },
    async all(sql, params = []) { return stmt(sql).all(...params.map(normParam)); },
    async run(sql, params = []) {
      const r = stmt(sql).run(...params.map(normParam));
      return { changes: Number(r.changes) };
    },
    async close() { cache.clear(); conn.close(); },
  };
}

async function openPostgres(url) {
  const pg = (await import("pg")).default;
  pg.types.setTypeParser(20, (v) => (v === null ? null : Number.parseInt(v, 10))); // BIGINT -> number
  const ssl = /sslmode=(require|verify)/i.test(url) || /^(1|true)$/i.test(process.env.PGSSL || "")
    ? { rejectUnauthorized: !/^(0|false)$/i.test(process.env.PGSSL_VERIFY || "true") }
    : undefined;
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX) || 10, ssl });
  pool.on("error", (err) => console.error(`[db] idle client error: ${err.message}`));
  const toPg = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
  const q = (sql, params = []) => pool.query(toPg(sql), params.map(normParam));
  await q("SELECT 1");
  return {
    kind: "postgres",
    async get(sql, params) { return (await q(sql, params)).rows[0]; },
    async all(sql, params) { return (await q(sql, params)).rows; },
    async run(sql, params) { return { changes: (await q(sql, params)).rowCount ?? 0 }; },
    async close() { await pool.end(); },
  };
}
