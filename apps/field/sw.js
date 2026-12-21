const cache = "rfid-field-3";
const files = [
  "/field/",
  "/field/field.js",
  "/field/reader.js",
  "/style.css",
  "/common.js",
  "/logo.png",
  "/auth-ui/form.js",
  "/auth-ui/form.css",
  "/auth-ui/logo.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cache)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("rfid-field-") && key !== cache) await caches.delete(key);
    }
    await self.clients.claim();
  })()),
);
self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate" && new URL(event.request.url).pathname === "/field/") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/field/")));
    return;
  }
  if (files.includes(new URL(event.request.url).pathname))
    event.respondWith(
      caches.match(event.request).then((r) => r || fetch(event.request)),
    );
});
