/*
 * fx.js — 花火・雲の散り方・文字・雨などの演出。試合の結果には影響しない（見た目だけ）。座標は論理座標。
 *
 * 描く層は3つ（いつでも試合が読めるように）:
 *   drawBack … 花火の開き・光（雲や筒より奥）   drawMid … 雨・消える雲の残像（雲と同じ層）
 *   drawFront … 打った列だけの細い火花と、上がる光   drawText … 文字
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const TAU = Math.PI * 2;

  // ===== 調整用の数値（添字＝段階）=====
  const LIMIT = /Android|iPhone|iPad|Mobile/i.test(root.navigator ? root.navigator.userAgent : '') ? 400 : 700;   // 粒の上限
  const SLOW_FRAME = 0.02;                     // 直近の平均がこれを超えたら、粒を半分にする
  const RISE = [0, 0.13, 0.16, 0.24, 0.36];    // 打ってから開くまで（秒）
  const HUSH = 0.09;                           // 特大玉：光が消えて、開くまでの「一瞬の静けさ」（RISE の終わりの部分）
  const CHARGE = 0.12;                         // 大玉：筒の口に光が集まる長さ
  const DIM = 0.3;                             // 特大玉が上がるあいだ、空を暗くする濃さ
  const COUNT = [0, 14, 26, 42, 60];           // 粒の数
  const RADIUS = [0, 45, 85, 170, 280];        // 開きの半径
  const LIFE = [0, 0.45, 0.8, 1.4, 2.3];       // 余韻の長さ（秒）
  const GLOW = [0, 60, 110, 210, 320];         // 光の半径
  const BLOOM_ALPHA = [0, 0.7, 0.75, 0.8, 0.8];
  const SHAKE = [0, 0, 0, 2, 4];
  const DRAG = 2.6, GRAVITY = 46, WILLOW_G = 120, WILLOW = 28;
  const FLASH_MAX = 0.12, FLASH_GAP = 1;       // 空の光り（薄く、1秒に1回まで）
  const BIG_TEXTS = 2, PUFF_MAX = 70, JOLT = 0.35;
  const GOLD = '#ffe9a0', HOT = '#fffbe6';

  const pool = [];
  for (let i = 0; i < LIMIT; i++) pool.push({ life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, g: 0, color: '#fff', w: 2, front: false, len: 0.06, tw: false });
  let next = 0, limit = LIMIT, shake = 0, flash = 0, flashWait = 0, avg = 0.016, dim = 0;
  const rockets = [], glows = [], texts = [], rains = [], ghosts = [], later = [], marks = [], taps = [], blooms = [], rings = [], puffs = [];
  const sprites = {}, jolts = {};
  const Fx = TH.Fx = { calm: false, show: false, bossHit: 0 };   // calm＝光をおだやかに、show＝飾りの花火（光らせない・揺らさない）

  // len＝尾の長さ（速さの何秒ぶんか）、tw＝消えぎわにちらちらする
  function particle(x, y, vx, vy, life, color, w, g, front, len, tw) {
    const p = pool[next];
    next = (next + 1) % limit;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.color = color; p.w = w; p.g = g === undefined ? GRAVITY : g; p.front = !!front;
    p.len = len || 0.06; p.tw = !!tw;
  }
  function after(sec, run) { later.push({ t: sec, run: run }); }   // sec 秒後に run（見た目だけ）
  function ring(x, y, r, life, color, kind, delay) { rings.push({ x: x, y: y, r: r, t: -(delay || 0), life: life, color: color, kind: kind }); }
  function puff(x, y, vx, vy, r, life) {
    if (puffs.length >= PUFF_MAX) puffs.shift();
    puffs.push({ x: x, y: y, vx: vx, vy: vy, r: r, t: 0, life: life });
  }
  // 角度 a のときの広がり（1＝いちばん外）。赤＝丸、青＝三角、黄＝四角
  function outline(color, a) {
    if (color !== 2 && color !== 3) return 1;
    const n = color === 2 ? 3 : 4, step = TAU / n, off = color === 2 ? -Math.PI / 2 : Math.PI / 4;
    const t = ((a - off) % step + step) % step - step / 2;
    return Math.cos(Math.PI / n) / Math.cos(t);
  }
  // 半径 r まで届く初速（空気抵抗を見こむ）
  function speedFor(r, life) { return r * DRAG / (1 - Math.exp(-DRAG * life)); }

  // ---------- 花火 ----------
  // 開く。pattern＝3段階以上の真ん中の模様（-1 なし）、k＝大きさの倍率
  function burst(x, y, level, color, pattern, k) {
    k = k || 1;
    const main = TH.Paint.ballColor(color), half = Fx.calm ? 0.5 : 1, n = Math.round(COUNT[level] * half), life = LIFE[level], r = RADIUS[level] * k, sp = speedFor(r, life), big = level >= 3;
    bloom(x, y, r, life, main, color, level, 0);
    glows.push({ x: x, y: y, r: GLOW[level] * k, t: 0, life: 0.25 + level * 0.2, color: main, level: level });
    if (level >= 2) ring(x, y, r * 0.92, 0.2 + level * 0.1, main, color);
    for (let i = 0; i < n; i++) {                     // 外側の輪。先が散って、ちらちら消える
      const a = i / n * TAU, q = sp * outline(color, a) * (0.9 + Math.random() * 0.12);
      particle(x, y, Math.cos(a) * q, Math.sin(a) * q, life * (0.7 + Math.random() * 0.3), main, (1.3 + level * 0.45) * k, level === 2 ? GRAVITY * 1.6 : GRAVITY, false, big ? 0.1 : 0.06, big);
    }
    for (let i = 0; big && i < 14 * half; i++) {      // 芯（金）
      const a = i / (14 * half) * TAU, q = sp * 0.3;
      particle(x, y, Math.cos(a) * q, Math.sin(a) * q, life * 0.7, GOLD, 2.4 * k, GRAVITY * 0.5, false, 0.08, true);
    }
    if (big && pattern >= 0) {                        // 町の柄
      marks.push({ x: x, y: y, r: r * 0.26, t: 0, life: life * 0.8, kind: pattern, color: main, vx: 0, vy: 0, rot: 0 });
      if (EXTRA[pattern] && !Fx.calm) EXTRA[pattern]({ x: x, y: y, r: r, sp: sp, main: main, color: color, k: k });
    }
    if (level === 4) {
      bloom(x, y, r * 0.6, life * 0.8, GOLD, color, 3, 0.1);       // 二度開き
      for (let i = 0; i < WILLOW * half; i++) { const a = Math.random() * TAU, q = sp * (0.2 + Math.random() * 0.5); particle(x, y, Math.cos(a) * q, Math.sin(a) * q - 40, 1.9 + Math.random() * 0.6, GOLD, 1.8 * k, WILLOW_G, false, 0.16, true); }   // 金のしだれ
      after(0.28, function () { crackle(x, y, k); });
    }
    if (Fx.calm || Fx.show) return;
    shake = Math.max(shake, SHAKE[level]);
    if (level >= 3 && flashWait <= 0) { flash = level === 4 ? FLASH_MAX : FLASH_MAX * 0.6; flashWait = FLASH_GAP; }
  }
  // 特大玉：外側で小さく8つ弾ける
  function crackle(x0, y0, k) {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + 0.2, r = RADIUS[4] * k * (0.5 + (i % 3) * 0.13), x = x0 + Math.cos(a) * r, y = y0 + Math.sin(a) * r;
      for (let j = 0; j < 4; j++) { const b = j / 4 * TAU + i; particle(x, y, Math.cos(b) * 120, Math.sin(b) * 120, 0.6, j % 2 ? GOLD : '#ffffff', 2, GRAVITY, false, 0.06, true); }
      bloom(x, y, 44 * k, 0.5, GOLD, 1, 1, (i % 4) * 0.05);
    }
  }
  // level は、開きの絵の細かさと濃さ。delay 秒おくれて開く
  function bloom(x, y, r, life, hex, kind, level, delay) { blooms.push({ x: x, y: y, r: r, t: -(delay || 0), life: life, color: hex, kind: kind, level: level }); }
  // 模様が外へ泳いでいく
  function swim(q, kind, n, size, dist, turn) {
    for (let i = 0; i < n; i++) { const a = i / n * TAU - Math.PI / 2; marks.push({ x: q.x, y: q.y, r: q.r * size, t: 0, life: 1.1, kind: kind, color: q.main, vx: Math.cos(a) * q.r * dist, vy: Math.sin(a) * q.r * dist, rot: turn ? a + Math.PI : 0 }); }
  }
  function shoot(q, a, v, hex, w) { particle(q.x, q.y, Math.cos(a) * v, Math.sin(a) * v, 1.1, hex, w * q.k, GRAVITY * 0.4, false, 0.07, true); }
  // 町ごとの花火のくせ（柄と同じ番号）
  const EXTRA = [
    function (q) { swim(q, 0, 5, 0.13, 0.62, true); },                                                               // さかなが泳ぎ出す
    function (q) { for (let i = 0; i < 7; i++) particle(q.x, q.y, (i - 3) * q.r * 0.5, -q.r * 1.3, 1.5, i % 2 ? GOLD : q.main, 9 * q.k, q.r * 3, false, 0.012); },   // 玉がころがり落ちる
    function (q) { for (let i = 0; i < 3; i++) ring(q.x, q.y, q.r * (0.6 + i * 0.25), 0.8, GOLD, 1, i * 0.18); },    // 鐘の音の輪
    function (q) { for (let s = -1; s <= 1; s += 2) { bloom(q.x + s * q.r * 0.4, q.y, q.r * 0.5, 1, GOLD, 1, 2, 0.12); ring(q.x + s * q.r * 0.4, q.y, q.r * 0.55, 0.9, q.main, 1, 0.12); } },   // うり二つの輪
    function (q) { for (let i = 0; i < 36; i++) shoot(q, i * 0.4, q.sp * (0.2 + i / 50), i % 2 ? GOLD : q.main, 2.4); },   // うずまき
    function (q) { swim(q, 5, 5, 0.12, 0.66, false); },                                                              // 小さな星が散る
    function (q) { for (let j = 0; j < 4; j++) for (let i = 1; i <= 8; i++) shoot(q, j * TAU / 4 + i * 0.09, q.sp * i / 9, j % 2 ? GOLD : '#e8fff4', 3); },   // 風車の羽根
    function (q) { for (let i = 0; i < 9; i++) { const a = i * 2.4, d = q.r * (0.35 + (i % 3) * 0.22), c = 1 + i % 3; bloom(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, q.r * 0.24, 0.8, TH.Paint.ballColor(c), c, 2, 0.15 + i * 0.07); } }   // 千輪
  ];
  // 打ち上げ。hits＝途中で消す雲の位置、(tx,ty)＝大きく開く所
  function rocket(x, y, tx, ty, level, color, opt) {
    rockets.push(Object.assign({ x: x, y: y, tx: tx, ty: ty, level: level, color: color, hits: [], pattern: -1, k: 1, t: 0, sec: RISE[level] }, opt));
  }
  // 打った列だけの、細い火花（いちばん手前・0.15秒）と、筒の口の煙
  function sparks(x, y, color, level) {
    const n = 6 + (level || 1) * 3;
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, v = 160 + Math.random() * 200; particle(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.15, i % 3 ? TH.Paint.ballColor(color) : HOT, 2, 0, true); }
    for (let i = 0; i < (level || 1); i++) puff(x + (Math.random() - 0.5) * 20, y, (i % 2 ? 1 : -1) * (30 + Math.random() * 50), -20 - Math.random() * 30, 12, 0.5);
  }
  // 玉を入れた手ごたえ。育つほど、はじける
  function drop(x, y, color, level) {
    const n = 2 + level * 2;
    for (let i = 0; i < n; i++) { const a = i / n * TAU, v = 90 + level * 40; particle(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.15, level >= 3 ? GOLD : TH.Paint.ballColor(color), 2, 0, true); }
    if (level >= 3) ring(x, y, 40 + level * 10, 0.35, GOLD, color);
  }
  // 雲を吹き飛ばす・打ち返す（k＝大きさ、rally＝何回渡ったか）
  function blow(x, y, k, color, rally) {
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, v = 70 + Math.random() * 60; puff(x, y, Math.cos(a) * v, Math.sin(a) * v * 0.7, 13 * k, 0.5); }
    ring(x, y, 60 * k, 0.35, color, 1);
    for (let i = 1; i < Math.min(rally, 4); i++) ring(x, y, (60 + i * 34) * k, 0.45, '#ffb070', 1, i * 0.06);
    if (rally > 1) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; particle(x, y, Math.cos(a) * 380, Math.sin(a) * 380, 0.35, '#ffb070', 3, 0, false, 0.07); }
  }
  // ---------- 雲 ----------
  // 消えた雲の残像。sec 秒後に白い綿になって散る
  function ghost(x, y, hp, k, sec) { ghosts.push({ x: x, y: y, hp: hp, k: k, t: 0, life: sec }); }
  function puffOut(g) {
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, v = 50 + Math.random() * 60; puff(g.x + Math.cos(a) * 16 * g.k, g.y + Math.sin(a) * 9 * g.k, Math.cos(a) * v, Math.sin(a) * v * 0.6 - 14, (12 + Math.min(g.hp, 10)) * g.k, 0.5 + Math.random() * 0.2); }
  }
  // ---------- 文字・雨 ----------
  // small＝小さい知らせ（数を制限しない）、top＝雲より手前に出す（省略時は雲の奥。数字や予告を隠さない）
  function text(x, y, str, color, size, life, small, top) {
    if (!small && texts.filter(function (t) { return !t.small; }).length >= BIG_TEXTS) texts.splice(texts.findIndex(function (t) { return !t.small; }), 1);
    const v = TH.Render.view(), dir = y > (v.top + v.bottom) / 2 ? -1 : 1;
    for (let n = 0; n < 3; n++) {                // 出ている文字に重なるなら、ずらす
      const o = texts.find(function (t) { return Math.abs(t.y - y) < (t.size + size) * 0.5 && Math.abs(t.x - x) < (t.str.length * t.size + str.length * size) * 0.57; });
      if (!o) break;
      y = o.y + dir * (o.size + size) * 0.58;
    }
    texts.push({ x: x, y: y, str: str, color: color, size: size, t: 0, life: life || 1, small: !!small, top: !!top });
  }
  function tap(x, w, top, bottom) { taps.push({ x: x, w: w, top: top, bottom: bottom, t: 0, life: 0.2 }); }   // 押した列が光る
  // out＝帰る向き、group＝帰る組の番号（people.js）
  function rain(x, w, top, bottom, out, k, group) { rains.push({ x: x, w: w, top: top, bottom: bottom, out: out, k: k || 1, t: 0, life: 1.6, group: group || 0 }); }

  // ---------- 進める ----------
  function measure(dt) {   // 重ければ粒を減らす
    avg += (dt - avg) * Math.min(1, dt / 2);
    const want = avg > SLOW_FRAME ? LIMIT >> 1 : LIMIT;
    if (want < limit) for (let i = want; i < LIMIT; i++) pool[i].life = 0;
    if (want !== limit && (want < limit || avg < SLOW_FRAME * 0.85)) { limit = want; next %= limit; }
  }
  function update(dt) {
    let hush = false;
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.t += dt;
      if (r.level === 4) hush = true;
      if (r.t < r.sec) {
        const q = rocketAt(r);
        if (q.p < 1 && r.level >= 2 && !Fx.calm) particle(q.x + (Math.random() - 0.5) * 4, q.y + 8, (Math.random() - 0.5) * 50, 40, 0.3 + r.level * 0.08, GOLD, 1 + r.level * 0.3, 60, false, 0.05, true);   // 尾からこぼれる火の粉
        continue;
      }
      rockets.splice(i, 1);
      burst(r.tx, r.ty, r.level, r.color, r.pattern, r.k);
      for (let k = 0; k < r.hits.length; k++) burst(r.hits[k].x, r.hits[k].y, 1, r.color, -1, r.k);
    }
    dim += ((hush && !Fx.calm && !Fx.show ? DIM : 0) - dim) * Math.min(1, dt * (hush ? 9 : 5));
    for (let i = later.length - 1; i >= 0; i--) { later[i].t -= dt; if (later[i].t <= 0) later.splice(i, 1)[0].run(); }
    for (const id in jolts) { jolts[id] -= dt; if (jolts[id] <= 0) delete jolts[id]; }
    for (let i = 0; i < puffs.length; i++) { const p = puffs[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; }
    for (let i = ghosts.length - 1; i >= 0; i--) { ghosts[i].t += dt; if (ghosts[i].t >= ghosts[i].life) puffOut(ghosts.splice(i, 1)[0]); }
    const drag = Math.exp(-DRAG * dt);
    for (let i = 0; i < limit; i++) {
      const p = pool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vx *= drag; p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    age(glows, dt); age(texts, dt); age(rains, dt); age(marks, dt); age(taps, dt); age(blooms, dt); age(rings, dt); age(puffs, dt);
    shake = Math.max(0, shake - dt * 9);
    flash = Math.max(0, flash - dt * 0.6);
    flashWait -= dt;
  }
  function age(list, dt) { for (let i = list.length - 1; i >= 0; i--) { list[i].t += dt; if (list[i].t >= list[i].life) list.splice(i, 1); } }

  // ---------- 描く ----------
  function glowSprite(color) {
    if (sprites[color]) return sprites[color];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.16, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (sprites[color] = c);
  }
  // 綿・煙
  function puffSprite() {
    if (sprites.puff) return sprites.puff;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, 'rgba(240,243,255,0.95)'); gr.addColorStop(0.55, 'rgba(225,230,250,0.75)'); gr.addColorStop(1, 'rgba(225,230,250,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (sprites.puff = c);
  }
  // 開いた花火の絵（色・形・細かさごとに1回だけ描いておき、広げながら貼る）
  function bloomSprite(hex, kind, big) {
    const key = hex + kind + (big ? 'b' : 's');
    if (sprites[key]) return sprites[key];
    const size = big ? 400 : 160, m = size / 2, n = big ? 60 : 24, c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.translate(m, m); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, r = (m - 5) * outline(kind, a) * (i % 2 ? 1 : 0.9);
      ray(g, a, r * 0.3, r, hex, big ? 2.4 : 3);
      if (big && i % 2) ray(g, a + 0.05, r * 0.14, r * 0.5, GOLD, 1.8);
    }
    return (sprites[key] = c);
  }
  // 中から外へ明るくなる1本の光と、先の玉
  function ray(g, a, r0, r1, hex, w) {
    const x = Math.cos(a), y = Math.sin(a);
    g.strokeStyle = hex;
    for (let i = 0; i < 5; i++) {
      const p = r0 + (r1 - r0) * i / 5, q = r0 + (r1 - r0) * (i + 1) / 5;
      g.globalAlpha = 0.1 + 0.18 * i; g.lineWidth = w * (0.5 + i * 0.14);
      g.beginPath(); g.moveTo(x * p, y * p); g.lineTo(x * q, y * q); g.stroke();
    }
    g.globalAlpha = 1; g.fillStyle = HOT;
    g.beginPath(); g.arc(x * r1, y * r1, w * 0.9, 0, TAU); g.fill();
  }
  function drawParticles(ctx, front) {
    ctx.lineCap = 'round';
    for (let i = 0; i < limit; i++) {
      const p = pool[i];
      if (p.life <= 0 || p.front !== front) continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6) * (p.tw && k < 0.5 && !Fx.calm && Math.random() < 0.4 ? 0.25 : 1);
      ctx.strokeStyle = k > 0.88 ? HOT : p.color; ctx.lineWidth = p.w;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * p.len, p.y - p.vy * p.len - 0.1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // 広がる輪。色ごとに形が違う（丸・三角・四角）
  function ringPath(ctx, x, y, r, color) {
    ctx.beginPath();
    const n = color === 2 ? 3 : color === 3 ? 4 : 0;
    if (!n) { ctx.arc(x, y, r, 0, TAU); return; }
    const off = color === 2 ? -Math.PI / 2 : Math.PI / 4;
    for (let i = 0; i < n; i++) ctx.lineTo(x + Math.cos(off + i * TAU / n) * r, y + Math.sin(off + i * TAU / n) * r);
    ctx.closePath();
  }
  // 大玉の光が、町の屋根と地面を花火の色に照らす。特大玉は隣町まで
  function drawTownLight(ctx) {
    let best = null, a = 0;
    for (let i = 0; i < glows.length; i++) { const g = glows[i], v = g.level >= 3 ? (1 - g.t / g.life) * (g.level === 4 ? 1 : 0.6) : 0; if (v > a) { a = v; best = g; } }
    if (!best) return;
    if (Fx.calm) a *= 0.4;
    const L = TH.Render.layout(), v = TH.Render.view(), img = glowSprite(best.color);
    TH.Scenery.glow(ctx, a * 0.55);
    ctx.globalAlpha = a * 0.5;
    if (!L.towns.length) ctx.drawImage(img, v.left - 200, L.h * 0.72, v.right - v.left + 400, L.h * 0.34);
    for (let t = 0; t < L.towns.length; t++) {
      const T = L.towns[t];
      if (best.level < 4 && (best.x < T.x || best.x > T.x + T.w || best.y > T.tubeBottom)) continue;
      ctx.drawImage(img, T.x - T.w * 0.2, T.sky - 90 * T.k, T.w * 1.4, 200 * T.k);
    }
  }
  // 水面に、縦にのびた花火が映る
  function drawReflection(ctx, b, a) {
    const w = TH.Scenery.waterAt(b.x);
    if (!w || b.y > w.y0) return;
    ctx.globalAlpha = a * 0.5;
    ctx.drawImage(glowSprite(b.color), b.x - b.r * 0.35, w.y0 - 6, b.r * 0.7, (w.y1 - w.y0) * 1.5);
  }
  function drawBack(ctx) {
    const v = TH.Render.view(), few = limit < LIMIT;
    ctx.save();
    if (dim > 0.01) { ctx.fillStyle = 'rgba(4,6,26,' + dim.toFixed(3) + ')'; ctx.fillRect(v.left - 9, v.top - 9, v.right - v.left + 18, v.bottom - v.top + 18); }
    ctx.globalCompositeOperation = 'lighter';
    drawTownLight(ctx);
    for (let i = few ? Math.max(0, glows.length - 4) : 0; i < glows.length; i++) {
      const g = glows[i], k = g.t / g.life, r = g.r * (0.5 + 0.5 * Math.sqrt(k));
      ctx.globalAlpha = (1 - k) * (Fx.calm ? 0.25 : 0.45);
      ctx.drawImage(glowSprite(g.color), g.x - r, g.y - r, r * 2, r * 2);
    }
    for (let i = few ? Math.max(0, blooms.length - 10) : 0; i < blooms.length; i++) {   // 大輪：ぱっと広がり、ゆっくり垂れて消える
      const b = blooms[i], k = b.t / b.life;
      if (k < 0) continue;
      const e = 1 - Math.pow(1 - Math.min(1, k / 0.4), 3), r = b.r * (0.1 + 0.9 * e), fade = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7, a = fade * fade * BLOOM_ALPHA[b.level] * (Fx.calm ? 0.6 : 1);
      ctx.globalAlpha = a;
      ctx.drawImage(bloomSprite(b.color, b.kind, b.level >= 3), b.x - r, b.y - r + k * k * b.r * 0.16, r * 2, r * 2 * (1 + k * 0.08));
      if (b.level >= 2) drawReflection(ctx, b, a);
    }
    for (let i = 0; i < rings.length; i++) {
      const g = rings[i], k = g.t / g.life;
      if (k < 0) continue;
      ctx.globalAlpha = (1 - k) * 0.6; ctx.strokeStyle = g.color; ctx.lineWidth = 1 + 5 * (1 - k);
      ringPath(ctx, g.x, g.y, g.r * Math.sqrt(k), g.kind); ctx.stroke();
    }
    drawParticles(ctx, false);
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i], k = m.t / m.life, out = 1 - (1 - k) * (1 - k), pop = k < 0.15 ? k / 0.15 * 1.15 : 1 + 0.15 * Math.max(0, 1 - (k - 0.15) / 0.1);
      ctx.save(); ctx.translate(m.x + m.vx * out, m.y + m.vy * out); ctx.rotate(m.rot);
      ctx.globalAlpha = Math.min(0.8, (1 - k) * 1.4);
      drawPattern(ctx, m.kind, 0, 0, m.r * Math.max(0.05, pop), m.t, m.color);
      ctx.restore();
    }
    ctx.restore();
  }
  // 花火の柄（0 さかな / 1 ころころ玉 / 2 鐘 / 3 二重の輪 / 4 うずまき / 5 星 / 6 風車 / 7 千輪）
  const PATTERNS = [
    function (c) { c.ellipse(-0.15, 0, 0.7, 0.42, 0, 0, TAU); c.moveTo(0.5, 0); c.lineTo(1, -0.4); c.lineTo(1, 0.4); c.closePath(); c.moveTo(-0.46, -0.1); c.arc(-0.5, -0.1, 0.05, 0, TAU); },
    function (c, t) { for (let i = 0; i < 5; i++) { const a = t * 3 + i * TAU / 5, x = Math.cos(a) * 0.7, y = Math.sin(a) * 0.7; c.moveTo(x + 0.22, y); c.arc(x, y, 0.22, 0, TAU); } },
    function (c) { c.moveTo(-0.65, 0.55); c.quadraticCurveTo(-0.5, -0.8, 0, -0.8); c.quadraticCurveTo(0.5, -0.8, 0.65, 0.55); c.closePath(); c.moveTo(0.14, 0.75); c.arc(0, 0.75, 0.14, 0, TAU); c.moveTo(-0.52, 0.1); c.lineTo(0.52, 0.1); },
    function (c) { c.arc(0, 0, 0.9, 0, TAU); c.moveTo(0.5, 0); c.arc(0, 0, 0.5, 0, TAU); },
    function (c, t) { for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU * 2.4 + t * 2, r = i / 48; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } },
    function (c) { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU * 2 / 5; c.lineTo(Math.cos(a), Math.sin(a)); } c.closePath(); },
    function (c, t) { for (let i = 0; i < 4; i++) { const a = t * 2.5 + i * TAU / 4; c.moveTo(0, 0); c.lineTo(Math.cos(a), Math.sin(a)); c.lineTo(Math.cos(a + 0.6) * 0.6, Math.sin(a + 0.6) * 0.6); c.closePath(); } },
    function (c) { for (let i = 0; i < 9; i++) { const a = i / 8 * TAU, q = i === 8 ? 0 : 0.8, x = Math.cos(a) * q, y = Math.sin(a) * q; for (let j = 0; j < 6; j++) { const b = j / 6 * TAU; c.moveTo(x + Math.cos(b) * 0.1, y + Math.sin(b) * 0.1); c.lineTo(x + Math.cos(b) * 0.26, y + Math.sin(b) * 0.26); } } }
  ];
  // hex＝ふちどりの色（省略すると金の線だけ）
  function drawPattern(c, kind, x, y, r, t, hex) {
    if (!PATTERNS[kind]) return;
    c.save(); c.translate(x, y); c.scale(r, r);
    c.beginPath(); PATTERNS[kind](c, t || 0);
    c.lineJoin = c.lineCap = 'round';
    const w = Math.max(0.06, 3 / r), a = c.globalAlpha;
    if (hex) { c.globalAlpha = a * 0.5; c.strokeStyle = hex; c.lineWidth = w * 3; c.stroke(); c.globalAlpha = a; }
    c.strokeStyle = GOLD; c.lineWidth = w; c.stroke();
    c.restore();
  }
  // 綿・煙（雲の数字を隠さないよう、雲より奥に描く）
  function drawPuffs(ctx) {
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i], k = p.t / p.life, r = p.r * (0.7 + 0.9 * k);
      ctx.globalAlpha = (1 - k) * 0.75; ctx.drawImage(puffSprite(), p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
  function drawMid(ctx) {
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i], s = 1 + g.t / g.life * 0.12;
      ctx.globalAlpha = 0.9; ctx.save(); ctx.translate(g.x + Math.sin(g.t * 90) * 3, g.y); ctx.scale(s, 2 - s); ctx.fillStyle = '#ffffff'; TH.Render.cloudShape(ctx, (25 + Math.min(g.hp, 10) * 2.1) * g.k, g.hp); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < rains.length; i++) {
      const r = rains[i], k = r.t / r.life;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.fillStyle = 'rgba(70,110,190,0.4)'; ctx.fillRect(r.x, r.top, r.w, r.bottom - r.top);
      ctx.strokeStyle = '#a9ccff'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let n = 0; n < 14; n++) { const x = r.x + ((n * 37) % 100) / 100 * r.w, y = r.top + ((n * 53 / 100 + r.t * 2.4) % 1) * (r.bottom - r.top - 14); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 14); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function drawFront(ctx) {
    for (let i = 0; i < taps.length; i++) { const q = taps[i]; ctx.fillStyle = 'rgba(255,255,255,' + 0.16 * (1 - q.t / q.life) + ')'; ctx.fillRect(q.x, q.top, q.w, q.bottom - q.top); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < rockets.length; i++) drawRocket(ctx, rockets[i]);
    drawParticles(ctx, true);
    ctx.restore();
  }
  // 上がっていく玉の、いまの位置（はじめ速く、上でゆっくり）
  const where = { p: 0, x: 0, y: 0 };
  function rocketAt(r) {
    where.p = Math.min(1, r.t / Math.max(0.05, r.sec - (r.level === 4 ? HUSH : 0)));
    const e = 1 - (1 - where.p) * (1 - where.p);
    where.x = r.x + (r.tx - r.x) * e; where.y = r.y + (r.ty - r.y) * e;
    return where;
  }
  // 光の尾（大玉ほど太く長い）。大玉は、打つ前に筒の口へ光が集まる
  function drawRocket(ctx, r) {
    const q = rocketAt(r), hex = TH.Paint.ballColor(r.color), tail = (30 + r.level * 34) * r.k, w = (1.5 + r.level * 1.3) * r.k;
    if (r.level >= 3 && r.t < CHARGE) {
      const k = 1 - r.t / CHARGE;
      ctx.globalAlpha = 0.7; ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
      ringPath(ctx, r.x, r.y, 12 + (20 + r.level * 12) * k * r.k, r.color); ctx.stroke();
    }
    if (q.p >= 1) {              // 一瞬の静けさ：小さな光だけが残る
      ctx.globalAlpha = 0.9; ctx.drawImage(glowSprite(hex), q.x - 9, q.y - 9, 18, 18);
      return;
    }
    const foot = Math.min(r.y, q.y + tail);
    ctx.strokeStyle = hex;
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.3 + i * 0.25; ctx.lineWidth = w * (0.4 + i * 0.3);
      ctx.beginPath(); ctx.moveTo(q.x, foot + (q.y - foot) * i / 3); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    const h = (6 + r.level * 4) * r.k;
    ctx.globalAlpha = 1; ctx.drawImage(glowSprite(hex), q.x - h, q.y - h, h * 2, h * 2);
  }
  // 帰るお客さん（雨に重ねて、いちばん下）
  function drawWalkers(ctx) {
    for (let i = 0; i < rains.length; i++) {
      const r = rains[i], k = r.t / r.life;
      ctx.globalAlpha = Math.min(0.85, (1 - k) * 1.6);
      TH.People.walker(ctx, r.x + r.w / 2 + r.out * k * 130, r.bottom, r.k, r.t, r.group);
    }
    ctx.globalAlpha = 1;
  }
  // top＝雲より手前の文字か、奥の文字か。画面の端で切れないように内側へ寄せる
  function drawText(ctx, top) {
    const v = TH.Render.view();
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      if (t.top !== top) continue;
      ctx.font = '800 ' + t.size * 1.1 + 'px ' + TH.Paint.FONT;
      const half = ctx.measureText(t.str).width / 2 + t.size * 0.2, x = Math.max(v.left + half, Math.min(v.right - half, t.x)), k = t.t / t.life, pop = t.t < 0.12 ? 0.6 + t.t / 0.12 * 0.5 : 1.1;
      ctx.globalAlpha = Math.min(1, (1 - k) * 3);
      TH.Paint.label(ctx, t.str, x, t.y - k * 18, t.size * pop, t.color);
    }
    ctx.globalAlpha = 1;
  }
  function clear() {
    rockets.length = glows.length = texts.length = rains.length = ghosts.length = later.length = marks.length = taps.length = blooms.length = rings.length = puffs.length = 0;
    for (let i = 0; i < LIMIT; i++) pool[i].life = 0;
    for (const id in jolts) delete jolts[id];
    shake = flash = dim = 0;
  }
  function forget() { for (const k in sprites) delete sprites[k]; }   // 裏に描いた絵を捨てる（次に使うとき描き直す）
  Object.assign(Fx, {
    burst: burst, rocket: rocket, sparks: sparks, ghost: ghost, text: text, tap: tap, rain: rain, update: update, measure: measure, clear: clear,
    drawBack: drawBack, drawPuffs: drawPuffs, drawMid: drawMid, drawFront: drawFront, drawWalkers: drawWalkers, drawText: drawText, drawPattern: drawPattern,
    forget: forget, RISE: RISE, drop: drop, blow: blow, after: after, puff: puff, ring: ring,
    jolt: function (id) { jolts[id] = JOLT; },                                     // 削れた雲がぶるっと震える
    joltOf: function (id) { return jolts[id] ? jolts[id] / JOLT : 0; },
    addShake: function (px) { if (!Fx.calm) shake = Math.max(shake, px); },
    shakeNow: function () { return shake; }, flashNow: function () { return flash; }
  });
})(window);
