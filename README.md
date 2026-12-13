# そらレーダー24（sora-radar24）

日本の空を飛ぶ飛行機を地図で見るWebアプリ。**機内モードの空の上でも、自分の乗っている飛行機がGPSで地図の上を動きます。**

**▶ アプリを開く：https://planb-anothersolution.github.io/sora-radar24/**
（スマホならホーム画面に追加すると、アプリのように使えます）

![実際の画面：九州上空のライブ表示。ANA249 の羽田→福岡と残り距離](docs/live.jpg)

## できること

- **ライブ表示**：日本周辺の機体を地図に表示。受信と受信の間は速度と方位から位置を推定して、毎秒なめらかに動かします
- **航空会社で絞り込み**：日本の大手／中堅／LCC／地域航空／海外LCC／海外／貨物をワンタップで切り替え。会社ごとのオンオフや便名検索も
- **出発地・目的地**：機体をタップすると「羽田 → 福岡」と目的地までの距離、地図に経路の線
- **高度で色分け**：低い＝オレンジ → 緑 → 青 → 高い＝紫
- **自機モード**：スマホのGPSで自分の飛行機を表示。乗る便を選ぶと残り距離・到着予想。機内モードのままで動きます
- **フライト記録**：飛んだ航跡をフライトごとに保存。高度で色をつけて早送り再生、GPXで書き出し
- **オフライン**：アプリ本体と海岸線・空港の地図を端末に保存。電波がなくても起動します
- **背景の地図**：内蔵地図／OpenStreetMap／Google（地図・航空写真・地形）

![デモ画面：出発地と目的地、高度の色分け、フライト記録、振り返り再生](docs/features.jpg)
<sub>デモモード（ダミーの機体）での画面</sub>

## しくみ

```mermaid
flowchart LR
  phone["スマホ / PC<br>そらレーダー24<br>(GitHub Pages)"]
  relay["中継<br>(Cloudflare Workers)"]
  lol["adsb.lol<br>機体の位置"]
  db["adsbdb.com<br>便の出発・到着"]
  gps["スマホのGPS<br>(機内でも使える)"]
  phone -- 10秒ごと --> relay --> lol
  phone --> db
  relay --> db
  gps --> phone
```

- 機体データを公開しているサービスは、他のサイトのページから直接読むことを許していません。そこで **Cloudflare Workers の中継** が代わりに取りに行きます。中継はこのアプリのページからしか使えないように制限しています
- 自機の位置はスマホのGPSだけで決まるので、**ネットがなくても動きます**。Service Worker でアプリ本体を端末に保存しているので、機内モードでも起動できます
- ライブラリは地図の Leaflet だけ。ビルド不要の素のHTML / JavaScriptです

## 使っている技術

HTML / CSS / JavaScript（フレームワークなし）、Leaflet、Service Worker（PWA）、Geolocation API、Cloudflare Workers、GitHub Pages、Python（手元テスト用サーバー）

## 自分で動かす

### パソコンで試す

    python3 server.py
    → http://localhost:8000

server.py はファイルの配信と中継を兼ねています（Python 3 の標準機能だけで動きます）。

### 自分の環境に公開する

1. このリポジトリを fork して、Settings → Pages で main / root を公開
2. Cloudflare Workers で Worker を作り、`worker.js` を貼り付けてデプロイ。`ALLOW_ORIGINS` を自分の github.io に変える
3. `app.js` の `DEFAULT_PROXY` を自分の workers.dev のURLに変える（またはアプリの設定画面で入力）

### GoogleマップのAPIキー（使う場合）

Google Cloud で **Maps JavaScript API** を有効にしてAPIキーを作り、「ウェブサイト」の制限に自分のURLを登録します。キーはアプリの設定画面で入力し、各自のブラウザにだけ保存されます（リポジトリには含めません）。

### うまく動かないとき

- 設定 →「接続テスト」で、データ元とルート推定がそれぞれ動いているか確認できます
- index.html をダブルクリックで開くと（file://）、ライブ表示と詳しい地図は動きません。http(s) で開いてください

## ファイル

| ファイル | 役割 |
|---|---|
| index.html / app.js | 画面と本体 |
| airlines.js | 航空会社の分類表（追加はここ） |
| airports.js | 空港の一覧 |
| sw.js / manifest.webmanifest | オフライン保存とホーム画面用の設定 |
| worker.js | 中継（Cloudflare Workers に貼る） |
| server.py | 手元テスト用サーバー（中継つき） |
| data/land.json | 内蔵地図（Natural Earth から東アジアを切り出し） |
| lib/ | Leaflet 1.9.4、Leaflet.GridLayer.GoogleMutant |

## データと出典

- 機体の位置：[adsb.lol](https://adsb.lol)（ODbL）— ADS-B受信ボランティアのネットワーク
- 便の出発・到着：[adsb.lol](https://adsb.lol)、[adsbdb.com](https://www.adsbdb.com)
- 地図：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors、[Natural Earth](https://www.naturalearthdata.com)、Google
- 地図ライブラリ：[Leaflet](https://leafletjs.com)

## おことわり

- 個人の趣味のアプリです。Flightradar24 など他のサービスとは関係ありません
- 位置や出発地・目的地は公開データにもとづく目安です。正確さは保証できません。航空機の運航や安全に関わる判断には使わないでください
