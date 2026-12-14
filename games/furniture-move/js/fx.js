/*
 * 演出：粒・浮かぶ文字・画面揺れ（ワールド座標で持つ）
 * 粒と文字は配列を使い回して、毎フレームのオブジェクト生成を避ける。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};

  var MAX_PARTICLES = 300, MAX_TEXTS = 40, MAX_RINGS = 12;
  var particles = [], texts = [], rings = [];
  for (var i = 0; i < MAX_PARTICLES; i++) particles.push({ alive: false });
  for (var j = 0; j < MAX_TEXTS; j++) texts.push({ alive: false });
  for (var m = 0; m < MAX_RINGS; m++) rings.push({ alive: false });
  var shakeAmp = 0, shakeTime = 0, shakeDur = 0.25;
  // 粒の種類ごとの寿命（秒）・空気の抵抗・下へ落ちる強さ
  var LIFE = { confetti: 1.6, dust: 0.6, cloth: 2.0, note: 1.1, spark: 0.4 };
  var DRAG = { dust: 4, confetti: 1.5, cloth: 1.2, note: 2 };
  var FALL = { confetti: 60, cloth: 220, note: -60 };
  var FONT = '"Hiragino Maru Gothic ProN","Yu Gothic UI","Meiryo",sans-serif';

  function freeSlot(list) {
    for (var i = 0; i < list.length; i++) if (!list[i].alive) return list[i];
    return null;
  }

  // kind: 'spark' | 'dust' | 'drop' | 'shard' | 'confetti' | 'plaster' | 'star' | 'cloth'（洗濯物） | 'note'（音符）
  function burst(kind, x, y, count, color, speed, dirX, dirY) {
    for (var i = 0; i < count; i++) {
      var p = freeSlot(particles);
      if (!p) return;
      var a = Math.random() * Math.PI * 2, sp = (speed || 120) * (0.4 + Math.random() * 0.8);
      p.alive = true; p.kind = kind; p.x = x; p.y = y;
      p.vx = Math.cos(a) * sp + (dirX || 0) * sp; p.vy = Math.sin(a) * sp + (dirY || 0) * sp;
      p.life = p.maxLife = LIFE[kind] || 0.5 + Math.random() * 0.3;
      p.size = kind === 'cloth' ? 14 + Math.random() * 6 : (kind === 'confetti' ? 4 + Math.random() * 4 : (kind === 'dust' ? 6 + Math.random() * 6 : 2 + Math.random() * 3));
      p.color = Array.isArray(color) ? color[i % color.length] : (color || '#fff');
      p.rot = Math.random() * 6.28;
    }
  }

  // 床に広がる輪（落下のほこり・設置の光）
  function ring(x, y, r, color, time) {
    var g = freeSlot(rings);
    if (!g) return;
    g.alive = true; g.x = x; g.y = y; g.r = r; g.color = color; g.life = g.maxLife = time || 0.45;
  }

  // 文字どうしの間隔は、文字の大きさから決める
  var TEXT_TOP = 26, TEXT_FRESH = 0.7;       // 出てからこの秒数の文字は、よけてもらう
  function sizeOf(style) { return (TEXT_STYLE[style] || TEXT_STYLE.info).size; }
  function overlapping(x, y, size, half) {
    for (var k = 0; k < texts.length; k++) {
      var o = texts[k];
      if (!o.alive || o.life < o.maxLife - TEXT_FRESH) continue;
      var os = sizeOf(o.style);
      if (Math.abs(o.x - x) < half + o.str.length * os * 0.5 && Math.abs(o.y - y) < (size + os) / 2 + 4) return o;
    }
    return null;
  }

  // style: 'money' | 'moneyBig' | 'gold' | 'info' | 'big'
  function text(str, x, y, style) {
    var t = freeSlot(texts);
    if (!t) return;
    // 出たばかりの文字と重なるときは上にずらす。画面の外にも出さない
    var size = sizeOf(style), half = str.length * size * 0.5;
    var side = Math.min(Math.max(60, half), FM.P.WORLD_W / 2);
    x = Math.max(side, Math.min(FM.P.WORLD_W - side, x)); y = Math.max(TEXT_TOP, y);
    var dir = -1;
    for (var pass = 0; pass < 6; pass++) {
      var o = overlapping(x, y, size, half);
      if (!o) break;
      var gap = (size + sizeOf(o.style)) / 2 + 6;
      if (dir < 0 && o.y - gap < TEXT_TOP) dir = 1;      // 上に逃げ場がなければ下へ
      y = o.y + dir * gap;
    }
    t.alive = true; t.str = str; t.x = x; t.y = y; t.style = style || 'info';
    t.life = t.maxLife = style === 'big' || style === 'moneyBig' ? 1.5 : 1.1;
  }

  function shake(amp, time) {
    if (amp >= shakeAmp) { shakeAmp = amp; shakeDur = time || 0.25; }
    shakeTime = Math.max(shakeTime, time || 0.25);
  }

  function update(dt) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      var drag = DRAG[p.kind] || 3;
      p.vx -= p.vx * drag * dt; p.vy -= p.vy * drag * dt;
      if (FALL[p.kind]) p.vy += FALL[p.kind] * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 8;
    }
    for (var k = 0; k < texts.length; k++) {
      var t = texts[k];
      if (!t.alive) continue;
      t.life -= dt; t.y -= 28 * dt;
      if (t.life <= 0) t.alive = false;
    }
    for (var g = 0; g < rings.length; g++) if (rings[g].alive) { rings[g].life -= dt; if (rings[g].life <= 0) rings[g].alive = false; }
    if (shakeTime > 0) { shakeTime -= dt; if (shakeTime <= 0) shakeAmp = 0; }
  }

  // 揺れはだんだん小さくなる
  function shakeOffset(out) {
    if (shakeAmp <= 0) { out.x = 0; out.y = 0; return out; }
    var k = shakeAmp * Math.min(1, shakeTime / shakeDur);
    out.x = (Math.random() * 2 - 1) * k;
    out.y = (Math.random() * 2 - 1) * k;
    return out;
  }

  var TEXT_STYLE = {
    money: { color: '#e0281c', stroke: '#fff', size: 20 },
    moneyBig: { color: '#ff3a26', stroke: '#fff3c4', size: 34 },
    gold: { color: '#ffc928', stroke: '#6b3d00', size: 24 },
    info: { color: '#fff', stroke: '#2b2118', size: 18 },
    big: { color: '#fff7c2', stroke: '#7a4a00', size: 34 }
  };
  for (var key in TEXT_STYLE) TEXT_STYLE[key].font = '900 ' + TEXT_STYLE[key].size + 'px ' + FONT;
  // 少し行きすぎて戻る伸び縮み
  function popScale(x) { if (x >= 1) return 1; var y = x - 1; return 1 + 2.7 * y * y * y + 1.7 * y * y; }
  function starPath(ctx, x, y, r, rot) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = rot + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r;
      if (i) ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else ctx.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath();
  }

  function draw(ctx) {
    for (var g = 0; g < rings.length; g++) {
      var q = rings[g];
      if (!q.alive) continue;
      var f = 1 - q.life / q.maxLife;
      ctx.globalAlpha = (1 - f) * 0.8; ctx.strokeStyle = q.color; ctx.lineWidth = 2 + 8 * (1 - f);
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.3 + 0.7 * (1 - (1 - f) * (1 - f))), 0, Math.PI * 2); ctx.stroke();
    }
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (!p.alive) continue;
      var a = p.life / p.maxLife;
      ctx.globalAlpha = p.kind === 'dust' ? a * 0.5 : Math.min(1, a * 1.5);
      ctx.fillStyle = p.color;
      if (p.kind === 'shard') {            // とがった破片
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(-p.size, -p.size * 0.5); ctx.lineTo(p.size, 0); ctx.lineTo(-p.size * 0.3, p.size * 0.8); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'star') {
        starPath(ctx, p.x, p.y, p.size * 2, p.rot); ctx.fill();
      } else if (p.kind === 'spark') {     // 飛ぶ向きに伸びる火花
        ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07); ctx.stroke();
      } else if (p.kind === 'note') {
        ctx.font = '900 20px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♪', p.x, p.y);
      } else if (p.kind === 'confetti' || p.kind === 'plaster' || p.kind === 'cloth') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.kind === 'cloth' ? Math.sin(p.rot) * 0.6 : p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.kind === 'cloth' ? p.size * 1.2 : p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.kind === 'dust' ? p.size * (1.5 - a) : p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var k = 0; k < texts.length; k++) {
      var t = texts[k];
      if (!t.alive) continue;
      var st = TEXT_STYLE[t.style] || TEXT_STYLE.info;
      var sc = Math.max(0.05, popScale((t.maxLife - t.life) / 0.2));
      ctx.globalAlpha = Math.min(1, t.life / 0.3);
      ctx.save(); ctx.translate(t.x, t.y); ctx.scale(sc, sc);
      ctx.font = st.font;
      ctx.lineWidth = 5; ctx.strokeStyle = st.stroke; ctx.lineJoin = 'round';
      ctx.strokeText(t.str, 0, 0);
      ctx.fillStyle = st.color;
      ctx.fillText(t.str, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function clear() {
    for (var i = 0; i < particles.length; i++) particles[i].alive = false;
    for (var k = 0; k < texts.length; k++) texts[k].alive = false;
    for (var g = 0; g < rings.length; g++) rings[g].alive = false;
    shakeAmp = 0; shakeTime = 0;
  }

  FM.Fx = { burst: burst, ring: ring, text: text, shake: shake, update: update, draw: draw, shakeOffset: shakeOffset, clear: clear };
})();
