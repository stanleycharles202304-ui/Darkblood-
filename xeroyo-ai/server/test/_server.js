// Test helpers: start a real server process on a random port with a temp
// DATA_DIR and EMAIL_PREVIEW_DIR, plus a tiny SSE reader.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function startServer(extraEnv = {}, { preview = true } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "xeroyo-test-"));
  const dataDir = path.join(tmp, "data");
  const previewDir = path.join(tmp, "mail");
  // A clean environment: no real email/AI settings ever leak into tests.
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME || tmp,
    NODE_ENV: "test",
    PORT: "0",
    HOST: "127.0.0.1",
    DATA_DIR: dataDir,
    AUTH_RATE_PER_MIN: "100000",
    TRUST_PROXY: "0",
    ...(preview ? { EMAIL_PREVIEW_DIR: previewDir } : {}),
    // Set TEST_DATABASE_URL=postgres://... to run the whole suite against Postgres.
    ...(process.env.TEST_DATABASE_URL ? { DATABASE_URL: process.env.TEST_DATABASE_URL } : {}),
    ...extraEnv,
  };
  const child = spawn(process.execPath, ["index.js"], { cwd: SERVER_DIR, env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stderr.on("data", (d) => { err += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start\n${out}\n${err}`)), 15_000);
    child.stdout.on("data", (d) => {
      out += d;
      const m = out.match(/listening on port (\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited ${code}\n${out}\n${err}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  return {
    base, port, tmp, dataDir, previewDir, child,
    logs: () => out + err,
    async stop() {
      if (child.exitCode === null) {
        const done = new Promise((r) => child.once("exit", r));
        child.kill("SIGTERM");
        await done;
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

/** fetch wrapper returning { status, headers, body (parsed JSON or text) } */
export function api(base) {
  return async function call(method, p, { body, token, client, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (body !== undefined && !raw) h["Content-Type"] = "application/json";
    if (token) h.Authorization = `Bearer ${token}`;
    if (client) h["X-Client-Id"] = client;
    const res = await fetch(base + p, { method, headers: h, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, body: parsed, text };
  };
}

/** Raw HTTP GET that does NOT normalise the path (for traversal tests). */
export function rawGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, (res) => {
      let data = "";
      res.on("data", (d) => { data += d; });
      res.on("end", () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Opens an SSE stream; returns { events, next(name, ms), close() }. */
export async function openEvents(base, { token, client, useHeader = false }) {
  const ac = new AbortController();
  const qs = new URLSearchParams({ ...(useHeader ? {} : { token }), ...(client ? { client } : {}) });
  const res = await fetch(`${base}/api/events?${qs}`, {
    signal: ac.signal,
    headers: useHeader ? { Authorization: `Bearer ${token}` } : {},
  });
  const events = [];
  const waiters = [];
  let ended = false;
  const flush = () => {
    for (const w of [...waiters]) {
      const idx = events.findIndex((e, i) => i >= w.from && e.event === w.name);
      if (idx !== -1) { waiters.splice(waiters.indexOf(w), 1); clearTimeout(w.timer); w.resolve(events[idx]); }
    }
  };
  if (res.status === 200) {
    (async () => {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) !== -1) {
            const block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            let name = "message";
            const data = [];
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) name = line.slice(6).trim();
              else if (line.startsWith("data:")) data.push(line.slice(5).trim());
            }
            if (!data.length) continue;
            events.push({ event: name, data: JSON.parse(data.join("\n")), at: Date.now() });
            flush();
          }
        }
      } catch { /* aborted */ }
      ended = true;
    })();
  }
  return {
    status: res.status,
    contentType: res.headers.get("content-type"),
    events,
    get ended() { return ended; },
    /** Waits for the next event called `name` that arrives after this call (or already arrived after index `from`). */
    next(name, ms = 1000, from = events.length) {
      return new Promise((resolve, reject) => {
        const w = { name, from, resolve, timer: setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error(`no "${name}" event within ${ms} ms`)); }, ms) };
        waiters.push(w);
        flush();
      });
    },
    close() { ac.abort(); },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Newest reset code written by the email preview transport. */
export function latestPreview(previewDir, to) {
  const files = fs.existsSync(previewDir) ? fs.readdirSync(previewDir).filter((f) => f.endsWith(".json")).sort() : [];
  const mine = files.filter((f) => !to || JSON.parse(fs.readFileSync(path.join(previewDir, f), "utf8")).to === to);
  if (!mine.length) return null;
  const json = path.join(previewDir, mine[mine.length - 1]);
  const data = JSON.parse(fs.readFileSync(json, "utf8"));
  const html = fs.readFileSync(json.replace(/\.json$/, ".html"), "utf8");
  const emlPath = json.replace(/\.json$/, ".eml");
  const eml = fs.existsSync(emlPath) ? fs.readFileSync(emlPath, "utf8") : "";
  return { ...data, html, eml, count: files.length };
}
