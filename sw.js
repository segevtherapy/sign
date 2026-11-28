/* עבודה בלי אינטרנט: כל קובצי האפליקציה נשמרים במכשיר */
const CACHE = "signdocs-v2";
const FILES = [
  "./", "index.html", "style.css", "app.js", "detect.js", "pdfout.js", "manifest.webmanifest",
  "lib/pdf.min.js", "lib/pdf.worker.min.js", "lib/pdf-lib.min.js", "lib/fontkit.umd.min.js",
  "fonts/Rubik.ttf", "fonts/Rubik-Regular.ttf", "fonts/FrankRuhlLibre.ttf",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // קודם רשת (כדי לקבל עדכונים), ובלי אינטרנט – מהמטמון שבמכשיר
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
