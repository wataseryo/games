/*
 * cpu.js — CPU。人間と同じ「入力（0〜3）」だけを返す。
 * 乱数と考えの記憶は state の中（s.cpuRng / s.cpu）に置くので、同じ state なら必ず同じ動きになる。
 * 人間が選んだトスの列（s.tossPick）は、セッターが触るまで絶対に見ない。
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley, C = SV.C, Sim = SV.Sim;
  var PH = C.PHASE, K = C.KIND, G = C.GRADE;
  // s.cpu[p] の中身
  var SEQ = 0, TICK = 1, LANE = 2, GUESS = 3;

  function rnd(s, p, n) { return Sim.randInt(s.cpuRng, p, n); }
  function chance(s, p, pct) { return rnd(s, p, 100) < pct; }
  /** 平均0・標準偏差 sigma のばらつき（一様乱数12個の和。整数に丸める） */
  function spread(s, p, sigma) {
    var sum = 0;
    for (var i = 0; i < 12; i++) sum += rnd(s, p, 256);
    return Math.round((sum - 1530) * sigma / 256);
  }
  function otherLane(s, p, lane) { return (lane + 1 + rnd(s, p, 2)) % 3; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function countOf(list, lane) { var n = 0; for (var i = 0; i < list.length; i++) if (list[i] === lane) n++; return n; }

  function straightCount(h) { var n = 0; for (var i = 0; i < h.length; i++) if (h[i] >= 10) n++; return n; }
  function feintCount(h) { var n = 0; for (var i = 0; i < h.length; i++) if (h[i] % 10 === K.FEINT) n++; return n; }

  function think(s, p) {
    var m = s.cpu[p], lv = C.CPU[s.cpuLevel[p]];
    if (m[SEQ] !== s.seq) { m[SEQ] = s.seq; m[TICK] = 0; plan(s, p, m, lv); }
    if (!m[TICK] || s.t + 1 < m[TICK]) return 0;
    m[TICK] = 0;
    // スパイクのコースは、打つ瞬間に相手のブロックを見て決める
    if (s.phase === PH.TOSS && Sim.roleOf(s, p) === 'spike') m[LANE] = chooseCourse(s, p, lv);
    return m[LANE] + 1;
  }

  /** 場面が変わったときに「いつ・どの列を押すか」を決める */
  function plan(s, p, m, lv) {
    switch (Sim.roleOf(s, p)) {
      case 'serve':
        set(m, s.t + 30 + rnd(s, p, 40), rnd(s, p, 3));
        break;
      case 'receive': planReceive(s, p, m, lv); break;
      case 'toss':
        set(m, s.t + 18 + rnd(s, p, 20), s.grade === G.C ? rnd(s, p, 2) * 2 : rnd(s, p, 3));
        break;
      case 'spike': planSpike(s, p, m, lv); break;
      case 'block': planBlock(s, p, m, lv); break;
    }
  }
  function set(m, tick, lane) { m[TICK] = tick; m[LANE] = lane; }

  function planReceive(s, p, m, lv) {
    // 協力チームを CPU が動かすとき（テスト用）は、場面ごとに交代で取る
    if (s.mode === C.MODE.COOP && s.teamOf[p] === 0 && (s.seq + p) % 2) return;
    var pct = s.hard ? lv.hard : lv.soft;
    if (s.hard && s.mode === C.MODE.COOP) pct += C.CPU_COOP_HARD_BONUS;
    // 同じ列ばかり狙われていると読めてくる
    var foe = 1 - s.team;
    if (s.hard) {
      pct += C.CPU_FAST_ADJUST[Math.abs(s.lane - s.fromLane)];
      if (countOf(s.targetHist[foe], s.lane) >= 3) pct += C.CPU_HABIT_BONUS;
      if (s.lane !== s.fromLane && straightCount(s.atkHist[foe]) === 0 && s.atkHist[foe].length >= 4) pct += C.CPU_HABIT_BONUS;
    }
    var lane = chance(s, p, pct) ? s.lane : otherLane(s, p, s.lane);
    var w = Sim.receiveWindow(s)[G.C];
    var d = clamp(spread(s, p, lv.sigma), w[0], w[1] + 6);
    var at = s.at + d;
    // フェイントに釣られて、強打のつもりで早く出てしまう（何度も見せられると慣れる）
    if (s.kind === K.FEINT && chance(s, p, lv.fooled - C.CPU_FOOLED_LEARN * (feintCount(s.atkHist[foe]) - 1))) {
      at = s.t0 + Sim.duration(s, C.SPIKE_FLIGHT[0], true) + spread(s, p, 4);
    }
    set(m, Math.max(s.t0 + C.RECEIVE_GUARD + 1, at), lane);
  }

  function planSpike(s, p, m, lv) {
    var r = rnd(s, p, 100);
    var d;
    if (r < lv.strong) d = clamp(spread(s, p, 2), -C.SPIKE_JUST, C.SPIKE_JUST);
    else if (r < lv.strong + lv.feint) d = -9 - rnd(s, p, 6);
    else d = C.SPIKE_JUST + 1 + rnd(s, p, 4);
    m[TICK] = s.at + d;
  }
  function chooseCourse(s, p, lv) {
    var avoid = lv.avoid + (s.mode === C.MODE.COOP ? C.CPU_COOP_AVOID_BONUS : 0);
    var blocked = 0;
    for (var i = 0; i < Sim.PLAYERS; i++) if (s.teamOf[i] >= 0 && s.teamOf[i] !== s.team && s.block[i] === s.tossLane) blocked = 1;
    if (blocked && chance(s, p, avoid)) return otherLane(s, p, s.tossLane);
    if (!blocked && chance(s, p, 35)) return s.tossLane;   // 空いていればストレート多め
    return rnd(s, p, 3);
  }

  function planBlock(s, p, m, lv) {
    if (s.phase === PH.PASS) {
      m[GUESS] = -1;
      if (!chance(s, p, lv.guess)) return;
      // 山を張る：相手の最近のトスから選ぶ（触る前の選択は見ない）
      var h = s.tossHist[s.team];
      var lane = h.length && chance(s, p, 60) ? h[rnd(s, p, h.length)] : rnd(s, p, 3);
      m[GUESS] = lane;
      set(m, s.t + 20 + rnd(s, p, 20), lane);
    } else if (s.phase === PH.TOSS) {
      // ストレートを多く打ってくる相手ほど、ブロックに行く
      var follow = lv.follow + C.CPU_HABIT_FOLLOW * (straightCount(s.atkHist[s.team]) - 1);
      if (!chance(s, p, clamp(follow, 25, 90))) return;   // 跳ばずにレシーブに備えることもある
      set(m, s.t + lv.react + rnd(s, p, 5) - 2, s.tossLane);
    }
  }

  SV.Cpu = { think: think, spread: spread };
})(typeof window !== 'undefined' ? window : globalThis);
