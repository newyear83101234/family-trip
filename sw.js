// 有網路就用最新的；沒網路才用上次存下來的頁面（行程與照片另外存在瀏覽器裡）
const C = "trip-shell";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !/\/(index\.html|app\.js|app\.css)?$/.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.open(C).then(x => x.match(e.request, { ignoreSearch: true })).then(r => r || Response.error())));
});
