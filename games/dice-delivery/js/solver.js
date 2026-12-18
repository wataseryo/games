/*
 * solver.js — BFS による最短手数と最短手順の復元（design.md 7.2）
 * 辺は Board.tryRoll の 'move' だけを使う（blocked / fall は辺にしない）。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var Board = DD.Board;
  var Dice = DD.Dice;
  var N_ORIENT = 24;

  function stateIndex(W, x, y, o) { return (y * W + x) * N_ORIENT + o; }

  // 盤面全体を start から幅優先で探索する
  function bfs(board, start) {
    var W = board.W, H = board.H;
    var size = W * H * N_ORIENT;
    var dist = new Int16Array(size).fill(-1);
    var parent = new Int32Array(size).fill(-1);
    var parentDir = new Int8Array(size).fill(-1);
    var queue = new Int32Array(size);
    var head = 0, tail = 0;
    var s0 = stateIndex(W, start.x, start.y, start.o);
    dist[s0] = 0;
    queue[tail++] = s0;
    var cur = { x: 0, y: 0, o: 0 };
    var out = { result: '', x: 0, y: 0, o: 0 };
    while (head < tail) {
      var s = queue[head++];
      cur.o = s % N_ORIENT;
      var cell = (s - cur.o) / N_ORIENT;
      cur.x = cell % W;
      cur.y = (cell - cur.x) / W;
      for (var dir = 0; dir < 4; dir++) {
        Board.tryRoll(board, cur, dir, out);
        if (out.result !== 'move') continue;
        var n = stateIndex(W, out.x, out.y, out.o);
        if (dist[n] !== -1) continue;
        dist[n] = dist[s] + 1;
        parent[n] = s;
        parentDir[n] = dir;
        queue[tail++] = n;
      }
    }
    return { W: W, H: H, dist: dist, parent: parent, parentDir: parentDir, visitedCount: tail };
  }

  // (gx, gy) に上の目 top で着く最短。同じ手数なら向き番号の小さいほう（決定的）
  function bestEnd(search, gx, gy, top) {
    var best = -1, bestState = -1;
    for (var o = 0; o < N_ORIENT; o++) {
      if (Dice.TOP[o] !== top) continue;
      var s = stateIndex(search.W, gx, gy, o);
      var d = search.dist[s];
      if (d >= 0 && (best < 0 || d < best)) { best = d; bestState = s; }
    }
    return { opt: best, state: bestState };
  }

  // 終点の状態番号から、方向の配列を復元する
  function pathDirs(search, endState) {
    var dirs = [];
    var s = endState;
    while (s >= 0 && search.parent[s] >= 0) {
      dirs.push(search.parentDir[s]);
      s = search.parent[s];
    }
    dirs.reverse();
    return dirs;
  }

  // 経路が通るマス（スタートを除く）の配列 [{x,y}]
  function pathCells(start, dirs) {
    var C = DD.C;
    var x = start.x, y = start.y, cells = [];
    for (var i = 0; i < dirs.length; i++) {
      x += C.DX[dirs[i]]; y += C.DY[dirs[i]];
      cells.push({ x: x, y: y });
    }
    return cells;
  }

  // puzzle に opt と solutionDirs を付けて返す（解けなければ opt = -1）
  function solvePuzzle(puzzle) {
    var search = bfs(puzzle, puzzle.start);
    var end = bestEnd(search, puzzle.goal.x, puzzle.goal.y, puzzle.goal.top);
    puzzle.opt = end.opt;
    puzzle.solutionDirs = end.opt >= 0 ? pathDirs(search, end.state) : [];
    return puzzle;
  }

  // 方向の列をなぞって、最後にゴール（指定の目）で止まるかを確かめる（検算用）
  function verifySolution(puzzle, dirs) {
    var st = { x: puzzle.start.x, y: puzzle.start.y, o: puzzle.start.o };
    for (var i = 0; i < dirs.length; i++) {
      var r = Board.tryRoll(puzzle, st, dirs[i]);
      if (r.result !== 'move') return false;
      st = { x: r.x, y: r.y, o: r.o };
      if (Board.isGoalReached(puzzle, st.x, st.y, st.o)) return i === dirs.length - 1;
    }
    return false;
  }

  DD.Solver = {
    stateIndex: stateIndex,
    bfs: bfs,
    bestEnd: bestEnd,
    pathDirs: pathDirs,
    pathCells: pathCells,
    solvePuzzle: solvePuzzle,
    verifySolution: verifySolution
  };
})(typeof window !== 'undefined' ? window : globalThis);
