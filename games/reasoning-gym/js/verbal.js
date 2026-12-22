// Verbal Analogies：A → B と同じ関係で C → ?
// 検査：不正解の選択肢のどれかが、C と「同じ関係」でつながっていたら不採用。
// A → B が2つ以上の関係で説明できるときは、その関係すべてで同じ検査をする。
'use strict';
(function (RG) {
  const REL = {};      // 関係名 → { lv, en, ja, pairs: [[x, y]], J: 日本語 }
  for (const [k, r] of Object.entries(RG.WORDS)) {
    const J = {}, pairs = r.pairs.map(s => s.split('>').map(w => { const [e, j] = w.split(':'); J[e] = j; return e; }));
    REL[k] = { ...r, key: k, pairs, J };
  }
  // 向きつきの関係：rev のときは右から左
  const linked = (rel, rev, x, y) => REL[rel].pairs.some(([a, b]) => (rev ? b === x && a === y : a === x && b === y));
  const relationsOf = (x, y) => {   // x → y を説明できるすべての関係
    const out = [];
    for (const k of Object.keys(REL)) { if (linked(k, false, x, y)) out.push([k, false]); if (linked(k, true, x, y)) out.push([k, true]); }
    return out;
  };

  function check(q) {
    const { A, B, C } = q.data, opts = q.options, D = opts[q.answer];
    if (new Set(opts).size !== 5) return { ok: false, why: '選択肢が重なっている' };
    if (opts.some(o => [A, B, C].includes(o))) return { ok: false, why: '問題の語が選択肢にある' };
    const rels = relationsOf(A, B);
    if (!rels.length) return { ok: false, why: 'A→B の関係がない' };
    for (const [k, rev] of rels) {
      const fit = opts.filter(o => linked(k, rev, C, o));
      if (fit.length > 1 || (fit.length === 1 && fit[0] !== D)) return { ok: false, why: `${k} で答えが2つ以上: ${fit}` };
    }
    // 少なくとも1つの関係で、正解だけが合う
    if (!rels.some(([k, rev]) => linked(k, rev, C, D))) return { ok: false, why: '正解が関係に合わない' };
    return { ok: true };
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    // 1段目：やさしい関係＋ふつうの関係、2段目：ふつう＋難しい語彙、3段目：難しい語彙と、向きを逆にした問題
    const keys = Object.keys(REL).filter(k => (level === 1 ? REL[k].lv <= 2 : level === 2 ? REL[k].lv >= 2 : REL[k].lv >= 2));
    for (let t = 0; t < RG.GIVE_UP; t++) {
      const rel = REL[r.pick(level === 3 ? keys.filter(k => REL[k].lv === 3 || r.chance(.35)) : keys)];
      const rev = level >= 2 && r.chance(level === 3 ? .45 : .2);   // 難しい段では向きを逆にすることがある
      const [p1, p2] = r.shuffle(rel.pairs).slice(0, 2);
      const [A, B] = rev ? [p1[1], p1[0]] : p1, [C, D] = rev ? [p2[1], p2[0]] : p2;
      if (new Set([A, B, C, D]).size < 4) continue;
      // わな：C と別の関係でつながる語、同じ関係の右側の語、同じ関係の左側の語
      const side = rev ? 0 : 1;
      const near = [];
      for (const k of Object.keys(REL)) for (const [a, b] of REL[k].pairs) { if (a === C) near.push(b); if (b === C) near.push(a); }
      const same = rel.pairs.map(p => p[side]), other = rel.pairs.map(p => p[1 - side]);
      const pool = [...r.shuffle(near).slice(0, level === 1 ? 1 : 2), ...r.shuffle(same), ...r.shuffle(other)];
      const w = [];
      for (const x of pool) if (w.length < 4 && ![A, B, C, D, ...w].includes(x)) w.push(x);
      if (w.length < 4) continue;
      const { options, answer } = RG.arrange(r, D, w);
      const J = rel.J, say = (x, y) => (rev ? [rel.en(y, x), rel.ja(y, x, J)] : [rel.en(x, y), rel.ja(x, y, J)]);
      const [e1, j1] = say(A, B), [e2, j2] = say(C, D);
      const q = {
        id: RG.idOf('verbalAnalogy', level, seed), type: 'verbalAnalogy', level, seed, family: rel.key + (rev ? '-rev' : ''),
        prompt: { en: 'The words in the first pair go together. Choose the word that goes with the third word in the same way.', ja: '1組目の2語の関係と同じになるように、3つめの語とペアになる語を選ぼう。' },
        stem: { kind: 'pairs', a: A, b: B, c: C },
        options, answer, data: { A, B, C },
        explain: { en: `${e1} In the same way, ${/^(A|An|The|You) /.test(e2) ? e2.charAt(0).toLowerCase() + e2.slice(1) : e2}`, ja: `${j1} 同じように、${j2}` },
      };
      if (check(q).ok) return q;
    }
    throw new Error('verbalAnalogy: 問題を作れなかった ' + seed);
  }

  RG.register({ key: 'verbalAnalogy', area: 'verbal', name: { en: 'Verbal Analogies', ja: '言葉の類推' }, gen, check, _rel: REL });
})(globalThis.RG);
