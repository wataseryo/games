/* こもれび村：野山の動物。狩る・食べ物でなつかせる・飼う・乗る。（村の住民とは別の生き物） */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, V = U.V, M = U.M, D = KM.D, OB = D.OBJS, B = D.BID, W = KM.World, L = KM.Life, Fx = KM.Fx, A = KM.Audio;
  var WILD = 20, KEEP = 24, LOST = 84, PER = { hen: 4, cow: 3, horse: 3, deer: 4, boar: 3, alpaca: 3, camel: 5, pen: 7 };
  // love: なつくまでの回数  prod: 1日1回もらえる物  ride: 乗れる速さ  lx,lz: 足の位置  hip: 足のつけ根  sy: くらの高さ
  var KIND = {
    hen: { name: 'にわとり', hp: 3, sp: 1.6, food: 'wheat', love: 2, prod: ['egg', 2], drop: { meat: 1 }, lx: .07, lz: 0, hip: .17, sy: 0, r: .22, cry: ['cluck', 0], top: .8, two: true },
    cow: { name: '牛', hp: 12, sp: 1.2, food: 'wheat', love: 3, prod: ['milk', 1], drop: { meat: 4, leather: 2 }, lx: .2, lz: .36, hip: .56, sy: 1.05, r: .42, cry: ['moo', 0], top: 1.45 },
    horse: { name: '馬', hp: 12, sp: 2.4, food: 'apple', love: 4, ride: 2.1, drop: { meat: 2, leather: 2 }, lx: .15, lz: .36, hip: .82, sy: 1.20, r: .42, cry: ['neigh', 0], top: 1.95 },
    deer: { name: 'しか', hp: 8, sp: 2.6, food: 'apple', love: 3, ride: 1.85, drop: { meat: 3, leather: 1 }, lx: .12, lz: .28, hip: .67, sy: .98, r: .36, cry: ['neigh', 8], top: 2.0 },
    boar: { name: 'いのしし', hp: 10, sp: 1.7, food: 'mushroom', love: 3, ride: 1.7, prod: ['mushroom', 3], drop: { meat: 3, leather: 1 }, lx: .15, lz: .26, hip: .36, sy: .70, r: .36, atk: 2, cry: ['moo', 9], top: 1.0 },
    alpaca: { name: 'アルパカ', hp: 8, sp: 1.5, food: 'carrot', love: 3, ride: 1.5, prod: ['wool', 2], drop: { meat: 2, leather: 1 }, lx: .16, lz: .26, hip: .58, sy: 1.04, r: .38, cry: ['moo', 17], top: 1.85 },
    camel: { name: 'らくだ', hp: 14, sp: 1.8, food: 'prickly', love: 3, ride: 2.3, drop: { meat: 3, leather: 2 }, lx: .16, lz: .36, hip: .90, sy: 1.70, r: .42, cry: ['moo', 6], top: 2.15, bio: 'desert' },
    pen: { name: 'ペンギン', hp: 5, sp: 1.1, food: 'fish', love: 2, prod: ['fish', 2], drop: { fish: 2 }, lx: .09, lz: .02, hip: .08, sy: 0, r: .22, cry: ['cluck', -7], top: 1.0, bio: 'snow', two: true }
  };
  var NAMES = ['ポポ', 'ハナ', 'ソラ', 'モモ', 'リン', 'ユズ', 'カイ', 'ミミ', 'トト', 'ココ', 'フウ', 'スズ', 'アオ', 'ナナ', 'ルル', 'ゴマ', 'チチ', 'マロ', 'ヒナ', 'ムギ'];
  var t = 0, tSpawn = 2, tCry = 6, me = null;
  function S() { return L.S; } function all() { return S().beasts; }
  function kind(b) { return KIND[b.k]; }

  // ---------- 出てくる ----------
  function place(r0, r1, c) {
    for (var i = 0; i < 30; i++) { var a = Math.random() * 6.283, r = r0 + Math.random() * (r1 - r0), x = Math.floor(c[0] + Math.sin(a) * r), z = Math.floor(c[2] + Math.cos(a) * r); if (x < 5 || z < 5 || x > W.W - 6 || z > W.W - 6) continue; var y = W.ground(x, z); var g = W.get(x, y - 1, z), bi = W.biome(x, z); if (g !== (bi === 'snow' ? B.snow : B.grass) && !(bi === 'desert' && g === B.sand && y > W.SEA) || !W.stand(x, y, z) || W.roomAt(x, y, z)) continue; var near = false; for (var q = -3; q <= 3 && !near; q++) for (var w = -3; w <= 3; w++) { var o = W.objAt(x + q, y, z + w); if (o && o.mine) { near = true; break; } } if (!near) return [x + .5, y, z + .5]; } return null;
  }
  function add(k, p) { var b = { id: S().beastId = (S().beastId || 0) + 1, k: k, p: p.slice(), gy: p[1], yaw: Math.random() * 6.28, hp: KIND[k].hp, love: 0, tame: 0, home: p.slice() }; all().push(b); return b; }
  function spawn(r0, r1) {
    var c = {}, n = 0; all().forEach(function (b) { if (!b.tame) { n++; c[b.k] = (c[b.k] || 0) + 1; } }); if (n >= WILD) return; var p = place(r0, r1, me ? me.p : [W.START[0], 14, W.START[1]]); if (!p) return; var bi = W.biome(p[0], p[2]), ks = Object.keys(PER).filter(function (k) { return (c[k] || 0) < PER[k] && (KIND[k].bio || '') === bi; }); if (!ks.length) return; var k = U.pick(ks); { add(k, p); if (k !== 'horse' && n < WILD - 2 && Math.random() < .5 && (c[k] || 0) + 1 < PER[k]) { var q = place(1, 4, p); if (q) add(k, q); } }
  }
  function reset() { me = null; all().forEach(function (b) { b.kb = null; b.show = b.flash = b.flee = b.mad = b.joy = 0; b.gy = Math.round(b.p[1]); }); for (var i = 0; i < 60; i++) spawn(12, 48); }

  // ---------- 動き ----------
  function bad(x, y, z) { return W.solidAt(x, y, z); }
  function go(b, dx, dz) {
    var r = kind(b).r, nx = b.p[0] + dx, nz = b.p[2] + dz, y = b.gy, ex = Math.floor(nx + Math.sign(dx) * r), ez = Math.floor(nz + Math.sign(dz) * r), ny = y, n = 0; if (!dx) ex = Math.floor(nx); if (!dz) ez = Math.floor(nz); if (ex < 3 || ez < 3 || ex > W.W - 4 || ez > W.W - 4) return false;
    if (bad(ex, y, ez) || bad(ex, y + 1, ez)) { var o = W.objAt(ex, y, ez); if (o && OB[o.type].solid || bad(ex, y + 1, ez) || bad(ex, y + 2, ez)) return false; ny++; } var dr = W.objAt(ex, ny, ez); if (dr && OB[dr.type].door && !b.tame) return false;      // さくや家具は こえられない
    var cx = Math.floor(nx), cz = Math.floor(nz); if (ex === cx && ez === cz || ny === y) { var gy = ny; while (!W.solidAt(cx, gy - 1, cz) && n++ < 4) gy--; if (n > 2 || W.waterAt(cx, gy, cz) || W.waterAt(cx, gy - 1, cz)) return false; ny = ex === cx && ez === cz ? gy : ny === y ? gy : ny; } b.p[0] = nx; b.p[2] = nz; b.gy = ny; return true;
  }
  function walk(b, want, sp, dt) { if (b.offT > 0) { b.offT -= dt; want += b.off; } var a = go(b, Math.sin(want) * sp * dt, 0), c = go(b, 0, Math.cos(want) * sp * dt); b.yaw += U.angle(b.yaw, want) * Math.min(1, dt * 7); b.mv = Math.min(1, (b.mv || 0) + dt * 6); b.wk = (b.wk || 0) + dt * (3 + sp * 2.1); if (!a && !c || (!a || !c) && Math.random() < dt * 2) { if (!(b.offT > 0)) { b.off = (Math.random() < .5 ? 1 : -1) * (.8 + Math.random() * 1.3); b.offT = .5 + Math.random() * .8; } return false; } return true; }
  function step(dt, player) {
    me = player; t += dt; tSpawn -= dt; if (tSpawn < 0) { tSpawn = 9; spawn(26, 50); }
    for (var i = all().length - 1; i >= 0; i--) { var b = all()[i], d = kind(b); if (!d || !b.tame && !b.love && dist(b) > LOST) { all().splice(i, 1); continue; } one(b, d, dt); }
    tCry -= dt; if (tCry < 0) { tCry = 7 + Math.random() * 12; var ns = all().filter(function (b) { return dist(b) < 16; }); if (ns.length) { b = U.pick(ns); A.play(kind(b).cry[0], kind(b).cry[1]); } }
  }
  function dist(b) { return Math.hypot(b.p[0] - me.p[0], b.p[2] - me.p[2]); }
  function one(b, d, dt) {
    if (me.ride === b) { b.p = [me.p[0], me.p[1] - (me.rise || 0), me.p[2]]; b.gy = Math.floor(me.p[1] + .05); b.yaw = me.yaw; b.mv = me.move; b.wk = (b.wk || 0) + dt * me.move * 13; return; }
    var l = dist(b), dx = me.p[0] - b.p[0], dz = me.p[2] - b.p[2]; if (b.flash > 0) b.flash -= dt; if (b.joy > 0) b.joy -= dt; if (l > 62 && !b.follow) return; b.mv = Math.max(0, (b.mv || 0) - dt * 4);
    if (b.kb) { go(b, b.kb[0] * dt, 0); go(b, 0, b.kb[1] * dt); b.kb[0] *= Math.max(0, 1 - dt * 7); b.kb[1] *= Math.max(0, 1 - dt * 7); if (Math.abs(b.kb[0]) + Math.abs(b.kb[1]) < .3) b.kb = null; }
    if (!W.stand(Math.floor(b.p[0]), b.gy, Math.floor(b.p[2]))) { b.lost = (b.lost || 0) + dt; if (b.lost > .6) { b.lost = 0; var s = W.snap(b.p[0], b.gy + 1, b.p[2]); if (s) { b.gy = s[1]; } else { var g = W.ground(b.p[0], b.p[2]); b.gy = g; } } } else b.lost = 0;
    if (b.mad > 0) {                                        // いのししは向かってくる
      b.mad -= dt; b.cd = (b.cd || 0) - dt; if (l < 12) { if (l > .9) walk(b, Math.atan2(dx, dz), 3.9, dt); if (l < 1.25 && b.cd <= 0 && Math.abs(me.p[1] - b.gy) < 1.4) { b.cd = 1.5; if (KM.Play) KM.Play.hurt(d.atk, b.p); } }
    } else if (b.flee > 0) { b.flee -= dt; walk(b, Math.atan2(-dx, -dz), d.sp * 1.9 + 1.4, dt); }
    else if (b.follow) { if (l > 26) { var q = W.snap(me.p[0] - Math.sin(me.yaw) * 2, me.p[1], me.p[2] - Math.cos(me.yaw) * 2); if (q) { b.p = [q[0] + .5, q[1], q[2] + .5]; b.gy = q[1]; } } else if (l > 2.6 + d.r) walk(b, Math.atan2(dx, dz), Math.min(8, d.sp + l * .75), dt); else if (l < 3) b.yaw += U.angle(b.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 3); }
    else {
      b.wt = (b.wt || 0) - dt; if (b.wt < 0) { b.wt = 2 + Math.random() * 6; b.wa = Math.random() < .5 ? null : Math.random() * 6.283; var hx = b.home[0] - b.p[0], hz = b.home[2] - b.p[2], hl = Math.hypot(hx, hz); if (hl > (b.tame ? 5 : 15)) b.wa = Math.atan2(hx, hz); } if (b.wa !== null && b.wa !== undefined) walk(b, b.wa, d.sp * .6, dt);
    }
    b.p[1] += (b.gy - b.p[1]) * Math.min(1, dt * 11);
  }

  // ---------- 狩る ----------
  function hit(b, n, from) {
    var d = kind(b); if (b.tame || b.hp <= 0) return; b.hp -= n; b.flash = .16; b.show = t + 4; var dx = b.p[0] - from[0], dz = b.p[2] - from[2], l = Math.hypot(dx, dz) || 1, c = [b.p[0], b.p[1] + d.hip + .2, b.p[2]]; b.kb = [dx / l * 5, dz / l * 5]; if (d.atk) b.mad = 9; else b.flee = 5; b.love = 0; A.play('hit', 3); A.play(d.cry[0], d.cry[1] + 4); Fx.burst(c, [.95, .9, .8], 7, 2); if (KM.UI) KM.UI.pop('' + n, V.add(c, [0, .5, 0]), 'dmg');
    all().forEach(function (o) { if (o !== b && o.k === b.k && !o.tame && !KIND[o.k].atk && Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2]) < 7) o.flee = 4; });
    if (b.hp <= 0) { all().splice(all().indexOf(b), 1); Fx.puff(c, 16); A.play('down'); S().hunt = (S().hunt || 0) + 1; for (var k in d.drop) L.gain(k, d.drop[k], V.add(c, [(Math.random() - .5) * .8, .3, (Math.random() - .5) * .8])); }
  }
  function slash(p, yaw, range, n) { var c = 0; all().slice().forEach(function (b) { if (b.tame) return; var dx = b.p[0] - p[0], dz = b.p[2] - p[2], l = Math.hypot(dx, dz); if (l < range + kind(b).r && Math.abs(b.gy - p[1]) < 1.8 && (l < .8 || Math.abs(U.angle(yaw, Math.atan2(dx, dz))) < 1.1)) { hit(b, n, p); c++; } }); return c; }
  function arrow(p, n, v) { return all().slice().some(function (b) { if (b.tame || Math.hypot(b.p[0] - p[0], b.p[2] - p[2]) > kind(b).r + .25 || p[1] < b.p[1] - .1 || p[1] > b.p[1] + kind(b).top) return false; hit(b, n, V.sub(b.p, v)); return true; }); }
  function near(p, r, yaw, wild) { var o = null, bs = 1e9; all().forEach(function (b) { if (me && me.ride === b || wild && b.tame) return; var dx = b.p[0] - p[0], dz = b.p[2] - p[2], l = Math.hypot(dx, dz) - kind(b).r * .6; if (l > r || Math.abs(b.gy - p[1]) > 3) return; var a = Math.abs(U.angle(yaw || 0, Math.atan2(dx, dz))); if (yaw !== undefined && a > 1.5 && l > .6) return; var s = l + a * .8; if (s < bs) { bs = s; o = b; } }); return o; }

  // ---------- なつく・世話 ----------
  function ready(b) { var d = kind(b); return b.tame && d.prod && S().time >= (b.next || 0); }
  function canRide(b) { return !!(b.tame && kind(b).ride); }
  function feed(b) {                                       // 戻り値 'no' 食べ物がない / 'fed' / 'tame' / 'many' もう飼えない
    var d = kind(b); if (b.flee > 0 || b.mad > 0) return 'run'; if (all().filter(function (q) { return q.tame; }).length >= KEEP) return 'many'; var gold = KM.Items && KM.Items.count('goldcarrot'); if (!gold && (S().inv[d.food] || 0) < 1) return 'no'; if (gold && (d.ride && d.love - b.love > 1 || (S().inv[d.food] || 0) < 1)) { KM.Items.take('goldcarrot', 1); b.love = d.love; } else { S().inv[d.food]--; b.love++; } b.wa = null; b.wt = 4; b.joy = 1.2; var c = [b.p[0], b.p[1] + d.top, b.p[2]]; Fx.hearts(c, 3 + b.love * 2); A.play(d.cry[0], d.cry[1] + 3);
    if (b.love < d.love) return 'fed'; b.tame = 1; b.hp = d.hp; b.home = b.p.slice(); b.next = S().time + D.DAY * .25; var used = all().map(function (q) { return q.name; }), free = NAMES.filter(function (n) { return used.indexOf(n) < 0; }); b.name = U.pick(free.length ? free : NAMES); b.follow = 1; S().tamed = (S().tamed || 0) + 1; L.hearts(4, c); return 'tame';
  }
  function collect1(b) { var d = kind(b); b.next = S().time + D.DAY; b.joy = 1; L.gain(d.prod[0], d.prod[1], [b.p[0], b.p[1] + d.top, b.p[2]]); Fx.hearts([b.p[0], b.p[1] + d.top, b.p[2]], 3); A.play(d.cry[0], d.cry[1]); }
  function toggle(b) { b.follow = b.follow ? 0 : 1; b.home = b.p.slice(); b.wt = 3; b.wa = null; return b.follow; }
  function pet(b) { b.joy = 1; Fx.hearts([b.p[0], b.p[1] + kind(b).top, b.p[2]], 4); A.play(kind(b).cry[0], kind(b).cry[1] + 2); }

  // ---------- 絵にわたす ----------
  function collect(out, saddle) {
    all().forEach(function (b) {
      if (!me || dist(b) > 58) return; var d = kind(b), mv = b.mv || 0, w = b.wk || 0, lt = W.lightAt(b.p[0], b.p[1] + 1, b.p[2]), q = [lt[0] / 15, lt[1] / 15], bob = Math.abs(Math.sin(w)) * .05 * mv + (b.joy > 0 ? Math.abs(Math.sin(t * 9)) * .16 : 0), eat = !mv && !b.follow && Math.sin(t * .35 + b.id * 2) > .55, root = M.trs([b.p[0], b.p[1] + bob, b.p[2]], b.yaw, !d.two && mv ? Math.sin(w) * .03 : eat && b.k === 'hen' ? .5 : 0, b.k === 'pen' && mv ? Math.sin(w) * .13 : 0, 1), a = b.flash > 0 ? [1.7, 1.2, 1.2] : [1, 1, 1];
      out.push({ key: 'a_' + b.k, m: root, a: a, lt: q }); var fl = d.two ? [[1, 0], [-1, 0]] : [[1, 1], [-1, 1], [1, -1], [-1, -1]]; fl.forEach(function (s) { out.push({ key: 'l_' + b.k, m: M.mul(root, M.trs([s[0] * d.lx, d.hip, s[1] * d.lz], 0, Math.sin(w + (s[0] * (s[1] || 1) > 0 ? 0 : Math.PI)) * .6 * mv)), a: a, lt: q }); });
      if (d.ride && b.tame && saddle) out.push({ key: 'a_saddle', m: M.mul(root, M.trs([0, d.sy - .02, -.06], 0, 0, 0, b.k === 'deer' ? .8 : 1)), a: [1, 1, 1], lt: q });
    });
  }
  KM.Beasts = { KIND: KIND, step: step, reset: reset, add: add, hit: hit, slash: slash, arrow: arrow, near: near, feed: feed, ready: ready, canRide: canRide, take: collect1, toggle: toggle, pet: pet, collect: collect, kind: kind, get list() { return all(); }, get time() { return t; } };
})();
