/*
 * scenery.js — 空と町の背景。大きな絵は裏の Canvas に描いておき、毎フレームは貼るだけ。
 *
 *   Scenery.set(view, dpr, scenes)   場面を決める。scenes: [{ theme, x, w, base, bottom, k, mid }]
 *   Scenery.draw(ctx, stage, dt)     空と町を描く（ctx は画面の原寸）。時間帯 stage 0〜4 が変わると2秒で切り替わる
 *   Scenery.live(ctx, stage, calm)   風車・灯台の光など、毎コマ動く景色（論理座標）
 *   Scenery.glow(ctx, a) / waterAt(x) 花火に照らされる屋根／水面の場所（fx.js が使う）
 *   Scenery.decor(ctx, ...)         提灯・旗など動く飾り（論理座標）
 *
 * 【artist へ】町の目印は LANDMARKS、家の形は HOUSES、空の色は SKIES を描き替えればよい。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const TAU = Math.PI * 2, FADE = 2;

  // 時間帯：夕焼け / 宵の口 / 夜 / 風 / 夕立
  const SKIES = [
    ['#252a58', '#57416f', '#a3645c'], ['#151c44', '#33386f', '#5c4876'], ['#0b1030', '#1e2868', '#3a386c'],
    ['#0a1433', '#1b3056', '#2e4c62'], ['#0b0e22', '#1e233f', '#34364f']
  ];
  const STARS = [0.15, 0.5, 0.9, 0.7, 0.1];

  const WATER = { river: 0.62, mirror: 0.2, lighthouse: 0.5 };   // 水のある町と、水面の始まり（土手の高さに対する割合）
  const RIM_SCALE = 0.5;                                          // 花火に照らされた屋根の絵は、粗くてよい
  let view = null, dpr = 1, scenes = [], land = null, rim = null, skies = {}, now = -1, prev = -1, fade = 1, time = 0;

  function set(v, ratio, list) { view = v; dpr = ratio; scenes = list; land = rim = null; skies = {}; prev = -1; fade = 1; }
  function makeLayer() { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(view.w * dpr)); c.height = Math.max(1, Math.round(view.h * dpr)); return c; }
  function applyTo(c) {
    const k = view.s * dpr;
    if (view.rot) c.setTransform(0, k, -k, 0, view.x0 * dpr, view.y0 * dpr); else c.setTransform(k, 0, 0, k, view.x0 * dpr, view.y0 * dpr);
  }
  function skyLayer(n) {
    if (skies[n]) return skies[n];
    const cv = makeLayer(), c = cv.getContext('2d'), w = view.right - view.left, h = view.bottom - view.top;
    applyTo(c);
    const g = c.createLinearGradient(0, view.top, 0, view.bottom);
    g.addColorStop(0, SKIES[n][0]); g.addColorStop(0.55, SKIES[n][1]); g.addColorStop(0.85, SKIES[n][2]); g.addColorStop(1, SKIES[n][1]);
    c.fillStyle = g; c.fillRect(view.left, view.top, w, h);
    c.fillStyle = 'rgba(255,255,255,' + STARS[n] * 0.8 + ')';
    for (let i = 0; i < 90; i++) { const r = 0.8 + (i * 7 % 5) * 0.25; c.fillRect(view.left + (i * 0.6180339 % 1) * w, view.top + (i * 0.3819 * 1.7 % 1) * h * 0.62, r, r); }
    milkyWay(c, w, h, STARS[n]);
    if (n === 4) stormClouds(c, w, h);
    // 遠くの山なみ（2枚）
    for (let m = 0; m < 2; m++) {
      c.fillStyle = m ? 'rgba(14,18,44,0.6)' : 'rgba(40,44,88,0.45)'; c.beginPath(); c.moveTo(view.left, view.bottom);
      for (let i = 0; i <= 48; i++) c.lineTo(view.left + w * i / 48, view.top + h * ((m ? 0.65 : 0.58) + 0.035 * Math.sin(i * 0.5 + m * 2) + 0.02 * Math.sin(i * 1.13 + m)));
      c.lineTo(view.right, view.bottom); c.fill();
    }
    return (skies[n] = cv);
  }
  function milkyWay(c, w, h, bright) {
    if (bright < 0.4) return;
    for (let i = 0; i < 160; i++) {
      const a = i / 160, off = Math.sin(i * 12.9) * Math.sin(i * 4.1) * 0.12;
      c.fillStyle = 'rgba(214,222,255,' + bright * (0.12 + (i % 4) * 0.07) + ')';
      c.fillRect(view.left + w * a, view.top + h * (0.42 - 0.36 * a + off), 1.2, 1.2);
    }
  }
  function stormClouds(c, w, h) {
    for (let i = 0; i < 16; i++) { c.fillStyle = 'rgba(12,14,30,' + (0.18 + i % 3 * 0.06) + ')'; c.beginPath(); c.ellipse(view.left + w * (i / 15), view.top + h * (0.02 + (i * 7 % 5) * 0.018), w * 0.13, h * 0.06, 0, 0, TAU); c.fill(); }
  }
  // 花火に照らされた屋根だけの絵
  function rimLayer() {
    if (rim) return rim;
    rim = document.createElement('canvas');
    rim.width = Math.max(1, Math.round(view.w * dpr * RIM_SCALE)); rim.height = Math.max(1, Math.round(view.h * dpr * RIM_SCALE));
    const c = rim.getContext('2d'), k = view.s * dpr * RIM_SCALE, x = view.x0 * dpr * RIM_SCALE, y = view.y0 * dpr * RIM_SCALE;
    if (view.rot) c.setTransform(0, k, -k, 0, x, y); else c.setTransform(k, 0, 0, k, x, y);
    scenes.forEach(function (s) {
      c.save(); c.beginPath(); c.rect(s.x, -2000, s.w, 4000); c.clip();
      houses(c, { shape: s.theme.shape, roof: '#d8b890', wall: '#4a3c34' }, s, 0);
      c.restore();
    });
    return rim;
  }
  // 大玉の光で屋根が明るくなる（fx.js から。加算合成で呼ばれる）
  function glow(ctx, a) {
    if (!view || a < 0.02) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a;
    ctx.drawImage(rimLayer(), 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }
  const pond = { y0: 0, y1: 0 };
  // x の所に水面があれば、その高さ
  function waterAt(x) {
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i], q = WATER[s.theme.shape];
      if (q && x >= s.x && x <= s.x + s.w) { pond.y0 = s.base + (s.bottom - s.base) * q; pond.y1 = s.bottom; return pond; }
    }
    return null;
  }
  function landLayer() {
    if (land) return land;
    land = makeLayer();
    const c = land.getContext('2d');
    applyTo(c);
    for (let i = 0; i < scenes.length; i++) drawTown(c, scenes[i]);
    return land;
  }
  // x,w=横の範囲 / base=筒の上（家並みの根元）/ bottom=いちばん下 / k=大きさ
  function drawTown(c, s) {
    const th = s.theme, base = s.base, cx = s.x + s.w / 2;
    c.save();
    if (!s.open) { c.beginPath(); c.rect(s.x, -2000, s.w, 4000); c.clip(); }
    const tint = c.createLinearGradient(0, base - 300 * s.k, 0, base + 10);           // 町ごとの空の色合い
    tint.addColorStop(0, 'rgba(0,0,0,0)'); tint.addColorStop(1, th.color);
    c.globalAlpha = 0.2; c.fillStyle = tint; c.fillRect(s.x, base - 300 * s.k, s.w, 310 * s.k); c.globalAlpha = 1;
    c.save(); c.globalAlpha = 0.45; c.translate(0, base + 6); far(c, th, s); c.restore();
    c.save(); c.globalAlpha = 0.62; c.translate(cx, base + 6); c.scale(s.lk || s.k, s.lk || s.k);   // 遠景の目印（空の中なので薄く）
    (LANDMARKS[th.shape] || LANDMARKS.river)(c, th); c.restore();
    c.save(); c.globalAlpha = 0.55; c.translate(-24 * s.k, -14 * s.k); houses(c, th, s, 3); c.restore();   // 奥の家並み
    houses(c, th, s, 0);
    // 土手
    const g = c.createLinearGradient(0, base, 0, s.bottom);
    g.addColorStop(0, th.wall); g.addColorStop(0.5, th.land); g.addColorStop(1, '#171730');
    c.fillStyle = g; c.fillRect(s.x, base + 8 * s.k, s.w, s.bottom - base);
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.beginPath(); c.moveTo(s.x, base + 9 * s.k); c.lineTo(s.x + s.w, base + 9 * s.k); c.stroke();
    ground(c, th, s);
    c.restore();
  }
  // 町ごとの遠い景色（横いっぱい）。原点の高さ＝地面
  function far(c, th, s) {
    const k = s.k, x0 = s.x, w = s.w;
    c.fillStyle = th.roof;
    if (th.shape === 'temple') {                        // 杉の森
      for (let x = 0, i = 0; x < w + 20; x += 17 * k, i++) { const h = (70 + (i * 37) % 60) * k; shape(c, [x0 + x - 13 * k, 0, x0 + x, -h, x0 + x + 13 * k, 0]); }
    } else if (th.shape === 'slope') {                  // 片側に高い丘
      shape(c, [x0, 0, x0, -170 * k, x0 + w * 0.45, -96 * k, x0 + w, -18 * k, x0 + w, 0]);
    } else if (th.shape === 'windmill') {               // なだらかな丘
      for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x0 + w * (0.15 + i * 0.36), 8, w * 0.3, (62 + i % 2 * 34) * k, 0, 0, TAU); c.fill(); }
    } else if (th.shape === 'mirror' || th.shape === 'lighthouse') {   // 水平線
      c.fillStyle = th.shape === 'mirror' ? '#4a7c94' : '#3a4a80'; c.fillRect(x0, -58 * k, w, 70 * k);
      c.fillStyle = 'rgba(220,235,255,0.4)'; for (let i = 0; i < 22; i++) c.fillRect(x0 + (i * 0.618 % 1) * w, (-54 + (i * 13 % 46)) * k, (14 + i % 4 * 9) * k, 1.5 * k);
    } else if (th.shape === 'stall' || th.shape === 'drum') {          // 旗を渡した綱
      const flags = th.shape === 'stall' ? ['#c9a27c', '#8f9a8a', '#a88490', '#b5ac8c'] : ['#b08a7c', '#d0c4b4'];
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 22; i++) { const u = (i + 0.5) / 22, x = x0 + w * u, y = (-118 - r * 42 + Math.sin(u * Math.PI) * 34) * k; c.fillStyle = flags[(i + r) % flags.length]; shape(c, [x - 6 * k, y, x + 6 * k, y, x, y + 14 * k]); }
      }
    } else if (th.shape === 'capital') {                // 塔と楼門が重なる都
      for (let x = 0, i = 0; x < w; x += 46 * k, i++) { const h = (50 + (i * 29) % 74) * k; c.fillStyle = th.wall; c.fillRect(x0 + x + 6 * k, -h, 30 * k, h); c.fillStyle = th.roof; HOUSES.temple(c, x0 + x - 2 * k, -h, 46 * k, k * 0.8); c.fillStyle = '#e8c48c'; for (let j = 0; j < 3; j++) c.fillRect(x0 + x + (12 + j * 8) * k, -h + 10 * k, 3 * k, 4 * k); }
    } else {                                            // 林
      for (let x = 0, i = 0; x < w + 20; x += 34 * k, i++) { c.beginPath(); c.arc(x0 + x, -6 * k, (24 + (i * 17) % 16) * k, 0, TAU); c.fill(); }
    }
  }
  // odd＝家の高さをずらす数（奥の家並みを、手前と違う形にする）
  function houses(c, th, s, odd) {
    const step = 58 * s.k, n = Math.ceil(s.w / step) + 1;
    for (let i = 0; i < n; i++) {
      const x = s.x + i * step, slope = th.shape === 'slope' ? (n - i) * 5 * s.k : 0;
      const h = (20 + (i * 13 + odd * 5) % 18) * s.k + slope, y = s.base + 10 * s.k - h, w = step * 0.8, x1 = x + step * 0.1;
      c.fillStyle = th.wall; c.fillRect(x1, y, w, h + 4);
      c.fillStyle = th.roof;
      (HOUSES[th.shape] || HOUSES.plain)(c, x, y, step, s.k);
      if (odd && i % 2) continue;
      c.fillStyle = 'rgba(255,190,110,0.22)'; c.fillRect(x + step * 0.36, y + 4 * s.k, 13 * s.k, 13 * s.k);   // 窓の灯と、にじみ
      c.fillStyle = 'rgba(255,214,150,0.85)'; c.fillRect(x + step * 0.4, y + 7 * s.k, 8 * s.k, 7 * s.k);
      c.fillStyle = th.wall; c.fillRect(x + step * 0.4 + 3.5 * s.k, y + 7 * s.k, 1 * s.k, 7 * s.k);
    }
  }
  function shape(c, pts) { c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); }
  // 屋根。x,y=左端と軒の高さ、w=1軒の幅
  const HOUSES = {
    plain: function (c, x, y, w, k) { shape(c, [x, y, x + w / 2, y - 15 * k, x + w, y]); },
    stall: function (c, x, y, w, k) {   // 日よけの縞
      const a = c.globalAlpha;
      for (let i = 0; i < 6; i++) { c.globalAlpha = a * (i % 2 ? 1 : 0.65); shape(c, [x + w * i / 6, y + 4 * k, x + w * (i + 1) / 6, y + 4 * k, x + w * (0.12 + 0.76 * (i + 1) / 6), y - 12 * k, x + w * (0.12 + 0.76 * i / 6), y - 12 * k]); }
      c.globalAlpha = a;
    },
    slope: function (c, x, y, w, k) { shape(c, [x, y + 4 * k, x + w * 0.2, y - 18 * k, x + w, y - 2 * k]); },
    temple: function (c, x, y, w, k) { c.beginPath(); c.moveTo(x - 4 * k, y + 2 * k); c.quadraticCurveTo(x + w * 0.35, y - 2 * k, x + w / 2, y - 22 * k); c.quadraticCurveTo(x + w * 0.65, y - 2 * k, x + w + 4 * k, y + 2 * k); c.fill(); },
    lighthouse: function (c, x, y, w, k) { shape(c, [x + 4 * k, y, x + w - 4 * k, y, x + w - 10 * k, y - 9 * k, x + 10 * k, y - 9 * k]); },
    mirror: function (c, x, y, w, k) { shape(c, [x, y, x + w * 0.2, y - 17 * k, x + w * 0.8, y - 17 * k, x + w, y]); c.fillRect(x + w * 0.3, y - 20 * k, w * 0.4, 4 * k); },
    drum: function (c, x, y, w, k) { shape(c, [x - 2 * k, y, x + w * 0.3, y - 12 * k, x + w / 2, y - 22 * k, x + w * 0.7, y - 12 * k, x + w + 2 * k, y]); c.fillRect(x + 2 * k, y - 34 * k, 2 * k, 34 * k); c.globalAlpha *= 0.8; c.fillRect(x + 4 * k, y - 34 * k, 9 * k, 22 * k); c.globalAlpha /= 0.8; },   // のぼり旗
    hill: function (c, x, y, w, k) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 30 * k, x + w, y); c.fill(); },
    capital: function (c, x, y, w, k) { HOUSES.temple(c, x, y, w, k); HOUSES.temple(c, x + w * 0.2, y - 15 * k, w * 0.6, k * 0.7); },
    windmill: function (c, x, y, w, k) { c.beginPath(); c.arc(x + w / 2, y, w * 0.45, Math.PI, 0); c.fill(); }
  };
  // 目印。原点＝町の中央の地面、上がマイナス。高さ 200 くらいまで
  const LANDMARKS = {
    river: function (c) {   // 太鼓橋
      c.strokeStyle = '#8c5448'; c.lineWidth = 10; c.beginPath(); c.arc(0, 60, 130, Math.PI * 1.17, Math.PI * 1.83); c.stroke();
      c.lineWidth = 4; for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 30, -62 + i * i * 5); c.lineTo(i * 30, -86 + i * i * 5); c.stroke(); }
      c.beginPath(); c.arc(0, 36, 130, Math.PI * 1.17, Math.PI * 1.83); c.stroke();
    },
    hill: function (c, t) { c.fillStyle = t.wall; c.beginPath(); c.ellipse(-70, 30, 170, 110, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(110, 30, 130, 80, 0, 0, TAU); c.fill(); c.fillStyle = t.roof; c.beginPath(); c.arc(-70, -100, 26, 0, TAU); c.fill(); c.fillRect(-74, -90, 8, 30); },
    stall: function (c, t) {   // 市場の大屋根とのれん
      c.fillStyle = t.roof; shape(c, [-120, -60, -84, -108, 84, -108, 120, -60]);
      c.fillStyle = t.wall; c.fillRect(-104, -60, 208, 70);
      c.fillStyle = t.color; for (let i = 0; i < 5; i++) c.fillRect(-96 + i * 40, -60, 32, 30);
    },
    slope: function (c, t) {   // 坂道に並ぶ家
      c.fillStyle = t.land; shape(c, [-200, 10, -200, -130, 200, 10]);
      for (let i = 0; i < 4; i++) { const x = -160 + i * 84, y = -116 + i * 30; c.fillStyle = t.wall; c.fillRect(x, y - 26, 52, 40); c.fillStyle = t.roof; shape(c, [x - 8, y - 26, x + 26, y - 52, x + 60, y - 26]); }
    },
    temple: function (c, t) {   // 五重の塔と鐘
      c.fillStyle = t.land; shape(c, [-190, 10, -60, -110, 60, -110, 190, 10]);
      for (let i = 0; i < 3; i++) { c.fillStyle = t.wall; c.fillRect(-34 + i * 5, -140 - i * 30, 68 - i * 10, 34); c.fillStyle = t.roof; HOUSES.temple(c, -58 + i * 7, -138 - i * 30, 116 - i * 14, 1); }
      c.fillStyle = '#2c4a3c'; shape(c, [-170, 0, -146, -100, -122, 0]); shape(c, [122, 0, 146, -100, 170, 0]);
    },
    mirror: function (c, t) {   // 鳥居と、水に映る月
      c.fillStyle = t.roof; c.fillRect(-60, -96, 12, 100); c.fillRect(48, -96, 12, 100); c.fillRect(-84, -112, 168, 14); c.fillRect(-66, -82, 132, 9);
      c.fillStyle = 'rgba(220,230,240,0.75)'; c.beginPath(); c.arc(120, -150, 26, 0, TAU); c.fill();
    },
    drum: function (c, t) {   // やぐらと大太鼓
      c.strokeStyle = t.wall; c.lineWidth = 9; c.beginPath(); c.moveTo(-74, 10); c.lineTo(-50, -96); c.moveTo(74, 10); c.lineTo(50, -96); c.moveTo(-68, -20); c.lineTo(56, -66); c.moveTo(68, -20); c.lineTo(-56, -66); c.stroke();
      c.fillStyle = t.roof; shape(c, [-80, -150, 0, -186, 80, -150]); c.fillRect(-66, -98, 132, 10);
      c.beginPath(); c.arc(0, -122, 28, 0, TAU); c.fillStyle = '#b09a86'; c.fill(); c.lineWidth = 6; c.strokeStyle = t.roof; c.stroke();
    },
    lighthouse: function (c, t) {
      c.fillStyle = t.land; c.beginPath(); c.ellipse(40, 10, 170, 50, 0, 0, TAU); c.fill();
      c.fillStyle = '#c4c2d4'; shape(c, [12, -20, 22, -160, 58, -160, 68, -20]); c.fillStyle = t.roof; c.fillRect(17, -110, 46, 22); c.fillRect(16, -66, 50, 22);
      c.fillStyle = '#ffe9b8'; c.fillRect(24, -182, 32, 22); c.fillStyle = t.roof; shape(c, [16, -182, 40, -204, 64, -182]);
      c.fillStyle = 'rgba(255,233,184,0.16)'; shape(c, [26, -171, -230, -220, -230, -150]);
    },
    windmill: function (c, t) {
      [[-80, 0.8], [70, 1]].forEach(function (q) {
        c.save(); c.translate(q[0], 0); c.scale(q[1], q[1]);
        c.fillStyle = t.wall; shape(c, [-26, 8, -15, -110, 15, -110, 26, 8]); c.fillStyle = t.roof; shape(c, [-22, -108, 0, -136, 22, -108]);
        if (t.still) { c.fillStyle = '#cdd8d0'; for (let i = 0; i < 4; i++) { c.save(); c.translate(0, -112); c.rotate(i * TAU / 4 + 0.4); c.fillRect(-4, -74, 22, 66); c.restore(); } }   // 羽根（試合中は LIVE が回す）
        c.restore();
      });
    },
    capital: function (c, t) {   // 高い塔
      for (let i = 0; i < 5; i++) { const w = 96 - i * 13, y = -20 - i * 34; c.fillStyle = t.wall; c.fillRect(-w / 2 + 12, y - 26, w - 24, 36); c.fillStyle = t.roof; HOUSES.temple(c, -w / 2 - 8, y - 22, w + 16, 1); c.fillStyle = 'rgba(255,208,140,0.8)'; c.fillRect(-8, y - 12, 16, 12); }
      c.fillStyle = t.roof; c.fillRect(-3, -230, 6, 40);
    }
  };
  // 地面の模様（川・湖・海・石段）
  function ground(c, th, s) {
    const k = s.k, y0 = s.base + (s.bottom - s.base) * (WATER[th.shape] || 0.62);
    c.strokeStyle = 'rgba(200,220,255,0.16)'; c.lineWidth = 2;
    if (WATER[th.shape]) {
      c.fillStyle = th.shape === 'mirror' ? 'rgba(54,104,130,0.75)' : 'rgba(40,70,110,0.6)'; c.fillRect(s.x, y0, s.w, s.bottom - y0);
      if (th.shape === 'mirror') {                      // 逆さの町
        c.save(); c.beginPath(); c.rect(s.x, y0, s.w, s.bottom - y0); c.clip();
        c.globalAlpha = 0.5; c.translate(0, y0 + s.base + 10 * k); c.scale(1, -1); houses(c, th, s, 0); c.restore();
      }
      for (let r = 0; r < 4; r++) { c.beginPath(); for (let x = 0; x <= s.w; x += 12) c.lineTo(s.x + x, y0 + 10 + r * 16 * k + Math.sin(x * 0.08 + r * 2) * 3); c.stroke(); }
    } else if (th.shape === 'temple' || th.shape === 'slope') {
      for (let r = 0; r < 4; r++) { c.beginPath(); c.moveTo(s.x, y0 + r * 14 * k); c.lineTo(s.x + s.w, y0 + r * 14 * k + (th.shape === 'slope' ? 14 : 0)); c.stroke(); }
    }
  }
  // 横長の対戦の、まん中の山
  function mountain(c, x0, x1, bottom) {
    const m = (x0 + x1) / 2;
    c.fillStyle = 'rgba(16,21,47,0.94)';
    c.beginPath(); c.moveTo(x0 - 2, bottom); c.lineTo(x0 - 2, 400); c.quadraticCurveTo(m - 14, 360, m - 7, 240); c.lineTo(m + 7, 240); c.quadraticCurveTo(m + 14, 360, x1 + 2, 400); c.lineTo(x1 + 2, bottom); c.fill();
    c.fillStyle = 'rgba(52,62,110,0.6)'; c.beginPath(); c.moveTo(m + 7, 240); c.quadraticCurveTo(m + 14, 360, x1 + 2, 400); c.lineTo(x1 + 2, 440); c.quadraticCurveTo(m + 4, 380, m + 2, 240); c.fill();   // 月明かりの側
    c.fillStyle = '#c9d2ec'; c.beginPath(); c.moveTo(m - 7, 240); c.lineTo(m + 7, 240); c.lineTo(m + 11, 278); c.lineTo(m + 5, 268); c.lineTo(m, 284); c.lineTo(m - 5, 268); c.lineTo(m - 11, 278); c.fill();   // 雪
    c.fillStyle = '#0c1026';                                                                                                             // ふもとの杉
    for (let i = 0; i < 5; i++) { const x = x0 + 4 + i * (x1 - x0 - 8) / 4, h = 34 + (i * 17) % 22; c.beginPath(); c.moveTo(x - 10, 470); c.lineTo(x, 470 - h); c.lineTo(x + 10, 470); c.fill(); }
  }

  // ===== 動く景色（毎コマ描くので、少しだけ）=====
  // 原点＝町の中央の地面（LANDMARKS と同じ）。t＝時計
  const LIVE = {
    windmill: function (c, t) {
      c.fillStyle = 'rgba(205,216,208,0.5)';
      [[-80, 0.8, 1], [70, 1, -0.8]].forEach(function (q) { c.save(); c.translate(q[0], -112 * q[1]); c.rotate(t * q[2]); for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.fillRect(-4, -74 * q[1], 20 * q[1], 66 * q[1]); } c.restore(); });
    },
    lighthouse: function (c, t) {                       // 光の帯が、ゆっくりまわる
      const a = Math.sin(t * 0.5) * 0.5 - Math.PI / 2;
      c.fillStyle = 'rgba(255,233,184,0.1)';
      for (let s = 0; s < 2; s++) { c.save(); c.translate(40, -171); c.rotate(a + s * Math.PI * 0.75); shape(c, [0, -5, 330, -44, 330, 44, 0, 5]); c.restore(); }
      c.fillStyle = 'rgba(255,240,200,0.8)'; c.beginPath(); c.arc(40, -171, 8, 0, TAU); c.fill();
    },
    drum: function (c, t) {                             // 太鼓をたたく
      const b = Math.pow(Math.max(0, Math.sin(t * 4)), 6);
      c.strokeStyle = 'rgba(255,220,170,' + (0.35 * b).toFixed(2) + ')'; c.lineWidth = 3; c.beginPath(); c.arc(0, -122, 32 + b * 14, 0, TAU); c.stroke();
    },
    temple: function (c, t) {                           // ほたる
      c.fillStyle = 'rgba(214,240,150,0.7)';
      for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(Math.sin(t * 0.3 + i * 2.1) * 190, -16 - Math.abs(Math.sin(t * 0.4 + i)) * 70, 1.2 + Math.sin(t * 2 + i) * 0.8 + 0.8, 0, TAU); c.fill(); }
    },
    capital: function (c, t) {                          // 大通りの提灯
      for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(255,196,120,' + (0.5 + 0.2 * Math.sin(t * 2 + i)).toFixed(2) + ')'; c.beginPath(); c.ellipse((i - 5.5) * 36, -54 + Math.abs(i - 5.5) * 3 + Math.sin(t * 1.5 + i) * 2, 5, 7, 0, 0, TAU); c.fill(); }
    },
    stall: function (c, t) {                            // のれんがゆれる
      c.fillStyle = 'rgba(235,205,175,0.45)';
      for (let i = 0; i < 5; i++) { const w = Math.sin(t * 2 + i) * 4; shape(c, [-96 + i * 40, -60, -64 + i * 40, -60, -64 + i * 40 + w, -30, -96 + i * 40 + w, -30]); }
    },
    slope: function (c, t) {                            // 坂をころがる玉
      const u = t * 0.16 % 1; c.fillStyle = 'rgba(226,214,180,0.7)'; c.beginPath(); c.arc(-190 + u * 370, -134 + u * 128 - Math.abs(Math.sin(u * 22)) * 12, 8, 0, TAU); c.fill();
    },
    mirror: function (c, t) {                           // 湖のきらめき
      c.fillStyle = 'rgba(220,240,255,0.5)';
      for (let i = 0; i < 10; i++) c.fillRect((i - 5) * 42 + Math.sin(t + i) * 10, -46 + (i * 17) % 40, 16 + Math.sin(t * 2 + i) * 8, 1.6);
    }
  };
  function live(c, stage, calm) {
    const t = calm ? 0 : time;
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i], f = LIVE[s.theme.shape], q = WATER[s.theme.shape];
      c.save();
      if (f) {
        c.save(); c.beginPath(); c.rect(s.x, s.base - 320 * s.k, s.w, 320 * s.k); c.clip();
        c.translate(s.x + s.w / 2, s.base + 6); c.scale(s.lk || s.k, s.lk || s.k); c.globalAlpha = 0.7; f(c, t);
        c.restore();
      }
      if (q) {                                          // 水面のゆらめき
        const y0 = s.base + (s.bottom - s.base) * q;
        c.fillStyle = 'rgba(255,220,170,0.16)';
        for (let n = 0; n < 12; n++) { const w = (22 + (n * 11) % 20) * s.k; c.fillRect(s.x + (n * 0.618 % 1) * Math.max(1, s.w - w) + Math.sin(t * 1.2 + n) * 5, y0 + 6 + (n * 0.377 % 1) * (s.bottom - y0 - 10), w, 2); }
      }
      c.restore();
    }
  }

  function draw(ctx, stage, dt) {
    time += dt;
    if (stage !== now) { prev = now; now = stage; fade = prev < 0 ? 1 : 0; }
    fade = Math.min(1, fade + dt / FADE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fade < 1 && prev >= 0) { ctx.drawImage(skyLayer(prev), 0, 0); ctx.globalAlpha = fade; }
    ctx.drawImage(skyLayer(now), 0, 0);
    ctx.globalAlpha = 1;
    if (fade >= 1) for (const k in skies) if (+k !== now) delete skies[k];   // 使わない空は捨てる
    ctx.drawImage(landLayer(), 0, 0);
  }
  // 町の上の提灯の列と、風の旗。alarm＝残り1組（赤い提灯）
  function decor(c, T, stage, alarm, calm) {
    if (stage < 1 && !alarm) return;
    const n = 7, y = T.top + 2, beat = alarm && !calm ? 0.75 + 0.25 * Math.sin(time * 5) : 1;
    c.globalAlpha = beat;
    c.strokeStyle = 'rgba(20,16,34,0.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(T.x, y - 8 * T.k); c.quadraticCurveTo(T.x + T.w / 2, y + 4 * T.k, T.x + T.w, y - 8 * T.k); c.stroke();   // 提灯の綱
    c.fillStyle = alarm ? 'rgba(230,80,60,0.2)' : 'rgba(255,190,110,0.16)';
    for (let i = 0; i < n; i++) { c.beginPath(); c.arc(T.x + T.w * (i + 0.5) / n, y + Math.sin((i + 0.5) / n * Math.PI) * 5 * T.k, 13 * T.k, 0, TAU); c.fill(); }   // 灯りのにじみ
    for (let i = 0; i < n; i++) {
      const x = T.x + T.w * (i + 0.5) / n, sway = stage >= 3 ? Math.sin(time * 3 + i) * 3 : 0, yy = y + Math.sin((i + 0.5) / n * Math.PI) * 5 * T.k;
      c.fillStyle = alarm ? '#d8463c' : '#c89a64';
      c.beginPath(); c.ellipse(x + sway, yy, 5.5 * T.k, 7 * T.k, 0, 0, TAU); c.fill();
      c.fillStyle = '#2a2030'; c.fillRect(x + sway - 3 * T.k, yy - 8 * T.k, 6 * T.k, 2 * T.k); c.fillRect(x + sway - 3 * T.k, yy + 6 * T.k, 6 * T.k, 2 * T.k);
      c.fillStyle = 'rgba(255,240,200,0.5)'; c.fillRect(x + sway - 1 * T.k, yy - 5 * T.k, 2 * T.k, 10 * T.k);
    }
    c.globalAlpha = 1;
    if (stage < 3) return;
    c.fillStyle = 'rgba(200,200,215,0.45)';   // のぼり旗
    for (let i = 0; i < 2; i++) {
      const x = i ? T.x + T.w - 6 : T.x + 6, d = i ? -1 : 1, w = Math.sin(time * 5 + i) * 4;
      c.beginPath(); c.moveTo(x, T.sky - 70 * T.k); c.quadraticCurveTo(x + d * 14, T.sky - 60 * T.k + w, x + d * 24, T.sky - 66 * T.k + w); c.lineTo(x + d * 22, T.sky - 36 * T.k + w); c.lineTo(x, T.sky - 34 * T.k); c.fill();
    }
  }
  // 小さな円の中に町の見本（地図・きせかえ）
  function medal(c, theme, x, y, r, dark) {
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
    const g = c.createLinearGradient(0, y - r, 0, y + r); g.addColorStop(0, '#26305c'); g.addColorStop(1, '#6a4f6c');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    c.translate(x, y + r * 0.7); c.scale(r / 135, r / 135);
    (LANDMARKS[theme.shape] || LANDMARKS.river)(c, Object.assign({ still: true }, theme));
    c.fillStyle = theme.land; c.fillRect(-300, 4, 600, 200);
    c.restore();
    if (dark) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = 'rgba(8,10,28,0.8)'; c.fill(); }
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.strokeStyle = dark ? 'rgba(255,255,255,0.25)' : theme.color; c.lineWidth = 3; c.stroke();
  }
  TH.Scenery = { set: set, draw: draw, live: live, glow: glow, waterAt: waterAt, decor: decor, mountain: mountain, medal: medal, time: function () { return time; } };
})(window);
