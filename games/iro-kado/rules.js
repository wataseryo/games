/*
 * いろかど：ルール判定・点数・称号・CPU（描画と分けた純粋な関数だけ）
 *   ブラウザ … <script src="rules.js"> で読み込むと window.IroRules
 *   Node     … require('./rules.js') で同じものが返る
 * 盤は 20×20 の Uint8Array（0＝空き、1〜4＝色番号＋1）。座標 (x, y) は idx = y * 20 + x。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IroRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ===== 調整用の定数 =====
  const BOARD_SIZE = 20;
  const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
  const COLOR_COUNT = 4;
  const PIECES_PER_COLOR = 21;
  /** 色ごとの開始の隅（0 あお 左上 / 1 きいろ 右上 / 2 あか 右下 / 3 みどり 左下） */
  const START_CORNERS = [[0, 0], [19, 0], [19, 19], [0, 19]];
  const BONUS_ALL_PLACED = -15;
  const BONUS_LAST_MONO = -5;
  const CENTER_PHASE_MOVES = 8;
  const BOARD_CENTER = 9.5;
  const HARD_PIECES = ['p5x', 'p5w', 'p5f', 'p5u'];

  const CPU_PARAMS = {
    EASY_RANDOM_RATE: 0.25,
    NORMAL_TOP_PROBS: [0.6, 0.1, 0.1, 0.1, 0.1],
    // つよいの先読み。design.md は「上位8手・角の数×1.5」だが、そのままでは ふつうに負け越した（勝率 43% 対 57%）ので、
    // 上位12手・「のびしろ」（mobilityScore：角ごとに入る最大ピースのマス数÷5 の合計）×1.0 に調整した
    HARD_TOP_N: 12,
    HARD_TIME_LIMIT_MS: 250,
    HARD_REPLY_CAP: 150,
    HARD_MOBILITY_W: 1.0,
  };
  /** CPU の評価の重み（design.md の表どおり） */
  const WEIGHTS = {
    normal: { size: 1.0, my: 0.6, block: 0.6, ally: 0.3, center: 1.5, hard: 0 },
    hard: { size: 1.2, my: 1.0, block: 1.0, ally: 0.5, center: 2.0, hard: 0.8 },
  };
  /** 称号のしきい値 */
  const TITLE_RULES = {
    journeyDist: 4, centerMin: 6, centerMax: 13, centerCount: 14, wallMin: 25,
    rimCount: 20, spreadArea: 250, fortRatio: 0.7, fortDist: 9,
  };

  // ===== ピース =====
  /** 21個のピース（基本の向き）。name は画面に出す短い名前 */
  const PIECE_DEFS = [
    { id: 'p1', name: 'つぶ', cells: [[0, 0]] },
    { id: 'p2', name: 'ふたつ', cells: [[0, 0], [1, 0]] },
    { id: 'p3i', name: 'ぼう3', cells: [[0, 0], [1, 0], [2, 0]] },
    { id: 'p3v', name: 'かぎ3', cells: [[0, 0], [1, 0], [0, 1]] },
    { id: 'p4i', name: 'ぼう4', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
    { id: 'p4o', name: 'しかく', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    { id: 'p4t', name: 'でっぱり', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
    { id: 'p4l', name: 'かぎ4', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
    { id: 'p4s', name: 'ずれ4', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    { id: 'p5f', name: 'はね', cells: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]] },
    { id: 'p5i', name: 'ぼう5', cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
    { id: 'p5l', name: 'かぎ5', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]] },
    { id: 'p5n', name: 'ずれ5', cells: [[1, 0], [1, 1], [0, 2], [1, 2], [0, 3]] },
    { id: 'p5p', name: 'はた', cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]] },
    { id: 'p5t', name: 'とんかち', cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]] },
    { id: 'p5u', name: 'うつわ', cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
    { id: 'p5v', name: 'おおかど', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
    { id: 'p5w', name: 'かいだん', cells: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]] },
    { id: 'p5x', name: 'じゅうじ', cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] },
    { id: 'p5y', name: 'えだ', cells: [[1, 0], [0, 1], [1, 1], [1, 2], [1, 3]] },
    { id: 'p5z', name: 'いなずま', cells: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]] },
  ];
  const PIECE_SIZES = PIECE_DEFS.map((p) => p.cells.length);
  const MONO_PIECE = 0; // p1
  const HARD_PIECE_FLAGS = PIECE_DEFS.map((p) => HARD_PIECES.indexOf(p.id) >= 0);
  const TOTAL_CELLS_PER_COLOR = PIECE_SIZES.reduce((a, b) => a + b, 0);

  /**
   * 基本の形に「反転→右回り90度×rot」をかけ、最小x,yを0に寄せたマス（並びは基本の形と同じ順）。
   * 画面で「持っているマス」を追いかけるため、並べ替えはしない。
   */
  function transformCells(cells, rot, flip) {
    const out = new Array(cells.length);
    let minX = Infinity, minY = Infinity;
    for (let i = 0; i < cells.length; i++) {
      let x = flip ? -cells[i][0] : cells[i][0];
      let y = cells[i][1];
      for (let r = 0; r < rot; r++) { const t = x; x = -y; y = t; }
      out[i] = [x, y];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
    }
    for (let i = 0; i < out.length; i++) { out[i][0] -= minX; out[i][1] -= minY; }
    return out;
  }
  function cellsKey(cells) {
    return cells.map((c) => c[0] + ',' + c[1]).sort().join(' ');
  }
  /** ORIENTS[piece] = [{ cells:[[x,y]...]（並べ替え済み）, w, h, key }] … 重複を除いた向き */
  const ORIENTS = PIECE_DEFS.map((def) => {
    const list = [];
    const seen = {};
    for (let flip = 0; flip < 2; flip++) {
      for (let rot = 0; rot < 4; rot++) {
        const cells = transformCells(def.cells, rot, !!flip);
        const key = cellsKey(cells);
        if (seen[key]) continue;
        seen[key] = true;
        cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        let w = 0, h = 0;
        for (const c of cells) { w = Math.max(w, c[0] + 1); h = Math.max(h, c[1] + 1); }
        list.push({ cells, w, h, key });
      }
    }
    return list;
  });
  const ORIENT_TOTAL = ORIENTS.reduce((a, o) => a + o.length, 0);

  /** 回転・反転の状態から向きの番号を引く */
  function orientIndexOf(piece, rot, flip) {
    const key = cellsKey(transformCells(PIECE_DEFS[piece].cells, rot, flip));
    const list = ORIENTS[piece];
    for (let i = 0; i < list.length; i++) if (list[i].key === key) return i;
    return -1;
  }

  // ===== 乱数（?seed= で固定できるように） =====
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ===== 席（誰がどの色を動かすか） =====
  /**
   * 席の設定から、色ごとの持ち主と操作をつくる。
   * setup = { count: 2|3|4, players: [{ name, type:'human'|'cpu', level:'easy'|'normal'|'hard' } ×4] }
   * 戻り値 players[i] = { name, type, level, colors:[...], ranked }、colorOwner[c] = players の番号
   */
  function buildSeats(setup) {
    const count = setup.count;
    const src = setup.players;
    const pick = (i) => ({ name: src[i].name, type: src[i].type, level: src[i].level || 'normal' });
    let players;
    if (count === 2) {
      players = [Object.assign(pick(0), { colors: [0, 2], ranked: true }),
        Object.assign(pick(1), { colors: [1, 3], ranked: true })];
    } else if (count === 3) {
      players = [0, 1, 2].map((i) => Object.assign(pick(i), { colors: [i], ranked: true }));
      players.push({ name: 'おじゃま役', type: 'cpu', level: 'easy', colors: [3], ranked: false, obstacle: true });
    } else {
      players = [0, 1, 2, 3].map((i) => Object.assign(pick(i), { colors: [i], ranked: true }));
    }
    const colorOwner = [0, 0, 0, 0];
    players.forEach((p, i) => p.colors.forEach((c) => { colorOwner[c] = i; }));
    return { players, colorOwner };
  }

  // ===== 局面 =====
  function newGame(setup, rng) {
    const seats = buildSeats(setup);
    const random = rng || Math.random;
    const first = setup.randomFirst ? Math.floor(random() * COLOR_COUNT) : 0;
    return {
      board: new Uint8Array(CELL_COUNT),
      cellMove: new Int16Array(CELL_COUNT).fill(-1), // そのマスを置いた手の番号（描画で同じピースを見分ける）
      remaining: [0, 1, 2, 3].map(() => new Uint8Array(PIECES_PER_COLOR).fill(1)),
      placed: [0, 0, 0, 0],
      lastPiece: [-1, -1, -1, -1],
      out: [false, false, false, false],
      outOrder: [],
      blocked: [0, 0, 0, 0], // 対局中に消した相手の使える角の合計（かべ職人型）
      history: [],
      players: seats.players,
      colorOwner: seats.colorOwner,
      turn: first,
      firstColor: first,
      over: false,
    };
  }
  function cloneState(s) {
    return {
      board: s.board.slice(), cellMove: s.cellMove.slice(),
      remaining: s.remaining.map((r) => r.slice()),
      placed: s.placed.slice(), lastPiece: s.lastPiece.slice(), out: s.out.slice(),
      outOrder: s.outOrder.slice(), blocked: s.blocked.slice(), history: s.history.slice(),
      players: s.players, colorOwner: s.colorOwner,
      turn: s.turn, firstColor: s.firstColor, over: s.over,
    };
  }
  function idxOf(x, y) { return y * BOARD_SIZE + x; }
  function cornerIdx(color) { return idxOf(START_CORNERS[color][0], START_CORNERS[color][1]); }
  function inBoard(x, y) { return x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE; }

  /** 上下左右に自分の色があるか */
  function touchesOwnEdge(board, v, x, y) {
    return (x > 0 && board[idxOf(x - 1, y)] === v) || (x < BOARD_SIZE - 1 && board[idxOf(x + 1, y)] === v) ||
      (y > 0 && board[idxOf(x, y - 1)] === v) || (y < BOARD_SIZE - 1 && board[idxOf(x, y + 1)] === v);
  }
  /** ななめに自分の色があるか */
  function touchesOwnCorner(board, v, x, y) {
    return (x > 0 && y > 0 && board[idxOf(x - 1, y - 1)] === v) ||
      (x < BOARD_SIZE - 1 && y > 0 && board[idxOf(x + 1, y - 1)] === v) ||
      (x > 0 && y < BOARD_SIZE - 1 && board[idxOf(x - 1, y + 1)] === v) ||
      (x < BOARD_SIZE - 1 && y < BOARD_SIZE - 1 && board[idxOf(x + 1, y + 1)] === v);
  }

  // ===== 置ける判定 =====
  const REASON_TEXT = {
    out: '盤の外です',
    overlap: 'ほかのピースと重なっています',
    corner: '最初は自分の隅（★）を覆ってください',
    edge: '自分の色と辺がくっついています',
    nocorner: '自分の色と角でつながっていません',
  };
  /**
   * 絶対座標のマス [[x,y],...] を color が置けるか。
   * 戻り値 { ok, reason（REASON_TEXT のキー）, bad:[[x,y],...]（×を出すマス） }
   */
  function checkCells(state, color, cells) {
    const board = state.board, v = color + 1;
    const outCells = cells.filter((c) => !inBoard(c[0], c[1]));
    if (outCells.length) return { ok: false, reason: 'out', bad: outCells };
    const overlap = cells.filter((c) => board[idxOf(c[0], c[1])] !== 0);
    if (overlap.length) return { ok: false, reason: 'overlap', bad: overlap };
    if (state.placed[color] === 0) {
      const [cx, cy] = START_CORNERS[color];
      const covers = cells.some((c) => c[0] === cx && c[1] === cy);
      return covers ? { ok: true, reason: null, bad: [] } : { ok: false, reason: 'corner', bad: [] };
    }
    const edge = cells.filter((c) => touchesOwnEdge(board, v, c[0], c[1]));
    if (edge.length) return { ok: false, reason: 'edge', bad: edge };
    if (!cells.some((c) => touchesOwnCorner(board, v, c[0], c[1]))) return { ok: false, reason: 'nocorner', bad: [] };
    return { ok: true, reason: null, bad: [] };
  }
  /** 手 {piece, orient, x, y} のマス（絶対座標）*/
  function moveCells(move) {
    return ORIENTS[move.piece][move.orient].cells.map((c) => [c[0] + move.x, c[1] + move.y]);
  }
  function isLegalMove(state, color, move) {
    if (!state.remaining[color][move.piece]) return false;
    return checkCells(state, color, moveCells(move)).ok;
  }

  // ===== 使える角 =====
  function isAnchor(state, color, idx) {
    const board = state.board;
    if (board[idx] !== 0) return false;
    if (state.placed[color] === 0) return idx === cornerIdx(color);
    const x = idx % BOARD_SIZE, y = (idx / BOARD_SIZE) | 0, v = color + 1;
    return touchesOwnCorner(board, v, x, y) && !touchesOwnEdge(board, v, x, y);
  }
  /** その色の使える角（マス番号の配列） */
  function anchorList(state, color) {
    const list = [];
    if (state.placed[color] === 0) {
      const c = cornerIdx(color);
      if (state.board[c] === 0) list.push(c);
      return list;
    }
    for (let i = 0; i < CELL_COUNT; i++) if (isAnchor(state, color, i)) list.push(i);
    return list;
  }

  // ===== 候補手の生成 =====
  const forbidden = new Uint8Array(CELL_COUNT); // 1＝置けないマス（埋まっている・自分の色と辺で接する）
  const seenStamp = new Uint32Array(PIECES_PER_COLOR * 8 * CELL_COUNT);
  let seenCounter = 0;
  function buildForbidden(state, color) {
    const board = state.board, v = color + 1;
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const i = idxOf(x, y);
        forbidden[i] = (board[i] !== 0 || touchesOwnEdge(board, v, x, y)) ? 1 : 0;
      }
    }
  }
  function fitsAt(cells, ox, oy) {
    for (let k = 0; k < cells.length; k++) {
      if (forbidden[(cells[k][1] + oy) * BOARD_SIZE + cells[k][0] + ox]) return false;
    }
    return true;
  }
  /**
   * 置ける手をすべて（または limit 件まで）返す。各手は { piece, orient, x, y }。
   * 使える角ごとに、残りピース×向き×ピースの各マスを角に合わせた位置を試す（同じ置き方は除く）。
   * opts.piece を指定するとそのピースだけ。
   * opts.bigFirst（limit で打ち切るとき用）：大きいピースから、角は opts.rng で混ぜた順に作る
   *   （角の番号順だと左上の角ばかりになるため）。
   */
  function generateMoves(state, color, opts) {
    const limit = (opts && opts.limit) || Infinity;
    const onlyPiece = opts && opts.piece != null ? opts.piece : -1;
    const moves = [];
    const anchors = anchorList(state, color);
    if (!anchors.length) return moves;
    buildForbidden(state, color);
    const stamp = ++seenCounter;
    const rem = state.remaining[color];
    if (opts && opts.bigFirst) {
      if (opts.rng) shuffleInPlace(anchors, opts.rng);
      for (let p = PIECES_PER_COLOR - 1; p >= 0; p--) {
        if (!rem[p] || (onlyPiece >= 0 && p !== onlyPiece)) continue;
        for (let a = 0; a < anchors.length; a++) {
          if (addMovesAt(moves, anchors[a], p, stamp, limit)) return moves;
        }
      }
      return moves;
    }
    for (let a = 0; a < anchors.length; a++) {
      for (let p = 0; p < PIECES_PER_COLOR; p++) {
        if (!rem[p] || (onlyPiece >= 0 && p !== onlyPiece)) continue;
        if (addMovesAt(moves, anchors[a], p, stamp, limit)) return moves;
      }
    }
    return moves;
  }
  /** 角 anchor にピース p のどれかのマスを合わせた置き方を moves に足す。limit に届いたら true */
  function addMovesAt(moves, anchor, p, stamp, limit) {
    const ax = anchor % BOARD_SIZE, ay = (anchor / BOARD_SIZE) | 0;
    const list = ORIENTS[p];
    for (let o = 0; o < list.length; o++) {
      const ori = list[o];
      for (let k = 0; k < ori.cells.length; k++) {
        const ox = ax - ori.cells[k][0], oy = ay - ori.cells[k][1];
        if (ox < 0 || oy < 0 || ox + ori.w > BOARD_SIZE || oy + ori.h > BOARD_SIZE) continue;
        const key = ((p * 8 + o) * BOARD_SIZE + oy) * BOARD_SIZE + ox;
        if (seenStamp[key] === stamp) continue;
        seenStamp[key] = stamp;
        if (!fitsAt(ori.cells, ox, oy)) continue;
        moves.push({ piece: p, orient: o, x: ox, y: oy });
        if (moves.length >= limit) return true;
      }
    }
    return false;
  }
  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function hasAnyMove(state, color) {
    return generateMoves(state, color, { limit: 1 }).length > 0;
  }
  /** 使える角のうち、残りピースのどれかが置ける角の数（つよいの先読みで使う） */
  function countUsableAnchors(state, color) {
    const anchors = anchorList(state, color);
    if (!anchors.length) return 0;
    buildForbidden(state, color);
    const rem = state.remaining[color];
    let count = 0;
    for (let a = 0; a < anchors.length; a++) {
      const ax = anchors[a] % BOARD_SIZE, ay = (anchors[a] / BOARD_SIZE) | 0;
      let found = false;
      for (let p = 0; p < PIECES_PER_COLOR && !found; p++) {
        if (!rem[p]) continue;
        const list = ORIENTS[p];
        for (let o = 0; o < list.length && !found; o++) {
          const ori = list[o];
          for (let k = 0; k < ori.cells.length; k++) {
            const ox = ax - ori.cells[k][0], oy = ay - ori.cells[k][1];
            if (ox < 0 || oy < 0 || ox + ori.w > BOARD_SIZE || oy + ori.h > BOARD_SIZE) continue;
            if (fitsAt(ori.cells, ox, oy)) { found = true; break; }
          }
        }
      }
      if (found) count++;
    }
    return count;
  }

  /**
   * 「のびしろ」：使える角ごとに、そこに入るいちばん大きい残りピースのマス数を足したもの（÷5）。
   * 1マスしか入らない角は 0.2、5マスが入る角は 1。つよいの先読みで使う。
   */
  function mobilityScore(state, color) {
    const anchors = anchorList(state, color);
    if (!anchors.length) return 0;
    buildForbidden(state, color);
    const rem = state.remaining[color];
    let sum = 0;
    for (let a = 0; a < anchors.length; a++) {
      const ax = anchors[a] % BOARD_SIZE, ay = (anchors[a] / BOARD_SIZE) | 0;
      let found = 0;
      for (let p = PIECES_PER_COLOR - 1; p >= 0 && !found; p--) {
        if (!rem[p]) continue;
        const list = ORIENTS[p];
        for (let o = 0; o < list.length && !found; o++) {
          const ori = list[o];
          for (let k = 0; k < ori.cells.length; k++) {
            const ox = ax - ori.cells[k][0], oy = ay - ori.cells[k][1];
            if (ox < 0 || oy < 0 || ox + ori.w > BOARD_SIZE || oy + ori.h > BOARD_SIZE) continue;
            if (fitsAt(ori.cells, ox, oy)) { found = PIECE_SIZES[p]; break; }
          }
        }
      }
      sum += found / 5;
    }
    return sum;
  }

  // ===== 手を進める =====
  /** 盤に置く（手番は進めない）。消した相手の使える角も数える */
  function applyMove(state, color, move) {
    const cells = moveCells(move);
    const owner = state.colorOwner[color];
    let blocked = 0;
    for (let oc = 0; oc < COLOR_COUNT; oc++) {
      if (oc === color || state.out[oc] || state.colorOwner[oc] === owner) continue;
      for (const c of cells) if (isAnchor(state, oc, idxOf(c[0], c[1]))) blocked++;
    }
    state.blocked[color] += blocked;
    const moveNo = state.history.length;
    for (const c of cells) {
      const i = idxOf(c[0], c[1]);
      state.board[i] = color + 1;
      state.cellMove[i] = moveNo;
    }
    state.remaining[color][move.piece] = 0;
    state.placed[color]++;
    state.lastPiece[color] = move.piece;
    state.history.push({ color, piece: move.piece, orient: move.orient, x: move.x, y: move.y });
  }
  /** from の次の「おわり」でない色（自分自身も含めて一周）。全色おわりなら -1 */
  function nextActiveColor(state, from) {
    for (let k = 1; k <= COLOR_COUNT; k++) {
      const c = (from + k) % COLOR_COUNT;
      if (!state.out[c]) return c;
    }
    return -1;
  }
  function advanceTurn(state) {
    const c = nextActiveColor(state, state.turn);
    if (c < 0) state.over = true;
    else state.turn = c;
  }
  /** 手番の色が置いて、次の色へ */
  function playMove(state, move) {
    applyMove(state, state.turn, move);
    advanceTurn(state);
  }
  /**
   * 手番のはじめに呼ぶ。置ける手がなければ自動でパス（その色は「おわり」）。
   * 戻り値 { type:'play'|'pass'|'end', color }
   */
  function resolveTurn(state) {
    if (state.over) return { type: 'end', color: -1 };
    const color = state.turn;
    if (hasAnyMove(state, color)) return { type: 'play', color };
    state.out[color] = true;
    state.outOrder.push(color);
    advanceTurn(state);
    return { type: 'pass', color };
  }

  // ===== 点数 =====
  function scoreColor(state, color) {
    let remaining = 0;
    for (let p = 0; p < PIECES_PER_COLOR; p++) if (state.remaining[color][p]) remaining += PIECE_SIZES[p];
    let bonus = 0;
    if (state.placed[color] === PIECES_PER_COLOR) {
      bonus = BONUS_ALL_PLACED;
      if (state.lastPiece[color] === MONO_PIECE) bonus += BONUS_LAST_MONO;
    }
    return { remaining, bonus, total: remaining + bonus };
  }
  /** プレイヤーごとの成績と順位（同点は同順位。おじゃま役は rank=null） */
  function computeResults(state) {
    const colorScores = [0, 1, 2, 3].map((c) => scoreColor(state, c));
    const players = state.players.map((p, i) => {
      const r = { index: i, name: p.name, type: p.type, level: p.level, colors: p.colors, ranked: p.ranked, remaining: 0, bonus: 0, total: 0, rank: null };
      for (const c of p.colors) { r.remaining += colorScores[c].remaining; r.bonus += colorScores[c].bonus; r.total += colorScores[c].total; }
      return r;
    });
    const ranked = players.filter((p) => p.ranked);
    for (const p of ranked) p.rank = 1 + ranked.filter((q) => q.total < p.total).length;
    const order = players.slice().sort((a, b) => {
      if (a.ranked !== b.ranked) return a.ranked ? -1 : 1;
      return a.total - b.total || a.index - b.index;
    });
    return { colorScores, players, order };
  }

  // ===== 称号 =====
  const TITLES = [
    { id: 'perfect', name: 'かんぺき型', hint: '21個ぜんぶ置いて、最後を「つぶ」（1マス）にする' },
    { id: 'allplaced', name: 'ぜんぶ置き型', hint: '21個ぜんぶ置く' },
    { id: 'journey', name: '長旅型', hint: '向かいの隅のすぐ近くまで陣地をのばす' },
    { id: 'center', name: 'まんなか型', hint: '盤のまんなか 8×8 に 14マス以上' },
    { id: 'wall', name: 'かべ職人型', hint: '相手の使える角をいちばん多く（25以上）ふさぐ' },
    { id: 'rim', name: 'ふちどり型', hint: '盤のふちに 20マス以上' },
    { id: 'spread', name: 'ひろがり型', hint: '陣地を囲む長方形を 250マス以上に広げる' },
    { id: 'fort', name: 'とりで型', hint: '自分の隅の近くにしっかりまとまる' },
    { id: 'island', name: 'はなれ島型', hint: 'どの型にも当てはまらない、中くらいの陣地' },
    { id: 'tenacious', name: 'ねばり型', hint: '最後まで置きつづけた色になる' },
  ];
  function cheb(ax, ay, bx, by) { return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); }
  /** 1色の陣地から称号（ねばり型以外）を決める */
  function judgeTitle(state, color) {
    const T = TITLE_RULES;
    if (state.placed[color] === PIECES_PER_COLOR) {
      return state.lastPiece[color] === MONO_PIECE ? 'perfect' : 'allplaced';
    }
    const v = color + 1;
    const [sx, sy] = START_CORNERS[color];
    const [fx, fy] = START_CORNERS[(color + 2) % COLOR_COUNT];
    let total = 0, center = 0, rim = 0, near = 0, journey = false;
    let minX = BOARD_SIZE, minY = BOARD_SIZE, maxX = -1, maxY = -1;
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (state.board[idxOf(x, y)] !== v) continue;
        total++;
        if (cheb(x, y, fx, fy) <= T.journeyDist) journey = true;
        if (x >= T.centerMin && x <= T.centerMax && y >= T.centerMin && y <= T.centerMax) center++;
        if (x === 0 || y === 0 || x === BOARD_SIZE - 1 || y === BOARD_SIZE - 1) rim++;
        if (cheb(x, y, sx, sy) <= T.fortDist) near++;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    if (journey) return 'journey';
    if (center >= T.centerCount) return 'center';
    const maxBlocked = Math.max.apply(null, state.blocked);
    if (state.blocked[color] >= T.wallMin && state.blocked[color] >= maxBlocked) return 'wall';
    if (rim >= T.rimCount) return 'rim';
    if (total > 0 && (maxX - minX + 1) * (maxY - minY + 1) >= T.spreadArea) return 'spread';
    if (total > 0 && near / total >= T.fortRatio) return 'fort';
    return 'island';
  }
  /** プレイヤーの称号：いちばん成績の良い色で判定。ねばり型は別に追加 */
  function playerTitles(state, playerIndex) {
    const p = state.players[playerIndex];
    let best = p.colors[0];
    for (const c of p.colors) if (scoreColor(state, c).total < scoreColor(state, best).total) best = c;
    const lastOut = state.outOrder[state.outOrder.length - 1];
    return { main: judgeTitle(state, best), color: best, tenacious: state.over && p.colors.indexOf(lastOut) >= 0 };
  }

  // ===== CPU =====
  const pieceMark = new Uint32Array(CELL_COUNT);
  const visitMark = new Uint32Array(CELL_COUNT);
  let markCounter = 0;
  function popcount4(b) { return (b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1) + ((b >> 3) & 1); }

  /** 残りピース（except を除く）のいちばん小さいマス数。残っていなければ 0 */
  function smallestSize(rem, except) {
    // PIECE_DEFS はマス数の小さい順に並んでいる
    for (let p = 0; p < PIECES_PER_COLOR; p++) if (rem[p] && p !== except) return PIECE_SIZES[p];
    return 0;
  }
  /** (x,y) のマスが、仮に置いたピース（pieceMark が pm のマス）も含めて「置けないマス」か */
  function blockedCell(board, v, pm, x, y) {
    if (!inBoard(x, y)) return true;
    const n = idxOf(x, y);
    if (board[n] !== 0 || pieceMark[n] === pm) return true;
    return edgeOwnOrPiece(board, v, pm, x, y);
  }
  /**
   * 角 (x,y) に、残りピースのうちいちばん小さいマス数のどれか（except を除く）が入るか。
   * pm は仮に置いたピースの印（なければ -1）。角そのものが空いていて辺で接しないことは呼ぶ側で確かめてある。
   */
  function smallestFitsAnchor(board, v, pm, x, y, rem, except) {
    const size = smallestSize(rem, except);
    if (size === 0) return false;
    if (size === 1) return true;
    for (let p = 0; p < PIECES_PER_COLOR; p++) {
      if (!rem[p] || p === except || PIECE_SIZES[p] !== size) continue;
      const list = ORIENTS[p];
      for (let o = 0; o < list.length; o++) {
        const cells = list[o].cells;
        for (let k = 0; k < cells.length; k++) {
          const ox = x - cells[k][0], oy = y - cells[k][1];
          let ok = true;
          for (let j = 0; j < cells.length && ok; j++) {
            if (j !== k && blockedCell(board, v, pm, ox + cells[j][0], oy + cells[j][1])) ok = false;
          }
          if (ok) return true;
        }
      }
    }
    return false;
  }
  /**
   * 評価の下ごしらえ：全色の使える角（ビット）と、相手・味方の区別。
   * 下位4ビット＝「その色の残りの最小ピースが入る角」（評価で数えるのはこちら）、上位4ビット＝角そのもの。
   */
  function buildEvalContext(state, color) {
    const anchorBits = new Uint8Array(CELL_COUNT);
    let oppMask = 0, allyMask = 0;
    const owner = state.colorOwner[color];
    for (let c = 0; c < COLOR_COUNT; c++) {
      if (state.out[c]) continue;
      const rem = state.remaining[c], v = c + 1;
      for (const i of anchorList(state, c)) {
        anchorBits[i] |= (16 << c);
        const x = i % BOARD_SIZE, y = (i / BOARD_SIZE) | 0;
        if (state.placed[c] === 0 || smallestFitsAnchor(state.board, v, -1, x, y, rem, -1)) anchorBits[i] |= (1 << c);
      }
      if (c === color) continue;
      if (state.colorOwner[c] === owner) allyMask |= (1 << c);
      else oppMask |= (1 << c);
    }
    return { anchorBits, oppMask, allyMask, myBit: 1 << color, myRawBit: 16 << color };
  }
  /** 1手の評価（design.md の式） */
  function evaluateMove(state, ctx, color, move, W) {
    const cells = ORIENTS[move.piece][move.orient].cells;
    const board = state.board, v = color + 1, bits = ctx.anchorBits;
    const pm = ++markCounter;
    let block = 0, ally = 0, sumX = 0, sumY = 0;
    for (const c of cells) {
      const i = idxOf(c[0] + move.x, c[1] + move.y);
      pieceMark[i] = pm;
      block += popcount4(bits[i] & ctx.oppMask);
      ally += popcount4(bits[i] & ctx.allyMask);
      sumX += c[0] + move.x; sumY += c[1] + move.y;
    }
    // 自分の使える角の増減：ピースのマスと、その上下左右にあった角は消える
    const lostMark = ++markCounter;
    let lost = 0;
    for (const c of cells) {
      const x = c[0] + move.x, y = c[1] + move.y;
      for (let d = 0; d < 5; d++) {
        const nx = x + DX5[d], ny = y + DY5[d];
        if (!inBoard(nx, ny)) continue;
        const n = idxOf(nx, ny);
        if (visitMark[n] === lostMark) continue;
        visitMark[n] = lostMark;
        if (bits[n] & ctx.myBit) lost++;
      }
    }
    // ななめのマスに新しい角が生まれる（置いたあとの残りの最小ピースが入る角だけ数える）
    const gainMark = ++markCounter;
    const rem = state.remaining[color];
    let gained = 0;
    for (const c of cells) {
      const x = c[0] + move.x, y = c[1] + move.y;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIAG_X[d], ny = y + DIAG_Y[d];
        if (!inBoard(nx, ny)) continue;
        const n = idxOf(nx, ny);
        if (visitMark[n] === gainMark || visitMark[n] === lostMark) continue;
        visitMark[n] = gainMark;
        if (board[n] !== 0 || pieceMark[n] === pm || (bits[n] & ctx.myRawBit)) continue;
        if (edgeOwnOrPiece(board, v, pm, nx, ny)) continue;
        if (!smallestFitsAnchor(board, v, pm, nx, ny, rem, move.piece)) continue;
        gained++;
      }
    }
    let score = W.size * cells.length + W.my * (gained - lost) + W.block * block - W.ally * ally;
    if (state.placed[color] < CENTER_PHASE_MOVES) {
      const n = cells.length;
      score += W.center * (1 - cheb(sumX / n, sumY / n, BOARD_CENTER, BOARD_CENTER) / 10);
    }
    if (HARD_PIECE_FLAGS[move.piece]) score += W.hard;
    return score;
  }
  const DX5 = [0, 1, -1, 0, 0], DY5 = [0, 0, 0, 1, -1];
  const DIAG_X = [1, 1, -1, -1], DIAG_Y = [1, -1, 1, -1];
  function edgeOwnOrPiece(board, v, pm, x, y) {
    for (let d = 1; d < 5; d++) {
      const nx = x + DX5[d], ny = y + DY5[d];
      if (!inBoard(nx, ny)) continue;
      const n = idxOf(nx, ny);
      if (board[n] === v || pieceMark[n] === pm) return true;
    }
    return false;
  }
  /** 候補手に評価をつけて高い順に並べる */
  function rankMoves(state, color, moves, W) {
    const ctx = buildEvalContext(state, color);
    const scored = moves.map((m) => ({ move: m, score: evaluateMove(state, ctx, color, m, W) }));
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }
  function chooseEasy(moves, rng) {
    if (rng() < CPU_PARAMS.EASY_RANDOM_RATE) return moves[Math.floor(rng() * moves.length)];
    let total = 0;
    for (const m of moves) total += PIECE_SIZES[m.piece] * PIECE_SIZES[m.piece];
    let r = rng() * total;
    for (const m of moves) {
      r -= PIECE_SIZES[m.piece] * PIECE_SIZES[m.piece];
      if (r < 0) return m;
    }
    return moves[moves.length - 1];
  }
  function chooseNormal(scored, rng) {
    const probs = CPU_PARAMS.NORMAL_TOP_PROBS;
    const n = Math.min(probs.length, scored.length);
    let total = 0;
    for (let i = 0; i < n; i++) total += probs[i];
    let r = rng() * total;
    for (let i = 0; i < n; i++) {
      r -= probs[i];
      if (r < 0) return scored[i].move;
    }
    return scored[0].move;
  }
  /** つよい：上位 HARD_TOP_N 手を、次の自分の番まで他の色を進めて比べる */
  function chooseHard(state, color, scored, rng, now) {
    const t0 = now();
    const top = scored.slice(0, CPU_PARAMS.HARD_TOP_N);
    let best = null, bestScore = -Infinity, ties = 0;
    for (const cand of top) {
      if (now() - t0 > CPU_PARAMS.HARD_TIME_LIMIT_MS) return { move: scored[0].move, cut: true };
      const sim = cloneState(state);
      applyMove(sim, color, cand.move);
      for (let k = 1; k < COLOR_COUNT; k++) {
        const oc = (color + k) % COLOR_COUNT;
        if (sim.out[oc]) continue;
        // 打ち切るときは大きいピースから・角は混ぜた順に作る（番号順だと左上の角ばかりになる）
        const replies = generateMoves(sim, oc, { limit: CPU_PARAMS.HARD_REPLY_CAP, bigFirst: true, rng });
        if (!replies.length) continue;
        applyMove(sim, oc, rankMoves(sim, oc, replies, WEIGHTS.normal)[0].move);
      }
      // 角の数そのままだと「1マスしか入らない角」も同じに数えて小さいピースを先に使いがちになるので、
      // 入るピースの大きさで重みをつける（強さのテストで ふつうに勝ち越せなかったための調整）
      const final = cand.score + CPU_PARAMS.HARD_MOBILITY_W * mobilityScore(sim, color);
      if (final > bestScore) { best = cand.move; bestScore = final; ties = 1; }
      else if (final === bestScore && rng() * (++ties) < 1) best = cand.move;
    }
    return { move: best, cut: false };
  }
  const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /**
   * CPU の1手を選ぶ。level = 'easy' | 'normal' | 'hard'
   * 戻り値 { move（置けないときは null）, ms（計算時間）, alternatives（考える演出用の別の候補）, cut }
   */
  function chooseCpuMove(state, color, level, rng, nowFn) {
    const now = nowFn || defaultNow;
    const random = rng || Math.random;
    const t0 = now();
    const moves = generateMoves(state, color);
    if (!moves.length) return { move: null, ms: now() - t0, alternatives: [], cut: false };
    let move, cut = false, alternatives;
    if (level === 'easy') {
      move = chooseEasy(moves, random);
      alternatives = [moves[Math.floor(random() * moves.length)], moves[Math.floor(random() * moves.length)]];
    } else {
      const scored = rankMoves(state, color, moves, WEIGHTS[level === 'hard' ? 'hard' : 'normal']);
      if (level === 'hard') {
        const r = chooseHard(state, color, scored, random, now);
        move = r.move; cut = r.cut;
      } else {
        move = chooseNormal(scored, random);
      }
      alternatives = scored.slice(0, 6).map((s) => s.move).filter((m) => m !== move).slice(0, 2);
    }
    return { move, ms: now() - t0, alternatives, cut };
  }

  return {
    BOARD_SIZE, CELL_COUNT, COLOR_COUNT, PIECES_PER_COLOR, START_CORNERS, BONUS_ALL_PLACED, BONUS_LAST_MONO,
    CENTER_PHASE_MOVES, HARD_PIECES, CPU_PARAMS, WEIGHTS, TITLE_RULES, PIECE_DEFS, PIECE_SIZES, ORIENTS, ORIENT_TOTAL,
    TOTAL_CELLS_PER_COLOR, MONO_PIECE, REASON_TEXT, TITLES,
    transformCells, orientIndexOf, makeRng, buildSeats, newGame, cloneState, idxOf, inBoard,
    checkCells, moveCells, isLegalMove, isAnchor, anchorList, generateMoves, hasAnyMove, countUsableAnchors, mobilityScore,
    applyMove, playMove, advanceTurn, nextActiveColor, resolveTurn, scoreColor, computeResults,
    judgeTitle, playerTitles, chooseCpuMove, rankMoves,
  };
});
