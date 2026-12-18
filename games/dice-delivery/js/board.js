/*
 * board.js — 盤面データ、1手の処理 tryRoll、手作りステージ（design.md 3.1〜3.5, 7.1）
 * tryRoll はゲーム本体と BFS（solver.js）で共通に使う唯一のルール実装。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var Dice = DD.Dice;

  var CELL = {
    FLOOR: '.',
    WALL: '#',
    HOLE: 'o'
  };
  var ONEWAY_DIR = { '^': 0, '>': 1, 'v': 2, '<': 3 };
  var ONEWAY_CHARS = ['^', '>', 'v', '<'];

  function isOneway(ch) { return ONEWAY_DIR[ch] !== undefined; }
  function gateNumber(ch) {
    var n = ch.charCodeAt(0) - 48;
    return (n >= 1 && n <= 6) ? n : 0;
  }
  function isGimmick(ch) { return ch !== CELL.FLOOR; }

  function cellAt(board, x, y) { return board.cells[y * board.W + x]; }

  /*
   * 1手の処理。state = {x, y, o}。out を渡すとそれを使い回す（BFS で生成を減らす）。
   * result: 'blocked' | 'fall' | 'move'
   */
  function tryRoll(board, state, dir, out) {
    var r = out || { result: '', x: 0, y: 0, o: 0 };
    var nx = state.x + C.DX[dir];
    var ny = state.y + C.DY[dir];
    r.x = nx; r.y = ny; r.o = state.o;
    if (nx < 0 || ny < 0 || nx >= board.W || ny >= board.H) { r.result = 'blocked'; return r; }
    var ch = cellAt(board, nx, ny);
    if (ch === CELL.WALL) { r.result = 'blocked'; return r; }
    var no = Dice.rollTable[state.o][dir];
    r.o = no;
    if (isOneway(ch) && ONEWAY_DIR[ch] !== dir) { r.result = 'blocked'; return r; }
    var gate = gateNumber(ch);
    if (gate && Dice.TOP[no] !== gate) { r.result = 'blocked'; return r; }
    if (ch === CELL.HOLE) { r.result = 'fall'; return r; }
    r.result = 'move';
    return r;
  }

  function isGoalReached(puzzle, x, y, o) {
    return x === puzzle.goal.x && y === puzzle.goal.y && Dice.TOP[o] === puzzle.goal.top;
  }

  // 文字列の盤面（S/G 入り）→ puzzle の骨組み（opt は solver が付ける）
  function parseRows(rows, goalTop, startOrient) {
    var H = rows.length, W = rows[0].length;
    var cells = [];
    var start = null, goal = null;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var ch = rows[y].charAt(x);
        if (ch === 'S') { start = { x: x, y: y, o: startOrient || 0 }; ch = CELL.FLOOR; }
        if (ch === 'G') { goal = { x: x, y: y, top: goalTop }; ch = CELL.FLOOR; }
        cells.push(ch);
      }
    }
    return { W: W, H: H, cells: cells, start: start, goal: goal };
  }

  // 手作りステージ 1〜10（design.md 7.1。BFS で確かめて調整した版。調整内容は design.md に記載）
  var HANDMADE = [
    { name: 'はじめての配達', goalTop: 3, hint: '矢印キー・スワイプで転がそう。転がすと上の目が変わるよ',
      rows: ['.....', 'S..G.', '.....'] },
    { name: '目がちがう！', goalTop: 1, hint: 'まっすぐ行くと目は 3。1 にするには？',
      rows: ['.....', 'S..G.', '.....'] },
    { name: '生け垣の向こう', goalTop: 1, hint: '同じ方向に4回転がすと、目は元にもどる',
      rows: ['....G', '..#..', '..#..', '..#..', 'S.#..'] },
    { name: '池に注意', goalTop: 6, hint: '池に落ちると +2手で戻される。まっすぐは行けないよ',
      rows: ['..o..', '.....', 'S.o.G', '.....', '..o..'] },
    { name: '一方通行', goalTop: 4, hint: '矢印の石畳は、矢印の向きにしか入れない',
      rows: ['S.>..', '.#.#.', '..v..', '.#...', '....G'] },
    { name: '番号の門', goalTop: 6, hint: '門は、入った直後の上の目がその数字のときだけ通れる',
      rows: ['..#..', 'S.5.G', '..#..'] },
    { name: '回り道の町', goalTop: 3, hint: '',
      rows: ['S..#..', '.#....', '.#.o#.', '...#..', '.o...G'] },
    { name: '細い路地', goalTop: 6, hint: '',
      rows: ['S.#...', '....o.', '..>...', '###.#.', '...5..', '.o...G'] },
    { name: '門と池', goalTop: 3, hint: '',
      rows: ['S..o..', '.o....', '..#o.#', '.2..^.', '..#...', '.##..G'] },
    { name: '町はずれの屋敷', goalTop: 6, hint: '',
      rows: ['S.o....', '.......', '.#...##', 'o.#.>#.', '.#o....', '...#.5.', '.o....G'] }
  ];

  // 生成に失敗したときの予備問題（5問）。開始向きは番号で指定
  var BACKUP_PUZZLES = [
    { goalTop: 4, startOrient: 5, rows: ['S....', '.#.o.', '..#..', '.o...', '....G'] },
    { goalTop: 2, startOrient: 9, rows: ['S..#.', '.o...', '...#.', '#..o.', '....G'] },
    { goalTop: 6, startOrient: 14, rows: ['S..#..', '.o....', '..>.#.', '.#..o.', '...#..', '.o...G'] },
    { goalTop: 5, startOrient: 3, rows: ['S.#...', '....o.', '.o.3..', '..#...', '.#..^.', '.....G'] },
    { goalTop: 3, startOrient: 20, rows: ['S..#...', '.o...o.', '...>...', '.#.#.#.', '...4...', '.o...o.', '......G'] }
  ];

  // ---- ランク・得点（design.md 3.7, 8章） ----
  function rankFor(moves, opt) {
    if (moves <= opt) return 'S';
    if (moves <= opt + C.RANK_A_MARGIN) return 'A';
    return 'B';
  }
  var RANK_STARS = { S: 3, A: 2, B: 1 };
  var RANK_ORDER = { S: 3, A: 2, B: 1 };
  function betterRank(a, b) {
    if (!a) return b;
    if (!b) return a;
    return RANK_ORDER[a] >= RANK_ORDER[b] ? a : b;
  }
  // タイムアタックの1問の得点。streakS はこの問題を含めた S の連続数
  function taPoints(opt, rank, streakS) {
    var base = Math.round(C.TA_POINTS_PER_OPT * opt * C.TA_RANK_MULT[rank]);
    var bonus = rank === 'S' ? Math.min(C.TA_STREAK_BONUS_MAX, streakS * C.TA_STREAK_BONUS) : 0;
    return base + bonus;
  }
  function taBonusSec(rank) {
    return rank === 'S' ? C.TA_BONUS_SEC_S : (rank === 'A' ? C.TA_BONUS_SEC_A : 0);
  }

  DD.Rules = {
    rankFor: rankFor,
    RANK_STARS: RANK_STARS,
    betterRank: betterRank,
    taPoints: taPoints,
    taBonusSec: taBonusSec
  };

  DD.Board = {
    CELL: CELL,
    ONEWAY_DIR: ONEWAY_DIR,
    ONEWAY_CHARS: ONEWAY_CHARS,
    HANDMADE: HANDMADE,
    BACKUP_PUZZLES: BACKUP_PUZZLES,
    isOneway: isOneway,
    gateNumber: gateNumber,
    isGimmick: isGimmick,
    cellAt: cellAt,
    tryRoll: tryRoll,
    isGoalReached: isGoalReached,
    parseRows: parseRows
  };
})(typeof window !== 'undefined' ? window : globalThis);
