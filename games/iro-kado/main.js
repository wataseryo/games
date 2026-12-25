/*
 * いろかど：画面・入力・音・進行
 *   ルール判定と CPU は rules.js（IroRules）、保存は storage.js（IroStorage）。
 *   描画は「描画」の節、効果音は Sfx にまとめてある（見た目・音の仕上げはそこを触る）。
 */
(function () {
  'use strict';
  const R = window.IroRules;
  const S = window.IroStorage;

  // ===== 調整用の定数 =====
  const COLORS = ['#2F6FDB', '#F2B400', '#E0483E', '#1E9E74'];
  const COLOR_NAMES = ['あお', 'きいろ', 'あか', 'みどり'];
  const LEVEL_NAMES = { easy: 'やさしい', normal: 'ふつう', hard: 'つよい' };
  const LEVEL_RANK = { easy: 0, normal: 1, hard: 2 };
  const TITLE_IDS = R.TITLES.map((t) => t.id);
  const PASS_BANNER_MS = 1200;
  const PASS_BANNER_FAST_MS = 450;   // 人の色がぜんぶ「おわり」になったあとの早回しのパス表示
  const REASON_SHOW_MS = 2000;
  const PLACE_FLASH_MS = 250;
  const RESULT_DELAY_MS = 600;       // 最後の手のあと結果カードを出すまで
  /** CPU の最短の考える間（計算時間を含む）[強さ][速さ] */
  const CPU_THINK_MS = {
    easy: { normal: 500, fast: 200 },
    normal: { normal: 700, fast: 250 },
    hard: { normal: 900, fast: 300 },
  };
  const NEAR_MISS_GAP = 5;
  const MAX_DT_MS = 100;             // 大きすぎる dt は切る
  const WHEEL_STEP_MS = 120;         // ホイール回転の間引き
  const TOUCH_LIFT_CELLS = 1.5;      // タッチのとき指の少し上に出す
  const PIECE_ALPHA = 0.85;          // ピースのすきとおり具合
  const ANCHOR_ALPHA = 0.35;
  const ANCHOR_STRONG_ALPHA = 0.85;
  const LOGICAL = { landscape: { w: 1280, h: 720 }, portrait: { w: 720, h: 1280 } };
  /** 画面の割り付け（論理座標） */
  const LAYOUTS = {
    landscape: {
      board: { x: 320, y: 44, size: 640 },
      turnLabelY: 22, reasonY: 703,
      seats: { x: 24, y: 70, w: 270, h: 88, gap: 10, dir: 'col' },
      tray: { x: 985, y: 62, cols: 3, rows: 7, slotW: 92, slotH: 86, cell: 14, labelY: 50 },
    },
    portrait: {
      board: { x: 40, y: 56, size: 640 },
      turnLabelY: 26, reasonY: 716,
      seats: { x: 40, y: 732, w: 154, h: 82, gap: 8, dir: 'row' },
      tray: { x: 40, y: 846, cols: 7, rows: 3, slotW: 91, slotH: 118, cell: 14, labelY: 836 },
    },
  };
  const STYLE = {
    bg: '#F4F5F7', board: '#FFFFFF', grid: '#E3E6EA', frame: '#B9C0C9',
    boardShadow: 'rgba(30, 40, 60, 0.13)', boardShadowBlur: 36, boardShadowY: 8,
    ink: '#2A2F36', inkSoft: '#6B7380', invalid: '#D9443A', invalidFill: '#9AA1AB',
    font: 'system-ui, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif',
    trayDone: '#DDE1E6',             // 使ったピース・対局後のトレイの枠
  };
  /** 演出（見た目・手ざわり）の調整用。ルールや進行の時間には影響しない */
  const FX = {
    settleFrom: 1.07, settleDip: 0.97, settleDipAt: 0.45, // 置いた瞬間：少し浮いた大きさ→沈む→もとへ（PLACE_FLASH_MS の間）
    placeGlow: 0.38,          // 置いた瞬間の白い光の強さ（すぐ消える）
    rippleMs: 420, rippleGrow: 0.16, rippleAlpha: 0.45, // 置いたピースの外周がひろがって消える輪
    rotPopMs: 120, rotPopFrom: 0.88,                    // 回転・反転のときの小さな伸び縮み
    shakeMs: 240, shakeCells: 0.16,                     // 置けないときのプレビューの横ゆれ
    anchorPopMs: 200, anchorStaggerMs: 160,             // 使える角の点がぽっと出る
    anchorRing: 0.3, anchorBreathMs: 1600,              // 持っているピースが置ける角の輪（ゆっくり明暗。点滅はさせない）
    turnSweepMs: 360, turnFadeMs: 240,                  // 手番が変わったときの帯と文字
    turnChimeDelayMs: 140,                              // 人の番になったときの合図の音（置く音のあと）
    bannerInMs: 220, bannerOutMs: 220,
    endSweepMs: 1000, endSweepWidth: 0.12, endSweepAlpha: 0.32, // 終局：光が盤をななめに通る
    trayLiftSpeed: 14, trayLiftScale: 0.08,             // トレイのホバー（追いつく速さ/秒・ふくらみ）
    trayIdleAlpha: 0.7,                                 // 人の番でないときのトレイの濃さ
    particleMax: 48, confettiCount: 26, particleGravity: 900, particleLifeMs: 1000, // 「ぜんぶ置けました！」の紙ふぶき
  };

  // ===== URL の指定（?seed= 乱数固定、?test=1 自己テスト） =====
  const params = new URLSearchParams(location.search);
  const seedParam = params.get('seed');
  const rng = R.makeRng(seedParam != null ? Number(seedParam) : (Math.random() * 2 ** 31) | 0);

  // ===== 保存 =====
  const store = S.createStore(S.browserBackend());
  const DEFAULT_SETUP = {
    count: 2,
    players: [
      { name: 'あなた', type: 'human', level: 'normal' },
      { name: 'プレイヤー2', type: 'cpu', level: 'normal' },
      { name: 'プレイヤー3', type: 'cpu', level: 'normal' },
      { name: 'プレイヤー4', type: 'cpu', level: 'normal' },
    ],
    speed: 'normal', marks: false, randomFirst: false,
  };
  function loadSetup() {
    const saved = store.read(S.KEYS.settings, null);
    const s = JSON.parse(JSON.stringify(DEFAULT_SETUP));
    if (saved && typeof saved === 'object') {
      if ([2, 3, 4].indexOf(saved.count) >= 0) s.count = saved.count;
      if (Array.isArray(saved.players)) {
        saved.players.slice(0, 4).forEach((p, i) => {
          if (!p) return;
          if (typeof p.name === 'string' && p.name.trim()) s.players[i].name = p.name.slice(0, 10);
          if (p.type === 'human' || p.type === 'cpu') s.players[i].type = p.type;
          if (LEVEL_NAMES[p.level]) s.players[i].level = p.level;
        });
      }
      if (saved.speed === 'fast') s.speed = 'fast';
      s.marks = !!saved.marks;
      s.randomFirst = !!saved.randomFirst;
    }
    return s;
  }

  /** 演出だけの状態（遊びの判定には使わない。乱数も Math.random で、対局の乱数を消費しない） */
  function newFxState() {
    return {
      ripple: { moveNo: -1, t: 0 },
      rotT: 0, shakeT: 0,
      turnT: 0, anchorT: 0,
      endT: -1,
      trayColor: 0,
      trayLift: new Float32Array(R.PIECES_PER_COLOR),
      lastOwner: -1,
      particles: [],
      cursor: '',
    };
  }

  // ===== アプリの状態 =====
  const app = {
    screen: 'title',        // title | setup | play | result
    paused: false,          // 一時停止（タブ非表示・メニュー・あそびかた）
    pauseScreen: false,
    setup: loadSetup(),
    hasSaved: store.read(S.KEYS.settings, null) != null,
    game: null,
    phase: 'idle',          // human | cpu | pass | over
    cpu: null,              // CPU の考え中 { color, level, thinkMs, elapsed, frames, result, path }
    flow: null,             // 次の段取りまでの待ち { wait, fn }
    held: null,             // 持っているピース
    preview: null,          // { cells, ok, reason, bad, x, y }
    pointer: { x: 0, y: 0, inside: false, type: 'mouse', down: false },
    hoverCell: null,        // { x, y }（盤の上のとき）
    turn: { color: -1, anchors: [], anchorMask: new Uint8Array(R.CELL_COUNT), anchorPieces: new Uint32Array(R.CELL_COUNT), placeable: new Uint8Array(R.PIECES_PER_COLOR) },
    remainCache: [89, 89, 89, 89],
    reason: { text: '', t: 0 },
    banner: { text: '', sub: '', t: 0, dur: PASS_BANNER_MS, color: 0, kind: 'pass' },
    flash: { moveNo: -1, t: 0 },
    fx: newFxState(),
    showAnchors: true,
    undo: [],
    undoEnabled: false,
    clock: 0,
    lastWheel: 0,
    result: null,
    passColor: -1,          // パス表示の間、上部と席に出す色（パスした色）
    gameNo: 0,              // 対局の番号（前の対局の遅れた処理を止めるため）
  };

  // ===== 効果音（Web Audio。最初の操作のあとに作る） =====
  const Sfx = {
    ctx: null, master: null, noiseBuf: null,
    muted: !!store.read(S.KEYS.mute, false),
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        // 重なって鳴っても割れないよう、やわらかいコンプレッサーを通す
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4;
        comp.attack.value = 0.003; comp.release.value = 0.15;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.3);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; }
    },
    setMuted(m) {
      this.muted = m;
      store.write(S.KEYS.mute, m);
      if (this.master) this.master.gain.value = m ? 0 : 1;
      updateMuteButton();
    },
    ready() { return this.ctx && !this.muted; },
    tone(freq, ms, type, vol, delayMs, slideTo) {
      if (!this.ready()) return;
      const t = this.ctx.currentTime + (delayMs || 0) / 1000, dur = ms / 1000;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise(ms, vol, filterType, filterFreq, delayMs) {
      if (!this.ready()) return;
      const t = this.ctx.currentTime + (delayMs || 0) / 1000, dur = ms / 1000;
      const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      src.buffer = this.noiseBuf;
      f.type = filterType; f.frequency.value = filterFreq;
      // ノイズの頭をばらす（同じ音のくり返しが機械的に聞こえないように）
      const off = Math.random() * (this.noiseBuf.duration - dur - 0.03);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.max(0, off)); src.stop(t + dur + 0.02);
    },
    /** ピッチのわずかなゆらぎ（±2%）。連打しても耳につきにくい */
    jitter() { return 1 + (Math.random() - 0.5) * 0.04; },
    pick() { this.tone(880 * this.jitter(), 45, 'sine', 0.1); this.tone(1320, 30, 'sine', 0.025, 10); },
    release() { this.tone(660, 45, 'sine', 0.07, 0, 560); },
    rotate(dir) {
      this.noise(18, 0.08, 'bandpass', dir < 0 ? 3400 : 4200);
      this.tone(dir < 0 ? 1568 : 1760, 22, 'sine', 0.022);
    },
    flip() { this.noise(26, 0.07, 'bandpass', 2800); this.tone(1318.5, 30, 'sine', 0.02, 0, 1760); },
    /** 「コトッ」：短いカチッ＋低めの胴鳴り＋小さな跳ね返り。大きいピースほど少し低く */
    place(size) {
      const f = (232 - size * 12) * this.jitter();
      this.noise(14, 0.2, 'bandpass', 2600);
      this.tone(f, 120, 'sine', 0.3, 0, f * 0.82);
      this.tone(f * 2.02, 45, 'triangle', 0.05);
      this.noise(10, 0.06, 'bandpass', 2200, 58);
      this.tone(f * 1.04, 50, 'sine', 0.07, 58, f * 0.9);
    },
    invalid() { this.tone(150, 70, 'triangle', 0.11, 0, 122); this.noise(24, 0.05, 'lowpass', 600); },
    pass() { this.tone(659.25, 170, 'triangle', 0.13); this.tone(523.25, 260, 'triangle', 0.13, 170); },
    /** 人の番になった合図（ごく小さく2音） */
    turn(delayMs) { this.tone(1046.5, 70, 'sine', 0.04, delayMs); this.tone(1568, 110, 'sine', 0.028, (delayMs || 0) + 70); },
    allPlaced() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 220, 'sine', 0.085, i * 80)); },
    end() {
      [261.63, 329.63, 392.0].forEach((f, i) => this.tone(f, 1100, 'triangle', 0.11, i * 90));
      this.tone(130.81, 1300, 'sine', 0.08, 0);
    },
    fanfare() { [784, 988, 1319].forEach((f, i) => this.tone(f, 260, 'sine', 0.1, i * 110)); this.tone(1568, 420, 'sine', 0.05, 330); },
  };

  // ===== 画面（Canvas）とスケーリング =====
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const view = { mode: 'landscape', scale: 1, offX: 0, offY: 0, dpr: 1, cssW: 0, cssH: 0 };
  let L = LAYOUTS.landscape;
  const boardBaseCache = { key: '', canvas: null, margin: 0, w: 0, h: 0 };
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    view.dpr = Math.min(window.devicePixelRatio || 1, 3);
    view.cssW = w; view.cssH = h;
    canvas.width = Math.round(w * view.dpr);
    canvas.height = Math.round(h * view.dpr);
    view.mode = h > w * 1.1 ? 'portrait' : 'landscape';
    L = LAYOUTS[view.mode];
    const lg = LOGICAL[view.mode];
    view.scale = Math.min(w / lg.w, h / lg.h);
    view.offX = (w - lg.w * view.scale) / 2;
    view.offY = (h - lg.h * view.scale) / 2;
    boardBaseCache.key = ''; // 盤の影の絵は大きさが変わったら作りなおす
  }
  /** 画面の拡大率（devicePixelRatio）が変わったとき（別のモニターへ移す・ブラウザの拡大）も作りなおす */
  function watchDpr() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    const onChange = () => { mq.removeEventListener ? mq.removeEventListener('change', onChange) : mq.removeListener(onChange); resize(); watchDpr(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  function toLogical(clientX, clientY) {
    return { x: (clientX - view.offX) / view.scale, y: (clientY - view.offY) / view.scale };
  }
  function toClient(lx, ly) {
    return { x: lx * view.scale + view.offX, y: ly * view.scale + view.offY };
  }
  function boardCell() { return L.board.size / R.BOARD_SIZE; }

  // ===== 色のしたごしらえ =====
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixRgb(rgb, target, t) {
    return 'rgb(' + rgb.map((v, i) => Math.round(v + (target[i] - v) * t)).join(',') + ')';
  }
  const COLOR_RGB = COLORS.map(hexToRgb);
  const COLOR_DARK = COLOR_RGB.map((c) => mixRgb(c, [0, 0, 0], 0.28));
  const COLOR_FAINT = COLOR_RGB.map((c) => 'rgba(' + c.join(',') + ',' + ANCHOR_ALPHA + ')');
  const COLOR_STRONG = COLOR_RGB.map((c) => 'rgba(' + c.join(',') + ',' + ANCHOR_STRONG_ALPHA + ')');
  const COLOR_GHOST = COLOR_RGB.map((c) => 'rgba(' + c.join(',') + ',0.22)');
  /** 1マスの絵（白い盤の上にすきとおった色＋左上から右下へのごく弱いツヤ）。色ごとに1回だけ作る */
  const TILE_PX = 64;
  function makeTile(rgb, alpha) {
    const c = document.createElement('canvas');
    c.width = c.height = TILE_PX;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(' + rgb.join(',') + ',' + alpha + ')';
    g.fillRect(0, 0, TILE_PX, TILE_PX);
    const grad = g.createLinearGradient(0, 0, TILE_PX, TILE_PX);
    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, TILE_PX, TILE_PX);
    return c;
  }
  // 盤の上のピース：白と混ぜた不透明の色（マスの継ぎ目が出ないように）。プレビューは本当に半透明
  const TILE_SOLID = COLOR_RGB.map((c) => makeTile(c.map((v) => Math.round(v * PIECE_ALPHA + 255 * (1 - PIECE_ALPHA))), 1));
  const TILE_PREVIEW = COLOR_RGB.map((c) => makeTile(c, 0.55));
  const TILE_INVALID = makeTile(hexToRgb(STYLE.invalidFill), 0.45);

  // ===== 描画 =====
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = STYLE.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!app.game) return;
    const k = view.scale * view.dpr;
    ctx.setTransform(k, 0, 0, k, view.offX * view.dpr, view.offY * view.dpr);
    drawBoardBase();
    drawPlacedPieces();
    drawStars();
    drawAnchors();
    drawCpuGhost();
    drawPreview();
    drawTurnLabel();
    drawSeats();
    drawTray();
    drawBanner();
    drawReason();
    drawFloatingHeld();
  }
  function hairline() { return 1 / view.scale; } // 画面上で 1px の線

  /** 白い盤＋下の影は重いぼかしなので、画面の大きさごとに1回だけ別の canvas に描いて使い回す */
  function boardBaseImage() {
    const b = L.board, k = view.scale * view.dpr;
    const key = view.mode + ':' + k.toFixed(4);
    if (boardBaseCache.key === key) return boardBaseCache;
    const m = STYLE.boardShadowBlur * 2 + STYLE.boardShadowY; // 影がはみ出す分の余白（論理座標）
    const c = boardBaseCache.canvas || document.createElement('canvas');
    c.width = Math.ceil((b.size + m * 2) * k);
    c.height = Math.ceil((b.size + m * 2) * k);
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.shadowColor = STYLE.boardShadow;
    g.shadowBlur = STYLE.boardShadowBlur * k;
    g.shadowOffsetY = STYLE.boardShadowY * k;
    g.fillStyle = STYLE.board;
    g.fillRect(m, m, b.size, b.size);
    Object.assign(boardBaseCache, { key, canvas: c, margin: m, w: c.width / k, h: c.height / k });
    return boardBaseCache;
  }
  function drawBoardBase() {
    const b = L.board, cell = boardCell();
    const img = boardBaseImage();
    ctx.drawImage(img.canvas, b.x - img.margin, b.y - img.margin, img.w, img.h);
    ctx.strokeStyle = STYLE.grid;
    ctx.lineWidth = hairline();
    ctx.beginPath();
    for (let i = 1; i < R.BOARD_SIZE; i++) {
      ctx.moveTo(b.x + i * cell, b.y); ctx.lineTo(b.x + i * cell, b.y + b.size);
      ctx.moveTo(b.x, b.y + i * cell); ctx.lineTo(b.x + b.size, b.y + i * cell);
    }
    ctx.stroke();
    ctx.strokeStyle = STYLE.frame;
    ctx.lineWidth = 1.5 * hairline();
    ctx.strokeRect(b.x, b.y, b.size, b.size);
  }

  function drawPlacedPieces() {
    const g = app.game, b = L.board, cell = boardCell(), N = R.BOARD_SIZE;
    const pad = hairline() * 0.6; // 継ぎ目が見えないよう少し重ねる
    // 置いた直後のピースは別に描く（沈む動きをつけるため）
    const anim = app.flash.t > 0 ? app.flash.moveNo : -1;
    for (let i = 0; i < R.CELL_COUNT; i++) {
      const v = g.board[i];
      if (!v || g.cellMove[i] === anim) continue;
      const x = b.x + (i % N) * cell, y = b.y + ((i / N) | 0) * cell;
      ctx.drawImage(TILE_SOLID[v - 1], x, y, cell + pad, cell + pad);
    }
    // ピースの外周：内側に明るい線、外に少し濃い縁（同じピースの境目は描かない）
    for (let c = 0; c < R.COLOR_COUNT; c++) {
      strokeBoardPieceEdges(c, 'rgba(255,255,255,0.55)', hairline(), 1.2, anim);
      strokeBoardPieceEdges(c, COLOR_DARK[c], 1.1, 0, anim);
    }
    if (app.setup.marks) drawColorMarks(anim);
    if (app.fx.endT >= 0) drawEndSweep();
    // 直前の手は細い枠で残す（沈む動きが終わってから）
    const last = g.history.length - 1;
    if (last >= 0 && app.phase !== 'over' && last !== anim) strokeMoveOutline(last, 'rgba(42,47,54,0.75)', 1.6);
    if (app.fx.ripple.t > 0) drawRipple();
    if (anim >= 0) drawSettlingMove(anim, 1 - app.flash.t / PLACE_FLASH_MS);
  }
  /** 置いた直後：少し浮いた大きさから「沈んで」もとの大きさに落ちつく。白い光がすっと引く */
  function drawSettlingMove(moveNo, p) {
    const h = app.game.history[moveNo];
    if (!h) return;
    const b = L.board, cell = boardCell();
    const cells = R.ORIENTS[h.piece][h.orient].cells, box = pieceBox(cells);
    const ox = b.x + h.x * cell, oy = b.y + h.y * cell;
    const cx = ox + box.w * cell / 2, cy = oy + box.h * cell / 2;
    const at = FX.settleDipAt;
    const s = p < at
      ? FX.settleFrom + (FX.settleDip - FX.settleFrom) * easeInQuad(p / at)
      : FX.settleDip + (1 - FX.settleDip) * easeOutCubic((p - at) / (1 - at));
    const lift = Math.max(0, s - 1) / (FX.settleFrom - 1); // 浮いている量 0〜1
    ctx.save();
    if (lift > 0) { // 盤に落ちる小さな影
      ctx.fillStyle = 'rgba(30,40,60,' + (0.16 * lift).toFixed(3) + ')';
      for (const c of cells) ctx.fillRect(ox + c[0] * cell + 2 * lift, oy + c[1] * cell + 3 * lift, cell, cell);
    }
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
    drawCellList(cells, ox, oy, cell, TILE_SOLID[h.color], COLOR_DARK[h.color], 1.1);
    if (app.setup.marks) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const c of cells) drawMark(h.color, ox + (c[0] + 0.5) * cell, oy + (c[1] + 0.5) * cell, cell * 0.2);
    }
    ctx.globalAlpha = FX.placeGlow * (1 - p);
    ctx.fillStyle = '#FFFFFF';
    for (const c of cells) ctx.fillRect(ox + c[0] * cell, oy + c[1] * cell, cell, cell);
    ctx.restore();
  }
  /** 置いたピースの外周が、ひとまわり広がりながら消える */
  function drawRipple() {
    const r = app.fx.ripple, h = app.game.history[r.moveNo];
    if (!h) return;
    const b = L.board, cell = boardCell();
    const cells = R.ORIENTS[h.piece][h.orient].cells, box = pieceBox(cells);
    const ox = b.x + h.x * cell, oy = b.y + h.y * cell;
    const cx = ox + box.w * cell / 2, cy = oy + box.h * cell / 2;
    const e = easeOutCubic(1 - r.t / FX.rippleMs);
    const s = 1 + FX.rippleGrow * e;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
    ctx.globalAlpha = FX.rippleAlpha * (1 - e);
    drawCellListEdgesOnly(cells, ox, oy, cell, COLORS[h.color], 1.6 / s);
    ctx.restore();
  }
  /** 終局：うすい光が左上から右下へ、置いたピースの上を1回だけ通る */
  function drawEndSweep() {
    const p = app.fx.endT / FX.endSweepMs;
    if (p > 1) return;
    const g = app.game, b = L.board, cell = boardCell(), N = R.BOARD_SIZE;
    const pos = p * (1 + 2 * FX.endSweepWidth) - FX.endSweepWidth;
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < R.CELL_COUNT; i++) {
      if (!g.board[i]) continue;
      const x = i % N, y = (i / N) | 0;
      const a = 1 - Math.abs((x + y) / (2 * (N - 1)) - pos) / FX.endSweepWidth;
      if (a <= 0) continue;
      ctx.globalAlpha = a * FX.endSweepAlpha;
      ctx.fillRect(b.x + x * cell, b.y + y * cell, cell, cell);
    }
    ctx.globalAlpha = 1;
  }
  /** 盤上の color のピースの外周の辺をなぞる（inset はマスの内側へのずらし、skipMove の手は描かない） */
  function strokeBoardPieceEdges(color, style, width, inset, skipMove) {
    const g = app.game, b = L.board, cell = boardCell(), N = R.BOARD_SIZE, v = color + 1;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < R.CELL_COUNT; i++) {
      if (g.board[i] !== v) continue;
      const cx = i % N, cy = (i / N) | 0, m = g.cellMove[i];
      if (m === skipMove) continue;
      const x = b.x + cx * cell, y = b.y + cy * cell;
      if (cy === 0 || g.cellMove[i - N] !== m) { ctx.moveTo(x, y + inset); ctx.lineTo(x + cell, y + inset); }
      if (cy === N - 1 || g.cellMove[i + N] !== m) { ctx.moveTo(x, y + cell - inset); ctx.lineTo(x + cell, y + cell - inset); }
      if (cx === 0 || g.cellMove[i - 1] !== m) { ctx.moveTo(x + inset, y); ctx.lineTo(x + inset, y + cell); }
      if (cx === N - 1 || g.cellMove[i + 1] !== m) { ctx.moveTo(x + cell - inset, y); ctx.lineTo(x + cell - inset, y + cell); }
    }
    ctx.stroke();
  }
  function strokeMoveOutline(moveNo, style, width) {
    const g = app.game, b = L.board, cell = boardCell(), N = R.BOARD_SIZE;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < R.CELL_COUNT; i++) {
      if (g.cellMove[i] !== moveNo) continue;
      const cx = i % N, cy = (i / N) | 0;
      const x = b.x + cx * cell, y = b.y + cy * cell;
      if (cy === 0 || g.cellMove[i - N] !== moveNo) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
      if (cy === N - 1 || g.cellMove[i + N] !== moveNo) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
      if (cx === 0 || g.cellMove[i - 1] !== moveNo) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
      if (cx === N - 1 || g.cellMove[i + 1] !== moveNo) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
    }
    ctx.stroke();
  }
  /** 色のしるし（色覚への配慮）：あお●・きいろ▲・あか■・みどり◆ */
  function drawColorMarks(skipMove) {
    const g = app.game, b = L.board, cell = boardCell(), N = R.BOARD_SIZE;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < R.CELL_COUNT; i++) {
      const v = g.board[i];
      if (!v || g.cellMove[i] === skipMove) continue;
      drawMark(v - 1, b.x + (i % N + 0.5) * cell, b.y + (((i / N) | 0) + 0.5) * cell, cell * 0.2);
    }
  }
  function drawMark(color, cx, cy, r) {
    ctx.beginPath();
    if (color === 0) ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else if (color === 1) { ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r, cy + r * 0.8); ctx.lineTo(cx - r, cy + r * 0.8); ctx.closePath(); }
    else if (color === 2) ctx.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
    else { ctx.moveTo(cx, cy - r * 1.15); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r * 1.15); ctx.lineTo(cx - r, cy); ctx.closePath(); }
    ctx.fill();
  }
  /** 最初の1個を置くまで、開始の隅に薄い★ */
  function drawStars() {
    const g = app.game, b = L.board, cell = boardCell();
    for (let c = 0; c < R.COLOR_COUNT; c++) {
      if (g.placed[c] > 0) continue;
      const [x, y] = R.START_CORNERS[c];
      if (g.board[R.idxOf(x, y)]) continue;
      ctx.fillStyle = COLOR_FAINT[c];
      starPath(b.x + (x + 0.5) * cell, b.y + (y + 0.5) * cell, cell * 0.36);
      ctx.fill();
    }
  }
  function starPath(cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      if (i === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  /** 使える角の点（人の番だけ。持っているときは、そのピースが置ける角を濃く） */
  function drawAnchors() {
    if (!app.showAnchors || app.phase !== 'human') return;
    const t = app.turn, c = t.color, b = L.board, cell = boardCell(), N = R.BOARD_SIZE;
    if (app.game.placed[c] === 0) return; // 最初は★が目印
    const heldBit = app.held ? (1 << app.held.piece) : 0;
    // 持っているピースが置ける角は、まわりにうすい輪（ゆっくり明暗するだけで点滅はしない）
    const breath = 0.5 + 0.5 * Math.sin(app.clock / FX.anchorBreathMs * Math.PI * 2);
    const ft = app.fx.anchorT;
    for (const i of t.anchors) {
      // 手番のはじめに、点がばらばらの順にぽっと出る
      const delay = ((i * 7919) % 97) / 97 * FX.anchorStaggerMs;
      const k = clamp01((ft - delay) / FX.anchorPopMs);
      if (k <= 0) continue;
      const pop = easeOutBack(k);
      const strong = heldBit && (t.anchorPieces[i] & heldBit);
      const x = b.x + (i % N + 0.5) * cell, y = b.y + (((i / N) | 0) + 0.5) * cell;
      ctx.fillStyle = strong ? COLOR_STRONG[c] : COLOR_FAINT[c];
      ctx.beginPath();
      ctx.arc(x, y, cell * (strong ? 0.17 : 0.13) * pop, 0, Math.PI * 2);
      ctx.fill();
      if (strong) {
        ctx.globalAlpha = 0.25 + 0.3 * breath;
        ctx.strokeStyle = COLORS[c];
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(x, y, cell * FX.anchorRing * pop, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }
  /** マスの並び（相対座標）を1つのピースとして描く */
  function drawCellList(cells, ox, oy, size, tile, edgeStyle, edgeWidth) {
    for (const c of cells) ctx.drawImage(tile, ox + c[0] * size, oy + c[1] * size, size, size);
    if (!edgeStyle) return;
    ctx.strokeStyle = edgeStyle;
    ctx.lineWidth = edgeWidth;
    ctx.beginPath();
    for (const c of cells) {
      const x = ox + c[0] * size, y = oy + c[1] * size;
      if (!hasCell(cells, c[0], c[1] - 1)) { ctx.moveTo(x, y); ctx.lineTo(x + size, y); }
      if (!hasCell(cells, c[0], c[1] + 1)) { ctx.moveTo(x, y + size); ctx.lineTo(x + size, y + size); }
      if (!hasCell(cells, c[0] - 1, c[1])) { ctx.moveTo(x, y); ctx.lineTo(x, y + size); }
      if (!hasCell(cells, c[0] + 1, c[1])) { ctx.moveTo(x + size, y); ctx.lineTo(x + size, y + size); }
    }
    ctx.stroke();
  }
  function hasCell(cells, x, y) {
    for (const c of cells) if (c[0] === x && c[1] === y) return true;
    return false;
  }
  /** 持っているピースのプレビュー（置ける→その色の半透明、置けない→灰色＋赤い縁と×） */
  function drawPreview() {
    const p = app.preview;
    if (!p || app.phase !== 'human') return;
    const b = L.board, cell = boardCell(), color = app.turn.color;
    // 置けないのに押したときは、横に小さくゆれる
    let dx = 0;
    if (app.fx.shakeT > 0) {
      const k = 1 - app.fx.shakeT / FX.shakeMs;
      dx = Math.sin(k * Math.PI * 5) * (1 - k) * cell * FX.shakeCells;
    }
    const ox = b.x + p.x * cell + dx, oy = b.y + p.y * cell;
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x - cell * 5, b.y - cell * 5, b.size + cell * 10, b.size + cell * 10);
    ctx.clip();
    if (app.held) applyRotPop(ox + (app.held.grab[0] + 0.5) * cell, oy + (app.held.grab[1] + 0.5) * cell);
    if (p.ok) {
      // 置ける：白いふちで盤から浮かせ、その色の半透明＋濃い縁。自分の色と角で触れる点に白い丸
      drawCellListEdgesOnly(p.rel, ox, oy, cell, 'rgba(255,255,255,0.95)', 4);
      drawCellList(p.rel, ox, oy, cell, TILE_PREVIEW[color], COLOR_DARK[color], 2);
      drawContactCorners(p, ox, oy, cell, color);
    } else {
      drawCellList(p.rel, ox, oy, cell, TILE_INVALID, STYLE.invalid, 1.2);
      ctx.strokeStyle = STYLE.invalid;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const r = cell * 0.18;
      for (const c of p.bad) {
        const cx = b.x + (c[0] + 0.5) * cell + dx, cy = b.y + (c[1] + 0.5) * cell;
        ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
        ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  /** 置けるプレビューが自分の色と角で触れている点（マスの角）に、白い小さな丸を出す */
  function drawContactCorners(p, ox, oy, cell, color) {
    const g = app.game, N = R.BOARD_SIZE, v = color + 1;
    if (g.placed[color] === 0) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = COLOR_DARK[color];
    ctx.lineWidth = 1.4;
    const r = cell * 0.13;
    for (const c of p.rel) {
      const ax = p.x + c[0], ay = p.y + c[1];
      for (let k = 0; k < 4; k++) {
        const ddx = k & 1 ? 1 : -1, ddy = k & 2 ? 1 : -1;
        const nx = ax + ddx, ny = ay + ddy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || g.board[R.idxOf(nx, ny)] !== v) continue;
        const px = ox + (c[0] + (ddx > 0 ? 1 : 0)) * cell, py = oy + (c[1] + (ddy > 0 ? 1 : 0)) * cell;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    }
  }
  /** 回転・反転の直後、持っているマスを中心に小さく伸び縮みさせる */
  function applyRotPop(cx, cy) {
    if (app.fx.rotT <= 0) return;
    const k = 1 - app.fx.rotT / FX.rotPopMs;
    const s = FX.rotPopFrom + (1 - FX.rotPopFrom) * easeOutBack(k);
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
  }
  /** 盤の外で持っているときは、マウスの位置にうかせて描く */
  function drawFloatingHeld() {
    const h = app.held;
    if (!h || app.preview || !app.pointer.inside || app.phase !== 'human') return;
    const cell = boardCell();
    ctx.save();
    applyRotPop(app.pointer.x, app.pointer.y);
    ctx.globalAlpha = 0.6;
    drawCellList(h.cells, app.pointer.x - (h.grab[0] + 0.5) * cell, app.pointer.y - (h.grab[1] + 0.5) * cell, cell, TILE_PREVIEW[app.turn.color], COLOR_DARK[app.turn.color], 1.5);
    ctx.restore();
  }
  /** CPU の考える演出：薄い影が候補のあたりをすっと動いてから止まる */
  function drawCpuGhost() {
    const cpu = app.cpu;
    if (!cpu || !cpu.path || !cpu.path.length) return;
    const b = L.board, cell = boardCell();
    const seg = cpu.thinkMs / cpu.path.length;
    const pos = Math.min(cpu.path.length - 1, cpu.elapsed / seg);
    const i = Math.floor(pos), f = pos - i;
    const a = cpu.path[i], n = cpu.path[Math.min(i + 1, cpu.path.length - 1)];
    const e = f < 0.6 ? 0 : easeInOut((f - 0.6) / 0.4); // 止まってから次へすっと動く
    const x = a.x + (n.x - a.x) * e, y = a.y + (n.y - a.y) * e;
    const cells = R.ORIENTS[(e > 0.5 ? n : a).piece][(e > 0.5 ? n : a).orient].cells;
    // 止まっている間はゆっくり息をするように濃淡、動いている間は少し薄く
    const breath = 0.5 + 0.5 * Math.sin(app.clock / 260);
    ctx.globalAlpha = (0.75 + 0.25 * breath) * (e > 0 && e < 1 ? 0.8 : 1);
    ctx.fillStyle = COLOR_GHOST[cpu.color];
    for (const c of cells) ctx.fillRect(b.x + (x + c[0]) * cell, b.y + (y + c[1]) * cell, cell, cell);
    drawCellListEdgesOnly(cells, b.x + x * cell, b.y + y * cell, cell, COLOR_FAINT[cpu.color], 1.2);
    ctx.globalAlpha = 1;
  }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeInQuad(t) { return t * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  /** 「考え中」の点が3つ、順にはずむ */
  function drawThinkingDots(x, y, color) {
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      const up = Math.max(0, Math.sin(app.clock / 170 - i * 0.9));
      ctx.beginPath();
      ctx.arc(x + i * 7, y - up * 3.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function setFont(px, weight) { ctx.font = (weight || 400) + ' ' + px + 'px ' + STYLE.font; }

  /** 上部中央：「あおの番」＋色の帯 */
  function drawTurnLabel() {
    const g = app.game, cx = L.board.x + L.board.size / 2, y = L.turnLabelY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const passing = app.phase === 'pass' && app.passColor >= 0;
    if (!passing && (app.phase === 'over' || g.over)) {
      setFont(18, 600); ctx.fillStyle = STYLE.ink; ctx.fillText('おわり', cx, y);
      return;
    }
    // パス・ぜんぶ置けたの表示の間は、次の色ではなくその色を出す
    const c = shownTurnColor();
    const owner = g.players[g.colorOwner[c]];
    const thinking = owner.type === 'cpu' && app.phase === 'cpu';
    let text;
    if (passing) text = COLOR_NAMES[c] + (app.banner.kind === 'all' ? '　ぜんぶ置けた' : '　パス');
    else if (owner.type === 'cpu') text = COLOR_NAMES[c] + '（CPU）' + (thinking ? '考え中' : '');
    else text = COLOR_NAMES[c] + 'の番　' + owner.name;
    // 手番が変わったら、文字は下からすっと出て、色の帯は盤の中央から左右へのびる
    const fa = easeOutCubic(clamp01(app.fx.turnT / FX.turnFadeMs));
    const ly = y + (1 - fa) * 6;
    setFont(18, 600);
    const w = ctx.measureText(text).width;
    const dotsW = thinking ? 22 : 0;
    const x0 = cx - (24 + w + dotsW) / 2;
    ctx.globalAlpha = fa;
    ctx.fillStyle = COLORS[c];
    roundRect(x0, ly - 7, 14, 14, 3); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = STYLE.ink;
    ctx.fillText(text, x0 + 24, ly);
    if (thinking) drawThinkingDots(x0 + 24 + w + 6, ly + 4, COLORS[c]);
    const bw = L.board.size * easeOutCubic(clamp01(app.fx.turnT / FX.turnSweepMs));
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = COLORS[c];
    ctx.fillRect(cx - bw / 2, L.board.y - 4, bw, 3); // 盤の上に色の帯
    ctx.globalAlpha = 1;
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function seatRect(i) {
    const s = L.seats;
    return s.dir === 'col' ? { x: s.x, y: s.y + i * (s.h + s.gap), w: s.w, h: s.h } : { x: s.x + i * (s.w + s.gap), y: s.y, w: s.w, h: s.h };
  }
  /** 上部と席で強調する色（パス表示の間はパスした色）。強調しないときは -1 */
  function shownTurnColor() {
    if (app.phase === 'pass' && app.passColor >= 0) return app.passColor;
    return app.game.over ? -1 : app.game.turn;
  }
  /** 左：席の一覧（色・名前・残りマス・考え中/おわり） */
  function drawSeats() {
    const g = app.game, turnColor = shownTurnColor();
    for (let c = 0; c < R.COLOR_COUNT; c++) {
      const r = seatRect(c), owner = g.players[g.colorOwner[c]];
      const active = turnColor === c;
      ctx.globalAlpha = g.out[c] ? 0.55 : 1;
      ctx.fillStyle = active ? '#FFFFFF' : 'rgba(255,255,255,0.55)';
      roundRect(r.x, r.y, r.w, r.h, 10); ctx.fill();
      if (active) {
        const ga = ctx.globalAlpha;
        ctx.globalAlpha = ga * easeOutCubic(clamp01(app.fx.turnT / FX.turnFadeMs));
        ctx.strokeStyle = COLORS[c]; ctx.lineWidth = 2; ctx.stroke();
        ctx.globalAlpha = ga;
      }
      ctx.fillStyle = COLORS[c];
      roundRect(r.x + 12, r.y + 14, 18, 18, 3); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      setFont(view.mode === 'portrait' ? 14 : 16, 600); ctx.fillStyle = STYLE.ink;
      ctx.fillText(owner.name, r.x + 38, r.y + 23, r.w - 50);
      setFont(12); ctx.fillStyle = STYLE.inkSoft;
      const kind = owner.obstacle ? 'おじゃま役' : owner.type === 'cpu' ? 'CPU ' + LEVEL_NAMES[owner.level] : '人';
      ctx.fillText(COLOR_NAMES[c] + '・' + kind, r.x + 12, r.y + 50);
      let status = '';
      const thinking = !g.out[c] && app.cpu && app.cpu.color === c;
      if (g.out[c]) status = 'おわり';
      else if (thinking) status = '考え中';
      if (status) { ctx.fillStyle = STYLE.ink; ctx.fillText(status, r.x + 12, r.y + 70); }
      if (thinking) drawThinkingDots(r.x + 12 + ctx.measureText(status).width + 7, r.y + 73, COLORS[c]);
      ctx.textAlign = 'right';
      setFont(11); ctx.fillStyle = STYLE.inkSoft;
      ctx.fillText('残り', r.x + r.w - 12, r.y + 50);
      setFont(view.mode === 'portrait' ? 18 : 22, 700); ctx.fillStyle = STYLE.ink;
      ctx.fillText(String(app.remainCache[c]), r.x + r.w - 12, r.y + 70);
      ctx.globalAlpha = 1;
    }
  }
  function traySlotRect(i) {
    const t = L.tray, col = i % t.cols, row = Math.floor(i / t.cols);
    return { x: t.x + col * t.slotW, y: t.y + row * t.slotH, w: t.slotW, h: t.slotH };
  }
  /** 右：手番の色のトレイ（使ったピースは枠だけ、どこにも置けないピースは薄く） */
  function drawTray() {
    const g = app.game, t = L.tray;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    setFont(13, 600); ctx.fillStyle = STYLE.inkSoft;
    // 対局が終わったら、どの色の手もちでもない落ちついた表示（枠だけ）にする
    if (app.phase === 'over' || g.over) {
      ctx.fillText('対局おわり', t.x + 4, t.labelY);
      for (let p = 0; p < R.PIECES_PER_COLOR; p++) {
        const r = traySlotRect(p), cells = R.PIECE_DEFS[p].cells, box = pieceBox(cells);
        drawCellListEdgesOnly(cells, r.x + (r.w - box.w * t.cell) / 2, r.y + (r.h - box.h * t.cell) / 2, t.cell, STYLE.trayDone, 1);
      }
      return;
    }
    const color = app.fx.trayColor, human = app.phase === 'human';
    const lifts = app.fx.trayLift;
    let hoverName = '';
    if (!app.held && human) {
      for (let p = 0; p < R.PIECES_PER_COLOR; p++) if (lifts[p] > 0.5) hoverName = R.PIECE_DEFS[p].name;
    }
    const pieceName = app.held ? R.PIECE_DEFS[app.held.piece].name : hoverName;
    ctx.fillText(COLOR_NAMES[color] + 'の手もち' + (pieceName ? '　—　' + pieceName : ''), t.x + 4, t.labelY);
    // 人の番でないとき（CPU・パス）は全体を少し引かせる
    const base = human ? 1 : FX.trayIdleAlpha;
    for (let p = 0; p < R.PIECES_PER_COLOR; p++) {
      const r = traySlotRect(p), def = R.PIECE_DEFS[p];
      const held = app.held && app.held.piece === p;
      const lift = lifts[p];
      if (held) { // 選んでいる：その色のうすい下地と細い枠
        ctx.fillStyle = COLOR_GHOST[color];
        roundRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6, 8); ctx.fill();
        ctx.strokeStyle = COLORS[color]; ctx.lineWidth = 1.5; ctx.stroke();
      } else if (lift > 0.01) {
        ctx.fillStyle = 'rgba(42,47,54,' + (0.05 * lift).toFixed(3) + ')';
        roundRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6, 8); ctx.fill();
      }
      const box = pieceBox(def.cells);
      const ox = r.x + (r.w - box.w * t.cell) / 2, oy = r.y + (r.h - box.h * t.cell) / 2;
      if (!g.remaining[color][p]) {
        drawCellListEdgesOnly(def.cells, ox, oy, t.cell, STYLE.trayDone, 1);
        continue;
      }
      // パスの間は、その色はどれも置けないので全部うすく
      const usable = app.phase === 'pass' ? 0 : app.turn.color === color ? app.turn.placeable[p] : 1;
      ctx.save();
      if (lift > 0.01) { // ホバー：ほんの少しふくらむ
        const s = 1 + FX.trayLiftScale * lift, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
      }
      ctx.globalAlpha = base * (usable ? 1 : 0.4) * (held ? 0.35 : 1);
      drawCellList(def.cells, ox, oy, t.cell, TILE_SOLID[color], COLOR_DARK[color], 1);
      ctx.restore();
    }
  }
  function drawCellListEdgesOnly(cells, ox, oy, size, style, width) {
    ctx.strokeStyle = style; ctx.lineWidth = width || 1;
    ctx.beginPath();
    for (const c of cells) {
      const x = ox + c[0] * size, y = oy + c[1] * size;
      if (!hasCell(cells, c[0], c[1] - 1)) { ctx.moveTo(x, y); ctx.lineTo(x + size, y); }
      if (!hasCell(cells, c[0], c[1] + 1)) { ctx.moveTo(x, y + size); ctx.lineTo(x + size, y + size); }
      if (!hasCell(cells, c[0] - 1, c[1])) { ctx.moveTo(x, y); ctx.lineTo(x, y + size); }
      if (!hasCell(cells, c[0] + 1, c[1])) { ctx.moveTo(x + size, y); ctx.lineTo(x + size, y + size); }
    }
    ctx.stroke();
  }
  function pieceBox(cells) {
    let w = 0, h = 0;
    for (const c of cells) { if (c[0] + 1 > w) w = c[0] + 1; if (c[1] + 1 > h) h = c[1] + 1; }
    return { w, h };
  }
  /** パスの表示（盤の中央） */
  function drawBanner() {
    if (app.banner.t > 0) {
      const b = L.board, cx = b.x + b.size / 2, cy = b.y + b.size / 2;
      const bn = app.banner, el = bn.dur - bn.t;
      const kin = clamp01(el / FX.bannerInMs);
      const a = Math.min(kin, clamp01(bn.t / FX.bannerOutMs));
      const s = 0.94 + 0.06 * easeOutBack(kin);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(cx, cy + (1 - easeOutCubic(kin)) * 10);
      ctx.scale(s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.shadowColor = 'rgba(30,40,60,0.15)'; ctx.shadowBlur = 20 * view.scale * view.dpr;
      roundRect(-230, -42, 460, 84, 14); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      ctx.fillStyle = COLORS[bn.color]; // 上のふちに、その色の細い線
      ctx.fillRect(-230 + 16, -42, 460 - 32, 3);
      ctx.textBaseline = 'middle';
      setFont(14);
      const sw = ctx.measureText(bn.sub).width;
      roundRect(-(sw + 18) / 2, -21, 10, 10, 2); ctx.fill();
      ctx.textAlign = 'left'; ctx.fillStyle = STYLE.inkSoft; ctx.fillText(bn.sub, -(sw + 18) / 2 + 18, -16);
      ctx.textAlign = 'center';
      setFont(20, 600); ctx.fillStyle = bn.kind === 'all' ? COLOR_DARK[bn.color] : STYLE.ink; ctx.fillText(bn.text, 0, 12);
      ctx.restore();
    }
    drawParticles();
  }
  /** 「ぜんぶ置けました！」の小さな紙ふぶき（上限つき） */
  function spawnConfetti(color) {
    const b = L.board, cx = b.x + b.size / 2, cy = b.y + b.size / 2 - 30;
    const list = app.fx.particles;
    for (let i = 0; i < FX.confettiCount && list.length < FX.particleMax; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 260 + Math.random() * 280;
      list.push({
        x: cx + (Math.random() - 0.5) * 200, y: cy,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 10,
        size: 5 + Math.random() * 4, life: FX.particleLifeMs,
        fill: Math.random() < 0.7 ? COLORS[color] : COLORS[(color + 1 + ((Math.random() * 3) | 0)) % 4],
      });
    }
  }
  function updateParticles(dt) {
    const list = app.fx.particles, s = dt / 1000;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      p.vy += FX.particleGravity * s;
      p.vx *= 0.985;
      p.x += p.vx * s; p.y += p.vy * s; p.rot += p.vr * s;
    }
  }
  function drawParticles() {
    const list = app.fx.particles;
    if (!list.length) return;
    for (const p of list) {
      ctx.save();
      ctx.globalAlpha = clamp01(p.life / 300) * 0.9;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.fill;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
  /** 置けない理由（盤の下に1行） */
  function drawReason() {
    if (app.reason.t <= 0) return;
    ctx.globalAlpha = Math.min(1, app.reason.t / 300);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    setFont(15, 600);
    ctx.fillStyle = app.reason.info ? STYLE.inkSoft : STYLE.invalid;
    ctx.fillText(app.reason.text, L.board.x + L.board.size / 2, L.reasonY);
    ctx.globalAlpha = 1;
  }

  // ===== 進行 =====
  function countPlayers(setup) {
    const players = R.buildSeats(setup).players;
    return {
      humans: players.filter((p) => p.type === 'human').length,
      cpus: players.filter((p) => p.type === 'cpu' && !p.obstacle).length,
      players,
    };
  }
  function startGame(setup) {
    app.setup = setup;
    store.write(S.KEYS.settings, setup);
    app.hasSaved = true;
    app.game = R.newGame(setup, rng);
    const cnt = countPlayers(setup);
    app.undoEnabled = cnt.humans === 1 && cnt.cpus + (setup.count === 3 ? 1 : 0) >= 1;
    app.undo = [];
    app.cpu = null; app.flow = null; app.held = null; app.preview = null; app.result = null;
    app.reason.t = 0; app.banner.t = 0; app.flash.t = 0;
    app.fx = newFxState();
    app.phase = 'idle';
    app.passColor = -1;
    app.gameNo++;
    closeOverlays();
    showScreen('play');
    if (!store.read(S.KEYS.seenHowto, false)) openHowto();
    beginTurn();
  }
  /** 上に重ねた画面（一時停止・あそびかた・称号ノート・メニュー）を閉じて、一時停止を解く */
  function closeOverlays() {
    pauseEl.classList.add('hidden');
    howtoEl.classList.add('hidden');
    notesEl.classList.add('hidden');
    menuEl.classList.add('hidden');
    howtoFromPlay = false;
    setPaused(false);
  }
  function overlayOpen() {
    return !menuEl.classList.contains('hidden') || !howtoEl.classList.contains('hidden') ||
      !notesEl.classList.contains('hidden') || !pauseEl.classList.contains('hidden');
  }
  function refreshRemain() {
    for (let c = 0; c < R.COLOR_COUNT; c++) app.remainCache[c] = R.scoreColor(app.game, c).remaining;
  }
  /** 手番のはじめ：パスの判定 → 人なら待つ、CPU なら考える */
  function beginTurn() {
    const g = app.game;
    app.held = null; app.preview = null;
    refreshRemain();
    const r = R.resolveTurn(g);
    if (r.type === 'end') { finishGame(); return; }
    if (r.type === 'pass' && g.placed[r.color] === R.PIECES_PER_COLOR) {
      // ぜんぶ置けた色は、21個目を置いたときに知らせてあるので、ここでは何も出さずに次へ
      beginTurn();
      return;
    }
    app.fx.trayColor = r.color;
    app.fx.turnT = 0;
    if (r.type === 'pass') {
      app.phase = 'pass';
      app.passColor = r.color;
      const fast = humansAllOut();
      showBanner('置ける場所がありません ― パス', COLOR_NAMES[r.color], r.color, 'pass', fast ? PASS_BANNER_FAST_MS : PASS_BANNER_MS);
      Sfx.pass();
      app.flow = { wait: fast ? PASS_BANNER_FAST_MS : PASS_BANNER_MS, fn: beginTurn };
      return;
    }
    app.passColor = -1;
    computeTurnInfo(r.color);
    app.fx.anchorT = 0;
    const ownerIdx = g.colorOwner[r.color], owner = g.players[ownerIdx];
    if (owner.type === 'cpu') startCpu(r.color, owner.level);
    else {
      app.phase = 'human';
      updatePreview();
      // 別の人（または CPU のあと）に番が回ってきたら、小さな合図
      if (app.fx.lastOwner !== ownerIdx) Sfx.turn(app.flash.t > 0 ? FX.turnChimeDelayMs : 0);
    }
    app.fx.lastOwner = ownerIdx;
    updateTouchBar();
  }
  /** 手番の色の使える角・置けるピースを調べておく（トレイの薄さ・点の強調に使う） */
  function computeTurnInfo(color) {
    const t = app.turn, g = app.game;
    t.color = color;
    t.anchors = R.anchorList(g, color);
    t.anchorMask.fill(0);
    t.anchorPieces.fill(0);
    t.placeable.fill(0);
    for (const i of t.anchors) t.anchorMask[i] = 1;
    for (const m of R.generateMoves(g, color)) {
      t.placeable[m.piece] = 1;
      for (const c of R.ORIENTS[m.piece][m.orient].cells) {
        const i = R.idxOf(c[0] + m.x, c[1] + m.y);
        if (t.anchorMask[i]) t.anchorPieces[i] |= (1 << m.piece);
      }
    }
  }
  function startCpu(color, level) {
    app.phase = 'cpu';
    // 人の色がぜんぶ「おわり」なら、考える間なし（早回し）
    const fast = humansAllOut();
    app.cpu = { color, level, thinkMs: fast ? 0 : CPU_THINK_MS[level][app.setup.speed], elapsed: 0, frames: 0, result: null, path: null, fast };
  }
  /** CPU：1フレーム描いてから計算し、考える間が過ぎたら置く */
  function updateCpu(dt) {
    const cpu = app.cpu;
    if (!cpu.result) {
      cpu.frames++;
      if (cpu.frames < 2) return;
      cpu.result = R.chooseCpuMove(app.game, cpu.color, cpu.level, rng);
      cpu.elapsed += cpu.result.ms;
      if (cpu.result.move && app.setup.speed !== 'fast' && !cpu.fast) cpu.path = cpu.result.alternatives.concat([cpu.result.move]);
      return;
    }
    cpu.elapsed += dt;
    if (cpu.elapsed < cpu.thinkMs) return;
    const move = cpu.result.move;
    app.cpu = null;
    if (move) commitMove(move);
    else beginTurn();
  }
  /** 手を確定して次の手番へ */
  function commitMove(move) {
    const g = app.game, color = g.turn;
    const owner = g.players[g.colorOwner[color]];
    if (app.undoEnabled && owner.type === 'human') app.undo.push(R.cloneState(g));
    R.playMove(g, move);
    app.flash.moveNo = g.history.length - 1;
    app.flash.t = PLACE_FLASH_MS;
    app.fx.ripple.moveNo = app.flash.moveNo;
    app.fx.ripple.t = FX.rippleMs;
    app.fx.shakeT = 0;
    app.reason.t = 0;
    Sfx.place(R.PIECE_SIZES[move.piece]);
    if (g.placed[color] === R.PIECES_PER_COLOR) { showAllPlaced(color); return; }
    beginTurn();
  }
  /** 21個目を置いた直後：「ぜんぶ置けました！」を出し、表示の間だけ待ってから次の手番へ */
  function showAllPlaced(color) {
    const fast = humansAllOut();
    const ms = fast ? PASS_BANNER_FAST_MS : PASS_BANNER_MS;
    app.held = null; app.preview = null;
    app.phase = 'pass';
    app.passColor = color;
    app.fx.trayColor = color;
    app.fx.turnT = 0;
    refreshRemain();
    showBanner('ぜんぶ置けました！', COLOR_NAMES[color], color, 'all', ms);
    Sfx.allPlaced();
    spawnConfetti(color);
    app.flow = { wait: ms, fn: beginTurn };
    updateTouchBar();
  }
  /** 人の色が1つ以上あって、そのすべてが「おわり」か（このあとは CPU だけなので早回しにする） */
  function humansAllOut() {
    const g = app.game;
    let any = false;
    for (let c = 0; c < R.COLOR_COUNT; c++) {
      if (g.players[g.colorOwner[c]].type !== 'human') continue;
      any = true;
      if (!g.out[c]) return false;
    }
    return any;
  }
  function showBanner(text, sub, color, kind, ms) {
    const bn = app.banner;
    bn.text = text; bn.sub = sub || ''; bn.color = color || 0; bn.kind = kind || 'pass';
    bn.dur = ms || PASS_BANNER_MS; bn.t = bn.dur;
  }
  function showReason(text, info) { app.reason.text = text; app.reason.info = !!info; app.reason.t = REASON_SHOW_MS; }

  function undoMove() {
    if (!app.undoEnabled || !app.undo.length || app.screen !== 'play' || app.game.over || app.paused) return;
    app.game = app.undo.pop();
    app.cpu = null; app.flow = null; app.banner.t = 0; app.flash.t = 0;
    app.fx.ripple.t = 0;
    app.fx.lastOwner = -1;
    beginTurn();
    showReason('1手もどしました', true);
  }

  function update(dt) {
    app.clock += dt;
    if (app.screen !== 'play' && app.screen !== 'result') return;
    if (app.reason.t > 0) app.reason.t -= dt;
    if (app.flash.t > 0) app.flash.t -= dt;
    updateFx(dt);
    if (app.paused) return;
    if (app.banner.t > 0) app.banner.t -= dt;
    if (app.flow) {
      app.flow.wait -= dt;
      if (app.flow.wait <= 0) { const fn = app.flow.fn; app.flow = null; fn(); }
    }
    if (app.cpu) updateCpu(dt);
  }
  /** 演出の時計（一時停止中も動かしてよいものだけ） */
  function updateFx(dt) {
    const fx = app.fx;
    if (fx.ripple.t > 0) fx.ripple.t -= dt;
    if (fx.rotT > 0) fx.rotT -= dt;
    if (fx.shakeT > 0) fx.shakeT -= dt;
    fx.turnT += dt; fx.anchorT += dt;
    if (fx.endT >= 0 && fx.endT <= FX.endSweepMs) fx.endT += dt;
    if (fx.particles.length) updateParticles(dt);
    // トレイのホバーは、なめらかに追いつかせる
    const hs = app.game && app.pointer.inside && app.phase === 'human' && !app.paused ? trayHit(app.pointer.x, app.pointer.y) : null;
    const hp = hs && app.game.remaining[app.turn.color][hs.piece] ? hs.piece : -1;
    const k = 1 - Math.exp(-FX.trayLiftSpeed * dt / 1000);
    for (let p = 0; p < R.PIECES_PER_COLOR; p++) fx.trayLift[p] += ((p === hp ? 1 : 0) - fx.trayLift[p]) * k;
    const cur = hp >= 0 && app.screen === 'play' ? 'pointer' : '';
    if (cur !== fx.cursor) { fx.cursor = cur; canvas.style.cursor = cur; }
  }

  // ===== 終局と結果 =====
  function finishGame() {
    app.phase = 'over';
    app.held = null; app.preview = null;
    refreshRemain();
    Sfx.end();
    app.fx.endT = 0;
    app.result = buildResult();
    updateTouchBar();
    app.flow = { wait: RESULT_DELAY_MS, fn: () => { showScreen('result'); renderResult(app.result); } };
  }
  /** 結果・称号・自己ベストをまとめて計算し、保存もする */
  function buildResult() {
    const g = app.game;
    const res = R.computeResults(g);
    const humans = res.players.filter((p) => p.type === 'human' && p.ranked);
    const rankedCpus = res.players.filter((p) => p.type === 'cpu' && p.ranked);
    const titles = humans.map((h) => {
      const t = R.playerTitles(g, h.index);
      return { player: h, main: t.main, isNew: S.addTitle(store, t.main), tenacious: t.tenacious, tenNew: t.tenacious ? S.addTitle(store, 'tenacious') : false };
    });
    let best = null, level = null;
    if (humans.length === 1 && rankedCpus.length >= 1) {
      level = rankedCpus.reduce((a, p) => (LEVEL_RANK[p.level] > LEVEL_RANK[a] ? p.level : a), 'easy');
      best = S.recordGame(store, app.setup.count, level, humans[0].total, humans[0].rank === 1);
      best.level = level;
      best.count = app.setup.count;
    }
    const notes = [];
    for (const h of humans) {
      const better = res.players.filter((p) => p.ranked && p.total < h.total);
      if (better.length) {
        const next = better.reduce((a, p) => (p.total > a.total ? p : a));
        const gap = h.total - next.total;
        if (gap <= NEAR_MISS_GAP) notes.push((humans.length > 1 ? h.name + '：' : '') + 'あと ' + gap + ' マスで ' + next.rank + '位');
      }
      for (const c of h.colors) {
        if (g.placed[c] === R.PIECES_PER_COLOR && g.lastPiece[c] !== R.MONO_PIECE) {
          notes.push(COLOR_NAMES[c] + '：「つぶ」を最後に置けたら −5 だった');
        }
      }
    }
    const beatNormal = !!(best && level === 'normal' && humans[0].rank === 1);
    return { res, titles, best, notes, beatNormal };
  }
  /** マイナスは「−」で見せる（プラスに記号はつけない） */
  function signed(n) { return n < 0 ? '−' + Math.abs(n) : String(n); }
  function renderResult(r) {
    const table = document.getElementById('result-table');
    let html = '<tr><th class="name">順位</th><th class="name">名前</th><th>色</th><th>残り</th><th>ボーナス</th><th>合計</th></tr>';
    for (const p of r.res.order) {
      const sw = p.colors.map((c) => '<i class="swatch c' + c + '"></i>').join('');
      const rank = p.rank == null ? '—' : p.rank + '位' + (p.rank === 1 ? '<span class="win-mark">★</span>' : '');
      html += '<tr class="' + (p.ranked ? (p.rank === 1 ? 'first' : '') : 'obstacle') + '"><td class="rank">' + rank + '</td><td class="name">' + escapeHtml(p.name) +
        '</td><td><span class="swatches">' + sw + '</span></td><td>' + p.remaining + '</td><td>' + signed(p.bonus) +
        '</td><td class="total">' + signed(p.total) + '</td></tr>';
    }
    table.innerHTML = html;
    let notes = '';
    for (const t of r.titles) {
      const def = R.TITLES.find((d) => d.id === t.main);
      notes += '<div class="title-line">' + (r.titles.length > 1 ? escapeHtml(t.player.name) + '：' : '') + '<span class="tname">' + def.name + '</span>' +
        (t.isNew ? '<span class="badge-new">NEW</span>' : '') +
        (t.tenacious ? '　＋ <span class="tname">ねばり型</span>' + (t.tenNew ? '<span class="badge-new">NEW</span>' : '') : '') + '</div>';
    }
    if (r.best && r.best.improved) {
      const lv = '（' + r.best.count + '人戦・CPU ' + LEVEL_NAMES[r.best.level] + '）';
      notes += r.best.prev == null
        ? '<div class="result-line best-line">はじめての記録' + lv + ' 残り <span class="flip-num">' + signed(r.best.now) + '</span></div>'
        : '<div class="result-line best-line">自己ベスト更新！' + lv + ' 残り ' + signed(r.best.prev) + ' → <span class="flip-num">' + signed(r.best.now) + '</span></div>';
    }
    for (const n of r.notes) notes += '<div class="result-line">' + escapeHtml(n) + '</div>';
    document.getElementById('result-notes').innerHTML = notes;
    document.getElementById('btn-stronger').classList.toggle('hidden', !r.beatNormal);
    if ((r.best && r.best.improved) || r.titles.some((t) => t.isNew || t.tenNew)) {
      // 待つ間に「もう1回」などで画面が変わったら鳴らさない
      const gameNo = app.gameNo;
      setTimeout(() => { if (app.gameNo === gameNo && app.screen === 'result') Sfx.fanfare(); }, 500);
    }
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  // ===== 持つ・回す・置く =====
  function pickPiece(piece, grabIndex) {
    if (app.held && app.held.piece === piece) { dropHeld(); return; }
    app.held = { piece, rot: 0, flip: false, grabIndex, cells: null, grab: null, orient: 0 };
    refreshHeld();
    Sfx.pick();
  }
  function dropHeld() {
    if (app.held) Sfx.release();
    app.held = null; app.preview = null; updateTouchBar();
  }
  function refreshHeld() {
    const h = app.held;
    h.cells = R.transformCells(R.PIECE_DEFS[h.piece].cells, h.rot, h.flip);
    h.grab = h.cells[h.grabIndex];
    h.orient = R.orientIndexOf(h.piece, h.rot, h.flip);
    updatePreview();
    updateTouchBar();
  }
  /** 右に90度（dir=1）／左に90度（dir=-1） */
  function rotateHeld(dir) {
    if (!app.held || app.phase !== 'human') return;
    app.held.rot = (app.held.rot + (dir > 0 ? 1 : 3)) % 4;
    refreshHeld();
    app.fx.rotT = FX.rotPopMs;
    Sfx.rotate(dir);
  }
  /** 画面の左右で反転（今の向きに関係なく見た目が左右に入れ替わる） */
  function flipHeld() {
    if (!app.held || app.phase !== 'human') return;
    app.held.rot = (4 - app.held.rot) % 4;
    app.held.flip = !app.held.flip;
    refreshHeld();
    app.fx.rotT = FX.rotPopMs;
    Sfx.flip();
  }
  /** プレビューの位置と、置けるかどうかを計算しなおす */
  function updatePreview() {
    const h = app.held, hc = app.hoverCell;
    if (!h || !hc || app.phase !== 'human') { app.preview = null; return; }
    const x = hc.x - h.grab[0], y = hc.y - h.grab[1];
    const abs = h.cells.map((c) => [c[0] + x, c[1] + y]);
    const chk = R.checkCells(app.game, app.turn.color, abs);
    app.preview = { rel: h.cells, x, y, ok: chk.ok, reason: chk.reason, bad: chk.bad };
  }
  function tryPlace() {
    const p = app.preview, h = app.held;
    if (!p || !h || app.phase !== 'human') return;
    if (!p.ok) {
      showReason(R.REASON_TEXT[p.reason]);
      app.fx.shakeT = FX.shakeMs;
      Sfx.invalid();
      return;
    }
    commitMove({ piece: h.piece, orient: h.orient, x: p.x, y: p.y });
  }

  // ===== 入力 =====
  function boardHit(lx, ly) {
    const b = L.board, cell = boardCell();
    if (lx < b.x || ly < b.y || lx >= b.x + b.size || ly >= b.y + b.size) return null;
    return { x: Math.floor((lx - b.x) / cell), y: Math.floor((ly - b.y) / cell) };
  }
  /** トレイのどのピースのどのマスを押したか（マスの外なら一番近いマス） */
  function trayHit(lx, ly) {
    const t = L.tray;
    const col = Math.floor((lx - t.x) / t.slotW), row = Math.floor((ly - t.y) / t.slotH);
    if (col < 0 || row < 0 || col >= t.cols || row >= t.rows) return null;
    const piece = row * t.cols + col;
    if (piece >= R.PIECES_PER_COLOR) return null;
    const r = traySlotRect(piece), cells = R.PIECE_DEFS[piece].cells, box = pieceBox(cells);
    const ox = r.x + (r.w - box.w * t.cell) / 2, oy = r.y + (r.h - box.h * t.cell) / 2;
    let bestI = 0, bestD = Infinity;
    cells.forEach((c, i) => {
      const dx = lx - (ox + (c[0] + 0.5) * t.cell), dy = ly - (oy + (c[1] + 0.5) * t.cell);
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; bestI = i; }
    });
    return { piece, grabIndex: bestI };
  }
  function canAct() { return app.screen === 'play' && !app.paused && app.phase === 'human'; }
  function setHoverFromPointer() {
    const p = app.pointer;
    const lift = p.type === 'touch' ? TOUCH_LIFT_CELLS * boardCell() : 0;
    const hc = p.inside ? boardHit(p.x, p.y - lift) : null;
    const same = hc && app.hoverCell && hc.x === app.hoverCell.x && hc.y === app.hoverCell.y;
    if (same) return;
    if (!hc && p.type === 'touch' && app.hoverCell) return; // タッチは指を離しても仮置きのまま
    app.hoverCell = hc;
    updatePreview();
  }
  function onPointerMove(e) {
    const l = toLogical(e.clientX, e.clientY);
    app.pointer.x = l.x; app.pointer.y = l.y; app.pointer.inside = true; app.pointer.type = e.pointerType || 'mouse';
    if (e.pointerType === 'touch' && !app.pointer.down) return;
    setHoverFromPointer();
  }
  function onPointerDown(e) {
    Sfx.ensure();
    const l = toLogical(e.clientX, e.clientY);
    app.pointer.x = l.x; app.pointer.y = l.y; app.pointer.inside = true; app.pointer.down = true;
    app.pointer.type = e.pointerType || 'mouse';
    updateTouchBar();
    if (!canAct()) return;
    if (e.button === 1) { e.preventDefault(); flipHeld(); return; }
    if (e.button === 2) { rotateHeld(1); return; }
    if (e.button !== 0) return;
    const th = trayHit(l.x, l.y);
    if (th) {
      if (app.game.remaining[app.turn.color][th.piece]) pickPiece(th.piece, th.grabIndex);
      return;
    }
    if (boardHit(l.x, l.y)) {
      if (e.pointerType === 'touch') { app.hoverCell = null; setHoverFromPointer(); return; }
      setHoverFromPointer();
      tryPlace();
    }
  }
  function onPointerUp() { app.pointer.down = false; }
  function onWheel(e) {
    e.preventDefault();
    if (!canAct() || !app.held) return;
    const now = performance.now();
    if (now - app.lastWheel < WHEEL_STEP_MS) return;
    if (e.deltaY === 0) return; // 横スクロールでは回さない
    app.lastWheel = now;
    rotateHeld(e.deltaY > 0 ? 1 : -1);
  }
  function onKeyDown(e) {
    Sfx.ensure();
    const k = (e.key || '').toLowerCase();
    if (k === 'm' && !isTyping(e)) { Sfx.setMuted(!Sfx.muted); return; }
    if (isTyping(e)) return;
    if (k === 'escape') {
      if (!menuEl.classList.contains('hidden')) { closeMenu(); return; }
      if (!howtoEl.classList.contains('hidden')) { closeHowto(); return; }
      if (!notesEl.classList.contains('hidden')) { closeNotes(); return; }
    }
    // 一時停止の画面は Enter・Esc でも戻れる
    if (!pauseEl.classList.contains('hidden') && (k === 'enter' || k === 'escape')) { e.preventDefault(); resumeFromPause(); return; }
    if (app.screen === 'result' && (k === 'enter' || k === ' ')) {
      // 上に画面が開いているときは何もしない。ボタンにフォーカスがあれば、そのボタンの動作（ブラウザに任せる）
      if (overlayOpen() || isButtonFocused()) return;
      e.preventDefault();
      startGame(app.setup);
      return;
    }
    if (app.screen !== 'play' || app.paused) return;
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undoMove(); return; }
    if (k === 'h') { app.showAnchors = !app.showAnchors; return; }
    if (!canAct()) return;
    if (k === 'r') rotateHeld(1);
    else if (k === 'e') rotateHeld(-1);
    else if (k === 'f') flipHeld();
    else if (k === 'escape') dropHeld();
  }
  function isTyping(e) { return e.target && e.target.tagName === 'INPUT'; }
  function isButtonFocused() {
    const a = document.activeElement;
    return !!a && a.tagName === 'BUTTON' && a.getClientRects().length > 0; // 見えているボタンだけ
  }

  // ===== DOM の画面 =====
  const $ = (id) => document.getElementById(id);
  const screens = { title: $('screen-title'), setup: $('screen-setup'), result: $('screen-result') };
  const howtoEl = $('screen-howto'), notesEl = $('screen-notes'), pauseEl = $('screen-pause'), menuEl = $('menu');
  const cornerEl = $('corner-buttons'), touchBarEl = $('touch-bar');
  let howtoFromPlay = false;

  function showScreen(name) {
    app.screen = name;
    for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
    cornerEl.classList.toggle('hidden', name !== 'play' && name !== 'result');
    closeMenu(true);
    if (name === 'title') renderTitle();
    if (name === 'setup') renderSetup();
    if (name !== 'play') { app.paused = false; pauseEl.classList.add('hidden'); }
    updateTouchBar();
  }
  function setPaused(on) {
    app.paused = on;
    if (!on) app.lastFrame = 0;
  }
  function renderTitle() {
    $('btn-quick').classList.toggle('hidden', !app.hasSaved);
    const best = S.loadBest(store);
    const parts = [];
    for (const n of S.COUNTS) {
      for (const lv of S.LEVELS) if (best[n][lv].best != null) parts.push(n + '人・' + LEVEL_NAMES[lv] + ' ' + signed(best[n][lv].best));
    }
    const got = loadTitleIds().length;
    $('title-stats').textContent = (parts.length ? '自己ベスト（CPU 戦）　' + parts.join('　／　') + '　・　' : '') + '称号 ' + got + '/' + R.TITLES.length;
  }
  /** とった称号（壊れた値・知らない ID・重複を除く） */
  function loadTitleIds() { return S.loadTitles(store, TITLE_IDS); }

  // --- 席の設定 ---
  function seatColorsFor(count, i) {
    if (count === 2) return i === 0 ? [0, 2] : [1, 3];
    return [i];
  }
  function segSet(el, value) {
    for (const b of el.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === String(value));
  }
  function renderSetup() {
    const s = app.setup;
    segSet($('seg-count'), s.count);
    segSet($('seg-speed'), s.speed);
    segSet($('seg-marks'), s.marks ? 'on' : 'off');
    segSet($('seg-first'), s.randomFirst ? 'on' : 'off');
    const rows = $('player-rows');
    let html = '';
    for (let i = 0; i < s.count; i++) {
      const p = s.players[i];
      const sw = seatColorsFor(s.count, i).map((c) => '<i class="swatch c' + c + '"></i>').join('');
      html += '<div class="player-row" data-i="' + i + '"><span class="swatches">' + sw + '</span>' +
        '<input type="text" maxlength="10" value="' + escapeHtml(p.name) + '" data-role="name">' +
        '<div class="seg" data-role="type"><button data-v="human">人</button><button data-v="cpu">CPU</button></div>' +
        '<div class="seg' + (p.type === 'cpu' ? '' : ' hidden') + '" data-role="level">' +
        '<button data-v="easy">やさしい</button><button data-v="normal">ふつう</button><button data-v="hard">つよい</button></div></div>';
    }
    if (s.count === 3) {
      html += '<div class="player-row obstacle"><span class="swatches"><i class="swatch c3"></i></span>おじゃま役（やさしい CPU・順位に入らない）</div>';
    }
    rows.innerHTML = html;
    rows.querySelectorAll('.player-row[data-i]').forEach((row) => {
      const p = s.players[Number(row.dataset.i)];
      segSet(row.querySelector('[data-role=type]'), p.type);
      segSet(row.querySelector('[data-role=level]'), p.level);
    });
  }
  function bindSetup() {
    $('seg-count').addEventListener('click', (e) => {
      const v = e.target.dataset && e.target.dataset.v;
      if (!v) return;
      app.setup.count = Number(v);
      renderSetup();
    });
    const bindToggle = (id, fn) => $(id).addEventListener('click', (e) => {
      const v = e.target.dataset && e.target.dataset.v;
      if (v) { fn(v); renderSetup(); }
    });
    bindToggle('seg-speed', (v) => { app.setup.speed = v; });
    bindToggle('seg-marks', (v) => { app.setup.marks = v === 'on'; });
    bindToggle('seg-first', (v) => { app.setup.randomFirst = v === 'on'; });
    const rows = $('player-rows');
    rows.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      const row = e.target.closest('.player-row[data-i]');
      if (!btn || !row) return;
      const p = app.setup.players[Number(row.dataset.i)];
      const role = btn.parentElement.dataset.role;
      if (role === 'type') p.type = btn.dataset.v;
      if (role === 'level') p.level = btn.dataset.v;
      renderSetup();
    });
    rows.addEventListener('input', (e) => {
      const row = e.target.closest('.player-row[data-i]');
      if (!row || e.target.dataset.role !== 'name') return;
      app.setup.players[Number(row.dataset.i)].name = e.target.value.slice(0, 10);
    });
  }
  function normalizedSetup() {
    const s = JSON.parse(JSON.stringify(app.setup));
    s.players.forEach((p, i) => { if (!p.name.trim()) p.name = i === 0 ? 'あなた' : 'プレイヤー' + (i + 1); });
    return s;
  }

  // --- あそびかた・称号ノート・メニュー・一時停止 ---
  function buildHowtoGrids() {
    const map = { b: 'c0', y: 'c1', r: 'c2', g: 'c3' };
    document.querySelectorAll('.mini[data-grid]').forEach((el) => {
      const rows = el.dataset.grid.split('|');
      el.style.gridTemplateColumns = 'repeat(' + rows[0].length + ', 18px)';
      let html = '';
      for (const row of rows) {
        for (const ch of row) {
          if (map[ch]) html += '<span class="' + map[ch] + '"></span>';
          else if (ch === 'S') html += '<span class="star">★</span>';
          else if (ch === 'o') html += '<span class="ok">○</span>';
          else if (ch === 'x') html += '<span class="ng">×</span>';
          else html += '<span></span>';
        }
      }
      el.innerHTML = html;
    });
  }
  function openHowto() {
    howtoFromPlay = app.screen === 'play';
    if (howtoFromPlay) setPaused(true);
    howtoEl.classList.remove('hidden');
    store.write(S.KEYS.seenHowto, true); // どこから開いても「見た」ことにする（初回の自動表示を出さない）
  }
  function closeHowto() {
    howtoEl.classList.add('hidden');
    // 一時停止の画面・メニュー・称号ノートが開いているなら、止めたままにする
    if (howtoFromPlay && app.screen === 'play' && pauseEl.classList.contains('hidden') &&
      menuEl.classList.contains('hidden') && notesEl.classList.contains('hidden')) setPaused(false);
  }
  function resumeFromPause() {
    pauseEl.classList.add('hidden');
    if (!overlayOpen()) setPaused(false);
  }
  function openNotes() {
    const got = loadTitleIds();
    $('notes-count').textContent = got.length + '/' + R.TITLES.length;
    $('notes-grid').innerHTML = R.TITLES.map((t) => {
      const have = got.indexOf(t.id) >= 0;
      return '<div class="note' + (have ? '' : ' locked') + '"><b>' + (have ? t.name : '？？？') + '</b><span>' + t.hint + '</span></div>';
    }).join('');
    if (app.screen === 'play') setPaused(true);
    notesEl.classList.remove('hidden');
  }
  function closeNotes() {
    notesEl.classList.add('hidden');
    if (app.screen === 'play' && pauseEl.classList.contains('hidden') && menuEl.classList.contains('hidden')) setPaused(false);
  }
  function openMenu() {
    menuEl.classList.remove('hidden');
    if (app.screen === 'play') setPaused(true);
  }
  function closeMenu(silent) {
    menuEl.classList.add('hidden');
    if (!silent && app.screen === 'play' && pauseEl.classList.contains('hidden')) setPaused(false);
  }
  function updateMuteButton() {
    const b = $('btn-mute');
    b.classList.toggle('off', Sfx.muted);
    b.textContent = Sfx.muted ? '音なし' : '音';
  }
  function updateTouchBar() {
    const show = app.pointer.type === 'touch' && app.screen === 'play' && app.phase === 'human' && !!app.held;
    touchBarEl.classList.toggle('hidden', !show);
  }
  function onVisibility() {
    if (document.hidden && app.screen === 'play' && app.phase !== 'over') {
      setPaused(true);
      pauseEl.classList.remove('hidden');
    }
  }

  function bindDom() {
    $('btn-start').addEventListener('click', () => showScreen('setup'));
    $('btn-quick').addEventListener('click', () => startGame(normalizedSetup()));
    $('btn-howto').addEventListener('click', openHowto);
    $('btn-notes').addEventListener('click', openNotes);
    $('btn-setup-back').addEventListener('click', () => showScreen('title'));
    $('btn-setup-go').addEventListener('click', () => startGame(normalizedSetup()));
    $('btn-howto-close').addEventListener('click', closeHowto);
    $('btn-notes-close').addEventListener('click', closeNotes);
    $('btn-resume').addEventListener('click', resumeFromPause);
    $('btn-again').addEventListener('click', () => startGame(app.setup));
    $('btn-stronger').addEventListener('click', () => {
      const s = JSON.parse(JSON.stringify(app.setup));
      s.players.forEach((p) => { if (p.type === 'cpu') p.level = 'hard'; });
      startGame(s);
    });
    $('btn-change').addEventListener('click', () => showScreen('setup'));
    $('btn-to-title').addEventListener('click', () => showScreen('title'));
    // 右上のボタンは押したあとフォーカスを外す（Enter・スペースが結果の再戦などに届くように）
    const cornerClick = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
    cornerClick('btn-mute', () => { Sfx.ensure(); Sfx.setMuted(!Sfx.muted); });
    cornerClick('btn-help', openHowto);
    cornerClick('btn-menu', () => (menuEl.classList.contains('hidden') ? openMenu() : closeMenu()));
    menuEl.addEventListener('click', (e) => {
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'close') closeMenu();
      else if (act === 'notes') { closeMenu(true); openNotes(); }
      else if (act === 'restart') { closeMenu(true); startGame(app.setup); }
      else if (act === 'quit') { closeMenu(true); app.game = null; showScreen('title'); }
    });
    touchBarEl.addEventListener('click', (e) => {
      if (!canAct()) return;
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'rotate') rotateHeld(1);
      else if (act === 'flip') flipHeld();
      else if (act === 'place') tryPlace();
      else if (act === 'cancel') dropHeld();
    });
    document.addEventListener('pointerdown', () => Sfx.ensure(), { capture: true });
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', () => { if (app.pointer.type !== 'touch') { app.pointer.inside = false; app.hoverCell = null; updatePreview(); } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // 中クリックの自動スクロールを止める
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', resize);
    watchDpr();
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    bindSetup();
  }

  // ===== ループ =====
  function frame(now) {
    const dt = app.lastFrame ? Math.min(MAX_DT_MS, now - app.lastFrame) : 16;
    app.lastFrame = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // ===== 確認用のフック（ヘッドレス確認・自己テストから使う。遊びには影響しない） =====
  window.IroApp = {
    app, startGame, showScreen, shownTurnColor,
    /** CPU の考え方で n 手（パスも含む）を一気に進める */
    autoPlay(n) {
      const g = app.game;
      app.cpu = null; app.flow = null;
      for (let i = 0; i < n && !g.over; i++) {
        const r = R.resolveTurn(g);
        if (r.type !== 'play') continue;
        R.playMove(g, R.chooseCpuMove(g, g.turn, 'normal', rng).move);
      }
      beginTurn();
    },
    holdPiece(piece, rot, flip) {
      if (app.phase !== 'human') return false;
      app.held = { piece, rot: rot || 0, flip: !!flip, grabIndex: 0 };
      refreshHeld();
      return true;
    },
    boardCellToClient(x, y) { const c = boardCell(); return toClient(L.board.x + (x + 0.5) * c, L.board.y + (y + 0.5) * c); },
    traySlotToClient(piece) { const r = traySlotRect(piece); return toClient(r.x + r.w / 2, r.y + r.h / 2); },
  };

  function runSelfTestIfAsked() {
    if (params.get('test') !== '1') return;
    const s = document.createElement('script');
    s.src = 'tests/selftest.js';
    s.onload = () => {
      const r = window.IroSelfTest.run(R, S, (msg) => console.log('[いろかど自己テスト] ' + msg));
      console.log('[いろかど自己テスト] 合格 ' + r.pass + ' / 不合格 ' + r.fail);
    };
    document.head.appendChild(s);
  }

  function init() {
    resize();
    buildHowtoGrids();
    bindDom();
    updateMuteButton();
    showScreen('title');
    runSelfTestIfAsked();
    requestAnimationFrame(frame);
  }
  init();
})();
