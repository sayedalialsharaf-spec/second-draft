// Keeps a copy of AI313's own files on the device, so it opens and works without a connection.
// It always tries the internet first, so people get updates as soon as they're online.
// It only stores the app's files. What people type never leaves the page and is never stored here.

const CACHE = "ai313";
const FILES = [
  "./",
  "index.html",
  "style.css",
  "rules.js",
  "rewrites.js",
  "samples.js",
  "detector.js",
  "rewriter.js",
  "docreader.js",
  "docwriter.js",
  "ui.js",
  "check-view.js",
  "rewrite-view.js",
  "app.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        // A fresh copy replaces the stored one, so the offline version stays up to date.
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request, { ignoreSearch: true })
          .then((stored) => stored || (request.mode === "navigate" ? caches.match("index.html") : undefined))
          .then((stored) => stored || Response.error())
      )
  );
});
