/*
 * people.js — 人の絵。face＝花火師の顔、group＝お客さん1組、walker＝帰るお客さん。
 * 赤・青・黄の鮮やかな色は玉と花火だけのものなので、ここでは彩度を落とした色を使う。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const TAU = Math.PI * 2;
  const SKIN = '#f0cfae', INK = '#2a2238';

  function circle(c, x, y, r, color) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill(); }
  function arcLine(c, x, y, r, a, b, color, w) { c.beginPath(); c.arc(x, y, r, a, b); c.strokeStyle = color; c.lineWidth = w; c.stroke(); }
  function poly(c, pts, color) { c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fillStyle = color; c.fill(); }

  // ---------- 花火師の顔（半径 100 の大きさで描き、拡大縮小する）----------
  const HAIR = {
    river: function (c) { cap(c, '#4a3048'); poly(c, [-92, -38, 92, -38, 92, -66, -92, -66], '#d9906a'); },
    hill: function (c) { cap(c, '#3a4468'); circle(c, 0, -104, 30, '#3a4468'); },
    market: function (c) { circle(c, 0, -112, 38, '#5a3a3a'); cap(c, '#5a3a3a'); poly(c, [-96, -34, 96, -34, 92, -60, -92, -60], '#e6e0d0'); poly(c, [60, -70, 104, -100, 108, -56], '#e6e0d0'); },
    slope: function (c) { cap(c, '#6a5a48'); for (let i = -2; i <= 2; i++) poly(c, [i * 34 - 18, -84, i * 34, -124, i * 34 + 18, -84], '#6a5a48'); },
    temple: function (c) { circle(c, -100, 6, 24, SKIN); circle(c, 100, 6, 24, SKIN); circle(c, -34, -66, 6, '#c9a98a'); circle(c, 0, -74, 6, '#c9a98a'); circle(c, 34, -66, 6, '#c9a98a'); },
    drum: function (c) { cap(c, '#3a2c34'); poly(c, [-100, -30, 100, -30, 96, -62, -96, -62], '#c9c2b6'); circle(c, 92, -46, 22, '#c9c2b6'); },
    light: function (c) { poly(c, [-98, -34, 98, -34, 70, -96, 130, -120], '#7d7aa8'); circle(c, 132, -118, 20, '#d8d4ea'); poly(c, [-102, -24, 102, -24, 100, -50, -100, -50], '#d8d4ea'); },
    wind: function (c) { cap(c, '#4c6a5c'); poly(c, [70, -70, 190, -60, 120, -30, 200, 0, 96, 20], '#4c6a5c'); poly(c, [-98, -30, 98, -30, 98, -54, -98, -54], '#b0d0c0'); },
    capital: function (c) { circle(c, 0, -116, 46, '#2c2238'); circle(c, -84, -60, 36, '#2c2238'); circle(c, 84, -60, 36, '#2c2238'); cap(c, '#2c2238'); poly(c, [20, -120, 104, -156, 110, -144, 26, -106], '#d8b878'); circle(c, 108, -150, 16, '#d8b878'); }
  };
  function cap(c, color) { c.beginPath(); c.arc(0, -10, 102, Math.PI * 1.02, -0.06); c.quadraticCurveTo(0, -70, -100, -14); c.fillStyle = color; c.fill(); }
  const EXTRA = {
    slope: function (c) { c.fillStyle = '#6a5a48'; c.fillRect(-62, -34, 44, 14); c.fillRect(18, -34, 44, 14); },
    temple: function (c) { c.fillStyle = '#f2f0ea'; c.beginPath(); c.ellipse(-40, -30, 30, 11, 0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(40, -30, 30, 11, -0.3, 0, TAU); c.fill(); },
    drum: function (c) { c.beginPath(); c.arc(0, 26, 66, 0.1, Math.PI - 0.1); c.quadraticCurveTo(0, 60, 66, 30); c.fillStyle = '#3a2c34'; c.fill(); },
    capital: function (c) { circle(c, 0, -52, 7, '#c08a86'); }
  };
  // mood: 'normal' | 'happy' | 'sad' | 'sleep'
  function face(c, id, x, y, r, mood) {
    c.save(); c.translate(x, y); c.scale(r / 100, r / 100); c.lineCap = 'round';
    if (id === 'mirror') { head(c, -58, 14, 0.7, mood, twin('#4a6a80')); head(c, 58, 14, 0.7, mood, twin('#80586e')); }
    else head(c, 0, 0, 1, mood, function () { if (HAIR[id]) HAIR[id](c); if (EXTRA[id]) EXTRA[id](c); }, id);
    c.restore();
  }
  function twin(color) { return function (c) { cap(c, color); circle(c, 0, -108, 30, color); }; }
  function head(c, x, y, k, mood, hair) {
    c.save(); c.translate(x, y); c.scale(k, k);
    circle(c, 0, 0, 106, 'rgba(10,12,30,0.55)');
    circle(c, 0, 0, 98, SKIN);
    circle(c, -56, 34, 18, 'rgba(220,130,110,0.4)'); circle(c, 56, 34, 18, 'rgba(220,130,110,0.4)');
    if (mood === 'sleep') { arcLine(c, -38, 0, 16, 0.2, Math.PI - 0.2, INK, 7); arcLine(c, 38, 0, 16, 0.2, Math.PI - 0.2, INK, 7); }
    else if (mood === 'happy') { arcLine(c, -38, 8, 16, Math.PI + 0.2, -0.2, INK, 8); arcLine(c, 38, 8, 16, Math.PI + 0.2, -0.2, INK, 8); }
    else { circle(c, -38, 2, 11, INK); circle(c, 38, 2, 11, INK); }
    if (mood === 'sad') arcLine(c, 0, 72, 24, Math.PI + 0.4, -0.4, INK, 8);
    else if (mood === 'sleep') circle(c, 0, 52, 12, '#8a4a48');
    else arcLine(c, 0, 34, mood === 'happy' ? 34 : 26, 0.35, Math.PI - 0.35, INK, 8);
    if (hair) hair(c);
    c.restore();
  }

  // ---------- お客さん ----------
  // 1人。up＝見上げる・立ち上がる量(0〜1)、arms＝万歳(0〜1)
  // mood: '' ふだん / 'wow' 見とれる / 'joy' よろこぶ / 'fear' こわい / 'sad' しょんぼり
  let mood = '';
  function look(c, x, y, k) {
    const e = k * (mood === 'wow' || mood === 'joy' ? 1.2 : 1), dy = mood === 'wow' || mood === 'joy' ? -1.2 * k : mood === 'sad' ? 1 * k : 0;
    c.fillStyle = INK;
    c.beginPath(); c.arc(x - 2 * k, y + dy, 0.85 * e, 0, TAU); c.arc(x + 2 * k, y + dy, 0.85 * e, 0, TAU); c.fill();
    if (mood === 'wow' || mood === 'fear') circle(c, x, y + dy + 2.6 * k, (mood === 'wow' ? 1.3 : 0.9) * k, '#8a4038');
    else if (mood === 'joy') { c.beginPath(); c.arc(x, y + dy + 1.4 * k, 1.9 * k, 0, Math.PI); c.fillStyle = '#8a4038'; c.fill(); }
    if (mood === 'fear' || mood === 'sad') circle(c, x + 5 * k, y - 2 * k, 1.1 * k, '#a9ccff');
    else { circle(c, x - 3.4 * k, y + dy + 1.8 * k, 0.9 * k, 'rgba(225,120,100,0.55)'); circle(c, x + 3.4 * k, y + dy + 1.8 * k, 0.9 * k, 'rgba(225,120,100,0.55)'); }
  }
  function one(c, x, y, k, color, hair, up, arms) {
    const lift = up * 7 * k;
    c.fillStyle = color;
    c.beginPath(); c.moveTo(x - 8 * k, y); c.quadraticCurveTo(x - 8 * k, y - 13 * k - lift, x, y - 13 * k - lift); c.quadraticCurveTo(x + 8 * k, y - 13 * k - lift, x + 8 * k, y); c.fill();
    if (arms > 0.02) {
      c.strokeStyle = SKIN; c.lineWidth = 3 * k; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 6 * k, y - 9 * k - lift); c.lineTo(x - 11 * k, y - (9 + 16 * arms) * k - lift); c.moveTo(x + 6 * k, y - 9 * k - lift); c.lineTo(x + 11 * k, y - (9 + 16 * arms) * k - lift); c.stroke();
    }
    const hy = y - 18 * k - lift;
    circle(c, x, hy, 6 * k, hair);
    const fy = hy + (up > 0.1 ? 0.5 : 1.8) * k;
    circle(c, x, fy, 5 * k, SKIN);
    look(c, x, fy, k);
  }
  // 組ごとに形が違う: 0 親子 / 1 二人連れ / 2 老夫婦 / 3 子ども3人 / 4 犬を連れた人
  // pose: { up, arms, huddle, sad }（0〜1）、time＝動きの時計
  function group(c, kind, x0, y, k, pose) {
    const s = 1 - pose.huddle * 0.35, u = pose.up, a = pose.arms, t = pose.time || 0;
    const x = x0 + (pose.huddle && a < 0.05 ? Math.sin(t * 28 + kind) * 0.9 * k : 0);   // こわくて、ふるえる
    mood = pose.sad ? 'sad' : a > 0.05 ? 'joy' : pose.huddle ? 'fear' : u > 0.1 ? 'wow' : '';
    if (kind === 0) { one(c, x - 6 * k * s, y, k, '#7a6a80', '#3a3040', u, a); one(c, x + 7 * k * s, y, k * 0.65, '#9a8a70', '#4a3a34', u, a); }
    else if (kind === 1) { one(c, x - 8 * k * s, y, k * 0.92, '#8a6a72', '#33283a', u, a); one(c, x + 8 * k * s, y, k * 0.92, '#647488', '#2c2a38', u, a); }
    else if (kind === 2) { one(c, x - 8 * k * s, y, k * 0.82, '#6c7068', '#d8d6dc', u * 0.7, a); one(c, x + 8 * k * s, y, k * 0.82, '#8a7a88', '#c9c7cf', u * 0.7, a); }
    else if (kind === 3) { one(c, x - 11 * k * s, y, k * 0.62, '#78846a', '#3a3040', u, a); one(c, x, y, k * 0.7, '#8c7660', '#4a3a34', u, a); one(c, x + 11 * k * s, y, k * 0.62, '#6a7690', '#2c2a38', u, a); }
    else {
      one(c, x - 6 * k * s, y, k * 0.95, '#68808a', '#403444', u, a);
      c.fillStyle = '#b89c7c'; c.beginPath(); c.ellipse(x + 9 * k * s, y - 4 * k, 6 * k, 4 * k, 0, 0, TAU); c.fill();
      const hx = x + 13 * k * s, hy = y - (9 + u * 3) * k;
      c.strokeStyle = '#b89c7c'; c.lineWidth = 2 * k; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + 4 * k * s, y - 5 * k); c.lineTo(x + (1 + Math.sin(t * (u > 0.1 ? 22 : 5)) * 2) * k * s, y - 10 * k); c.stroke();   // しっぽ
      circle(c, hx, hy, 3.6 * k, '#b89c7c'); circle(c, hx - 2.6 * k, hy - 2 * k, 1.7 * k, '#8a6c52'); circle(c, hx + 1.4 * k, hy - 0.6 * k, 0.8 * k, INK); circle(c, hx + 3.2 * k, hy + 0.8 * k, 0.9 * k, INK);
    }
    if (a > 0.3 || u > 0.6) spark(c, x, y - (34 + Math.abs(Math.sin(t * 5 + kind)) * 5) * k, k, a > 0.3);
  }
  // 頭の上の、よろこびの印（大玉＝！、特大玉＝♪）
  function spark(c, x, y, k, joy) {
    c.strokeStyle = c.fillStyle = '#ffe9a0'; c.lineWidth = 2 * k; c.lineCap = 'round';
    c.beginPath();
    if (joy) { c.moveTo(x + 2 * k, y + 3 * k); c.lineTo(x + 2 * k, y - 5 * k); c.lineTo(x + 6 * k, y - 3 * k); c.stroke(); circle(c, x, y + 3 * k, 2.4 * k, '#ffe9a0'); }
    else { c.moveTo(x, y - 5 * k); c.lineTo(x, y); c.stroke(); circle(c, x, y + 4 * k, 1.2 * k, '#ffe9a0'); }
  }
  // 雨で帰るお客さん1組（傘をさして、とぼとぼ）
  const SAD = { up: 0, arms: 0, huddle: 1, sad: 1, time: 0 };
  function walker(c, x, y, k, t, kind) {
    const by = y + Math.sin(t * 9) * 1.5, top = by - 27 * k, r = 22 * k;
    SAD.time = t;
    group(c, kind || 0, x, by, k * 1.15, SAD);
    c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, top); c.lineTo(x, by - 6 * k); c.stroke();
    c.fillStyle = '#b07a8c'; c.beginPath(); c.arc(x, top, r, Math.PI, 0);
    for (let i = 0; i < 4; i++) c.quadraticCurveTo(x + r - (i + 0.5) * r / 2, top - 5 * k, x + r - (i + 1) * r / 2, top);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(x, top, r * 0.8, Math.PI * 1.1, Math.PI * 1.5); c.stroke();
  }
  // 人数表示の小さな人
  function mark(c, x, y, color, k) {
    circle(c, x, y - 9 * k, 6 * k, color);
    c.beginPath(); c.arc(x, y + 6 * k, 9 * k, Math.PI, 0); c.fill();
  }
  TH.People = { face: face, group: group, walker: walker, mark: mark };
})(window);
