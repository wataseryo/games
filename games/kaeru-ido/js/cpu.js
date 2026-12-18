/* cpu.js — CPU の相棒・相手。sim の外側にいて、人と同じ「押した・離した」だけを返す */
(function (root) {
  'use strict';
  var KI = root.KI, C = KI.C, ST = KI.ST, IN = KI.IN, Sim = KI.Sim;
  var P = {
    THINK: 30,            // ため始めるまで
    RELEASE_JITTER: 4,    // 離す時刻のばらつき
    STICK_RATE: 0.75, STICK_SD: 5,
    SYNC_EAGER: 0.5,      // ○が乾いていても「せーの」をねらう割合
    CALL_TICKS: 26,       // 投げる前に「せー…」と言い始める長さ
    SYNC_DELAY_MAX: 8,    // 離されてから「せーの」を押すまで
    SLIDE_REACT: [2, 9],  // すべっていて乾いた石に入ってから押すまで
    V_FLY_WANT: 0.6, V_BLOCK: 0.7, V_MOSS: 0.1
  };

  function create(me, seed) {
    return { me: me, rand: KI.mulberry32(seed), planK: 0, seen: -1, syncAt: -1, stickAt: 0, react: 4, onDry: 0, goal: -1, relIn: 0, say: 0, eager: 0, charging: 0 };
  }
  function range(cpu, a, b) { return a + Math.floor(cpu.rand() * (b - a + 1)); }
  function gauss(cpu) { var t = -6; for (var i = 0; i < 12; i++) t += cpu.rand(); return t; }
  function hasFly(s, side, y) { return s.mode === 1 && !!s.flies[side][Sim.stoneIdx(y)]; }
  function fine(s, side, y) { return Sim.stoneAt(s, side, y) === KI.STONE.DRY; }

  // 何 tick ためて離すか
  function planThrow(cpu, s) {
    var half = Sim.chargeTicks(s), base = s.f[1 - s.flyer].y, side = s.flyer, best = half, bestV = -1e9;
    var block = s.mode === 1 && cpu.rand() < P.V_BLOCK, moss = s.mode === 1 && cpu.rand() < P.V_MOSS;
    for (var k = 8; k < half * 1.7; k++) {
      var len = Sim.reach(Sim.strength(k, half));
      var y = Sim.landY(base, len, KI.SYNC.NONE), y2 = Sim.landY(base, len, KI.SYNC.OK);
      var v = len + cpu.rand() * 50;
      var ok = Sim.sticky(s, side, y);
      if (ok !== moss) v += 400;
      if (fine(s, side, y) && !moss) v += 60;
      if (Sim.sticky(s, side, y - 12) && Sim.sticky(s, side, y + 12)) v += 60;   // ずれても大丈夫な所
      if (block && !hasFly(s, side, y) && !hasFly(s, side, y2)) v += 200;
      if (v > bestV) { bestV = v; best = k; }
    }
    return Math.max(2, best + range(cpu, -P.RELEASE_JITTER, P.RELEASE_JITTER));
  }

  // 投げられた瞬間に、どこへ・いつ押すかを決める
  function planFlight(cpu, s) {
    var i = cpu.me, y = Sim.landY(s.throwFrom, s.throwLen, 0), y2 = Sim.landY(s.throwFrom, s.throwLen, 1);
    var sync = fine(s, i, y2) && (cpu.eager || !Sim.sticky(s, i, y));
    cpu.goal = -1;
    if (s.mode === 1 && cpu.rand() < P.V_FLY_WANT) {
      if (hasFly(s, i, y)) sync = false;
      else if (hasFly(s, i, y2)) sync = true;
      else for (var d = C.STONE; d <= C.STONE * 4; d += C.STONE) if (cpu.goal < 0 && hasFly(s, i, y - d)) cpu.goal = Sim.stoneIdx(y - d);
    }
    cpu.syncAt = sync ? s.throwTick + range(cpu, 1, P.SYNC_DELAY_MAX) : -1;
    var off;
    if (cpu.rand() < P.STICK_RATE) off = Math.max(-C.STICK_EARLY, Math.min(C.STICK_LATE, Math.round(gauss(cpu) * P.STICK_SD) - 1));
    else off = cpu.rand() < 0.5 ? range(cpu, -20, -C.STICK_EARLY - 1) : range(cpu, C.STICK_LATE + 1, 20);
    cpu.stickAt = s.throwTick + C.FLIGHT_TICKS + off;
    cpu.react = range(cpu, P.SLIDE_REACT[0], P.SLIDE_REACT[1]); cpu.onDry = 0;
  }

  function press(cpu) { cpu.relIn = 4; return IN.PRESS; }

  function think(cpu, s) {
    var me = cpu.me, f = s.f[me], now = s.tick + 1;   // この入力が使われる tick
    cpu.say = 0;                                  // 1＝「せーの！」と誘う（飛び番） 2＝「せー…」と数える（投げ番）
    if (s.charging && !cpu.charging) cpu.eager = cpu.rand() < P.SYNC_EAGER ? 1 : 0;
    cpu.charging = s.charging;
    if (cpu.relIn > 0) { if (--cpu.relIn === 0) return IN.RELEASE; return IN.NONE; }
    if (s.splash || s.over) return IN.NONE;
    if (me !== s.flyer) {
      if (s.charging) { cpu.say = s.charge >= cpu.planK - P.CALL_TICKS ? 2 : 0; return s.charge >= cpu.planK ? IN.RELEASE : IN.NONE; }
      if (Sim.canThrow(s) && s.ready >= P.THINK) { cpu.planK = planThrow(cpu, s); return IN.PRESS; }
      return IN.NONE;
    }
    if (f.st === ST.FLY) {
      if (cpu.seen !== s.throwTick) { cpu.seen = s.throwTick; planFlight(cpu, s); }
      if (cpu.syncAt >= 0 && now >= cpu.syncAt) { cpu.syncAt = -1; return press(cpu); }
      if (cpu.goal < 0 && now === cpu.stickAt) return press(cpu);
    } else if (f.st === ST.SLIDE) {
      if (!Sim.sticky(s, me, f.y)) { cpu.onDry = 0; return IN.NONE; }
      var idx = Sim.stoneIdx(f.y);
      if (cpu.goal >= 0 && idx > cpu.goal) return IN.NONE;
      if (++cpu.onDry >= cpu.react && now >= cpu.stickAt) return press(cpu);
    } else if (s.charging) {
      var len = Sim.reach(Sim.currentStrength(s)), base = s.f[1 - me].y;
      cpu.say = fine(s, me, Sim.landY(base, len, 1)) && (cpu.eager || !Sim.sticky(s, me, Sim.landY(base, len, 0))) ? 1 : 0;
    }
    return IN.NONE;
  }

  KI.Cpu = { create: create, think: think };
})(typeof window !== 'undefined' ? window : globalThis);
