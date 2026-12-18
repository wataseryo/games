/*
 * sim.js — ゲームの決まりごと（1秒60回の固定刻み・入力だけで進む・DOM も乱数も三角関数も使わない）
 *   var s = KI.Sim.createGame({ seed, mode });
 *   KI.Sim.step(s, [P1の入力, P2の入力], events);   // 入力は 0なし 1押した 2離した 3取り消し
 * events には「起きたこと」が積まれる（描画と音が読むだけ。ロジックには戻さない）。
 */
(function (root) {
  'use strict';
  var KI = root.KI, C = KI.C, ST = KI.ST, STONE = KI.STONE, IN = KI.IN, OVER = KI.OVER, SYNC = KI.SYNC;
  var LONG_AGO = -9999;

  function makeFrog(y) {
    return {
      st: ST.STICK, y: y, stuckAt: 0, timer: 0,
      looseT: 0, looseIdx: -1,       // ゆるい石に乗っている時間
      from: 0, target: 0, early: 0, armed: 0, pre: LONG_AGO
    };
  }

  function createGame(cfg) {
    var well = KI.Well.build(cfg.seed), versus = cfg.mode === KI.MODE.VERSUS;
    return {
      tick: 0, seed: cfg.seed, mode: versus ? 1 : 0,
      limit: versus ? C.VERSUS_TIME_LIMIT : C.TIME_LIMIT,
      stones: well.stones, flies: well.flies, score: [0, 0],
      f: [makeFrog(C.START_Y[0]), makeFrog(C.START_Y[1])],
      held: [0, 0], water: C.WATER_START, splash: 0, over: OVER.NONE, exitBy: -1, maxY: C.START_Y[1],
      flyer: 0, startFlyer: 0, age: 0, ready: 0, charging: 0, charge: 0,
      throwTick: LONG_AGO, throwFrom: 0, throwLen: 0, sync: SYNC.NONE, throwCount: 0,
      syncOk: 0, syncOff: 0,
      bonk: [0, 0], slide: [0, 0], jerk: [0, 0], dobon: [0, 0], mossThrow: [0, 0]
    };
  }

  // ---- 石 ----
  function stoneIdx(y) { return Math.floor(y / C.STONE); }
  function stoneAt(s, side, y) {
    var v = s.stones[side][stoneIdx(y)];
    return v === undefined ? STONE.DRY : v;      // 出口より上・井戸の底は乾いた石
  }
  function sticky(s, side, y) { return stoneAt(s, side, y) !== STONE.MOSS; }

  // ---- 投げの強さと行き先（描画の印・CPU もこれを使う）----
  function chargeTicks(s) { return KI.Well.bandAt(s.f[1 - s.flyer].y).charge; }
  function strength(charge, half) {
    var m = charge % (half * 2);
    return m <= half ? m / half : (half * 2 - m) / half;
  }
  function currentStrength(s) { return strength(s.charge, chargeTicks(s)); }
  function reach(c) { return C.REACH_MIN + C.REACH_RANGE * c; }
  function landY(baseY, len, sync) {
    var mult = sync === SYNC.OK ? C.SYNC_MULT : sync === SYNC.OFF ? C.OFFSYNC_MULT : 1;
    return Math.min(C.WELL_HEIGHT, Math.round(baseY + len * mult));
  }
  function canThrow(s) {
    var f = s.f[s.flyer];
    return !s.splash && (f.st === ST.STICK || (f.st === ST.HANG && f.timer <= 0));
  }

  // ---- 出来事 ----
  function throwFlyer(s, c, ev) {
    var f = s.f[s.flyer], t = s.f[1 - s.flyer];
    f.st = ST.FLY; f.from = f.y; f.early = 0; f.armed = 0;
    s.throwTick = s.tick; s.throwFrom = t.y; s.throwLen = reach(c); s.sync = SYNC.NONE;
    s.charging = 0; s.charge = 0; s.ready = 0; s.throwCount++;
    ev.push({ t: 'throw', p: 1 - s.flyer, c: c });
    var d = s.tick - f.pre;
    f.target = landY(s.throwFrom, s.throwLen, SYNC.NONE);
    if (d <= C.OFFSYNC_WINDOW) applySync(s, d, ev);
    f.pre = LONG_AGO;
  }
  function applySync(s, d, ev) {
    s.sync = d <= C.SYNC_WINDOW ? SYNC.OK : SYNC.OFF;
    if (s.sync === SYNC.OK) s.syncOk++; else s.syncOff++;
    s.f[s.flyer].target = landY(s.throwFrom, s.throwLen, s.sync);
    ev.push({ t: s.sync === SYNC.OK ? 'sync' : 'off', p: s.flyer, d: d });
  }

  function stick(s, i, ev) {
    var f = s.f[i], idx = stoneIdx(f.y), got = 0;
    f.st = ST.STICK; f.stuckAt = s.tick; f.looseT = 0; f.looseIdx = -1; f.pre = LONG_AGO;
    if (f.y > s.maxY) s.maxY = f.y;
    if (s.mode === 1 && s.flies[i][idx]) { s.flies[i][idx] = 0; s.score[i]++; got = 1; }
    ev.push({ t: 'stick', p: i, got: got });
    if (f.y >= C.WELL_HEIGHT) {
      s.over = OVER.EXIT; s.exitBy = i;
      if (s.mode === 1) s.score[i] += C.EXIT_POINTS;
      ev.push({ t: 'exit', p: i });
    }
  }

  function startSlide(s, i, ev) {
    s.f[i].st = ST.SLIDE; s.slide[i]++;
    ev.push({ t: 'slide', p: i });
  }

  // i がぶら下がり、支える相棒はずるっと落ちる
  function hang(s, i, ev) {
    var f = s.f[i], o = 1 - i, t = s.f[o];
    f.st = ST.HANG; f.timer = C.HANG_TICKS; f.pre = LONG_AGO;
    t.y -= C.JERK_DROP;
    while (!sticky(s, o, t.y)) t.y = stoneIdx(t.y) * C.STONE - 1;   // 苔なら乾いた石まで落ちる
    f.y = t.y - C.HANG_OFFSET;
    s.jerk[o]++;
    ev.push({ t: 'jerk', p: o });
  }

  function becomeFlyer(s, i) {
    if (s.flyer === i) return;
    s.flyer = i; s.age = 0; s.ready = 0; s.charging = 0; s.charge = 0;
    s.f[0].pre = s.f[1].pre = LONG_AGO;
  }

  function dobon(s, cause, ev) {
    s.splash = C.SPLASH_TICKS; s.dobon[cause]++; s.charging = 0; s.charge = 0;
    for (var i = 0; i < 2; i++) { s.f[i].st = ST.SPLASH; s.f[i].y = s.water; }
    ev.push({ t: 'dobon', p: cause });
  }
  function respawn(s, ev) {
    s.startFlyer = 1 - s.startFlyer;
    var low = s.startFlyer;
    if (s.mode === 1 && s.score[0] !== s.score[1]) low = s.score[0] < s.score[1] ? 0 : 1;
    for (var i = 0; i < 2; i++) {
      var f = s.f[i] = makeFrog(Math.round(s.water) + (i === low ? C.RESPAWN_LOW : C.RESPAWN_HIGH));
      f.stuckAt = s.tick;
      s.stones[i][stoneIdx(f.y)] = STONE.DRY;
    }
    s.flyer = 1 - low; becomeFlyer(s, low);      // 疲れなども必ず元に戻す
    ev.push({ t: 'respawn', p: low });
  }

  // ---- 入力 ----
  function applyInput(s, p, code, ev) {
    if (code === IN.PRESS) {
      s.held[p] = 1;
      if (s.splash) return;
      if (p === s.flyer) flyerPress(s, p, ev);
      else if (canThrow(s) && !s.charging) { s.charging = 1; s.charge = 0; ev.push({ t: 'charge', p: p }); }
    } else if (code === IN.RELEASE || code === IN.CANCEL) {
      s.held[p] = 0;
      if (p === s.flyer || !s.charging) return;
      if (code === IN.RELEASE) throwFlyer(s, currentStrength(s), ev);
      else { s.charging = 0; s.charge = 0; }
    }
  }

  function flyerPress(s, p, ev) {
    var f = s.f[p], n = s.tick - s.throwTick, d = n - C.FLIGHT_TICKS;
    if (f.st === ST.STICK || f.st === ST.HANG) {
      // 投げられる前の「せーの」。20 tick 以内なら先の1回を覚えておく（連打よけ）
      if (s.tick - f.pre > C.OFFSYNC_WINDOW) f.pre = s.tick;
    } else if (f.st === ST.SLIDE) {
      if (sticky(s, p, f.y)) stick(s, p, ev); else ev.push({ t: 'slip', p: p });
    } else if (f.st === ST.FLY) {
      if (n <= C.OFFSYNC_WINDOW) { if (s.sync === SYNC.NONE) applySync(s, n, ev); }
      else if (f.early || f.armed) return;       // 21 tick 以降は最初の1回だけ
      else if (d < -C.STICK_EARLY) { f.early = 1; ev.push({ t: 'early', p: p }); }
      else if (d <= 0) f.armed = 1;
      else if (sticky(s, p, f.target)) { f.y = f.target; stick(s, p, ev); }
    }
  }

  // ---- 1 tick ぶんの動き ----
  function moveFlyer(s, ev) {
    var i = s.flyer, f = s.f[i], t = s.f[1 - i];
    if (f.st === ST.FLY) {
      var n = s.tick - s.throwTick;
      if (n < C.FLIGHT_TICKS) {
        var u = n / C.FLIGHT_TICKS;
        f.y = f.from + (f.target - f.from) * (2 * u - u * u);
        return;
      }
      f.y = f.target;
      if (n === C.FLIGHT_TICKS && !sticky(s, i, f.y)) s.mossThrow[1 - i]++;
      if (f.early) { s.bonk[i]++; ev.push({ t: 'bonk', p: i, y: f.y }); hang(s, i, ev); }
      else if (!sticky(s, i, f.y)) startSlide(s, i, ev);
      else if (f.armed) stick(s, i, ev);
      else if (n - C.FLIGHT_TICKS > C.STICK_LATE) startSlide(s, i, ev);
    } else if (f.st === ST.SLIDE) {
      f.y -= C.SLIDE_SPEED;
      if (f.y < t.y - C.ROPE_LENGTH) hang(s, i, ev);
    } else if (f.st === ST.HANG) {
      if (f.timer > 0) f.timer--;
      f.y = t.y - C.HANG_OFFSET;
    }
  }

  function moveThrower(s, ev) {
    var o = 1 - s.flyer, t = s.f[o];
    s.age++;
    if (s.age === C.TIRE_START) ev.push({ t: 'tired', p: o });
    if (s.age > C.TIRE_START) {
      t.y -= !sticky(s, o, t.y) ? C.TIRE_MOSS_SPEED : s.age > C.TIRE_START2 ? C.TIRE_SPEED2 : C.TIRE_SPEED;
    }
    if (s.charging) s.charge++;
    if (!canThrow(s)) { s.ready = 0; return; }
    s.ready++;
    if (s.mode === 1 && s.ready >= C.VERSUS_AUTO_THROW) {
      ev.push({ t: 'auto', p: o });
      throwFlyer(s, s.charging ? currentStrength(s) : C.AUTO_THROW_C, ev);
    }
  }

  function crumble(s, ev) {
    for (var i = 0; i < 2 && !s.splash; i++) {
      var f = s.f[i], idx = stoneIdx(f.y), o = 1 - i;
      if (f.st !== ST.STICK || s.stones[i][idx] !== STONE.LOOSE) { f.looseT = 0; f.looseIdx = -1; continue; }
      if (f.looseIdx !== idx) { f.looseIdx = idx; f.looseT = 0; }
      if (++f.looseT < C.CRUMBLE_TICKS) continue;
      s.stones[i][idx] = STONE.MOSS;
      ev.push({ t: 'crumble', p: i, idx: idx });
      if (s.f[o].st !== ST.STICK) dobon(s, i, ev);
      else { becomeFlyer(s, i); s.charging = 0; s.charge = 0; hang(s, i, ev); }
    }
  }

  function updateRoles(s, ev) {
    var a = s.f[0], b = s.f[1], low;
    if (a.st !== ST.STICK || b.st !== ST.STICK) return;
    if (a.y !== b.y) low = a.y < b.y ? 0 : 1;
    else low = a.stuckAt === b.stuckAt ? s.flyer : a.stuckAt < b.stuckAt ? 0 : 1;
    if (low !== s.flyer) { becomeFlyer(s, low); ev.push({ t: 'swap', p: low }); }
  }

  function checkWater(s, ev) {
    var lo = s.f[0].y <= s.f[1].y ? 0 : 1;
    if (s.f[lo].y <= s.water) dobon(s, lo, ev);
  }

  function step(s, inputs, ev) {
    if (s.over) return;
    s.tick++;
    s.water += C.WATER_SPEED;
    applyInput(s, 0, inputs[0], ev);
    applyInput(s, 1, inputs[1], ev);
    if (s.splash) { if (--s.splash === 0) respawn(s, ev); }
    else if (!s.over) {
      moveFlyer(s, ev);
      if (!s.over) moveThrower(s, ev);
      if (!s.over) crumble(s, ev);
      if (!s.over && !s.splash) { updateRoles(s, ev); checkWater(s, ev); }
    }
    if (!s.over && s.tick >= s.limit) { s.over = OVER.TIME; ev.push({ t: 'timeup' }); }
  }

  KI.Sim = {
    createGame: createGame, step: step, stoneAt: stoneAt, sticky: sticky, stoneIdx: stoneIdx,
    chargeTicks: chargeTicks, strength: strength, currentStrength: currentStrength,
    reach: reach, landY: landY, canThrow: canThrow
  };
})(typeof window !== 'undefined' ? window : globalThis);
