/* frog.js — かえるの絵と、共通の描画部品。kind 0＝あまがえる（葉っぱ帽）、1＝ひきがえる（手ぬぐい） */
(function (root) {
  'use strict';
  var KI = root.KI, TAU = Math.PI * 2;
  var SKIN = [
    { body: '#3fc28d', dark: '#1f7f62', belly: '#dff7d8', spot: '#2fa577' },
    { body: '#c08a55', dark: '#7b4f2c', belly: '#f3dfbd', spot: '#9a683a' }
  ];
  var GIRTH = [24, 29];

  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function text(c, str, x, y, size, color, align, edge) {
    c.font = '800 ' + size + 'px "Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';
    c.textAlign = align || 'center'; c.textBaseline = 'middle';
    if (edge !== null) { c.lineJoin = 'round'; c.lineWidth = size * 0.24; c.strokeStyle = edge || 'rgba(8,14,28,.85)'; c.strokeText(str, x, y); }
    c.fillStyle = color; c.fillText(str, x, y);
  }

  // 手足。[根元x, 根元y, ひじx, ひじy, 先x, 先y]
  var LIMBS = {
    cling: [[-4, -6, -20, -20, -27, -10], [0, -4, 4, -22, -24, -30], [-4, 14, -8, 30, -27, 22], [4, 14, 10, 34, -25, 38]],
    fly: [[8, -8, 22, -22, 36, -30], [8, -4, 26, -10, 40, -14], [-8, 12, -24, 26, -40, 36], [-4, 14, -16, 36, -30, 48]],
    flat: [[0, -8, -10, -30, -14, -44], [4, -4, 4, -28, 2, -46], [0, 12, -10, 32, -14, 46], [4, 12, 6, 32, 2, 48]],
    hang: [[-8, -14, -16, -2, -18, 16], [8, -14, 16, -2, 19, 16], [-8, 14, -14, 28, -12, 44], [8, 14, 14, 28, 13, 44]]
  };

  function limbs(c, skin, pose, t, wobble) {
    var set = LIMBS[pose];
    c.strokeStyle = skin.dark; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round';
    for (var i = 0; i < 4; i++) {
      var L = set[i], w = wobble ? Math.sin(t * 22 + i * 1.7) * wobble : 0;
      c.beginPath(); c.moveTo(L[0], L[1]); c.quadraticCurveTo(L[2], L[3] + w, L[4], L[5] + w); c.stroke();
      c.fillStyle = skin.body; circle(c, L[4], L[5] + w, 7); c.fill();
    }
  }

  function eye(c, x, y, mood, t, look) {
    c.fillStyle = '#fff'; circle(c, x, y, 10); c.fill();
    c.strokeStyle = '#1b2430'; c.fillStyle = '#1b2430'; c.lineWidth = 3;
    if (mood === 'dizzy') {
      c.lineWidth = 2; c.beginPath();
      for (var a = 0; a < 13; a += 0.5) { var r = a * 0.6, b = a + t * 8; c.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); }
      c.stroke();
    } else if (mood === 'strain' || mood === 'flat') {   // ＞＜
      c.beginPath(); c.moveTo(x - 5, y - 5); c.lineTo(x + 4, y); c.lineTo(x - 5, y + 5); c.stroke();
    } else if (mood === 'joy') {
      c.beginPath(); c.arc(x, y + 3, 6, Math.PI, TAU); c.stroke();
    } else {
      var small = mood === 'panic' ? 2.6 : 5;
      circle(c, x + (look ? look.x : 2), y + (look ? look.y : 0), small); c.fill();
      if (small > 3) { c.fillStyle = '#fff'; circle(c, x + 4, y - 2, 1.8); c.fill(); }
    }
  }

  function mouth(c, mood, t) {
    c.strokeStyle = '#40202a'; c.lineWidth = 3; c.lineCap = 'round';
    if (mood === 'panic') { c.fillStyle = '#7a2233'; c.beginPath(); c.ellipse(9, 2, 8, 9 + Math.sin(t * 30) * 2, 0, 0, TAU); c.fill(); return; }
    c.beginPath();
    if (mood === 'strain' || mood === 'flat') { c.moveTo(-1, 3); for (var i = 1; i < 6; i++) c.lineTo(-1 + i * 4, 3 + (i % 2 ? -3 : 3)); }
    else if (mood === 'sad' || mood === 'dizzy') c.arc(9, 9, 9, Math.PI * 1.15, Math.PI * 1.85);
    else if (mood === 'joy') { c.fillStyle = '#7a2233'; c.arc(9, -2, 10, 0, Math.PI); c.closePath(); c.fill(); return; }
    else c.arc(9, -6, 10, Math.PI * 0.2, Math.PI * 0.8);
    c.stroke();
  }

  function hat(c, kind) {
    if (kind === 0) {
      c.fillStyle = '#8fd14a'; c.strokeStyle = '#4f8a22'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(0, -33, 19, 7, -0.12, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, -38); c.quadraticCurveTo(3, -48, 10, -48); c.stroke();
    } else {
      c.fillStyle = '#f4f4f0'; c.beginPath(); c.ellipse(0, -31, 23, 8, 0, 0, TAU); c.fill();
      c.strokeStyle = '#4769b5'; c.lineWidth = 3;
      for (var i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * 8, -37); c.lineTo(i * 8, -26); c.stroke(); }
      c.fillStyle = '#f4f4f0'; c.beginPath(); c.moveTo(-20, -31); c.lineTo(-34, -38); c.lineTo(-32, -24); c.closePath(); c.fill();
    }
  }

  // dir 1＝右向き（左の壁）、-1＝左向き
  function draw(c, x, y, dir, kind, o) {
    var skin = SKIN[kind], g = GIRTH[kind], t = o.t || 0, mood = o.mood || 'ok', puff = o.puff || 0;
    c.save();
    c.translate(x, y); c.rotate(o.rot || 0); c.scale(dir * (o.sx || 1), o.sy || 1);
    limbs(c, skin, o.pose || 'cling', t, o.wobble || 0);
    c.fillStyle = skin.body; c.strokeStyle = skin.dark; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 4, g, 25, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = skin.belly; c.beginPath(); c.ellipse(6, 12, g * 0.6, 14, 0, 0, TAU); c.fill();
    if (kind === 1) { c.fillStyle = skin.spot; circle(c, -15, 2, 5); c.fill(); circle(c, -10, 16, 4); c.fill(); circle(c, -18, 13, 3); c.fill(); }
    else { c.strokeStyle = skin.spot; c.lineWidth = 4; c.beginPath(); c.moveTo(-17, -6); c.quadraticCurveTo(-22, 8, -16, 20); c.stroke(); }
    if (puff > 0) {
      c.fillStyle = skin.belly; c.strokeStyle = skin.dark; c.lineWidth = 2;
      circle(c, 18, 4, 4 + puff * 15); c.fill(); c.stroke();
    }
    mouth(c, mood, t);
    c.fillStyle = skin.body; circle(c, -8, -20, 13); c.fill(); circle(c, 12, -20, 13); c.fill();
    hat(c, kind);
    eye(c, -7, -20, mood, t, o.look); eye(c, 13, -20, mood, t, o.look);
    c.restore();
  }
  // 水面から目だけ出している
  function drawEyes(c, x, y, kind, t) {
    c.save(); c.translate(x, y);
    c.fillStyle = SKIN[kind].body; circle(c, -11, -6, 13); c.fill(); circle(c, 11, -6, 13); c.fill();
    hat(c, kind); eye(c, -10, -7, Math.sin(t * 3 + kind) > 0.9 ? 'joy' : 'ok', t, { x: 0, y: 2 }); eye(c, 10, -7, 'ok', t, { x: 0, y: 2 });
    c.restore();
  }

  KI.Frog = { draw: draw, drawEyes: drawEyes, SKIN: SKIN, NAME: ['あまがえる', 'ひきがえる'] };
  KI.Draw = { circle: circle, roundRect: roundRect, text: text };
})(window);
