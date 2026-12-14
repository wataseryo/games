/* こもれび村：つぶの演出（葉っぱ・花びら・雪・雨・けむり・ハート・花火）。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, D = KM.D, W = KM.World, OB = D.OBJS, MAX = 1600, buf = new Float32Array(MAX * 8), P = [], n = 0, acc = 0, slow = 0, near = [], rockets = [], t = 0;
  // 種類 0 光 1 やわらかい 2 雨 3 ハート 4 花びら
  function add(k, p, v, size, col, life, o) { if (P.length > MAX - 260) P.shift(); P.push(Object.assign({ k: k, x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], s: size, c: col, a: 1, l: life, m: life, g: 0, d: 0, grow: 0 }, o || {})); }
  function R(a) { return (Math.random() - .5) * 2 * a; }
  function burst(p, col, cnt, sp, o) { for (var i = 0; i < cnt; i++) add(o && o.k !== undefined ? o.k : 4, [p[0] + R(.3), p[1] + R(.3), p[2] + R(.3)], [R(sp), Math.random() * sp * 1.1, R(sp)], (o && o.s || .09) * (.6 + Math.random() * .8), col, .5 + Math.random() * .5, { g: o && o.g !== undefined ? o.g : 9, d: 1.5 }); }
  function puff(p, cnt, col) { for (var i = 0; i < (cnt || 8); i++) add(1, [p[0] + R(.35), p[1] + Math.random() * .3, p[2] + R(.35)], [R(1.1), .5 + Math.random() * .8, R(1.1)], .22, col || [.92, .88, .78], .55 + Math.random() * .3, { d: 3, grow: .5, a: .55 }); }
  function hearts(p, cnt) { for (var i = 0; i < Math.min(cnt, 16); i++) add(3, [p[0] + R(.5), p[1] + Math.random() * .4, p[2] + R(.5)], [R(.7), 1.1 + Math.random() * .9, R(.7)], .15 + Math.random() * .1, [1, .36, .48], 1.3 + Math.random() * .6, { d: 1.2 }); }
  function spark(p, cnt, col) { for (var i = 0; i < cnt; i++) add(0, p, [R(2.2), Math.random() * 2.8, R(2.2)], .11, col || [1, .85, .4], .6 + Math.random() * .5, { d: 2, g: 2 }); }
  function splash(p, cnt) { for (var i = 0; i < cnt; i++) add(1, [p[0] + R(.2), p[1], p[2] + R(.2)], [R(1.3), 1.4 + Math.random() * 1.8, R(1.3)], .08, [.85, .95, 1], .5 + Math.random() * .3, { g: 8, a: .8 }); }
  var HUE = [[1, .45, .45], [1, .8, .35], [.5, .9, 1], [.75, .6, 1], [.55, 1, .6], [1, .6, .85]];
  function firework(p) { rockets.push({ x: p[0] + R(11), y: Math.max(W.SEA, p[1] - 12), z: p[2] + R(6), top: p[1] + R(2.5), c: U.pick(HUE), c2: U.pick(HUE) }); if (KM.Audio) KM.Audio.play('launch'); }
  function step(dt, s) {                                   // s: { focus, dist, season, rain, night, fest, fp }
    t += dt; slow -= dt; var f = s.focus, i;
    if (slow <= 0) { slow = .5; near = []; W.objs.forEach(function (o) { var d = OB[o.type]; if ((d.light || o.type === 'fountain' || d.tree) && Math.hypot(o.x - f[0], o.z - f[2]) < 38) near.push(o); }); }
    acc += dt; while (acc > .03) {
      acc -= .03; var rg = Math.min(26, 10 + s.dist * .6);
      near.forEach(function (o) { var d = OB[o.type], c; if (d.fire && Math.random() < .10) { c = W.center(o); var tall = d.h > 1 ? 2.2 : .6; if (o.type !== 'stove') add(1, [c[0] + R(.1), o.y + tall, c[2] + R(.1)], [.25, .9, .1], .16, [.55, .53, .52], 2.4, { grow: .28, a: .28 }); if (o.type === 'campfire') add(0, [c[0] + R(.2), o.y + .4, c[2] + R(.2)], [R(.3), 1.2 + Math.random(), R(.3)], .05, [1, .6, .2], .9, { a: .9 }); } if (o.type === 'fountain' && Math.random() < .8) { c = W.center(o); var a = Math.random() * 6.28; add(1, [c[0], o.y + 1.5, c[2]], [Math.cos(a) * 1.1, 2.1, Math.sin(a) * 1.1], .055, [.82, .94, 1], .75, { g: 8, a: .7 }); } if (d.tree && s.season === 0 && o.type === 'sakura' && Math.random() < .07) petal(o, [1, .74, .82]); if (d.tree && s.season === 2 && o.type !== 'pine' && Math.random() < .012) petal(o, U.pick([[.9, .45, .15], [.95, .68, .2], [.8, .3, .15]])); });
      if (s.season === 3) { for (i = 0; i < (s.rain > .3 ? 7 : 1); i++) add(1, [f[0] + R(rg), f[1] + 9, f[2] + R(rg)], [.3 + R(.3), -1.6 - Math.random() * .6, R(.3)], .05 + Math.random() * .035, [.96, .98, 1], 6, { a: .9, snow: 1 }); }
      else if (s.rain > .2) for (i = 0; i < 9 * s.rain; i++) add(2, [f[0] + R(rg), f[1] + 8 + Math.random() * 3, f[2] + R(rg)], [0, -17, 0], .022, [.72, .82, .95], .8, { a: .5, rainy: 1 });
      if (s.season === 1 && s.night > .5 && s.rain < .3 && Math.random() < .35) add(0, [f[0] + R(18), f[1] + .4 + Math.random() * 1.6, f[2] + R(18)], [R(.4), R(.15), R(.4)], .075, [.75, 1, .35], 3.4, { fly: 1 });
      if (s.season < 3 && s.night < .2 && s.rain < .3 && Math.random() < .03) add(4, [f[0] + R(16), f[1] + 1 + Math.random(), f[2] + R(16)], [R(.5), .1, R(.5)], .085, U.pick([[1, 1, .95], [1, .9, .45], [.65, .8, 1]]), 5, { bfly: Math.random() * 9 });
    }
    for (i = P.length - 1; i >= 0; i--) {
      var q = P[i]; q.l -= dt; if (q.l <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; } var k = Math.max(0, 1 - q.d * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * (q.g ? 1 : k) - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.s += q.grow * dt; if (q.leaf) { q.x += Math.sin(t * 2 + q.leaf) * dt * .6; q.z += Math.cos(t * 1.6 + q.leaf) * dt * .5; } if (q.bfly) { q.vx += R(3) * dt; q.vz += R(3) * dt; q.y += Math.sin(t * 5 + q.bfly) * dt * .7; }
      if ((q.rainy || q.snow || q.leaf) && q.y < 40 && W.get(q.x | 0, q.y | 0, q.z | 0)) { if (q.rainy && Math.random() < .3) add(1, [q.x, q.y + .3, q.z], [R(.5), 1.2, R(.5)], .03, [.8, .9, 1], .22, { g: 6, a: .6 }); q.l = q.leaf ? Math.min(q.l, .4) : 0; q.vy = 0; q.vx = q.vz = 0; q.leaf = 0; }
    }
    for (i = rockets.length - 1; i >= 0; i--) { var r = rockets[i]; if (r.fall) { var dx = [r.fall[0] - r.x, r.fall[1] - r.y, r.fall[2] - r.z], dl = Math.hypot(dx[0], dx[1], dx[2]), mv = Math.min(1, dt * 22 / Math.max(.01, dl)); r.x += dx[0] * mv; r.y += dx[1] * mv; r.z += dx[2] * mv; for (j = 0; j < 3; j++) add(0, [r.x + R(.2), r.y + R(.2), r.z + R(.2)], [R(.5), R(.5), R(.5)], .34, j ? [.6, .85, 1] : r.c, .9); if (dl < .6) { rockets.splice(i, 1); spark(r.fall, 60, [1, .9, .5]); if (KM.Audio) KM.Audio.play('star'); } continue; } r.y += dt * 19; add(0, [r.x, r.y, r.z], [R(.3), -1, R(.3)], .16, [1, .85, .55], .5); if (r.y > r.top) { rockets.splice(i, 1); if (KM.Audio) KM.Audio.play('fire'); for (var j = 0; j < 130; j++) { var z = Math.random() * 2 - 1, a = Math.random() * 6.283, h = Math.sqrt(1 - z * z), sp = j < 45 ? 3.6 : 7.2; add(0, [r.x, r.y, r.z], [h * Math.cos(a) * sp, z * sp, h * Math.sin(a) * sp], .30, j < 45 ? r.c2 : r.c, 1.3 + Math.random() * .7, { d: 1.1, g: 1.6 }); } } }
  }
  function streak(p) { rockets.push({ x: p[0] - 26, y: p[1] + 30, z: p[2] - 6, fall: p.slice(), c: [1, .95, .6] }); }          // 流れ星
  function petal(o, c) { var b = W.center(o); add(4, [b[0] + R(1), o.y + 1.6 + Math.random(), b[2] + R(1)], [.5 + R(.3), -.55, .2 + R(.3)], .07, c, 6, { leaf: Math.random() * 9 + .1 }); }
  // GPU に渡す形にする。夜のあかりのにじみも足す
  function pack(s, eye) {
    n = 0; function put(x, y, z, k, size, c, a) { if (n >= MAX) return; var i = n++ * 8; buf[i] = x; buf[i + 1] = y; buf[i + 2] = z; buf[i + 3] = k * 10 + Math.min(9.9, size); buf[i + 4] = c[0]; buf[i + 5] = c[1]; buf[i + 6] = c[2]; buf[i + 7] = a; }
    if (s.night > .05) near.forEach(function (o) { var d = OB[o.type]; if (!d.light || o.type === 'stove') return; var c = W.center(o), h = o.type === 'lantern' ? 1.62 : o.type === 'campfire' ? .4 : o.type === 'stonelamp' ? .72 : o.type === 'lamp' ? .62 : o.type === 'torch' ? .8 : o.type === 'guardtower' ? 2.95 : o.type === 'starstatue' ? 1.5 : .5, fl = d.fire ? .85 + Math.sin(t * 9 + o.id) * .12 : 1; put(c[0], o.y + h, c[2], 0, d.fire ? 1.4 : 1.0, d.gc || [1, .66, .30], s.night * (o.type === 'lamp' ? .16 : .30) * fl); });
    var far = P.slice(); far.sort(function (a, b) { return Math.hypot(b.x - eye[0], b.z - eye[2]) - Math.hypot(a.x - eye[0], a.z - eye[2]); });
    var dim = U.lerp(1, .42, s.night); far.forEach(function (q) { var f = Math.min(1, q.l / (q.m * .4)) * Math.min(1, (q.m - q.l) * 8 + .2), c = q.c; if (q.k === 1 || q.k === 2 || q.k === 4) c = [c[0] * dim, c[1] * dim, c[2] * dim]; if (q.fly) f *= .5 + .5 * Math.sin(t * 3 + q.x * 7); put(q.x, q.y, q.z, q.k, q.s * (q.bfly ? .55 + .45 * Math.abs(Math.sin(t * 13 + q.bfly)) : 1), c, q.a * f); }); return n;
  }
  KM.Fx = { add: add, burst: burst, puff: puff, hearts: hearts, spark: spark, splash: splash, streak: streak, firework: firework, step: step, pack: pack, buf: buf };
})();
