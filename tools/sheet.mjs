/* _shots の画像を1枚の一覧画像にまとめる（目視チェック用）。node sheet.mjs <出力名> <画像...> */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const [out, ...files] = process.argv.slice(2);
const COLS = 3, CW = 520;
const cells = files.map(f => {
  const b64 = readFileSync(resolve(f)).toString('base64');
  return `<figure><img src="data:image/png;base64,${b64}"><figcaption>${basename(f)}</figcaption></figure>`;
}).join('');
const html = `<style>body{margin:0;background:#111;font:13px -apple-system,sans-serif;color:#eee}
.g{display:grid;grid-template-columns:repeat(${COLS},${CW}px);gap:8px;padding:8px}
figure{margin:0}img{width:${CW}px;display:block;border:1px solid #444}
figcaption{padding:3px 2px;color:#9cf}</style><div class="g">${cells}</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: COLS * (CW + 8) + 16, height: 800 } });
await page.setContent(html);
await page.waitForTimeout(400);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(out);
