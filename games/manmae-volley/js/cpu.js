/*
 * cpu.js — CPU。人間と同じ「手の位置とボタン」だけを返す。
 * 乱数と予定は state の中（s.cpuRng / s.cpu）に置くので、同じ state なら必ず同じ動きになる。
 * 人間のねらい（s.aim）と、人間が「跳ぶ」を押したこと（s.jumped）は、滞空が始まるまで見ない。
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim;
  var PH = C.PHASE, K = C.KIND;

  function rnd(s, p, n) { return Sim.randInt(s.cpuRng, p, n); }
  /** 平均0・標準偏差 sigma(m) のばらつき（一様乱数12個の和） */
  function spread(s, p, sigma) {
    var sum = 0;
    for (var i = 0; i < 12; i++) sum += rnd(s, p, 1000);
    return (sum / 1000 - 5.994) * sigma;
  }
  function mm(v) { return Math.round(v * 1000); }

  /** ブロックに当たらないねらい q を1つ選ぶ（なければ乱数） */
  function pickGap(s, p) {
    var free = [], i;
    for (i = -10; i <= 10; i++) if (!Sim.blockResult(s, i / 10)) free.push(i / 10);
    return free.length ? free[rnd(s, p, free.length)] : pickAny(s, p);
  }
  function pickAny(s, p) { return (rnd(s, p, 21) - 10) / 10; }

  /** 相手の最近の打球がかたよっていたら、そちらへ先に寄る */
  function habit(s, p, lv) {
    var h = s.hist[1 - s.teamOf[p]], sum = 0;
    for (var i = 0; i < h.length; i++) sum += h[i];
    return -C.REACH_X * sum / C.HISTORY * lv.habit;
  }

  function plan(s, p, m, lv) {
    var mine = s.teamOf[p] === s.team, main = Sim.mainOf(s, s.teamOf[p]) === p;
    m.act = -1; m.x = 0; m.y = C.HAND_HOME_Y; m.wait = 0;
    switch (s.phase) {
      case PH.SERVE:
        if (mine && main) { m.act = s.t + 40 + rnd(s, p, 30); m.q = pickAny(s, p); }
        break;
      case PH.FLIGHT:
        if (!mine) break;
        var sigma = s.kind === K.STRONG ? lv.hard : s.kind === K.FEINT ? lv.feint : lv.soft;
        m.wait = s.t + lv.react;
        m.x = s.tx + spread(s, p, sigma); m.y = s.ty + spread(s, p, sigma);
        break;
      case PH.PASS:
        if (!mine && main && rnd(s, p, 100) < lv.jump) m.act = s.t + 12 + rnd(s, p, 40);
        break;
      case PH.HANG:
        if (mine) planSpike(s, p, m, lv);
        else { m.x = (rnd(s, p, 9) - 4) / 10; m.dir = rnd(s, p, 2) ? 1 : -1; }
        break;
    }
  }
  function planSpike(s, p, m, lv) {
    var hang = s.at - s.t0, r = rnd(s, p, 100);
    m.feint = 0;
    if (r < lv.strong) m.act = s.t0 + Math.round(hang * (36 + rnd(s, p, 40)) / 100);
    else if (r < lv.strong + lv.feintPct) { m.feint = 1; m.act = s.t0 + Math.round(hang * (36 + rnd(s, p, 40)) / 100); }
    else m.act = s.t0 + Math.round(hang * (83 + rnd(s, p, 12)) / 100);
    m.smart = rnd(s, p, 100) < lv.gap ? 1 : 0;
    m.q = 0; m.picked = 0;
  }
  function think(s, p, out) {
    var m = s.cpu[p], lv = C.CPU[s.cpuLevel[p]];
    if (m.seq !== s.seq) { m.seq = s.seq; plan(s, p, m, lv); }
    out.hx = 0; out.hy = mm(C.HAND_HOME_Y); out.btn = 0;
    var now = s.t + 1;   // この入力が効く tick
    switch (Sim.roleOf(s, p)) {
      case 'serve':
        out.hx = mm(m.q);
        if (now === m.act) out.btn = C.BTN.ACT;
        break;
      case 'receive':
        out.hx = s.kind === K.SERVE ? 0 : mm(habit(s, p, lv));
        if (now > m.wait) { out.hx = mm(m.x); out.hy = mm(m.y); }
        break;
      case 'ready':
        if (now === m.act && Sim.canJump(s, p)) out.btn = C.BTN.ACT;
        if (s.phase === PH.HANG) out.hx = mm(habit(s, p, lv));
        break;
      case 'block':
        out.hx = mm(m.x + m.dir * lv.drift * (s.t - s.t0) / C.TICK_RATE);
        break;
      case 'spike':
        // ねらいは打つ lv.tell tick 前に決めて肩に出す。つよい CPU だけ、直前に「ふさがれていたら」選び直す
        if (!m.picked && now >= m.act - lv.tell) { m.picked = 1; m.q = m.smart ? pickGap(s, p) : pickAny(s, p); }
        if (lv.recheck && now === m.act - lv.recheck && m.smart && !m.feint && Sim.blockResult(s, m.q)) m.q = pickGap(s, p);
        out.hx = mm(m.q);
        if (now === m.act) out.btn = m.feint ? C.BTN.FEINT : C.BTN.ACT;
        break;
    }
    return out;
  }

  MV.Cpu = { think: think };
})(typeof window !== 'undefined' ? window : globalThis);
