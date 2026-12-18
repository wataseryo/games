/*
 * render.js — 描画だけ。state を読み、events から演出を出す（ロジックには一切さわらない）
 *   draw(view, dt)   view = { s, alpha, phase, solo, cpus, demo, touch, best }
 *   onEvent(e, view) sim の出来事1つを演出にする
 * 座標：井戸は幅540の論理座標。高さ y（上が正）は sy() で画面の縦へ変える。
 */
(function (root) {
  'use strict';
  var KI = root.KI, C = KI.C, ST = KI.ST, STONE = KI.STONE, Sim = KI.Sim, D = KI.Draw, Frog = KI.Frog, TAU = Math.PI * 2;

  // ---- 調整用 ----
  var W = 540, WALL = 80, LAND_H = 820, MIN_H = 820;
  var FROG_X = [WALL + 30, W - WALL - 30];
  var BULGE = 130;                 // 飛ぶときに井戸の中央へふくらむ量
  var ROPE_SLACK = 470;            // 絵の上でのロープの長さ（近いほどたるむ）
  var CAM_RATIO = 0.43;            // 2匹の中間を、画面の下からどこに置くか
  var PAD_H = 118;                 // 縦画面の下のタップ目印（CSS px）
  var P_COLOR = ['#5fe0ac', '#f0b672'];

  var cv, c, dpr = 1, vw = 0, vh = 0, scale = 1, ox = 0, LH = 960, padSide = false;
  var cam = 0, time = 0, shake = 0, flash = 0, bestDone = false;
  var vis = [newVis(0), newVis(1)], parts = [], pops = [];

  function newVis(i) { return { x: FROG_X[i], y: 0, startX: FROG_X[i], amp: 0, hangT: 0, flat: 0, squash: 0 }; }
  function sy(y) { return LH - (y - cam); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function noise2(i, k) { var n = Math.imul(i + 101, 374761393) ^ Math.imul(k + 7, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }

  function init(canvas) { cv = canvas; c = cv.getContext('2d'); resize(); }
  function resize() {
    vw = root.innerWidth; vh = root.innerHeight; dpr = Math.min(root.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    if (vw / vh < 0.85) { scale = vw / W; if (vh / scale < MIN_H) scale = vh / MIN_H; }
    else scale = vh / LAND_H;
    LH = vh / scale; ox = (vw - W * scale) / 2; padSide = ox >= 100;
  }

  function reset(s) {
    vis = [newVis(0), newVis(1)]; parts.length = pops.length = 0; shake = flash = 0; bestDone = false;
    vis[0].y = s.f[0].y; vis[1].y = s.f[1].y;
    cam = camGoal(s);
  }
  function camGoal(s) {
    var lift = padSide ? 0 : PAD_H / scale * 0.45;
    var mid = s.splash ? s.water + 90 : (s.f[0].y + s.f[1].y) / 2;
    return Math.max(-170 - lift, mid - LH * CAM_RATIO - lift);
  }

  // ================ 演出 ================
  function pop(x, y, str, size, color, life) {
    if (pops.length > 10) pops.shift();
    pops.push({ x: clamp(x, 130, W - 130), y: y, str: str, size: size, color: color, t: 0, life: life || 1.1 });
  }
  function burst(x, y, n, color, speed, up) {
    for (var i = 0; i < n && parts.length < 160; i++) {
      var a = rnd(0, TAU), v = rnd(0.3, 1) * speed;
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (up || 0), r: rnd(2, 6), t: 0, life: rnd(0.4, 1), color: color });
    }
  }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function onEvent(e, view) {
    var s = view.s, v = vis[e.p] || vis[0], o = vis[1 - (e.p || 0)];
    switch (e.t) {
      case 'throw': o.startX = o.x; o.squash = 1; v.squash = 1; if (view.cpus[e.p]) pop(v.x, v.y + 70, 'のっ！', 38, '#fff', 0.6); break;
      case 'sync': pop(W / 2, v.y + 90, 'せーの！', 64, '#ffe066', 1.2); burst(v.x, v.y, 26, '#ffe066', 320); flash = 1; break;
      case 'off': pop(W / 2, v.y + 60, 'ずれた…', 44, '#a9b6d6', 1.1); v.flat = 0.7; break;
      case 'early': pop(v.x, v.y + 70, pick(['はやい！', 'まだ空中！']), 34, '#ff9d7a', 0.7); break;
      case 'bonk': pop(v.x, e.y + 50, 'べちっ', 54, '#ff9d7a'); burst(FROG_X[e.p], e.y, 14, '#d8dde8', 240); shake = 12; v.flat = 0.5; break;
      case 'stick': v.squash = 1; burst(FROG_X[e.p] + (e.p ? 24 : -24), s.f[e.p].y, 8, '#cfd8e6', 140);
        if (e.got) { pop(v.x, v.y + 70, '＋1 蛍', 42, '#e9ff70'); burst(v.x, v.y, 24, '#e9ff70', 260); } break;
      case 'slide': pop(v.x, v.y + 60, pick(['つるっ', 'あわわわ', 'すべる〜']), 36, '#8fe38a'); break;
      case 'jerk':
        pop(v.x, v.y + 60, pick(['ずるっ', 'ぐえっ', 'おもい…']), 46, '#ff8080'); shake = 8;
        o.amp = o.x - hangX(e.p); o.hangT = 0; o.flat = Math.max(o.flat, 0.25); break;
      case 'tired': pop(v.x, v.y + 70, pick(['もう…むり…', '手が…！']), 38, '#ffb0b0'); break;
      case 'crumble': pop(v.x, v.y + 60, 'がらがらっ', 44, '#d9b48a'); burst(FROG_X[e.p], s.f[e.p].y, 22, '#a58a6a', 260); shake = 10; break;
      case 'auto': pop(v.x, v.y + 70, 'じかんぎれ投げ！', 34, '#fff', 0.8); break;
      case 'dobon':
        pops.length = 0;
        pop(W / 2, s.water + 190, 'どぼーん！', 76, '#8fd3ff', 1.5); shake = 18;
        for (var i = 0; i < 2; i++) { burst(vis[i].x, s.water, 34, '#9bdcff', 380, 260); vis[i].y = s.water; } break;
      case 'exit': pop(W / 2, C.WELL_HEIGHT - 120, '脱出！！', 84, '#ffe066', 2.2); burst(W / 2, C.WELL_HEIGHT + 60, 70, '#ffe066', 460, 120); flash = 1; break;
      case 'timeup': pop(W / 2, cam + LH * 0.55, view.s.mode ? 'そこまで！' : '月がしずんだ…', 58, '#cfe0ff', 2); break;
    }
  }

  // ================ かえるの位置 ================
  function hangX(thrower) { return FROG_X[thrower] + (thrower ? -12 : 12); }

  function updateVis(view, dt) {
    var s = view.s, i;
    for (i = 0; i < 2; i++) {
      var f = s.f[i], v = vis[i], ty = f.y, tx = FROG_X[i], rate = 22;
      v.flat = Math.max(0, v.flat - dt); v.squash = Math.max(0, v.squash - dt * 4);
      if (s.over === KI.OVER.EXIT) {             // 2匹とも井戸のふちへ
        tx = i ? W - 130 : 130; ty = C.WELL_HEIGHT + 66 + Math.abs(Math.sin(time * 6 + i)) * 26; rate = 5;
      } else if (f.st === ST.FLY) {
        var u = clamp((s.tick + view.alpha - s.throwTick) / C.FLIGHT_TICKS, 0, 1);
        tx = v.startX + (FROG_X[i] - v.startX) * u + Math.sin(Math.PI * u) * BULGE * (i ? -1 : 1);
        v.x = tx; rate = 36;
      } else if (f.st === ST.HANG) {
        v.hangT += dt;
        tx = clamp(hangX(1 - i) + v.amp * Math.cos(v.hangT * 4) * Math.exp(-v.hangT * 1.5), WALL + 22, W - WALL - 22);
        ty += Math.abs(tx - hangX(1 - i)) * 0.35;
        v.x += (tx - v.x) * clamp(dt * 16, 0, 1); rate = 12;
      } else if (f.st === ST.SPLASH) { tx = W / 2 + (i ? 70 : -70); ty = s.water + Math.sin(time * 4 + i * 2) * 5; rate = 10; }
      else if (f.st === ST.SLIDE) tx += Math.sin(time * 40) * 2;
      if (f.st !== ST.FLY && f.st !== ST.HANG || s.over) v.x += (tx - v.x) * clamp(dt * rate, 0, 1);
      v.y += (ty - v.y) * clamp(dt * rate, 0, 1);
    }
    var goal = s.over === KI.OVER.EXIT ? C.WELL_HEIGHT - LH * 0.5 : camGoal(s);
    cam += (goal - cam) * (1 - Math.exp(-dt * 4.5));
    for (i = parts.length - 1; i >= 0; i--) {
      var p = parts[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 700 * dt;
      if (p.t > p.life) parts.splice(i, 1);
    }
    for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > pops[i].life) pops.splice(i, 1); }
    shake = Math.max(0, shake - dt * 30); flash = Math.max(0, flash - dt * 3);
  }

  // ================ 背景と壁 ================
  function drawBack(s) {
    var depth = clamp((cam + LH / 2) / C.WELL_HEIGHT, 0, 1);      // 上ほど明るい
    var g = c.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0, 'hsl(222,45%,' + (12 + depth * 18) + '%)'); g.addColorStop(1, 'hsl(225,48%,' + (6 + depth * 9) + '%)');
    c.fillStyle = g; c.fillRect(0, 0, W, LH);
    c.strokeStyle = 'rgba(150,175,230,.07)'; c.lineWidth = 2;
    var p = cam * 0.7, from = Math.floor(p / 56), n = Math.ceil(LH / 56) + 1;
    for (var k = from; k <= from + n; k++) {
      var y = LH - (k * 56 - p);
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
      for (var x = (k % 2 ? 40 : 90); x < W; x += 100) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 56); c.stroke(); }
    }
    var top = sy(C.WELL_HEIGHT);
    if (top > -60) drawOutside(top);
    // 4m ごとの目もり
    for (var m = 400; m < C.WELL_HEIGHT; m += 400) {
      var my = sy(m); if (my < -20 || my > LH + 20) continue;
      c.fillStyle = 'rgba(200,220,255,.13)'; c.fillRect(WALL, my - 1, W - WALL * 2, 2);
      D.text(c, m / 100 + 'm', W / 2, my - 14, 20, 'rgba(200,220,255,.35)', 'center', null);
    }
  }
  function drawOutside(top) {
    var g = c.createLinearGradient(0, top - 600, 0, top);
    g.addColorStop(0, '#14204a'); g.addColorStop(1, '#3d4f93');
    c.fillStyle = g; c.fillRect(0, top - 1200, W, 1200);
    c.fillStyle = '#fff6cf'; D.circle(c, 370, top - 270, 64); c.fill();
    c.fillStyle = '#fff';
    for (var i = 0; i < 24; i++) { D.circle(c, noise2(i, 5) * W, top - 60 - noise2(i, 9) * 520, 1 + noise2(i, 3) * 1.6); c.fill(); }
    D.text(c, '出口', W / 2, top - 22, 34, '#ffe066');
  }
  function drawRim(top) {
    if (top < -80) return;
    for (var k = 0; k < 2; k++) {
      var x = k ? W - WALL - 24 : 0;
      c.fillStyle = '#8a91a3'; D.roundRect(c, x, top - 30, WALL + 24, 34, 8); c.fill();
      c.strokeStyle = '#5c9a4a'; c.lineWidth = 4; c.lineCap = 'round';
      for (var j = 0; j < 9; j++) { var gx = x + 8 + j * 11, sw = Math.sin(time * 2 + j) * 3; c.beginPath(); c.moveTo(gx, top - 28); c.quadraticCurveTo(gx, top - 42, gx + sw + 4, top - 50 - j % 3 * 5); c.stroke(); }
    }
  }

  function drawWalls(s) {
    var lo = Math.max(-6, Math.floor(cam / C.STONE)), hi = Math.min(C.WELL_HEIGHT / C.STONE - 1, Math.ceil((cam + LH) / C.STONE));
    for (var i = lo; i <= hi; i++) for (var side = 0; side < 2; side++) drawStone(s, side, i);
  }
  function drawStone(s, side, i) {
    var kind = s.stones[side][i], y = sy((i + 1) * C.STONE), x = side ? W - WALL : 0, h = C.STONE, n = noise2(i, side), f = s.f[side];
    var shaking = kind === STONE.LOOSE && f.st === ST.STICK && f.looseIdx === i;
    if (kind === undefined) kind = STONE.DRY;
    c.save(); c.translate(x, y);
    if (shaking) c.translate(Math.sin(time * 60) * (1 + f.looseT / 40), 0);
    if (side) { c.translate(WALL, 0); c.scale(-1, 1); }           // 右の壁は左の壁の鏡写し
    if (kind === STONE.MOSS) drawMoss(n, h);
    else {
      var L = kind === STONE.LOOSE ? 0 : 46 + n * 12;
      c.fillStyle = kind === STONE.LOOSE ? '#9b7a58' : 'hsl(220,9%,' + L + '%)';
      D.roundRect(c, -8, 1.5, WALL + 8, h - 3, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(0, 4, WALL - 6, 4);
      c.fillStyle = 'rgba(20,25,40,.25)';
      for (var k = 0; k < 4; k++) c.fillRect(8 + noise2(i, k + 3) * 60, 10 + noise2(i, k + 7) * 22, 5, 3);
      if (kind === STONE.LOOSE) {
        c.strokeStyle = shaking && f.looseT > 90 ? '#ff5a4a' : '#3d2614'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(WALL, 6); c.lineTo(58, 18); c.lineTo(66, 26); c.lineTo(40, 36); c.moveTo(58, 18); c.lineTo(34, 10); c.lineTo(20, 22); c.stroke();
      }
    }
    if (s.mode === 1 && s.flies[side][i]) drawFly(WALL + 2, h / 2, i);
    c.restore();
  }
  function drawMoss(n, h) {
    c.fillStyle = '#2c7a3c'; D.roundRect(c, -8, 0, WALL + 8, h, 7); c.fill();
    c.fillStyle = '#46b453';
    D.circle(c, WALL - 4, 10, 11); c.fill(); D.circle(c, WALL - 6, 29, 12); c.fill(); D.circle(c, 24 + n * 30, 20, 12); c.fill();
    c.fillStyle = 'rgba(235,255,235,.75)';
    c.beginPath(); c.ellipse(WALL - 9, 7, 6, 2.5, -0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(WALL - 12, 25, 6, 2.5, -0.3, 0, TAU); c.fill();
    var drip = (time * 0.5 + n) % 1;                              // しずく
    c.fillStyle = 'rgba(170,230,255,' + (0.9 - drip * 0.9) + ')'; D.circle(c, WALL + 5, 36 + drip * 34, 3.5); c.fill();
  }
  function drawFly(x, y, seed) {
    var b = 0.7 + Math.sin(time * 4 + seed) * 0.3;
    c.fillStyle = 'rgba(233,255,112,' + 0.22 * b + ')'; D.circle(c, x, y, 24); c.fill();
    c.fillStyle = 'rgba(233,255,112,' + 0.4 * b + ')'; D.circle(c, x, y, 13); c.fill();
    c.fillStyle = '#2a2320'; c.beginPath(); c.ellipse(x, y - 4, 5, 7, 0, 0, TAU); c.fill();
    c.fillStyle = '#f7ffb0'; D.circle(c, x, y + 4, 6); c.fill();
  }
  function drawWater(s) {
    var y = sy(s.water); if (y > LH + 20) return;
    c.fillStyle = 'rgba(40,110,170,.82)'; c.beginPath(); c.moveTo(0, LH + 10);
    for (var x = 0; x <= W; x += 18) c.lineTo(x, y + Math.sin(x * 0.03 + time * 2.4) * 5);
    c.lineTo(W, LH + 10); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(180,230,255,.8)'; c.lineWidth = 3; c.beginPath();
    for (x = 0; x <= W; x += 18) c.lineTo(x, y + Math.sin(x * 0.03 + time * 2.4) * 5);
    c.stroke();
  }
  function drawBest(view) {
    if (!view.best || view.best >= C.WELL_HEIGHT || view.best < 200) return;
    var y = sy(view.best), over = view.s.maxY > view.best;
    if (over && !bestDone) { bestDone = true; pop(W / 2, view.best + 40, '自己ベスト！', 44, '#ffe066'); KI.Audio.play('best'); }
    c.setLineDash([12, 10]); c.strokeStyle = over ? '#ffe066' : 'rgba(255,224,102,.45)'; c.lineWidth = over ? 4 : 2;
    c.beginPath(); c.moveTo(WALL, y); c.lineTo(W - WALL, y); c.stroke(); c.setLineDash([]);
    D.text(c, '自己ベスト', W - WALL - 60, y - 14, 16, '#ffe066');
  }

  // ================ ロープ・印・かえる ================
  function drawRope(s) {
    if (s.splash || s.over === KI.OVER.EXIT) return;
    var a = vis[0], b = vis[1], ax = a.x, ay = sy(a.y - 6), bx = b.x, by = sy(b.y - 6);
    var d = Math.hypot(bx - ax, by - ay), f = s.f[s.flyer], n = s.tick - s.throwTick;
    var stress = f.st === ST.HANG ? 1 : f.st === ST.FLY ? clamp(1 - n / 16, 0, 1) : clamp((d - 400) / 90, 0, 1);
    var sag = f.st === ST.HANG ? 0 : Math.max(0, ROPE_SLACK - d) * 0.7 * (1 - stress);
    var mx = (ax + bx) / 2 + (stress > 0.5 ? Math.sin(time * 70) * 4 * stress : 0), my = (ay + by) / 2 + sag;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(20,12,8,.8)'; c.lineWidth = 10 - stress * 2; c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(mx, my, bx, by); c.stroke();
    c.strokeStyle = stress > 0.4 ? '#ff8a5c' : '#e2c48d'; c.lineWidth = 6 - stress * 2; c.stroke();
    c.setLineDash([3, 8]); c.strokeStyle = 'rgba(110,70,30,.6)'; c.lineWidth = 3; c.stroke(); c.setLineDash([]);
  }

  // ため中：飛ぶ先の印（○ふつう／◎せーの）
  function drawAim(s) {
    if (!s.charging) return;
    var i = s.flyer, base = s.f[1 - i].y, len = Sim.reach(Sim.currentStrength(s)), hint = s.throwCount < C.HINT_THROWS;
    drawMark(s, i, Sim.landY(base, len, KI.SYNC.OK), true, hint);
    drawMark(s, i, Sim.landY(base, len, KI.SYNC.NONE), false, hint);
  }
  function drawMark(s, i, y, sync, hint) {
    var x = FROG_X[i], yy = sy(y), ok = Sim.sticky(s, i, y), dir = i ? -1 : 1, col = sync ? '#ffd84a' : '#ffffff', idx = Sim.stoneIdx(y);
    // 行き先の石をふちどる（苔なら緑の点線）
    c.lineWidth = 4; c.strokeStyle = ok ? col : '#7dff7a'; if (!ok) c.setLineDash([7, 6]);
    D.roundRect(c, i ? W - WALL + 2 : 4, sy((idx + 1) * C.STONE) + 3, WALL - 6, C.STONE - 6, 6); c.stroke(); c.setLineDash([]);
    // 飛ぶ道すじ
    var v = vis[i];
    c.setLineDash([3, 13]); c.lineCap = 'round'; c.globalAlpha = sync ? 0.35 : 0.75; c.lineWidth = 5; c.strokeStyle = col;
    c.beginPath(); c.moveTo(v.x, sy(v.y) - 30); c.quadraticCurveTo(x + dir * BULGE * 1.5, (sy(v.y) + yy) / 2 - 20, x, yy); c.stroke();
    c.setLineDash([]); c.globalAlpha = 1;
    c.fillStyle = ok ? 'rgba(10,16,34,.55)' : 'rgba(30,110,50,.7)'; D.circle(c, x, yy, 21); c.fill();
    c.strokeStyle = col; c.lineWidth = 5; D.circle(c, x, yy, 21); c.stroke();
    if (sync) { D.circle(c, x, yy, 11); c.stroke(); }
    if (!ok) D.text(c, '苔', x, yy, 20, '#c8ffc0');
    if (hint) D.text(c, sync ? 'せーの' : 'ふつう', x + dir * 60, yy, 22, col);
  }

  // 飛行中：着く所の輪。縮みきったときが「ひっつく」瞬間
  function drawLanding(s, alpha) {
    var i = s.flyer, f = s.f[i];
    if (f.st !== ST.FLY) return;
    var left = s.throwTick + C.FLIGHT_TICKS - s.tick - alpha, now = left <= C.STICK_EARLY, x = FROG_X[i], y = sy(f.target), ok = Sim.sticky(s, i, f.target);
    c.lineWidth = now ? 9 : 5; c.strokeStyle = f.early ? '#ff6a5a' : !ok ? '#7dff7a' : now ? '#ffe066' : 'rgba(255,255,255,.75)';
    D.circle(c, x, y, 30 + Math.max(0, left) * 2); c.stroke();
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.9)'; D.circle(c, x, y, 30); c.stroke();
    if (!ok) D.text(c, '苔', x, y, 24, '#c8ffc0');
  }

  function moodOf(s, i) {
    var f = s.f[i], thrower = i !== s.flyer, fl = s.f[s.flyer];
    if (s.over) return s.over === KI.OVER.EXIT && (s.mode === 0 || s.score[i] >= s.score[1 - i]) ? 'joy' : 'sad';
    if (vis[i].flat > 0) return 'flat';
    if (f.st === ST.HANG) return f.timer > 0 ? 'dizzy' : 'sad';
    if (f.st === ST.SLIDE) return 'panic';
    if (f.st === ST.FLY) return f.early ? 'flat' : s.sync === KI.SYNC.OK ? 'joy' : s.sync === KI.SYNC.OFF ? 'sad' : 'ok';
    if (f.looseIdx >= 0 && f.looseT > 80) return 'panic';
    if (thrower && (fl.st === ST.HANG || s.age > C.TIRE_START)) return 'strain';
    return 'ok';
  }
  function drawFrogs(view) {
    var s = view.s;
    for (var i = 0; i < 2; i++) {
      var f = s.f[i], v = vis[i], x = v.x, y = sy(v.y), dir = i ? -1 : 1, thrower = i !== s.flyer, mood = moodOf(s, i);
      if (f.st === ST.SPLASH) { Frog.drawEyes(c, x, y, i, time); continue; }
      var o = { t: time, mood: mood, pose: 'cling', sx: 1.12, sy: 1.12, wobble: 0, rot: 0, look: thrower ? { x: 3, y: 3 } : { x: 3, y: -3 } };
      var strain = thrower && (s.f[s.flyer].st === ST.HANG || s.age > C.TIRE_START);
      if (f.st === ST.FLY) { o.pose = f.early ? 'flat' : 'fly'; o.rot = (i ? 1 : -1) * 0.5; if (s.sync === KI.SYNC.OK) { o.sy = 1.35; o.sx = 1.05; } if (s.sync === KI.SYNC.OFF) { o.sy = 0.75; o.sx = 1.4; } }
      else if (f.st === ST.HANG) { o.pose = 'hang'; o.rot = Math.sin(v.hangT * 6) * 0.35; dir = i ? -1 : 1; }
      else if (f.st === ST.SLIDE) { o.pose = 'flat'; o.wobble = 5; }
      if (v.flat > 0) { o.pose = 'flat'; o.sx = 0.75; o.sy = 1.35; }
      o.sx += v.squash * 0.18 * Math.sin(v.squash * 9); o.sy -= v.squash * 0.18 * Math.sin(v.squash * 9);
      if (strain && !s.over) { x += Math.sin(time * 55) * 2.5; o.wobble = 2; }
      if (thrower && s.charging) { o.puff = Sim.currentStrength(s); o.sy -= o.puff * 0.12; }
      if (!s.over && !s.splash) drawRoleGlow(s, i, x, y, thrower);
      Frog.draw(c, x, y, dir, i, o);
      if (strain && !s.over) for (var k = 0; k < 3; k++) { var q = (time * 1.4 + k / 3) % 1; c.fillStyle = 'rgba(160,220,255,' + (1 - q) + ')'; D.circle(c, x + dir * (10 + q * 26), y - 46 + q * q * 40 - k * 6, 4); c.fill(); }
    }
  }
  // いま動く番のかえるを光らせ、投げ番には残りの握力（対戦は残り時間）の輪を出す
  function drawRoleGlow(s, i, x, y, thrower) {
    var act = thrower ? Sim.canThrow(s) : s.f[i].st === ST.FLY || s.f[i].st === ST.SLIDE || s.charging;
    if (act) { c.fillStyle = 'rgba(255,255,255,' + (0.10 + Math.sin(time * 8) * 0.04) + ')'; D.circle(c, x, y, 58); c.fill(); }
    if (!thrower) return;
    var vs = s.mode === 1, rest = vs ? (Sim.canThrow(s) ? 1 - s.ready / C.VERSUS_AUTO_THROW : 1) : clamp(1 - s.age / C.TIRE_START, 0, 1);
    if (vs && !Sim.canThrow(s)) return;
    if (vs && rest < 1 / 3 && Math.sin(time * 25) > 0.4) return;   // 残り1秒で点滅
    c.lineWidth = 6; c.lineCap = 'round'; c.strokeStyle = 'rgba(0,0,0,.35)'; D.circle(c, x, y, 54); c.stroke();
    c.strokeStyle = rest > 0.5 ? '#8ef0a8' : rest > 0.25 ? '#ffd84a' : '#ff6a5a';
    if (rest > 0) { c.beginPath(); c.arc(x, y, 54, -Math.PI / 2, -Math.PI / 2 + TAU * rest); c.stroke(); }
  }

  // ---- 吹き出し ----
  function roleText(s, i) {
    var f = s.f[i];
    if (s.splash || s.over) return null;
    if (i !== s.flyer) {
      if (s.charging) return { str: '離すと投げる', icon: 'はなす', hot: true };
      if (Sim.canThrow(s)) return { str: '長押し → はなす', icon: '長押し', hot: true };
      if (s.f[s.flyer].st === ST.HANG) return { str: 'ささえてる！', icon: '', hot: false };
      return { str: 'まってる', icon: '', hot: false };
    }
    if (f.st === ST.SLIDE) return Sim.sticky(s, i, f.y) ? { str: '押して止まれ！', icon: '押せ！', hot: true } : { str: '苔！ まだだめ', icon: '苔！', hot: false };
    if (f.st === ST.FLY) {
      if (f.early) return { str: 'はやかった…', icon: '', hot: false };
      return s.tick - s.throwTick <= C.SYNC_WINDOW && s.sync === 0 ? { str: 'せーの！', icon: 'の！', hot: true } : { str: 'ひっつけ！', icon: '押せ！', hot: true };
    }
    if (f.st === ST.HANG && f.timer > 0) return { str: 'ぶらーん', icon: '', hot: false };
    if (s.charging) return { str: '「せーの」で押す', icon: 'せーの', hot: true };
    return { str: '投げられ待ち', icon: '', hot: false };
  }
  function bubble(i, str, size, bg, fg, below) {
    var v = vis[i], dir = i ? -1 : 1;
    c.font = '800 ' + size + 'px sans-serif';
    var w = str.length * size + 26, h = size + 18, x = v.x + dir * 44, y = sy(v.y) + (below ? 50 : -84);
    x = dir > 0 ? x - 20 : x - w + 20; x = clamp(x, 8, W - w - 8);
    c.fillStyle = bg; D.roundRect(c, x, y, w, h, 14); c.fill();
    if (below) { c.beginPath(); c.moveTo(v.x + dir * 30 - 8, y + 1); c.lineTo(v.x + dir * 30 + 10, y + 1); c.lineTo(v.x + dir * 16, y - 12); c.fill(); }
    else { c.beginPath(); c.moveTo(v.x + dir * 30 - 8, y + h - 1); c.lineTo(v.x + dir * 30 + 10, y + h - 1); c.lineTo(v.x + dir * 16, y + h + 13); c.fill(); }
    D.text(c, str, x + w / 2, y + h / 2 + 1, size, fg, 'center', null);
  }
  function drawBubbles(view) {
    var s = view.s;
    for (var i = 0; i < 2; i++) {
      var cpu = view.cpus[i];
      if (cpu) { if (cpu.say === 1) bubble(i, 'せーの！で飛ぶよ', 22, '#ffe066', '#2b2110', true); else if (cpu.say === 2) bubble(i, 'せー…', 30, '#ffe066', '#2b2110'); continue; }
      var r = roleText(s, i);
      if (!r || !r.hot) continue;
      if (s.f[i].st === ST.FLY && s.tick - s.throwTick <= C.OFFSYNC_WINDOW) continue;   // せーのの文字と重ねない
      if (s.throwCount < C.HINT_THROWS) bubble(i, r.str, 22, '#fff', '#22304a', i === s.flyer && s.charging);
      else if (r.icon === '押せ！' || s.f[i].st === ST.SLIDE) bubble(i, r.icon, 22, '#fff', '#22304a');
    }
  }

  function drawFx() {
    for (var i = 0; i < parts.length; i++) { var p = parts[i]; c.globalAlpha = 1 - p.t / p.life; c.fillStyle = p.color; D.circle(c, p.x, sy(p.y), p.r); c.fill(); }
    for (i = 0; i < pops.length; i++) {
      var q = pops[i], u = q.t / q.life, z = q.t < 0.12 ? 0.5 + q.t / 0.12 * 0.6 : 1.1 - Math.min(0.1, q.t - 0.12);
      c.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
      c.save(); c.translate(q.x, clamp(sy(q.y) - q.t * 30, 110, LH - 60)); c.scale(z, z); D.text(c, q.str, 0, 0, q.size, q.color); c.restore();
    }
    c.globalAlpha = 1;
    if (flash > 0) { c.fillStyle = 'rgba(255,240,170,' + flash * 0.08 + ')'; c.fillRect(0, 0, W, LH); }
  }

  // ================ 画面の上の情報 ================
  function drawHud(view) {
    var s = view.s, g = c.createLinearGradient(0, 0, 0, 120);
    g.addColorStop(0, 'rgba(6,10,24,.85)'); g.addColorStop(1, 'rgba(6,10,24,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, 120);
    // しずむ月（残り時間）
    var rest = 1 - s.tick / s.limit, sec = Math.ceil((s.limit - s.tick) / 60), hurry = sec <= 10 && s.over === 0;
    c.save(); D.roundRect(c, 14, 10, 64, 54, 12); c.clip();
    c.fillStyle = '#1b2a5c'; c.fillRect(14, 10, 64, 54);
    c.fillStyle = hurry ? '#ff9d6a' : '#fff0b8'; D.circle(c, 46, 32 + (1 - rest) * 46, 17); c.fill();
    c.fillStyle = '#0d1630'; c.beginPath(); c.moveTo(14, 64); c.quadraticCurveTo(34, 42, 56, 54); c.quadraticCurveTo(70, 46, 78, 56); c.lineTo(78, 64); c.fill();
    c.restore();
    D.text(c, 'あと' + sec + '秒', 88, 38, hurry && Math.sin(time * 12) > 0 ? 29 : 25, hurry ? '#ff8a6a' : '#fff', 'left');
    var h = Math.max(0, Math.max(s.f[0].y, s.f[1].y)) / 100;
    D.text(c, h.toFixed(1) + 'm / ' + C.WELL_HEIGHT / 100 + 'm', W / 2 + 46, 38, 22, '#cfe0ff');
    if (s.mode !== 1) return;
    for (var i = 0; i < 2; i++) {
      var x = i ? W - 96 : 96;
      c.fillStyle = 'rgba(8,14,32,.7)'; D.roundRect(c, x - 78, 74, 156, 58, 16); c.fill();
      drawFly(x - 44, 104, i); D.text(c, String(s.score[i]), x + 24, 104, 46, P_COLOR[i]);
    }
  }

  // ================ それぞれのボタンの目印（CSS px で描く）================
  function drawPads(view) {
    var s = view.s;
    for (var i = 0; i < 2; i++) {
      var cpu = !!view.cpus[i], x, y, w, h;
      if (padSide) { w = ox; h = vh; x = i ? vw - ox : 0; y = 0; c.fillStyle = '#0a1020'; c.fillRect(x, y, w, h); }
      else { w = vw / 2; h = PAD_H; x = i ? vw / 2 : 0; y = vh - PAD_H; }
      if (view.phase === 'title') continue;
      var r = roleText(s, i), held = KI.Input.holding(i), hot = r && r.hot && !cpu, label = r ? r.str : s.splash ? 'ぶくぶく…' : '';
      var cx = x + w / 2, cy = padSide ? vh * 0.56 : y + h * 0.5;
      var bw = padSide ? Math.min(w - 24, 280) : w - 14, bh = padSide ? Math.min(230, vh * 0.5) : h - 16;
      c.globalAlpha = padSide ? 1 : 0.86;
      c.fillStyle = held ? P_COLOR[i] : hot ? 'rgba(38,58,104,.96)' : 'rgba(16,24,48,.9)';
      D.roundRect(c, cx - bw / 2, cy - bh / 2, bw, bh, 20); c.fill();
      c.lineWidth = hot ? 5 + Math.sin(time * 8) * 1.5 : 2; c.strokeStyle = hot ? P_COLOR[i] : 'rgba(150,170,220,.35)'; c.stroke();
      c.globalAlpha = 1;
      var ink = held ? '#10202a' : '#fff', sub = held ? '#10202a' : P_COLOR[i], fs = clamp(bw / 9.2, 13, 28);
      var role = cpu ? 'CPU' : s.splash || s.over ? Frog.NAME[i] : i === s.flyer ? '飛ぶ番' : '投げる番';
      if (padSide) {
        Frog.draw(c, cx, cy - bh / 2 - 46, i ? -1 : 1, i, { t: time, mood: moodOf(s, i), pose: 'hang' });
        D.text(c, role, cx, cy - bh * 0.33, fs, sub, 'center', null);
        if (!cpu) D.text(c, view.touch ? 'タップ' : view.solo ? 'F / J' : i ? 'J ←' : 'F A', cx, cy, fs * 2, ink, 'center', null);
        D.text(c, cpu ? '' : label, cx, cy + bh * 0.33, fs * 0.9, ink, 'center', null);
      } else {
        D.text(c, role, cx, cy - bh * 0.22, fs * 0.95, sub, 'center', null);
        D.text(c, cpu ? 'おまかせ' : label, cx, cy + bh * 0.18, fs * 1.15, ink, 'center', null);
      }
    }
  }

  function drawReady(view) {
    if (view.phase !== 'ready') return;
    var s = view.s;
    c.fillStyle = 'rgba(6,10,24,.45)'; c.fillRect(0, 0, W, LH);
    D.text(c, s.mode ? '蛍を多く集めろ！' : '井戸の外へ！', W / 2, LH * 0.34, 54, '#ffe066');
    D.text(c, s.mode ? '出口は ＋' + C.EXIT_POINTS + '点' : '掛け声は「せーの」で離す', W / 2, LH * 0.34 + 60, 30, '#fff');
  }

  function draw(view, dt) {
    time += dt;
    updateVis(view, dt);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#0a1020'; c.fillRect(0, 0, vw, vh);
    c.save();
    c.translate(ox, 0); c.scale(scale, scale);
    c.beginPath(); c.rect(0, 0, W, LH); c.clip();
    c.save();
    if (shake > 0) c.translate(rnd(-1, 1) * shake, rnd(-1, 1) * shake);
    var s = view.s;
    drawBack(s); drawWalls(s); drawRim(sy(C.WELL_HEIGHT)); drawBest(view);
    if (!s.over) drawAim(s);
    drawRope(s);
    if (!s.over) drawLanding(s, view.alpha);
    drawFrogs(view); drawWater(s);
    if (s.splash) drawFrogs(view);                  // 目は水面の上に出す
    if (view.phase === 'play') drawBubbles(view);
    drawFx();
    c.restore();
    if (view.phase !== 'title') drawHud(view);
    drawReady(view);
    c.restore();
    drawPads(view);
  }

  // タイトルの3コマ説明（小さな Canvas に描く）
  function drawHowto(el, k) {
    var r = Math.min(root.devicePixelRatio || 1, 2), w = 170, h = 120, x = el.getContext('2d');
    el.width = w * r; el.height = h * r; x.setTransform(r, 0, 0, r, 0, 0);
    x.fillStyle = '#152244'; x.fillRect(0, 0, w, h); x.fillStyle = '#767d8c'; x.fillRect(0, 0, 18, h); x.fillRect(w - 18, 0, 18, h);
    if (k === 2) { x.fillStyle = '#46b453'; x.fillRect(0, 0, 20, 26); }
    var ly = k === 0 ? 88 : k === 1 ? 52 : 36, lx = k === 1 ? 70 : 38;
    x.strokeStyle = '#e2c48d'; x.lineWidth = 4; x.beginPath(); x.moveTo(lx, ly); x.quadraticCurveTo(90, 96, w - 38, 62); x.stroke();
    if (k === 0) { x.strokeStyle = '#fff'; x.lineWidth = 3; D.circle(x, 38, 34, 11); x.stroke(); x.strokeStyle = '#ffd84a'; D.circle(x, 38, 12, 10); x.stroke(); D.circle(x, 38, 12, 5); x.stroke(); }
    if (k === 2) { x.strokeStyle = '#ffe066'; x.lineWidth = 4; D.circle(x, 38, 38, 29); x.stroke(); }
    Frog.draw(x, w - 38, 64, -1, 1, { t: 0, sx: 0.62, sy: 0.62, puff: k === 0 ? 0.8 : 0 });
    Frog.draw(x, lx, ly, 1, 0, { t: 0, sx: 0.62, sy: 0.62, pose: k === 1 ? 'fly' : 'cling', rot: k === 1 ? -0.5 : 0, mood: k ? 'joy' : 'ok' });
    D.text(x, ['長押し', 'せーの！', 'ひっつけ！'][k], 94, 18, 17, ['#fff', '#ffe066', '#ffe066'][k]);
  }

  KI.Render = { init: init, resize: resize, reset: reset, draw: draw, onEvent: onEvent, drawHowto: drawHowto };
})(window);
