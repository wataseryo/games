// きまり：カード、スロット、ルーレット、島の建物、任務、保存（描画にはふれない）
'use strict';
(() => {
  const KEY = 'tsukimi-casino-v1'; let rnd = Math.random; const ri = n => Math.floor(rnd() * n), pick = a => a[ri(a.length)];
  // ───── カード。c = 0〜51、数 = c%13（0 が A）、マーク = c/13
  const num = c => c % 13 + 1, suit = c => c / 13 | 0;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const deck = (n = 1) => shuffle(Array.from({ length: 52 * n }, (_, i) => i % 52));
  const bj = h => { let s = 0, a = 0; for (const c of h) { const n = Math.min(10, num(c)); s += n; if (n === 1) a++; } const soft = a && s + 10 <= 21; return { v: soft ? s + 10 : s, soft: !!soft, bj: h.length === 2 && soft && s + 10 === 21 }; };
  const HANDS = [['ロイヤル', 250], ['ストレートフラッシュ', 50], ['フォーカード', 25], ['フルハウス', 9], ['フラッシュ', 6], ['ストレート', 4], ['スリーカード', 3], ['ツーペア', 2], ['J以上のワンペア', 1]];
  function poker(h) { const n = h.map(num).sort((a, b) => a - b), cnt = {}; n.forEach(v => cnt[v] = (cnt[v] || 0) + 1); const g = Object.values(cnt).sort((a, b) => b - a), fl = h.every(c => suit(c) === suit(h[0])), roy = n.join() === '1,10,11,12,13', st = g.length === 5 && (n[4] - n[0] === 4 || roy); if (fl && roy) return 0; if (fl && st) return 1; if (g[0] === 4) return 2; if (g[0] === 3 && g[1] === 2) return 3; if (fl) return 4; if (st) return 5; if (g[0] === 3) return 6; if (g[0] === 2 && g[1] === 2) return 7; return g[0] === 2 && Object.keys(cnt).some(k => cnt[k] === 2 && (+k === 1 || +k > 10)) ? 8 : -1; }
  // ───── スロット。横3本と斜め2本。絵は 0満月 1鯉 2ちょうちん 3鈴 4桜 5団子
  const SYM = ['満月', '鯉', 'ちょうちん', '鈴', '桜', '団子'], PAY = [300, 100, 45, 25, 13, 8], REEL = [0, 5, 4, 3, 5, 2, 4, 5, 1, 4, 3, 5, 4, 2, 5, 3, 4, 5, 1, 4, 2, 5, 3, 4], LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
  const spin = () => [0, 1, 2].map(() => ri(REEL.length)), cell = (s, r, row) => REEL[(s[r] + row) % REEL.length];
  function slot(s) { let m = 0; const w = []; LINES.forEach((l, i) => { const a = cell(s, 0, l[0]), b = cell(s, 1, l[1]), c = cell(s, 2, l[2]); if (a === b && b === c) { m += PAY[a]; w.push([i, a, 3]); } else if (a === 0 && b === 0) { m += 15; w.push([i, 0, 2]); } else if (a === 5 && b === 5) { m += 2; w.push([i, 5, 2]); } }); return { mult: m / 5, wins: w }; }
  // ───── ルーレット（0 が1つの37マス）
  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26], RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const OUT = { red: [n => RED.has(n), 2], black: [n => n && !RED.has(n), 2], odd: [n => n % 2 === 1, 2], even: [n => n && n % 2 === 0, 2], low: [n => n && n <= 18, 2], high: [n => n > 18, 2], d1: [n => n && n <= 12, 3], d2: [n => n > 12 && n <= 24, 3], d3: [n => n > 24, 3] };
  const roulette = (bets, n) => { let w = 0; for (const k in bets) { if (k[0] === 'n') { if (+k.slice(1) === n) w += bets[k] * 36; } else if (OUT[k][0](n)) w += bets[k] * OUT[k][1]; } return w; };
  // ───── ハイ＆ロー。同じ数は引き分け。当たりやすいほど倍率は小さい
  const hlOdds = c => { const v = num(c), up = 13 - v, dn = v - 1, f = k => k ? Math.max(1.05, Math.floor(12 / k * .97 * 100) / 100) : 0; return { hi: f(up), lo: f(dn) }; };

  // ───── 島の建物。inc: 1秒のコイン、vis: 客、perk: [カジノのどの遊びか, 勝ちの上のせ%]
  const B = {
    yatai: { n: '屋台横丁', cost: 400, rank: 0, inc: .8, vis: 20, txt: 'いいにおいで客があつまる' },
    ashiyu: { n: '足湯の庭', cost: 900, rank: 0, inc: 1.2, vis: 30, perk: ['slot', 2], txt: 'スロットの勝ちに上のせ' },
    ryokan: { n: '島の旅館', cost: 2400, rank: 1, inc: 3, vis: 90, txt: '泊まり客がふえる' },
    torii: { n: '千のちょうちん坂', cost: 3200, rank: 1, inc: 3.2, vis: 70, perk: ['hilo', 2], txt: 'ハイ＆ローの勝ちに上のせ' },
    cottage: { n: '水上の宿', cost: 4200, rank: 1, inc: 5, vis: 60, sea: 1, txt: '海の上に建てる' },
    hanabi: { n: '花火やぐら', cost: 6000, rank: 2, inc: 5.5, vis: 160, txt: '夜ごとに花火が上がる' },
    wheel: { n: '観覧車', cost: 9000, rank: 2, inc: 9, vis: 180, perk: ['roulette', 2], txt: 'ルーレットの勝ちに上のせ' },
    stage: { n: '水上舞台', cost: 14000, rank: 3, inc: 13, vis: 240, sea: 1, perk: ['bj', 2], txt: 'ブラックジャックの勝ちに上のせ' },
    kingyo: { n: '金魚の水族館', cost: 20000, rank: 3, inc: 18, vis: 300, perk: ['poker', 2], txt: 'ポーカーの勝ちに上のせ' },
    ship: { n: '屋形船の大桟橋', cost: 34000, rank: 4, inc: 30, vis: 420, sea: 1, txt: '大きな船が客をはこぶ' },
    hotel: { n: '天空ホテル', cost: 60000, rank: 4, inc: 50, vis: 800, txt: '屋上に庭のある高いホテル' },
    tower: { n: '月見の塔', cost: 150000, rank: 5, inc: 110, vis: 1500, perk: ['all', 2], txt: 'すべての遊びの勝ちに上のせ' }
  };
  const RANK = [['さびれた島', 0, 5, 300], ['うわさの島', 2500, 8, 1000], ['にぎわう島', 12000, 11, 2000], ['夜光る島', 45000, 14, 10000], ['名高い島', 140000, 17, 50000], ['月の都', 420000, 19, 200000]];
  const GAMES = { slot: ['月夜スロット', 0], bj: ['ブラックジャック', 0], hilo: ['ハイ＆ロー', 0], roulette: ['ルーレット', 1], poker: ['ファイブポーカー', 1] };
  const PLOTS = []; { const BX = 0, BZ = 19, add = (R, deg) => { const a = (270 + deg) * Math.PI / 180, x = BX + Math.cos(a) * R, z = BZ + Math.sin(a) * R; PLOTS.push({ x, z, r: Math.atan2(BX - x, BZ - z) }); }; [[17.8, -22], [17.8, 22], [17.8, -36], [17.8, 36], [24.2, -19], [24.2, 19], [17.8, -50], [17.8, 50], [24.2, -30], [24.2, 30], [17.8, -64], [17.8, 64], [24.2, -41], [24.2, 41], [24.2, -52], [24.2, 52]].forEach(a => add(...a)); [[-5.5, 18.5], [5.5, 18.5], [0, 25]].forEach(([x, z]) => PLOTS.push({ x, z, r: 0, sea: 1 })); }
  // 使える土地の順番：位が上がるとふえる
  const ORDER = [0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 17, 10, 11, 12, 13, 14, 15, 18];
  const S = { coin: 500, b: {}, rank: 0, spent: 0, miss: [], mdone: 0, stat: {}, best: 0, t: 0, saved: 0, seen: 0 };
  const open = i => ORDER.indexOf(i) < RANK[S.rank][2], limit = () => RANK[S.rank][3], stat = (k, n = 1) => { S.stat[k] = (S.stat[k] || 0) + n; };
  const lvCost = (k, lv) => Math.round(B[k].cost * [1, 1.6, 2.8][lv]), incOf = o => B[o.k].inc * [1, 2.3, 4.6][o.lv - 1], capOf = o => incOf(o) * 180;
  const visitors = () => Math.round(Object.values(S.b).reduce((s, o) => s + B[o.k].vis * [1, 2, 3.5][o.lv - 1], 10)), perk = g => Object.values(S.b).reduce((s, o) => { const p = B[o.k].perk; return s + (p && (p[0] === g || p[0] === 'all') ? p[1] * o.lv : 0); }, 0);
  const events = []; function spend(c) { S.coin -= c; S.spent += c; while (RANK[S.rank + 1] && S.spent >= RANK[S.rank + 1][1]) { S.rank++; const g = 300 * Math.pow(3, S.rank - 1); S.coin += g; events.push({ t: 'rank', n: RANK[S.rank][0], g }); } }
  const whyNot = (i, k) => !open(i) ? 'まだ使えない土地です' : S.b[i] ? 'もう建っています' : !!PLOTS[i].sea !== !!B[k].sea ? (B[k].sea ? '海の上に建てます' : '陸に建てます') : S.rank < B[k].rank ? `「${RANK[B[k].rank][0]}」で登場` : S.coin < B[k].cost ? 'コインが足りません' : '';
  function build(i, k) { if (whyNot(i, k)) return false; S.b[i] = { k, lv: 1, got: 0, at: 2.5 }; spend(B[k].cost); stat('build'); return true; }
  function up(i) { const o = S.b[i]; if (!o || o.lv > 2) return false; const c = lvCost(o.k, o.lv); if (S.coin < c) return false; o.lv++; o.at = 2.5; spend(c); stat('up'); return true; }
  const sell = i => { const o = S.b[i]; if (!o) return 0; let c = 0; for (let l = 0; l < o.lv; l++) c += lvCost(o.k, l); c = Math.round(c / 2); delete S.b[i]; S.coin += c; return c; };
  function collect(i) { const o = S.b[i], n = o ? Math.floor(o.got) : 0; if (n < 1) return 0; o.got -= n; S.coin += n; stat('collect', n); return n; }
  function grow(dt) { for (const i in S.b) { const o = S.b[i]; if (o.at > 0) { o.at = Math.max(0, o.at - dt); if (!o.at) events.push({ t: 'built', i: +i }); } else o.got = Math.min(capOf(o), o.got + incOf(o) * dt); } S.t += dt; }
  // ───── 賭けの共通部分
  function bet(g, n) { if (!(n > 0) || n > S.coin) return false; S.coin -= n; stat('play'); stat(g); return true; }
  // 勝ちの上のせは「もうけ」の部分だけにかかる
  function pay(g, stake, back) { const extra = back > stake ? Math.round((back - stake) * perk(g) / 100) : 0, got = Math.round(back) + extra; S.coin += got; if (back > stake) { stat('win'); stat(g + 'Win'); stat('gain', got - stake); S.best = Math.max(S.best, got - stake); } return { got, extra }; }
  // 手持ちも収入もないときの助け
  const rescue = () => { if (S.coin >= 10 || Object.values(S.b).some(o => o.got >= 10)) return 0; S.coin += 200; return 200; };
  // ───── 任務。いつも3つ出る
  const M = [['play', '遊技場で{n}回遊ぶ', [5, 10, 20], 1], ['win', '{n}回勝つ', [3, 6, 12], 1.4], ['slotWin', 'スロットで{n}回当てる', [3, 5, 10], 1.2], ['bjWin', 'ブラックジャックで{n}回勝つ', [2, 4, 7], 1.4], ['hiloWin', 'ハイ＆ローで{n}回もち帰る', [2, 3, 5], 1.2], ['rouletteWin', 'ルーレットで{n}回当てる', [2, 4, 6], 1.3, 1], ['pokerWin', 'ポーカーでツーペア以上を{n}回出す', [2, 3, 5], 1.6, 1], ['bj21', 'ブラックジャックでちょうど21を{n}回', [1, 2, 3], 1.6], ['streak', 'ハイ＆ローで{n}回続けて当てる', [3, 4, 5], 1.5, 0, 1], ['build', '建物を{n}つ建てる', [1, 2, 2], 1.8], ['up', '建物を{n}回大きくする', [1, 2, 3], 1.8, 1], ['collect', '島の収入を{n}枚集める', [150, 1500, 15000], 1.2, 0, 2]];
  function fill() { while (S.miss.length < 3) { const l = M.filter(m => (m[4] || 0) <= S.rank && !S.miss.some(x => x.k === m[0]) && m[0] !== S.last && (m[0] !== 'build' || ORDER.some(i => open(i) && !S.b[i]))), m = pick(l), tier = Math.min(2, ri(2) + (S.mdone > 8 ? 1 : 0)), n = m[5] === 2 ? m[2][Math.min(2, S.rank / 2 | 0)] * (tier + 1) : m[2][tier]; if (m[5] === 1) S.stat.streak = 0; S.miss.push({ k: m[0], n, from: S.stat[m[0]] || 0, txt: m[1].replace('{n}', n.toLocaleString('ja-JP')), g: Math.round(180 * m[3] * (1 + tier * .8) * Math.pow(2.5, S.rank) / 10) * 10 }); } }
  const prog = m => Math.min(m.n, (S.stat[m.k] || 0) - m.from); const claim = i => { const m = S.miss[i]; if (!m || prog(m) < m.n) return 0; S.coin += m.g; S.mdone++; S.last = m.k; S.miss.splice(i, 1); fill(); return m.g; };
  const save = () => { try { S.saved = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }, has = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };
  function reset() { Object.assign(S, { coin: 500, b: {}, rank: 0, spent: 0, miss: [], mdone: 0, stat: {}, best: 0, t: 0, last: '' }); S.miss.push({ k: 'play', n: 3, from: 0, txt: '遊技場で3回遊ぶ', g: 300 }, { k: 'build', n: 1, from: 0, txt: '建物を1つ建てる', g: 300 }); fill(); }
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (!o || !isFinite(o.coin) || !o.b) throw 0; reset(); Object.assign(S, o); for (const i in S.b) if (!B[S.b[i].k] || !PLOTS[i]) delete S.b[i]; const away = Math.max(0, Math.min(3600 * 8, (Date.now() - (o.saved || Date.now())) / 1000)); for (const i in S.b) { const q = S.b[i]; q.at = 0; q.got = Math.min(capOf(q), q.got + incOf(q) * away); } fill(); return true; } catch (e) { reset(); return false; } }
  reset();
  SC.Rule = { S, B, RANK, GAMES, PLOTS, ORDER, HANDS, SYM, PAY, REEL, LINES, WHEEL, RED, OUT, num, suit, deck, shuffle, bj, poker, spin, cell, slot, roulette, hlOdds, ri, open, limit, stat, lvCost, incOf, capOf, visitors, perk, events, whyNot, build, up, sell, collect, grow, bet, pay, rescue, prog, claim, save, load, has, reset, seed: f => rnd = f };
})();
