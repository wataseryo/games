// Figure Analysis：紙を折って穴をあけ、広げたらどうなるか
// 紙は 1×1 の正方形（y は下向き）。穴の位置は 6×6 のマスの中心。
// 折り方：L 左を右へ／R 右を左へ／T 上を下へ／B 下を上へ／D1・D2 ななめ（y=x の線で折る）。
// 広げた穴 = あけた穴を、後の折り目から順に鏡うつしで足していったもの。
// 検査：同じ計算をやり直し、選択肢のうち合うのが1つだけであること。
'use strict';
(function (RG) {
  const G = 6, P = i => (i + .5) / G;
  const FOLD = {
    L: { keep: (x, y) => x >= .5, ref: ([i, j]) => [G - 1 - i, j], line: [[.5, 0], [.5, 1]], from: [.22, .5], to: [.78, .5], en: 'left side over to the right', ja: '左半分を右へ' },
    R: { keep: (x, y) => x <= .5, ref: ([i, j]) => [G - 1 - i, j], line: [[.5, 0], [.5, 1]], from: [.78, .5], to: [.22, .5], en: 'right side over to the left', ja: '右半分を左へ' },
    T: { keep: (x, y) => y >= .5, ref: ([i, j]) => [i, G - 1 - j], line: [[0, .5], [1, .5]], from: [.5, .22], to: [.5, .78], en: 'top down to the bottom', ja: '上半分を下へ' },
    B: { keep: (x, y) => y <= .5, ref: ([i, j]) => [i, G - 1 - j], line: [[0, .5], [1, .5]], from: [.5, .78], to: [.5, .22], en: 'bottom up to the top', ja: '下半分を上へ' },
    D1: { keep: (x, y) => y >= x, ref: ([i, j]) => [j, i], line: [[0, 0], [1, 1]], from: [.72, .28], to: [.28, .72], en: 'top-right corner down to the bottom-left', ja: '右上の三角を左下へ' },
    D2: { keep: (x, y) => y <= x, ref: ([i, j]) => [j, i], line: [[0, 0], [1, 1]], from: [.28, .72], to: [.72, .28], en: 'bottom-left corner up to the top-right', ja: '左下の三角を右上へ' },
  };
  const key = h => h.map(([i, j]) => i + ',' + j).sort().join(' ');

  function unfold(folds, punches) {
    let s = new Map(punches.map(p => [p.join(','), p]));
    for (let f = folds.length - 1; f >= 0; f--) for (const p of [...s.values()]) { const q = FOLD[folds[f]].ref(p); s.set(q.join(','), q); }
    return [...s.values()];
  }
  const inside = (folds, [i, j]) => folds.every(f => FOLD[f].keep(P(i), P(j))) && !(folds.some(f => f[0] === 'D') && i === j);

  function check(q) {
    const { folds, punches, opts } = q.data;
    if (!punches.every(p => inside(folds, p))) return { ok: false, why: '折った紙の外に穴がある' };
    const ans = key(unfold(folds, punches)), keys = opts.map(key);
    if (new Set(keys).size !== 5) return { ok: false, why: '選択肢が重なっている' };
    if (keys.filter(k => k === ans).length !== 1 || keys[q.answer] !== ans) return { ok: false, why: '正解が1つに決まらない' };
    return { ok: true };
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    for (let t = 0; t < RG.GIVE_UP; t++) {
      let folds;
      const axisX = r.pick(['L', 'R']), axisY = r.pick(['T', 'B']);
      if (level === 1) folds = r.chance(.5) ? [r.pick([axisX, axisY, 'D1', 'D2'])] : r.shuffle([axisX, axisY]);
      else if (level === 2) folds = r.chance(.35) ? [r.pick(['D1', 'D2'])] : r.shuffle([axisX, axisY]);
      else folds = r.chance(.3) ? [r.pick(['D1', 'D2'])] : r.shuffle([axisX, axisY]);
      const nHoles = level === 1 ? (folds.length === 1 ? 2 : 1) : level === 2 ? r.pick([2, 3]) : r.pick([3, 4]);
      const spots = [];
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) if (inside(folds, [i, j])) spots.push([i, j]);
      const punches = r.shuffle(spots).slice(0, nHoles);
      const ans = unfold(folds, punches);
      // 不正解：広げていない／ちがう向きに広げた／1つ足りない／1つ多い／1マスずれた
      const other = { L: 'T', R: 'B', T: 'L', B: 'R', D1: 'L', D2: 'T' };
      const cand = [punches, unfold(folds.map(f => other[f]), punches), ans.slice(1),
        [...ans, [r.int(0, G - 1), r.int(0, G - 1)]], ans.map(([i, j]) => [Math.min(G - 1, i + 1), j]), ans.map(([i, j]) => [i, Math.min(G - 1, j + 1)]),
        unfold(folds.slice(0, 1), punches), unfold([...folds, other[folds[0]]], punches)];
      // 3段目：穴を1つだけ動かした・1つだけ消した、の「ほとんど正解」を多めにまぜる
      if (level === 3) { const has = new Set(ans.map(p => p.join(','))); for (let k = 0; k < 6; k++) { const i = r.int(0, ans.length - 1), [a, b] = ans[i], m = [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]].filter(([x, y]) => x >= 0 && y >= 0 && x < G && y < G && !has.has(x + ',' + y)); if (m.length) { const c = ans.slice(); c[i] = r.pick(m); cand.unshift(c); } } }
      const seen = new Set([key(ans)]), wrong = [];
      for (const c of (level === 3 ? cand : r.shuffle(cand.slice(0, 2)).concat(r.shuffle(cand.slice(2))))) { const k = key(c); if (c.length && !seen.has(k) && wrong.length < 4) { seen.add(k); wrong.push(c); } }
      if (wrong.length < 4) continue;
      const { options, answer } = RG.arrange(r, ans, wrong);
      const steps = folds.map(f => FOLD[f]);
      const q = {
        id: RG.idOf('figureAnalysis', level, seed), type: 'figureAnalysis', level, seed, family: folds.join('') + ':' + nHoles,
        prompt: { en: 'A square of paper is folded, and then holes are punched. What does it look like when it is opened?', ja: '正方形の紙を折って、穴をあけました。広げるとどう見える？' },
        stem: { kind: 'fold' }, options: options.map((_, i) => i), answer, data: { folds, punches, opts: options },
        explain: {
          en: `The paper is folded ${steps.map(s => s.en).join(', then ')}. When you open it, each hole is copied like a mirror across ${folds.length > 1 ? 'each fold line' : 'the fold line'}. So there are ${ans.length} holes.`,
          ja: `紙を${steps.map(s => s.ja).join('、次に')}折っています。広げると、穴は折り目を鏡にしたように写るので、穴は ${ans.length} 個になります。`,
        },
      };
      if (check(q).ok) return q;
    }
    throw new Error('figureAnalysis: 問題を作れなかった ' + seed);
  }

  // ---- 描く ----
  const S = 100, M = 8, X = v => M + v * (S - 2 * M);
  function clip(poly, keep) {   // 正方形を、残す側だけに切る
    // 辺と折り目の交わる点を、半分ずつ近づけて求める
    const out = [], edge = (a, b) => { let lo = 0, hi = 1; const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (keep(...at(m)) === keep(...a)) lo = m; else hi = m; } return at((lo + hi) / 2); };
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ka = keep(...a), kb = keep(...b);
      if (ka) out.push(a);
      if (ka !== kb) out.push(edge(a, b));
    }
    return out;
  }
  const pts = poly => poly.map(([x, y]) => `${X(x).toFixed(1)},${X(y).toFixed(1)}`).join(' ');
  const svg = (body, px) => `<svg viewBox="0 0 ${S} ${S}" width="${px}" height="${px}" class="cell"><rect x="1" y="1" width="98" height="98" rx="8" fill="#fff" stroke="#c9cfdb" stroke-width="2"/>${body}</svg>`;
  const hole = ([i, j]) => `<circle cx="${X(P(i)).toFixed(1)}" cy="${X(P(j)).toFixed(1)}" r="5" fill="#1d2433"/>`;

  function stemHtml(q, px = 110) {
    const { folds, punches } = q.data;
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const panels = [];
    for (const f of folds) {
      const F = FOLD[f], after = clip(poly, F.keep);
      const [a, b] = F.line, arrow = `<line x1="${X(F.from[0])}" y1="${X(F.from[1])}" x2="${X(F.to[0])}" y2="${X(F.to[1])}" stroke="#2f5bd3" stroke-width="3" marker-end="url(#rg-arrow)"/>`;
      panels.push(svg(`<polygon points="${pts(poly)}" fill="#f3ead2" stroke="#8a7a55" stroke-width="2"/><polygon points="${pts(after)}" fill="#e6d7ad"/><line x1="${X(a[0])}" y1="${X(a[1])}" x2="${X(b[0])}" y2="${X(b[1])}" stroke="#5a4a2a" stroke-width="2" stroke-dasharray="5 4"/>${arrow}`, px));
      poly = after;
    }
    panels.push(svg(`<rect x="${M}" y="${M}" width="${S - 2 * M}" height="${S - 2 * M}" fill="none" stroke="#d6dae3" stroke-dasharray="3 4"/><polygon points="${pts(poly)}" fill="#e6d7ad" stroke="#8a7a55" stroke-width="2"/>${punches.map(hole).join('')}`, px));
    return `<div class="steps">${panels.map((p, i) => `${i ? '<span class="then">→</span>' : ''}${p}`).join('')}</div>`;
  }
  const optHtml = (q, i, px = 84) => svg(`<rect x="${M}" y="${M}" width="${S - 2 * M}" height="${S - 2 * M}" fill="#f3ead2" stroke="#8a7a55" stroke-width="2"/>${q.data.opts[i].map(hole).join('')}`, px);

  RG.register({ key: 'figureAnalysis', area: 'spatial', name: { en: 'Figure Analysis', ja: '折り紙と穴' }, gen, check, figOpts: true, stemHtml, optHtml, _unfold: unfold });
})(globalThis.RG);
