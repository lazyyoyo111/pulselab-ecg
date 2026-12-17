"use strict";

const cacheName = "pulselab-3.0.0-r3";
const shell = [
  "./index.html", "./manifest.webmanifest", "./data/home.js", "./src/pulse.svg",
  ...["styles","studio","clinic","lab","records","theme","pulse"].map(file => "./src/" + file + ".css"),
  ...["assets","desk","app","workshop","engine","charts","learning","heart","heart-renderer","studio"].map(file => "./src/" + file + ".js"),
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("pulselab-") && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if(request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const relative = url.pathname.slice(scope.pathname.length);
  if(request.mode !== "navigate" && !/^(?:src|vendor|data)\//.test(relative)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.mode === "navigate" && ["","index.html"].includes(relative)) {
      return await cache.match("./index.html") || fetch(request);
    }
    const cached = await cache.match(request);
    if(cached)return cached;
    const response = await fetch(request);
    if(response.ok && request.mode !== "navigate")await cache.put(request,response.clone());
    return response;
  })());
});
