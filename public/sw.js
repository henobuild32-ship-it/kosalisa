// Service Worker Kosalisa - offline-first, mise a jour progressive
// (c) HenoBuild Entreprise - Tous droits reserves.
const VERSION = "kosalisa-v3";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const ASSET_CACHE = `${VERSION}-assets`;
const IS_LOCAL_PREVIEW = ["localhost", "127.0.0.1"].includes(self.location.hostname);

const CORE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/logo.webp",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then(async (cache) => {
        await Promise.allSettled(CORE_ASSETS.map((asset) => cache.add(asset)));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

// Clic sur une notification push : deep link garanti vers l'ecran exact (?tab=),
// jamais l'accueil. Focus l'app existante ou en ouvre une nouvelle.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data && event.notification.data.url ? event.notification.data.url : "/?tab=activities";
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          client.postMessage({ type: "KOSALISA_DEEPLINK", url: target });
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "Vous avez une nouvelle notification." };
  }
  const data = payload && typeof payload === "object" ? payload : {};
  const title = typeof data.title === "string" ? data.title : "Kosalisa";
  const options = {
    body: typeof data.body === "string" ? data.body : "Vous avez une nouvelle notification.",
    icon: typeof data.icon === "string" ? data.icon : "/icons/icon-192.png",
    badge: typeof data.badge === "string" ? data.badge : "/icons/icon-192.png",
    tag: typeof data.tag === "string" ? data.tag : "kosalisa",
    data: data.data && typeof data.data === "object" ? data.data : { url: "/?tab=activities" },
    vibrate: Array.isArray(data.vibrate) ? data.vibrate : [40],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    /\.(png|jpg|jpeg|webp|svg|woff2?|ttf|ico)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // En aperçu local, laisse Next.js servir le HMR et les réponses dynamiques.
  // Le worker reste actif pour tester les abonnements et événements push.
  if (IS_LOCAL_PREVIEW) return;
  if (req.method !== "GET") return; // Les POST partent du reseau ou de la file offline cote client

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API : reseau d'abord, jamais de contenu HTML en fallback
  if (url.pathname.startsWith("/api/")) {
    const isPublicRead =
      url.pathname === "/api/cars" ||
      url.pathname === "/api/geo/search" ||
      url.pathname === "/api/rides/pois";
    if (isPublicRead) {
      const network = fetch(req)
        .then(async (res) => {
          if (res.ok) {
            const cache = await caches.open(ASSET_CACHE);
            await cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => null);
      event.waitUntil(network.then(() => undefined));
      event.respondWith(
        caches.open(ASSET_CACHE).then(async (cache) => {
          const cached = await cache.match(req);
          if (cached) {
            return cached;
          }
          return (await network) || new Response(JSON.stringify({ error: "offline", cached: false }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        })
      );
      return;
    }
    event.respondWith(
      fetch(req)
        .then((res) => res)
        .catch(() =>
          new Response(JSON.stringify({ error: "offline" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          })
        )
    );
    return;
  }

  // Assets statiques : cache d'abord (immutables)
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
        )
      )
    );
    return;
  }

  // Navigations / pages : reseau d'abord, fallback cache puis shell "/"
  event.respondWith(
    fetch(req)
      .then((res) => {
        caches.open(PAGE_CACHE).then((cache) => {
          if (res.ok) cache.put(req, res.clone());
        });
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(PAGE_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const shell = await caches.open(STATIC_CACHE);
        return (await shell.match("/")) || Response.error();
      })
  );
});
