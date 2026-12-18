/*
 * render.js — Canvas の描画と演出（粒子・ぬれた筋・コツンのつぶれ・湯気・ヒントの光）
 * 描画はすべてここにまとめてある。色は PALETTE（章ごとの上書きは CHAPTER_PALETTES）、演出の数値は FX_CONF。
 * 座標は CSS ピクセル（devicePixelRatio は resize() で ctx に掛けている）。
 * main.js から渡される view: { game, layout, showBoard, showPreview, hint, searching, tutorial }
 */
(function (root) {
  'use strict';
  var SB = root.SlideBath = root.SlideBath || {};
  var Core = SB.Core;

  var BASE_PALETTE = {
    bg: '#cfe9f0', bgLine: 'rgba(255,255,255,0.45)',
    // 背景: 壁画の下の腰壁タイルと、境目の木の見切り。壁画には薄いもやを重ねて盤を目立たせる
    tileA: '#e8f4f8', tileB: '#d8ebf2', tileLine: 'rgba(110,160,180,0.32)', rail: '#b98a5a', railDark: '#8a6a48',
    muralWash: 'rgba(255,255,255,0.24)', snow: 'rgba(255,255,255,0.85)',
    frame: '#8a6a48', frameDark: '#6d5236', frameLight: 'rgba(255,230,190,0.35)', tileShine: 'rgba(255,255,255,0.7)',
    chip: '#b98247', steamPuff: 'rgba(255,255,255,0.75)', speed: 'rgba(60,130,170,0.35)', wetShine: 'rgba(255,255,255,0.45)',
    matPress: 'rgba(150,70,85,0.28)', frameOutline: 'rgba(235,240,255,0.75)',
    floorA: '#f4fbfd', floorB: '#e4f3f8', grout: 'rgba(120,170,190,0.35)',
    wallTop: '#9aa8b8', wallSide: '#6f7d8e', wallLine: '#b9c5d2',
    bathRim: '#c98d52', bathRimDark: '#9c6a3a', bathWater: '#5cc3e0', bathWaterDeep: '#2f9cc4',
    mat: '#e9a0a8', matDark: '#c97a84', matStripe: 'rgba(255,255,255,0.55)',
    duck: '#ffd23a', duckShade: '#f0b400', beak: '#ff8a1f', eye: '#2b2b2b',
    tub: '#d9a066', tubDark: '#a8723f', tubBand: '#6b6f78', tubInner: '#e8bf8c',
    select: '#ff7a59', ghost: 'rgba(255,255,255,0.75)', ghostLine: 'rgba(40,110,150,0.45)',
    ghostGoal: '#ffb300', steam: 'rgba(255,255,255,0.55)', puff: 'rgba(255,255,255,0.9)', water: '#8fdcf2',
    wet: 'rgba(90,160,200,0.28)', hint: '#ffcf33', warm: 'rgba(255,170,90,0.16)', finger: 'rgba(255,255,255,0.9)'
  };
  // 章ごとの配色の上書き（腰壁タイルと壁画のもやを、壁画の色味に合わせる）
  var CHAPTER_PALETTES = {
    1: { bg: '#cfe9f0' },                                                                       // 朝の山と湖
    2: { bg: '#c7e4f5', tileA: '#e6f2fb', tileB: '#d2e6f5' },                                   // 昼の海と船
    3: { bg: '#f3dcc8', tileA: '#fbf0e4', tileB: '#f1dfcc', tileLine: 'rgba(190,140,100,0.32)',
         muralWash: 'rgba(255,240,225,0.2)' },                                                   // 夕焼けの松林
    4: { bg: '#d4e8d0', tileA: '#eef6ea', tileB: '#dbebd5', tileLine: 'rgba(120,160,110,0.32)' }, // 雨上がりの田んぼ
    5: { bg: '#c9cbe6', tileA: '#e4e6f4', tileB: '#d1d4ea', tileLine: 'rgba(110,115,170,0.32)',
         muralWash: 'rgba(215,220,255,0.1)' },                                                   // 月夜の竹林
    6: { bg: '#e6eef3', tileA: '#f4f8fa', tileB: '#e2eaf0' }                                     // 雪の露天風呂
  };
  var PALETTE = {};

  // 壁画の色（章ごと。どれもオリジナルの風景）
  var MURAL_COLORS = {
    1: { skyTop: '#a8d4ee', skyLow: '#fde4c4', sun: '#fff4cf', sunGlow: 'rgba(255,236,190,0.6)', far: '#a9c4dc', mid: '#80a9c0',
         near: '#8cbb97', lake: '#a8d9ea', lakeDeep: '#84c2da', shine: 'rgba(255,255,255,0.6)', isle: '#5f8f78', bird: '#5b6f80' },
    2: { skyTop: '#6fc0ec', skyLow: '#d6f0fb', cloud: '#ffffff', island: '#86b6c6', sea: '#47abd8', seaDeep: '#2a86bd',
         wave: 'rgba(255,255,255,0.55)', hull: '#c65a48', sail: '#fffaf0', sailStripe: '#e9a03b', mast: '#6d5236', bird: '#ffffff' },
    3: { skyTop: '#f39a8c', skyLow: '#fcd690', sun: '#fff0b3', far: '#c98e8e', sea: '#eba27a', shine: 'rgba(255,240,190,0.75)',
         sand: '#e9c79f', pine: '#5a4a5f', trunk: '#4a3c4e' },
    4: { skyTop: '#c9e0ef', skyLow: '#f0f6e9', rainbow: ['#f4a3a3', '#f7cf8f', '#f3ee9a', '#a9dca0', '#9fc8ef', '#b9a6e0'],
         hill: '#a6c6a2', hillNear: '#8fbb83', paddy: '#a3d27f', water: '#c8e7ee', levee: '#b99c6e', roof: '#6b5a4c',
         house: '#efe4cf', shine: 'rgba(255,255,255,0.75)' },
    5: { skyTop: '#232c58', skyLow: '#4b5794', star: 'rgba(255,255,240,0.85)', moon: '#fff5d6', moonGlow: 'rgba(255,245,214,0.32)',
         bambooFar: '#36605f', bambooNear: '#5b9672', node: 'rgba(20,40,40,0.5)', leafFar: '#2f5553', leaf: '#4c8463', ground: '#26354a' },
    6: { skyTop: '#c3d1df', skyLow: '#eef2f6', mountain: '#a9bcd0', snow: '#f8fbfd', snowShade: '#dde6ee', tree: '#4f6d68',
         rock: '#8a9099', rockLight: '#a9afb7', water: '#9fd6e3', steam: 'rgba(255,255,255,0.7)' }
  };

  var FX_CONF = {
    BUMP_MS: 170,          // 桶のコツンのつぶれが戻るまで
    DUCK_BUMP_MS: 280,     // アヒル（ゴム）のぷるぷるが収まるまで
    DUCK_WOBBLE_CYCLES: 2.5,      // アヒルのぷるぷるの回数（半周期の数）
    TUB_SQUASH_MUL: 0.6,          // 桶は木なので、つぶれを小さく1回だけ
    BUMP_SQUASH: 0.22,     // つぶれの強さ
    HITSTOP_MS: 40,        // 4マス以上滑ったとき、ぶつかった瞬間のつぶれを止めて見せる時間
    NUDGE_MS: 150, NUDGE_PX: 2,   // 動けない向き: その向きに 2px 震えるだけ
    SHAKE_MS: 120, SHAKE_PX: 2.5,
    SLIDE_STRETCH: 0.1,    // 滑っている間、進む向きに伸びる量
    DUCK_LEAN: 0.14,       // 滑っている間のアヒルの前のめり（ラジアン）
    SINK_MS: 420, SINK_DEPTH: 0.1,  // 入浴: 湯ぶねに吸い込まれて沈む
    BOB_HZ: 0.6, BOB_PX: 0.025,     // 入浴中のぷかぷか（マスに対する割合）
    MAT_PRESS_MS: 320,     // マットの繊維がつぶれて戻るまで
    SELECT_POP_MS: 180,    // 選んだ瞬間に選択の輪がきゅっと縮む
    PARTICLES: 128,        // 粒子の上限
    TRAILS: 12,
    WET_TRAIL_MS: 600,     // ぬれた筋が乾くまで（通った所から順に乾く）
    WARM_MS: 400,          // 入浴で画面がほんのり暖色になる時間
    SLIDE_EASE_LAST_CELL: 0.35,   // 最後の1マスの減速の強さ
    SELECT_PULSE_HZ: 1.6,
    HINT_PULSE_HZ: 2.2,
    CHILD_DUCK_SCALE: 0.82,       // 2羽目（子アヒル）の大きさ
    FINGER_LOOP_MS: 1600,         // チュートリアルの指のループ
    MURAL_H_RATIO: 0.6,    // 画面の上から何割を壁画にするか（残りは腰壁タイル）
    MURAL_MAX_SCALE: 2,    // 背景を作り置きするときの解像度の上限（メモリ節約）
    WAINSCOT_TILE_PX: 24, RAIL_PX: 10,
    SNOW_FLAKES: 28,       // 6章の雪の粒の数
    TITLE_LOOP_MS: 4600    // タイトルのアヒルのループ
  };

  var TAU = Math.PI * 2;
  var canvas, ctx, cssW = 0, cssH = 0, dpr = 1, chapterNo = 1;
  // 動きを減らす設定（main.js が prefers-reduced-motion を見て切り替える）。
  // オンのとき: 粒子・画面の揺れ・つぶれ／伸び・雪の動き・入浴のぷかぷか・ヒントや選択の点滅・タイトルのループを止める
  var reduced = false;
  var staticKey = '';   // 止まっている画面（タイトル・章えらび・一覧）を最後に描いたときの状態
  var shakeUntil = 0, shakeDir = 0, shakePx = FX_CONF.SHAKE_PX, warmT0 = -1e9;
  var matPress = { cell: -1, t0: -1e9 };
  var selMemo = { game: null, k: -1, t0: -1e9 };

  // 粒子とぬれた筋は使い回す（毎フレーム new しない）
  var parts = [];
  for (var p = 0; p < FX_CONF.PARTICLES; p++) parts.push({ alive: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, t0: 0, life: 0, size: 0, a: 0 });
  var trails = [];
  for (var q = 0; q < FX_CONF.TRAILS; q++) trails.push({ alive: false, x0: 0, y0: 0, x1: 0, y1: 0, t0: 0, dur: 1, cells: 1 });
  var KIND_PUFF = 1, KIND_RING = 2, KIND_DROP = 3, KIND_CHIP = 4, KIND_STEAM = 5, KIND_IMPACT = 6, KIND_FIBER = 7;

  // 6章の雪（位置は 0〜1 の割合で持ち、毎フレーム計算するだけ）
  var snowFlakes = [];
  (function () {
    var r = seededRandom(6);
    for (var i = 0; i < FX_CONF.SNOW_FLAKES; i++) snowFlakes.push({ x: r(), y: r(), v: 0.04 + r() * 0.05, sw: 0.5 + r(), ph: r() * TAU, r: 1 + r() * 2 });
  })();

  function init(c) { canvas = c; ctx = c.getContext('2d'); setChapter(1); resize(); }

  function setChapter(ch) {
    chapterNo = MURAL_COLORS[ch] ? ch : 1;
    var over = CHAPTER_PALETTES[ch] || {};
    for (var k in BASE_PALETTE) PALETTE[k] = over[k] || BASE_PALETTE[k];
    gradCache = {};
    staticKey = '';
  }

  function setReducedMotion(on) {
    reduced = !!on;
    staticKey = ''; titleDrawn = false;
    if (reduced) { shakeUntil = 0; Fx.clear(); }
  }

  // 大きさも解像度も同じなら canvas を作り直さない（作り直すと中身が消えて、描き直しが必要になる）
  function resize() {
    var nd = Math.min(root.devicePixelRatio || 1, 3), nw = root.innerWidth, nh = root.innerHeight;
    if (nd === dpr && nw === cssW && nh === cssH && canvas.width === Math.round(nw * nd)) return;
    dpr = nd; cssW = nw; cssH = nh;
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    staticKey = '';
    if (titleCanvas) setTitleCanvas(titleCanvas);
  }

  function seededRandom(seed) {
    var s = (seed * 2654435761) >>> 0 || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // 盤をおさめる位置とマスの大きさ。rect は盤を置いてよい範囲 { x, y, w, h }（CSS px）
  function computeLayout(board, rect, maxCell) {
    var pad = 12, frame = 10;
    var availW = rect.w - pad * 2 - frame * 2, availH = rect.h - pad * 2 - frame * 2;
    var cell = Math.max(8, Math.floor(Math.min(availW / board.w, availH / board.h, maxCell)));
    var bw = cell * board.w, bh = cell * board.h;
    return {
      cell: cell, w: board.w, h: board.h, frame: frame,
      ox: Math.round(rect.x + (rect.w - bw) / 2), oy: Math.round(rect.y + (rect.h - bh) / 2)
    };
  }

  // 画面座標 → マス番号（盤の外は -1）
  function cellAt(L, px, py) {
    var x = Math.floor((px - L.ox) / L.cell), y = Math.floor((py - L.oy) / L.cell);
    if (x < 0 || y < 0 || x >= L.w || y >= L.h) return -1;
    return y * L.w + x;
  }

  // ---------------------------------------------------------------
  // 演出の呼び出し口（main.js はここだけを呼ぶ。座標はマス単位）
  // ---------------------------------------------------------------
  // 空きがなければ何もしない（粒子数の上限 = FX_CONF.PARTICLES）
  function spawn(kind, x, y, vx, vy, life, size, now, angle) {
    if (reduced) return;
    for (var i = 0; i < parts.length; i++) {
      var o = parts[i];
      if (o.alive) continue;
      o.alive = true; o.kind = kind; o.x = x; o.y = y; o.vx = vx; o.vy = vy; o.t0 = now; o.life = life; o.size = size; o.a = angle || 0;
      return;
    }
  }

  var Fx = {
    // ぶつかった面から白い粉と当たりの輪。cells は滑ったマス数（4マス以上・6マス以上で一段ずつ大きく）
    // isDuck = false（桶）は木くずが少し跳ね、揺れも少し強い
    knock: function (x, y, dir, now, cells, isDuck) {
      var big = cells >= 6 ? 1.6 : cells >= 4 ? 1.3 : 1;
      var dx = Core.DX[dir], dy = Core.DY[dir], px = -dy, py = dx;
      var cx = x + dx * 0.5, cy = y + dy * 0.5, n = big > 1.4 ? 8 : 6;
      for (var i = 0; i < n; i++) {
        var a = (i / (n - 1) - 0.5) * 1.6;
        spawn(KIND_PUFF, cx, cy, (px * a - dx * 0.4) * 1.6 * big, (py * a - dy * 0.4) * 1.6 * big, 320, 0.09 * big, now);
      }
      spawn(KIND_IMPACT, cx, cy, 0, 0, 180, 0.1 * big, now, Math.atan2(dy, dx));
      if (isDuck === false) {
        for (var j = 0; j < 3; j++) spawn(KIND_CHIP, cx, cy, px * (j - 1) * 0.9 - dx * 0.8, py * (j - 1) * 0.9 - dy * 0.8 - 1.2, 420, 0.045, now);
      }
      if (!reduced) { shakeUntil = now + FX_CONF.SHAKE_MS; shakeDir = dir; }
      shakePx = FX_CONF.SHAKE_PX * (isDuck === false ? 1.3 : 1) * (big > 1.4 ? 1.4 : 1);
    },
    // マットで止まる: 繊維がふわっと舞い、マットが少しへこむ
    mat: function (x, y, now, w) {
      for (var i = 0; i < 5; i++) {
        var a = i / 5 * TAU + 0.4;
        spawn(KIND_FIBER, x, y + 0.25, Math.cos(a) * 0.6, Math.sin(a) * 0.3 - 0.2, 300, 0.045, now);
      }
      matPress.cell = w ? y * w + x : -1; matPress.t0 = now;
    },
    // 湯ぶねを通り過ぎた: 小さな波紋2重としずく（「あっ、惜しい」）
    ripple: function (x, y, now) {
      spawn(KIND_RING, x, y, 0, 0, 500, 0.15, now);
      spawn(KIND_RING, x, y, 0, 0, 450, 0.08, now + 110);
      for (var i = 0; i < 3; i++) spawn(KIND_DROP, x, y, (i - 1) * 0.8, -1.4, 450, 0.05, now);
    },
    // 入浴。full = false は子アヒル面の1羽目（ちゃぽんだけ。湯気と暖色は省略）
    splash: function (x, y, now, full) {
      spawn(KIND_RING, x, y, 0, 0, 700, full ? 0.5 : 0.3, now);
      if (full) {
        spawn(KIND_RING, x, y, 0, 0, 900, 0.3, now + 120);
        warmT0 = now;
        for (var s = 0; s < 5; s++) spawn(KIND_STEAM, x + (s - 2) * 0.16, y - 0.1, (s - 2) * 0.05, -0.9 - (s % 2) * 0.3, 1100, 0.14, now + 120 + s * 60);
      }
      var n = full ? 12 : 6;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * TAU;
        spawn(KIND_DROP, x, y, Math.cos(a) * 1.8, Math.sin(a) * 1.8 - 1.5, 600, 0.07, now);
      }
    },
    // ぬれた筋（滑った跡）。コマの後を追って伸び、通った所から順に乾く。dur は滑る時間
    trail: function (from, to, w, now, dur) {
      for (var i = 0; i < trails.length; i++) {
        var t = trails[i];
        if (t.alive) continue;
        t.alive = true; t.x0 = from % w; t.y0 = (from / w) | 0; t.x1 = to % w; t.y1 = (to / w) | 0; t.t0 = now;
        t.cells = Math.max(1, Math.abs(t.x1 - t.x0) + Math.abs(t.y1 - t.y0));
        t.dur = dur > 0 ? dur : 1;
        return;
      }
    },
    clear: function () {
      for (var i = 0; i < parts.length; i++) parts[i].alive = false;
      for (var j = 0; j < trails.length; j++) trails[j].alive = false;
      warmT0 = -1e9; shakeUntil = 0; matPress.cell = -1;
    }
  };

  // ---------------------------------------------------------------
  // 描画
  // ---------------------------------------------------------------
  function frame(now, view) {
    var g = view.game, board = !!g && view.showBoard && !!view.layout;
    if (view.screen === 'title') drawTitleScene(now);
    // 盤のない画面は、背景が動かない（6章の雪がない／動きを減らす設定）なら、変化があったときだけ描く
    if (!board) {
      var key = view.screen + '|' + chapterNo + '|' + cssW + 'x' + cssH + '@' + dpr;
      var animated = chapterNo === 6 && !reduced;
      if (!animated && key === staticKey) return;
      staticKey = key;
    } else staticKey = '';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground();
    drawAmbient(now);
    if (!board) return;
    var L = view.layout;
    ctx.save();
    if (now < shakeUntil) {
      var k = (shakeUntil - now) / FX_CONF.SHAKE_MS * shakePx;
      ctx.translate(Core.DX[shakeDir] * k, Core.DY[shakeDir] * k);
    }
    drawBoard(L, g.board, now);
    drawTrails(L, now);
    if (view.showPreview) drawPreview(L, g, now);
    if (view.hint) drawHint(L, g, view.hint, now);
    drawPieces(L, g, now);
    drawParticles(L, now);
    if (view.tutorial) drawFinger(L, g, now);
    if (view.searching) drawSearching(L, now);
    ctx.restore();
    drawWarm(now);
  }

  // ---------------------------------------------------------------
  // 背景: 上に章ごとの壁画、下に腰壁タイル。章か画面サイズが変わったときだけ別の canvas に描いて作り置きし、
  // 毎フレームは drawImage 1回だけ（グラデーションもここで1回作るだけ）
  // ---------------------------------------------------------------
  var bgCanvas = null, bgCtx = null, bgKey = '', bgOk = false;
  function ensureBackground() {
    var key = chapterNo + ':' + cssW + 'x' + cssH + '@' + dpr;
    if (key === bgKey) return bgOk;
    bgKey = key; bgOk = false;
    try {
      if (!bgCanvas) { bgCanvas = root.document.createElement('canvas'); bgCtx = bgCanvas.getContext('2d'); }
      if (!bgCtx) return false;
      var s = Math.min(dpr, FX_CONF.MURAL_MAX_SCALE);
      bgCanvas.width = Math.max(1, Math.round(cssW * s)); bgCanvas.height = Math.max(1, Math.round(cssH * s));
      bgCtx.setTransform(s, 0, 0, s, 0, 0);
      paintBackground(bgCtx, cssW, cssH);
      bgOk = true;
    } catch (e) { bgOk = false; }
    return bgOk;
  }

  function drawBackground() {
    if (ensureBackground()) { ctx.drawImage(bgCanvas, 0, 0, cssW, cssH); return; }
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, cssW, cssH);
  }

  function paintBackground(b, w, h) {
    var mh = Math.round(h * FX_CONF.MURAL_H_RATIO), rail = FX_CONF.RAIL_PX, ts = FX_CONF.WAINSCOT_TILE_PX;
    b.save();
    b.beginPath(); b.rect(0, 0, w, mh); b.clip();
    MURALS[chapterNo](b, w, mh, seededRandom(chapterNo * 101));
    b.fillStyle = PALETTE.muralWash; b.fillRect(0, 0, w, mh);
    b.restore();
    // 腰壁タイル
    b.fillStyle = PALETTE.tileA; b.fillRect(0, mh, w, h - mh);
    b.fillStyle = PALETTE.tileB;
    for (var y = mh + rail, row = 0; y < h; y += ts, row++) {
      for (var x = (row % 2) * ts; x < w; x += ts * 2) b.fillRect(x, y, ts, ts);
    }
    b.strokeStyle = PALETTE.tileLine; b.lineWidth = 1;
    b.beginPath();
    for (var gy = mh + rail; gy < h; gy += ts) { b.moveTo(0, gy + 0.5); b.lineTo(w, gy + 0.5); }
    for (var gx = 0; gx < w; gx += ts) { b.moveTo(gx + 0.5, mh + rail); b.lineTo(gx + 0.5, h); }
    b.stroke();
    // 木の見切り（壁画とタイルの境目）
    b.fillStyle = PALETTE.railDark; b.fillRect(0, mh - 2, w, rail + 4);
    b.fillStyle = PALETTE.rail; b.fillRect(0, mh - 2, w, rail);
    b.fillStyle = PALETTE.frameLight; b.fillRect(0, mh - 2, w, 2);
  }

  // 動く背景は 6章の雪だけ（1パスでまとめて描く）
  function drawAmbient(now) {
    if (chapterNo !== 6) return;
    var s = reduced ? 0 : now / 1000;   // 動きを減らす設定では雪は止まった絵にする
    ctx.fillStyle = PALETTE.snow;
    ctx.beginPath();
    for (var i = 0; i < snowFlakes.length; i++) {
      var f = snowFlakes[i], y = ((f.y + s * f.v) % 1) * (cssH + 20) - 10;
      var x = f.x * cssW + Math.sin(s * f.sw + f.ph) * 14;
      ctx.moveTo(x + f.r, y); ctx.arc(x, y, f.r, 0, TAU);
    }
    ctx.fill();
  }

  // ---- 壁画の部品 ----
  function circ(b, x, y, r) { b.moveTo(x + r, y); b.arc(x, y, r, 0, TAU); }
  function vgrad(b, w, y0, y1, top, low) {
    var gr = b.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, top); gr.addColorStop(1, low);
    b.fillStyle = gr; b.fillRect(0, y0, w, y1 - y0);
  }
  function glow(b, x, y, r0, r1, color) {
    var gr = b.createRadialGradient(x, y, r0, x, y, r1);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,255,255,0)');
    b.fillStyle = gr; b.fillRect(x - r1, y - r1, r1 * 2, r1 * 2);
  }
  // 山並み。peaks = [[中心x(画面幅の割合), 高さ(0〜1), 半幅(画面幅の割合)], ...]、rough はでこぼこ
  function ridge(b, w, baseY, bottomY, hScale, peaks, color, rough) {
    var step = Math.max(4, w / 120);
    b.fillStyle = color;
    b.beginPath(); b.moveTo(0, bottomY);
    for (var x = 0; x <= w + step; x += step) {
      var u = x / w, hg = 0;
      for (var i = 0; i < peaks.length; i++) {
        var pk = peaks[i], d = Math.abs(u - pk[0]) / pk[2];
        if (d < 1) hg = Math.max(hg, pk[1] * (1 - d) * (1 - d * 0.35));
      }
      hg += rough * (Math.sin(u * 37) * 0.5 + Math.sin(u * 91 + 1.3) * 0.3);
      b.lineTo(x, baseY - Math.max(0, hg) * hScale);
    }
    b.lineTo(w, bottomY); b.closePath(); b.fill();
  }
  function cloud(b, x, y, r, color) {
    b.fillStyle = color; b.beginPath();
    circ(b, x, y, r); circ(b, x + r * 0.95, y + r * 0.25, r * 0.72); circ(b, x - r * 0.95, y + r * 0.3, r * 0.62); circ(b, x + r * 0.25, y - r * 0.45, r * 0.62);
    b.fill();
  }
  function bird(b, x, y, s, color) {
    b.strokeStyle = color; b.lineWidth = Math.max(1, s * 0.18); b.lineCap = 'round';
    b.beginPath(); b.moveTo(x - s, y); b.quadraticCurveTo(x - s * 0.4, y - s * 0.5, x, y); b.quadraticCurveTo(x + s * 0.4, y - s * 0.5, x + s, y); b.stroke();
    b.lineCap = 'butt';
  }

  // ---- 6章ぶんの壁画（すべてオリジナルの風景） ----
  var MURALS = {
    // 1章: 朝の山と湖
    1: function (b, w, h, rnd) {
      var C = MURAL_COLORS[1], hz = h * 0.62, m = Math.min(w, h);
      vgrad(b, w, 0, hz, C.skyTop, C.skyLow);
      var sx = w * 0.7, sy = hz - h * 0.17, sr = m * 0.07;
      glow(b, sx, sy, sr * 0.6, sr * 4, C.sunGlow);
      b.fillStyle = C.sun; b.beginPath(); circ(b, sx, sy, sr); b.fill();
      var midPeaks = [[0.05, 0.7, 0.25], [0.35, 0.9, 0.25], [0.62, 0.6, 0.2], [1.0, 0.8, 0.25]];
      ridge(b, w, hz, hz + 1, h * 0.42, [[0.18, 0.8, 0.28], [0.45, 0.55, 0.22], [0.86, 0.95, 0.3]], C.far, 0.03);
      ridge(b, w, hz, hz + 1, h * 0.25, midPeaks, C.mid, 0.04);
      vgrad(b, w, hz, h, C.lake, C.lakeDeep);
      // 山の映り込み（上下反転してうすく）
      b.save(); b.globalAlpha = 0.25; b.translate(0, hz * 2); b.scale(1, -1);
      ridge(b, w, hz, hz + 1, h * 0.25, midPeaks, C.mid, 0.04);
      b.restore();
      // 朝日の映り込み
      b.fillStyle = C.shine;
      for (var i = 0; i < 7; i++) {
        var yy = hz + 6 + i * (h - hz) * 0.11, ww = sr * (1.8 - i * 0.18);
        b.fillRect(sx - ww / 2 + (rnd() - 0.5) * sr * 0.4, yy, ww, 2);
      }
      // 小島と木
      var ix = w * 0.3, iy = hz + (h - hz) * 0.32;
      b.fillStyle = C.isle; b.beginPath(); b.ellipse(ix, iy, m * 0.09, m * 0.018, 0, 0, TAU); b.fill();
      b.beginPath(); circ(b, ix - m * 0.03, iy - m * 0.03, m * 0.028); circ(b, ix + m * 0.012, iy - m * 0.045, m * 0.035); circ(b, ix + m * 0.05, iy - m * 0.025, m * 0.022); b.fill();
      // 手前の岸
      ridge(b, w, h, h + 1, h * 0.12, [[0.0, 1, 0.35], [0.95, 0.7, 0.2]], C.near, 0.05);
      bird(b, w * 0.42, h * 0.2, m * 0.016, C.bird); bird(b, w * 0.47, h * 0.17, m * 0.012, C.bird); bird(b, w * 0.5, h * 0.22, m * 0.01, C.bird);
    },
    // 2章: 昼の海と船
    2: function (b, w, h, rnd) {
      var C = MURAL_COLORS[2], hz = h * 0.56, m = Math.min(w, h);
      vgrad(b, w, 0, hz, C.skyTop, C.skyLow);
      for (var c = 0; c < 4; c++) cloud(b, w * (0.12 + c * 0.27 + rnd() * 0.06), h * (0.14 + rnd() * 0.2), m * (0.045 + rnd() * 0.03), C.cloud);
      ridge(b, w, hz, hz + 1, h * 0.12, [[0.18, 1, 0.12], [0.27, 0.6, 0.08], [0.9, 0.5, 0.1]], C.island, 0.02);
      vgrad(b, w, hz, h, C.sea, C.seaDeep);
      // 波（遠くは細かく、手前は大きく）
      b.strokeStyle = C.wave;
      for (var r = 0; r < 8; r++) {
        var f = (r + 1) / 8, y = hz + (h - hz) * Math.pow(f, 1.5), sp = m * (0.04 + f * 0.1), amp = sp * 0.12;
        b.lineWidth = 1 + f * 2;
        b.beginPath();
        for (var x = (r % 2) * sp * 0.5 - sp; x < w + sp; x += sp) { b.moveTo(x, y); b.quadraticCurveTo(x + sp * 0.25, y + amp, x + sp * 0.5, y); }
        b.stroke();
      }
      // 帆船
      var bx = w * 0.64, by = hz + (h - hz) * 0.3, s = m * 0.11;
      b.fillStyle = C.hull; b.beginPath();
      b.moveTo(bx - s * 0.6, by); b.lineTo(bx + s * 0.65, by); b.lineTo(bx + s * 0.45, by + s * 0.2); b.lineTo(bx - s * 0.45, by + s * 0.2); b.closePath(); b.fill();
      b.fillStyle = C.mast; b.fillRect(bx - s * 0.02, by - s * 0.95, s * 0.04, s * 0.95);
      b.fillStyle = C.sail; b.beginPath(); b.moveTo(bx + s * 0.03, by - s * 0.92); b.lineTo(bx + s * 0.55, by - s * 0.08); b.lineTo(bx + s * 0.03, by - s * 0.08); b.closePath(); b.fill();
      b.beginPath(); b.moveTo(bx - s * 0.03, by - s * 0.75); b.lineTo(bx - s * 0.42, by - s * 0.08); b.lineTo(bx - s * 0.03, by - s * 0.08); b.closePath(); b.fill();
      b.fillStyle = C.sailStripe; b.fillRect(bx + s * 0.03, by - s * 0.4, s * 0.3, s * 0.07);
      for (var g = 0; g < 3; g++) bird(b, w * (0.3 + g * 0.06), h * (0.3 + (g % 2) * 0.04), m * 0.014, C.bird);
    },
    // 3章: 夕焼けの松林
    3: function (b, w, h) {
      var C = MURAL_COLORS[3], hz = h * 0.64, m = Math.min(w, h);
      vgrad(b, w, 0, hz, C.skyTop, C.skyLow);
      var sx = w * 0.4, sr = m * 0.13;
      b.fillStyle = C.sun; b.beginPath(); circ(b, sx, hz, sr); b.fill();
      ridge(b, w, hz, hz + 1, h * 0.06, [[0.85, 1, 0.2]], C.far, 0.02);
      var shore = hz + (h - hz) * 0.5;
      b.fillStyle = C.sea; b.fillRect(0, hz, w, shore - hz + 2);
      b.fillStyle = C.shine;
      for (var i = 0; i < 6; i++) { var ww = sr * (1.6 - i * 0.2); b.fillRect(sx - ww / 2, hz + 5 + i * (shore - hz) * 0.15, ww, 2); }
      b.fillStyle = C.sand; b.beginPath(); b.moveTo(0, shore); b.quadraticCurveTo(w * 0.5, shore - (h - hz) * 0.15, w, shore + (h - hz) * 0.1); b.lineTo(w, h); b.lineTo(0, h); b.closePath(); b.fill();
      pine(b, w * 0.07, h, m * 0.5, 0.15, C); pine(b, w * 0.2, h * 0.98, m * 0.32, -0.1, C);
      pine(b, w * 0.88, h, m * 0.55, -0.18, C); pine(b, w * 0.97, h * 0.96, m * 0.35, 0.08, C); pine(b, w * 0.72, h * 0.95, m * 0.22, 0.12, C);
    },
    // 4章: 雨上がりの田んぼ
    4: function (b, w, h) {
      var C = MURAL_COLORS[4], hz = h * 0.5, m = Math.min(w, h);
      vgrad(b, w, 0, hz, C.skyTop, C.skyLow);
      // 虹（うすく）
      var R = Math.min(w * 0.42, h * 0.75), band = R * 0.035;
      b.globalAlpha = 0.4;
      for (var i = 0; i < C.rainbow.length; i++) {
        b.strokeStyle = C.rainbow[i]; b.lineWidth = band;
        b.beginPath(); b.arc(w * 0.62, hz + h * 0.05, R - i * band, Math.PI, TAU); b.stroke();
      }
      b.globalAlpha = 1;
      ridge(b, w, hz, hz + 1, h * 0.2, [[0.1, 0.8, 0.3], [0.5, 0.5, 0.3], [0.95, 0.9, 0.25]], C.hill, 0.03);
      ridge(b, w, hz, hz + 1, h * 0.08, [[0.2, 1, 0.25], [0.75, 0.7, 0.3]], C.hillNear, 0.03);
      // 農家
      var hx = w * 0.2, hy = hz - h * 0.075, hs = m * 0.05;
      b.fillStyle = C.house; b.fillRect(hx - hs, hy, hs * 2, hs * 0.9);
      b.fillStyle = C.roof; b.beginPath(); b.moveTo(hx - hs * 1.3, hy + hs * 0.05); b.lineTo(hx, hy - hs * 0.8); b.lineTo(hx + hs * 1.3, hy + hs * 0.05); b.closePath(); b.fill();
      // 田んぼ（手前ほど幅の広い帯）と、空を映した水
      b.fillStyle = C.paddy; b.fillRect(0, hz, w, h - hz);
      var rows = 6;
      for (var r = 0; r < rows; r++) {
        var y0 = hz + (h - hz) * Math.pow(r / rows, 1.5), y1 = hz + (h - hz) * Math.pow((r + 1) / rows, 1.5);
        if (r % 2 === 0) { b.fillStyle = C.water; b.fillRect(0, y0 + 1, w, (y1 - y0) * 0.75); }
      }
      // あぜ道（消失点に向かう線）
      var vx = w * 0.5, vy = hz - h * 0.4;
      b.strokeStyle = C.levee; b.lineWidth = 2;
      b.beginPath();
      for (var k = -3; k <= 3; k++) {
        var bx = vx + k * w * 0.3, t0 = (hz - vy) / (h - vy);
        b.moveTo(vx + (bx - vx) * t0, hz); b.lineTo(bx, h);
      }
      for (var r2 = 1; r2 < rows; r2++) { var ly = hz + (h - hz) * Math.pow(r2 / rows, 1.5); b.moveTo(0, ly); b.lineTo(w, ly); }
      b.stroke();
      b.fillStyle = C.shine;
      for (var s = 0; s < 6; s++) { b.beginPath(); b.ellipse(w * (0.1 + s * 0.16), hz + (h - hz) * (0.12 + (s % 3) * 0.25), m * 0.02, m * 0.004, 0, 0, TAU); b.fill(); }
    },
    // 5章: 月夜の竹林
    5: function (b, w, h, rnd) {
      var C = MURAL_COLORS[5], m = Math.min(w, h);
      vgrad(b, w, 0, h, C.skyTop, C.skyLow);
      b.fillStyle = C.star; b.beginPath();
      for (var i = 0; i < 40; i++) circ(b, rnd() * w, rnd() * h * 0.6, 0.6 + rnd() * 1.1);
      b.fill();
      var mx = w * 0.66, my = h * 0.26, mr = m * 0.08;
      glow(b, mx, my, mr, mr * 3.5, C.moonGlow);
      b.fillStyle = C.moon; b.beginPath(); circ(b, mx, my, mr); b.fill();
      bamboo(b, h, [0.02, 0.12, 0.22, 0.4, 0.78, 0.9, 0.99], m * 0.016, C.bambooFar, C.leafFar, C, rnd);
      bamboo(b, h, [0.06, 0.17, 0.85, 0.95], m * 0.028, C.bambooNear, C.leaf, C, rnd);
      b.fillStyle = C.ground; b.beginPath(); b.ellipse(w * 0.5, h * 1.02, w * 0.7, h * 0.08, 0, 0, TAU); b.fill();
      function bamboo(bb, hh, xs, sw, color, leaf, CC, r) {
        for (var j = 0; j < xs.length; j++) {
          var x = xs[j] * w;
          bb.fillStyle = color; bb.fillRect(x - sw / 2, 0, sw, hh);
          bb.fillStyle = CC.node;
          for (var y = (r() * 0.1 + 0.05) * hh; y < hh; y += hh * 0.13) bb.fillRect(x - sw / 2, y, sw, Math.max(1, sw * 0.18));
          bb.fillStyle = leaf;
          for (var l = 0; l < 4; l++) {
            var ly = hh * (0.1 + r() * 0.6), side = r() < 0.5 ? -1 : 1;
            bb.beginPath(); bb.ellipse(x + side * sw * 2.2, ly, sw * 2.2, sw * 0.45, side * 0.5, 0, TAU); bb.fill();
          }
        }
      }
    },
    // 6章: 雪の露天風呂
    6: function (b, w, h, rnd) {
      var C = MURAL_COLORS[6], hz = h * 0.55, m = Math.min(w, h);
      vgrad(b, w, 0, hz, C.skyTop, C.skyLow);
      var peaks = [[0.15, 0.7, 0.25], [0.48, 1, 0.3], [0.85, 0.75, 0.25]];
      ridge(b, w, hz, hz + 1, h * 0.38, peaks, C.mountain, 0.02);
      // 雪をかぶった山頂（上の方だけ白く）
      b.save(); b.beginPath(); b.rect(0, 0, w, hz - h * 0.2); b.clip();
      ridge(b, w, hz, hz + 1, h * 0.38, peaks, C.snow, 0.02);
      b.restore();
      b.fillStyle = C.snow; b.fillRect(0, hz, w, h - hz);
      b.fillStyle = C.snowShade; b.fillRect(0, hz, w, 3);
      // 雪の針葉樹
      for (var i = 0; i < 9; i++) {
        var tx = w * (i / 8) + (rnd() - 0.5) * w * 0.05, th = m * (0.08 + rnd() * 0.06);
        if (tx > w * 0.36 && tx < w * 0.64) th *= 0.6;
        b.fillStyle = C.tree; b.beginPath(); b.moveTo(tx, hz - th); b.lineTo(tx + th * 0.35, hz + 2); b.lineTo(tx - th * 0.35, hz + 2); b.closePath(); b.fill();
        b.fillStyle = C.snow; b.beginPath(); b.moveTo(tx, hz - th); b.lineTo(tx + th * 0.14, hz - th * 0.6); b.lineTo(tx - th * 0.14, hz - th * 0.6); b.closePath(); b.fill();
      }
      // 岩に囲まれた露天風呂と湯気
      var px = w * 0.26, py = h * 0.86, rx = Math.max(w * 0.18, m * 0.2), ry = h * 0.06;
      b.fillStyle = C.water; b.beginPath(); b.ellipse(px, py, rx, ry, 0, 0, TAU); b.fill();
      for (var k = 0; k < 14; k++) {
        var a = k / 14 * TAU, rr = m * (0.03 + rnd() * 0.015);
        b.fillStyle = k % 2 ? C.rock : C.rockLight;
        b.beginPath(); b.ellipse(px + Math.cos(a) * rx, py + Math.sin(a) * ry, rr * 1.3, rr * 0.8, 0, 0, TAU); b.fill();
        b.fillStyle = C.snow; b.beginPath(); b.ellipse(px + Math.cos(a) * rx, py + Math.sin(a) * ry - rr * 0.5, rr * 0.9, rr * 0.3, 0, 0, TAU); b.fill();
      }
      b.strokeStyle = C.steam; b.lineWidth = Math.max(2, m * 0.01); b.lineCap = 'round';
      for (var s = 0; s < 4; s++) {
        var sx = px + (s - 1.5) * rx * 0.4;
        b.beginPath(); b.moveTo(sx, py - ry * 0.3); b.bezierCurveTo(sx - m * 0.03, py - h * 0.08, sx + m * 0.03, py - h * 0.12, sx, py - h * 0.18); b.stroke();
      }
      b.lineCap = 'butt';
    }
  };

  // 松: ゆるく曲がった幹に、平たい葉の段を重ねる
  function pine(b, x, baseY, size, lean, C) {
    var topX = x + lean * size, topY = baseY - size;
    b.strokeStyle = C.trunk; b.lineWidth = Math.max(2, size * 0.05); b.lineCap = 'round';
    b.beginPath(); b.moveTo(x, baseY); b.quadraticCurveTo(x - lean * size * 0.6, baseY - size * 0.5, topX, topY); b.stroke();
    b.lineCap = 'butt';
    b.fillStyle = C.pine;
    var tiers = [[0.0, 0.32], [0.18, 0.42], [0.38, 0.36], [0.6, 0.26]];
    for (var i = 0; i < tiers.length; i++) {
      var u = tiers[i][0], cx = topX + (x - topX) * u * 0.6 + (i % 2 ? -1 : 1) * size * 0.08, cy = topY + size * u * 0.75;
      b.beginPath(); b.ellipse(cx, cy, size * tiers[i][1], size * 0.07, 0, 0, TAU); b.fill();
    }
  }

  function drawWarm(now) {
    var u = (now - warmT0) / FX_CONF.WARM_MS;
    if (u < 0 || u > 1) return;
    ctx.globalAlpha = Math.sin(u * Math.PI);
    ctx.fillStyle = PALETTE.warm; ctx.fillRect(0, 0, cssW, cssH);
    ctx.globalAlpha = 1;
  }

  function drawBoard(L, board, now) {
    var c = L.cell, f = L.frame, bw = c * L.w, bh = c * L.h;
    // 木の枠
    roundRect(L.ox - f, L.oy - f + 4, bw + f * 2, bh + f * 2, 10); ctx.fillStyle = PALETTE.frameDark; ctx.fill();
    roundRect(L.ox - f, L.oy - f, bw + f * 2, bh + f * 2, 10); ctx.fillStyle = PALETTE.frame; ctx.fill();
    ctx.fillStyle = PALETTE.frameLight; ctx.fillRect(L.ox - f + 6, L.oy - f + 2, bw + f * 2 - 12, 2);
    // 5章は夜の壁画で木枠が沈むので、外側に明るい縁取りを入れる
    if (chapterNo === 5) {
      roundRect(L.ox - f - 2, L.oy - f - 2, bw + f * 2 + 4, bh + f * 2 + 8, 12);
      ctx.strokeStyle = PALETTE.frameOutline; ctx.lineWidth = 2.5; ctx.stroke();
    }
    // 床のタイル（ぬれたつやを左上に1本ずつ。1パスでまとめて描く）
    for (var y = 0; y < L.h; y++) for (var x = 0; x < L.w; x++) {
      ctx.fillStyle = (x + y) % 2 ? PALETTE.floorB : PALETTE.floorA;
      ctx.fillRect(L.ox + x * c, L.oy + y * c, c, c);
    }
    ctx.strokeStyle = PALETTE.tileShine; ctx.lineWidth = Math.max(1, c * 0.025); ctx.lineCap = 'round';
    ctx.beginPath();
    for (var sy = 0; sy < L.h; sy++) for (var sx = 0; sx < L.w; sx++) {
      var tx = L.ox + sx * c, ty = L.oy + sy * c;
      ctx.moveTo(tx + c * 0.14, ty + c * 0.32); ctx.lineTo(tx + c * 0.14, ty + c * 0.14); ctx.lineTo(tx + c * 0.32, ty + c * 0.14);
    }
    ctx.stroke(); ctx.lineCap = 'butt';
    ctx.strokeStyle = PALETTE.grout; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 1; gx < L.w; gx++) { ctx.moveTo(L.ox + gx * c + 0.5, L.oy); ctx.lineTo(L.ox + gx * c + 0.5, L.oy + bh); }
    for (var gy = 1; gy < L.h; gy++) { ctx.moveTo(L.ox, L.oy + gy * c + 0.5); ctx.lineTo(L.ox + bw, L.oy + gy * c + 0.5); }
    ctx.stroke();
    ctx.strokeRect(L.ox + 0.5, L.oy + 0.5, bw - 1, bh - 1);
    for (var i = 0; i < board.walls.length; i++) {
      if (board.isBath[i]) drawBath(L, i, now);
      else if (board.mats[i]) drawMat(L, i, now);
      else if (board.walls[i]) drawWall(L, i);
    }
  }

  function cellX(L, i) { return L.ox + (i % L.w) * L.cell; }
  function cellY(L, i) { return L.oy + ((i / L.w) | 0) * L.cell; }

  function drawWall(L, i) {
    var c = L.cell, x = cellX(L, i), y = cellY(L, i), m = c * 0.04, lip = c * 0.12;
    ctx.fillStyle = PALETTE.wallSide; roundRect(x + m, y + m, c - m * 2, c - m * 2, c * 0.1); ctx.fill();
    ctx.fillStyle = PALETTE.wallTop; roundRect(x + m, y + m, c - m * 2, c - m * 2 - lip, c * 0.1); ctx.fill();
    ctx.strokeStyle = PALETTE.wallLine; ctx.lineWidth = Math.max(1, c * 0.03);
    ctx.beginPath(); ctx.moveTo(x + c * 0.5, y + m * 2); ctx.lineTo(x + c * 0.5, y + c - lip - m * 2);
    ctx.moveTo(x + m * 2, y + (c - lip) * 0.5); ctx.lineTo(x + c - m * 2, y + (c - lip) * 0.5); ctx.stroke();
  }

  // 足ふきマット: ふかふかの布（しま模様と房）
  function drawMat(L, i, now) {
    var c = L.cell, x = cellX(L, i), y = cellY(L, i), m = c * 0.1;
    // 乗った瞬間だけ少し沈む（繊維がつぶれる）
    var press = 0;
    if (matPress.cell === i && now - matPress.t0 < FX_CONF.MAT_PRESS_MS && now >= matPress.t0) {
      var pu = (now - matPress.t0) / FX_CONF.MAT_PRESS_MS;
      press = Math.sin(pu * Math.PI) * (1 - pu * 0.4);
    }
    ctx.fillStyle = PALETTE.matDark; roundRect(x + m, y + m + c * 0.03, c - m * 2, c - m * 2, c * 0.08); ctx.fill();
    ctx.fillStyle = PALETTE.mat; roundRect(x + m, y + m + press * c * 0.025, c - m * 2, c - m * 2 - press * c * 0.025, c * 0.08); ctx.fill();
    if (press > 0) {
      ctx.globalAlpha = press;
      ctx.fillStyle = PALETTE.matPress;
      ctx.beginPath(); ctx.ellipse(x + c / 2, y + c / 2 + c * 0.05, c * (0.24 + press * 0.06), c * (0.16 + press * 0.04), 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = PALETTE.matStripe; ctx.lineWidth = Math.max(1, c * 0.04);
    ctx.beginPath();
    for (var s = 1; s <= 3; s++) { var sy = y + m + (c - m * 2) * s / 4; ctx.moveTo(x + m * 1.6, sy); ctx.lineTo(x + c - m * 1.6, sy); }
    ctx.stroke();
    // 房（左右のふさ）
    ctx.strokeStyle = PALETTE.matDark; ctx.lineWidth = Math.max(1, c * 0.025);
    ctx.beginPath();
    for (var t = 0; t < 5; t++) {
      var ty = y + m * 1.5 + (c - m * 3) * t / 4;
      ctx.moveTo(x + m, ty); ctx.lineTo(x + m * 0.4, ty);
      ctx.moveTo(x + c - m, ty); ctx.lineTo(x + c - m * 0.4, ty);
    }
    ctx.stroke();
  }

  function drawBath(L, i, now) {
    if (reduced) now = 0;   // 水面と湯気を止まった絵にする
    var c = L.cell, x = cellX(L, i), y = cellY(L, i), m = c * 0.05, rim = c * 0.12;
    ctx.fillStyle = PALETTE.bathRimDark; roundRect(x + m, y + m, c - m * 2, c - m * 2, c * 0.12); ctx.fill();
    ctx.fillStyle = PALETTE.bathRim; roundRect(x + m, y + m, c - m * 2, c - m * 2 - c * 0.04, c * 0.12); ctx.fill();
    ctx.fillStyle = bathGradient(i, y + m + rim, y + c - m - rim); roundRect(x + m + rim, y + m + rim, c - (m + rim) * 2, c - (m + rim) * 2, c * 0.08); ctx.fill();
    // 水面のゆらぎ
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, c * 0.03);
    var wob = Math.sin(now / 400 + i) * c * 0.04;
    ctx.beginPath(); ctx.moveTo(x + c * 0.3, y + c * 0.45 + wob); ctx.quadraticCurveTo(x + c * 0.5, y + c * 0.38 - wob, x + c * 0.7, y + c * 0.45 + wob); ctx.stroke();
    // 湯気（3本）
    ctx.strokeStyle = PALETTE.steam; ctx.lineWidth = Math.max(1.5, c * 0.05); ctx.lineCap = 'round';
    for (var s = 0; s < 3; s++) {
      var ph = (now / 1600 + s / 3 + i * 0.13) % 1, sx = x + c * (0.3 + s * 0.2), sy = y + c * 0.35 - ph * c * 0.45;
      ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + c * 0.08 * Math.sin(now / 300 + s), sy - c * 0.12, sx, sy - c * 0.22); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }

  // 湯ぶねの水のグラデーション（湯ぶねごとに持ち、位置が変わったときだけ作り直す。湯ぶねが2つでも毎フレーム作らない）
  var gradCache = {};
  function bathGradient(i, y0, y1) {
    var e = gradCache[i];
    if (!e || e.y0 !== y0 || e.y1 !== y1) {
      var gr = ctx.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, PALETTE.bathWater); gr.addColorStop(1, PALETTE.bathWaterDeep);
      e = gradCache[i] = { y0: y0, y1: y1, g: gr };
    }
    return e.g;
  }

  // ぬれた筋: 滑った跡が細い帯で残り、WET_TRAIL_MS で乾いて消える
  // 1マスごとの区切りで描き、それぞれ「コマが通った時刻」から WET_TRAIL_MS で乾く（しっぽから順に消える）
  function drawTrails(L, now) {
    var c = L.cell;
    for (var i = 0; i < trails.length; i++) {
      var t = trails[i];
      if (!t.alive) continue;
      if (now - t.t0 > t.dur + FX_CONF.WET_TRAIL_MS) { t.alive = false; continue; }
      var head = slideProgress(Math.min(1, Math.max(0, (now - t.t0) / t.dur)), t.cells) * t.cells;
      var sx = (t.x1 - t.x0) / t.cells, sy = (t.y1 - t.y0) / t.cells;
      for (var j = 0; j < t.cells && j < head; j++) {
        var age = now - (t.t0 + t.dur * (j + 0.5) / t.cells);
        var u = Math.max(0, age) / FX_CONF.WET_TRAIL_MS;
        if (u >= 1) continue;
        var e = Math.min(j + 1, head);
        var ax = L.ox + (t.x0 + sx * j + 0.5) * c, ay = L.oy + (t.y0 + sy * j + 0.5) * c;
        var bx = L.ox + (t.x0 + sx * e + 0.5) * c, by = L.oy + (t.y0 + sy * e + 0.5) * c;
        ctx.globalAlpha = 1 - u;
        ctx.strokeStyle = PALETTE.wet; ctx.lineWidth = c * 0.32 * (1 - u * 0.4);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = PALETTE.wetShine; ctx.lineWidth = Math.max(1, c * 0.04);
        ctx.beginPath(); ctx.moveTo(ax - sy * c * 0.06, ay - sx * c * 0.06); ctx.lineTo(bx - sy * c * 0.06, by - sx * c * 0.06); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 選んだコマの4方向の止まる位置: 点線と薄い影。アヒルが湯ぶねに止まる向きは金色
  function drawPreview(L, g, now) {
    var k = g.selected, c = L.cell, pos = g.pieces[k], isDuck = k < g.board.duckCount;
    var x0 = L.ox + (pos % L.w + 0.5) * c, y0 = L.oy + (((pos / L.w) | 0) + 0.5) * c;
    for (var d = 0; d < 4; d++) {
      var end = g.preview[d];
      if (end === pos) continue;
      var x1 = L.ox + (end % L.w + 0.5) * c, y1 = L.oy + (((end / L.w) | 0) + 0.5) * c;
      var goal = isDuck && g.board.isBath[end];
      ctx.strokeStyle = goal ? PALETTE.ghostGoal : PALETTE.ghostLine;
      ctx.lineWidth = Math.max(2, c * 0.06);
      ctx.setLineDash([c * 0.12, c * 0.12]);
      ctx.lineDashOffset = -now / 40;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.55;
      if (isDuck) drawDuck(x1, y1, c * duckScale(k), 1, 1, Core.DX[d] || g.facing[k], goal, false);
      else drawTub(x1, y1, c, 1, 1);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = goal ? PALETTE.ghostGoal : PALETTE.ghost;
      ctx.lineWidth = Math.max(2, c * 0.05);
      ctx.beginPath(); ctx.arc(x1, y1, c * 0.4, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // ヒント: 1段目 = 動かすコマが光る、2段目 = 向きの矢印も出る
  function drawHint(L, g, hint, now) {
    var c = L.cell, pos = g.pieces[hint.k];
    var x = L.ox + (pos % L.w + 0.5) * c, y = L.oy + (((pos / L.w) | 0) + 0.5) * c;
    var pulse = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(now / 1000 * FX_CONF.HINT_PULSE_HZ * Math.PI * 2);
    ctx.fillStyle = PALETTE.hint;
    ctx.globalAlpha = 0.25 + pulse * 0.25;
    ctx.beginPath(); ctx.arc(x, y, c * (0.5 + pulse * 0.06), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    if (hint.level < 2) return;
    var dx = Core.DX[hint.dir], dy = Core.DY[hint.dir], off = c * (0.62 + pulse * 0.08);
    var ax = x + dx * off, ay = y + dy * off, s = c * 0.2;
    ctx.fillStyle = PALETTE.hint; ctx.strokeStyle = PALETTE.frameDark; ctx.lineWidth = Math.max(1.5, c * 0.03);
    ctx.beginPath();
    ctx.moveTo(ax + dx * s, ay + dy * s);
    ctx.lineTo(ax - dx * s * 0.6 - dy * s, ay - dy * s * 0.6 + dx * s);
    ctx.lineTo(ax - dx * s * 0.6 + dy * s, ay - dy * s * 0.6 - dx * s);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  function duckScale(k) { return k === 1 ? FX_CONF.CHILD_DUCK_SCALE : 1; }

  function drawPieces(L, g, now) {
    var c = L.cell, dc = g.board.duckCount, a = g.anim;
    // 選択中のリング（コマの下）。選んだ瞬間は大きめから、きゅっと縮んで収まる
    if (selMemo.game !== g || selMemo.k !== g.selected) { selMemo.game = g; selMemo.k = g.selected; selMemo.t0 = now; }
    if (!g.won) {
      var sp = piecePos(L, g, g.selected, now);
      var pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 1000 * FX_CONF.SELECT_PULSE_HZ * TAU);
      var pop = reduced ? 0 : Math.max(0, 1 - (now - selMemo.t0) / FX_CONF.SELECT_POP_MS);
      ctx.strokeStyle = PALETTE.select; ctx.lineWidth = Math.max(2, c * 0.06);
      ctx.beginPath(); ctx.arc(sp.x, sp.y, c * (0.44 + pulse * 0.03 + pop * pop * 0.14), 0, TAU); ctx.stroke();
    }
    if (a && a.knock && !reduced) drawSpeedLines(L, g, a, now);
    for (var k = g.pieces.length - 1; k >= 0; k--) {
      var q = piecePos(L, g, k, now), y = q.y, rot = q.rot;
      if (k < dc) {
        var moving = a && a.k === k, inBath = !moving && g.board.isBath[g.pieces[k]];
        if (inBath && !reduced) {
          // 入浴: 吸い込まれるように沈んでから、ぷかぷか浮く
          var since = now - g.bumps[k].t0, sink = 0;
          if (since >= 0 && since < FX_CONF.SINK_MS) { var su = since / FX_CONF.SINK_MS; sink = Math.sin(su * Math.PI) * (1 - su * 0.6) * FX_CONF.SINK_DEPTH; }
          var ph = now / 1000 * FX_CONF.BOB_HZ * TAU + k * 1.9;
          y += (sink + Math.sin(ph) * FX_CONF.BOB_PX) * c;
          rot += Math.sin(ph * 0.5) * 0.06;
        }
        drawDuck(q.x, y, c * duckScale(k), q.sx, q.sy, g.facing[k], false, inBath, rot);
      } else drawTub(q.x, y, c, q.sx, q.sy, rot);
    }
  }

  // 滑っている間、コマの後ろに短い流れ線（最後の減速では消える）
  function drawSpeedLines(L, g, a, now) {
    var t = (now - a.start) / a.dur;
    if (t < 0 || t >= 0.85 || a.cells < 2) return;
    var q = piecePos(L, g, a.k, now), qx = q.x, qy = q.y;
    var c = L.cell, dx = Core.DX[a.dir], dy = Core.DY[a.dir], len = c * 0.5 * (1 - t / 0.85);
    ctx.strokeStyle = PALETTE.speed; ctx.lineWidth = Math.max(1.5, c * 0.035); ctx.lineCap = 'round';
    ctx.beginPath();
    for (var i = -1; i <= 1; i++) {
      var back = c * (i === 0 ? 0.5 : 0.4), off = i * c * 0.2;
      var x0 = qx - dx * back - dy * off, y0 = qy - dy * back + dx * off;
      ctx.moveTo(x0, y0); ctx.lineTo(x0 - dx * len, y0 - dy * len);
    }
    ctx.stroke(); ctx.lineCap = 'butt';
  }

  // 滑りの進み方: 一定の速さで進み、最後の1マスだけ少し減速して「コツン」
  function slideProgress(t, cells) {
    if (cells <= 1) return easeLast(t);
    var u = t * cells, last = cells - 1;
    return u < last ? u / cells : (last + easeLast(u - last)) / cells;
  }
  function easeLast(f) { var s = FX_CONF.SLIDE_EASE_LAST_CELL; return f * (1 + s) - s * f * f; }

  // コマの描画位置・伸び縮み・回転（使い回しの1オブジェクトを返す）
  var posOut = { x: 0, y: 0, sx: 1, sy: 1, rot: 0 };
  function piecePos(L, g, k, now) {
    var c = L.cell, cx, cy, a = g.anim, isDuck = k < g.board.duckCount;
    posOut.sx = 1; posOut.sy = 1; posOut.rot = 0;
    if (a && a.k === k) {
      var t = Math.min(1, Math.max(0, (now - a.start) / a.dur));
      var e = a.knock ? slideProgress(t, a.cells) : easeOutCubic(t);
      var fx = a.from % L.w, fy = (a.from / L.w) | 0, tx = a.to % L.w, ty = (a.to / L.w) | 0;
      cx = fx + (tx - fx) * e; cy = fy + (ty - fy) * e;
      if (a.knock && !reduced) {
        // はじいた瞬間から最高速: 最初から進む向きに伸び、最後の減速で元に戻る
        var ramp = t < 0.8 ? 1 : (1 - t) / 0.2, st = FX_CONF.SLIDE_STRETCH * ramp, horiz = Core.DX[a.dir] !== 0;
        posOut.sx = horiz ? 1 + st : 1 - st * 0.6; posOut.sy = horiz ? 1 - st * 0.6 : 1 + st;
        // アヒルは前のめり、桶はくるっと回る（継ぎ目が6本なので 60度 × マス数 回れば元と同じ見た目）
        posOut.rot = isDuck ? Core.DX[a.dir] * FX_CONF.DUCK_LEAN * ramp : (Core.DX[a.dir] + Core.DY[a.dir]) * e * a.cells * Math.PI / 3;
      }
    } else {
      cx = g.pieces[k] % L.w; cy = (g.pieces[k] / L.w) | 0;
    }
    posOut.x = L.ox + (cx + 0.5) * c; posOut.y = L.oy + (cy + 0.5) * c;
    var b = g.bumps[k];
    if (b && !reduced) applyBump(b, isDuck, now, c);
    return posOut;
  }

  function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }

  // ぶつかった瞬間に一番つぶれ、そこから戻る。アヒルはゴムなのでぷるぷる、桶は木なので小さく1回
  function applyBump(b, isDuck, now, c) {
    var el = now - b.t0;
    if (b.power < 1) {
      // 動けない向き: その向きに小さく震えるだけ（叱らない）
      if (el < 0 || el >= FX_CONF.NUDGE_MS) return;
      var nu = el / FX_CONF.NUDGE_MS, d = Math.sin(nu * Math.PI * 3) * (1 - nu) * FX_CONF.NUDGE_PX;
      posOut.x += Core.DX[b.dir] * d; posOut.y += Core.DY[b.dir] * d;
      return;
    }
    var hold = b.power > 1 ? FX_CONF.HITSTOP_MS : 0, dur = isDuck ? FX_CONF.DUCK_BUMP_MS : FX_CONF.BUMP_MS;
    if (el < 0 || el >= dur + hold) return;
    var u = Math.max(0, el - hold) / dur, s;
    if (isDuck) s = Math.cos(u * Math.PI * FX_CONF.DUCK_WOBBLE_CYCLES) * (1 - u) * (1 - u);
    else s = Math.cos(u * Math.PI) * (1 - u) * FX_CONF.TUB_SQUASH_MUL;
    s *= FX_CONF.BUMP_SQUASH * b.power;
    var horiz = Core.DX[b.dir] !== 0;
    posOut.sx *= horiz ? 1 - s : 1 + s * 0.6; posOut.sy *= horiz ? 1 + s * 0.6 : 1 - s;
    posOut.x += Core.DX[b.dir] * s * c * 0.18; posOut.y += Core.DY[b.dir] * s * c * 0.18;
  }

  function drawDuck(x, y, c, sx, sy, facing, goalGhost, inBath, rot) {
    var r = c * 0.34, f = facing < 0 ? -1 : 1;
    ctx.save(); ctx.translate(x, y + (inBath ? c * 0.06 : 0)); ctx.scale(sx, sy);
    if (!inBath) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.ellipse(0, r * 0.85, r * 0.95, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); }
    if (rot) ctx.rotate(rot);
    // からだ
    ctx.fillStyle = goalGhost ? PALETTE.ghostGoal : PALETTE.duck;
    ctx.beginPath(); ctx.ellipse(-f * r * 0.1, r * 0.25, r * 0.95, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    // しっぽ
    ctx.beginPath(); ctx.moveTo(-f * r * 0.9, r * 0.1); ctx.lineTo(-f * r * 1.15, -r * 0.25); ctx.lineTo(-f * r * 0.65, -r * 0.05); ctx.fill();
    // あたま
    ctx.beginPath(); ctx.arc(f * r * 0.35, -r * 0.35, r * 0.5, 0, Math.PI * 2); ctx.fill();
    // 羽
    ctx.fillStyle = PALETTE.duckShade;
    ctx.beginPath(); ctx.ellipse(-f * r * 0.2, r * 0.3, r * 0.45, r * 0.25, f * 0.3, 0, Math.PI * 2); ctx.fill();
    // くちばし
    ctx.fillStyle = PALETTE.beak;
    ctx.beginPath(); ctx.ellipse(f * r * 0.88, -r * 0.25, r * 0.28, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    // 目（入浴中は細める）
    ctx.fillStyle = PALETTE.eye;
    if (inBath) {
      ctx.strokeStyle = PALETTE.eye; ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath(); ctx.arc(f * r * 0.5, -r * 0.47, r * 0.09, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      // 水面（からだの下半分を隠す）
      ctx.fillStyle = PALETTE.bathWater; ctx.globalAlpha *= 0.85;
      ctx.beginPath(); ctx.ellipse(0, r * 0.55, r * 1.15, r * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha /= 0.85;
    } else {
      ctx.beginPath(); ctx.arc(f * r * 0.5, -r * 0.5, Math.max(1.5, r * 0.09), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawTub(x, y, c, sx, sy, rot) {
    var r = c * 0.38;
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
    ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath(); ctx.ellipse(0, r * 0.9, r, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.tubDark; ctx.beginPath(); ctx.arc(0, r * 0.08, r, 0, Math.PI * 2); ctx.fill();
    if (rot) ctx.rotate(rot);
    ctx.fillStyle = PALETTE.tub; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.tubInner; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.tubBand; ctx.lineWidth = Math.max(1.5, r * 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.93, 0, Math.PI * 2); ctx.stroke();
    // 板の継ぎ目
    ctx.strokeStyle = PALETTE.tubDark; ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles(L, now) {
    var c = L.cell;
    for (var i = 0; i < parts.length; i++) {
      var o = parts[i];
      if (!o.alive) continue;
      var age = now - o.t0;
      if (age < 0) continue;
      if (age > o.life) { o.alive = false; continue; }
      var u = age / o.life, s = age / 1000;
      var px = L.ox + (o.x + 0.5 + o.vx * s) * c, py = L.oy + (o.y + 0.5 + o.vy * s) * c;
      if (o.kind === KIND_DROP || o.kind === KIND_CHIP) py += 4 * s * s * c;   // 重力
      ctx.globalAlpha = 1 - u;
      if (o.kind === KIND_RING) {
        ctx.strokeStyle = PALETTE.water; ctx.lineWidth = Math.max(2, c * 0.06);
        ctx.beginPath(); ctx.arc(px, py, c * (o.size + u * 0.6), 0, Math.PI * 2); ctx.stroke();
      } else if (o.kind === KIND_IMPACT) {
        // 当たった面に広がる短い弧
        ctx.strokeStyle = PALETTE.puff; ctx.lineWidth = Math.max(1.5, c * 0.05 * (1 - u));
        ctx.beginPath(); ctx.arc(px, py, c * (o.size + u * 0.28), o.a - 1.1, o.a + 1.1); ctx.stroke();
      } else if (o.kind === KIND_STEAM) {
        // 湯気: ゆっくり上って大きくなり、ふわっと消える
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.7;
        ctx.fillStyle = PALETTE.steamPuff;
        ctx.beginPath(); ctx.arc(px + Math.sin(s * 5 + o.x * 9) * c * 0.05, py, c * o.size * (1 + u * 1.3), 0, Math.PI * 2); ctx.fill();
      } else if (o.kind === KIND_CHIP) {
        var cs = c * o.size;
        ctx.fillStyle = PALETTE.chip; ctx.fillRect(px - cs / 2, py - cs / 2, cs, cs);
      } else {
        ctx.fillStyle = o.kind === KIND_DROP ? PALETTE.water : o.kind === KIND_FIBER ? PALETTE.mat : PALETTE.puff;
        ctx.beginPath(); ctx.arc(px, py, c * o.size * (1 - u * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 初回だけ: 指の絵がアヒルから右へスワイプして見せる
  function drawFinger(L, g, now) {
    var c = L.cell, pos = g.pieces[0], u = (now % FX_CONF.FINGER_LOOP_MS) / FX_CONF.FINGER_LOOP_MS;
    var x = L.ox + (pos % L.w + 0.5) * c, y = L.oy + (((pos / L.w) | 0) + 0.5) * c;
    var move = Math.min(1, Math.max(0, (u - 0.2) / 0.5));
    ctx.globalAlpha = u < 0.85 ? 0.9 : (1 - u) / 0.15 * 0.9;
    ctx.fillStyle = PALETTE.finger; ctx.strokeStyle = PALETTE.ghostLine; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + move * c * 1.6, y + c * 0.25, c * 0.18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // ヒントの探索中: 盤の上に湯気がくるくる回る
  function drawSearching(L, now) {
    var c = L.cell, x = L.ox + L.w * c / 2, y = L.oy + L.h * c / 2, a = now / 180;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(x, y, c * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.ghostLine; ctx.lineWidth = Math.max(2, c * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, c * 0.35, a, a + Math.PI * 1.3); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------------------------------------------------------------
  // タイトルのループアニメ: アヒルが床をすーっと滑って、湯ぶねに「ちゃぽん」。
  // タイトルのカードの中の小さな canvas（main.js が setTitleCanvas で渡す）に描く。粒子は使わず時刻から計算する
  // ---------------------------------------------------------------
  var titleCanvas = null, titleCtx = null, titleW = 0, titleH = 0, titleDrawn = false;
  var TITLE_T = { APPEAR_MS: 300, START_MS: 800, CROUCH_MS: 180, SLIDE_MS: 420, SPLASH_MS: 700, FADE_MS: 450 };

  function setTitleCanvas(el) {
    titleCanvas = el || null; titleCtx = null; titleDrawn = false;
    if (!titleCanvas) return;
    try {
      // clientWidth はカードの登場アニメ（scale）の影響を受けないので、こちらを優先する
      var r = titleCanvas.getBoundingClientRect ? titleCanvas.getBoundingClientRect() : null;
      titleW = titleCanvas.clientWidth || (r && r.width) || 320;
      titleH = titleCanvas.clientHeight || (r && r.height) || 96;
      titleCanvas.width = Math.round(titleW * dpr); titleCanvas.height = Math.round(titleH * dpr);
      titleCtx = titleCanvas.getContext('2d');
    } catch (e) { titleCanvas = null; titleCtx = null; }
  }

  // 動きを減らす設定では、湯ぶねに入ったところの止まった絵を1回だけ描く
  var TITLE_STILL_MS = 2900;
  function drawTitleScene(now) {
    if (!titleCtx || (reduced && titleDrawn)) return;
    var mainCtx = ctx;
    ctx = titleCtx;
    try { paintTitleScene(reduced ? TITLE_STILL_MS : now); titleDrawn = true; } finally { ctx = mainCtx; }
  }

  function paintTitleScene(now) {
    var w = titleW, h = titleH, T = FX_CONF.TITLE_LOOP_MS, t = now % T, TT = TITLE_T;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var floorY = Math.round(h * 0.42), c = h * 0.62, ts = h * 0.29;
    // 壁（タイル）と床
    ctx.fillStyle = PALETTE.tileA; ctx.fillRect(0, 0, w, floorY);
    ctx.strokeStyle = PALETTE.tileLine; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var wx = ts / 2; wx < w; wx += ts) { ctx.moveTo(wx + 0.5, 0); ctx.lineTo(wx + 0.5, floorY); }
    ctx.moveTo(0, floorY * 0.5 + 0.5); ctx.lineTo(w, floorY * 0.5 + 0.5);
    ctx.stroke();
    for (var y = floorY, row = 0; y < h; y += ts, row++) {
      for (var x = 0, col = 0; x < w; x += ts, col++) {
        ctx.fillStyle = (row + col) % 2 ? PALETTE.floorB : PALETTE.floorA;
        ctx.fillRect(x, y, ts + 0.5, ts + 0.5);
      }
    }
    ctx.fillStyle = PALETTE.rail; ctx.fillRect(0, floorY - 3, w, 4);
    // 湯ぶね
    var bx = w * 0.8, by = floorY + (h - floorY) * 0.5, bw = c * 1.1, bh = (h - floorY) * 0.88, rim = c * 0.12;
    ctx.fillStyle = PALETTE.bathRimDark; roundRect(bx - bw / 2, by - bh / 2, bw, bh, c * 0.12); ctx.fill();
    ctx.fillStyle = PALETTE.bathRim; roundRect(bx - bw / 2, by - bh / 2, bw, bh - 3, c * 0.12); ctx.fill();
    ctx.fillStyle = PALETTE.bathWater; roundRect(bx - bw / 2 + rim, by - bh / 2 + rim * 0.8, bw - rim * 2, bh - rim * 2, c * 0.08); ctx.fill();

    // 時間割: 出てくる → 少しかがむ → すーっと滑る → ちゃぽん → ぷかぷか → 消える
    var x0 = w * 0.14, tIn = TT.START_MS + TT.SLIDE_MS;
    var dx = x0, sx = 1, sy = 1, rot = 0, inBath = false, alpha = 1, dy = by;
    if (t < TT.START_MS) {
      alpha = Math.min(1, t / TT.APPEAR_MS);
      var cr = Math.max(0, (t - (TT.START_MS - TT.CROUCH_MS)) / TT.CROUCH_MS);
      sx = 1 - Math.sin(cr * Math.PI) * 0.1; sy = 1 + Math.sin(cr * Math.PI) * 0.08;
    } else if (t < tIn) {
      var su = (t - TT.START_MS) / TT.SLIDE_MS, ramp = su < 0.8 ? 1 : (1 - su) / 0.2;
      dx = x0 + (bx - x0) * slideProgress(su, 4);
      sx = 1 + FX_CONF.SLIDE_STRETCH * ramp; sy = 1 - FX_CONF.SLIDE_STRETCH * 0.6 * ramp; rot = FX_CONF.DUCK_LEAN * ramp;
    } else {
      var since = t - tIn, sink = 0;
      dx = bx; inBath = true;
      if (since < FX_CONF.SINK_MS) { var sk = since / FX_CONF.SINK_MS; sink = Math.sin(sk * Math.PI) * (1 - sk * 0.6) * FX_CONF.SINK_DEPTH; }
      var ph = since / 1000 * FX_CONF.BOB_HZ * TAU;
      dy = by - c * 0.08 + (sink + Math.sin(ph) * FX_CONF.BOB_PX) * c; rot = Math.sin(ph * 0.5) * 0.06;
      if (t > T - TT.FADE_MS) alpha = (T - t) / TT.FADE_MS;
    }
    // ぬれた筋（滑ったあと乾いていく）
    if (t >= TT.START_MS) {
      var head = t < tIn ? dx : bx - bw / 2, dryU = Math.max(0, t - tIn) / FX_CONF.WET_TRAIL_MS;
      if (dryU < 1) {
        ctx.globalAlpha = 1 - dryU; ctx.strokeStyle = PALETTE.wet; ctx.lineWidth = c * 0.28;
        ctx.beginPath(); ctx.moveTo(x0, by + c * 0.12); ctx.lineTo(head, by + c * 0.12); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // 湯気（入浴中だけ）
    if (inBath) {
      ctx.strokeStyle = PALETTE.steam; ctx.lineWidth = Math.max(1.5, c * 0.05); ctx.lineCap = 'round';
      for (var s = 0; s < 3; s++) {
        var sp = ((t - tIn) / 1600 + s / 3) % 1, stx = bx + (s - 1) * c * 0.3, sty = by - c * 0.35 - sp * c * 0.45;
        ctx.globalAlpha = Math.sin(sp * Math.PI) * 0.9 * alpha;
        ctx.beginPath(); ctx.moveTo(stx, sty); ctx.quadraticCurveTo(stx + c * 0.08 * Math.sin(now / 300 + s), sty - c * 0.12, stx, sty - c * 0.22); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    }
    ctx.globalAlpha = alpha;
    drawDuck(dx, dy, c, sx, sy, 1, false, inBath, rot);
    ctx.globalAlpha = 1;
    // ちゃぽん: 波紋2重としずく
    var sa = t - tIn;
    if (sa >= 0 && sa < TT.SPLASH_MS) {
      var u = sa / TT.SPLASH_MS;
      ctx.strokeStyle = PALETTE.water; ctx.lineWidth = 2; ctx.globalAlpha = 1 - u;
      ctx.beginPath(); ctx.ellipse(bx, by, c * (0.3 + u * 0.5), c * (0.1 + u * 0.16), 0, 0, TAU); ctx.stroke();
      if (u > 0.15) { var u2 = (u - 0.15) / 0.85; ctx.beginPath(); ctx.ellipse(bx, by, c * (0.2 + u2 * 0.35), c * (0.07 + u2 * 0.1), 0, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = PALETTE.water; ctx.beginPath();
      var ss = sa / 1000;
      for (var i = 0; i < 8; i++) {
        var ang = Math.PI + (i + 0.5) / 8 * Math.PI, vx = Math.cos(ang) * c * 1.6, vy = Math.sin(ang) * c * 1.8;
        var px = bx + vx * ss, py = by - c * 0.1 + vy * ss + 4 * c * ss * ss;
        circ(ctx, px, py, c * 0.045 * (1 - u * 0.5));
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  SB.Render = {
    init: init, resize: resize, setChapter: setChapter, computeLayout: computeLayout, cellAt: cellAt,
    frame: frame, Fx: Fx, FX_CONF: FX_CONF, PALETTE: PALETTE, setTitleCanvas: setTitleCanvas, setReducedMotion: setReducedMotion,
    isReducedMotion: function () { return reduced; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
