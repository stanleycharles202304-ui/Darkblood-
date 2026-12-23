// Xeroyo service worker: keeps the app itself available offline.
// The AI models are cached separately by the AI engine.
const VERSION = "xeroyo-v3.1.2";
const SHELL = [
  "./",
  "app.js",
  "brain.js","remember.js","device.js","project.js","calculator.js","clip.js","cpu.js","accounts.js","sync.js","connection.js",
  "icons/apple-touch-icon.png",
  "icons/aurora.jpg",
  "icons/car.jpg",
  "icons/favicon-32.png",
  "icons/fox.jpg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/lake.webp",
  "icons/maskable-512.png",
  "icons/start-code.webp",
  "icons/start-ideas.webp",
  "icons/start-picture.webp",
  "icons/start-write.webp",
  "icons/sunset.webp",
  "index.html",
  "manifest.webmanifest",
  "profile.js",
  "research.js",
  "streams.js",
  "styles.css",
  "vendor/highlight.js",
  "vendor/icons.js",
  "vendor/inter.woff2",
  "vendor/jetbrains-mono.woff2",
  "vendor/manrope.woff2",
  "vendor/marked.esm.js",
  "vendor/purify.es.js",
  "vendor/web-llm.js",
  "vendor/wllama.js",
  "vendor/wllama-compat.wasm","vendor/wllama.wasm"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("xeroyo-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first for the app's own files (so updates arrive), cache as the offline fallback.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});