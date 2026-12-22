// Reasoning Gym 共通部分：名前空間、シード付き乱数、問題の作り方の決まり
'use strict';
(function (G) {
  const RG = G.RG = G.RG || {};
  RG.types = {};          // 分野ごとの { key, name, gen(seed, level), check(q) }
  RG.ORDER = [];          // 画面に並べる順

  // mulberry32：同じシードなら同じ並びの乱数
  RG.rng = seed => {
    let a = seed >>> 0;
    const f = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    f.chance = p => f() < p;
    f.shuffle = arr => { const r = arr.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
    return f;
  };
  RG.newSeed = () => Math.floor(Math.random() * 1e9);

  RG.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  RG.register = def => { RG.types[def.key] = def; RG.ORDER.push(def.key); };
  RG.make = (type, level, seed) => RG.types[type].gen(seed >>> 0, level);
  // id は「分野:難易度:シード」。同じ id から同じ問題を作り直せる
  RG.idOf = (type, level, seed) => `${type}:${level}:${seed}`;
  RG.fromId = id => { const [t, l, s] = id.split(':'); return RG.make(t, +l, +s); };

  // 正解と不正解を混ぜて並べる。answer は正解の位置
  RG.arrange = (rng, correct, wrongs) => {
    const order = rng.shuffle([0, 1, 2, 3, 4]);
    const all = [correct, ...wrongs];
    return { options: order.map(k => all[k]), answer: order.indexOf(0) };
  };

  // 作るのに失敗し続けたとき（ふつうは起きない）
  RG.GIVE_UP = 400;
})(typeof window !== 'undefined' ? window : globalThis);
