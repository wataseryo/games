/*
 * ベランダ吊り上げ（design.md 4.5）。この現場だけ横から見た図になる。
 * - 前田（P1）＝ベランダの巻き上げ係：上下でロープを巻く／ゆるめる。持ち上げボタン＝「引き込む」
 * - 後藤（P2）＝地上の誘導係：左右に歩く。荷物の下の端（Bの取っ手）からの誘導ロープで横に引く
 * - 荷物：試作の剛体に重力を足す。Aの取っ手が滑車からの巻き上げロープ（伸びたときだけ引く硬いバネ）でつり下がる
 * 剛体・当たり円・壁の押し戻し・キズの判定は physics.js の関数を使い回す（FM.Physics.internal）。
 *
 * 現場データ level.hoist:
 *   { pulley:{x,y}, groundY, pullY（引き込む高さ＝ベランダの手すりの上）, pullX:[左,右]（引き込める荷物の中心の範囲）,
 *     p1:{x,y}（巻き上げ係の立つ所・描画用）, p2Range:[左,右], p2Start, ropeMax,
 *     down:true（吊り下ろし。goal.x の地面にそっと下ろす）, wind:true（横風）,
 *     guidePath:[[荷物の下端の高さ, 荷物の中心のx], ...]（自動運転・ムラタくんが目ざす横位置） }
 * 壁 level.walls に kind:'ground'（地面）/'window'（窓）/'pole'（物干し竿）を入れる。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics, DT = P.PHYSICS_DT;
  var I = Ph.internal;

  var GUIDE_KP = 0.5, GUIDE_KD = 0.45, GUIDE_KI = 0.9, GUIDE_I_MAX = 160;   // 誘導係の PD 制御（自動運転・ムラタくん）
  var WINCH_AUTO = 0.5;                 // 自動運転が巻く強さ（人間に近い、ゆっくりめ。制限時間はこの速さから決まる）
  var WINCH_HOLD_ERR = 26;              // 横位置がこれ以上ずれていたら巻くのを待つ（自動運転）

  var hA = { x: 0, y: 0 }, hB = { x: 0, y: 0 }, tmp = { x: 0, y: 0 };

  function setup(w) {
    var h = w.level.hoist;
    // 窓・物干し竿はワールドごとの写しにする（割れた・当たったを覚えるため）
    w.staticWalls = w.staticWalls.map(function (r) {
      if (r.kind === 'window' || r.kind === 'pole') return { x: r.x, y: r.y, w: r.w, h: r.h, kind: r.kind, broken: false, hitDone: false };
      return r;
    });
    Ph.rebuildWalls(w);
    var it = w.item;
    Ph.handleWorld(it, 0, hA);
    w.hoist = {
      def: h, ropeLen: Math.hypot(h.pulley.x - hA.x, h.pulley.y - hA.y), ropeSpeed: 0, tension: 0, guideTension: 0,
      airborne: !!h.down, groundCd: 0, liftPrev: false, wind: 0, pulled: false
    };
    var p1 = w.players[0], p2 = w.players[1];
    p1.x = h.p1.x; p1.y = h.p1.y; p1.vx = p1.vy = 0; p1.face = Math.PI;
    p2.x = h.p2Start; p2.y = h.groundY - P.PLAYER_RADIUS; p2.vx = p2.vy = 0; p2.face = 0;
    w.liftEnabled = false;   // 持ち上げボタンは「引き込む」になる
  }

  function step(w, inputs, events) {
    if (w.state === 'intro') {
      w.intro -= DT;
      if (w.intro <= 0) { w.state = 'play'; events.push({ type: 'start' }); }
      settle(w, events);
      return;
    }
    var playing = w.state === 'play';
    w.time += DT;
    if (playing && !w.timerStopped) {
      w.timeLeft -= DT;
      if (w.timeLeft <= 0) { w.timeLeft = 0; w.state = 'fail'; events.push({ type: 'fail' }); }
    }
    var in0 = playing ? inputs[0] : I.NO_INPUT, in1 = playing ? inputs[1] : I.NO_INPUT;
    updateWinch(w, in0);
    updateGuideWalker(w, in1);
    applyHoistForces(w);
    I.integrateItem(w);
    clampGuideWalker(w);
    I.collideItem(w, events);
    if (w.wallsDirty) Ph.rebuildWalls(w);
    checkAirborne(w);
    I.updateSlosh(w, events);
    I.updateProps(w, events);
    I.updateDebris(w);
    if (playing) updateHoistGoal(w, in0, events);
  }

  // 始まる前：荷物を地面（または吊ったまま）に落ち着かせる
  function settle(w, events) {
    applyHoistForces(w);
    I.integrateItem(w);
    I.collideItem(w, events);
  }

  // --- 巻き上げ（P1 の上下）：最高 WINCH_SPEED、加速あり ---
  function updateWinch(w, in0) {
    var hs = w.hoist, h = hs.def;
    var target = clamp(in0.y || 0, -1, 1) * P.WINCH_SPEED;   // 上＝巻く（短く）、下＝ゆるめる
    var d = target - hs.ropeSpeed, acc = P.WINCH_ACCEL * DT;
    hs.ropeSpeed += clamp(d, -acc, acc);
    hs.ropeLen += hs.ropeSpeed * DT;
    var max = h.ropeMax || 600;
    if (hs.ropeLen < P.ROPE_MIN) { hs.ropeLen = P.ROPE_MIN; hs.ropeSpeed = 0; }
    if (hs.ropeLen > max) { hs.ropeLen = max; hs.ropeSpeed = 0; }
    w.players[0].ix = 0; w.players[0].iy = in0.y || 0;
  }

  // --- 誘導係（P2 の左右） ---
  function updateGuideWalker(w, in1) {
    var p = w.players[1];
    var ix = clamp(in1.x || 0, -1, 1);
    var target = ix * P.PLAYER_SPEED;
    var acc = (Math.abs(ix) > 0.01 ? P.PLAYER_ACCEL : P.PLAYER_DECEL) * DT;
    p.vx += clamp(target - p.vx, -acc, acc);
    p.vy = 0;
    p.ix = ix; p.iy = 0;
    if (Math.abs(ix) > 0.2) p.face = ix > 0 ? 0 : Math.PI;
  }
  function clampGuideWalker(w) {
    var p = w.players[1], r = w.hoist.def.p2Range;
    if (p.x < r[0]) { p.x = r[0]; p.vx = 0; }
    if (p.x > r[1]) { p.x = r[1]; p.vx = 0; }
    p.y = w.hoist.def.groundY - P.PLAYER_RADIUS;
    var p1 = w.players[0]; p1.vx = 0; p1.vy = 0; p1.x = w.hoist.def.p1.x; p1.y = w.hoist.def.p1.y;
  }

  // --- 力：重力・横風・空気の抵抗・巻き上げロープ・誘導ロープ ---
  function applyHoistForces(w) {
    var it = w.item, hs = w.hoist, h = hs.def;
    it.vy += P.HOIST_GRAVITY * DT;
    if (h.wind) {
      hs.wind = Math.sin(Math.PI * 2 * w.time / P.HOIST_WIND_PERIOD);
      it.vx += P.HOIST_WIND_FORCE * hs.wind / it.m * DT;
    }
    var kl = Math.exp(-P.HOIST_AIR_DAMP * DT), ka = Math.exp(-P.HOIST_AIR_ANG_DAMP * DT);
    it.vx *= kl; it.vy *= kl; it.w *= ka;
    // 巻き上げロープ（Aの取っ手 → 滑車）。伸びたときだけ引く
    Ph.handleWorld(it, 0, hA);
    var dx = h.pulley.x - hA.x, dy = h.pulley.y - hA.y, d = Math.sqrt(dx * dx + dy * dy);
    hs.tension = 0;
    if (d > hs.ropeLen && d > 1e-6) {
      var ux = dx / d, uy = dy / d;
      var rx = hA.x - it.x, ry = hA.y - it.y;
      var vax = it.vx - it.w * ry, vay = it.vy + it.w * rx;
      var f = P.ROPE_STIFFNESS * (d - hs.ropeLen) - P.ROPE_DAMPING * (vax * ux + vay * uy);
      if (f > 0) { applyAt(it, rx, ry, f * ux, f * uy); hs.tension = f; }
    }
    // 誘導ロープ（Bの取っ手 → 地上の後藤）。横にたるみ以上ずれたら引く
    Ph.handleWorld(it, 1, hB);
    var p2 = w.players[1];
    var off = hB.x - p2.x;
    hs.guideTension = 0;
    if (Math.abs(off) > P.GUIDE_SLACK) {
      var rbx = hB.x - it.x, rby = hB.y - it.y;
      var vbx = it.vx - it.w * rby;
      var fx = -P.GUIDE_STIFFNESS * (Math.abs(off) - P.GUIDE_SLACK) * (off > 0 ? 1 : -1) - P.GUIDE_DAMPING * (vbx - p2.vx);
      fx = clamp(fx, -P.GUIDE_MAX_FORCE, P.GUIDE_MAX_FORCE);
      applyAt(it, rbx, rby, fx, 0);
      hs.guideTension = Math.abs(fx);
    }
  }
  function applyAt(it, rx, ry, fx, fy) {
    it.vx += fx / it.m * DT;
    it.vy += fy / it.m * DT;
    it.w += (rx * fy - ry * fx) / it.I * DT;
  }

  // 荷物のいちばん下の高さ
  function lowestY(it) {
    var c = it.shape.circles, low = -1e9;
    for (var i = 0; i < c.length; i++) {
      Ph.toWorld(it, c[i].x, c[i].y, tmp);
      if (tmp.y + c[i].r > low) low = tmp.y + c[i].r;
    }
    return low;
  }
  function checkAirborne(w) {
    var hs = w.hoist;
    if (hs.groundCd > 0) hs.groundCd -= DT;
    if (!hs.airborne && lowestY(w.item) < hs.def.groundY - P.HOIST_LIFTOFF) hs.airborne = true;
  }

  // --- 当たり（physics.js の resolveCircleAgainst から呼ばれる） ---
  function hitGround(w, it, ci, speed, x, y, events) {
    var hs = w.hoist;
    if (!hs || !hs.airborne || speed < P.HIT_SPEED_SMALL || hs.groundCd > 0) return;
    hs.groundCd = 0.6;
    hs.airborne = false;
    I.dropItem(w, 0, events);   // ゆるめすぎ＝巻き上げ係
  }
  function hitWindow(w, rect, speed, x, y, events) {
    if (rect.broken || speed < P.WINDOW_BREAK_SPEED) return;
    rect.broken = true;
    w.stats.windows++;
    I.charge(w, 'window', P.COST.window, I.nearestHandleOwner(w, x, y), x, y, events);
    events.push({ type: 'windowBreak', x: x, y: y, rect: rect });
  }
  function hitPole(w, rect, x, y, events) {
    if (rect.hitDone) return;
    rect.hitDone = true;
    I.charge(w, 'pole', P.COST.pole, I.nearestHandleOwner(w, x, y), x, y, events);
    events.push({ type: 'poleHit', x: x, y: y, rect: rect });
  }

  // --- 設置：引き込む（吊り上げ）／そっと下ろす（吊り下ろし） ---
  function pullable(w) {
    var it = w.item, h = w.hoist.def;
    var low = lowestY(it);
    var sp = Math.sqrt(it.vx * it.vx + it.vy * it.vy);
    return Math.abs(low - h.pullY) <= P.HOIST_PULL_TOL && it.x >= h.pullX[0] && it.x <= h.pullX[1] && sp <= P.HOIST_PULL_MAX_SPEED;
  }
  function landed(w) {
    var it = w.item, h = w.hoist.def, g = w.goal;
    var low = lowestY(it);
    var sp = Math.sqrt(it.vx * it.vx + it.vy * it.vy);
    return low >= h.groundY - 4 && Math.abs(it.x - g.x) <= P.GOAL_POS_TOL * 2 && sp <= P.HOIST_DOWN_SPEED;
  }
  function updateHoistGoal(w, in0, events) {
    var hs = w.hoist, it = w.item;
    if (hs.def.down) {
      w.goalOk = landed(w);
      if (!w.goalOk) { w.goalHold = 0; return; }
      w.goalHold += DT;
      if (w.goalHold >= P.GOAL_HOLD_TIME) { w.state = 'clear'; events.push({ type: 'clear', x: it.x, y: it.y }); }
      return;
    }
    w.goalOk = pullable(w);
    var press = !!in0.lift && !hs.liftPrev;
    hs.liftPrev = !!in0.lift;
    if (press && w.goalOk) {
      hs.pulled = true;
      w.state = 'clear';
      events.push({ type: 'pullIn', x: it.x, y: it.y });
      events.push({ type: 'clear', x: it.x, y: it.y });
    } else if (press) {
      events.push({ type: 'pullMiss', x: it.x, y: it.y });
    }
  }

  // ---------------------------------------------------------------
  // 自動運転・ムラタくん
  // ---------------------------------------------------------------
  // 荷物の下端の高さに応じた、目ざす横位置（guidePath を直線でつなぐ）
  function desiredX(h, low) {
    var g = h.guidePath;
    if (!g || !g.length) return h.pulley.x;
    if (low >= g[0][0]) return g[0][1];
    for (var i = 0; i < g.length - 1; i++) {
      var a = g[i], b = g[i + 1];
      if (low <= a[0] && low >= b[0]) return a[1] + (b[1] - a[1]) * (a[0] - low) / ((a[0] - b[0]) || 1);
    }
    return g[g.length - 1][1];
  }
  // 誘導係：揺れを止める向きへ歩く PD 制御
  function guideControl(w, idx, dt, out) {
    var h = w.hoist.def, it = w.item, p = w.players[idx];
    var low = lowestY(it);
    var look = h.down ? 30 : -30;     // 少し先の高さの目標を見る
    var want = desiredX(h, low + look);
    // ロープが滑車の真下へ戻ろうとする分は、ずれをためて打ち消す
    var hs = w.hoist;
    hs.guideSum = clamp((hs.guideSum || 0) + GUIDE_KI * (want - it.x) * dt, -GUIDE_I_MAX, GUIDE_I_MAX);
    var target = want + hs.guideSum + GUIDE_KP * (want - it.x) - GUIDE_KD * it.vx;
    var r = h.p2Range;
    target = clamp(target, r[0], r[1]);
    out.x = clamp((target - p.x) / 30, -1, 1);
    out.y = 0; out.lift = false;
    return out;
  }
  // 巻き上げ係：目標の高さへ。横位置がずれている・揺れているときは待つ。届いたら引き込む
  function winchControl(w, out) {
    var h = w.hoist.def, it = w.item;
    var low = lowestY(it);
    out.x = 0; out.lift = false;
    var swing = Math.abs(it.vx) > 45 || Math.abs(it.w) > 0.7;
    if (h.down) {
      var dyd = (h.groundY - 2) - low;
      var xErr = Math.abs(it.x - desiredX(h, low + 30));
      var sp = dyd > 60 ? WINCH_AUTO : 0.25;
      out.y = (xErr > WINCH_HOLD_ERR || swing) ? 0 : sp;
      if (dyd < 3) out.y = 0.25;
      return out;
    }
    var dy = low - h.pullY;   // 正＝まだ下
    var ahead = desiredX(h, low - 40);
    var hold = Math.abs(it.x - ahead) > WINCH_HOLD_ERR || swing;
    var speed = clamp(dy / 50, -WINCH_AUTO, WINCH_AUTO);
    if (dy < 30) speed *= 0.6;
    out.y = hold && dy > 20 ? 0 : -speed;
    if (pullable(w) && Math.abs(it.vx) < 30) out.lift = !w.hoist.liftPrev;
    return out;
  }
  function autopilot(ap, w, dt, outs) {
    if (ap.control[0]) winchControl(w, outs[0]);
    if (ap.control[1]) guideControl(w, 1, dt, outs[1]);
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  FM.Hoist = {
    setup: setup, step: step, hitGround: hitGround, hitWindow: hitWindow, hitPole: hitPole,
    autopilot: autopilot, guideControl: guideControl, winchControl: winchControl,
    lowestY: lowestY, pullable: pullable, desiredX: desiredX
  };
})();
