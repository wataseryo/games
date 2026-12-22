// Number Analogies：[a → b] [c → d] と同じ規則で [e → ?]
// 検査に使う規則の範囲（README にも書く）：
//   ×k ＋ m（k は 1〜12 の整数か 1/2・1/3・1/4・1/5、m は −30〜30 の整数）、
//   k×x×x ＋ m（k は 1〜3）、x×x×x ＋ m、x×(x+1) ＋ m（m は −30〜30）
// 2つの例に合う規則をすべて探し、e に当てはめた答えが全部同じになる問題だけを出す。
'use strict';
(function (RG) {
  const KS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1 / 2, 1 / 3, 1 / 4, 1 / 5], MLIM = 30;
  const near = (a, b) => Math.abs(a - b) < 1e-9;

  function candidates(pairs) {   // 例の組に合う規則と、その規則の関数
    const out = [];
    for (const k of KS) {
      const m = pairs[0][1] - k * pairs[0][0];
      if (Math.abs(m) <= MLIM && near(m, Math.round(m)) && pairs.every(([x, y]) => near(k * x + Math.round(m), y))) out.push(['lin', k, Math.round(m)]);
    }
    const pow = { sq: x => x * x, cube: x => x * x * x, xx1: x => x * (x + 1) };
    for (const [kind, f] of Object.entries(pow)) for (const k of kind === 'sq' ? [1, 2, 3] : [1]) {
      const m = pairs[0][1] - k * f(pairs[0][0]); if (Math.abs(m) <= MLIM && pairs.every(([x, y]) => k * f(x) + m === y)) out.push([kind, k, m]);
    }
    return out;
  }
  const apply = ([kind, k, m], x) => (kind === 'sq' ? k * x * x + m : kind === 'cube' ? x * x * x + m : kind === 'xx1' ? x * (x + 1) + m : k * x + m);

  function check(q) {
    const { pairs, e } = q.data, opts = q.options.map(Number), ans = opts[q.answer];
    const c = candidates(pairs);
    if (!c.length) return { ok: false, why: '合う規則がない' };
    const vals = [...new Set(c.map(f => +apply(f, e).toFixed(6)))];
    if (vals.length !== 1) return { ok: false, why: '規則が割れる: ' + JSON.stringify(c) };
    if (vals[0] !== ans || !Number.isInteger(ans)) return { ok: false, why: '正解が規則と合わない' };
    if (new Set(opts).size !== 5) return { ok: false, why: '選択肢が重なっている' };
    return { ok: true };
  }

  const ruleText = ([kind, k, m]) => {
    const mE = m ? (m > 0 ? `, then add ${m}` : `, then subtract ${-m}`) : '', mJ = m ? (m > 0 ? `、${m} を足す` : `、${-m} を引く`) : '';
    if (kind === 'sq') return k === 1 ? [`Multiply the number by itself${mE}.`, `同じ数どうしをかける${mJ}。`] : [`Multiply the number by itself, then multiply by ${k}${mE}.`, `同じ数どうしをかけて ${k} 倍する${mJ}。`];
    if (kind === 'cube') return [`Multiply the number by itself three times (x×x×x)${mE}.`, `同じ数を3回かける（x×x×x）${mJ}。`];
    if (kind === 'xx1') return [`Multiply the number by the next number (x×(x+1))${mE}.`, `その数と、1 大きい数をかける（x×(x+1)）${mJ}。`];
    if (k === 1) return [m > 0 ? `Add ${m}.` : `Subtract ${-m}.`, m > 0 ? `${m} を足す。` : `${-m} を引く。`];
    if (k < 1) { const d = Math.round(1 / k); return [`Divide by ${d}${mE}.`, `${d} で割る${mJ}。`]; }
    return [`Multiply by ${k}${mE}.`, `${k} 倍する${mJ}。`];
  };

  function gen(seed, level) {
    const r = RG.rng(seed);
    for (let t = 0; t < RG.GIVE_UP; t++) {
      let rule;
      if (level === 1) rule = r.chance(.6) ? ['lin', r.pick([2, 3, 4, 5]), r.pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5])] : ['lin', r.pick([1 / 2, 1 / 3, 1 / 4]), r.pick([0, 0, 1, -1])];
      else if (level === 2) rule = r.pick([['sq', 1, r.pick([0, -1, 1, 2, -2, 3])], ['lin', r.pick([6, 7, 8, 9, 11, 12]), r.pick([-9, -7, -4, 3, 5, 8])], ['lin', r.pick([1 / 2, 1 / 3, 1 / 5]), r.pick([-3, -1, 1, 2, 4])]]);
      else rule = r.pick([['sq', r.pick([2, 3]), r.pick([0, -1, 1, 3, -3, 5])], ['cube', 1, r.pick([0, 1, -1, 2, -2])], ['xx1', 1, r.pick([0, 1, -1, 2, -3])], ['sq', 1, r.pick([-5, -4, 4, 5, 6, -6])], ['lin', r.pick([1 / 2, 1 / 4]), r.pick([-7, -5, 6, 9])]]);
      const k = rule[1], step = k < 1 ? Math.round(1 / k) : 1;
      const xs = r.shuffle([...Array(rule[0] === 'cube' ? 8 : rule[0] !== 'lin' ? 12 : 20)].map((_, i) => (i + 2) * step)).slice(0, 3);
      const ys = xs.map(x => apply(rule, x));
      if (ys.some(y => !Number.isInteger(y) || y < 0 || y > 999)) continue;
      const pairs = [[xs[0], ys[0]], [xs[1], ys[1]]], e = xs[2], ans = ys[2];
      // 不正解：近い数、別の規則のつもりの数
      const tries = [ans + 1, ans - 1, ans + 2, ans - 2, ans + Math.abs(rule[2] || 3), ans - Math.abs(rule[2] || 3), e + (ys[0] - xs[0]), ans + 10, ans - 10, e * 2, e + ans % 7 + 1];
      const w = r.shuffle([...new Set(tries)].filter(v => v !== ans && v >= 0)).slice(0, 4);
      if (w.length < 4) continue;
      const { options, answer } = RG.arrange(r, ans, w);
      const [en, ja] = ruleText(rule);
      const q = {
        id: RG.idOf('numAnalogy', level, seed), type: 'numAnalogy', level, seed, family: rule[0] + (k < 1 ? 'div' : k === 1 ? '' : 'x' + k) + (rule[2] ? '+m' : ''),
        prompt: { en: 'The numbers in each pair follow the same rule. Which number completes the last pair?', ja: 'どの組も同じ規則でできています。最後の組の ? に入る数はどれ？' },
        stem: { kind: 'numPairs', pairs, e }, options: options.map(String), answer, data: { pairs, e },
        explain: { en: `The rule is: ${en.charAt(0).toLowerCase() + en.slice(1)} ${pairs.map(([x, y]) => `${x} → ${y}`).join(', ')}. So ${e} → ${ans}.`,
          ja: `規則は「${ja.replace(/。$/, '')}」。${pairs.map(([x, y]) => `${x} → ${y}`).join('、')}。だから ${e} → ${ans} です。` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('numAnalogy: 問題を作れなかった ' + seed);
  }

  RG.register({ key: 'numAnalogy', area: 'quant', name: { en: 'Number Analogies', ja: '数の類推' }, gen, check, _candidates: candidates,
    summary: q => `${q.data.pairs.map(([x, y]) => `[${x} → ${y}]`).join(' ')} [${q.data.e} → ?]`,
    stemHtml: q => `<div class="pairs">${q.data.pairs.map(([x, y]) => `<span class="box">${x} → ${y}</span>`).join('')}<span class="box">${q.data.e} → <span class="q">?</span></span></div>` });
})(globalThis.RG);
