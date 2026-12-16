const prefix = "words-game-static-";
const cacheName = prefix + "v1";
const offline = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.add(new Request(offline, { cache: "reload", credentials: "omit", redirect: "error" }))
  ));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const accept = request.headers.get("Accept") || "";
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/i.test(url.pathname) ||
      request.headers.has("RSC") || url.searchParams.has("_rsc") ||
      /text\/(event-stream|x-component)/i.test(accept)) return;

  if (request.mode === "navigate" && request.destination === "document") {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.match(offline, { cacheName })) || Response.error()
    ));
    return;
  }

  if (!url.search && /^\/_next\/static\/(chunks|media)\/[\w.~/-]+\.(js|css|woff2)$/.test(url.pathname)) {
    event.respondWith(loadStatic(request));
  }
});

async function loadStatic(request) {
  const cache = await caches.open(cacheName).catch(() => null);
  const cached = await cache?.match(request).catch(() => null);
  if (cached) return cached;
  const response = await fetch(request);
  const policy = response.headers.get("Cache-Control") || "";
  const type = response.headers.get("Content-Type") || "";
  if (cache && response.status === 200 && !response.redirected &&
      /immutable/i.test(policy) && !/private|no-store/i.test(policy) &&
      /^(text\/(css|javascript)|application\/javascript|font\/woff2)\b/i.test(type)) {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}
