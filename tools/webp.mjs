/* サムネイルの PNG を WebP に変換する。
 *
 * 一覧ページは assets/thumbs/<id>.webp を読むので、撮った PNG は必ずここを通す。
 * thumbs.mjs と shots.mjs は最後に自動で呼ぶので、ふだん手で動かす必要はない。
 *
 *   node webp.mjs           assets/thumbs の .png を .webp にして、元の .png を消す
 *   node webp.mjs --keep    .png も残す
 *
 * 変換は Playwright の Chromium に canvas.toDataURL('image/webp') をやらせている。
 * cwebp などを別に入れなくていいように、すでにある道具だけで済ませている。
 */
import { chromium } from 'playwright';
import { readdirSync, readFileSync, writeFileSync, unlinkSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const THUMB_DIR = join(ROOT, 'assets', 'thumbs');
const QUALITY = 0.82;   /* 一覧カードは横300px程度なので、これで見た目は変わらない */

const kb = n => Math.round(n / 1024);

/* すでに開いているブラウザを借りて、dir の中の .png を全部 .webp にする。
 * 戻り値は [{ name, before, after }]。変換するものが無ければ空配列。 */
export async function convertDir(browser, options = {}) {
  const dir = options.dir || THUMB_DIR;
  const keep = !!options.keep;
  if (!existsSync(dir)) return [];
  const pngs = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
  if (!pngs.length) return [];

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('about:blank');
  const done = [];

  for (const file of pngs) {
    const src = join(dir, file);
    const before = statSync(src).size;
    const b64 = readFileSync(src).toString('base64');
    const outB64 = await page.evaluate(async ({ b64, q }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      const url = c.toDataURL('image/webp', q);
      if (!url.startsWith('data:image/webp')) throw new Error('このブラウザは WebP を書き出せません');
      return url.slice(url.indexOf(',') + 1);
    }, { b64, q: QUALITY });

    const dst = src.replace(/\.png$/, '.webp');
    writeFileSync(dst, Buffer.from(outB64, 'base64'));
    const after = statSync(dst).size;
    if (!keep) unlinkSync(src);
    done.push({ name: file.replace(/\.png$/, ''), before, after });
  }

  await ctx.close();
  return done;
}

/* 変換結果を1行ずつ出す。thumbs.mjs / shots.mjs からも使う */
export function report(done, indent = '   ') {
  for (const d of done) console.log(`${indent}webp ${d.name}  ${kb(d.before)}KB → ${kb(d.after)}KB`);
}

/* 直接 node webp.mjs で動かされたときだけ、自分でブラウザを立ち上げる */
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const keep = process.argv.includes('--keep');
  const browser = await chromium.launch();
  const done = await convertDir(browser, { keep });
  await browser.close();
  if (!done.length) {
    console.log('変換する .png がありませんでした。');
  } else {
    report(done, '');
    const before = done.reduce((a, d) => a + d.before, 0);
    const after = done.reduce((a, d) => a + d.after, 0);
    console.log(`\n${done.length}件: ${kb(before)}KB → ${kb(after)}KB（${Math.round((1 - after / before) * 100)}%減）`);
    if (!keep) console.log('元の .png は消しました（--keep で残せます）。');
  }
}
