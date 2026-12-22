// Number Series：数列の次の数
// 作る規則と、検査に使う「当てはめ（fitter）」は別々に書く。
// 検査では、見えている数にすべての当てはめを試し、合うものの答えが全部同じかを確かめる。
'use strict';
(function (RG) {
  const MAX = 999;

  // ---- 作る側：規則の種類ごとに、数の並びと解説を返す ----
  const sign = d => (d < 0 ? `subtract ${-d}` : `add ${d}`);
  const signJa = d => (d < 0 ? `${-d} を引いて` : `${d} を足して`);
  const FAMILIES = {
    arith: { lv: [1], make(r, lv, m) {
      const d = r.pick([7, 8, 9, 11, 12, 13, 15, 17, 19, 21, 25, -6, -7, -8, -9, -11, -12]);
      const a = d > 0 ? r.int(1, 30) : r.int(-d * m + 2, -d * m + 40);
      return { seq: [...Array(m + 1)].map((_, i) => a + d * i), en: `The rule is: ${sign(d)} each time.`, ja: `毎回 ${signJa(d).replace('して', '')}います。` };
    } },
    geo: { lv: [1], make(r, lv, m) {
      const k = r.pick([2, 3, 4]);
      const a = r.int(1, k === 2 ? 6 : k === 3 ? 3 : 1);
      return { seq: [...Array(m + 1)].map((_, i) => a * k ** i), en: `The rule is: multiply by ${k} each time.`, ja: `毎回 ${k} 倍しています。` };
    } },
    halve: { lv: [1], make(r, lv, m) {
      const k = 2, last = r.int(1, 5) * 3;
      const seq = [...Array(m + 1)].map((_, i) => last * k ** (m - i));
      return { seq, en: 'The rule is: divide by 2 each time.', ja: '毎回 2 で割っています（半分にしています）。' };
    } },
    grow: { lv: [1, 2], make(r, lv, m) {   // 足す数が一定ずつ増える
      const d0 = r.int(1, 6), k = lv === 1 ? r.int(1, 3) : r.int(2, 5), a = r.int(1, 20);
      const seq = [a]; for (let i = 0; i < m; i++) seq.push(seq[i] + d0 + k * i);
      return { seq, en: `The amount you add goes up by ${k} each time (+${d0}, +${d0 + k}, +${d0 + 2 * k}, ...).`, ja: `足す数が ${k} ずつ増えています（+${d0}、+${d0 + k}、+${d0 + 2 * k}…）。` };
    } },
    squares: { lv: [1, 2], make(r, lv, m) {
      const s = r.int(1, 4), c = lv === 1 ? 0 : r.pick([-1, 1, 2, 3]);
      const seq = [...Array(m + 1)].map((_, i) => (s + i) ** 2 + c);
      const cE = c ? ` ${c > 0 ? 'plus' : 'minus'} ${Math.abs(c)}` : '', cJ = c ? `に ${c > 0 ? c + ' を足した' : -c + ' を引いた'}数` : '';
      return { seq, en: `These are square numbers${cE}: ${s}×${s}${c ? (c > 0 ? '+' : '') + c : ''}, ${s + 1}×${s + 1}${c ? (c > 0 ? '+' : '') + c : ''}, ...`, ja: `同じ数どうしをかけた数（${s}×${s}、${s + 1}×${s + 1}…）${cJ}です。` };
    } },
    twin: { lv: [2], make(r, lv, m) {     // 2つの数列が交互
      const a = r.int(1, 20), b = r.int(1, 40), d1 = r.pick([1, 2, 3, 4, 5, 10]), d2 = r.pick([-1, -2, -3, 2, 3, 5]);
      if (d1 === d2) return null;
      const seq = [...Array(m + 1)].map((_, i) => (i % 2 ? b + d2 * (i >> 1) : a + d1 * (i >> 1)));
      return { seq, en: `Two patterns take turns. The 1st, 3rd, 5th... numbers ${sign(d1)}. The 2nd, 4th, 6th... numbers ${sign(d2)}.`, ja: `2つの数列が交互に並んでいます。1・3・5番目は毎回 ${signJa(d1).replace('して', '')}、2・4・6番目は毎回 ${signJa(d2).replace('して', '')}います。` };
    } },
    fib: { lv: [2], make(r, lv, m) {
      const seq = [r.int(1, 6), r.int(1, 9)]; while (seq.length < m + 1) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
      return { seq, en: 'Each number is the sum of the two numbers before it.', ja: 'すぐ前の2つの数を足すと、次の数になります。' };
    } },
    linrec: { lv: [2, 3], make(r, lv, m) {     // ×p して +q
      const p = r.pick([2, 3]), q = r.pick([-2, -1, 1, 2, 3]), a = r.int(1, 4);
      const seq = [a]; for (let i = 0; i < m; i++) seq.push(seq[i] * p + q);
      return { seq, en: `The rule is: multiply by ${p}, then ${sign(q)}.`, ja: `${p} 倍してから、${signJa(q).replace('して', '')}います。` };
    } },
    altops: { lv: [2, 3], make(r, lv, m) {     // +a と ×b を交互に
      const a = r.int(1, 5), b = 2, s = r.int(1, 4);
      const seq = [s]; for (let i = 0; i < m; i++) seq.push(i % 2 ? seq[i] * b : seq[i] + a);
      return { seq, en: `The rule takes turns: add ${a}, then multiply by ${b}, and repeat.`, ja: `「${a} を足す」と「${b} 倍する」を交互にくり返しています。` };
    } },
    double: { lv: [2], make(r, lv, m) {     // 足す数が2倍ずつ
      const d0 = r.int(1, 3), a = r.int(1, 15);
      const seq = [a]; for (let i = 0; i < m; i++) seq.push(seq[i] + d0 * 2 ** i);
      return { seq, en: `The amount you add doubles each time (+${d0}, +${d0 * 2}, +${d0 * 4}, ...).`, ja: `足す数が毎回 2 倍になっています（+${d0}、+${d0 * 2}、+${d0 * 4}…）。` };
    } },
    factorial: { lv: [3], make(r, lv, m) {   // ×1, ×2, ×3 … とかける数が増える
      const a = r.int(1, 2), s = r.int(1, 2), seq = [a]; for (let i = 0; i < m; i++) seq.push(seq[i] * (s + i));
      return { seq, en: `The number you multiply by goes up by 1 each time (×${s}, ×${s + 1}, ×${s + 2}, ...).`, ja: `かける数が 1 ずつ増えています（×${s}、×${s + 1}、×${s + 2}…）。` };
    } },
    trib: { lv: [3], make(r, lv, m) {       // 前の3つの和
      const seq = [r.int(1, 3), r.int(1, 4), r.int(2, 6)]; while (seq.length < m + 1) seq.push(seq[seq.length - 1] + seq[seq.length - 2] + seq[seq.length - 3]);
      return { seq, en: 'Each number is the sum of the three numbers before it.', ja: 'すぐ前の3つの数を足すと、次の数になります。' };
    } },
    cubes: { lv: [3], make(r, lv, m) {
      const s = r.int(1, 3), c = r.pick([0, -1, 1, 2]);
      const seq = [...Array(m + 1)].map((_, i) => (s + i) ** 3 + c);
      return { seq, en: `These are cube numbers (${s}×${s}×${s}, ${s + 1}×${s + 1}×${s + 1}, ...)${c ? (c > 0 ? ' plus ' + c : ' minus ' + -c) : ''}.`, ja: `同じ数を3回かけた数（${s}×${s}×${s}、${s + 1}×${s + 1}×${s + 1}…）${c ? (c > 0 ? 'に ' + c + ' を足した数' : 'から ' + -c + ' を引いた数') : ''}です。` };
    } },
    mixtwin: { lv: [3], make(r, lv, m) {    // 足していく数列と、かけていく数列が交互
      const a = r.int(2, 30), d = r.pick([3, 4, 5, 6, 7, -2, -3]), b = r.int(1, 3), k = r.pick([2, 3]);
      const seq = [...Array(m + 1)].map((_, i) => (i % 2 ? b * k ** (i >> 1) : a + d * (i >> 1)));
      return { seq, en: `Two patterns take turns. The 1st, 3rd, 5th... numbers ${sign(d)}. The 2nd, 4th, 6th... numbers are multiplied by ${k}.`, ja: `2つの数列が交互に並んでいます。1・3・5番目は毎回 ${signJa(d).replace('して', '')}、2・4・6番目は毎回 ${k} 倍しています。` };
    } },
    altpm: { lv: [2, 3], make(r, lv, m) {   // +a と −b を交互に
      const a = r.int(4, 12), b = r.int(1, a - 2), s = r.int(1, 30);
      const seq = [s]; for (let i = 0; i < m; i++) seq.push(i % 2 ? seq[i] - b : seq[i] + a);
      return { seq, en: `The rule takes turns: add ${a}, then subtract ${b}, and repeat.`, ja: `「${a} を足す」と「${b} を引く」を交互にくり返しています。` };
    } },
  };

  // ---- 検査する側：当てはめ。合えば次の数を、合わなければ null を返す ----
  const diffs = t => t.slice(1).map((v, i) => v - t[i]);
  const allEq = a => a.every(v => v === a[0]);
  const ratioFit = t => {           // 毎回同じ数をかける（分数の比も含む）
    if (t.length < 3 || t.some(v => v === 0)) return null;
    for (let i = 1; i < t.length - 1; i++) if (t[i] * t[i] !== t[i - 1] * t[i + 1]) return null;
    return t[t.length - 1] * t[1] / t[0];
  };
  const polyFit = (t, deg) => {     // deg 回差をとると一定
    const rows = [t]; for (let k = 0; k < deg; k++) rows.push(diffs(rows[k]));
    const last = rows[deg]; if (last.length < 2 || !allEq(last)) return null;
    let v = last[0]; for (let k = deg - 1; k >= 0; k--) v = rows[k][rows[k].length - 1] + v; return v;
  };
  const FITTERS = {
    ratioStep: t => {               // かける数が一定ずつ増える（×1, ×2, ×3 …）
      if (t.length < 4 || t.some(v => v === 0)) return null;
      const q = t.slice(1).map((v, i) => v / t[i]); if (!q.every(Number.isInteger)) return null;
      const d = q[1] - q[0]; for (let i = 2; i < q.length; i++) if (q[i] - q[i - 1] !== d) return null;
      return t[t.length - 1] * (q[q.length - 1] + d);
    },
    trib: t => { if (t.length < 5) return null; for (let i = 3; i < t.length; i++) if (t[i] !== t[i - 1] + t[i - 2] + t[i - 3]) return null; return t[t.length - 1] + t[t.length - 2] + t[t.length - 3]; },
    arith: t => polyFit(t, 1),
    quad: t => (t.length >= 4 ? polyFit(t, 2) : null),
    cubic: t => (t.length >= 5 ? polyFit(t, 3) : null),
    geo: t => ratioFit(t),
    diffgeo: t => { const d = diffs(t); if (d.length < 3) return null; const p = ratioFit(d); return p === null ? null : t[t.length - 1] + p; },
    twin: t => {
      if (t.length < 6) return null;
      const ev = t.filter((_, i) => i % 2 === 0), od = t.filter((_, i) => i % 2), nx = t.length % 2 ? od : ev;
      const ok = s => polyFit(s, 1) !== null || ratioFit(s) !== null;
      if (!ok(ev) || !ok(od)) return null;
      const a = polyFit(nx, 1), g = ratioFit(nx);
      return a !== null ? a : g;
    },
    fib: t => { if (t.length < 4) return null; for (let i = 2; i < t.length; i++) if (t[i] !== t[i - 1] + t[i - 2]) return null; return t[t.length - 1] + t[t.length - 2]; },
    linrec: t => {                  // 次 = p×前 + q（p, q は整数）
      if (t.length < 4 || t[1] === t[0]) return null;
      const p = (t[2] - t[1]) / (t[1] - t[0]); if (!Number.isInteger(p)) return null;
      const q = t[1] - p * t[0]; for (let i = 1; i < t.length; i++) if (t[i] !== p * t[i - 1] + q) return null;
      return p * t[t.length - 1] + q;
    },
    altdiff: t => { const d = diffs(t); if (d.length < 4) return null; for (let i = 2; i < d.length; i++) if (d[i] !== d[i - 2]) return null; return t[t.length - 1] + d[d.length - 2]; },
    altops: t => {                  // +a と ×b を交互に（どちらから始まっても）
      if (t.length < 5) return null;
      for (const start of [0, 1]) {
        let a = null, b = null, ok = true;
        for (let i = 0; i < t.length - 1 && ok; i++) {
          if ((i + start) % 2 === 0) { const x = t[i + 1] - t[i]; if (a === null) a = x; else if (a !== x) ok = false; }
          else { if (t[i] === 0) { ok = false; break; } const x = t[i + 1] / t[i]; if (b === null) b = x; else if (b !== x) ok = false; }
        }
        if (ok && b !== 1) { const i = t.length - 1; return (i + start) % 2 === 0 ? t[i] + a : t[i] * b; }
      }
      return null;
    },
  };

  // すべての当てはめを試して、合うものの答え
  function predictions(terms) {
    const out = {};
    for (const [k, f] of Object.entries(FITTERS)) { const v = f(terms); if (v !== null && Number.isFinite(v)) out[k] = v; }
    return out;
  }

  function check(q) {
    const { terms } = q.data, opts = q.options.map(Number), ans = opts[q.answer];
    const pr = predictions(terms), vals = [...new Set(Object.values(pr))];
    if (vals.length !== 1) return { ok: false, why: '規則が1つに決まらない: ' + JSON.stringify(pr) };
    if (vals[0] !== ans) return { ok: false, why: '正解が規則と合わない' };
    if (new Set(opts).size !== 5) return { ok: false, why: '選択肢が重なっている' };
    if (opts.filter(v => v === ans).length !== 1) return { ok: false, why: '正解が2つある' };
    return { ok: true };
  }

  function wrongs(r, terms, ans) {
    const last = terms[terms.length - 1], d = last - terms[terms.length - 2], d2 = terms[terms.length - 2] - terms[terms.length - 3];
    const tries = [last + d, last + d2, ans + 1, ans - 1, ans + 2, ans - 2, ans + d, ans - d, ans + 10, ans - 10, last * 2, ans + 3, ans - 3, ans + 5];
    const neg = terms.some(v => v < 0);
    const pool = [...new Set(tries)].filter(v => v !== ans && (neg || v >= 0) && Number.isInteger(v));
    const first = pool.slice(0, 2), rest = r.shuffle(pool.slice(2));
    return [...first, ...rest].slice(0, 4);
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    const fams = Object.entries(FAMILIES).filter(([, f]) => f.lv.includes(level));
    for (let t = 0; t < RG.GIVE_UP; t++) {
      const [key, fam] = r.pick(fams), m = level === 1 ? 5 : 6;
      const made = fam.make(r, level, m); if (!made) continue;
      const terms = made.seq.slice(0, m), ans = made.seq[m];
      if (made.seq.some(v => Math.abs(v) > MAX) || !Number.isInteger(ans)) continue;
      const pr = predictions(terms); if (new Set(Object.values(pr)).size !== 1 || Object.values(pr)[0] !== ans) continue;
      const w = wrongs(r, terms, ans); if (w.length < 4) continue;
      const { options, answer } = RG.arrange(r, ans, w);
      const q = {
        id: RG.idOf('numSeries', level, seed), type: 'numSeries', level, seed, family: key,
        prompt: { en: 'Which number comes next in the series?', ja: '次に来る数はどれ？' },
        stem: { kind: 'series', text: terms.join(',  ') + ',  ?' },
        options: options.map(String), answer, data: { terms },
        explain: { en: `${made.en} So the next number is ${ans}.`, ja: `${made.ja} だから次は ${ans} です。` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('numSeries: 問題を作れなかった ' + seed);
  }

  RG.register({ key: 'numSeries', area: 'quant', name: { en: 'Number Series', ja: '数列' }, gen, check, _fitters: FITTERS });
})(globalThis.RG);
