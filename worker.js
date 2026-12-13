// そらレーダー24用の中継（Cloudflare Workers・無料プランで動きます）
// 使い方は README の「スマホで使うための中継」を参照。
//
// ALLOW_ORIGINS に自分のアプリのURLを入れると、他のサイトからは使えなくなります（おすすめ）。
// 例: const ALLOW_ORIGINS = ['https://あなた.github.io', 'http://localhost:8000'];
const ALLOW_ORIGINS = ['https://planb-anothersolution.github.io', 'http://localhost:8000'];

const UPSTREAM = {
  adsblol: 'https://api.adsb.lol',
  adsbfi: 'https://opendata.adsb.fi/api',
  adsbdb: 'https://api.adsbdb.com',
};
const ALLOWED = ['v2/', 'api/0/routeset', 'v0/callsign/'];

export default {
  async fetch(req) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const okOrigin = !ALLOW_ORIGINS.length || ALLOW_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': ALLOW_ORIGINS.length ? (okOrigin ? origin : 'null') : '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/ping') return new Response('ok', { headers: cors });
    if (!okOrigin) return new Response('forbidden', { status: 403, headers: cors });

    const [, src, ...rest] = url.pathname.split('/');
    const path = rest.join('/');
    if (!UPSTREAM[src] || !ALLOWED.some(a => path.startsWith(a))) {
      return new Response('{"error":"not allowed"}', { status: 404, headers: cors });
    }

    const init = { method: req.method, headers: { 'User-Agent': 'sora-radar/0.4 (personal flight map)', 'Accept': 'application/json' } };
    if (req.method === 'POST') { init.body = await req.text(); init.headers['Content-Type'] = 'application/json'; }
    else init.cf = { cacheTtl: 5, cacheEverything: true };   // 同じ問い合わせは5秒まとめる（相手の負担を減らす）

    try {
      const r = await fetch(`${UPSTREAM[src]}/${path}${url.search}`, init);
      const h = new Headers(cors);
      h.set('Content-Type', r.headers.get('Content-Type') || 'application/json');
      h.set('Cache-Control', 'no-store');
      return new Response(r.body, { status: r.status, headers: h });
    } catch {
      return new Response('{"error":"upstream unreachable"}', { status: 502, headers: cors });
    }
  },
};
