/*
 * 丑三つ運送（試作）：ゲームの中身。DOM に触らないので Node のテストからも使う。
 * 座標はメートル。x＝右、z＝手前。向き yaw は 0 で -z を向き、左まわりが正。
 */
(function () {
  'use strict';
  var US = globalThis.US = globalThis.US || {};

  // 屋敷の間取り（1マス＝CELL メートル）。# 壁 . 廊下 t 畳 k 台所 d 戸口 g 玄関（お化けは入れない）
  var MAP = [
    '########################',
    '#tttt#ttttt#tttt#kkkkkk#',
    '#tttt#ttttt#tttt#kkkkkk#',
    '#ttttdtttttdttttdkkkkkk#',
    '#tttt#ttttt#tttt#kkkkkk#',
    '##d#####d####d#####d####',
    '#......................#',
    '#.####d#########d#####.#',
    '#.#ttttt#tttttt#ttttt#.#',
    '#.#ttttt#tttttt#ttttt#.#',
    '#.#tttttdttttttdttttt#.#',
    '#.#ttttt#tttttt#ttttt#.#',
    '#.###d#####dd#####d###.#',
    '#......................#',
    '##d########gg######d####',
    '#ttttt####ggggg###ttttt#',
    '#ttttt####ggggg###ttttt#',
    '########################'
  ];
  var CELL = 2, W = 24, H = 18, R = 0.32;
  // 家具（マス座標の中心 x,z と、大きさ m）。歩くとぶつかる
  var PROPS = [
    { k: 'tansu', x: 1.35, z: 1.4, w: 0.9, d: 1.4, h: 1.5 }, { k: 'byobu', x: 8.5, z: 3.1, w: 2.6, d: 0.2, h: 1.6 },
    { k: 'tansu', x: 15.6, z: 1.6, w: 0.9, d: 1.6, h: 1.2 }, { k: 'table', x: 20, z: 3.4, w: 2.4, d: 1.1, h: 0.8 },
    { k: 'tansu', x: 22.6, z: 1.6, w: 0.9, d: 2.2, h: 2.0 }, { k: 'byobu', x: 5.2, z: 10.1, w: 2.2, d: 0.2, h: 1.6 },
    { k: 'tansu', x: 9.35, z: 8.6, w: 0.9, d: 1.4, h: 1.7 }, { k: 'table', x: 13, z: 10.6, w: 1.6, d: 1.0, h: 0.4 },
    { k: 'byobu', x: 18.6, z: 10.2, w: 2.2, d: 0.2, h: 1.6 }, { k: 'tansu', x: 1.35, z: 16.4, w: 0.9, d: 1.2, h: 1.3 },
    { k: 'tansu', x: 22.6, z: 15.5, w: 0.9, d: 1.4, h: 1.6 }
  ];
  // 押し入れ（中に隠れられる）。どれも手前（+z）が扉
  var CLOSETS = [[10.3, 1.2], [18, 1.2], [7.3, 8.2], [14.3, 8.2], [20.3, 8.2], [5.3, 15.2], [18.6, 15.2]].map(function (c) { return { k: 'closet', x: c[0], z: c[1], w: 1.2, d: 0.7, h: 2.1 }; });
  PROPS = PROPS.concat(CLOSETS);
  PROPS.forEach(function (p) { p.x *= CELL; p.z *= CELL; });
  var SPOTS = [[3, 2.2], [8, 1.7], [13, 2], [20.5, 1.7], [4.2, 8.8], [11.8, 9], [19.4, 8.9], [4.3, 16], [20, 16.2]];
  var KINDS = [
    { k: 'butsudan', name: '仏壇', yen: 80000, big: true, memo: '「この仏壇の前で、毎日おはると手を合わせたの」' }, { k: 'clock', name: '古時計', yen: 60000, big: true, memo: '「夜中の2時に鳴る時計。鳴ると、おはるがこわがってね」' },
    { k: 'vase', name: '壺', yen: 30000, memo: '「割ったのは私。おはるのせいにしたの。ひどい子でしょう」' }, { k: 'cat', name: '招き猫', yen: 15000, memo: '「この猫は父さん、おはるは私。いつも並べて寝かせたわ」' }, { k: 'scroll', name: '掛け軸', yen: 10000, memo: '「引っ越しの日、おはるが見つからなくて。60年、置いてきぼり」' }
  ];
  var VERSUS_KINDS = KINDS.concat([{ k: 'vase', name: '青い壺', yen: 25000 }, { k: 'cat', name: '黒い招き猫', yen: 20000 }]);
  var OHARU = { k: 'doll', name: 'おはる', yen: 0 };
  var DIFF = [
    { name: 'よわい', chase: 2.1, oni: 2.4, lives: 5, grow: 0.05 }, { name: 'ふつう', chase: 2.6, oni: 2.85, lives: 4, grow: 0.08 }, { name: 'つよい', chase: 3.1, oni: 3.3, lives: 3, grow: 0.12 }
  ];
  var T = {
    TIME: 420, WALK: 2.7, RUN: 4.3, STAM: 4, STAM_BACK: 0.5, BIG_ALONE: 1.45, BIG_TWO: 2.4, TURN: 2.1,
    GRAB: 1.9, LEASH: 2.4, WANDER: 1.5, SEE_ANG: Math.cos(0.56), SEE_DIST: 13, SPOT_DIST: 9, CATCH: 0.85,
    STARE: 2.5, GONE: 9, FIRST: 10, LEAVE: 1.2, BONG: 17,
    ONI_FIRST: 50, ONI_WAIT: 48, ONI_TIME: 18, ONI_LOST: 5, ONI_SAW: 7, CLOSET: 1.7
  };

  function cellAt(cx, cz) { return cx < 0 || cz < 0 || cx >= W || cz >= H ? '#' : MAP[cz][cx]; }
  function at(x, z) { return cellAt(Math.floor(x / CELL), Math.floor(z / CELL)); }
  function solid(x, z) { return at(x, z) === '#'; }
  function safe(x, z) { return at(x, z) === 'g'; }
  function los(ax, az, bx, bz) {
    var n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
    for (var i = 1; i < n; i++) if (solid(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false;
    return true;
  }
  // 丸い体を壁と家具から押し出す
  function pushRect(p, x0, z0, x1, z1) {
    var qx = Math.max(x0, Math.min(x1, p.x)), qz = Math.max(z0, Math.min(z1, p.z)), dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
    if (d >= R) return;
    if (d > 1e-6) { p.x = qx + dx / d * R; p.z = qz + dz / d * R; return; }
    var l = p.x - x0, r = x1 - p.x, t = p.z - z0, b = z1 - p.z, m = Math.min(l, r, t, b);
    if (m === l) p.x = x0 - R; else if (m === r) p.x = x1 + R; else if (m === t) p.z = z0 - R; else p.z = z1 + R;
  }
  function collide(p) {
    for (var n = 0; n < 2; n++) {
      var cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
      for (var j = cz - 1; j <= cz + 1; j++) for (var i = cx - 1; i <= cx + 1; i++)
        if (cellAt(i, j) === '#') pushRect(p, i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL);
      PROPS.forEach(function (q) { pushRect(p, q.x - q.w / 2, q.z - q.d / 2, q.x + q.w / 2, q.z + q.d / 2); });
    }
  }
  // 目的地からの歩数の地図。ghost なら玄関に入れない
  function field(tx, tz, ghost) {
    var f = new Int16Array(W * H).fill(-1), s = [Math.floor(tx / CELL) + Math.floor(tz / CELL) * W];
    f[s[0]] = 0;
    for (var h = 0; h < s.length; h++) {
      var c = s[h], x = c % W, z = (c - x) / W;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var k = cellAt(x + d[0], z + d[1]), q = x + d[0] + (z + d[1]) * W;
        if (k === '#' || (ghost && k === 'g') || f[q] >= 0) return;
        f[q] = f[c] + 1; s.push(q);
      });
    }
    return f;
  }
  // 地図 f を下って (x,z) から次に向かう点
  function next(f, x, z) {
    var cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), best = f[cx + cz * W], o = null;
    if (best < 0) best = 9999;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      var i = cx + d[0] + (cz + d[1]) * W;
      if (cellAt(cx + d[0], cz + d[1]) !== '#' && f[i] >= 0 && f[i] < best) { best = f[i]; o = { x: (cx + d[0] + 0.5) * CELL, z: (cz + d[1] + 0.5) * CELL }; }
    });
    return o;
  }

  function create(opt) {
    var seed = (opt.seed || 1) >>> 0;
    function rnd() { seed = (seed + 0x6D2B79F5) >>> 0; var t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    var spots = SPOTS.slice();
    for (var i = spots.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), q = spots[i]; spots[i] = spots[j]; spots[j] = q; }
    var kinds = opt.versus ? VERSUS_KINDS : KINDS;
    var s = {
      opt: opt, rnd: rnd, diff: DIFF[opt.diff], time: T.TIME, t: 0, total: 0, done: 0, lives: DIFF[opt.diff].lives, state: 'play', caught: 0, leave: 0,
      players: [], score: [0, 0], finale: false,
      oni: { x: 0, z: 0, yaw: 0, on: 0, wait: T.ONI_FIRST, lost: 0, tx: 0, tz: 0, ft: 0, f: null, saw: -1, step: 0 },
      items: kinds.map(function (k, n) { return { k: k, x: spots[n][0] * CELL, z: spots[n][1] * CELL, holders: [], done: false, rot: 0, bong: T.BONG }; }),
      doll: { x: 0, z: 0, yaw: 0, gone: T.FIRST, alert: 0, tx: 0, tz: 0, f: null, ft: 0, stare: 0, seen: false, moving: false, chase: false, step: 0 },
      events: []
    };
    for (i = 0; i < opt.players; i++) s.players.push({
      i: i, x: 25 + (opt.players === 2 ? (i ? 0.8 : -0.8) : 0), z: 32, yaw: 0, pitch: 0, carry: -1, stam: T.STAM, light: 1, flick: 0, flickNext: 8 + rnd() * 8, inv: 0, walk: 0, stepT: 0, near: -1, speed: 0, hold: 0, hide: -1, score: 0
    });
    return s;
  }

  function ev(s, type, o) { o = o || {}; o.type = type; s.events.push(o); }
  function noise(s, x, z, r) {
    var d = s.doll;
    if (d.gone > 0 || Math.hypot(x - d.x, z - d.z) > r) return;
    if (d.alert <= 0) ev(s, 'alert');
    d.alert = 6; d.tx = x; d.tz = z; d.ft = Math.min(d.ft, 0.05);
  }
  function carriedBig(s, p) { return p.carry >= 0 && s.items[p.carry].k.big; }
  function drop(s, p, quiet) {
    if (p.carry < 0) return;
    var it = s.items[p.carry];
    it.holders.splice(it.holders.indexOf(p.i), 1); p.carry = -1;
    if (solid(it.x, it.z)) { it.x = p.x; it.z = p.z; }
    if (!quiet && !it.holders.length) { ev(s, 'drop', { x: it.x, z: it.z, big: it.k.big }); noise(s, it.x, it.z, it.k.big ? 8 : 3); }
  }
  function findNear(s, p) {
    var best = T.GRAB, n = -1, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    s.items.forEach(function (it, i) {
      if (it.done || it.holders.length >= (it.k.big && !s.opt.versus ? 2 : 1)) return;
      var dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz);
      if (d < best && (d < 0.7 || (dx * fx + dz * fz) / d > 0.3) && los(p.x, p.z, it.x, it.z)) { best = d; n = i; }
    });
    return n;
  }
  function movePlayer(s, p, inp, dt) {
    if (p.hide >= 0) {                                    // 押し入れの中
      p.yaw = Math.PI + Math.max(-0.6, Math.min(0.6, p.yaw + inp.turn - Math.PI)); p.pitch = 0; p.light = 0; p.speed = 0;
      p.stam = Math.min(T.STAM, p.stam + dt); p.tired = false;
      if (inp.act && !p.act) leaveCloset(s, p);
      p.act = inp.act; return;
    }
    p.yaw += inp.turn; p.pitch = Math.max(-1.1, Math.min(1.1, p.pitch + (inp.pitch || 0)));
    var it = p.carry >= 0 ? s.items[p.carry] : null, big = it && it.k.big;
    var l = Math.hypot(inp.mx, inp.mz), mx = inp.mx, mz = inp.mz;
    if (l > 1) { mx /= l; mz /= l; l = 1; }
    var run = inp.run && l > 0.3 && !big && p.stam > 0 && !p.tired;
    if (run) { p.stam -= dt; if (p.stam <= 0) { p.stam = 0; p.tired = true; } }
    else { p.stam = Math.min(T.STAM, p.stam + dt * T.STAM_BACK); if (p.stam > 1.2) p.tired = false; }
    var sp = big ? (it.holders.length > 1 ? T.BIG_TWO : T.BIG_ALONE) : (run ? T.RUN : T.WALK);
    var ox = p.x, oz = p.z, c = Math.cos(p.yaw), n = Math.sin(p.yaw);
    p.x += (mx * c - mz * n) * sp * dt; p.z += (-mx * n - mz * c) * sp * dt;
    collide(p);
    var moved = Math.hypot(p.x - ox, p.z - oz); p.speed = moved / dt; p.walk += moved; p.run = run;
    p.stepT += moved;
    if (p.stepT > (run ? 1.5 : 1.1)) { p.stepT = 0; ev(s, 'step', { i: p.i, run: run }); noise(s, p.x, p.z, run ? 9 : 2.5); }
    if (big && it.holders.length === 1 && moved > 0.2 * dt) { p.dragT = (p.dragT || 0) + dt; if (p.dragT > 0.5) { p.dragT = 0; ev(s, 'drag', { x: p.x, z: p.z }); noise(s, p.x, p.z, 7); } }
    // 懐中電灯：お化けが近いとチカチカする
    p.flickNext -= dt; if (p.flick > 0) p.flick -= dt;
    if (p.flickNext <= 0) { p.flickNext = 7 + s.rnd() * 9; if (s.doll.gone <= 0 && Math.hypot(s.doll.x - p.x, s.doll.z - p.z) < 10) { p.flick = 0.35; ev(s, 'flick', { i: p.i }); } }
    p.light = carriedBig(s, p) ? 0 : (p.flick > 0 ? 0.04 : 1);
    if (p.inv > 0) p.inv -= dt;
    // 持つ・置く
    p.near = p.carry < 0 ? findNear(s, p) : -1;
    p.closet = p.near < 0 ? nearCloset(p) : -1;
    if (inp.act && !p.act) {
      if (p.closet >= 0) { hide(s, p, p.closet); p.act = true; return; }
      if (p.carry >= 0) drop(s, p);
      else if (p.near >= 0) { p.carry = p.near; s.items[p.near].holders.push(p.i); ev(s, 'grab', { item: p.near }); p.near = -1; p.hold = -99; }
    }
    p.act = inp.act;
    // 玄関で長押し＝帰る
    p.canLeave = safe(p.x, p.z) && p.carry < 0 && p.near < 0 && s.total > 0 && !s.opt.versus;
    if (!inp.act) p.hold = 0; else if (p.canLeave) p.hold += dt;
    if (p.hold > T.LEAVE) end(s, 'leave');
  }
  function nearCloset(p) {
    for (var i = 0; i < CLOSETS.length; i++) {
      var c = CLOSETS[i], dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
      if (d < T.CLOSET && dz < 0 && (-dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)) / d > 0.5) return i;
    }
    return -1;
  }
  function hide(s, p, i) {
    var o = s.oni;
    if (carriedBig(s, p)) drop(s, p);
    if (o.on > 0 && Math.hypot(o.x - p.x, o.z - p.z) < T.ONI_SAW && los(o.x, o.z, p.x, p.z)) o.saw = p.i;   // 入るところを見られた
    p.hide = i; p.x = CLOSETS[i].x; p.z = CLOSETS[i].z; p.yaw = Math.PI; p.near = -1; ev(s, 'door', { x: p.x, z: p.z });
  }
  function leaveCloset(s, p) { var c = CLOSETS[p.hide]; p.hide = -1; p.x = c.x; p.z = c.z + c.d / 2 + R + 0.15; if (s.oni.saw === p.i) s.oni.saw = -1; ev(s, 'door', { x: p.x, z: p.z }); }
  function end(s, why) { if (s.state !== 'play') return; s.state = why; if (why === 'fail') s.total = Math.floor(s.total / 2); ev(s, 'end', { why: why }); }

  function moveItems(s, dt) {
    s.items.forEach(function (it) {
      if (it.done) return;
      if (it.k.k === 'clock' && it.holders.length) { it.bong -= dt; if (it.bong <= 0) { it.bong = T.BONG; ev(s, 'bong', { x: it.x, z: it.z }); noise(s, it.x, it.z, 14); } }
      if (!it.holders.length) return;
      var a = s.players[it.holders[0]], b = it.holders.length > 1 ? s.players[it.holders[1]] : null;
      if (b) {
        var dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > T.LEASH) { var k = (d - T.LEASH) / 2 / d; a.x += dx * k; a.z += dz * k; b.x -= dx * k; b.z -= dz * k; collide(a); collide(b); }
        if (d > T.LEASH * 1.6) { drop(s, b); return; }
        it.x = (a.x + b.x) / 2; it.z = (a.z + b.z) / 2; it.rot = Math.atan2(-dx, -dz);
      } else {
        var f = it.k.big ? 0.95 : 0.55;
        it.x = a.x - Math.sin(a.yaw) * f; it.z = a.z - Math.cos(a.yaw) * f; it.rot = a.yaw;
      }
      if (a.z > 30.4 && safe(a.x, a.z)) {
        it.done = true;
        if (it.k === OHARU) { it.holders.forEach(function (i) { s.players[i].carry = -1; }); end(s, 'true'); return; }
        s.total += it.k.yen; s.done++; s.players[a.i].score += it.k.yen;
        it.holders.forEach(function (i) { s.players[i].carry = -1; s.players[i].hold = -99; });
        it.holders = []; it.x = 21 + s.done * 1.5; it.z = 33.4; it.rot = Math.PI; if (it.k.big) it.z = 33.2;
        ev(s, 'deliver', { item: it });
        if (s.done === s.items.length) {
          if (s.opt.versus) end(s, 'all');
          else {                                           // 残りは、おはるだけ。連れて帰れば真の結末
            s.finale = true;
            respawn(s); s.doll.gone = 1e9; s.lastItem = { k: OHARU, x: s.doll.x, z: s.doll.z, holders: [], done: false, rot: 0 };
            s.oni.wait = 12; s.time = Math.max(s.time, 75); ev(s, 'finale');
          }
        }
      }
    });
  }

  function sees(s, p) {
    var d = s.doll, dx = d.x - p.x, dz = d.z - p.z, l = Math.hypot(dx, dz);
    if (p.hide >= 0 || p.light < 0.5 || l > T.SEE_DIST) return false;
    if (l < 0.01) return true;
    return (-dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)) / l > T.SEE_ANG && los(p.x, p.z, d.x, d.z);
  }
  function respawn(s) {
    var d = s.doll, best = null, far = -1;
    for (var n = 0; n < 12; n++) {
      var q = SPOTS[Math.floor(s.rnd() * SPOTS.length)], x = q[0] * CELL, z = q[1] * CELL, m = 1e9;
      s.players.forEach(function (p) { m = Math.min(m, Math.hypot(p.x - x, p.z - z)); });
      m += s.rnd() * 8;
      if (m > far) { far = m; best = [x, z]; }
    }
    d.x = best[0]; d.z = best[1]; d.alert = 0; d.f = null; d.ft = 0; d.stare = 0; d.tx = d.x; d.tz = d.z;
  }
  function moveDoll(s, dt) {
    var d = s.doll;
    d.moving = d.seen = d.chase = false;
    if (d.gone > 0) { d.gone -= dt; if (d.gone <= 0) { respawn(s); ev(s, 'laugh', { x: d.x, z: d.z }); } return; }
    s.players.forEach(function (p) { if (sees(s, p)) d.seen = true; });
    if (d.seen) {
      if (d.stare === 0) ev(s, 'seen');
      d.stare += dt;
      if (d.stare > T.STARE) { d.gone = T.GONE * (0.6 + s.rnd() * 0.8); ev(s, 'vanish', { x: d.x, z: d.z }); }
      return;
    }
    d.stare = Math.max(0, d.stare - dt * 2);
    var target = null, best = T.SPOT_DIST;
    s.players.forEach(function (p) {
      if (safe(p.x, p.z) || p.inv > 0 || p.hide >= 0) return;
      var l = Math.hypot(p.x - d.x, p.z - d.z);
      if (l < T.CATCH && los(p.x, p.z, d.x, d.z)) { target = null; caught(s, p); best = -1; return; }
      if (l < best && los(p.x, p.z, d.x, d.z)) { best = l; target = p; }
    });
    if (best < 0) return;
    if (target) { if (d.alert <= 0) ev(s, 'alert'); d.alert = 4; d.tx = target.x; d.tz = target.z; d.chase = true; }
    if (d.alert > 0) d.alert -= dt;
    if (Math.hypot(d.tx - d.x, d.tz - d.z) < 0.6 && !target) {
      d.alert = 0;
      var q = SPOTS[Math.floor(s.rnd() * SPOTS.length)];
      // ときどき、人のいる方の部屋をのぞきに来る
      var p = s.players[Math.floor(s.rnd() * s.players.length)];
      if (s.rnd() < 0.5) SPOTS.forEach(function (o) { if (Math.hypot(o[0] * CELL - p.x, o[1] * CELL - p.z) < Math.hypot(q[0] * CELL - p.x, q[1] * CELL - p.z)) q = o; });
      d.tx = q[0] * CELL; d.tz = q[1] * CELL; d.ft = 0;
    }
    var sp = (d.alert > 0 ? s.diff.chase : T.WANDER) * (1 + s.done * s.diff.grow), g;
    d.ft -= dt;
    if (d.ft <= 0 || !d.f) { d.ft = 0.3; if (safe(d.tx, d.tz)) { d.tx = d.x; d.tz = d.z; } d.f = field(d.tx, d.tz, true); }
    g = target || (los(d.x, d.z, d.tx, d.tz) ? { x: d.tx, z: d.tz } : next(d.f, d.x, d.z));
    if (!g) return;
    var dx = g.x - d.x, dz = g.z - d.z, l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    var m = Math.min(l, sp * dt), q2 = { x: d.x + dx / l * m, z: d.z + dz / l * m };
    var cx = q2.x, cz = q2.z;
    // 壁の角をすり抜けないように
    for (var j = Math.floor(cz / CELL) - 1; j <= Math.floor(cz / CELL) + 1; j++) for (var i = Math.floor(cx / CELL) - 1; i <= Math.floor(cx / CELL) + 1; i++)
      if (cellAt(i, j) === '#') pushRect(q2, i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL);
    if (safe(q2.x, q2.z)) { d.alert = 0; d.tx = d.x; d.tz = d.z; return; }
    d.x = q2.x; d.z = q2.z; d.yaw = Math.atan2(-dx, -dz); d.moving = true;
    d.step += m; if (d.step > 0.7) { d.step = 0; ev(s, 'dollstep', { x: d.x, z: d.z }); }
  }
  function caught(s, p, by) {
    s.caught++; if (!s.opt.versus) s.lives--; else p.score = Math.max(0, p.score - 5000);
    p.hide = -1;
    drop(s, p, true);
    p.x = 25 + (p.i ? 0.8 : -0.8); p.z = 32.2; p.yaw = 0; p.pitch = 0; p.inv = 3; p.hold = -99;
    if (s.doll.gone < T.GONE) s.doll.gone = T.GONE;
    ev(s, 'caught', { i: p.i, by: by || 'doll' });
    if (s.lives <= 0) end(s, 'fail');
  }

  // 家守さま：にらんでも止まらない。決まった時間だけ追ってくる。押し入れに隠れるか、玄関へ逃げる
  function moveOni(s, dt) {
    var o = s.oni;
    if (o.on <= 0) {
      o.wait -= dt;
      if (o.wait > 0) return;
      var far = -1;
      SPOTS.forEach(function (q) {
        var x = q[0] * CELL, z = q[1] * CELL, m = 1e9;
        s.players.forEach(function (p) { m = Math.min(m, Math.hypot(p.x - x, p.z - z)); });
        var v = m < 11 ? m : 40 - m;                       // 近すぎず、遠すぎない部屋から
        if (v > far) { far = v; o.x = x; o.z = z; }
      });
      o.on = T.ONI_TIME; o.lost = 0; o.saw = -1; o.f = null; o.ft = 0; o.tx = o.x; o.tz = o.z;
      ev(s, 'oni', { x: o.x, z: o.z });
      return;
    }
    if (!s.finale) o.on -= dt;
    var target = null, best = 1e9;
    s.players.forEach(function (p) {
      if (safe(p.x, p.z) || p.inv > 0 || (p.hide >= 0 && o.saw !== p.i)) return;
      var l = Math.hypot(p.x - o.x, p.z - o.z);
      if (l < best) { best = l; target = p; }
    });
    if (target) { o.lost = 0; o.tx = target.x; o.tz = target.z; }
    else o.lost += dt;
    if (target && best < (target.hide >= 0 ? 1.5 : 0.95)) { caught(s, target, 'oni'); oniGone(s); return; }
    if (o.on <= 0 || o.lost > T.ONI_LOST) { oniGone(s); return; }
    o.ft -= dt;
    if (o.ft <= 0 || !o.f) { o.ft = 0.25; if (!safe(o.tx, o.tz)) o.f = field(o.tx, o.tz, true); }
    var g = best < 1e9 && los(o.x, o.z, o.tx, o.tz) ? { x: o.tx, z: o.tz } : next(o.f, o.x, o.z);
    if (!g) { if (Math.hypot(o.tx - o.x, o.tz - o.z) > 1.2 && los(o.x, o.z, o.tx, o.tz)) g = { x: o.tx, z: o.tz }; else return; }
    var dx = g.x - o.x, dz = g.z - o.z, l = Math.hypot(dx, dz), m = Math.min(l, s.diff.oni * dt);
    if (l < 0.05) return;
    var q2 = { x: o.x + dx / l * m, z: o.z + dz / l * m }, ci = Math.floor(q2.x / CELL), cj = Math.floor(q2.z / CELL);
    for (var j = cj - 1; j <= cj + 1; j++) for (var i = ci - 1; i <= ci + 1; i++) if (cellAt(i, j) === '#') pushRect(q2, i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL);
    if (safe(q2.x, q2.z)) return;
    o.x = q2.x; o.z = q2.z; o.yaw = Math.atan2(-dx, -dz); o.step += m;
    if (o.step > 1.1) { o.step = 0; ev(s, 'onistep', { x: o.x, z: o.z }); }
  }
  function oniGone(s) { s.oni.on = 0; s.oni.wait = s.finale ? 8 : T.ONI_WAIT * (0.8 + s.rnd() * 0.5) - s.done * 2; ev(s, 'onigone'); }

  function step(s, inputs, dt) {
    if (s.state !== 'play') return;
    s.t += dt; s.time -= dt;
    s.players.forEach(function (p, i) { movePlayer(s, p, inputs[i], dt); });
    if (s.state !== 'play') return;
    moveItems(s, dt);
    if (s.state !== 'play') return;
    if (s.lastItem) { s.items.push(s.lastItem); s.lastItem = null; }
    moveDoll(s, dt); moveOni(s, dt);
    if (s.state !== 'play') return;
    if (s.time <= 0) { s.time = 0; end(s, 'dawn'); }
  }

  US.Sim = { MAP: MAP, CELL: CELL, W: W, H: H, PROPS: PROPS, CLOSETS: CLOSETS, SPOTS: SPOTS, KINDS: KINDS, DIFF: DIFF, T: T, create: create, step: step, at: at, solid: solid, safe: safe, los: los, field: field, next: next, cellAt: cellAt };
})();
