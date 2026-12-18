/*
 * render.js — シーン Canvas の描画の土台と、①張り込み・③接触の人の列
 * 論理幅 C.LOGICAL_WIDTH に合わせて拡大縮小し、devicePixelRatio にも対応する。
 * ④見破りは render-disguise.js、⑤聞き込みは render-interview.js が NN.Render.scenes に足す。
 * 文字や札などは DOM（scene-*.js）。ここは「絵」だけ。artist は render*.js と people.js を触ればよい。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, People = NN.People;

  NN.FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
  NN.FONT_MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", serif';

  // ---- 色のパレット（style.css の :root と同じ系統。Canvas 側はここだけを見る） ----
  // 夜の任務＝紺 / 写真＝セピアと白い縁 / 判子＝朱 / 灯り＝提灯の橙
  var PAL = NN.PAL = {
    night: '#141a2e', nightDeep: '#0b0f1e', roof: '#0d111f',
    cream: '#f4ead2', photoEdge: '#f6f1e4', photoBg: '#c9b48f', sepia: '#7a5a3a', sepiaDeep: '#4a3420',
    lamp: '#ff3b2f', lantern: '#ffb85a', lanternDark: '#c2542a',
    ink: '#1b1b22', label: '#ffe9a8', ok: '#a8ffb8', okGlow: '#8affa0', hint: '#ffd84a',
    shu: '#d0392b', shuSoft: 'rgba(255,250,235,0.88)', ng: '#ff5a4a', gold: '#e8b93a',
    mark: 'rgba(255,240,200,0.62)', markStrong: '#ffd34a', wood: '#6a4a2a'
  };

  // ---- 演出の調整値 ----
  var FX = {
    MAX_PARTICLES: 90,          // 紙吹雪の上限（60fps を守る）
    GRAVITY: 520,               // 紙吹雪の落ち方（論理px/秒²）
    HOP_SEC: 0.34,              // 当たった人が跳ねる時間
    HOP_PX: 16,                 // 跳ねる高さ（縮尺1のとき）
    LAND_SEC: 0.14,             // 着地のつぶれ
    WRONG_SHAKE_SEC: 0.4,       // 人違いの人が横に揺れる時間
    STAMP_IN_SEC: 0.14,         // 「済」の判子が落ちてくる時間
    SUCCESS_PAPER: ['#f4ead2', '#fff6dc', '#d0392b', '#e8b93a'],   // 成功の紙吹雪（写真の紙・朱肉・金）
    WRONG_TINT: 'rgba(255,60,40,0.16)'
  };

  // 共有の状態（ほかの render-*.js からも使う）
  var core = {
    canvas: null, ctx: null,
    view: { cssW: 1, cssH: 1, dpr: 1, scale: 1, W: C.LOGICAL_WIDTH, H: 300 },
    layout: { n: 0, xs: [], footY: 0, s: 1, spacing: 1, maxScale: 1 }   // 直近の人の並び（タップ判定用）
  };
  var scenes = {};   // 状態名 → function (G, t)

  // 背景の店並び（2階建ての低い店。形は固定）。x・w は論理px（合計 480）。front: 店先の形
  //   noren＝のれん / shutter＝閉めたシャッター / glass＝ガラス戸（写真館）。main の看板だけ大きく
  // 人物が主役なので、壁は暗く彩度の低い色にする
  var SHOPS = [
    { x: 0, w: 84, name: 'やおや', front: 'shutter', wall: '#33282a' },
    { x: 84, w: 84, name: '松の湯', front: 'noren', wall: '#2b2a33', cloth: '#2c3856' },
    { x: 168, w: 144, name: 'まるいち写真館', front: 'glass', wall: '#3a2b22', main: true },
    { x: 312, w: 84, name: 'ともしび', front: 'noren', wall: '#2e2829', cloth: '#532c2a' },
    { x: 396, w: 84, name: 'とうふ', front: 'shutter', wall: '#292c31' }
  ];
  // 店の各部の高さ（地面からの論理px。画面が低いときは全体を縮める）
  var SHOP = { H: 206, EAVE: 192, WIN_TOP: 186, WIN_BOTTOM: 166, SIGN_TOP: 158, AWNING_TOP: 124, AWNING_BOTTOM: 110, ROOM: 0.68 };
  var LANTERN_GAP = 80;          // アーケードのちょうちんの間隔

  function init(cv) { core.canvas = cv; core.ctx = cv.getContext('2d'); resize(); }

  function resize() {
    var canvas = core.canvas, view = core.view;
    if (!canvas) return;
    var r = canvas.getBoundingClientRect();
    view.cssW = Math.max(1, r.width); view.cssH = Math.max(1, r.height);
    view.dpr = Math.min(root.devicePixelRatio || 1, 3);
    canvas.width = Math.round(view.cssW * view.dpr);
    canvas.height = Math.round(view.cssH * view.dpr);
    view.scale = view.cssW / C.LOGICAL_WIDTH;
    view.W = C.LOGICAL_WIDTH;
    view.H = view.cssH / view.scale;
  }

  // ---- 人の並び ----
  // top〜bottom の帯に n 人を横一列。maxScale は背丈の最大倍率（④で頭が帯からはみ出さないように）
  function computeLayout(n, top, bottom, maxScale) {
    var view = core.view, layout = core.layout;
    top = top || 0; bottom = bottom === undefined ? view.H : bottom; maxScale = maxScale || 1;
    var margin = 16;
    var spacing = (view.W - margin * 2) / n;
    var bandH = bottom - top;
    var s = Math.min(spacing / (54 * maxScale), (bandH * 0.72) / (People.HEIGHT * maxScale), 1.5);
    layout.n = n; layout.spacing = spacing; layout.s = s; layout.maxScale = maxScale;
    layout.footY = bottom - Math.max(22, bandH * 0.12);
    layout.xs.length = 0;
    for (var i = 0; i < n; i++) layout.xs.push(margin + spacing * (i + 0.5));
  }

  // CSS 座標 → 人の番号（いなければ -1）
  function personIndexAt(cssX, cssY) {
    var layout = core.layout, view = core.view;
    if (!layout.n) return -1;
    var x = cssX / view.scale, y = cssY / view.scale;
    if (y < layout.footY - People.HEIGHT * layout.s * layout.maxScale * 1.25 || y > layout.footY + 30) return -1;
    var i = Math.floor((x - (layout.xs[0] - layout.spacing / 2)) / layout.spacing);
    return i >= 0 && i < layout.n ? i : -1;
  }
  function toLogical(cssX, cssY) { return { x: cssX / core.view.scale, y: cssY / core.view.scale }; }

  // ---- 背景 ----
  // 夜のアーケード商店街。形は変わらないので、場所・大きさが変わったときだけ裏の Canvas に描いて使い回す
  // （毎フレームのグラデーション生成を避ける）
  var bgCache = { key: '', canvas: null };
  function drawBackground(place, groundTop) {
    var ctx = core.ctx, view = core.view;
    if (groundTop === undefined) groundTop = core.layout.footY - 6;
    var px = view.dpr * view.scale;
    var key = place.name + '|' + Math.round(view.W) + 'x' + Math.round(view.H) + '|' + Math.round(groundTop) + '|' + px.toFixed(3);
    if (bgCache.key !== key || !bgCache.canvas) {
      if (!bgCache.canvas) bgCache.canvas = document.createElement('canvas');
      paintBackground(bgCache.canvas, place, groundTop, px);
      bgCache.key = key;
    }
    ctx.drawImage(bgCache.canvas, 0, 0, view.W, view.H);
  }

  // アーケードの屋根: 奥へ続くアーチの骨組みと、ガラス屋根の桟
  function paintArcadeRoof(c, W, bottom) {
    var cx = W / 2;
    c.save();
    c.beginPath(); c.rect(0, 0, W, bottom); c.clip();
    c.fillStyle = 'rgba(120,100,90,0.10)'; c.fillRect(0, 0, W, bottom);
    // 桟（奥の一点から手前へ広がる線）
    c.strokeStyle = 'rgba(190,180,190,0.10)'; c.lineWidth = 1;
    for (var i = -6; i <= 6; i++) { c.beginPath(); c.moveTo(cx + i * 8, bottom); c.lineTo(cx + i * 70, 0); c.stroke(); }
    // アーチ（手前ほど大きく太い）
    for (var k = 0; k < 4; k++) {
      var f = 1 - k * 0.22, half = W * 0.56 * f, rise = bottom * 0.92 * f;
      c.strokeStyle = 'rgba(190,175,170,' + (0.24 - k * 0.045).toFixed(3) + ')'; c.lineWidth = 5 - k;
      c.beginPath(); c.ellipse(cx, bottom, half, rise, 0, Math.PI, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  // 低い2階建ての店1軒。u は縮尺（地面からの高さに掛ける）
  function paintShop(c, shop, groundTop, u) {
    var x = shop.x, w = shop.w, i;
    function y(h) { return groundTop - h * u; }
    // 壁（となりの店との間にすき間の線）
    c.fillStyle = shop.wall; c.fillRect(x, y(SHOP.EAVE), w, SHOP.EAVE * u);
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(x + w - 1, y(SHOP.EAVE), 2, SHOP.EAVE * u);
    // 瓦屋根の軒
    c.fillStyle = '#1d1c24';
    c.beginPath(); c.moveTo(x + 6, y(SHOP.H)); c.lineTo(x + w - 6, y(SHOP.H)); c.lineTo(x + w + 2, y(SHOP.EAVE)); c.lineTo(x - 2, y(SHOP.EAVE)); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 1;
    for (i = x + 12; i < x + w - 4; i += 10) { c.beginPath(); c.moveTo(i, y(SHOP.H)); c.lineTo(i, y(SHOP.EAVE)); c.stroke(); }
    // 2階の窓（店ごとに2つだけ。障子のような灯り）
    var winH = (SHOP.WIN_TOP - SHOP.WIN_BOTTOM) * u, winW = 20;
    for (i = 0; i < 2; i++) {
      var wx = x + w * (i ? 0.7 : 0.3) - winW / 2, wy = y(SHOP.WIN_TOP);
      c.fillStyle = 'rgba(255,205,130,0.34)'; c.fillRect(wx, wy, winW, winH);
      c.fillStyle = 'rgba(40,26,18,0.8)'; c.fillRect(wx + winW / 2 - 0.5, wy, 1, winH); c.fillRect(wx, wy + winH / 2 - 0.5, winW, 1);
    }
    // 看板（写真館だけ大きく明るく、ほかは小さく控えめに）
    var sh = (shop.main ? 30 : 18) * u, sw = w - (shop.main ? 8 : 22), sx = x + (w - sw) / 2;
    var sy = y(SHOP.AWNING_TOP) - sh - 3 * u;
    c.fillStyle = shop.main ? '#7a4e28' : '#3c2a20'; c.fillRect(sx, sy, sw, sh);
    c.strokeStyle = shop.main ? '#c08a4a' : 'rgba(0,0,0,0.5)'; c.lineWidth = shop.main ? 2 : 1; c.strokeRect(sx, sy, sw, sh);
    if (u > 0.45) {   // 画面がとても低いときは字がつぶれるので書かない
      c.fillStyle = shop.main ? '#ffeac0' : 'rgba(255,226,170,0.6)';
      c.font = 'bold ' + Math.round((shop.main ? 17 : 11) * Math.max(0.8, u)) + 'px ' + (shop.main ? NN.FONT_MINCHO : NN.FONT);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(shop.name, x + w / 2, sy + sh / 2 + 1);
    }
    // しまのひさし（下の端は波形）
    var aTop = y(SHOP.AWNING_TOP), aBot = y(SHOP.AWNING_BOTTOM), stripe = 12;
    for (i = 0; i * stripe < w; i++) {
      c.fillStyle = i % 2 ? '#6a3a30' : '#8a7c68';
      c.fillRect(x + i * stripe, aTop, stripe, aBot - aTop);
      c.beginPath(); c.arc(x + i * stripe + stripe / 2, aBot, stripe / 2, 0, Math.PI); c.fill();
    }
    // 店先（人物の真後ろになるので、細かい模様や明るい色を使わない）
    var fx0 = x + 8, fw = w - 16, fTop = aBot + 7 * u, fh = groundTop - fTop;
    if (shop.front === 'shutter') {
      c.fillStyle = '#34353c'; c.fillRect(fx0, fTop, fw, fh);
      c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1;
      for (var ry = fTop + 7; ry < groundTop; ry += 7) { c.beginPath(); c.moveTo(fx0, ry); c.lineTo(fx0 + fw, ry); c.stroke(); }
    } else {
      c.fillStyle = '#3d2d20'; c.fillRect(fx0, fTop, fw, fh);       // 店の中のほのかな灯り
      c.fillStyle = 'rgba(0,0,0,0.35)';
      for (i = 1; i < 3; i++) c.fillRect(fx0 + fw * i / 3 - 1, fTop, 2, fh);   // 戸の桟
      if (shop.front === 'noren') {
        var nh = 28 * u, nw = fw / 3;
        for (i = 0; i < 3; i++) { c.fillStyle = shop.cloth; c.fillRect(fx0 + i * nw + 1, fTop, nw - 2, nh); }
      }
    }
  }

  function paintBackground(cv, place, groundTop, px) {
    var view = core.view, W = view.W, H = view.H;
    cv.width = Math.max(1, Math.round(W * px)); cv.height = Math.max(1, Math.round(H * px));
    var c = cv.getContext('2d');
    c.setTransform(px, 0, 0, px, 0, 0);
    // 空（アーケードの奥の夜）
    var g = c.createLinearGradient(0, 0, 0, groundTop);
    g.addColorStop(0, PAL.nightDeep); g.addColorStop(0.45, place.sky); g.addColorStop(1, place.sky);
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // 店は2階建ての低さで止め、その上はアーケードの屋根にする
    var u = Math.min(1, groundTop * SHOP.ROOM / SHOP.H);
    var shopTop = groundTop - SHOP.H * u;
    paintArcadeRoof(c, W, shopTop);
    for (var b = 0; b < SHOPS.length; b++) paintShop(c, SHOPS[b], groundTop, u);
    // 人物の後ろ（1階部分）を暗く落ち着かせる。服の色と背丈の線を浮かせるため
    var dimTop = groundTop - SHOP.SIGN_TOP * u;
    var dim = c.createLinearGradient(0, dimTop, 0, groundTop);
    dim.addColorStop(0, 'rgba(8,10,20,0)'); dim.addColorStop(0.35, 'rgba(8,10,20,0.4)'); dim.addColorStop(1, 'rgba(8,10,20,0.5)');
    c.fillStyle = dim; c.fillRect(0, dimTop, W, groundTop - dimTop);
    // ちょうちん（店の軒の上に、1本の綱で並ぶ。光の輪も裏の Canvas に一度だけ描く）
    var ly = Math.max(16, shopTop - 20);
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, ly - 14); c.lineTo(W, ly - 14); c.stroke();
    for (var lx = LANTERN_GAP / 2; lx < W; lx += LANTERN_GAP) {
      var glow = c.createRadialGradient(lx, ly, 2, lx, ly, 46);
      glow.addColorStop(0, 'rgba(255,184,90,0.30)'); glow.addColorStop(1, 'rgba(255,184,90,0)');
      c.fillStyle = glow; c.fillRect(lx - 46, ly - 46, 92, 92);
      c.strokeStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.moveTo(lx, ly - 14); c.lineTo(lx, ly - 8); c.stroke();
      c.fillStyle = PAL.lantern; c.beginPath(); c.ellipse(lx, ly, 7, 9, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = PAL.lanternDark; c.lineWidth = 1;
      c.beginPath(); c.moveTo(lx - 7, ly - 3); c.lineTo(lx + 7, ly - 3); c.moveTo(lx - 7, ly + 3); c.lineTo(lx + 7, ly + 3); c.stroke();
      c.fillStyle = '#2a1a10'; c.fillRect(lx - 4, ly - 11, 8, 3); c.fillRect(lx - 4, ly + 8, 8, 3);
    }
    // 地面（石畳）
    c.fillStyle = place.ground; c.fillRect(0, groundTop, W, H - groundTop);
    c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(0, groundTop, W, 2);
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1;
    for (var gy = groundTop + 9, step = 9; gy < H; step += 4, gy += step) { c.beginPath(); c.moveTo(0, gy); c.lineTo(W, gy); c.stroke(); }
    // 街灯が地面に落とす光
    c.fillStyle = 'rgba(255,190,110,0.05)';
    for (lx = LANTERN_GAP / 2; lx < W; lx += LANTERN_GAP) { c.beginPath(); c.ellipse(lx, groundTop + 10, 40, 8, 0, 0, Math.PI * 2); c.fill(); }
    // 四隅を少し暗く（目線を中央の人へ）
    var v = c.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
  }

  function drawLineup(lineup, optsFn) {
    var layout = core.layout;
    for (var i = 0; i < lineup.length; i++) {
      People.drawPerson(core.ctx, lineup[i], layout.xs[i], layout.footY, layout.s, optsFn ? optsFn(i) : null);
    }
  }

  // 足元の番号（小さな札に白抜き。暗い地面でも読める）
  function drawNumbers(n, color) {
    var ctx = core.ctx, layout = core.layout;
    ctx.font = 'bold 14px ' + NN.FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < n; i++) {
      var x = layout.xs[i], y = layout.footY + 14;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color || 'rgba(255,255,255,0.85)';
      ctx.fillText(String(i + 1), x, y + 1);
    }
  }

  function drawLabel(text, x, y, color) {
    var ctx = core.ctx;
    ctx.font = 'bold 16px ' + NN.FONT;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    var w = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(5,8,18,0.55)';
    ctx.fillRect(x - 5, y - 3, w + 10, 22);
    ctx.fillStyle = color || '#fff';
    ctx.fillText(text, x, y);
  }

  // ---------------------------------------------------------------
  // 演出（紙吹雪・画面の揺れ・フラッシュ・判子）。状態が変わると消える
  // ---------------------------------------------------------------
  var fx = { parts: [], shakeT: 0, shakeDur: 0, shakeAmp: 0, flashA: 0, flashColor: '#fff', lastT: -1, state: '' };

  function burst(x, y, n, colors, speed) {
    speed = speed || 220;
    for (var i = 0; i < n && fx.parts.length < FX.MAX_PARTICLES; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      var v = speed * (0.45 + Math.random() * 0.7);
      fx.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        w: 4 + Math.random() * 4, h: 3 + Math.random() * 3, life: 0.9 + Math.random() * 0.5, max: 1.4, c: colors[i % colors.length] });
    }
  }
  function shake(amp, dur) { if (amp >= fx.shakeAmp * (fx.shakeT / (fx.shakeDur || 1))) { fx.shakeAmp = amp; fx.shakeDur = dur; fx.shakeT = dur; } }
  function flash(color, alpha) { fx.flashColor = color; fx.flashA = Math.max(fx.flashA, alpha); }

  function stepFx(dt) {
    var P = fx.parts;
    for (var i = P.length - 1; i >= 0; i--) {
      var p = P[i];
      p.life -= dt;
      if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
      p.vy += FX.GRAVITY * dt; p.vx *= (1 - 1.6 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    }
    if (fx.shakeT > 0) fx.shakeT = Math.max(0, fx.shakeT - dt);
    if (fx.flashA > 0) fx.flashA = Math.max(0, fx.flashA - dt * 3.2);
  }

  function drawFx() {
    var ctx = core.ctx, view = core.view, P = fx.parts;
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.scale(1, Math.abs(Math.cos(p.r * 1.7)) * 0.8 + 0.2);   // ひらひら（紙が裏返る）
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (fx.flashA > 0) {
      ctx.save(); ctx.globalAlpha = fx.flashA; ctx.fillStyle = fx.flashColor; ctx.fillRect(0, 0, view.W, view.H); ctx.restore();
    }
  }

  // 「済」などの朱の判子。k は押してからの秒。上から落ちてきて、ドンと止まる
  function drawStampMark(x, y, text, k, color) {
    if (k < 0) return;
    var ctx = core.ctx;
    var p = Math.min(1, k / FX.STAMP_IN_SEC);
    var sc = 2.3 - 1.3 * (p * p);
    ctx.save();
    ctx.globalAlpha = Math.min(1, 0.2 + p);
    ctx.translate(x, y); ctx.rotate(-0.21); ctx.scale(sc, sc);
    ctx.fillStyle = PAL.shuSoft; ctx.strokeStyle = color || PAL.shu; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 12.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = color || PAL.shu; ctx.font = 'bold 17px ' + NN.FONT_MINCHO; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  // 人を選ぶ段（③④）の「当たり・人違い」を ph から拾って、時刻を覚える（scene 側を変えずに演出できるように）
  // 返り値: 新しく起きたこと 'ok' / 'wrong' / null
  function trackPick(G) {
    var ph = G.ph, now = G.stateTime;
    if (ph.success && ph._fxOkT === undefined) { ph._fxOkT = now; return 'ok'; }
    var wn = ph.wrong ? ph.wrong.length : 0;
    if (wn > (ph._fxWrongN || 0)) { ph._fxWrongN = wn; ph._fxWrongT = now; ph._fxWrongI = ph.wrong[wn - 1]; return 'wrong'; }
    return null;
  }

  // 当たった人の跳ね（squash & stretch）と、人違いの人の横揺れ
  function pickMotion(G, i, o) {
    var ph = G.ph, layout = core.layout, now = G.stateTime;
    o.dx = 0; o.dy = 0; o.sx = 1; o.sy = 1; o.t = G.clock;
    if (ph._fxOkT !== undefined && i === ph._fxTarget) {
      var e = now - ph._fxOkT;
      if (e < FX.HOP_SEC) {
        var k = Math.sin(Math.PI * e / FX.HOP_SEC);
        o.dy = -k * FX.HOP_PX * layout.s; o.sy = 1 + 0.1 * k; o.sx = 1 - 0.06 * k;
      } else if (e < FX.HOP_SEC + FX.LAND_SEC) {
        var q = Math.sin(Math.PI * (e - FX.HOP_SEC) / FX.LAND_SEC);
        o.sy = 1 - 0.1 * q; o.sx = 1 + 0.08 * q;
      }
    }
    if (ph._fxWrongT !== undefined && i === ph._fxWrongI) {
      var w = now - ph._fxWrongT;
      if (w < FX.WRONG_SHAKE_SEC) o.dx = Math.sin(w * 55) * 7 * layout.s * (1 - w / FX.WRONG_SHAKE_SEC);
    }
    return o;
  }

  // 当たり・人違いが起きた瞬間の画面の反応（フラッシュ・紙吹雪・揺れ）
  function pickBurst(kind, x, headY) {
    if (kind === 'ok') {
      flash('#fff6dc', 0.38);
      burst(x, headY, 28, FX.SUCCESS_PAPER, 260);
      shake(3, 0.18);
    } else if (kind === 'wrong') {
      flash(FX.WRONG_TINT, 1);
      shake(5, 0.22);
    }
  }

  // 人の頭のてっぺん（論理座標）
  function headTopY(p, s) { return core.layout.footY - People.HEAD_TOP * s * People.heightScale(p); }

  // 人を選ぶ段（③④）の見た目の指定。毎フレーム新しいオブジェクトを作らない
  var PERSON_OPTS = { alpha: 1, gray: false, selected: false, glow: null, mark: null, dx: 0, dy: 0, sx: 1, sy: 1, t: 0 };
  function pickOpts(ph, i, targetIndex, showTarget) {
    var o = PERSON_OPTS; o.alpha = 1; o.gray = false; o.selected = false; o.glow = null; o.mark = null;
    o.dx = 0; o.dy = 0; o.sx = 1; o.sy = 1;
    if (ph.wrong && ph.wrong.indexOf(i) >= 0) { o.gray = true; o.mark = 'x'; o.alpha = 0.6; }
    else if (ph.dimmed && ph.dimmed[i]) o.alpha = 0.22;
    if (i === ph.sel && !ph.done) o.selected = true;
    if (showTarget && i === targetIndex) { o.glow = ph.success ? PAL.okGlow : PAL.hint; o.alpha = 1; }
    return o;
  }

  // ---- ①張り込み ----
  // 双眼鏡の形（2つの円を合わせた外周だけ。円を重ねて塗ると、重なった真ん中の人が隠れてしまう）
  var LENS_OFFSET = 0.55;
  function binocularPath(cx, cy, r) {
    var a = Math.acos(LENS_OFFSET), d = r * LENS_OFFSET;
    var ctx = core.ctx, lx = cx - d, rx = cx + d;
    ctx.moveTo(lx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.arc(lx, cy, r, a, Math.PI * 2 - a);
    ctx.arc(rx, cy, r, a - Math.PI, Math.PI - a);
    ctx.closePath();
  }
  // 左右の端の人（持ち物・頭・足まで）が入るレンズの半径
  function lensRadiusForAll() {
    var L = core.layout, s = L.s;
    var x = Math.min(core.view.W * 0.5, L.xs[L.n - 1] + 40 * s - core.view.W * 0.5), h = People.HEIGHT * 0.5 * s + 8;
    // 片側の円（中心 LENS_OFFSET*r・半径 r）に点 (x, h) が入る最小の r
    var d = LENS_OFFSET, a = 1 - d * d;
    return (-d * x + Math.sqrt(d * d * x * x + a * (x * x + h * h))) / a;
  }
  scenes.STAKEOUT_SHOW = function (G) {
    var ctx = core.ctx, view = core.view, so = G.m.stakeout;
    computeLayout(so.lineup.length);
    drawBackground(G.m.place);
    drawLineup(so.lineup, null);
    // 双眼鏡の枠が閉じていく（残り時間）
    // 始めの0.2秒だけ 85% → 100% に開く（見える時間を削らないよう、小さくしすぎない）
    var open = Math.min(1, G.stateTime / 0.2); open = 1 - 0.15 * (1 - open) * (1 - open);
    // レンズの中心は人の列に合わせる（画面の中央だと、閉じ始めてすぐ人が隠れてしまう）
    var cy = core.layout.footY - People.HEIGHT * 0.5 * core.layout.s;
    var allR = lensRadiusForAll(), maxR = Math.max(view.W * 0.42, allR), minR = 8;
    var left = Math.max(0, G.ph.left), closeSec = C.STAKEOUT_CLOSE_SEC, r;
    if (left > closeSec) r = allR + (maxR - allR) * (left - closeSec) / Math.max(0.1, so.showSec - closeSec);   // 全員見えるまま、ゆっくり
    else r = minR + (allR - minR) * Math.sqrt(left / closeSec);                                               // 最後に一気に
    r *= open;
    ctx.save();
    ctx.fillStyle = 'rgba(5,6,12,0.96)';
    ctx.beginPath();
    ctx.rect(0, 0, view.W, view.H);
    binocularPath(view.W * 0.5, cy, r);
    ctx.fill('evenodd');
    // レンズの縁（残り1秒で朱に）と、小さな目盛り
    var last = G.ph.left <= C.STAKEOUT_BEEP_SEC;
    ctx.strokeStyle = last ? 'rgba(255,90,74,0.8)' : 'rgba(120,130,160,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); binocularPath(view.W * 0.5, cy, r); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    var markY = cy - People.HEIGHT * 0.75 * core.layout.s;   // 人に重ならないよう、頭より上に
    for (var k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(view.W * 0.5 + k * 10, markY - 4); ctx.lineTo(view.W * 0.5 + k * 10, markY + 4); ctx.stroke();
    }
    ctx.restore();
    drawLabel('見張り中… あと ' + Math.ceil(G.ph.left) + ' 秒', 10, 8, last ? '#ffb0a6' : PAL.label);
  };

  scenes.STAKEOUT_QUIZ = function (G) {
    var ctx = core.ctx, layout = core.layout, so = G.m.stakeout;
    computeLayout(so.lineup.length);
    drawBackground(G.m.place);
    if (G.ph.reveal) {
      // 答え合わせ: 人の列が現像されるようにふわっと戻る
      if (G.ph._revealT === undefined) G.ph._revealT = G.stateTime;
      var a = Math.min(1, (G.stateTime - G.ph._revealT) / 0.3);
      ctx.save(); ctx.globalAlpha = a;
      drawLineup(so.lineup, null);
      drawNumbers(so.lineup.length);
      ctx.restore();
      drawLabel('さっきの通り', 10, 8, PAL.label);
      return;
    }
    G.ph._revealT = undefined;
    // 人は消えて、影だけ（ゆっくり息をするように明滅しない。静かに置く）
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.font = 'bold ' + Math.round(40 * layout.s) + 'px ' + NN.FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (var i = 0; i < layout.n; i++) {
      ctx.beginPath(); ctx.ellipse(layout.xs[i], layout.footY - 50 * layout.s, 20 * layout.s, 50 * layout.s, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (i = 0; i < layout.n; i++) ctx.fillText('?', layout.xs[i], layout.footY - 36 * layout.s);
    drawLabel('思い出して答えよう', 10, 8, PAL.label);
  };

  // ---- ③接触 ----
  scenes.CONTACT = function (G, t) {
    var ct = G.m.contact, ph = G.ph, layout = core.layout;
    computeLayout(ct.lineup.length);
    drawBackground(G.m.place);
    ph._fxTarget = ct.target;
    var ev = trackPick(G);
    var showTarget = ph.revealTarget || ph.success || G.debugReveal;
    drawLineup(ct.lineup, function (i) {
      var o = pickMotion(G, i, pickOpts(ph, i, ct.target, showTarget));
      if (ph.success) {
        if (i !== ct.target) o.alpha = HAND.CROWD_ALPHA;                         // ほかの人は薄くして、2人を目立たせる
        else if (G.stateTime - ph._fxOkT >= FX.HOP_SEC) o.dy = greetNod(G.stateTime - ph._fxOkT) * layout.s;
      }
      return o;
    });
    drawNumbers(ct.lineup.length);
    if (ev === 'ok') pickBurst('ok', layout.xs[ct.target], headTopY(ct.lineup[ct.target], layout.s));
    else if (ev === 'wrong') pickBurst('wrong');
    if (ph.success) {
      var e = G.stateTime - ph._fxOkT;
      var hx = layout.xs[ct.target], hy = headTopY(ct.lineup[ct.target], layout.s);
      drawHandover(ct.lineup[ct.target], hx, hy, e);
      drawStampMark(hx - handSide(hx) * 34 * layout.s, hy + 12, '済', e - 0.05);   // 判子は班員と反対側
    }
    var label = ph.success ? '接触成功' : (ph.revealTarget ? '連絡員はこの人だった' : '連絡員はだれ？');
    drawLabel(label, 10, 8, ph.success ? PAL.ok : PAL.label);
  };

  // 接触成功: 班員がとなりに並び、2人で帽子に手を添えて軽くあいさつし、包みを受け取る
  var HAND = {
    CROWD_ALPHA: 0.22,                   // ほかの人の薄さ
    WALK_SEC: 0.4,                       // 班員が歩いてくる時間
    GAP: 64,                             // 2人の間（縮尺1のとき）
    GREET_AT: 0.45, GREET_SEC: 0.45,     // あいさつの始まりと長さ
    GIVE_AT: 0.95, GIVE_SEC: 0.35,       // 包みを渡す始まりと長さ
    PARCEL: '#c98a4a', CORD: '#d0392b',
    AGENT: { color: 0, item: -1, hat: true, glasses: false, height: 'mid', shoes: 'shoe' }   // 班員（プレイヤー）
  };
  var HAND_OPTS = { dy: 0, alpha: 1 };
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  // あいさつの度合い 0→1→0
  function greetAmount(e) { return Math.sin(Math.PI * clamp01((e - HAND.GREET_AT) / HAND.GREET_SEC)); }
  // 班員の立つ側（画面の中央側）
  function handSide(x) { return x > core.view.W / 2 ? -1 : 1; }
  function greetNod(e) { return greetAmount(e) * 3; }

  function drawHandover(contact, x, headY, e) {
    var ctx = core.ctx, layout = core.layout, s = layout.s;
    var side = handSide(x);
    HAND.AGENT.color = (contact.color + 2) % C.COLOR_NAMES.length;   // 連絡員と服の色を変える
    var walk = clamp01(e / HAND.WALK_SEC); walk = 1 - (1 - walk) * (1 - walk);
    var ax = x + side * s * (HAND.GAP + 60 * (1 - walk));
    HAND_OPTS.dy = e < HAND.WALK_SEC ? -Math.abs(Math.sin(e * 16)) * 3 * s : greetNod(e) * s;
    HAND_OPTS.alpha = walk;
    People.drawPerson(ctx, HAND.AGENT, ax, layout.footY, s, HAND_OPTS);
    var g = greetAmount(e);
    if (g > 0.05) { drawHatHand(ax, -side, g, s, HAND_OPTS.dy); drawHatHand(x, side, g, s, HAND_OPTS.dy); }
    // 包み: 連絡員の手から班員の手へ、弧を描いて渡る
    var give = clamp01((e - HAND.GIVE_AT) / HAND.GIVE_SEC);
    if (e > HAND.GREET_AT) {
      var from = x + side * 18 * s, to = ax - side * 16 * s;
      drawParcel(from + (to - from) * give, layout.footY - 36 * s - Math.sin(Math.PI * give) * 12 * s, s);
    }
  }

  // 帽子のつば（頭の上）にそっと手を添える腕。dir: 相手のいる向き（反対側の手を上げる）
  function drawHatHand(x, dir, g, s, dy) {
    var ctx = core.ctx, foot = core.layout.footY + dy;
    var sx = x - dir * 13 * s, sy = foot - 58 * s;
    var hx = x - dir * (20 - 6 * g) * s, hy = foot - (50 + 38 * g) * s;
    var ex = x - dir * 26 * s, ey = foot - (50 + 12 * g) * s;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 8 * s;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = '#f1cfa8'; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hx, hy, 5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawParcel(x, y, s) {
    var ctx = core.ctx;
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = HAND.PARCEL; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(-11, -8, 22, 16); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = HAND.CORD;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------
  // 小さな「写真」の絵（プロローグの紙芝居・資料室・終章の店先写真）
  // パネルに <canvas data-pic="名前"> を置くと、paintPictures() が一度だけ描く（毎フレームは描かない）
  //   data-label … 店先写真の看板の文字 / data-i … 店主の見た目を変える番号
  // ---------------------------------------------------------------
  var PIC = {
    SEPIA_BG: '#d9c49a', SEPIA_DARK: '#5a4330', SEPIA_MID: '#9a7a52', DARK_RED: '#2a0606', RED: '#ff3b2f'
  };

  function picVignette(c, w, h, color) {
    var v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, color || 'rgba(40,20,5,0.45)');
    c.fillStyle = v; c.fillRect(0, 0, w, h);
  }
  function redLamp(c, x, y, r) {
    var g = c.createRadialGradient(x, y, r * 0.2, x, y, r * 4);
    g.addColorStop(0, 'rgba(255,70,50,0.75)'); g.addColorStop(1, 'rgba(255,40,30,0)');
    c.fillStyle = g; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    c.fillStyle = '#ff6a5a'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  function personAt(c, x, foot, s, seed) {
    People.drawPerson(c, { color: seed % 4, item: (seed * 3 + 1) % 5, hat: seed % 3 === 0, glasses: seed % 2 === 1, height: 'mid', shoes: 'shoe' },
      x, foot, s, { noShadow: true });
  }
  function silhouette(c, x, foot, s, color) {
    c.fillStyle = color;
    c.beginPath(); c.arc(x, foot - 86 * s, 13 * s, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(x - 13 * s, foot - 70 * s); c.lineTo(x + 13 * s, foot - 70 * s); c.lineTo(x + 22 * s, foot); c.lineTo(x - 22 * s, foot); c.closePath(); c.fill();
  }
  function textC(c, text, x, y, size, color, mincho) {
    c.fillStyle = color; c.font = 'bold ' + Math.round(size) + 'px ' + (mincho ? NN.FONT_MINCHO : NN.FONT);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y);
  }

  var PICTURES = {
    // 昼の三つ角商店街（セピア）。まん中に写真館
    arcade: function (c, w, h) {
      c.fillStyle = '#efe0bd'; c.fillRect(0, 0, w, h);
      c.fillStyle = PIC.SEPIA_MID; c.fillRect(0, 0, w, h * 0.16);
      for (var x = 0; x < w; x += w / 8) { c.fillStyle = 'rgba(90,67,48,0.35)'; c.fillRect(x, 0, 2, h * 0.16); }
      var shops = ['やおや', 'とうふ', 'まるいち写真館', 'ほんや', '松の湯'];
      var sw = w / shops.length, top = h * 0.24, bottom = h * 0.78;
      for (var i = 0; i < shops.length; i++) {
        var sx = i * sw, center = i === 2;
        c.fillStyle = center ? '#b48a58' : (i % 2 ? '#c9a878' : '#bf9c6c'); c.fillRect(sx + 2, top, sw - 4, bottom - top);
        c.fillStyle = PIC.SEPIA_DARK; c.fillRect(sx + 4, top + 4, sw - 8, h * 0.1);
        textC(c, shops[i], sx + sw / 2, top + 4 + h * 0.05, Math.min(h * 0.07, sw / (shops[i].length + 1) * 1.3), '#f6e6c4');
        for (var k = 0; k < 5; k++) { c.fillStyle = k % 2 ? 'rgba(160,60,40,0.55)' : 'rgba(250,240,220,0.7)'; c.fillRect(sx + 4 + k * (sw - 8) / 5, top + h * 0.16, (sw - 8) / 5, h * 0.06); }
        c.fillStyle = 'rgba(70,50,30,0.35)'; c.fillRect(sx + sw * 0.25, top + h * 0.28, sw * 0.5, bottom - top - h * 0.28);
      }
      c.fillStyle = '#a68a62'; c.fillRect(0, bottom, w, h - bottom);
      var s = h / 260;
      personAt(c, w * 0.5, h * 0.95, s, 2);
      silhouette(c, w * 0.18, h * 0.97, s * 0.9, 'rgba(90,67,48,0.45)');
      silhouette(c, w * 0.83, h * 0.96, s * 0.85, 'rgba(90,67,48,0.45)');
      picVignette(c, w, h);
    },
    // 閉店後の暗室: 赤いランプ、現像のバット、干したフィルム
    darkroom: function (c, w, h) {
      c.fillStyle = PIC.DARK_RED; c.fillRect(0, 0, w, h);
      redLamp(c, w * 0.5, h * 0.16, Math.min(w, h) * 0.06);
      c.strokeStyle = 'rgba(255,120,100,0.5)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(w * 0.08, h * 0.32); c.lineTo(w * 0.92, h * 0.32); c.stroke();
      for (var i = 0; i < 3; i++) {
        var fx0 = w * (0.18 + i * 0.26);
        c.fillStyle = '#1a0a08'; c.fillRect(fx0, h * 0.32, w * 0.1, h * 0.3);
        c.fillStyle = 'rgba(255,140,120,0.35)';
        for (var y = h * 0.34; y < h * 0.6; y += h * 0.05) { c.fillRect(fx0 + 1, y, 2, 2); c.fillRect(fx0 + w * 0.1 - 3, y, 2, 2); }
        c.fillStyle = 'rgba(255,120,100,0.6)'; c.fillRect(fx0 + w * 0.03, h * 0.3, w * 0.04, h * 0.03);
      }
      c.fillStyle = '#3a0c0a'; c.fillRect(0, h * 0.74, w, h * 0.26);
      c.fillStyle = 'rgba(255,80,60,0.25)';
      for (i = 0; i < 3; i++) c.fillRect(w * (0.1 + i * 0.3), h * 0.7, w * 0.22, h * 0.06);
      picVignette(c, w, h, 'rgba(0,0,0,0.6)');
    },
    // 館主の後ろ姿（暗室）
    master: function (c, w, h) {
      PICTURES.darkroom(c, w, h);
      silhouette(c, w * 0.5, h * 1.02, h / 140, '#0a0202');
      c.fillStyle = 'rgba(255,90,70,0.35)';
      c.beginPath(); c.arc(w * 0.5 - h * 0.06, h * 0.4, h * 0.01 + 1, 0, Math.PI * 2); c.fill();
    },
    // 名前を書かない名札（朱の認印だけ）
    nametag: function (c, w, h) {
      c.fillStyle = PIC.DARK_RED; c.fillRect(0, 0, w, h);
      redLamp(c, w * 0.85, h * 0.15, Math.min(w, h) * 0.04);
      var tw = w * 0.56, th = h * 0.6, tx = (w - tw) / 2, ty = h * 0.22;
      c.fillStyle = '#f6efdc'; c.fillRect(tx, ty, tw, th);
      c.strokeStyle = '#5a4633'; c.lineWidth = 2; c.strokeRect(tx, ty, tw, th);
      c.strokeStyle = 'rgba(90,70,51,0.35)'; c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(tx + tw * 0.15, ty + th * 0.55); c.lineTo(tx + tw * 0.85, ty + th * 0.55); c.stroke(); c.setLineDash([]);
      c.strokeStyle = PAL.shu; c.lineWidth = 2;
      c.beginPath(); c.arc(tx + tw * 0.78, ty + th * 0.78, th * 0.13, 0, Math.PI * 2); c.stroke();
      textC(c, 'み', tx + tw * 0.78, ty + th * 0.79, th * 0.15, PAL.shu, true);
    },
    // 何も書いていない白い紙（白紙）
    blank: function (c, w, h) {
      c.fillStyle = '#3a2f28'; c.fillRect(0, 0, w, h);
      c.save(); c.translate(w / 2, h / 2); c.rotate(-0.15);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-w * 0.28 + 3, -h * 0.34 + 4, w * 0.56, h * 0.68);
      c.fillStyle = '#fbfaf5'; c.fillRect(-w * 0.28, -h * 0.34, w * 0.56, h * 0.68);
      c.restore();
    },
    // 常連さんの店先
    shops: function (c, w, h) {
      c.fillStyle = '#efe0bd'; c.fillRect(0, 0, w, h);
      var names = ['八', '湯', '本', '茶'];
      for (var i = 0; i < 4; i++) {
        var x = w * (0.03 + i * 0.245), bw = w * 0.22;
        c.fillStyle = i % 2 ? '#c9a878' : '#b48a58'; c.fillRect(x, h * 0.25, bw, h * 0.6);
        c.fillStyle = PIC.SEPIA_DARK; c.fillRect(x, h * 0.25, bw, h * 0.18);
        textC(c, names[i], x + bw / 2, h * 0.34, h * 0.13, '#f6e6c4', true);
      }
      c.fillStyle = '#a68a62'; c.fillRect(0, h * 0.85, w, h * 0.15);
      picVignette(c, w, h);
    },
    // ネガ（フィルムの送り穴）
    negative: function (c, w, h) {
      c.fillStyle = '#1a1410'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#d8823a'; c.globalAlpha = 0.85; c.fillRect(0, h * 0.18, w, h * 0.64); c.globalAlpha = 1;
      c.fillStyle = '#1a1410';
      for (var x = 2; x < w; x += w / 8) { c.fillRect(x, h * 0.21, w / 16, h * 0.07); c.fillRect(x, h * 0.72, w / 16, h * 0.07); }
      for (var i = 0; i < 2; i++) {
        var fx0 = w * (0.08 + i * 0.47);
        c.fillStyle = '#3a2a1a'; c.fillRect(fx0, h * 0.31, w * 0.38, h * 0.38);
        silhouette(c, fx0 + w * 0.19, h * 0.69, h / 380, '#e8c8a0');
      }
    },
    // 修整屋: 写真の上の細い筆、消された所
    retouch: function (c, w, h) {
      c.fillStyle = '#3a2f28'; c.fillRect(0, 0, w, h);
      c.fillStyle = PAL.photoEdge; c.fillRect(w * 0.15, h * 0.12, w * 0.7, h * 0.76);
      c.fillStyle = PIC.SEPIA_BG; c.fillRect(w * 0.2, h * 0.17, w * 0.6, h * 0.6);
      silhouette(c, w * 0.38, h * 0.77, h / 260, PIC.SEPIA_DARK);
      c.fillStyle = '#f4ead8'; c.fillRect(w * 0.52, h * 0.3, w * 0.22, h * 0.47);   // 消された人の跡
      c.strokeStyle = '#2a1a0a'; c.lineWidth = Math.max(2, w * 0.03); c.lineCap = 'round';
      c.beginPath(); c.moveTo(w * 0.9, h * 0.05); c.lineTo(w * 0.62, h * 0.5); c.stroke();
      c.lineCap = 'butt';
    },
    // 店先写真の端に、だれかが写っている
    group: function (c, w, h) {
      c.fillStyle = PAL.photoEdge; c.fillRect(0, 0, w, h);
      c.fillStyle = PIC.SEPIA_BG; c.fillRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
      for (var i = 0; i < 3; i++) silhouette(c, w * (0.3 + i * 0.2), h * 0.92, h / 230, PIC.SEPIA_DARK);
      silhouette(c, w * 0.88, h * 0.94, h / 200, 'rgba(90,67,48,0.45)');
      picVignette(c, w, h);
    },
    // 裏に名前の書かれた一枚（名前は黒塗り）
    groupBlack: function (c, w, h) {
      PICTURES.group(c, w, h);
      c.fillStyle = '#111';
      c.fillRect(w * 0.14, h * 0.12, w * 0.72, h * 0.1);
    },
    // 合図いろいろ（帽子・新聞・かさ）
    signals: function (c, w, h) {
      c.fillStyle = '#efe0bd'; c.fillRect(0, 0, w, h);
      c.save(); c.translate(w * 0.25, h * 0.55); c.scale(h / 90, h / 90);
      c.fillStyle = '#5a4633'; c.beginPath(); c.ellipse(0, 6, 16, 4, 0, 0, Math.PI * 2); c.fill(); c.fillRect(-9, -6, 18, 12); c.restore();
      People.drawItem(c, 1, w * 0.52, h * 0.55, false);
      People.drawItem(c, 0, w * 0.78, h * 0.5, false);
      picVignette(c, w, h);
    },
    // 商店街放送のスピーカー
    speaker: function (c, w, h) {
      c.fillStyle = '#1f2742'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c9c2b0'; c.beginPath();
      c.moveTo(w * 0.28, h * 0.4); c.lineTo(w * 0.42, h * 0.4); c.lineTo(w * 0.62, h * 0.22); c.lineTo(w * 0.62, h * 0.78); c.lineTo(w * 0.42, h * 0.6); c.lineTo(w * 0.28, h * 0.6); c.closePath(); c.fill();
      c.strokeStyle = PAL.lantern; c.lineWidth = Math.max(1.5, w * 0.025);
      for (var i = 1; i <= 2; i++) { c.beginPath(); c.arc(w * 0.62, h * 0.5, w * 0.1 * i, -0.7, 0.7); c.stroke(); }
    },
    // つばめの近道（路地の線と自転車の車輪）
    alley: function (c, w, h) {
      c.fillStyle = '#efe0bd'; c.fillRect(0, 0, w, h);
      c.strokeStyle = PIC.SEPIA_MID; c.lineWidth = Math.max(2, w * 0.04);
      c.beginPath(); c.moveTo(0, h * 0.3); c.lineTo(w * 0.4, h * 0.3); c.lineTo(w * 0.4, h * 0.8); c.lineTo(w, h * 0.8);
      c.moveTo(w * 0.7, 0); c.lineTo(w * 0.7, h * 0.8); c.stroke();
      c.strokeStyle = PIC.SEPIA_DARK; c.lineWidth = 2; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(w * 0.05, h * 0.3); c.lineTo(w * 0.4, h * 0.3); c.lineTo(w * 0.4, h * 0.55); c.lineTo(w * 0.7, h * 0.55); c.stroke(); c.setLineDash([]);
      c.strokeStyle = '#2f6fa8'; c.lineWidth = 2;
      c.beginPath(); c.arc(w * 0.18, h * 0.66, h * 0.1, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(w * 0.18 + h * 0.3, h * 0.66, h * 0.1, 0, Math.PI * 2); c.stroke();
    },
    // 先代の手帳
    notebook: function (c, w, h) {
      c.fillStyle = '#3a2f28'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#6a3a24'; c.fillRect(w * 0.2, h * 0.12, w * 0.6, h * 0.76);
      c.fillStyle = '#f6efdc'; c.fillRect(w * 0.26, h * 0.12, w * 0.52, h * 0.72);
      c.strokeStyle = 'rgba(90,70,51,0.45)'; c.lineWidth = 1;
      for (var y = h * 0.24; y < h * 0.8; y += h * 0.08) { c.beginPath(); c.moveTo(w * 0.32, y); c.lineTo(w * 0.72, y); c.stroke(); }
      silhouette(c, w * 0.42, h * 0.78, h / 330, 'rgba(90,67,48,0.7)');
      silhouette(c, w * 0.6, h * 0.78, h / 330, 'rgba(90,67,48,0.7)');
    },
    // 店先写真（終章で並ぶ）: 店の前に店主が立つ。白い縁はCSS
    shopfront: function (c, w, h, el) {
      var label = el.getAttribute('data-label') || '', seed = +(el.getAttribute('data-i') || 0);
      c.fillStyle = PIC.SEPIA_BG; c.fillRect(0, 0, w, h);
      c.fillStyle = seed % 2 ? '#b48a58' : '#a67c4c'; c.fillRect(w * 0.08, h * 0.12, w * 0.84, h * 0.66);
      c.fillStyle = PIC.SEPIA_DARK; c.fillRect(w * 0.08, h * 0.12, w * 0.84, h * 0.2);
      textC(c, label, w / 2, h * 0.225, Math.min(h * 0.14, w * 0.8 / Math.max(2, label.length)), '#f6e6c4', true);
      for (var k = 0; k < 6; k++) { c.fillStyle = k % 2 ? 'rgba(160,60,40,0.5)' : 'rgba(250,240,220,0.6)'; c.fillRect(w * 0.08 + k * w * 0.14, h * 0.32, w * 0.14, h * 0.07); }
      c.fillStyle = '#8a7050'; c.fillRect(0, h * 0.78, w, h * 0.22);
      personAt(c, w * 0.5, h * 0.95, h / 190, seed);
      picVignette(c, w, h);
    }
  };
  // 資料の題 → 写真の絵
  var DOC_PICTURES = {
    '名無し班': 'nametag', '白紙': 'blank', '常連さん': 'shops', '暗室のネガ': 'negative', '修整屋': 'retouch', '名前のない写真': 'group',
    '暗室の赤いランプ': 'darkroom', '合図いろいろ': 'signals', 'かささぎの放送台本': 'speaker', 'つばめの近道ノート': 'alley',
    '先代の手帳 —二人の弟子—': 'notebook', '裏に名前の書かれた一枚': 'groupBlack'
  };
  NN.DOC_PICTURES = DOC_PICTURES;

  function paintPictures(rootEl) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    var list = rootEl.querySelectorAll('canvas[data-pic]');
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    for (var i = 0; i < list.length; i++) {
      var el = list[i], fn = PICTURES[el.getAttribute('data-pic')];
      if (!fn) continue;
      // 枠線（白い縁）を除いた中身の大きさで描く
      var w = Math.max(16, el.clientWidth || 64), h = Math.max(16, el.clientHeight || 48);
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      var c = el.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      try { fn(c, w, h, el); } catch (e) { /* 絵で落ちないように */ }
    }
  }

  function draw(G, t) {
    var ctx = core.ctx, view = core.view;
    if (!ctx) return;
    // 演出は状態ごと。状態が変わったら消す
    if (fx.state !== G.state) { fx.state = G.state; fx.parts.length = 0; fx.flashA = 0; fx.shakeT = 0; }
    var dt = fx.lastT < 0 ? 0 : Math.max(0, Math.min(0.05, t - fx.lastT));
    fx.lastT = t;
    if (G.paused) dt = 0;
    var fn = G.m ? scenes[G.state] : null;
    if (!fn) {
      core.layout.n = 0;
      // シーンが見えない画面では Canvas に何も描かない（前の絵を残さない）
      if (!fx.cleared) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, core.canvas.width, core.canvas.height); fx.cleared = true; }
      return;
    }
    fx.cleared = false;
    stepFx(dt);
    var ox = 0, oy = 0;
    if (fx.shakeT > 0) {
      var k = fx.shakeT / fx.shakeDur;
      ox = Math.sin(t * 93) * fx.shakeAmp * k; oy = Math.cos(t * 71) * fx.shakeAmp * k * 0.6;
    }
    var m = view.dpr * view.scale;
    ctx.setTransform(m, 0, 0, m, 0, 0);
    ctx.clearRect(0, 0, view.W, view.H);
    if (ox || oy) ctx.setTransform(m, 0, 0, m, ox * m, oy * m);
    fn(G, t);
    drawFx();
  }

  NN.Render = {
    init: init, resize: resize, draw: draw, personIndexAt: personIndexAt, toLogical: toLogical,
    scenes: scenes, core: core, PAL: PAL, FX: FX,
    computeLayout: computeLayout, drawBackground: drawBackground, drawLineup: drawLineup,
    drawNumbers: drawNumbers, drawLabel: drawLabel, pickOpts: pickOpts,
    // 演出の部品（render-*.js から使う）
    burst: burst, shake: shake, flash: flash, drawStampMark: drawStampMark,
    trackPick: trackPick, pickMotion: pickMotion, pickBurst: pickBurst, headTopY: headTopY,
    paintPictures: paintPictures
  };
})(typeof window !== 'undefined' ? window : globalThis);
