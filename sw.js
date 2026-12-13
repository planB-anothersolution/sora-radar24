// オフライン用サービスワーカー
// ・アプリ本体と内蔵地図は最初に保存 → 電波が無くても開ける
// ・OpenStreetMapのタイルは「見たものだけ」保存（一括ダウンロードはOSMの利用規約で禁止のため）
// ・機体データ(API)は保存しない（古い位置を見せないため）
const APP = 'sr-app-v11';
const TILES = 'sr-tiles';
const MAX_TILES = 3000;
const SHELL = ['./', 'index.html', 'app.js', 'airlines.js', 'airports.js', 'lib/leaflet.js', 'lib/leaflet.css', 'lib/Leaflet.GoogleMutant.js',
  'data/land.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  if (url.hostname === 'tile.openstreetmap.org') {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(async r => {
        if (r.ok) { await c.put(e.request, r.clone()); trim(c); }
        return r;
      }).catch(() => hit || new Response('', { status: 504 }));
      return hit || net;
    }));
    return;
  }

  if (url.origin === location.origin && url.pathname.includes('/proxy/')) return;   // 中継はそのまま通す
  if (url.origin === location.origin) {
    // 本体：ネット優先（更新を拾う）、だめなら保存分
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) caches.open(APP).then(c => c.put(e.request, r.clone()));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});

let trimming = false;
async function trim(c) {
  if (trimming) return; trimming = true;
  try { const ks = await c.keys(); for (let i = 0; i < ks.length - MAX_TILES; i++) await c.delete(ks[i]); }
  finally { trimming = false; }
}
