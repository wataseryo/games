/*
 * render.js — 試合の絵。state を読むだけで、書き換えない。座標は layout.js の論理座標。
 *
 * 描く順番（いつでも試合が読めるように。design-full.md 10.1）:
 *   1 空・町 → 2 花火の開き → 3 列の帯と危険 → 4 お客さん・雲の尾 → 5 雲 → 6 筒と玉
 *   → 7 予告 → 8 細い火花 → 9 人数・手元・時間・文字
 * 親玉まわりの絵は bossview.js。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Sim = TH.Sim, G = TH.GIMMICK, P = TH.Paint, Lay = TH.Layout, Fx = TH.Fx;
  const label = P.label, COL = P.COL, TAU = Math.PI * 2;

  const MAX_DPR = 2;
  const KEY_NAMES = [['A', 'S', 'D', 'F'], ['J', 'K', 'L', ';']];
  const WALK_IN = 2;                 // お客さんが席につくまで（秒）
  const SEND_HOLD = 0.4;             // 送られる雲が、飛び出す前にその場で震えている長さ（SEND_TICKS に対する割合。見た目だけ）

  let canvas, ctx, dpr = 1, view = null, kind = 'ML', safe = null;
  let sceneKey = '', themes = [];
  let time = 0;
  const crowd = [{ up: 0, arms: 0 }, { up: 0, arms: 0 }];

  // ===== 画面の大きさと配置 =====
  function init(cv) { canvas = cv; ctx = cv.getContext('2d'); cv.addEventListener('contextrestored', restore); resize(); }
  // 端末が絵の記憶を失ったとき（スマホで裏に回した後など）、裏に描いた絵を全部描き直す
  function restore() {
    Fx.forget();
    [cloudArt, tubeArts].forEach(function (art) { for (const k in art) delete art[k]; });
    resize();
  }
  function readSafe() {
    const st = root.getComputedStyle(document.documentElement), px = function (n) { return parseFloat(st.getPropertyValue(n)) || 0; };
    return { top: px('--safe-t'), right: px('--safe-r'), bottom: px('--safe-b'), left: px('--safe-l') };
  }
  function resize() {
    dpr = Math.min(root.devicePixelRatio || 1, MAX_DPR);
    safe = readSafe();
    canvas.width = Math.round(root.innerWidth * dpr); canvas.height = Math.round(root.innerHeight * dpr);
    refit();
  }
  function refit() { view = Lay.fit(kind, root.innerWidth, root.innerHeight, safe); sceneKey = ''; }
  function upright() { return root.innerHeight > root.innerWidth; }
  // 配置を変える。変わったら true
  function use(k) {
    if (k === kind) return false;
    kind = k; refit(); Fx.clear(); TH.BossView.reset();
    return true;
  }
  function toLogical(x, y) { return Lay.toLogical(view, x, y); }
  function applyView(dx, dy) {
    const k = view.s * dpr, sx = view.x0 * dpr, sy = view.y0 * dpr;
    if (view.rot) ctx.setTransform(0, k, -k, 0, sx - (dy || 0) * k, sy + (dx || 0) * k);
    else ctx.setTransform(k, 0, 0, k, sx + (dx || 0) * k, sy + (dy || 0) * k);
  }
  function fillView(color) { ctx.fillStyle = color; ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top); }
  function laneBox(t, lane) { return Lay.laneBox(kind, t, lane); }
  function cloudPos(t, lane, y) { return Lay.cloudPos(kind, t, lane, y); }

  // ===== 背景の場面 =====
  // list: 町の見た目（theme）の配列
  function setThemes(list) { themes = list; sceneKey = ''; }
  function backdrop(stage, dt) {
    const key = kind + themes.map(function (t) { return t.id; }).join();
    if (key !== sceneKey) { sceneKey = key; TH.Scenery.set(view, dpr, scenes()); }
    TH.Scenery.draw(ctx, stage, dt);
    applyView(0, 0);
    TH.Scenery.live(ctx, stage, Fx.calm);
  }
  function scenes() {
    const L = Lay.get(kind), l = view.left, r = view.right, b = view.bottom, t0 = themes[0], t1 = themes[1] || themes[0];
    const at = function (theme, x0, x1, base, bottom, k) { return { theme: theme, x: x0, w: x1 - x0, base: base, bottom: bottom, k: k }; };
    if (L.menu) {
      const base = kind === 'ML' ? 440 : 780, mid = L.w / 2, k = kind === 'ML' ? 1.1 : 0.9;
      if (themes.length > 2) {   // 合同花火大会：町をずらりと並べる（縦長の画面では4町）
        const list = kind === 'ML' ? themes : themes.filter(function (t, i) { return i % 2; }), w = (r - l) / list.length;
        return list.map(function (t, i) { const q = at(t, l + w * i, l + w * (i + 1), base, b, 0.8); q.lk = w / 300; return q; });
      }
      return themes.length > 1 ? [at(t0, l, mid, base, b, k), at(t1, mid, r, base, b, k)] : [at(t0, l, r, base, b, 1.6)];
    }
    if (kind === 'A' || kind === 'C') return [at(t0, l, L.towns[0].w, L.towns[0].sky, b, 1), at(t1, L.towns[1].x, r, L.towns[1].sky, b, L.towns[1].k)];
    if (kind === 'D') return [at(t1, l, r, L.towns[1].sky, 202, 0.6), at(t0, l, r, L.towns[0].sky, b, 1.3)];
    return [at(t0, l, r, L.towns[0].sky, b, L.towns[0].k * 1.2)];
  }

  // ===== 雲 =====
  // わた雲(1)＝ころん、むら雲(2〜3)＝横長、入道雲(4〜)＝上に盛り上がる。[x, y, 半径] の丸を重ねる
  const PUFFS = [
    [[0, -0.06, 0.62], [-0.42, 0.12, 0.42], [0.42, 0.12, 0.42]],
    [[0, -0.1, 0.5], [-0.5, 0.06, 0.42], [0.5, 0.06, 0.42], [-0.92, 0.2, 0.26], [0.92, 0.2, 0.26], [0, 0.22, 0.42]],
    [[0, -0.62, 0.42], [-0.34, -0.28, 0.46], [0.36, -0.3, 0.44], [-0.62, 0.14, 0.44], [0.62, 0.14, 0.44], [0, 0.1, 0.6]]
  ];
  function cloudShape(c, r, hp) {
    const list = PUFFS[hp >= 4 ? 2 : hp >= 2 ? 1 : 0];
    c.beginPath();
    for (let i = 0; i < list.length; i++) { const q = list[i]; c.moveTo((q[0] + q[2]) * r, q[1] * r); c.arc(q[0] * r, q[1] * r, q[2] * r, 0, TAU); }
  }
  // 雲の絵は、種類と厚さごとに1回だけ裏に描いておく（質感をつけても毎コマの負担が増えないように）
  const cloudArt = {}, BAKE = 2;
  function cloudSprite(q) {
    const hp = Math.min(q.hp, 10), look = q.white ? 'w' : q.black ? 'b' : q.hops > 0 ? 's' + q.from + Math.min(q.hops, 5) : 'n', key = look + hp;
    if (cloudArt[key]) return cloudArt[key];
    const r = 25 + hp * 2.1, half = Math.ceil(r * 1.5 + 12), cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = cv.height = half * 2 * BAKE;
    g.scale(BAKE, BAKE); g.translate(half, half); g.lineJoin = 'round';
    if (look === 'b') spikes(g, r);
    cloudShape(g, r, hp);
    if (look[0] === 's' || look === 'b') { g.lineWidth = 13; g.strokeStyle = look === 'b' ? '#ffe04d' : COL.sides[q.from] || COL.sides[0]; g.stroke(); }
    g.lineWidth = 6; g.strokeStyle = '#12142e'; g.stroke();
    const c = cloudColors(look, hp, Math.min(q.hops, 5) * 7), gr = g.createLinearGradient(0, -r, 0, r * 0.6);
    gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; g.fill();
    g.clip();                                         // ふくらみの照りと、底の影
    const list = PUFFS[hp >= 4 ? 2 : hp >= 2 ? 1 : 0];
    g.fillStyle = 'rgba(255,255,255,0.15)';
    for (let i = 0; i < list.length; i++) { const p = list[i]; g.beginPath(); g.arc((p[0] - 0.1) * r, (p[1] - 0.16) * r, p[2] * r * 0.72, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(14,14,60,0.2)'; g.beginPath(); g.ellipse(0, r * 0.62, r * 1.3, r * 0.34, 0, 0, TAU); g.fill();
    return (cloudArt[key] = { img: cv, half: half, r: r });
  }
  function cloudColors(look, hp, dark) {
    if (look === 'w') return ['#ffffff', '#e4e8fa'];
    if (look === 'b') return ['#332b50', '#110e20'];
    if (look !== 'n') return ['rgb(' + (126 - dark) + ',' + (88 - dark) + ',' + (152 - dark) + ')', 'rgb(' + (82 - dark) + ',' + (50 - dark) + ',' + (106 - dark) + ')'];
    return hp >= 4 ? ['#8e94b6', '#5b6186'] : hp >= 2 ? ['#c4cde8', '#8f9ac0'] : ['#ffffff', '#cdd6f0'];
  }
  // q: { x, y, hp, hops, from(送り主の町), black, k, dizzy, white(白く光る), spin(回る角度), jolt(震え 0〜1) }
  function cloud(q) {
    const k = q.k, art = cloudSprite(q), r = art.r * k, h = art.half * k, breath = q.dizzy ? 0 : Math.sin(time * 2.2 + q.x * 0.05) * 0.02;
    ctx.save(); ctx.translate(q.x + (q.jolt ? Math.sin(time * 75) * 5 * q.jolt * k : 0), q.y);
    ctx.save();
    if (q.spin) ctx.rotate(q.spin);
    ctx.scale(1 + breath, 1 - breath);
    ctx.drawImage(art.img, -h, -h, h * 2, h * 2);
    cloudFace(q, r, k);
    ctx.restore();
    label(ctx, String(q.hp), 0, r * 0.26, Math.max(24, 26 * k), '#fff');
    if (q.hops >= 3) steam(r, k);
    ctx.restore();
  }
  function spikes(g, r) {   // 親玉の黒い雲のギザギザ
    g.fillStyle = '#ffe04d';
    for (let i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * TAU); g.beginPath(); g.moveTo(r * 0.8, -6); g.lineTo(r * 1.42, 0); g.lineTo(r * 0.8, 6); g.fill(); g.restore(); }
  }
  function cloudFace(q, r, k) {
    const ink = (q.hops > 0 || q.black) && !q.white ? '#fff' : '#2a2f52', ey = -r * (q.hp >= 4 ? 0.42 : 0.34), dx = 9 * k;
    ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineCap = 'round'; ctx.lineWidth = 2;
    ctx.beginPath();
    if (q.dizzy) {   // 目を回す
      for (let s = -1; s <= 1; s += 2) { ctx.moveTo(s * dx - 3, ey - 3); ctx.lineTo(s * dx + 3, ey + 3); ctx.moveTo(s * dx + 3, ey - 3); ctx.lineTo(s * dx - 3, ey + 3); }
      ctx.stroke();
      return;
    }
    ctx.arc(-dx, ey, 3 * k, 0, TAU); ctx.arc(dx, ey, 3 * k, 0, TAU); ctx.fill();
    if (!(q.hops > 0 || q.black || q.hp >= 4)) return;
    ctx.lineWidth = (2 + Math.min(q.hops, 5) * 0.9) * k;      // 眉（渡るたびに太く）
    ctx.beginPath(); ctx.moveTo(-15 * k, ey - 9 * k); ctx.lineTo(-4 * k, ey - 4 * k); ctx.moveTo(15 * k, ey - 9 * k); ctx.lineTo(4 * k, ey - 4 * k); ctx.stroke();
  }
  function steam(r, k) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (let s = -1; s <= 1; s += 2) { const t = (time * 1.4 + (s + 1) * 0.25) % 1; ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(s * r * 0.9, -r * 0.5 - t * 18 * k, (4 + t * 6) * k, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // ===== 試合 =====
  // m: { state, alpha, dt, local(この端末で操作する人の番号), cpuName, showKeys, placed, pop, showLost, names, mood, practice, calm }
  function drawMatch(m) {
    const s = m.state, coop = s.mode === C.MODE_COOP, L = Lay.get(kind), towns = s.towns.length;
    let t;
    time += m.dt;
    updateCrowd(m.dt);
    backdrop(stageOf(s, coop), m.dt);
    const sh = Fx.shakeNow();
    applyView((Math.random() * 2 - 1) * sh, (Math.random() * 2 - 1) * sh);
    if (kind === 'A') TH.Scenery.mountain(ctx, 440, 520, view.bottom);
    if (Fx.flashNow() > 0) fillView('rgba(255,244,210,' + Fx.flashNow() + ')');
    Fx.drawBack(ctx);
    for (t = 0; t < towns; t++) drawLanes(s, t, m);
    if (coop) TH.BossView.body(s, m, L);
    for (t = 0; t < towns; t++) drawCrowd(s, t);
    drawTails(s, m.alpha, coop);
    Fx.drawPuffs(ctx);
    Fx.drawText(ctx, false);      // ほめ言葉などは雲の奥（数字や予告を隠さない）
    for (t = 0; t < towns; t++) drawClouds(s, t, m, coop);
    Fx.drawMid(ctx);
    drawFlyers(s, m.alpha, coop);
    for (t = 0; t < towns; t++) drawTubes(s, t, m, coop);
    Fx.drawFront(ctx);
    Fx.drawWalkers(ctx);
    for (t = 0; t < towns && !m.practice; t++) drawHud(s, t, m, coop, L);   // 練習中は「とばす」と重なるので出さない
    if (coop) TH.BossView.hud(s, m, L);
    drawHands(s, m, L);
    drawClock(s, L, coop);
    if (m.practice) drawPractice(m, L);
    Fx.drawText(ctx, true);
    if (!coop && !s.result && s.towns[0].lives === 1 && s.towns[1].lives === 1) edge('rgba(255,216,110,0.75)');   // 大一番
  }
  function stageOf(s, coop) {     // 時間帯（0〜4）
    const t = s.tick + (coop ? Sim.stageOf(s).lead : 0);
    let n = 0;
    for (let i = 1; i < C.WAVES.length; i++) if (t >= C.WAVES[i].from) n = i;
    return n;
  }
  function edge(color) { ctx.strokeStyle = color; ctx.lineWidth = 10; ctx.strokeRect(view.left + 5, view.top + 5, view.right - view.left - 10, view.bottom - view.top - 10); }

  // ---- 3 列の帯と危険 ----
  function drawLanes(s, t, m) {
    const T = Lay.get(kind).towns[t];
    for (let l = 0; l < C.LANES; l++) {
      const b = laneBox(t, l), y = cloudPos(t, l, C.DANGER_Y).y;
      ctx.fillStyle = l % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.085)';
      ctx.fillRect(b.x, b.top, b.w, T.tubeBottom - b.top);
      ctx.fillStyle = 'rgba(255,60,60,0.13)';
      ctx.fillRect(b.x, y, b.w, b.sky - y);
    }
    if (s.mode === C.MODE_COOP) TH.BossView.lane(s);
    const clouds = s.towns[t].clouds;
    for (let i = 0; i < clouds.length; i++) if (clouds[i].y >= C.DANGER_Y) dangerBand(laneBox(t, clouds[i].lane), m.calm);
  }
  function dangerBand(b, calm) {
    ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.top, b.w, b.sky - b.top); ctx.clip();
    ctx.fillStyle = 'rgba(255,50,50,' + (calm ? 0.2 : 0.16 + 0.08 * Math.sin(time * 6)) + ')'; ctx.fillRect(b.x, b.top, b.w, b.sky - b.top);
    ctx.strokeStyle = 'rgba(255,120,110,0.22)'; ctx.lineWidth = 8;   // 斜線（色だけに頼らない）
    ctx.beginPath(); for (let y = b.top - b.w; y < b.sky; y += 42) { ctx.moveTo(b.x, y + b.w); ctx.lineTo(b.x + b.w, y); } ctx.stroke();
    ctx.restore();
  }

  // ---- 4 お客さん ----
  function react(t, level) { const c = crowd[t]; c.up = Math.max(c.up, level >= 3 ? 1.6 : level >= 2 ? 0.9 : 0.5); if (level >= 4) c.arms = 1.8; }
  function updateCrowd(dt) { for (let t = 0; t < 2; t++) { crowd[t].up = Math.max(0, crowd[t].up - dt); crowd[t].arms = Math.max(0, crowd[t].arms - dt); } }
  const pose = { up: 0, arms: 0, huddle: 0, time: 0 };
  // 5組が、筒と筒のあいだ（列の境目と両端）に座る
  function drawCrowd(s, t) {
    const T = Lay.get(kind).towns[t], town = s.towns[t], sec = s.tick / C.TICK_RATE;
    if (T.small) return;
    const danger = town.clouds.some(function (c) { return c.y >= C.DANGER_Y; });
    const won = s.result && (s.mode === C.MODE_COOP ? s.result === C.COOP_WIN : s.result === t + 1);
    pose.up = Math.min(1, crowd[t].up); pose.arms = won ? 1 : Math.min(1, crowd[t].arms); pose.huddle = danger ? 1 : 0; pose.time = time;
    for (let i = 0; i < town.lives; i++) {
      const edgeX = 15 * T.k, x = Math.max(T.x + edgeX, Math.min(T.x + T.w - edgeX, T.x + T.laneW * i));
      const late = Math.max(0, 1 - Math.max(0, sec - i * 0.15) / (WALK_IN - 0.75));      // 歩いてきて席につく
      const hop = late > 0 ? Math.abs(Math.sin(time * 12)) * 3 : won ? Math.abs(Math.sin(time * 7 + i)) * 5 : pose.arms > 0.05 ? Math.abs(Math.sin(time * 9 + i * 1.3)) * 5 * pose.arms : 0;   // 特大玉には飛びはねる
      ctx.globalAlpha = 1 - late * 0.6;
      TH.People.group(ctx, i, x + (i < 2.5 ? -1 : 1) * late * 160, T.tubeBottom - 26 * T.k - hop, T.k * 1.25, pose);
    }
    ctx.globalAlpha = 1;
  }

  // ---- 4〜5 飛んでいる雲 ----
  function bez(a, m, z, k) { const u = 1 - k; return a * u * u + 2 * m * u * k + z * k * k; }
  const spot = { x: 0, y: 0, k0: 1, k1: 1 };
  function flyPath(f, k, coop) {
    const L = Lay.get(kind), a = cloudPos(f.from, f.lane, f.y), z = coop ? TH.BossView.pos() : cloudPos(f.to, f.lane, 0);
    spot.x = bez(a.x, (a.x + z.x) / 2, z.x, k); spot.y = bez(a.y, Math.min(a.y, z.y) - 40, z.y, k);
    spot.k0 = L.towns[f.from].k; spot.k1 = coop ? 0.6 : L.towns[f.to].k;
    return spot;
  }
  function progress(s, f, alpha) { return Math.min(1, (s.tick - f.start + alpha) / C.SEND_TICKS); }
  // 飛び始めは、花火が当たるまでその場で震え（SEND_HOLD）、そこから一気に飛ぶ。着く時刻は sim のまま
  function flight(p) { const q = (p - SEND_HOLD) / (1 - SEND_HOLD); return q <= 0 ? 0 : 1 - Math.pow(1 - q, 1.6); }
  // 光の帯。渡るほど熱い色になる
  function drawTails(s, alpha, coop) {
    ctx.lineCap = 'round';
    for (let i = 0; i < s.flying.length; i++) {
      const f = s.flying[i], k = flight(progress(s, f, alpha)), n1 = 7 + Math.min(4, f.hops);
      if (k <= 0) continue;
      let q = flyPath(f, k, coop), x = q.x, y = q.y;
      const w = 30 * (q.k0 + (q.k1 - q.k0) * k);
      for (let n = 1; n <= n1; n++) {
        q = flyPath(f, Math.max(0, k - n * 0.05), coop);
        ctx.globalAlpha = 0.6 * (1 - n / (n1 + 1)); ctx.lineWidth = Math.max(2, w * (1 - n / (n1 + 1)));
        ctx.strokeStyle = f.mul > 1 ? '#ffd23f' : f.hops >= 3 && n % 2 ? '#ff9a4a' : n < 3 ? '#fff3c4' : COL.sides[f.from];
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(q.x, q.y); ctx.stroke();
        x = q.x; y = q.y;
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawFlyers(s, alpha, coop) {
    for (let i = 0; i < s.flying.length; i++) {
      const f = s.flying[i], p = progress(s, f, alpha), k = flight(p), held = k <= 0;
      if (!coop) drawIncoming(f, p);
      const q = flyPath(f, k, coop);
      cloud({ x: q.x, y: q.y, hp: f.hp, hops: f.hops, from: f.from, black: false, k: q.k0 + (q.k1 - q.k0) * k, dizzy: true, white: held, jolt: held ? 0.5 : 0, spin: held ? 0 : k * TAU * (q.x < view.right / 2 ? 1 : -1) });
      if (f.mul > 1) label(ctx, '×' + f.mul, q.x + 34, q.y - 18, 24, COL.star);
    }
  }
  function drawIncoming(f, k) {   // 届く列の上に「くるぞ！」。雲が着くころには消す
    ctx.globalAlpha = Math.max(0, Math.min(1, (0.85 - k) / 0.2));
    const b = laneBox(f.to, f.lane), T = Lay.get(kind).towns[f.to];
    ctx.fillStyle = COL.sides[f.from];
    ctx.beginPath(); ctx.moveTo(b.cx - 18 * b.k, b.top - 2); ctx.lineTo(b.cx + 18 * b.k, b.top - 2); ctx.lineTo(b.cx, b.top + 18 * b.k); ctx.fill();
    if (!T.small) label(ctx, 'くるぞ！', b.cx, b.top + 34, 22, '#fff');
    ctx.globalAlpha = 1;
  }
  function drawClouds(s, t, m, coop) {
    const list = s.towns[t].clouds.slice().sort(function (a, b) { return a.y - b.y; });   // 先に当たる下の雲を手前に
    const T = Lay.get(kind).towns[t];
    for (let i = 0; i < list.length; i++) {
      const c = list[i], q = cloudPos(t, c.lane, Math.min(C.LANE_LENGTH, c.y + (s.result ? 0 : c.vy * m.alpha)));
      cloud({ x: q.x, y: q.y, hp: c.hp, hops: c.hops, from: 1 - t, black: coop && c.black === 1, k: T.k, jolt: Fx.joltOf(c.id) });
    }
  }

  // ---- 6 筒・7 予告 ----
  function drawTubes(s, t, m, coop) {
    const people = s.result ? [] : m.local.filter(function (p) { return s.persons[p].town === t; });
    for (let l = 0; l < C.LANES; l++) {
      const plans = people.map(function (p) { return Sim.preview(s, p, l); });
      drawTube(s, t, l, plans, people, m);
      const shot = plans.find(function (p) { return p.kind === 'fire'; });
      if (shot) drawShotMarks(t, l, shot, coop);
    }
    if (coop) TH.BossView.strike(s, m);
  }
  function drawTube(s, t, lane, plans, people, m) {
    const T = Lay.get(kind).towns[t], b = laneBox(t, lane), tube = s.towns[t].tubes[lane], k = T.k, w = T.tubeW, x = b.cx - w / 2, h = T.tubeBottom - T.tubeTop;
    const fire = plans.some(function (p) { return p.kind === 'fire'; });
    for (let g = C.SEND_LEVEL; g <= tube.level; g++) {   // 大玉は筒ごと光る（特大玉は二重）
      const e = (6 + (g - C.SEND_LEVEL) * 6) * k;
      P.box(ctx, x - e, T.tubeTop - e, w + e * 2, h + e * 2, 14, 'rgba(255,220,110,' + (m.calm ? 0.34 : 0.28 + 0.1 * Math.sin(time * 5 + g)) + ')');
    }
    const lost = m.showLost && s.towns[t].lives === 0 && tube.level === C.MAX_LEVEL - 1;
    ctx.drawImage(tubeArt(w, h), x - TUBE_PAD, T.tubeTop - TUBE_PAD, w + TUBE_PAD * 2, h + TUBE_PAD * 2);
    if (tube.level) {
      const full = (h - 12) * tube.level / C.MAX_LEVEL;   // 育ち具合のかさ
      ctx.globalAlpha = 0.6; P.box(ctx, x + 6, T.tubeBottom - 6 - full, w - 12, full, 5, P.ballDark(tube.color));
      ctx.globalAlpha = 1; ctx.fillStyle = P.ballColor(tube.color); ctx.fillRect(x + 7, T.tubeBottom - 6 - full, w - 14, 2);
      if (tube.level >= C.SEND_LEVEL && !T.small) tubeRays(b.cx - 7 * k, T.tubeTop + h * 0.44, w * 0.44, tube.level);
    }
    if (lost || fire) P.box(ctx, x, T.tubeTop, w, h, 10, null, lost ? '#fff' : COL.fire, lost ? 7 : 4);
    if (tube.level) {
      P.ball(ctx, tube.color, b.cx - 7 * k, T.tubeTop + h * 0.44, P.BALL_R[tube.level] * k * (1 + m.pop[t * C.LANES + lane] * 0.35) * (T.small ? 0.8 : 1));
      drawPips(b.cx + w / 2 - 11 * k, T.tubeTop + h * 0.76, tube.level, k);
    }
    if (fire) drawFuse(x, T.tubeTop, k);
    if (kind === 'B') for (let i = 0; i < people.length; i++) smallBadge(plans[i], b.cx + (people[i] ? 30 : -30), T.tubeBottom + 13, people[i]);
    else if (plans.length) {
      badge(plans[0], b.cx, T.tubeBottom - 9 * k, k);
      if (m.showKeys) P.keyCap(ctx, KEY_NAMES[people[0]][lane], x + 12, T.tubeTop + 13);
    }
  }
  // 木の筒（大きさごとに1回だけ裏に描く）
  const tubeArts = {}, TUBE_PAD = 4;
  function tubeArt(w, h) {
    const key = w + '|' + h;
    if (tubeArts[key]) return tubeArts[key];
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.round((w + TUBE_PAD * 2) * BAKE); cv.height = Math.round((h + TUBE_PAD * 2) * BAKE);
    g.scale(BAKE, BAKE); g.translate(TUBE_PAD, TUBE_PAD);
    const wood = g.createLinearGradient(0, 0, w, 0);
    wood.addColorStop(0, '#5c4536'); wood.addColorStop(0.5, '#a1805e'); wood.addColorStop(1, '#4d392e');
    P.box(g, -1, -1, w + 2, h + 2, 11, wood, '#1a1420', 2);
    const dark = g.createLinearGradient(0, 0, 0, h);
    dark.addColorStop(0, '#05060f'); dark.addColorStop(1, '#1a1d3c');
    P.box(g, 5, 5, w - 10, h - 10, 7, dark);
    g.fillStyle = '#c8ad80';                                    // 縄
    [0.06, 0.9].forEach(function (v) { for (let i = 0; i < 2; i++) { g.fillRect(-1, h * v + i * 3.4, 6, 2.4); g.fillRect(w - 5, h * v + i * 3.4, 6, 2.4); } });
    return (tubeArts[key] = cv);
  }
  // 大玉の後光（特大玉は濃く、星がまわる）
  function tubeRays(x, y, r, level) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Fx.calm ? 0 : time * 0.8);
    ctx.fillStyle = 'rgba(255,226,130,' + (level >= C.MAX_LEVEL ? 0.42 : 0.22) + ')';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a + 0.36) * r, Math.sin(a + 0.36) * r); }
    ctx.fill();
    if (level >= C.MAX_LEVEL) for (let i = 0; i < 4; i++) P.star(ctx, Math.cos(i * TAU / 4) * r, Math.sin(i * TAU / 4) * r, 5, '#fff3c0');
    ctx.restore();
  }
  function drawFuse(x, y, k) {   // 導火線に火
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 4); ctx.quadraticCurveTo(x - 2, y - 6, x + 6, y - 13); ctx.stroke();
    P.flame(ctx, x + 6, y - 18, 9 * k, time);
  }
  function drawPips(x, y, level, k) {   // 段階の点。3つ目からは星＝大玉
    for (let i = 1; i <= C.MAX_LEVEL; i++) {
      const py = y - (i - 1) * 15 * k, on = i <= level;
      if (i >= C.SEND_LEVEL) { P.star(ctx, x, py, 7 * k, on ? COL.star : 'rgba(255,224,77,0.28)'); continue; }
      ctx.beginPath(); ctx.arc(x, py, 4.5 * k, 0, TAU); ctx.fillStyle = on ? '#fff' : 'rgba(255,255,255,0.25)'; ctx.fill();
    }
  }
  function badge(plan, x, y, k) {
    if (plan.kind === 'fire') P.pill(ctx, x, y, (plan.send ? 104 : 72) * k, 25 * k, COL.fire, plan.send ? '大玉を打つ' : '打つ！', 19 * k, '#3a1500');
    else if (plan.kind === 'grow') P.pill(ctx, x, y, 82 * k, 25 * k, COL.grow, '＋そだつ', 18 * k, '#06351a');
  }
  function smallBadge(plan, x, y, p) {
    const fire = plan.kind === 'fire', grow = plan.kind === 'grow';
    P.pill(ctx, x, y, 57, 24, fire ? COL.fire : grow ? COL.grow : 'rgba(40,46,86,0.9)', 'P' + (p + 1) + (fire ? '打つ' : grow ? ' ＋' : ''), 18, fire || grow ? '#231800' : '#fff');
  }
  // 撃ったらどうなるかの予告（消える＝×、隣町・親玉へ＝矢印、減る＝−n）
  function drawShotMarks(t, lane, shot, coop) {
    const bob = Math.sin(time * 8) * 3, k = Lay.get(kind).towns[t].k, up = coop || kind === 'D';
    for (let i = 0; i < shot.hits.length; i++) {
      const h = shot.hits[i], q = cloudPos(t, lane, h.y);
      if (!h.killed) label(ctx, '−' + h.dmg, q.x + 38 * k, q.y - 14, 22, '#ffd27a');
      else if (!shot.send) label(ctx, '×', q.x + 35 * k, q.y - 12, 34, COL.bad);
      else if (up) {
        P.arrow(ctx, q.x + 42 * k, q.y - 14 + bob, -Math.PI / 2, 16, '#ffd23f');
        if (!coop) label(ctx, '隣町へ', q.x, q.y - 44 * k, 20, '#ffd23f');
      } else {
        const d = t ? -1 : 1;
        P.arrow(ctx, q.x + d * 40 + bob * d, q.y - 6, d < 0 ? Math.PI : 0, 16, '#ffd23f');
        label(ctx, '隣町へ', q.x + d * 18, q.y - 36, 20, '#ffd23f');
      }
    }
  }

  // ---- 9 人数・手元・時間 ----
  function drawHud(s, t, m, coop, L) {
    const T = L.towns[t], lv = s.towns[t].lives, alarm = lv === 1 && !s.result, k = T.lives.dx / 30;
    TH.Scenery.decor(ctx, T, stageOf(s, coop), alarm, m.calm);
    if (T.name) P.labelFit(ctx, m.names[t], T.name.x, T.name.y, 20, COL.sides[t], T.small ? 140 : 120);
    for (let i = 0; i < C.LIVES; i++) {
      ctx.globalAlpha = i < lv ? 1 : 0.18;
      TH.People.mark(ctx, T.lives.x + (i - 2) * T.lives.dx, T.lives.y, coop ? '#ffd9b0' : alarm ? '#ff8f84' : COL.sides[t], k);
    }
    ctx.globalAlpha = 1;
    if (t === 1 && m.mood && !s.result) drawMood(T, m.mood);
  }
  // 町の様子（太鼓の町・灯台の町）
  function drawMood(T, mood) {
    const x = T.x + T.w / 2, y = T.small ? T.top + 22 : T.top + 76, size = T.small ? 24 : 30;
    if (mood === 'sleep') label(ctx, 'Z z z …', x, y + Math.sin(time * 2) * 4, size, '#b9b4e0');
    else if (mood === 'drowsy') label(ctx, 'おや…？', x, y, size, '#d8d4ff');
    else if (mood === 'awake') label(ctx, '目がさめた！', x, y, size, '#ffd27a');
    else if (mood === 'soon') label(ctx, '太鼓が… ' + 'ドン'.repeat(1 + Math.floor(time * 3) % 3), x, y, size, '#ffd27a');
    else if (mood === 'rush') label(ctx, '連打！', x, y, size + 4 + Math.sin(time * 12) * 2, '#ff9c8a');
  }
  function handBall(s, p, x, y, r, m) {
    const pr = s.persons[p], waiting = pr.reload > 0, wait = Math.max(0, pr.reload - m.alpha) / C.RELOAD;
    ctx.beginPath(); ctx.arc(x, y, r + 7, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
    ctx.globalAlpha = waiting ? 0.65 : 1;
    P.ball(ctx, Sim.ballOf(s, p, 0), x, y, r * (waiting ? 0.85 : 1));
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4; ctx.strokeStyle = waiting ? 'rgba(255,255,255,0.8)' : COL.grow;
    ctx.beginPath(); ctx.arc(x, y, r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - wait)); ctx.stroke();
  }
  function drawHands(s, m, L) {
    if (kind === 'B') { drawCoopPanels(s, m); return; }
    for (let p = 0; p < L.hands.length; p++) {
      const h = L.hands[p], mine = m.local.indexOf(p) >= 0;
      if (m.practice && !mine) continue;
      if (h.mini) drawMiniHand(s, p, h, m);
      else if (h.tall) drawTallHand(s, p, h, m, mine);
      else drawWideHand(s, p, h, m, mine);
      if (mine && !m.placed[p] && !s.result && !m.practice) guide(s.persons[p].town, p, m);
    }
  }
  function drawWideHand(s, p, h, m, mine) {
    const k = h.k || 1, size = 20 * Math.min(k, 1.1);
    P.box(ctx, h.x, h.y - 27 * k, 300 * k, 54 * k, 14, 'rgba(10,12,34,0.85)');
    P.labelFit(ctx, mine ? 'いま' : m.cpuName, h.x + 40 * k, h.y, size, mine ? '#fff' : COL.sides[1], 72 * k);
    handBall(s, p, h.x + 104 * k, h.y, 18 * k, m);
    label(ctx, 'つぎ', h.x + 166 * k, h.y, size, COL.pale);
    P.ball(ctx, Sim.ballOf(s, p, 1), h.x + 216 * k, h.y, 13 * k);
    P.ball(ctx, Sim.ballOf(s, p, 2), h.x + 262 * k, h.y, 9 * k);
  }
  function guide(t, p, m) {   // 最初の1手までの案内
    const T = Lay.get(kind).towns[t], x = T.x + T.w / 2, y = T.top + (T.sky - T.top) * 0.7;
    P.labelFit(ctx, '「いま」の玉を、好きな筒へ', x, y, 26, '#fff', T.w - 20);
    if (m.showKeys) label(ctx, KEY_NAMES[p].join('　') + '　キー', x, y + 34, 20, COL.gold);
  }
  function drawMiniHand(s, p, h, m) {
    if (kind === 'D') {
      P.box(ctx, h.x - 34, h.y - 44, 68, 92, 12, 'rgba(10,12,34,0.75)');
      P.labelFit(ctx, m.cpuName, h.x, h.y - 28, 20, COL.sides[1], 62);
      P.ball(ctx, Sim.ballOf(s, p, 0), h.x, h.y + 2, 15); P.ball(ctx, Sim.ballOf(s, p, 1), h.x, h.y + 33, 9);
    } else {
      P.box(ctx, h.x - 38, h.y - 18, 80, 36, 12, 'rgba(10,12,34,0.75)');
      label(ctx, m.cpuName, h.x - 66, h.y, 20, COL.sides[1]);
      P.ball(ctx, Sim.ballOf(s, p, 0), h.x - 14, h.y, 13); P.ball(ctx, Sim.ballOf(s, p, 1), h.x + 20, h.y, 9);
    }
  }
  function drawTallHand(s, p, h, m, mine) {
    P.box(ctx, h.x - 66, h.y - 100, 132, 230, 16, 'rgba(8,10,30,0.75)');
    label(ctx, mine ? 'いま' : m.cpuName, h.x, h.y - 74, 22, mine ? '#fff' : COL.sides[p]);
    handBall(s, p, h.x, h.y - 10, 28, m);
    label(ctx, 'つぎ', h.x, h.y + 56, 20, COL.pale);
    P.ball(ctx, Sim.ballOf(s, p, 1), h.x - 24, h.y + 94, 14); P.ball(ctx, Sim.ballOf(s, p, 2), h.x + 24, h.y + 94, 10);
  }
  function drawCoopPanels(s, m) {
    const L = Lay.get('B');
    for (let p = 0; p < 2; p++) {
      const q = Lay.panelKey(view, p, 0), d = p ? -1 : 1, edgeX = p ? L.w : 0;
      ctx.fillStyle = 'rgba(8,10,30,0.72)'; ctx.fillRect(q.x0, view.top, q.panelW, view.bottom - view.top);
      label(ctx, 'P' + (p + 1), edgeX + d * 96, 18, 22, COL.sides[p]);
      handBall(s, p, edgeX + d * 118, 62, 22, m);
      label(ctx, 'つぎ', edgeX + d * 190, 34, 18, COL.pale);
      P.ball(ctx, Sim.ballOf(s, p, 1), edgeX + d * 174, 66, 13);
      P.ball(ctx, Sim.ballOf(s, p, 2), edgeX + d * 212, 66, 9);
      for (let l = 0; l < C.LANES; l++) drawCoopKey(s, p, l, m);
      if (!m.placed[p] && !s.result) P.labelFit(ctx, '好きな列を押す', q.x0 + q.panelW / 2, 444, 24, '#fff', q.panelW - 16);
    }
  }
  // 協力の操作パネルの1列（押す場所）
  function drawCoopKey(s, p, l, m) {
    const key = Lay.panelKey(view, p, l), x = key.x, w = key.w, cx = x + w / 2, h = view.bottom - 112, plan = Sim.preview(s, p, l), tube = s.towns[0].tubes[l];
    const fire = plan.kind === 'fire', grow = plan.kind === 'grow', aimed = s.boss.strikeLane === l;
    P.box(ctx, x + 3, 106, w - 6, h, 10, fire ? 'rgba(255,150,30,0.26)' : grow ? 'rgba(90,220,130,0.2)' : 'rgba(255,255,255,0.09)', aimed ? '#ffe04d' : fire ? COL.fire : grow ? COL.grow : 'rgba(255,255,255,0.25)', aimed ? 5 : 2);
    if (Sim.guarded(s, p, l)) P.box(ctx, x + 3, 106, w - 6, h, 10, 'rgba(0,0,0,0.5)');   // 相棒が入れたばかり
    label(ctx, String(l + 1), cx, 132, 26, '#fff');
    if (aimed) TH.BossView.bolt(ctx, cx, 170, 15);
    if (tube.level) {
      P.ball(ctx, tube.color, cx, 222, P.BALL_R[tube.level] * 0.78);
      if (tube.level === 3) P.star(ctx, cx, 264, 10, COL.star);
      if (tube.level === 4) { P.star(ctx, cx - 11, 264, 10, COL.star); P.star(ctx, cx + 11, 264, 10, COL.star); }
    } else label(ctx, '空', cx, 222, 20, 'rgba(255,255,255,0.5)');
    if (fire) { P.flame(ctx, cx, 322, 16, time); if (plan.send) label(ctx, '大玉', cx, 358, 20, COL.star); label(ctx, '打つ', cx, 388, 22, COL.fire); }
    else if (grow) { label(ctx, '＋', cx, 325, 36, COL.grow); P.labelFit(ctx, 'そだつ', cx, 386, 20, COL.grow, w - 6); }
    else label(ctx, 'おく', cx, 386, 21, COL.pale);
    if (m.showKeys) P.keyCap(ctx, KEY_NAMES[p][l], cx, 500);
  }
  function drawClock(s, L, coop) {
    const sec = Math.floor(s.tick / C.TICK_RATE), storm = stageOf(s, coop) === 4;
    label(ctx, Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), L.clock.x, L.clock.y, 23, storm ? '#ff9c8a' : '#fff');
    if (storm) label(ctx, '夕立！', L.storm.x, L.storm.y, 20, '#ff9c8a');
  }

  // ===== 練習・始まりと再開 =====
  function drawPractice(m, L) {
    const pr = m.practice;
    for (let p = 0; p < pr.people; p++) {
      const T = L.towns[p], b = laneBox(p, pr.lane), x = T.x + T.w / 2, y = T.top + (T.sky - T.top) * 0.16;
      P.box(ctx, T.x + 8, y - 28, T.w - 16, 56, 16, 'rgba(10,12,34,0.88)', COL.gold, 2);
      P.labelFit(ctx, TH.Practice.textOf(pr, p), x, y + 1, 26, '#fff', T.w - 40);
      if (TH.Practice.stepOf(pr, p) > 2) continue;
      const pulse = 1 + Math.sin(time * 5) * 0.06, w = (T.tubeW + 18) * pulse, h = (T.tubeBottom - T.tubeTop + 18) * pulse;
      P.box(ctx, b.cx - w / 2, (T.tubeTop + T.tubeBottom) / 2 - h / 2, w, h, 16, null, '#fff', 6);
      P.arrow(ctx, b.cx, T.tubeTop - 50 + Math.sin(time * 5) * 8, Math.PI / 2, 24, '#ffffff');
    }
  }
  function countdown(n) {
    const L = Lay.get(kind);
    applyView(0, 0); fillView('rgba(5,6,20,0.45)');
    label(ctx, String(n), L.w / 2, L.h / 2, 120, COL.gold);
  }
  // 「開演！」の幕（k: 0→1 で開く）
  function curtain(k) {
    const L = Lay.get(kind), w = (view.right - view.left) / 2, e = w * (1 - Math.pow(1 - k, 3));
    applyView(0, 0);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? '#5a3040' : '#6e3a48';
      ctx.fillRect(view.left + w * i / 6 + (i < 6 ? -e : e), view.top, w / 6 + 1, view.bottom - view.top);
    }
    ctx.globalAlpha = Math.max(0, 1 - k * 1.2); label(ctx, '開演！', L.w / 2, L.h * 0.45, 84, COL.gold); ctx.globalAlpha = 1;
  }
  function drawIcons(list, muted) { applyView(0, 0); for (let i = 0; i < list.length; i++) P.icon(ctx, list[i], list[i].id === 'mute' && muted); }

  TH.Render = {
    SEND_HOLD: SEND_HOLD * C.SEND_TICKS / C.TICK_RATE,   // 秒
    init: init, resize: resize, use: use, upright: upright, toLogical: toLogical, applyView: applyView, fillView: fillView,
    laneBox: laneBox, cloudPos: cloudPos, cloudShape: cloudShape, cloud: cloud, setThemes: setThemes, backdrop: backdrop, react: react,
    drawMatch: drawMatch, drawIcons: drawIcons, countdown: countdown, curtain: curtain, stageOf: stageOf,
    ctx: function () { return ctx; }, view: function () { return view; }, kind: function () { return kind; }, layout: function () { return Lay.get(kind); },
    time: function () { return time; }, addTime: function (dt) { time += dt; },
    resetMatch: function () { crowd[0].up = crowd[1].up = crowd[0].arms = crowd[1].arms = 0; TH.BossView.reset(); }
  };
})(window);
