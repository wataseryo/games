/* ハコサッカー：進行・操作・カメラ・画面の文字 */
(function () {
  'use strict';
  var HS = globalThis.HS, Sim = HS.Sim, P = Sim.P, V = HS.V, AI = HS.AI, G = HS.Gfx, A = HS.Audio;
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('gl'), hud = $('hud'), hx = hud.getContext('2d');
  var MATCH = 120, REC = 4, TEAM_NAME = ['きいろ', 'むらさき'], TEAM_CSS = ['#ffb31a', '#9a6bff'];
  var KEYS = [
    { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['Space'], boost: ['KeyF', 'KeyG', 'KeyV'], cam: 'KeyQ' },
    { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['Enter', 'NumpadEnter'], boost: ['KeyL', 'Semicolon', 'Period'], cam: 'KeyK' }
  ];
  var s = null, mode = 'demo', level = 1, mods = true, look = {}, acc = 0, paused = false, cams = [], views = [], rec = [], recN = 0, rep = null, time = 0, flash = 0, shake = 0, lastT = 0, slow = 1, scale = 1, slowFrames = 0, frames = 0, resultAt = 0, banner = null, demoCam = null;
  var down = {}, touch = { x: 0, y: 0, jump: false, boost: false }, mouse = { l: false, r: false }, padCam = [false, false];
  try { level = +(localStorage.getItem('hako-soccer-level') || 1); mods = localStorage.getItem('hako-soccer-mods') !== '0'; } catch (e) { /* 保存できない環境 */ }

  // --- 火花や炎 ---
  var parts = [], buf = new Float32Array(G.MAXP * 8);
  function spark(p, v, life, size, col, g, grow) { if (parts.length < G.MAXP) parts.push({ p: p.slice(), v: v, t: life, l: life, s: size, c: col, g: g || 0, w: grow || 0 }); }
  function rnd(a) { return (Math.random() * 2 - 1) * a; }
  function burst(p, n, sp, col, life, size, g, dir) { for (var i = 0; i < n; i++) { var v = V.mul(V.norm([rnd(1), rnd(1), rnd(1)]), sp * (.3 + Math.random() * .7)); if (dir) v = V.add(v, dir, sp * .6); spark(p, v, life * (.5 + Math.random() * .5), size * (.6 + Math.random() * .8), col, g); } }
  function updateParts(dt) {
    var n = 0, i, o;
    for (i = 0; i < parts.length; i++) { o = parts[i]; o.t -= dt; if (o.t <= 0) continue; o.v[1] -= o.g * dt; o.p = V.add(o.p, o.v, dt); if (o.p[1] < .1 && o.g) { o.p[1] = .1; o.v[1] *= -.4; } o.s += o.w * dt; parts[n++] = o; }
    parts.length = n;
    for (i = 0; i < n; i++) { o = parts[i]; var k = i * 8, a = o.t / o.l; buf[k] = o.p[0]; buf[k + 1] = o.p[1]; buf[k + 2] = o.p[2]; buf[k + 3] = o.s; buf[k + 4] = o.c[0]; buf[k + 5] = o.c[1]; buf[k + 6] = o.c[2]; buf[k + 7] = a; }
    return n;
  }
  function trail(cars, ball, dt) {
    cars.forEach(function (c) {
      var back = V.add(c.p, c.f, -1.4), tc = G.TEAM[c.team];
      if (c.burning) for (var i = 0; i < 3; i++) spark(V.add(back, c.f, -i * .25), V.add(V.mul(c.f, -7 - Math.random() * 5), [rnd(1), rnd(1), rnd(1)], 1), .16 + Math.random() * .22, .30, i ? [tc[0] * .9, tc[1] * .8, tc[2] * .9] : [1, .8, .5], 0, .6);
      if (c.on && c.slide > 4.5 && c.u[1] > .8) spark(V.add(back, [rnd(.7), -.3, 0]), [rnd(1), 1, rnd(1)], .5, .3, [.16, .15, .16], 0, 1.6);
    });
    var sp = V.len(ball.v || [0, 0, 0]); if (sp > 22) spark(ball.p, [rnd(.5), rnd(.5), rnd(.5)], .35, .7 * (ball.r || P.BR), sp > 33 ? [.8, .35, .12] : [.16, .26, .42], 0, -1.5);
  }

  // --- 操作 ---
  function any(l) { return l.some(function (k) { return down[k]; }); }
  function readKeys(k, o) { if (any(k.up)) o.th += 1; if (any(k.down)) o.th -= 1; if (any(k.right)) o.st += 1; if (any(k.left)) o.st -= 1; if (any(k.jump)) o.jump = true; if (any(k.boost)) o.boost = true; }
  function dz(x) { return Math.abs(x) < .18 ? 0 : x; }
  function readPad(g, o, who) {
    if (!g) return; var b = g.buttons, on = function (i) { return !!(b[i] && b[i].pressed); }, x = dz(g.axes[0] || 0) + (on(15) ? 1 : 0) - (on(14) ? 1 : 0), y = dz(g.axes[1] || 0) + (on(13) ? 1 : 0) - (on(12) ? 1 : 0), tr = (b[7] ? b[7].value : 0) - (b[6] ? b[6].value : 0);
    o.st += x; o.padPit = -y; o.th += Math.abs(tr) > .08 ? tr : -y; if (on(0)) o.jump = true; if (on(1) || on(2) || on(5)) o.boost = true;
    if (on(3) && !padCam[who]) toggleCam(who); padCam[who] = on(3);
  }
  function pads() { var l = navigator.getGamepads ? navigator.getGamepads() : []; return Array.prototype.filter.call(l, function (g) { return g && g.connected; }); }
  function readInputs() {
    var g = pads(), hum = s.cars.filter(function (c) { return c.human; });
    hum.forEach(function (c, i) {
      var o = { th: 0, st: 0, jump: false, boost: false };
      if (hum.length === 1) { readKeys(KEYS[0], o); readKeys(KEYS[1], o); readPad(g[0], o, 0); o.st += touch.x; o.th += touch.y; o.jump = o.jump || touch.jump || mouse.r; o.boost = o.boost || touch.boost || mouse.l; }
      else { readKeys(KEYS[i], o); readPad(g.length > 1 ? g[i] : (i === 1 ? g[0] : null), o, i); }
      var n = c.inp; n.th = V.clamp(o.th, -1, 1); n.st = V.clamp(o.st, -1, 1); n.pit = V.clamp(o.padPit || n.th, -1, 1); n.jump = o.jump; n.boost = o.boost;
    });
  }
  function toggleCam(i) { if (cams[i]) { cams[i].ball = !cams[i].ball; cams[i].msg = 1.4; A.fx('ui'); } }

  // --- カメラ ---
  function newCam() { return { ball: true, dir: null, e: null, lift: 0, fov: 1.05, msg: 0 }; }
  function inside(p) { for (var i = 0; i < 3; i++) { var q = Sim.surf(p); if (q.d >= .7) break; p = V.add(p, q.n, .7 - q.d); } return p; }
  function follow(cm, c, ball, dt, snap) {
    var want, up = 0, d = V.sub(ball.p, c.p), hd = Math.hypot(d[0], d[2]);
    if (cm.ball) { want = hd > 1.5 ? [d[0] / hd, 0, d[2] / hd] : cm.dir || c.f; up = V.clamp(Math.atan2(d[1] - .8, Math.max(4, hd)), -.5, .95); }
    else { var f = [c.f[0], 0, c.f[2]], l = V.len(f); want = l > .25 ? V.mul(f, 1 / l) : cm.dir || [0, 0, 1]; up = V.clamp(c.on ? c.f[1] * .7 : c.v[1] * .015, -.5, .7); }
    var k = snap ? 1 : 1 - Math.exp(-dt * (cm.ball ? (hd < 5 ? 3.5 : 9) : 7));
    if (!cm.dir) cm.dir = want;
    var a = Math.atan2(cm.dir[0], cm.dir[2]), b = Math.atan2(want[0], want[2]), da = Math.atan2(Math.sin(b - a), Math.cos(b - a)); a += da * k; cm.dir = [Math.sin(a), 0, Math.cos(a)];
    cm.lift += (up - cm.lift) * (snap ? 1 : 1 - Math.exp(-dt * 7));
    var sp = V.len(c.v), tall = views.length > 1 && innerWidth < innerHeight * 2.2;
    cm.fov += ((tall ? 1.16 : .98) + Math.min(.20, sp * .0065) + (c.burning ? .05 : 0) - cm.fov) * (snap ? 1 : 1 - Math.exp(-dt * 5));
    // 壁や天井では、面からはなれる向きへ目を引く（車が画面の端に行かないように）
    var top = c.on ? V.norm(V.add([0, .35, 0], c.u)) : [0, 1, 0]; cm.n = V.norm(V.add(cm.n || top, V.sub(top, cm.n || top), snap ? 1 : 1 - Math.exp(-dt * 6)));
    var e = V.add(V.add(V.add(c.p, cm.dir, -(7.4 + sp * .035) * Math.cos(cm.lift * .6)), cm.n, 2.7 + (1 - cm.n[1]) * 1.6), [0, -cm.lift * 2.6, 0]);
    e = inside([e[0], Math.max(.8, e[1]), e[2]]);
    // 壁に押されて車に寄りすぎたら、上と後ろへ逃がす
    var near = V.len(V.sub(e, c.p)); if (near < 6.8) e = inside(V.add(e, V.norm(V.add([0, c.p[1] > P.H * .6 ? -.5 : .8, 0], c.f, -.8)), (6.8 - near) * 1.25));
    cm.e = !cm.e || snap ? e : V.add(cm.e, V.sub(e, cm.e), 1 - Math.exp(-dt * 26));
    var pit = cm.lift * .62 - .13, look = V.norm([cm.dir[0] * Math.cos(pit), Math.sin(pit), cm.dir[2] * Math.cos(pit)]);
    // 壁ぎわで目が寄ったときも、車が画面に残るように少し車のほうを見る
    var tc = V.norm(V.sub(V.add(c.p, [0, 1.2, 0]), cm.e)); look = V.norm(V.add(look, tc, V.clamp((.97 - V.dot(look, tc)) * 4, .12, 1.4)));
    var q = shake * .05; return { e: V.add(cm.e, [rnd(q), rnd(q), rnd(q)]), f: look, fov: cm.fov };
  }
  function watch(st, ball, dt, t, side, z) {           // 観客席からの目（タイトルとリプレイ）
    var e = inside([side * 17, 4.5 + Math.sin(t * .4), z]), d = V.sub(ball.p, e); if (!st.f) { st.e = e; st.f = V.norm(d); st.fov = .8; }
    var k = 1 - Math.exp(-dt * 13); st.e = V.add(st.e, V.sub(e, st.e), 1 - Math.exp(-dt * 1.2)); st.f = V.norm(V.add(st.f, V.sub(V.norm(d), st.f), k)); st.fov += (V.clamp(17 / Math.max(8, V.len(d)), .55, 1.05) - st.fov) * k; return st;
  }

  // --- 試合 ---
  function begin(m) {
    var o = { solo: { humans: [0], cpus: [1] }, vs: { humans: [0, 1], cpus: [] }, coop: { humans: [0, 0], cpus: [1, 1] }, demo: { humans: [], cpus: [0, 1, 0, 1] } }[m];
    mode = m; s = Sim.create({ humans: o.humans, cpus: o.cpus, time: m === 'demo' ? 9999 : MATCH, mods: m === 'demo' || mods }); if (m === 'demo') s.t = .01;
    if (m === 'coop') s.cars[1].tint = [1.0, .34, .22];
    cams = o.humans.map(newCam); rep = null; rec = []; parts.length = 0; acc = 0; paused = false; banner = null; resultAt = 0; demoCam = {}; slow = 1; flash = 0; release();
    if (m !== 'demo') { show(null); A.music(true); } else { A.quiet(); }
    document.body.classList.toggle('playing', m !== 'demo'); $('bar').hidden = m === 'demo'; layout(); score();
  }
  function show(id) { ['title', 'pause', 'result'].forEach(function (k) { $(k).hidden = k !== id; }); }
  function pause(on) { if (mode === 'demo' || s.over) return; paused = on; show(on ? 'pause' : null); if (on) { A.quiet(); release(); } A.music(!on); }
  function title() { begin('demo'); show('title'); A.music(false); }
  function say(t, sub, col, sec, small) { banner = { small: small, t: t, sub: sub || '', col: col || '#fff', life: sec, max: sec }; }
  function score() { $('s0').textContent = s.score[0]; $('s1').textContent = s.score[1]; var t = Math.ceil(s.time); $('clock').textContent = s.sudden ? '延長' : Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); $('clock').classList.toggle('hot', !s.sudden && s.time < 10.01); }
  function who(c) { if (!c) return ''; if (!c.human) return 'コンピューター'; var h = s.cars.filter(function (k) { return k.human; }); return h.length === 1 ? 'あなた' : 'プレイヤー' + (h.indexOf(c) + 1); }
  function result() {
    var a = s.score[0], b = s.score[1], w = a > b ? 0 : 1; show('result'); A.quiet(); A.music(false);
    $('rt').textContent = mode === 'vs' ? 'プレイヤー' + (w + 1) + ' の勝ち！' : w ? 'まけ…' : 'かち！'; $('rt').style.color = TEAM_CSS[w]; $('rs').textContent = a + ' － ' + b;
    var txt = ''; if (mode !== 'vs') { try { var k = 'hako-soccer-win-' + mode + level, n = +(localStorage.getItem(k) || 0); if (!w) { n++; localStorage.setItem(k, n); } txt = AI.LEVELS[level].name + 'に勝った回数：' + n + '回'; } catch (e) { /* 保存できない環境 */ } }
    if (mode === 'coop') txt = 'ゴール　プレイヤー1：' + s.cars[0].goals + '　プレイヤー2：' + s.cars[1].goals + '　／　' + txt;
    var sv = s.cars.filter(function (c) { return c.human; }).map(function (c) { return c.saves; }); txt += (txt ? '　／　' : '') + 'ナイスセーブ：' + (sv.length > 1 ? 'プレイヤー1 ' + sv[0] + '回　プレイヤー2 ' + sv[1] + '回' : sv[0] + '回'); $('rx').textContent = txt; setTimeout(function () { $('again').focus(); }, 500);
  }
  function events() {
    s.ev.forEach(function (e) {
      var quiet = mode === 'demo', v = e.s || 0; if (!quiet) A.fx(e.t, e.t === 'pad' ? e.big : v);
      if (e.t === 'hit') { burst(e.p, Math.min(26, 4 + v * .7), 3 + v * .35, [1, .85, .55], .4, .13, 9); if (v > 20) { spark(e.p, [0, 0, 0], .22, .6, [.7, .6, .5], 0, 16); shake = Math.max(shake, Math.min(3, v / 14)); } }
      else if (e.t === 'bounce' && v > 9) burst(e.p, 8, v * .3, [.5, .6, .8], .35, .11, 4, e.n);
      else if (e.t === 'bump') { burst(e.p, 20, 9, [1, .6, .25], .5, .14, 12); shake = Math.max(shake, 1.6); }
      else if (e.t === 'jump' || e.t === 'flip') burst(V.add(e.c.p, e.c.u, -.4), 9, 4, [.5, .55, .7], .3, .16, 0);
      else if (e.t === 'pad') burst(e.p, e.big ? 26 : 9, e.big ? 8 : 4, [1, .75, .2], .5, .14, -4);
      else if (e.t === 'count' && !quiet && !(s.mod.name && e.n > 1)) say(String(e.n), '', '#fff', .95); else if (e.t === 'go' && !quiet) say('ゴー！', '', '#ffe38a', .8);
      else if (e.t === 'mod' && !quiet) say(e.name, e.sub, '#8ff0ff', 2.1);
      else if (e.t === 'save') { burst(e.p, 30, 10, [.4, .9, 1], .6, .18, 3); if (!quiet) say('ナイスセーブ！', who(e.c), TEAM_CSS[e.c.team], 1.3, true); }
      else if (e.t === 'sudden') say('延長戦！', '先に1点とったら勝ち', '#ffe38a', 2.6);
      else if (e.t === 'goal') {
        flash = 1; shake = 5; slow = .35; var c = G.TEAM[e.team]; burst(e.p, 420, 34, [c[0], c[1], c[2]], 1.5, .34, 9); burst(e.p, 160, 18, [1, .95, .85], 1.0, .28, 3); spark(e.p, [0, 0, 0], .5, 2, [c[0], c[1], c[2]], 0, 60);
        if (!quiet) { say('ゴール！！', (s.own ? 'オウンゴール' : who(s.scorer)) + '　時速 ' + Math.round(s.shot) + ' km', TEAM_CSS[e.team], 2.2); score(); }
      } else if (e.t === 'over' && !quiet) { say('しゅうりょう！', '', '#fff', 1.8); resultAt = 1.9; A.quiet(); }
    });
    s.ev.length = 0;
  }
  function snap(o) { return { r: o.r, p: o.p, f: o.f, u: o.u, v: o.v, team: o.team, tint: o.tint, steer: o.steer, roll: o.roll, burning: o.burning, on: o.on, slide: o.slide }; }
  function record() { if (recN++ % 2) return; rec.push({ b: snap(s.ball), c: s.cars.map(snap), g: s.phase === 'goal' }); if (rec.length > REC * 60) rec.shift(); }
  function mix(a, b, k) { var o = snap(a); o.p = V.add(a.p, V.sub(b.p, a.p), k); o.f = V.norm(V.add(a.f, V.sub(b.f, a.f), k)); var u = V.add(a.u, V.sub(b.u, a.u), k); o.u = V.norm(V.add(u, o.f, -V.dot(u, o.f))); return o; }
  function startReplay() {
    var g = rec.findIndex(function (r) { return r.g; }); if (g < 0) g = rec.length; var z = s.ball.p[2] > 0 ? 1 : -1;
    rep = { from: Math.max(0, g - 190), end: Math.min(rec.length - 1, g + 24), goal: g, cam: {}, side: s.ball.p[0] > 0 ? -1 : 1, z: z * (P.HZ - 17), boom: false }; rep.i = rep.from; A.quiet(); layout();
  }
  function endReplay() { rep = null; rec = []; parts.length = 0; banner = null; Sim.afterGoal(s); cams.forEach(function (c) { c.e = null; c.dir = null; }); flash = 0; layout(); }

  // --- 画面の大きさと分割 ---
  var dpr = 1;
  function layout() {
    var w = innerWidth, h = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); var r = dpr * scale, lim = Math.sqrt(2600000 / (w * h * r * r)); if (lim < 1) r *= lim;
    var W = Math.round(w * r), H = Math.round(h * r); if (cv.width !== W || cv.height !== H) G.resize(W, H);
    hud.width = Math.round(w * dpr); hud.height = Math.round(h * dpr);
    var n = rep || mode === 'demo' ? 1 : cams.length; views = [];
    for (var i = 0; i < n; i++) { if (n === 1) views.push({ rect: [0, 0, W, H], css: [0, 0, w, h] }); else if (w >= h) views.push({ rect: [Math.round(W / 2) * i, 0, Math.round(W / 2), H], css: [w / 2 * i, 0, w / 2, h] }); else views.push({ rect: [0, i ? 0 : Math.round(H / 2), W, Math.round(H / 2)], css: [0, h / 2 * i, w, h / 2] }); }
  }
  function text(t, x, y, size, col, al) { hx.font = '900 ' + size + 'px "Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI",sans-serif'; hx.textAlign = al || 'center'; hx.textBaseline = 'middle'; hx.lineJoin = 'round'; hx.lineWidth = size * .16; hx.strokeStyle = 'rgba(16,12,40,.75)'; hx.strokeText(t, x, y); hx.fillStyle = col; hx.fillText(t, x, y); }
  function drawHud(dt) {
    hx.setTransform(dpr, 0, 0, dpr, 0, 0); hx.clearRect(0, 0, innerWidth, innerHeight); if (mode === 'demo' && !rep) return;
    var w = innerWidth, h = innerHeight, coarse = document.body.classList.contains('touch');
    if (rep) { if (Math.floor(time * 1.6) % 2 === 0) text('● リプレイ', 24, h - 34, 22, '#fff', 'left'); text('ジャンプでとばす', w - 24, h - 34, 15, '#fff', 'right'); }
    else views.forEach(function (vw, i) {
      var r = vw.css, c = s.cars[i], cm = cams[i]; if (!c || !vw.c) return;
      var R = V.clamp(Math.min(r[2], r[3]) * .085, 30, 56), x = coarse ? r[0] + r[2] / 2 : r[0] + r[2] - R - 26, y = r[1] + r[3] - R - (coarse ? 8 : 24), k = c.boost / 100;
      hx.lineCap = 'round'; hx.lineWidth = R * .26; hx.beginPath(); hx.arc(x, y, R, Math.PI * .75, Math.PI * 2.25); hx.strokeStyle = 'rgba(16,12,40,.55)'; hx.stroke();
      if (k > .01) { hx.beginPath(); hx.arc(x, y, R, Math.PI * .75, Math.PI * (.75 + 1.5 * k)); hx.strokeStyle = c.burning ? '#fff3c4' : k < .2 ? '#ff6b5a' : '#ffc53a'; hx.stroke(); }
      text(String(Math.round(c.boost)), x, y - 1, R * .62, '#fff'); text('ブースト', x, y + R * .62, Math.max(10, R * .25), '#fff');
      // ボールが画面の外なら、矢印で方向を出す
      var b = G.project(vw.c, s.ball.p);
      if (!b.front || Math.abs(b.x) > 1.02 || Math.abs(b.y) > 1.05) { var sx = b.x, sy = b.front ? b.y : -Math.abs(b.y) - .3, a = Math.atan2(-sy, sx), ax = r[0] + r[2] / 2 + Math.cos(a) * r[2] * .40, ay = r[1] + r[3] / 2 + Math.sin(a) * r[3] * .36; hx.save(); hx.translate(ax, ay); hx.rotate(a); hx.beginPath(); hx.moveTo(24, 0); hx.lineTo(-10, -16); hx.lineTo(-3, 0); hx.lineTo(-10, 16); hx.closePath(); hx.fillStyle = '#fff'; hx.strokeStyle = 'rgba(16,12,40,.7)'; hx.lineWidth = 6; hx.lineJoin = 'round'; hx.stroke(); hx.fill(); hx.restore(); }
      // 相手と仲間の目じるし
      s.cars.forEach(function (o) { if (o === c) return; var q = G.project(vw.c, V.add(o.p, [0, 1.9, 0])); if (!q.front || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) return; var px = r[0] + (q.x + 1) / 2 * r[2], py = r[1] + (1 - q.y) / 2 * r[3]; hx.beginPath(); hx.moveTo(px - 8, py - 11); hx.lineTo(px + 8, py - 11); hx.lineTo(px, py); hx.closePath(); hx.fillStyle = o.tint ? '#ff6a45' : TEAM_CSS[o.team]; hx.strokeStyle = 'rgba(16,12,40,.7)'; hx.lineWidth = 3; hx.stroke(); hx.fill(); });
      if (cm.msg > 0) { cm.msg -= dt; text(cm.ball ? 'カメラ：ボールを見る' : 'カメラ：車の前を見る', r[0] + r[2] / 2, r[1] + r[3] * .74, 17, '#fff'); }
      if (s.phase === 'count' && !coarse && s.score[0] + s.score[1] === 0) {
        var ks = i ? ['矢印キー', 'Enter', 'L'] : ['WASD', 'スペース', 'F'], fs = V.clamp(r[2] * .026, 13, 20);
        text('走る ' + ks[0] + '　ジャンプ ' + ks[1] + '　ブースト ' + ks[2] + '（押しっぱなし）', r[0] + r[2] / 2, r[1] + r[3] * .955, views.length > 1 ? Math.min(fs, r[2] * .025) : fs, '#fff');
      }
      if (views.length > 1 && s.phase === 'count') text('プレイヤー' + (i + 1), r[0] + r[2] / 2, r[1] + r[3] * .70, 24, i && mode === 'coop' ? '#ff8a6a' : TEAM_CSS[c.team]);
    });
    if (views.length > 1) { hx.fillStyle = '#100c28'; if (w >= h) hx.fillRect(w / 2 - 2, 0, 4, h); else hx.fillRect(0, h / 2 - 2, w, 4); }
    if (banner) {
      banner.life -= dt; if (banner.life <= 0) banner = null; else {
        var t = banner.max - banner.life, z = t < .16 ? .4 + t / .16 * .75 : t < .26 ? 1.15 - (t - .16) * 1.5 : 1, fs = Math.min(w * .13, h * .20) * z * (banner.small ? .34 : 1), by = banner.small ? Math.max(96, h * .17) : h * .36; hx.globalAlpha = Math.min(1, banner.life * 5); text(banner.t, w / 2, by, fs, banner.col); if (banner.sub) text(banner.sub, w / 2, by + fs * .85, Math.max(16, fs * .24), '#fff'); hx.globalAlpha = 1;
      }
    }
  }

  // --- 毎フレーム ---
  function frame(now) {
    requestAnimationFrame(frame); var real = Math.min(.05, (now - lastT) / 1000 || .016); lastT = now;
    // 重い端末では、画面の細かさを少し下げる
    if (!paused && document.hasFocus()) { frames++; if (real > .0235) slowFrames++; if (frames >= 90) { if (slowFrames > 50 && scale > .5) { scale *= .8; layout(); } frames = slowFrames = 0; } }
    if (paused) return; time += real; A.tick();
    var dt = real * slow; slow += (1 - slow) * Math.min(1, real * 1.6); flash = Math.max(0, flash - real * .8); shake = Math.max(0, shake - real * 9);
    // コートの変化はじわっと見た目に出す
    ['ice', 'moon', 'bounce'].forEach(function (k) { var w = s.modName === k ? 1 : 0; look[k] = Math.abs(w - (look[k] || 0)) < .01 ? w : (look[k] || 0) + (w - (look[k] || 0)) * Math.min(1, real * 3); });
    var sc;
    if (rep) {
      var sp = rep.i > rep.goal - 26 ? .42 : 1; rep.i += real * 60 * sp; if (rep.i >= rep.end) { endReplay(); return; }
      var a = rec[Math.floor(rep.i)], b = rec[Math.min(rec.length - 1, Math.floor(rep.i) + 1)], k = rep.i % 1, ball = mix(a.b, b.b, k), cs = a.c.map(function (c, i) { return mix(c, b.c[i], k); });
      if (a.g && !rep.boom) { rep.boom = true; flash = 1; var tc = G.TEAM[s.scoredBy]; burst(ball.p, 420, 34, tc, 1.5, .34, 9); A.fx('goal'); }
      trail(cs, ball, real); sc = { ball: ball, cars: cs, pads: s.pads, t: time, flash: flash, hideBall: a.g }; views[0].cam = watch(rep.cam, ball, real, time, rep.side, rep.z);
    } else {
      if (mode !== 'demo') readInputs();
      if (!s.over || resultAt > 0) {
        acc = Math.min(acc + dt, .06);
        while (acc >= Sim.DT && !rep) { acc -= Sim.DT; s.cars.forEach(function (c) { if (!c.human && s.phase === 'play') AI.drive(s, c, Sim.DT, mode === 'demo' ? 2 : level); }); Sim.step(s); if (s.phase !== 'count') record(); }
      }
      if (s.ev.length) events();
      if (s.phase === 'play' && mode !== 'demo') score();
      if (s.phase !== 'count' && !s.over) trail(s.cars, s.phase === 'goal' ? { p: [0, 0, 0] } : s.ball, dt);
      s.cars.forEach(function (c, i) { if (c.human) A.engine(i, V.len(c.v), c.burning, c.inp.th !== 0, !s.over && s.phase !== 'count' || s.phase === 'count' && c.human); });
      if (resultAt > 0 && (resultAt -= real) <= 0) { result(); }
      if (s.phase === 'goal' && s.t <= 0 && !s.over) { if (mode === 'demo') { Sim.afterGoal(s); s.t = .01; } else startReplay(); if (rep) return; }
      // 計算の刻みと画面の刻みのずれをならす
      var ex = s.phase === 'play' || s.phase === 'goal' ? acc : 0, put = function (o) { var q = snap(o); q.p = V.add(o.p, o.v, ex); return q; }, bl = put(s.ball), cars = s.cars.map(put);
      sc = { ball: bl, cars: cars, pads: s.pads, t: time, flash: flash, hideBall: s.phase === 'goal' };
      if (mode === 'demo') views[0].cam = watch(demoCam, bl, real, time, Math.sin(time * .1) > 0 ? 1 : -1, Math.sin(time * .13) * 22);
      else views.forEach(function (vw, i) { vw.cam = follow(cams[i], cars[i], bl, real, !cams[i].e); });
    }
    sc.look = look; G.draw(sc, views, buf, updateParts(rep ? real : dt)); drawHud(real);
  }

  // --- 入力のうけつけ ---
  function release() { down = {}; mouse.l = mouse.r = false; touch.x = touch.y = 0; touch.jump = touch.boost = false; }
  function isGameKey(c) { return KEYS.some(function (k) { return k.up.concat(k.down, k.left, k.right, k.jump, k.boost).indexOf(c) >= 0; }); }
  addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return; A.start(); var play = mode !== 'demo' && !paused && !resultShown();
    if (play && isGameKey(e.code)) e.preventDefault(); if (e.repeat) return;
    if (e.code === 'KeyM') { mute(); return; } if (e.code === 'Escape' || e.code === 'KeyP') { pause(!paused); return; }
    if (!play) return; down[e.code] = true;
    if (rep && (KEYS[0].jump.indexOf(e.code) >= 0 || KEYS[1].jump.indexOf(e.code) >= 0)) { endReplay(); return; }
    if (e.code === KEYS[0].cam) toggleCam(0); if (e.code === KEYS[1].cam) toggleCam(cams.length > 1 ? 1 : 0);
  });
  addEventListener('keyup', function (e) { delete down[e.code]; });
  addEventListener('blur', function () { release(); if (mode !== 'demo' && !paused) pause(true); });
  addEventListener('resize', function () { layout(); }); addEventListener('contextmenu', function (e) { if (e.target === hud) e.preventDefault(); });
  hud.addEventListener('mousedown', function (e) { if (rep) { endReplay(); return; } if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; });
  addEventListener('mouseup', function (e) { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
  function resultShown() { return !$('result').hidden; }
  function mute() { $('mute').textContent = A.mute() ? '音：オフ' : '音：オン'; }
  // スマホ：左半分がハンドル、右のボタンがジャンプとブースト
  var stick = null, base = [0, 0];
  addEventListener('touchstart', function () { document.body.classList.add('touch'); A.start(); }, { passive: true });
  hud.addEventListener('touchstart', function (e) { e.preventDefault(); if (rep) { endReplay(); return; } Array.prototype.forEach.call(e.changedTouches, function (t) { if (stick === null && t.clientX < innerWidth * .55) { stick = t.identifier; base = [t.clientX, t.clientY]; $('nub').style.transform = ''; $('stick').style.left = t.clientX + 'px'; $('stick').style.top = t.clientY + 'px'; $('stick').classList.add('on'); } }); }, { passive: false });
  hud.addEventListener('touchmove', function (e) { e.preventDefault(); Array.prototype.forEach.call(e.changedTouches, function (t) { if (t.identifier !== stick) return; var x = t.clientX - base[0], y = t.clientY - base[1], l = Math.hypot(x, y), m = 52; if (l > m) { x *= m / l; y *= m / l; } $('nub').style.transform = 'translate(' + x + 'px,' + y + 'px)'; var tx = x / m, ty = -y / m; touch.x = Math.abs(tx) < .12 ? 0 : tx; touch.y = Math.abs(ty) < .2 ? (Math.abs(tx) > .3 ? .8 : 0) : ty > 0 ? Math.min(1, ty * 1.6) : ty; }); }, { passive: false });
  function lift(e) { Array.prototype.forEach.call(e.changedTouches, function (t) { if (t.identifier === stick) { stick = null; touch.x = touch.y = 0; $('stick').classList.remove('on'); } }); }
  hud.addEventListener('touchend', lift); hud.addEventListener('touchcancel', lift);
  [['tj', 'jump'], ['tb', 'boost']].forEach(function (a) { var b = $(a[0]); b.addEventListener('pointerdown', function (e) { e.preventDefault(); if (rep) { endReplay(); return; } touch[a[1]] = true; b.classList.add('on'); }); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { b.addEventListener(n, function () { touch[a[1]] = false; b.classList.remove('on'); }); }); });
  $('tc').addEventListener('click', function () { toggleCam(0); });

  document.querySelectorAll('[data-a]').forEach(function (b) {
    b.addEventListener('click', function () { var a = b.dataset.a; A.start(); A.fx('ui'); b.blur(); if (a === 'solo' || a === 'vs' || a === 'coop') begin(a); else if (a === 'again') begin(mode); else if (a === 'title') title(); else if (a === 'resume') pause(false); else if (a === 'pause') pause(true); else if (a === 'mute') mute(); });
  });
  function levels() { document.querySelectorAll('[data-l]').forEach(function (b) { b.classList.toggle('sel', +b.dataset.l === level); b.setAttribute('aria-pressed', +b.dataset.l === level); }); }
  document.querySelectorAll('[data-l]').forEach(function (b) { b.addEventListener('click', function () { level = +b.dataset.l; levels(); A.start(); A.fx('ui'); try { localStorage.setItem('hako-soccer-level', level); } catch (e) { /* 保存できない環境 */ } }); });

  function modBtn() { $('mods').textContent = 'コートの変化：' + (mods ? 'あり' : 'なし'); $('mods').classList.toggle('sel', mods); $('mods').setAttribute('aria-pressed', mods); }
  $('mods').addEventListener('click', function () { mods = !mods; modBtn(); A.start(); A.fx('ui'); try { localStorage.setItem('hako-soccer-mods', mods ? '1' : '0'); } catch (e) { /* 保存できない環境 */ } }); modBtn();

  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  var okay = false; try { okay = G.init(cv); } catch (e) { console.error(e); }
  if (!okay) { $('title').hidden = false; $('lead').textContent = 'この端末では 3D の絵を出せませんでした。Chrome か Edge の新しいもので開いてください。'; return; }
  levels(); $('mute').textContent = A.isMuted() ? '音：オフ' : '音：オン'; title(); requestAnimationFrame(frame);
  HS.debug = { begin: begin, get s() { return s; }, get rep() { return rep; }, get scale() { return scale; }, cams: function () { return cams; } };
})();
