# tools

ポータルを運用するための道具を置く場所です。**サイトの公開には関係しません**
（GitHub Pages はリポジトリ直下の `index.html` をそのまま配信します。このフォルダを消してもサイトは動きます）。

## サムネイル生成

ゲームを実際にブラウザで起動して、その画面を `assets/thumbs/<id>.png` として保存します。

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
`assets/thumbs/<id>.png` に置くだけで構いません。
