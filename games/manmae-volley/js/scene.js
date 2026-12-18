/*
 * scene.js — 1人ぶんの目線（View）。カメラ・自分の腕・ボール・暗転を決めて GL に渡す
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim, Cam = MV.Camera, F = MV.Figures, A = MV.Actors, GL = MV.GL;
  var PH = C.PHASE, K = C.KIND;
  var DEG = Math.PI / 180;
  var LOOK = { yaw: 8 * DEG, pitch: 14 * DEG, up: 24 * DEG };
  var SWING_TICKS = 16, KICK_TICKS = 12, BLINK_SEC = 0.15, BLOCK_STAY = 24;
  var TRAIL = 9;
  var calm = false, time = 0;
  var world = new GL.Batch(800), heroes = new GL.Batch(200), near = new GL.Batch(80), fx = new GL.Batch(40);
  var judge = { x: 0, y: 0, z: 0, yaw: -Math.PI / 2, pose: F.POSE.judge, team: 2, hair: 0, skin: 0 };
  var ball = { x: 0, y: 0, z: 0, r: 0.17, rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], show: true, ghost: true };
  var wball = [0, 0, 0], trail = [], spin = 0, spinTilt = 0.4, cheer = 0;
  var tmp = [0, 0, 0], prj = [0, 0, 0, 0];

  // ---- View ----
  function makeView(p, team) {
    return {
      p: p, team: team, cam: Cam.make(), x: 0, y: 0, w: 1, h: 1, vp: new Float32Array(16), shadows: new Float32Array(GL.MAX_SHADOW * 4),
      lw: 960, lh: 540, lx: 0,                        // 論理座標での置き場所
      sat: 1, dim: 1, vig: 0.25, flash: 0, shake: 0, dipY: 0, kick: -99, swing: -99, recoil: 0, land: 0, air: 0,
      L: [-0.25, -0.5, 0.5], R: [0.25, -0.5, 0.5], open: 0.5, clasp: 0, ballScale: C.BALL_DRAW_SCALE, hx: 0, hy: 1,
      blink: 0, back: false, world: world, heroes: heroes, near: near, fx: fx, ball: ball, first: true, hold: 0, hitTick: -99
    };
  }
  function resetView(v) { v.first = true; v.shake = v.recoil = v.flash = v.land = 0; v.kick = v.swing = -99; v.back = false; v.blink = 0; }
  function sign(v) { return v.team === 0 ? 1 : -1; }

  /** 出来事に合わせた、見た目の反応 */
  function onEvent(v, e, s) {
    var mine = e.team === v.team, me = e.player === v.p;
    switch (e.type) {
      case 'serve': if (me) v.swing = s.t; break;
      case 'receive': if (me) { v.recoil = e.grade === 2 ? 1.6 : 1; v.dipY = 8; if (e.grade === 2) bump(v, 12); else bump(v, 4); } break;
      case 'spike':
        if (me && e.kind !== K.CHANCE) { v.swing = s.t; v.kick = s.t; if (e.kind === K.STRONG) { v.flash = 0.55; bump(v, 10); } else bump(v, 3); }
        break;
      case 'stuff':
        if (me) { v.recoil = 1.5; v.flash = 0.35; bump(v, 12); } else if (!mine && Sim.mainOf(s, v.team) === v.p) bump(v, 10);
        break;
      case 'touch': if (me) { v.recoil = 1; bump(v, 6); } break;
      case 'miss': if (mine) bump(v, e.kind === K.STRONG ? 9 : 4); break;
      case 'toss': if (me) v.recoil = 0.8; break;
    }
  }
  function bump(v, px) { if (!calm) v.shake = Math.max(v.shake, px * C.SHAKE); }
  function globalEvent(e) { if (e.type === 'point') cheer = 1; }
  /** 強打が床に刺さったとき */
  function floorHit(v) { bump(v, 6); }

  // ---- カメラ ----
  var goal = { x: 0, y: 1.6, z: -4.6, f: 400, yaw: 0, pitch: 0, rate: 7 };
  function aimAt(g, bx, by, bz, part, up) {
    var dx = bx - g.x, dz = bz - g.z, dy = by - g.y;
    g.yaw = Sim.clamp(Math.atan2(dx, Math.max(0.6, dz)) * part, -LOOK.yaw, LOOK.yaw);
    g.pitch = Sim.clamp(Math.atan2(dy, Math.max(0.8, Math.abs(dz))) * part, -LOOK.pitch, up || LOOK.pitch);
  }
  function setG(x, y, z, f, rate) { goal.x = x; goal.y = y; goal.z = z; goal.f = f; goal.rate = rate; goal.yaw = 0; goal.pitch = 0; }

  function cameraGoal(v, s, tf, bx, by, bz) {
    var role = Sim.roleOf(s, v.p), asp = v.w / v.h, hx = v.hx, hy = v.hy, k = (tf - s.t0) / Math.max(1, s.at - s.t0);
    var wide = Sim.clamp(asp / 1.7, 0.55, 1);           // 分割で幅がせまいとき、少し引く
    var main = Sim.mainOf(s, v.team) === v.p;
    switch (role) {
      case 'serve': setG(0, 1.72, -7.1, 420 * wide + 40, 6); goal.pitch = 0.02; return;
      case 'receive': case 'ready':
        setG(hx * 0.8, 1.32 + (hy - 1) * 0.45, -4.85, 375 * (0.5 + 0.5 * wide), 9);
        aimAt(goal, bx, by, bz, 0.25);
        if (role === 'ready' && s.phase === PH.HANG) goal.f *= 1.10;
        return;
      case 'run':
        var kk = s.phase === PH.PASS ? k * 0.45 : 0.45 + 0.55 * k;
        var up = s.phase === PH.TOSS ? Sim.clamp(1 - (s.at - tf) / 7, 0, 1) * 0.35 : 0;      // 踏み切り
        setG(0, 1.6 + up, -4.6 + 2.2 * Math.max(0, (kk - 0.1) / 0.9), 400 * (0.6 + 0.4 * wide), 8);
        aimAt(goal, bx, by, bz, 0.5, LOOK.up);
        return;
      case 'spike':
        setG(0, 2.66, -2.45, Sim.clamp(820 * asp / 1.6, 700, 860), 11);
        goal.pitch = 0.115;
        return;
      case 'block':
        setG(hx * 0.85, 2.44, -0.48, 450 * (0.7 + 0.3 * wide), 12); goal.pitch = 0.10; return;
      case 'jump': setG(hx * 0.3, 1.66, -0.95, 450 * (0.7 + 0.3 * wide), 5); aimAt(goal, bx, by, bz, 0.35); return;
      case 'front': setG(hx * 0.5, 1.64, -1.25, 440 * (0.7 + 0.3 * wide), 5); aimAt(goal, bx, by, bz, 0.35); return;
      case 'toss':
        setG(hx * 0.8, 1.60, -0.55, 420 * (0.7 + 0.3 * wide), 12);
        goal.yaw = Math.PI + Sim.clamp(Math.atan2(bx - goal.x, Math.max(0.8, -(bz - goal.z))) * -0.3, -LOOK.yaw, LOOK.yaw);
        goal.pitch = Sim.clamp(Math.atan2(by - goal.y, Math.max(1, Math.abs(bz - goal.z))) * 0.5, -0.1, 0.3);
        return;
    }
    // 'wait'：打った後・点が決まった後
    var d0 = tf - s.t0;
    if (s.phase === PH.FLIGHT && s.team !== v.team && main) {
      var d = tf - s.t0;
      if (s.kind === K.SERVE) { setG(0, 1.6, d < 24 ? -6.6 : -4.6, 430 * (0.6 + 0.4 * wide), 3); aimAt(goal, bx, by, bz, 0.25); return; }
      setG(0, d < 16 ? 2.45 : 1.55, -2.1, 640 * (0.6 + 0.4 * wide), d < 16 ? 8 : 7);
      if (!calm && tf - v.kick < KICK_TICKS) goal.f *= 1.12;
      aimAt(goal, bx, by, bz, 0.3); goal.pitch = -0.13;      // 打ち込んだ先の床を見る
      return;
    }
    if (s.jumped[v.p] && d0 < BLOCK_STAY) { setG(v.cam.x, 2.35, -0.5, 450 * (0.7 + 0.3 * wide), 6); aimAt(goal, bx, by, bz, 0.4); return; }   // 止めた直後は、まだ空中
    // 点のあとは、その場で立ってボールの方を見る
    setG(v.cam.x, Math.max(1.3, v.cam.y > 1.9 ? 1.55 : v.cam.y), v.cam.z, 440 * (0.6 + 0.4 * wide), 3);
    if (bz > v.cam.z + 0.4) aimAt(goal, bx, by, bz, 0.3);
    if (s.phase === PH.POINT && s.pointTeam !== v.team && s.why === 'stuff') goal.y = 1.5;
  }

  function moveCamera(v, s, tf, dt, bx, by, bz) {
    var c = v.cam, g = goal;
    cameraGoal(v, s, tf, bx, by, bz);
    // 協力のトス：振り向きは回さず、まばたきで切り替える
    var back = Math.abs(g.yaw) > 2;
    if (back !== v.back) { v.back = back; v.blink = 1; v.first = true; }
    v.blink = Math.max(0, v.blink - dt / BLINK_SEC);
    var r = v.first ? 1 : 1 - Math.exp(-dt * g.rate), r2 = v.first ? 1 : 1 - Math.exp(-dt * Math.min(9, g.rate));
    v.first = false;
    c.x += (g.x - c.x) * r; c.y += (g.y - c.y) * r; c.z += (g.z - c.z) * r;
    c.f += (g.f - c.f) * r2; c.yaw += (g.yaw - c.yaw) * r2; c.pitch += (g.pitch - c.pitch) * r2;
  }
  /** 揺れ：走る上下・衝撃 */
  function shakeCamera(v, s, dt) {
    var c = v.cam, role = Sim.roleOf(s, v.p);
    v.shake *= Math.exp(-dt * 9); v.dipY *= Math.exp(-dt * 8);
    c.ox = calm ? 0 : Math.sin(time * 71) * v.shake; c.oy = calm ? 0 : Math.cos(time * 83) * v.shake - v.dipY;
    v.bob = 0;
    if (!calm) {
      if (role === 'run') v.bob = -Math.abs(Math.sin(time * Math.PI * 2.5)) * 0.035;
      else v.bob = Math.sin(time * 1.9) * 0.006;
    }
  }

  // ---- 自分の腕（カメラから見た座標で置く）----
  var sh = [0, 0, 0], el = [0, 0, 0], wr = [0, 0, 0], pa = [0, 0, 0], pb = [0, 0, 0], dir = [0, 0, 0], right = [1, 0, 0], gl = [0, 0, 0], gr = [0, 0, 0];
  var ARM = 0.40, REACH = 0.78;
  function toW(v, a, o) { return Cam.fromView(v.cam, a[0], a[1], a[2], o); }
  function lerp3(o, t, r) { o[0] += (t[0] - o[0]) * r; o[1] += (t[1] - o[1]) * r; o[2] += (t[2] - o[2]) * r; }
  function mix3(o, a, b, k) { o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; o[2] = a[2] + (b[2] - a[2]) * k; return o; }
  function put(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; }

  /** 片腕。side −1＝左 +1＝右 */
  function drawArm(v, target, side, open, handScale, clasp, pole) {
    var T = F.TEAM[v.team], skin = F.SKIN[0], i;
    put(sh, side * 0.27, -0.36, 0.05);
    var dx = target[0] - sh[0], dy = target[1] - sh[1], dz = target[2] - sh[2], len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var l = Math.max(ARM, len * 0.515);
    F.ik(sh, target, l, l, side * pole[0], pole[1], pole[2], el, wr);
    // 上腕（袖）→ 前腕 → 手首のテープ → 手
    put(dir, wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]);
    var dl = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]) || 1;
    near.add(toW(v, sh, pa), 0.085, toW(v, el, pb), 0.062, right, 1, skin, 1);
    var sl = [0, 0, 0]; mix3(sl, sh, el, 0.5); near.add(toW(v, sh, pa), 0.11, toW(v, sl, pb), 0.095, right, 1, T.shirt, 1);
    near.add(toW(v, el, pa), 0.062, toW(v, wr, pb), 0.037, right, 0.9, skin, 1);
    var t0 = [0, 0, 0], t1 = [0, 0, 0]; mix3(t0, el, wr, 0.84); mix3(t1, el, wr, 0.94); near.add(toW(v, t0, pa), 0.044, toW(v, t1, pb), 0.042, right, 0.92, F.WHITE, 1);
    if (clasp > 0.5) return;
    toW(v, wr, pa); toW(v, el, pb);
    for (i = 0; i < 3; i++) dir[i] = pa[i] - pb[i];
    F.hand(near, pa, dir, right, -side, handScale, open, skin, 1);
  }
  /** 組んだ両手（アンダーレシーブ）。親指をそろえた、上から見た形 */
  function drawClasp(v, x, y, z, up) {
    var skin = F.SKIN[0], i, a = [0, 0, 0], b = [0, 0, 0];
    function seg(x0, y0, z0, x1, y1, z1, r0, r1, flat) { near.add(toW(v, put(a, x + x0, y + y0, z + z0), pa), r0, toW(v, put(b, x + x1, y + y1, z + z1), pb), r1, right, flat || 1, skin, 1); }
    seg(-0.018, -0.02, 0.0, -0.014, -0.035, 0.085, 0.046, 0.042, 0.85); seg(0.022, -0.028, 0.0, 0.016, -0.045, 0.08, 0.046, 0.042, 0.85);
    seg(-0.017, 0.022, 0.0, -0.013, 0.012, 0.095, 0.0165, 0.0135); seg(0.017, 0.022, 0.0, 0.013, 0.012, 0.095, 0.0165, 0.0135);   // 親指2本
    for (i = 0; i < 4; i++) seg(0.052, -0.005 - i * 0.004, 0.018 + i * 0.023, -0.045, -0.052, 0.030 + i * 0.023, 0.0135, 0.0125);    // 包む指
  }

  function drawArms(v, s, tf, dt, bx, by, bz) {
    var role = Sim.roleOf(s, v.p), c = v.cam, fk = 640 / c.f, clasp = 0, open = 0.5, rate = 14, scale = 1, pole = [0.8, -0.7, -0.1];
    var sw = tf - v.swing, staying = s.phase === PH.POINT && s.jumped[v.p] && tf - s.t0 < BLOCK_STAY;
    toW(v, [1, 0, 0], right); right[0] -= c.x; right[1] -= c.y; right[2] -= c.z;
    v.recoil *= Math.exp(-dt * 7);
    if (sw >= 0 && sw < SWING_TICKS) {
      swingArms(sw, fk); rate = 999; open = 0.9; scale = 0.9;
    } else if (role === 'receive' || role === 'ready') {
      Cam.toView(c, v.hx, v.hy, C.HAND_Z, tmp);
      var up = v.hy > 1.42;
      // 画面の同じ所に見えるまま、腕の届く近さに寄せて描く
      tmp[0] *= REACH; tmp[1] *= REACH; tmp[2] *= REACH;
      tmp[1] -= v.recoil * 0.10;
      if (up) { put(gl, tmp[0] - 0.10, tmp[1] - 0.06, tmp[2] - 0.25); put(gr, tmp[0] + 0.10, tmp[1] - 0.06, tmp[2] - 0.25); open = 1; }
      else if (role === 'receive') { clasp = 1; put(gl, tmp[0] - 0.035, tmp[1], tmp[2] - 0.12); put(gr, tmp[0] + 0.035, tmp[1], tmp[2] - 0.12); pole = [0.9, -0.9, 0]; }
      else { put(gl, tmp[0] - 0.17, tmp[1] - 0.10, tmp[2] - 0.22); put(gr, tmp[0] + 0.17, tmp[1] - 0.10, tmp[2] - 0.22); open = 0.7; }
      rate = 30;
    } else if (role === 'run') {
      var ph = calm ? 0 : Math.sin(time * Math.PI * 2.5), back = s.phase === PH.TOSS && s.at - tf < 14;
      if (back) { put(gl, -0.42, -0.62, 0.2); put(gr, 0.42, -0.62, 0.2); rate = 16; }
      else { put(gl, -0.25, -0.40 + ph * 0.10, 0.55 + ph * 0.10); put(gr, 0.25, -0.40 - ph * 0.10, 0.55 - ph * 0.10); }
      if (s.phase === PH.PASS && tf - s.t0 < 14) { put(gl, -0.08, -0.34, 0.75); put(gr, 0.08, -0.34, 0.75); }
      open = 0; scale = 0.9;
    } else if (role === 'spike') {
      put(gl, -0.40 * fk, -0.19 * fk, 0.74); put(gr, 0.43 * fk, 0.13 * fk, 0.60); open = 0.8; rate = 14; scale = 0.8; pole = [1, -0.5, -0.3];
    } else if (role === 'serve') {
      Cam.toView(c, bx - 0.10, by - 0.14, bz, tmp); put(gl, tmp[0], tmp[1], tmp[2]);
      put(gr, 0.40, -0.28, 0.5);
    } else if (role === 'block' || staying) {
      var rise = staying ? 1 : Math.min(1, (tf - s.t0) / C.BLOCK_RISE), hw = 0.145;
      Cam.toView(c, v.hx, 2.79, 0.14, tmp);
      var low = (1 - rise) * 0.55 + v.recoil * 0.06;
      put(gl, tmp[0] - hw, tmp[1] - low - 0.10, tmp[2] - 0.04 - v.recoil * 0.1); put(gr, tmp[0] + hw, tmp[1] - low - 0.10, tmp[2] - 0.04 - v.recoil * 0.1);
      open = 1; rate = 40; scale = 1.25; pole = [0.6, -0.4, -0.4];
    } else if (role === 'jump' || (role === 'front')) {
      put(gl, -0.26, -0.28, 0.55); put(gr, 0.26, -0.28, 0.55); open = 0.9; scale = 0.9;
    } else if (role === 'toss') {
      Cam.toView(c, v.hx, 1.95, -1.15, tmp);
      put(gl, tmp[0] - 0.13, tmp[1] - 0.08, tmp[2] - 0.1); put(gr, tmp[0] + 0.13, tmp[1] - 0.08, tmp[2] - 0.1); open = 1; rate = 25;
    } else if (s.phase === PH.POINT && s.pointTeam === v.team && tf - s.t0 > 24) {
      var b = Math.sin(time * 9) * 0.03; put(gl, -0.24, -0.02 + b, 0.55); put(gr, 0.24, -0.02 + b, 0.55); open = 0;
    } else { put(gl, -0.30, -0.50, 0.5); put(gr, 0.30, -0.50, 0.5); }
    var r = 1 - Math.exp(-dt * rate);
    lerp3(v.L, gl, r); lerp3(v.R, gr, r);
    v.open += (open - v.open) * Math.min(1, dt * 14);
    var d = Math.hypot(v.L[0] - v.R[0], v.L[1] - v.R[1]);
    if (clasp && d > 0.13) clasp = 0;
    near.clear();
    drawArm(v, v.L, -1, v.open, scale, clasp, pole); drawArm(v, v.R, 1, v.open, scale, clasp, pole);
    if (clasp) drawClasp(v, (v.L[0] + v.R[0]) / 2, (v.L[1] + v.R[1]) / 2, (v.L[2] + v.R[2]) / 2 + 0.03);
  }
  var KEY = [[0, 0.43, 0.13, 0.60], [2, 0.06, 0.20, 0.70], [6, -0.26, -0.20, 0.56], [11, -0.42, -0.58, 0.42], [16, -0.35, -0.75, 0.4]];
  function swingArms(t, fk) {
    for (var i = 0; i < KEY.length - 1; i++) {
      var a = KEY[i], b = KEY[i + 1];
      if (t > b[0]) continue;
      var k = (t - a[0]) / (b[0] - a[0]);
      put(gr, (a[1] + (b[1] - a[1]) * k) * fk, (a[2] + (b[2] - a[2]) * k) * fk, a[3] + (b[3] - a[3]) * k);
      break;
    }
    var g = Math.min(1, t / 8);
    put(gl, -0.40 * fk, (-0.19 - 0.4 * g) * fk, 0.74 - 0.2 * g);
  }

  // ---- ボール ----
  function rotate(dt, s) {
    var sp = s.phase === PH.FLIGHT ? (s.kind === K.STRONG ? 20 : s.kind === K.SERVE ? 5 : 7) : s.phase === PH.HANG ? 1.2 : s.phase === PH.SERVE ? 0 : 5;
    spin += sp * dt;
    var a = Math.cos(spin), b = Math.sin(spin), c = Math.cos(spinTilt), d = Math.sin(spinTilt), r = ball.rot;
    r[0] = c; r[1] = -d; r[2] = 0; r[3] = d * a; r[4] = c * a; r[5] = -b; r[6] = d * b; r[7] = c * b; r[8] = a;
  }
  /** 全部の View の前に、1フレームに1回 */
  function beginFrame(s, prevBall, alpha, dt, tf) {
    time += dt; cheer *= Math.exp(-dt * 0.9);
    for (var i = 0; i < 3; i++) wball[i] = prevBall[i] + (s.ball[i] - prevBall[i]) * alpha;
    rotate(dt, s);
    var hot = s.phase === PH.FLIGHT && s.kind === K.STRONG;
    if (hot || trail.length) {
      if (hot) trail.push([wball[0], wball[1], wball[2]]); else trail.shift();
      if (trail.length > TRAIL) trail.shift();
      if (tf - s.t0 < 1) trail.length = 0;
    }
    A.update(s, tf, dt, time);
  }

  function pushShadow(v, n, x, z, y, r, a) {
    if (n >= GL.MAX_SHADOW) return n;
    var k = 1 / (1 + y * 0.6), o = v.shadows, i = n * 4;
    o[i] = x; o[i + 1] = z; o[i + 2] = r * (1 + y * 0.25); o[i + 3] = a * k; return n + 1;
  }
  function buildWorld(v, s, tf) {
    var m = sign(v), list = A.all(), i, n = 0;
    world.clear(); heroes.clear();
    F.props(world); F.crowd(world, time, cheer);
    judge.x = 4.5; judge.y = 1.32; judge.z = 0; F.person(world, heroes, judge, 4.5, 0, -Math.PI / 2, false, 1);
    for (i = 0; i < list.length; i++) {
      var a = list[i], f = a.team === v.team ? 1 : -1, x = a.x * f, z = a.z * f, yaw = a.yaw + (f < 0 ? Math.PI : 0);
      n = pushShadow(v, n, x, z, a.y, 0.48, 0.42);
      if (a.slot === 0 && a.pl === v.p) continue;                  // 自分は描かない（腕だけ）
      if (Math.abs(x - v.cam.x) < 0.35 && Math.abs(z - v.cam.z) < 0.4) continue;
      var hang = s.phase === PH.HANG, star = hang && (a.team === s.team ? a.slot === 0 : !!A.blockerOf(a, s, A.slotOf(a, s)));
      F.person(world, heroes, a, x, z, yaw, star, 1.45);
    }
    n = pushShadow(v, n, wball[0] * m, wball[2] * m, wball[1], 0.22, 0.6);
    for (; n < GL.MAX_SHADOW; n++) v.shadows[n * 4 + 3] = 0;
  }
  function buildFx(v) {
    var m = sign(v), i, away = trail.length > 1 && (trail[trail.length - 1][2] - trail[0][2]) * m > 0, w = away ? 0.07 : 0.17;
    fx.clear();
    for (i = 1; i < trail.length; i++) {
      var k = i / trail.length;
      fx.add([trail[i - 1][0] * m, trail[i - 1][1], trail[i - 1][2] * m], w * (k - 0.1), [trail[i][0] * m, trail[i][1], trail[i][2] * m], w * k, [0, 1, 0], 1, [1, 0.95, 0.72], 2 + 0.30 * k);
    }
  }

  function mood(v, s, tf, dt) {
    var role = Sim.roleOf(s, v.p), sat = 1, dim = 1, vig = 0.22;
    if (s.phase === PH.HANG) {
      if (s.team === v.team) { sat = 0.30; dim = 0.52; vig = 0.75; if (role !== 'spike') { sat = 0.7; dim = 0.8; vig = 0.4; } }
      else { sat = 0.75; dim = 0.82; vig = 0.6; }
    }
    if (role === 'receive' && s.kind === K.STRONG) { vig = 0.65; sat = 0.85; }
    var r = 1 - Math.exp(-dt * (s.phase === PH.HANG ? 12 : 16));
    v.sat += (sat - v.sat) * r; v.dim += (dim - v.dim) * r; v.vig += (vig - v.vig) * r;
    v.flash *= Math.exp(-dt * 16); if (v.flash < 0.01) v.flash = 0;
  }

  /** 1人ぶんを描く */
  function drawView(v, s, tf, dt) {
    var m = sign(v), bx = wball[0] * m, by = wball[1], bz = wball[2] * m, h = s.hand[v.p];
    v.hx += (h[0] - v.hx) * Math.min(1, dt * 40); v.hy += (h[1] - v.hy) * Math.min(1, dt * 40);
    moveCamera(v, s, tf, dt, bx, by, bz); shakeCamera(v, s, dt); mood(v, s, tf, dt);
    v.cam.y += v.bob;
    var role = Sim.roleOf(s, v.p), close = role === 'spike' || role === 'serve' || role === 'toss' ? 1 : C.BALL_DRAW_SCALE;
    if (role === 'receive' && s.kind === K.STRONG) close += 0.7 * Math.pow(Sim.clamp((tf - s.t0) / Math.max(1, s.at - s.t0), 0, 1), 2);   // 迫る強打は、ぐっと大きく
    v.ballScale += (close - v.ballScale) * Math.min(1, dt * 14);
    ball.x = bx; ball.y = by; ball.z = bz; ball.r = C.BALL_R * v.ballScale;
    Cam.toView(v.cam, bx, by, bz, tmp);
    ball.show = tmp[2] > 0.16 && s.phase !== PH.OVER;
    buildWorld(v, s, tf); buildFx(v); drawArms(v, s, tf, dt, bx, by, bz);
    GL.drawView(v);
    v.cam.y -= v.bob;
  }

  /** 画面の横位置（View の中、0〜1）→ ネットの上の x（m） */
  function netX(v, nx) {
    var z = 0 - v.cam.z;
    return (nx - 0.5) * v.lw / (v.cam.f * v.lh / Cam.BASE_H) * z + v.cam.x;
  }
  /** 自分の側から見た点を View の論理座標へ */
  function project(v, x, y, z, out) { return Cam.project(v.cam, v.lw, v.lh, x, y, z, out); }
  function projectBall(v, out) { var m = sign(v); return project(v, wball[0] * m, wball[1], wball[2] * m, out); }

  MV.Scene = {
    makeView: makeView,
    resetView: resetView, onEvent: onEvent, globalEvent: globalEvent, floorHit: floorHit, beginFrame: beginFrame, drawView: drawView, netX: netX, project: project, projectBall: projectBall,
    setCalm: function (c) { calm = c; }, clearTrail: function () { trail.length = 0; }, ballWorld: wball, sign: sign, time: function () { return time; }
  };
})(window);
