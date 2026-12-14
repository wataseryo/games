/*
 * 作業員の道案内（自動運転とムラタくんが使う）
 * 荷物から手が離れた作業員が、壁をよけて取っ手まで歩くための格子の幅優先探索。
 * - 格子 8px。作業員の半径ぶん太らせた壁をふさがった所とする
 * - 閉まったドアは「触れれば開く」ので通れる所として扱う。設置した荷物は作業員が通り抜けられる
 * DOM に触らないので Node のテストからも使う。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics;

  var CELL = 8;
  var GW = Math.ceil(P.WORLD_W / CELL), GH = Math.ceil(P.WORLD_H / CELL);
  var REPLAN_TIME = 0.4, REPLAN_MOVE = 16;

  // 壁の組み合わせが変わったときだけ「ふさがった格子」を作り直す
  function blockedGrid(world) {
    var key = world.walls.length + ':' + world.shoji.filter(function (s) { return s.broken; }).length;
    if (world.navGrid && world.navGridKey === key) return world.navGrid;
    var g = new Uint8Array(GW * GH), hit = {};
    var r = P.PLAYER_RADIUS + 1;
    for (var gy = 0; gy < GH; gy++) {
      for (var gx = 0; gx < GW; gx++) {
        var x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
        for (var k = 0; k < world.walls.length; k++) {
          var w = world.walls[k];
          if (w.kind === 'door') continue;
          if (Ph.circleRect(x, y, r, w, hit)) { g[gy * GW + gx] = 1; break; }
        }
      }
    }
    world.navGrid = g; world.navGridKey = key;
    return g;
  }

  function cellOf(x, y) {
    var gx = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));
    var gy = Math.max(0, Math.min(GH - 1, Math.floor(y / CELL)));
    return gy * GW + gx;
  }

  // 目的地からの歩数の表（幅優先、8方向）
  function distanceField(grid, tx, ty) {
    var dist = new Int32Array(GW * GH).fill(-1);
    var q = new Int32Array(GW * GH);
    var start = nearestOpen(grid, cellOf(tx, ty));
    var head = 0, tail = 0;
    dist[start] = 0; q[tail++] = start;
    while (head < tail) {
      var c = q[head++], cx = c % GW, cy = (c / GW) | 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        var nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        var n = ny * GW + nx;
        if (dist[n] >= 0 || grid[n]) continue;
        if (dx && dy && (grid[cy * GW + nx] || grid[ny * GW + cx])) continue;   // 角のすり抜けはしない
        dist[n] = dist[c] + 1; q[tail++] = n;
      }
    }
    return dist;
  }
  function nearestOpen(grid, c) {
    if (!grid[c]) return c;
    var cx = c % GW, cy = (c / GW) | 0;
    for (var r = 1; r < 12; r++) {
      for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
        var nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        if (!grid[ny * GW + nx]) return ny * GW + nx;
      }
    }
    return c;
  }

  // 作業員 idx を (tx, ty) へ歩かせる入力を out に書く。state はその作業員ごとの覚え書き
  function create() { return { field: null, tx: 0, ty: 0, age: 99 }; }
  function steer(st, world, idx, tx, ty, dt, out) {
    var p = world.players[idx];
    var dx = tx - p.x, dy = ty - p.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 3) { out.x = 0; out.y = 0; return; }
    var grid = blockedGrid(world);
    if (lineClear(grid, p.x, p.y, tx, ty)) { out.x = dx / d; out.y = dy / d; return; }
    st.age += dt;
    if (!st.field || st.age > REPLAN_TIME || Math.hypot(st.tx - tx, st.ty - ty) > REPLAN_MOVE) {
      st.field = distanceField(grid, tx, ty); st.tx = tx; st.ty = ty; st.age = 0;
    }
    // 歩数の少ない隣へ（数マス先が見通せるならそちらへ）
    var c = nearestOpen(grid, cellOf(p.x, p.y)), best = c, bestD = st.field[c] < 0 ? 1e9 : st.field[c];
    var cx = c % GW, cy = (c / GW) | 0;
    for (var r = 3; r >= 1; r--) {
      for (var oy = -r; oy <= r; oy++) for (var ox = -r; ox <= r; ox++) {
        var nx = cx + ox, ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        var n = ny * GW + nx, v = st.field[n];
        if (v < 0 || v >= bestD) continue;
        if (!lineClear(grid, p.x, p.y, nx * CELL + CELL / 2, ny * CELL + CELL / 2)) continue;
        best = n; bestD = v;
      }
      if (best !== c) break;
    }
    var bx = (best % GW) * CELL + CELL / 2 - p.x, by = ((best / GW) | 0) * CELL + CELL / 2 - p.y;
    var bl = Math.sqrt(bx * bx + by * by) || 1;
    out.x = bx / bl; out.y = by / bl;
  }
  function lineClear(grid, x0, y0, x1, y1) {
    var len = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(len / (CELL / 2));
    for (var i = 1; i <= n; i++) {
      var t = i / n;
      if (grid[cellOf(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)]) return false;
    }
    return true;
  }

  FM.Nav = { create: create, steer: steer };
})();
