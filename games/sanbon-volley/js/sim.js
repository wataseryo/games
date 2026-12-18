/*
 * sim.js — ルール本体（DOM も乱数も時計も使わない、決定的なロジック）
 *
 *   var s = Sim.createMatch(config);
 *   Sim.step(s, inputs, events);   // 1 tick 進める
 *
 * - inputs = [P1, P2, CPU(協力のとき)]。値は 0＝なし / 1＝上 / 2＝中 / 3＝下（押した瞬間だけ）
 * - state は数値と配列だけ。JSON でも丸ごと複製できる
 * - 入力の効果は「全員ぶん受け付けてから」まとめて解決するので、P1 と P2 で有利不利が出ない
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley, C = SV.C;
  var PH = C.PHASE, K = C.KIND, G = C.GRADE, RS = C.REASON;
  var PLAYERS = 3;

  // ---- 乱数（mulberry32）。状態は配列の1要素に置く ----
  function nextRandom(arr, i) {
    arr[i] = (arr[i] + 0x6D2B79F5) | 0;
    var a = arr[i];
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** 0 以上 n 未満の整数 */
  function randInt(arr, i, n) { return nextRandom(arr, i) % n; }

  /**
   * config: { seed, mode, speedPct, practice, cpuLevel:[P1,P2,3人目] (-1＝人間) }
   */
  function createMatch(config) {
    var coop = config.mode === C.MODE.COOP;
    var seed = config.seed | 0;
    var s = {
      mode: config.mode, speedPct: config.speedPct || 100, practice: config.practice ? 1 : 0,
      teamOf: config.teamOf || (coop ? [0, 0, 1] : [0, 1, -1]),
      cpuLevel: (config.cpuLevel || [-1, -1, coop ? 1 : -1]).slice(),

      t: 0, seq: 0, phase: PH.SERVE,
      t0: 0, at: 0,           // 場面の始まりと、ボールが届く（打点になる）tick
      team: 0,                // 次に触るチーム
      server: 0, serveTurn: 0, servedOnce: 0,
      kind: 0, fromLane: 1, lane: 1, hard: 0, hitLate: 0,
      grade: 0, tossPick: -1, tossLane: 1,
      receiver: -1, spiker: -1, lastToucher: -1,
      claim: -1, claimGrade: 0, claimTick: 0, bump: 0,  // 届く前に確定したレシーブ
      pressed: 0, missReason: 0, whiffed: [0, 0, 0], lockUntil: [0, 0, 0],
      spikeKind: -1, spikeLane: 1,
      block: [-1, -1, -1], blockAt: [0, 0, 0],

      score: [0, 0], crossings: 0, longest: 0, points: 0,
      winner: -1, pointTeam: -1, reason: 0,
      aPass: [0, 0, 0], receives: [0, 0, 0], kills: [0, 0, 0], blocks: [0, 0, 0],
      covers: 0, bumps: 0, omiai: 0,

      atkHist: [[], []],      // チームごとの、最近の攻撃の種類（KIND。ストレートの強打・弱打なら +10）
      targetHist: [[], []],   // チームごとの、最近打ち込んだ列（公開情報）
      tossHist: [[], []],
      rng: [seed],
      cpuRng: [seed ^ 0x1234567, seed ^ 0x2345678, seed ^ 0x3456789],
      cpu: [[-1, 0, 0, 0], [-1, 0, 0, 0], [-1, 0, 0, 0]]
    };
    var first = randInt(s.rng, 0, 2);
    if (config.firstServer !== undefined) first = config.firstServer;
    beginServe(s, first);
    return s;
  }

  // ---- 問い合わせ（描画・CPU からも使う）----
  function serverPlayer(s) {
    if (s.mode === C.MODE.COOP) return s.server === 0 ? s.serveTurn : 2;
    return s.server;
  }
  function tosser(s) {
    if (s.mode === C.MODE.COOP && s.team === 0) return 1 - s.receiver;
    return s.receiver;
  }
  function isCoopTeam(s, team) { return s.mode === C.MODE.COOP && team === 0; }

  /** いまの役目: 'serve' 'receive' 'toss' 'spike' 'block' 'ready'（相手のサーブ待ち）'leave'（相棒にまかせる）'wait' */
  function roleOf(s, p) {
    var team = s.teamOf[p];
    if (team < 0) return 'wait';
    var mine = team === s.team;
    switch (s.phase) {
      case PH.SERVE: return !mine ? 'ready' : (serverPlayer(s) === p ? 'serve' : 'leave');
      case PH.FLIGHT: return mine ? 'receive' : 'wait';
      case PH.PASS: return !mine ? 'block' : (tosser(s) === p ? 'toss' : 'leave');
      case PH.TOSS: return !mine ? 'block' : (s.spiker === p ? 'spike' : 'leave');
      default: return 'wait';
    }
  }
  function blockReady(s, p) { return s.block[p] >= 0 && s.t - s.blockAt[p] >= C.BLOCK_READY; }
  function receiveWindow(s) { return s.hard ? C.RECEIVE_WINDOW_HARD : C.RECEIVE_WINDOW_SOFT; }

  /** 速さの設定と、ラリーの加速を掛けた時間 */
  function duration(s, base, isSpike) {
    var cut = 0;
    if (isSpike) cut = Math.min(C.RALLY_SPEEDUP_MAX, C.RALLY_SPEEDUP * Math.max(0, s.crossings - C.RALLY_SPEEDUP_FROM));
    return Math.round(base * s.speedPct * (100 - cut) / 10000);
  }

  // ---- 場面の切替 ----
  function enter(s, phase, team, ticks) {
    s.phase = phase; s.team = team; s.t0 = s.t; s.at = s.t + ticks; s.seq++;
  }

  function beginServe(s, team) {
    s.server = team;
    s.crossings = 0; s.receiver = -1; s.spiker = -1; s.lastToucher = -1; s.claim = -1;
    s.block = [-1, -1, -1];
    if (team === 0 && s.mode === C.MODE.COOP) {
      if (s.servedOnce) s.serveTurn = 1 - s.serveTurn;
      s.servedOnce = 1;
    }
    enter(s, PH.SERVE, team, C.SERVE_TIMEOUT);
  }

  /** ボールを defTeam のコートの lane へ飛ばす */
  function launch(s, defTeam, kind, fromLane, lane, ticks) {
    s.kind = kind; s.fromLane = fromLane; s.lane = lane;
    s.hard = kind === K.STRONG ? 1 : 0;
    s.claim = -1; s.bump = 0; s.pressed = 0; s.missReason = 0;
    s.whiffed = [0, 0, 0];
    enter(s, PH.FLIGHT, defTeam, ticks);
  }

  function countCrossing(s) {
    s.crossings++;
    if (s.crossings > s.longest) s.longest = s.crossings;
  }

  function doServe(s, lane, ev) {
    var p = serverPlayer(s);
    s.lastToucher = p;
    countCrossing(s);
    launch(s, 1 - s.server, K.SERVE, 1, lane, duration(s, C.SERVE_FLIGHT, false));
    ev.push({ type: 'serve', player: p, team: s.server, lane: lane });
  }

  function resolveReceive(s, ev) {
    var p = s.claim, team = s.team;
    s.grade = s.claimGrade;
    s.receiver = p; s.lastToucher = p;
    s.receives[p]++;
    if (s.grade === G.A) s.aPass[p]++;
    var cover = 0, i;
    for (i = 0; i < PLAYERS; i++) if (i !== p && s.teamOf[i] === team && s.whiffed[i]) cover = 1;
    if (cover) s.covers++;
    ev.push({ type: 'receive', player: p, team: team, lane: s.lane, grade: s.grade, hard: s.hard, bump: s.bump, cover: cover,
      late: s.claimTick > s.at ? 1 : 0, kind: s.kind });
    s.hitLate = Math.max(0, s.t - s.at);
    s.tossPick = -1; s.claim = -1;
    s.block = [-1, -1, -1];
    enter(s, PH.PASS, team, duration(s, C.PASS_TICKS[s.grade], false));
  }

  function beginToss(s, ev) {
    var pick = s.tossPick;
    if (pick < 0) pick = s.grade === G.C ? C.LANE.UP : C.LANE.MID;
    s.tossLane = pick;
    s.lastToucher = tosser(s);
    s.spiker = s.receiver;
    s.spikeKind = -1;
    pushHistory(s.tossHist[s.team], pick);
    enter(s, PH.TOSS, s.team, duration(s, C.TOSS_TICKS[s.grade], false));
    ev.push({ type: 'toss', team: s.team, lane: pick, grade: s.grade });
  }

  function pushHistory(h, lane) {
    h.push(lane);
    if (h.length > C.HISTORY) h.shift();
  }

  /** 打つ瞬間。ブロックの判定もここ */
  function resolveSpike(s, ev) {
    var atk = s.team, def = 1 - atk, kind = s.spikeKind, lane = s.spikeLane, from = s.tossLane, i;
    s.hitLate = Math.max(0, s.t - s.at);
    s.lastToucher = s.spiker;
    pushHistory(s.targetHist[atk], lane);
    pushHistory(s.atkHist[atk], kind + (lane === from ? 10 : 0));

    // ブロック：打った列にいて、まっすぐ打たれたときだけ
    var ready = -1, partial = -1;
    if (lane === from && (kind === K.STRONG || kind === K.WEAK)) {
      for (i = PLAYERS - 1; i >= 0; i--) {
        if (s.teamOf[i] !== def || s.block[i] !== from) continue;
        if (blockReady(s, i)) ready = i; else partial = i;
      }
    }
    ev.push({ type: 'spike', player: s.spiker, team: atk, kind: kind, from: from, lane: lane, late: s.hitLate });
    if (ready >= 0) {
      s.blocks[ready]++;
      s.kind = kind; s.fromLane = from; s.lane = lane;
      ev.push({ type: 'stuff', player: ready, team: def, lane: from });
      scorePoint(s, def, RS.SHUTOUT, ev);
      return;
    }
    countCrossing(s);
    if (partial >= 0) {
      launch(s, def, K.TOUCH, from, C.LANE.MID, duration(s, C.ONETOUCH_FLIGHT, false));
      ev.push({ type: 'onetouch', player: partial, team: def, lane: from });
      return;
    }
    var diff = Math.abs(lane - from);
    var base = kind === K.STRONG ? C.SPIKE_FLIGHT[diff] : kind === K.FEINT ? C.FEINT_FLIGHT : kind === K.WEAK ? C.WEAK_FLIGHT : C.CHANCE_FLIGHT;
    launch(s, def, kind, from, lane, duration(s, base, true));
  }

  function resolveMiss(s, ev) {
    var atk = 1 - s.team, i;
    var reason = s.pressed ? s.missReason : RS.OMIAI;
    if (reason === RS.OMIAI && s.team === 0) s.omiai++;
    if (s.spiker >= 0 && s.teamOf[s.spiker] === atk) s.kills[s.spiker]++;
    if (s.mode === C.MODE.VERSUS) for (i = 0; i < 2; i++) if (s.teamOf[i] === s.team) s.receives[i]++;
    ev.push({ type: 'miss', team: s.team, lane: s.lane, reason: reason, kind: s.kind });
    scorePoint(s, atk, reason, ev);
  }

  function scorePoint(s, team, reason, ev) {
    var a, b;
    s.pointTeam = team; s.reason = reason; s.points++;
    if (!s.practice) {
      s.score[team]++;
      a = s.score[team]; b = s.score[1 - team];
      if ((a >= C.WIN_POINTS && a - b >= 2) || a >= C.POINT_CAP) s.winner = team;
    }
    ev.push({ type: 'point', team: team, reason: reason, rally: s.crossings, match: s.winner >= 0 ? 1 : 0 });
    enter(s, PH.POINT, s.team, C.POINT_WAIT);
  }

  // ---- 入力 ----
  function press(s, p, lane, ev) {
    var team = s.teamOf[p];
    if (team < 0) return;
    switch (s.phase) {
      case PH.SERVE:
        if (team === s.team && serverPlayer(s) === p && s.t - s.t0 > C.SERVE_GUARD) doServe(s, lane, ev);
        break;
      case PH.FLIGHT: if (team === s.team) pressReceive(s, p, lane, ev); break;
      case PH.PASS:
        if (team !== s.team) pressBlock(s, p, lane, ev);
        else if (tosser(s) === p) pressToss(s, lane);
        break;
      case PH.TOSS:
        if (team !== s.team) pressBlock(s, p, lane, ev);
        else if (s.spiker === p) pressSpike(s, p, lane, ev);
        break;
    }
  }

  function pressReceive(s, p, lane, ev) {
    if (s.t - s.t0 <= C.RECEIVE_GUARD || s.t < s.lockUntil[p]) return;
    var d = s.t - s.at;
    if (s.claim >= 0) {
      // 相棒がもう確定している → ごっつん（同じ tick の外れた押下は、ふつうの空振りにする）
      if (p === s.claim || s.bump) return;
      if (s.claimTick === s.t && (lane !== s.lane || d < receiveWindow(s)[G.C][0])) return whiff(s, p, lane, ev);
      s.bump = 1; s.bumps++;
      s.claimGrade = G.C;
      ev.push({ type: 'bump', team: s.team, lane: s.lane });
      return;
    }
    var w = receiveWindow(s);
    if (lane !== s.lane || d < w[G.C][0]) return whiff(s, p, lane, ev);
    s.pressed = 1;
    s.claim = p; s.claimTick = s.t;
    s.claimGrade = G.C;
    if (d >= w[G.B][0] && d <= w[G.B][1]) s.claimGrade = G.B;
    if (d >= w[G.A][0] && d <= w[G.A][1]) s.claimGrade = G.A;
    ev.push({ type: 'claim', player: p, team: s.team, lane: lane });
  }
  function whiff(s, p, lane, ev) {
    s.pressed = 1;
    s.missReason = lane !== s.lane ? C.REASON.WRONG_LANE : C.REASON.EARLY;
    s.whiffed[p] = 1;
    s.lockUntil[p] = s.t + C.WHIFF_LOCK;
    ev.push({ type: 'whiff', player: p, team: s.team, lane: lane, reason: s.missReason });
  }

  function pressToss(s, lane) {
    if (isCoopTeam(s, s.team) && s.t - s.t0 < C.COOP_TOSS_GUARD) return;
    if (s.grade === G.C && lane === C.LANE.MID) return;
    s.tossPick = lane;   // イベントは出さない（選んだことを画面に出さない決まり）
  }

  function pressBlock(s, p, lane, ev) {
    if (s.block[p] === lane) return;
    s.block[p] = lane; s.blockAt[p] = s.t;
    var i, dup = 0;
    for (i = 0; i < PLAYERS; i++) if (i !== p && s.teamOf[i] === s.teamOf[p] && s.block[i] === lane) dup = 1;
    ev.push({ type: 'block', player: p, team: s.teamOf[p], lane: lane, dup: dup });
  }

  function pressSpike(s, p, lane, ev) {
    var d = s.t - s.at;
    if (s.spikeKind >= 0 || d < C.FEINT_FROM || d > C.SPIKE_LATE) return;
    s.spikeKind = d < -C.SPIKE_JUST ? K.FEINT : d <= C.SPIKE_JUST ? K.STRONG : K.WEAK;
    s.spikeLane = lane;
  }

  // ---- 1 tick ----
  function step(s, inputs, ev) {
    if (s.phase === PH.OVER) return;
    s.t++;
    // ① 時刻の更新
    if (s.t >= s.at) {
      if (s.phase === PH.PASS) beginToss(s, ev);
      else if (s.phase === PH.TOSS && s.spikeKind >= 0) resolveSpike(s, ev);
      else if (s.phase === PH.FLIGHT && s.claim >= 0) resolveReceive(s, ev);
      else if (s.phase === PH.POINT) {
        if (s.winner >= 0) { s.phase = PH.OVER; ev.push({ type: 'over', team: s.winner }); return; }
        beginServe(s, s.pointTeam);
      }
    }
    // ② ③ 入力
    for (var p = 0; p < PLAYERS; p++) {
      var v = inputs[p] | 0;
      if (v >= 1 && v <= 3) press(s, p, v - 1, ev);
    }
    // ④ 確定した動作と時間切れ
    var d = s.t - s.at;
    if (s.phase === PH.SERVE) {
      if (d >= 0) doServe(s, C.LANE.MID, ev);
    } else if (s.phase === PH.FLIGHT && d >= 0) {
      if (s.claim >= 0) resolveReceive(s, ev);
      else if (d >= receiveWindow(s)[G.C][1]) resolveMiss(s, ev);
    } else if (s.phase === PH.TOSS && d >= 0) {
      if (s.spikeKind < 0 && d > C.SPIKE_LATE) { s.spikeKind = K.CHANCE; s.spikeLane = C.LANE.MID; }
      if (s.spikeKind >= 0) resolveSpike(s, ev);
    }
  }

  SV.Sim = {
    createMatch: createMatch, step: step, roleOf: roleOf, serverPlayer: serverPlayer, tosser: tosser,
    blockReady: blockReady, receiveWindow: receiveWindow, duration: duration, randInt: randInt, PLAYERS: PLAYERS
  };
})(typeof window !== 'undefined' ? window : globalThis);
