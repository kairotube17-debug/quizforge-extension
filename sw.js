const CACHE_NAME = "quizforge-pwa-v26";
const APP_ASSETS = [
  "./index.html",
  "./quizforge.html",
  "./theme-init.js",
  "./styles.css",
  "./streak-animations.css",
  "./streak-animations.js",
  "./quizforge.js",
  "./sync-merge.js",
  "./core-state.js",
  "./parser.js",
  "./app.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/sprites/manifest.json",
  "./assets/sprites/mario/idle.png",
  "./assets/sprites/mario/run1.png",
  "./assets/sprites/mario/run2.png",
  "./assets/sprites/mario/run3.png",
  "./assets/sprites/mario/jump.png",
  "./assets/sprites/mario/victory.png",
  "./assets/sprites/mario/qblock.png",
  "./assets/sprites/mario/qblock-empty.png",
  "./assets/sprites/mario/coin1.png",
  "./assets/sprites/mario/coin2.png",
  "./assets/sprites/mario/coin3.png",
  "./assets/sprites/mario/coin4.png",
  "./assets/sprites/hulk/drop.png",
  "./assets/sprites/hulk/smash1.png",
  "./assets/sprites/hulk/smash2.png",
  "./assets/sprites/hulk/roar.png",
  "./assets/sprites/spidey/swing.png",
  "./assets/sprites/spidey/webshoot.png",
  "./assets/sprites/spidey/land.png",
  "./assets/sprites/goku/idle.png",
  "./assets/sprites/goku/charge.png",
  "./assets/sprites/goku/fire.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith("quizforge-pwa-") && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cachedResponse = await cache.match(request);
      if (cachedResponse) return cachedResponse;
      throw error;
    }
  })());
});
