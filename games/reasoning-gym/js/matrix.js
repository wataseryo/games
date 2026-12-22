// Figure Matrix：行列の規則から、空いているマスの図形を選ぶ
// 1マスの図形は { shape, fill, count, size }。色は使わず、形・塗り方の模様・数・大きさで区別する（色覚に配慮）。
// 検査：属性ごとに、考えられる規則（全部同じ／横の列で同じ／縦の列で同じ／ななめ／各列に1回ずつ／等差／足し算）を
// 見えているマスにすべて当てはめ、合う規則の答えが全部同じ1つになるかを確かめる。
'use strict';
(function (RG) {
  const ATTR = {
    shape: { vals: ['circle', 'square', 'triangle', 'diamond', 'hexagon', 'star'], num: false },
    fill: { vals: ['solid', 'empty', 'striped', 'dotted'], num: false },
    count: { vals: [1, 2, 3], num: true },
    size: { vals: [0, 1, 2], num: true },
  };
  const NAMES = {
    shape: { en: 'shape', ja: '形' }, fill: { en: 'fill pattern', ja: '塗り方' }, count: { en: 'number of shapes', ja: '数' }, size: { en: 'size', ja: '大きさ' },
  };
  const WORD = {
    circle: ['circle', '丸'], square: ['square', '四角'], triangle: ['triangle', '三角'], diamond: ['diamond', 'ひし形'], hexagon: ['hexagon', '六角形'], star: ['star', '星'],
    solid: ['black', '黒くぬった'], empty: ['white', '白い'], striped: ['striped', 'しま模様の'], dotted: ['dotted', '点々の'],
  };
  const SIZE = [['small', '小'], ['medium', '中'], ['large', '大']];
  const KEYS = Object.keys(ATTR);
  const same = (a, b) => KEYS.every(k => a[k] === b[k]);
  const describe = c => ({
    en: `${c.count} ${SIZE[c.size][0]} ${WORD[c.fill][0]} ${WORD[c.shape][0]}${c.count > 1 ? 's' : ''}`,
    ja: `${WORD[c.fill][1]}${WORD[c.shape][1]}が ${c.count} つ（${SIZE[c.size][1]}）`,
  });

  // ---- 検査：1つの属性について、見えている値 g[r][c]（空きは null）から空きマスを予想 ----
  function predictAttr(g, n, num) {
    const R = n - 1, C = n - 1, known = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!(r === R && c === C)) known.push([r, c, g[r][c]]);
    const out = {};
    const byClass = (fn, cls) => { const m = new Map(); for (const [r, c, v] of known) { const k = fn(r, c); if (m.has(k) && m.get(k) !== v) return undefined; m.set(k, v); } return m.get(cls); };
    // 全部同じ
    if (known.every(k => k[2] === known[0][2])) out.const = known[0][2];
    // 横の列（行）ごとに同じ／縦の列ごとに同じ
    { const v = byClass((r) => r, R); if (v !== undefined) out.row = v; }
    { const v = byClass((r, c) => c, C); if (v !== undefined) out.col = v; }
    // ななめ（2×2 は対角、3×3 は (r+c) と (c−r) の組）
    if (n === 2) { if (g[0][1] === g[1][0]) out.diag = g[0][0]; }
    else {
      { const v = byClass((r, c) => (r + c) % 3, (R + C) % 3); if (v !== undefined) out.diagA = v; }
      { const v = byClass((r, c) => (c - r + 3) % 3, 0); if (v !== undefined) out.diagB = v; }
      // 各行に同じ3つの値が1回ずつ／各列に1回ずつ
      const setOf = arr => [...arr].sort().join('|');
      const rows = [0, 1].map(r => g[r]);
      if (rows.every(a => new Set(a).size === 3) && setOf(rows[0]) === setOf(rows[1])) {
        const rest = rows[0].filter(v => v !== g[2][0] && v !== g[2][1]);
        if (g[2][0] !== g[2][1] && rows[0].includes(g[2][0]) && rows[0].includes(g[2][1]) && rest.length === 1) out.rowSet = rest[0];
      }
      const cols = [0, 1].map(c => [g[0][c], g[1][c], g[2][c]]);
      if (cols.every(a => new Set(a).size === 3) && setOf(cols[0]) === setOf(cols[1])) {
        const rest = cols[0].filter(v => v !== g[0][2] && v !== g[1][2]);
        if (g[0][2] !== g[1][2] && cols[0].includes(g[0][2]) && cols[0].includes(g[1][2]) && rest.length === 1) out.colSet = rest[0];
      }
    }
    if (num) {
      // 等差：v = a + b·列 + d·行
      const a = g[0][0], b = g[0][1] - g[0][0], d = g[1][0] - g[0][0];
      if (known.every(([r, c, v]) => v === a + b * c + d * r)) out.linear = a + b * C + d * R;
      // 足し算：右はしは左の2つの和（3×3 のみ）
      if (n === 3 && [0, 1].every(r => g[r][2] === g[r][0] + g[r][1])) out.sum = g[2][0] + g[2][1];
    }
    return out;
  }

  function solve(cells, n) {
    const ans = {}, rules = {};
    for (const k of KEYS) {
      const g = [...Array(n)].map((_, r) => [...Array(n)].map((_, c) => (cells[r * n + c] ? cells[r * n + c][k] : null)));
      const p = predictAttr(g, n, ATTR[k].num), vals = [...new Set(Object.values(p))];
      if (vals.length !== 1) return null;   // 合う規則がない、または答えが割れる
      ans[k] = vals[0]; rules[k] = Object.keys(p);
    }
    return { ans, rules };
  }

  function check(q) {
    const { cells, n } = q.data, s = solve(cells, n);
    if (!s) return { ok: false, why: '規則が1つに決まらない' };
    const opts = q.data.opts, hits = opts.filter(o => same(o, s.ans));
    if (hits.length !== 1) return { ok: false, why: `規則に合う選択肢が ${hits.length} 個` };
    if (!same(opts[q.answer], s.ans)) return { ok: false, why: '正解が規則と合わない' };
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (same(opts[i], opts[j])) return { ok: false, why: '選択肢が重なっている' };
    if (s.ans.count === 3 && s.ans.size === 2) return { ok: false, why: '大きい図形3つは描けない' };
    return { ok: true };
  }

  // ---- 作る側 ----
  // 1段目：3×3 で2つが変わる、2段目：3つが変わる、3段目：4つ全部が変わり、数の足し算もある
  const RULES = { 1: ['row', 'col', 'diagA', 'linear'], 2: ['row', 'col', 'diagA', 'diagB', 'rowSet', 'colSet', 'linear'], 3: ['diagA', 'diagB', 'rowSet', 'colSet', 'linear', 'sum', 'row', 'col'] };
  function makeAttr(r, k, rule, n) {
    const A = ATTR[k], vals = r.shuffle(A.vals).slice(0, 3);
    const g = [...Array(n)].map(() => Array(n));
    if (rule === 'sum') {      // 右はしの数 = 左の2つの数の和
      for (let i = 0; i < n; i++) { const t = r.pick([[1, 1, 2], [1, 2, 3], [2, 1, 3]]); for (let j = 0; j < n; j++) g[i][j] = t[j]; }
      return g;
    }
    if (rule === 'linear') {   // 数・大きさを、1つずつ増やす／減らす
      const up = r.chance(.5), seq = up ? [0, 1, 2] : [2, 1, 0], byRow = r.chance(.5);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g[i][j] = A.vals[seq[byRow ? i : j]];
      return g;
    }
    const perms = n === 3 ? [r.shuffle([0, 1, 2]), r.shuffle([0, 1, 2]), r.shuffle([0, 1, 2])] : null;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g[i][j] = vals[rule === 'row' ? i : rule === 'col' ? j : rule === 'diag' ? (i + j) % 2 : rule === 'diagA' ? (i + j) % 3 : rule === 'diagB' ? (j - i + 3) % 3
        : rule === 'rowSet' ? perms[i][j] : perms[j][i]];
    }
    return g;
  }
  const RULE_TEXT = {
    row: (a) => [`The ${a.en} is the same all the way across each row.`, `${a.ja}は、横の列ごとに同じです。`],
    col: (a) => [`The ${a.en} is the same all the way down each column.`, `${a.ja}は、縦の列ごとに同じです。`],
    diag: (a) => [`The ${a.en} is the same on each diagonal.`, `${a.ja}は、ななめに同じです。`],
    diagA: (a) => [`The ${a.en} is the same along each diagonal line (↙).`, `${a.ja}は、右上から左下へのななめに同じです。`],
    diagB: (a) => [`The ${a.en} is the same along each diagonal line (↘).`, `${a.ja}は、左上から右下へのななめに同じです。`],
    rowSet: (a) => [`Each row has each ${a.en} once.`, `どの横の列にも、それぞれの${a.ja}が1回ずつ出ます。`],
    colSet: (a) => [`Each column has each ${a.en} once.`, `どの縦の列にも、それぞれの${a.ja}が1回ずつ出ます。`],
    linear: (a) => [`The ${a.en} changes by one step at a time.`, `${a.ja}が1段ずつ変わっていきます。`],
    sum: () => ['In each row, the number of shapes in the last picture is the first two added together.', 'どの横の列も、右はしの図形の数は、左の2つの数を足した数です。'],
  };

  function gen(seed, level) {
    const r = RG.rng(seed), n = 3, nVary = level + 1;
    for (let t = 0; t < RG.GIVE_UP; t++) {
      const vary = r.shuffle(KEYS).slice(0, nVary);
      const used = {}, grids = {};
      for (const k of KEYS) {
        if (!vary.includes(k)) { const v = r.pick(k === 'size' ? [1, 2] : ATTR[k].vals); grids[k] = [...Array(n)].map(() => Array(n).fill(v)); continue; }
        const rule = r.pick(RULES[level].filter(x => (x !== 'linear' || ATTR[k].num) && (x !== 'sum' || k === 'count')));
        used[k] = rule; grids[k] = makeAttr(r, k, rule, n);
      }
      const cells = [...Array(n * n)].map((_, i) => { const o = {}; for (const k of KEYS) o[k] = grids[k][i / n | 0][i % n]; return o; });
      if (cells.some(c => c.count === 3 && c.size === 2)) continue;   // 大きい図形3つは入らない
      const answerCell = cells[n * n - 1], shown = cells.slice(); shown[n * n - 1] = null;
      const s = solve(shown, n); if (!s || !same(s.ans, answerCell)) continue;
      // 不正解：変わる属性を1つ（ときどき2つ）ずらす。足りなければ変わらない属性もずらす
      const wrong = [];
      const tweak = keys => { const o = { ...answerCell }; for (const k of keys) { const A = ATTR[k], seen = [...new Set(cells.map(c => c[k]))]; const pool = (r.chance(.75) && seen.length > 1 ? seen : A.vals).filter(v => v !== answerCell[k]); o[k] = r.pick(pool); } return o; };
      for (let a = 0; a < 60 && wrong.length < 4; a++) {
        const ks = a < 30 ? (r.chance(.7) ? [r.pick(vary)] : r.shuffle(vary).slice(0, 2)) : [r.pick(KEYS)];
        const o = tweak(ks);
        if (o.count === 3 && o.size === 2) continue;
        if (!same(o, answerCell) && !wrong.some(w => same(w, o))) wrong.push(o);
      }
      if (wrong.length < 4) continue;
      const { options, answer } = RG.arrange(r, answerCell, wrong);
      const lines = vary.map(k => RULE_TEXT[s.rules[k].includes(used[k]) ? used[k] : s.rules[k][0]](NAMES[k]));
      const d = describe(answerCell);
      const q = {
        id: RG.idOf('figureMatrix', level, seed), type: 'figureMatrix', level, seed, family: vary.map(k => k + ':' + used[k]).join(','),
        prompt: { en: 'Look at the pattern in the grid. Which picture fits in the empty square?', ja: 'マス目の規則を見つけて、空いているマスに入る図を選ぼう。' },
        stem: { kind: 'matrix' }, options: options.map((_, i) => i), answer, data: { n, cells: shown, opts: options },
        explain: { en: lines.map(l => l[0]).join(' ') + ` So the answer is ${d.en}.`, ja: lines.map(l => l[1]).join('') + ` だから答えは「${d.ja}」です。` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('figureMatrix: 問題を作れなかった ' + seed);
  }

  // ---- SVG で描く ----
  const INK = '#1d2433';
  const PAINT = { solid: INK, empty: '#ffffff', striped: 'url(#rg-stripe)', dotted: 'url(#rg-dots)' };
  function shapeSvg(shape, x, y, R, fill) {
    const st = `fill="${PAINT[fill]}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"`;
    const poly = pts => `<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" ${st}/>`;
    const ring = (k, r0, rot = -Math.PI / 2, r1 = r0) => [...Array(k)].map((_, i) => { const a = rot + i * 2 * Math.PI / k, rr = i % 2 ? r1 : r0; return [x + Math.cos(a) * rr, y + Math.sin(a) * rr]; });
    switch (shape) {
      case 'circle': return `<circle cx="${x}" cy="${y}" r="${R * .9}" ${st}/>`;
      case 'square': return `<rect x="${x - R * .8}" y="${y - R * .8}" width="${R * 1.6}" height="${R * 1.6}" ${st}/>`;
      case 'triangle': return poly(ring(3, R * 1.05).map(([px, py]) => [px, py + R * .15]));
      case 'diamond': return poly(ring(4, R));
      case 'hexagon': return poly(ring(6, R * .95, 0));
      case 'star': return poly(ring(10, R * 1.05, -Math.PI / 2, R * .45));
    }
    return '';
  }
  const SLOTS = { 1: [[50, 50]], 2: [[30, 50], [70, 50]], 3: [[30, 32], [70, 32], [50, 70]] };
  RG.cellSvg = (c, px = 100) => {
    if (!c) return `<svg viewBox="0 0 100 100" width="${px}" height="${px}" class="cell q"><rect x="2" y="2" width="96" height="96" rx="8" fill="#f3f5fa" stroke="#9aa3b5" stroke-dasharray="6 5" stroke-width="2"/><text x="50" y="64" text-anchor="middle" font-size="44" fill="#6b7590">?</text></svg>`;
    const R = [11, 15, 20][c.size] * (c.count === 1 ? 1.5 : 1);
    const body = SLOTS[c.count].map(([x, y]) => shapeSvg(c.shape, c.count === 1 ? 50 : x, c.count === 1 ? 50 : y, R, c.fill)).join('');
    return `<svg viewBox="0 0 100 100" width="${px}" height="${px}" class="cell"><rect x="2" y="2" width="96" height="96" rx="8" fill="#fff" stroke="#c9cfdb" stroke-width="2"/>${body}</svg>`;
  };
  RG.matrixSvg = (q, px) => `<div class="grid g${q.data.n}">${q.data.cells.map(c => RG.cellSvg(c, px)).join('')}</div>`;

  RG.register({ key: 'figureMatrix', area: 'spatial', name: { en: 'Figure Matrix', ja: '図形の行列' }, gen, check, _solve: solve });
})(globalThis.RG);
