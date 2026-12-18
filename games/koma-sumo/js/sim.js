/*
 * sim.js — ルールの心臓部（design.md 3章・13.2・13.3）
 *
 * 固定ステップ（60 tick/秒）の決定的なシミュレーション。
 *   createMatch(config) → state
 *   step(state, inputs, events) … 1 tick 進める（state を書き換え、起きたことを events に積む）
 *   cloneState / hashState / serializeState / deserializeState
 *
 * 守ること（12.5）:
 *   - Math.random・Date・performance.now・DOM・グローバルな可変値を読まない
 *   - 使う演算は + − × ÷ と Math.sqrt / floor / round / min / max / abs だけ
 *     （Math.sin・cos・atan2・exp・pow・hypot と ** は使わない。方向は trig.js の表を引く）
 *   - 処理の順番は配列の添字の順で固定
 *   - state は数値と数値の配列だけ（真偽は 0/1）
 *
 * 入力バイト（プレイヤー1人・1 tick）: bit0 = 押した、bit1〜4 = aimLag（0〜15）
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C;
  var COS = KS.Trig.COS_TABLE, SIN = KS.Trig.SIN_TABLE;
  var PHASE = C.PHASE, KIM = C.KIMARITE;

  var NEVER = -1000000;           // 「まだ起きていない」tick
  var HIST = C.ARROW_HISTORY;     // 16
  var INPUT_PRESS = 1;
  var AIM_LAG_MASK = 15;

  // ---- 状態のフィールド一覧（clone・hash・検証で同じ順に使う）----
  var STATE_FIELDS = [
    'tick', 'phase', 'phaseTick', 'roundTick', 'hitstop', 'slow', 'edgeSlowCooldown', 'ringRadius',
    'roundNo', 'roundsToWin', 'aimAssist', 'comeback', 'lastRoundLoser', 'finalRound', 'matchWinner',
    'clashCount', 'lastClashTick', 'lastClashAtk', 'lastClashWinner', 'lastClashLoser',
    'roundWinner', 'roundKimarite', 'decideTick', 'playTick'
  ];
  var KOMA_FIELDS = [
    'x', 'y', 'vx', 'vy', 'radius', 'mass', 'dashSpeed', 'dashCooldown', 'typeIndex',
    'arrowPhase', 'histHead', 'cooldown', 'pendingPress', 'pendingAimLag',
    'wobble', 'lastHitTick', 'lastContactTick', 'lastContactEdge', 'lastDashTick', 'lastSaveTick',
    'comebackReady', 'alive', 'outTick', 'outSpeed', 'outVr', 'brake',
    'lastContactPlay', 'lastDashPlay', 'outPlay',
    'knockActive', 'knockFromX', 'knockFromY', 'knockBy',
    'dashes', 'hits', 'maxKnock', 'selfOuts'
  ];

  // =====================================================================
  // 試合の作成
  // =====================================================================

  /*
   * config: {
   *   types: [タイプの添字…]（人数分）, skins: [スキンの添字…]（描画用。シミュレーションは読まない）,
   *   roundsToWin, aimAssist(bool), comeback(bool), typeDiff(bool)
   * }
   */
  function createMatch(config) {
    var n = config.types.length;
    var s = {
      tick: 0, phase: PHASE.READY, phaseTick: 0, roundTick: 0, hitstop: 0, slow: 0, edgeSlowCooldown: 0,
      ringRadius: C.RING_RADIUS, roundNo: 0, roundsToWin: config.roundsToWin | 0,
      aimAssist: config.aimAssist ? 1 : 0, comeback: config.comeback ? 1 : 0,
      lastRoundLoser: -1, finalRound: 0, matchWinner: -1,
      clashCount: 0, lastClashTick: NEVER, lastClashAtk: 0, lastClashWinner: -1, lastClashLoser: -1,
      roundWinner: -1, roundKimarite: 0, decideTick: NEVER, playTick: 0,
      scores: [], koma: [], roundLog: []
    };
    for (var i = 0; i < n; i++) {
      var type = C.TYPES[config.typeDiff === false ? C.TYPE_NORMAL : config.types[i]];
      s.scores.push(0);
      s.koma.push(createKoma(type, config.typeDiff === false ? C.TYPE_NORMAL : config.types[i]));
    }
    startRound(s);
    s.phaseTick = 0;
    return s;
  }

  function createKoma(type, typeIndex) {
    var k = {};
    for (var f = 0; f < KOMA_FIELDS.length; f++) k[KOMA_FIELDS[f]] = 0;
    k.radius = type.radius; k.mass = type.mass; k.dashSpeed = type.dashSpeed; k.dashCooldown = type.cooldown;
    k.typeIndex = typeIndex;
    k.arrowHist = [];
    for (var h = 0; h < HIST; h++) k.arrowHist.push(0);
    return k;
  }

  // ラウンドの初期化（3.11）
  function startRound(s) {
    var n = s.koma.length;
    s.roundNo++;
    s.phase = PHASE.READY; s.phaseTick = -1; s.roundTick = 0;
    s.hitstop = 0; s.slow = 0; s.edgeSlowCooldown = 0; s.ringRadius = C.RING_RADIUS;
    s.clashCount = 0; s.lastClashTick = NEVER; s.lastClashAtk = 0; s.lastClashWinner = -1; s.lastClashLoser = -1;
    s.roundWinner = -1; s.roundKimarite = 0; s.decideTick = NEVER;
    s.playTick = 0;
    var allFinal = s.roundsToWin >= 2 ? 1 : 0;
    for (var i = 0; i < n; i++) if (s.scores[i] !== s.roundsToWin - 1) allFinal = 0;
    s.finalRound = allFinal;
    for (i = 0; i < n; i++) {
      var k = s.koma[i];
      var deg = (90 + Math.floor(i * 360 / n)) % 360;   // P1 は下（+y）、P2 は上
      k.x = COS[deg] * C.START_OFFSET; k.y = SIN[deg] * C.START_OFFSET;
      k.vx = 0; k.vy = 0;
      k.arrowPhase = Math.floor(i * C.ARROW_PHASE_FULL / n) % C.ARROW_PHASE_FULL; // P1 右向き、P2 左向き
      for (var h = 0; h < HIST; h++) k.arrowHist[h] = k.arrowPhase;
      k.histHead = 0;
      k.cooldown = 0; k.pendingPress = 0; k.pendingAimLag = 0;
      k.wobble = 0; k.lastHitTick = NEVER; k.lastContactTick = NEVER; k.lastContactEdge = 0;
      k.lastDashTick = NEVER; k.lastSaveTick = NEVER;
      k.lastContactPlay = NEVER; k.lastDashPlay = NEVER; k.outPlay = NEVER;
      k.comebackReady = (s.comeback && s.lastRoundLoser === i) ? 1 : 0;
      k.alive = 1; k.outTick = NEVER; k.outSpeed = 0; k.outVr = 0; k.brake = 0;
      k.knockActive = 0; k.knockFromX = 0; k.knockFromY = 0; k.knockBy = -1;
    }
  }

  // =====================================================================
  // 1 tick（13.3 の順番）
  // =====================================================================

  function step(s, inputs, ev) {
    var t = s.tick;
    if (s.hitstop > 0) { stepHitstop(s, inputs); s.tick++; return; }

    var phaseBefore = s.phase, roundBefore = s.roundNo;
    advancePhase(s, ev);
    if (s.phase === PHASE.MATCH_OVER) { s.tick++; return; }

    var slowNow = s.slow > 0 || (s.phase === PHASE.DECIDED && s.phaseTick < C.DECIDE_SLOW_TICKS);
    advanceArrows(s, slowNow);
    if (s.phase === PHASE.ACTIVE) handlePresses(s, inputs, ev, t);
    else clearPending(s);
    integrate(s, slowNow, ev, t);
    collideAll(s, ev, t);
    checkOut(s, ev, t);
    if (s.phase === PHASE.ACTIVE) checkEdgeSlow(s, ev, t);
    updateTimers(s, ev, t);
    if (s.phase === PHASE.ACTIVE) decideRound(s, ev, t);

    if (s.phase === phaseBefore && s.roundNo === roundBefore) s.phaseTick++;
    else if (s.phaseTick < 0) s.phaseTick = 0;
    if (!slowNow) s.playTick++;   // 決まり手の時間窓用（ヒットストップとスローを数えない時計）
    s.tick++;
  }

  // ヒットストップ中: すべて止める。押下は1回分だけためる（3.9）
  function stepHitstop(s, inputs) {
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      var b = inputs ? (inputs[i] | 0) : 0;
      if (k.pendingPress) {
        // ためた押下の「何 tick 前の矢印か」を1つ進める（矢印は止まっているので向きは同じ）
        if (k.pendingAimLag < HIST - 1) k.pendingAimLag++;
      } else if ((b & INPUT_PRESS) && s.phase === PHASE.ACTIVE) {
        k.pendingPress = 1;
        k.pendingAimLag = (b >> 1) & AIM_LAG_MASK;
      }
      pushArrowHistory(k);
    }
    s.hitstop--;
  }

  function advancePhase(s, ev) {
    if (s.phase === PHASE.READY && s.phaseTick >= C.READY_TICKS) {
      s.phase = PHASE.ACTIVE; s.phaseTick = -1;
      ev.push({ type: 'go', tick: s.tick });
    } else if (s.phase === PHASE.DECIDED && s.phaseTick >= C.DECIDE_TICKS) {
      if (s.matchWinner >= 0) {
        s.phase = PHASE.MATCH_OVER; s.phaseTick = 0;
        ev.push({ type: 'matchOver', tick: s.tick, winner: s.matchWinner });
      } else {
        startRound(s);
        ev.push({ type: 'roundStart', tick: s.tick, roundNo: s.roundNo, finalRound: s.finalRound });
      }
    }
  }

  function pushArrowHistory(k) {
    k.histHead = (k.histHead + 1) % HIST;
    k.arrowHist[k.histHead] = k.arrowPhase;
  }

  function advanceArrows(s, slowNow) {
    var speed = slowNow ? C.ARROW_SPEED_SLOW : (s.finalRound ? C.ARROW_SPEED_FINAL : C.ARROW_SPEED);
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      var pct = C.TYPES[k.typeIndex].arrowPct;
      k.arrowPhase = (k.arrowPhase + (pct ? Math.floor(speed * pct / 100) : speed)) % C.ARROW_PHASE_FULL;
      pushArrowHistory(k);
    }
  }

  function clearPending(s) {
    for (var i = 0; i < s.koma.length; i++) s.koma[i].pendingPress = 0;
  }

  // ---- 押下と突進（3.5）----
  function handlePresses(s, inputs, ev, t) {
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      var b = inputs ? (inputs[i] | 0) : 0;
      var pressed = 0, lag = 0;
      if (k.pendingPress) { pressed = 1; lag = k.pendingAimLag; k.pendingPress = 0; }
      else if (b & INPUT_PRESS) { pressed = 1; lag = (b >> 1) & AIM_LAG_MASK; }
      if (!pressed || !k.alive) continue;
      if (k.cooldown > 0) { ev.push({ type: 'denied', tick: t, p: i }); continue; }
      dash(s, i, lag, ev, t);
    }
  }

  function dash(s, i, lag, ev, t) {
    var k = s.koma[i];
    var phase = k.arrowHist[(k.histHead - lag + HIST) % HIST];
    var d = Math.floor(phase / 10);
    var dx = COS[d], dy = SIN[d];
    if (s.aimAssist) {
      var target = nearestOpponent(s, i);
      if (target >= 0) {
        var o = s.koma[target];
        var ox = o.x - k.x, oy = o.y - k.y, od = Math.sqrt(ox * ox + oy * oy);
        if (od > 0) {
          ox = ox / od; oy = oy / od;
          if (dx * ox + dy * oy >= C.AIM_ASSIST_COS) {
            var bx = dx + (ox - dx) * C.AIM_ASSIST_BLEND, by = dy + (oy - dy) * C.AIM_ASSIST_BLEND;
            var bl = Math.sqrt(bx * bx + by * by);
            if (bl > 0) { dx = bx / bl; dy = by / bl; }
          }
        }
      }
    }
    var mult = 1, edge = inEdgeZone(s, k) ? 1 : 0, comeback = k.comebackReady;
    if (edge) mult = mult * C.EDGE_DASH_BONUS;
    if (comeback) { mult = mult * C.COMEBACK_DASH_BONUS; k.comebackReady = 0; }
    var sp = k.dashSpeed * mult;
    k.vx = dx * sp + k.vx * C.DASH_KEEP;
    k.vy = dy * sp + k.vy * C.DASH_KEEP;
    k.cooldown = k.dashCooldown;
    k.lastDashTick = t; k.lastDashPlay = s.playTick;
    k.dashes++;
    ev.push({ type: 'dash', tick: t, p: i, dx: dx, dy: dy, edge: edge, comeback: comeback });
  }

  function nearestOpponent(s, i) {
    var k = s.koma[i], best = -1, bestD = 0;
    for (var j = 0; j < s.koma.length; j++) {
      if (j === i || !s.koma[j].alive) continue;
      var ex = s.koma[j].x - k.x, ey = s.koma[j].y - k.y, dd = ex * ex + ey * ey;
      if (best < 0 || dd < bestD) { best = j; bestD = dd; }
    }
    return best;
  }

  function radiusSq(k) { return k.x * k.x + k.y * k.y; }
  function inEdgeZone(s, k) {
    var inner = s.ringRadius - C.EDGE_ZONE;
    return inner <= 0 || radiusSq(k) > inner * inner;
  }
  function inRimZone(s, k) {
    var inner = s.ringRadius - C.RIM_WIDTH;
    return radiusSq(k) > inner * inner;
  }

  // ---- 摩擦・俵のブレーキ・位置の更新（3.6）----
  function integrate(s, slowNow, ev, t) {
    var fm = slowNow ? C.FRICTION_MUL_SLOW : C.FRICTION_MUL;
    var fl = slowNow ? C.FRICTION_LIN_SLOW : C.FRICTION_LIN_PER_TICK;
    var rb = slowNow ? C.RIM_BRAKE_SLOW : C.RIM_BRAKE_PER_TICK;
    var dt = slowNow ? C.DT_SLOW : C.DT;
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      var ty = C.TYPES[k.typeIndex];
      applyFriction(k, ty.fm ? (slowNow ? ty.fmSlow : ty.fm) : fm, fl);
      k.brake = 0;
      if (k.alive) applyRimBrake(s, k, i, rb, ev, t);
      clampSpeed(k);
      k.x = k.x + k.vx * dt;
      k.y = k.y + k.vy * dt;
      trackKnock(s, k);
    }
  }

  function applyFriction(k, fm, fl) {
    k.vx = k.vx * fm; k.vy = k.vy * fm;
    var sp = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
    if (sp <= 0) return;
    var ns = sp - fl;
    if (ns <= 0) { k.vx = 0; k.vy = 0; return; }
    k.vx = k.vx * (ns / sp); k.vy = k.vy * (ns / sp);
  }

  function applyRimBrake(s, k, i, rb, ev, t) {
    if (!inRimZone(s, k)) return;
    var r = Math.sqrt(radiusSq(k));
    if (r <= 0) return;
    var ux = k.x / r, uy = k.y / r;
    var vr = k.vx * ux + k.vy * uy;
    if (vr <= 0) return;
    var nvr = vr - rb;
    if (nvr < 0) nvr = 0;
    k.vx = k.vx + (nvr - vr) * ux; k.vy = k.vy + (nvr - vr) * uy;
    k.brake = 1;
    if (nvr === 0 && r > s.ringRadius - C.SAVE_MARGIN && t - k.lastSaveTick >= C.SAVE_EVENT_GAP && s.phase === PHASE.ACTIVE) {
      k.lastSaveTick = t;
      ev.push({ type: 'save', tick: t, p: i, x: k.x, y: k.y });
    }
  }

  function clampSpeed(k) {
    var sq = k.vx * k.vx + k.vy * k.vy;
    if (sq <= C.MAX_SPEED * C.MAX_SPEED) return;
    var sp = Math.sqrt(sq);
    k.vx = k.vx * (C.MAX_SPEED / sp); k.vy = k.vy * (C.MAX_SPEED / sp);
  }

  // ふっとばし距離の記録（リザルトの「最大ふっとばし」）
  function trackKnock(s, k) {
    if (!k.knockActive) return;
    var ex = k.x - k.knockFromX, ey = k.y - k.knockFromY;
    var d = Math.sqrt(ex * ex + ey * ey);
    var by = s.koma[k.knockBy];
    if (by && d > by.maxKnock) by.maxKnock = d;
    if (k.vx * k.vx + k.vy * k.vy < C.KNOCK_TRACK_MIN_SPEED * C.KNOCK_TRACK_MIN_SPEED) k.knockActive = 0;
  }

  // ---- 衝突（3.7）----
  function collideAll(s, ev, t) {
    var n = s.koma.length;
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        if (s.koma[i].alive && s.koma[j].alive) collidePair(s, i, j, ev, t);
      }
    }
  }

  function collidePair(s, i, j, ev, t) {
    var a = s.koma[i], b = s.koma[j];
    var ex = b.x - a.x, ey = b.y - a.y;
    var distSq = ex * ex + ey * ey, rs = a.radius + b.radius;
    if (distSq >= rs * rs) return;
    var dist = Math.sqrt(distSq), nx = 1, ny = 0;
    if (dist > 0) { nx = ex / dist; ny = ey / dist; }
    // 1. めり込みの解消（軽いほうが多く動く）
    var ia = 1 / a.mass, ib = 1 / b.mass, isum = ia + ib, overlap = rs - dist;
    a.x = a.x - nx * overlap * (ia / isum); a.y = a.y - ny * overlap * (ia / isum);
    b.x = b.x + nx * overlap * (ib / isum); b.y = b.y + ny * overlap * (ib / isum);
    // 2. 近づいているときだけ
    var rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return;
    // 3. 攻撃力
    var van = a.vx * nx + a.vy * ny, vbn = b.vx * nx + b.vy * ny;
    var atkA = a.mass * (van > 0 ? van : 0), atkB = b.mass * (-vbn > 0 ? -vbn : 0);
    // 4. 弾性衝突の撃力
    var imp = (1 + C.RESTITUTION + (C.TYPES[a.typeIndex].bounce || 0) + (C.TYPES[b.typeIndex].bounce || 0)) * rel / isum;
    a.vx = a.vx - imp * ia * nx; a.vy = a.vy - imp * ia * ny;
    b.vx = b.vx + imp * ib * nx; b.vy = b.vy + imp * ib * ny;
    var wIdx = atkA >= atkB ? i : j, lIdx = wIdx === i ? j : i;
    var atkW = wIdx === i ? atkA : atkB, atkL = wIdx === i ? atkB : atkA;
    if (atkW < C.CONTACT_MIN_ATK) return; // 触れただけ（演出なし）
    var w = s.koma[wIdx], l = s.koma[lIdx];
    // L が W から離れる向き
    var lx = wIdx === i ? nx : -nx, ly = wIdx === i ? ny : -ny;
    var kind;
    if (atkW >= atkL * (1 + C.CLASH_TIE_RATIO) && atkW >= C.CLASH_MIN_ATK) {
      kind = 1;
      knockLoser(s, w, l, wIdx, lx, ly, atkW, t);
    } else {
      kind = 2;
      a.vx = a.vx - nx * C.RECOIL_EXTRA; a.vy = a.vy - ny * C.RECOIL_EXTRA;
      b.vx = b.vx + nx * C.RECOIL_EXTRA; b.vy = b.vy + ny * C.RECOIL_EXTRA;
      a.wobble = Math.min(C.WOBBLE_MAX, a.wobble + C.WOBBLE_TIE);
      b.wobble = Math.min(C.WOBBLE_MAX, b.wobble + C.WOBBLE_TIE);
      a.knockActive = 0; b.knockActive = 0;
    }
    // 6. ヒットストップ
    var hs = Math.round(atkW / C.HITSTOP_DIV);
    s.hitstop = Math.max(s.hitstop, Math.min(C.HITSTOP_MAX, Math.max(C.HITSTOP_MIN, hs)));
    // 7. 記録とイベント
    a.lastContactTick = t; b.lastContactTick = t;
    a.lastContactPlay = s.playTick; b.lastContactPlay = s.playTick;
    // うっちゃりの材料: 土俵際にいて、しかも相手より外側にいた（両方が際にいるだけでは付かない）
    var ra = radiusSq(a), rb = radiusSq(b);
    a.lastContactEdge = inEdgeZone(s, a) && ra > rb ? 1 : 0; b.lastContactEdge = inEdgeZone(s, b) && rb > ra ? 1 : 0;
    s.clashCount++;
    s.lastClashTick = t; s.lastClashAtk = atkW;
    s.lastClashWinner = kind === 1 ? wIdx : -1; s.lastClashLoser = kind === 1 ? lIdx : -1;
    ev.push({ type: 'clash', tick: t, i: i, j: j, w: wIdx, l: lIdx, kind: kind, atk: atkW,
      x: a.x + nx * a.radius, y: a.y + ny * a.radius, nx: nx, ny: ny });
  }

  function knockLoser(s, w, l, wIdx, lx, ly, atkW, t) {
    var knock = C.KNOCK_BASE * (1 + l.wobble / 100 * C.WOBBLE_KNOCK);
    if (inEdgeZone(s, l)) knock = knock * C.EDGE_GUARD;
    knock = knock * (C.TYPES[l.typeIndex].guard || 1);
    var vln = l.vx * lx + l.vy * ly;
    if (vln > 0) { l.vx = l.vx + (vln * knock - vln) * lx; l.vy = l.vy + (vln * knock - vln) * ly; }
    var vwn = w.vx * lx + w.vy * ly;
    w.vx = w.vx + (vwn * C.WINNER_STICK - vwn) * lx; w.vy = w.vy + (vwn * C.WINNER_STICK - vwn) * ly;
    l.wobble = Math.min(C.WOBBLE_MAX, l.wobble + C.WOBBLE_HIT_BASE + atkW / 100 * C.WOBBLE_HIT_PER_ATK);
    l.lastHitTick = t;
    w.hits++;
    l.knockActive = 1; l.knockFromX = l.x; l.knockFromY = l.y; l.knockBy = wIdx;
    w.knockActive = 0;
  }

  // ---- 場外（3.2）----
  function checkOut(s, ev, t) {
    if (s.phase !== PHASE.ACTIVE && s.phase !== PHASE.DECIDED) return;
    var R = s.ringRadius;
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      if (!k.alive || radiusSq(k) <= R * R) continue;
      var r = Math.sqrt(radiusSq(k));
      k.alive = 0; k.outTick = t; k.outPlay = s.playTick;
      k.outSpeed = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
      k.outVr = r > 0 ? (k.vx * k.x + k.vy * k.y) / r : 0;
      ev.push({ type: 'out', tick: t, p: i, x: k.x, y: k.y, speed: k.outSpeed });
    }
  }

  // ---- 土俵際スロー（3.9）----
  function checkEdgeSlow(s, ev, t) {
    if (s.slow > 0 || s.edgeSlowCooldown > 0 || s.lastClashLoser < 0) return;
    if (t - s.lastClashTick > C.EDGE_SLOW_WINDOW) return;
    var k = s.koma[s.lastClashLoser];
    if (!k.alive || !inRimZone(s, k)) return;
    var r = Math.sqrt(radiusSq(k));
    if (r <= 0) return;
    var vr = (k.vx * k.x + k.vy * k.y) / r;
    if (vr < C.EDGE_SLOW_MIN || vr > C.EDGE_SLOW_MAX) return;
    s.slow = C.EDGE_SLOW_TICKS;
    s.edgeSlowCooldown = C.EDGE_SLOW_COOLDOWN;
    ev.push({ type: 'edgeSlow', tick: t, p: s.lastClashLoser });
  }

  // ---- ぐらつきの回復・クールダウン・土俵の縮み（3.2・3.8）----
  function updateTimers(s, ev, t) {
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      if (k.cooldown > 0) k.cooldown--;
      if (k.wobble > 0 && t - k.lastHitTick >= C.WOBBLE_RECOVER_DELAY) {
        k.wobble = k.wobble - C.WOBBLE_RECOVER_PER_TICK;
        if (k.wobble < 0) k.wobble = 0;
      }
    }
    if (s.slow > 0) s.slow--;
    if (s.edgeSlowCooldown > 0) s.edgeSlowCooldown--;
    if (s.phase !== PHASE.ACTIVE) return;
    s.roundTick++;
    s.ringRadius = ringRadiusAt(s.roundTick);
    if (s.roundTick === C.SHRINK_WARN_TICK) ev.push({ type: 'shrinkWarn', tick: t });
    else if (s.roundTick === C.SHRINK_START_TICK) ev.push({ type: 'shrink', tick: t });
    else if (s.roundTick === C.SHRINK_PHASE2_TICK) ev.push({ type: 'oozume', tick: t });
  }

  // 経過 tick から土俵の半径（区間ごとの一次式）
  function ringRadiusAt(rt) {
    if (rt <= C.SHRINK_START_TICK) return C.RING_RADIUS;
    if (rt <= C.SHRINK_PHASE2_TICK) return C.RING_RADIUS - (rt - C.SHRINK_START_TICK) * C.SHRINK_RATE_1 / C.TICK_RATE;
    var r2 = C.RING_RADIUS - (C.SHRINK_PHASE2_TICK - C.SHRINK_START_TICK) * C.SHRINK_RATE_1 / C.TICK_RATE;
    var r = r2 - (rt - C.SHRINK_PHASE2_TICK) * C.SHRINK_RATE_2 / C.TICK_RATE;
    return r < C.RING_MIN_RADIUS ? C.RING_MIN_RADIUS : r;
  }

  // ---- ラウンドの勝敗と決まり手（3.11・3.12）----
  function decideRound(s, ev, t) {
    var n = s.koma.length, alive = 0, last = -1, outNow = 0;
    for (var i = 0; i < n; i++) {
      if (s.koma[i].alive) { alive++; last = i; }
      if (s.koma[i].outTick === t) outNow++;
    }
    var winner = -1, loser = -1, kim;
    if (alive === 0 && outNow > 0) kim = KIM.DOUTAI;
    else if (alive === 1 && n >= 2) {
      winner = last;
      loser = lastFallen(s, t);
      kim = judgeKimarite(s, winner, loser, t);
    } else if (s.roundTick >= C.ROUND_TIME_LIMIT) kim = KIM.DRAW;
    else return;

    s.phase = PHASE.DECIDED; s.phaseTick = -1;
    s.roundWinner = winner; s.roundKimarite = kim; s.decideTick = t;
    s.slow = 0; s.hitstop = 0;
    s.lastRoundLoser = loser;
    if (winner >= 0) {
      s.scores[winner]++;
      if (s.scores[winner] >= s.roundsToWin) s.matchWinner = winner;
    }
    if (loser >= 0 && (kim === KIM.ISAMIASHI || kim === KIM.FUMIHAZUSHI)) s.koma[loser].selfOuts++;
    s.roundLog.push([winner, kim, loser]);
    ev.push({ type: 'decide', tick: t, winner: winner, loser: loser, kimarite: kim,
      matchWinner: s.matchWinner, scores: s.scores.slice() });
  }

  function lastFallen(s, t) {
    var best = -1;
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      if (k.alive) continue;
      if (best < 0 || k.outTick > s.koma[best].outTick) best = i;
    }
    return best;
  }

  function judgeKimarite(s, w, l, t) {
    var L = s.koma[l], W = s.koma[w];
    // 時間窓はヒットストップ・スローを除いた時計（playTick）で測る
    var contact = L.outPlay - L.lastContactPlay <= C.KIMARITE_NO_CONTACT_TICKS;
    var recentDash = L.outPlay - L.lastDashPlay <= C.KIMARITE_RECENT_DASH_TICKS;
    if (!contact && recentDash) return KIM.ISAMIASHI;
    if (!contact) return KIM.FUMIHAZUSHI;
    if (W.lastContactEdge) return KIM.UCCHARI;
    if (s.roundTick <= C.DENSHAMICHI_TICKS && s.clashCount === 1) return KIM.DENSHAMICHI;
    if ((s.lastClashLoser === l && s.lastClashAtk >= C.BIG_HIT_ATK) || L.wobble >= 100) return KIM.HAJIKIDASHI;
    if (L.outSpeed < C.YORIKIRI_SPEED) return KIM.YORIKIRI;
    return KIM.OSHIDASHI;
  }

  // =====================================================================
  // 複製・指紋・保存
  // =====================================================================

  function cloneState(s) {
    var o = {}, f;
    for (f = 0; f < STATE_FIELDS.length; f++) o[STATE_FIELDS[f]] = s[STATE_FIELDS[f]];
    o.scores = s.scores.slice();
    o.koma = [];
    for (var i = 0; i < s.koma.length; i++) {
      var k = s.koma[i], c = {};
      for (f = 0; f < KOMA_FIELDS.length; f++) c[KOMA_FIELDS[f]] = k[KOMA_FIELDS[f]];
      c.arrowHist = k.arrowHist.slice();
      o.koma.push(c);
    }
    o.roundLog = [];
    for (i = 0; i < s.roundLog.length; i++) o.roundLog.push(s.roundLog[i].slice());
    return o;
  }

  // 他の state の中身を、配列を作り直さずに上書きする（ロールバックで毎 tick 使うため）
  function copyStateInto(dst, src) {
    var f;
    for (f = 0; f < STATE_FIELDS.length; f++) dst[STATE_FIELDS[f]] = src[STATE_FIELDS[f]];
    for (var i = 0; i < src.scores.length; i++) dst.scores[i] = src.scores[i];
    for (i = 0; i < src.koma.length; i++) {
      var a = src.koma[i], b = dst.koma[i];
      for (f = 0; f < KOMA_FIELDS.length; f++) b[KOMA_FIELDS[f]] = a[KOMA_FIELDS[f]];
      for (var h = 0; h < HIST; h++) b.arrowHist[h] = a.arrowHist[h];
    }
    dst.roundLog.length = 0;
    for (i = 0; i < src.roundLog.length; i++) dst.roundLog.push(src.roundLog[i].slice());
    return dst;
  }

  var hashBuf = new Float64Array(512);
  var hashBytes = new Uint8Array(hashBuf.buffer);

  // 状態の指紋（FNV-1a over Float64 のバイト列）。-0 は +0 にそろえる
  function hashState(s) {
    var n = 0, f, i, h;
    function put(v) { hashBuf[n++] = v + 0; }
    for (f = 0; f < STATE_FIELDS.length; f++) put(s[STATE_FIELDS[f]]);
    for (i = 0; i < s.scores.length; i++) put(s.scores[i]);
    for (i = 0; i < s.koma.length; i++) {
      var k = s.koma[i];
      for (f = 0; f < KOMA_FIELDS.length; f++) put(k[KOMA_FIELDS[f]]);
      for (h = 0; h < HIST; h++) put(k.arrowHist[h]);
    }
    put(s.roundLog.length);
    var hash = 0x811c9dc5, len = n * 8;
    for (i = 0; i < len; i++) {
      hash ^= hashBytes[i];
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  function serializeState(s) { return cloneState(s); }

  // 通信で受け取った状態を確かめて取り込む。形がおかしければ null
  function deserializeState(obj, players) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var f, i;
    for (f = 0; f < STATE_FIELDS.length; f++) if (!isNum(obj[STATE_FIELDS[f]])) return null;
    if (!Array.isArray(obj.scores) || obj.scores.length !== players || !obj.scores.every(isNum)) return null;
    if (!Array.isArray(obj.koma) || obj.koma.length !== players) return null;
    if (!Array.isArray(obj.roundLog) || obj.roundLog.length > 200) return null;
    for (i = 0; i < obj.roundLog.length; i++) {
      var r = obj.roundLog[i];
      if (!Array.isArray(r) || r.length !== 3 || !r.every(isNum)) return null;
    }
    for (i = 0; i < players; i++) {
      var k = obj.koma[i];
      if (!k || typeof k !== 'object') return null;
      for (f = 0; f < KOMA_FIELDS.length; f++) if (!isNum(k[KOMA_FIELDS[f]])) return null;
      if (!Array.isArray(k.arrowHist) || k.arrowHist.length !== HIST || !k.arrowHist.every(isNum)) return null;
      if (k.histHead < 0 || k.histHead >= HIST || k.histHead !== Math.floor(k.histHead)) return null;
    }
    return cloneState(obj);
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  // =====================================================================
  // 開発用・自己診断
  // =====================================================================

  // 止まっているコマを、中心から真横へ突進させて止まるまでの距離（4章）
  function dashDistance(typeIndex) {
    var type = C.TYPES[typeIndex];
    var k = { vx: type.dashSpeed, vy: 0 }, x = 0;
    for (var n = 0; n < 600 && (k.vx !== 0 || k.vy !== 0); n++) {
      applyFriction(k, type.fm || C.FRICTION_MUL, C.FRICTION_LIN_PER_TICK);
      x = x + k.vx * C.DT;
    }
    return x;
  }
  function logDashDistances() {
    var out = {};
    C.TYPES.forEach(function (t, i) { out[t.name] = Math.round(dashDistance(i) * 10) / 10; });
    if (root.console) console.log('[koma-sumo] 突進距離（u）', out);
    return out;
  }

  // 端末の指紋（12.5）: 決まった入力列を 600 tick 流した最後の hash
  var FINGERPRINT_TICKS = 600;
  function fingerprintInput(t, p) {
    // 整数の演算だけで作る押下のパターン（両者がよく押し、衝突や場外が起きる）
    var period = p === 0 ? 37 : 43, offset = p === 0 ? 70 : 82;
    return (t >= offset && (t - offset) % period === 0) ? 1 : 0;
  }
  function fingerprint() {
    var s = createMatch({ types: [1, 0], roundsToWin: 3, aimAssist: true, comeback: true, typeDiff: true });
    var ev = [], inputs = [0, 0];
    for (var t = 0; t < FINGERPRINT_TICKS; t++) {
      inputs[0] = fingerprintInput(t, 0); inputs[1] = fingerprintInput(t, 1);
      ev.length = 0;
      step(s, inputs, ev);
    }
    return hashState(s);
  }

  function makeInput(pressed, aimLag) {
    return (pressed ? INPUT_PRESS : 0) | ((aimLag & AIM_LAG_MASK) << 1);
  }

  KS.Sim = {
    NEVER: NEVER,
    createMatch: createMatch, step: step, startRound: startRound,
    cloneState: cloneState, copyStateInto: copyStateInto, hashState: hashState,
    serializeState: serializeState, deserializeState: deserializeState,
    ringRadiusAt: ringRadiusAt, inEdgeZone: inEdgeZone, inRimZone: inRimZone,
    dashDistance: dashDistance, logDashDistances: logDashDistances,
    fingerprint: fingerprint, makeInput: makeInput,
    STATE_FIELDS: STATE_FIELDS, KOMA_FIELDS: KOMA_FIELDS
  };
})(typeof window !== 'undefined' ? window : globalThis);
