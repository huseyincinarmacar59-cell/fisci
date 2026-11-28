// Fişçi service worker — uygulama dosyalarını önbelleğe alır (çevrimdışı açılış)
const CACHE = "fisci-v7";
const V = "?v=7";
const SHELL = ["./", "index.html", "style.css" + V, "js/app.js" + V, "js/parser.js" + V, "js/store.js" + V, "js/ocr.js" + V, "js/icons.js" + V, "js/insights.js" + V, "js/vault.js" + V,
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "vendor/tesseract/tesseract.min.js", "vendor/tesseract/worker.min.js", "vendor/tesseract/worker-shim.js", "vendor/tesseract/tur-data.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Kendi dosyalarımız: önce ağ, olmazsa önbellek (güncellemeler hemen gelsin)
  if (url.origin === location.origin) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then(r => {
      const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r;
    }).catch(() => caches.match(req).then(r => r || caches.match("index.html"))));
    return;
  }
  // CDN (Tesseract, fontlar): önce önbellek
  if (/jsdelivr|gstatic|googleapis/.test(url.host)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
