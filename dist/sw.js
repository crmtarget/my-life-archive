/* 오프라인 동작용 서비스 워커: 앱 화면 파일만 캐시하고, 기록 데이터는 다루지 않습니다. */
const CACHE = 'life-archive-v8';
const ASSETS = ['./', './index.html', './app.js', './desk.js', './interview.js', './style.css', './desk.css', './planner.css', './cover.js', './app.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// 캐시된 화면을 바로 보여 주고, 온라인이면 뒤에서 새 버전으로 갱신합니다.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const key = req.mode === 'navigate' ? './index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then(res => { if (res.ok) cache.put(key, res.clone()); return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
