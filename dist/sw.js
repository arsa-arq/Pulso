// Service worker de Pulso: guarda la aplicación para abrirla sin conexión.
// Estrategia: red primero y, si falla, la copia guardada. Así siempre se usa la última versión cuando hay conexión.
const cacheName = "pulso-v1.1.0";
const appFiles = [
  "./", "./index.html", "./style.css", "./manifest.webmanifest",
  "./js/app.js", "./js/model.js", "./js/storage.js", "./js/charts.js", "./js/dom.js",
  "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(appFiles)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith("pulso-") && key !== cacheName).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(request, copy));
    }
    return response;
  }).catch(async () => (await caches.match(request, { ignoreSearch: true })) ??
    (request.mode === "navigate" ? caches.match("./index.html") : Response.error())));
});
