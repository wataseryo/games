/*
 * actors.js — コートの人たちの動き（位置・向き・ポーズ）。sim の state を読むだけで、勝敗には関わらない。
 * 位置はすべて「その人のチームから見た値」。画面に出すときに scene.js が必要なら反転する。
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim, F = MV.Figures, PH = C.PHASE, POSE = F.POSE;
  var MAIN = 0, SETTER = 1, MATE = 2;
  var TELL_LAG = 8, JUMP_SPIKE = 0.74, JUMP_BLOCK = 0.66, RUN_FROM = -4.6, RUN_TO = -2.15;
  var list = [], aimLog = [], swingAt = [-99, -99], diveAt = [-99, -99], setAt = -99;

  function make(team, slot, pl) {
    return { team: team, slot: slot, pl: pl, hair: (slot + team) % 3, skin: (slot * 2 + team) % 3, x: 0, y: 0, z: -4.6, yaw: 0, vy: 0, pose: POSE.ready.slice(), goal: POSE.ready.slice(), phase: slot * 1.7 + team, gx: 0, gz: 0, gyaw: 0, rate: 9, move: 7, px: 0, speed: 0 };
  }
  function reset(s) {
    var coop = s.mode === C.MODE.COOP;
    list = [
      make(0, MAIN, 0), coop ? make(0, MAIN, 1) : make(0, SETTER, -1), make(0, MATE, -1),
      make(1, MAIN, coop ? 2 : 1), make(1, SETTER, -1), make(1, MATE, -1)
    ];
    aimLog = []; swingAt = [-99, -99]; diveAt = [-99, -99]; setAt = -99;
    for (var i = 0; i < list.length; i++) { goalOf(list[i], s, s.t); list[i].x = list[i].gx; list[i].z = list[i].gz; list[i].yaw = list[i].gyaw; }
  }
  /** 1 tick ごと：打つ人のねらいを記録（肩の向きを少し遅れて見せるため） */
  function tick(s) {
    var v = s.phase === PH.HANG ? s.aim[Sim.mainOf(s, s.team)] : 0;
    aimLog.push(v); if (aimLog.length > TELL_LAG) aimLog.shift();
  }
  function tell() { return aimLog.length ? aimLog[0] : 0; }
  function onEvent(e, s) {
    if (e.type === 'spike' || e.type === 'serve') swingAt[e.team] = s.t;
    if (e.type === 'miss') diveAt[e.team] = s.t;
    if (e.type === 'toss') setAt = s.t;
  }

  function use(m, pose, rate) { for (var i = 0; i < F.N; i++) m.goal[i] = pose[i]; m.rate = rate || 10; }
  function at(m, x, z, move) { m.gx = x; m.gz = z; m.move = move || 6; }
  function ease(k) { return k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k); }

  /** その人の役目（協力では、前の人がセッターとブロックを受け持つ） */
  function slotOf(m, s) { return m.slot === MAIN && Sim.mainOf(s, m.team) !== m.pl ? SETTER : m.slot; }
  function blockerOf(m, s, slot) {
    for (var i = 0; i < s.blockers.length; i++) {
      var b = s.blockers[i];
      if (b.p >= 0 ? b.p === m.pl : (b.slot === 0 ? slot === MATE : b.slot === 1 && (Sim.frontOf(s, m.team) >= 0 ? slot === MATE : slot === SETTER))) return b;
    }
    return null;
  }

  /** いまの state から、行き先・ポーズ・ジャンプを決める */
  function goalOf(m, s, tf) {
    var slot = slotOf(m, s), mine = m.team === s.team, main = Sim.mainOf(s, m.team), jumped = s.jumped[main], k = (tf - s.t0) / Math.max(1, s.at - s.t0);
    m.air = 0; m.gyaw = 0; m.bob = 1;
    if (s.phase === PH.POINT || s.phase === PH.OVER) return pointPose(m, s, tf, slot);
    if (s.phase === PH.SERVE) return servePose(m, s, slot, mine);
    var attack = s.phase === PH.FLIGHT ? !mine : mine;
    if (s.phase !== PH.FLIGHT && mine) return buildPose(m, s, tf, slot, k);
    if (s.phase !== PH.FLIGHT) return guardPose(m, s, tf, slot, main, jumped);
    if (attack) return afterHit(m, s, tf, slot, k);
    receivePose(m, s, slot, main, jumped, k);
  }
  function servePose(m, s, slot, mine) {
    if (slot === MAIN) {
      if (mine) { use(m, POSE.serve); at(m, 0, -6.55); m.bob = 0.3; } else { use(m, POSE.ready); at(m, s.hand[m.pl][0] * 0.9, RUN_FROM); }
    } else if (slot === SETTER) { use(m, POSE.blockup); at(m, 1.2, -0.95); }
    else { use(m, POSE.ready); at(m, -1.75, -2.2); }
  }
  function receivePose(m, s, slot, main, jumped, k) {
    if (slot === MAIN && !jumped) {
      var h = s.hand[m.pl];
      use(m, h[1] > 1.35 ? POSE.set : POSE.receive, 14); at(m, h[0] * 0.95, RUN_FROM + 0.25, 9);
      m.goal[F.HL + 1] = m.goal[F.HR + 1] = Math.max(0.35, Math.min(1.85, h[1] - 0.06));
      m.goal[F.HL] += h[0] * 0.05; m.goal[F.HR] += h[0] * 0.05;
      m.goal[F.CR] = Math.max(0.12, 0.62 - h[1] * 0.28);
    } else if (slot === MATE && jumped) { use(m, POSE.receive, 14); at(m, s.tx * ease(k * 1.4) * 0.9 + 0.6 * (1 - ease(k * 1.4)), RUN_FROM + 0.2, 10); }
    else if (slot === SETTER) { use(m, POSE.ready); at(m, 1.0, -0.95, 4); m.gyaw = 2.6; }
    else if (slot === MAIN) { use(m, POSE.ready); at(m, s.hand[m.pl][0], -0.9); m.gyaw = 2.6; }
    else { use(m, POSE.ready); at(m, -1.5, -2.0, 4); }
  }
  function buildPose(m, s, tf, slot, k) {
    if (slot === SETTER) {
      var t = s.phase === PH.PASS ? s.at - tf : s.phase === PH.TOSS ? tf - s.t0 : 99;
      use(m, s.phase === PH.HANG ? POSE.ready : t < 26 || (s.phase === PH.TOSS && t < 14) ? POSE.set : POSE.ready, 14);
      var front = Sim.frontOf(s, m.team) >= 0;
      at(m, front ? s.hand[m.pl][0] * 0.9 : 0.95, front ? -0.62 : -0.75); m.gyaw = s.phase === PH.PASS ? 3.5 : front ? 3.14 : -2.0;
      if (front && s.phase !== PH.PASS) at(m, 1.2, -0.8);
      return;
    }
    if (slot === MATE) {
      if (s.phase === PH.PASS && k < 0.2 && m.pl < 0 && m.z < -3.6) { use(m, POSE.receive); at(m, m.x, m.z); return; }
      use(m, POSE.ready); at(m, -1.75, -2.6, 4); return;
    }
    if (s.phase === PH.PASS) {
      if (k < 0.18) { use(m, POSE.receive); at(m, m.x, m.z); return; }
      use(m, POSE.run); at(m, 0, RUN_FROM + 1.1 * k, 4);
    } else if (s.phase === PH.TOSS) {
      at(m, 0, RUN_FROM + 1.1 + (RUN_TO - RUN_FROM - 1.1) * ease((k - 0.15) / 0.85), 9);
      use(m, k > 0.82 ? POSE.gather : POSE.run, k > 0.82 ? 16 : 10);
    } else {
      use(m, POSE.cock, 13); at(m, 0, RUN_TO, 10); m.air = JUMP_SPIKE;
      var q = tell();
      m.goal[F.TW] += q * 0.55; m.gyaw = q * 0.40;
      m.goal[F.HR] += q * 0.18; m.goal[F.HL] += q * 0.14;
    }
  }
  function guardPose(m, s, tf, slot, main, jumped) {
    var b = s.phase === PH.HANG ? blockerOf(m, s, slot) : null;
    if (b) {
      var w = b.m < 1 ? 0.085 : b.m > 1 ? 0.15 : 0.115, r = Math.min(1, (tf - s.t0) / C.BLOCK_RISE);
      use(m, POSE.block, 16); at(m, b.x, -0.36, 22); m.air = JUMP_BLOCK; m.bob = 0;
      m.goal[F.HL] = -w; m.goal[F.HR] = w;
      m.goal[F.HL + 1] = m.goal[F.HR + 1] = 1.35 + 0.70 * r;
      return;
    }
    if (slot === MAIN) {
      if (jumped) { use(m, POSE.blockup); at(m, 0, -0.55, 4); } else { use(m, POSE.ready); at(m, s.hand[m.pl][0] * 0.95, RUN_FROM, 4); }
    } else if (slot === SETTER) { use(m, POSE.blockup); at(m, 1.15, -0.5, 5); if (Sim.frontOf(s, m.team) >= 0) at(m, 0, -0.5, 5); }
    else if (jumped) { use(m, POSE.ready); at(m, 0.6, RUN_FROM, 5); }
    else { use(m, POSE.blockup); at(m, s.phase === PH.HANG ? -1.4 : -0.75, -0.5, 4); }
  }
  function afterHit(m, s, tf, slot, k) {
    if (slot === MAIN) {
      var d = tf - swingAt[m.team];
      if (s.kind === C.KIND.SERVE) { use(m, d < 10 ? POSE.hit : POSE.ready, 20); at(m, 0, d < 14 ? -6.4 : RUN_FROM, 4); return; }
      use(m, d < 4 ? POSE.hit : d < 22 ? POSE.follow : POSE.ready, d < 4 ? 40 : d < 22 ? 18 : 7);
      at(m, 0, d < 34 ? RUN_TO + 0.2 : RUN_FROM, 2.5);
      return;
    }
    use(m, POSE.ready);
    if (slot === SETTER) at(m, 1.1, -0.9, 4); else at(m, -1.4, -1.8, 4);
  }
  function pointPose(m, s, tf, slot) {
    var won = m.team === s.pointTeam, d = tf - diveAt[m.team];
    if (slot === MAIN && !won && d < 70 && d >= 0 && !s.jumped[m.pl]) { use(m, POSE.dive, 16); at(m, s.tx * 0.92, RUN_FROM + 0.7, 6); return; }
    if (tf - s.t0 < 18) { m.bob = 0; return; }
    if (won) { use(m, POSE.cheer); m.hop = 1; at(m, m.x + (m.x > 0 ? -0.01 : 0.01), m.z); } else use(m, POSE.sad, 5);
    m.gyaw = won && slot !== MAIN ? (m.x > 0 ? -1.4 : 1.4) : 0;
  }

  function update(s, tf, dt, time) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i], j;
      m.hop = 0;
      goalOf(m, s, tf);
      var km = 1 - Math.exp(-dt * m.move), kp = 1 - Math.exp(-dt * m.rate), ox = m.x, oz = m.z;
      m.x += (m.gx - m.x) * km; m.z += (m.gz - m.z) * km;
      var dy = m.gyaw - m.yaw; if (dy > Math.PI) dy -= 6.2832; if (dy < -Math.PI) dy += 6.2832;
      m.yaw += dy * (1 - Math.exp(-dt * 9));
      m.speed += (Math.hypot(m.x - ox, m.z - oz) / Math.max(dt, 0.001) - m.speed) * 0.3;
      m.phase += dt * (2 + m.speed * 4.2);
      stride(m, time);
      for (j = 0; j < F.N; j++) m.pose[j] += (m.goal[j] - m.pose[j]) * kp;
      // ジャンプ
      if (m.air) {
        var k = Math.min(1, (tf - s.t0) / 11), hang = Math.max(0, (tf - s.t0 - 11) / Math.max(1, s.at - s.t0 - 11));
        m.y = m.air * (1 - (1 - k) * (1 - k)) - 0.05 * hang * hang; m.vy = 0;
      } else if (m.hop) m.y = Math.max(0, Math.abs(Math.sin(time * 8 + m.phase * 0.1)) * 0.18);
      else if (m.y > 0) { m.vy += 11 * dt; m.y = Math.max(0, m.y - m.vy * dt); }
    }
  }
  /** 足の運びと、待つ間の小さなゆれ */
  function stride(m, time) {
    var g = m.goal, sp = Math.min(1, m.speed / 2.4), a = Math.sin(m.phase * 1.5), b = Math.cos(m.phase * 1.5);
    if (m.air || m.y > 0.05) return;
    if (sp > 0.12) {
      g[F.FL + 2] += a * 0.36 * sp; g[F.FR + 2] -= a * 0.36 * sp;
      g[F.FL + 1] += Math.max(0, b) * 0.22 * sp; g[F.FR + 1] += Math.max(0, -b) * 0.22 * sp;
      if (g[F.HL + 1] < 1.2) { g[F.HL + 2] -= a * 0.22 * sp; g[F.HR + 2] += a * 0.22 * sp; }
    } else if (m.bob) {
      var w = Math.sin(time * 4.4 + m.phase) * 0.022 * m.bob;
      g[F.CR] += w; g[F.HL + 1] -= w; g[F.HR + 1] -= w;
    }
  }

  MV.Actors = { reset: reset, tick: tick, onEvent: onEvent, update: update, all: function () { return list; }, tell: tell, slotOf: slotOf, blockerOf: blockerOf, swingAt: swingAt };
})(window);
