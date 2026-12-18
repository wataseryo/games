/*
 * bossview.js — 協力の試合で、親玉と仕掛けを見せる絵（位置・体力・印・提灯・虹）。
 * 親玉の体そのものの絵は bosses.js。render.js から呼ばれる。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Sim = TH.Sim, G = TH.GIMMICK, P = TH.Paint, Lay = TH.Layout, Fx = TH.Fx;
  const label = P.label, COL = P.COL, TAU = Math.PI * 2;
  let bossX = 0, gone = 0;               // 親玉の横の位置／倒してからの秒
  const at = { x: 0, y: 0 };

  function layout() { return TH.Render.layout(); }
  function ctxOf() { return TH.Render.ctx(); }
  function reset() { const L = layout(); bossX = L.boss ? L.boss.x : 0; }
  function pos() { at.x = bossX; at.y = layout().boss.y; return at; }
  function laneCx(lane) { return TH.Render.laneBox(0, lane).cx; }

  // 親玉の体と、その仕掛け
  function body(s, m, L) {
    const b = s.boss, ctx = ctxOf(), target = b.gimmick === G.LANE && b.lane >= 0 ? laneCx(b.lane) : L.boss.x;
    bossX += (target - bossX) * Math.min(1, m.dt * 3);
    if (s.result === C.COOP_WIN) { beaten(ctx, s, m, L); return; }
    gone = 0;
    TH.Bosses.draw(ctx, {
      charge: b.strikeLane >= 0 ? 1 - Math.max(0, b.at - s.tick) / Sim.stageOf(s).rule.STRIKE_WARN : 0,
      look: s.stage, x: bossX, y: L.boss.y, k: L.boss.k, hit: Fx.bossHit, angry: s.nextAngry > 0, pale: 1 - s.bossHp / s.bossMax, time: TH.Render.time(), calm: m.calm,
      dir: b.nextLane >= 0 ? Math.sign(b.nextLane - b.lane) * 1.4 : 0, color: b.color, nextColor: b.nextColor, open: b.openUntil > 0,
      umbrella: Sim.stageOf(s).gimmick === G.GENERAL && b.gimmick === G.UMBRELLA
    });
    if (b.nextLane >= 0) P.arrow(ctx, bossX + Math.sign(b.nextLane - b.lane) * 84 * L.boss.k, L.boss.y, b.nextLane > b.lane ? 0 : Math.PI, 18, '#ffd23f');
    if (b.gimmick === G.UMBRELLA) lamps(ctx, s, L, m);
  }
  // 倒した：目を回してくるくる小さくなり、空が晴れて虹と星
  const FLY = 1.3;
  function beaten(ctx, s, m, L) {
    gone += m.dt;
    const k = Math.min(1, gone / FLY), show = Math.max(0, Math.min(1, (gone - 0.5) / 0.8));
    ctx.save(); ctx.globalAlpha = show; rainbow(ctx, L.boss.x, L.boss.y + 130, 200, show);
    ctx.globalAlpha = show;
    for (let i = 0; i < 7; i++) { const tw = 0.7 + 0.3 * Math.sin(TH.Render.time() * 3 + i); P.star(ctx, L.boss.x + (i - 3) * 62, L.boss.y - 6 + Math.abs(i - 3) * 12, (6 + i % 3 * 3) * tw, COL.gold); }
    ctx.restore();
    if (k >= 1) return;
    ctx.save(); ctx.translate(bossX + k * k * 60, L.boss.y - k * 60); ctx.rotate(k * k * 9); ctx.globalAlpha = 1 - k * 0.5;
    TH.Bosses.draw(ctx, { look: s.stage, x: 0, y: 0, k: L.boss.k * (1 - k), hit: 0.6, angry: false, pale: 0.9, time: TH.Render.time(), calm: true, dir: 0, color: 0, nextColor: 0, open: true });
    ctx.restore();
  }
  // のしのし：親玉の真下の列が明るい
  function lane(s) {
    const b = s.boss, ctx = ctxOf();
    if (b.gimmick !== G.LANE || b.lane < 0) return;
    const q = TH.Render.laneBox(0, b.lane), g = ctx.createLinearGradient(0, q.top, 0, q.sky);
    g.addColorStop(0, 'rgba(255,224,120,0.5)'); g.addColorStop(1, 'rgba(255,224,120,0.06)');
    ctx.fillStyle = g; ctx.fillRect(q.x, q.top, q.w, q.sky - q.top);
  }
  // からかさ：P1・P2の提灯。ともると輪が縮み、なくなると消える
  function nameOf(p, m) { return m.local.length === 2 ? 'P' + (p + 1) : m.local[0] === p ? 'あなた' : m.cpuName; }
  function lamps(ctx, s, L, m) {
    const b = s.boss, R = Sim.stageOf(s).rule;
    for (let p = 0; p < 2; p++) {
      const x = bossX + (p ? 1 : -1) * 116 * L.boss.k, y = L.boss.y + 4, left = p ? b.lamp1 : b.lamp0, lit = left > 0 || b.openUntil > 0;
      ctx.fillStyle = lit ? '#ffb45c' : '#4a4860'; ctx.beginPath(); ctx.ellipse(x, y, 18, 22, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a2238'; ctx.fillRect(x - 9, y - 26, 18, 6); ctx.fillRect(x - 9, y + 20, 18, 6);
      P.labelFit(ctx, nameOf(p, m), x, y, 18, '#fff', 40);
      if (left > 0) { ctx.strokeStyle = COL.gold; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, left - s.tick) / R.LAMP); ctx.stroke(); }
    }
  }
  const BOLT = [0.2, -1, -0.6, 0.15, -0.05, 0.15, -0.25, 1, 0.6, -0.2, 0.05, -0.2];
  function bolt(ctx, x, y, r) {
    ctx.beginPath(); for (let i = 0; i < BOLT.length; i += 2) ctx.lineTo(x + BOLT[i] * r, y + BOLT[i + 1] * r); ctx.closePath();
    ctx.fillStyle = '#ffe04d'; ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
  }
  // 親玉から、ねらわれた筒へのびていく細い稲妻（k が 1 で届く）
  function aimLine(ctx, x, y, k) {
    const x0 = bossX, y0 = layout().boss.y + 26, n = 9;
    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = '#ffe04d'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x0, y0);
    for (let i = 1; i <= n * k; i++) ctx.lineTo(x0 + (x - x0) * i / n + (i % 2 ? 9 : -9), y0 + (y - y0) * i / n);
    ctx.stroke(); ctx.restore();
  }
  // ごろごろ：ねらわれた筒に、稲妻の印と縮む輪
  function strike(s, m) {
    const b = s.boss, ctx = ctxOf();
    if (b.strikeLane < 0) return;
    const q = TH.Render.laneBox(0, b.strikeLane), T = layout().towns[0], R = Sim.stageOf(s).rule, k = Math.max(0, (b.at - s.tick - m.alpha) / R.STRIKE_WARN), y = (q.tubeTop + q.tubeBottom) / 2;
    const safe = s.towns[0].tubes[b.strikeLane].level < 2;
    if (!safe) aimLine(ctx, q.cx, q.tubeTop - 70, 1 - k);
    ctx.strokeStyle = safe ? COL.grow : '#ffe04d'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(q.cx, y, 38 + 60 * k, 0, TAU); ctx.stroke();
    P.box(ctx, q.cx - T.tubeW / 2 - 6, q.tubeTop - 5, T.tubeW + 12, q.tubeBottom - q.tubeTop + 10, 12, null, safe ? COL.grow : '#ffe04d', 4);
    if (!safe) bolt(ctx, q.cx, q.tubeTop - 40, 20);
    label(ctx, safe ? 'セーフ！' : '雷がくる！', q.cx, q.tubeTop - (safe ? 40 : 76), 22, safe ? COL.grow : '#ffe04d');
  }
  // 体力の帯と、今なにをすればよいかのひとこと
  function hud(s, m, L) {
    const ctx = ctxOf(), B = L.boss.bar, x = B[0], y = B[1], w = B[2], h = B[3], k = s.bossHp / s.bossMax, st = Sim.stageOf(s);
    P.box(ctx, x, y, w, h, h / 2, 'rgba(0,0,0,0.78)');
    if (k > 0) P.box(ctx, x + 3, y + 3, Math.max(h - 6, (w - 6) * k), h - 6, (h - 6) / 2, s.nextAngry > 0 ? '#b8403c' : '#8550b8');
    if (st.gimmick === G.GENERAL) { ctx.fillStyle = '#fff'; ctx.fillRect(x + w / 3 - 1, y, 3, h); ctx.fillRect(x + w * 2 / 3 - 1, y, 3, h); }
    P.labelFit(ctx, st.name + '　のこり ' + s.bossHp, x + w / 2, y + h / 2, 20, '#fff', w - 16);
    if (!s.result) tip(ctx, s, L, st.rule.MUL, m);
  }
  function tip(ctx, s, L, mul, m) {
    const b = s.boss, T = L.towns[0], y = T.top + 24, cx = T.x + T.w / 2;
    if (b.gimmick === G.LANE && b.lane >= 0) label(ctx, '×' + mul, laneCx(b.lane), y, 28, COL.star);
    else if (b.gimmick === G.COLOR && b.color) { label(ctx, 'この色で ×' + mul, cx - 16, y, 24, COL.gold); P.ball(ctx, b.color, cx + 86, y, 13); }
    else if (b.gimmick === G.UMBRELLA) {
      const one = b.lamp0 ? nameOf(1, m) + 'も 大玉を！' : b.lamp1 ? nameOf(0, m) + 'も 大玉を！' : '2人で「せーの」で 大玉！';
      label(ctx, b.openUntil ? 'いまだ！ あと' + Math.ceil((b.openUntil - s.tick) / C.TICK_RATE) + '秒' : one, cx, y, 24, b.openUntil ? COL.grow : COL.gold);
    }
  }
  function rainbow(ctx, x, y, r, alpha) {
    const cols = ['#c86a6a', '#c8a06a', '#c2c07a', '#7ab48a', '#6a90c0', '#8a78b8'];
    ctx.save(); ctx.globalAlpha = 0.6 * (alpha === undefined ? 1 : alpha); ctx.lineWidth = r * 0.038;
    for (let i = 0; i < cols.length; i++) { ctx.strokeStyle = cols[i]; ctx.beginPath(); ctx.arc(x, y, r * (1 - i * 0.036), Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    ctx.restore();
  }
  TH.BossView = { reset: reset, pos: pos, body: body, lane: lane, strike: strike, hud: hud, bolt: bolt, rainbow: rainbow };
})(window);
