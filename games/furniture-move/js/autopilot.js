/*
 * 自動運転：現場の solution（荷物の姿勢の列）をなぞって作業員を動かす（design.md 9.4）
 * - tests/ で「各現場が本当にクリアできるか」を確かめるのに使う
 * - ?debug=1 のとき O キーで画面上でも動かせる（通り方を見せる用）
 * - control: [true, false] にすると前田だけを動かす（ひとりで の先導役。後藤はムラタくん）
 * 荷物の「目標の姿勢（にんじん）」を少しずつ先へ進め、作業員はその姿勢の取っ手の位置へ歩く。
 * 荷物が遅れたら、にんじんは待つ。
 *
 * 足したもの：連続搬入（設置後は取っ手まで歩いて持ち直し、次の経路へ）、
 *   ドア（wp.door の点でドアが開くまで待つ）、住人（wp.walker の点で住人が離れるまで待つ）、
 *   吊り上げ（FM.Hoist.autopilot に任せる）。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics;

  var SPEED_FACTOR = 0.7;    // 作業員の最高速度に対する、にんじんの速さ
  var CARROT_ACCEL = 160;    // にんじんの加速（急発進しない）
  var FOLLOW_GAIN = 5;       // 取っ手とのずれを戻す強さ
  var ADVANCE_TOL = 9;       // 荷物とにんじんのずれがこれ以下なら進む
  var LEADER_TOL = 20;       // ひとりで の先導役：相方に合わせて細かく待たない（人間に近い）
  var WALK_SPEED = 1;        // 手が離れているときの歩く強さ（入力の大きさ）

  function create(level, opts) {
    opts = opts || {};
    var ap = {
      level: level, itemIndex: -1, wp: null, seg: 0, t: 0, speed: 0, waitLeft: -1, rides: 0,
      control: opts.control || [true, true],   // どちらの作業員を動かすか
      speedFactor: opts.speedFactor || level.autoSpeed || SPEED_FACTOR,
      jitter: opts.jitter || null,              // テスト 5：入力の乱れ
      carrot: { x: 0, y: 0, a: 0 },
      nav: [FM.Nav.create(), FM.Nav.create()],
      done: false, hoist: null
    };
    return ap;
  }

  function resetFor(ap, world) {
    ap.itemIndex = world.itemIndex;
    ap.wp = Ph.levelSolutions(ap.level)[world.itemIndex];
    ap.seg = 0; ap.t = 0; ap.speed = 0; ap.waitLeft = -1; ap.done = false;
    ap.carrot.x = ap.wp[0].x; ap.carrot.y = ap.wp[0].y; ap.carrot.a = ap.wp[0].a;
  }

  function segCost(p, q, R) {
    return Math.max(Math.hypot(q.x - p.x, q.y - p.y), Math.abs(q.a - p.a) * R, 1);
  }

  var tgt = { x: 0, y: 0 };

  // outs = [{x,y,lift},{x,y,lift}] のうち control が true の方だけ書く
  function think(ap, world, dt, outs) {
    if (world.hoist) { FM.Hoist.autopilot(ap, world, dt, outs); applyJitter(ap, world, dt, outs); return; }
    if (ap.itemIndex !== world.itemIndex) resetFor(ap, world);
    var it = world.item, wp = ap.wp, R = it.shape.halfLen;
    var both = world.players[0].holding && world.players[1].holding;
    var segLift = !ap.done && !!wp[ap.seg].lift;
    // 荷物と にんじん のずれ
    var err = carrotError(ap, it);
    var waitingNow = ap.waitLeft > 0;
    var ready = both && err < (ap.control[0] && ap.control[1] ? ADVANCE_TOL : LEADER_TOL) && (!segLift || it.lifted || waitingNow) && !gateClosed(ap, world);

    var vmax = P.PLAYER_SPEED * it.def.carrySpeed * (segLift ? P.LIFT_SPEED_MULT : 1) * ap.speedFactor;
    if ((it.onStair && !it.onStair.slope) || anyOnStair(world)) vmax *= P.STAIR_WALK_MULT;
    var moving = false;
    // エレベーター：ride の点ではかごが動くのを待ち、着いたら次の点（上の階）へ
    var riding = !ap.done && wp[ap.seg].ride && ap.t === 0;
    if (riding && world.elev && world.elev.rides > ap.rides) {
      ap.rides = world.elev.rides; ap.seg++; ap.t = 0; ap.speed = 0; riding = false;
      if (ap.seg >= wp.length - 1) ap.done = true;
    }
    if (riding) {
      ap.speed = 0;
    } else if (!ap.done && ready) {
      if (ap.waitLeft > 0) {
        ap.waitLeft -= dt;
      } else {
        ap.speed = Math.min(vmax, ap.speed + CARROT_ACCEL * dt);
        var p = wp[ap.seg], q = wp[ap.seg + 1];
        ap.t += ap.speed * dt / segCost(p, q, R);
        moving = true;
        if (ap.t >= 1) {
          ap.seg++; ap.t = 0;
          if (ap.seg >= wp.length - 1) { ap.done = true; ap.seg = wp.length - 1; }
          else if (wp[ap.seg].wait) { ap.waitLeft = wp[ap.seg].wait; ap.speed = 0; }
          else if (!!wp[ap.seg].lift !== !!wp[ap.seg - 1].lift) ap.speed = 0;
          else if (wp[ap.seg].door !== undefined || wp[ap.seg].walker) ap.speed = 0;
        }
      }
    } else if (!ready) {
      ap.speed = Math.max(0, ap.speed - CARROT_ACCEL * 2 * dt);
    }
    var a = wp[ap.seg], b = wp[Math.min(ap.seg + 1, wp.length - 1)];
    var t = ap.done ? 0 : ap.t;
    ap.carrot.x = a.x + (b.x - a.x) * t;
    ap.carrot.y = a.y + (b.y - a.y) * t;
    ap.carrot.a = a.a + (b.a - a.a) * t;
    var cost = segCost(a, b, R);
    var k = moving ? ap.speed / cost : 0;   // にんじんの姿勢の時間あたりの変化

    var fake = { x: ap.carrot.x, y: ap.carrot.y, a: ap.carrot.a, shape: it.shape };
    var waiting = ap.waitLeft > 0;
    var wantLift = segLift && !waiting && !ap.done && both && !gateClosed(ap, world);
    for (var i = 0; i < 2; i++) {
      if (!ap.control[i]) continue;
      var pl = world.players[i], out = outs[i];
      if (!pl.holding) {
        // 手が離れている：壁をよけて取っ手まで歩く
        Ph.handleWorld(it, i, tgt);
        FM.Nav.steer(ap.nav[i], world, i, tgt.x, tgt.y, dt, out);
        out.x *= WALK_SPEED; out.y *= WALK_SPEED; out.lift = false;
        continue;
      }
      if (!both) { out.x = 0; out.y = 0; out.lift = false; continue; }   // 相方が持つまで待つ
      Ph.handleWorld(fake, i, tgt);
      var h = it.shape.handles[i];
      var c = Math.cos(ap.carrot.a), s = Math.sin(ap.carrot.a);
      // にんじんの取っ手の速度（並進＋回転）
      var dax = (b.a - a.a) * k;
      var fvx = (b.x - a.x) * k + (-h.x * s - h.y * c) * dax;
      var fvy = (b.y - a.y) * k + (h.x * c - h.y * s) * dax;
      var max = P.PLAYER_SPEED * it.def.carrySpeed;
      var mx = (fvx + (tgt.x - pl.x) * FOLLOW_GAIN) / max;
      var my = (fvy + (tgt.y - pl.y) * FOLLOW_GAIN) / max;
      var len = Math.sqrt(mx * mx + my * my);
      if (len > 1) { mx /= len; my /= len; }
      if (len < 0.03) { mx = 0; my = 0; }
      out.x = mx; out.y = my;
      out.lift = wantLift && !it.liftBlocked;   // ゲージ切れのあとは一度離す
    }
    applyJitter(ap, world, dt, outs);
  }

  // ドア・住人の待ち（その点に着いた時点で判断する）
  function gateClosed(ap, world) {
    if (ap.done || ap.t !== 0) return false;
    var p = ap.wp[ap.seg];
    if (p.door !== undefined) {
      var d = world.doors[p.door];
      if (d && d.o < 1) return true;
    }
    if (p.walker) {
      var wk = world.walkers[p.walker[0]], it = world.item;
      if (wk) {
        var dx = wk.x - it.x, dy = wk.y - it.y, dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < p.walker[1]) return true;
        // 近づいてくる住人は、まだ遠くても待つ
        var spd = Math.sqrt(wk.vx * wk.vx + wk.vy * wk.vy);
        if (spd > 1 && (wk.vx * -dx + wk.vy * -dy) / (spd * dist) > 0.3 && dist < p.walker[1] * 2.2) return true;
      }
    }
    return false;
  }

  // テスト 5：方向のゆらぎ・持ち上げの片方遅れ・ときどき止まる（種つきで再現できる）
  function applyJitter(ap, world, dt, outs) {
    var j = ap.jitter;
    if (!j) return;
    if (!j.rng) {
      j.rng = Ph.makeRng(j.seed || 1); j.stopIn = 2 + j.rng() * 3; j.stopLeft = 0;
      j.lag = [0, 0]; j.prevLift = [false, false]; j.delayOf = j.rng() < 0.5 ? 0 : 1;
      j.nx = [0, 0]; j.ny = [0, 0]; j.turn = 0;
    }
    j.turn -= dt;
    if (j.turn <= 0) {
      j.turn = 0.25;
      for (var n = 0; n < 2; n++) { j.nx[n] = (j.rng() * 2 - 1) * j.amount; j.ny[n] = (j.rng() * 2 - 1) * j.amount; }
    }
    j.stopIn -= dt;
    if (j.stopIn <= 0 && j.stopLeft <= 0) { j.stopLeft = j.stopTime; j.stopIn = 3 + j.rng() * 4; }
    var stopping = j.stopLeft > 0;
    if (stopping) j.stopLeft -= dt;
    for (var i = 0; i < 2; i++) {
      if (!ap.control[i]) continue;
      var o = outs[i];
      if (stopping && world.players[i].holding && !world.item.lifted) { o.x = 0; o.y = 0; }
      else if (o.x || o.y) { o.x += j.nx[i]; o.y += j.ny[i]; }
      // 持ち上げを片方だけ遅らせる
      if (i === j.delayOf) {
        if (o.lift && !j.prevLift[i]) j.lag[i] = j.liftDelay;
        j.prevLift[i] = o.lift;
        if (o.lift && j.lag[i] > 0) { j.lag[i] -= dt; o.lift = false; }
      }
    }
  }

  function carrotError(ap, it) {
    var ex = it.x - ap.carrot.x, ey = it.y - ap.carrot.y;
    return Math.sqrt(ex * ex + ey * ey) + Ph.angleDiff(it.a, ap.carrot.a, false) * it.shape.halfLen;
  }

  function anyOnStair(world) {
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      for (var k = 0; k < world.stairs.length; k++) if (!world.stairs[k].slope && Ph.pointInRect(p.x, p.y, world.stairs[k])) return true;
    }
    return false;
  }

  FM.Autopilot = { create: create, think: think, segCost: segCost };
})();
