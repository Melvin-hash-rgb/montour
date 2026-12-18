const CACHE = "montour-v27";
const ASSETS = ["./", "./index.html", "./styles.css?v=27", "./app.js?v=27", "./config.js?v=27",
  "./manifest.webmanifest?v=27", "./icons/icon-180.png?v=27", "./icons/icon-192.png?v=27", "./icons/icon-512.png?v=27"];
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
  /* Fichiers versionnés (?v=27) : cache d'abord, zéro retéléchargement.
     C'est ce qui rend l'ouverture et le défilement rapides. */
  if (url.search.includes("v=")) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    })));
    return;
  }
  /* Page elle-même : réseau d'abord (nouvelle version vue vite), cache en secours. */
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
