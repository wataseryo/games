/*
 * paint.js — 絵の部品（文字・角丸・玉・炎・星・矢印・ボタン）。どの画面からも使う。
 * どの関数も、最初の引数 c は描く先の CanvasRenderingContext2D。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, TAU = Math.PI * 2;
  const FONT = '"Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';

  // 玉の色（添字＝色番号）。clear＝「色をはっきり」
  const BALLS = {
    normal: { fill: ['#3a4468', '#ff5a52', '#3f96ff', '#ffcf33'], dark: ['#222a48', '#a81f22', '#1450a8', '#b07a00'], size: 1 },
    clear: { fill: ['#3a4468', '#ff6a2b', '#2b7de9', '#fff0a0'], dark: ['#222a48', '#7a2400', '#06285c', '#7a6400'], size: 1.15 }
  };
  let look = BALLS.normal;
  const BALL_R = [0, 13, 18, 23, 28];
  const COL = {
    gold: '#ffe9a0', fire: '#ffb02e', grow: '#6fe08a', star: '#ffe04d', bad: '#ff6b5e', rain: '#a9ccff',
    pale: '#cbd3f5', panel: 'rgba(14,17,48,0.94)', hot: '#d9532c', sides: ['#ff8a5c', '#7aa2ff']
  };

  function label(c, str, x, y, size, color, align, noOutline) {
    c.font = '800 ' + size + 'px ' + FONT;
    c.textAlign = align || 'center'; c.textBaseline = 'middle';
    if (!noOutline) {
      c.lineJoin = 'round'; c.lineWidth = size * 0.26; c.strokeStyle = 'rgba(8,10,30,0.9)';
      c.strokeText(str, x, y);
    }
    c.fillStyle = color; c.fillText(str, x, y);
  }
  // 幅 maxW に収まるよう、文字を小さくして書く
  function labelFit(c, str, x, y, size, color, maxW, align, noOutline) {
    c.font = '800 ' + size + 'px ' + FONT;
    const w = c.measureText(str).width;
    label(c, str, x, y, w > maxW ? size * maxW / w : size, color, align, noOutline);
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }
  function box(c, x, y, w, h, r, fill, stroke, lw) {
    rr(c, x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.stroke(); }
  }
  function pill(c, x, y, w, h, fill, str, size, color) {
    box(c, x - w / 2, y - h / 2, w, h, h / 2, fill);
    labelFit(c, str, x, y + 1, size, color, w - 8, 'center', true);
  }
  // 玉: 赤＝丸、青＝三角、黄＝四角
  function ball(c, color, x, y, r0) {
    const r = r0 * look.size;
    c.beginPath();
    if (color === 2) { c.moveTo(x, y - r * 1.12); c.lineTo(x + r * 1.1, y + r * 0.85); c.lineTo(x - r * 1.1, y + r * 0.85); c.closePath(); }
    else if (color === 3) c.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    else c.arc(x, y, r, 0, TAU);
    c.fillStyle = look.fill[color]; c.fill();
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, r * 0.16); c.strokeStyle = '#fff'; c.stroke();
    c.fillStyle = look.dark[color];
    c.beginPath(); c.arc(x, y + (color === 2 ? r * 0.2 : 0), r * 0.3, 0, TAU); c.fill();
  }
  function flame(c, x, y, r, time) {
    const f = r * (1 + Math.sin(time * 22) * 0.14);
    c.fillStyle = '#ff6a1f'; drop(c, x, y, f);
    c.fillStyle = '#ffe36b'; drop(c, x, y + f * 0.2, f * 0.55);
  }
  function drop(c, x, y, r) {
    c.beginPath(); c.moveTo(x, y - r * 1.4);
    c.bezierCurveTo(x + r * 1.2, y - r * 0.2, x + r, y + r, x, y + r);
    c.bezierCurveTo(x - r, y + r, x - r * 1.2, y - r * 0.2, x, y - r * 1.4);
    c.fill();
  }
  function star(c, x, y, r, color, stroke) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r;
      c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath(); c.fillStyle = color; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  }
  function arrow(c, x, y, angle, size, color) {
    c.save(); c.translate(x, y); c.rotate(angle);
    c.beginPath(); c.moveTo(-size, -size * 0.35); c.lineTo(0, -size * 0.35); c.lineTo(0, -size * 0.85); c.lineTo(size, 0);
    c.lineTo(0, size * 0.85); c.lineTo(0, size * 0.35); c.lineTo(-size, size * 0.35); c.closePath();
    c.strokeStyle = 'rgba(40,20,0,0.9)'; c.lineWidth = 3; c.stroke();
    c.fillStyle = color; c.fill();
    c.restore();
  }
  // 花丸
  function hanamaru(c, x, y, r, gold) {
    c.save(); c.strokeStyle = gold ? '#ffd23f' : '#ff9a8a'; c.lineWidth = r * 0.14; c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i <= 64; i++) { const a = i / 64 * TAU * 2, q = r * (0.15 + 0.45 * i / 64); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.stroke();
    c.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.moveTo(x + Math.cos(a - 0.39) * r * 0.66, y + Math.sin(a - 0.39) * r * 0.66); c.quadraticCurveTo(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 1.15, x + Math.cos(a + 0.39) * r * 0.66, y + Math.sin(a + 0.39) * r * 0.66); }
    c.stroke(); c.restore();
  }
  // 提灯（中に1文字）。rx, ry＝半径、tilt＝ゆれ、lit＝灯っている
  function lantern(c, str, x, y, rx, ry, tilt, lit, fill) {
    c.save(); c.translate(x, y - ry - 12); c.rotate(tilt || 0); c.translate(0, ry + 12);
    c.strokeStyle = '#2a1c22'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -ry - 14); c.lineTo(0, -ry); c.stroke();
    if (lit) { c.fillStyle = 'rgba(255,176,90,0.16)'; c.beginPath(); c.ellipse(0, 0, rx * 1.5, ry * 1.4, 0, 0, TAU); c.fill(); }
    c.fillStyle = lit ? fill || '#d2573c' : '#5a4550'; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fill();
    if (lit) { c.fillStyle = 'rgba(255,214,150,0.35)'; c.beginPath(); c.ellipse(0, ry * 0.1, rx * 0.72, ry * 0.75, 0, 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(60,16,16,0.35)'; c.lineWidth = 1.5; c.beginPath();      // ひご
    for (let i = -2; i <= 2; i++) { const q = i * ry * 0.32, w = rx * Math.sqrt(Math.max(0, 1 - i * i * 0.1024)); c.moveTo(-w, q); c.quadraticCurveTo(0, q + ry * 0.1, w, q); }
    c.stroke();
    c.fillStyle = '#2a1c22'; c.fillRect(-rx * 0.45, -ry - 3, rx * 0.9, ry * 0.16); c.fillRect(-rx * 0.45, ry - ry * 0.1, rx * 0.9, ry * 0.16);
    if (str) labelFit(c, str, 0, 2, ry * 1.1, '#fff6dc', rx * 1.7);
    c.restore();
  }
  // 横にわたした綱（提灯をつるす）
  function rope(c, x0, x1, y, sag) { c.strokeStyle = '#3a2a30'; c.lineWidth = 4; c.beginPath(); c.moveTo(x0, y); c.quadraticCurveTo((x0 + x1) / 2, y + sag, x1, y); c.stroke(); }
  function keyCap(c, k, x, y) {
    box(c, x - 10, y - 10, 20, 20, 4, 'rgba(255,255,255,0.9)');
    label(c, k, x, y + 1, 14, '#222', 'center', true);
  }
  // メニューのボタン。b: { label, sub, x, y, w, h, color, size, off, draw(c, b) }
  // bare＝枠を描かない（draw が自分で全部描く）
  function button(c, b, focused) {
    if (!b.bare) {
      box(c, b.x, b.y + 5, b.w, b.h, 14, 'rgba(0,0,0,0.35)');                        // 影
      box(c, b.x, b.y, b.w, b.h, 14, b.off ? 'rgba(20,24,50,0.7)' : b.color || 'rgba(24,29,72,0.9)');
      if (!b.off) box(c, b.x + 5, b.y + 4, b.w - 10, b.h * 0.38, 11, 'rgba(255,255,255,0.09)');   // 照り
      if (focused) box(c, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 17, null, 'rgba(255,233,160,0.55)', 4);
      box(c, b.x, b.y, b.w, b.h, 14, null, focused ? '#fff' : 'rgba(255,233,200,0.4)', focused ? 4 : 2);
    }
    if (b.draw) { b.draw(c, b, focused); return; }
    const x = b.x + b.w / 2, y = b.y + b.h / 2, size = b.size || 24;
    labelFit(c, b.label, x, y - (b.sub ? size * 0.5 : 0), size, b.off ? '#8a90b8' : '#fff', b.w - 16);
    if (b.sub) labelFit(c, b.sub, x, y + size * 0.75, 17, '#fff', b.w - 14, 'center', true);
  }
  function buttons(c, list, focus) { for (let i = 0; i < list.length; i++) button(c, list[i], i === focus); }
  // 試合中の丸いボタン（ポーズ・音）
  function icon(c, b, off) {
    const x = b.x + b.w / 2, y = b.y + b.h / 2;
    c.beginPath(); c.arc(x, y, 25, 0, TAU); c.fillStyle = 'rgba(10,12,34,0.75)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.stroke();
    if (b.id === 'pause') { c.fillStyle = '#fff'; c.fillRect(x - 9, y - 10, 6, 20); c.fillRect(x + 3, y - 10, 6, 20); return; }
    label(c, '♪', x, y, 25, off ? '#889' : '#fff', 'center', true);
    if (!off) return;
    c.strokeStyle = COL.bad; c.lineWidth = 4;
    c.beginPath(); c.moveTo(x - 14, y + 14); c.lineTo(x + 14, y - 14); c.stroke();
  }

  TH.Paint = {
    FONT: FONT, BALL_R: BALL_R, COL: COL, label: label, labelFit: labelFit, rr: rr, box: box, pill: pill, ball: ball, flame: flame,
    drop: drop, star: star, arrow: arrow, lantern: lantern, rope: rope, hanamaru: hanamaru, keyCap: keyCap, button: button, buttons: buttons, icon: icon,
    setClear: function (on) { look = on ? BALLS.clear : BALLS.normal; },
    ballColor: function (n) { return look.fill[n]; },
    ballDark: function (n) { return look.dark[n]; }
  };
})(window);
