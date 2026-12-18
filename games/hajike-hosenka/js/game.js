// はじけ鳳仙花 — 1プレイの進行（落下・着地・はじけ・連鎖・スコア・モード）。DOM に依存しない。
// 画面や音は、game.events に積まれた出来事を main.js が取り出して鳴らす・描く。
(function (root) {
  'use strict';
  const L = (typeof module !== 'undefined' && module.exports) ? require('./logic.js') : root.HHLogic;

  // ===== 調整用の数値 =====
  const TUNING = {
    LOCK_DELAY: 0.45,       // 着地後に動かせる「あそび」の秒数
    MAX_LOCK_RESETS: 8,     // あそびを延ばせる回数
    SOFT_INTERVAL: 0.04,    // 速く落とすときの1マスの秒数
    SOFT_LOCK_SPEED: 3,     // 速く落とし中は、あそびが何倍速で減るか
    SETTLE_PER_ROW: 0.05,   // 実が1段落ちる演出の秒数
    SETTLE_MIN: 0.08,
    POP_DURATION: 0.42,     // はじける演出の秒数（この間は次へ進まない）
    POP_DURATION_LONG_CHAIN: 0.36, // 長い連鎖のはじけ演出（LONG_CHAIN_FROM 連鎖目以降）
    LONG_CHAIN_FROM: 5,
    POP_DURATION_VERY_LONG: 0.3,   // さらに長い連鎖（VERY_LONG_CHAIN_FROM 連鎖目以降）。10連鎖が間延びしないよう見た目のテンポだけ詰める
    VERY_LONG_CHAIN_FROM: 7,
    HITSTOP_CHAIN: 4,       // この連鎖数以上で、はじける前に「ため」を入れる
    HITSTOP_SEC: 0.04,
    SPAWN_DELAY: 0.06,      // 落ち着いてから次の房が出るまで
    REPLAY_LEAD: 0.7,       // リプレイで房を見せてから置くまでの秒数
    DROP_POINTS_PER_ROW: 1, // 速く／一気に落としたときのおまけ点（とことんのみ）
    NEXT_COUNT: 2           // 予告の数（全モード共通）
  };

  // ===== モード =====
  //   gravity: 時間で落ちるか / pieceLimit: 房の数（0 = 無制限）/ diff: 難しさを時間で決めるか房番号で決めるか
  const MODES = {
    endless:  { gravity: true,  pieceLimit: 0,  diff: 'time'  },
    zen:      { gravity: false, pieceLimit: 50, diff: 'piece' },
    daily:    { gravity: false, pieceLimit: 40, diff: 'piece' },
    tutorial: { gravity: false, pieceLimit: 1,  diff: 'piece' }, // 遊び方（固定の盤と房）
    replay:   { gravity: false, pieceLimit: 1,  diff: 'piece' }  // 最大連鎖のリプレイ
  };

  // N連鎖目のはじけ演出の秒数（見た目のテンポだけ。得点には関係しない）
  function popDuration(chain) {
    if (chain >= TUNING.VERY_LONG_CHAIN_FROM) return TUNING.POP_DURATION_VERY_LONG;
    if (chain >= TUNING.LONG_CHAIN_FROM) return TUNING.POP_DURATION_LONG_CHAIN;
    return TUNING.POP_DURATION;
  }

  function clonePiece(piece) {
    return L.makePiece(piece.fruits.map(f => L.makeFruit(f.c, f.r, f.s)));
  }

  // opts: { mode, seed, board, pieces, snapshot }。数値だけ渡すと「とことん」のシード扱い（試作との互換）
  function createGame(opts) {
    if (opts == null || typeof opts === 'number') opts = { mode: 'endless', seed: opts };
    const modeName = MODES[opts.mode] ? opts.mode : 'endless';
    const mode = MODES[modeName];
    const seed = opts.seed == null ? (Date.now() & 0x7fffffff) : opts.seed;
    const rng = L.createRng(seed);
    const gen = L.createPieceGenerator(rng);
    const fixedPieces = opts.pieces ? opts.pieces.map(clonePiece) : null;
    let generated = 0;     // 作った房の数（房番号の難しさに使う）

    const g = {
      mode: modeName,
      gravity: mode.gravity,
      pieceLimit: mode.pieceLimit,
      seed: seed,
      board: opts.board ? L.cloneBoard(opts.board) : L.createBoard(),
      time: 0,
      score: 0,
      chain: 0,            // いま進行中の連鎖数
      chainScore: 0,       // いま進行中の連鎖で入った点
      maxChain: 0,
      maxGroup: 0,
      maxSimul: 0,         // 同時にはじけたかたまりの最大数
      popped: 0,           // はじけた実の総数
      multiChains: 0,      // 2連鎖以上が起きた回数
      clears: 0,           // まっさら回数
      cracks: 0,           // ひびが入った殻の数
      piecesUsed: 0,
      level: 0,
      endReason: '',       // 'overflow' / 'finish'
      phase: 'fall',       // fall / settle / hitstop / pop / spawnWait / replayLead / over / finish
      phaseT: 0,
      phaseDur: 0,
      piece: null, px: 0, py: 0,
      gravT: 0, lockT: 0, lockResets: 0, soft: false, canFall: true,
      next: [],
      popping: [],         // はじけ演出中の実 { x, y, fruit }
      pendingPops: null,   // ヒットストップ明けにはじけるもの
      pendingSnap: null,   // いま置いた房のリプレイ用記録
      bestChainSnapshot: null,
      preview: { landY: -1, keys: new Set() },
      nearReady: new Set(),
      events: []
    };

    function emit(type, data) {
      const e = data || {};
      e.type = type;
      g.events.push(e);
    }

    function setPhase(name, dur) {
      g.phase = name;
      g.phaseT = 0;
      g.phaseDur = dur;
    }

    // ---- 房の供給 ----
    function produce() {
      if (fixedPieces) return fixedPieces.length ? fixedPieces.shift() : null;
      if (mode.pieceLimit && generated >= mode.pieceLimit) return null;
      generated++;
      const diff = mode.diff === 'time' ? L.difficultyAt(g.time) : L.difficultyByPiece(generated);
      return gen(diff);
    }

    function fillNext() {
      while (g.next.length < TUNING.NEXT_COUNT) {
        const p = produce();
        if (!p) break;
        g.next.push(p);
      }
    }

    // ---- 房を出す ----
    function spawn() {
      g.piece = g.next.shift() || null;
      fillNext();
      g.px = L.SPAWN_X;
      g.py = L.SPAWN_Y;
      g.gravT = 0; g.lockT = 0; g.lockResets = 0;
      if (!g.piece) { finish(); return; }
      g.piecesUsed++;
      if (!L.canPlace(g.board, g.px, g.py)) { gameOver(); return; }
      setPhase('fall', 0);
      refreshPreview();
      if (mode.diff === 'piece' && (modeName === 'zen' || modeName === 'daily')) checkPieceLevelUp();
      emit('spawn');
    }

    // じっくり系: 房番号で難しさの段が変わった瞬間を知らせる
    function checkPieceLevelUp() {
      const d = L.difficultyByPiece(g.piecesUsed);
      if (d.level === g.level) return;
      const prev = L.difficultyByPiece(Math.max(1, g.piecesUsed - 1));
      if (g.level > 0) emit('levelUp', { kind: d.colors !== prev.colors ? 'colors' : 'special', level: d.level });
      g.level = d.level;
    }

    // とことん: 経過時間で難しさの段が変わった瞬間を知らせる
    function checkTimeLevelUp() {
      const d = L.difficultyAt(g.time);
      if (d.level === g.level) return;
      if (g.level > 0) {
        const prev = L.difficultyAt(Math.max(0, g.time - 1));
        const kind = d.colors !== prev.colors ? 'colors' : (d.special && !prev.special ? 'special' : 'speed');
        // 速さが下限で止まった後も段だけは進むので、実際に速くなった時だけ知らせる
        if (kind !== 'speed' || d.interval !== prev.interval) emit('levelUp', { kind: kind, level: d.level });
      }
      g.level = d.level;
    }

    function refreshPreview() {
      g.preview = g.piece ? L.previewFirstPops(g.board, g.piece, g.px, g.py) : { landY: -1, keys: new Set() };
      g.canFall = g.piece ? L.canPlace(g.board, g.px, g.py + 1) : false;
    }

    // ---- 操作 ----
    function afterPieceChanged() {
      refreshPreview();
      if (mode.gravity && !g.canFall && g.lockResets < TUNING.MAX_LOCK_RESETS) {
        g.lockT = 0;
        g.lockResets++;
      }
    }

    function canControl() { return g.phase === 'fall' && !!g.piece; }

    function move(dx) {
      if (!canControl()) return false;
      if (!L.canPlace(g.board, g.px + dx, g.py)) { emit('blocked', { dx: dx }); return false; }
      g.px += dx;
      afterPieceChanged();
      emit('move', { dx: dx });
      return true;
    }

    function swap() {
      if (!canControl()) return false;
      L.cyclePiece(g.piece);
      afterPieceChanged();
      emit('swap');
      return true;
    }

    // 速く落とす（じっくり系には無い）
    function setSoft(on) { g.soft = mode.gravity && !!on; }

    // 一気に落とす。じっくり系ではこれが「置く」
    function hardDrop() {
      if (!canControl()) return false;
      const ly = L.landingY(g.board, g.px, g.py);
      const rows = ly - g.py;
      if (mode.gravity) g.score += rows * TUNING.DROP_POINTS_PER_ROW;
      g.py = ly;
      emit('hardDrop', { x: g.px, rows: rows, place: !mode.gravity });
      lock();
      return true;
    }

    // ---- 落下（とことんのみ）----
    function fallInterval() {
      const base = L.difficultyAt(g.time).interval;
      return g.soft ? Math.min(TUNING.SOFT_INTERVAL, base) : base;
    }

    function updateFall(dt) {
      if (!mode.gravity) return;
      const interval = fallInterval();
      if (g.canFall) {
        g.lockT = 0;
        g.gravT += dt;
        while (g.gravT >= interval && g.canFall) {
          g.gravT -= interval;
          g.py++;
          if (g.soft) g.score += TUNING.DROP_POINTS_PER_ROW;
          g.canFall = L.canPlace(g.board, g.px, g.py + 1);
        }
        if (!g.canFall) { g.gravT = 0; refreshPreview(); }
      } else {
        g.lockT += dt * (g.soft ? TUNING.SOFT_LOCK_SPEED : 1);
        if (g.lockT >= TUNING.LOCK_DELAY) lock();
      }
    }

    function lock() {
      // リプレイ用に「置く直前の盤と房」を残す（1房に1回だけの生成）
      g.pendingSnap = { board: L.cloneBoard(g.board), piece: clonePiece(g.piece), x: g.px, y: g.py, chain: 0, score: 0 };
      L.placePiece(g.board, g.piece, g.px, g.py);
      emit('land', { x: g.px, y: g.py + L.PIECE_LEN - 1 });
      g.piece = null;
      g.chain = 0;
      g.chainScore = 0;
      refreshPreview();
      checkPops();
    }

    // ---- はじけと連鎖 ----
    function checkPops() {
      const pops = L.findPops(g.board);
      if (!pops.groups.length) { finishResolution(); return; }
      g.chain++;
      if (g.chain >= TUNING.HITSTOP_CHAIN) {
        g.pendingPops = pops;
        setPhase('hitstop', TUNING.HITSTOP_SEC);
        emit('hitstop', { chain: g.chain });
        return;
      }
      doPop(pops);
    }

    function doPop(pops) {
      const gained = L.stepScore(pops.groups, g.chain);
      g.score += gained;
      g.chainScore += gained;
      g.maxChain = Math.max(g.maxChain, g.chain);
      g.maxSimul = Math.max(g.maxSimul, pops.groups.length);
      let count = 0, biggest = 0;
      g.popping.length = 0;
      for (const grp of pops.groups) {
        biggest = Math.max(biggest, grp.cells.length);
        count += grp.cells.length;
        for (const [x, y] of grp.cells) g.popping.push({ x: x, y: y, fruit: g.board[y][x] });
      }
      g.maxGroup = Math.max(g.maxGroup, biggest);
      g.popped += count;
      g.cracks += pops.cracks.length;
      L.applyPops(g.board, pops);
      const dur = popDuration(g.chain);
      setPhase('pop', dur);
      emit('pop', {
        chain: g.chain, count: count, groups: pops.groups.length, biggest: biggest,
        gained: gained, cells: g.popping.slice(), cracks: pops.cracks, dur: dur
      });
    }

    function startSettle(maxDrop) {
      if (maxDrop <= 0) { checkPops(); return; }
      setPhase('settle', Math.max(TUNING.SETTLE_MIN, maxDrop * TUNING.SETTLE_PER_ROW));
    }

    function finishResolution() {
      g.nearReady = L.nearReadyRipes(g.board);
      if (g.chain > 0) onChainEnd();
      if (L.isOverflow(g.board)) { gameOver(); return; }
      if (mode.pieceLimit && g.piecesUsed >= mode.pieceLimit) { finish(); return; }
      setPhase('spawnWait', TUNING.SPAWN_DELAY);
    }

    function onChainEnd() {
      if (g.chain >= 2) g.multiChains++;
      emit('chainEnd', { chain: g.chain, total: g.chainScore });
      recordSnapshot();
      // まっさら: 2連鎖以上の連鎖で盤が空になった時だけ（1連鎖・単発の消去では入らない）
      if (g.chain >= L.CLEAR_MIN_CHAIN && L.isBoardEmpty(g.board)) {
        g.score += L.CLEAR_BONUS;
        g.clears++;
        emit('allClear', { bonus: L.CLEAR_BONUS });
      }
    }

    // 今回の最大連鎖を超えたら、その房を置く直前の盤を残す（同点なら最初のもの）
    function recordSnapshot() {
      const best = g.bestChainSnapshot;
      if (!g.pendingSnap || (best && best.chain >= g.chain)) return;
      g.pendingSnap.chain = g.chain;
      g.pendingSnap.score = g.chainScore;
      g.bestChainSnapshot = g.pendingSnap;
    }

    function gameOver() {
      g.phase = 'over';
      g.endReason = 'overflow';
      g.piece = null;
      emit('gameover', { score: g.score });
    }

    function finish() {
      g.phase = 'finish';
      g.endReason = 'finish';
      g.piece = null;
      emit('finish', { score: g.score });
    }

    function isEnded() { return g.phase === 'over' || g.phase === 'finish'; }

    // ---- 毎フレーム ----
    function update(dt) {
      if (isEnded()) return;
      g.time += dt;
      if (mode.diff === 'time') checkTimeLevelUp();
      if (g.phase === 'fall') { updateFall(dt); return; }
      g.phaseT += dt;
      if (g.phaseT < g.phaseDur) return;
      if (g.phase === 'settle') { L.clearFallMarks(g.board); checkPops(); }
      else if (g.phase === 'hitstop') { const p = g.pendingPops; g.pendingPops = null; doPop(p); }
      else if (g.phase === 'pop') { g.popping.length = 0; startSettle(L.applyGravity(g.board)); }
      else if (g.phase === 'spawnWait') spawn();
      else if (g.phase === 'replayLead') lock();
    }

    // 落下中の房の表示用の縦位置（なめらかに見せるための小数込み）
    function pieceVisualY() {
      if (!g.piece || !mode.gravity || !g.canFall) return g.py;
      return g.py + Math.min(1, g.gravT / fallInterval());
    }

    // 残り房数（手に持っている房も含む）。無制限なら -1
    function piecesLeft() {
      if (!mode.pieceLimit) return -1;
      return Math.max(0, mode.pieceLimit - g.piecesUsed + (g.piece ? 1 : 0));
    }

    g.move = move;
    g.swap = swap;
    g.setSoft = setSoft;
    g.hardDrop = hardDrop;
    g.update = update;
    g.isEnded = isEnded;
    g.piecesLeft = piecesLeft;
    g.pieceVisualY = pieceVisualY;
    g.settleProgress = function () { return g.phase === 'settle' ? Math.min(1, g.phaseT / g.phaseDur) : 1; };
    g.popProgress = function () { return g.phase === 'pop' ? Math.min(1, g.phaseT / g.phaseDur) : 1; };
    g.lockRatio = function () { return (!mode.gravity || g.canFall) ? 0 : Math.min(1, g.lockT / TUNING.LOCK_DELAY); };

    if (opts.snapshot) startReplay(opts.snapshot);
    else { fillNext(); spawn(); }

    // リプレイ: 残しておいた盤と房を置き直し、同じ演出テンポで解く
    function startReplay(snap) {
      g.board = L.cloneBoard(snap.board);
      g.piece = clonePiece(snap.piece);
      g.px = snap.x;
      g.py = snap.y;
      g.piecesUsed = 1;
      refreshPreview();
      setPhase('replayLead', TUNING.REPLAY_LEAD);
    }

    return g;
  }

  const api = { createGame: createGame, TUNING: TUNING, MODES: MODES, popDuration: popDuration };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HHGame = api;
})(typeof window !== 'undefined' ? window : this);
