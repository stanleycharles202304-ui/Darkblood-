// Xeroyo service worker: keeps the app itself available offline.
const VERSION = "xeroyo-v3.2.0";
const SHELL = [
  "./",
  "app.js",
  "brain.js","tools.js","pictures.js","work.js","guide.js","merge.js","remember.js","device.js","project.js","calculator.js","clip.js","accounts.js","sync.js","connection.js",
  "vendor/katex.js","kit.js","features.js","explore.js","preview.js","preview-frame.html",
  "explore/icons.js","explore/ui.js","explore/writing.js","explore/quiz.js","explore/study.js","explore/chess.js","explore/chess-worker.js","explore/trivia-set.js","explore/games.js","explore/bricks.js","explore/notify.js","explore/reminders.js","explore/timer.js","explore/living.js","explore/home.js","explore/character.js","explore/addons.js","explore/usage.js","explore/tour.js","explore/explore.css",
  "call.js","call.css","call-mic.js",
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
  "vendor/purify.es.js"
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