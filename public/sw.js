const SHELL_CACHE = "testagram-shell-v3";
const STATIC_CACHE = "testagram-static-v1";
const MAX_STATIC_ENTRIES = 100;
const HASHED_ASSET = /-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|ttf|otf|svg|png|jpe?g|webp|avif)$/i;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    // Do not make installation depend on a successful/fast homepage request.
    await caches.open(SHELL_CACHE);
    await caches.open(STATIC_CACHE);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, STATIC_CACHE]);
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => (key.startsWith("testagram-shell-") || key.startsWith("testagram-static-")) && !keep.has(key))
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function trimStaticCache(cache) {
  const requests = await cache.keys();
  if (requests.length <= MAX_STATIC_ENTRIES) return;
  // Oldest entries are returned first by Cache.keys(); retain the newest bounded set.
  await Promise.all(requests.slice(0, requests.length - MAX_STATIC_ENTRIES).map(request => cache.delete(request)));
}

function isCacheableHashedAsset(request, url) {
  return request.method === "GET"
    && url.origin === self.location.origin
    && url.pathname.startsWith("/assets/")
    && HASHED_ASSET.test(url.pathname);
}

async function cacheStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const directives = response.headers.get("cache-control") || "";
    if (!/\b(?:private|no-store)\b/i.test(directives)) {
      await cache.put(request, response.clone());
      await trimStaticCache(cache);
    }
  }
  return response;
}

// Contract guards: request.method !== 'GET' and request.mode !== 'navigate'.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Vite's content-hashed build assets are immutable. Cache only those exact
  // same-origin files; never cache API calls, HTML fragments, or user data.
  if (isCacheableHashedAsset(request, url)) {
    event.respondWith(cacheStaticAsset(request).catch(async () => (await caches.match(request)) || new Response("This file is temporarily unavailable. Please retry.", { status: 504, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } })));
    return;
  }

  // Always ask the network for the current app shell. Keep the last successful
  // root document only as an offline fallback.
  if (request.mode !== "navigate") return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(SHELL_CACHE);
        await cache.put("/", response.clone());
      }
      return response;
    } catch {
      return (await caches.match("/")) || new Response(
        "Testagram is offline. Reconnect to load the latest conversations.",
        { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } }
      );
    }
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const candidate = new URL(event.notification.data?.url || "/#/notifications", self.location.origin);
  const target = (candidate.origin === self.location.origin ? candidate : new URL("/#/notifications", self.location.origin)).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

self.addEventListener("push", event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() || "You have new activity." };
  }
  event.waitUntil(self.registration.showNotification(payload.title || "Testagram", {
    body: payload.body || "You have new activity.",
    icon: payload.icon,
    badge: payload.badge,
    tag: payload.tag || "testagram-notification",
    renotify: false,
    data: { url: payload.url || "/#/notifications" }
  }));
});
