/*
 * sim.js — ルール本体（DOM・時計・Math.random・三角関数を使わない、決定的なロジック）
 *
 *   var s = Sim.createMatch(config);
 *   Sim.step(s, inputs, events);   // 1 tick 進める
 *
 * - inputs[p] = { hx, hy, btn }。hx, hy は手の目標（mm の整数、自分のチームから見た値）。
 *   サーブ・滞空で打つ側のときは hx = ねらい q × 1000。btn は C.BTN（押した tick だけ）。
 * - state は数値と配列だけ。JSON で丸ごと複製できる。
 * - ボールの位置（s.ball）はチーム0から見た値。チーム1は x と z の符号を反転して読む。
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C;
  var PH = C.PHASE, K = C.KIND, G = C.GRADE;
  var PLAYERS = 3;
  // s.path（ボールの通り道）の並び。VIA は「z が 0 のときの x」を使うかどうか
  var X0 = 0, Y0 = 1, Z0 = 2, X1 = 3, Y1 = 4, Z1 = 5, PEAK = 6, VIA = 7, VIA_X = 8;

  // ---- 乱数（mulberry32）。状態は配列の1要素に置く ----
  function nextRandom(arr, i) {
    arr[i] = (arr[i] + 0x6D2B79F5) | 0;
    var a = arr[i];
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }
  function randInt(arr, i, n) { return nextRandom(arr, i) % n; }
  function randRange(s, lo, hi) { return lo + (hi - lo) * randInt(s.rng, 0, 1001) / 1000; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /** config: { seed, mode, speedPct, cpuLevel:[P1,P2,3人目] (-1＝人間), easy, firstServer } */
  function createMatch(config) {
    var coop = config.mode === C.MODE.COOP, seed = config.seed | 0, p;
    var s = {
      mode: coop ? C.MODE.COOP : C.MODE.VERSUS, speedPct: config.speedPct || 100, easy: config.easy ? 1 : 0,
      teamOf: coop ? [0, 0, 1] : [0, 1, -1],
      cpuLevel: (config.cpuLevel || [-1, -1, coop ? 1 : -1]).slice(),
      t: 0, seq: 0, phase: PH.SERVE, t0: 0, at: 0,
      team: 0,                          // サーブ・攻撃中のチーム。FLIGHT では受けるチーム
      server: 0, turn: 0,               // turn: 協力で後ろの人（点ごとに交代）
      kind: 0, q: 0, tx: 0, ty: 1, dur: 0,   // 飛んでいる球。tx, ty は守る側から見た届く場所
      grade: 0, tossX: 0,
      hand: [], trail: [], aim: [0, 0, 0], kbd: [0, 0, 0],
      jumped: [0, 0, 0],
      blockers: [],                     // {p: 人の番号か -1, slot: 0＝相棒 1＝セッター 2＝本人, x, v, m}
      ball: [0, 0, 0], vel: [0, 0, 0], path: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      score: [0, 0], points: 0, cross: 0, longest: 0, winner: -1, pointTeam: -1, why: '', bounce: 0, pendServe: 0,
      receives: [0, 0, 0], aPass: [0, 0, 0], kills: [0, 0, 0], blocks: [0, 0, 0],
      hist: [[], []],                   // チームごとの、最近の打球のねらい（見えている情報）
      rng: [seed], cpuRng: [seed ^ 0x1234567, seed ^ 0x2345678, seed ^ 0x3456789], cpu: [{ seq: -1 }, { seq: -1 }, { seq: -1 }]
    };
    for (p = 0; p < PLAYERS; p++) { s.hand.push([0, C.HAND_HOME_Y]); s.trail.push(newTrail()); }
    beginServe(s, config.firstServer !== undefined ? config.firstServer : randInt(s.rng, 0, 2));
    updateBall(s);
    return s;
  }
  function newTrail() { var a = []; for (var i = 0; i <= C.SPEED_SPAN; i++) a.push(0, C.HAND_HOME_Y); return a; }

  // ---- 問い合わせ（描画・CPU からも使う）----
  /** そのチームの「本人」（受けて打つ人） */
  function mainOf(s, team) { return s.mode === C.MODE.COOP ? (team === 0 ? s.turn : 2) : team; }
  /** 協力の「前の人」。いなければ -1 */
  function frontOf(s, team) { return s.mode === C.MODE.COOP && team === 0 ? 1 - s.turn : -1; }
  function isHumanTeam(s, team) { return s.cpuLevel[mainOf(s, team)] < 0; }

  /** いまの役目: serve / ready / receive / jump / block / run / toss / spike / front / wait */
  function roleOf(s, p) {
    var team = s.teamOf[p];
    if (team < 0) return 'wait';
    var mine = team === s.team, front = frontOf(s, team) === p;
    switch (s.phase) {
      case PH.SERVE: return front ? 'front' : mine ? 'serve' : 'ready';
      case PH.FLIGHT: return !mine ? 'wait' : front || s.jumped[p] ? 'front' : 'receive';
      case PH.PASS: return mine ? (front ? 'toss' : 'run') : (front || s.jumped[p] ? 'jump' : 'ready');
      case PH.TOSS: return mine ? (front ? 'front' : 'run') : (front || s.jumped[p] ? 'jump' : 'ready');
      case PH.HANG: return mine ? (front ? 'front' : 'spike') : (front || s.jumped[p] ? 'block' : 'ready');
      default: return 'wait';
    }
  }
  /** いま「跳ぶ」を選べるか（協力では、前の人が必ず跳ぶので選ばない） */
  function canJump(s, p) {
    var team = s.teamOf[p];
    return team >= 0 && team !== s.team && (s.phase === PH.PASS || s.phase === PH.TOSS) && mainOf(s, team) === p && frontOf(s, team) < 0 && !s.jumped[p];
  }
  function handSpeed(s, p) {
    var tr = s.trail[p], n = tr.length, dx = tr[n - 2] - tr[0], dy = tr[n - 1] - tr[1];
    return Math.sqrt(dx * dx + dy * dy) * C.TICK_RATE / C.SPEED_SPAN;
  }
  /** 手と届く場所の距離（キー操作なら補正ずみ） */
  function handDistance(s, p, x, y) {
    var dx = s.hand[p][0] - x, dy = s.hand[p][1] - y, d = Math.sqrt(dx * dx + dy * dy);
    return s.kbd[p] ? d * C.KBD_ASSIST : d;
  }
  /** 打った時刻の、滞空の中での割合（0〜1） */
  function hangRate(s) { return (s.t - s.t0) / Math.max(1, s.at - s.t0); }
  function isSweet(s) { var r = hangRate(s); return r >= C.SWEET[0] && r <= C.SWEET[1]; }
  /** ねらい q の打球がブロックに当たるか: 0＝抜ける 1＝ワンタッチ 2＝どシャット。当たったブロックは out[0] に */
  function blockResult(s, q, out) {
    var cx = -C.CROSS_X * q, best = 0;
    for (var i = 0; i < s.blockers.length; i++) {
      var b = s.blockers[i], d = Math.abs(b.x - cx);
      var r = d <= C.BLOCK_SHUT * b.m ? 2 : d <= C.BLOCK_TOUCH * b.m ? 1 : 0;
      if (r > best) { best = r; if (out) out[0] = b; }
    }
    return best;
  }

  // ---- 時間 ----
  /** toTeam: その時間に「急がされる」側のチーム。ひとり用の最初の2点は、人の側だけゆっくり */
  function duration(s, base, toTeam, strong) {
    var pct = s.speedPct;
    if (s.easy && s.points < C.EASY_POINTS && isHumanTeam(s, toTeam)) pct = pct * C.EASY_PCT / 100;
    if (strong) pct = pct * (100 - Math.min(C.RALLY_SPEEDUP_MAX, C.RALLY_SPEEDUP * Math.max(0, s.cross - C.RALLY_SPEEDUP_FROM))) / 100;
    return Math.round(base * pct / 100);
  }
  function strongFlight(s, atk) {
    var lv = s.cpuLevel[mainOf(s, atk)];
    if (lv >= 0) return C.CPU[lv].flight - (s.mode === C.MODE.COOP ? C.COOP_FLIGHT_CUT : 0);
    return isHumanTeam(s, 1 - atk) ? C.STRONG_FLIGHT : C.STRONG_FLIGHT_VS_CPU;
  }

  // ---- 場面の切替 ----
  function enter(s, phase, team, ticks) {
    s.phase = phase; s.team = team; s.t0 = s.t; s.at = s.t + ticks; s.dur = ticks; s.seq++;
  }
  /** team から見た2点を結ぶ通り道。viaX はネット（z=0）を越えるときの x */
  function setPath(s, team, x0, y0, z0, x1, y1, z1, peak, viaX) {
    var m = team === 0 ? 1 : -1, p = s.path;
    p[X0] = x0 * m; p[Y0] = y0; p[Z0] = z0 * m; p[X1] = x1 * m; p[Y1] = y1; p[Z1] = z1 * m; p[PEAK] = peak;
    p[VIA] = viaX === undefined ? 0 : 1; p[VIA_X] = viaX === undefined ? 0 : viaX * m;
  }
  function pathAt(p, k, out) {
    out[2] = p[Z0] + (p[Z1] - p[Z0]) * k;
    out[1] = p[Y0] + (p[Y1] - p[Y0]) * k + 4 * p[PEAK] * k * (1 - k);
    if (p[VIA]) {
      var kn = p[Z0] / (p[Z0] - p[Z1]);
      out[0] = k < kn ? p[X0] + (p[VIA_X] - p[X0]) * k / kn : p[VIA_X] + (p[X1] - p[VIA_X]) * (k - kn) / (1 - kn);
    } else out[0] = p[X0] + (p[X1] - p[X0]) * k;
    return out;
  }

  function beginServe(s, team) {
    s.server = team; s.cross = 0; s.jumped = [0, 0, 0]; s.blockers = [];
    enter(s, PH.SERVE, team, C.SERVE_TIMEOUT);
  }

  /** ボールを defTeam へ飛ばす */
  function launch(s, defTeam, kind, q, ticks) {
    var atk = 1 - defTeam, R = C.TARGET_Y[kind];
    s.kind = kind; s.q = q;
    s.ty = Math.round(randRange(s, R[0], R[1]) * 1000) / 1000;
    s.tx = kind === K.TOUCH || kind === K.CHANCE ? Math.round(randRange(s, -C.TOUCH_X, C.TOUCH_X) * 1000) / 1000 : -C.REACH_X * q;
    s.cross++;
    if (s.cross > s.longest) s.longest = s.cross;
    enter(s, PH.FLIGHT, defTeam, ticks);
    var m = atk === 0 ? 1 : -1, bx = s.ball[0] * m, by = s.ball[1], bz = s.ball[2] * m;
    if (kind === K.SERVE) { bx = C.SERVE_POS[0]; by = C.SERVE_POS[1]; bz = C.SERVE_POS[2]; }
    if (kind === K.TOUCH) { bx = C.CROSS_X * q; by = 2.55; bz = -0.02; }
    setPath(s, atk, bx, by, bz, -s.tx, s.ty, -C.HAND_Z, C.PEAK[kind],
      kind === K.STRONG || kind === K.WEAK || kind === K.FEINT ? C.CROSS_X * q : undefined);
  }

  function doServe(s, ev) {
    var p = mainOf(s, s.team), q = s.pendServe ? s.aim[p] : 0;
    ev.push({ type: 'serve', team: s.team, player: p });
    launch(s, 1 - s.team, K.SERVE, q, duration(s, C.SERVE_FLIGHT, 1 - s.team));
  }

  function resolveReceive(s, ev) {
    var team = s.team, p = mainOf(s, team), auto = s.jumped[p] ? 1 : 0, grade, d = 0, fast = 0;
    if (auto) {
      if (randInt(s.rng, 0, 100) >= C.AUTO_RECEIVE[s.kind]) return miss(s, -1, 9, ev);
      grade = randInt(s.rng, 0, 100) < C.AUTO_B_PCT ? G.B : G.C;
    } else {
      d = handDistance(s, p, s.tx, s.ty);
      s.receives[p]++;
      if (d > C.GRADE_DIST[2]) return miss(s, p, d, ev);
      grade = d <= C.GRADE_DIST[0] ? G.A : d <= C.GRADE_DIST[1] ? G.B : G.C;
      fast = handSpeed(s, p) > C.STILL_SPEED ? 1 : 0;
      if (grade === G.A && fast) grade = G.B;
      if (grade === G.A) s.aPass[p]++;
    }
    s.grade = grade; s.jumped = [0, 0, 0]; s.blockers = [];
    ev.push({ type: 'receive', team: team, player: auto ? -1 : p, grade: grade, kind: s.kind, auto: auto, fast: fast, dist: d, x: s.tx, y: s.ty });
    enter(s, PH.PASS, team, duration(s, C.PASS_TICKS[grade], team));
    var front = frontOf(s, team) >= 0, to = front ? C.COOP_TOSS_POS : C.SET_POS;
    s.tossX = front ? Math.round(randRange(s, -C.COOP_TOSS_X, C.COOP_TOSS_X) * 1000) / 1000 : 0;
    setPath(s, team, s.tx, s.ty, C.HAND_Z, to[0] + s.tossX, to[1], to[2], C.PASS_PEAK[grade]);
  }

  function miss(s, p, d, ev) {
    var atk = 1 - s.team, a = mainOf(s, atk);
    if (s.kind !== K.SERVE) s.kills[a]++;
    ev.push({ type: 'miss', team: s.team, player: p, dist: d, kind: s.kind, x: s.tx, y: s.ty });
    var pa = s.path, n = Math.max(1, s.dur);
    s.vel = [(pa[X1] - pa[X0]) / n, (pa[Y1] - pa[Y0] - 4 * pa[PEAK]) / n, (pa[Z1] - pa[Z0]) / n];
    if (pa[VIA]) s.vel[0] = (pa[X1] - pa[VIA_X]) / n * 1.42 * 0.95;
    scorePoint(s, atk, s.kind === K.SERVE ? 'ace' : s.kind === K.TOUCH ? 'touch' : 'kill', ev);
  }

  function beginToss(s, ev) {
    var f = frontOf(s, s.team), tg = -1;
    if (f >= 0) {
      var d = handDistance(s, f, s.tossX, 1.0);
      tg = d <= C.TOSS_DIST[0] ? G.A : d <= C.TOSS_DIST[1] ? G.B : G.C;
      if (tg > s.grade) s.grade = tg;
    }
    ev.push({ type: 'toss', team: s.team, player: f, grade: tg });
    var from = f >= 0 ? C.COOP_TOSS_POS : C.SET_POS, h = C.HIT;
    enter(s, PH.TOSS, s.team, duration(s, C.TOSS_TICKS[s.grade], s.team));
    setPath(s, s.team, from[0] + s.tossX, from[1], from[2], h[0], h[1], h[2], C.TOSS_PEAK[s.grade]);
  }

  function beginHang(s, ev) {
    var def = 1 - s.team, m = mainOf(s, def), f = frontOf(s, def), lv = s.cpuLevel[m], i;
    var who = f >= 0 ? f : s.jumped[m] ? m : -1, two = s.grade > G.A;
    var drift = (lv >= 0 ? C.CPU[lv].drift : C.HUMAN_PARTNER_DRIFT) * (randInt(s.rng, 0, 2) ? 1 : -1);
    var pair = C.BLOCK_PAIRS[randInt(s.rng, 0, 3)], side = randInt(s.rng, 0, 2), one = C.BLOCK_SINGLE[randInt(s.rng, 0, 3)];
    s.blockers = [];
    if (who >= 0) { s.hand[who] = [0, C.HAND_HOME_Y]; s.trail[who] = newTrail(); }
    s.blockers.push({ p: who, slot: who >= 0 ? 2 : 0, x: who >= 0 ? 0 : two ? pair[0] : one, v: who >= 0 ? 0 : drift, m: who >= 0 ? C.BLOCK_MAIN_WIDTH : 1 });
    if (two) s.blockers.push({ p: -1, slot: 1, x: who >= 0 ? pair[side] : pair[1], v: drift, m: s.grade === G.B ? C.BLOCK_B_WIDTH : 1 });
    enter(s, PH.HANG, s.team, duration(s, C.HANG_TICKS[s.grade], s.team));
    s.aim[mainOf(s, s.team)] = 0;
    ev.push({ type: 'hang', team: s.team, grade: s.grade, blocks: s.blockers.length });
    for (i = 0; i < 3; i++) s.vel[i] = 0;
  }
  function moveBlockers(s) {
    for (var i = 0; i < s.blockers.length; i++) {
      var b = s.blockers[i];
      if (b.p >= 0) b.x = s.hand[b.p][0]; else b.x = clamp(b.x + b.v / C.TICK_RATE, -0.6, 0.6);
    }
  }

  function doSpike(s, btn, ev) {
    var atk = s.team, def = 1 - atk, p = mainOf(s, atk), q = btn ? s.aim[p] : 0;
    var kind = !btn ? K.CHANCE : btn & C.BTN.FEINT ? K.FEINT : isSweet(s) ? K.STRONG : K.WEAK;
    var hit = [null], r = 0;
    if ((kind === K.STRONG || kind === K.WEAK) && s.t - s.t0 >= C.BLOCK_RISE) r = blockResult(s, q, hit);
    if (btn) { s.hist[atk].push(q); if (s.hist[atk].length > C.HISTORY) s.hist[atk].shift(); }
    ev.push({ type: 'spike', team: atk, player: p, kind: kind, q: q, block: r });
    if (r === 2) {
      var b = hit[0], m = atk === 0 ? 1 : -1;
      s.kind = kind; s.q = q;
      s.ball = [C.CROSS_X * q * m, 2.55, -0.08 * m];
      s.vel = [q * 0.006 * m, -0.035, -0.04 * m];
      if (b.p >= 0) s.blocks[b.p]++;
      ev.push({ type: 'stuff', team: def, player: b.p, x: b.x });
      scorePoint(s, def, 'stuff', ev);
      return;
    }
    if (r === 1) {
      ev.push({ type: 'touch', team: def, player: hit[0].p, x: hit[0].x });
      launch(s, def, K.TOUCH, q, duration(s, C.TOUCH_FLIGHT, def));
      return;
    }
    var base = kind === K.STRONG ? strongFlight(s, atk) : kind === K.CHANCE ? C.CHANCE_FLIGHT : C.SOFT_FLIGHT;
    launch(s, def, kind, q, duration(s, base, def, kind === K.STRONG));
  }

  function scorePoint(s, team, why, ev) {
    s.pointTeam = team; s.why = why; s.points++; s.score[team]++;
    var a = s.score[team], b = s.score[1 - team];
    if ((a >= C.WIN_POINTS && a - b >= 2) || a >= C.POINT_CAP) s.winner = team;
    ev.push({ type: 'point', team: team, why: why, rally: s.cross, match: s.winner >= 0 ? 1 : 0 });
    enter(s, PH.POINT, s.team, C.POINT_WAIT);
  }

  // ---- 手の移動 ----
  function moveHand(s, p, input) {
    var h = s.hand[p], tr = s.trail[p], role = roleOf(s, p), i;
    s.kbd[p] = input.btn & C.BTN.KBD ? 1 : 0;
    var gx, gy, v = C.HAND_SPEED;
    if (role === 'spike' || role === 'serve') {
      s.aim[p] = clamp(input.hx / 1000, -1, 1);
      gx = 0; gy = C.HAND_HOME_Y;
    } else if (role === 'block') {
      gx = clamp(input.hx / 1000, -C.BLOCK_X, C.BLOCK_X); gy = C.HAND_HOME_Y; v = C.BLOCK_HAND_SPEED;
    } else {
      gx = clamp(input.hx / 1000, -C.HAND_X, C.HAND_X); gy = clamp(input.hy / 1000, C.HAND_Y_MIN, C.HAND_Y_MAX);
    }
    var dx = gx - h[0], dy = gy - h[1], d = Math.sqrt(dx * dx + dy * dy), lim = v / C.TICK_RATE;
    if (d > lim) { dx = dx * lim / d; dy = dy * lim / d; }
    h[0] += dx; h[1] += dy;
    for (i = 0; i < tr.length - 2; i++) tr[i] = tr[i + 2];
    tr[i] = h[0]; tr[i + 1] = h[1];
  }

  // ---- ボール ----
  function updateBall(s) {
    var b = s.ball, m = s.team === 0 ? 1 : -1, v = s.vel;
    switch (s.phase) {
      case PH.SERVE: b[0] = C.SERVE_POS[0]; b[1] = 1.15; b[2] = (C.SERVE_POS[2] + 0.25) * m; break;
      case PH.FLIGHT: case PH.PASS: case PH.TOSS: pathAt(s.path, Math.min(1, (s.t - s.t0) / Math.max(1, s.at - s.t0)), b); break;
      case PH.HANG: b[0] = C.HIT[0]; b[1] = C.HIT[1] - C.HANG_DROP * hangRate(s); b[2] = C.HIT[2] * m; break;
      case PH.POINT:
        v[1] -= C.GRAVITY;
        b[0] += v[0]; b[1] += v[1]; b[2] += v[2];
        if (b[1] < C.BALL_R && v[1] < 0) { b[1] = C.BALL_R; var soft = v[1] > -0.03; v[1] = soft ? 0 : -v[1] * 0.55; v[0] *= soft ? 0.97 : 0.75; v[2] *= soft ? 0.97 : 0.75; if (!soft) s.bounce++; }
        if (b[2] > 10 || b[2] < -10) { b[2] = clamp(b[2], -10, 10); v[2] = -v[2] * 0.4; }
        break;
    }
  }

  // ---- 1 tick ----
  function step(s, inputs, ev) {
    if (s.phase === PH.OVER) return;
    var p, hit = 0, jump = [0, 0, 0], bounces = s.bounce;
    s.t++;
    // ① 全員の手
    for (p = 0; p < PLAYERS; p++) if (s.teamOf[p] >= 0) moveHand(s, p, inputs[p]);
    if (s.phase === PH.HANG) moveBlockers(s);
    // ② 全員のボタン（受け付けるだけ）
    s.pendServe = 0;
    for (p = 0; p < PLAYERS; p++) {
      if (s.teamOf[p] < 0) continue;
      var btn = inputs[p].btn & (C.BTN.ACT | C.BTN.FEINT);
      if (!btn) continue;
      var role = roleOf(s, p);
      if (role === 'spike') hit = btn;
      else if (role === 'serve' && s.t - s.t0 > C.SERVE_GUARD) s.pendServe = 1;
      else if (btn & C.BTN.ACT && canJump(s, p)) jump[p] = 1;
    }
    for (p = 0; p < PLAYERS; p++) if (jump[p]) { s.jumped[p] = 1; ev.push({ type: 'commit', player: p, team: s.teamOf[p] }); }
    // ③ 打撃と到着 ④ 時間切れ
    var due = s.t >= s.at;
    switch (s.phase) {
      case PH.SERVE: if (s.pendServe || due) doServe(s, ev); break;
      case PH.FLIGHT: if (due) { updateBall(s); resolveReceive(s, ev); } break;
      case PH.PASS: if (due) beginToss(s, ev); break;
      case PH.TOSS: if (due) beginHang(s, ev); break;
      case PH.HANG: if (hit || due) doSpike(s, hit, ev); break;
      case PH.POINT:
        if (!due) break;
        if (s.winner >= 0) { s.phase = PH.OVER; ev.push({ type: 'over', team: s.winner }); return; }
        if (s.mode === C.MODE.COOP) s.turn = 1 - s.turn;
        s.bounce = 0;
        beginServe(s, s.pointTeam);
        break;
    }
    updateBall(s);
    if ((s.bounce) > bounces) ev.push({ type: 'floor', n: s.bounce, x: s.ball[0], z: s.ball[2] });
  }

  MV.Sim = {
    createMatch: createMatch, step: step, roleOf: roleOf, mainOf: mainOf, frontOf: frontOf, canJump: canJump, handSpeed: handSpeed,
    handDistance: handDistance, hangRate: hangRate, isSweet: isSweet, blockResult: blockResult, pathAt: pathAt, isHumanTeam: isHumanTeam,
    randInt: randInt, clamp: clamp, PLAYERS: PLAYERS
  };
})(typeof window !== 'undefined' ? window : globalThis);
