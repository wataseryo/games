// はじけ鳳仙花 — 盤面ロジック（DOM に依存しない純粋な処理）
// ブラウザでは window.HHLogic、Node では module.exports として使う。
(function (root) {
  'use strict';

  // ===== 盤の大きさ =====
  const COLS = 6;
  const VISIBLE_ROWS = 12;
  const HIDDEN_ROWS = 3;                       // 盤の上の見えない「空」の段
  const ROWS = VISIBLE_ROWS + HIDDEN_ROWS;     // y=0 が一番上
  const PIECE_LEN = 3;                         // 房は縦3つ
  const SPAWN_X = 2;
  const SPAWN_Y = HIDDEN_ROWS - (PIECE_LEN - 1); // 房の下端が見える一番上の段に来る
  const MIN_POP = 3;                           // はじけるのに必要な数

  // ===== スコア =====
  // かたまり1つの基本点 = 大きさ × 10 × (1 + 0.05 × (大きさ − 3))
  //   大きさに「ほぼ比例」で、大きく育てると1個あたり少しだけ得（3個=30, 9個=117, 18個=315, 26個=559）
  const SCORE_PER_FRUIT = 10;
  const SIZE_BONUS = 0.05;                     // 3個を超えた1個ごとの割り増し
  // 連鎖倍率は三角数（1, 3, 6, 10, 15, 21, 28, …）で強く伸ばす
  //   3つずつの3連鎖=300点 > 9個1回=117点、3つずつの4連鎖=600点 ≧ 26個1回=559点
  const SIMUL_BONUS = 0.5;                     // 同時にはじけたかたまり1つ増えるごと

  // ===== 難しさ =====
  const MAX_NO_RIPE = 4;                       // 熟れた実なしが続いてよい房の数
  const DOUBLE_RIPE_RATE = 0.1;
  const SHELL_RATE = 0.1;

  // ===== 完成版で足したもの =====
  const CLEAR_BONUS = 1000;                    // まっさら（2連鎖以上の連鎖で盤が空）ボーナス
  const CLEAR_MIN_CHAIN = 2;                   // まっさらに必要な連鎖数（1連鎖・単発の消去では入らない）
  const DAILY_SEED_MIX = 0x5EED4A2B;           // 日付シードを混ぜる定数（変えると全員の今日の庭が変わる）
  // じっくり系の房番号による難しさの境目（1始まり）
  const PIECE_STAGE_4COLORS = 9;               // 9房目から4色
  const PIECE_STAGE_SPECIAL = 26;              // 26房目から殻・熟れた実2つ

  // ---- 乱数（シード付き、テストで再現できるように）----
  function createRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- 実と盤 ----
  // 実: { c: 色番号, r: 熟れた実か, s: 殻の実か, fy: 落下演出の開始段（演出用・null可）}
  function makeFruit(color, ripe, shell) {
    return { c: color, r: !!ripe, s: !!shell, fy: null };
  }

  function createBoard() {
    const board = [];
    for (let y = 0; y < ROWS; y++) {
      const row = [];
      for (let x = 0; x < COLS; x++) row.push(null);
      board.push(row);
    }
    return board;
  }

  function cloneBoard(board) {
    return board.map(row => row.map(f => (f ? { c: f.c, r: f.r, s: f.s, fy: null } : null)));
  }

  // テスト用: 文字列から盤を作る。'.'=空、R/Y/B/P=ふつう、小文字=熟れた実、#=殻(中は色0)
  const COLOR_CHARS = 'RYBP';
  function boardFromRows(rows) {
    const board = createBoard();
    const offset = ROWS - rows.length;
    rows.forEach((line, i) => {
      for (let x = 0; x < COLS; x++) {
        const ch = line[x] || '.';
        if (ch === '.') continue;
        if (ch === '#') { board[offset + i][x] = makeFruit(0, false, true); continue; }
        const up = ch.toUpperCase();
        board[offset + i][x] = makeFruit(COLOR_CHARS.indexOf(up), ch !== up, false);
      }
    });
    return board;
  }

  function isInside(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  // ---- 房 ----
  function makePiece(fruits) {
    return { fruits: fruits }; // [上, 中, 下]
  }

  // 色の順番を巡回で入れ替える（上→中、中→下、下→上）
  function cyclePiece(piece) {
    const f = piece.fruits;
    piece.fruits = [f[2], f[0], f[1]];
    return piece;
  }

  function canPlace(board, x, y) {
    if (x < 0 || x >= COLS) return false;
    for (let i = 0; i < PIECE_LEN; i++) {
      const yy = y + i;
      if (yy < 0 || yy >= ROWS) return false;
      if (board[yy][x]) return false;
    }
    return true;
  }

  function landingY(board, x, y) {
    let ly = y;
    while (canPlace(board, x, ly + 1)) ly++;
    return ly;
  }

  function placePiece(board, piece, x, y) {
    for (let i = 0; i < PIECE_LEN; i++) {
      const f = piece.fruits[i];
      board[y + i][x] = f;
    }
  }

  // ---- 重力 ----
  // 浮いた実を下に詰める。動いた実には fy（元の段）を記録し、最大落下段数を返す。
  function applyGravity(board) {
    let maxDrop = 0;
    for (let x = 0; x < COLS; x++) {
      let write = ROWS - 1;
      for (let y = ROWS - 1; y >= 0; y--) {
        const f = board[y][x];
        if (!f) continue;
        if (write !== y) {
          board[write][x] = f;
          board[y][x] = null;
          f.fy = y;
          maxDrop = Math.max(maxDrop, write - y);
        }
        write--;
      }
    }
    return maxDrop;
  }

  function clearFallMarks(board) {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) if (board[y][x]) board[y][x].fy = null;
    }
  }

  // ---- つながり ----
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // 同じ色でつながったかたまりを全部返す（殻の実はつながらない）
  function findGroups(board) {
    const seen = createBoard();
    const groups = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const f = board[y][x];
        if (!f || f.s || seen[y][x]) continue;
        groups.push(floodGroup(board, seen, x, y));
      }
    }
    return groups;
  }

  function floodGroup(board, seen, sx, sy) {
    const color = board[sy][sx].c;
    const cells = [];
    let ripeCount = 0;
    const stack = [[sx, sy]];
    seen[sy][sx] = true;
    while (stack.length) {
      const [x, y] = stack.pop();
      cells.push([x, y]);
      if (board[y][x].r) ripeCount++;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (!isInside(nx, ny) || seen[ny][nx]) continue;
        const n = board[ny][nx];
        if (!n || n.s || n.c !== color) continue;
        seen[ny][nx] = true;
        stack.push([nx, ny]);
      }
    }
    return { color: color, cells: cells, ripeCount: ripeCount };
  }

  // はじけるかたまり（熟れた実を含み3つ以上）と、ひびが入る殻の実を返す
  function findPops(board) {
    const groups = findGroups(board).filter(g => g.ripeCount > 0 && g.cells.length >= MIN_POP);
    const cracks = [];
    const crackSeen = {};
    for (const g of groups) {
      for (const [x, y] of g.cells) {
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy;
          if (!isInside(nx, ny)) continue;
          const n = board[ny][nx];
          const key = ny * COLS + nx;
          if (n && n.s && !crackSeen[key]) { crackSeen[key] = true; cracks.push([nx, ny]); }
        }
      }
    }
    return { groups: groups, cracks: cracks };
  }

  function applyPops(board, pops) {
    for (const g of pops.groups) for (const [x, y] of g.cells) board[y][x] = null;
    for (const [x, y] of pops.cracks) if (board[y][x]) board[y][x].s = false;
  }

  // ---- スコア ----
  function chainMultiplier(chain) {
    return chain * (chain + 1) / 2;
  }

  function groupBase(size) {
    return size * SCORE_PER_FRUIT * (1 + SIZE_BONUS * Math.max(0, size - MIN_POP));
  }

  function stepScore(groups, chain) {
    if (!groups.length) return 0;
    let base = 0;
    for (const g of groups) base += groupBase(g.cells.length);
    const simul = 1 + SIMUL_BONUS * (groups.length - 1);
    return Math.round(base * chainMultiplier(chain) * simul);
  }

  // 連鎖を最後まで一気に解く（テスト・先読み用）
  function resolveAll(board) {
    const steps = [];
    let total = 0;
    applyGravity(board);
    for (let chain = 1; ; chain++) {
      const pops = findPops(board);
      if (!pops.groups.length) break;
      const score = stepScore(pops.groups, chain);
      total += score;
      steps.push({ chain: chain, groups: pops.groups, score: score });
      applyPops(board, pops);
      applyGravity(board);
    }
    clearFallMarks(board);
    return { steps: steps, totalScore: total };
  }

  // ---- 盤の状態 ----
  function isOverflow(board) {
    for (let y = 0; y < HIDDEN_ROWS; y++) {
      for (let x = 0; x < COLS; x++) if (board[y][x]) return true;
    }
    return false;
  }

  // 「あと1つでそろう」熟れた実（大きさ2のかたまりにいる）の位置キー集合
  function nearReadyRipes(board) {
    const keys = new Set();
    for (const g of findGroups(board)) {
      if (g.ripeCount > 0 && g.cells.length === MIN_POP - 1) {
        for (const [x, y] of g.cells) if (board[y][x].r) keys.add(y * COLS + x);
      }
    }
    return keys;
  }

  // 房をここに落としたら、1段目ではじける実の位置キー集合（2段目以降は出さない）
  function previewFirstPops(board, piece, x, y) {
    const keys = new Set();
    if (!canPlace(board, x, y)) return { landY: -1, keys: keys };
    const ly = landingY(board, x, y);
    const sim = cloneBoard(board);
    placePiece(sim, makePiece(piece.fruits.map(f => makeFruit(f.c, f.r, f.s))), x, ly);
    const pops = findPops(sim);
    for (const g of pops.groups) for (const [cx, cy] of g.cells) keys.add(cy * COLS + cx);
    return { landY: ly, keys: keys };
  }

  // ---- 難しさ ----
  function difficultyAt(t) {
    // 熟れた実は 0〜30秒で 2.5房に1つ、30秒からは3房に1つ（勝手にはじけすぎないよう、企画書より少し少なめ）
    if (t < 30) return { level: 1, interval: 0.9, colors: 3, ripeEvery: 2.5, special: false };
    if (t < 60) return { level: 2, interval: 0.8, colors: 4, ripeEvery: 3, special: false };
    if (t < 180) return { level: 3, interval: 0.7, colors: 4, ripeEvery: 3, special: false };
    const steps = Math.floor((t - 180) / 30);
    const interval = Math.max(0.4, 0.5 - 0.025 * steps);
    return { level: 4 + steps, interval: interval, colors: 4, ripeEvery: 3, special: true };
  }

  // じっくり系: 房の番号（1始まり）で難しさを決める。時間に依存しないので、同じシードなら同じ並びになる
  function difficultyByPiece(n) {
    if (n < PIECE_STAGE_4COLORS) return { level: 1, interval: 0, colors: 3, ripeEvery: 2.5, special: false };
    if (n < PIECE_STAGE_SPECIAL) return { level: 2, interval: 0, colors: 4, ripeEvery: 3, special: false };
    return { level: 3, interval: 0, colors: 4, ripeEvery: 3, special: true };
  }

  // ---- まっさら判定（見える部分＋空の段がすべて空）----
  function isBoardEmpty(board) {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) if (board[y][x]) return false;
    }
    return true;
  }

  // ---- 今日の庭 ----
  // 端末のローカル日付 → YYYYMMDD の数値
  function dateKey(date) {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  }
  // YYYYMMDD の前日（月・年またぎ対応）
  function prevDateKey(key) {
    const d = new Date(Math.floor(key / 10000), Math.floor(key / 100) % 100 - 1, key % 100);
    d.setDate(d.getDate() - 1);
    return dateKey(d);
  }
  // 日付からシードを作る。YYYYMMDD を定数と XOR し、近い日付でも並びが大きく変わるよう軽く混ぜる
  function dailySeed(date) {
    let h = (dateKey(date) ^ DAILY_SEED_MIX) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h || 1;
  }

  // ---- 房の生成 ----
  function createPieceGenerator(rng) {
    let sinceRipe = 0;
    return function nextPiece(diff) {
      const fruits = [];
      for (let i = 0; i < PIECE_LEN; i++) {
        fruits.push(makeFruit(Math.floor(rng() * diff.colors), false, false));
      }
      const wantRipe = sinceRipe >= MAX_NO_RIPE || rng() < 1 / diff.ripeEvery;
      if (wantRipe) {
        sinceRipe = 0;
        const a = Math.floor(rng() * PIECE_LEN);
        fruits[a].r = true;
        if (diff.special && rng() < DOUBLE_RIPE_RATE) fruits[(a + 1 + Math.floor(rng() * 2)) % PIECE_LEN].r = true;
      } else {
        sinceRipe++;
      }
      avoidSelfPop(fruits, diff.colors);
      if (diff.special && rng() < SHELL_RATE) {
        const candidates = [0, 1, 2].filter(i => !fruits[i].r);
        if (candidates.length) fruits[candidates[Math.floor(rng() * candidates.length)]].s = true;
      }
      return makePiece(fruits);
    };
  }

  // 房だけで即はじける（同じ色3つ＋熟れた実）組み合わせは出さない。置き場所を考えずにはじけるのを防ぐ
  function avoidSelfPop(fruits, colors) {
    const same = fruits.every(f => f.c === fruits[0].c);
    if (!same || !fruits.some(f => f.r)) return;
    const i = fruits.findIndex(f => !f.r);
    if (i >= 0) fruits[i].c = (fruits[i].c + 1) % colors;
    else fruits[1].c = (fruits[1].c + 1) % colors; // 3つとも熟れた実（今は出ないが念のため）
  }

  const api = {
    COLS, ROWS, VISIBLE_ROWS, HIDDEN_ROWS, PIECE_LEN, SPAWN_X, SPAWN_Y, MIN_POP,
    createRng, makeFruit, createBoard, cloneBoard, boardFromRows, isInside,
    makePiece, cyclePiece, canPlace, landingY, placePiece,
    applyGravity, clearFallMarks, findGroups, findPops, applyPops,
    chainMultiplier, groupBase, stepScore, resolveAll,
    isOverflow, nearReadyRipes, previewFirstPops,
    difficultyAt, createPieceGenerator,
    CLEAR_BONUS, CLEAR_MIN_CHAIN, difficultyByPiece, isBoardEmpty, dateKey, prevDateKey, dailySeed
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HHLogic = api;
})(typeof window !== 'undefined' ? window : this);
