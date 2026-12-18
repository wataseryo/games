/*
 * overlay.js — 3D の上に重ねる文字・輪・集中線・得点（Canvas 2D）
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim, Scene = MV.Scene, PH = C.PHASE, K = C.KIND;
  var FONT = '"BIZ UDPGothic","Hiragino Kaku Gothic ProN","Yu Gothic UI","Meiryo",sans-serif';
  var GOLD = '#ffd84a', WHITE = '#ffffff', BAD = '#ff8f70', INK = 'rgba(22,16,30,.9)', TAU = 6.2832;
  var POP_SEC = 0.95, SAY_SEC = 0.9, BIG_HINT_POINTS = 2;
  var g, W = 960, H = 540, pr = [0, 0, 0, 0];

  function init(cv) { g = cv.getContext('2d'); }
  function reset(v) { v.pops = []; v.says = []; }
  function resize(w, h, scale) { W = w; H = h; g.setTransform(scale, 0, 0, scale, 0, 0); }

  // ---- 部品 ----
  function font(size, weight) { g.font = (weight || 900) + ' ' + size + 'px ' + FONT; }
  function plain(str, x, y, size, color, align) { font(size); g.textAlign = align || 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(str, x, y); }
  function text(str, x, y, size, color) {
    font(size); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = size * 0.22; g.strokeStyle = INK; g.strokeText(str, x, y);
    g.fillStyle = color; g.fillText(str, x, y);
  }
  function pill(x, y, w, h, fill) {
    var r = h / 2;
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    g.fillStyle = fill; g.fill();
  }
  function ring(x, y, r, lw, color, a) { g.globalAlpha = a; g.lineWidth = lw; g.strokeStyle = color; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.stroke(); g.globalAlpha = 1; }
  function arc(x, y, r, a, b, lw, c) { g.lineWidth = lw; g.strokeStyle = c; g.beginPath(); g.arc(x, y, r, -TAU / 4 + a * TAU, -TAU / 4 + b * TAU); g.stroke(); }
  function arrow(x, y, a, col) {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(20, 0); g.lineTo(-12, -17); g.lineTo(-5, 0); g.lineTo(-12, 17); g.closePath(); g.stroke(); g.fill(); g.restore();
  }

  // ---- 判定の文字・吹き出し ----
  /** high: 画面の上の方に出す（手元を隠さない） */
  function pop(v, str, color, size, high) { v.pops.push({ s: str, c: color, z: size, t: 0, hi: high ? 1 : 0 }); if (v.pops.length > 2) v.pops.shift(); }
  function say(v, str, side) { v.says.push({ s: str, t: 0, side: side }); if (v.says.length > 2) v.says.shift(); }

  var KILL = [];
  KILL[K.SERVE] = 'サービスエース！'; KILL[K.STRONG] = '決まったァ！'; KILL[K.WEAK] = '決まった！'; KILL[K.FEINT] = 'フェイント成功！'; KILL[K.CHANCE] = '決まった！'; KILL[K.TOUCH] = 'ブロックアウト！';

  function onEvent(v, e, s) {
    var mine = e.team === v.team, me = e.player === v.p, main = Sim.mainOf(s, v.team) === v.p;
    switch (e.type) {
      case 'receive': receivePop(v, e, mine, me, main); break;
      case 'toss':
        if (mine && me) pop(v, ['ナイストス！', 'トス B', 'トスみだれた'][e.grade], e.grade ? WHITE : GOLD, 36);
        else if (mine) say(v, 'はい！', 1);
        break;
      case 'miss':
        if (mine) pop(v, me && e.dist <= 0.8 ? 'あと少し！' : '抜かれた…', BAD, 44);
        else pop(v, KILL[e.kind], GOLD, 60, true);
        break;
      case 'stuff':
        if (mine) pop(v, me ? 'どシャット！！' : '仲間がどシャット！', GOLD, me ? 64 : 44, true);
        else pop(v, main ? '止められた…' : 'どシャットされた…', BAD, 46, true);
        break;
      case 'touch': pop(v, mine ? 'ワンタッチ！' : 'ワンタッチされた', WHITE, 32, true); break;
      case 'commit': if (me) pop(v, '跳ぶ！', GOLD, 34); break;
    }
  }
  function receivePop(v, e, mine, me, main) {
    if (me) {
      if (e.grade === C.GRADE.A) { pop(v, 'A！', GOLD, 58); say(v, 'ナイス！', 1); }
      else if (e.grade === C.GRADE.B) pop(v, e.fast && e.dist <= C.GRADE_DIST[0] ? 'B（止まれば A）' : 'B', WHITE, 40);
      else { pop(v, 'C…はじいた', '#ffb08f', 36); say(v, 'カバー！', 1); }
    } else if (mine && e.auto) say(v, '拾った！', -1);
    else if (!mine && e.kind === K.STRONG && main) pop(v, '拾われた', '#cfd6e6', 26, true);
  }
  function drawPops(v, dt) {
    var i, p, low = 0;
    for (i = v.pops.length - 1; i >= 0; i--) {
      p = v.pops[i]; p.t += dt;
      if (p.t > POP_SEC) { v.pops.splice(i, 1); continue; }
      var k = p.t / POP_SEC, sc = 1 + 0.7 * Math.pow(Math.max(0, 1 - p.t * 7), 2), size = Math.min(p.z, v.lw / (p.s.length * 1.08));
      g.save(); g.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1; g.translate(v.lw / 2, p.hi ? v.lh * 0.235 : v.lh * 0.80 - 10 * k - low); g.scale(sc, sc);
      text(p.s, 0, 0, size, p.c); g.restore();
      if (!p.hi) low += size + 8;
    }
    for (i = v.says.length - 1; i >= 0; i--) {
      p = v.says[i]; p.t += dt;
      if (p.t > SAY_SEC) { v.says.splice(i, 1); continue; }
      font(19, 800);
      var w = g.measureText(p.s).width + 26, x = p.side > 0 ? v.lw - w - 14 : 14, y = v.lh * 0.34 + i * 44;
      g.globalAlpha = p.t > SAY_SEC - 0.2 ? (SAY_SEC - p.t) * 5 : 1;
      pill(x, y, w, 34, 'rgba(255,255,255,.93)'); plain(p.s, x + w / 2, y + 18, 19, '#3a2a1c'); g.globalAlpha = 1;
    }
  }

  // ---- 受ける輪（予感の輪）----
  function drawTarget(v, s, tf) {
    var role = Sim.roleOf(s, v.p), toss = role === 'toss';
    if (role !== 'receive' && !toss) return;
    var k = (tf - s.t0) / Math.max(1, s.at - s.t0), u = Sim.clamp(k / 0.4, 0, 1), fuzz = 1 - u;
    var tx = toss ? s.tossX : s.tx, ty = toss ? 1.95 : s.ty, tz = toss ? -1.15 : C.HAND_Z;
    // ぼんやりの間は、少しずれた所に出す（場面ごとに決まったずれ）
    var ox = ((s.seq * 37 % 100) / 50 - 1) * 0.28 * fuzz, oy = ((s.seq * 61 % 100) / 50 - 1) * 0.18 * fuzz;
    if (!Scene.project(v, tx + ox, ty + oy, tz, pr)) return;
    var hit = Sim.handDistance(s, v.p, tx, toss ? 1.0 : ty) <= C.GRADE_DIST[0], still = Sim.handSpeed(s, v.p) <= C.STILL_SPEED;
    var col = hit ? GOLD : WHITE, r = (0.2 + 0.7 * fuzz) * pr[2];
    var x = Sim.clamp(pr[0], 34, v.lw - 34), y = Sim.clamp(pr[1], 60, v.lh - 34);
    if (x !== pr[0] || y !== pr[1]) arrow(x, y, Math.atan2(pr[1] - y, pr[0] - x), col);
    ring(pr[0], pr[1], r, 9, 'rgba(20,14,28,1)', 0.35 * (0.4 + 0.6 * u));
    ring(pr[0], pr[1], r, 5 - 2 * fuzz, col, 0.35 + 0.6 * u);
    if (u < 1) return;
    var left = Math.max(0, 1 - (k - 0.4) / 0.6);                      // 届くまでの時間：外の輪が縮んで重なる
    ring(pr[0], pr[1], r * (1 + left * 1.1), 3, col, 0.8 * (1 - left * 0.6));
    if (hit) { g.globalAlpha = still ? 0.28 : 0.12; g.fillStyle = GOLD; g.beginPath(); g.arc(pr[0], pr[1], r, 0, TAU); g.fill(); g.globalAlpha = 1; }
  }
  /** ボールが画面の外に出たら、端に矢印 */
  function drawBallArrow(v, s) {
    if (s.phase === PH.POINT || s.phase === PH.OVER || s.phase === PH.SERVE || s.phase === PH.HANG || Sim.roleOf(s, v.p) === 'wait') return;
    if (!Scene.projectBall(v, pr)) return;
    if (pr[0] > 4 && pr[0] < v.lw - 4 && pr[1] > -10 && pr[1] < v.lh - 4) return;
    var x = Sim.clamp(pr[0], 34, v.lw - 34), y = Sim.clamp(pr[1], 64, v.lh - 34);
    arrow(x, y, Math.atan2(pr[1] - y, pr[0] - x), '#fff3b0');
  }

  // ---- 打つ ----
  /** すき間に差す光 */
  function drawGaps(v, s, tf, strength) {
    var a = strength * Sim.clamp((tf - s.t0 - 6) / 10, 0, 1), run = null;
    if (a <= 0) return;
    for (var i = -10; i <= 11; i++) {
      var free = i <= 10 && !Sim.blockResult(s, i / 10);
      if (free && run === null) run = i;
      if (free || run === null) continue;
      if (i - run > 2) gapLight(v, C.CROSS_X * (run - 0.5) / 10, C.CROSS_X * (i - 0.5) / 10, a);
      run = null;
    }
  }
  var pl = [0, 0, 0, 0], pu = [0, 0, 0, 0];
  function gapLight(v, x0, x1, a) {
    if (!Scene.project(v, x0, 2.34, 0, pl) || !Scene.project(v, x1, 2.34, 0, pr) || !Scene.project(v, x0, 3.1, 0, pu)) return;
    var y0 = pl[1], y1 = pu[1], gr = g.createLinearGradient(0, y0, 0, y1), w = pr[0] - pl[0];
    gr.addColorStop(0, 'rgba(255,236,150,' + a + ')'); gr.addColorStop(0.5, 'rgba(255,240,170,' + a * 0.5 + ')'); gr.addColorStop(1, 'rgba(255,240,170,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(pl[0] + w * 0.12, y0); g.lineTo(pr[0] - w * 0.12, y0); g.lineTo(pr[0], y1); g.lineTo(pl[0], y1); g.closePath(); g.fill();
  }
  function drawSpike(v, s, tf, dev, gapHint) {
    if (Sim.roleOf(s, v.p) !== 'spike') return;
    drawGaps(v, s, tf, gapHint);
    var k = Sim.clamp((tf - s.t0) / Math.max(1, s.at - s.t0), 0, 1), sweet = k >= C.SWEET[0] && k <= C.SWEET[1];
    if (Scene.projectBall(v, pr)) {
      var r = pr[2] * C.BALL_R + 13, x = pr[0], y = pr[1], a = -TAU / 4 + k * TAU;
      arc(x, y, r, 0, 1, 7, 'rgba(10,8,20,.55)'); arc(x, y, r, C.SWEET[0], C.SWEET[1], 7, sweet ? GOLD : 'rgba(255,216,74,.5)'); arc(x, y, r, 0, k, 3, WHITE);
      g.fillStyle = WHITE; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 6, 0, TAU); g.fill();
      if (sweet) ring(x, y, r + 8 + Math.sin(tf * 0.7) * 2, 3, GOLD, 0.8);
    }
    if (dev === 'touch') return;
    // ねらい：ネットの上の、打ちこむ横位置
    if (Scene.project(v, C.CROSS_X * s.aim[v.p], 2.60, 0, pr)) {
      g.strokeStyle = INK; g.lineWidth = 8; cross(pr[0], pr[1]); g.strokeStyle = sweet ? GOLD : WHITE; g.lineWidth = 3.5; cross(pr[0], pr[1]);
    }
  }
  function cross(x, y) { g.beginPath(); g.arc(x, y, 15, 0, TAU); g.moveTo(x - 25, y); g.lineTo(x - 9, y); g.moveTo(x + 9, y); g.lineTo(x + 25, y); g.moveTo(x, y - 25); g.lineTo(x, y - 9); g.moveTo(x, y + 9); g.lineTo(x, y + 25); g.stroke(); }

  // ---- 集中線・土ぼこり ----
  function drawLines(v, s, tf, calm) {
    if (s.phase !== PH.FLIGHT || s.kind !== K.STRONG) return;
    var d = tf - s.t0, k = d / Math.max(1, s.at - s.t0), a = 0, i;
    if (s.team === v.team) a = 0.22 + 0.5 * k; else if (Sim.mainOf(s, 1 - s.team) === v.p) a = Math.max(0, 0.75 - d / 18);
    if (calm) a *= 0.5;
    if (a < 0.02 || !Scene.projectBall(v, pr)) return;
    var x = pr[0], y = pr[1], far = Math.hypot(v.lw, v.lh), seed = Math.floor(tf / 3) * 13;
    g.fillStyle = 'rgba(255,255,255,' + a * 0.55 + ')'; g.beginPath();
    for (i = 0; i < 34; i++) {
      var r1 = ((seed + i * 71) * 9301 + 49297) % 233280 / 233280, r2 = ((seed + i * 37) * 4099 + 1277) % 233280 / 233280;
      var t = (i + r1) / 34 * TAU, near = Math.min(v.lw, v.lh) * (0.42 + r2 * 0.28), th = 0.006 + r1 * 0.012;
      g.moveTo(x + Math.cos(t) * near, y + Math.sin(t) * near); g.lineTo(x + Math.cos(t - th) * far, y + Math.sin(t - th) * far); g.lineTo(x + Math.cos(t + th) * far, y + Math.sin(t + th) * far); g.closePath();
    }
    g.fill();
  }
  function drawDust(v, dust) {
    var m = Scene.sign(v);
    for (var i = 0; i < dust.length; i++) {
      var d = dust[i], k = d.t / 0.5;
      if (k >= 1 || !Scene.project(v, d.x * m, 0.05, d.z * m, pr)) continue;
      g.globalAlpha = (1 - k) * 0.8; g.strokeStyle = '#fff6df'; g.lineWidth = 5 * (1 - k) + 1;
      g.beginPath(); g.ellipse(pr[0], pr[1], pr[2] * (0.2 + k * 1.5), pr[2] * (0.06 + k * 0.36), 0, 0, TAU); g.stroke();
      g.lineWidth = 4 * (1 - k); g.beginPath();
      for (var j = 0; j < 9; j++) { var t = Math.PI * (1 + (j + 0.5) / 9), r0 = pr[2] * (0.15 + k * 0.8), r1 = pr[2] * (0.5 + k * 1.1); g.moveTo(pr[0] + Math.cos(t) * r0, pr[1] + Math.sin(t) * r0 * 0.7); g.lineTo(pr[0] + Math.cos(t) * r1, pr[1] + Math.sin(t) * r1 * 0.7); }
      g.stroke(); g.globalAlpha = 1;
    }
  }

  // ---- 案内 ----
  function actName(dev, p, solo) { return dev === 'key' ? (p === 1 && !solo ? 'Enter' : 'Space') : 'クリック'; }
  function hintOf(v, s, dev, solo) {
    var act = actName(dev, v.p, solo), touch = dev === 'touch';
    switch (Sim.roleOf(s, v.p)) {
      case 'serve': return touch ? '指をはじいて サーブ' : act + 'で サーブ（左右にねらえる）';
      case 'receive': return '手を 輪の中へ！ 止めて待つ';
      case 'ready':
        if (Sim.canJump(s, v.p)) return touch ? '' : act + '＝跳んで止める ／ そのまま＝受ける';
        return s.phase === PH.HANG ? '来るぞ！ 打つ人の肩を見て' : s.phase === PH.SERVE ? '相手のサーブ' : '';
      case 'spike': return touch ? 'すき間の向きへ はじく！' : 'すき間へ ' + act + '！';
      case 'block': return '手を左右に動かして 止めろ！';
      case 'jump': return '跳ぶ準備… 打つ人の肩を見て';
      case 'toss': return '手を ボールの下へ！（トス）';
      case 'front': return s.phase === PH.SERVE ? 'あなたは前の人（ブロックとトス）' : '';
    }
    return '';
  }
  function drawHint(v, s, dev, solo) {
    var top = solo ? 36 : 78;
    var str = hintOf(v, s, dev, solo);
    if (!str) return;
    var big = s.points < BIG_HINT_POINTS, size = big ? Math.min(26, v.lw / 20) : Math.min(17, v.lw / 26), spike = Sim.roleOf(s, v.p) === 'spike', y = spike ? v.lh - 22 : top;   // 打つとき以外は上（手元と輪を隠さない）
    if (spike) size = Math.min(size, 20);
    font(size);
    var w = g.measureText(str).width + size * 1.6, max = v.lw - 16;
    if (w > max) { size *= max / w; w = max; }
    if (solo && !spike && w > v.lw - 2 * 262) y = 78;         // 左上の得点と重なるなら、1段下げる
    pill(v.lw / 2 - w / 2, y - size * 0.85, w, size * 1.7, 'rgba(16,14,26,.62)');
    plain(str, v.lw / 2, y + 1, size, big ? '#fff6cf' : '#f2f2f2');
  }
  function jumpRect(v) { var w = 210, h = 74; return { x: v.lw / 2 - w / 2, y: v.lh - h - 16, w: w, h: h }; }
  function drawJumpButton(v, s, dev) {
    if (dev !== 'touch' || !Sim.canJump(s, v.p)) return;
    var r = jumpRect(v);
    pill(r.x, r.y + 5, r.w, r.h, 'rgba(120,50,0,.85)'); pill(r.x, r.y, r.w, r.h, '#ff9a35');
    plain('跳んで止める', v.lw / 2, r.y + r.h / 2 + 1, 28, '#fff');
  }
  function drawBlink(v) {
    if (v.blink <= 0) return;
    var h = v.lh / 2 * (1 - Math.abs(v.blink - 0.5) * 2) * 1.05;
    g.fillStyle = '#0a0810'; g.fillRect(0, 0, v.lw, h); g.fillRect(0, v.lh - h, v.lw, h);
  }
  /** 協力で、いまの役を端に出す */
  function drawRoleTag(v, s) {
    if (s.mode !== C.MODE.COOP) return;
    var str = (v.p + 1) + 'P ' + (Sim.mainOf(s, 0) === v.p ? '後ろ：受けて打つ' : '前：止めて上げる');
    font(16, 800); var w = g.measureText(str).width + 24;
    pill(10, 108, w, 30, 'rgba(16,14,26,.6)'); plain(str, 10 + w / 2, 124, 16, '#fff');
  }
  /** 1人のときは左上（頭の上のボールを隠さない）、2人のときは真ん中 */
  function drawScore(s, names, solo) {
    var w = 236, h = 38, mx = solo ? w / 2 + 12 : W / 2, x = mx - w / 2, y = 8, i;
    pill(x, y, w, h, 'rgba(16,14,26,.72)');
    for (i = 0; i < 2; i++) {
      var side = i ? 1 : -1;
      plain(s.score[i], mx + side * 34, y + h / 2 + 1, 28, '#fff');
      plain(names[i], mx + side * 84, y + h / 2 + 1, 15, i ? '#8ec2ff' : '#ffb27a');
    }
    plain('-', mx, y + h / 2, 20, 'rgba(255,255,255,.6)');
    if (s.cross > C.RALLY_SPEEDUP_FROM && s.phase !== PH.POINT && s.phase !== PH.OVER) text('ラリー ' + s.cross, mx, y + h + 18, 18, GOLD);
  }

  /** o = { playing, names, solo, devs, calm, dust, gapHint } */
  function draw(views, s, tf, dt, o) {
    g.clearRect(0, 0, W, H);
    if (!o.playing) return;
    for (var i = 0; i < views.length; i++) {
      var v = views[i], dev = o.devs[v.p];
      g.save(); g.beginPath(); g.rect(v.lx, 0, v.lw, v.lh); g.clip(); g.translate(v.lx, 0);
      drawLines(v, s, tf, o.calm); drawDust(v, o.dust); drawTarget(v, s, tf); drawBallArrow(v, s); drawSpike(v, s, tf, dev, o.gapHint);
      drawBlink(v); drawHint(v, s, dev, o.solo); drawJumpButton(v, s, dev); drawPops(v, dt); drawRoleTag(v, s);
      g.restore();
    }
    if (views.length > 1) { g.fillStyle = '#14101c'; g.fillRect(W / 2 - 3, 0, 6, H); }
    drawScore(s, o.names, o.solo);
  }

  MV.Overlay = { init: init, reset: reset, onEvent: onEvent, draw: draw, resize: resize, jumpRect: jumpRect };
})(window);
