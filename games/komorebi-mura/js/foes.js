/* こもれび村：夜に出る「かげのいきもの」と、戦いのきまり。村や住民には手を出さない。明るい所と家の中には入れない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, V = U.V, M = U.M, D = KM.D, OB = D.OBJS, W = KM.World, L = KM.Life, Fx = KM.Fx, A = KM.Audio;
  var NIGHT = 20.5, DAWN = 4.8, LIT = 8, FAR = 34;
  // lit: この明るさ以上には入れない
  var KIND = {
    kage: { name: 'かげまる', hp: 7, atk: 2, sp: 2.3, s: .85, lit: LIT, col: [.36, .27, .50] }, bat: { name: 'かげこうもり', hp: 4, atk: 1, sp: 3.4, s: .9, lit: 10, fly: 1.15, col: [.30, .24, .46] },
    iwa: { name: 'いわかげ', hp: 20, atk: 4, sp: 1.35, s: 1.15, lit: LIT, col: [.42, .42, .50] }, hoshi: { name: 'ほしかげ', hp: 8, atk: 1, sp: 3.5, s: .7, lit: 12, col: [1, .80, .30], shy: true },
    boss: { name: 'おおかげ', hp: 70, atk: 4, sp: 1.75, s: 2.1, lit: 99, col: [.30, .18, .42], boss: true }
  };
  var list = [], shots = [], wards = [], towers = [], nid = 1, tSpawn = 6, left = 0, nightOf = -1, tScan = 0, kills = 0, t = 0, tCry = 4, me = null;
  function S() { return L.S; } function isNight() { var h = L.hour(); return h >= NIGHT || h < DAWN; }
  function nightNo() { return Math.floor((S().time / D.DAY) - .5); }          // 昼の12時で区切った「夜の番号」
  function full() { return ((nightNo() % D.SEASON_DAYS) + D.SEASON_DAYS) % D.SEASON_DAYS === 1; }  // 満月の夜（季節の2日目）
  function reset() { list = []; shots = []; nightOf = -1; left = 0; tSpawn = 6; kills = 0; tScan = 0; }

  // ---------- 出てくる・いなくなる ----------
  function make(k, p) { var d = KIND[k], lv = S().level, hp = Math.round(d.hp * (d.boss ? 1 + lv * .16 : 1 + Math.max(0, lv - 2) * .09)); if (S().nights < 1 && !d.boss) hp = Math.min(hp, 3); var f = { id: nid++, k: k, d: d, p: p.slice(), gy: p[1], yaw: Math.random() * 6.28, hp: hp, max: hp, st: 'walk', t: 0, cd: 1, kb: [0, 0], flash: 0, born: .6, off: 0, offT: 0, sd: Math.random() * 9, air: 0, lt: [.3, 0], seen: 0 }; list.push(f); Fx.puff(p, 12, [.35, .25, .5]); return f; }
  function spot(r0, r1) {
    for (var i = 0; i < 14; i++) { var a = Math.random() * 6.283, r = r0 + Math.random() * (r1 - r0), x = Math.floor(me.p[0] + Math.sin(a) * r), z = Math.floor(me.p[2] + Math.cos(a) * r); if (x < 4 || z < 4 || x > W.W - 5 || z > W.W - 5) continue; var y = W.ground(x, z); if (y < W.SEA || Math.abs(y - me.p[1]) > 9 || !W.stand(x, y, z) || !D.BLOCKS[W.get(x, y - 1, z)].nat && !D.BLOCKS[W.get(x, y - 1, z)].path || W.lightAt(x, y, z)[1] >= 4 || W.roomAt(x, y, z) || warded(x, z) || S().proj.guard && Math.hypot(x - W.START[0], z - W.START[1]) < 46) continue; return [x + .5, y, z + .5]; } return null;
  }
  function warded(x, z) { return wards.some(function (o) { return Math.hypot(o.x - x, o.z - z) < OB[o.type].ward; }); }
  function spawn() {
    var lv = S().level, cap = S().nights < 1 ? 1 : 2 + Math.min(4, lv >> 1); if (left <= 0 || list.length >= cap) return; var p = spot(13, 23); if (!p) return; left--;
    if (full() && S().nights > 0 && lv >= 3 && S().bossDay !== nightNo() && Math.random() < .6) { S().bossDay = nightNo(); make('boss', p); L.emit('boss', {}); return; }
    var r = Math.random(), k = S().nights < 1 ? 'kage' : r < .06 ? 'hoshi' : r < .34 && lv >= 2 ? 'bat' : r < .55 && lv >= 4 ? 'iwa' : 'kage'; make(k, p);
  }
  function dawn() { list.forEach(function (f) { Fx.puff(V.add(f.p, [0, .4, 0]), 16, [.55, .45, .75]); }); list = []; shots = []; }
  // 夜が明けたあと（ねた時も）に1回だけ呼ばれる
  function closeNight() { if (nightOf < 0) return; nightOf = -1; S().nights++; dawn(); if (kills) { var h = Math.min(12, kills); L.hearts(h); L.emit('toast', { icon: '🌅', text: '夜をのりこえた！「かげ」を' + kills + 'ひき おいはらって ♥' + h }); } kills = 0; }

  // ---------- 動き ----------
  function bad(f, x, y, z) { if (W.solidAt(x, y, z)) return true; var o = W.objAt(x, y, z); return !!o && !!(OB[o.type].door || OB[o.type].wall); }
  function open(f, x, y, z) { return !bad(f, x, y, z) && !bad(f, x, y + 1, z) && !(f.d.boss && bad(f, x, y + 2, z)); }
  function go(f, dx, dz, forced) {                         // 1つの向きに少し進む。段差は1つまで
    var r = .28 * Math.min(1.5, f.d.s), nx = f.p[0] + dx, nz = f.p[2] + dz, y = f.gy, ex = Math.floor(nx + Math.sign(dx) * r), ez = Math.floor(nz + Math.sign(dz) * r), ny = y, n = 0; if (!dx) ex = Math.floor(nx); if (!dz) ez = Math.floor(nz); if (ex < 2 || ez < 2 || ex > W.W - 3 || ez > W.W - 3) return false;
    if (!open(f, ex, ny, ez)) { if (open(f, ex, ny + 1, ez)) ny++; else return false; } var cx = Math.floor(nx), cz = Math.floor(nz); if (ex === cx && ez === cz || ny === y) { var gy = ny; while (!W.solidAt(cx, gy - 1, cz) && n++ < 5) gy--; if (n > 3 && !forced || W.waterAt(cx, gy, cz) || W.waterAt(cx, gy - 1, cz)) return false; ny = ex === cx && ez === cz ? gy : Math.max(gy, ny === y ? gy : ny); }
    if (!forced) { var l = W.lightAt(cx, ny, cz)[1], now = W.lightAt(f.p[0], f.gy, f.p[2])[1]; if (l >= f.d.lit && l >= now) return false; if (!f.d.boss && warded(cx, cz) && !warded(f.p[0], f.p[2])) return false; }
    f.p[0] = nx; f.p[2] = nz; f.gy = ny; return true;
  }
  function step(dt, player) {
    me = player; t += dt; var night = isNight() && !L.fest(); tScan -= dt; if (tScan <= 0) { tScan = 1.5; wards = []; towers = []; W.objs.forEach(function (o) { var d = OB[o.type]; if (d.ward) wards.push(o); if (d.tower) { o.cd = o.cd || 0; towers.push(o); } }); }
    if (night && nightOf < 0) { nightOf = nightNo(); left = S().nights < 1 ? 2 : 6 + S().level * 2; tSpawn = 3; kills = 0; L.emit('night', { full: full() && S().nights > 0 && S().level >= 3, first: S().nights < 1 }); } else if (!night && nightOf >= 0 && L.hour() >= DAWN && L.hour() < NIGHT) closeNight();
    if (night) { tSpawn -= dt; if (tSpawn <= 0) { tSpawn = 3.5 + Math.random() * 4; spawn(); } }
    var room = W.roomAt(me.p[0], me.p[1], me.p[2]); for (var i = list.length - 1; i >= 0; i--) { var f = list[i]; if (f.hp > 0) one(f, dt, room); if (f.hp <= 0 || f.gone) list.splice(i, 1); }
    if (list.length && (tCry -= dt) < 0) { tCry = 4 + Math.random() * 6; var q = U.pick(list); if (dist(q) < 15) A.play('foe', q.d.boss ? -9 : q.k === 'bat' ? 8 : 0); }
    stepShots(dt); towers.forEach(function (o) { o.cd -= dt; if (o.cd > 0 || !list.length) return; var c = W.center(o), b = null, bd = 13; list.forEach(function (f) { var d = Math.hypot(f.p[0] - c[0], f.p[2] - c[2]); if (d < bd) { bd = d; b = f; } }); if (b) { o.cd = 1.5; shoot([c[0], o.y + 2.95, c[2]], V.add(b.p, [0, .5 * b.d.s, 0]), 15, 3, 'orb'); } });
  }
  function dist(f) { return Math.hypot(f.p[0] - me.p[0], f.p[2] - me.p[2]); }
  function one(f, dt, room) {
    var d = f.d, dx = me.p[0] - f.p[0], dz = me.p[2] - f.p[2], l = Math.hypot(dx, dz) || 1, dy = Math.abs(me.p[1] - f.gy), want = null, sp = d.sp; f.t += dt; f.cd -= dt; f.flash = Math.max(0, f.flash - dt); if (f.born > 0) f.born -= dt; if (l > FAR + 14) { f.gone = 1; left++; return; }
    if (Math.abs(f.kb[0]) + Math.abs(f.kb[1]) > .2) { var k = d.boss ? .25 : d.hp > 10 ? .5 : 1; go(f, f.kb[0] * dt * k, 0, true); go(f, 0, f.kb[1] * dt * k, true); var dm = Math.max(0, 1 - dt * 7); f.kb[0] *= dm; f.kb[1] *= dm; }
    var li = W.lightAt(f.p[0], f.gy, f.p[2])[1]; f.lt = [.9, d.shy ? .8 : Math.max(.12, li / 15)]; if (li >= d.lit && !d.shy) { f.burn = (f.burn || 0) + dt; if (Math.random() < dt * 12) Fx.add(1, [f.p[0], f.p[1] + .5, f.p[2]], [0, 1, 0], .14, [.6, .5, .75], .7, { a: .6, grow: .3 }); if (f.burn > .8) { f.burn = 0; hit(f, 1, null, true); if (f.hp <= 0) return; } }
    var hide = !!room || me.down; f.seen = !hide && l < 18;
    if (f.st === 'wind') { f.yaw += U.angle(f.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6); if (f.t > (d.boss ? .75 : .5)) { f.st = 'lunge'; f.t = 0; f.did = 0; f.dir = [Math.sin(f.yaw), Math.cos(f.yaw)]; } }
    else if (f.st === 'lunge') { var v = (d.boss ? 6.5 : 5.2) * dt; go(f, f.dir[0] * v, 0); go(f, 0, f.dir[1] * v); if (!f.did && l < .55 + d.s * .55 && dy < 1.5) { f.did = 1; KM.Play && KM.Play.hurt(d.atk, f.p); } if (f.t > .3) { f.st = 'walk'; f.t = 0; f.cd = d.boss ? 1.1 : 1.3 + Math.random() * .6; if (d.boss && Math.random() < .35 && list.length < 8) { var q = spot(5, 9); if (q) make('kage', q); } } }
    else {
      if (f.seen && d.shy) { want = l < 9 ? Math.atan2(-dx, -dz) : null; if (f.t > 40) { Fx.puff(f.p, 10, [1, .9, .5]); f.gone = 1; return; } } else if (f.seen) { if (l < 1.15 + d.s * .55 && dy < 1.5 && f.cd <= 0) { f.st = 'wind'; f.t = 0; } else if (l > .8 + d.s * .35) want = Math.atan2(dx, dz); else f.yaw += U.angle(f.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6); if (f.cd > 0 && l < 2.2 && want !== null) { want += Math.PI * .5 * (f.id % 2 ? 1 : -1); sp *= .5; } }
      if (want === null && !f.seen) { f.wd = (f.wd || 0) - dt; if (f.wd <= 0) { f.wd = 2 + Math.random() * 4; f.wa = Math.random() < .3 ? null : Math.random() * 6.283; } want = f.wa === undefined ? null : f.wa; sp *= .45; }
      if (want !== null) {
        if (f.offT > 0) { f.offT -= dt; want += f.off; } var hop = d.fly ? 1 : Math.max(.15, Math.sin((t * 5.2 + f.sd) % Math.PI) * 1.5), st = sp * dt * hop, a = go(f, Math.sin(want) * st, 0), b = go(f, 0, Math.cos(want) * st); f.yaw += U.angle(f.yaw, want) * Math.min(1, dt * 8); if (!a && !b || (!a || !b) && Math.random() < dt * 2) { if (f.offT <= 0) { f.off = (Math.random() < .5 ? 1 : -1) * (.8 + Math.random() * 1.2); f.offT = .5 + Math.random() * .8; } f.wd = 0; }
        f.moving = 1;
      } else f.moving = 0;
    }
    list.forEach(function (g) { if (g === f) return; var x = f.p[0] - g.p[0], z = f.p[2] - g.p[2], q = Math.hypot(x, z) || .01, m = .42 * (f.d.s + g.d.s); if (q < m) { go(f, x / q * dt * 1.6, 0); go(f, 0, z / q * dt * 1.6); } });
    f.p[1] += (f.gy + (d.fly || 0) - f.p[1]) * Math.min(1, dt * 11);
  }

  // ---------- 当てる・たおす ----------
  function hit(f, n, from, quiet) {
    if (f.hp <= 0) return; f.hp -= n; f.flash = .16; f.show = t + 4; if (from) { var dx = f.p[0] - from[0], dz = f.p[2] - from[2], l = Math.hypot(dx, dz) || 1; f.kb = [dx / l * 8.5, dz / l * 8.5]; if (f.st === 'wind' && !f.d.boss) { f.st = 'walk'; f.cd = .5; } } var c = [f.p[0], f.p[1] + .5 * f.d.s, f.p[2]]; if (!quiet) { A.play('hit', f.d.hp > 10 ? -6 : 0); Fx.burst(c, [.55, .42, .85], 9, 2.6, { k: 0, s: .12, g: 5 }); if (KM.UI) KM.UI.pop('' + n, V.add(c, [0, .6, 0]), 'dmg'); } if (f.hp <= 0) die(f, c);
  }
  function die(f, c) {
    Fx.puff(c, 18, [.45, .35, .65]); Fx.spark(c, f.d.boss ? 60 : 14, [.8, .65, 1]); A.play('down'); kills++; S().beat++; var g = function (k, n) { L.gain(k, n, V.add(c, [(Math.random() - .5) * 1.2, .4 + Math.random() * .6, (Math.random() - .5) * 1.2])); }, r = Math.random;
    if (f.k === 'kage') { if (r() < .7) g('shade', 1); if (r() < .6) g('thread', 1 + (r() < .4 ? 1 : 0)); } else if (f.k === 'bat') { g('thread', 2); if (r() < .3) g('shade', 1); } else if (f.k === 'iwa') { g('coal', 3); g('iron', 2); if (r() < .3) g('crystal', 1); } else if (f.k === 'hoshi') { g('star', 1); if (r() < .4) g('gold', 2); }
    else if (f.k === 'boss') { g('star', 2); g('gold', 4); g('crystal', 3); g('shade', 4); S().boss = (S().boss || 0) + 1; L.hearts(25, c); L.emit('bossdown', {}); }
  }
  function slash(p, yaw, range, n) { var c = 0; list.slice().forEach(function (f) { var dx = f.p[0] - p[0], dz = f.p[2] - p[2], l = Math.hypot(dx, dz); if (l < range + f.d.s * .4 && Math.abs(f.gy - p[1]) < 1.8 && (l < .9 || Math.abs(U.angle(yaw, Math.atan2(dx, dz))) < 1.15)) { hit(f, n, p); c++; } }); return c; }
  function near(p, r, yaw) { var b = null, bs = 1e9; list.forEach(function (f) { var dx = f.p[0] - p[0], dz = f.p[2] - p[2], l = Math.hypot(dx, dz); if (l > r || Math.abs(f.gy - p[1]) > 5) return; var s = l + (yaw === undefined ? 0 : Math.abs(U.angle(yaw, Math.atan2(dx, dz))) * 1.2); if (s < bs) { bs = s; b = f; } }); return b; }
  function shoot(from, to, sp, n, k) { var d = V.sub(to, from), l = V.len(d) || 1; var q = { p: from.slice(), v: V.mul(d, sp / l), n: n, k: k, t: 0, had: {} }; shots.push(q); A.play(k === 'arrow' ? 'bow' : 'orb'); return q; }
  function stepShots(dt) {
    for (var i = shots.length - 1; i >= 0; i--) {
      var q = shots[i], gone = false; q.t += dt; if (q.k === 'arrow') q.v[1] -= 3 * dt; q.p = V.add(q.p, V.mul(q.v, dt)); if (q.k !== 'arrow') Fx.add(0, q.p, [0, 0, 0], q.k === 'wave' ? .34 : .24, q.k === 'wave' || q.k === 'light' ? [1, .9, .5] : [.6, .9, 1], .28);
      list.slice().forEach(function (f) { if (gone || q.had[f.id]) return; if (Math.hypot(f.p[0] - q.p[0], f.p[2] - q.p[2]) < .35 + f.d.s * .4 && q.p[1] > f.p[1] - .5 && q.p[1] < f.p[1] + 1.1 * f.d.s + .4) { q.had[f.id] = 1; hit(f, q.n, V.sub(f.p, V.mul(q.v, .1))); if (q.drain) KM.Items.heal(q.drain); if (q.k !== 'wave') gone = true; } }); if (!gone && q.hunt && KM.Beasts.arrow(q.p, q.n, V.mul(q.v, .1))) gone = true; if (!gone && (q.t > (q.k === 'wave' ? .45 : 1.6) || (q.k === 'arrow' || q.k === 'light') && W.SOLID[W.get(q.p[0] | 0, q.p[1] | 0, q.p[2] | 0)])) { gone = true; if (q.k === 'arrow') Fx.puff(q.p, 3); } if (gone) shots.splice(i, 1);
    }
  }
  function scare(p) { list.slice().forEach(function (f) { if (Math.hypot(f.p[0] - p[0], f.p[2] - p[2]) < 16) hit(f, f.d.boss ? 10 : 8, p); }); }

  // ---------- 絵にわたす ----------
  function collect(out) {
    list.forEach(function (f) {
      var d = f.d, s = d.s * (f.born > 0 ? 1 - f.born / .6 * .8 : 1), w = t * 5.2 + f.sd, hop = d.fly ? Math.sin(t * 4 + f.sd) * .12 : f.st === 'walk' && f.moving ? Math.abs(Math.sin(w)) * .30 * Math.min(1, s) : 0, sq = d.fly ? 1 : f.st === 'wind' ? .72 + Math.sin(f.t * 40) * .03 : f.st === 'lunge' ? 1.2 : 1 + (f.moving ? (Math.abs(Math.sin(w)) - .5) * .22 : Math.sin(t * 2.5 + f.sd) * .04), a = f.flash > 0 ? [1.5, 1.35, 1.6] : f.st === 'wind' ? [d.col[0] * 1.5 + .35, d.col[1], d.col[2]] : d.col;
      var m = M.trs([f.p[0], f.p[1] + hop, f.p[2]], f.yaw, f.st === 'lunge' ? .3 : 0, 0, [s * (1.5 - sq * .5), s * sq, s * (1.5 - sq * .5)]); out.push({ key: f.k === 'bat' ? 'kbat' : f.k === 'iwa' ? 'kiwa' : 'kage', m: m, a: a, lt: f.lt });
      if (f.k === 'bat') [0, Math.PI].forEach(function (r, i) { out.push({ key: 'kwing', m: M.mul(m, M.mul(M.trs([i ? -.16 : .16, .04, 0], r), M.trs([0, 0, 0], 0, 0, Math.sin(t * 17 + f.sd) * .7))), a: a, lt: f.lt }); }); if (d.boss) out.push({ key: 'kcrown', m: M.mul(m, M.trs([0, .77, -.02])), a: [1, 1, 1], lt: [1, 1] });
    });
    shots.forEach(function (q) { if (q.k === 'arrow') out.push({ key: 'w_arrow', m: M.trs(q.p, Math.atan2(q.v[0], q.v[2]), -Math.atan2(q.v[1], Math.hypot(q.v[0], q.v[2])), 0, 1.3) }); });
  }
  KM.Foes = { KIND: KIND, step: step, reset: reset, closeNight: closeNight, collect: collect, hit: hit, slash: slash, near: near, shoot: shoot, scare: scare, make: make, isNight: isNight, full: full, get list() { return list; }, get shots() { return shots; }, get time() { return t; } };
})();
