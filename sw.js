const CACHE_NAME = "word-fit-shell-v33";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./pronunciation.js",
  "./heart-player.js",
  "./heart-admin.js",
  "./stepfit/core.js",
  "./stepfit/catalog.js",
  "./stepfit/store.js",
  "./stepfit/app.js",
  "./stepfit/admin.js",
  "./stepfit/style.css",
  "./wordfit/style.css",
  "./wordfit/ui.js",
  "./wordfit/library.js",
  "./wordfit/records.js",
  "./wordfit/review.js",
  "./wordfit/activity.js",
  "./wordfit/history.js",
  "./wordfit/history.css",
  "./fit/core.js",
  "./fit/materials.js",
  "./fit/school.js",
  "./fit/library.js",
  "./fit/library.css",
  "./fit/passages.js",
  "./fit/passage-convert.js",
  "./fit/passage-store.js",
  "./fit/listening.js",
  "./fit/grammar.js",
  "./fit/structure.js",
  "./fit/structure-admin.js",
  "./fit/nav.js",
  "./fit/admin.js",
  "./fit/books.js",
  "./fit/style.css",
  "./stepfit/book.json",
  "./workbook/base-words.txt",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;
  // Never cache a preview or substitute its redirect for the main login page.
  if (requestUrl.pathname.startsWith(new URL("listening/", self.registration.scope).pathname)) return;
  if (requestUrl.pathname.startsWith(new URL("grammar/", self.registration.scope).pathname)) return;
  if (requestUrl.pathname.startsWith(new URL("structure/", self.registration.scope).pathname)) return;
  const workbook = new URL("workbook", self.registration.scope).pathname;
  if (requestUrl.pathname === workbook || requestUrl.pathname.startsWith(workbook + "/")) return;

  // New releases must not keep running an older cached audio player.
  if (/\/(?:pronunciation|heart-player|heart-admin)\.js$|\/(?:stepfit|wordfit|fit)\/[^/]+\.(?:js|css|json)$/.test(requestUrl.pathname)) {
    event.respondWith(
      fetch(request).then(async response => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }).catch(() => caches.match(request))
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});
