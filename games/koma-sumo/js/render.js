/*
 * render.js — Canvas の描画（design.md 7.2・10章）
 * 状態を「読むだけ」で描く（シミュレーションには書き戻さない）。
 *
 * 画面とワールドの対応:
 *   - ワールドは土俵の中心が原点、y 下向き。縦持ちはそのまま（P1 が下）
 *   - 横長（PC・横持ち）はワールドを 90° 回して P1 を左に。オンラインの参加者はさらに 180° 回して自分を手前に
 *   - 回しても矢印は時計回りのまま（回転は向きを保つ）
 *
 * artist 向け: 色・形は PALETTE と drawXxx 関数にまとめてある。数値はここの定数を触れば変わる。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, Fx = KS.Fx, PHASE = C.PHASE, KIM = C.KIMARITE;

  // ---- 色（ここを変えれば全体の色が変わる）----
  var PALETTE = {
    // 背景（畳）とちゃぶ台
    tatami: '#b7c286', tatamiLine: 'rgba(80,100,40,0.16)', tatamiEdge: '#33402a', tatamiEdgeLine: '#c9b27a',
    table: '#8a5a33', tableDark: '#5a381e', tableRim: '#a8743f', tableGrain: 'rgba(60,35,15,0.16)',
    // 土俵（ブリキのフタ）と俵
    ring: '#f3e6c4', ringShine: 'rgba(255,252,240,0.55)', ringSide: '#b9a77a', ringLine: 'rgba(150,120,70,0.22)',
    ringShrunk: '#c2c48d', ringShrunkLine: 'rgba(90,100,50,0.22)', shikiri: '#ffffff',
    rope: '#c9a46a', ropeLight: 'rgba(255,240,200,0.5)', ropeDark: '#8a6532', ropeWarn: '#e8703a', edgeZone: 'rgba(200,80,40,0.08)',
    // 文字・UI
    ink: '#2b1d12', text: '#2b1d12', textLight: '#fffaf0', paper: '#fff8e8', shadow: 'rgba(30,18,8,0.28)',
    stampRed: '#c8342a', stampGold: '#b07a10', stampGrey: '#5a5148',
    // コマの顔
    eyeWhite: '#ffffff', eyeInk: '#1e1712', cheek: 'rgba(240,100,100,0.38)', sweat: '#7fc8ff', mouth: '#5a1f16', tongue: '#e8706a',
    // 演出
    kiai: 'rgba(230,40,30,', hitWhite: '#ffffff', burst: '#fff6cf', burstEdge: '#ffd25a',
    wobbleOk: '#e0a030', wobbleWarn: '#e06a2a', wobbleBad: '#c8342a', hudPlate: 'rgba(255,248,232,0.9)', hudTrack: '#e5d8bd'
  };
  var FONT_BRUSH = '"Hiragino Mincho ProN","Yu Mincho","YuMincho","HGS明朝E","MS PMincho",serif';
  var FONT_UI = '"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif';
  var TABLE_MARGIN = 62;        // ちゃぶ台の、土俵より外側の幅（u）
  var MAX_DPR = 3;
  var SMOOTH_MS = C.RENDER_SMOOTH_MS;

  // ---- カメラ（2人のコマに合わせて寄せる・ずらす。描画だけでシミュレーションには関係ない）----
  var CAM = {
    PAD: 96,               // コマのまわりに必ず見せる幅（u）。矢印が切れない幅
    EDGE_LOOK: 70,         // 土俵際のコマの外側に見せる幅（u）。俵と場外が見える
    EDGE_NEAR: 120,        // ふちからこの距離（u）より外にいたら「土俵際」とみなす
    MIN_SPAN: 400,         // いちばん寄ったときに見える幅（u）。小さいほど寄る
    MIN_SPAN_SPLIT: 460,   // スマホ1台でふたり（上下に分割）では控えめに寄る
    FIT_MARGIN: 40,        // いちばん引いたときに土俵の外に見せる幅（u）
    PAN_LIMIT_SPLIT: 50,   // 分割画面での上下のずれの上限（u）。自分の側から自分のコマが出ないように
    ZOOM_IN_MS: 420,       // 寄るときの追いかけ（ゆっくり）
    ZOOM_OUT_MS: 110,      // 引くときの追いかけ（速く。コマが画面から出ないように）
    PAN_MS: 180,
    FALL_WATCH_TICKS: 90,  // 場外のコマを画面に入れておく長さ
    FOCUS_BLEND: 0.35      // スロー・決着で注目点へ寄せる割合
  };
  // 画面のふちに空けておく幅（CSS px）。HUD・ボタンに土俵がかぶらないように
  var RESERVE = { top: 70, bottom: 76, topSplit: 64, bottomSplit: 64, side: 8, landscape: 10, demo: 8 };
  // 矢印（このゲームの操作のすべて。遠目にも一瞬で向きが分かる太さと長さ）
  var ARROW = {
    GAP: 12,               // コマのふちから矢印の根元まで（u）
    LEN: 1.8,              // 押せるときの長さ（半径の倍率）
    LEN_COOL: 0.7,         // クールダウン直後の長さ（半径の倍率。たまるにつれて伸びる）
    MIN_LEN_PX: 46,        // 画面での最低の長さ（小さい画面でも読める）
    HEAD: 0.9, HEAD_W: 0.8, MIN_HEAD_PX: 20, MIN_HEAD_W_PX: 17,   // 矢じりの長さ・幅の半分
    SHAFT_W: 0.36, MIN_SHAFT_PX: 9,                                // 軸の太さ
    OUTLINE_PX: 3,         // 押せるときの墨の縁取り
    POP_MS: 260,           // 押せるようになった瞬間の「ポン」
    PULSE_MS: 120          // 押せるときの脈打ち
  };
  var KOMA = {
    THICK: 0.2,            // コマの側面の厚み（半径の倍率）
    SPIN_BASE: 3.2,        // 模様の回転（rad/秒）
    SPIN_PER_SPEED: 0.012, // 速さ 1u/秒 あたりの回転の追加
    TRAIL_MS: 120,         // 残像を残す長さ
    TRAIL_SPEED: 420,      // これより速いと残像
    WOBBLE_PERIOD: 70,     // ぐらつきの首振りの速さ（ms/rad）
    STRETCH: 0.22          // 突進の伸びの強さ
  };
  var HUD = { W: 206, H: 62, NAME_PX: 17, DOT_R: 9, DOT_GAP: 22, BAR_W: 84, BAR_H: 9, POP_MS: 420 };

  var canvas, ctx;
  var L = { W: 1, H: 1, dpr: 1, landscape: false, rot: 0, cx: 0, cy: 0, z: 1, avail: { x: 0, y: 0, w: 1, h: 1 },
    downX: 0, downY: 1, shadowX: 0.5, shadowY: 0.86, upAng: -Math.PI / 2, glossAng: -2.3, split: false, demo: true };
  var smooth = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  var cam = { vx: 0, vy: 0, s: 0 };
  var bgCanvas = null, vignette = null, vignetteA = 0;
  var komaView = [newKomaView(), newKomaView()];   // 描画だけで使うコマごとの記録（回転角・残像・「押せる」になった時刻）
  var lastState = null;
  var shadeCache = {};

  function newKomaView() { return { spin: 0, trail: [], prevCd: 0, readyAt: -1e9, score: 0, scoreAt: -1e9 }; }

  function init(c) {
    canvas = c;
    ctx = canvas.getContext('2d');
  }

  // ---- 画面サイズ（13.6）----
  function resize() {
    var vv = root.visualViewport;
    var W = Math.round(vv ? vv.width : root.innerWidth), H = Math.round(vv ? vv.height : root.innerHeight);
    var dpr = Math.min(MAX_DPR, root.devicePixelRatio || 1);
    L.W = W; L.H = H; L.dpr = dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    L.landscape = W > H;
    bgCanvas = null; vignette = null;   // 大きさが変わったら作り直す
    return L;
  }

  /*
   * モードに合わせて、土俵を見せる範囲（avail）と回転を決める。拡大率はカメラ（updateCamera）が毎フレーム決める
   * opts: { split: 縦持ちふたりで（上下に HUD）, guest: オンライン参加者, hud: HUD を出すか（タイトルのデモは false） }
   */
  function layout(opts) {
    var W = L.W, H = L.H, top, bottom, side = RESERVE.side;
    L.split = !!opts.split && !L.landscape;
    L.demo = !opts.hud;
    if (L.demo) { top = bottom = side = RESERVE.demo; }
    else if (L.landscape) { top = bottom = RESERVE.landscape; }
    else if (L.split) { top = RESERVE.topSplit; bottom = RESERVE.bottomSplit; }
    else { top = RESERVE.top; bottom = RESERVE.bottom; }
    var a = L.avail;
    a.x = side; a.y = top; a.w = Math.max(50, W - side * 2); a.h = Math.max(50, H - top - bottom);
    L.cx = a.x + a.w / 2;
    L.cy = a.y + a.h / 2;
    L.rot = (L.landscape ? Math.PI / 2 : 0) + (opts.guest ? Math.PI : 0);
    // 画面の向き（下・右下・上・左上）をワールドの向きに直しておく（影・厚み・光を、回しても画面に対して同じ向きにする）
    var c = Math.cos(L.rot), s = Math.sin(L.rot);
    L.downX = s; L.downY = c;
    var sx = 0.5, sy = 0.86;
    L.shadowX = sx * c + sy * s; L.shadowY = -sx * s + sy * c;
    L.upAng = Math.atan2(-L.downY, -L.downX);
    var gx = -0.7, gy = -0.7;   // 光は画面の左上から
    L.glossAng = Math.atan2(-gx * s + gy * c, gx * c + gy * s);
    return L;
  }

  // ---- カメラ: 2人のコマ（と土俵際なら俵の外）が必ず入るように、寄せてずらす ----
  function updateCamera(state, dtMs) {
    var c = Math.cos(L.rot), s = Math.sin(L.rot);
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    function add(x, y, pad) {
      var vx = x * c - y * s, vy = x * s + y * c;
      if (vx - pad < b.x0) b.x0 = vx - pad;
      if (vx + pad > b.x1) b.x1 = vx + pad;
      if (vy - pad < b.y0) b.y0 = vy - pad;
      if (vy + pad > b.y1) b.y1 = vy + pad;
    }
    var R0 = C.RING_RADIUS, fitSpan = (R0 + CAM.FIT_MARGIN) * 2;
    // 動きを減らす設定（prefers-reduced-motion）では自動で寄らない（いつも土俵全体）
    var calm = Fx.isReduced();
    var minSpan = (L.demo || calm) ? fitSpan : (L.split ? CAM.MIN_SPAN_SPLIT : CAM.MIN_SPAN);
    if (!state) add(0, 0, R0 + CAM.FIT_MARGIN);
    else {
      var R = state.ringRadius;
      for (var i = 0; i < state.koma.length; i++) {
        var k = state.koma[i], x = k.x + smooth[i].x, y = k.y + smooth[i].y;
        var d = Math.sqrt(x * x + y * y);
        if (k.alive) {
          add(x, y, CAM.PAD);
          if (d > R - CAM.EDGE_NEAR && d > 1) { var e = R + CAM.EDGE_LOOK; add(x / d * e, y / d * e, 12); }
        } else if (state.tick - k.outTick < CAM.FALL_WATCH_TICKS || state.phase === PHASE.DECIDED) {
          var m = d > 1 ? Math.min(d, R0 + TABLE_MARGIN) / d : 1;
          add(x * m, y * m, 64);
        }
      }
      if (b.x0 === Infinity) add(0, 0, minSpan / 2);
    }
    var a = L.avail, minDim = Math.min(a.w, a.h);
    var bw = Math.max(b.x1 - b.x0, minSpan), bh = Math.max(b.y1 - b.y0, minSpan);
    var ts = Math.min(a.w / bw, a.h / bh);
    var maxS = minDim / minSpan, minS = minDim / ((R0 + TABLE_MARGIN + 20) * 2);
    ts = Math.max(minS, Math.min(maxS, ts));
    var tvx = (b.x0 + b.x1) / 2, tvy = (b.y0 + b.y1) / 2;
    // 見える範囲がちゃぶ台の外へ出すぎないよう、中心を寄せる（引いたときは自然に土俵の真ん中へ）
    var lim = R0 + TABLE_MARGIN + 30;
    var limX = Math.max(0, lim - a.w / ts / 2), limY = Math.max(0, lim - a.h / ts / 2);
    if (L.split) limY = Math.min(limY, CAM.PAN_LIMIT_SPLIT);
    tvx = Math.max(-limX, Math.min(limX, tvx)); tvy = Math.max(-limY, Math.min(limY, tvy));
    var fx = Fx.state;
    if (state && !calm && fx.focusW > 0.01) {
      var fvx = fx.focusX * c - fx.focusY * s, fvy = fx.focusX * s + fx.focusY * c;
      tvx += (fvx - tvx) * CAM.FOCUS_BLEND * fx.focusW;
      tvy += (fvy - tvy) * CAM.FOCUS_BLEND * fx.focusW;
    }
    if (!cam.s || !(dtMs < 400)) { cam.s = ts; cam.vx = tvx; cam.vy = tvy; return; }
    var kz = 1 - Math.exp(-dtMs / (ts < cam.s ? CAM.ZOOM_OUT_MS : CAM.ZOOM_IN_MS));
    var kp = 1 - Math.exp(-dtMs / CAM.PAN_MS);
    cam.s += (ts - cam.s) * kz;
    cam.vx += (tvx - cam.vx) * kp; cam.vy += (tvy - cam.vy) * kp;
  }

  // ワールド座標 → 画面（CSS px）
  function worldToScreen(x, y) {
    var c = Math.cos(L.rot), s = Math.sin(L.rot);
    var vx = x * c - y * s, vy = x * s + y * c;
    return { x: L.cx + (vx - cam.vx) * L.z, y: L.cy + (vy - cam.vy) * L.z };
  }

  function addCorrection(i, dx, dy) { smooth[i].x += dx; smooth[i].y += dy; }
  function clearCorrection() { smooth[0].x = smooth[0].y = smooth[1].x = smooth[1].y = 0; resetView(); }

  // =====================================================================
  // 1フレーム
  // =====================================================================
  /*
   * view: {
   *   mode: 'demo'|'cpu'|'versus'|'online'|'gauntlet'|'check', split: bool, guest: bool, local: 自分の番号(-1),
   *   skins: [スキン], names: ['', ''], hud: bool, touch: bool, guide: bool, cpuAim: [-1|phase],
   *   keyHints: bool, dimmed: bool
   * }
   */
  function draw(state, view, dtMs) {
    var fx = Fx.state;
    decaySmooth(dtMs);
    trackKoma(state, dtMs);
    updateCamera(state, dtMs);
    var z = cam.s * (Fx.isReduced() ? 1 : fx.zoom) * (1 + fx.kickNow);
    L.z = z;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    drawBackground();
    // 揺れはワールドの向き（衝突の向き）で来るので、画面の向きに回してから足す
    var c = Math.cos(L.rot), s = Math.sin(L.rot);
    var shx = fx.shakeX * c - fx.shakeY * s, shy = fx.shakeX * s + fx.shakeY * c;
    ctx.save();
    ctx.translate(L.cx + shx, L.cy + shy);
    ctx.scale(z, z);
    ctx.translate(-cam.vx, -cam.vy);
    ctx.rotate(L.rot);
    drawTable();
    if (state) {
      drawRing(state);
      drawParticles(3);
      var order = drawOrder(state), i;
      for (i = 0; i < order.length; i++) drawGhosts(state, order[i], view);
      for (i = 0; i < order.length; i++) drawKoma(state, order[i], view);
      // 矢印はコマより上に描く（相手のコマに隠れないように）
      for (i = 0; i < order.length; i++) drawArrowFor(state, order[i], view);
      drawWaves();
      drawParticles(1); drawParticles(2);
    }
    ctx.restore();
    L.shx = shx; L.shy = shy;
    if (state && fx.bigFlash && fx.now - fx.bigFlash < 160) drawSpeedFocus(fx.now - fx.bigFlash);
    var slowNow = state && (state.slow > 0 || (state.phase === PHASE.DECIDED && state.phaseTick < C.DECIDE_SLOW_TICKS));
    vignetteA += ((slowNow ? 1 : 0) - vignetteA) * (1 - Math.exp(-(dtMs || 16) / 120));
    if (vignetteA > 0.02) drawVignette(vignetteA);
    if (state) drawWords(state, view);   // 擬音は画面座標で（コマと矢印・中央の文字を避けて置く）
    drawConfetti();
    updateButtonFade(state, view);
    if (!state) return;
    if (view.split && view.touch) drawDivider();
    if (view.hud) drawHud(state, view);
    drawCenterTexts(state, view);
  }

  function decaySmooth(dtMs) {
    var k = Math.exp(-(dtMs || 16) / SMOOTH_MS);
    for (var i = 0; i < 2; i++) { smooth[i].x *= k; smooth[i].y *= k; }
  }

  // 描画だけで使う記録を更新する（模様の回転・残像・「押せる」になった瞬間・本数が増えた瞬間）
  function trackKoma(state, dtMs) {
    var now = Fx.state.now, dt = (dtMs || 16) / 1000, i, kv;
    if (state !== lastState) {
      lastState = state;
      for (i = 0; i < 2; i++) {
        kv = komaView[i];
        kv.trail.length = 0; kv.prevCd = 0; kv.readyAt = -1e9; kv.scoreAt = -1e9;
        kv.score = state && state.scores[i] ? state.scores[i] : 0;
      }
    }
    if (!state) return;
    for (i = 0; i < state.koma.length && i < 2; i++) {
      var k = state.koma[i];
      kv = komaView[i];
      var sp = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
      if (state.hitstop <= 0) kv.spin += dt * (KOMA.SPIN_BASE + sp * KOMA.SPIN_PER_SPEED) * (k.alive ? 1 : 2.5);
      if (kv.spin > 1000) kv.spin -= Math.PI * 200;
      // 残像
      while (kv.trail.length && now - kv.trail[0].t > KOMA.TRAIL_MS) kv.trail.shift();
      if (k.alive && sp > KOMA.TRAIL_SPEED && state.hitstop <= 0) {
        if (kv.trail.length >= 8) kv.trail.shift();
        kv.trail.push({ x: k.x + smooth[i].x, y: k.y + smooth[i].y, t: now });
      }
      // 押せるようになった瞬間（クールダウンが 0 になった）
      if (kv.prevCd > 0 && k.cooldown === 0 && k.alive && state.phase === PHASE.ACTIVE) kv.readyAt = now;
      kv.prevCd = k.cooldown;
      // 本数が増えた瞬間（HUD の丸を弾ませる）
      var sc = state.scores[i] || 0;
      if (sc > kv.score) kv.scoreAt = now;
      kv.score = sc;
    }
  }

  // 色を暗く・明るく（スキンの側面などに使う。結果は覚えておく）
  function shade(hex, f) {
    var key = hex + f;
    if (shadeCache[key]) return shadeCache[key];
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (f < 0) { r = Math.round(r * (1 + f)); g = Math.round(g * (1 + f)); b = Math.round(b * (1 + f)); }
    else { r = Math.round(r + (255 - r) * f); g = Math.round(g + (255 - g) * f); b = Math.round(b + (255 - b) * f); }
    shadeCache[key] = 'rgb(' + r + ',' + g + ',' + b + ')';
    return shadeCache[key];
  }
  function mixHex(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    var r = Math.round(((x >> 16) & 255) * (1 - t) + ((y >> 16) & 255) * t);
    var g = Math.round(((x >> 8) & 255) * (1 - t) + ((y >> 8) & 255) * t);
    var bl = Math.round((x & 255) * (1 - t) + (y & 255) * t);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }
  function easeOutBack(t) { var s = 1.70158; t = t - 1; return t * t * ((s + 1) * t + s) + 1; }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }

  // 落ちたコマを下に（場外は奥＝先に描く）
  function drawOrder(state) {
    var out = [];
    for (var i = 0; i < state.koma.length; i++) if (!state.koma[i].alive) out.push(i);
    for (i = 0; i < state.koma.length; i++) if (state.koma[i].alive) out.push(i);
    return out;
  }

  // ---- 背景（畳）。大きさが変わったときだけ作り直して、毎フレームは貼るだけ ----
  function drawBackground() {
    if (!bgCanvas) bgCanvas = buildBackground();
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, L.W, L.H);
    else { ctx.fillStyle = PALETTE.tatami; ctx.fillRect(0, 0, L.W, L.H); }
  }
  function buildBackground() {
    if (!root.document) return null;
    var cv = document.createElement('canvas');
    cv.width = Math.round(L.W * L.dpr); cv.height = Math.round(L.H * L.dpr);
    var g = cv.getContext('2d');
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    var W = L.W, H = L.H;
    g.fillStyle = PALETTE.tatami; g.fillRect(0, 0, W, H);
    // い草の目
    g.strokeStyle = PALETTE.tatamiLine; g.lineWidth = 1;
    g.beginPath();
    var step = 6, x, y;
    if (L.landscape) { for (x = 0; x < W; x += step) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); } }
    else { for (y = 0; y < H; y += step) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); } }
    g.stroke();
    // 畳のへり（濃い布の帯に、金の細い線）
    var edge = 14;
    g.fillStyle = PALETTE.tatamiEdge;
    if (L.landscape) { g.fillRect(0, 0, W, edge * 0.6); g.fillRect(0, H - edge * 0.6, W, edge * 0.6); }
    else { g.fillRect(0, 0, edge * 0.6, H); g.fillRect(W - edge * 0.6, 0, edge * 0.6, H); }
    // 四隅を少し暗く（真ん中の土俵に目が行くように）。作るのは1回だけ
    var rg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(40,30,10,0.28)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    return cv;
  }

  // ---- ちゃぶ台（厚みと落ち影つき）----
  function drawTable() {
    var R = C.RING_RADIUS + TABLE_MARGIN, TAU = Math.PI * 2;
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath(); ctx.arc(L.shadowX * 22, L.shadowY * 22, R + 4, 0, TAU); ctx.fill();
    ctx.fillStyle = PALETTE.tableDark;
    ctx.beginPath(); ctx.arc(L.downX * 12, L.downY * 12, R, 0, TAU); ctx.fill();
    ctx.fillStyle = PALETTE.table;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = PALETTE.tableGrain; ctx.lineWidth = 2;
    for (var i = 1; i < 9; i++) {
      ctx.beginPath(); ctx.ellipse(-30 + i * 3, 10, R * i / 9, R * i / 11, 0.3, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.tableRim; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, R - 3, 0, TAU); ctx.stroke();
    ctx.strokeStyle = PALETTE.tableDark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, R - 7, 0, TAU); ctx.stroke();
  }

  // ---- 土俵（ブリキ缶のフタ＋縄の俵）----
  function drawRing(state) {
    var R = state.ringRadius, R0 = C.RING_RADIUS, TAU = Math.PI * 2;
    // フタの側面（厚み）
    ctx.fillStyle = PALETTE.ringSide;
    ctx.beginPath(); ctx.arc(L.downX * 7, L.downY * 7, R0 + 2, 0, TAU); ctx.fill();
    // 縮んだ分（もう乗れない場所）は畳の色がじわじわ広がる
    ctx.fillStyle = PALETTE.ringShrunk;
    ctx.beginPath(); ctx.arc(0, 0, R0 + 2, 0, TAU); ctx.fill();
    if (R < R0 - 2) {
      ctx.strokeStyle = PALETTE.ringShrunkLine; ctx.lineWidth = 2;
      for (var sr = R + 10; sr < R0; sr += 9) { ctx.beginPath(); ctx.arc(0, 0, sr, 0, TAU); ctx.stroke(); }
    }
    ctx.fillStyle = PALETTE.ring;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    // ブリキの光（左上が少し明るい）
    ctx.fillStyle = PALETTE.ringShine;
    ctx.beginPath(); ctx.arc(Math.cos(L.glossAng) * R * 0.25, Math.sin(L.glossAng) * R * 0.25, R * 0.55, 0, TAU); ctx.fill();
    // 同心円の模様
    ctx.strokeStyle = PALETTE.ringLine; ctx.lineWidth = 2;
    for (var r = 60; r < R - 30; r += 60) { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); }
    // 背水ゾーン（うっすら）
    ctx.fillStyle = PALETTE.edgeZone;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.arc(0, 0, Math.max(0, R - C.EDGE_ZONE), 0, TAU, true); ctx.fill();
    // 仕切り線
    ctx.strokeStyle = PALETTE.shikiri; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-28, 30); ctx.lineTo(28, 30); ctx.moveTo(-28, -30); ctx.lineTo(28, -30); ctx.stroke();
    drawRope(state, R);
  }

  // 俵: 「残った！」でたわみ、ブレーキ中のコマのところは押されてへこむ
  var ropeBulges = [];
  function ropeOffset(a) {
    var off = 0;
    for (var i = 0; i < ropeBulges.length; i++) {
      var d = a - ropeBulges[i].a;
      d = d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      if (d > -0.6 && d < 0.6) off += ropeBulges[i].amp * Math.exp(-(d * d) / 0.03);
    }
    return off;
  }
  function ropeCircle(rad) {
    ctx.beginPath();
    if (!ropeBulges.length) { ctx.arc(0, 0, rad, 0, Math.PI * 2); return; }
    var n = 120;
    for (var i = 0; i <= n; i++) {
      var a = i / n * Math.PI * 2, rr = rad + ropeOffset(a);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  function drawRope(state, R) {
    var w = C.RIM_WIDTH, inner = R - w, mid = R - w / 2, fx = Fx.state, now = fx.now;
    ropeBulges.length = 0;
    if (fx.rope && now - fx.rope.t < Fx.ROPE_SWAY_MS) {
      var t = (now - fx.rope.t) / Fx.ROPE_SWAY_MS;
      ropeBulges.push({ a: fx.rope.ang, amp: 10 * (1 - t) * Math.cos(t * Math.PI * 3) });
    }
    for (var k = 0; k < state.koma.length; k++) {
      var km = state.koma[k];
      if (km.alive && km.brake) ropeBulges.push({ a: Math.atan2(km.y, km.x), amp: 5 });
    }
    // 縮む予告（18〜20秒）: 点滅ではなく、ゆっくり脈打つ色
    var warn = state.phase === PHASE.ACTIVE && state.roundTick >= C.SHRINK_WARN_TICK && state.roundTick < C.SHRINK_START_TICK;
    var pulse = warn ? 0.5 + 0.5 * Math.sin(now / 170) : 0;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = pulse > 0 ? mixHex(PALETTE.rope, PALETTE.ropeWarn, pulse * 0.85) : PALETTE.rope;
    ctx.lineWidth = w;
    ropeCircle(mid); ctx.stroke();
    // 光
    ctx.strokeStyle = PALETTE.ropeLight; ctx.lineWidth = w * 0.25;
    ropeCircle(mid - w * 0.18); ctx.stroke();
    // ねじれの斜線
    ctx.strokeStyle = PALETTE.ropeDark; ctx.lineWidth = 2.4;
    var n = Math.max(24, Math.round(R / 4));
    ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, a2 = a + 0.05, off = ropeBulges.length ? ropeOffset(a) : 0;
      ctx.moveTo(Math.cos(a) * (inner + off), Math.sin(a) * (inner + off));
      ctx.lineTo(Math.cos(a2) * (R + off), Math.sin(a2) * (R + off));
    }
    ctx.stroke();
    ctx.lineWidth = 2;
    ropeCircle(R); ctx.stroke();
    ropeCircle(inner); ctx.stroke();
    if (warn) {   // 縮んだあとの大きさの目安（点線）
      ctx.strokeStyle = 'rgba(200,60,30,' + (0.25 + 0.35 * pulse) + ')'; ctx.lineWidth = 3;
      ctx.setLineDash([10, 10]);
      ctx.beginPath(); ctx.arc(0, 0, R - 40, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ---- コマ ----
  function playerColor(i, view) {
    if (view.local >= 0) return C.PLAYER_COLORS[i === view.local ? 0 : 1];
    return C.PLAYER_COLORS[i];
  }
  // そのプレイヤーから見た画面の回転（スマホ1台のふたりで上下に分けたときは、上の P2 だけ 180° 逆）
  function ownerRot(i) { return L.split && i === 1 ? L.rot + Math.PI : L.rot; }
  function playerMark(i, view) {
    if (view.local >= 0) return i === view.local ? '★' : '';
    return String(i + 1);
  }

  // 落ちていくコマの見た目（場外から何秒か。tick から作るのでスロー中も同じ速さ）
  //   0〜0.16秒: 跳ね上がる（少し大きく・影が離れる） → 0.55秒まで: 回りながら小さくなって落ちる → 畳で「ポテッ」
  function fallPose(state, k) {
    var ft = (state.tick - k.outTick) / 60, land = Fx.LAND_DELAY_MS / 1000, u;
    if (ft < 0.16) { u = easeOut(ft / 0.16); return { scale: 1 + 0.2 * u, lift: 1 + 1.6 * u, alpha: 1, landed: false }; }
    if (ft < land) { u = (ft - 0.16) / (land - 0.16); return { scale: 1.2 - 0.44 * u * u, lift: 2.6 - 2.4 * u * u, alpha: 1, landed: false }; }
    u = Math.min(1, (ft - land) / 0.2);
    return { scale: 0.76 * (1 + 0.1 * Math.sin(u * Math.PI)), lift: 0.15, alpha: 0.85, landed: true };
  }

  // 突進の伸び・衝突のつぶれ（向きと縦横の倍率）。なければ null
  function stretchOf(kf, now) {
    var best = null, t;
    t = (now - kf.dashT) / Fx.DASH_STRETCH_MS;
    if (t >= 0 && t < 1) {
      var a = KOMA.STRETCH * (1 - t) * (1 - t);
      best = { ang: Math.atan2(kf.dashDY, kf.dashDX), sx: 1 + a, sy: 1 - a * 0.55 };
    }
    t = (now - kf.squashT) / Fx.SQUASH_MS;
    if (t >= 0 && t < 1) {
      // つぶれてから少し戻りすぎて落ち着く（ばねの感じ）
      var q = kf.squashAmt * Math.cos(t * Math.PI * 1.5) * (1 - t);
      best = { ang: Math.atan2(kf.squashDY, kf.squashDX), sx: 1 - q, sy: 1 + q * 0.6 };
    }
    return best;
  }

  function drawKoma(state, i, view) {
    var k = state.koma[i], kf = Fx.state.koma[i] || {}, kv = komaView[i], now = Fx.state.now;
    var skin = (view.skins && view.skins[i]) || C.SKINS[2];
    var x = k.x + smooth[i].x, y = k.y + smooth[i].y, r = k.radius;
    var pose = k.alive ? null : fallPose(state, k);
    var scale = pose ? pose.scale : 1, lift = pose ? pose.lift : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = pose ? pose.alpha : 1;
    // 落ち影（高く跳ねるほど離れる）
    var sh = r * 0.22 * lift + 2;
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath(); ctx.ellipse(L.shadowX * sh, L.shadowY * sh, r * scale * 1.04, r * scale, 0, 0, Math.PI * 2); ctx.fill();
    if (k.alive) drawBaseRing(state, k, i, view, r, kv, now);
    drawSpeedLines(k, r);
    ctx.scale(scale, scale);
    var st = stretchOf(kf, now);
    if (st) { ctx.rotate(st.ang); ctx.scale(st.sx, st.sy); ctx.rotate(-st.ang); }
    // ぐらつき: 上面が首を振るように回る（高いほど大きく）
    var wob = k.alive ? Math.min(1, k.wobble / 120) : 0, wx = 0, wy = 0;
    if (wob > 0.05) { var pa = now / KOMA.WOBBLE_PERIOD; wx = Math.cos(pa) * r * 0.14 * wob; wy = Math.sin(pa) * r * 0.14 * wob; }
    var flash = now - (kf.flash || -1e9) < Fx.FLASH_MS;
    var hsGlow = !flash && state.hitstop > 0 && now - (kf.flash || -1e9) < 200;
    drawKomaBody(skin, r, kv.spin + k.typeIndex * 1.3, L.rot, wx, wy, flash, hsGlow);
    if (now - (kf.kiai || -1e9) < Fx.KIAI_RING_MS) drawKiaiRing(r, (now - kf.kiai) / Fx.KIAI_RING_MS);
    // 顔とハチマキは「持ち主から見て上」に向ける（スマホ1台のふたりでは、上の人のコマは上の人の向き）
    var oRot = ownerRot(i);
    if (k.comebackReady && state.phase !== PHASE.DECIDED) drawHachimaki(r, wx, wy, oRot - L.rot + L.upAng);
    ctx.translate(wx, wy);
    var lookPhase = view.cpuAim && view.cpuAim[i] >= 0 ? view.cpuAim[i] : k.arrowPhase;
    var la = lookPhase / 10 * Math.PI / 180;
    drawFace(skin, r, faceMood(state, k, i, kf, now), Math.cos(la), Math.sin(la), oRot, k.alive && k.wobble >= 60);
    ctx.restore();
  }

  // 残像（速く動いているときだけ。古いほど薄く）
  function drawGhosts(state, i, view) {
    var k = state.koma[i], kv = komaView[i], now = Fx.state.now;
    if (!k.alive || kv.trail.length < 2) return;
    var skin = (view.skins && view.skins[i]) || C.SKINS[2];
    ctx.fillStyle = skin.base;
    for (var j = 0; j < kv.trail.length - 1; j++) {
      var p = kv.trail[j], a = 1 - (now - p.t) / KOMA.TRAIL_MS;
      if (a <= 0) continue;
      ctx.globalAlpha = 0.28 * a;
      ctx.beginPath(); ctx.arc(p.x, p.y, k.radius * (0.8 + 0.2 * a), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /*
   * コマ本体（側面の厚み・上面・回る模様・ふちの刻み・光）。原点がコマの中心
   * rot: 画面の回転（厚みと光を、画面に対していつも同じ向きにする）。wx, wy: ぐらつきで上面がずれる量
   * 選択画面の小さな絵（drawKomaIcon）でも同じ関数を使う
   */
  function drawKomaBody(skin, r, spin, rot, wx, wy, flash, hsGlow) {
    var TAU = Math.PI * 2, c = Math.cos(rot), s = Math.sin(rot);
    var dX = s, dY = c;                                  // 画面の下向き
    var gA = Math.atan2(0.7 * s - 0.7 * c, -0.7 * c - 0.7 * s);   // 画面の左上（光）
    // 側面（厚み）
    var th = r * KOMA.THICK;
    ctx.fillStyle = shade(skin.base, -0.38);
    ctx.beginPath(); ctx.arc(dX * th, dY * th, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(30,18,8,0.45)'; ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.stroke();
    ctx.save();
    ctx.translate(wx, wy);
    // 上面
    ctx.fillStyle = skin.base;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.rotate(spin);
    drawPattern(skin, r);
    // ふちの刻み（回っているのが一目で分かる）
    ctx.strokeStyle = 'rgba(30,18,8,0.28)'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round';
    ctx.beginPath();
    for (var n = 0; n < 12; n++) {
      var a = n / 12 * TAU;
      ctx.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); ctx.lineTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
    }
    ctx.stroke();
    ctx.restore();
    // 光（左上の三日月）
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = r * 0.12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, gA - 0.55, gA + 0.55); ctx.stroke();
    // 縁
    ctx.strokeStyle = 'rgba(30,18,8,0.6)'; ctx.lineWidth = Math.max(1.5, r * 0.075);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    if (flash || hsGlow) {
      ctx.fillStyle = flash ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // スキンごとの模様（回る。design.md 8.3 の見た目）
  var DOTS_POS = [[0.55, 0.2], [-0.3, 0.6], [-0.62, -0.18], [0.12, -0.66], [0.38, -0.36], [-0.1, 0.28], [0.66, -0.12]];
  function dots(r, size, n) {
    ctx.beginPath();
    for (var i = 0; i < n && i < DOTS_POS.length; i++) {
      ctx.moveTo(DOTS_POS[i][0] * r + size, DOTS_POS[i][1] * r);
      ctx.arc(DOTS_POS[i][0] * r, DOTS_POS[i][1] * r, size, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  function drawPattern(skin, r) {
    var a = skin.accent, TAU = Math.PI * 2, i, ang;
    ctx.lineCap = 'round';
    switch (skin.id) {
      case 'daifuku':    // 粉をふいた餅
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.14;
        for (i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, r * 0.72, i * 2.094, i * 2.094 + 1.2); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; dots(r, r * 0.06, 7);
        break;
      case 'ishiusu':    // 石臼の溝
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.08;
        ctx.beginPath();
        for (i = 0; i < 8; i++) { ang = i / 8 * TAU; ctx.moveTo(Math.cos(ang) * r * 0.35, Math.sin(ang) * r * 0.35); ctx.lineTo(Math.cos(ang + 0.35) * r * 0.95, Math.sin(ang + 0.35) * r * 0.95); }
        ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, TAU); ctx.stroke();
        break;
      case 'kohaku':     // 紅白のうずまき
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.2;
        ctx.beginPath();
        for (i = 0; i <= 24; i++) { var t = i / 24, rr = r * (0.12 + 0.82 * t); ang = t * TAU * 1.6; if (i) ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr); else ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr); }
        ctx.stroke();
        break;
      case 'mikan':      // 房の筋と緑のへた
        ctx.strokeStyle = 'rgba(255,220,150,0.7)'; ctx.lineWidth = r * 0.05;
        ctx.beginPath();
        for (i = 0; i < 8; i++) { ang = i / 8 * TAU; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); }
        ctx.stroke();
        ctx.fillStyle = a;
        ctx.beginPath(); ctx.ellipse(r * 0.62, 0, r * 0.22, r * 0.12, 0.6, 0, TAU); ctx.fill();
        break;
      case 'tonbo':      // 緑と黄の縞
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.14;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.84, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0.3, TAU - 0.3); ctx.stroke();
        break;
      case 'ramune':
      case 'mizutama':   // 水玉
        ctx.fillStyle = a;
        for (i = 0; i < 6; i++) { ang = i / 6 * TAU; ctx.beginPath(); ctx.arc(Math.cos(ang) * r * 0.66, Math.sin(ang) * r * 0.66, r * 0.14, 0, TAU); ctx.fill(); }
        break;
      case 'kingyo':     // 白いひれ
        ctx.fillStyle = a;
        for (i = 0; i < 3; i++) { ang = i / 3 * TAU; ctx.beginPath(); ctx.ellipse(Math.cos(ang) * r * 0.64, Math.sin(ang) * r * 0.64, r * 0.3, r * 0.13, ang + Math.PI / 2 + 0.5, 0, TAU); ctx.fill(); }
        break;
      case 'kaminari':   // 黒のギザギザ
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.11; ctx.lineJoin = 'miter';
        ctx.beginPath();
        for (i = 0; i <= 14; i++) { ang = i / 14 * TAU; var zr = r * (i % 2 ? 0.86 : 0.6); if (i) ctx.lineTo(Math.cos(ang) * zr, Math.sin(ang) * zr); else ctx.moveTo(Math.cos(ang) * zr, Math.sin(ang) * zr); }
        ctx.stroke();
        break;
      case 'okkochoi':   // 木目と包帯
        ctx.strokeStyle = 'rgba(110,70,30,0.45)'; ctx.lineWidth = r * 0.05;
        for (i = 1; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(r * 0.1, 0, r * 0.28 * i, r * 0.2 * i, 0.3, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = a; ctx.fillRect(-r, r * 0.22, r * 2, r * 0.3);
        ctx.strokeStyle = 'rgba(150,130,110,0.6)'; ctx.lineWidth = r * 0.03;
        ctx.beginPath(); for (i = -3; i <= 3; i++) { ctx.moveTo(i * r * 0.28, r * 0.22); ctx.lineTo(i * r * 0.28 + r * 0.12, r * 0.52); } ctx.stroke();
        break;
      case 'kinkoma':    // 金の輪ときらきら
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.1;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (i = 0; i < 3; i++) { ang = i / 3 * TAU + 0.4; sparkle(Math.cos(ang) * r * 0.67, Math.sin(ang) * r * 0.67, r * 0.16); }
        break;
      case 'koori':      // 氷のひび（六方）
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.08;
        ctx.beginPath();
        for (i = 0; i < 6; i++) {
          ang = i / 6 * TAU; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * r * 0.8, Math.sin(ang) * r * 0.8);
          ctx.moveTo(Math.cos(ang + 0.35) * r * 0.75, Math.sin(ang + 0.35) * r * 0.75); ctx.lineTo(Math.cos(ang) * r * 0.5, Math.sin(ang) * r * 0.5); ctx.lineTo(Math.cos(ang - 0.35) * r * 0.75, Math.sin(ang - 0.35) * r * 0.75);
        }
        ctx.stroke();
        break;
      case 'sekken':     // あわ
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.strokeStyle = 'rgba(190,120,160,0.6)'; ctx.lineWidth = r * 0.04;
        for (i = 0; i < 9; i++) { ang = i * 2.4; ctx.beginPath(); ctx.arc(Math.cos(ang) * r * (0.55 + 0.25 * (i % 2)), Math.sin(ang) * r * (0.55 + 0.25 * (i % 2)), r * (0.11 + 0.05 * (i % 3)), 0, TAU); ctx.fill(); ctx.stroke(); }
        break;
      case 'tako':       // 吸盤
        for (i = 0; i < 8; i++) {
          ang = i / 8 * TAU;
          ctx.fillStyle = a; ctx.beginPath(); ctx.arc(Math.cos(ang) * r * 0.74, Math.sin(ang) * r * 0.74, r * 0.16, 0, TAU); ctx.fill();
          ctx.fillStyle = skin.base; ctx.beginPath(); ctx.arc(Math.cos(ang) * r * 0.74, Math.sin(ang) * r * 0.74, r * 0.07, 0, TAU); ctx.fill();
        }
        break;
      case 'takenoko':   // 皮の重なり
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.09;
        for (i = 0; i < 5; i++) { ang = i / 5 * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(ang - 0.6) * r, Math.sin(ang - 0.6) * r); ctx.quadraticCurveTo(Math.cos(ang - 0.2) * r * 0.75, Math.sin(ang - 0.2) * r * 0.75, Math.cos(ang) * r * 0.35, Math.sin(ang) * r * 0.35); ctx.quadraticCurveTo(Math.cos(ang + 0.2) * r * 0.75, Math.sin(ang + 0.2) * r * 0.75, Math.cos(ang + 0.6) * r, Math.sin(ang + 0.6) * r); ctx.stroke(); }
        break;
      case 'purin':      // とろりカラメル
        ctx.fillStyle = a;
        ctx.beginPath();
        for (i = 0; i <= 40; i++) { ang = i / 40 * TAU; var pr = r * (0.6 + 0.12 * Math.sin(ang * 5)); ctx.lineTo(Math.cos(ang) * pr, Math.sin(ang) * pr); }
        ctx.fill();
        ctx.fillStyle = skin.base; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
        break;
      case 'kaeru':      // 明るいおなかと点々
        ctx.fillStyle = a; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3f8a35';
        for (i = 0; i < 6; i++) { ang = i / 6 * TAU + 0.3; ctx.beginPath(); ctx.ellipse(Math.cos(ang) * r * 0.78, Math.sin(ang) * r * 0.78, r * 0.14, r * 0.1, ang, 0, TAU); ctx.fill(); }
        break;
      case 'shishi':     // 毛なみと牙
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.07;
        ctx.beginPath();
        for (i = 0; i < 18; i++) { ang = i / 18 * TAU; ctx.moveTo(Math.cos(ang) * r * 0.95, Math.sin(ang) * r * 0.95); ctx.lineTo(Math.cos(ang + 0.22) * r * 0.62, Math.sin(ang + 0.22) * r * 0.62); }
        ctx.stroke();
        ctx.fillStyle = '#fff6e0';
        for (i = 0; i < 2; i++) { ang = i * Math.PI; ctx.beginPath(); ctx.moveTo(Math.cos(ang - 0.2) * r * 0.55, Math.sin(ang - 0.2) * r * 0.55); ctx.lineTo(Math.cos(ang) * r * 0.95, Math.sin(ang) * r * 0.95); ctx.lineTo(Math.cos(ang + 0.2) * r * 0.55, Math.sin(ang + 0.2) * r * 0.55); ctx.fill(); }
        break;
      case 'hanabi':     // 夜空に咲く花火
        for (i = 0; i < 12; i++) {
          ang = i / 12 * TAU;
          ctx.strokeStyle = ctx.fillStyle = i % 3 === 0 ? a : (i % 3 === 1 ? '#ffd85c' : '#7fd6ff'); ctx.lineWidth = r * 0.07;
          ctx.beginPath(); ctx.moveTo(Math.cos(ang) * r * 0.42, Math.sin(ang) * r * 0.42); ctx.lineTo(Math.cos(ang) * r * 0.74, Math.sin(ang) * r * 0.74); ctx.stroke();
          ctx.beginPath(); ctx.arc(Math.cos(ang) * r * 0.84, Math.sin(ang) * r * 0.84, r * 0.06, 0, TAU); ctx.fill();
        }
        break;
      case 'kazagu':     // 4枚羽根
        for (i = 0; i < 4; i++) {
          ang = i / 4 * TAU;
          ctx.fillStyle = i % 2 ? '#3f8fd0' : a;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(ang) * r * 0.9, Math.sin(ang) * r * 0.9, Math.cos(ang + 0.9) * r * 0.95, Math.sin(ang + 0.9) * r * 0.95); ctx.closePath(); ctx.fill();
        }
        break;
      case 'taifu':      // 三つ巴のうず
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.16;
        for (i = 0; i < 3; i++) { ctx.beginPath(); for (var q = 0; q <= 10; q++) { ang = i / 3 * TAU + q * 0.19; var qr = r * (0.22 + q * 0.07); ctx.lineTo(Math.cos(ang) * qr, Math.sin(ang) * qr); } ctx.stroke(); }
        break;
      case 'yokozuna':   // 黒漆に白い綱
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.18;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.76, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(60,50,40,0.6)'; ctx.lineWidth = r * 0.04;
        ctx.beginPath();
        for (i = 0; i < 16; i++) { ang = i / 16 * TAU; ctx.moveTo(Math.cos(ang) * r * 0.67, Math.sin(ang) * r * 0.67); ctx.lineTo(Math.cos(ang + 0.15) * r * 0.85, Math.sin(ang + 0.15) * r * 0.85); }
        ctx.stroke();
        break;
      default:
        ctx.strokeStyle = a; ctx.lineWidth = r * 0.22;
        for (i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, r * 0.72, i * 2.094, i * 2.094 + 1.0); ctx.stroke(); }
    }
  }
  function sparkle(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.25, y - s * 0.25); ctx.lineTo(x + s, y); ctx.lineTo(x + s * 0.25, y + s * 0.25);
    ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.25, y + s * 0.25); ctx.lineTo(x - s, y); ctx.lineTo(x - s * 0.25, y - s * 0.25);
    ctx.closePath(); ctx.fill();
  }

  // 台座の輪（プレイヤーの色）とクールダウンのゲージ。押せるときはふわっと光る
  function drawBaseRing(state, k, i, view, r, kv, now) {
    var col = playerColor(i, view), px = 1 / (L.z || 1);
    var w = Math.max(5, 4 * px), rr = r + 7;
    var frac = k.cooldown > 0 ? 1 - k.cooldown / k.dashCooldown : 1;
    var ready = k.cooldown === 0 && state.phase === PHASE.ACTIVE;
    ctx.lineCap = 'round';
    if (ready) {
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = col; ctx.lineWidth = w * 2.6;
      ctx.beginPath(); ctx.arc(0, 0, rr + w * 0.4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = col; ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    var ua = L.upAng + ownerRot(i) - L.rot;   // ゲージは持ち主から見て上（12時）から回る
    ctx.beginPath(); ctx.arc(0, 0, rr, ua, ua + Math.PI * 2 * frac); ctx.stroke();
    // 押せるようになった瞬間の「ポン」と広がる輪
    var pt = (now - kv.readyAt) / ARROW.POP_MS;
    if (pt >= 0 && pt < 1) {
      ctx.globalAlpha = 1 - pt;
      ctx.lineWidth = w * (1 - pt) + 1;
      ctx.beginPath(); ctx.arc(0, 0, rr + r * 0.9 * easeOut(pt), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawSpeedLines(k, r) {
    var sp = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
    if (sp < 450 || !k.alive) return;
    var ux = -k.vx / sp, uy = -k.vy / sp, px = -uy, py = ux;
    var wob = k.knockActive ? Math.min(1, k.wobble / 120) : 0;
    var len = Math.min(70 + 50 * wob, sp / 16);
    ctx.strokeStyle = k.knockActive ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3 + 2 * wob; ctx.lineCap = 'round';
    ctx.beginPath();
    for (var j = -1; j <= 1; j++) {
      var ox = px * r * 0.62 * j, oy = py * r * 0.62 * j, l = len * (j === 0 ? 1 : 0.7);
      ctx.moveTo(ux * r * 1.15 + ox, uy * r * 1.15 + oy);
      ctx.lineTo(ux * (r * 1.15 + l) + ox, uy * (r * 1.15 + l) + oy);
    }
    ctx.stroke();
  }

  function drawKiaiRing(r, t) {
    ctx.strokeStyle = PALETTE.kiai + (1 - t) + ')';
    ctx.lineWidth = 5 * (1 - t) + 1;
    ctx.beginPath(); ctx.arc(0, 0, r * (1.2 + t * 0.9), 0, Math.PI * 2); ctx.stroke();
  }

  // 気合いのハチマキ（画面の上側に巻く）
  function drawHachimaki(r, wx, wy, upAng) {
    var a0 = upAng - Math.PI * 0.42, a1 = upAng + Math.PI * 0.42;
    ctx.save(); ctx.translate(wx, wy);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = r * 0.24; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.84, a0, a1); ctx.stroke();
    ctx.strokeStyle = '#d33'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.84, a0, a1); ctx.stroke();
    // 結び目のたれ
    var kx = Math.cos(a1) * r * 0.9, ky = Math.sin(a1) * r * 0.9;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = r * 0.14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + Math.cos(a1 + 0.9) * r * 0.45, ky + Math.sin(a1 + 0.9) * r * 0.45); ctx.stroke();
    ctx.restore();
  }

  function faceMood(state, k, i, kf, now) {
    if (!k.alive) return 'out';
    if (state.phase === PHASE.DECIDED && state.roundWinner === i) return 'win';
    if (now - (kf.hitFace || -1e9) < Fx.HIT_FACE_MS) return 'hit';
    if (k.wobble >= 100) return 'dizzy';
    var sp = k.vx * k.vx + k.vy * k.vy;
    if (sp > 400 * 400 && state.tick - k.lastDashTick < 25) return 'dash';
    return 'normal';
  }

  // 顔のくせ（design.md 8.3: 眠そうな目・太いまゆ・つり目・ビー玉の目・困り眉）
  var FACE_STYLE = {
    daifuku: { lids: 0.42 }, ishiusu: { brow: 'thick' }, tonbo: { brow: 'angry' }, ramune: { marble: true },
    okkochoi: { brow: 'worried' }, yokozuna: { brow: 'thick' }, kaminari: { brow: 'angry' },
    shishi: { brow: 'angry' }, takenoko: { brow: 'thick' }, purin: { lids: 0.3 }, sekken: { marble: true }, tako: { brow: 'worried' }, hanabi: { brow: 'thick' }
  };

  /*
   * 顔。画面の上が「上」になるように描く（rot: 画面の回転）。lx, ly: 見る向き（ワールド）
   * mood: normal / dash / hit / dizzy / out / win
   */
  function drawFace(skin, r, mood, lx, ly, rot, sweat) {
    ctx.save();
    ctx.rotate(-rot);
    // 見る向きを画面の向きに
    var c = Math.cos(rot), s = Math.sin(rot);
    var sx = lx * c - ly * s, sy = lx * s + ly * c;
    var style = FACE_STYLE[skin.id] || {};
    var er = r * 0.3, ex = r * 0.36, ey = -r * 0.1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // ほっぺ
    if (mood === 'normal' || mood === 'win' || mood === 'dash') {
      ctx.fillStyle = PALETTE.cheek;
      ctx.beginPath(); ctx.ellipse(-r * 0.58, r * 0.26, r * 0.15, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(r * 0.58, r * 0.26, r * 0.15, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (var side = -1; side <= 1; side += 2) drawEye(side * ex, ey, er, sx, sy, mood, side, style, skin);
    drawMouth(r, mood, sweat);
    if (sweat && mood !== 'hit' && mood !== 'out') drawSweat(r);
    ctx.restore();
  }

  function drawEye(cx, cy, er, lx, ly, mood, side, style, skin) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = PALETTE.eyeInk; ctx.fillStyle = PALETTE.eyeInk;
    if (mood === 'out' || mood === 'hit' || mood === 'win') {
      ctx.lineWidth = er * 0.42;
      ctx.beginPath();
      if (mood === 'out') {        // ×
        ctx.moveTo(-er * 0.6, -er * 0.6); ctx.lineTo(er * 0.6, er * 0.6); ctx.moveTo(er * 0.6, -er * 0.6); ctx.lineTo(-er * 0.6, er * 0.6);
      } else if (mood === 'hit') { // > <
        var d = side < 0 ? 1 : -1;
        ctx.moveTo(-er * 0.6 * d, -er * 0.6); ctx.lineTo(er * 0.5 * d, 0); ctx.lineTo(-er * 0.6 * d, er * 0.6);
      } else {                     // ^ ^
        ctx.moveTo(-er * 0.7, er * 0.3); ctx.lineTo(0, -er * 0.45); ctx.lineTo(er * 0.7, er * 0.3);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    var squash = mood === 'dash' ? 0.5 : 1;
    ctx.save(); ctx.scale(1, squash);
    ctx.fillStyle = PALETTE.eyeWhite; ctx.lineWidth = Math.max(1.2, er * 0.14);
    ctx.beginPath(); ctx.arc(0, 0, er, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (mood === 'dizzy') {
      ctx.lineWidth = Math.max(1.2, er * 0.14);
      ctx.beginPath();
      var spinA = Fx.state.now / 120;
      for (var a = 0; a < 12; a += 0.4) { var rr = er * 0.075 * a; ctx.lineTo(Math.cos(a + spinA) * rr, Math.sin(a + spinA) * rr); }
      ctx.stroke();
    } else {
      var pr = er * 0.52, px = lx * er * 0.42, py = ly * er * 0.42 * squash;
      ctx.fillStyle = style.marble ? '#2a7fb0' : PALETTE.eyeInk;
      ctx.beginPath(); ctx.arc(px, py, pr * (style.marble ? 1.1 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(px - pr * 0.35, py - pr * 0.4, pr * (style.marble ? 0.42 : 0.3), 0, Math.PI * 2); ctx.fill();
      // 眠そうなまぶた
      if (style.lids && mood === 'normal') {
        ctx.fillStyle = skin.base;
        ctx.beginPath(); ctx.arc(0, 0, er + 1, Math.PI, Math.PI * 2); ctx.lineTo(er + 1, -er + er * 2 * style.lids); ctx.lineTo(-er - 1, -er + er * 2 * style.lids); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = PALETTE.eyeInk; ctx.lineWidth = Math.max(1.2, er * 0.16);
        ctx.beginPath(); ctx.moveTo(-er, -er + er * 2 * style.lids); ctx.lineTo(er, -er + er * 2 * style.lids); ctx.stroke();
      }
    }
    // まゆ
    if (style.brow) {
      ctx.strokeStyle = PALETTE.eyeInk;
      ctx.lineWidth = style.brow === 'thick' ? er * 0.42 : er * 0.26;
      var inner = -side, by = -er * 1.35;
      var tilt = style.brow === 'angry' ? 0.35 : (style.brow === 'worried' ? -0.35 : 0);
      ctx.beginPath();
      ctx.moveTo(inner * er * 0.9, by + tilt * er); ctx.lineTo(-inner * er * 0.9, by - tilt * er);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMouth(r, mood, worried) {
    var y = r * 0.36, w = r * 0.18;
    ctx.strokeStyle = PALETTE.mouth; ctx.fillStyle = PALETTE.mouth; ctx.lineWidth = Math.max(1.2, r * 0.07);
    ctx.beginPath();
    if (mood === 'win') {
      ctx.moveTo(-w * 1.4, y - r * 0.04); ctx.quadraticCurveTo(0, y + r * 0.34, w * 1.4, y - r * 0.04); ctx.closePath(); ctx.fill();
      ctx.fillStyle = PALETTE.tongue; ctx.beginPath(); ctx.ellipse(0, y + r * 0.1, w * 0.6, r * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    } else if (mood === 'hit') {
      ctx.ellipse(0, y + r * 0.04, w * 0.7, r * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    } else if (mood === 'dash') {
      ctx.moveTo(-w, y + r * 0.04); ctx.lineTo(0, y - r * 0.02); ctx.lineTo(w, y + r * 0.04); ctx.stroke();
    } else if (mood === 'out' || mood === 'dizzy' || worried) {
      ctx.moveTo(-w * 1.2, y); ctx.quadraticCurveTo(-w * 0.6, y - r * 0.08, 0, y); ctx.quadraticCurveTo(w * 0.6, y + r * 0.08, w * 1.2, y); ctx.stroke();
    } else {
      ctx.moveTo(-w, y - r * 0.02); ctx.quadraticCurveTo(0, y + r * 0.14, w, y - r * 0.02); ctx.stroke();
    }
  }

  function drawSweat(r) {
    var x = r * 0.72, y = -r * 0.55, s = r * 0.16;
    ctx.fillStyle = PALETTE.sweat; ctx.strokeStyle = 'rgba(30,60,90,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y - s * 1.6); ctx.quadraticCurveTo(x + s, y, x, y + s); ctx.quadraticCurveTo(x - s, y, x, y - s * 1.6); ctx.fill(); ctx.stroke();
  }

  function drawArrowFor(state, i, view) {
    var k = state.koma[i];
    if (!k.alive && state.tick - k.outTick >= 20) return;
    drawArrow(state, k, i, Fx.state.koma[i] || {}, komaView[i], view, k.x + smooth[i].x, k.y + smooth[i].y);
  }

  /*
   * 矢印: 太い軸＋大きな矢じり＋墨の縁取り。遠目にも一瞬で向きが分かることを最優先にする
   *   押せるとき     … 長い・濃い・縁取りあり・小さく脈打つ。押せるようになった瞬間に「ポン」と弾む
   *   クールダウン中 … 短く（たまるにつれて伸びる）・半透明・縁取りなし
   *   はっけよい中   … 長いが少し薄い（回っているのを見せる。押しても無効）
   */
  function drawArrow(state, k, i, kf, kv, view, x, y) {
    var now = Fx.state.now, px = 1 / (L.z || 1);
    var a = k.arrowPhase / 10 * Math.PI / 180;
    var ready = k.cooldown === 0 && k.alive && state.phase === PHASE.ACTIVE;
    var waiting = state.phase === PHASE.READY;
    var dT = now - (kf.denied || -1e9), denied = dT < Fx.DENIED_MS;
    var pressed = now - (kf.press || -1e9) < Fx.PRESS_FLASH_MS;
    if (denied) a += Math.sin(now / 12) * 0.1 * (1 - dT / Fx.DENIED_MS);
    var r = k.radius, col = playerColor(i, view);
    var frac = k.cooldown > 0 ? 1 - k.cooldown / k.dashCooldown : 1;
    var strong = ready || waiting;
    var full = Math.max(r * ARROW.LEN, ARROW.MIN_LEN_PX * px);
    var len = strong ? full : full * (ARROW.LEN_COOL / ARROW.LEN + (1 - ARROW.LEN_COOL / ARROW.LEN) * frac);
    var pt = (now - kv.readyAt) / ARROW.POP_MS;
    var pop = pt >= 0 && pt < 1 ? 1 + 0.4 * (1 - pt) * (1 - pt) : 1;
    var pulse = ready ? 1 + 0.06 * Math.sin(now / ARROW.PULSE_MS) : 1;
    var sz = pop * pulse * (pressed ? 1.18 : 1);
    var headL = Math.max(r * ARROW.HEAD, ARROW.MIN_HEAD_PX * px) * sz;
    var headW = Math.max(r * ARROW.HEAD_W, ARROW.MIN_HEAD_W_PX * px) * sz * (strong ? 1 : 0.8);
    var shaftW = Math.max(r * ARROW.SHAFT_W, ARROW.MIN_SHAFT_PX * px) * (strong ? 1 : 0.65);
    var base = r + ARROW.GAP;
    var tip = base + len * sz, neck = Math.max(base, tip - headL);
    ctx.save();
    ctx.translate(x, y);
    // 回る向きの名残（後ろに薄い弧）
    ctx.globalAlpha = ready ? 0.32 : 0.14;
    ctx.strokeStyle = col; ctx.lineWidth = shaftW * 0.7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, base + (tip - base) * 0.4, a - 0.8, a - 0.18); ctx.stroke();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(base, -shaftW / 2); ctx.lineTo(neck, -shaftW / 2); ctx.lineTo(neck, -headW);
    ctx.lineTo(tip, 0);
    ctx.lineTo(neck, headW); ctx.lineTo(neck, shaftW / 2); ctx.lineTo(base, shaftW / 2); ctx.closePath();
    ctx.lineJoin = 'round';
    if (strong) {
      ctx.globalAlpha = waiting ? 0.85 : 1;
      ctx.lineWidth = ARROW.OUTLINE_PX * 2 * px; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
      ctx.fillStyle = pressed ? '#ffffff' : col; ctx.fill();
      // 上側の光
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(1.5 * px, shaftW * 0.16);
      ctx.beginPath(); ctx.moveTo(base + 2 * px, -shaftW * 0.22); ctx.lineTo(neck, -shaftW * 0.22); ctx.lineTo(tip - headL * 0.45, -headW * 0.3); ctx.stroke();
    } else {
      ctx.globalAlpha = pressed ? 0.9 : 0.45;
      ctx.fillStyle = pressed ? '#ffffff' : col; ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.5 * px; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
    }
    ctx.restore();
    // 刻印（1・2・★）: 台座の輪の左下に小さな札
    var mark = playerMark(i, view);
    if (mark && k.alive) {
      var oRot = ownerRot(i), ba = L.upAng + (oRot - L.rot) + Math.PI * 0.75, br = r + 7;
      ctx.save();
      ctx.translate(x + Math.cos(ba) * br, y + Math.sin(ba) * br);
      ctx.rotate(-oRot);
      ctx.scale(px, px);
      ctx.fillStyle = col; ctx.strokeStyle = PALETTE.paper; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 13px ' + FONT_UI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(mark, 0, 1);
      ctx.restore();
    }
  }

  function drawParticles(kind) {
    var ps = Fx.particles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (!p.alive || p.kind !== kind) continue;
      var t = p.life / p.max;
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.fillStyle = p.color;
      if (kind === 1) {
        // 線の火花: 速さの向きに伸ばす
        var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1, ux = p.vx / sp, uy = p.vy / sp, l = p.size * (2 + Math.min(4, sp / 120));
        ctx.strokeStyle = p.color; ctx.lineWidth = p.size * 0.8; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x - ux * l, p.y - uy * l); ctx.lineTo(p.x + ux * l * 0.4, p.y + uy * l * 0.4); ctx.stroke();
      } else if (kind === 2) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); star(p.size * 1.7); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function star(r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) { var rr = i % 2 ? r * 0.4 : r; var a = i * Math.PI / 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }

  // 衝撃の輪・衝突点の光の星・踏み切りの輪
  function drawWaves() {
    var ws = Fx.waves, now = Fx.state.now;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], t = (now - w.t) / w.max;
      if (t < 0 || t >= 1) continue;
      if (w.kind === 'burst') {
        var sz = (w.big ? 62 : 44) * (0.5 + 0.8 * easeOut(Math.min(1, t * 2.5))) * (1 - t * 0.4);
        ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.rot);
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = PALETTE.burstEdge; spikeStar(sz, 10, 0.38);
        ctx.fillStyle = PALETTE.burst; spikeStar(sz * 0.62, 10, 0.42);
        ctx.restore();
      } else if (w.kind === 'puff') {
        ctx.globalAlpha = 0.6 * (1 - t);
        ctx.strokeStyle = PALETTE.paper; ctx.lineWidth = 4 * (1 - t) + 1;
        ctx.beginPath(); ctx.arc(w.x, w.y, 8 + t * 34, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (w.big ? 9 : 5) * (1 - t) + 1;
        ctx.beginPath(); ctx.arc(w.x, w.y, 12 + easeOut(t) * (w.big ? 110 : 64), 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  function spikeStar(r, n, inner) {
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) { var rr = i % 2 ? r * inner : r * (i % 4 === 0 ? 1 : 0.78), a = i * Math.PI / n; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }

  /*
   * 擬音（ゴン！ ドーン！ ガキン！ ポテッ）。画面座標で、画面に対してまっすぐ描く。
   * 衝突の直後は次の狙いを決める大事な瞬間なので、コマの顔と矢印には絶対にかぶせない:
   *   - 衝突の擬音は、衝突の向きと直角の側へ「2つのコマ＋矢印が届く範囲」の外まで逃がす（左右どちらか、画面に収まる方）
   *   - 「ポテッ」は落ちたコマの外側（土俵の外向き）に置く
   *   - 中央の文字（判子・実況）の枠にかかるときは、上下にずらす。判子が出ている間は小さく薄く
   *   - スマホ1台のふたりでは、画面の上半分に出た擬音は 180° 回す（上の人が読める向き）
   */
  var WORD_STYLE = {
    hit: { px: 24, fill: '#fff4c8', stroke: 'rgba(43,29,18,0.6)' },
    big: { px: 32, fill: '#ffd25a', stroke: 'rgba(143,29,18,0.62)' },
    tie: { px: 26, fill: '#dfe8ff', stroke: 'rgba(31,53,112,0.6)' },
    soft: { px: 20, fill: PALETTE.paper, stroke: 'rgba(74,90,42,0.6)' }
  };
  var WORD_LAYOUT = {
    STROKE_PX: 5,          // 縁取りの太さ（半透明）
    ARROW_MARGIN: 1.15,    // 矢印の届く長さに足す余裕（ポンと弾む分）
    CLEAR_PX: 6,           // コマ・矢印の外側に空ける隙間（画面 px）
    EDGE_PX: 8,            // 画面のふちから離す幅
    RISE_PX: 10,           // 出てから浮き上がる量
    LAND_OUT: 1.5,         // 「ポテッ」をコマの外側へずらす量（半径の倍率）
    STAMP_SCALE: 0.75,     // 判子が出ている間の「ポテッ」の大きさ
    STAMP_ALPHA: 0.7
  };
  function toScreen(x, y) {
    var c = Math.cos(L.rot), s = Math.sin(L.rot);
    var vx = x * c - y * s, vy = x * s + y * c;
    return { x: L.cx + (L.shx || 0) + (vx - cam.vx) * L.z, y: L.cy + (L.shy || 0) + (vy - cam.vy) * L.z };
  }
  // コマ（＋押せるときの矢印）が届く半径（画面 px）
  function komaReachPx(k) {
    var z = L.z || 1, r = k.radius * z;
    return r + ARROW.GAP * z + Math.max(k.radius * ARROW.LEN * z, ARROW.MIN_LEN_PX) * WORD_LAYOUT.ARROW_MARGIN + WORD_LAYOUT.CLEAR_PX;
  }
  // 判子（決まり手）が占める枠（画面 px）。判子が出ていない・出る前でなければ空
  // （実況の文字は短い間だけなので避けない。衝突の擬音はコマと矢印を避けるのが最優先）
  function centerTextRects(view) {
    var fx = Fx.state, now = fx.now, out = [];
    var stampOn = (fx.stamp && now - fx.stamp.t < fx.stamp.dur) || !!fx.pendingStamp;
    if (!stampOn) return out;
    var spots = centerSpots(view);
    for (var i = 0; i < spots.length; i++) {
      var sp = spots[i], big = Math.max(28, Math.min(66, sp.size * 0.115));
      var up = big * 0.95, down = big * 2.2;   // 判子は下に実況と勝ち名乗りが続く
      var flip = Math.abs(sp.rot) > 1;
      out.push({ x0: 0, x1: L.W, y0: sp.y - (flip ? down : up), y1: sp.y + (flip ? up : down) });
    }
    return out;
  }
  // 衝突の擬音の置き場所（ワールド座標）を、出た最初のフレームで1回だけ決める
  function placeWord(w, state, hw, hh) {
    var z = L.z || 1, c = Math.cos(L.rot), s = Math.sin(L.rot);
    var P = toScreen(w.x, w.y);
    var nl = Math.sqrt(w.nx * w.nx + w.ny * w.ny);
    if (!(nl > 0)) {   // 「ポテッ」: 落ちたコマの外向き（土俵の中心から離れる向き）
      var d = Math.sqrt(w.x * w.x + w.y * w.y) || 1, rr = 0;
      for (var q = 0; q < state.koma.length; q++) rr = Math.max(rr, state.koma[q].radius);
      w.ax = w.x + w.x / d * rr * WORD_LAYOUT.LAND_OUT; w.ay = w.y + w.y / d * rr * WORD_LAYOUT.LAND_OUT;
      return;
    }
    // 衝突の向きと直角の向き（画面）
    var wx = -w.ny / nl, wy = w.nx / nl;
    var sx = wx * c - wy * s, sy = wx * s + wy * c;
    var best = null;
    // 候補: 衝突と直角の左右（第一候補）、画面の上・下（狭い画面で左右に入らないとき）
    var cands = [[sx, sy, 0], [-sx, -sy, 0], [0, -1, 24], [0, 1, 40]];
    for (var ci = 0; ci < cands.length; ci++) {
      var dx = cands[ci][0], dy = cands[ci][1];
      var ext = hw * Math.abs(dx) + hh * Math.abs(dy);   // 文字の、その向きへの張り出し
      var dist = 0;
      for (var i = 0; i < state.koma.length; i++) {
        var k = state.koma[i];
        if (!k.alive) continue;
        var K = toScreen(k.x + smooth[i].x, k.y + smooth[i].y);
        var need = komaReachPx(k) + ext;
        // P + dir*t がコマの中心から need 以上離れる最小の t
        var ox = P.x - K.x, oy = P.y - K.y, b = ox * dx + oy * dy, cc = ox * ox + oy * oy - need * need;
        var disc = b * b - cc;
        if (disc > 0) dist = Math.max(dist, -b + Math.sqrt(disc));
      }
      var X = P.x + dx * dist, Y = P.y + dy * dist;
      // 画面からはみ出す分・分割の境目をまたぐ分は減点。少しだけ上を好む
      var e = WORD_LAYOUT.EDGE_PX, over = 0;
      over += Math.max(0, hw + e - X) + Math.max(0, X + hw + e - L.W);
      over += Math.max(0, hh + e - Y) + Math.max(0, Y + hh + e - L.H);
      if (L.split && (Y < L.H / 2) !== (P.y < L.H / 2)) over += 60;
      var score = over * 4 + dist + Y * 0.05 + cands[ci][2];
      if (!best || score < best.score) best = { score: score, X: X, Y: Y };
    }
    // 画面 → ワールドに戻して覚える（カメラが動いても場所がずれないように）
    var vx = (best.X - L.cx - (L.shx || 0)) / z + cam.vx, vy = (best.Y - L.cy - (L.shy || 0)) / z + cam.vy;
    w.ax = vx * c + vy * s; w.ay = -vx * s + vy * c;
  }
  function drawWords(state, view) {
    var ws = Fx.words, fx = Fx.state, now = fx.now;
    if (!ws.length) return;
    var rects = centerTextRects(view);
    var stampOn = (fx.stamp && now - fx.stamp.t < fx.stamp.dur) || !!fx.pendingStamp;
    var e = WORD_LAYOUT.EDGE_PX;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], t = (now - w.t) / w.dur, st = WORD_STYLE[w.style] || WORD_STYLE.hit;
      if (t < 0 || t >= 1) continue;
      var soft = w.style === 'soft', small = soft && stampOn;
      var fs = st.px * (small ? WORD_LAYOUT.STAMP_SCALE : 1);
      ctx.font = '900 ' + Math.round(fs) + 'px ' + FONT_BRUSH;
      var hw = ctx.measureText(w.text).width / 2 + 4, hh = fs * 0.6;
      if (w.ax === undefined) placeWord(w, state, hw, hh);
      var S = toScreen(w.ax, w.ay), X = S.x, Y = S.y;
      // 画面のふちに収める
      X = Math.max(hw + e, Math.min(L.W - hw - e, X));
      Y = Math.max(hh + e, Math.min(L.H - hh - e, Y));
      // 中央の文字の枠にかかるなら、近いほうの上下へ逃がす
      for (var r = 0; r < rects.length; r++) {
        var R = rects[r];
        if (Y + hh > R.y0 && Y - hh < R.y1) {
          var upY = R.y0 - hh - 4, dnY = R.y1 + hh + 4;
          var okUp = upY > hh + e, okDn = dnY < L.H - hh - e;
          if (okUp && (!okDn || Y - upY < dnY - Y)) Y = upY; else if (okDn) Y = dnY;
        }
      }
      var flip = L.split && Y < L.H / 2;   // 上の人の側では逆さ（上の人が読める向き）
      var sc = t < 0.15 ? 0.5 + 0.6 * easeOutBack(t / 0.15) : 1.1 - 0.1 * (t - 0.15);
      ctx.save();
      ctx.translate(X, Y);
      if (flip) ctx.rotate(Math.PI);
      ctx.translate(0, -WORD_LAYOUT.RISE_PX * t);
      ctx.rotate(w.tilt);
      ctx.scale(sc, sc);
      ctx.globalAlpha = (t > 0.65 ? (1 - t) / 0.35 : 1) * (small ? WORD_LAYOUT.STAMP_ALPHA : 1);
      ctx.lineWidth = WORD_LAYOUT.STROKE_PX; ctx.strokeStyle = st.stroke; ctx.strokeText(w.text, 0, 0);
      ctx.fillStyle = st.fill; ctx.fillText(w.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // スマホ1台のふたり: 境目の小さなボタンの近くにコマが来たら、ボタンをさらに薄くする（DOM は変わったときだけ触る）
  var BUTTON_NEAR_PX = 70;
  var hudBtnEl = null;
  function updateButtonFade(state, view) {
    if (!root.document) return;
    if (!hudBtnEl) hudBtnEl = root.document.getElementById('hudButtons');
    if (!hudBtnEl) return;
    var near = false;
    if (state && view && view.split && view.touch) {
      for (var i = 0; i < state.koma.length && !near; i++) {
        var k = state.koma[i];
        var S = toScreen(k.x + smooth[i].x, k.y + smooth[i].y), rp = k.radius * (L.z || 1);
        if (L.landscape) {   // 横持ち: ボタンは上の真ん中に縦に2つ
          if (Math.abs(S.x - L.W / 2) < BUTTON_NEAR_PX * 0.6 + rp && S.y < BUTTON_NEAR_PX * 1.4 + rp) near = true;
        } else if (Math.abs(S.y - L.H / 2) < BUTTON_NEAR_PX + rp && (S.x < BUTTON_NEAR_PX + rp || S.x > L.W - BUTTON_NEAR_PX - rp)) near = true;
      }
    }
    // 横持ちでは判子が上の真ん中（ボタンと同じ所）に出るので、判子の間も薄くする（engineer）
    if (!near && view && view.split && view.touch && L.landscape) {
      var fx = Fx.state;
      if (fx.pendingStamp || (fx.stamp && fx.now - fx.stamp.t < fx.stamp.dur)) near = true;
    }
    if (hudBtnEl.classList.contains('near') !== near) hudBtnEl.classList.toggle('near', near);
  }

  // 紙吹雪（画面座標）。ひらひら裏返るように縦につぶす
  function drawConfetti() {
    var ps = Fx.particles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (!p.alive || p.kind !== 4) continue;
      ctx.globalAlpha = Math.min(1, p.life / 400);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.rot * 1.7));
      ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 大きな一撃の集中線（明滅は1回だけ）
  function drawSpeedFocus(ms) {
    var a = 0.5 * (1 - ms / 160);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,' + a + ')';
    ctx.lineWidth = 3;
    var cx = L.cx, cy = L.cy, R = Math.max(L.W, L.H);
    ctx.beginPath();
    for (var i = 0; i < 40; i++) {
      var ang = i / 40 * Math.PI * 2 + (i % 3) * 0.03;
      ctx.moveTo(cx + Math.cos(ang) * R * 0.38, cy + Math.sin(ang) * R * 0.38);
      ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    }
    ctx.stroke();
    ctx.restore();
  }

  // スロー中に周囲を暗くする。グラデーションは画面の大きさが変わったときだけ作る
  function drawVignette(a) {
    if (!vignette) {
      vignette = ctx.createRadialGradient(L.W / 2, L.H / 2, Math.min(L.W, L.H) * 0.32, L.W / 2, L.H / 2, Math.max(L.W, L.H) * 0.7);
      vignette.addColorStop(0, 'rgba(20,10,0,0)'); vignette.addColorStop(1, 'rgba(20,10,0,0.45)');
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, L.W, L.H);
    ctx.globalAlpha = 1;
  }

  // ---- スマホ1台でふたり: 境目（紅白の水引）と無効帯。画面のふちに各自の色の帯 ----
  function drawDivider() {
    var band = Math.min(L.W, L.H) * C.TOUCH_DEAD_BAND, W = L.W, H = L.H;
    ctx.save();
    if (L.landscape) { ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI / 2); ctx.translate(-H / 2, -W / 2); }
    var len = L.landscape ? H : W, mid = (L.landscape ? W : H) / 2, full = L.landscape ? W : H;
    ctx.fillStyle = 'rgba(43,29,18,0.12)';
    ctx.fillRect(0, mid - band, len, band * 2);
    // 水引（紅白のねじり）
    ctx.lineWidth = 4; ctx.lineCap = 'butt';
    ctx.setLineDash([9, 9]);
    ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(len, mid); ctx.stroke();
    ctx.lineDashOffset = 9;
    ctx.strokeStyle = PALETTE.stampRed; ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(len, mid); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    // 各自の側のふちに色の帯（上 = P2、下 = P1。横長では左 = P1）
    ctx.fillStyle = C.PLAYER_COLORS[1];
    ctx.fillRect(0, 0, len, 5);
    ctx.fillStyle = C.PLAYER_COLORS[0];
    ctx.fillRect(0, full - 5, len, 5);
    ctx.restore();
  }

  // =====================================================================
  // HUD（本数・ぐらつき・名前・キーの案内）
  // =====================================================================
  function drawHud(state, view) {
    var n = state.koma.length;
    for (var i = 0; i < n; i++) {
      var box = hudBox(i, view);
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.rotate(box.rot);
      drawHudPanel(state, i, view, box);
      ctx.restore();
    }
  }

  // HUD の置き場所（画面の向き・モードで変わる）。x, y はパネルの角
  function hudBox(i, view) {
    var pad = 10, W = L.W, H = L.H;
    var me = view.local >= 0 ? (i === view.local) : (i === 0);
    if (L.landscape) {
      return { x: me ? pad : W - pad, y: H - pad, rot: 0, align: me ? 'left' : 'right', valign: 'bottom' };
    }
    if (view.split) {
      return me ? { x: pad, y: H - pad, rot: 0, align: 'left', valign: 'bottom' }
                : { x: W - pad, y: pad, rot: Math.PI, align: 'left', valign: 'bottom' };
    }
    // 縦持ち（ひとりで・オンライン）: 自分は左下、相手は左上（右上はポーズ・ミュートのボタン）
    return me ? { x: pad, y: H - pad, rot: 0, align: 'left', valign: 'bottom' }
              : { x: pad, y: pad, rot: 0, align: 'left', valign: 'top' };
  }

  // 木札のパネル: 1段目に名前と本数の丸、2段目にぐらつきのゲージ
  function drawHudPanel(state, i, view, box) {
    var k = state.koma[i], col = playerColor(i, view), now = Fx.state.now, kv = komaView[i];
    var w = Math.min(HUD.W, L.W / (L.landscape ? 2.4 : 1) - 24), h = HUD.H;
    var left = box.align === 'left' ? 0 : -w, top = box.valign === 'bottom' ? -h : 0;
    // 札
    ctx.fillStyle = PALETTE.hudPlate; ctx.strokeStyle = col; ctx.lineWidth = 2.5;
    roundRect(left, top, w, h, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    roundRect(left + 4, top + 6, 6, h - 12, 3); ctx.fill();
    // 本数の丸（右寄せ。増えた瞬間に弾む）
    var n = state.roundsToWin, dotR = n > 3 ? HUD.DOT_R - 2 : HUD.DOT_R, gap = n > 3 ? HUD.DOT_GAP - 5 : HUD.DOT_GAP;
    var dotsW = (n - 1) * gap + dotR * 2;
    var dx0 = left + w - 12 - dotsW + dotR, dy = top + 20;
    for (var d = 0; d < n; d++) {
      var won = d < state.scores[i];
      var pop = (won && d === state.scores[i] - 1) ? popScale(now - kv.scoreAt) : 1;
      ctx.beginPath(); ctx.arc(dx0 + d * gap, dy, dotR * pop, 0, Math.PI * 2);
      ctx.fillStyle = won ? col : '#ffffff'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
      if (won) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(dx0 + d * gap - dotR * 0.3, dy - dotR * 0.3, dotR * 0.28 * pop, 0, Math.PI * 2); ctx.fill(); }
    }
    // 名前（入りきらなければ小さく）
    var name = (view.names && view.names[i]) || ('P' + (i + 1));
    var maxW = w - 26 - dotsW - 8, fs = HUD.NAME_PX;
    ctx.font = 'bold ' + fs + 'px ' + FONT_UI;
    var nw = ctx.measureText(name).width;
    if (nw > maxW) { fs = Math.max(11, Math.floor(fs * maxW / nw)); ctx.font = 'bold ' + fs + 'px ' + FONT_UI; }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText(name, left + 18, dy + 1);
    // ぐらつき（ゲージと数字。数字は小さめ。見なくても遊べる）
    var wob = Math.round(k.wobble), gy = top + h - 18;
    ctx.font = 'bold 12px ' + FONT_UI; ctx.fillStyle = PALETTE.text;
    ctx.fillText('ぐらつき', left + 18, gy);
    var bx = left + 74, bw = Math.max(30, w - 74 - 52), bh = HUD.BAR_H;
    ctx.fillStyle = PALETTE.hudTrack; roundRect(bx, gy - bh / 2, bw, bh, bh / 2); ctx.fill();
    var f = Math.min(1, k.wobble / 150);
    if (f > 0.01) {
      ctx.fillStyle = wob >= 100 ? PALETTE.wobbleBad : (wob >= 60 ? PALETTE.wobbleWarn : PALETTE.wobbleOk);
      roundRect(bx, gy - bh / 2, Math.max(bh, bw * f), bh, bh / 2); ctx.fill();
    }
    ctx.font = 'bold 14px ' + FONT_UI;
    ctx.fillStyle = wob >= 60 ? PALETTE.wobbleBad : PALETTE.text;
    ctx.fillText(wob + '%', bx + bw + 6, gy + 1);
    // キーの案内（札の外）
    var outY = box.valign === 'bottom' ? top - 20 : top + h + 20;
    if (view.keyHints && view.keyLabels) {
      ctx.font = 'bold 15px ' + FONT_UI;
      keyCap(view.keyLabels[i], box.align === 'left' ? left + 2 : left + w - 2, outY, box.align === 'left' ? 1 : -1);
      outY += box.valign === 'bottom' ? -34 : 34;
    }
    if (view.guide) {
      var text = view.guideText ? view.guideText[i] : '押すと矢印の方へ突進！';
      if (text) {
        // 画面の真ん中に来るように（札の座標から見た画面中央）
        ctx.font = 'bold 18px ' + FONT_UI; ctx.textAlign = 'center';
        var tw = ctx.measureText(text).width + 28;
        // 横長は2人分が並ぶので各自の札の上に、縦長は画面の真ん中に（札の座標から見た画面中央）
        var cxLocal = L.landscape ? (box.align === 'left' ? left + tw / 2 : left + w - tw / 2) : (L.W / 2 - box.x) * Math.cos(box.rot);
        var gpulse = 1 + 0.04 * Math.sin(now / 160);
        ctx.save();
        ctx.translate(cxLocal, outY);
        ctx.scale(gpulse, gpulse);
        ctx.fillStyle = 'rgba(43,29,18,0.82)'; roundRect(-tw / 2, -17, tw, 34, 17); ctx.fill();
        ctx.fillStyle = '#fffaf0'; ctx.fillText(text, 0, 1);
        ctx.restore();
      }
    }
  }
  function popScale(ms) {
    if (ms < 0 || ms > HUD.POP_MS) return 1;
    var t = ms / HUD.POP_MS;
    return 1 + 0.7 * Math.sin(t * Math.PI) * (1 - t);
  }

  // キーの絵（キーボードの1つのキー）
  function keyCap(label, x, y, dir) {
    var w = Math.max(34, ctx.measureText(label).width + 18), h = 30;
    var left = dir > 0 ? x : x - w;
    ctx.fillStyle = '#c9b48f'; roundRect(left, y - h / 2 + 3, w, h, 7); ctx.fill();
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2;
    roundRect(left, y - h / 2, w, h - 2, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink; ctx.textAlign = 'center';
    ctx.fillText(label, left + w / 2, y);
    ctx.textAlign = 'left';
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  // 縁取りつきの文字（塗りの色は呼び出し側で ctx.fillStyle に入れておく）
  function outlined(text, x, y, stroke, thick) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = thick ? 5 : 3.5;
    ctx.strokeStyle = stroke || 'rgba(255,250,240,0.95)';
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }

  // =====================================================================
  // 中央の大きな文字（はっけよい・実況・決まり手の判子）
  // =====================================================================
  function drawCenterTexts(state, view) {
    var spots = centerSpots(view);
    for (var s = 0; s < spots.length; s++) {
      ctx.save();
      ctx.translate(spots[s].x, spots[s].y);
      ctx.rotate(spots[s].rot);
      drawCenterText(state, spots[s].size, view);
      ctx.restore();
    }
  }

  var STAMP_BELOW_RATIO = 2.3;
  // 縦持ちふたりでは、正位置（P1 向き）を下、逆さ（P2 向き）を上に。それ以外は遊ぶ場所の上のほう
  function centerSpots(view) {
    var big = Math.min(L.W, L.H);
    if (view.split && !L.landscape) {
      // 判子の下に出る実況の一言・勝ち名乗り（判子の大きさの約 2.3 倍下まで）が、手前の木札パネルにかからない位置まで（engineer）
      var bigPx = Math.max(28, Math.min(66, big * 0.115));
      var off = Math.min(L.H * 0.3, L.H / 2 - 120, L.H / 2 - HUD.H - 18 - bigPx * STAMP_BELOW_RATIO);
      return [{ x: L.W / 2, y: L.H / 2 + off, rot: 0, size: big }, { x: L.W / 2, y: L.H / 2 - off, rot: Math.PI, size: big }];
    }
    return [{ x: L.cx, y: L.avail.y + L.avail.h * (L.landscape ? 0.2 : 0.22), rot: 0, size: big }];
  }

  var CALLOUT_MAX_W = 0.72;   // 実況の帯の最大幅（画面幅の割合）
  // 実況の文字の色（それ以外は墨）
  var CALLOUT_COLOR = { 'のこった！': PALETTE.stampRed, '大一番！': PALETTE.stampRed, 'ふっとんだー！': PALETTE.stampRed, 'あぶなーい！': '#b5541a', '大詰め！': PALETTE.stampRed };

  function drawCenterText(state, size, view) {
    var fx = Fx.state, now = fx.now;
    var big = Math.max(28, Math.min(66, size * 0.115));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (fx.stamp && now - fx.stamp.t < fx.stamp.dur) {
      drawStamp(fx.stamp, now - fx.stamp.t, big, view);
      return;
    }
    var text = null, alpha = 1, scale = 1, color = PALETTE.ink;
    if (fx.callout && now - fx.callout.t < fx.callout.dur) {
      var t = (now - fx.callout.t) / fx.callout.dur;
      text = fx.callout.text;
      alpha = t > 0.8 ? (1 - t) / 0.2 : 1;
      scale = t < 0.16 ? 0.4 + 0.6 * easeOutBack(t / 0.16) : 1;
      color = CALLOUT_COLOR[text] || PALETTE.ink;
    } else if (state.phase === PHASE.READY) {
      text = 'はっけよい…'; alpha = 0.95; scale = 1 + 0.03 * Math.sin(now / 200);
    }
    if (!text) return;
    var fs = Math.round(big * 0.82);
    ctx.font = '900 ' + fs + 'px ' + FONT_BRUSH;
    var tw = ctx.measureText(text).width;
    // 長い文（「土俵が せまくなるぞ！」など）は、帯ごと画面幅の CALLOUT_MAX_W 以内に縮める
    var maxW = L.W * CALLOUT_MAX_W;
    if (tw + fs * 1.1 > maxW) {
      fs = Math.max(14, Math.floor(fs * maxW / (tw + fs * 1.1)));
      ctx.font = '900 ' + fs + 'px ' + FONT_BRUSH;
      tw = ctx.measureText(text).width;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.scale(scale, scale);
    // 筆でさっと引いた帯（どんな背景の上でも読めるように）
    brushBand(tw + fs * 1.1, fs * 1.25, 'rgba(255,248,232,0.82)');
    ctx.lineWidth = 7; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#fffaf0'; ctx.strokeText(text, 0, 2);
    ctx.fillStyle = color; ctx.fillText(text, 0, 2);
    ctx.restore();
  }
  // 両端が斜めにかすれた帯
  function brushBand(w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + h * 0.3, -h / 2); ctx.lineTo(w / 2, -h / 2 + h * 0.08);
    ctx.lineTo(w / 2 - h * 0.3, h / 2); ctx.lineTo(-w / 2, h / 2 - h * 0.08);
    ctx.closePath(); ctx.fill();
  }

  // 決まり手ごとの判子の色と飾り（3.12 の 8種類＋時間いっぱい）
  var KIM_STYLE = {};
  KIM_STYLE[KIM.DOUTAI] = { ink: PALETTE.stampGrey, deco: 'double' };
  KIM_STYLE[KIM.ISAMIASHI] = { ink: PALETTE.stampRed, deco: 'sweat' };
  KIM_STYLE[KIM.FUMIHAZUSHI] = { ink: PALETTE.stampRed, deco: 'crack' };
  KIM_STYLE[KIM.UCCHARI] = { ink: PALETTE.stampGold, deco: 'swirl' };
  KIM_STYLE[KIM.DENSHAMICHI] = { ink: PALETTE.stampRed, deco: 'rails' };
  KIM_STYLE[KIM.HAJIKIDASHI] = { ink: PALETTE.stampRed, deco: 'burst' };
  KIM_STYLE[KIM.YORIKIRI] = { ink: PALETTE.stampRed, deco: 'press' };
  KIM_STYLE[KIM.OSHIDASHI] = { ink: PALETTE.stampRed, deco: 'none' };
  KIM_STYLE[KIM.DRAW] = { ink: PALETTE.stampGrey, deco: 'double' };

  // 決まり手の判子（大きく上から「ドン」と押されて、少し傾いて残る）
  function drawStamp(st, ms, big, view) {
    var t = ms / st.dur, style = KIM_STYLE[st.kimarite] || KIM_STYLE[KIM.OSHIDASHI];
    var pop = ms < 110 ? 2.1 - 1.18 * (ms / 110) * (ms / 110) : (ms < 200 ? 0.92 + 0.08 * (ms - 110) / 90 : 1);
    var fade = t > 0.85 ? (1 - t) / 0.15 : 1;
    var fs = Math.round(big * 1.05);
    ctx.font = '900 ' + fs + 'px ' + FONT_BRUSH;
    var w = ctx.measureText(st.name).width + fs * 0.7, h = fs * 1.4;
    ctx.save();
    ctx.globalAlpha = fade * (ms < 110 ? 0.6 + 0.4 * ms / 110 : 1);
    ctx.rotate(st.tilt);
    ctx.scale(pop, pop);
    // 紙と朱肉の枠（二重）
    ctx.fillStyle = 'rgba(255,250,240,0.94)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = style.ink; ctx.lineWidth = 6;
    ctx.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24);
    stampDeco(style, w, h);
    ctx.fillStyle = style.ink;
    ctx.fillText(st.name, 0, 3);
    // 墨のはね（押した直後に飛ぶ）
    if (ms > 90 && st.dots) {
      for (var i = 0; i < st.dots.length; i++) {
        var d = st.dots[i];
        ctx.beginPath(); ctx.arc(d.x * w, d.y * h * 1.6, d.r * w, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    // 実況の一言と、勝ち名乗り
    ctx.globalAlpha = fade;
    var y = h / 2 + big * 0.42;
    if (st.line) {
      var lfs = Math.round(big * 0.38);
      ctx.font = 'bold ' + lfs + 'px ' + FONT_UI;
      var lw = ctx.measureText(st.line).width, lmax = L.W * 0.9;
      if (lw > lmax) ctx.font = 'bold ' + Math.max(12, Math.floor(lfs * lmax / lw)) + 'px ' + FONT_UI;
      ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fffaf0'; ctx.strokeText(st.line, 0, y);
      ctx.fillStyle = PALETTE.text; ctx.fillText(st.line, 0, y);
      y += big * 0.52;
    }
    var who = st.winner >= 0 && view && view.names ? view.names[st.winner] : '';
    if (who && ms > 250) {
      var wt = Math.min(1, (ms - 250) / 180);
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(0.6 + 0.4 * easeOutBack(wt), 0.6 + 0.4 * easeOutBack(wt));
      ctx.font = '900 ' + Math.round(big * 0.5) + 'px ' + FONT_BRUSH;
      var name = who + (st.final ? ' の優勝！' : ' の勝ち！');
      ctx.lineWidth = 6; ctx.strokeStyle = '#fffaf0'; ctx.strokeText(name, 0, 0);
      ctx.fillStyle = playerColor(st.winner, view); ctx.fillText(name, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 判子の飾り（決まり手の雰囲気をひと目で）
  function stampDeco(style, w, h) {
    var i;
    ctx.strokeStyle = style.ink; ctx.fillStyle = style.ink; ctx.lineCap = 'round';
    switch (style.deco) {
      case 'sweat':   // 勇み足: 焦りの汗
        for (i = 0; i < 2; i++) {
          var sx = w / 2 - 4 + i * 10, sy = -h / 2 - 6 + i * 14, s = 7;
          ctx.beginPath(); ctx.moveTo(sx, sy - s * 1.6); ctx.quadraticCurveTo(sx + s, sy, sx, sy + s); ctx.quadraticCurveTo(sx - s, sy, sx, sy - s * 1.6); ctx.fill();
        }
        break;
      case 'crack':   // ふみ外し: 足元のひび
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-w * 0.3, h / 2); ctx.lineTo(-w * 0.24, h / 2 - 12); ctx.lineTo(-w * 0.3, h / 2 - 20); ctx.lineTo(-w * 0.22, h / 2 - 30); ctx.stroke();
        break;
      case 'swirl':   // うっちゃり: 逆転の矢印
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(w / 2 + 2, -h / 2 + 2, 16, Math.PI * 0.6, Math.PI * 1.9); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w / 2 + 18, -h / 2 + 0); ctx.lineTo(w / 2 + 20, -h / 2 + 12); ctx.lineTo(w / 2 + 9, -h / 2 + 6); ctx.fill();
        break;
      case 'rails':   // 電車道: 一直線の線路
        ctx.lineWidth = 3;
        for (i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-w / 2 - 34 + i * 4, -8 + i * 8); ctx.lineTo(-w / 2 - 8, -8 + i * 8); ctx.stroke(); }
        break;
      case 'burst':   // はじき出し: 放射の線
        ctx.lineWidth = 3;
        for (i = 0; i < 6; i++) {
          var a = -Math.PI * 0.9 + i * 0.36, r0 = Math.max(w, h) * 0.56, r1 = r0 + 16;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.7); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.7); ctx.stroke();
        }
        break;
      case 'press':   // 寄り切り: じわじわの矢じるし
        ctx.lineWidth = 3;
        for (i = 0; i < 2; i++) { var px = w / 2 + 8 + i * 9; ctx.beginPath(); ctx.moveTo(px, -10); ctx.lineTo(px + 8, 0); ctx.lineTo(px, 10); ctx.stroke(); }
        break;
      case 'double':  // 同体・取り直し: 2つの丸
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(-w / 2 - 14, 0, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w / 2 + 14, 0, 9, 0, Math.PI * 2); ctx.stroke();
        break;
    }
  }

  // ---- 小さなコマの絵（選択画面などの HTML canvas 用）----
  // 試合と同じ描き方を、別の canvas（選択画面・リザルトの小さな絵）に描く
  function drawKomaIcon(c2d, skin, size, t, colorRing) {
    var r = size * 0.34;
    var main = ctx;
    ctx = c2d;
    try {
      c2d.save();
      c2d.clearRect(0, 0, size, size);
      c2d.translate(size / 2, size / 2 - r * 0.08);
      c2d.fillStyle = 'rgba(30,18,8,0.22)';
      c2d.beginPath(); c2d.ellipse(r * 0.12, r * 0.3, r * 1.04, r, 0, 0, Math.PI * 2); c2d.fill();
      if (colorRing) { c2d.strokeStyle = colorRing; c2d.lineWidth = Math.max(3, r * 0.14); c2d.beginPath(); c2d.arc(0, 0, r * 1.2, 0, Math.PI * 2); c2d.stroke(); }
      drawKomaBody(skin, r, t, 0, 0, 0, false, false);
      drawFace(skin, r, 'normal', 0.2, 0.55, 0, false);
      c2d.restore();
    } finally {
      ctx = main;
    }
  }

  // 試合を始めるときに、描画だけの記録を消す（カメラは今の位置からなめらかに寄せる）
  function resetView() {
    komaView = [newKomaView(), newKomaView()];
    lastState = null;
  }

  KS.Render = {
    init: init, resize: resize, layout: layout, draw: draw, worldToScreen: worldToScreen,
    addCorrection: addCorrection, clearCorrection: clearCorrection, drawKomaIcon: drawKomaIcon, resetView: resetView,
    L: L, PALETTE: PALETTE
  };
})(typeof window !== 'undefined' ? window : globalThis);
