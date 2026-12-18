const CACHE = "montour-v14";
const ASSETS = ["./", "./index.html", "./styles.css?v=14", "./app.js?v=14", "./config.js?v=14",
  "./manifest.webmanifest?v=14", "./icons/icon-180.png?v=14", "./icons/icon-192.png?v=14", "./icons/icon-512.png?v=14"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // API = réseau direct
  if (url.pathname.endsWith(".apk")) return; // APK = téléchargement direct, jamais en cache
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
