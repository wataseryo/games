// Figure Classification：5つの図のうち、仲間はずれを選ぶ
// 図は { shape, fill, count, size }（図形の行列と同じ）。
// 検査：考えられるすべての「性質」（各属性の値、丸い形か、四角形か）で分けて、
// 「4つと1つ」に分かれる分け方の仲間はずれが、正解の1つだけであること。
'use strict';
(function (RG) {
  const VALS = { shape: ['circle', 'square', 'triangle', 'diamond', 'hexagon', 'star'], fill: ['solid', 'empty', 'striped', 'dotted'], count: [1, 2, 3], size: [0, 1, 2] };
  const KEYS = Object.keys(VALS);
  const FOUR = new Set(['square', 'diamond']);
  const PROPS = [];   // [名前, 判定, 英語の説明, 日本語の説明]
  const W = { circle: ['circles', '丸'], square: ['squares', '四角'], triangle: ['triangles', '三角'], diamond: ['diamonds', 'ひし形'], hexagon: ['hexagons', '六角形'], star: ['stars', '星'],
    solid: ['black', '黒くぬった'], empty: ['white', '白い'], striped: ['striped', 'しま模様の'], dotted: ['dotted', '点々の'] };
  const SZ = [['small', '小さい'], ['medium', '中くらいの'], ['large', '大きい']];
  for (const v of VALS.shape) PROPS.push([`shape=${v}`, c => c.shape === v, `are all ${W[v][0]}`, `どれも${W[v][1]}`]);
  for (const v of VALS.fill) PROPS.push([`fill=${v}`, c => c.fill === v, `are all ${W[v][0]}`, `どれも${W[v][1]}図形`]);
  for (const v of VALS.count) PROPS.push([`count=${v}`, c => c.count === v, `all have ${v} shape${v > 1 ? 's' : ''}`, `どれも図形が ${v} つ`]);
  for (const v of VALS.size) PROPS.push([`size=${v}`, c => c.size === v, `are all ${SZ[v][0]}`, `どれも${SZ[v][1]}図形`]);
  PROPS.push(['four-sided', c => FOUR.has(c.shape), 'all have four straight sides', 'どれも辺が4本の四角形']);
  PROPS.push(['curved', c => c.shape === 'circle', 'all have no corners', 'どれも角がない']);
  const same = (a, b) => KEYS.every(k => a[k] === b[k]);

  function splits(cells) {
    const out = [];
    for (const [name, fn] of PROPS) {
      const ins = cells.map(fn), n = ins.filter(Boolean).length;
      if (n === 4) out.push([name, ins.indexOf(false)]);
      // 「1つだけ丸い」は、ほかの4つが「角がある」でまとまるので仲間はずれの理由になる
      if (n === 1 && name === 'curved') out.push([name + '(1つだけ)', ins.indexOf(true)]);
    }
    return out;
  }

  function check(q) {
    const cells = q.data.opts;
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (same(cells[i], cells[j])) return { ok: false, why: '同じ図がある' };
    if (cells.some(c => c.count === 3 && c.size === 2)) return { ok: false, why: '大きい図形3つは描けない' };
    // 4つがそろう性質があり、1つだけちがう性質（正解のほかが目立つ）もふくめて、仲間はずれが1つに決まる
    const s = splits(cells), four = s.filter(([n]) => !n.endsWith('(1つだけ)'));
    if (!four.length) return { ok: false, why: '4つがそろう性質がない' };
    const ans = new Set(s.map(x => x[1]));
    if (ans.size !== 1 || !ans.has(q.answer)) return { ok: false, why: '仲間はずれが割れる: ' + JSON.stringify(s) };
    return { ok: true };
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    for (let t = 0; t < RG.GIVE_UP * 2; t++) {
      // 決め手の性質
      // 1段目：決め手は何でも・2つが変わる、2段目：3つが変わる、3段目：目立たない決め手（四角形か・数・大きさ）で3つが変わる
      const key = level === 1 ? r.pick(KEYS) : level === 2 ? r.pick(['four-sided', 'count', 'size', 'shape', 'fill']) : r.pick(['four-sided', 'count', 'size']);
      const nVary = level === 1 ? 2 : 3;
      const base = { shape: r.pick(VALS.shape), fill: r.pick(VALS.fill), count: r.pick([1, 2]), size: r.pick([1, 2]) };
      const others = r.shuffle(KEYS.filter(k => k !== key && !(key === 'four-sided' && k === 'shape'))).slice(0, nVary);
      const cells = [];
      for (let i = 0; i < 5; i++) {
        const c = { ...base };
        for (const k of others) c[k] = r.pick(VALS[k]);
        if (key === 'four-sided') c.shape = r.pick(['square', 'diamond']);
        cells.push(c);
      }
      const odd = cells[4];
      if (key === 'four-sided') odd.shape = r.pick(['circle', 'triangle', 'hexagon', 'star']);
      else odd[key] = r.pick(VALS[key].filter(v => v !== base[key]));
      if (cells.some(c => c.count === 3 && c.size === 2)) continue;
      const { options, answer } = RG.arrange(r, odd, cells.slice(0, 4));
      const prop = key === 'four-sided' ? PROPS.find(p => p[0] === 'four-sided') : PROPS.find(p => p[0] === `${key}=${base[key]}`);
      const q = {
        id: RG.idOf('figureClass', level, seed), type: 'figureClass', level, seed, family: key + '/' + others.join('+'),
        prompt: { en: 'Four of these pictures are alike in some way. Which one is different?', ja: '4つの図には共通点があります。仲間はずれの図はどれ？' },
        stem: { kind: 'none' }, options: options.map((_, i) => i), answer, data: { opts: options },
        explain: { en: `The other four ${prop[2]}. Picture ${'ABCDE'[answer]} does not.`, ja: `ほかの4つは${prop[3]}です。${'ABCDE'[answer]} だけがちがいます。` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('figureClass: 問題を作れなかった ' + seed);
  }

  RG.register({ key: 'figureClass', area: 'spatial', name: { en: 'Figure Classification', ja: '仲間はずれの図形' }, gen, check,
    figOpts: true, optHtml: (q, i) => RG.cellSvg(q.data.opts[i], 84) });
})(globalThis.RG);
