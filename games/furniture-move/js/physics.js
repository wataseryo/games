/*
 * 物理とゲームルール（design.md 3〜5章）
 * - DOM・音・描画には触らない。起きたことは events 配列に積むだけ（演出側が拾う）。
 * - Node のテストからそのまま読み込める。
 * - 乱数は world.rng（種つき）だけを使う。Math.random は使わない（リプレイのため、9.3）。
 *
 * 使い方:
 *   var w = FM.Physics.createWorld(level, { mode: 'duo', seed: 1 });
 *   FM.Physics.step(w, inputs, events);   // inputs = [{x,y,lift}, {x,y,lift}]、固定刻み PHYSICS_DT
 *
 * 試作から足したもの：連続搬入（world.itemIndex）、閉まるドア、障子、通りかかる住人、坂道、
 * こたつの天板・金庫・マッサージチェア・姿見のクセ、作業員の向き、ステップ番号と事故の記録（証拠映像用）。
 * 吊り上げ（横から見た図）は js/hoist.js が world.hoist を見て step を差しかえる。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P;
  var DT = P.PHYSICS_DT;

  // ---------------------------------------------------------------
  // 小道具
  // ---------------------------------------------------------------
  function makeRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  // 置き場との角度の差（左右対称なら 180° 回ったものも同じとみなす）
  function angleDiff(a, b, symmetric) {
    var d = Math.abs(wrapAngle(a - b));
    if (symmetric && d > Math.PI / 2) d = Math.PI - d;
    return d;
  }
  function pointInRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // 円と長方形のめり込み。めり込んでいれば out に法線(nx,ny)・量(pen)・接点(qx,qy)を入れて true
  function circleRect(cx, cy, cr, r, out) {
    var qx = clamp(cx, r.x, r.x + r.w);
    var qy = clamp(cy, r.y, r.y + r.h);
    var dx = cx - qx, dy = cy - qy;
    var d2 = dx * dx + dy * dy;
    if (d2 > 0) {
      if (d2 >= cr * cr) return false;
      var d = Math.sqrt(d2);
      out.nx = dx / d; out.ny = dy / d; out.pen = cr - d; out.qx = qx; out.qy = qy;
      return true;
    }
    // 中心が長方形の中：いちばん近い辺から外へ
    var left = cx - r.x, right = r.x + r.w - cx, top = cy - r.y, bottom = r.y + r.h - cy;
    var m = Math.min(left, right, top, bottom);
    if (m === left) { out.nx = -1; out.ny = 0; out.qx = r.x; out.qy = cy; }
    else if (m === right) { out.nx = 1; out.ny = 0; out.qx = r.x + r.w; out.qy = cy; }
    else if (m === top) { out.nx = 0; out.ny = -1; out.qx = cx; out.qy = r.y; }
    else { out.nx = 0; out.ny = 1; out.qx = cx; out.qy = r.y + r.h; }
    out.pen = cr + m;
    return true;
  }

  // 1個の書き方と連続搬入の書き方の両方に対応する
  function levelItems(lv) { return lv.items || [lv.item]; }
  function levelStarts(lv) { return lv.starts || [lv.start]; }
  function levelGoals(lv) { return lv.goals || [lv.goal]; }
  function levelSolutions(lv) { return lv.solutions || (lv.solution ? [lv.solution] : []); }

  // ---------------------------------------------------------------
  // 荷物の形：当たり円・取っ手・慣性モーメント
  // ---------------------------------------------------------------
  var shapeCache = {};
  function buildShape(def) {
    // 部品の長方形（荷物のローカル座標）。ふつうの荷物は中心に1枚、L字ソファは2枚
    var parts = def.parts || [{ x: -def.length / 2, y: -def.thick / 2, w: def.length, h: def.thick }];
    var handles = def.handles || [{ x: -(def.length / 2 - P.PLAYER_RADIUS), y: 0 }, { x: def.length / 2 - P.PLAYER_RADIUS, y: 0 }];
    // 重心（面積で重み付け）を原点に移す
    var area = 0, cx = 0, cy = 0;
    parts.forEach(function (p) { var a = p.w * p.h; area += a; cx += (p.x + p.w / 2) * a; cy += (p.y + p.h / 2) * a; });
    cx /= area; cy /= area;
    var rects = parts.map(function (p) { return { x: p.x - cx, y: p.y - cy, w: p.w, h: p.h }; });
    var circles = [], inertia = 0, cr = P.CORNER_CIRCLE_R, reach = 0;
    rects.forEach(function (p) {
      var horiz = p.w >= p.h, r = (horiz ? p.h : p.w) / 2;
      var midX = p.x + p.w / 2, midY = p.y + p.h / 2;
      var span = (horiz ? p.w : p.h) / 2 - r;
      var n = span > 0 ? Math.ceil((2 * span) / (0.9 * r)) + 1 : 1;
      for (var i = 0; i < n; i++) {
        var o = n === 1 ? 0 : -span + (2 * span) * i / (n - 1);
        circles.push({ x: horiz ? midX + o : midX, y: horiz ? midY : midY + o, r: r, main: true });
      }
      var m = def.mass * p.w * p.h / area;
      inertia += m * (p.w * p.w + p.h * p.h) / 12 + m * (midX * midX + midY * midY);
      reach = Math.max(reach, Math.hypot(Math.abs(p.x) > Math.abs(p.x + p.w) ? p.x : p.x + p.w, Math.abs(p.y) > Math.abs(p.y + p.h) ? p.y : p.y + p.h));
    });
    var main = circles.length;
    // 角が丸くなりすぎないよう、各部品の四隅に小さい円
    rects.forEach(function (p) {
      if (Math.min(p.w, p.h) / 2 <= cr + 0.5) return;
      [[p.x + cr, p.y + cr], [p.x + p.w - cr, p.y + cr], [p.x + p.w - cr, p.y + p.h - cr], [p.x + cr, p.y + p.h - cr]].forEach(function (q) {
        circles.push({ x: q[0], y: q[1], r: cr, main: false });
      });
    });
    var hs = handles.map(function (h) { return { x: h.x - cx, y: h.y - cy }; });
    // 取っ手の外向き：取っ手を含む部品の長い方向で、部品の中心から離れる向き
    var handleDirs = hs.map(function (h) {
      var best = rects[0];
      rects.forEach(function (p) { if (h.x >= p.x && h.x <= p.x + p.w && h.y >= p.y && h.y <= p.y + p.h) best = p; });
      if (best.w >= best.h) return { x: h.x >= best.x + best.w / 2 ? 1 : -1, y: 0 };
      return { x: 0, y: h.y >= best.y + best.h / 2 ? 1 : -1 };
    });
    // 引きずり跡を描く「脚」：各部品の四隅の少し内側
    var feet = [];
    rects.forEach(function (p) {
      feet.push([p.x + 8, p.y + 5], [p.x + p.w - 8, p.y + 5], [p.x + p.w - 8, p.y + p.h - 5], [p.x + 8, p.y + p.h - 5]);
    });
    return {
      circles: circles,
      mainCount: main,
      handles: hs,                       // [Aの端(前田), Bの端(後藤)]
      handleDirs: handleDirs,
      rects: rects,
      feet: feet,
      inertia: inertia * P.INERTIA_SCALE,
      halfLen: Math.max(Math.hypot(hs[0].x, hs[0].y), Math.hypot(hs[1].x, hs[1].y)) + P.PLAYER_RADIUS,
      reach: reach
    };
  }
  function shapeOf(kind) {
    return shapeCache[kind] || (shapeCache[kind] = buildShape(FM.ITEMS[kind]));
  }

  // 荷物のローカル座標 → ワールド座標
  function toWorld(item, lx, ly, out) {
    var c = Math.cos(item.a), s = Math.sin(item.a);
    out.x = item.x + lx * c - ly * s;
    out.y = item.y + lx * s + ly * c;
    return out;
  }
  function handleWorld(item, idx, out) {
    var h = item.shape.handles[idx];
    return toWorld(item, h.x, h.y, out);
  }

  // ---------------------------------------------------------------
  // ワールドの作成
  // ---------------------------------------------------------------
  function timeMultFor(mode) {
    if (mode === 'solo') return P.TIME_EASE * P.SOLO_TIME_MULT;
    if (mode === 'dual') return P.TIME_EASE * P.DUAL_TIME_MULT;
    return P.TIME_EASE;
  }

  function createItem(kind, pose) {
    var def = FM.ITEMS[kind];
    var shape = shapeOf(kind);
    return {
      kind: kind, def: def, shape: shape,
      x: pose.x, y: pose.y, a: pose.a,
      vx: 0, vy: 0, w: 0, prevVx: 0, prevVy: 0,
      m: def.mass, I: shape.inertia,
      lifted: false, liftGauge: def.liftTime, liftDrainMult: 1, liftBlocked: false, releaseT: 0,
      tilt: -1, tiltTime: 0,
      spillsLeft: def.spillMax, water: 100, fishLeft: def.slosh ? 3 : 0,
      slosh: { x: 0, y: 0, vx: 0, vy: 0, cooldown: 0 },
      top: def.top ? { x: 0, y: 0, vx: 0, vy: 0, cooldown: 0, fallen: false } : null,
      cracks: 0, broken: false,
      slideSpeed: 0, slideAccum: 0, onStair: null,
      hitCooldown: new Float32Array(shape.circles.length),
      dragAccum: 0, dragMoneyAccum: 0, lastDragX: 0, lastDragY: 0, lastDragA: 0, dragging: false
    };
  }

  function createWorld(level, opts) {
    opts = opts || {};
    var mode = opts.mode || 'duo';
    var kinds = levelItems(level), starts = levelStarts(level), goals = levelGoals(level);
    var seed = (opts.seed >>> 0) || 12345;
    var item = createItem(kinds[0], starts[0]);
    var tmp = { x: 0, y: 0 };
    var players = [];
    for (var i = 0; i < 2; i++) {
      handleWorld(item, i, tmp);
      var face = item.a + Math.atan2(item.shape.handleDirs[i].y, item.shape.handleDirs[i].x);   // 荷物の外向き
      players.push({
        x: tmp.x, y: tmp.y, vx: 0, vy: 0,
        holding: true, stun: 0, breakTimer: 0, stretch: 0,
        liftHeld: false, liftSince: -1, ix: 0, iy: 0,
        letGoT: 0, letGoDone: false, handsOff: false,   // 自分から手を離す
        face: face                     // 向き（停電の懐中電灯・描画用）
      });
    }
    var props = (level.props || []).map(function (p) {
      return { type: p.type, face: p.face, x: p.x, y: p.y, r: p.r || (p.type === 'frame' ? 12 : (p.type === 'vase' ? 9 : 11)), state: 0, cooldown: 0 };
    });
    var cat = null;
    if (level.cat) {
      var s0 = level.cat.spots[0];
      cat = { spots: level.cat.spots, spot: 0, x: s0.x, y: s0.y, state: 'sleep', runT: 0, fromX: s0.x, fromY: s0.y };
    }
    // 猫屋敷：cats は猫を複数
    var cats = [];
    if (cat) cats.push(cat);
    (level.cats || []).forEach(function (c) {
      var p0 = c.spots[0];
      cats.push({ spots: c.spots, spot: 0, x: p0.x, y: p0.y, state: 'sleep', runT: 0, fromX: p0.x, fromY: p0.y });
    });
    var w = {
      level: level, mode: mode, seed: seed, rng: makeRng(seed), vibeRng: makeRng(seed ^ 0x5bd1e995),
      staticWalls: [], shoji: [], doors: [], walls: [], itemWalls: [],
      lows: level.lows || [], stairs: level.stairs || [],
      liftEnabled: !!level.lift,
      kinds: kinds, starts: starts, goals: goals,
      itemIndex: 0, goal: goals[0], placed: [],
      item: item, players: players, props: props, cat: cats[0] || null, cats: cats, debris: [],
      walkers: (level.walkers || []).map(createWalker),
      vibe: null,
      time: 0, stepNo: 0, intro: level.hoist ? P.HOIST_INTRO_TIME : P.INTRO_TIME,   // 吊り上げは操作説明を読む間（時計は止まっている）
      timeLimit: level.timeLimit * timeMultFor(mode),
      timeLeft: level.timeLimit * timeMultFor(mode),
      state: 'intro',                  // intro → play → clear / fail
      goalHold: 0, goalOk: false, goalReversed: false,
      elev: level.elevator ? { phase: 'open', side: 'a', t: 0, hold: 0, rides: 0 } : null,
      bill: createBill(),
      stats: {
        smallHits: 0, bigHits: 0, perfects: 0, gripBreaks: 0, catWakes: 0, chords: 0, fishLost: 0, lifts: 0,
        stunned: [false, false], doorOpens: 0, doorBangs: 0, shojiBroken: 0, walkerScares: 0, windows: 0,
        mirrorBroken: false, topFallen: false, safeDrops: 0, elevJams: 0, drops: 0
      },
      wallsDirty: true,
      frozen: false                    // デバッグの時間停止
    };
    // 壁：静的な壁・障子・ドアをワールドごとの写しに分ける（破れた・開いたは world ごと）
    level.walls.forEach(function (r) {
      if (r.kind === 'shoji') w.shoji.push({ x: r.x, y: r.y, w: r.w, h: r.h, kind: 'shoji', broken: false });
      else w.staticWalls.push(r);
    });
    (level.doors || []).forEach(function (d) {
      w.doors.push({ x: d.x, y: d.y, w: d.w, h: d.h, kind: 'door', hinge: d.hinge || 'top', o: 0, state: 'closed', stay: 0, bangCd: 0, banged: false, blocking: true });
    });
    if (item.def.vibe) w.vibe = createVibe(w);
    rebuildWalls(w);
    if (level.hoist && FM.Hoist) FM.Hoist.setup(w);
    return w;
  }

  function createBill() {
    // log … 事故の記録（請求書の「証拠」ボタンがステップ番号を使う）
    return { lines: {}, repairs: 0, blame: [0, 0], log: [] };
  }

  // 壁リストを組み立て直す（ドアの開け閉め・障子・設置した荷物が変わったときだけ）
  function rebuildWalls(w) {
    var walls = w.walls, iw = w.itemWalls, i;
    walls.length = 0;
    for (i = 0; i < w.staticWalls.length; i++) walls.push(w.staticWalls[i]);
    for (i = 0; i < w.shoji.length; i++) if (!w.shoji[i].broken) walls.push(w.shoji[i]);
    for (i = 0; i < w.doors.length; i++) if (w.doors[i].blocking) walls.push(w.doors[i]);
    iw.length = 0;
    for (i = 0; i < walls.length; i++) iw.push(walls[i]);
    for (i = 0; i < w.placed.length; i++) for (var k = 0; k < w.placed[i].rects.length; k++) iw.push(w.placed[i].rects[k]);
    w.wallsDirty = false;
  }

  // 修理代を記録。who: 0 / 1 / -1(ふたりで折半)
  function charge(world, key, amount, who, x, y, events, qty, silent) {
    if (amount <= 0) return;
    var b = world.bill;
    var line = b.lines[key] || (b.lines[key] = { count: 0, amount: 0 });
    line.count += (qty === undefined ? 1 : qty);
    line.amount += amount;
    b.repairs += amount;
    if (who === 0 || who === 1) b.blame[who] += amount;
    else { b.blame[0] += amount / 2; b.blame[1] += amount / 2; }
    if (!silent) {
      events.push({ type: 'money', amount: amount, x: x, y: y, key: key });
      logAccident(world, key, amount, who, x, y);
    }
  }
  function logAccident(world, key, amount, who, x, y) {
    world.bill.log.push({ key: key, amount: amount, who: who, step: world.stepNo, x: x, y: y });
  }

  // 点に近いほうの取っ手の担当者
  var tmpA = { x: 0, y: 0 }, tmpB = { x: 0, y: 0 };
  function nearestHandleOwner(world, x, y) {
    var it = world.item;
    handleWorld(it, 0, tmpA); handleWorld(it, 1, tmpB);
    var da = (tmpA.x - x) * (tmpA.x - x) + (tmpA.y - y) * (tmpA.y - y);
    var db = (tmpB.x - x) * (tmpB.x - x) + (tmpB.y - y) * (tmpB.y - y);
    return da <= db ? 0 : 1;
  }
  function holdersCount(world) {
    return (world.players[0].holding ? 1 : 0) + (world.players[1].holding ? 1 : 0);
  }
  function soleHolder(world) {
    var a = world.players[0].holding, b = world.players[1].holding;
    if (a && !b) return 0;
    if (b && !a) return 1;
    return -1;
  }

  // ---------------------------------------------------------------
  // 1ステップ
  // ---------------------------------------------------------------
  function step(world, inputs, events) {
    if (world.frozen) return;
    world.stepNo++;
    if (world.hoist) { FM.Hoist.step(world, inputs, events); return; }
    if (world.state === 'intro') {
      world.intro -= DT;
      if (world.intro <= 0) { world.state = 'play'; events.push({ type: 'start' }); }
      updateDebris(world);
      return;
    }
    var playing = world.state === 'play';
    world.time += DT;
    if (playing && !world.timerStopped) {
      world.timeLeft -= DT;
      if (world.timeLeft <= 0) {
        world.timeLeft = 0;
        world.state = 'fail';
        events.push({ type: 'fail' });
      }
    }
    var inp0 = playing ? inputs[0] : NO_INPUT, inp1 = playing ? inputs[1] : NO_INPUT;
    if (world.doors.length) updateDoors(world, events);
    if (world.wallsDirty) rebuildWalls(world);
    if (world.doors.length) updateLetGo(world, inp0, inp1, events);
    updateLift(world, inp0, inp1, events);
    movePlayers(world, inp0, inp1);
    applySprings(world);
    applyItemForces(world, events);
    if (world.vibe && playing) updateVibe(world, events);
    integrateItem(world);
    collideItem(world, events);
    if (world.wallsDirty) rebuildWalls(world);
    collidePlayers(world);
    updateGrips(world, inp0, inp1, events);
    updateDragScratch(world, events);
    updateSlosh(world, events);
    updateTiltSpill(world, events);
    for (var c = 0; c < world.cats.length; c++) updateCat(world, world.cats[c], events);
    if (world.walkers.length) updateWalkers(world, events);
    updateProps(world, events);
    updateDebris(world);
    if (playing) updateElevator(world, events);
    if (playing) updateGoal(world, events);
  }
  var NO_INPUT = { x: 0, y: 0, lift: false };

  // --- 自分から手を離す（ドアのある現場だけ） ---
  // letGo を LET_GO_TIME 秒押し続けると荷物をそっと床に置く（修理代なし）。
  // 取っ手から一度離れて戻るか、もう一度押すと持ち直す。
  function updateLetGo(world, in0, in1, events) {
    for (var i = 0; i < 2; i++) {
      var p = world.players[i], want = !!(i === 0 ? in0 : in1).letGo && p.stun <= 0;
      if (!want) { p.letGoT = 0; p.letGoDone = false; continue; }
      if (p.letGoDone) continue;                  // 押しっぱなしで離す・持つをくり返さない
      if (!p.holding) { p.handsOff = false; p.letGoDone = true; continue; }
      p.letGoT += DT;
      if (p.letGoT >= P.LET_GO_TIME) letGo(world, i, events);
    }
  }
  function letGo(world, i, events) {
    var it = world.item, p = world.players[i];
    p.holding = false; p.handsOff = true; p.letGoDone = true;
    p.breakTimer = 0; p.stretch = 0; p.liftHeld = false;
    if (it.lifted) { it.lifted = false; it.liftBlocked = true; it.releaseT = 0; events.push({ type: 'lower', x: it.x, y: it.y }); }
    events.push({ type: 'letGo', who: i, x: p.x, y: p.y });
  }

  // --- 持ち上げ・片持ち（3.6） ---
  function updateLift(world, in0, in1, events) {
    var it = world.item, pl = world.players;
    var ins = [in0, in1];
    for (var i = 0; i < 2; i++) {
      var pressed = world.liftEnabled && !!ins[i].lift && pl[i].holding && pl[i].stun <= 0;
      if (pressed && !pl[i].liftHeld) pl[i].liftSince = world.time;
      pl[i].liftHeld = pressed;
    }
    var h0 = pl[0].liftHeld, h1 = pl[1].liftHeld;
    if (!h0 && !h1) it.liftBlocked = false;

    if (it.lifted) {
      var both = h0 && h1;
      var releaser = both ? -1 : (h0 ? 1 : (h1 ? 0 : -1));
      it.releaseT = releaser >= 0 ? it.releaseT + DT : 0;
      if (!both && !(it.m >= P.HEAVY_DROP_MASS && releaser >= 0 && it.releaseT < (it.def.lowerGrace || P.LOWER_GRACE))) {
        // 下ろした。重い荷物は、相方が LOWER_GRACE 秒以内に離さないと落下
        it.lifted = false;
        events.push({ type: 'lower', x: it.x, y: it.y });
        if (it.m >= P.HEAVY_DROP_MASS && releaser >= 0) dropItem(world, releaser, events);
      } else {
        it.liftGauge -= DT / it.liftDrainMult;
        if (it.liftGauge <= 0) {
          it.liftGauge = 0;
          it.lifted = false;
          it.liftBlocked = true;
          events.push({ type: 'gaugeEmpty', x: it.x, y: it.y });
          dropItem(world, -1, events);
        }
      }
    } else if (h0 && h1 && !it.liftBlocked && it.liftGauge > 0.05) {
      it.lifted = true;
      it.releaseT = 0;
      it.tilt = -1; it.tiltTime = 0;
      var diff = Math.abs(pl[0].liftSince - pl[1].liftSince);
      var perfect = diff <= P.SYNC_PERFECT;
      it.liftDrainMult = perfect ? 1 + P.SYNC_BONUS : 1;
      world.stats.lifts++;
      if (perfect) world.stats.perfects++;
      events.push({ type: 'lift', perfect: perfect, x: it.x, y: it.y });
    }
    if (!it.lifted) {
      // 「1.5 倍の速さで回復」：持ち上げ1秒ぶんを 1/1.5 秒で取り戻す
      it.liftGauge = Math.min(it.def.liftTime, it.liftGauge + DT * P.LIFT_RECOVER);
    }
    // 片持ち：ひとりだけが猶予以上押し続けている
    var solo = (h0 && !h1) ? 0 : ((h1 && !h0) ? 1 : -1);
    if (!it.lifted && solo >= 0 && world.time - pl[solo].liftSince >= P.TILT_GRACE) {
      if (it.tilt !== solo) { it.tilt = solo; it.tiltTime = 0; events.push({ type: 'tilt', who: solo, x: it.x, y: it.y }); }
      it.tiltTime += DT;
    } else {
      it.tilt = -1; it.tiltTime = 0;
    }
  }

  // 落下（4.4）
  function dropItem(world, who, events) {
    var it = world.item;
    var cost = it.def.dropCost || P.COST.drop;
    world.stats.drops++;
    if (it.kind === 'safe') world.stats.safeDrops++;
    charge(world, 'drop', cost, who, it.x, it.y, events);
    events.push({ type: 'drop', x: it.x, y: it.y, kind: it.kind });
    spillOne(world, who, events, 0, 0);
  }

  // --- 作業員の移動（3.2） ---
  function playerMaxSpeed(world, p) {
    var it = world.item, sp = P.PLAYER_SPEED;
    if (p.holding) {
      sp *= it.def.carrySpeed;
      if (it.lifted) sp *= P.LIFT_SPEED_MULT;
      if (it.tilt >= 0) sp *= P.TILT_SPEED_MULT;
    }
    for (var i = 0; i < world.stairs.length; i++) {
      if (!world.stairs[i].slope && pointInRect(p.x, p.y, world.stairs[i])) { sp *= P.STAIR_WALK_MULT; break; }
    }
    return sp;
  }

  function movePlayers(world, in0, in1) {
    var ins = [in0, in1];
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      var ix = ins[i].x || 0, iy = ins[i].y || 0;
      if (p.stun > 0) { p.stun -= DT; ix = 0; iy = 0; }
      var len = Math.sqrt(ix * ix + iy * iy);
      if (len > 1) { ix /= len; iy /= len; len = 1; }
      p.ix = ix; p.iy = iy;
      if (len > 0.2) p.face = Math.atan2(iy, ix);
      var max = playerMaxSpeed(world, p);
      var tx = ix * max, ty = iy * max;
      var dvx = tx - p.vx, dvy = ty - p.vy;
      var dv = Math.sqrt(dvx * dvx + dvy * dvy);
      var acc = (len > 0.01 ? P.PLAYER_ACCEL : P.PLAYER_DECEL) * DT;
      if (dv > acc) { dvx *= acc / dv; dvy *= acc / dv; }
      p.vx += dvx; p.vy += dvy;
    }
  }

  // --- バネ（3.3）：荷物に力とトルク、作業員に反作用 ---
  var hw = { x: 0, y: 0 };
  function applySprings(world) {
    var it = world.item;
    var fx = 0, fy = 0, tq = 0;
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      if (!p.holding) { p.stretch = 0; continue; }
      handleWorld(it, i, hw);
      var rx = hw.x - it.x, ry = hw.y - it.y;
      var hvx = it.vx - it.w * ry, hvy = it.vy + it.w * rx;   // 取っ手の速度
      var dx = p.x - hw.x, dy = p.y - hw.y;
      p.stretch = Math.sqrt(dx * dx + dy * dy);
      var Fx = P.GRIP_STIFFNESS * dx - P.GRIP_DAMPING * (hvx - p.vx);
      var Fy = P.GRIP_STIFFNESS * dy - P.GRIP_DAMPING * (hvy - p.vy);
      fx += Fx; fy += Fy;
      tq += rx * Fy - ry * Fx;
      var back = P.PULLBACK_RATIO / P.PLAYER_MASS * DT;
      p.vx -= Fx * back; p.vy -= Fy * back;
    }
    it.vx += fx / it.m * DT;
    it.vy += fy / it.m * DT;
    it.w += tq / it.I * DT;
  }

  // --- 階段・坂道の滑り・床の摩擦（3.4, 3.7, 4.4） ---
  function applyItemForces(world, events) {
    var it = world.item;
    // 階段の上か（主な当たり円の半分以上）
    it.onStair = null;
    var tmp = hw;
    for (var s = 0; s < world.stairs.length; s++) {
      var st = world.stairs[s], on = 0;
      for (var c = 0; c < it.shape.mainCount; c++) {
        var cc = it.shape.circles[c];
        toWorld(it, cc.x, cc.y, tmp);
        if (pointInRect(tmp.x, tmp.y, st)) on++;
      }
      if (on * 2 >= it.shape.mainCount) { it.onStair = st; break; }
    }
    var holders = holdersCount(world);
    var lin, ang;
    if (holders === 2) { lin = P.DAMP_CARRY; ang = P.ANG_DAMP_CARRY; }
    else if (holders === 1) { lin = it.def.dampDrag; ang = it.def.dampDrag; }
    else { lin = P.DAMP_DROP; ang = P.DAMP_DROP; }
    if (it.def.caster) { lin *= P.CASTER_DAMP_MULT; ang *= P.CASTER_ANG_DAMP_MULT; }
    var kl = Math.exp(-lin * DT), ka = Math.exp(-ang * DT);
    it.vx *= kl; it.vy *= kl; it.w *= ka;

    if (it.onStair && it.onStair.slope) {
      applySlope(world, it);
    } else if (it.onStair && !it.lifted) {
      // 階段：持ち上げていないと、下り方向の速さが slideSpeed を下回らないよう強制する（バネより強い）
      var d = it.onStair.down;
      it.slideSpeed = Math.min(P.STAIR_SLIDE_SPEED, it.slideSpeed + P.STAIR_SLIDE_ACCEL * DT);
      var vd = it.vx * d.x + it.vy * d.y;
      if (vd < it.slideSpeed) {
        it.vx += d.x * (it.slideSpeed - vd);
        it.vy += d.y * (it.slideSpeed - vd);
      }
      var vdNow = it.vx * d.x + it.vy * d.y;
      if (vdNow > 15) {
        it.slideAccum += vdNow * DT;
        if (it.slideAccum >= P.STAIR_STEP_PX) {
          it.slideAccum -= P.STAIR_STEP_PX;
          world.stats.smallHits++;
          charge(world, 'stair', P.COST.stair, -1, it.x, it.y, events);
          events.push({ type: 'stairBump', x: it.x, y: it.y });
        }
      }
    } else {
      it.slideSpeed = 0;
    }
  }
  // 坂道：手を止めていると下りへ滑る（速さは上限まで、段キズなし）。作業員が上りへ押していれば上れる
  function applySlope(world, it) {
    var d = it.onStair.down;
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      if (p.holding && p.ix * d.x + p.iy * d.y < -0.2) { it.slideSpeed = 0; return; }
    }
    var cap = it.lifted ? P.SLOPE_SLIDE_SPEED_LIFTED : P.SLOPE_SLIDE_SPEED;
    it.slideSpeed = Math.min(cap, it.slideSpeed + P.STAIR_SLIDE_ACCEL * DT);
    var vd = it.vx * d.x + it.vy * d.y;
    if (vd < it.slideSpeed) { it.vx += d.x * (it.slideSpeed - vd); it.vy += d.y * (it.slideSpeed - vd); }
  }

  // --- マッサージチェア（5.2）：向きがゆっくり変わる力＋ときどき強モード ---
  function createVibe(world) {
    var r = world.vibeRng;
    return {
      dir: r() * Math.PI * 2, turnIn: P.VIBE_TURN_EVERY,
      strongIn: P.VIBE_STRONG_MIN + r() * (P.VIBE_STRONG_MAX - P.VIBE_STRONG_MIN),
      strongLeft: 0, warned: false, spin: r() < 0.5 ? -1 : 1
    };
  }
  function updateVibe(world, events) {
    var v = world.vibe, it = world.item, r = world.vibeRng;
    if (!it.def.vibe) return;
    v.turnIn -= DT;
    if (v.turnIn <= 0) { v.turnIn += P.VIBE_TURN_EVERY; v.dir += (r() - 0.5) * 2.4; }
    var mult = 1;
    if (v.strongLeft > 0) {
      v.strongLeft -= DT;
      mult = P.VIBE_STRONG_MULT;
      it.w += v.spin * P.VIBE_STRONG_TORQUE * DT;
      if (v.strongLeft <= 0) {
        v.strongIn = P.VIBE_STRONG_MIN + r() * (P.VIBE_STRONG_MAX - P.VIBE_STRONG_MIN);
        v.warned = false;
      }
    } else {
      v.strongIn -= DT;
      if (!v.warned && v.strongIn <= P.VIBE_WARN) { v.warned = true; events.push({ type: 'vibeWarn', x: it.x, y: it.y }); }
      if (v.strongIn <= 0) {
        v.strongLeft = P.VIBE_STRONG_TIME; v.spin = r() < 0.5 ? -1 : 1;
        events.push({ type: 'vibeStrong', x: it.x, y: it.y });
      }
    }
    var f = P.VIBE_FORCE * mult;     // 力 = VIBE_FORCE × 重さ → 加速度は VIBE_FORCE
    it.vx += Math.cos(v.dir) * f * DT;
    it.vy += Math.sin(v.dir) * f * DT;
  }

  function integrateItem(world) {
    var it = world.item;
    var sp = Math.sqrt(it.vx * it.vx + it.vy * it.vy);
    if (sp > P.MAX_ITEM_SPEED) { it.vx *= P.MAX_ITEM_SPEED / sp; it.vy *= P.MAX_ITEM_SPEED / sp; }
    it.w = clamp(it.w, -P.MAX_ANG_SPEED, P.MAX_ANG_SPEED);
    it.x += it.vx * DT; it.y += it.vy * DT; it.a += it.w * DT;
    if (it.a > Math.PI) it.a -= Math.PI * 2;
    else if (it.a < -Math.PI) it.a += Math.PI * 2;
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      p.x += p.vx * DT; p.y += p.vy * DT;
    }
    for (var c = 0; c < it.hitCooldown.length; c++) if (it.hitCooldown[c] > 0) it.hitCooldown[c] -= DT;
  }

  // --- 荷物と壁（3.5）：位置と角度を押し戻し、壁向きの速度を消す ---
  var hit = { nx: 0, ny: 0, pen: 0, qx: 0, qy: 0 };
  var cw = { x: 0, y: 0 };
  function collideItem(world, events) {
    var it = world.item;
    var circles = it.shape.circles;
    var useLows = !it.lifted;
    for (var iter = 0; iter < P.COLLISION_ITERATIONS; iter++) {
      for (var c = 0; c < circles.length; c++) {
        var cc = circles[c];
        resolveCircleAgainst(world, it, c, cc, world.itemWalls, true, iter === 0, events);
        if (useLows) resolveCircleAgainst(world, it, c, cc, world.lows, false, iter === 0, events);
      }
    }
  }

  function resolveCircleAgainst(world, it, ci, cc, rects, isWall, firstIter, events) {
    toWorld(it, cc.x, cc.y, cw);
    var rr = cc.r;
    for (var k = 0; k < rects.length; k++) {
      var rect = rects[k];
      if (rect.broken) continue;          // 同じステップで破れた障子
      if (cw.x + rr < rect.x || cw.x - rr > rect.x + rect.w || cw.y + rr < rect.y || cw.y - rr > rect.y + rect.h) continue;
      if (!circleRect(cw.x, cw.y, rr, rect, hit)) continue;
      var nx = hit.nx, ny = hit.ny;
      var rx = cw.x - it.x, ry = cw.y - it.y;
      var rn = rx * ny - ry * nx;
      var kn = 1 / it.m + rn * rn / it.I;
      var vpx = it.vx - it.w * ry, vpy = it.vy + it.w * rx;
      var vn = vpx * nx + vpy * ny;
      // 障子：速く当たると破れて通り抜ける。遅ければふつうの壁（キズは付かない）
      if (rect.kind === 'shoji' && -vn >= P.SHOJI_BREAK_SPEED) { breakShoji(world, rect, hit.qx, hit.qy, events); continue; }
      // 位置と角度の補正（めり込みの 80%）
      if (hit.pen > P.SLOP) {
        var lam = (hit.pen - P.SLOP) * P.PUSH_RATIO / kn;
        it.x += nx * lam / it.m; it.y += ny * lam / it.m;
        it.a += rn * lam / it.I;
        toWorld(it, cc.x, cc.y, cw);      // 動いたので当たり円の位置を取り直す
      }
      // 速度：壁に向かう成分を消す（少しだけ跳ね返す）＋接線の摩擦
      if (vn >= 0) continue;
      if (firstIter && isWall) {
        if (rect.kind === 'shoji') { /* 遅い当たりは押し戻すだけ */ }
        else if (rect.kind === 'window') FM.Hoist.hitWindow(world, rect, -vn, hit.qx, hit.qy, events);
        else if (rect.kind === 'pole') FM.Hoist.hitPole(world, rect, hit.qx, hit.qy, events);
        else if (rect.kind === 'ground') FM.Hoist.hitGround(world, it, ci, -vn, hit.qx, hit.qy, events);
        else registerHit(world, it, ci, -vn, hit.qx, hit.qy, events, rect);
      } else if (firstIter && !isWall && -vn > P.HIT_SPEED_SMALL && it.hitCooldown[ci] <= 0) {
        it.hitCooldown[ci] = P.HIT_COOLDOWN;
        events.push({ type: 'bump', x: hit.qx, y: hit.qy, speed: -vn });
      }
      var j = -(1 + P.WALL_RESTITUTION) * vn / kn;
      var tx = -ny, ty = nx;
      var vt = vpx * tx + vpy * ty;
      var rt = rx * ty - ry * tx;
      var kt = 1 / it.m + rt * rt / it.I;
      var jt = clamp(-vt / kt, -P.WALL_FRICTION * j, P.WALL_FRICTION * j);
      it.vx += (nx * j + tx * jt) / it.m;
      it.vy += (ny * j + ty * jt) / it.m;
      it.w += (rn * j + rt * jt) / it.I;
    }
  }

  // 障子が破れる（4.4）
  function breakShoji(world, rect, x, y, events) {
    rect.broken = true;
    world.wallsDirty = true;
    world.stats.shojiBroken++;
    charge(world, 'shoji', P.COST.shoji, nearestHandleOwner(world, x, y), x, y, events);
    events.push({ type: 'shoji', x: x, y: y, rect: rect, a: world.item.a });
  }

  // 壁にぶつけた：キズ（3.5）・額縁（5.1）・ピアノの和音・姿見のヒビ・ドアのバタン
  function registerHit(world, it, ci, speed, qx, qy, events, rect) {
    if (speed < P.HIT_SPEED_SMALL || it.hitCooldown[ci] > 0) return;
    it.hitCooldown[ci] = P.HIT_COOLDOWN;
    var big = speed >= P.HIT_SPEED_BIG;
    var who = nearestHandleOwner(world, qx, qy);
    var door = !!(rect && rect.kind === 'door');
    if (big) world.stats.bigHits++; else world.stats.smallHits++;
    if (door) charge(world, 'doorHit', big ? P.COST.bigHit : P.COST.smallHit, who, qx, qy, events);
    else charge(world, big ? 'bigHit' : 'smallHit', big ? P.COST.bigHit : P.COST.smallHit, who, qx, qy, events);
    if (it.def.piano) world.stats.chords++;
    events.push({ type: 'hit', big: big, x: qx, y: qy, speed: speed, who: who, piano: !!it.def.piano, door: door, placed: !!(rect && rect.kind === 'placed') });
    if (it.def.mirror) crackMirror(world, it, big, who, qx, qy, events);
    // 近くの額縁
    for (var i = 0; i < world.props.length; i++) {
      var pr = world.props[i];
      if (pr.type !== 'frame' || pr.state >= 2 || pr.cooldown > 0) continue;
      var dx = pr.x - qx, dy = pr.y - qy;
      if (dx * dx + dy * dy > P.FRAME_RANGE * P.FRAME_RANGE) continue;
      pr.state++;
      pr.cooldown = P.FRAME_COOLDOWN;
      if (pr.state === 1) events.push({ type: 'frameTilt', x: pr.x, y: pr.y });
      else { charge(world, 'frame', P.COST.frame, who, pr.x, pr.y, events); events.push({ type: 'frameFall', x: pr.x, y: pr.y, face: pr.face }); }
    }
  }

  // 姿見（5.2）：小キズでヒビ1段（最大3段）、大キズか4回目で割れる
  function crackMirror(world, it, big, who, x, y, events) {
    if (it.broken) return;
    if (big || it.cracks >= P.MIRROR_MAX_CRACKS) {
      it.broken = true;
      world.stats.mirrorBroken = true;
      charge(world, 'mirrorBreak', P.COST.mirrorBreak, who, x, y, events);
      events.push({ type: 'mirrorBreak', x: it.x, y: it.y });
    } else {
      it.cracks++;
      charge(world, 'mirrorCrack', P.COST.mirrorCrack, who, x, y, events);
      events.push({ type: 'mirrorCrack', x: x, y: y, cracks: it.cracks });
    }
  }

  // --- 作業員と壁（低い障害物は歩いて越えられる。設置した荷物は通り抜けられる） ---
  function collidePlayers(world) {
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      for (var it = 0; it < 2; it++) {
        for (var k = 0; k < world.walls.length; k++) {
          if (!circleRect(p.x, p.y, P.PLAYER_RADIUS, world.walls[k], hit)) continue;
          p.x += hit.nx * hit.pen; p.y += hit.ny * hit.pen;
          var vn = p.vx * hit.nx + p.vy * hit.ny;
          if (vn < 0) { p.vx -= vn * hit.nx; p.vy -= vn * hit.ny; }
        }
      }
    }
  }

  // --- すっぽ抜け・持ち直し（3.3） ---
  function updateGrips(world, in0, in1, events) {
    var it = world.item, ins = [in0, in1];
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      handleWorld(it, i, hw);
      var dx = p.x - hw.x, dy = p.y - hw.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (p.holding) {
        p.stretch = d;
        if (d > P.GRIP_BREAK_DIST) {
          p.breakTimer += DT;
          if (p.breakTimer >= P.GRIP_BREAK_TIME) breakGrip(world, i, dx / d, dy / d, ins, events);
        } else {
          p.breakTimer = 0;
        }
      } else if (p.handsOff) {
        if (d > P.REGRAB_DIST + P.PLAYER_RADIUS) p.handsOff = false;   // 自分で離したあとは、一度離れるまで勝手に持ち直さない
      } else if (p.stun <= 0 && d < P.REGRAB_DIST) {
        p.holding = true;
        p.breakTimer = 0;
        events.push({ type: 'regrab', who: i, x: p.x, y: p.y });
      }
    }
  }

  function breakGrip(world, i, ux, uy, ins, events) {
    var it = world.item, p = world.players[i];
    p.holding = false; p.breakTimer = 0; p.stun = P.STUN_TIME; p.liftHeld = false;
    world.stats.gripBreaks++;
    world.stats.stunned[i] = true;
    // 責任：取っ手から遠ざかる向きに入力していた側（両方／どちらでもない なら折半）
    var away = [false, false];
    for (var k = 0; k < 2; k++) {
      var q = world.players[k];
      handleWorld(it, k, tmpA);
      var ex = q.x - tmpA.x, ey = q.y - tmpA.y, el = Math.sqrt(ex * ex + ey * ey) || 1;
      away[k] = ((ins[k].x || 0) * ex + (ins[k].y || 0) * ey) / el > 0.3;
    }
    var who = away[0] === away[1] ? -1 : (away[0] ? 0 : 1);
    // 尻もち：取っ手と反対側へ少し転がる
    p.vx = ux * 120; p.vy = uy * 120;
    events.push({ type: 'gripBreak', who: i, blame: who, x: p.x, y: p.y });
    logAccident(world, 'gripBreak', 0, who, p.x, p.y);
    // 相方は少しの間すっぽ抜けない（1回の事故で2人とも転んで落下が2回数えられないように）
    world.players[1 - i].breakTimer = -P.GRIP_PARTNER_GRACE;
    if (it.lifted) { it.lifted = false; it.liftBlocked = true; }
    dropItem(world, who, events);
  }

  // --- 引きずり跡（3.4） ---
  function updateDragScratch(world, events) {
    var it = world.item;
    var mode = it.def.dragScratch;
    var holders = holdersCount(world);
    var dragging = false;
    if (mode && !it.lifted && world.state === 'play') {
      if (mode === 'always') dragging = holders >= 1;
      else dragging = holders === 1;
    }
    var speed = Math.sqrt(it.vx * it.vx + it.vy * it.vy) + Math.abs(it.w) * it.shape.halfLen * 0.5;
    if (!dragging || speed < P.DRAG_MIN_SPEED) { it.dragging = false; return; }
    var dist = speed * DT;
    if (!it.dragging) { it.dragging = true; it.lastDragX = it.x; it.lastDragY = it.y; it.lastDragA = it.a; }
    it.dragAccum += dist;
    var cost = dist * P.COST.dragPerPx;
    var who = holders === 1 ? soleHolder(world) : -1;
    charge(world, 'drag', cost, who, it.x, it.y, events, dist, true);
    it.dragMoneyAccum += cost;
    if (it.dragMoneyAccum >= P.DRAG_MONEY_STEP) {
      it.dragMoneyAccum -= P.DRAG_MONEY_STEP;
      events.push({ type: 'money', amount: P.DRAG_MONEY_STEP, x: it.x, y: it.y, key: 'drag' });
      logAccident(world, 'drag', P.DRAG_MONEY_STEP, who, it.x, it.y);
    }
    // 跡を描く用：4px 動くごとに線分を出す
    var mx = it.x - it.lastDragX, my = it.y - it.lastDragY;
    if (mx * mx + my * my >= 16 || Math.abs(it.a - it.lastDragA) > 0.05) {
      events.push({ type: 'dragMark', x0: it.lastDragX, y0: it.lastDragY, a0: it.lastDragA, x1: it.x, y1: it.y, a1: it.a, kind: it.kind });
      it.lastDragX = it.x; it.lastDragY = it.y; it.lastDragA = it.a;
    }
  }

  // --- 水槽の揺れ（4.2）・こたつの天板（5.2）：同じバネ＋減衰の式 ---
  function oscillate(s, ax, ay, k, damp, gain) {
    s.vx += (-k * s.x - damp * s.vx - ax * gain) * DT;
    s.vy += (-k * s.y - damp * s.vy - ay * gain) * DT;
    s.x += s.vx * DT; s.y += s.vy * DT;
    if (s.cooldown > 0) s.cooldown -= DT;
    return Math.sqrt(s.x * s.x + s.y * s.y);
  }
  function updateSlosh(world, events) {
    var it = world.item;
    var ax = (it.vx - it.prevVx) / DT, ay = (it.vy - it.prevVy) / DT;
    it.prevVx = it.vx; it.prevVy = it.vy;
    if (it.top) updateTop(world, it, ax, ay, events);
    if (!it.def.slosh) return;
    var s = it.slosh;
    var mag = oscillate(s, ax, ay, P.SLOSH_K, P.SLOSH_DAMP, P.SLOSH_GAIN);
    if (mag > 1 && s.cooldown <= 0) {
      s.cooldown = P.SLOSH_SPLASH_COOLDOWN;
      var ux = s.x / mag, uy = s.y / mag;
      var who = nearestHandleOwner(world, it.x + ux * 40, it.y + uy * 40);
      splashWater(world, P.WATER_PER_SPLASH, who, ux, uy, events);
      s.x = ux * 0.5; s.y = uy * 0.5; s.vx *= 0.3; s.vy *= 0.3;
    }
  }
  function updateTop(world, it, ax, ay, events) {
    var s = it.top;
    if (s.fallen) return;
    var mag = oscillate(s, ax, ay, P.TOP_K, P.TOP_DAMP, P.TOP_GAIN);
    if (mag > 1) {
      s.fallen = true;
      world.stats.topFallen = true;
      var ux = s.x / mag, uy = s.y / mag;
      var who = nearestHandleOwner(world, it.x + ux * 40, it.y + uy * 40);
      launchDebris(world, 'kotatsuTop', ux, uy);
      charge(world, 'kotatsuTop', P.COST.kotatsuTop, who, it.x + ux * 40, it.y + uy * 40, events);
      events.push({ type: 'topFall', x: it.x, y: it.y, ux: ux, uy: uy });
      spillOne(world, who, events, ux, uy);
    } else if (mag > P.TOP_RATTLE && s.cooldown <= 0) {
      s.cooldown = 0.25;
      events.push({ type: 'topRattle', x: it.x, y: it.y });
    }
  }

  function splashWater(world, pct, who, ux, uy, events) {
    var it = world.item;
    if (it.water > 0) {
      var lost = Math.min(it.water, pct);
      it.water -= lost;
      var bx = it.x + ux * 50, by = it.y + uy * 50;
      charge(world, 'water', Math.round(lost * P.COST.waterPerPct), who, bx, by, events, lost);
      events.push({ type: 'splash', x: bx, y: by, ux: ux, uy: uy });
    }
    if (it.fishLeft > 0 && world.rng() < P.FISH_JUMP_CHANCE) {
      it.fishLeft--;
      world.stats.fishLost++;
      launchDebris(world, 'fish', ux, uy);
      charge(world, 'fish', FM.SPILL_INFO.fish.cost, who, it.x + ux * 50, it.y + uy * 50, events);
      events.push({ type: 'fish', x: it.x, y: it.y });
    }
  }

  // --- 片持ちでこぼれる（3.6, 4.1） ---
  function updateTiltSpill(world, events) {
    var it = world.item;
    if (it.tilt < 0) return;
    if (it.tiltTime >= P.TILT_SPILL_INTERVAL) {
      it.tiltTime -= P.TILT_SPILL_INTERVAL;
      // 押していない側（下がっている側）へこぼれる
      handleWorld(it, 1 - it.tilt, tmpA);
      var ux = tmpA.x - it.x, uy = tmpA.y - it.y, l = Math.sqrt(ux * ux + uy * uy) || 1;
      spillOne(world, it.tilt, events, ux / l, uy / l);
    }
  }

  function spillOne(world, who, events, ux, uy) {
    var it = world.item;
    var kind = it.def.spill;
    if (!kind) return;
    if (ux === 0 && uy === 0) { var a = world.rng() * Math.PI * 2; ux = Math.cos(a); uy = Math.sin(a); }
    if (kind === 'water') { splashWater(world, P.WATER_PER_TILT, who, ux, uy, events); return; }
    if (it.spillsLeft <= 0) return;
    it.spillsLeft--;
    var sub = kind === 'food' ? FM.FOOD_KINDS[Math.floor(world.rng() * FM.FOOD_KINDS.length)] : kind;
    var d = launchDebris(world, sub, ux, uy);
    var info = FM.SPILL_INFO[kind];
    charge(world, kind, info.cost, who, d.x, d.y, events);
    events.push({ type: 'spill', kind: sub, x: d.x, y: d.y });
  }

  function launchDebris(world, kind, ux, uy) {
    var it = world.item, rng = world.rng;
    var spread = (rng() - 0.5) * 0.9;
    var c = Math.cos(spread), s = Math.sin(spread);
    var dx = ux * c - uy * s, dy = ux * s + uy * c;
    var sp = 90 + rng() * 90;
    var d = { kind: kind, x: it.x + dx * 30, y: it.y + dy * 30, vx: dx * sp, vy: dy * sp, rot: rng() * 6.28, t: 0 };
    world.debris.push(d);
    return d;
  }

  function updateDebris(world) {
    for (var i = 0; i < world.debris.length; i++) {
      var d = world.debris[i];
      d.t += DT;
      var sp = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
      if (sp > 0) {
        var ns = Math.max(0, sp - P.DEBRIS_FRICTION * DT);
        d.vx *= ns / sp; d.vy *= ns / sp;
        d.x += d.vx * DT; d.y += d.vy * DT;
        d.rot += sp * DT * 0.05;
        for (var k = 0; k < world.walls.length; k++) {
          if (!circleRect(d.x, d.y, P.DEBRIS_RADIUS, world.walls[k], hit)) continue;
          d.x += hit.nx * hit.pen; d.y += hit.ny * hit.pen;
          var vn = d.vx * hit.nx + d.vy * hit.ny;
          if (vn < 0) { d.vx -= 1.5 * vn * hit.nx; d.vy -= 1.5 * vn * hit.ny; }
        }
      }
    }
  }

  // --- 猫（3.7）。猫屋敷は複数 ---
  function updateCat(world, cat, events) {
    if (cat.state === 'run') {
      cat.runT += DT;
      var t = Math.min(1, cat.runT / P.CAT_RUN_TIME);
      var to = cat.spots[cat.spot];
      cat.x = cat.fromX + (to.x - cat.fromX) * t;
      cat.y = cat.fromY + (to.y - cat.fromY) * t;
      if (t >= 1) cat.state = 'sleep';
      return;
    }
    var it = world.item;
    if (it.lifted || world.state !== 'play') return;
    var near = false;
    var circles = it.shape.circles;
    for (var c = 0; c < it.shape.mainCount; c++) {
      toWorld(it, circles[c].x, circles[c].y, cw);
      var dx = cw.x - cat.x, dy = cw.y - cat.y;
      var lim = circles[c].r + P.CAT_RADIUS + P.CAT_WAKE_DIST;
      if (dx * dx + dy * dy < lim * lim) { near = true; break; }
    }
    if (!near) return;
    world.stats.catWakes++;
    var who = nearestHandleOwner(world, cat.x, cat.y);
    charge(world, 'cat', P.COST.cat, who, cat.x, cat.y, events);
    events.push({ type: 'catWake', x: cat.x, y: cat.y });
    // 荷物から離れた候補へ（なければいちばん遠い所）
    var cands = [], far = -1, farD = -1;
    for (var i = 0; i < cat.spots.length; i++) {
      if (i === cat.spot) continue;
      var sx = cat.spots[i].x - it.x, sy = cat.spots[i].y - it.y, sd = Math.sqrt(sx * sx + sy * sy);
      if (sd > P.CAT_RESPAWN_MIN_DIST) cands.push(i);
      if (sd > farD) { farD = sd; far = i; }
    }
    var next = cands.length ? cands[Math.floor(world.rng() * cands.length)] : far;
    if (next < 0) next = cat.spot;
    cat.fromX = cat.x; cat.fromY = cat.y;
    cat.spot = next; cat.state = 'run'; cat.runT = 0;
  }

  // --- 花瓶・植木鉢（5.1） ---
  function updateProps(world, events) {
    var it = world.item;
    for (var i = 0; i < world.props.length; i++) {
      var pr = world.props[i];
      if (pr.cooldown > 0) pr.cooldown -= DT;
      if (pr.type === 'frame' || pr.state > 0) continue;
      var breaker = -2;
      // 荷物
      var circles = it.shape.circles;
      for (var c = 0; c < circles.length && breaker === -2; c++) {
        toWorld(it, circles[c].x, circles[c].y, cw);
        var dx = cw.x - pr.x, dy = cw.y - pr.y, lim = circles[c].r + pr.r + P.PROP_TOUCH_MARGIN;
        if (dx * dx + dy * dy > lim * lim) continue;
        var rx = cw.x - it.x, ry = cw.y - it.y;
        var vx = it.vx - it.w * ry, vy = it.vy + it.w * rx;
        if (vx * vx + vy * vy >= P.BREAK_SPEED * P.BREAK_SPEED) breaker = nearestHandleOwner(world, cw.x, cw.y);
      }
      // 作業員（吊り上げでは作業員はベランダと地上にいるので数えない）
      for (var k = 0; k < 2 && breaker === -2 && !world.hoist; k++) {
        var p = world.players[k];
        var px = p.x - pr.x, py = p.y - pr.y, pl = P.PLAYER_RADIUS + pr.r + P.PROP_TOUCH_MARGIN;
        if (px * px + py * py > pl * pl) continue;
        if (p.vx * p.vx + p.vy * p.vy >= P.BREAK_SPEED * P.BREAK_SPEED) breaker = k;
      }
      if (breaker === -2) continue;
      pr.state = 1;
      charge(world, pr.type, P.COST[pr.type], breaker, pr.x, pr.y, events);
      events.push({ type: 'break', prop: pr.type, x: pr.x, y: pr.y });
    }
  }

  // --- 閉まるドア（4.4） ---
  // 作業員が触れると開く。誰も触れなくなって DOOR_STAY 秒で閉まる。閉まりかけに荷物がいると「バタン」
  function updateDoors(world, events) {
    for (var i = 0; i < world.doors.length; i++) {
      var d = world.doors[i];
      if (d.bangCd > 0) d.bangCd -= DT;
      if (d.banged && !itemOverlapsRect(world.item, d, DOOR_CLEAR_MARGIN)) d.banged = false;
      var toucher = doorToucher(world, d);
      if (toucher >= 0) {
        d.stay = 0;
        if (d.state === 'closed' || d.state === 'closing') {
          if (d.state === 'closed') {
            if (!world.players[toucher].holding) world.stats.doorOpens++;
            events.push({ type: 'doorOpen', x: d.x + d.w / 2, y: d.y + d.h / 2, who: toucher });
          }
          d.state = 'opening';
        }
      }
      if (d.state === 'opening') {
        d.o += DT / P.DOOR_OPEN_TIME;
        if (d.o >= 1) { d.o = 1; d.state = 'open'; }
      } else if (d.state === 'open') {
        if (toucher < 0) { d.stay += DT; if (d.stay >= P.DOOR_STAY) { d.state = 'closing'; events.push({ type: 'doorClosing', x: d.x + d.w / 2, y: d.y + d.h / 2 }); } }
      } else if (d.state === 'closing') {
        if (itemOverlapsRect(world.item, d, 0)) doorBang(world, d, events);
        else {
          d.o -= DT / P.DOOR_CLOSE_TIME;
          if (d.o <= 0) { d.o = 0; d.state = 'closed'; events.push({ type: 'doorShut', x: d.x + d.w / 2, y: d.y + d.h / 2 }); }
        }
      }
      var blocking = d.o < P.DOOR_BLOCK_OPEN;
      if (blocking !== d.blocking) { d.blocking = blocking; world.wallsDirty = true; }
    }
  }
  function doorToucher(world, d) {
    var r = P.PLAYER_RADIUS + P.DOOR_TOUCH;
    for (var k = 0; k < 2; k++) {
      var p = world.players[k];
      if (p.stun > 0) continue;
      if (circleRect(p.x, p.y, r, d, hit)) return k;
    }
    return -1;
  }
  // 同じ荷物がドアに重なったままの間は、開き直すだけで修理代は取らない
  var DOOR_CLEAR_MARGIN = 4;
  function doorBang(world, d, events) {
    d.state = 'opening'; d.stay = 0;
    if (d.bangCd > 0 || d.banged) return;
    d.bangCd = P.DOOR_BANG_COOLDOWN; d.banged = true;
    var it = world.item;
    var sp = Math.sqrt(it.vx * it.vx + it.vy * it.vy);
    var big = sp >= P.HIT_SPEED_BIG;
    var cx = clamp(it.x, d.x, d.x + d.w), cy = clamp(it.y, d.y, d.y + d.h);
    var who = nearestHandleOwner(world, cx, cy);
    if (big) world.stats.bigHits++; else world.stats.smallHits++;
    world.stats.doorBangs++;
    charge(world, 'doorHit', big ? P.COST.bigHit : P.COST.smallHit, who, cx, cy, events);
    events.push({ type: 'doorBang', x: cx, y: cy, big: big, who: who });
  }
  function itemOverlapsRect(it, r, margin) {
    var circles = it.shape.circles;
    for (var c = 0; c < circles.length; c++) {
      toWorld(it, circles[c].x, circles[c].y, cw);
      if (circleRect(cw.x, cw.y, circles[c].r + margin, r, hit)) return true;
    }
    return false;
  }
  function itemTouchesCircle(it, x, y, r) {
    var circles = it.shape.circles;
    for (var c = 0; c < circles.length; c++) {
      toWorld(it, circles[c].x, circles[c].y, cw);
      var dx = cw.x - x, dy = cw.y - y, lim = circles[c].r + r;
      if (dx * dx + dy * dy < lim * lim) return true;
    }
    return false;
  }

  // --- 通りかかる住人（4.4） ---
  // 決まった道を往復する。荷物が触れると「わっ」と止まる（びっくり代）。荷物にふさがれると待つ
  function createWalker(def) {
    return {
      path: def.path, speed: def.speed || 60, pause: def.pause === undefined ? 1.0 : def.pause, look: def.look || 0,
      seg: 0, t: 0, dir: 1, x: def.path[0][0], y: def.path[0][1], vx: 0, vy: 0,
      pauseLeft: def.delay || 0, stopLeft: 0, cd: 0, waiting: false
    };
  }
  function updateWalkers(world, events) {
    var it = world.item;
    for (var i = 0; i < world.walkers.length; i++) {
      var wk = world.walkers[i];
      if (wk.cd > 0) wk.cd -= DT;
      if (world.state === 'play' && wk.cd <= 0 && itemTouchesCircle(it, wk.x, wk.y, P.WALKER_RADIUS)) {
        wk.cd = P.WALKER_SCARE_COOLDOWN; wk.stopLeft = P.WALKER_STOP;
        world.stats.walkerScares++;
        charge(world, 'walker', P.COST.walker, nearestHandleOwner(world, wk.x, wk.y), wk.x, wk.y, events);
        events.push({ type: 'walkerScare', x: wk.x, y: wk.y, idx: i });
      }
      wk.vx = 0; wk.vy = 0; wk.waiting = false;
      if (wk.stopLeft > 0) { wk.stopLeft -= DT; continue; }
      if (wk.pauseLeft > 0) { wk.pauseLeft -= DT; continue; }
      walkerAdvance(world, wk);
    }
  }
  function walkerAdvance(world, wk) {
    var path = wk.path;
    var a = path[wk.seg], b = path[wk.seg + 1];
    var len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    var nt = wk.t + wk.dir * wk.speed * DT / len;
    var nx = a[0] + (b[0] - a[0]) * clamp(nt, 0, 1), ny = a[1] + (b[1] - a[1]) * clamp(nt, 0, 1);
    // 荷物にふさがれたら待つ（少し手前で止まる）
    if (itemTouchesCircle(world.item, nx, ny, P.WALKER_RADIUS + 6)) { wk.waiting = true; return; }
    wk.vx = (nx - wk.x) / DT; wk.vy = (ny - wk.y) / DT;
    wk.x = nx; wk.y = ny; wk.t = nt;
    if (nt >= 1) {
      if (wk.seg < path.length - 2) { wk.seg++; wk.t = 0; }
      else { wk.t = 1; wk.dir = -1; wk.pauseLeft = wk.pause; }
    } else if (nt <= 0) {
      if (wk.seg > 0) { wk.seg--; wk.t = 1; }
      else { wk.t = 0; wk.dir = 1; wk.pauseLeft = wk.pause; }
    }
  }

  // --- エレベーター（試作 L8） ---
  // 荷物と作業員2人が全員かごの中に ELEV_HOLD 秒 → ドアが閉まる（ELEV_CLOSE 秒）→ 上の階のかごへ移る。
  // 閉まる途中で誰かがはみ出したら「ガコン」（小キズ）でドアが開き直す。
  function insideBox(world, box) {
    var it = world.item, circles = it.shape.circles;
    for (var c = 0; c < circles.length; c++) {
      toWorld(it, circles[c].x, circles[c].y, cw);
      var r = circles[c].r;
      if (cw.x - r < box.x || cw.x + r > box.x + box.w || cw.y - r < box.y || cw.y + r > box.y + box.h) return false;
    }
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      if (!pointInRect(p.x, p.y, box)) return false;
    }
    return true;
  }
  var ELEV_WRONG_EVERY = 2.5;      // 「この荷物は乗せないよ」を出す間隔（秒）
  function updateElevator(world, events) {
    var e = world.elev;
    if (!e) return;
    var lv = world.level.elevator;
    e.t += DT;
    if (e.wrongCd > 0) e.wrongCd -= DT;
    // この荷物では動かさない（例：1個目の冷蔵庫は1階に置く）
    if (lv.forItem !== undefined && world.itemIndex !== lv.forItem) {
      e.hold = 0;
      if (e.side === 'a' && !(e.wrongCd > 0) && insideBox(world, lv.a)) {
        e.wrongCd = ELEV_WRONG_EVERY;
        events.push({ type: 'elevWrong', x: lv.a.x + lv.a.w / 2, y: lv.a.y, text: lv.wrongText });
      }
      return;
    }
    if (e.phase === 'open') {
      if (e.side === 'a' && insideBox(world, lv.a)) {
        e.hold += DT;
        if (e.hold >= P.ELEV_HOLD) { e.phase = 'closing'; e.t = 0; events.push({ type: 'elevClose', x: lv.a.x + lv.a.w / 2, y: lv.a.y }); }
      } else e.hold = 0;
    } else if (e.phase === 'closing') {
      if (!insideBox(world, lv.a)) {
        e.phase = 'open'; e.hold = 0; e.t = 0;
        var dx = lv.a.x + lv.a.w / 2, dy = lv.door === 'top' ? lv.a.y : lv.a.y + lv.a.h;
        world.stats.smallHits++;
        world.stats.elevJams++;
        charge(world, 'smallHit', P.COST.smallHit, nearestHandleOwner(world, dx, dy), dx, dy, events);
        events.push({ type: 'elevJam', x: dx, y: dy });
      } else if (e.t >= P.ELEV_CLOSE) {
        var ox = lv.b.x - lv.a.x, oy = lv.b.y - lv.a.y;
        world.item.x += ox; world.item.y += oy;
        for (var i = 0; i < 2; i++) { world.players[i].x += ox; world.players[i].y += oy; }
        e.phase = 'opening'; e.t = 0; e.side = 'b'; e.rides++;
        events.push({ type: 'elevArrive', x: lv.b.x + lv.b.w / 2, y: lv.b.y + lv.b.h / 2 });
      }
    } else if (e.phase === 'opening' && e.t >= P.ELEV_OPEN) {
      e.phase = 'open'; e.t = 0;
    }
  }

  // --- 置き場（3.8）・連続搬入（4.4） ---
  function goalConditions(world) {
    var it = world.item, g = world.goal;
    var dx = it.x - g.x, dy = it.y - g.y;
    var posOk = dx * dx + dy * dy <= P.GOAL_POS_TOL * P.GOAL_POS_TOL;
    var angOk = angleDiff(it.a, g.a, it.def.symmetric) <= P.GOAL_ANGLE_TOL;
    var slow = Math.sqrt(it.vx * it.vx + it.vy * it.vy) <= P.GOAL_MAX_SPEED;
    return posOk && angOk && slow && !it.lifted;
  }
  // 位置は合っているのに向きだけ逆（ピアノ・L字ソファ）
  function goalReversed(world) {
    var it = world.item, g = world.goal;
    if (it.def.symmetric) return false;
    var dx = it.x - g.x, dy = it.y - g.y;
    return dx * dx + dy * dy <= P.GOAL_POS_TOL * P.GOAL_POS_TOL && angleDiff(it.a, g.a + Math.PI, false) <= P.GOAL_ANGLE_TOL;
  }
  function updateGoal(world, events) {
    world.goalOk = goalConditions(world);
    world.goalReversed = !world.goalOk && goalReversed(world);
    if (!world.goalOk) { world.goalHold = 0; return; }
    world.goalHold += DT;
    if (world.goalHold < P.GOAL_HOLD_TIME) return;
    if (world.itemIndex < world.kinds.length - 1) { placeAndNext(world, events); return; }
    world.state = 'clear';
    events.push({ type: 'clear', x: world.item.x, y: world.item.y });
  }

  // 1つ置いた：ピタッと置き場に合わせて「家具（壁）」にし、次の荷物をトラックに出す
  function placeAndNext(world, events) {
    var it = world.item, g = world.goal;
    var a = it.def.symmetric && angleDiff(it.a, g.a, false) > Math.PI / 2 ? g.a + Math.PI : g.a;
    var pose = { x: g.x, y: g.y, a: a };
    world.placed.push({ kind: it.kind, def: it.def, shape: it.shape, x: pose.x, y: pose.y, a: pose.a, item: it, rects: placedRects(it.shape, pose) });
    events.push({ type: 'placed', x: g.x, y: g.y, index: world.itemIndex });
    world.itemIndex++;
    var kind = world.kinds[world.itemIndex];
    world.item = createItem(kind, world.starts[world.itemIndex]);
    world.goal = world.goals[world.itemIndex];
    world.goalHold = 0; world.goalOk = false;
    world.vibe = world.item.def.vibe ? createVibe(world) : null;
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      p.holding = false; p.stun = 0; p.breakTimer = 0; p.liftHeld = false; p.stretch = 0; p.handsOff = false;
    }
    world.wallsDirty = true;
    events.push({ type: 'nextItem', x: world.item.x, y: world.item.y, kind: kind, index: world.itemIndex });
  }
  // 置いた荷物の部品を、ワールドの軸平行な長方形にする（置き場の角度は 90° の倍数にしてある）
  function placedRects(shape, pose) {
    var c = Math.cos(pose.a), s = Math.sin(pose.a);
    return shape.rects.map(function (r) {
      var xs = [], ys = [];
      [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].forEach(function (q) {
        xs.push(pose.x + q[0] * c - q[1] * s); ys.push(pose.y + q[0] * s + q[1] * c);
      });
      var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
      return { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0, kind: 'placed' };
    });
  }

  FM.Physics = {
    createWorld: createWorld,
    createItem: createItem,
    step: step,
    buildShape: buildShape,
    shapeOf: shapeOf,
    toWorld: toWorld,
    handleWorld: handleWorld,
    circleRect: circleRect,
    angleDiff: angleDiff,
    wrapAngle: wrapAngle,
    pointInRect: pointInRect,
    goalConditions: goalConditions,
    makeRng: makeRng,
    placedRects: placedRects,
    rebuildWalls: rebuildWalls,
    levelItems: levelItems, levelStarts: levelStarts, levelGoals: levelGoals, levelSolutions: levelSolutions,
    // 吊り上げ（hoist.js）が使い回す内部の関数
    internal: {
      charge: charge, logAccident: logAccident, nearestHandleOwner: nearestHandleOwner, collideItem: collideItem,
      registerHit: registerHit, updateSlosh: updateSlosh, updateProps: updateProps, updateDebris: updateDebris,
      dropItem: dropItem, integrateItem: integrateItem, itemTouchesCircle: itemTouchesCircle, NO_INPUT: NO_INPUT
    }
  };
})();
