// Serves the web app (../app) so one address gives you the app and the API.
import fs from "node:fs";
import path from "node:path";
import { appHtmlHeaders } from "./pages.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
};

export function createStatic(rootDir) {
  const root = path.resolve(rootDir);
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
  const exists = fs.existsSync(path.join(root, "index.html"));

  function resolveSafe(pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { return null; }
    if (decoded.includes("\0") || decoded.includes("\\")) return null;
    const segments = decoded.split("/").filter(Boolean);
    // No hidden files or folders (.git, .env ...) and no ".." anywhere.
    if (segments.some((s) => s.startsWith("."))) return null;
    const full = path.resolve(root, ...segments);
    if (full !== root && !full.startsWith(rootPrefix)) return null;
    return full;
  }

  function statFile(full) {
    try {
      let st = fs.statSync(full);
      if (st.isDirectory()) { full = path.join(full, "index.html"); st = fs.statSync(full); }
      return st.isFile() ? { full, st } : null;
    } catch { return null; }
  }

  /** Returns true when it answered the request. */
  function serve(req, res, url) {
    if (!exists || (req.method !== "GET" && req.method !== "HEAD")) return false;
    const full = resolveSafe(url.pathname);
    if (!full) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Not found");
      return true;
    }
    let found = statFile(full);
    // Single-page app: unknown paths without a file extension get the app itself.
    if (!found && !path.extname(full) && String(req.headers.accept || "").includes("text/html")) {
      found = statFile(path.join(root, "index.html"));
    }
    if (!found) return false;

    const ext = path.extname(found.full).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";
    const etag = `W/"${found.st.size.toString(16)}-${Math.floor(found.st.mtimeMs).toString(16)}"`;
    const headers = {
      "Content-Type": type,
      ETag: etag,
      "Last-Modified": found.st.mtime.toUTCString(),
      // Always re-check so app updates show up right away; the ETag keeps it cheap.
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
      ...(ext === ".html" || ext === ".htm" ? appHtmlHeaders() : {}),
    };
    if (path.basename(found.full) === "sw.js") headers["Service-Worker-Allowed"] = "/";
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    headers["Content-Length"] = found.st.size;
    res.writeHead(200, headers);
    if (req.method === "HEAD") { res.end(); return true; }
    const stream = fs.createReadStream(found.full);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return true;
  }

  return { serve, root, available: exists };
}
