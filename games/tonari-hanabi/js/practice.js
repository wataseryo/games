/*
 * practice.js — はじめての練習（4回押すだけ）。対戦の state を作って、玉の順番と雲だけ書き換える。
 * sim.js には練習用の分岐を入れない。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Sim = TH.Sim;
  const LANE = 1;                       // 光る筒（0から数える。画面では2番）
  const RED = 1, BLUE = 2;
  const CLOUD_HP = 3, CLOUD_Y = 430, FAR = 1e9;
  const LAST_TICKS = 120, TIMEOUT = 25 * 60;
  const TEXTS = ['光っている筒に 入れてみよう', '同じ色で そだつ', 'ちがう色で 打ち上げ！', '雲が下に着くと お客さんが帰る'];

  function create(people) {
    const s = Sim.createMatch({ mode: C.MODE_VERSUS, seed: 7 });
    s.balls[0] = [RED, RED, RED, BLUE].concat(s.balls[0]);
    s.nextCloud = FAR;
    for (let t = 0; t < 2; t++) { const c = Sim.addCloud(s, t, LANE, CLOUD_HP, 0); c.y = CLOUD_Y; c.vy = 0; }
    return { state: s, people: people, lane: LANE, endAt: 0, done: false };
  }
  // その人の手順（0〜3）。0＝最初の1個、1＝育てる、2＝打ち上げ、3＝済み
  function stepOf(pr, p) { const n = pr.state.persons[p].pos; return n === 0 ? 0 : n < 3 ? 1 : n === 3 ? 2 : 3; }
  function textOf(pr, p) { return TEXTS[stepOf(pr, p)]; }
  function cleared(pr) {
    for (let p = 0; p < pr.people; p++) if (stepOf(pr, p) < 3) return false;
    return true;
  }
  // 1 tick。光っていない筒は反応しない。終わったら pr.done が true になる
  function step(pr, inputs, events) {
    const s = pr.state;
    const inp = inputs.map(function (v, p) { return p < pr.people && v === LANE + 1 && stepOf(pr, p) < 3 ? v : 0; });
    Sim.step(s, inp, events);
    s.towns.forEach(function (t) { t.clouds.forEach(function (c) { c.vy = 0; }); });
    if (!pr.endAt && cleared(pr)) pr.endAt = s.tick + LAST_TICKS;
    if ((pr.endAt && s.tick >= pr.endAt) || s.tick >= TIMEOUT) pr.done = true;
  }
  TH.Practice = { create: create, step: step, stepOf: stepOf, textOf: textOf, TIMEOUT: TIMEOUT };
})(typeof window !== 'undefined' ? window : globalThis);
