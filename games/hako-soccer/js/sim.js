/* ハコサッカー：動きの計算（画面や音には触らない）。単位はメートルと秒。
   黄チーム(0)は -z のゴールを守って +z へ攻める。紫チーム(1)はその逆。 */
(function () {
  'use strict';
  var HS = globalThis.HS = globalThis.HS || {};

  // --- 調整する数字 ---
  var P = {
    HX: 30, HZ: 42, H: 17, R: 5,            // コートの半分の幅・長さ、高さ、すみの丸み
    GW: 7.5, GH: 6.5, GD: 6,                // ゴールの半分の幅、高さ、奥行き
    GRAV: 12, BALL_GRAV: 10.5,
    BR: 1.6, BALL_MAX: 46, BALL_BOUNCE: .58, BALL_DRAG: .06, BALL_ROLL: .22,
    CAR: [.85, .45, 1.25],                  // 車の半分の幅・高さ・長さ
    MAX: 17, MAX_BOOST: 27, ACC: 22, BRAKE: 42, COAST: 7, BOOST_ACC: 17, AIR_BOOST_ACC: 23,
    GRIP: 9,                                // 横すべりの止まりやすさ
    JUMP: 6.6, JUMP_HOLD: 10, JUMP_HOLD_T: .2, DOUBLE_T: 1.5,
    FLIP_SPEED: 9.5, FLIP_T: .62,
    PITCH: 3.6, YAW: 3.0, AIR_RESP: 7,
    HIT_EXTRA: .52,                         // 車で打ったときに足す気持ちよさ
    BOOST_USE: 34, BOOST_START: 40, BOOST_REGEN: 3,
    COUNT_T: 3, GOAL_T: 1.7
  };
  var DT = 1 / 120;
  // --- 点が入るたびに起きるコートの変化（1つ目のキックオフは ふつう） ---
  var MODS = {
    normal: { name: '', sub: '' },
    big: { name: '巨大ボール！', sub: 'ボールが2倍の大きさに', r: 3.0 },
    moon: { name: '月の重力！', sub: 'ふわふわ高く飛べる', car: .45, ball: .42 },
    ice: { name: 'つるつる氷！', sub: '曲がるとすべるよ', grip: 1.5 },
    boost: { name: 'ブースト無限！', sub: '使いほうだい', free: true },
    bounce: { name: 'はねるボール！', sub: '壁にあたると止まらない', bounce: .93 }
  };

  // --- ベクトル ---
  function add(a, b, k) { if (k === undefined) k = 1; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.hypot(a[0], a[1], a[2]); }
  function norm(a) { var l = len(a); return l > 1e-6 ? mul(a, 1 / l) : [0, 1, 0]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  // --- コートの形：一番近い面までの距離 d と、内向きの向き n ---
  function surfRound(p) {
    var cy = P.H / 2, x = p[0], y = p[1] - cy, z = p[2];
    var ix = P.HX - P.R, iy = cy - P.R, iz = P.HZ - P.R;
    var dx = x - clamp(x, -ix, ix), dy = y - clamp(y, -iy, iy), dz = z - clamp(z, -iz, iz), l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) return { d: P.R - l, n: [-dx / l, -dy / l, -dz / l] };
    var ax = P.HX - Math.abs(x), ay = cy - Math.abs(y), az = P.HZ - Math.abs(z);
    if (ay <= ax && ay <= az) return { d: ay, n: [0, y > 0 ? -1 : 1, 0] };
    if (ax <= az) return { d: ax, n: [x > 0 ? -1 : 1, 0, 0] };
    return { d: az, n: [0, 0, z > 0 ? -1 : 1] };
  }
  function surfGoal(p) {
    var s = p[2] > 0 ? 1 : -1, z = Math.abs(p[2]);
    var front = z - (P.HZ - P.R - 3), a = P.GW - Math.abs(p[0]), fl = p[1], ro = P.GH - p[1], bk = P.HZ + P.GD - z;
    var d = Math.min(front, a, fl, ro, bk), n;
    if (d === fl) n = [0, 1, 0]; else if (d === a) n = [p[0] > 0 ? -1 : 1, 0, 0];
    else if (d === ro) n = [0, -1, 0]; else if (d === bk) n = [0, 0, -s]; else n = [0, 0, s];
    return { d: d, n: n };
  }
  function surf(p) { var a = surfRound(p), b; if (Math.abs(p[2]) < P.HZ - P.R - 3) return a; b = surfGoal(p); return b.d > a.d ? b : a; }

  // --- ブーストの床 ---
  var PADS = [];
  [[21, 32], [21, -32], [-21, 32], [-21, -32], [23, 0], [-23, 0]].forEach(function (a) { PADS.push({ x: a[0], z: a[1], big: true }); });
  [[0, 15], [0, -15], [0, 31], [0, -31], [11, 23], [-11, 23], [11, -23], [-11, -23], [12, 7], [-12, -7], [-12, 7], [12, -7]].forEach(function (a) { PADS.push({ x: a[0], z: a[1], big: false }); });

  // 向き（前 f と上 u）を w で回す
  function spin(o, w, dt) {
    var f = norm(add(o.f, cross(w, o.f), dt)), u = add(o.u, cross(w, o.u), dt);
    o.f = f; o.u = norm(add(u, f, -dot(u, f)));
  }
  function right(o) { return cross(o.f, o.u); }

  function stepBall(b, dt, ev) {
    var R = b.r || P.BR; b.v[1] -= P.BALL_GRAV * (b.g || 1) * dt;
    var k = 1 - P.BALL_DRAG * dt; b.v = mul(b.v, k);
    var sp = len(b.v); if (sp > P.BALL_MAX) b.v = mul(b.v, P.BALL_MAX / sp);
    b.p = add(b.p, b.v, dt);
    var s = surf(b.p);
    if (s.d < R) {
      b.p = add(b.p, s.n, R - s.d);
      var vn = dot(b.v, s.n);
      if (vn < 0) {
        var bounce = vn < -1.2 ? b.e || P.BALL_BOUNCE : 0;
        b.v = add(b.v, s.n, -vn * (1 + bounce));
        if (ev && vn < -3) ev.push({ t: 'bounce', p: add(b.p, s.n, -R), n: s.n, s: -vn });
      }
      var tan = add(b.v, s.n, -dot(b.v, s.n));
      b.v = add(b.v, tan, -P.BALL_ROLL * dt);
      if (b.w) { var tw = mul(cross(s.n, tan), 1 / R); b.w = add(mul(b.w, .86), tw, .14); }
    }
    if (b.f) spin(b, b.w, dt);
  }

  function makeCar(team, human, slot) {
    return { team: team, human: human, slot: slot, p: [0, 0, 0], v: [0, 0, 0], f: [0, 0, 1], u: [0, 1, 0], w: [0, 0, 0], boost: 0,
      inp: { th: 0, st: 0, pit: 0, jump: false, boost: false }, pj: false, on: true, n: [0, 1, 0], airT: 0, holdT: 0, dbl: false, flip: 0, flipAxis: null,
      lock: 0, pitHeld: 0, hitCd: 0, steer: 0, roll: 0, burning: false, fast: false, goals: 0, saves: 0, touches: 0 };
  }

  // opt: { humans:[チーム番号…], cpus:[チーム番号…], time:秒, level:0-2 }
  function create(opt) {
    var s = { opt: opt, cars: [], ball: null, score: [0, 0], time: opt.time || 120, phase: 'count', t: 0, over: false, sudden: false, ev: [], pads: PADS.map(function (p) { return { x: p.x, z: p.z, big: p.big, cd: 0 }; }), last: null, scorer: null, clock: 0 };
    var n = [0, 0];
    opt.humans.forEach(function (t) { s.cars.push(makeCar(t, true, n[t]++)); });
    opt.cpus.forEach(function (t) { s.cars.push(makeCar(t, false, n[t]++)); });
    s.teamN = n; kickoff(s);
    return s;
  }
  function kickoff(s) {
    s.phase = 'count'; s.t = P.COUNT_T; s.touchAt = s.clock + P.COUNT_T; s.last = null; s.scorer = null;
    var m = s.mod = MODS[s.modName || 'normal'], br = m.r || P.BR;
    s.ball = { r: br, g: m.ball || 1, e: m.bounce || 0, p: [0, br, 0], v: [0, 0, 0], w: [0, 0, 0], f: [0, 0, -1], u: [0, 1, 0] };
    // 毎回ちがう場所から（左右は点対称なので公平）。正面どうしの単調な突撃にならないように
    var spot = [[14, 22], [-14, 22], [6, 29], [-6, 29]][Math.floor(Math.random() * 4)];
    s.cars.forEach(function (c) {
      var d = c.team ? -1 : 1, x = (c.slot ? -spot[0] : spot[0]) * d, z = c.slot ? spot[1] + 5 : spot[1];
      c.p = [x, P.CAR[1], -d * z]; c.v = [0, 0, 0]; c.w = [0, 0, 0]; c.u = [0, 1, 0]; c.f = norm([-x, 0, d * z]);
      c.boost = P.BOOST_START; c.on = true; c.flip = 0; c.airT = 0; c.dbl = false; c.lock = 0; c.pj = c.inp.jump; c.steer = 0; c.burning = false; c.ai = null;
    });
    s.pads.forEach(function (p) { p.cd = 0; });
    if (m.name) s.ev.push({ t: 'mod', name: m.name, sub: m.sub });
  }
  // 次の変化をえらぶ。一通り出るまで同じものは出ない
  function nextMod(s) {
    if (!s.opt.mods) return;
    if (!s.bag || !s.bag.length) s.bag = Object.keys(MODS).filter(function (k) { return k !== 'normal' && k !== s.modName; });
    s.modName = s.bag.splice(Math.floor(Math.random() * s.bag.length), 1)[0];
  }

  function stepCar(s, c, dt) {
    var i = c.inp, r = right(c), hw = P.CAR[0], hh = P.CAR[1], hl = P.CAR[2];
    var press = i.jump && !c.pj; c.pj = i.jump;
    c.lock = Math.max(0, c.lock - dt); c.hitCd = Math.max(0, c.hitCd - dt);
    c.steer += (i.st - c.steer) * Math.min(1, dt * 14);
    c.boost = s.mod.free ? 100 : Math.min(100, c.boost + P.BOOST_REGEN * dt);
    c.burning = i.boost && c.boost > (c.burning ? 0 : 3);
    if (c.burning) c.boost = Math.max(0, c.boost - P.BOOST_USE * dt);

    var sf = surf(c.p), al = dot(c.u, sf.n), vn = dot(c.v, sf.n), sp = len(c.v);
    var stick = sf.n[1] > .6 || sp > 7;
    var was = c.on;
    c.on = c.lock <= 0 && c.flip <= 0 && al > .6 && sf.d < hh + (was ? .3 : .1) && vn < (was ? 3 : 1) && stick;

    // 走っていたときから押したままの前後キーでは、空中で車を傾けない（いちど離して押し直すと効く）
    if (c.on) c.pitHeld = i.pit; else if (Math.abs(i.pit) < .2 || i.pit * c.pitHeld <= 0) c.pitHeld = 0;
    var pit = c.pitHeld ? 0 : i.pit;

    if (c.on) {
      c.n = sf.n; c.airT = 0; c.dbl = false;
      if (!was && vn < -3) s.ev.push({ t: 'land', c: c, s: -vn });
      // 面にそわせる。速さは落とさない（坂から壁へ気持ちよくのぼれる）
      var tan = add(c.v, sf.n, -vn), tl = len(tan);
      if (tl > 1 && sp > tl) tan = mul(tan, Math.min(sp, tl * 1.02) / tl);
      c.v = tan;
      c.p = add(c.p, sf.n, (hh - sf.d) * (sf.d < hh ? 1 : Math.min(1, dt * 18)));
      var u = norm(add(mul(c.u, 1 - Math.min(1, dt * 20)), sf.n, Math.min(1, dt * 20)));
      c.f = norm(add(c.f, u, -dot(c.f, u))); c.u = u; r = right(c); c.w = [0, 0, 0];
      // 走る
      var g = [0, -P.GRAV * (s.mod.car || 1), 0], gt = add(g, sf.n, -dot(g, sf.n));
      c.v = add(c.v, gt, dt * (sf.n[1] > .9 ? 0 : .8));
      var vf = dot(c.v, c.f), vr = dot(c.v, r), th = c.burning ? 1 : i.th;
      if (Math.abs(th) < .05) vf -= clamp(vf, -P.COAST * dt, P.COAST * dt);
      else if (th * vf < 0) vf += th * P.BRAKE * dt;
      else if (Math.abs(vf) < P.MAX * Math.abs(th)) vf += th * P.ACC * (1 - .6 * Math.abs(vf) / P.MAX) * dt;
      else if (!c.burning) vf -= Math.sign(vf) * 3 * dt;
      if (c.burning && vf < P.MAX_BOOST) vf += P.BOOST_ACC * dt;
      var av = Math.abs(vf), curv = av < 17 ? .30 - .19 * av / 17 : .11 - .03 * (av - 17) / 10;
      var yaw = c.steer * curv * vf;
      c.f = norm(add(c.f, r, yaw * dt)); r = right(c);
      vr -= vr * Math.min(1, (s.mod.grip || P.GRIP) * dt);
      c.v = add(mul(c.f, vf), r, vr); c.slide = Math.abs(vr); c.roll += vf * dt / .34;
    } else {
      c.airT += dt; c.slide = 0;
      c.v[1] -= P.GRAV * (s.mod.car || 1) * dt;
      if (c.holdT > 0) { c.holdT -= dt; if (i.jump) c.v = add(c.v, c.u, P.JUMP_HOLD * dt); else c.holdT = 0; }
      if (c.flip > 0) {
        c.flip -= dt; c.w = c.flip > 0 ? mul(c.flipAxis, 2 * Math.PI / P.FLIP_T) : [0, 0, 0];
        if (c.v[1] < 0) c.v[1] *= 1 - 5 * dt;
      } else {
        var tw = add(mul(r, -pit * P.PITCH), c.u, -c.steer * P.YAW);
        // 手をはなせば、ひっくり返った車はゆっくり起き上がる
        if (Math.abs(c.f[1]) < .9) tw = add(tw, c.f, clamp((c.u[1] < 0 ? (r[1] < 0 ? -1 : 1) : r[1]) * 4, -4, 4));
        if (Math.abs(pit) < .1 && (!c.burning || c.pitHeld)) tw = add(tw, r, -c.f[1] * 2.2);
        c.w = add(mul(c.w, 1 - P.AIR_RESP * dt), tw, P.AIR_RESP * dt);
      }
      if (c.burning) c.v = add(c.v, c.f, P.AIR_BOOST_ACC * dt);
      if (al > .4 && sf.d < 1.7 && sf.n[1] < .6 && sp > 7 && c.lock <= 0 && c.flip <= 0) c.v = add(c.v, sf.n, -26 * dt);   // 壁や天井のそばでは吸いつく
      spin(c, c.w, dt); r = right(c);
      // 体が面に当たったとき
      var e = Math.abs(dot(r, sf.n)) * hw + Math.abs(dot(c.u, sf.n)) * hh + Math.abs(dot(c.f, sf.n)) * hl;
      if (al > .6) e = hh;
      if (sf.d < e && c.lock <= 0) {
        c.p = add(c.p, sf.n, (e - sf.d) * Math.min(1, dt * 30));
        if (vn < 0) { c.v = add(c.v, sf.n, -vn * 1.1); if (vn < -5) s.ev.push({ t: 'land', c: c, s: -vn }); }
        if (c.flip <= 0 && stick) { var k = Math.min(1, dt * 7), side = al < -.9 ? add(sf.n, r, .6) : sf.n, nu = norm(add(c.u, side, k)); c.f = norm(add(c.f, nu, -dot(c.f, nu))); c.u = nu; c.v = mul(c.v, 1 - dt); }
      }
    }
    if (press) {
      if (c.on) { c.v = add(c.v, c.u, P.JUMP); c.on = false; c.lock = .12; c.holdT = P.JUMP_HOLD_T; c.dbl = false; c.airT = 0; s.ev.push({ t: 'jump', c: c }); }
      else if (!c.dbl && c.flip <= 0 && c.airT < P.DOUBLE_T) {
        c.dbl = true; c.holdT = 0;
        if (Math.abs(i.pit) + Math.abs(i.st) > .35) {
          var fh = norm([c.f[0], 0, c.f[2]]), rh = norm([r[0], 0, r[2]]), d = norm(add(mul(fh, i.pit), rh, i.st));
          c.v = add(c.v, d, P.FLIP_SPEED); c.v[1] = Math.max(c.v[1] * .5, -1); c.flip = P.FLIP_T; c.flipAxis = cross([0, 1, 0], d);
          s.ev.push({ t: 'flip', c: c });
        } else { c.v = add(c.v, c.u, P.JUMP); s.ev.push({ t: 'jump', c: c }); }
      }
    }
    sp = len(c.v); var cap = P.MAX_BOOST + 3; if (sp > cap) c.v = mul(c.v, 1 - Math.min(1, 6 * dt) * (1 - cap / sp));
    c.fast = sp > P.MAX_BOOST - 3;
    c.p = add(c.p, c.v, dt);
    // 鼻先とおしりが壁にめりこまないように
    [hl, -hl].forEach(function (q) {
      var m = surf(add(c.p, c.f, q)); if (m.d > .06 || (c.on && dot(m.n, c.u) > .4)) return;
      c.p = add(c.p, m.n, .06 - m.d); var v = dot(c.v, m.n); if (v < 0) c.v = add(c.v, m.n, -v);
    });
    s.pads.forEach(function (p) {
      if (p.cd > 0 || c.p[1] > 2) return;
      var rr = p.big ? 2.6 : 1.9; if ((c.p[0] - p.x) * (c.p[0] - p.x) + (c.p[2] - p.z) * (c.p[2] - p.z) > rr * rr || c.boost >= 99) return;
      c.boost = p.big ? 100 : Math.min(100, c.boost + 22); p.cd = p.big ? 8 : 4; s.ev.push({ t: 'pad', c: c, big: p.big, p: [p.x, .3, p.z] });
    });
  }

  // このまま何もしないと 1.6 秒以内に z の向き side のゴールへ入るか
  function willScore(b, side) {
    var k = { p: b.p.slice(), v: b.v.slice(), r: b.r, g: b.g, e: b.e };
    for (var i = 0; i < 48; i++) { stepBall(k, 1 / 30); if (k.p[2] * side > P.HZ + b.r * .7) return true; }
    return false;
  }
  function hitBall(s, c) {
    var b = s.ball, d = sub(b.p, c.p), R = b.r; if (dot(d, d) > (R + 1.9) * (R + 1.9)) return;
    var r = right(c), lx = dot(d, r), ly = dot(d, c.u), lz = dot(d, c.f);
    var q = add(add(add(c.p, r, clamp(lx, -P.CAR[0], P.CAR[0])), c.u, clamp(ly, -P.CAR[1], P.CAR[1])), c.f, clamp(lz, -P.CAR[2], P.CAR[2]));
    var m = sub(b.p, q), l = len(m); if (l > R) return;
    var n = l > .01 ? mul(m, 1 / l) : norm(d);
    b.p = add(b.p, n, (R - l) * .85); c.p = add(c.p, n, -(R - l) * .15);
    var cv = add(c.v, cross(c.w, sub(q, c.p)), .5), rel = sub(b.v, cv), vn = dot(rel, n);
    var dir0 = c.team ? -1 : 1, danger = c.hitCd <= 0 && vn < -.8 && b.v[2] * dir0 < -7 && willScore(b, -dir0);
    if (vn < 0) { b.v = add(b.v, n, -vn * 1.0); c.v = add(c.v, n, vn * .12); }
    if (c.hitCd <= 0 && vn < -.8) {
      var dir = [d[0], d[1] * .42, d[2]], rs = Math.min(len(rel), 46);
      dir = norm(add(dir, c.f, -.3 * dot(dir, c.f)));
      b.v = add(b.v, dir, rs * P.HIT_EXTRA); c.hitCd = .12; c.touches++; s.touchAt = s.clock;
      s.last = c; if (c.team === 0) s.lastY = c; else s.lastP = c;
      s.ev.push({ t: 'hit', p: q, n: n, s: rs, c: c });
      if (danger && !willScore(b, -dir0)) { c.saves++; s.ev.push({ t: 'save', c: c, p: b.p.slice() }); }
    }
  }
  function bump(s, a, b) {
    if (len(sub(a.p, b.p)) > 4) return;
    [.6, -.6].forEach(function (i) {
      [.6, -.6].forEach(function (j) {
        var d = sub(add(b.p, b.f, j), add(a.p, a.f, i)), l = len(d), R = 1.55; if (l > R || l < .001) return;
        var n = mul(d, 1 / l), k = (R - l) / 2; a.p = add(a.p, n, -k); b.p = add(b.p, n, k);
        var va = dot(a.v, n), vb = -dot(b.v, n), rel = va + vb; if (rel <= 0) return;
        var imp = rel * .62; a.v = add(a.v, n, -imp); b.v = add(b.v, n, imp);
        if (rel > 8) {                         // 勢いよくぶつかると、遅いほうがふっとぶ
          var hit = va > vb ? b : a; hit.v = add(hit.v, n, (va > vb ? 1 : -1) * rel * .35); hit.v[1] += Math.min(6, rel * .28); hit.lock = .15; hit.on = false;
          s.ev.push({ t: 'bump', p: add(a.p, d, .5), s: rel });
        }
      });
    });
  }

  function step(s) {
    var dt = DT, i, j; s.clock += dt;
    if (s.over) return;
    if (s.phase === 'count') {
      var a = Math.ceil(s.t); s.t -= dt;
      if (Math.ceil(s.t) !== a || s.t + dt >= P.COUNT_T) s.ev.push({ t: s.t <= 0 ? 'go' : 'count', n: Math.ceil(s.t) });
      if (s.t <= 0) s.phase = 'play';
      s.cars.forEach(function (c) { c.pj = c.inp.jump; });
      return;
    }
    s.pads.forEach(function (p) { p.cd = Math.max(0, p.cd - dt); });
    for (i = 0; i < s.cars.length; i++) stepCar(s, s.cars[i], dt);
    for (i = 0; i < s.cars.length; i++) for (j = i + 1; j < s.cars.length; j++) bump(s, s.cars[i], s.cars[j]);
    if (s.phase === 'goal') { s.t -= dt; return; }          // このあとの進め方は main が決める
    s.odd = !s.odd;                                        // 同時に当たったとき、片方だけが得をしないように順番を入れかえる
    for (i = 0; i < s.cars.length; i++) hitBall(s, s.cars[s.odd ? i : s.cars.length - 1 - i]);
    stepBall(s.ball, dt, s.ev);
    if (!s.sudden) { var o = s.time; s.time = Math.max(0, s.time - dt); if (s.time < 10 && Math.ceil(o) !== Math.ceil(s.time)) s.ev.push({ t: 'tick', n: Math.ceil(s.time) }); }
    if (Math.abs(s.ball.p[2]) > P.HZ + s.ball.r * .7) { goal(s, s.ball.p[2] > 0 ? 0 : 1); return; }
    if (s.time <= 0 && !s.sudden && s.ball.p[1] < s.ball.r + .15) {
      if (s.score[0] === s.score[1]) { s.sudden = true; kickoff(s); s.ev.push({ t: 'sudden' }); }
      else { s.over = true; s.ev.push({ t: 'over' }); }
    }
  }
  function goal(s, team) {
    s.score[team]++; s.phase = 'goal'; s.t = P.GOAL_T; s.scoredBy = team;
    var c = team === 0 ? s.lastY : s.lastP; s.scorer = s.last && s.last.team === team ? s.last : (c || null);
    s.own = !!(s.last && s.last.team !== team); if (s.scorer && !s.own) s.scorer.goals++;
    s.shot = len(s.ball.v) * 3.6;
    var p = s.ball.p;
    s.cars.forEach(function (k) {
      var d = sub(k.p, p), l = len(d); if (l > 22) return;
      k.v = add(k.v, norm([d[0], Math.abs(d[1]) + 4, d[2]]), 20 * (1 - l / 26)); k.lock = .3; k.on = false; k.dbl = true;
    });
    s.ev.push({ t: 'goal', team: team, p: p.slice() });
  }
  // ゴールのあと。次のキックオフか、試合終了
  function afterGoal(s) {
    if (s.sudden || s.time <= 0) { s.over = true; s.ev.push({ t: 'over' }); } else { nextMod(s); kickoff(s); }
  }

  HS.V = { add: add, sub: sub, mul: mul, dot: dot, cross: cross, len: len, norm: norm, clamp: clamp };
  HS.Sim = { P: P, MODS: MODS, DT: DT, PADS: PADS, create: create, step: step, stepBall: stepBall, surf: surf, right: right, kickoff: kickoff, afterGoal: afterGoal };
})();
