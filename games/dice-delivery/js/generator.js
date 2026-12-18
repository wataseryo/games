/*
 * generator.js — 問題の生成（design.md 7.2, 13章）
 * generatePuzzle / generateRoomSet などはシード文字列とパラメータだけで結果が決まる純粋関数。
 * Math.random・Date・画面・localStorage は一切読まない。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var Board = DD.Board;
  var Solver = DD.Solver;
  var Rng = DD.Rng;

  // 空き床の配列から1つ取り出す（配列の順は常に昇順のまま）
  function takeRandom(list, rng) {
    return list.splice(rng.randInt(list.length), 1)[0];
  }

  function placeGimmicks(W, H, params, rng) {
    var cells = [];
    var free = [];
    for (var i = 0; i < W * H; i++) { cells.push(Board.CELL.FLOOR); free.push(i); }
    var k;
    for (k = 0; k < params.walls; k++) cells[takeRandom(free, rng)] = Board.CELL.WALL;
    for (k = 0; k < params.holes; k++) cells[takeRandom(free, rng)] = Board.CELL.HOLE;
    for (k = 0; k < params.oneways; k++) {
      var at = takeRandom(free, rng);
      cells[at] = Board.ONEWAY_CHARS[rng.randInt(4)];
    }
    for (k = 0; k < params.gates; k++) {
      var g = takeRandom(free, rng);
      cells[g] = String(rng.randInt(6) + 1);
    }
    return { cells: cells, free: free };
  }

  // 通れるマス（壁・穴以外）のうち、どれかの向きで到達できた割合
  function reachableRatio(board, search) {
    var passable = 0, reached = 0;
    for (var c = 0; c < board.W * board.H; c++) {
      var ch = board.cells[c];
      if (ch === Board.CELL.WALL || ch === Board.CELL.HOLE) continue;
      passable++;
      for (var o = 0; o < 24; o++) {
        if (search.dist[c * 24 + o] >= 0) { reached++; break; }
      }
    }
    return passable ? reached / passable : 0;
  }

  function pathUsesGimmick(board, start, dirs) {
    var cells = Solver.pathCells(start, dirs);
    for (var i = 0; i < cells.length; i++) {
      var ch = Board.cellAt(board, cells[i].x, cells[i].y);
      if (Board.isOneway(ch) || Board.gateNumber(ch)) return true;
    }
    return false;
  }

  // 条件を満たすゴール候補を y → x → t の順に集める
  function collectCandidates(board, start, search, params) {
    var list = [];
    for (var y = 0; y < board.H; y++) {
      for (var x = 0; x < board.W; x++) {
        if (Board.cellAt(board, x, y) !== Board.CELL.FLOOR) continue;
        if (x === start.x && y === start.y) continue;
        var manhattan = Math.abs(x - start.x) + Math.abs(y - start.y);
        if (manhattan < params.minDist) continue;
        for (var t = 1; t <= 6; t++) {
          var end = Solver.bestEnd(search, x, y, t);
          if (end.opt < params.optMin || end.opt > params.optMax) continue;
          var detour = end.opt - manhattan;
          if (detour < params.minDetour) continue;
          list.push({ x: x, y: y, t: t, opt: end.opt, detour: detour, endState: end.state });
        }
      }
    }
    return list;
  }

  // 遠回りの大きい順、同点は y, x, t の小さい順（並べ方を一意にする）
  function compareCandidates(a, b) {
    if (a.detour !== b.detour) return b.detour - a.detour;
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.t - b.t;
  }

  function tryGenerateOnce(params, rng) {
    var W = params.W, H = params.H;
    var placed = placeGimmicks(W, H, params, rng);
    var startCell = takeRandom(placed.free, rng);
    var start = { x: startCell % W, y: Math.floor(startCell / W), o: params.randomOrient ? rng.randInt(24) : 0 };
    var board = { W: W, H: H, cells: placed.cells };
    var search = Solver.bfs(board, start);
    if (reachableRatio(board, search) < C.GEN_MIN_REACHABLE) return null;
    var candidates = collectCandidates(board, start, search, params);
    if (!candidates.length) return null;
    if (params.oneways + params.gates > 0) {
      candidates = candidates.filter(function (c) {
        c.dirs = Solver.pathDirs(search, c.endState);
        return pathUsesGimmick(board, start, c.dirs);
      });
      if (!candidates.length) return null;
    }
    candidates.sort(compareCandidates);
    var top = Math.max(1, Math.ceil(candidates.length / 3));
    var pick = candidates[rng.randInt(top)];
    return {
      W: W, H: H, cells: placed.cells, start: start,
      goal: { x: pick.x, y: pick.y, top: pick.t },
      opt: pick.opt,
      solutionDirs: pick.dirs || Solver.pathDirs(search, pick.endState),
      detour: pick.detour
    };
  }

  function relaxParams(p) {
    var q = {};
    for (var k in p) q[k] = p[k];
    q.minDetour = Math.max(0, p.minDetour - 2);
    q.optMax = p.optMax + 2;
    q.walls = Math.max(0, p.walls - 1);
    q.holes = Math.max(0, p.holes - 1);
    q.oneways = Math.max(0, p.oneways - 1);
    q.gates = Math.max(0, p.gates - 1);
    return q;
  }

  function loadBackup(rng) {
    var b = Board.BACKUP_PUZZLES[rng.randInt(Board.BACKUP_PUZZLES.length)];
    var p = Solver.solvePuzzle(Board.parseRows(b.rows, b.goalTop, b.startOrient));
    p.isBackup = true;
    return p;
  }

  // シード文字列とパラメータから1問を作る（純粋関数）
  function generatePuzzle(seedString, params) {
    var rng = Rng.createRng(seedString);
    var stages = [params, relaxParams(params)];
    for (var s = 0; s < stages.length; s++) {
      for (var attempt = 0; attempt < C.GEN_MAX_ATTEMPTS; attempt++) {
        var p = tryGenerateOnce(stages[s], rng);
        if (p) { p.seed = seedString; p.relaxed = s > 0; return p; }
      }
    }
    var backup = loadBackup(rng);
    backup.seed = seedString;
    return backup;
  }

  // ---- モードごとの入口 ----
  function loadHandmade(n) {
    var h = Board.HANDMADE[n - 1];
    var p = Solver.solvePuzzle(Board.parseRows(h.rows, h.goalTop, 0));
    p.name = h.name;
    p.hint = h.hint;
    return p;
  }

  function stageRow(n) {
    for (var i = 0; i < C.STAGE_PARAMS.length; i++) {
      var r = C.STAGE_PARAMS[i];
      if (n >= r.from && n <= r.to) return r;
    }
    return null;
  }
  function stageParams(n) {
    var r = stageRow(n);
    return r ? r.params : null;
  }

  function getStagePuzzle(n) {
    if (n <= C.HANDMADE_COUNT) return loadHandmade(n);
    var row = stageRow(n);
    var p = generatePuzzle('dd-' + C.GENERATOR_VERSION + '-stage-' + n, row.params);
    p.name = '配達 ' + n;
    p.hint = row.hint && n === row.from ? row.hint : ''; // 区間の最初の面だけ
    return p;
  }

  function getDailyPuzzle(dateStr) {
    return generatePuzzle('dd-' + C.GENERATOR_VERSION + '-daily-' + dateStr, C.DAILY_PARAMS);
  }

  function taParams(solved) {
    var params = C.TA_TIERS[0].params;
    for (var i = 0; i < C.TA_TIERS.length; i++) {
      if (solved >= C.TA_TIERS[i].minSolved) params = C.TA_TIERS[i].params;
    }
    return params;
  }

  function generateRoomSet(roomCode) {
    var set = [];
    for (var i = 1; i <= C.ROOM_PROBLEM_COUNT; i++) {
      set.push(generatePuzzle('dd-' + C.GENERATOR_VERSION + '-room-' + roomCode + '-' + i, C.ROOM_PROBLEM_PARAMS[i - 1]));
    }
    return set;
  }

  // 問題の中身を比較用の文字列にする（再現性テスト用）
  function puzzleSignature(p) {
    return [p.W, p.H, p.cells.join(''), p.start.x, p.start.y, p.start.o,
      p.goal.x, p.goal.y, p.goal.top, p.opt, p.solutionDirs.join('')].join('|');
  }

  DD.Generator = {
    generatePuzzle: generatePuzzle,
    generateRoomSet: generateRoomSet,
    getStagePuzzle: getStagePuzzle,
    getDailyPuzzle: getDailyPuzzle,
    taParams: taParams,
    stageParams: stageParams,
    loadHandmade: loadHandmade,
    relaxParams: relaxParams,
    puzzleSignature: puzzleSignature
  };
})(typeof window !== 'undefined' ? window : globalThis);
