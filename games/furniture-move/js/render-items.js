/*
 * 荷物の絵（design.md 7.3）。荷物のローカル座標（中心が原点、長い方が x）で描く。
 * 使い方： FM.RenderItems.draw(ctx, item, time, extra)  … extra: 運んでいる荷物ならワールド、置いた荷物なら null
 * 荷物を足すときは DRAW に「種類 → 関数(c, L, T, item, time, extra)」を足す（artist 向け）
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};

  function rr(c, x, y, w, h, r) {
    if (w <= 0 || h <= 0) { c.beginPath(); return; }
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  // ワールドの揺れ（水面・天板）を荷物のローカルの向きへ
  var loc = { x: 0, y: 0 };
  function toLocal(it, v) {
    var c = Math.cos(-it.a), s = Math.sin(-it.a);
    loc.x = v.x * c - v.y * s; loc.y = v.x * s + v.y * c;
    return loc;
  }

  // ふっくらしたクッション1枚（つやと縫い目・ボタン）
  function cushion(c, x, y, w, h, color, light, seam) {
    c.fillStyle = color; rr(c, x, y, w, h, 6); c.fill();
    c.fillStyle = light; rr(c, x + 3, y + 3, w - 6, h * 0.34, 4); c.fill();
    c.strokeStyle = seam; c.lineWidth = 1; c.setLineDash([3, 3]);
    rr(c, x + 2.5, y + 2.5, w - 5, h - 5, 4); c.stroke(); c.setLineDash([]);
    c.fillStyle = seam; c.beginPath(); c.arc(x + w / 2, y + h / 2, 1.8, 0, Math.PI * 2); c.fill();
  }
  // 割れ物に貼ってある赤い札
  function fragileTag(c, x, y) {
    c.fillStyle = '#e02d20'; c.fillRect(x - 13, y - 4.5, 26, 9);
    c.fillStyle = '#fff'; c.font = 'bold 6.5px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ワレモノ', x, y + 0.5);
  }

  function sofa(c, L, T, it) {
    c.fillStyle = '#b04a26'; rr(c, -L / 2, -T / 2, L, T, 8); c.fill();
    c.fillStyle = '#8a3519'; rr(c, -L / 2, -T / 2, L, T * 0.32, 7); c.fill();       // 背もたれ
    c.fillStyle = '#a5492a'; rr(c, -L / 2 + 5, -T / 2 + 2, L - 10, T * 0.14, 3); c.fill();
    for (var k = -1; k <= 1; k += 2) {                                             // ひじかけ
      c.fillStyle = '#8a3519'; rr(c, k < 0 ? -L / 2 : L / 2 - 12, -T / 2, 12, T, 6); c.fill();
      c.fillStyle = '#a5492a'; rr(c, k < 0 ? -L / 2 + 3 : L / 2 - 9, -T / 2 + 6, 4, T - 14, 2); c.fill();
    }
    var cw = (L - 28) / 2;
    for (var i = 0; i < 2; i++) {
      var x = -L / 2 + 13 + i * (cw + 2), y = -T / 2 + T * 0.34;
      if (i >= it.spillsLeft) { c.fillStyle = '#6d2a14'; rr(c, x, y, cw, T * 0.6, 4); c.fill(); }   // 落ちて下地が見えている
      else cushion(c, x, y, cw, T * 0.6, '#e58250', '#f2a173', 'rgba(110,40,10,0.45)');
    }
  }
  function lsofa(c, L, T, it) {
    var rects = it.shape.rects, a = rects[0], b = rects[1];
    c.fillStyle = '#5b7f3a';
    rects.forEach(function (r) { rr(c, r.x, r.y, r.w, r.h, 8); c.fill(); });
    c.fillStyle = '#466a2a';
    c.fillRect(a.x, a.y, a.w, a.h * 0.3);            // 背もたれ（外側の辺）
    c.fillRect(a.x, a.y, a.h * 0.3, a.h + b.h);
    for (var i = 0; i < 3; i++) {
      var x = i < 2 ? a.x + 20 + i * 52 : b.x + b.w * 0.34, y = i < 2 ? a.y + a.h * 0.34 : b.y + 4;
      var w = i < 2 ? 48 : b.w * 0.6, h = i < 2 ? a.h * 0.6 : b.h - 8;
      if (i < it.spillsLeft) cushion(c, x, y, w, h, '#86b060', '#a5cb80', 'rgba(40,70,15,0.5)');
      else { c.fillStyle = '#34501f'; rr(c, x, y, w, h, 4); c.fill(); }
    }
  }
  function shelf(c, L, T) {
    c.fillStyle = '#9b6b3c'; c.fillRect(-L / 2, -T / 2, L, T);
    c.fillStyle = '#5b3a1c'; c.fillRect(-L / 2 + 4, -T / 2 + 3, L - 8, T - 6);   // 棚の奥
    var colors = ['#d9534f', '#5bc0de', '#f0ad4e', '#5cb85c', '#8e6fc9', '#eee'];
    for (var x = -L / 2 + 6, i = 0; x < L / 2 - 10; i++) {
      var bw = 6 + (i * 7) % 8;
      c.fillStyle = colors[i % colors.length];
      var dip = (i * 5) % 4;                              // 本の背の高さをそろえない
      c.fillRect(x, -T / 2 + 4 + dip, bw - 1, T - 8 - dip);
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x + 1, -T / 2 + 7 + dip, bw - 3, 2);
      x += bw;
      if (i % 6 === 5) { c.fillStyle = '#7a5029'; c.fillRect(x, -T / 2, 4, T); x += 5; }
    }
    c.strokeStyle = '#5e3d1d'; c.lineWidth = 2; c.strokeRect(-L / 2 + 1, -T / 2 + 1, L - 2, T - 2);
  }
  function fridge(c, L, T, it) {
    c.fillStyle = '#eef3f6'; rr(c, -L / 2, -T / 2, L, T, 6); c.fill();
    c.strokeStyle = '#9fb0bb'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#cfdae1'; rr(c, -L / 2 + 2, 5, L - 4, T / 2 - 7, 4); c.fill();       // 下の扉
    c.fillStyle = '#fff'; c.fillRect(-L / 2 + 5, -T / 2 + 4, L - 10, 3);                // つや
    c.beginPath(); c.moveTo(-L / 2 + 4, 4); c.lineTo(L / 2 - 4, 4); c.stroke();
    c.fillStyle = '#7f929e'; rr(c, -10, T / 2 - 8, 20, 4, 2); c.fill();
    c.fillStyle = '#e8534a'; c.beginPath(); c.arc(-17, -11, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff8c8'; c.fillRect(6, -15, 12, 14); c.fillStyle = '#4c9be8'; c.fillRect(9, -17, 5, 5);   // 買い物メモとマグネット
    c.fillStyle = '#c9b98a'; c.fillRect(8, -9, 8, 1.2); c.fillRect(8, -6, 6, 1.2);
    if (it.tilt >= 0) {   // 扉が開く
      c.fillStyle = '#dfe8ee'; c.save(); c.translate(L / 2 - 4, T / 2); c.rotate(0.9); c.fillRect(-L + 8, 0, L - 8, 5); c.restore();
    }
  }
  function tank(c, L, T, it, time) {
    c.fillStyle = '#b9e2f5'; c.fillRect(-L / 2, -T / 2, L, T);
    var lvl = it.water / 100, v = toLocal(it, it.slosh), lx = v.x, ly = v.y;
    var mag = Math.min(1, Math.sqrt(lx * lx + ly * ly)), risk = mag > 0.6;      // もうすぐこぼれる
    var inset = (1 - lvl) * T * 0.4, x0 = -L / 2 + 3 + inset, y0 = -T / 2 + 3 + inset, w = L - 6 - inset * 2, h = T - 6 - inset * 2;
    c.save();
    c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    c.fillStyle = '#3f94d4'; c.fillRect(x0, y0, w, h);
    c.fillStyle = 'rgba(16,70,150,0.45)';                                        // 水が寄った側は深い色
    if (Math.abs(lx) > 0.05) c.fillRect(lx > 0 ? x0 + w - w * 0.5 * Math.min(1, lx) : x0, y0, w * 0.5 * Math.min(1, Math.abs(lx)), h);
    if (Math.abs(ly) > 0.05) c.fillRect(x0, ly > 0 ? y0 + h - h * 0.5 * Math.min(1, ly) : y0, w, h * 0.5 * Math.min(1, Math.abs(ly)));
    c.strokeStyle = '#2f8f4a'; c.lineWidth = 2.5; c.lineCap = 'round';           // 水草
    for (var k = 0; k < 3; k++) { var gx = -L * 0.38 + k * 5; c.beginPath(); c.moveTo(gx, T / 2 - 4); c.quadraticCurveTo(gx + Math.sin(time * 1.5 + k) * 5, T / 2 - 11, gx + Math.sin(time * 1.2 + k) * 4 + lx * 8, T / 2 - 18); c.stroke(); }
    for (var f = 0; f < it.fishLeft; f++) {                                      // 金魚（進む向きを向く）
      var fx = Math.sin(time * 1.3 + f * 2) * L * 0.3 + lx * 10, fy = Math.cos(time * 0.9 + f) * T * 0.2 + ly * 5, dir = Math.cos(time * 1.3 + f * 2) >= 0 ? 1 : -1;
      c.fillStyle = f === 1 ? '#fff3e4' : '#ff6a1a';
      c.beginPath(); c.ellipse(fx, fy, 6, 3.4, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(fx - dir * 5, fy); c.lineTo(fx - dir * 11, fy - 4 + Math.sin(time * 12 + f)); c.lineTo(fx - dir * 11, fy + 4 + Math.sin(time * 12 + f)); c.fill();
      c.fillStyle = '#222'; c.beginPath(); c.arc(fx + dir * 4, fy - 1, 0.9, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.5;                 // 水面のゆらぎ
    for (var q = 0; q < 3; q++) { var wx = -L * 0.28 + q * L * 0.26 + lx * 14, wy = -T * 0.16 + q * 6 + ly * 8; c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 8, wy - 4 - mag * 5, wx + 16, wy); c.stroke(); }
    c.restore(); c.lineCap = 'butt';
    if (mag > 0.15) {                                                            // 寄った側の水ぎわが白く盛り上がる
      c.strokeStyle = risk ? '#ffffff' : 'rgba(255,255,255,0.6)'; c.lineWidth = 2 + mag * 4;
      c.beginPath();
      if (Math.abs(lx) * T > Math.abs(ly) * L * 0.5) { var ex = lx > 0 ? x0 + w - 2 : x0 + 2; c.moveTo(ex, y0 + 4); c.lineTo(ex, y0 + h - 4); }
      else { var ey = ly > 0 ? y0 + h - 2 : y0 + 2; c.moveTo(x0 + 4, ey); c.lineTo(x0 + w - 4, ey); }
      c.stroke();
    }
    c.strokeStyle = '#d5f0fb'; c.lineWidth = 4; c.strokeRect(-L / 2 + 2, -T / 2 + 2, L - 4, T - 4);   // ガラスのふち
    fragileTag(c, 0, -T / 2 + 7);
  }
  function piano(c, L, T) {
    c.fillStyle = '#1e1a1a'; rr(c, -L / 2, -T / 2, L, T, 5); c.fill();
    c.fillStyle = '#3a3333'; c.fillRect(-L / 2 + 4, -T / 2 + 4, L - 8, T * 0.45);
    c.fillStyle = 'rgba(255,255,255,0.14)';                                   // 黒い塗りのつや
    c.beginPath(); c.moveTo(-L / 2 + 14, -T / 2 + 4); c.lineTo(-L / 2 + 34, -T / 2 + 4); c.lineTo(-L / 2 + 20, -T / 2 + 4 + T * 0.45); c.lineTo(-L / 2 + 4, -T / 2 + 4 + T * 0.45); c.lineTo(-L / 2 + 4, -T / 2 + 18); c.fill();
    c.fillStyle = '#a5272f'; c.fillRect(-L / 2 + 6, T / 2 - 20, L - 12, 3);       // 赤いフェルト
    c.fillStyle = '#f7f3ea'; c.fillRect(-L / 2 + 6, T / 2 - 16, L - 12, 12);   // 鍵盤（前側 = +y）
    c.fillStyle = '#111';
    for (var x = -L / 2 + 10; x < L / 2 - 8; x += 9) c.fillRect(x, T / 2 - 16, 4, 7);
    c.fillStyle = '#f7f3ea'; c.fillRect(-14, -T / 2 + 8, 12, 14); c.fillRect(0, -T / 2 + 8, 12, 14);   // 楽譜
    c.fillStyle = '#888';
    for (var k = 0; k < 4; k++) { c.beginPath(); c.arc((k % 2 ? 1 : -1) * (L / 2 - 6), (k < 2 ? 1 : -1) * (T / 2 - 4), 3, 0, Math.PI * 2); c.fill(); }
  }
  // こたつ：布団の上に天板。天板は揺れの分だけずれて見える
  function kotatsu(c, L, T, it) {
    c.fillStyle = '#b8433f'; rr(c, -L / 2, -T / 2, L, T, 12); c.fill();
    c.strokeStyle = '#f0d9a0'; c.lineWidth = 2; c.setLineDash([5, 5]);
    rr(c, -L / 2 + 5, -T / 2 + 5, L - 10, T - 10, 9); c.stroke(); c.setLineDash([]);
    if (!it.top || it.top.fallen) { c.fillStyle = '#7a4a2a'; c.fillRect(-L * 0.28, -T * 0.28, L * 0.56, T * 0.56); return; }
    var v = toLocal(it, it.top), dx = v.x * 12, dy = v.y * 12, rattle = Math.hypot(v.x, v.y) > FM.P.TOP_RATTLE;
    c.save(); c.translate(dx, dy);
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-L * 0.34 + 3, -T * 0.34 + 3, L * 0.68, T * 0.68);
    c.fillStyle = rattle ? '#e9a860' : '#c98f52'; rr(c, -L * 0.34, -T * 0.34, L * 0.68, T * 0.68, 4); c.fill();
    c.strokeStyle = 'rgba(90,50,20,0.4)'; c.lineWidth = 1;
    for (var i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(-L * 0.32, i * 9); c.lineTo(L * 0.32, i * 9); c.stroke(); }
    c.fillStyle = '#8a5a2b'; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff9a2a';
    for (var m = 0; m < it.spillsLeft; m++) { c.beginPath(); c.arc(Math.cos(m * 1.256) * 6, Math.sin(m * 1.256) * 6, 4.5, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
  function safe(c, L, T) {
    c.fillStyle = '#3b4148'; rr(c, -L / 2, -T / 2, L, T, 5); c.fill();
    c.strokeStyle = '#23272c'; c.lineWidth = 4; c.stroke();
    c.fillStyle = '#4d555e'; c.beginPath(); c.moveTo(-L / 2 + 4, -T / 2 + 4); c.lineTo(L / 2 - 12, -T / 2 + 4); c.lineTo(-L / 2 + 4, T / 2 - 12); c.fill();   // 鉄の照り返し
    c.fillStyle = '#7d8791';                                                         // びょう
    for (var i = 0; i < 4; i++) { c.beginPath(); c.arc((i % 2 ? 1 : -1) * (L / 2 - 5), (i < 2 ? 1 : -1) * (T / 2 - 5), 2, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#e8c24a'; c.font = 'bold 8px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('500kg', 0, T / 2 - 13);
    c.strokeStyle = '#59626c'; c.lineWidth = 2; c.strokeRect(-L / 2 + 9, -T / 2 + 9, L - 18, T - 18);
    c.fillStyle = '#c9ced4'; c.beginPath(); c.arc(0, 0, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#3b4148'; c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#c9ced4'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -10); c.stroke();
    c.fillStyle = '#e8c24a'; c.fillRect(L / 2 - 16, -3, 8, 6);
  }
  function chair(c, L, T, it, time, extra) {
    var v = extra && extra.vibe, warn = v && v.warned && v.strongLeft <= 0, strong = v && v.strongLeft > 0;
    var amp = strong ? 2.5 : (v ? 0.7 : 0);
    c.save(); c.translate(Math.sin(time * 55) * amp, Math.cos(time * 47) * amp);
    c.fillStyle = '#4b3a34'; rr(c, -L / 2, -T / 2, L, T, 12); c.fill();
    c.fillStyle = '#6b5046'; rr(c, -L / 2 + 22, -T / 2 + 14, L - 28, T - 28, 8); c.fill();   // 座面
    c.fillStyle = '#35271f'; rr(c, -L / 2, -T / 2 + 6, 22, T - 12, 8); c.fill();             // 背もたれ
    c.fillStyle = '#8a6f60'; rr(c, -L / 2 + 10, -T / 2, L - 24, 13, 6); c.fill(); rr(c, -L / 2 + 10, T / 2 - 13, L - 24, 13, 6); c.fill();
    c.fillStyle = '#7be07b'; c.beginPath(); c.arc(L / 2 - 26, -T / 2 + 6, 2.5, 0, Math.PI * 2); c.fill();
    if (strong || (warn && Math.sin(time * 25) > 0)) { c.fillStyle = 'rgba(255,40,30,0.5)'; rr(c, -L / 2, -T / 2, L, T, 12); c.fill(); }
    c.restore();
  }
  // w … ワールド（運んでいるとき）。鏡に床の色と作業員の頭が映る
  function mirror(c, L, T, it, time, w) {
    c.fillStyle = '#7a4a24'; rr(c, -L / 2, -T / 2, L, T, 3); c.fill();
    c.fillStyle = '#c9a45c'; c.fillRect(-L / 2 + 2, -T / 2 + 2, L - 4, 1.5);
    c.fillStyle = it.broken ? '#4a3a2c' : '#d3e8f1'; c.fillRect(-L / 2 + 4, -T / 2 + 4, L - 8, T - 8);
    if (!it.broken) reflect(c, L, T, it, w);
    if (it.broken) {
      c.fillStyle = '#cfe6f0';
      for (var k = 0; k < 6; k++) { c.beginPath(); c.moveTo(-48 + k * 17, -5); c.lineTo(-41 + k * 17, -5); c.lineTo(-46 + k * 17, 3); c.fill(); }
      return;
    }
    var gl = ((time * 0.4) % 1.6) * L - L * 0.6;   // きらっと走る光
    if (gl < L / 2 - 10) { c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(Math.max(-L / 2 + 4, gl), -T / 2 + 4, 6, T - 8); }
    c.strokeStyle = '#ffffff'; c.lineWidth = 1.5;
    for (var n = 0; n < (it.cracks || 0); n++) {
      var x = -30 + n * 30;
      c.beginPath(); c.moveTo(x, -6); c.lineTo(x + 5, 0); c.lineTo(x - 2, 2); c.lineTo(x + 4, 7); c.moveTo(x + 5, 0); c.lineTo(x + 14, -3);
      c.moveTo(x - 2, 2); c.lineTo(x - 11, 5); c.strokeStyle = '#4b6470'; c.lineWidth = 2.6; c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.stroke();
    }
    if (it.cracks >= FM.P.MIRROR_MAX_CRACKS) {          // あと1回で割れる：ばんそうこう
      c.fillStyle = '#f3d3a4'; c.save(); c.rotate(0.5); c.fillRect(-12, -3, 24, 6); c.rotate(-1); c.fillRect(-12, -3, 24, 6); c.restore();
    }
  }
  // 姿見の映り込み：下半分に床の色、作業員の頭がうっすら
  function reflect(c, L, T, it, w) {
    c.save();
    c.beginPath(); c.rect(-L / 2 + 4, -T / 2 + 4, L - 8, T - 8); c.clip();
    c.fillStyle = 'rgba(214,178,120,0.35)'; c.fillRect(-L / 2, 1, L, T);
    if (w && w.players) {
      var cs = Math.cos(it.a), sn = Math.sin(it.a), col = FM.Render.COLOR;
      c.globalAlpha = 0.6;
      for (var i = 0; i < 2; i++) {
        var p = w.players[i], lx = (p.x - it.x) * cs + (p.y - it.y) * sn;
        lx = Math.max(-L / 2 + 16, Math.min(L / 2 - 16, lx * 0.8 + (p.vx * cs + p.vy * sn) * 0.06));
        c.fillStyle = i === 0 ? col.p1 : col.p2; c.beginPath(); c.arc(lx, 6, 6, 0, Math.PI * 2); c.fill();
        c.fillStyle = col.skin; c.beginPath(); c.arc(lx, -1, 4, 0, Math.PI * 2); c.fill();
      }
    }
    c.restore();
  }

  var DRAW = { sofa: sofa, lsofa: lsofa, shelf: shelf, fridge: fridge, tank: tank, piano: piano, kotatsu: kotatsu, safe: safe, chair: chair, mirror: mirror };
  function draw(c, it, time, extra) {
    var f = DRAW[it.kind];
    if (f) f(c, it.def.length, it.def.thick, it, time, extra);
    outline(c, it);
  }
  // 当たり判定とぴったり同じ大きさのふちどり（壁とのすきまを見やすくする。外にはみ出さない）
  var OUTLINE = '#1c120c', OUTLINE_LIGHT = 'rgba(255,255,255,0.35)';
  function outlinePath(c, it, inset) {
    var rects = it.shape.rects, a = rects[0], b = rects[1], r = Math.min(FM.P.CORNER_CIRCLE_R, a.h / 2);
    if (!b) { rr(c, a.x + inset, a.y + inset, a.w - inset * 2, a.h - inset * 2, r); return; }
    // L字：2枚の長方形をつないだ形
    var x0 = a.x + inset, y0 = a.y + inset, x1 = a.x + a.w - inset, y1 = a.y + a.h - inset, x2 = b.x + b.w - inset, y2 = b.y + b.h - inset;
    c.beginPath(); c.moveTo(x0 + r, y0); c.arcTo(x1, y0, x1, y1, r); c.arcTo(x1, y1, x2, y1, r); c.lineTo(x2, y1); c.arcTo(x2, y2, x0, y2, r); c.arcTo(x0, y2, x0, y0, r); c.arcTo(x0, y0, x1, y0, r); c.closePath();
  }
  function outline(c, it) {
    outlinePath(c, it, 3); c.strokeStyle = OUTLINE_LIGHT; c.lineWidth = 1; c.stroke();
    outlinePath(c, it, 1); c.strokeStyle = OUTLINE; c.lineWidth = 2; c.stroke();
  }

  FM.RenderItems = { draw: draw, outlinePath: outlinePath, roundRect: rr };
})();
