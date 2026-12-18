// はじけ鳳仙花 — 描画。見た目の調整はこのファイルの上部の定数と draw* 関数で行う。
// 画面のボタンは描くときに登録し（uiButton）、main.js は hitTest でどれが押されたかを知る。
(function (root) {
  'use strict';
  const L = root.HHLogic;
  const Rec = root.HHRecords;
  const HowTo = root.HHHowTo;
  const Fx = root.HHFx;

  // ===== レイアウト（論理解像度と配置）=====
  const LANDSCAPE_RATIO = 1.1;    // 幅÷高さ がこれを超えたら横レイアウト
  const LANDSCAPE_MIN_HEIGHT = 480; // 画面の高さ（CSS px）がこれ未満なら横長でも縦レイアウト（スマホ横持ちで文字が小さくなりすぎないように）
  const CELL = 40;
  const LAYOUTS = {
    portrait: {
      name: 'portrait', w: 360, h: 640,
      boardX: 12, boardY: 136,               // 見える盤の左上（この上に空の段を描く）
      panelX: 264, panelW: 88,
      buttons: { mute: { x: 264, y: 6, w: 42, h: 42 }, pause: { x: 310, y: 6, w: 42, h: 42 } }
    },
    landscape: {
      // 房の出現位置（空の段の2段目）の上端が画面内に収まるよう、高さ 568・盤は y=84 から
      // （空の段2段分 80px ＋ 熟れた実の光の輪のはみ出し分 4px）
      name: 'landscape', w: 800, h: 568,
      boardX: 280, boardY: 84,
      leftX: 24, leftW: 232,
      panelX: 544, panelW: 232,
      buttons: { mute: { x: 682, y: 10, w: 44, h: 44 }, pause: { x: 732, y: 10, w: 44, h: 44 } }
    }
  };
  const BOARD_W = CELL * L.COLS;
  const BOARD_H = CELL * L.VISIBLE_ROWS;
  const MAX_UNLOCK_CARDS = 3;    // 結果画面に並べる花暦の札の数
  const DANGER_ROWS = 3;          // 見える部分の上から何段以内に積まれたら危険表示

  // ===== 手触り・演出の数値（見た目だけ。遊びの判定には関係しない）=====
  const POP_SWELL_RATIO = 0.2;    // はじけ演出のうち、ふくらむ時間の割合（0.42秒 × 0.2 ≒ 0.08秒）
  const POP_SWELL_SCALE = 0.25;   // ふくらみ（1.25倍）
  const POP_SWELL_WIDEN = 0.12;   // ふくらむ時に横へ広がる分（たわみ）
  const WILT_SEC = 0.6;           // ゲームオーバー: 上の段から順にしおれる時間（この後まとめてはじける）
  const RESULT_COUNT_SEC = 0.9;   // 結果のスコアが数え上がる秒数
  const RIPE_SPARK_EVERY = 3;     // 熟れた実の火花の間隔（秒）
  const RIPE_SPARK_SEC = 0.35;    // 火花が見えている時間
  const SQUASH_X = 0.14, SQUASH_Y = 0.2; // 着地のたわみの強さ
  const SWAP_BUMP_SCALE = 0.12;   // 入れ替えで房が弾む大きさ
  const SCORE_BUMP_SCALE = 0.28;  // 点が入った時にスコアの数字が弾む大きさ
  const CHAIN_PUNCH_SCALE = 0.45; // 連鎖の文字が出た瞬間の弾み
  const RETRY_BREATH = 0.035;     // 「もう1回」ボタンの息づかい（拡大率）
  const RESULT_BUTTON_GAP = 16;   // 結果画面のボタンどうしの間隔（押し間違えないよう 16px 以上）
  const PAUSE_BUTTON_GAP = 16;    // ポーズ画面のボタンどうしの間隔
  const RESULT_PLATE_PAD = 14;    // 結果の板の内側の余白
  const RESULT_HEADING_ASCENT = 26; // 見出しの文字の基準線より上の高さ
  const RESULT_CARD_TOP = 12;     // 通算の行と花暦の札のあいだ
  const RESULT_STAGGER = 0.12;    // 結果の内訳が順に出てくる間隔
  const NEAR_HALO = 'rgba(255,240,170,';

  // ===== 色と形（色覚の多様性に配慮し、形と模様も変える。テーマが変わっても共通）=====
  const FRUIT_STYLES = [
    { fill: '#ef5b3a', dark: '#8f2512', shape: 'circle',   name: '朱' },
    { fill: '#f6c62f', dark: '#8a6a00', shape: 'diamond',  name: '黄' },
    { fill: '#2e90e6', dark: '#0f4c87', shape: 'square',   name: '青' },
    { fill: '#b25ee0', dark: '#5a2181', shape: 'triangle', name: '紫' }
  ];
  const SHELL_STYLE = { fill: '#8d9a92', dark: '#4b554f' };
  const WILT_STYLE = { fill: '#6d6a62', dark: '#3e3c37' };
  const CHAIN_TEXT_COLORS = ['#ffffff', '#ffe27a', '#ffb35c', '#ff7b6b', '#ff6bd0', '#9b8cff', '#6be3ff'];

  // 庭テーマ: 背景・枠・パネルの色の組だけを差し替える
  const THEMES = {
    engawa:   { bg: '#1d2a22', boardBg: '#24382c', grid: 'rgba(255,255,255,0.04)', sky: 'rgba(255,90,70,0.10)', panel: 'rgba(0,0,0,0.22)', frame: '#3d5a44', text: '#f3efe2', subText: '#b9c7b6', accent: '#ffd76a', flower: '#ff7aa8' },
    yuyake:   { bg: '#3a2030', boardBg: '#4a2a35', grid: 'rgba(255,220,200,0.05)', sky: 'rgba(255,160,80,0.14)', panel: 'rgba(0,0,0,0.25)', frame: '#7a4050', text: '#fff0e0', subText: '#e8b8a8', accent: '#ffc070', flower: '#ffb070' },
    tsukiyo:  { bg: '#121a33', boardBg: '#1a2444', grid: 'rgba(200,220,255,0.05)', sky: 'rgba(140,160,255,0.10)', panel: 'rgba(0,0,0,0.25)', frame: '#34406a', text: '#e8eeff', subText: '#a8b4d8', accent: '#fff2a8', flower: '#c8b8ff' },
    asatsuyu: { bg: '#163238', boardBg: '#1e4048', grid: 'rgba(220,255,255,0.05)', sky: 'rgba(160,255,240,0.10)', panel: 'rgba(0,0,0,0.2)', frame: '#3a6a70', text: '#eefcfa', subText: '#a8d8d2', accent: '#b8ffe8', flower: '#a8f0ff' },
    yukimi:   { bg: '#2a3038', boardBg: '#343c46', grid: 'rgba(255,255,255,0.06)', sky: 'rgba(220,235,255,0.12)', panel: 'rgba(0,0,0,0.2)', frame: '#5a6674', text: '#ffffff', subText: '#c8d0da', accent: '#ffe0e8', flower: '#ffd0dc' }
  };
  const FIXED = {
    dangerLine: 'rgba(255,120,100,0.75)',
    dangerPulse: 'rgba(255,60,50,',
    ripeRing: '#ffffff',
    previewGlow: 'rgba(255,245,180,0.85)',
    overlay: 'rgba(10,18,13,0.82)',
    warn: '#ff7b5c',
    gold: '#ffd84a'
  };
  const FONTS = {
    maru: '"Hiragino Maru Gothic ProN","Hiragino Sans","Meiryo",sans-serif',
    fude: '"Yu Mincho","Hiragino Mincho ProN","Noto Serif JP",serif'
  };
  const FONT = FONTS.maru;
  const MODE_NAMES = { endless: 'とことん', zen: 'じっくり', daily: '今日の庭', tutorial: '遊び方', replay: 'リプレイ' };

  // 描画中の状態（drawFrame の最初に設定する）
  let LY = LAYOUTS.portrait;
  let C = THEMES.engawa;
  let decor = { ripeStyle: 'normal', chainFont: 'maru' };
  const hits = [];                 // このフレームで描いたボタン { id, x, y, w, h, focusable }
  let focusId = '';

  function chooseLayout(widthPx, heightPx) {
    if (heightPx < LANDSCAPE_MIN_HEIGHT) return LAYOUTS.portrait;
    return widthPx / heightPx > LANDSCAPE_RATIO ? LAYOUTS.landscape : LAYOUTS.portrait;
  }

  // 盤の段 → 画面の y（段は y=0 が空の一番上）
  function rowToY(row) { return LY.boardY + (row - L.HIDDEN_ROWS) * CELL; }
  function colToX(col) { return LY.boardX + col * CELL; }
  function cellCenter(x, y) { return { x: colToX(x) + CELL / 2, y: rowToY(y) + CELL / 2 }; }
  function boardBottom() { return LY.boardY + BOARD_H; }
  function boardCenterX() { return LY.boardX + BOARD_W / 2; }
  // 点数が吸い込まれる先（スコア表示の位置）
  function scoreAnchor() {
    return LY.name === 'portrait' ? { x: LY.boardX + 40, y: 36 } : { x: LY.leftX + 60, y: 120 };
  }

  // ---------- ボタン（描いて登録）----------
  function uiButton(ctx, id, x, y, w, h, label, opt) {
    const o = opt || {};
    hits.push({ id: id, x: x, y: y, w: w, h: h, focusable: o.focusable !== false });
    const focused = focusId === id;
    ctx.fillStyle = o.fill || (o.primary ? C.accent : 'rgba(255,255,255,0.10)');
    roundRect(ctx, x, y, w, h, Math.min(12, h / 3)); ctx.fill();
    ctx.lineWidth = focused ? 3 : 1;
    ctx.strokeStyle = focused ? C.accent : 'rgba(255,255,255,0.28)';
    if (focused && o.primary) ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = o.primary ? '#2a1a08' : (o.disabled ? C.subText : C.text);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (o.sub) {
      ctx.font = 'bold ' + (o.size || 20) + 'px ' + FONT;
      ctx.fillText(label, x + w / 2, y + h / 2 - 9);
      ctx.font = '12px ' + FONT; ctx.fillStyle = o.primary ? '#4a3418' : C.subText;
      ctx.fillText(o.sub, x + w / 2, y + h / 2 + 14);
    } else {
      ctx.font = 'bold ' + (o.size || 14) + 'px ' + FONT;
      ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    }
    if (o.badge) { // 「新しい庭」などの小さな印
      ctx.font = 'bold 11px ' + FONT;
      const bw = ctx.measureText(o.badge).width + 12;
      ctx.fillStyle = FIXED.warn; roundRect(ctx, x + w - bw - 6, y - 8, bw, 18, 9); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(o.badge, x + w - bw / 2 - 6, y + 1);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function hitTest(x, y) {
    for (let i = hits.length - 1; i >= 0; i--) {
      const b = hits[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return '';
  }
  function focusOrder() { return hits.filter(b => b.focusable).map(b => b.id); }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function text(ctx, str, x, y, size, color, align, bold, font) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px ' + (font || FONT);
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  // 幅に収まらなければ文字を小さくして1行で描く
  function fitText(ctx, str, x, y, maxW, size, color, align) {
    ctx.font = size + 'px ' + FONT;
    const w = ctx.measureText(str).width;
    const fitted = w > maxW ? Math.max(9, Math.floor(size * maxW / w)) : size;
    text(ctx, str, x, y, fitted, color, align);
  }

  // 1文字ずつ折り返す（日本語向け）。描いた最後の y を返す
  function wrapText(ctx, str, x, y, maxW, size, color, lineH) {
    ctx.font = size + 'px ' + FONT; ctx.fillStyle = color; ctx.textAlign = 'left';
    let line = '';
    for (const ch of str) {
      if (ctx.measureText(line + ch).width > maxW && line) { ctx.fillText(line, x, y); y += lineH; line = ch; }
      else line += ch;
    }
    if (line) ctx.fillText(line, x, y);
    return y;
  }

  // ---------- 実 ----------
  function shapePath(ctx, shape, cx, cy, r) {
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else if (shape === 'diamond') {
      ctx.moveTo(cx, cy - r * 1.08); ctx.lineTo(cx + r * 1.02, cy);
      ctx.lineTo(cx, cy + r * 1.08); ctx.lineTo(cx - r * 1.02, cy); ctx.closePath();
    } else if (shape === 'square') {
      const s = r * 0.88, k = r * 0.3;
      ctx.moveTo(cx - s + k, cy - s); ctx.lineTo(cx + s - k, cy - s); ctx.quadraticCurveTo(cx + s, cy - s, cx + s, cy - s + k);
      ctx.lineTo(cx + s, cy + s - k); ctx.quadraticCurveTo(cx + s, cy + s, cx + s - k, cy + s);
      ctx.lineTo(cx - s + k, cy + s); ctx.quadraticCurveTo(cx - s, cy + s, cx - s, cy + s - k);
      ctx.lineTo(cx - s, cy - s + k); ctx.quadraticCurveTo(cx - s, cy - s, cx - s + k, cy - s); ctx.closePath();
    } else if (shape === 'triangle') {
      ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r * 1.08, cy + r * 0.82);
      ctx.lineTo(cx - r * 1.08, cy + r * 0.82); ctx.closePath();
    } else { // hexagon（殻の実）
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
  }

  // 色ごとの模様（色が見分けにくくても区別できるように）
  function drawMark(ctx, shape, cx, cy, r, color) {
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.beginPath();
    if (shape === 'circle') { ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2); ctx.fill(); return; }
    if (shape === 'diamond') { ctx.moveTo(cx - r * 0.45, cy); ctx.lineTo(cx + r * 0.45, cy); }
    else if (shape === 'square') { ctx.moveTo(cx, cy - r * 0.45); ctx.lineTo(cx, cy + r * 0.45); }
    else if (shape === 'triangle') { ctx.arc(cx, cy + r * 0.12, r * 0.26, 0, Math.PI * 2); }
    ctx.stroke();
  }

  // 実を1つ描く。opt: alpha, scale, ripePulse(0..1), glow(はじけ予告), wilt(しおれ)
  const drawOpt = { alpha: 1, scale: 1, ripePulse: 0, glow: false, wilt: false };
  function setOpt(alpha, scale, ripePulse, glow, wilt) {
    drawOpt.alpha = alpha; drawOpt.scale = scale; drawOpt.ripePulse = ripePulse; drawOpt.glow = glow; drawOpt.wilt = !!wilt;
    return drawOpt;
  }

  function drawFruit(ctx, cx, cy, size, fruit, time, opt) {
    const r = size * 0.42 * opt.scale;
    ctx.globalAlpha = opt.alpha;
    if (opt.glow) { // その場ではじける実の予告（0.5秒周期で点滅）
      ctx.fillStyle = FIXED.previewGlow;
      ctx.globalAlpha = opt.alpha * (0.45 + 0.35 * Math.sin(time * Math.PI * 4));
      ctx.fillRect(cx - size / 2 + 2, cy - size / 2 + 2, size - 4, size - 4);
      ctx.globalAlpha = opt.alpha;
    }
    if (opt.wilt) drawWiltedFruit(ctx, cx, cy, r);
    else if (fruit.s) drawShell(ctx, cx, cy, r, fruit);
    else drawNormalFruit(ctx, cx, cy, r, fruit, time, opt);
    ctx.globalAlpha = 1;
  }

  function drawWiltedFruit(ctx, cx, cy, r) {
    // しおれ: 少し縮んで下にたれ、しわが寄る
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.18, r * 0.88, r * 0.74, 0, 0, Math.PI * 2);
    ctx.fillStyle = WILT_STYLE.fill; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = WILT_STYLE.dark; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy + r * 0.05); ctx.quadraticCurveTo(cx - r * 0.1, cy + r * 0.25, cx + r * 0.1, cy + r * 0.02);
    ctx.lineWidth = 1.5; ctx.stroke();
  }

  function drawShell(ctx, cx, cy, r, fruit) {
    shapePath(ctx, 'hex', cx, cy, r * 1.05);
    ctx.fillStyle = SHELL_STYLE.fill; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = SHELL_STYLE.dark; ctx.stroke();
    ctx.beginPath(); // ひび
    ctx.moveTo(cx - r * 0.5, cy - r * 0.3); ctx.lineTo(cx - r * 0.1, cy); ctx.lineTo(cx - r * 0.3, cy + r * 0.45);
    ctx.moveTo(cx + r * 0.2, cy - r * 0.6); ctx.lineTo(cx + r * 0.35, cy - r * 0.1);
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + r * 0.25, cy + r * 0.3, r * 0.16, 0, Math.PI * 2); // 中の色の手がかり
    ctx.fillStyle = FRUIT_STYLES[fruit.c].fill; ctx.fill();
  }

  function drawNormalFruit(ctx, cx, cy, r, fruit, time, opt) {
    const st = FRUIT_STYLES[fruit.c];
    if (fruit.r) drawRipeRing(ctx, cx, cy, r, time, opt.ripePulse);
    shapePath(ctx, st.shape, cx, cy, r);
    ctx.fillStyle = st.fill; ctx.fill();
    ctx.lineWidth = fruit.r ? 3 : 2;
    ctx.strokeStyle = fruit.r ? FIXED.ripeRing : st.dark;
    ctx.stroke();
    drawMark(ctx, st.shape, cx, cy, r, st.dark);
    // つや
    ctx.beginPath(); ctx.ellipse(cx - r * 0.35, cy - r * 0.42, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    if (fruit.r) {
      drawSparkle(ctx, cx + r * 0.75, cy - r * 0.8, r * 0.38 * (0.8 + 0.3 * Math.sin(time * 6 + cx)));
      drawRipeSpark(ctx, cx, cy, r, time);
    }
  }

  // 熟れた実の小さな火花（3秒に1回くらい、実ごとに時間をずらす）。粒は使わず線だけで描く
  function drawRipeSpark(ctx, cx, cy, r, time) {
    const seed = Math.floor(cx / CELL) * 1.7 + Math.floor(cy / CELL) * 0.9;
    const ph = (time + seed) % RIPE_SPARK_EVERY;
    if (ph >= RIPE_SPARK_SEC) return;
    const k = ph / RIPE_SPARK_SEC;
    const e = 1 - (1 - k) * (1 - k);            // はやく飛び出して止まる
    const a0 = seed * 2.3;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * (1 - k);
    ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = a0 + i * Math.PI / 2;
      const d0 = r * (1.1 + 0.5 * e), d1 = d0 + 4 + 3 * (1 - k);
      ctx.moveTo(cx + Math.cos(a) * d0, cy + Math.sin(a) * d0);
      ctx.lineTo(cx + Math.cos(a) * d1, cy + Math.sin(a) * d1);
    }
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // 熟れた実の光る輪。あと1つでそろう実は大きく脈打つ（ripePulse > 0）
  function drawRipeRing(ctx, cx, cy, r, time, pulse) {
    let ringR = r * (1.22 + 0.18 * pulse);
    let a = pulse > 0 ? 0.35 + 0.35 * pulse : 0.28;
    if (decor.ripeStyle === 'yurameki') { // ゆらめき: 炎のように揺れる
      ringR *= 1 + 0.06 * Math.sin(time * 7 + cx * 0.3);
      a *= 0.8 + 0.3 * Math.sin(time * 11 + cy);
    }
    ctx.beginPath(); ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.fillStyle = pulse > 0 ? 'rgba(255,240,170,' + a + ')' : 'rgba(255,250,220,' + a + ')';
    ctx.fill();
  }

  function drawSparkle(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.25, y - s * 0.25); ctx.lineTo(x + s, y);
    ctx.lineTo(x + s * 0.25, y + s * 0.25); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.25, y + s * 0.25);
    ctx.lineTo(x - s, y); ctx.lineTo(x - s * 0.25, y - s * 0.25); ctx.closePath();
    ctx.fillStyle = '#fffbe0'; ctx.fill();
  }

  // ---------- 背景の鳳仙花（連鎖数で1輪ずつ咲く）----------
  const FLOWER_SPOTS = {
    portrait: [[300, 560], [330, 470], [290, 380], [40, 90], [320, 600], [200, 70], [120, 100]],
    landscape: [[120, 480], [200, 520], [660, 470], [720, 520], [80, 380], [760, 400], [640, 540]]
  };
  function drawFlower(ctx, x, y, open, color) {
    if (open <= 0) return;
    const r = 14 * open;
    ctx.globalAlpha = 0.55 * Math.min(1, open);
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5 - Math.PI / 2;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.6, r * 0.38, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(x, y, r * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawBloom(ctx, amount) {
    const spots = FLOWER_SPOTS[LY.name];
    for (let i = 0; i < spots.length; i++) drawFlower(ctx, spots[i][0], spots[i][1], Math.max(0, Math.min(1, amount - i)), C.flower);
  }

  // ---------- 盤 ----------
  function isDanger(board) {
    for (let y = L.HIDDEN_ROWS; y < L.HIDDEN_ROWS + DANGER_ROWS; y++) {
      for (let x = 0; x < L.COLS; x++) if (board[y][x]) return true;
    }
    return false;
  }

  function drawBoardFrame(ctx, game, time) {
    const bx = LY.boardX, by = LY.boardY;
    ctx.fillStyle = C.sky;
    ctx.fillRect(bx, by - CELL * 2, BOARD_W, CELL * 2);
    ctx.fillStyle = C.boardBg;
    ctx.fillRect(bx, by, BOARD_W, BOARD_H);
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < L.COLS; x++) { ctx.moveTo(colToX(x) + 0.5, by); ctx.lineTo(colToX(x) + 0.5, by + BOARD_H); }
    for (let y = 1; y < L.VISIBLE_ROWS; y++) { ctx.moveTo(bx, by + y * CELL + 0.5); ctx.lineTo(bx + BOARD_W, by + y * CELL + 0.5); }
    ctx.stroke();
    // 枠（難しさが上がった時・まっさらの時に光る）
    const glow = Fx.frameGlow(), gold = Fx.goldGlow();
    ctx.lineWidth = 3;
    ctx.strokeStyle = gold > 0 ? FIXED.gold : C.frame;
    ctx.strokeRect(bx - 1.5, by - 1.5, BOARD_W + 3, BOARD_H + 3);
    if (glow > 0) { ctx.globalAlpha = glow; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.strokeRect(bx - 2, by - 2, BOARD_W + 4, BOARD_H + 4); ctx.globalAlpha = 1; }
    if (gold > 0) { ctx.fillStyle = 'rgba(255,216,74,' + (gold * 0.25) + ')'; ctx.fillRect(bx, by, BOARD_W, BOARD_H); }
    // 落ちている列のガイド
    if (game && game.piece && game.phase === 'fall') {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(colToX(game.px), by, CELL, BOARD_H);
    }
    drawDangerLine(ctx, game, time);
  }

  // ここより上に残るとおしまい、の線。上3段まで積まれたら赤く脈打つ
  function drawDangerLine(ctx, game, time) {
    const by = LY.boardY;
    if (game && isDanger(game.board) && !game.isEnded()) {
      const a = 0.35 + 0.35 * Math.sin(time * Math.PI * 2);
      ctx.fillStyle = FIXED.dangerPulse + (a * 0.5) + ')';
      ctx.fillRect(LY.boardX, by - 6, BOARD_W, 12);
      ctx.strokeStyle = FIXED.dangerPulse + (0.6 + a * 0.4) + ')';
      ctx.lineWidth = 3;
    } else {
      ctx.strokeStyle = FIXED.dangerLine; ctx.lineWidth = 2;
    }
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(LY.boardX, by); ctx.lineTo(LY.boardX + BOARD_W, by); ctx.stroke();
    ctx.setLineDash([]);
  }

  // ゲームオーバーでしおれずに残す実（「あと1つ」だった光る実。惜しかった表示に使う）
  function keepsAfterWilt(game, x, y) {
    const f = game.board[y][x];
    return !!(f && f.r && game.nearReady.has(y * L.COLS + x));
  }

  // wiltT: ゲームオーバー後の経過秒（上の段から順にしおれ、WILT_SEC でまとめてはじける）。-1 なら しおれない
  function drawBoardFruits(ctx, game, time, wiltT) {
    const b = game.board;
    const sp = game.settleProgress();
    const ease = sp * sp;
    const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 2); // 1秒周期
    const showPreview = game.phase === 'fall';
    const wiltPopped = wiltT >= WILT_SEC;
    for (let y = 0; y < L.ROWS; y++) {
      const wiltRow = wiltT >= 0 && wiltT * L.ROWS / WILT_SEC > y;
      for (let x = 0; x < L.COLS; x++) {
        const f = b[y][x];
        if (!f) continue;
        const keep = wiltT >= 0 && keepsAfterWilt(game, x, y);
        if (wiltPopped && !keep) continue;          // しおれた実はもうはじけた
        const vy = (f.fy != null ? f.fy + (y - f.fy) * ease : y) - Fx.dropOffset(x, y); // じっくり系で置いた房は上から落ちてくる
        const key = y * L.COLS + x;
        const near = f.r && game.nearReady.has(key);
        const opt = setOpt(1, near ? 1 + 0.12 * pulse : 1, near ? pulse : 0, showPreview && game.preview.keys.has(key), wiltRow && !keep);
        const cx = colToX(x) + CELL / 2 + Fx.wobbleOffset(key), cy = rowToY(vy) + CELL / 2;
        const q = Fx.squashAmount(key);
        if (q !== 0) { // 着地のたわみ（実の下端を支点に、横に広がって縦につぶれる）
          const bottom = cy + CELL / 2;
          ctx.save();
          ctx.translate(cx, bottom); ctx.scale(1 + SQUASH_X * q, 1 - SQUASH_Y * q); ctx.translate(-cx, -bottom);
          drawFruit(ctx, cx, cy, CELL, f, time, opt);
          ctx.restore();
        } else drawFruit(ctx, cx, cy, CELL, f, time, opt);
      }
    }
  }

  function drawPopping(ctx, game, time) {
    if (game.phase === 'hitstop') return;
    const p = game.popProgress();
    for (const c of game.popping) {
      const cx = colToX(c.x) + CELL / 2, cy = rowToY(c.y - Fx.dropOffset(c.x, c.y)) + CELL / 2;
      if (p < POP_SWELL_RATIO) { // 0.08秒ほどで 1.25倍にふくらみ（横に少し広がる）、白く光る
        const k = p / POP_SWELL_RATIO;
        const e = k * k;                                     // ため → 一気にふくらむ
        ctx.save();
        ctx.translate(cx, cy); ctx.scale(1 + POP_SWELL_WIDEN * e, 1 - POP_SWELL_WIDEN * 0.5 * e); ctx.translate(-cx, -cy);
        drawFruit(ctx, cx, cy, CELL, c.fruit, time, setOpt(1, 1 + POP_SWELL_SCALE * e, 0, false, false));
        ctx.restore();
        ctx.globalAlpha = 0.75 * e;
        ctx.beginPath(); ctx.ellipse(cx, cy, CELL * 0.48 * (1 + 0.15 * e), CELL * 0.42, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        const q = (p - POP_SWELL_RATIO) / (1 - POP_SWELL_RATIO);
        const out = 1 - (1 - q) * (1 - q) * (1 - q);       // 勢いよく広がって止まる
        const col = FRUIT_STYLES[c.fruit.c].fill;
        if (q < 0.25) { // ぱちん: 割れた瞬間の白い閃き（ごく短い）
          ctx.globalAlpha = 1 - q / 0.25;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(cx, cy, CELL * (0.5 - q), 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1 - q;
        ctx.strokeStyle = col; ctx.lineWidth = 4 * (1 - q) + 1;
        ctx.beginPath(); ctx.arc(cx, cy, CELL * (0.32 + out * 0.55), 0, Math.PI * 2); ctx.stroke();
        // 放射状の短い線（はじけた勢い）
        ctx.strokeStyle = '#fff8dc'; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3 + c.x;
          const d0 = CELL * (0.35 + out * 0.45), d1 = d0 + CELL * 0.18 * (1 - q);
          ctx.moveTo(cx + Math.cos(a) * d0, cy + Math.sin(a) * d0);
          ctx.lineTo(cx + Math.cos(a) * d1, cy + Math.sin(a) * d1);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  // ヒットストップ中: はじける直前の実（まだ盤にある）を白く光らせる
  function drawHitstop(ctx, game, time) {
    if (game.phase !== 'hitstop' || !game.pendingPops) return;
    for (const grp of game.pendingPops.groups) {
      for (const [x, y] of grp.cells) {
        const c = cellCenter(x, y);
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(c.x, c.y, CELL * 0.46, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawFallingPiece(ctx, game, time) {
    if (!game.piece || (game.phase !== 'fall' && game.phase !== 'replayLead')) return;
    const gx = colToX(game.px) + CELL / 2;           // ゴーストはすぐ新しい列に
    const cx = gx + Fx.pieceSlide();                 // 本体は前の列からすべって追いつく
    const ly = game.preview.landY;
    if (ly > game.py) { // ゴースト（落ちる位置）と1段目ではじける実の光
      for (let i = 0; i < L.PIECE_LEN; i++) {
        const key = (ly + i) * L.COLS + game.px;
        drawFruit(ctx, gx, rowToY(ly + i) + CELL / 2, CELL, game.piece.fruits[i], time, setOpt(0.32, 0.9, 0, game.preview.keys.has(key)));
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(colToX(game.px) + 3, rowToY(ly) + 3, CELL - 6, CELL * L.PIECE_LEN - 6);
    }
    const vy = game.pieceVisualY();
    const bump = Fx.swapBump();
    const sc = 1 + SWAP_BUMP_SCALE * Math.sin(bump * Math.PI); // 入れ替えると、ぷるんと弾む
    for (let i = 0; i < L.PIECE_LEN; i++) {
      const key = (game.py + i) * L.COLS + game.px;
      drawFruit(ctx, cx, rowToY(vy + i) + CELL / 2, CELL, game.piece.fruits[i], time, setOpt(1, sc, 0, ly === game.py && game.preview.keys.has(key)));
    }
    const lock = game.lockRatio();
    if (lock > 0) { // あそびの残りを細い棒で
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(colToX(game.px) + 4, rowToY(vy) - 5, (CELL - 8) * (1 - lock), 3);
    }
  }

  // 連鎖中は盤の右上に大きく「N れんさ」
  function drawChainBanner(ctx, game) {
    if (game.chain < 2 || !(game.phase === 'pop' || game.phase === 'settle' || game.phase === 'hitstop')) return;
    const col = CHAIN_TEXT_COLORS[Math.min(game.chain - 1, CHAIN_TEXT_COLORS.length - 1)];
    const size = Math.min(44, 24 + game.chain * 3);
    const x = LY.boardX + BOARD_W - 8, y = LY.boardY + size + 6;
    // 連鎖が増えた瞬間に大きく弾んで、少し傾く（右下を支点）
    const punch = Fx.chainPunch();
    const k = 1 + CHAIN_PUNCH_SCALE * punch * punch;
    ctx.save();
    ctx.translate(x, y); ctx.scale(k, k); ctx.rotate(-0.06 * punch);
    ctx.font = 'bold ' + size + 'px ' + FONTS[decor.chainFont];
    ctx.textAlign = 'right'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(30,20,10,0.85)';
    ctx.strokeText(game.chain + ' れんさ', 0, 0);
    ctx.fillStyle = col; ctx.fillText(game.chain + ' れんさ', 0, 0);
    ctx.restore();
  }

  function drawBoard(ctx, game, time, wiltT) {
    const sx = Fx.shakeOffset(), sy = Fx.shakeOffset();
    ctx.save();
    ctx.translate(sx, sy);
    drawBoardFrame(ctx, game, time);
    if (game) {
      drawBoardFruits(ctx, game, time, wiltT);
      drawHitstop(ctx, game, time);
      drawPopping(ctx, game, time);
      drawFallingPiece(ctx, game, time);
      drawChainBanner(ctx, game);
    }
    drawFx(ctx);
    ctx.restore();
  }

  // ---------- パネル ----------
  function drawMiniPiece(ctx, piece, cx, top, size, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(cx - size / 2 - 6, top, size + 12, size * 3 + 8);
    if (!piece) return;
    for (let i = 0; i < 3; i++) drawFruit(ctx, cx, top + 4 + size * i + size / 2, size, piece.fruits[i], time, setOpt(1, 1, 0, false));
  }

  function stat(ctx, x, name, value, y, color) {
    text(ctx, name, x, y, 11, C.subText);
    text(ctx, String(value), x, y + 18, 16, color || C.text, 'left', true);
    return y + 38;
  }

  function formatTime(t) {
    const s = Math.floor(t);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  const REMAIN_WARN = 5;          // 残り房がこれ以下で朱色＋「庭じまいまで あと○」
  function isPieceMode(game) { return game.mode === 'zen' || game.mode === 'daily'; }
  function showRemainWarn(game) { return isPieceMode(game) && game.piecesLeft() <= REMAIN_WARN && !game.isEnded(); }
  function remainColor(game) { return game.piecesLeft() <= REMAIN_WARN ? FIXED.warn : C.text; }

  // モードごとの数値（とことん: 時間 / じっくり系: 残り房）
  function modeStat(ctx, x, game, y) {
    if (game.mode === 'tutorial' || game.mode === 'replay') return y;
    if (isPieceMode(game)) return stat(ctx, x, 'のこり房', game.piecesLeft(), y, remainColor(game));
    return stat(ctx, x, 'じかん', formatTime(game.time), y);
  }

  function drawPanelPortrait(ctx, s, game, time) {
    const x = LY.panelX, cx = x + LY.panelW / 2;
    let y = 66;
    text(ctx, 'つぎ', x, y, 12, C.subText, 'left', true); y += 8;
    drawMiniPiece(ctx, game.next[0], cx, y, 30, time); y += 30 * 3 + 28;
    text(ctx, 'そのつぎ', x, y, 12, C.subText, 'left', true); y += 6;
    drawMiniPiece(ctx, game.next[1], cx, y, 22, time); y += 22 * 3 + 24;
    y = modeStat(ctx, x, game, y);
    y = stat(ctx, x, 'れんさ', game.chain > 0 ? game.chain : '-', y);
    y = stat(ctx, x, '最大れんさ', game.maxChain, y);
    y = stat(ctx, x, '最大かたまり', game.maxGroup, y);
    if (showRemainWarn(game)) wrapText(ctx, '庭じまいまで あと' + game.piecesLeft(), x, y + 4, LY.panelW, 11, FIXED.warn, 14);
  }

  function drawPanelLandscape(ctx, s, game, time) {
    const x = LY.panelX;
    let y = 84;
    text(ctx, 'つぎ', x, y, 13, C.subText, 'left', true);
    text(ctx, 'そのつぎ', x + 110, y, 13, C.subText, 'left', true);
    drawMiniPiece(ctx, game.next[0], x + 40, y + 8, 34, time);
    drawMiniPiece(ctx, game.next[1], x + 140, y + 8, 26, time);
    y += 34 * 3 + 50;
    y = modeStat(ctx, x, game, y);
    if (showRemainWarn(game)) text(ctx, '庭じまいまで あと' + game.piecesLeft(), x + 90, y - 20, 13, FIXED.warn, 'left', true);
    y = stat(ctx, x, 'れんさ', game.chain > 0 ? game.chain : '-', y);
    y = stat(ctx, x, '最大れんさ', game.maxChain, y);
    y = stat(ctx, x, '最大かたまり', game.maxGroup, y);
    const help = game.gravity
      ? ['←→ 移動　↑/X 入れ替え', '↓ 速く　Space 一気に', 'P ポーズ　M 音']
      : ['←→ 移動　↑/X 入れ替え', '↓/Space 置く', 'P ポーズ　M 音'];
    for (const h of help) { text(ctx, h, x, y, 12, C.subText); y += 18; }
  }

  // 左パネル（横レイアウト）: モード名・スコア・ベスト・花暦の進み具合
  function drawLeftPanel(ctx, s, game) {
    const x = LY.leftX;
    text(ctx, MODE_NAMES[game.mode] || '', x, 60, 20, C.accent, 'left', true);
    text(ctx, 'スコア', x, 96, 12, C.subText);
    drawScoreNumber(ctx, game.score, x, 130, 32);
    let y = 164;
    const best = s.hud.best;
    if (best != null) { text(ctx, s.hud.bestLabel + ' ' + Rec.formatNumber(best), x, y, 14, C.subText); y += 24; }
    if (s.hud.hint) { text(ctx, s.hud.hint, x, y, 15, s.hud.hintHot ? C.accent : C.text, 'left', true); y += 26; }
    y += 10;
    text(ctx, '花暦 ' + s.records.almanac.length + ' / ' + Rec.ALMANAC.length, x, y, 13, C.subText); y += 22;
    if (s.hud.almanacHint) wrapText(ctx, s.hud.almanacHint, x, y, LY.leftW, 12, C.subText, 17);
  }

  // スコアの数字。点が届いた瞬間にぽんと弾み、一瞬だけ金色に（左下を支点に拡大）
  function drawScoreNumber(ctx, score, x, y, size) {
    const b = Fx.scoreBump();
    if (b <= 0) { text(ctx, Rec.formatNumber(score), x, y, size, C.text, 'left', true); return; }
    const k = 1 + SCORE_BUMP_SCALE * Math.sin(b * Math.PI / 2) * b;
    ctx.save();
    ctx.translate(x, y); ctx.scale(k, k);
    text(ctx, Rec.formatNumber(score), 0, 0, size, b > 0.5 ? C.accent : C.text, 'left', true);
    ctx.restore();
  }

  // 上のスコア欄（縦レイアウト）
  function drawTopHud(ctx, s, game) {
    const x = LY.boardX, right = LY.boardX + BOARD_W;
    text(ctx, (MODE_NAMES[game.mode] || '') + '　スコア', x, 18, 11, C.subText);
    drawScoreNumber(ctx, game.score, x, 46, 26);
    if (s.hud.best != null) text(ctx, s.hud.bestLabel + ' ' + Rec.formatNumber(s.hud.best), right, 18, 11, C.subText, 'right');
    if (s.hud.hint) text(ctx, s.hud.hint, right, 44, 13, s.hud.hintHot ? C.accent : C.text, 'right', true);
  }

  function drawPlayButtons(ctx, s, pauseLabel) {
    const b = LY.buttons;
    uiButton(ctx, 'mute', b.mute.x, b.mute.y, b.mute.w, b.mute.h, s.muted ? '音×' : '音', { focusable: false });
    uiButton(ctx, 'pause', b.pause.x, b.pause.y, b.pause.w, b.pause.h, pauseLabel || 'II', { focusable: false, size: pauseLabel ? 11 : 14 });
  }

  // ---------- 演出 ----------
  function drawFx(ctx) {
    const petal = Fx.isPetal();
    for (const p of Fx.particles) {
      if (!p.on) continue;
      ctx.globalAlpha = Math.min(1, p.life / p.max * 1.5);
      ctx.fillStyle = p.color;
      if (p.kind === Fx.KIND_SEED) {
        ctx.beginPath();
        if (petal) ctx.ellipse(p.x, p.y, p.size * 2, p.size * 1.1, p.rot, 0, Math.PI * 2);
        else ctx.ellipse(p.x, p.y, p.size * 1.3, p.size, p.rot, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === Fx.KIND_PETAL) { // まっさらの花びら（くるくる回って見えるよう幅を変える）
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 1.6, p.size * (0.5 + 0.5 * Math.abs(Math.sin(p.phase))), p.rot, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === Fx.KIND_DUST) {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + (1 - p.life / p.max)), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === Fx.KIND_SHARD) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(-p.size, -p.size * 0.5); ctx.lineTo(p.size, -p.size * 0.3); ctx.lineTo(0, p.size * 0.7); ctx.closePath();
        ctx.fill(); ctx.restore();
      } else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of Fx.texts) if (t.on) drawFxText(ctx, t);
    ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
    const fl = Fx.flashAlpha();
    if (fl > 0) { ctx.fillStyle = 'rgba(255,250,220,' + (fl * 0.25) + ')'; ctx.fillRect(LY.boardX, LY.boardY, BOARD_W, BOARD_H); }
  }

  function drawFxText(ctx, t) {
    const k = t.t / t.max;
    let x = t.x, y = t.y, scale = 1;
    if (t.mode === 'fly') { // 少し浮いてから、スコア欄へ吸い込まれる
      const up = Math.min(1, k / 0.35), go = Math.max(0, (k - 0.35) / 0.65);
      const e = go * go;
      x = t.x + (t.tx - t.x) * e;
      y = t.y - 18 * up + (t.ty - (t.y - 18)) * e;
      scale = 1 - 0.4 * e;
      ctx.globalAlpha = 1 - 0.6 * e;
    } else {
      scale = k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      if (t.mode === 'float') y -= k * 30;
    }
    ctx.font = 'bold ' + Math.round(t.size * scale) + 'px ' + (t.font || FONT);
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,20,10,0.85)';
    ctx.strokeText(t.text, x, y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, x, y);
  }

  // 画面のふちの光（4連鎖以上）
  function drawEdgeGlow(ctx) {
    const a = Fx.edgeAlpha();
    if (a <= 0) return;
    ctx.strokeStyle = 'rgba(255,230,150,' + (a * 0.5) + ')';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, LY.w, LY.h);
  }

  // ---------- 画面: プレイ中（ポーズ・結果・リプレイ・遊び方の下地にもなる）----------
  // hideInfo: 結果パネルが出ている間は、上のスコア・横の情報欄・操作説明を描かない（結果の文字と重ならないように）
  function drawPlayScreen(ctx, s, game, time, wiltT, hideInfo) {
    if (!hideInfo) {
      if (LY.name === 'portrait') drawTopHud(ctx, s, game);
      else drawLeftPanel(ctx, s, game);
    }
    drawBoard(ctx, game, time, wiltT);
    if (!hideInfo) {
      if (LY.name === 'portrait') drawPanelPortrait(ctx, s, game, time);
      else drawPanelLandscape(ctx, s, game, time);
    }
    drawEdgeGlow(ctx);
  }

  // ---------- 画面: タイトル ----------
  function drawTitleFruits(ctx, s, time) {
    const cx = LY.w / 2, y = LY.name === 'portrait' ? 130 : 112;
    for (let i = 0; i < 4; i++) {
      if (s.title.hidden === i) continue; // はじけた直後の実は少しの間いない
      const sway = Math.sin(time * 1.6 + i * 1.3) * 3;
      drawFruit(ctx, cx - 66 + i * 44 + sway, y + Math.cos(time * 1.3 + i) * 2, 38, { c: i, r: i === 1, s: false }, time, setOpt(1, 1, 0, false));
    }
  }
  function titleFruitPos(i) { return { x: LY.w / 2 - 66 + i * 44, y: LY.name === 'portrait' ? 130 : 112 }; }

  function drawTitle(ctx, s, time) {
    const cx = LY.w / 2;
    if (s.records.almanac.indexOf(12) >= 0) drawBloom(ctx, 10); // 花暦すべて達成で満開
    text(ctx, 'はじけ鳳仙花', cx, LY.name === 'portrait' ? 84 : 66, 36, C.accent, 'center', true);
    drawTitleFruits(ctx, s, time);
    const bw = Math.min(300, LY.w - 60), bx = cx - bw / 2, bh = 64, gap = 12;
    let y = LY.name === 'portrait' ? 186 : 162;
    const t = s.titleInfo;
    uiButton(ctx, 'mode:endless', bx, y, bw, bh, 'とことん', { sub: t.endless, size: 22 }); y += bh + gap;
    uiButton(ctx, 'mode:zen', bx, y, bw, bh, 'じっくり', { sub: t.zen, size: 22 }); y += bh + gap;
    uiButton(ctx, 'mode:daily', bx, y, bw, bh, '今日の庭', { sub: t.daily, size: 22, badge: t.dailyNew ? '新しい庭' : '' }); y += bh + gap;
    if (t.almanacHint) { text(ctx, t.almanacHint, cx, y + 14, 12, C.subText, 'center'); }
    y += 28;
    const sw = (bw - 16) / 3;
    uiButton(ctx, 'howto', bx, y, sw, 44, '遊び方');
    uiButton(ctx, 'almanac', bx + sw + 8, y, sw, 44, '花暦');
    uiButton(ctx, 'themes', bx + (sw + 8) * 2, y, sw, 44, '庭の飾り');
    drawCornerMute(ctx, s);
    text(ctx, 'PC: ↑↓ で選んで Enter　/　スマホ: タップ', cx, LY.h - 18, 11, C.subText, 'center');
  }

  // 右上の音ボタン（タイトル・結果・花暦・庭の飾り）
  function drawCornerMute(ctx, s) {
    const b = LY.buttons.mute;
    uiButton(ctx, 'mute', LY.w - b.w - 8, 8, b.w, b.h, s.muted ? '音×' : '音', { focusable: false });
  }

  // 暗幕を論理画面の外（レターボックスの余白）まで広げて塗る。境目が見えないように
  function fillScreen(ctx) {
    ctx.fillRect(-LY.w * 2, -LY.h * 2, LY.w * 5, LY.h * 5);
  }

  // ---------- 画面: ポーズ ----------
  function drawPause(ctx, s, game) {
    if (game.gravity) { // とことんは盤を隠す（考える時間稼ぎにならないよう）
      ctx.fillStyle = C.boardBg;
      ctx.fillRect(LY.boardX, LY.boardY - CELL * 2, BOARD_W, BOARD_H + CELL * 2);
    }
    ctx.fillStyle = 'rgba(10,18,13,0.6)';
    fillScreen(ctx);
    const cx = LY.w / 2, bw = Math.min(260, LY.w - 60);
    const gap = PAUSE_BUTTON_GAP;
    let y = LY.h / 2 - 140;
    text(ctx, 'ポーズ中', cx, y, 30, C.text, 'center', true); y += 30;
    uiButton(ctx, 'resume', cx - bw / 2, y, bw, 56, 'つづける', { primary: true, size: 18 }); y += 56 + gap;
    uiButton(ctx, 'restart', cx - bw / 2, y, bw, 48, 'やり直す'); y += 48 + gap;
    uiButton(ctx, 'toTitle', cx - bw / 2, y, bw, 48, 'モード選択へ'); y += 48 + gap;
    // 環境音（虫の音）の大きさ。ポーズ中も小さく鳴らすので、ここで選んでも聞いて確かめられる
    uiButton(ctx, 'ambient', cx - bw / 2, y, bw, 44, '虫の音： ' + root.HHAudio.ambientName(), { size: 14 });
  }

  // ---------- 画面: 結果 ----------
  function drawResult(ctx, s, game, time) {
    const r = s.result;
    const appear = Math.min(1, Math.max(0, (s.overT - r.panelDelay) / 0.25));
    if (appear <= 0) return;
    ctx.globalAlpha = appear;
    ctx.fillStyle = 'rgba(10,18,13,0.78)';
    fillScreen(ctx);
    ctx.globalAlpha = 1;
    const cx = LY.w / 2, cw = Math.min(LY.w - 32, 380), left = cx - cw / 2;
    const since = s.overT - r.panelDelay;
    const btn = resultButtonRects(r, left, cw);
    // 中身の高さを先に数え、ボタンより上の空きの真ん中に置く（縦向きで札とボタンの間が空きすぎないように）
    const topMin = LY.name === 'portrait' ? 84 : 58;           // 右上の音ボタンにかからない、見出しの基準線の最小位置
    const bottomMax = btn.top - RESULT_PLATE_PAD - 12;          // 中身の最後の行の下端
    const lines = resultLineHeights(r);
    let cards = Math.min(r.unlocks.length, MAX_UNLOCK_CARDS);
    while (cards > 0 && topMin + lines + cardsHeight(r, cards) > bottomMax) cards--;
    const contentH = lines + cardsHeight(r, cards);
    let y = topMin + Math.max(0, (bottomMax - topMin - contentH) / 2);
    const plate = { x: left, y: y - RESULT_HEADING_ASCENT - RESULT_PLATE_PAD, w: cw, h: contentH + RESULT_HEADING_ASCENT + RESULT_PLATE_PAD * 2 };
    // 「あと1つ」の光る実は幕の上に見せる。板やボタンの下に半分隠れると読みにくいので、重なるものは描かない
    drawNearReadyMarks(ctx, game, time, [plate, btn.retry, btn.toTitle, btn.replay, btn.copy]);
    drawResultPlate(ctx, plate.x, plate.y, plate.w, plate.h, appear);
    let step = 0;
    enterBlock(ctx, since, step++); text(ctx, r.heading, cx, y, 26, C.accent, 'center', true); ctx.restore(); y += 52;
    // スコア（0から勢いよく数え上がり、数え終わりにぽんと弾む）
    const k = Math.min(1, Math.max(0, since / RESULT_COUNT_SEC));
    const shown = Math.round(r.score * (1 - Math.pow(1 - k, 3)));
    const landT = since - RESULT_COUNT_SEC;
    const pop = landT > 0 && landT < 0.3 ? Math.sin(landT / 0.3 * Math.PI) * 0.14 : 0;
    ctx.save(); ctx.translate(cx, y - 15); ctx.scale(1 + pop, 1 + pop);
    text(ctx, Rec.formatNumber(shown), 0, 15, 44, r.newRecord && k >= 1 ? C.accent : C.text, 'center', true);
    ctx.restore();
    y += 30;
    enterBlock(ctx, since, step++); y = drawRecordLine(ctx, s, r, cx, y, time, k); ctx.restore();
    enterBlock(ctx, since, step++); y = drawBreakdown(ctx, r, left, cw, y); ctx.restore();
    if (r.nearCount > 0) {
      enterBlock(ctx, since, step++);
      text(ctx, '点火まであと1つ: ' + r.nearCount + 'か所', cx, y, 15, C.accent, 'center', true);
      ctx.restore(); y += 24;
    }
    const tw = cw - 24;
    if (r.extra) { enterBlock(ctx, since, step++); fitText(ctx, r.extra, cx, y, tw, 13, C.subText, 'center'); ctx.restore(); y += 22; }
    if (r.totals) { enterBlock(ctx, since, step++); fitText(ctx, r.totals, cx, y, tw, 12, C.subText, 'center'); ctx.restore(); y += 24; }
    // 花暦の札は、ボタンの上に収まる数だけ並べる（入りきらない分は「ほか n件」）
    y += cards ? RESULT_CARD_TOP : 0;
    for (let i = 0; i < cards; i++) { enterBlock(ctx, since, step++); drawUnlockCard(ctx, r.unlocks[i], cx, y, cw); ctx.restore(); y += 30; }
    if (r.unlocks.length > cards) text(ctx, (cards ? 'ほか ' : '') + (r.unlocks.length - cards) + '件 解放（花暦で見られます）', cx, y - 8, 11, C.subText, 'center');
    drawResultButtons(ctx, s, r, btn, time);
  }

  // 結果の中身（見出しの基準線から、最後の行の下端まで）の高さ。札は別に数える
  function resultLineHeights(r) {
    let h = 52 + 30 + 40 + 60;            // 見出し・スコア・新記録/ベストまで・内訳
    if (r.nearCount > 0) h += 24;
    if (r.extra) h += 22;
    if (r.totals) h += 24;
    return h - 16;                         // 最後の行は基準線＋下の余白分だけ
  }
  function cardsHeight(r, cards) {
    let h = cards ? RESULT_CARD_TOP + (cards - 1) * 30 + 8 + 16 : 0;
    if (r.unlocks.length > cards) h += 14;
    return h;
  }

  // 結果の中身の下に敷く角丸の板（後ろの盤や文字と重なっても読めるように）
  function drawResultPlate(ctx, x, y, w, h, appear) {
    ctx.globalAlpha = appear;
    ctx.fillStyle = C.bg;
    roundRect(ctx, x, y, w, h, 14); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = C.frame; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 結果画面のボタンの位置。縦向きでも盤の下端の線にかからないよう、盤の下端より上にまとめる
  // 下から: もう1回（大）→ モード選択へ → リプレイ・コピー（間隔は RESULT_BUTTON_GAP）
  function resultButtonRects(r, left, cw) {
    const gap = RESULT_BUTTON_GAP;
    const bottom = Math.min(LY.h, boardBottom()) - 16;
    const retry = { x: left, y: bottom - 60, w: cw, h: 60 };
    const toTitle = { x: left + cw / 4, y: retry.y - gap - 44, w: cw / 2, h: 44 };
    const rowY = toTitle.y - gap - 44;
    const half = (cw - gap) / 2;
    const both = r.canReplay && r.canCopy;
    const replay = r.canReplay ? { x: left, y: rowY, w: both ? half : cw, h: 44 } : null;
    const copy = r.canCopy ? { x: both ? left + half + gap : left, y: rowY, w: both ? half : cw, h: 44 } : null;
    return { retry: retry, toTitle: toTitle, replay: replay, copy: copy, top: (replay || copy) ? rowY : toTitle.y };
  }

  // 結果の各行を順番に、下から少し浮き上がるように出す。呼んだ側で ctx.restore() する
  function enterBlock(ctx, since, index) {
    const t = Math.min(1, Math.max(0, (since - index * RESULT_STAGGER) / 0.25));
    const e = 1 - (1 - t) * (1 - t);
    ctx.save();
    ctx.globalAlpha = e;
    ctx.translate(0, 10 * (1 - e));
  }

  function drawRecordLine(ctx, s, r, cx, y, time, countK) {
    if (r.newRecord) { // 「新記録！」の札が揺れながら落ちてくる
      const t = Math.max(0, s.overT - r.panelDelay - 0.9);
      const drop = Math.min(1, t / 0.4);
      const sway = Math.sin(time * 5) * 0.08 * (1 - Math.min(1, t / 2));
      if (t > 0) {
        ctx.save(); ctx.translate(cx, y + 6 - 30 * (1 - drop)); ctx.rotate(sway);
        ctx.fillStyle = FIXED.warn; roundRect(ctx, -60, -14, 120, 28, 8); ctx.fill();
        text(ctx, '新記録！', 0, 7, 16, '#ffffff', 'center', true);
        ctx.restore();
      }
    } else if (r.toBest > 0) {
      // あとどれだけかを棒でも見せる（数え上げに合わせて伸びる）
      const best = r.score + r.toBest;
      const ratio = best > 0 ? (r.score / best) * (1 - Math.pow(1 - countK, 3)) : 0;
      const bw = 180, bx = cx - bw / 2, barY = y + 20;
      text(ctx, 'ベストまで あと ' + Rec.formatNumber(r.toBest) + '点', cx, y + 10, 14, C.text, 'center', true);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, bx, barY, bw, 6, 3); ctx.fill();
      if (ratio > 0) { ctx.fillStyle = C.accent; roundRect(ctx, bx, barY, Math.max(6, bw * ratio), 6, 3); ctx.fill(); }
    }
    return y + 40;
  }

  function drawBreakdown(ctx, r, left, cw, y) {
    const items = [['最大連鎖', r.maxChain], ['最大のかたまり', r.maxGroup], ['はじけた実', r.popped], ['連鎖の回数', r.multiChains]];
    const colW = cw / 2;
    for (let i = 0; i < items.length; i++) {
      const x = left + (i % 2) * colW + 16, yy = y + Math.floor(i / 2) * 26;
      text(ctx, items[i][0], x, yy, 12, C.subText);
      text(ctx, String(items[i][1]), x + colW - 36, yy, 16, C.text, 'right', true);
    }
    return y + 60;
  }

  function drawUnlockCard(ctx, u, cx, y, cw) {
    ctx.fillStyle = 'rgba(255,215,106,0.16)';
    roundRect(ctx, cx - cw / 2 + 10, y - 18, cw - 20, 26, 8); ctx.fill();
    text(ctx, '花暦「' + u.goal + '」→ ' + u.reward, cx, y, 12, C.accent, 'center', true);
  }

  // ボタンは結果が落ち着いて受け付け始めた時（r.restartAt）に出す
  function drawResultButtons(ctx, s, r, b, time) {
    if (!s.canRestart) return;
    // 「もう1回」: 出た瞬間にぽんと現れ、その後はゆっくり息づいて親指を呼ぶ（見た目だけ。押せる範囲は変えない）
    const inT = Math.min(1, Math.max(0, (s.overT - r.restartAt) / 0.22));
    const popIn = inT < 1 ? 0.85 + 0.15 * inT + Math.sin(inT * Math.PI) * 0.08 : 1;
    const k = popIn * (1 + RETRY_BREATH * (0.5 + 0.5 * Math.sin(time * Math.PI * 1.6)));
    const rb = b.retry, rcx = rb.x + rb.w / 2, rcy = rb.y + rb.h / 2;
    ctx.save();
    ctx.translate(rcx, rcy); ctx.scale(k, k); ctx.translate(-rcx, -rcy);
    uiButton(ctx, 'retry', rb.x, rb.y, rb.w, rb.h, 'もう1回', { primary: true, size: 22 });
    ctx.restore();
    const solid = C.boardBg;                // 後ろが透けないよう不透明に
    uiButton(ctx, 'toTitle', b.toTitle.x, b.toTitle.y, b.toTitle.w, b.toTitle.h, 'モード選択へ', { size: 13, fill: solid });
    if (b.replay) uiButton(ctx, 'replay', b.replay.x, b.replay.y, b.replay.w, b.replay.h, '最大連鎖をもう一度見る', { size: 12, fill: solid });
    if (b.copy) uiButton(ctx, 'copy', b.copy.x, b.copy.y, b.copy.w, b.copy.h, s.copyLabel || '結果をコピー', { size: 13, fill: solid });
  }

  // 点 (x, y) を中心とする半径 rad の四角が、rects のどれかと重なるか（null は飛ばす）
  function overlapsAny(x, y, rad, rects) {
    for (const b of rects) {
      if (b && x + rad > b.x && x - rad < b.x + b.w && y + rad > b.y && y - rad < b.y + b.h) return true;
    }
    return false;
  }

  // 惜しかった表示: 「あと1つではじけた光る実」を脈打たせる
  // 幕の上に「穴をあける」ように盤の色の丸を敷いてから描くので、縦向きで幕と文字が重なっても埋もれない
  function drawNearReadyMarks(ctx, game, time, avoid) {
    const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 2);
    game.nearReady.forEach(key => {
      const x = key % L.COLS, y = Math.floor(key / L.COLS);
      const f = game.board[y][x];
      if (!f) return;
      const c = cellCenter(x, y);
      if (avoid && overlapsAny(c.x, c.y, CELL * 0.9, avoid)) return;
      ctx.fillStyle = NEAR_HALO + (0.16 + 0.12 * pulse) + ')';   // やわらかい光の輪
      ctx.beginPath(); ctx.arc(c.x, c.y, CELL * (0.78 + 0.08 * pulse), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.boardBg;                                  // 幕の穴
      ctx.beginPath(); ctx.arc(c.x, c.y, CELL * 0.6, 0, Math.PI * 2); ctx.fill();
      drawFruit(ctx, c.x, c.y, CELL, f, time, setOpt(1, 1 + 0.12 * pulse, pulse, false));
      ctx.strokeStyle = NEAR_HALO + (0.6 + 0.4 * pulse) + ')'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(c.x, c.y, CELL * (0.62 + 0.1 * pulse), 0, Math.PI * 2); ctx.stroke();
    });
  }

  // ---------- 画面: リプレイ ----------
  function drawReplayLabel(ctx, s) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, LY.h - 44, LY.w, 44);
    text(ctx, 'リプレイ: 最大 ' + s.result.maxChain + ' れんさ　（タップで戻る）', LY.w / 2, LY.h - 16, 14, C.text, 'center', true);
  }

  // ---------- 画面: 遊び方 ----------
  function drawHowTo(ctx, s, time) {
    const h = s.howto, st = HowTo.STEPS[h.step];
    const bx = LY.boardX, bw = BOARD_W;
    ctx.fillStyle = 'rgba(10,18,13,0.88)';
    roundRect(ctx, bx - 4, LY.boardY + 6, bw + 8, 116, 10); ctx.fill();
    text(ctx, (h.step + 1) + ' / ' + HowTo.STEPS.length, bx + 8, LY.boardY + 26, 12, C.subText);
    wrapText(ctx, st.title, bx + 8, LY.boardY + 48, bw - 12, 16, C.accent, 20);
    let y = LY.boardY + 76;
    for (const line of st.lines) y = wrapText(ctx, line, bx + 8, y, bw - 12, 11, C.text, 15) + 16;
    if (st.arrow && h.result !== 'ok') drawArrow(ctx, st.arrow, time);
    if (h.message) {
      const ok = h.result === 'ok';
      ctx.fillStyle = 'rgba(10,18,13,0.85)';
      roundRect(ctx, bx, LY.boardY + BOARD_H / 2 + 20, bw, 70, 10); ctx.fill();
      wrapText(ctx, h.message, bx + 10, LY.boardY + BOARD_H / 2 + 50, bw - 20, 15, ok ? C.accent : C.text, 20);
    }
    const b = LY.buttons;
    uiButton(ctx, 'mute', b.mute.x, b.mute.y, b.mute.w, b.mute.h, s.muted ? '音×' : '音', { focusable: false });
    uiButton(ctx, 'skip', b.pause.x - (LY.name === 'portrait' ? 0 : 20), b.pause.y, b.pause.w + (LY.name === 'portrait' ? 0 : 20), b.pause.h, 'スキップ', { focusable: false, size: 11 });
  }

  function drawArrow(ctx, arrow, time) {
    const a = cellCenter(arrow.from[0], HowTo.rowFromBottom(arrow.from[1]));
    const b = cellCenter(arrow.to[0], HowTo.rowFromBottom(arrow.to[1]));
    const wob = Math.sin(time * 4) * 3;
    ctx.strokeStyle = C.accent; ctx.fillStyle = C.accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a.x + 10, a.y - 4 + wob); ctx.quadraticCurveTo(b.x + 14, a.y - 10, b.x + 6, b.y - 14 + wob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x + 6, b.y - 6 + wob); ctx.lineTo(b.x, b.y - 16 + wob); ctx.lineTo(b.x + 13, b.y - 15 + wob); ctx.closePath(); ctx.fill();
  }

  // ---------- 画面: 花暦 ----------
  function drawAlmanac(ctx, s) {
    const cx = LY.w / 2, cw = Math.min(LY.w - 24, 520), left = cx - cw / 2;
    text(ctx, '花暦（はなごよみ）', cx, 36, 20, C.accent, 'center', true);
    text(ctx, s.records.almanac.length + ' / ' + Rec.ALMANAC.length + ' 達成　— 解放されるのは見た目だけ', cx, 56, 11, C.subText, 'center');
    const rowH = Math.min(40, (LY.h - 140) / Rec.ALMANAC.length);
    let y = 70;
    for (const a of Rec.ALMANAC) {
      const done = s.records.almanac.indexOf(a.id) >= 0;
      ctx.fillStyle = done ? 'rgba(255,215,106,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(left, y, cw, rowH - 4);
      text(ctx, done ? '●' : '○', left + 10, y + rowH / 2 + 2, 14, done ? C.accent : C.subText);
      text(ctx, a.goal, left + 32, y + rowH / 2 - 2, 13, done ? C.text : C.subText, 'left', true);
      text(ctx, '→ ' + a.reward, left + 32, y + rowH / 2 + 13, 10, done ? C.accent : C.subText);
      y += rowH;
    }
    uiButton(ctx, 'back', cx - 100, LY.h - 60, 200, 48, 'もどる');
  }

  // ---------- 画面: 庭の飾り ----------
  const DECOR_LABELS = { theme: '庭', seedStyle: '種の粒', ripeStyle: '熟れた実の光', chainFont: '連鎖の文字', popSound: 'はじけ音' };
  function drawThemes(ctx, s, time) {
    const cx = LY.w / 2, bw = Math.min(LY.w - 40, 340), left = cx - bw / 2;
    text(ctx, '庭の飾り', cx, 40, 22, C.accent, 'center', true);
    text(ctx, 'タップで切り替え（花暦で増えます）', cx, 62, 11, C.subText, 'center');
    let y = 80;
    for (const key in Rec.DECOR) {
      const opts = Rec.DECOR[key];
      const cur = opts.find(o => o.id === s.records[key]) || opts[0];
      const open = opts.filter(o => Rec.isUnlocked(s.records, o.need)).length;
      uiButton(ctx, 'decor:' + key, left, y, bw, 52, DECOR_LABELS[key] + '： ' + cur.name, { sub: open + ' / ' + opts.length + ' 解放', size: 16 });
      y += 62;
    }
    // 環境音（虫の音）の大きさ。ミュートとは別に選べる
    uiButton(ctx, 'ambient', left, y, bw, 40, '虫の音： ' + root.HHAudio.ambientName(), { size: 15 });
    y += 44;
    // 見本
    for (let i = 0; i < 4; i++) drawFruit(ctx, cx - 66 + i * 44, y + 24, 34, { c: i, r: i === 2, s: false }, time, setOpt(1, 1, i === 2 ? 0.5 + 0.5 * Math.sin(time * 6) : 0, false));
    uiButton(ctx, 'back', cx - 100, LY.h - 60, 200, 48, 'もどる');
  }

  // ---------- 小さな通知（花暦の達成・難しさの上昇）----------
  function drawToast(ctx, s) {
    if (!s.toast || s.toast.t <= 0) return;
    const a = Math.min(1, s.toast.t / 0.3);
    ctx.globalAlpha = a;
    ctx.font = 'bold 13px ' + FONT;
    const w = ctx.measureText(s.toast.text).width + 24;
    const x = LY.w / 2 - w / 2, y = LY.name === 'portrait' ? 60 : 16;
    ctx.fillStyle = 'rgba(40,30,10,0.9)'; roundRect(ctx, x, y, w, 28, 14); ctx.fill();
    ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, s.toast.text, LY.w / 2, y + 19, 13, C.accent, 'center', true);
    ctx.globalAlpha = 1;
  }

  // ---------- 1フレーム全体 ----------
  function drawFrame(ctx, s, layout) {
    LY = layout;
    C = THEMES[s.records.theme] || THEMES.engawa;
    decor.ripeStyle = s.records.ripeStyle;
    decor.chainFont = s.records.chainFont;
    focusId = s.focus;
    hits.length = 0;
    const time = s.clock;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, LY.w, LY.h);
    drawBloom(ctx, Fx.bloom());

    const st = s.state;
    if (st === 'title') { drawTitle(ctx, s, time); drawFx(ctx); }
    else if (st === 'almanac') { drawAlmanac(ctx, s); drawCornerMute(ctx, s); }
    else if (st === 'themes') { drawThemes(ctx, s, time); drawCornerMute(ctx, s); }
    else if (s.viewGame) {
      const g = s.viewGame;
      const wiltT = st === 'result' && g.endReason === 'overflow' ? s.overT : -1;
      const hideInfo = st === 'result' && s.result && s.overT >= s.result.panelDelay;
      drawPlayScreen(ctx, s, g, time, wiltT, hideInfo);
      if (st === 'playing') drawPlayButtons(ctx, s);
      else if (st === 'paused') { drawPause(ctx, s, g); drawPlayButtons(ctx, s, '▶'); }
      else if (st === 'result') { drawResult(ctx, s, g, time); drawCornerMute(ctx, s); }
      else if (st === 'replay') drawReplayLabel(ctx, s);
      else if (st === 'howto') drawHowTo(ctx, s, time);
    }
    drawToast(ctx, s);
  }

  root.HHRender = {
    LAYOUTS, CELL, FRUIT_STYLES, SHELL_STYLE, WILT_STYLE, CHAIN_TEXT_COLORS, FONTS, MODE_NAMES,
    POP_SWELL_RATIO, WILT_SEC, RESULT_COUNT_SEC, keepsAfterWilt,
    chooseLayout, drawFrame, hitTest, focusOrder,
    cellCenter, boardBottom, boardCenterX, scoreAnchor, titleFruitPos, isDanger,
    setLayout(layout) { LY = layout; },
    themeBg(name) { return (THEMES[name] || THEMES.engawa).bg; },
    boardTop() { return LY.boardY; }
  };
})(window);
