/*
 * bosses.js — 親玉6体の絵。影だけで見分けられる形にする。
 *   Bosses.draw(c, info) … info: { look, x, y, k, hit, angry, pale, time, dir, color, nextColor, open, calm }
 *     look 0 もくもく / 1 のしのし / 2 おめかし / 3 ごろごろ / 4 からかさ / 5 総大将
 *     hit=当たった直後(1→0) / pale=体力の減り(0〜1。大きいほど薄い) / dir=向く方向(-1,0,1)
 *     color=前掛けの色番号 / nextColor=次の色 / open=傘が閉じている（攻撃が効く） / charge=雷をためている量(0〜1)
 * 大きさの目安: k=1 で、横 ±75・上 -50・下 +40。【artist へ】BODY の各関数を描き替えればよい。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const TAU = Math.PI * 2;

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function ell(c, x, y, a, b) { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, TAU); c.fill(); }
  function poly(c, p) { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); }

  const BODY = [
    function (c) { circle(c, 0, -4, 38); circle(c, -38, 8, 27); circle(c, 38, 8, 27); ell(c, 0, 18, 64, 20); },           // 丸
    function (c, q) {                                                                                                       // 足2本
      const st = Math.sin(q.time * 4) * 4; c.fillRect(-34, 18, 20, 24 + st); c.fillRect(14, 18, 20, 24 - st); ell(c, -28, 43 + st, 17, 7); ell(c, 28, 43 - st, 17, 7);
      circle(c, 0, -10, 36); circle(c, -34, 2, 26); circle(c, 34, 2, 26); ell(c, 0, 12, 58, 18);
    },
    function (c) { circle(c, 0, -4, 37); circle(c, -36, 8, 25); circle(c, 36, 8, 25); ell(c, 0, 18, 60, 20); circle(c, -20, -42, 15); circle(c, 20, -42, 15); },   // 髪飾りのお団子
    function (c) { circle(c, 0, 0, 36); circle(c, -38, 10, 26); circle(c, 38, 10, 26); ell(c, 0, 20, 64, 18); poly(c, [-30, -24, -52, -44, -40, -44, -56, -62, -20, -36]); poly(c, [30, -24, 52, -44, 40, -44, 56, -62, 20, -36]); },   // 稲妻の角
    function (c) { circle(c, 0, 8, 30); circle(c, -30, 16, 21); circle(c, 30, 16, 21); ell(c, 0, 24, 50, 15); },            // 傘の下の小柄な雲
    function (c) { circle(c, 0, 0, 42); circle(c, -44, 10, 30); circle(c, 44, 10, 30); ell(c, 0, 22, 74, 20); circle(c, -34, -36, 18); circle(c, 0, -46, 21); circle(c, 34, -36, 18); }   // 冠雲3つ
  ];
  const COLORS = ['#5a568c', '#4f647c', '#7a5580', '#5d4d86', '#41708a', '#6a4468'];
  const ANGRY = '#7c2c48', WEAK = 0.75;          // 怒った色／これより体力が減ると、へとへとの顔

  function draw(c, q) {
    const shake = q.calm ? 0 : Math.sin(q.time * 60) * q.hit * 7, step = q.look === 1 ? Math.abs(Math.sin(q.time * 4)) * 3 : 0;
    const breath = Math.sin(q.time * (q.angry ? 4 : 2)) * 0.02, hit = q.hit * 0.12;
    c.save(); c.translate(q.x + shake, q.y + Math.sin(q.time * 1.5) * 2 - q.hit * 5 - step); c.scale(q.k * (1 + breath + hit), q.k * (1 - breath - hit));
    c.globalAlpha = 1 - 0.3 * q.pale;
    if (BEHIND[q.look]) BEHIND[q.look](c, q);
    const flash = q.hit > 0.5;
    layer(c, q, 'rgba(230,225,255,0.5)', 1.07, 1.09, 0);          // 縁
    layer(c, q, flash ? '#d8d0f0' : '#2a2340', 1, 1, 0);          // 底の影
    layer(c, q, flash ? '#f4efff' : q.angry ? ANGRY : COLORS[q.look], 0.96, 0.93, -3);
    layer(c, q, 'rgba(255,255,255,0.1)', 0.78, 0.72, -10);        // てっぺんの照り
    if (q.charge > 0) sparks(c, q);
    if (q.color) apron(c, q);
    if (FRONT[q.look] && !(q.umbrella && !q.open)) FRONT[q.look](c, q);   // 傘をさすと、頭の飾りは隠れる
    if (q.look === 4 || q.umbrella) umbrella(c, q);
    face(c, q);
    if (q.angry) steam(c, q);
    c.restore();
  }
  function layer(c, q, color, sx, sy, dy) { c.save(); c.translate(0, dy); c.scale(sx, sy); c.fillStyle = color; BODY[q.look](c, q); c.restore(); }
  // 体より奥の飾り
  const BEHIND = {
    3: function (c, q) {                                          // 雷太鼓の輪。雷の前に光る
      c.strokeStyle = '#8a7a58'; c.lineWidth = 4; c.beginPath(); c.arc(0, 4, 62, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
      for (let i = 0; i < 5; i++) { const a = Math.PI * (1.1 + i * 0.2), x = Math.cos(a) * 62, y = 4 + Math.sin(a) * 62; c.fillStyle = '#6a4a3c'; circle(c, x, y, 12); c.fillStyle = q.charge > 0 ? '#ffe04d' : '#d8ccb4'; circle(c, x, y, 8); }
    },
    5: function (c) { c.fillStyle = '#d8b45c'; poly(c, [-8, -44, -54, -78, -26, -44]); poly(c, [8, -44, 54, -78, 26, -44]); }   // 兜の前立て
  };
  // 体より手前の飾り
  const FRONT = {
    0: function (c, q) {                                          // ねじり鉢巻き
      c.strokeStyle = '#e6e0d4'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(-32, -24); c.quadraticCurveTo(0, -32, 32, -24); c.stroke();
      c.strokeStyle = '#7a86a8'; c.lineWidth = 2; c.beginPath(); for (let i = -3; i <= 3; i++) { c.moveTo(i * 9 - 3, -24 - (9 - i * i) * 0.4); c.lineTo(i * 9 + 2, -31 - (9 - i * i) * 0.4); } c.stroke();
      c.strokeStyle = '#e6e0d4'; c.lineWidth = 5; c.beginPath(); c.moveTo(30, -25); c.lineTo(42, -36); c.moveTo(30, -25); c.lineTo(45, -25); c.stroke();
      c.fillStyle = 'rgba(230,230,250,0.4)'; const u = q.time * 0.5 % 1; circle(c, 56 + u * 10, -6 - u * 26, 4 + u * 5);   // 鼻息
    },
    1: function (c) { c.fillStyle = '#241c30'; ell(c, 0, -46, 12, 6); c.fillRect(-4, -58, 8, 12); ell(c, 0, -58, 9, 5); },   // まげ
    2: function (c) {                                             // 花かんざし
      [[-20, -44], [20, -44]].forEach(function (p) { c.fillStyle = '#e0b8c4'; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; circle(c, p[0] + Math.cos(a) * 6, p[1] + Math.sin(a) * 6, 4.5); } c.fillStyle = '#f0e0a8'; circle(c, p[0], p[1], 3.5); });
    },
    5: function (c) { c.fillStyle = '#3a2c44'; c.strokeStyle = '#d8b45c'; c.lineWidth = 3; c.beginPath(); c.moveTo(-34, -26); c.quadraticCurveTo(0, -42, 34, -26); c.lineTo(30, -20); c.quadraticCurveTo(0, -33, -30, -20); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#d8b45c'; circle(c, 0, -34, 7); }   // 兜
  };
  function sparks(c, q) {                                         // 雷をためる
    c.strokeStyle = '#ffe04d'; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + Math.floor(q.time * 6) * 0.7, r = 48 + 12 * q.charge, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.6; c.moveTo(x, y); c.lineTo(x * 1.15 + 5, y * 1.15 - 3); c.lineTo(x * 1.25 - 3, y * 1.25 + 3); c.lineTo(x * 1.4, y * 1.4); }
    c.stroke();
  }
  function steam(c, q) {
    for (let s = -1; s <= 1; s += 2) { const u = (q.time * 1.1 + (s + 1) * 0.25) % 1; c.fillStyle = 'rgba(255,235,230,' + (0.5 * (1 - u)).toFixed(2) + ')'; circle(c, s * (44 + u * 14), -26 - u * 22, 4 + u * 8); }
  }
  // 顔
  function face(c, q) {
    const dx = (q.dir || 0) * 12, y = q.look === 4 ? 6 : -8, hurt = q.hit > 0.35, weak = q.pale > WEAK, blink = (q.time * 0.31) % 1 > 0.96;
    c.lineCap = 'round'; c.strokeStyle = '#14102a'; c.lineWidth = 4;
    if (q.look === 4) { oneEye(c, dx, y, hurt, blink, q); return; }
    for (let s = -1; s <= 1; s += 2) {
      const x = s * 16 + dx;
      if (hurt) { c.beginPath(); c.moveTo(x + s * 7, y - 6); c.lineTo(x - s * 5, y); c.lineTo(x + s * 7, y + 6); c.stroke(); continue; }     // ＞＜
      if (blink) { c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x + 7, y); c.stroke(); continue; }
      c.fillStyle = q.angry ? '#ffb49a' : '#fff6d8'; c.beginPath(); c.ellipse(x, y, 9, q.look === 0 ? 6 : q.angry ? 6.5 : 8.5, s * -0.2, 0, TAU); c.fill();
      c.fillStyle = '#14102a'; circle(c, x + dx * 0.25 - s, y + (weak ? 2 : 0), q.angry ? 3 : 4);
      c.fillStyle = '#fff'; circle(c, x + dx * 0.25 - s - 1.4, y - 1.6, 1.2);
      if (q.look === 2) { c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 3; i++) { c.moveTo(x + s * (4 + i * 2.4), y - 7 + i * 2); c.lineTo(x + s * (8 + i * 3.4), y - 12 + i * 3); } c.stroke(); c.lineWidth = 4; }   // まつげ
      else if (q.look === 0 && !q.angry) { c.fillStyle = COLORS[0]; c.fillRect(x - 10, y - 8, 20, 6); }                                       // ねむそうなまぶた
      const bw = q.look === 1 || q.look === 5 ? 7 : 4;                                                                                        // まゆ
      if (q.look !== 2 || q.angry) { c.lineWidth = bw; c.beginPath(); if (weak) { c.moveTo(x + s * 11, y - 9); c.lineTo(x - s * 7, y - 15); } else if (q.angry || q.look !== 0) { c.moveTo(x + s * 12, y - 15); c.lineTo(x - s * 8, y - 9); } c.stroke(); c.lineWidth = 4; }
    }
    mouth(c, q, dx, y + 17, hurt, weak);
    if (q.look === 2) { c.fillStyle = 'rgba(255,150,150,0.4)'; circle(c, -32 + dx, y + 10, 7); circle(c, 32 + dx, y + 10, 7); }
    if (weak) sweat(c, q, y);
  }
  function mouth(c, q, x, y, hurt, weak) {
    if (q.color) return;                           // 前掛けに隠れる
    c.strokeStyle = '#14102a'; c.lineWidth = 4;
    if (hurt) { c.fillStyle = '#3a1428'; ell(c, x, y + 2, 9, 7); return; }
    c.beginPath();
    if (weak) { c.moveTo(x - 12, y + 3); c.quadraticCurveTo(x - 6, y - 3, x, y + 3); c.quadraticCurveTo(x + 6, y + 8, x + 12, y + 2); c.stroke(); return; }
    if (q.look === 0 && !q.angry) { c.arc(x, y - 4, 8, 0.3, Math.PI - 0.3); c.stroke(); return; }
    c.arc(x, y + 8, 13, Math.PI * 1.2, Math.PI * 1.8); c.stroke();       // への字
    if (q.look === 3 || q.look === 5) { c.fillStyle = '#fff6e0'; poly(c, [x - 11, y - 1, x - 5, y - 4, x - 8, y - 12]); poly(c, [x + 11, y - 1, x + 5, y - 4, x + 8, y - 12]); }   // きば
    if (q.look === 5) { c.lineWidth = 3; c.beginPath(); c.moveTo(x - 4, y - 6); c.quadraticCurveTo(x - 22, y - 8, x - 30, y + 3); c.moveTo(x + 4, y - 6); c.quadraticCurveTo(x + 22, y - 8, x + 30, y + 3); c.stroke(); }   // ひげ
  }
  // からかさ：大きな一つ目と、ぺろりと出した舌
  function oneEye(c, dx, y, hurt, blink, q) {
    if (hurt || blink) { c.beginPath(); c.moveTo(dx - 12, y); c.quadraticCurveTo(dx, y + 8, dx + 12, y); c.stroke(); }
    else {
      c.fillStyle = q.angry ? '#ffb49a' : '#fff6d8'; circle(c, dx, y, 13);
      c.fillStyle = '#14102a'; circle(c, dx * 1.3, y + 1, 6); c.fillStyle = '#fff'; circle(c, dx * 1.3 - 2, y - 2, 2);
    }
    c.fillStyle = '#3a1428'; ell(c, 0, y + 20, 11, 4);
    c.fillStyle = '#d88a90'; const w = Math.sin(q.time * 3) * 2; c.beginPath(); c.moveTo(-5, y + 20); c.quadraticCurveTo(-5 + w, y + 36, w, y + 36); c.quadraticCurveTo(5 + w, y + 36, 5, y + 20); c.fill();
    if (q.pale > WEAK) sweat(c, q, y);
  }
  function sweat(c, q, y) {
    c.fillStyle = '#a9ccff';
    for (let s = -1; s <= 1; s += 2) { const u = (q.time * 0.9 + (s + 1) * 0.3) % 1; circle(c, s * (40 + u * 8), y - 14 + u * 26, 3.5 * (1 - u * 0.5)); }
  }
  // 前掛け（大きな●▲■）。着替える前は、次の色がふちから見える
  function apron(c, q) {
    c.fillStyle = '#efe9dc'; TH.Paint.rr(c, -22, 4, 44, 36, 9); c.fill();
    if (q.nextColor) { c.strokeStyle = TH.Paint.ballColor(q.nextColor); c.lineWidth = 5; c.stroke(); TH.Paint.ball(c, q.nextColor, 40, 34, 9); }
    TH.Paint.ball(c, q.color, 0, 22, 12);
  }
  function umbrella(c, q) {
    c.strokeStyle = '#d8c8a8'; c.lineWidth = 4;
    if (q.open) {   // 閉じた傘を、わきに抱える
      c.save(); c.translate(52, 6); c.rotate(0.5); c.fillStyle = '#8a4a58'; poly(c, [-9, 26, 0, -44, 9, 26]); c.beginPath(); c.moveTo(0, 26); c.lineTo(0, 42); c.stroke(); c.restore();
      return;
    }
    c.beginPath(); c.moveTo(0, -60); c.lineTo(0, -50); c.stroke();
    c.fillStyle = '#8a4a58'; c.save(); c.translate(0, -6); c.beginPath(); c.moveTo(-82, 2); c.quadraticCurveTo(-60, -50, 0, -54); c.quadraticCurveTo(60, -50, 82, 2);
    for (let i = 0; i < 5; i++) { const x = 82 - i * 32.8; c.quadraticCurveTo(x - 16.4, -10, x - 32.8, 2); }
    c.fill(); c.strokeStyle = 'rgba(255,240,220,0.55)'; c.lineWidth = 2; c.stroke();
    c.strokeStyle = 'rgba(240,225,200,0.7)'; c.lineWidth = 5; c.beginPath(); c.moveTo(-62, -18); c.quadraticCurveTo(0, -42, 62, -18); c.stroke();   // 白い蛇の目
    c.strokeStyle = 'rgba(255,240,220,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -54); c.lineTo(-33, -4); c.moveTo(0, -54); c.lineTo(33, -4); c.stroke();
    c.restore();
  }
  TH.Bosses = { draw: draw };
})(window);
