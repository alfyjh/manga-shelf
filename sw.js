/* Offline shell for the manga shelf. Only this site's own files are cached.
   GitHub API calls (your data) and fonts are never cached here. */
const CACHE = "shelf-shell-v1";
const COVERS = "shelf-covers-v1";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "waterstones.png", "scifier.png", "amazon.png", "forbiddenplanet.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== COVERS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  // Cover pictures: keep a copy so they also show offline (AniList allows this site to read them).
  if (req.method === "GET" && url.hostname === "s4.anilist.co") {
    e.respondWith(caches.open(COVERS).then(async (c) => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      try {
        const res = await fetch(req.url, { mode: "cors", credentials: "omit" });
        if (res.ok) {
          c.put(req.url, res.clone());
          c.keys().then((ks) => { if (ks.length > 150) c.delete(ks[0]); });
        }
        return res;
      } catch (err) { return Response.error(); }
    }));
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // Network first, so a new version of the page shows up as soon as you are online; cache is the offline fallback.
  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("index.html")))
  );
});
