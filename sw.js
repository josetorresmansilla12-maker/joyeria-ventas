// Service worker de la app de la joyería.
// Estrategia: "red primero, caché como respaldo" — así la app instalada
// siempre muestra la versión más nueva cuando hay internet, y el caché
// solo se usa si el teléfono está sin conexión. Evita quedar "pegado"
// en una versión vieja después de una actualización.

var CACHE_NAME = "joyeria-cache-v6";
var CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./js/constants.js",
  "./js/utils.js",
  "./js/storage.js",
  "./js/undo.js",
  "./js/photos.js",
  "./js/whatsapp.js",
  "./js/migrations.js",
  "./js/tabs.js",
  "./js/inventory-link.js",
  "./js/trash.js",
  "./js/known-names.js",
  "./js/inventory-picker.js",
  "./js/ventas.js",
  "./js/abonos.js",
  "./js/client-debts.js",
  "./js/inventario.js",
  "./js/pending-photos.js",
  "./js/estadisticas.js",
  "./js/alerts.js",
  "./js/search.js",
  "./js/backup.js",
  "./js/sync.js",
  "./js/informe.js",
  "./js/sale-receipt.js",
  "./js/main.js"
];

self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(CORE_ASSETS);
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (key) { return key !== CACHE_NAME; })
          .map(function (key) { return caches.delete(key); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request)
      .then(function (response) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(event.request, copy);
        });
        return response;
      })
      .catch(function () {
        return caches.match(event.request);
      })
  );
});
