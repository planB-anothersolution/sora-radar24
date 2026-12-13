/* そらレーダー24 v1.2 — 本体 */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('sr.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sr.' + k, JSON.stringify(v)); } catch {} },
};
const RAD = Math.PI / 180, R_KM = 6371;
const CAT = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
const APT = Object.fromEntries(AIRPORTS.map(a => [a[0], { code: a[0], name: a[1], lat: a[2], lon: a[3] }]));

/* ---------- 設定 ---------- */
const S = Object.assign({ proxy: '', src: 'auto', interval: 10, labels: false, base: 'osm', gkey: '', colorBy: 'cat', dark: true,
  from: 'HND', to: 'FUK', sim: false, cats: {}, off: {} }, store.get('settings', {}));
if (S.tiles === false && !store.get('migrated', false)) S.base = 'none';
store.set('migrated', true); delete S.tiles;
if (!store.get('m6', false)) { if (S.src !== 'demo') S.src = 'auto'; store.set('m6', true); }   // v1.2: 自動切り替えを標準に
const save = () => store.set('settings', S);
const IS_FILE = location.protocol === 'file:';   // ファイルを直接開いた状態（OSM・ライブ・オフライン保存が動かない）

/* ---------- 地理計算 ---------- */
function distKm(a, b) {
  const dφ = (b.lat - a.lat) * RAD, dλ = (b.lon - a.lon) * RAD;
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dλ / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
function bearing(a, b) {
  const φ1 = a.lat * RAD, φ2 = b.lat * RAD, dλ = (b.lon - a.lon) * RAD;
  const y = Math.sin(dλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
function move(p, brgDeg, km) {           // 地点pから方位brgへkm進んだ点
  const d = km / R_KM, b = brgDeg * RAD, φ1 = p.lat * RAD, λ1 = p.lon * RAD;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(b));
  const λ2 = λ1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: φ2 / RAD, lon: ((λ2 / RAD + 540) % 360) - 180 };
}
function gcPoint(a, b, f) {              // 大圏コース上の途中点
  const d = distKm(a, b) / R_KM; if (d < 1e-9) return { ...a };
  const φ1 = a.lat * RAD, λ1 = a.lon * RAD, φ2 = b.lat * RAD, λ2 = b.lon * RAD;
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}
const gcLine = (a, b, n = 64) => Array.from({ length: n + 1 }, (_, i) => { const p = gcPoint(a, b, i / n); return [p.lat, p.lon]; });
const compass = d => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(d / 45) % 8];

/* ---------- 地図 ---------- */
const map = L.map('map', { zoomControl: false, worldCopyJump: true, attributionControl: true })
  .setView(store.get('view', [35.6, 137.5]), store.get('zoom', 6));
map.attributionControl.setPrefix(false);
map.createPane('land').style.zIndex = 150;          // タイルの下に内蔵地図を敷く
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',   // crossOrigin: オフライン用に保存できる形で取得するため
  { maxZoom: 18, crossOrigin: true, attribution: '© OpenStreetMap contributors' });
