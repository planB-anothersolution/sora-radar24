#!/usr/bin/env python3
"""そらレーダー24 手元テスト用サーバー（中継つき）

  python3 server.py         → http://localhost:8000

・このフォルダのファイルをそのまま配信
・/proxy/<データ元>/... を各データ元へ中継（ブラウザから直接取れない問題を回避）
Python 3 の標準機能だけで動きます。
"""
import http.server, json, os, shutil, ssl, subprocess, sys, urllib.request, urllib.error

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
UPSTREAM = {
    'adsblol': 'https://api.adsb.lol',
    'adsbfi': 'https://opendata.adsb.fi/api',
    'adsbdb': 'https://api.adsbdb.com',
}
ALLOWED = ('v2/', 'api/0/routeset', 'v0/callsign/')        # 中継してよいパスだけ
UA = 'sora-radar/0.5 (personal flight map)'
TIMEOUT = 7

# Mac の python.org 版 Python は証明書が入っておらず https が失敗することがある。
# certifi があれば使い、それでもだめなら Mac 標準の curl で取りに行く。
try:
    import certifi
    CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:
    CTX = ssl.create_default_context()
CURL = shutil.which('curl')


def fetch_upstream(url, method, body):
    req = urllib.request.Request(url, data=body, method=method,
                                 headers={'User-Agent': UA, 'Accept': 'application/json', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT, context=CTX) as r:
            return r.status, r.read(), r.headers.get('Content-Type', 'application/json'), 'python'
    except urllib.error.HTTPError as e:
        return e.code, e.read() or b'{}', 'application/json', 'python'
    except Exception as e:
        if not CURL:
            raise
        first = e
    # curl で再挑戦
    cmd = [CURL, '-sS', '-m', str(TIMEOUT), '-A', UA, '-H', 'Accept: application/json', '-w', '\n%{http_code}']
    if method == 'POST':
        cmd += ['-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', '@-']
    p = subprocess.run(cmd + [url], input=body or b'', capture_output=True, timeout=TIMEOUT + 3)
    if p.returncode != 0:
        raise RuntimeError(f'python: {first} / curl: {p.stderr.decode(errors="replace").strip()}')
    data, _, code = p.stdout.rpartition(b'\n')
    return int(code or 502), data, 'application/json', 'curl'


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.path.endswith('sw.js'):
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def do_GET(self):
        if self.path.startswith('/proxy/'):
            return self._proxy()
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith('/proxy/'):
            return self._proxy()
        self.send_error(405)

    def _proxy(self):
        rest = self.path[len('/proxy/'):]
        if rest == 'ping':
            return self._send(200, b'ok', 'text/plain')
        src, _, path = rest.partition('/')
        if src not in UPSTREAM or not path.startswith(ALLOWED):
            return self._send(404, b'{"error":"not allowed"}')
        body = None
        if self.command == 'POST':
            body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        try:
            code, data, ctype, how = fetch_upstream(f'{UPSTREAM[src]}/{path}', self.command, body)
            if code >= 400:
                self.log_message('upstream %s -> HTTP %s (%s)', src, code, how)
            self._send(code, data, ctype)
        except Exception as e:
            msg = str(e)[:300]
            self.log_message('proxy error %s: %s', src, msg)
            self._send(502, json.dumps({'error': msg}, ensure_ascii=False).encode())

    def _send(self, code, data, ctype='application/json'):
        self.send_response(code)
        self._cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f'そらレーダー24: http://localhost:{PORT}  （止めるときは Ctrl+C）')
    http.server.ThreadingHTTPServer(('', PORT), Handler).serve_forever()
