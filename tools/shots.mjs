/* ゲームを実際に操作して、遊んでいる場面のサムネイルを撮る。
 * scenarios.mjs に書いた手順どおりに動かし、assets/thumbs/<id>.png に保存する。
 *   node shots.mjs <id> [<id>...]           本番の保存先に書き出す
 *   node shots.mjs --dry <id>               _shots/<id>-*.png に試し撮りだけする
 */
import { chromium } from 'playwright';
import { convertDir, report } from './webp.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, statSync, createReadStream } from 'node:fs';
import { join, resolve, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENARIOS } from './scenarios.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = join(ROOT, 'assets', 'thumbs');
const DRY_DIR = join(ROOT, 'tools', '_shots');
const W = 1280, H = 720;

const argv = process.argv.slice(2);
const dry = argv.includes('--dry');
const ids = argv.filter(a => !a.startsWith('--'));
const games = JSON.parse(await readFile(join(ROOT, 'games.json'), 'utf8'));
const targets = games.filter(g => ids.includes(g.id));
if (!targets.length) { console.error('対象がありません'); process.exit(2); }
mkdirSync(dry ? DRY_DIR : OUT_DIR, { recursive: true });

const TYPES = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.glb':'model/gltf-binary','.woff2':'font/woff2' };
const server = createServer((req,res)=>{
  const rel = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/,'');
  let file = join(ROOT, rel);
  if(!file.startsWith(ROOT)){res.writeHead(403).end();return;}
  try{ if(statSync(file).isDirectory()) file = join(file,'index.html'); }catch{res.writeHead(404).end('nf');return;}
  if(!existsSync(file)){res.writeHead(404).end('nf');return;}
  res.writeHead(200,{'content-type':TYPES[extname(file).toLowerCase()]||'application/octet-stream'});
  createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base = `http://127.0.0.1:${server.address().port}/`;

/* ---- 手順を1つ実行する ---- */
async function step(page, s, shot) {
  if (typeof s === 'number') return page.waitForTimeout(s);
  if (s.text) {                                    /* 文字で探してクリック */
    const el = page.locator(`button:has-text("${s.text}")`).nth(s.nth ?? 0);
    await el.click({ timeout: 8000, force: !!s.force });
  }
  else if (s.click) await page.locator(s.click).nth(s.nth ?? 0).click({ timeout: 8000, force: !!s.force });
  else if (s.at) await page.mouse.click(s.at[0], s.at[1]);
  else if (s.key) for (let i = 0; i < (s.times ?? 1); i++) { await page.keyboard.press(s.key); await page.waitForTimeout(s.gap ?? 120); }
  else if (s.hold) { await page.keyboard.down(s.hold); await page.waitForTimeout(s.ms ?? 500); await page.keyboard.up(s.hold); }
  else if (s.move) await page.mouse.move(s.move[0], s.move[1], { steps: s.steps ?? 10 });
  else if (s.shot) await shot(s.shot);
  else if (s.dump) {
    const d = await page.evaluate(() => {
      const vis = el => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el);
        return r.width > 4 && r.height > 4 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05; };
      return [...document.querySelectorAll('button,[role=button],a,[data-act],[data-action],[data-a]')].filter(vis)
        .map(el => { const r = el.getBoundingClientRect();
          return `${el.tagName.toLowerCase()}${el.id?'#'+el.id:''} [${Math.round(r.x+r.width/2)},${Math.round(r.y+r.height/2)}] "${(el.innerText||'').trim().slice(0,30).replace(/\n/g,'|')}"`; });
    });
    console.log('   [DUMP] ' + (d.length ? d.join(' / ') : '(DOMボタンなし=canvas描画)'));
  }
  if (s.wait) await page.waitForTimeout(s.wait);
}

const browser = await chromium.launch();
for (const g of targets) {
  const sc = SCENARIOS[g.id];
  if (!sc) { console.log(`${g.id}: scenarios.mjs に手順がありません`); continue; }
  const url = g.type === 'external' ? g.play : base + String(g.play||'').replace(/^\//,'');
  const vw = sc.viewport ? sc.viewport[0] : W, vh = sc.viewport ? sc.viewport[1] : H;
  const ctx = await browser.newContext({ viewport:{width:vw,height:vh}, deviceScaleFactor: W / vw });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0,100)));
  let n = 0;
  const shot = async (tag) => {
    const p = dry ? join(DRY_DIR, `${g.id}-${String(++n).padStart(2,'0')}-${tag||'x'}.png`) : join(OUT_DIR, `${g.id}.png`);
    await page.screenshot({ path: p });
    console.log(`   撮影 ${p.replace(ROOT+'/','')}  ${Math.round(statSync(p).size/1024)}KB`);
  };
  try {
    await page.goto(url, { waitUntil:'load', timeout:60000 });
    await page.waitForTimeout(sc.boot ?? 2500);
    for (const s of sc.steps) await step(page, s, shot);
    if (!sc.steps.some(s => s && s.shot)) await shot('final');
    console.log(`${g.id}: 完了${errs.length ? `  ⚠ JSエラー ${errs.length}件: ${errs[0]}` : ''}`);
  } catch (e) {
    console.log(`${g.id}: 失敗 ${String(e.message).split('\n')[0].slice(0,120)}`);
  }
  await ctx.close();
}
if (!dry) report(await convertDir(browser));   /* 試し撮りは PNG のまま見る */
await browser.close(); server.close();
