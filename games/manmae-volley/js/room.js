/*
 * room.js — 体育館の壁・天井の絵（Canvas で描いて、部屋の四角に貼る）
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley;
  var WALL_X = 8, WALL_Z = 11, GALLERY_Z = 9.8, TOP = 7.5, GALLERY_Y = 3.1;

  function pic(w, h, fn) { var c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function grad(g, y0, y1, a, b) { var l = g.createLinearGradient(0, y0, 0, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; }

  function planks(g, x, y, w, h, step, a, b) {
    rect(g, x, y, w, h, grad(g, y, y + h, a, b));
    for (var i = 0; i * step < w; i++) {
      rect(g, x + i * step, y, step, h, 'rgba(' + (i % 3 === 0 ? '255,220,170' : '60,30,10') + ',' + (0.03 + (i * 37 % 5) * 0.012) + ')');
      rect(g, x + i * step, y, 2, h, 'rgba(50,25,10,.28)');
    }
  }
  function banner(g, x, y, w, h, bg, fg, text) {
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 5, y + 7, w, h);
    rect(g, x, y, w, h, bg);
    g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = fg; g.font = '900 ' + Math.round(h * 0.62) + 'px "Yu Mincho","Hiragino Mincho ProN",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    var n = text.length, gap = w / (n + 0.6);
    for (var i = 0; i < n; i++) g.fillText(text[i], x + gap * (i + 0.8), y + h * 0.53);
  }
  function steelDoor(g, x, y, w, h) {
    rect(g, x - 10, y - 10, w + 20, h + 10, '#4a3626'); rect(g, x, y, w, h, grad(g, y, y + h, '#5d7f86', '#46656c'));
    rect(g, x + w / 2 - 2, y, 4, h, '#2f464b');
    for (var i = 0; i < 2; i++) rect(g, x + w * (0.18 + i * 0.44), y + h * 0.12, w * 0.2, h * 0.28, '#bfe0e4');
    rect(g, x + w * 0.42, y + h * 0.52, 8, h * 0.1, '#e9e2cf'); rect(g, x + w * 0.54, y + h * 0.52, 8, h * 0.1, '#e9e2cf');
  }
  function window_(g, x, y, w, h) {
    rect(g, x - 8, y - 8, w + 16, h + 16, '#8b8069');
    rect(g, x, y, w, h, grad(g, y, y + h, '#eaf7ff', '#b9dcf0'));
    for (var i = 1; i < 4; i++) rect(g, x + w * i / 4 - 3, y, 6, h, '#8b8069');
    rect(g, x, y + h / 2 - 3, w, 6, '#8b8069');
  }

  /** ギャラリーの下の壁（奥）: 16m × 3.1m */
  function lowBack(g, w, h) {
    planks(g, 0, 0, w, h, 32, '#a97a4e', '#8a5f3c');
    rect(g, 0, h * 0.80, w, h * 0.20, 'rgba(60,32,14,.35)');
    rect(g, 0, h - 16, w, 16, '#4a3020');
    steelDoor(g, w * 0.14, h * 0.40, w * 0.12, h * 0.56); steelDoor(g, w * 0.74, h * 0.40, w * 0.12, h * 0.56);
    // 奥の壁のステージの幕
    rect(g, w * 0.36, h * 0.28, w * 0.28, h * 0.72, '#3a2418');
    for (var i = 0; i < 22; i++) rect(g, w * 0.365 + i * w * 0.27 / 22, h * 0.31, w * 0.27 / 22 + 1, h * 0.49, i % 2 ? '#8e1f2c' : '#a82a38');
    rect(g, w * 0.36, h * 0.80, w * 0.28, h * 0.20, '#6b4a2c');
    rect(g, 0, 0, w, 22, '#efe8d6');
    banner(g, w * 0.05, 20, w * 0.24, 112, '#b3202c', '#fff4d8', '一球入魂');
    banner(g, w * 0.40, 20, w * 0.20, 100, '#1d4e9e', '#ffffff', '全力疾走');
    banner(g, w * 0.71, 20, w * 0.24, 112, '#14603c', '#fff4d8', 'つなぐ心');
  }
  /** ギャラリーの上の壁（奥）: 16m × 4.4m */
  function highBack(g, w, h) {
    rect(g, 0, 0, w, h, grad(g, 0, h, '#cfc5ae', '#e6dec9'));
    for (var i = 0; i < 4; i++) window_(g, w * (0.06 + i * 0.235), h * 0.16, w * 0.175, h * 0.40);
    rect(g, 0, 0, w, 20, '#6b6252');
  }
  /** 横の壁: 22m × 7.5m */
  function side(g, w, h) {
    rect(g, 0, 0, w, h, grad(g, 0, h, '#c9bfa8', '#e2d9c2'));
    for (var i = 0; i < 6; i++) window_(g, w * (0.03 + i * 0.163), h * 0.14, w * 0.12, h * 0.22);
    planks(g, 0, h * 0.58, w, h * 0.42, 28, '#a27349', '#835937');
    rect(g, 0, h * 0.575, w, 14, '#efe8d6');
    rect(g, 0, h - 14, w, 14, '#4a3020');
    steelDoor(g, w * 0.45, h * 0.72, w * 0.10, h * 0.26);
    for (i = 0; i < 4; i++) rect(g, w * (0.08 + i * 0.09 + (i > 1 ? 0.40 : 0)), h * 0.70, w * 0.07, h * 0.28, ['#2f6f9f', '#3d83b5'][i % 2]);   // 壁のマット
  }
  /** 天井: 16m × 22m */
  function ceiling(g, w, h) {
    rect(g, 0, 0, w, h, '#5d574d');
    for (var i = 0; i < 9; i++) { rect(g, 0, h * (i + 0.5) / 9 - 8, w, 16, '#3c3832'); rect(g, 0, h * (i + 0.5) / 9 - 8, w, 4, '#8b8372'); }
    for (i = 0; i < 5; i++) rect(g, w * (i + 0.5) / 5 - 4, 0, 8, h, '#47423a');
    for (var x = 0; x < 3; x++) for (var y = 0; y < 6; y++) {
      var cx = w * (0.22 + x * 0.28), cy = h * (y + 0.5) / 6;
      var gl = g.createRadialGradient(cx, cy, 10, cx, cy, 70); gl.addColorStop(0, 'rgba(255,250,225,1)'); gl.addColorStop(0.45, 'rgba(255,246,210,.95)'); gl.addColorStop(0.55, 'rgba(255,236,180,.35)'); gl.addColorStop(1, 'rgba(255,236,180,0)');
      g.fillStyle = gl; g.fillRect(cx - 70, cy - 70, 140, 140);
    }
  }

  function build() {
    var X = WALL_X, Z = WALL_Z, G = GALLERY_Z;
    function q(x0, y0, z0, x1, y1, z1) { return [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]]; }
    return {
      pics: [pic(2048, 400, lowBack), pic(1024, 300, highBack), pic(2048, 700, side), pic(512, 704, ceiling)],
      quads: [
        q(-X, GALLERY_Y, G, X, 0, G), q(-X, TOP, Z, X, GALLERY_Y - 0.05, Z),
        q(X, GALLERY_Y, -G, -X, 0, -G), q(X, TOP, -Z, -X, GALLERY_Y - 0.05, -Z),
        q(-X, TOP, -Z, -X, 0, Z), q(X, TOP, Z, X, 0, -Z),
        [[-X, TOP, Z], [X, TOP, Z], [X, TOP, -Z], [-X, TOP, -Z]]
      ],
      texOf: [0, 1, 0, 1, 2, 2, 3]
    };
  }

  MV.Room = { build: build, GALLERY_Y: GALLERY_Y, GALLERY_Z: GALLERY_Z };
})(window);
