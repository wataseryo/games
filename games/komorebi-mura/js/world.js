/* こもれび村：世界（地形・ブロック・家具・光・部屋・道さがし）。画面には触らない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, D = KM.D, B = D.BID, BL = D.BLOCKS, OB = D.OBJS;
  var W = 192, H = 48, CW = W >> 4, N = W * W * H, SEA = 12, A = W * W;
  var cells, sky, lit, occ, objs, nextId, W_ = {}, dirtyChunks = {}, dirtyLight = null, roomsDirty = true, rooms = [], listeners = [], version = 0;
  var SOLID = new Uint8Array(256), OPAQ = new Uint8Array(256);
  BL.forEach(function (b) { SOLID[b.id] = b.solid ? 1 : 0; OPAQ[b.id] = b.opaque ? 1 : 0; });
  function idx(x, y, z) { return x + z * W + y * A; }
  function inside(x, y, z) { return x >= 0 && z >= 0 && x < W && z < W && y >= 0 && y < H; }
  function get(x, y, z) { return inside(x, y, z) ? cells[idx(x, y, z)] : (y < 0 ? B.bed : 0); }
  function objAt(x, y, z) { return inside(x, y, z) && occ[idx(x, y, z)] ? objs.get(occ[idx(x, y, z)]) : null; }
  function solidAt(x, y, z) { if (!inside(x, y, z)) return y < 0 || (y < H); if (SOLID[cells[idx(x, y, z)]]) return true; var o = occ[idx(x, y, z)]; return !!o && OB[objs.get(o).type].solid; }
  function waterAt(x, y, z) { return get(x, y, z) === B.water; }

  // --- 変わった所の記録 ---
  function touchChunk(x, z) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var a = (x + i) >> 4, b = (z + j) >> 4; if (a >= 0 && b >= 0 && a < W >> 4 && b < W >> 4) dirtyChunks[a + b * CW] = true; } }
  function touchLight(x, z) { if (!dirtyLight) dirtyLight = [x, x, z, z]; else { dirtyLight[0] = Math.min(dirtyLight[0], x); dirtyLight[1] = Math.max(dirtyLight[1], x); dirtyLight[2] = Math.min(dirtyLight[2], z); dirtyLight[3] = Math.max(dirtyLight[3], z); } }
  function set(x, y, z, id) {
    if (!inside(x, y, z)) return; var i = idx(x, y, z); if (cells[i] === id) return; cells[i] = id;
    touchChunk(x, z); touchLight(x, z); roomsDirty = true; version++;
  }
  // 掘った穴に、となりの水が流れこむ
  function flow(x, y, z) {
    if (y >= SEA) return; var q = [[x, y, z]], n = 0;
    function wet(a) { return waterAt(a[0] + 1, a[1], a[2]) || waterAt(a[0] - 1, a[1], a[2]) || waterAt(a[0], a[1], a[2] + 1) || waterAt(a[0], a[1], a[2] - 1) || waterAt(a[0], a[1] + 1, a[2]); }
    while (q.length && n++ < 400) { var a = q.pop(); if (!inside(a[0], a[1], a[2]) || get(a[0], a[1], a[2]) !== 0 || a[1] >= SEA || !wet(a)) continue; set(a[0], a[1], a[2], B.water);[[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].forEach(function (d) { q.push([a[0] + d[0], a[1] + d[1], a[2] + d[2]]); }); }
  }

  // --- 家具 ---
  function dims(type, rot) { var d = OB[type]; return rot % 2 ? [d.d, d.h, d.w] : [d.w, d.h, d.d]; }
  function canPlace(type, x, y, z, rot, ignoreSoft) {
    var d = dims(type, rot), def = OB[type], i, j, k;
    for (i = 0; i < d[0]; i++) for (k = 0; k < d[2]; k++) {
      for (j = 0; j < d[1]; j++) { var c = get(x + i, y + j, z + k); if (!inside(x + i, y + j, z + k) || c !== 0) return false; var o = objAt(x + i, y + j, z + k); if (o && !(ignoreSoft && OB[o.type].nat && !OB[o.type].solid)) return false; }
      var under = get(x + i, y - 1, z + k), uo = objAt(x + i, y - 1, z + k);
      if (def.soil) { if (under !== B.farmland) return false; } else if (!(SOLID[under] && !(BL[under].slope)) && !(uo && (OB[uo.type].solid || OB[uo.type].wall)) && !def.window) return false;
      if ((def.flower || def.grow || def.nat) && !(under === B.grass || under === B.dirt || under === B.sand || under === B.snow || under === B.farmland || (def.nat && !def.tree))) return false;
    }
    return true;
  }
  function add(type, x, y, z, rot, data) {
    var d = dims(type, rot || 0), o = Object.assign({ id: nextId++, type: type, x: x, y: y, z: z, rot: rot || 0 }, data || {});
    for (var i = 0; i < d[0]; i++) for (var j = 0; j < d[1]; j++) for (var k = 0; k < d[2]; k++) { if (!inside(x + i, y + j, z + k)) continue; var old = objAt(x + i, y + j, z + k); if (old) remove(old); occ[idx(x + i, y + j, z + k)] = o.id; }
    objs.set(o.id, o); if (OB[type].light || OB[type].solid && !OB[type].nat) touchLight(x, z); roomsDirty = true; version++; emit('obj', o); return o;
  }
  function remove(o) {
    var d = dims(o.type, o.rot); for (var i = 0; i < d[0]; i++) for (var j = 0; j < d[1]; j++) for (var k = 0; k < d[2]; k++) if (inside(o.x + i, o.y + j, o.z + k) && occ[idx(o.x + i, o.y + j, o.z + k)] === o.id) occ[idx(o.x + i, o.y + j, o.z + k)] = 0;
    objs.delete(o.id); if (OB[o.type].light) touchLight(o.x, o.z); roomsDirty = true; version++; emit('unobj', o);
  }
  function center(o) { var d = dims(o.type, o.rot); return [o.x + d[0] / 2, o.y, o.z + d[2] / 2]; }
  function on(f) { listeners.push(f); } function emit(t, o) { listeners.forEach(function (f) { f(t, o); }); }

  // --- 光（空の光と、あかりの光。0〜15） ---
  function relight(x0, x1, z0, z1) {
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(W - 1, x1); z1 = Math.min(W - 1, z1);
    var qs = [], qb = [], x, y, z, i, c, whole = x0 === 0 && z0 === 0 && x1 === W - 1 && z1 === W - 1;
    var top = new Uint8Array(A);
    for (z = Math.max(0, z0 - 1); z <= Math.min(W - 1, z1 + 1); z++) for (x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) { y = H - 1; while (y > 0 && !OPAQ[cells[idx(x, y, z)]]) y--; top[x + z * W] = y; }
    for (z = z0; z <= z1; z++) for (x = x0; x <= x1; x++) {
      var t = top[x + z * W], m = t; if (x > 0) m = Math.max(m, top[x - 1 + z * W]); if (x < W - 1) m = Math.max(m, top[x + 1 + z * W]); if (z > 0) m = Math.max(m, top[x + (z - 1) * W]); if (z < W - 1) m = Math.max(m, top[x + (z + 1) * W]);
      for (y = H - 1; y >= 0; y--) { i = idx(x, y, z); lit[i] = 0; if (y > t) { sky[i] = 15; if (y <= m + 1) qs.push(i); } else sky[i] = 0; var bl = BL[cells[i]].light; if (bl) { lit[i] = bl; qb.push(i); } }
    }
    if (!whole) for (y = 0; y < H; y++) { for (x = x0; x <= x1; x++) { if (z0 > 0) { c = idx(x, y, z0 - 1); qs.push(c); qb.push(c); } if (z1 < W - 1) { c = idx(x, y, z1 + 1); qs.push(c); qb.push(c); } } for (z = z0; z <= z1; z++) { if (x0 > 0) { c = idx(x0 - 1, y, z); qs.push(c); qb.push(c); } if (x1 < W - 1) { c = idx(x1 + 1, y, z); qs.push(c); qb.push(c); } } }
    objs.forEach(function (o) { var l = OB[o.type].light; if (!l || o.x < x0 || o.x > x1 || o.z < z0 || o.z > z1) return; var h = dims(o.type, o.rot)[1], k = idx(o.x, Math.min(H - 1, o.y + h - 1), o.z); if (lit[k] < l) lit[k] = l; qb.push(k); });
    function spread(q, L) {
      for (var h = 0; h < q.length; h++) {
        var i = q[h], v = L[i]; if (v < 2) continue; var y = (i / A) | 0, r = i - y * A, z = (r / W) | 0, x = r - z * W;
        if (x > x0) push(i - 1); if (x < x1) push(i + 1); if (z > z0) push(i - W); if (z < z1) push(i + W); if (y > 0) push(i - A); if (y < H - 1) push(i + A);
      }
      function push(j) {
        if (L[j] >= v - 1 || OPAQ[cells[j]]) return; var rz = ((j % A) / W) | 0, rx = j % W; if (rx < x0 || rx > x1 || rz < z0 || rz > z1) return; L[j] = v - 1; q.push(j);
      }
    }
    spread(qs, sky); spread(qb, lit);
    for (x = (x0 >> 4); x <= x1 >> 4; x++) for (z = (z0 >> 4); z <= z1 >> 4; z++) dirtyChunks[x + z * CW] = true;
  }
  function flushLight() { if (!dirtyLight) return false; var d = dirtyLight; dirtyLight = null; relight(d[0] - 14, d[1] + 14, d[2] - 14, d[3] + 14); emit('light'); return true; }
  function lightAt(x, y, z) { x |= 0; y |= 0; z |= 0; if (!inside(x, y, z)) return [15, 0]; var i = idx(x, y, z); return [sky[i], lit[i]]; }

  // --- 島をつくる --- もとの島（左下の 128×128）に、東の砂漠と 北の雪の里を つなげる
  var OLD = 128, OZ = W - OLD, START = [62, 88 + OZ], OASIS = [150, 110], BAZAAR = [151, 124], SNOWV = [72, 34], RUINS = [[143, 92], [156, 152], [184, 106], [34, 28], [118, 26]];
  function heightAt(x, z, seed) {
    z -= OZ; var nx = (x - 64) / 64, nz = (z - 64) / 64, r = Math.hypot(nx, nz) * 1.06 + (U.fbm(x / 26, z / 26, seed) - .5) * .42;
    var land = U.smooth(.93, .72, r), h = U.lerp(SEA - 6, SEA + 2.4, land) + (U.fbm(x / 22, z / 22, seed + 5) - .5) * 2.2 * land;
    var m = U.smooth(.02, -.5, nz + (U.fbm(x / 20, z / 20, seed + 9) - .5) * .5) * U.smooth(.86, .5, r); h += m * (4 + 17 * Math.pow(U.fbm(x / 17, z / 17, seed + 21), 1.6)) * 1.15;
    var d = Math.hypot(x - START[0], z - START[1] + OZ + 6); h = U.lerp(SEA + 2.3, h, U.smooth(9, 17, d));                     // 村のはじまりの場所は平らに
    return h;
  }
  function riverX(z) { z -= OZ; return 90 + Math.sin(z * .085) * 7 + Math.sin(z * .21) * 2; }
  function nileX(z) { return 171 + Math.sin(z * .065) * 6 + Math.sin(z * .17) * 1.5; }
  function edge(x, z) { return U.smooth(3, 9, Math.min(x, z, W - 1 - x, W - 1 - z)); }
  // 砂漠：砂丘・赤い岩の台地・オアシス・細長い川
  function desertAt(x, z, seed) {
    var r = Math.hypot((x - 157) / 34, (z - 118) / 60) + (U.fbm(x / 20, z / 20, seed + 70) - .5) * .45, m = U.smooth(1.0, .74, r) * edge(x, z); if (m <= 0) return null;
    var rid = 1 - Math.abs(2 * U.noise(x / 13 + z / 34, z / 10, seed + 71) - 1), oa = Math.min(Math.hypot(x - OASIS[0], z - OASIS[1]), Math.hypot(x - BAZAAR[0], z - BAZAAR[1])), calm = U.smooth(11, 18, oa), rv = Math.abs(x - nileX(z)), h = SEA + 2.4 + rid * rid * 3.1 * calm * U.smooth(6, 12, rv), n = U.fbm(x / 13, z / 13, seed + 72), mesa = (U.smooth(.585, .605, n) * 4 + U.smooth(.65, .67, n) * 4 + U.smooth(.71, .73, n) * 3) * U.smooth(12, 20, oa) * U.smooth(8, 12, rv);
    RUINS.forEach(function (q) { mesa *= U.smooth(6, 11, Math.hypot(x - q[0], z - q[1])); }); h += Math.round(mesa); var wet = false, green = rv < 7 + U.noise(x / 4, z / 4, seed + 73) * 3 && z > 62 && z < 172;
    if (z > 62 && z < 172) { h = U.lerp(h, SEA - 2.6, U.smooth(4.6, 2.0, rv)); if (rv < 3.8) wet = true; } var od = Math.hypot(x - OASIS[0], z - OASIS[1]) + (U.noise(x / 4, z / 4, seed + 74) - .5) * 2.4; h = U.lerp(SEA - 3, h, U.smooth(3.4, 6.4, od)); if (od < 5.6) wet = true; if (od < 10.5) green = true;
    return { h: U.lerp(SEA - 6, h, m), b: 1, wet: wet, green: green, mesa: mesa > 1.5 };
  }
  // 雪の里：松の森と、水晶の山
  function snowAt(x, z, seed) {
    var r = Math.hypot((x - 80) / 74, (z - 31) / 29) + (U.fbm(x / 19, z / 19, seed + 80) - .5) * .42, m = U.smooth(1.0, .74, r) * edge(x, z); if (m <= 0) return null; var v = U.smooth(10, 18, Math.hypot(x - SNOWV[0], z - SNOWV[1]));
    RUINS.forEach(function (q) { v *= U.smooth(5, 10, Math.hypot(x - q[0], z - q[1])); }); var tk = U.clamp(((x - SNOWV[0]) * 58 + (z - SNOWV[1]) * 8) / (58 * 58 + 64), 0, 1); v *= U.smooth(2.5, 9, Math.hypot(x - SNOWV[0] - tk * 58, z - SNOWV[1] - tk * 8 - Math.sin(tk * 9) * 3));      // 東の道から里までは 谷にする
    var h = SEA + 3 + (U.smooth(.40, .75, U.fbm(x / 17, z / 17, seed + 81)) * 17 + (U.fbm(x / 9, z / 9, seed + 82) - .5) * 2.5) * v; return { h: U.lerp(SEA - 6, h, m), b: 2 };
  }
  // 歩いてわたれる細い陸：島の東→砂漠、砂漠→雪の里
  function neckAt(x, z, seed) {
    var w = (U.noise(x / 5, z / 5, seed + 90) - .5) * 2.5, h = null; if (x > 100 && x < 138) { var d = Math.abs(z - (133 + Math.sin(x * .17) * 3)) + w; if (d < 8) h = { h: U.lerp(SEA + 1.7, SEA - 5, U.smooth(3.2, 7.6, d)), b: 1 }; }
    if (z > 26 && z < 82) { d = Math.abs(x - (140 + Math.sin(z * .16) * 4 - Math.max(0, 52 - z) * .9)) + w; if (d < 8 && (!h || d < 4)) h = { h: U.lerp(SEA + 1.8, SEA - 5, U.smooth(3.2, 7.6, d)), b: z < 60 ? 2 : 1 }; } return h;
  }
  // その場所の気候 '' 島 / 'desert' / 'snow'（足もとのブロックではなく、土地として）
  function biome(x, z) { var g = W_.bio ? W_.bio[(x | 0) + (z | 0) * W] : 0; return g === 1 ? 'desert' : g === 2 ? 'snow' : ''; }
  function waterKind(x, z) { if (x > 126 && (Math.abs(x - nileX(z)) < 8 && z > 62 && z < 172 || Math.hypot(x - OASIS[0], z - OASIS[1]) < 10)) return 'oasis'; if (z < 62) return 'snow'; return Math.abs(x - riverX(z)) < 7 && z > 40 + OZ && z < 108 + OZ || Math.hypot(x - 34, z - 70 - OZ) < 12 ? 'river' : 'sea'; }
  function bioMap(seed) { var m = W_.bio = new Uint8Array(A); for (var z = 0; z < W; z++) for (var x = 0; x < W; x++) { var d = desertAt(x, z, seed), n = snowAt(x, z, seed), k = neckAt(x, z, seed), b = 0, h = SEA - 1.5; if (d && d.h > h) { h = d.h; b = 1; } if (n && n.h > h) { h = n.h; b = 2; } if (k && k.h > h && (!b || k.h > h + .5)) b = k.b; if (b && x < OLD && z >= OZ && heightAt(x, z, seed) > h) b = 0; m[x + z * W] = b; } }
  function generate(seed) {
    cells = new Uint8Array(N); sky = new Uint8Array(N); lit = new Uint8Array(N); occ = new Uint32Array(N); objs = new Map(); nextId = 1; rooms = []; version++; bioMap(seed);
    var x, y, z, hs = new Float32Array(A), green = new Uint8Array(A), R = U.rng(seed * 7 + 1);
    for (z = 0; z < W; z++) for (x = 0; x < W; x++) {
      var h = heightAt(x, z, seed), rv = Math.abs(x - riverX(z)), wet = false, zo = z - OZ, b = 0, red = false;
      if (zo > 40 && h > SEA - 2) { var bank = U.smooth(5.5, 2.2, rv); h = U.lerp(h, SEA - 2.6, bank); if (rv < 4.5) wet = true; }
      var pd = Math.hypot(x - 34, (zo - 70) * 1.15) + (U.noise(x / 5, zo / 5, seed + 3) - .5) * 3; if (pd < 9) { h = U.lerp(SEA - 3, h, U.smooth(4.5, 9, pd)); wet = wet || pd < 8; }
      [desertAt(x, z, seed), snowAt(x, z, seed), neckAt(x, z, seed)].forEach(function (q) { if (!q || !(q.h > h || q.b === 1 && q.wet && x > 128)) return; h = q.h; b = q.b; wet = !!q.wet; red = !!q.mesa; green[x + z * W] = q.green ? 1 : 0; });
      h = Math.max(2, Math.round(h)); hs[x + z * W] = h;
      var beach = h <= SEA + 1 && !wet, sandy = h < SEA || beach || b === 1 && !green[x + z * W] && !red, top;
      top = wet && h <= SEA + 1 ? (U.noise(x / 4, z / 4, seed + 8) > .45 ? B.clay : B.sand) : red ? B.redrock : sandy && b !== 2 || h < SEA ? B.sand : b === 2 ? B.snow : h > SEA + 15 ? B.stone : B.grass;
      for (y = 0; y < Math.max(h, SEA); y++) {
        var id; if (y >= h) id = B.water; else if (y === 0) id = B.bed; else if (y === h - 1) id = top; else if (red && y > SEA) id = B.redrock; else if (y > h - 4) id = sandy ? (wet ? B.clay : B.sand) : h > SEA + 12 ? B.stone : B.dirt; else id = U.noise(x / 3 + y, z / 3, seed + 31) > .82 ? B.ore : B.stone;
        cells[idx(x, y, z)] = id;
      }
    }
    // 山の急な所は岩はだ
    for (z = 1; z < W - 1; z++) for (x = 1; x < W - 1; x++) { h = hs[x + z * W]; var tp = cells[idx(x, h - 1, z)]; if (h > SEA + 5 && (tp === B.grass || tp === B.snow) && Math.max(Math.abs(hs[x + 1 + z * W] - hs[x - 1 + z * W]), Math.abs(hs[x + (z + 1) * W] - hs[x + (z - 1) * W])) > 3) cells[idx(x, h - 1, z)] = B.stone; }
    W_.hs = hs;
    for (z = 3; z < W - 3; z++) for (x = 3; x < W - 3; x++) {
      h = hs[x + z * W]; var g = cells[idx(x, h - 1, z)], d = Math.hypot(x - START[0], z - START[1] + 4), k = R(), f = U.fbm(x / 13, z / 13, seed + 40), t = U.hash(x, z, seed + 2), bi = W_.bio[x + z * W], hb = Math.min(Math.hypot(x - BAZAAR[0], z - BAZAAR[1]), Math.hypot(x - SNOWV[0], z - SNOWV[1]));
      if (h < SEA || hb < 8) continue; if (d < 11) { if (g === B.grass && k < .05) add('tallgrass', x, h, z, 0); continue; }
      if (bi === 1) {
        if (g === B.grass) { if (k < .085 && !near(x, z, 1, 'tree')) add('palm', x, h, z, (t * 40 | 0) % 4); else if (k < .18) add('tallgrass', x, h, z, 0); else if (k < .20) add('flowerR', x, h, z, 0); }
        else if (g === B.redrock) { if (k < .035) add('amberrock', x, h, z, (t * 40 | 0) % 4); else if (k < .05) add('rock', x, h, z, 0); }
        else if (g === B.sand && h > SEA) { if (k < .013) add('cactus', x, h, z, (t * 40 | 0) % 4); else if (k < .017) add('rock', x, h, z, 0); else if (k < .024) add('tallgrass', x, h, z, 0); else if (k < .0255) add('amberrock', x, h, z, 0); else if (h <= SEA + 1 && k < .04 && !near(x, z, 2, 'tree')) add('palm', x, h, z, 0); } continue;
      }
      if (bi === 2) {
        if (g === B.snow) { var pd2 = f > .50 ? .10 : f > .43 ? .03 : .008; if (near(x, z, 1, 'tree')) pd2 = 0; if (k < pd2) add('snowpine', x, h, z, (t * 40 | 0) % 4); else if (k < pd2 + .008) add(t < .3 ? 'orerock' : 'rock', x, h, z, 0); else if (k < pd2 + .011 && h > SEA + 5) add('crystalrock', x, h, z, 0); } else if (g === B.stone && k < .06) add(t < .3 ? 'crystalrock' : t < .6 ? 'orerock' : 'coalrock', x, h, z, 0); continue;
      }
      if (g === B.grass) {
        var up = h > SEA + 7, dens = f > .53 ? .15 : f > .46 ? .035 : .010; if (near(x, z, 1, 'tree')) dens = 0;
        if (k < dens) add(up ? (t < .8 ? 'pine' : 'tree') : f > .64 ? 'pine' : t < .42 ? 'tree' : t < .80 ? 'tree2' : t < .88 ? 'sakura' : 'appletree', x, h, z, (t * 40 | 0) % 4);
        else if (k < dens + .010) add(h > SEA + 6 && t < .5 ? 'orerock' : 'rock', x, h, z, (t * 40 | 0) % 4); else if (k < dens + .010 + (f < .5 ? .05 : .03)) add('tallgrass', x, h, z, 0);
        else if (U.fbm(x / 6, z / 6, seed + 60) > .66 && k < .35) add(['flowerR', 'flowerY', 'flowerW'][U.noise(x / 9, z / 9, seed + 61) * 3 | 0] || 'flowerW', x, h, z, 0);
      } else if (g === B.stone && k < .07) add(t < .45 ? 'orerock' : 'rock', x, h, z, (t * 40 | 0) % 4); else if (g === B.sand && h >= SEA && k < .006) add('rock', x, h, z, 0); else if (g === B.sand && h > SEA && k < .011 && z > START[1] && !near(x, z, 2, 'tree')) add('palm', x, h, z, 0);
    }
    function near(x, z, r, flag) { for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) { var h2 = hs[x + i + (z + j) * W], o = objAt(x + i, h2, z + j); if (o && OB[o.type][flag]) return true; } return false; }
    // はじまりのそばには、かならず材料がある
    [[-9, -12, 'tree2'], [-6, -14, 'tree'], [7, -13, 'tree'], [10, -10, 'appletree'], [-12, -6, 'tree'], [12, -5, 'tree2'], [4, -15, 'sakura'], [13, 0, 'rock'], [-13, 0, 'rock'], [-11, 4, 'rock'], [9, 3, 'rock'], [-4, -11, 'tallgrass'], [2, -12, 'tallgrass'], [8, -7, 'tallgrass'], [-8, -3, 'tallgrass'], [6, 1, 'tallgrass'], [-6, 3, 'tallgrass'], [10, -13, 'tree']].forEach(function (a) { var x = START[0] + a[0], z = START[1] + a[1], h = hs[x + z * W]; if (h >= SEA + 1 && !objAt(x, h, z) && SOLID[get(x, h - 1, z)] && get(x, h, z) === 0) add(a[2], x, h, z, 0); });
    // さん橋
    var px = START[0], pz = START[1]; while (pz < W - 12 && get(px, SEA - 1, pz) !== B.water) pz++;
    for (z = pz - 2; z < pz + 11; z++) for (x = px - 1; x <= px + 1; x++) { for (y = SEA; y < SEA + 4; y++) if (get(x, y, z) !== 0 && z < pz) set(x, y, z, 0); var old = objAt(x, SEA + 1, z); if (old) remove(old); if (z >= pz - 1) set(x, SEA, z, B.plank); if (z >= pz && (z - pz) % 4 === 3 && x !== px) for (y = 3; y < SEA; y++) set(x, y, z, B.log); }
    add('lantern', px - 1, SEA + 1, pz + 9, 0); add('lantern', px + 1, SEA + 1, pz + 1, 0);
    W_.pier = [px + .5, SEA + 1, pz + 8.5]; W_.boat = [px + 4.2, SEA - .1, pz + 8];
    places(); dirtyLight = null; relight(0, W - 1, 0, W - 1); roomsDirty = true;
  }
  // 砂漠の市・雪の里・遺跡
  function level(c, r, id) { var y = 0, n = 0, x, z; for (x = -1; x <= 1; x++) for (z = -1; z <= 1; z++) { y += ground(c[0] + x, c[1] + z); n++; } y = U.clamp(Math.round(y / n), SEA + 2, SEA + 8); for (x = -r; x <= r; x++) for (z = -r; z <= r; z++) { if (Math.hypot(x, z) > r + .3) continue; var X = c[0] + x, Z = c[1] + z; for (var j = y; j < H; j++) { var o = objAt(X, j, Z); if (o) remove(o); if (get(X, j, Z)) cells[idx(X, j, Z)] = 0; } for (j = y - 1; j > 1 && (j > y - 4 || !SOLID[get(X, j, Z)]); j--) { o = objAt(X, j, Z); if (o) remove(o); cells[idx(X, j, Z)] = j === y - 1 ? id : id === B.snow ? B.dirt : B.sand; } } return y; }
  function places() {
    var c = BAZAAR, y = level(c, 7, B.sand), i, x, z; for (x = -4; x <= 4; x++) for (z = -1; z <= 2; z++) cells[idx(c[0] + x, y - 1, c[1] + z)] = B.sandbrick;
    add('tent', c[0] - 5, y, c[1] - 4, 0, { lm: 1 }); add('tentB', c[0] - 1, y, c[1] - 4, 0, { lm: 1 }); add('tent', c[0] + 3, y, c[1] - 4, 0, { lm: 1 }); [[-5, 3, 'lantern'], [5, 3, 'lantern'], [-3, 4, 'palm'], [4, 5, 'palm'], [0, 5, 'campfire']].forEach(function (q) { add(q[2], c[0] + q[0], y, c[1] + q[1], 0, { lm: 1 }); }); W_.bazaar = [c[0] + .5, y, c[1] - 1 + .5];
    c = SNOWV; y = level(c, 7, B.snow); add('igloo', c[0] - 5, y, c[1] - 5, 0, { lm: 1 }); add('igloo', c[0] + 2, y, c[1] - 5, 0, { lm: 1 }); [[-5, 2, 'lantern'], [5, 2, 'lantern'], [0, 3, 'campfire'], [-3, 4, 'snowman'], [4, 5, 'snowpine']].forEach(function (q) { add(q[2], c[0] + q[0], y, c[1] + q[1], 0, { lm: 1 }); }); W_.snowv = [c[0] + .5, y, c[1] - .5];
    RUINS.forEach(function (q, n) { var b = n < 3 ? B.sandbrick : B.moss, y = level(q, 4, n < 3 ? B.sand : B.snow); for (var x = -3; x <= 3; x++) for (var z = -3; z <= 3; z++) { cells[idx(q[0] + x, y - 1, q[1] + z)] = b; var cn = Math.abs(x) === 3 && Math.abs(z) === 3, wl = Math.abs(x) === 3 || Math.abs(z) === 3, hh = cn ? 4 : wl && U.hash(x + n * 9, z, 5) > .45 && !(x === 0 && z === 3) ? 1 + (U.hash(x, z, n) * 2 | 0) : 0; for (var j = 0; j < hh; j++) cells[idx(q[0] + x, y + j, q[1] + z)] = b; } add('treasure', q[0], y, q[1], 0); });
  }
  function refillTreasure() { var n = 0; RUINS.forEach(function (q) { var y = ground(q[0], q[1]); if (!objAt(q[0], y, q[1]) && canPlace('treasure', q[0], y, q[1], 0)) { add('treasure', q[0], y, q[1], 0); n++; } }); return n; }
  function ground(x, z) { x |= 0; z |= 0; for (var y = H - 1; y > 0; y--) if (SOLID[get(x, y, z)]) return y + 1; return 1; }

  // --- 視線があたる所（カーソル） --- 戻り値 {x,y,z,n:[向き],obj,t}
  function ray(o, d, max, hide) {
    var x = Math.floor(o[0]), y = Math.floor(o[1]), z = Math.floor(o[2]), sx = d[0] > 0 ? 1 : -1, sy = d[1] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1;
    var tx = d[0] ? Math.abs(1 / d[0]) : 1e9, ty = d[1] ? Math.abs(1 / d[1]) : 1e9, tz = d[2] ? Math.abs(1 / d[2]) : 1e9;
    var mx = (d[0] > 0 ? x + 1 - o[0] : o[0] - x) * tx, my = (d[1] > 0 ? y + 1 - o[1] : o[1] - y) * ty, mz = (d[2] > 0 ? z + 1 - o[2] : o[2] - z) * tz, t = 0, n = [0, 1, 0];
    while (t < max) {
      if (inside(x, y, z) && !(hide && hide(x, y, z))) {
        var i = idx(x, y, z), c = cells[i]; if (c) return { x: x, y: y, z: z, n: n, id: c, t: t };
        if (occ[i]) { var ob = objs.get(occ[i]), def = OB[ob.type]; if (!def.flat || d[1] < 0) { var hit = def.solid || def.wall || def.tree; if (!hit) { var e = [o[0] + d[0] * (t + .35), o[1] + d[1] * (t + .35), o[2] + d[2] * (t + .35)]; hit = Math.hypot(e[0] - x - .5, e[2] - z - .5) < .6 && e[1] - y < .95; } if (hit) return { x: x, y: y, z: z, n: n, obj: ob, t: t }; } }
      }
      if (mx < my && mx < mz) { x += sx; t = mx; mx += tx; n = [-sx, 0, 0]; } else if (my < mz) { y += sy; t = my; my += ty; n = [0, -sy, 0]; } else { z += sz; t = mz; mz += tz; n = [0, 0, -sz]; }
      if (y < 0) break;
    }
    return null;
  }

  // --- 部屋さがし --- ドアの両がわから、かべで囲まれた広さを調べる
  function wallAt(x, y, z) { var c = get(x, y, z); if (SOLID[c] && !BL[c].slope) return true; var o = objAt(x, y, z); return !!o && !!OB[o.type].wall; }
  function findRooms() {
    roomsDirty = false; var seen = new Map(), out = [];
    objs.forEach(function (door) {
      if (!OB[door.type].door) return;
      [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (d) {
        var sx = door.x + d[0], sz = door.z + d[1], y = door.y; if (wallAt(sx, y, sz) || seen.has(idx(sx, y, sz))) return;
        var q = [[sx, sz]], cellsIn = [], mark = new Set([sx + sz * W]), bad = false;
        while (q.length) {
          var a = q.pop(); cellsIn.push(a); if (cellsIn.length > 130 || a[0] < 1 || a[1] < 1 || a[0] > W - 2 || a[1] > W - 2) { bad = true; break; }
          var u = get(a[0], y - 1, a[1]); if (!SOLID[u]) { bad = true; break; }
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (e) { var nx = a[0] + e[0], nz = a[1] + e[1]; if (mark.has(nx + nz * W) || (wallAt(nx, y, nz) && wallAt(nx, y + 1, nz))) return; mark.add(nx + nz * W); q.push([nx, nz]); });
        }
        if (bad || cellsIn.length < 3) return;
        var r = { id: 0, y: y, cells: cellsIn, door: door, items: {}, beds: [], objs: [], roof: 0, light: 0, set: mark }, got = {};
        cellsIn.forEach(function (c) {
          seen.set(idx(c[0], y, c[1]), r); var covered = false; for (var h = y + 2; h < H; h++) if (SOLID[get(c[0], h, c[1])]) { covered = true; break; } if (covered) r.roof++; r.light = Math.max(r.light, lit[idx(c[0], y + 1, c[1])]);
          for (var yy = y; yy < y + 3; yy++) { var o = objAt(c[0], yy, c[1]); if (o && !got[o.id]) { got[o.id] = 1; r.items[o.type] = (r.items[o.type] || 0) + 1; r.objs.push(o); if (OB[o.type].bed) r.beds.push(o); } }
        });
        r.id = Math.min.apply(null, cellsIn.map(function (c) { return c[0] + c[1] * W; })) + y * A; r.roof /= cellsIn.length;
        r.items.bed = r.beds.length; r.items.counter = r.items.counter || 0; r.items.table = (r.items.table || 0) + (r.items.longtable || 0) * 2; r.items.chair = (r.items.chair || 0) + (r.items.sofa || 0) * 2 + (r.items.bench || 0) * 2; r.items.door = r.items.door || 0;
        var kinds = Object.keys(r.items).filter(function (k) { return r.items[k] > 0 && k !== 'table' && k !== 'chair'; }).length;
        r.kind = r.beds.length ? 'home' : r.items.mybed ? 'mine' : null; if (!r.kind) D.ROOMS.some(function (k) { for (var n in k.need) if ((r.items[n] || 0) < k.need[n]) return false; r.kind = k.key; r.def = k; return true; });
        // 住みごこち 0〜100
        r.quality = Math.round(Math.min(100, 12 + (r.roof > .9 ? 18 : r.roof * 8) + Math.min(14, r.light) + Math.min(34, r.objs.length * 4.2) + Math.min(12, kinds * 2) + Math.min(10, cellsIn.length / Math.max(1, r.beds.length) * .9)));
        out.push(r);
      });
    });
    rooms = out; return out;
  }
  function roomAt(x, y, z) { var i = (x | 0) + (z | 0) * W; for (var k = 0; k < rooms.length; k++) if (Math.abs(rooms[k].y - y) < 1.6 && rooms[k].set.has(i)) return rooms[k]; return null; }

  // --- 道さがし（A*） --- マスの中心を歩く。段差は1つまで上れる
  function free(x, y, z) { return inside(x, y, z) && !solidAt(x, y, z) && !solidAt(x, y + 1, z) && !waterAt(x, y, z); }
  function stand(x, y, z) { return free(x, y, z) && solidAt(x, y - 1, z); }
  function snap(x, y, z) { x |= 0; z |= 0; y = Math.round(y); for (var d = 0; d < 5; d++) { if (stand(x, y + d, z)) return [x, y + d, z]; if (stand(x, y - d, z)) return [x, y - d, z]; } return null; }
  function beside(o) {                                   // 家具のとなりの立てるマス
    var d = dims(o.type, o.rot), r = []; for (var i = -1; i <= d[0]; i++) for (var k = -1; k <= d[2]; k++) { var edge = (i < 0 || i === d[0]) !== (k < 0 || k === d[2]); if (edge) for (var j = 0; j > -2; j--) if (stand(o.x + i, o.y + j, o.z + k)) { r.push([o.x + i, o.y + j, o.z + k]); break; } } return r;
  }
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function path(from, to, limit) {
    var s = snap(from[0], from[1], from[2]), g = snap(to[0], to[1], to[2]); if (!s || !g) return null;
    var key = function (a) { return idx(a[0], a[1], a[2]); }, gk = key(g), heap = [], cost = new Map(), came = new Map(), n = 0; limit = limit || 5000;
    function h(a) { var dx = Math.abs(a[0] - g[0]), dz = Math.abs(a[2] - g[2]); return Math.max(dx, dz) + .414 * Math.min(dx, dz) + Math.abs(a[1] - g[1]) * .5; }
    function push(f, a) { heap.push([f, a]); var i = heap.length - 1; while (i) { var p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; var t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } }
    function pop() { var r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; var i = 0; for (; ;) { var c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; var t = heap[c]; heap[c] = heap[i]; heap[i] = t; i = c; } } return r[1]; }
    cost.set(key(s), 0); push(h(s), s);
    while (heap.length && n++ < limit) {
      var a = pop(), ak = key(a), ac = cost.get(ak); if (ak === gk) { var r = [a]; while (came.has(ak)) { var p = came.get(ak); r.push(p); ak = key(p); } return r.reverse(); }
      for (var i = 0; i < 8; i++) {
        var d = DIRS[i], x = a[0] + d[0], z = a[2] + d[1], y = a[1], ny = -99;
        if (i > 3) { if (!free(a[0] + d[0], y, a[2]) || !free(a[0], y, a[2] + d[1]) || !stand(x, y, z)) continue; ny = y; } else if (stand(x, y, z)) ny = y; else if (stand(x, y + 1, z) && !solidAt(a[0], y + 2, a[2])) ny = y + 1; else if (free(x, y, z)) { if (stand(x, y - 1, z)) ny = y - 1; else if (free(x, y - 1, z) && stand(x, y - 2, z)) ny = y - 2; }
        if (ny < -9) continue; var u = cells[idx(x, ny - 1, z)], c = ac + (i > 3 ? 1.414 : 1) * (BL[u].path ? .6 : 1) + Math.abs(ny - y) * .6, b = [x, ny, z], bk = key(b);
        if (!cost.has(bk) || c < cost.get(bk) - 1e-6) { cost.set(bk, c); came.set(bk, a); push(c + h(b) * .75, b); }
      }
    }
    return null;
  }

  // --- 保存：同じ物の続きをまとめて文字にする ---
  function pack(a) { var o = [], i = 0; while (i < a.length) { var v = a[i], n = 1; while (i + n < a.length && a[i + n] === v && n < 65535) n++; if (n < 128) o.push(v, n); else o.push(v, 128 | (n >> 8 & 127), n & 255, n >> 15); i += n; } var s = ''; for (i = 0; i < o.length; i += 8000) s += String.fromCharCode.apply(null, o.slice(i, i + 8000)); return btoa(s); }
  function unpack(t, n) { var s = atob(t), a = new Uint8Array(n), i = 0, k = 0; while (i < s.length) { var v = s.charCodeAt(i++), c = s.charCodeAt(i++); if (c & 128) { c = (c & 127) << 8 | s.charCodeAt(i++); c |= s.charCodeAt(i++) << 15; } a.fill(v, k, k + c); k += c; } if (k !== n) throw new Error('セーブデータがこわれています'); return a; }
  // たてに並べかえてから固める（地面の層がそろって小さくなる）
  function save() { var t = new Uint8Array(N), k = 0; for (var z = 0; z < W; z++) for (var x = 0; x < W; x++) for (var y = 0; y < H; y++) t[k++] = cells[idx(x, y, z)]; return { v: 2, c: pack(t), o: Array.from(objs.values()), n: nextId, pier: W_.pier, boat: W_.boat, bz: W_.bazaar, sv: W_.snowv }; }
  function putObjs(list) { list.forEach(function (o) { if (!OB[o.type]) return; objs.set(o.id, o); var d = dims(o.type, o.rot); for (var i = 0; i < d[0]; i++) for (var j = 0; j < d[1]; j++) for (var q = 0; q < d[2]; q++) if (inside(o.x + i, o.y + j, o.z + q)) occ[idx(o.x + i, o.y + j, o.z + q)] = o.id; }); }
  function load(s, seed) {
    if (s.v < 2) grow(s, seed || 7); else { var t = unpack(s.c, N), k = 0; cells = new Uint8Array(N); sky = new Uint8Array(N); lit = new Uint8Array(N); occ = new Uint32Array(N); objs = new Map(); for (var z = 0; z < W; z++) for (var x = 0; x < W; x++) for (var y = 0; y < H; y++) cells[idx(x, y, z)] = t[k++]; putObjs(s.o); nextId = s.n; W_.pier = s.pier; W_.boat = s.boat; W_.bazaar = s.bz; W_.snowv = s.sv; bioMap(seed || 7); }
    relight(0, W - 1, 0, W - 1); dirtyLight = null; roomsDirty = true; version++;
  }
  // 前の版（128×128）の村：建てた物はそのまま、まわりの海に 新しい土地をつなげる
  function grow(s, seed) {
    var t = unpack(s.c, OLD * OLD * H), x, y, z, keep = new Uint8Array(A), mine = new Uint8Array(A), lowered = new Uint8Array(A); generate(seed); function at(x, y, z) { return t[(z * OLD + x) * H + y]; }
    s.o.forEach(function (o) { mine[o.x + (o.z + OZ) * W] = 1; }); for (z = 0; z < OLD; z++) for (x = 0; x < OLD; x++) { var sea = at(x, SEA - 1, z) === B.water, built = false; for (y = 1; y < H; y++) { var v = at(x, y, z); if (v && (!BL[v].nat && v !== B.water || y >= SEA)) built = true; } if (!sea || built) mine[x + (z + OZ) * W] = built && !sea ? 1 : built ? 2 : 1; if (!sea || built) keep[x + (z + OZ) * W] = 1; }
    for (z = 0; z < OLD; z++) for (x = 0; x < OLD; x++) if (mine[x + (z + OZ) * W] === 2 || s.boat && Math.hypot(x - s.boat[0], z - s.boat[2]) < 14) for (var i = -4; i <= 4; i++) for (var j = -4; j <= 4; j++) if (x + i >= 0 && z + j >= 0 && x + i < OLD && z + j < OLD) keep[x + i + (z + j + OZ) * W] = 1;
    for (z = 0; z < OLD; z++) for (x = 0; x < OLD; x++) { var c = x + (z + OZ) * W; if (!keep[c] && !((W_.bio[c] || x > 100 && Math.abs(z + OZ - 133) < 14) && W_.hs[c] >= SEA)) keep[c] = 1; if (keep[c]) { W_.bio[c] = 0; for (y = 0; y < H; y++) cells[idx(x, y, z + OZ)] = at(x, y, z); } }
    // 新しい土地と もとの浜の さかいめは、歩いてのぼれる なだらかさにする
    for (z = OZ; z < W; z++) for (x = 0; x < OLD; x++) { c = x + z * W; if (keep[c] || W_.hs[c] < SEA) continue; var lim = 99; for (i = -2; i <= 2; i++) for (j = -2; j <= 2; j++) { var X = x + i, Z = z + j; if (X < 0 || Z < OZ || X >= OLD || Z >= W || !keep[X + Z * W]) continue; var g = 0; for (y = H - 1; y > 0; y--) if (SOLID[at(X, y, Z - OZ)]) { g = y + 1; break; } if (g >= SEA) lim = Math.min(lim, g + Math.max(Math.abs(i), Math.abs(j))); } for (y = lim; y < H; y++) if (cells[idx(x, y, z)]) cells[idx(x, y, z)] = 0; if (lim < W_.hs[c]) lowered[c] = 1; }
    var fresh = Array.from(objs.values()).filter(function (o) { var d = dims(o.type, o.rot); for (var i = 0; i < d[0]; i++) for (var k = 0; k < d[2]; k++) if (keep[o.x + i + (o.z + k) * W] || lowered[o.x + i + (o.z + k) * W]) return false; return true; }); occ = new Uint32Array(N); objs = new Map(); nextId = s.n; fresh.forEach(function (o) { o.id = nextId++; }); s.o.forEach(function (o) { o.z += OZ; }); putObjs(s.o); putObjs(fresh); W_.pier = [s.pier[0], s.pier[1], s.pier[2] + OZ]; W_.boat = [s.boat[0], s.boat[1], s.boat[2] + OZ];
  }
  function takeDirty() { var d = dirtyChunks; dirtyChunks = {}; return d; }

  Object.assign(W_, { W: W, H: H, CW: CW, OZ: OZ, SEA: SEA, OASIS: OASIS, RUINS: RUINS, biome: biome, waterKind: waterKind, refillTreasure: refillTreasure, START: START, idx: idx, inside: inside, get: get, set: set, flow: flow, objAt: objAt, solidAt: solidAt, waterAt: waterAt, dims: dims, canPlace: canPlace, add: add, remove: remove, center: center, on: on, flushLight: flushLight, lightAt: lightAt, generate: generate, ground: ground, ray: ray,
    findRooms: findRooms, roomAt: roomAt, path: path, snap: snap, stand: stand, beside: beside, save: save, load: load, takeDirty: takeDirty, SOLID: SOLID, OPAQ: OPAQ });
  Object.defineProperties(W_, { cells: { get: function () { return cells; } }, sky: { get: function () { return sky; } }, lit: { get: function () { return lit; } }, occ: { get: function () { return occ; } }, objs: { get: function () { return objs; } }, rooms: { get: function () { return rooms; } }, roomsDirty: { get: function () { return roomsDirty; } }, version: { get: function () { return version; } } });
  KM.World = W_;
})();
