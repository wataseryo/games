/*
 * サムネイル自動生成スクリプト
 *
 * games.json に載っているゲームを実際にブラウザで起動し、その画面を
 * assets/thumbs/<id>.png として保存する。
 *
 * サイト本体はビルド不要のまま。このフォルダは運用者だけが使う道具で、
 * 公開(GitHub Pages)には一切関係しない。
 *
 *   npm install && npx playwright install chromium   (最初の1回だけ)
 *   npm run thumbs                 サムネイルが無いゲームだけ生成する
 *   npm run thumbs -- --force      既にある画像も撮り直す
 *   npm run thumbs -- <id> [<id>]  指定したゲームだけ処理する
 *   npm run thumbs -- <id> --wait 25000   読み込みが重いゲームは待ち時間を延ばす
 */
import { chromium } from 'playwright';
import { convertDir, report } from './webp.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, statSync, createReadStream } from 'node:fs';
import { join, resolve, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = join(ROOT, 'assets', 'thumbs');
const WIDTH = 1280, HEIGHT = 720;
const DEFAULT_WAIT = 12000;       // 画面が出そろうまでの待ち時間(ms)
const SMALL_PNG = 20 * 1024;      // これ未満はほぼ単色＝撮り損ねの疑い
const BIG_PNG = 800 * 1024;       // これを超えると一覧の読み込みが重い(失敗ではない)

/* ---- 引数 ---- */
const argv = process.argv.slice(2);
const ids = [], flags = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--force' || a === '-f') flags.force = true;
  else if (a === '--wait' || a === '-w') flags.wait = Number(argv[++i]);
  else if (a === '--help' || a === '-h') flags.help = true;
  else if (a.startsWith('-')) { console.error(`知らないオプションです: ${a}`); process.exit(2); }
  else ids.push(a);
}
if (flags.help) {
  console.log(`使い方:
  npm run thumbs                      サムネイルが無いゲームだけ生成
  npm run thumbs -- --force           既にある画像も撮り直す
  npm run thumbs -- <id> [<id> ...]   指定したゲームだけ処理(既存画像も上書き)
  npm run thumbs -- <id> --wait 25000 読み込みが重いときは待ち時間(ms)を延ばす

  保存先: assets/thumbs/<id>.png (${WIDTH}x${HEIGHT})
  手で描いた画像を使いたいときは、同じ場所に同じ名前で置けばこのスクリプトは不要です。`);
  process.exit(0);
}
if (Number.isNaN(flags.wait)) { console.error('--wait にはミリ秒の数値を指定してください'); process.exit(2); }

/* ---- games.json ---- */
const games = JSON.parse(await readFile(join(ROOT, 'games.json'), 'utf8'));
const unknown = ids.filter(id => !games.some(g => g.id === id));
if (unknown.length) { console.error(`games.json に無い id です: ${unknown.join(', ')}`); process.exit(2); }

mkdirSync(OUT_DIR, { recursive: true });
const hasThumb = g => !!g.thumb || existsSync(join(OUT_DIR, `${g.id}.webp`)) || existsSync(join(OUT_DIR, `${g.id}.png`));
const targets = ids.length
  ? games.filter(g => ids.includes(g.id))                   // id 指定は常に撮り直す
  : games.filter(g => flags.force || !hasThumb(g));

if (!targets.length) {
  console.log('生成するものはありません。すべてのゲームにサムネイルがあります(撮り直すなら --force)。');
  process.exit(0);
}

/* ---- 同梱ゲーム用のローカルサーバー(相対パスをそのまま解決するため) ---- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const rel = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let file = join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); } catch { res.writeHead(404).end('not found'); return; }
  if (!existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

/* ---- 撮影 ---- */
const wait = flags.wait ?? DEFAULT_WAIT;
const browser = await chromium.launch();
let ng = 0;
for (const g of targets) {
  const url = g.type === 'external' ? g.play : base + String(g.play || '').replace(/^\//, '');
  const ms = Number(g.thumbWait) > 0 && flags.wait === undefined ? Number(g.thumbWait) : wait;
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [], dead = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 80)));
  const skip = u => /favicon|\.ico($|\?)/i.test(u);   /* アイコン無しは普通なので数えない */
  page.on('requestfailed', r => { if (!skip(r.url())) dead.push(r.url().slice(-60)); });
  page.on('response', r => { if (r.status() >= 400 && !skip(r.url())) dead.push(`${r.status()} ${r.url().slice(-50)}`); });
  const out = join(OUT_DIR, `${g.id}.png`);
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('canvas', { timeout: 5000 }).catch(() => {});  /* canvasを使わないゲームもある */
    await page.waitForTimeout(ms);
    await page.screenshot({ path: out });
    const kb = Math.round(statSync(out).size / 1024);
    const canvas = await page.evaluate(() => document.querySelectorAll('canvas').length);
    const note = [];
    if (statSync(out).size < SMALL_PNG) note.push(`⚠ 画像がほぼ単色です。読み込み中の画面かもしれません(--wait ${ms + 10000} で再実行)`);
    if (errs.length) note.push(`⚠ JSエラー ${errs.length}件: ${errs[0]}`);
    if (dead.length) note.push(`⚠ 読込失敗 ${dead.length}件: ${dead[0]}`);
    console.log(`${g.id}: 保存しました  ${kb}KB  canvas=${canvas}  待ち=${ms}ms`);
    note.forEach(n => console.log(`   ${n}`));
    /* 3Dゲームの画面は圧縮が効かず1MBを超えることがある。失敗ではないが、一覧の読み込みは重くなる */
    if (statSync(out).size > BIG_PNG) console.log(`   ※ PNGは${kb}KBと大きめですが、このあと WebP に変換するので配信されるのはもっと小さくなります`);
    if (note.length) ng++;
  } catch (e) {
    console.log(`${g.id}: 失敗  ${String(e.message).split('\n')[0].slice(0, 100)}`);
    ng++;
  }
  await ctx.close();
}
report(await convertDir(browser));
await browser.close();
server.close();
console.log(`\n完了: ${targets.length}件中 ${targets.length - ng}件が問題なし。画像は assets/thumbs/ に入っています。`);
console.log('最後に画像を自分の目で見て、意図した場面が写っているか確認してください。');
process.exitCode = ng ? 1 : 0;   /* 出力を切らさないよう process.exit は使わない */
