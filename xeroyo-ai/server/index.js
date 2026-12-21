#!/usr/bin/env node
// Xeroyo server entry point:  npm start   (settings: environment variables or a .env file)
import { loadDotEnv } from "./config.js";

loadDotEnv();

const { createXeroyoServer } = await import("./server.js");

let app;
try {
  app = await createXeroyoServer();
} catch (err) {
  console.error(`Xeroyo server could not start: ${err?.message || err}`);
  process.exit(1);
}

const { server, config } = app;
server.listen(config.port, config.host, () => {
  const { port } = server.address();
  const db = app.db.kind === "postgres" ? "Postgres" : `SQLite (${app.db.file})`;
  console.log(`Xeroyo server listening on port ${port}`);
  console.log(`  database: ${db}`);
  console.log(`  email:    ${app.emailConfigured() ? "ready" : "not set up (forgot password answers 503)"}`);
  console.log(`  ai:       ${app.aiConfigured() ? "ready" : "not set up"}`);
  console.log(`  web app:  ${config.serveApp ? `served from ${config.appDir}` : "off"}`);
  if (!config.publicUrl) console.log("  note: set PUBLIC_URL so links in emails use your real https address");
});

let stopping = false;
async function stop(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: shutting down`);
  const force = setTimeout(() => process.exit(0), 5000);
  force.unref();
  try { await app.close(); } catch (e) { console.error(`shutdown: ${e.message}`); }
  process.exit(0);
}
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
process.on("unhandledRejection", (err) => console.error(`[error] unhandled rejection: ${err?.message || err}`));
