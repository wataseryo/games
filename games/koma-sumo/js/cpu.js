/*
 * cpu.js — CPU の入力（design.md 6章）
 * シミュレーションの状態を「読むだけ」で、毎 tick「押すか」の1ビットを返す InputSource。
 * 乱数は CPU 専用のシード付き mulberry32（Math.random は使わない。入力ログでリプレイを再現できる）。
 * シミュレーションの外なので Math.atan2 などを使ってよい（結果は入力として記録される）。
 *
 * 理不尽にしないための約束（6.3）:
 *   - 相手の位置・速度は reactionDelay tick 前のものしか見えない（下限 CPU_MIN_REACTION = 0.15 秒）
 *   - よけも、その遅れた情報で相手の突進に気づいてから始める
 *   - 押すタイミングには必ず timingSigma のぶれが入る
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, Sim = KS.Sim, Rng = KS.Rng;
  var PHASE = C.PHASE;

  var FULL = C.ARROW_PHASE_FULL;
  var RESERVE_EXPIRE_TICKS = 100;     // 予約がこれより古くなったら考え直す
  var DODGE_SPEED = 350;              // 相手がこれより速く自分へ向かっていたら「突進中」
  var DODGE_COS = 0.85;
  var DODGE_RANGE = 260;
  var UCCHARI_RANGE = 150;            // 背水でうっちゃりを狙う相手との距離
  var HESITATE_MIN = 0.2, HESITATE_MAX = 0.5; // ぶつかった直後のためらい（秒）
  var PATH_MARGIN = 10;               // 自滅確認で「進路上に相手がいる」とみなす余裕
  var LANDING_MARGIN = 4;             // 到達点がふちからこれ以上外なら「落ちる」

  var dashDistCache = [];
  function dashDist(typeIndex) {
    if (dashDistCache[typeIndex] === undefined) dashDistCache[typeIndex] = Sim.dashDistance(typeIndex);
    return dashDistCache[typeIndex];
  }

  function clampParams(p) {
    var q = {};
    for (var key in p) if (Object.prototype.hasOwnProperty.call(p, key)) q[key] = p[key];
    q.reactionDelay = Math.max(C.CPU_MIN_REACTION, Math.min(C.CPU_HISTORY_TICKS - 1, Math.round(q.reactionDelay)));
    return q;
  }

  /*
   * new CpuSource(params, seed, me, opts)
   *   params: C.CPU_PARAMS[n] など、me: 自分のプレイヤー番号
   *   opts.level: 0〜2（勝ちすぎ防止で1段下を使う。勝ち抜き・デモでは undefined）
   */
  function CpuSource(params, seed, me, opts) {
    this.base = clampParams(params);
    this.p = this.base;
    this.level = opts && typeof opts.level === 'number' ? opts.level : -1;
    this.rand = Rng.mulberry32(seed);
    this.me = me;
    this.hist = null;         // [tick % 30][koma] = {x,y,vx,vy,alive}
    this.reserve = null;      // { phase, tick, reason, safetyRolled, safe }
    this.nextThink = 0;
    this.lastContactSeen = Sim.NEVER;
    this.dodgedDash = Sim.NEVER;
    this.roundSeen = -1;
    this.aimPhase = -1;       // 描画用: 狙っている向き（予約中のみ）
    this.lastReason = '';     // テスト・デバッグ用
    this.lastPressTick = -1;
  }

  CpuSource.prototype.record = function (state) {
    var n = state.koma.length, H = C.CPU_HISTORY_TICKS;
    if (!this.hist) {
      this.hist = [];
      for (var h = 0; h < H; h++) {
        var row = [];
        for (var i = 0; i < n; i++) row.push({ x: 0, y: 0, vx: 0, vy: 0, alive: 0, valid: 0 });
        this.hist.push(row);
      }
    }
    var slot = this.hist[state.tick % H];
    for (var j = 0; j < n; j++) {
      var k = state.koma[j], o = slot[j];
      o.x = k.x; o.y = k.y; o.vx = k.vx; o.vy = k.vy; o.alive = k.alive; o.valid = 1;
    }
  };

  // reactionDelay tick 前に見えていた様子（無ければ今）
  CpuSource.prototype.view = function (state) {
    var H = C.CPU_HISTORY_TICKS;
    var t = state.tick - this.p.reactionDelay;
    var row = t >= 0 ? this.hist[t % H] : null;
    if (!row || !row[0].valid) return null;
    return row;
  };

  CpuSource.prototype.resetRound = function (state) {
    this.reserve = null;
    this.aimPhase = -1;
    this.nextThink = state.tick + Math.round(this.randRange(0.1, 0.4) * C.TICK_RATE);
    this.lastContactSeen = state.koma[this.me].lastContactTick;
    this.dodgedDash = Sim.NEVER;
    this.roundSeen = state.roundNo;
    if (this.hist) for (var h = 0; h < this.hist.length; h++) for (var i = 0; i < this.hist[h].length; i++) this.hist[h][i].valid = 0;
    this.applyHandicap(state);
  };

  // 勝ちすぎ防止（6.4）: よわい・ふつうで、リードしていて「あと1本で勝ち」（または 2 本以上リード）なら1段下の反応とぶれ
  //（2本先取では 2 本リード＝試合終了なので、「1-0 でリード中のマッチポイント」から効かせる）
  CpuSource.prototype.applyHandicap = function (state) {
    this.p = this.base;
    if (this.level !== 0 && this.level !== 1) return;
    var mine = state.scores[this.me], theirs = state.scores[1 - this.me];
    var lead = mine - theirs;
    var matchPoint = lead >= 1 && mine === state.roundsToWin - 1;
    if (lead < 2 && !matchPoint) return;
    var lower = C.CPU_PARAMS[Math.max(0, this.level - 1)];
    var q = clampParams(this.base);
    q.timingSigma = lower.timingSigma;
    q.reactionDelay = Math.max(C.CPU_MIN_REACTION, lower.reactionDelay);
    if (this.level === 0) { q.timingSigma = this.base.timingSigma * 1.4; q.reactionDelay = Math.min(C.CPU_HISTORY_TICKS - 1, this.base.reactionDelay + 6); }
    this.p = q;
  };

  CpuSource.prototype.randRange = function (a, b) { return a + (b - a) * this.rand(); };

  // ---- InputSource: poll(tick, state) → 入力バイト ----
  CpuSource.prototype.poll = function (tick, state) {
    if (state.roundNo !== this.roundSeen) this.resetRound(state);
    this.record(state);
    var me = state.koma[this.me];
    if (state.phase !== PHASE.ACTIVE || !me.alive || state.hitstop > 0) { this.aimPhase = -1; return 0; }

    // ぶつかった直後は少しためらう
    if (me.lastContactTick !== this.lastContactSeen) {
      this.lastContactSeen = me.lastContactTick;
      this.nextThink = Math.max(this.nextThink, state.tick) + Math.round(this.randRange(HESITATE_MIN, HESITATE_MAX) * C.TICK_RATE);
      if (this.reserve && this.reserve.reason !== 'dodge') this.reserve = null;
    }
    if (me.cooldown > 0) return 0;

    // うっかり（狙いと関係なく押す）
    if (this.rand() < this.p.carelessRate / C.TICK_RATE) return this.press(state, 'careless');

    var view = this.view(state);
    if (view) this.considerDodge(state, view);
    if (this.reserve && state.tick - this.reserve.tick > RESERVE_EXPIRE_TICKS) this.reserve = null;
    if (!this.reserve && state.tick >= this.nextThink && view) this.plan(state, view);
    if (!this.reserve) { this.aimPhase = -1; return 0; }

    this.aimPhase = this.reserve.phase;
    var speed = arrowSpeed(state, state.koma[this.me]);
    var dc = (this.reserve.phase - me.arrowPhase + FULL) % FULL;
    if (dc === 0 || dc > speed) return 0;
    // 矢印が狙いを通る tick。押す前に自滅の確認
    var nextPhase = (me.arrowPhase + speed) % FULL;
    if (!this.safeToDash(state, view, nextPhase)) {
      if (this.rand() < this.p.safetyRate) {
        this.reserve = null;
        this.nextThink = state.tick + Math.round(this.randRange(0.1, 0.3) * C.TICK_RATE);
        this.lastReason = 'cancel';
        return 0;
      }
    }
    return this.press(state, this.reserve.reason);
  };

  CpuSource.prototype.press = function (state, reason) {
    this.reserve = null;
    this.aimPhase = -1;
    this.lastReason = reason;
    this.lastPressTick = state.tick;
    this.nextThink = state.tick + Math.round(this.randRange(this.p.thinkMin, this.p.thinkMax) * C.TICK_RATE);
    return 1;
  };

  // 相手が自分へ突っ込んでくるのに（遅れて）気づいたら、確率でよける予約
  CpuSource.prototype.considerDodge = function (state, view) {
    if (this.p.dodgeRate <= 0 || (this.reserve && this.reserve.reason === 'dodge')) return;
    var me = state.koma[this.me], opp = view[1 - this.me];
    if (!opp.alive) return;
    var sp = Math.sqrt(opp.vx * opp.vx + opp.vy * opp.vy);
    if (sp < DODGE_SPEED) return;
    var dx = me.x - opp.x, dy = me.y - opp.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > DODGE_RANGE || d <= 0) return;
    if ((opp.vx * dx + opp.vy * dy) / (sp * d) < DODGE_COS) return;
    // 同じ突進には1回だけ判断する（突進の始まりは、遅れて見えた速さの立ち上がりで近似）
    if (state.tick - this.dodgedDash < 40) return;
    this.dodgedDash = state.tick;
    if (this.rand() >= this.p.dodgeRate) return;
    // 相手の進路と直角の2方向のうち、中心寄りで、矢印が早く向くほう
    var px = -opp.vy / sp, py = opp.vx / sp;
    var a1 = phaseOf(px, py), a2 = phaseOf(-px, -py);
    var c1 = -(me.x * px + me.y * py), c2 = -c1;
    var cur = me.arrowPhase;
    var w1 = (a1 - cur + FULL) % FULL, w2 = (a2 - cur + FULL) % FULL;
    var pick = (c1 > 0) === (c2 > 0) ? (w1 < w2 ? a1 : a2) : (c1 > c2 ? (w1 < FULL * 0.6 ? a1 : a2) : (w2 < FULL * 0.6 ? a2 : a1));
    this.reserve = { phase: this.jitter(state, pick), tick: state.tick, reason: 'dodge' };
  };

  // 狙う方向を決めて、押す予約を入れる（6.2 の 3〜6）
  CpuSource.prototype.plan = function (state, view) {
    var me = state.koma[this.me], opp = view[1 - this.me];
    var lead = this.p.leadTime;
    var ox = opp.x + opp.vx * lead, oy = opp.y + opp.vy * lead;
    var tx, ty, reason;
    var toOppX = ox - me.x, toOppY = oy - me.y, oppDist = Math.sqrt(toOppX * toOppX + toOppY * toOppY);
    if (Sim.inEdgeZone(state, me) && !(this.p.ucchari && oppDist < UCCHARI_RANGE)) {
      tx = -me.x; ty = -me.y; reason = 'center';
    } else {
      tx = toOppX; ty = toOppY; reason = 'attack';
    }
    if (tx === 0 && ty === 0) return;
    this.reserve = { phase: this.jitter(state, phaseOf(tx, ty)), tick: state.tick, reason: reason };
  };

  // 押すタイミングのぶれ（ミリ秒の正規乱数 → 矢印の角度）
  CpuSource.prototype.jitter = function (state, phase) {
    var errTicks = Rng.gaussian(this.rand) * this.p.timingSigma / 1000 * C.TICK_RATE;
    var p = Math.round(phase + errTicks * arrowSpeed(state, state.koma[this.me]));
    return ((p % FULL) + FULL) % FULL;
  };

  // 突進したら土俵の外まで行ってしまうか（進路上に相手がいれば安全とみなす）
  CpuSource.prototype.safeToDash = function (state, view, phase) {
    var me = state.koma[this.me];
    var d = Math.floor(phase / 10), dx = KS.Trig.COS_TABLE[d], dy = KS.Trig.SIN_TABLE[d];
    var dist = dashDist(me.typeIndex) * (Sim.inEdgeZone(state, me) ? C.EDGE_DASH_BONUS : 1);
    var lx = me.x + dx * dist, ly = me.y + dy * dist;
    var R = state.ringRadius - LANDING_MARGIN;
    if (lx * lx + ly * ly <= R * R) return true;
    var opp = view ? view[1 - this.me] : state.koma[1 - this.me];
    if (!opp.alive) return false;
    var rx = opp.x - me.x, ry = opp.y - me.y;
    var along = rx * dx + ry * dy;
    if (along < 0 || along > dist) return false;
    var perp = Math.abs(rx * dy - ry * dx);
    return perp < me.radius + state.koma[1 - this.me].radius + PATH_MARGIN;
  };

  function arrowSpeed(state, k) {
    var v = state.slow > 0 ? C.ARROW_SPEED_SLOW : (state.finalRound ? C.ARROW_SPEED_FINAL : C.ARROW_SPEED);
    var pct = C.TYPES[k.typeIndex].arrowPct;
    return pct ? Math.floor(v * pct / 100) : v;
  }
  function phaseOf(x, y) {
    var deg = Math.atan2(y, x) * 180 / Math.PI;
    return Math.round(((deg % 360) + 360) % 360 * 10) % FULL;
  }

  // ---- 勝ち抜きの k 人目のパラメータ（6.5）----
  function gauntletParams(k) {
    var nodes = C.GAUNTLET_RAMP.map(function (n) {
      return [n[0], n[1] === 'oni' ? C.CPU_PARAMS_ONI : C.CPU_PARAMS[n[1]]];
    });
    if (k <= nodes[0][0]) return clampParams(nodes[0][1]);
    for (var i = 1; i < nodes.length; i++) {
      if (k <= nodes[i][0]) {
        var a = nodes[i - 1], b = nodes[i], f = (k - a[0]) / (b[0] - a[0]);
        return lerpParams(a[1], b[1], f);
      }
    }
    return clampParams(nodes[nodes.length - 1][1]);
  }
  function lerpParams(a, b, f) {
    var o = {};
    ['reactionDelay', 'timingSigma', 'thinkMin', 'thinkMax', 'leadTime', 'dodgeRate', 'safetyRate', 'carelessRate']
      .forEach(function (key) { o[key] = a[key] + (b[key] - a[key]) * f; });
    o.ucchari = f >= 0.5 ? b.ucchari : a.ucchari;
    return clampParams(o);
  }

  // ---- 開発用: CPU どうしの自動対戦（8.1 のバランス確認。描画なし）----
  function runCpuRounds(typeA, typeB, rounds, params, seed) {
    var winsA = 0, winsB = 0, draws = 0, selfOuts = 0;
    for (var r = 0; r < rounds; r++) {
      // 先手・後手（上下）の有利をなくすため、偶数ラウンドは入れ替える
      var swap = r % 2 === 1;
      var types = swap ? [typeB, typeA] : [typeA, typeB];
      var s = Sim.createMatch({ types: types, roundsToWin: 1, aimAssist: true, comeback: false, typeDiff: true });
      var cpus = [new CpuSource(params, seed + r * 2, 0), new CpuSource(params, seed + r * 2 + 1, 1)];
      var ev = [], inputs = [0, 0], guard = 0;
      while (s.phase !== PHASE.MATCH_OVER && s.roundLog.length === 0 && guard++ < 6000) {
        inputs[0] = cpus[0].poll(s.tick, s); inputs[1] = cpus[1].poll(s.tick, s);
        ev.length = 0;
        Sim.step(s, inputs, ev);
      }
      var log = s.roundLog[0];
      if (!log || log[0] < 0) { draws++; continue; }
      var aWon = swap ? log[0] === 1 : log[0] === 0;
      if (aWon) winsA++; else winsB++;
      if (log[1] === C.KIMARITE.ISAMIASHI) selfOuts++;
    }
    return { winsA: winsA, winsB: winsB, draws: draws, selfOuts: selfOuts };
  }
  function balanceTable(rounds) {
    rounds = rounds || C.DEV_BALANCE_ROUNDS;
    var rows = [];
    for (var a = 0; a < C.TYPES.length; a++) {
      for (var b = a + 1; b < C.TYPES.length; b++) {
        var r = runCpuRounds(a, b, rounds, C.CPU_PARAMS[2], 1000 + a * 100 + b);
        var decided = r.winsA + r.winsB;
        rows.push({ A: C.TYPES[a].name, B: C.TYPES[b].name, winRateA: decided ? Math.round(r.winsA / decided * 1000) / 10 : 0, draws: r.draws });
      }
    }
    if (root.console && console.table) console.table(rows);
    return rows;
  }

  KS.Cpu = {
    CpuSource: CpuSource, gauntletParams: gauntletParams, clampParams: clampParams,
    runCpuRounds: runCpuRounds, balanceTable: balanceTable, phaseOf: phaseOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
