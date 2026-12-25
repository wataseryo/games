# tools

ポータルを運用するための道具を置く場所です。**サイトの公開には関係しません**
（GitHub Pages はリポジトリ直下の `index.html` をそのまま配信します。このフォルダを消してもサイトは動きます）。

## サムネイル生成

ゲームを実際にブラウザで起動して、その画面を `assets/thumbs/<id>.webp` として保存します。
（撮影自体はPNGで、最後に `webp.mjs` が変換してPNGを消します）

```sh
cd tools
npm install
npx playwright install chromium   # 最初の1回だけ。ブラウザ本体を取ってくる
npm run thumbs                    # サムネイルが無いゲームだけ生成する
```

| やりたいこと | コマンド |
|---|---|
| 足りないぶんだけ生成 | `npm run thumbs` |
| 全部撮り直す | `npm run thumbs -- --force` |
| 1本だけ撮り直す | `npm run thumbs -- chochin-rally` |
| 読み込みが重くて間に合わない | `npm run thumbs -- betsuhan3d --wait 25000` |

既にある画像は、`--force` か id を名指ししない限り上書きしません。

重いゲームで毎回 `--wait` を打つのが面倒なら、`games.json` のそのゲームに
`"thumbWait": 25000` を足しておけます（**任意の項目**です。ポータルの表示には影響しません）。

撮影に失敗すると `⚠` 付きで理由を出します。最後は必ず画像を目で見て、
読み込み中の画面やタイトルだけの画面になっていないか確認してください。

手で描いた画像を使いたいときは、このスクリプトを使わずに
`assets/thumbs/<id>.webp` に置くだけで構いません。

## 遊んでいる場面を撮る（shots.mjs）

`npm run thumbs` は開いて待つだけなので、ほとんどのゲームでは**タイトル画面**が写ります。
遊んでいる最中の絵が欲しいときは、`scenarios.mjs` に「ここまで操作してから撮る」手順を書いて
`shots.mjs` で撮ります。保存先は同じ `assets/thumbs/<id>.webp` です。

```sh
cd tools
node shots.mjs ushimitsu-unso          # 本番の assets/thumbs/ に上書きする
node shots.mjs --dry ushimitsu-unso    # tools/_shots/ に途中経過も含めて試し撮り
```

手順の書き方は `scenarios.mjs` の先頭のコメントにまとめてあります。手順を作るときは、

1. `--dry` で `{ shot: '…' }` を何か所かに置いて撮る
2. `node sheet.mjs out.png tools/_shots/*.png` で1枚の一覧にして見くらべる
3. 良かった所だけを残して、`{ shot: 'play' }` 1つにする

という順で詰めると早いです。`{ dump: true }` を挟むと、その時点で押せるボタンの
文字と座標が出るので、canvas に描かれたボタンの位置を調べるのに使えます。

待ち時間が長めなのはわざとです。ヘッドレスのブラウザでは 3D の描画がゆっくりで、
開始カウントダウンなどが実時間どおりには進みません。

`viewport: [幅, 高さ]` を書くと、せまい画面で動かして 1280x720 に引き伸ばします。
縦長のゲームや盤面が小さく写るゲームは、こちらのほうが中身が大きく入ります。

## ogp-card.html — SNSカード画像の版下

リンクを貼ったときに出るサムネイル `assets/ogp.png`（1200x630）の元データです。
npm も Playwright も要りません。本数とサムネイルを読むために `fetch` を使うので、
ファイルを直接開くのではなく簡易サーバー経由で開いてください。

```sh
python3 -m http.server 8080      # リポジトリのルートで
# → http://127.0.0.1:8080/tools/ogp-card.html を 1200x630 で撮る
```

「ゲーム24本」の数字は `games.json` の件数から自動で入ります。
並べるサムネイルを変えたいときは、ファイル末尾の `<img>` の並びを書き換えます。

## sync-betsuhan3d.sh — 別班3Dの取り込み

「別班 特務作戦 3D」は単体リポジトリ `wataseryo/betsuhan3d` でも開発しているため、
同梱ゲーム `games/betsuhan3d/` とは別々の場所にコードがあります。
あちらを直したら、このスクリプトで最新版をポータル側へ取り込みます。

```sh
./tools/sync-betsuhan3d.sh      # リポジトリのルートから実行する
```

実行後に `git status` で差分を確認してコミットしてください。

## webp.mjs — サムネイルの WebP 変換

一覧ページは `assets/thumbs/<id>.webp` を読みます。`thumbs.mjs` と `shots.mjs` は
撮影のあとこれを自動で呼ぶので、**普段は手で動かす必要はありません**。

手で描いた PNG を置いたときなど、変換だけしたいときに使います。

```sh
node webp.mjs           # assets/thumbs の .png を .webp にして、元の .png を消す
node webp.mjs --keep    # .png も残す
```

変換には Playwright の Chromium に `canvas.toDataURL('image/webp')` をやらせています。
cwebp などを別に入れなくて済むようにするためです。画質は 0.82 固定で、
一覧カードは横300px程度なので見た目は変わりません。