// Googleマップ（公式のMaps JavaScript APIをLeafletの下に敷く。電波がない時は内蔵地図が見える）
const GDARK = [{ elementType: 'geometry', stylers: [{ color: '#14213a' }] }, { elementType: 'labels.text.fill', stylers: [{ color: '#8fa3c0' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b1220' }] }, { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a1626' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#22324d' }] }, { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2a3a58' }] }, { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#3d5a80' }] }];
let gLayer = null, gLoading = null, gErr = '';
function loadGoogle() {
  if (window.google && google.maps) return Promise.resolve();
  if (gLoading) return gLoading;
  gLoading = new Promise((ok, ng) => {
    window.gm_authFailure = () => { gErr = 'APIキーが拒否されました（キーの制限・課金設定を確認）'; renderMapNote(); };
    window.__srGoogle = ok;
    const sc = document.createElement('script');
    sc.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(S.gkey)}&language=ja&region=JP&loading=async&callback=__srGoogle`;
    sc.onerror = () => { gLoading = null; ng(new Error('load')); };
    document.head.appendChild(sc);
  });
  return gLoading;
}
async function setGoogle(type) {
  if (gLayer) { gLayer.remove(); gLayer = null; }
  if (!type) return;
  if (!S.gkey) { gErr = '設定でGoogleのAPIキーを入れてください'; renderMapNote(); return; }
  if (!navigator.onLine) { gErr = 'オフラインなので内蔵地図を表示中'; renderMapNote(); return; }
  try {
    await loadGoogle(); gErr = '';
    gLayer = L.gridLayer.googleMutant({ type, maxZoom: 20, styles: type === 'roadmap' && S.dark ? GDARK : [] }).addTo(map);
  } catch { gErr = 'Googleマップを読み込めませんでした'; }
  renderMapNote();
}
function renderMapNote() { const el = $('mapNote'); if (el) el.textContent = gErr; }
function applyMapStyle() {
  const osm = S.base === 'osm' && !IS_FILE;
  if (osm) tiles.addTo(map); else tiles.remove();
  const g = { groad: 'roadmap', gsat: 'satellite', ghyb: 'hybrid', gter: 'terrain' }[S.base];
  if (g !== applyMapStyle.g || S.dark !== applyMapStyle.d) { applyMapStyle.g = g; applyMapStyle.d = S.dark; setGoogle(IS_FILE ? null : g); }
  if (!g) { gErr = ''; renderMapNote(); }
  map.getContainer().classList.toggle('dark-tiles', S.dark && osm);
  map.getContainer().classList.toggle('labels', S.labels || map.getZoom() >= 9);
}
fetch('data/land.json').then(r => r.json()).then(g => {
  L.geoJSON(g, { pane: 'land', interactive: false,
    style: { color: '#3d5a80', weight: 1, fillColor: '#18283f', fillOpacity: 1 } }).addTo(map);
}).catch(() => {});
map.attributionControl.addAttribution('Natural Earth');

// 空港
document.head.insertAdjacentHTML('beforeend', `<style>
.apt{width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:2px;background:#0b1220;border:1.5px solid #8fb3ff}
.apt span{position:absolute;left:10px;top:-5px;font:600 10px system-ui;color:#8fb3ff;text-shadow:0 0 3px #000;white-space:nowrap;display:none}
.showapt .apt span{display:block}</style>`);
const aptLayer = L.layerGroup(AIRPORTS.map(a => L.marker([a[2], a[3]], { interactive: false, keyboard: false,
  icon: L.divIcon({ className: '', html: `<div class="apt"><span>${a[0]} ${a[1]}</span></div>`, iconSize: null }) }))).addTo(map);
map.on('zoomend', () => {
  map.getContainer().classList.toggle('showapt', map.getZoom() >= 7);
  applyMapStyle();
});
map.on('moveend', () => { const c = map.getCenter(); store.set('view', [c.lat, c.lng]); store.set('zoom', map.getZoom()); });

/* ---------- 機体 ---------- */
const planes = new Map();   // hex -> plane
let selected = null, query = '';
const svgPlane = c => `<svg viewBox="0 0 32 32"><path fill="${c}" stroke="#08101c" stroke-width="1.1" d="M16 1.5c1.3 0 2.1 1.5 2.1 3.2V12l11 6.2v3.1L18.1 18v6.1l3.2 2.6v2.6L16 27.8l-5.3 1.5v-2.6l3.2-2.6V18L2.9 21.3v-3.1L13.9 12V4.7c0-1.7.8-3.2 2.1-3.2z"/></svg>`;

function normalize(ac, now) {
  const ground = ac.alt_baro === 'ground';
  const alt = ground ? 0 : (typeof ac.alt_baro === 'number' ? ac.alt_baro : ac.alt_geom);
  const seen = ac.seen_pos ?? ac.seen ?? 0;
  return { hex: ac.hex, cs: (ac.flight || '').trim(), reg: ac.r || '', type: ac.t || '', lat: ac.lat, lon: ac.lon,
    alt, ground, gs: ac.gs ?? 0, trk: ac.track ?? ac.true_heading ?? ac.mag_heading ?? 0,
    vr: ac.baro_rate ?? ac.geom_rate ?? null, sq: ac.squawk || '', fixT: now - seen * 1000 };
}
// 高度の色：地上=灰、低い=オレンジ → 緑 → 青 → 高い=紫
const altColor = p => p.ground || p.alt == null ? '#8a94a3' : `hsl(${Math.round(20 + Math.min(1, Math.max(0, p.alt) / 40000) ** 0.6 * 280)} 85% 60%)`;
const colorOf = p => S.colorBy === 'alt' ? altColor(p) : CAT[p.cls.cat].color;
const altText = p => p.ground ? '地上' : p.alt == null ? '—' : p.alt >= 10000 ? 'FL' + Math.round(p.alt / 100) : Math.round(p.alt).toLocaleString() + 'ft';

function visible(p) {
  if (S.cats[p.cls.cat] === false) return false;
  if (p.cls.code && S.off[p.cls.code]) return false;
  if (query) {
    const hay = (p.cs + ' ' + p.cls.name + ' ' + p.reg + ' ' + p.type).toUpperCase();
    if (!hay.includes(query)) return false;
  }
  return true;
}

function upsert(d) {
  let p = planes.get(d.hex);
  if (!p) {
    p = { ...d, cls: classify(d.cs, d.reg) };
    const el = document.createElement('div'); el.className = 'plane';
    p.marker = L.marker([d.lat, d.lon], { icon: L.divIcon({ className: '', html: el, iconSize: null }), keyboard: false });
    p.el = el;
    p.marker.on('click', () => select(p.hex));
    planes.set(d.hex, p);
  } else {
    const csChanged = p.cs !== d.cs;
    Object.assign(p, d);
    if (csChanged) p.cls = classify(d.cs, d.reg);
  }
  p.el.innerHTML = svgPlane(colorOf(p)) + `<b>${esc(p.cs || p.reg || p.hex)}<small>${esc(altText(p))}</small></b>`;
  p.el.firstChild.style.transform = `rotate(${p.trk}deg)`;
  p.el.classList.toggle('sel', selected === p.hex);
  return p;
}

function removePlane(hex) {
  const p = planes.get(hex); if (!p) return;
  p.marker.remove(); planes.delete(hex);
  if (selected === hex) closeCard('info');
}

// 推測航法：最後に受信した位置から速度と方位で毎秒進める（オフラインでも動き続ける）
function tick() {
  const now = Date.now(), b = map.getBounds().pad(0.3);
  for (const p of planes.values()) {
    const age = (now - p.fixT) / 1000;
    if (age > 300) { removePlane(p.hex); continue; }
    const pos = p.ground || !p.gs ? p : move(p, p.trk, p.gs * 1.852 * Math.min(age, 180) / 3600);
    p.cur = pos;
    const show = visible(p) && b.contains([pos.lat, pos.lon]);
    if (show) {
      if (!map.hasLayer(p.marker)) p.marker.addTo(map);
      p.marker.setLatLng([pos.lat, pos.lon]);
      p.el.classList.toggle('stale', age > 60);
    } else if (map.hasLayer(p.marker)) p.marker.remove();
  }
  if (selected) { renderInfo(); drawSelRoute(); }
  renderCounts();
  if (me.on && !me.sim && me.rideHex && (!me.last || now - me.last.t > 30000)) rideFallback();
}

/* ---------- データ取得 ---------- */
// 各データ元は、ブラウザからの直接取得を断っているため「中継」を通す。
// 中継URLの決め方：設定に入れたURL → 同じサーバーの /proxy（server.py で開いた時） → 直接（たぶん失敗）
const UPSTREAM = { adsbfi: 'https://opendata.adsb.fi/api', adsblol: 'https://api.adsb.lol' };   // airplanes.live は無料では403のため外した
const PATHS = {
  adsblol: (lat, lon, nm) => `/v2/lat/${lat}/lon/${lon}/dist/${nm}`,
  adsbfi: (lat, lon, nm) => `/v2/lat/${lat}/lon/${lon}/dist/${nm}`,
};
let autoProxy = '';
// 公開版の中継（そらレーダー24のページからだけ使える設定）。設定で別の中継を入れればそちらが優先
const DEFAULT_PROXY = 'https://sora-relay.winactor-anothersolution.workers.dev';
const proxyBase = () => (S.proxy || autoProxy || (IS_FILE ? '' : DEFAULT_PROXY)).replace(/\/+$/, '');
const apiUrl = (src, path) => proxyBase() ? `${proxyBase()}/${src}${path}` : UPSTREAM[src] + path;
const SOURCES = Object.fromEntries(Object.keys(PATHS).map(k => [k, (lat, lon, nm) => apiUrl(k, PATHS[k](lat, lon, nm))]));
async function detectProxy() {               // server.py で開いていれば /proxy を自動で使う
  if (IS_FILE) return;
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 1500);
    const r = await fetch('proxy/ping', { signal: ctl.signal, cache: 'no-store' });
    if (r.ok && (await r.text()).trim() === 'ok') autoProxy = new URL('proxy', location.href).href;
  } catch {}
}
let fetchTimer = null, lastOk = 0, lastSrc = 'adsbfi';
const SRC_NAME = { adsbfi: 'adsb.fi', adsblol: 'adsb.lol' };

async function refresh() {
  clearTimeout(fetchTimer);
  if (document.hidden) { fetchTimer = setTimeout(refresh, 2000); return; }
  const center = me.on && me.follow && me.last ? me.last : (() => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; })();
  const ne = map.getBounds().getNorthEast();
  const nm = Math.min(250, Math.max(30, Math.round(distKm(center, { lat: ne.lat, lon: ne.lng }) / 1.852 + 20)));
  const now = Date.now();
  try {
    let list;
    if (S.src === 'demo') list = demoTraffic(now);
    else {
      if (!navigator.onLine) throw new Error('offline');
      // 自動：前回うまくいった方 → もう一方、の順に試す（1つあたり最大6秒）
      const order = S.src === 'auto' ? [lastSrc, ...Object.keys(PATHS).filter(k => k !== lastSrc)] : [S.src];
      let err;
      for (const src of order) {
        try {
          const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), S.src === 'auto' ? 6000 : 12000);
          const r = await fetch(SOURCES[src](center.lat.toFixed(3), center.lon.toFixed(3), nm), { signal: ctl.signal, cache: 'no-store' });
          clearTimeout(to);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const j = await r.json();
          list = j.ac || j.aircraft || []; lastSrc = src; break;
        } catch (e) { err = e; }
      }
      if (!list) throw err;
    }
    const seen = new Set();
    for (const ac of list) {
      if (typeof ac.lat !== 'number' || typeof ac.lon !== 'number' || !ac.hex) continue;
      upsert(normalize(ac, now)); seen.add(ac.hex);
    }
    // 取得範囲内なのに返ってこなかった機体は消す
    for (const p of [...planes.values()]) {
      if (!seen.has(p.hex) && distKm(center, p.cur || p) < nm * 1.852 * 0.95) removePlane(p.hex);
    }
    lastOk = now;
    setStatus(S.src === 'demo' ? 'demo' : 'live', S.src === 'demo' ? 'デモ' : `ライブ · ${SRC_NAME[lastSrc]}`);
  } catch (e) {
    const off = !navigator.onLine || e.message === 'offline';
    setStatus('off', off ? 'オフライン・推定位置' : reason(e));
    if (!off) console.warn('fetch failed', e);
  }
  tick();
  fetchTimer = setTimeout(refresh, S.interval * 1000);
}
function reason(e) {
  if (e.name === 'AbortError') return '応答なし（時間切れ）';
  if (/^HTTP 429/.test(e.message)) return '混雑中（429）・少し待って';
  if (/^HTTP 40[13]/.test(e.message)) return '拒否された（' + e.message.slice(5) + '）';
  if (/^HTTP/.test(e.message)) return 'サーバーエラー（' + e.message.slice(5) + '）';
  if (IS_FILE) return 'ファイル直開きのため取得不可';
  return proxyBase() ? '中継につながりません' : 'ブラウザから取得不可（中継が必要）';
}
// 接続テスト：3つのデータ元を順に試して結果を表示
async function testSources() {
  const out = $('srcTest'); out.innerHTML = `<p class="note">中継: ${esc(proxyBase() || 'なし（直接）')}</p>`;
  const c = map.getCenter();
  for (const [k, f] of Object.entries(SOURCES)) {
    const row = document.createElement('div'); row.className = 'kv';
    row.innerHTML = `<span>${k}</span><span>試しています…</span>`; out.appendChild(row);
    const t0 = performance.now();
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(f(c.lat.toFixed(3), c.lng.toFixed(3), 100), { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(to);
      if (!r.ok) { let d = ''; try { d = (await r.json()).error || ''; } catch {} const er = new Error('HTTP ' + r.status); er.detail = d; throw er; }
      const j = await r.json(); const n = (j.ac || j.aircraft || []).length;
      row.lastChild.textContent = `OK ${n}機 · ${Math.round(performance.now() - t0)}ms`;
      row.lastChild.style.color = '#3ddc84';
    } catch (e) {
      row.lastChild.textContent = 'NG: ' + reason(e); row.lastChild.style.color = '#ff6b6b';
      if (e.detail) { const d = document.createElement('p'); d.className = 'note'; d.textContent = e.detail; out.appendChild(d); }
    }
  }
  await testRoute(out);
}
async function testRoute(out) {
  const row = document.createElement('div'); row.className = 'kv';
  const p = [...planes.values()].find(x => /^[A-Z]{3}\d/.test(x.cs)) || { cs: 'JAL331', lat: 33.6, lon: 130.4 };
  row.innerHTML = `<span>ルート推定（${esc(p.cs)}）</span><span>試しています…</span>`; out.appendChild(row);
  const raw = document.createElement('p'); raw.className = 'note'; raw.style.overflowWrap = 'anywhere';
  try {
    const { route, why, text, via } = await fetchRoute(p.cs, p.lat, p.lon);
    row.lastChild.textContent = route ? `OK ${route.dep.code} → ${route.arr.code}（${via}）` : `返事あり: ${why}`;
    row.lastChild.style.color = route ? '#3ddc84' : '#ffb020';
    raw.textContent = '返事の中身: ' + ((text || '').slice(0, 300) || '（空）');
  } catch (e) {
    row.lastChild.textContent = 'NG: ' + reason(e); row.lastChild.style.color = '#ff6b6b';
    raw.textContent = e.detail ? '返事の中身: ' + e.detail : String(e.message || e);
  }
  out.appendChild(raw);
}
function setStatus(cls, text) { $('status').className = cls; $('statusText').textContent = text; }
window.addEventListener('online', refresh);
window.addEventListener('offline', () => setStatus('off', 'オフライン・推定位置'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

/* ---------- デモの機体（ネットが無くても画面を確かめられるように） ---------- */
let demo = null;
function demoTraffic(now) {
  const jp = AIRPORTS.filter(a => /^[A-Z]{3}$/.test(a[0])).slice(0, 46).map(a => APT[a[0]]);
  const fx = AIRPORTS.slice(46).map(a => APT[a[0]]);
  const codes = Object.keys(AIRLINES);
  const weights = { jp_major: 10, jp_mid: 4, jp_lcc: 4, jp_reg: 3, fx_lcc: 2, fx_fsc: 2, cargo: 1 };
  const pool = codes.flatMap(c => Array(weights[AIRLINES[c][1]] || 1).fill(c));
  const types = { jp_major: ['B788', 'B789', 'B763', 'A359', 'B738', 'A321'], jp_mid: ['B738', 'A320', 'B763'], jp_lcc: ['A320', 'A21N', 'B788'],
    jp_reg: ['E190', 'DH8D', 'AT76', 'CRJ7'], fx_lcc: ['A320', 'B738', 'A333'], fx_fsc: ['B77W', 'A333', 'B789', 'A359'], cargo: ['B744', 'B77L', 'B763'] };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function spawn(f0) {
    const code = pick(pool), cat = AIRLINES[code][1];
    const dom = cat.startsWith('jp');
    let a = pick(jp), b = dom ? pick(jp) : pick(fx);
    while (b === a) b = pick(jp);
    if (!dom && Math.random() < .5) [a, b] = [b, a];
    return { hex: Math.random().toString(16).slice(2, 8), flight: code + (100 + Math.floor(Math.random() * 899)),
      r: dom ? 'JA' + Math.floor(100 + Math.random() * 899) + pick(['A', 'J', 'K', 'X']) : '', t: pick(types[cat]),
      a, b, f: f0 ?? 0, kmh: 780 + Math.random() * 120, total: distKm(a, b) };
  }
  if (!demo) demo = { t: now, list: Array.from({ length: 140 }, () => spawn(Math.random())) };
  const dt = (now - demo.t) / 3600000; demo.t = now;
  return demo.list.map((d, i) => {
    d.f += d.kmh * dt / d.total;
    if (d.f >= 1) d = demo.list[i] = spawn(0);
    const pos = gcPoint(d.a, d.b, d.f), nxt = gcPoint(d.a, d.b, Math.min(1, d.f + 0.01));
    const edge = Math.min(d.f, 1 - d.f) * d.total;              // 端に近いほど低い
    const alt = Math.round(Math.min(37000, edge * 160) / 100) * 100;
    return { hex: d.hex, flight: d.flight, r: d.r, t: d.t, lat: pos.lat, lon: pos.lon, alt_baro: alt < 50 ? 'ground' : alt,
      gs: alt < 50 ? 0 : Math.round(d.kmh / 1.852 * Math.min(1, .45 + alt / 40000)), track: bearing(pos, nxt),
      baro_rate: d.f < .15 ? 1800 : d.f > .85 ? -1200 : 0, squawk: String(2000 + i), seen: 0 };
  });
}

/* ---------- 下のチップ（種類ごとのオンオフ） ---------- */
function renderChips() {
  $('chips').innerHTML = CATEGORIES.map(c => `<button class="chip" data-cat="${c.id}" style="--c:${c.color}" aria-pressed="${S.cats[c.id] !== false}"><i></i>${c.name}<em id="n_${c.id}"></em></button>`).join('');
}
$('chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  S.cats[b.dataset.cat] = S.cats[b.dataset.cat] === false; save();
  b.setAttribute('aria-pressed', S.cats[b.dataset.cat] !== false); tick();
});
function renderCounts() {
  const n = Object.fromEntries(CATEGORIES.map(c => [c.id, 0])); let shown = 0;
  for (const p of planes.values()) { n[p.cls.cat]++; if (visible(p)) shown++; }
  for (const c of CATEGORIES) { const el = $('n_' + c.id); if (el) el.textContent = n[c.id]; }
  $('count').textContent = shown === planes.size ? `${shown}機` : `${shown}/${planes.size}機`;
}

/* ---------- 機体情報カード ---------- */
/* ---------- 出発地・目的地（adsb.lol のルート推定API。便名ごとに1日キャッシュ） ---------- */
const routes = store.get('routes', {});            // cs -> {dep, arr, guess, day}
const today = () => new Date().toLocaleDateString('sv');
const routing = new Set();
function aptFrom(x) {                               // APIの空港情報 → {code,name,lat,lon}
  if (!x) return null;
  const code = x.iata || x.IATA || x.iata_code || x.icao || x.icao_code || '';
  const local = APT[code];
  if (local) return local;
  const lat = +(x.lat ?? x.latitude), lon = +(x.lon ?? x.lng ?? x.longitude);
  return { code, name: x.municipality || x.location || x.name || code, lat: isFinite(lat) ? lat : null, lon: isFinite(lon) ? lon : null };
}
// ルート推定APIの返事 → {dep, arr} か、わからなかった理由
function parseRoute(j) {
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch { return { why: '返事の形式が読めません' }; } }
  const it = Array.isArray(j) ? j[0] : (j && (j.routes ? j.routes[0] : j));
  if (!it) return { why: 'データベースにない便です' };
  let dep, arr;
  if (Array.isArray(it._airports) && it._airports.length >= 2) {
    dep = aptFrom(it._airports[0]); arr = aptFrom(it._airports[it._airports.length - 1]);
  } else {
    const codes = String(it._airport_codes_iata || it.airport_codes || '').split('-').filter(c => c && c.toLowerCase() !== 'unknown');
    if (codes.length >= 2) { dep = aptFrom({ iata: codes[0] }); arr = aptFrom({ iata: codes[codes.length - 1] }); }
  }
  if (!dep || !arr || !dep.code || !arr.code) return { why: 'データベースにない便です' };
  return { route: { dep, arr, guess: it.plausible === false || it.plausible === 0, day: today() } };
}
// adsbdb.com（便名→出発・到着空港）の返事を読む
function parseAdsbdb(j) {
  const fr = j && j.response && j.response.flightroute;
  if (!fr || !fr.origin || !fr.destination) return { why: 'データベースにない便です' };
  const dep = aptFrom(fr.origin), arr = aptFrom(fr.destination);
  if (!dep.code || !arr.code) return { why: 'データベースにない便です' };
  return { route: { dep, arr, guess: false, day: today() } };
}
async function getJSONText(url, init) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, cache: 'no-store' });
    const text = await r.text();
    return { ok: r.ok, status: r.status, text };
  } finally { clearTimeout(to); }
}
// 出発地・目的地：adsb.lol → だめなら adsbdb.com（直接 → 中継）の順に試す
async function fetchRoute(cs, lat, lon) {
  const tries = [];
  try {
    const r = await fetchRouteLol(cs, lat, lon);
    if (r.route) return { ...r, via: 'adsb.lol' };
    tries.push('adsb.lol: ' + r.why + (r.text ? '' : '（空の返事）'));
  } catch (e) { tries.push('adsb.lol: ' + reason(e)); }
  const urls = [`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`];
  if (proxyBase()) urls.push(`${proxyBase()}/adsbdb/v0/callsign/${encodeURIComponent(cs)}`);
  for (const [i, u] of urls.entries()) {
    try {
      const { status, text } = await getJSONText(u);
      let j = null; try { j = JSON.parse(text); } catch {}
      if (status === 404 || (j && typeof j.response === 'string')) return { why: 'データベースにない便です', text, via: 'adsbdb' };
      if (!j) throw Object.assign(new Error('HTTP ' + status), { detail: text.slice(0, 120) });
      const r = parseAdsbdb(j);
      return { ...r, text, via: 'adsbdb' + (i ? '（中継）' : '') };
    } catch (e) { tries.push('adsbdb' + (i ? '（中継）' : '') + ': ' + reason(e)); }
  }
  const e = new Error('route'); e.detail = tries.join(' / '); e.tries = tries; throw e;
}
async function fetchRouteLol(cs, lat, lon) {
  const r = await fetch(apiUrl('adsblol', '/api/0/routeset'), { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ planes: [{ callsign: cs, lat: +lat.toFixed(4), lng: +lon.toFixed(4) }] }) });
  const text = await r.text();
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.detail = text.slice(0, 200); throw e; }
  return { text, ...parseRoute(text) };
}
const routeWhy = {};                                // cs -> わからなかった理由
async function getRoute(p) {
  if (!p.cs) return null;
  const c = routes[p.cs]; if (c && c.day === today()) return c;
  if (S.src === 'demo') {
    const d = demo && demo.list.find(x => x.hex === p.hex);
    return d ? { dep: d.a, arr: d.b, guess: false, day: today() } : null;
  }
  if (IS_FILE || !navigator.onLine) { routeWhy[p.cs] = 'オフラインのため調べられません'; return null; }
  if (routing.has(p.cs)) return null;
  routing.add(p.cs); delete routeWhy[p.cs];
  try {
    const { route, why } = await fetchRoute(p.cs, p.lat, p.lon);
    if (!route) { routeWhy[p.cs] = why; return null; }
    routes[p.cs] = route;
    const keys = Object.keys(routes); if (keys.length > 400) delete routes[keys[0]];
    store.set('routes', routes);
    return route;
  } catch (e) {
    console.warn('route', e);
    routeWhy[p.cs] = '取得できません';
    return null;
  } finally { routing.delete(p.cs); }
}
const selLine = L.polyline([], { weight: 2, opacity: .9, interactive: false });
const selLine2 = L.polyline([], { weight: 2, opacity: .7, dashArray: '5 7', interactive: false });
let selRoute = null;
function drawSelRoute() {
  const p = planes.get(selected), r = selRoute;
  if (!p || !r || r.dep.lat == null || r.arr.lat == null) { selLine.remove(); selLine2.remove(); return; }
  const cur = p.cur || p, col = colorOf(p);
  selLine.setStyle({ color: col }).setLatLngs(gcLine(r.dep, cur, 32)).addTo(map);
  selLine2.setStyle({ color: col }).setLatLngs(gcLine(cur, r.arr, 32)).addTo(map);
}
function select(hex) {
  if (selected && planes.get(selected)) planes.get(selected).el.classList.remove('sel');
  selected = hex; const p = planes.get(hex); if (!p) return;
  p.el.classList.add('sel'); closeCard('hud', true); $('info').classList.add('show');
  selRoute = null; drawSelRoute(); renderInfo();
  getRoute(p).then(r => { if (selected === hex) { selRoute = r; drawSelRoute(); renderInfo(); } });
}
function renderInfo() {
  const p = planes.get(selected); if (!p) return;
  $('iDot').style.background = CAT[p.cls.cat].color;
  $('iTitle').textContent = p.cs || p.reg || p.hex.toUpperCase();
  $('iSub').textContent = [p.cls.name, p.type, p.reg].filter(Boolean).join(' · ');
  const r = selRoute;
  $('iRoute').innerHTML = r ? `<i class="ap"><b>${esc(r.dep.code)}</b> ${esc(r.dep.name)}</i><span>→</span><i class="ap"><b>${esc(r.arr.code)}</b> ${esc(r.arr.name)}</i>${r.guess ? '<em>推定</em>' : ''}`
    : !p.cs ? '' : routeWhy[p.cs] ? `<small>出発地・目的地: ${esc(routeWhy[p.cs])}</small>`
    : '<small>出発地・目的地を調べています…</small>';
  const age = Math.round((Date.now() - p.fixT) / 1000);
  const cells = [
    ['高度', p.ground ? '地上' : p.alt == null ? '—' : Math.round(p.alt).toLocaleString(), p.ground || p.alt == null ? '' : 'ft'],
    ['対地速度', Math.round(p.gs * 1.852), 'km/h'],
    ['方位', Math.round(p.trk) + '°', compass(p.trk)],
    ['昇降', p.vr == null ? '—' : (p.vr > 0 ? '+' : '') + p.vr, p.vr == null ? '' : 'ft/分'],
    ['スコーク', p.sq || '—', ''],
    ['位置の鮮度', age, '秒前'],
  ];
  if (r && r.arr.lat != null) cells[4] = ['目的地まで', Math.round(distKm(p.cur || p, r.arr)).toLocaleString(), 'km'];
  $('iGrid').innerHTML = cells.map(([k, v, u]) => `<div>${k}<b>${esc(v)} <small>${esc(u)}</small></b></div>`).join('');
  $('iRide').textContent = me.rideHex === p.hex ? '乗っている便に設定済み' : 'この便に乗ってる';
}
$('iRide').addEventListener('click', () => {
  me.rideHex = selected; store.set('rideHex', selected);
  if (selRoute && APT[selRoute.dep.code] && APT[selRoute.arr.code]) {     // 出発・到着も自動で設定
    S.from = selRoute.dep.code; S.to = selRoute.arr.code; save();
    $('from').value = S.from; $('to').value = S.to; drawRoute();
  }
  renderInfo();
  if (!me.on) toggleMe();
});
function closeCard(id, keepSel) {
  $(id).classList.remove('show');
  if (id === 'info' && !keepSel && selected) { const p = planes.get(selected); if (p) p.el.classList.remove('sel'); selected = null; }
  if (id === 'info') { selRoute = null; selLine.remove(); selLine2.remove(); }
}
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => {
  closeCard(b.dataset.close);
  if (b.dataset.close === 'hud' && me.on) toggleMe();
}));
map.on('click', () => closeCard('info'));

/* ---------- 自機モード（GPS） ---------- */
const me = { on: false, follow: true, watch: null, sim: null, last: null, trail: store.get('trail', []),
  rideHex: store.get('rideHex', null), marker: null, line: null, route: null, lock: null };
const meEl = document.createElement('div'); meEl.className = 'plane me';
meEl.innerHTML = svgPlane('#ffd23f');
me.marker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: meEl, iconSize: null }), zIndexOffset: 1000, keyboard: false });
me.line = L.polyline(me.trail.map(t => [t[1], t[2]]), { color: '#ffd23f', weight: 3, opacity: .85 });
me.route = L.polyline([], { color: '#ffd23f', weight: 1.5, opacity: .6, dashArray: '6 8', interactive: false });

function drawRoute() {
  const a = APT[S.from], b = APT[S.to];
  me.route.setLatLngs(a && b && a !== b ? gcLine(a, b) : []);
}

async function keepAwake() {
  try { if (me.on && 'wakeLock' in navigator && !document.hidden) me.lock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', keepAwake);

function toggleMe() {
  me.on = !me.on;
  $('btnMe').classList.toggle('on', me.on);
  $('btnFollow').hidden = !me.on;
  if (me.on) {
    closeCard('info'); $('hud').classList.add('show');
    me.marker.addTo(map); me.line.addTo(map); me.route.addTo(map); drawRoute();
    if (S.sim) startSim();
    else if (!('geolocation' in navigator)) hudError('この端末・ブラウザでは位置情報が使えません');
    else me.watch = navigator.geolocation.watchPosition(
      p => onFix({ t: p.timestamp || Date.now(), lat: p.coords.latitude, lon: p.coords.longitude, alt: p.coords.altitude,
        spd: p.coords.speed, hdg: p.coords.heading, acc: p.coords.accuracy, src: 'GPS' }),
      err => hudError(err.code === 1 ? '位置情報が許可されていません。ブラウザの設定で許可してください（https で開く必要があります）'
        : err.code === 3 ? 'GPSの受信待ち…窓側の方が受信しやすいです' : 'GPSが取れません'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    if (me.last) { placeMe(me.last); map.setView([me.last.lat, me.last.lon], Math.max(map.getZoom(), 7)); }
    renderHud(); keepAwake();
  } else {
    if (me.watch != null) navigator.geolocation.clearWatch(me.watch); me.watch = null;
    stopSim(); me.marker.remove(); me.route.remove(); $('hud').classList.remove('show');
    try { me.lock && me.lock.release(); } catch {} me.lock = null;
  }
}
function hudError(msg) { $('hSub').textContent = msg; }

function onFix(f) {
  const prev = me.last;
  if (prev && f.t > prev.t) {
    const dt = (f.t - prev.t) / 1000, d = distKm(prev, f);
    if ((f.spd == null || isNaN(f.spd)) && dt >= 2) f.spd = d * 1000 / dt;            // 速度が来ない端末向けに自前計算
    if ((f.hdg == null || isNaN(f.hdg)) && d > 0.05) f.hdg = bearing(prev, f);
  }
  if (f.hdg == null || isNaN(f.hdg)) f.hdg = prev ? prev.hdg : 0;
  me.last = f; store.set('last', f);
  const lt = me.trail[me.trail.length - 1];
  if (!lt || f.t - lt[0] > 15000 || distKm({ lat: lt[1], lon: lt[2] }, f) > 0.3) {
    me.trail.push([f.t, +f.lat.toFixed(5), +f.lon.toFixed(5), f.alt == null ? null : Math.round(f.alt)]);
    if (me.trail.length > 6000) me.trail.splice(0, me.trail.length - 6000);
    me.line.addLatLng([f.lat, f.lon]);
    if (me.trail.length % 5 === 0) store.set('trail', me.trail);
    if (replay.on) renderRecords();
  }
  placeMe(f); renderHud();
}
function placeMe(f) {
  me.marker.setLatLng([f.lat, f.lon]);
  meEl.firstChild.style.transform = `rotate(${f.hdg || 0}deg)`;
  if (me.follow) map.panTo([f.lat, f.lon], { animate: true, duration: .8 });
}
// GPSが30秒以上来ないとき、「乗ってる」と指定した便のADS-B位置で代用（機内Wi-Fiがある時など）
function rideFallback() {
  const p = planes.get(me.rideHex); if (!p || !p.cur) return;
  onFix({ t: Date.now(), lat: p.cur.lat, lon: p.cur.lon, alt: p.alt == null ? null : p.alt * 0.3048,
    spd: p.gs * 0.514444, hdg: p.trk, acc: null, src: 'ADS-B（' + (p.cs || p.hex) + '）' });
}

function renderHud() {
  const a = APT[S.from], b = APT[S.to], f = me.last;
  $('hTitle').textContent = a && b && a !== b ? `${a.code} ${a.name} → ${b.code} ${b.name}` : '自機モード';
  if (!f) { $('hGrid').innerHTML = ''; $('hNote').textContent = '機内モードのままでもGPSは使えます（窓側がおすすめ）'; return; }
  const kmh = f.spd != null ? f.spd * 3.6 : null;
  const cells = [
    ['対地速度', kmh == null ? '—' : Math.round(kmh), kmh == null ? '' : 'km/h'],
    ['高度', f.alt == null ? '—' : Math.round(f.alt).toLocaleString(), f.alt == null ? '' : `m · ${Math.round(f.alt / 0.3048).toLocaleString()}ft`],
    ['進行方向', Math.round(f.hdg || 0) + '°', compass(f.hdg || 0)],
  ];
  let prog = 0;
  if (a && b && a !== b) {
    const rem = distKm(f, b), done = distKm(a, f);
    prog = Math.max(0, Math.min(1, done / (done + rem)));
    const hrs = kmh > 150 ? rem / kmh : null;
    const eta = hrs == null ? null : new Date(Date.now() + hrs * 3600000);
    cells.push(['残り距離', Math.round(rem).toLocaleString(), 'km'],
      ['残り時間', hrs == null ? '—' : `${Math.floor(hrs)}:${String(Math.round(hrs % 1 * 60)).padStart(2, '0')}`, ''],
      ['到着予想', eta ? eta.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '—', '']);
  }
  $('hGrid').innerHTML = cells.map(([k, v, u]) => `<div>${k}<b>${esc(v)} <small>${esc(u)}</small></b></div>`).join('');
  $('hProg').style.width = (prog * 100).toFixed(1) + '%';
  const ago = Math.round((Date.now() - f.t) / 1000);
  $('hSub').textContent = `${f.src}${f.acc ? ` ±${Math.round(f.acc)}m` : ''} · ${ago <= 2 ? 'いま' : ago + '秒前'}`;
  $('hNote').textContent = '到着予想は今の対地速度のまま直行した場合の目安です';
}
setInterval(() => { if (me.on) renderHud(); }, 5000);

// GPSシミュレーション（出発空港→到着空港を30倍速で飛ぶ）
function startSim() {
  const a = APT[S.from], b = APT[S.to]; if (!a || !b || a === b) { hudError('設定で出発と到着の空港を選んでください'); return; }
  const total = distKm(a, b), speedUp = 30; let fr = 0, t0 = Date.now(), simT = Date.now();   // simT: 早送りした仮の時計（記録の速度が実際どおりになる）
  me.sim = setInterval(() => {
    const now = Date.now(), dt = (now - t0) / 1000 * speedUp; t0 = now; simT += dt * 1000;
    const edge = Math.min(fr, 1 - fr) * total;
    const kmh = 300 + Math.min(1, edge / 150) * 560;
    fr = Math.min(1, fr + kmh * dt / 3600 / total);
    const p = gcPoint(a, b, fr), n = gcPoint(a, b, Math.min(1, fr + .005));
    onFix({ t: simT, lat: p.lat, lon: p.lon, alt: Math.min(11000, edge * 45), spd: kmh / 3.6, hdg: bearing(p, n), acc: 8, src: 'シミュレーション' });
    if (fr >= 1) stopSim();
  }, 1000);
}
function stopSim() { clearInterval(me.sim); me.sim = null; }

$('btnMe').addEventListener('click', toggleMe);
$('btnFollow').addEventListener('click', () => {
  me.follow = !me.follow; $('btnFollow').classList.toggle('on', me.follow);
  if (me.follow && me.last) map.panTo([me.last.lat, me.last.lon]);
});
$('btnFollow').classList.toggle('on', me.follow);
$('btnFollow').hidden = true;
map.on('dragstart', () => { if (me.on && me.follow) { me.follow = false; $('btnFollow').classList.remove('on'); } });

/* ---------- シート（絞り込み・設定） ---------- */
function openSheet(id) { $(id).classList.add('show'); $('scrim').classList.add('show'); if (id === 'setSheet') renderOffInfo(); }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.classList.remove('show')); $('scrim').classList.remove('show'); }
$('scrim').addEventListener('click', closeSheets);
document.querySelectorAll('.shut').forEach(b => b.addEventListener('click', closeSheets));
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });
$('btnFilter').addEventListener('click', () => openSheet('filterSheet'));
$('btnSet').addEventListener('click', () => openSheet('setSheet'));

function renderAirlines() {
  $('alList').innerHTML = CATEGORIES.filter(c => c.id !== 'other').map(c => {
    const rows = Object.entries(AIRLINES).filter(([, v]) => v[1] === c.id)
      .map(([code, v]) => `<label><input type="checkbox" data-al="${code}" ${S.off[code] ? '' : 'checked'}>${v[0]} <span>${code}</span></label>`).join('');
    return `<h4 style="color:${c.color}">${c.name}</h4><div class="al">${rows}</div>`;
  }).join('');
}
$('alList').addEventListener('change', e => {
  const code = e.target.dataset.al; if (!code) return;
  if (e.target.checked) delete S.off[code]; else S.off[code] = true; save(); tick();
});
$('q').addEventListener('input', e => { query = e.target.value.trim().toUpperCase(); tick(); });
function setCats(on) { S.cats = Object.fromEntries(CATEGORIES.map(c => [c.id, on.includes(c.id)])); S.off = {}; save(); renderChips(); renderAirlines(); tick(); }
$('allOn').addEventListener('click', () => setCats(CATEGORIES.map(c => c.id)));
$('jpOnly').addEventListener('click', () => setCats(['jp_major', 'jp_mid', 'jp_lcc', 'jp_reg']));
$('lccOnly').addEventListener('click', () => setCats(['jp_lcc', 'fx_lcc']));

// 設定
const opts = AIRPORTS.map(a => `<option value="${a[0]}">${a[0]} ${a[1]}</option>`).join('');
$('from').innerHTML = opts; $('to').innerHTML = opts;
$('from').value = S.from; $('to').value = S.to; $('src').value = S.src;
$('labels').checked = S.labels; $('base').value = S.base; $('gkey').value = S.gkey; $('colorBy').value = S.colorBy; $('dark').checked = S.dark; $('simGps').checked = S.sim;
$('from').addEventListener('change', e => { S.from = e.target.value; save(); drawRoute(); renderHud(); });
$('to').addEventListener('change', e => { S.to = e.target.value; save(); drawRoute(); renderHud(); });
$('src').addEventListener('change', e => { S.src = e.target.value; save(); for (const h of [...planes.keys()]) removePlane(h); demo = null; refresh(); });
$('labels').addEventListener('change', e => { S.labels = e.target.checked; save(); applyMapStyle(); });
$('base').addEventListener('change', e => { S.base = e.target.value; save(); applyMapStyle(); });
$('gkeySave').addEventListener('click', () => {
  S.gkey = $('gkey').value.trim(); save();
  if (window.google && google.maps) { gErr = 'キーを変えたときはページを再読み込みしてください'; renderMapNote(); return; }
  gLoading = null; applyMapStyle.g = undefined; applyMapStyle();
});
$('colorBy').addEventListener('change', e => { S.colorBy = e.target.value; save(); repaint(); });
function repaint() {
  for (const p of planes.values()) p.el.firstChild.querySelector('path').setAttribute('fill', colorOf(p));
  $('altLegend').hidden = S.colorBy !== 'alt';
  drawSelRoute();
}
$('dark').addEventListener('change', e => { S.dark = e.target.checked; save(); applyMapStyle(); });
$('simGps').addEventListener('change', e => { S.sim = e.target.checked; save(); if (me.on) { toggleMe(); toggleMe(); } });
$('testSrc').addEventListener('click', testSources);
$('proxy').value = S.proxy;
$('proxy').placeholder = '中継のURL（空なら標準の中継を使います）';
$('proxySave').addEventListener('click', () => { S.proxy = $('proxy').value.trim(); save(); testSources(); refresh(); });
$('openRec').addEventListener('click', () => { closeSheets(); openSheet('recSheet'); renderRecords(); });

async function renderOffInfo() {
  const rows = [];
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  rows.push(['アプリ本体', sw ? '保存済み（電波なしで開けます）' : location.protocol === 'file:' ? 'ファイルで開いているため未対応' : '次に開いたとき保存されます']);
  rows.push(['内蔵の地図（海岸線・空港）', 'アプリに同梱']);
  try {
    const c = await caches.open('sr-tiles'); const n = (await c.keys()).length;
    rows.push(['見たことのある詳細地図', n + '枚 保存']);
  } catch { rows.push(['見たことのある詳細地図', '—']); }
  rows.push(['自機の航跡', me.trail.length + '点']);
  rows.push(['出発地・目的地のキャッシュ', Object.keys(routes).length + '便']);
  $('offInfo').innerHTML = rows.map(([k, v]) => `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>`).join('');
}

/* ---------- フライト記録（航跡の振り返り） ---------- */
// 航跡を「1時間以上あいたら別のフライト」として区切る
function flights() {
  const out = []; let cur = null;
  me.trail.forEach((t, i) => {
    if (!cur || t[0] - me.trail[i - 1][0] > 3600000) { cur = { from: i, to: i }; out.push(cur); } else cur.to = i;
  });
  return out.filter(f => f.to - f.from >= 3).reverse();
}
const nearApt = p => { let best = null, bd = 40; for (const a of Object.values(APT)) { const d = distKm(p, a); if (d < bd) { bd = d; best = a; } } return best; };
const pt = i => ({ t: me.trail[i][0], lat: me.trail[i][1], lon: me.trail[i][2], alt: me.trail[i][3] });
const fmtT = t => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function flightInfo(f) {
  const a = pt(f.from), b = pt(f.to);
  let km = 0, maxAlt = 0;
  for (let i = f.from + 1; i <= f.to; i++) { km += distKm(pt(i - 1), pt(i)); maxAlt = Math.max(maxAlt, me.trail[i][3] || 0); }
  const da = nearApt(a), db = nearApt(b);
  return { a, b, km, maxAlt, mins: Math.round((b.t - a.t) / 60000),
    title: `${da ? da.code + ' ' + da.name : '出発地不明'} → ${db ? db.code + ' ' + db.name : '到着地不明'}` };
}
function renderRecords() {
  const fs = flights();
  $('recList').innerHTML = fs.length ? fs.map((f, k) => {
    const x = flightInfo(f);
    return `<button class="rec" data-k="${k}"><b>${esc(x.title)}</b><span>${fmtT(x.a.t)} · ${Math.floor(x.mins / 60)}時間${x.mins % 60}分 · ${Math.round(x.km).toLocaleString()}km · 最高 ${Math.round(x.maxAlt).toLocaleString()}m</span></button>`;
  }).join('') : '<p class="note">まだ記録がありません。自機モードで飛ぶと自動で記録されます（GPSシミュレーションでも試せます）。</p>';
}
const replay = { on: false, f: null, i: 0, timer: null, lines: null, marker: null };
const rpEl = document.createElement('div'); rpEl.className = 'plane me'; rpEl.innerHTML = svgPlane('#ffffff');
replay.marker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: rpEl, iconSize: null }), zIndexOffset: 900, keyboard: false, interactive: false });
const canvasR = L.canvas({ padding: .3 });
$('recList').addEventListener('click', e => {
  const b = e.target.closest('.rec'); if (!b) return;
  startReplay(flights()[+b.dataset.k]);
});
function startReplay(f) {
  stopReplay(); closeSheets(); closeCard('info'); if (me.on) toggleMe();
  replay.on = true; replay.f = f; replay.i = f.from;
  replay.lines = L.layerGroup().addTo(map);
  for (let i = f.from + 1; i <= f.to; i++) {        // 高度で色をつけた航跡
    const a = pt(i - 1), b = pt(i);
    L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { renderer: canvasR, weight: 4, interactive: false,
      color: altColor({ alt: (b.alt || 0) / 0.3048, ground: false }) }).addTo(replay.lines);
  }
  me.line.remove();
  replay.marker.addTo(map);
  map.fitBounds(L.latLngBounds(me.trail.slice(f.from, f.to + 1).map(t => [t[1], t[2]])).pad(.15));
  const x = flightInfo(f);
  $('rTitle').textContent = x.title;
  $('rSlider').min = f.from; $('rSlider').max = f.to; $('rSlider').value = f.from;
  $('replay').classList.add('show'); showReplayPoint();
}
function stopReplay() {
  clearInterval(replay.timer); replay.timer = null; $('rPlay').textContent = '再生';
  if (replay.lines) replay.lines.remove(); replay.lines = null;
  replay.marker.remove(); replay.on = false; $('replay').classList.remove('show');
  if (!map.hasLayer(me.line)) me.line.addTo(map);
}
function showReplayPoint() {
  const f = replay.f, i = replay.i, p = pt(i);
  const j = Math.min(f.to, i + 1), h = Math.max(f.from, i - 1);
  const q = pt(j), o = pt(h);
  const kmh = q.t > o.t ? distKm(o, q) / ((q.t - o.t) / 3600000) : 0;
  let km = 0; for (let k = f.from + 1; k <= i; k++) km += distKm(pt(k - 1), pt(k));
  replay.marker.setLatLng([p.lat, p.lon]);
  rpEl.firstChild.style.transform = `rotate(${bearing(o, q)}deg)`;
  $('rSlider').value = i;
  $('rGrid').innerHTML = [
    ['時刻', new Date(p.t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }), ''],
    ['高度', p.alt == null ? '—' : Math.round(p.alt).toLocaleString(), p.alt == null ? '' : 'm'],
    ['対地速度', Math.round(kmh), 'km/h'],
    ['飛んだ距離', Math.round(km).toLocaleString(), 'km'],
    ['経過', Math.round((p.t - pt(f.from).t) / 60000), '分'],
    ['近くの空港', (nearApt(p) || { name: '—' }).name, ''],
  ].map(([k, v, u]) => `<div>${k}<b>${esc(v)} <small>${esc(u)}</small></b></div>`).join('');
}
$('rSlider').addEventListener('input', e => { replay.i = +e.target.value; showReplayPoint(); });
$('rPlay').addEventListener('click', () => {
  if (replay.timer) { clearInterval(replay.timer); replay.timer = null; $('rPlay').textContent = '再生'; return; }
  if (replay.i >= replay.f.to) replay.i = replay.f.from;
  $('rPlay').textContent = '一時停止';
  let simT = pt(replay.i).t;
  replay.timer = setInterval(() => {                 // 実時間を早送り（×速度）で進める
    simT += 200 * +$('rSpeed').value;
    while (replay.i < replay.f.to && pt(replay.i + 1).t <= simT) replay.i++;
    showReplayPoint();
    if (replay.i >= replay.f.to) $('rPlay').click();
  }, 200);
});
$('rClose').addEventListener('click', stopReplay);
$('rGpx').addEventListener('click', () => {
  const f = replay.f, pts = me.trail.slice(f.from, f.to + 1);
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="sora-radar" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc($('rTitle').textContent)}</name><trkseg>\n` +
    pts.map(t => `<trkpt lat="${t[1]}" lon="${t[2]}">${t[3] == null ? '' : `<ele>${t[3]}</ele>`}<time>${new Date(t[0]).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  a.download = `flight-${new Date(pts[0][0]).toLocaleDateString('sv')}.gpx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('rDel').addEventListener('click', () => {
  if ($('rDel').dataset.armed !== '1') { $('rDel').dataset.armed = '1'; $('rDel').textContent = 'もう一度押すと消えます'; return; }
  const f = replay.f; stopReplay();
  me.trail.splice(f.from, f.to - f.from + 1); store.set('trail', me.trail);
  me.line.setLatLngs(me.trail.map(t => [t[1], t[2]]));
  $('rDel').dataset.armed = ''; $('rDel').textContent = 'この記録を消す';
  openSheet('recSheet'); renderRecords();
});

/* ---------- iPhoneのホーム画面アプリ対策 ----------
   ホーム画面から開くと、ページの高さが画面より「上の余白分」短くなり、
   下に黒い帯が残ることがある。足りない分を測って、地図と下のボタンを下端まで伸ばす。
   （将来iOSで直っても、足りない分が0になるだけなので害はない） */
function fixStandaloneGap() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let gap = 0;
  if (standalone && /iPhone|iPad/.test(navigator.userAgent)) {
    const portrait = innerHeight >= innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    gap = Math.max(0, Math.min(80, full - innerHeight));
  }
  document.documentElement.style.setProperty('--gap', gap + 'px');
  map.invalidateSize();
}
addEventListener('resize', fixStandaloneGap);
addEventListener('orientationchange', () => setTimeout(fixStandaloneGap, 300));
fixStandaloneGap();

/* ---------- 起動 ---------- */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
me.last = store.get('last', null);
renderChips(); renderAirlines(); applyMapStyle(); drawRoute(); repaint();
window.addEventListener('pagehide', () => store.set('trail', me.trail));
if (IS_FILE) $('fileWarn').hidden = false;
$('ver').textContent = 'そらレーダー24 v1.2';
map.getContainer().classList.toggle('showapt', map.getZoom() >= 7);
setInterval(tick, 1000);
detectProxy().then(refresh);
})();
