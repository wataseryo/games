// Figure Recognition：お手本の形が、そのままの大きさ・向きで隠れている図を選ぶ
// 図は、5×5 の点の格子に引いた線（横・縦・ななめ）の集まり。
// 検査：5つの図それぞれで、お手本をずらして重ねられる場所があるかを全部試し、入っている図が1つだけであること。
'use strict';
(function (RG) {
  const L = 4;   // 点は 0〜4
  const DIRS = { h: [1, 0], v: [0, 1], d: [1, 1], a: [-1, 1] };   // a は ／ 向き（左下へ）
  const ek = (x, y, d) => `${x},${y},${d}`;
  const parse = k => { const [x, y, d] = k.split(','); return [+x, +y, d]; };
  const ends = k => { const [x, y, d] = parse(k), [dx, dy] = DIRS[d]; return [[x, y], [x + dx, y + dy]]; };
  const valid = k => ends(k).every(([x, y]) => x >= 0 && y >= 0 && x <= L && y <= L);
  const ALL = [];
  for (let x = 0; x <= L; x++) for (let y = 0; y <= L; y++) for (const d of Object.keys(DIRS)) { const k = ek(x, y, d); if (valid(k)) ALL.push(k); }
  const BORDER = [...Array(L)].flatMap((_, i) => [ek(i, 0, 'h'), ek(i, L, 'h'), ek(0, i, 'v'), ek(L, i, 'v')]);
  const shift = (k, dx, dy) => { const [x, y, d] = parse(k); return ek(x + dx, y + dy, d); };

  function placements(fig, target) {   // お手本が入る場所の数
    const set = new Set(fig); let n = 0;
    for (let dx = -L; dx <= L; dx++) for (let dy = -L; dy <= L; dy++) if (target.every(k => set.has(shift(k, dx, dy)))) n++;
    return n;
  }
  function where(fig, target) { const set = new Set(fig); for (let dx = -L; dx <= L; dx++) for (let dy = -L; dy <= L; dy++) if (target.every(k => set.has(shift(k, dx, dy)))) return [dx, dy]; return null; }

  function check(q) {
    const { target, opts } = q.data;
    const has = opts.map(f => placements(f, target) > 0);
    if (has.filter(Boolean).length !== 1 || !has[q.answer]) return { ok: false, why: `お手本が入っている図が ${has.filter(Boolean).length} 個` };
    const ks = opts.map(f => [...f].sort().join(' '));
    if (new Set(ks).size !== 5) return { ok: false, why: '同じ図がある' };
    return { ok: true };
  }

  // お手本：つながった線を k 本（diag が false ならななめなし）
  function makeTarget(r, k, diag) {
    for (let t = 0; t < 100; t++) {
      const dirs = diag ? Object.keys(DIRS) : ['h', 'v'];
      let p = [r.int(0, 2), r.int(0, 2)]; const edges = [];
      for (let i = 0; i < k * 6 && edges.length < k; i++) {
        const opts = [];
        for (const d of dirs) { const [dx, dy] = DIRS[d]; opts.push(ek(p[0], p[1], d)); opts.push(ek(p[0] - dx, p[1] - dy, d)); }
        const e = r.pick(opts.filter(e => valid(e) && !edges.includes(e)));
        if (!e) break;
        edges.push(e);
        const [a, b] = ends(e); p = r.chance(.5) ? a : b;   // 線の先からも元からも伸ばす
        if (!(a[0] === p[0] && a[1] === p[1]) && !(b[0] === p[0] && b[1] === p[1])) p = b;
      }
      if (edges.length < k) continue;
      // 左上へ寄せ、大きさが 3×3 以内
      const pts = edges.flatMap(ends), mx = Math.min(...pts.map(p => p[0])), my = Math.min(...pts.map(p => p[1]));
      const tg = edges.map(e => shift(e, -mx, -my)), w = Math.max(...pts.map(p => p[0])) - mx, h = Math.max(...pts.map(p => p[1])) - my;
      if (w > 3 || h > 3 || w + h < 2) continue;
      return { tg, w, h };
    }
    return null;
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    const K = [0, 4, 5, 6][level], EXTRA = [0, 9, 13, 17][level], diag = true;
    for (let t = 0; t < RG.GIVE_UP; t++) {
      const T = makeTarget(r, K, diag); if (!T) continue;
      const { tg, w, h } = T;
      const clutter = (base) => { const s = new Set([...BORDER, ...base]); const pool = r.shuffle(ALL.filter(e => !s.has(e) && (diag || /[hv]$/.test(e)))); for (const e of pool.slice(0, EXTRA)) s.add(e); return [...s]; };
      const put = (edges) => { const dx = r.int(0, L - w), dy = r.int(0, L - h); return edges.map(e => shift(e, dx, dy)); };
      const right = clutter(put(tg));
      // まちがい：お手本の線を1本だけ別の線に変えたもの（似ているが入っていない）
      const wrong = [];
      for (let a = 0; a < 40 && wrong.length < 4; a++) {
        const near = tg.slice(); const i = r.int(0, near.length - 1);
        const alt = r.pick(ALL.filter(e => !tg.includes(e) && ends(e).some(([x, y]) => ends(tg[i]).some(([X, Y]) => X === x && Y === y)) && (diag || /[hv]$/.test(e))));
        if (!alt) continue;
        near[i] = alt;
        const pts = near.flatMap(ends), mx = Math.min(...pts.map(p => p[0])), my = Math.min(...pts.map(p => p[1]));
        const nw = Math.max(...pts.map(p => p[0])) - mx, nh = Math.max(...pts.map(p => p[1])) - my;
        if (nw > L || nh > L) continue;
        const dx = r.int(0, L - nw) - mx, dy = r.int(0, L - nh) - my;
        const f = clutter(near.map(e => shift(e, dx, dy)));
        if (placements(f, tg) === 0 && !wrong.some(x => [...x].sort().join() === [...f].sort().join())) wrong.push(f);
      }
      if (wrong.length < 4) continue;
      const { options, answer } = RG.arrange(r, right, wrong);
      const q = {
        id: RG.idOf('figureRecog', level, seed), type: 'figureRecog', level, seed, family: `${K}本${diag ? '+ななめ' : ''}`,
        prompt: { en: 'Which picture has the shape on the left hidden in it? The shape must be the same size and turned the same way.', ja: '左の形が隠れている図はどれ？ 大きさも向きも同じままで入っているものを選ぼう。' },
        stem: { kind: 'recog' }, options: options.map((_, i) => i), answer, data: { target: tg, opts: options },
        explain: { en: `The shape is hidden in picture ${'ABCDE'[answer]} (shown in orange below). In the other pictures, one line is different.`,
          ja: `形が隠れているのは ${'ABCDE'[answer]} です（下の図のオレンジの線）。ほかの図は、どこか1本の線がちがいます。` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('figureRecog: 問題を作れなかった ' + seed);
  }

  // ---- 描く：1マス 20、余白 10 ----
  const U = 20, O = 10, line = (k, col = '#1d2433', w = 3) => { const [[x1, y1], [x2, y2]] = ends(k); return `<line x1="${O + x1 * U}" y1="${O + y1 * U}" x2="${O + x2 * U}" y2="${O + y2 * U}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`; };
  const fig = (edges, px, extra = '') => `<svg viewBox="0 0 100 100" width="${px}" height="${px}" class="cell"><rect x="1" y="1" width="98" height="98" rx="8" fill="#fff" stroke="#c9cfdb" stroke-width="2"/>${edges.map(k => line(k)).join('')}${extra}</svg>`;
  // お手本は枠のまん中に置く（大きさは選択肢と同じ）
  const stemHtml = (q, px = 120) => { const pts = q.data.target.flatMap(ends), w = Math.max(...pts.map(p => p[0])), h = Math.max(...pts.map(p => p[1])); const c = q.data.target.map(k => shift(k, 0, 0)); return `<div class="steps"><div class="target"><div class="sub">Shape / お手本</div><svg viewBox="0 0 100 100" width="${px}" height="${px}" class="cell"><rect x="1" y="1" width="98" height="98" rx="8" fill="#fff" stroke="#c9cfdb" stroke-width="2"/><g transform="translate(${(L - w) * U / 2} ${(L - h) * U / 2})">${c.map(k => line(k)).join('')}</g></svg></div></div>`; };
  const optHtml = (q, i, px = 92) => fig(q.data.opts[i], px);
  const explainHtml = q => { const f = q.data.opts[q.answer], [dx, dy] = where(f, q.data.target); return fig(f, 130, q.data.target.map(k => line(shift(k, dx, dy), '#e8710a', 6)).join('')); };

  RG.register({ key: 'figureRecog', area: 'spatial', name: { en: 'Figure Recognition', ja: '隠れた図形さがし' }, gen, check, figOpts: true, stemHtml, optHtml, explainHtml });
})(globalThis.RG);
