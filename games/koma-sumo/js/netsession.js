/*
 * netsession.js — オンライン試合の tick の進め方（design.md 12.4・12.10）
 * PeerJS には依存しない。受け取ったメッセージ（net.js が検証済み）と経過時間だけで動く純粋な部品。
 *
 *   段階1: 遅延入力（ロックステップ）… maxRollback = 0。相手の入力が届くまで、その tick は進めない
 *   段階2: ロールバック                … maxRollback = 10。相手の入力を「押していない」と予測して先に進み、
 *                                        違っていたら巻き戻して計算し直す
 *
 * 自分の押下は「今の tick + D」に予約する（aimLag = D なので、押した瞬間に見えていた矢印の向きで突進する）。
 * 決まり手・ラウンドの勝敗・試合終了は「確定した tick」になってから外へ出す（巻き戻しで取り消されないように）。
 * 決まり手（勝者・決まり手・スコア）はホストが決める。ホストは出すときに 'decide' を送り、
 * 参加者はそれが届いたら、自分の計算より優先してホストの値を出す（ずれても両方の画面の結果が必ずそろう）。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, Sim = KS.Sim;

  var TICK_MS = 1000 / 60;
  var IMPORTANT = { decide: true, matchOver: true, roundStart: true };
  var EVENT_KEY_KEEP_TICKS = 600;
  var EMITTED_PRUNE_EVERY_TICKS = 60;

  /*
   * opts: {
   *   local: 自分のプレイヤー番号（ホスト 0・参加者 1）, D: 入力遅延（tick）, config, matchId,
   *   maxRollback: 0 か 10, isHost: bool, send: function(msg)
   * }
   */
  function NetSession(opts) {
    this.local = opts.local;
    this.remote = 1 - opts.local;
    this.D = opts.D;
    this.config = opts.config;
    this.matchId = opts.matchId;
    this.maxRollback = opts.maxRollback | 0;
    this.isHost = !!opts.isHost;
    this.send = opts.send;

    this.state = Sim.createMatch(opts.config);
    this.localIn = [];
    this.remoteIn = [];
    for (var t = 0; t < this.D; t++) this.localIn[t] = 0;
    this.localKnown = this.D - 1;     // 自分の入力が決まっている最新の tick
    this.remoteKnown = -1;            // 相手の入力が途切れなく届いている最新の tick
    this.localAcked = -1;             // 相手が受け取った自分の入力の最新 tick
    this.rollbackFrom = -1;
    this.pressLatch = false;

    // 巻き戻し用の保存（tick の直前の状態）
    this.snapSize = this.maxRollback + this.D + 2;
    this.snaps = [];
    this.snapTicks = [];
    if (this.maxRollback > 0) {
      for (var i = 0; i < this.snapSize; i++) { this.snaps.push(Sim.cloneState(this.state)); this.snapTicks.push(-1); }
    }

    this.acc = 0;
    this.clock = 0;                   // この試合で経過したミリ秒
    this.frame = 0;
    this.hold = false;                // 相手が戻るまでのカウントダウンなど（進めない）
    this.stopAt = Infinity;           // この tick より先へは進めない（テスト用）
    this.stalled = false;
    this.stallMs = 0;
    this.remoteNow = -1; this.remoteNowAt = 0;
    this.rttMs = 0;
    this.lastSendAt = -1e9; this.lastSentKnown = -1; this.lastSentAck = -2;

    this.outEvents = [];              // 描画・音へ渡すイベント（呼び出し側が取り出して空にする）
    this.pendingImportant = [];       // 確定待ちのイベント
    this.emitted = {};                // 演出イベントの重複よけ: key → tick
    this.hashes = {};                 // tick → 自分の hash
    this.remoteHashes = {};           // tick → 相手の hash
    this.hashSent = {};
    this.hashCompared = {};
    this.hostStates = {};             // tick → 状態の複製（ホストのみ、修復用）
    this.decideWait = null;           // { tick, hashTick, since } 決まり手を出す前の hash 照合
    this.hostDecides = {};            // tick → ホストが決めた決まり手（参加者のみ）
    this.repairedAt = -1;
    this.correction = [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }];

    this.stats = { rollbacks: 0, maxDepth: 0, stallCount: 0, desyncs: 0, repairs: 0, lastDesync: null, resimTicks: 0, decideOverrides: 0 };
    this.evBuf = [];
    this.inputsBuf = [0, 0];
  }

  // ---- 自分の押下（押した瞬間に呼ぶ）----
  NetSession.prototype.press = function () { this.pressLatch = true; };

  NetSession.prototype.confirmedTick = function () {
    return Math.min(this.remoteKnown, this.state.tick - 1);
  };

  // ---- 受け取ったメッセージ ----
  NetSession.prototype.onMessage = function (msg) {
    if (msg.m !== this.matchId) return;
    if (msg.t === 'in') this.onInput(msg);
    else if (msg.t === 'hash') this.onHash(msg);
    else if (msg.t === 'snap') this.onSnap(msg);
    else if (msg.t === 'decide' && !this.isHost) this.hostDecides[msg.tick] = msg;
  };

  NetSession.prototype.onInput = function (msg) {
    var b = msg.b;
    for (var i = 0; i < b.length; i++) {
      var t = msg.from + i;
      if (t <= this.remoteKnown) continue;
      if (t !== this.remoteKnown + 1) break;            // 抜けがあれば、次のパケットを待つ
      // aimLag は相手の値を使わず、試合で決めた D に置き換える（12.11）
      var v = (b[i] & 1) ? Sim.makeInput(true, this.D) : 0;
      this.remoteIn[t] = v;
      this.remoteKnown = t;
      if (t < this.state.tick && v !== 0) {
        // 「押していない」と予測して進めていた tick に押下が届いた → 巻き戻し
        if (this.rollbackFrom < 0 || t < this.rollbackFrom) this.rollbackFrom = t;
      }
    }
    if (msg.ack > this.localAcked) this.localAcked = Math.min(msg.ack, this.localKnown);
    if (msg.now > this.remoteNow) { this.remoteNow = msg.now; this.remoteNowAt = this.clock; }
  };

  NetSession.prototype.onHash = function (msg) {
    this.remoteHashes[msg.tick] = msg.h >>> 0;
    this.compareHash(msg.tick);
  };

  NetSession.prototype.onSnap = function (msg) {
    if (this.isHost) return;
    var restored = Sim.deserializeState(msg.state, this.state.koma.length);
    if (!restored || restored.tick !== msg.tick || msg.tick > this.state.tick) return;
    var from = msg.tick, to = this.state.tick;
    var before = this.positions();
    Sim.copyStateInto(this.state, restored);
    // 修復した tick 以降の hash は、計算しなおしてから照合しなおす
    for (var key in this.hashCompared) if (+key >= from) delete this.hashCompared[key];
    this.hashes[from] = Sim.hashState(this.state);
    this.dropPendingFrom(from);
    this.resimulate(from, to);
    this.applyCorrection(before);
    this.stats.repairs++;
    this.repairedAt = from;
    for (key in this.hashes) if (+key >= from) this.compareHash(+key);
  };

  // ---- 毎フレーム ----
  NetSession.prototype.update = function (dtMs) {
    this.clock += dtMs;
    this.frame++;
    if (this.rollbackFrom >= 0) this.doRollback();
    this.releaseImportant();
    this.sendHashes();

    if (this.hold) { this.acc = 0; this.stalled = false; this.flushInputs(); return; }
    this.acc += Math.min(dtMs, C.MAX_FRAME_MS);
    var maxAcc = TICK_MS * C.MAX_TICKS_PER_FRAME;
    if (this.acc > maxAcc) this.acc = maxAcc;
    if (this.shouldWaitForRemote()) this.acc -= TICK_MS;   // 先に進みすぎ: 1 tick ぶん待つ（12.4 時間合わせ）

    var ran = 0, blocked = false;
    while (this.acc >= TICK_MS && ran < C.MAX_TICKS_PER_FRAME) {
      if (!this.canAdvance()) { blocked = true; break; }
      this.advanceOne();
      this.acc -= TICK_MS;
      ran++;
    }
    if (blocked) {
      if (!this.stalled) this.stats.stallCount++;
      this.stalled = true; this.stallMs += dtMs;
      if (this.acc > TICK_MS) this.acc = TICK_MS;   // 待った分を一気に進めない
    } else if (ran > 0) {
      this.stalled = false; this.stallMs = 0;
    }
    this.releaseImportant();
    this.sendHashes();
    this.flushInputs();
  };

  NetSession.prototype.canAdvance = function () {
    var t = this.state.tick;
    return t <= this.remoteKnown + this.maxRollback && t <= this.localKnown && t < this.stopAt;
  };

  // 時間合わせ: 自分の tick が相手（の推定）より 2 以上先なら、20 フレームに1回待つ
  NetSession.prototype.shouldWaitForRemote = function () {
    if (this.remoteNow < 0 || this.frame % C.TIME_SYNC_SKIP_EVERY !== 0) return false;
    var est = this.remoteNow + (this.clock - this.remoteNowAt + this.rttMs / 2) / TICK_MS;
    return this.state.tick - est >= C.TIME_SYNC_THRESHOLD;
  };

  NetSession.prototype.advanceOne = function () {
    var t = this.state.tick;
    // 自分の入力を t + D に予約する
    var future = t + this.D;
    if (future > this.localKnown) {
      this.localIn[future] = this.pressLatch ? Sim.makeInput(true, this.D) : 0;
      this.pressLatch = false;
      this.localKnown = future;
    }
    this.simulate(t, true);
  };

  // tick t を1つ計算する（初回・計算し直しの両方）
  NetSession.prototype.simulate = function (t, firstTime) {
    if (this.maxRollback > 0) {
      var slot = t % this.snapSize;
      Sim.copyStateInto(this.snaps[slot], this.state);
      this.snapTicks[slot] = t;
    }
    var inputs = this.inputsBuf;
    inputs[this.local] = this.localIn[t] | 0;
    inputs[this.remote] = t <= this.remoteKnown ? (this.remoteIn[t] | 0) : 0;
    var ev = this.evBuf;
    ev.length = 0;
    Sim.step(this.state, inputs, ev);
    var decided = false;
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'decide') decided = true;
      if (IMPORTANT[e.type]) this.pendingImportant.push(e);
      else this.emitCosmetic(e);
    }
    var after = this.state.tick;
    if (after % C.HASH_INTERVAL_TICKS === 0 || decided) this.recordHash(after);
    if (firstTime && after % EMITTED_PRUNE_EVERY_TICKS === 0) this.pruneEmitted(after);
    if (!firstTime) this.stats.resimTicks++;
  };

  NetSession.prototype.emitCosmetic = function (e) {
    var key = e.type + '|' + e.tick + '|' + (e.p !== undefined ? e.p : (e.i !== undefined ? e.i + ',' + e.j : ''));
    if (this.emitted[key] !== undefined) return;
    this.emitted[key] = e.tick;
    this.outEvents.push(e);
  };
  NetSession.prototype.pruneEmitted = function (now) {
    for (var key in this.emitted) if (this.emitted[key] < now - EVENT_KEY_KEEP_TICKS) delete this.emitted[key];
  };

  // ---- 巻き戻し ----
  NetSession.prototype.doRollback = function () {
    var from = this.rollbackFrom, to = this.state.tick;
    this.rollbackFrom = -1;
    if (from >= to) return;
    var slot = from % this.snapSize;
    if (this.maxRollback <= 0 || this.snapTicks[slot] !== from) {
      // ありえないはず（上限を超えて進まない）。安全のため記録だけ残す
      this.stats.lastDesync = { tick: from, reason: 'no-snapshot' };
      return;
    }
    var before = this.positions();
    Sim.copyStateInto(this.state, this.snaps[slot]);
    this.dropPendingFrom(from);
    this.resimulate(from, to);
    this.applyCorrection(before);
    this.stats.rollbacks++;
    if (to - from > this.stats.maxDepth) this.stats.maxDepth = to - from;
  };

  NetSession.prototype.resimulate = function (from, to) {
    for (var t = from; t < to; t++) this.simulate(t, false);
  };

  NetSession.prototype.dropPendingFrom = function (from) {
    var keep = [];
    for (var i = 0; i < this.pendingImportant.length; i++) {
      if (this.pendingImportant[i].tick < from) keep.push(this.pendingImportant[i]);
    }
    this.pendingImportant = keep;
    if (this.decideWait && this.decideWait.tick >= from) this.decideWait = null;
  };

  NetSession.prototype.positions = function () {
    var out = [];
    for (var i = 0; i < this.state.koma.length; i++) out.push(this.state.koma[i].x, this.state.koma[i].y);
    return out;
  };
  // 巻き戻しで位置が飛んだ量（描画だけで、なめらかに寄せるのに使う）
  NetSession.prototype.applyCorrection = function (before) {
    for (var i = 0; i < this.state.koma.length && i < 2; i++) {
      this.correction[i].dx += before[i * 2] - this.state.koma[i].x;
      this.correction[i].dy += before[i * 2 + 1] - this.state.koma[i].y;
    }
  };

  // ---- 確定したイベントだけを外へ出す ----
  NetSession.prototype.releaseImportant = function () {
    var conf = this.confirmedTick();
    while (this.pendingImportant.length && this.pendingImportant[0].tick <= conf) {
      var e = this.pendingImportant[0];
      if (e.type === 'decide' && !this.decideVerified(e)) return;
      if (e.type === 'decide') { this.refreshDecide(e); this.applyHostDecide(e); }
      this.pendingImportant.shift();
      this.decideWait = null;
      this.outEvents.push(e);
    }
  };

  // 決まり手を出す前に、その tick の hash を相手と照合する（12.10）
  NetSession.prototype.decideVerified = function (e) {
    var ht = e.tick + 1;
    if (!this.decideWait || this.decideWait.tick !== e.tick) this.decideWait = { tick: e.tick, since: this.clock };
    if (!this.isHost && this.hostDecides[e.tick]) return true;      // ホストの決定が届いている
    if (this.hashCompared[ht] === 'ok') return true;
    if (this.hashCompared[ht] === 'ng' && this.isHost) return true;   // ホストの状態が正
    // 参加者で食い違ったときは、ホストの snap で直るのを待つ（来なければ時間切れで出す）
    return this.clock - this.decideWait.since > C.DECIDE_VERIFY_TIMEOUT_MS;
  };

  // 修復で状態が置き換わっていることがあるので、決まり手の中身は今の状態から読み直す
  NetSession.prototype.refreshDecide = function (e) {
    var s = this.state;
    if (s.decideTick !== e.tick) return;
    e.winner = s.roundWinner; e.kimarite = s.roundKimarite;
    e.scores = s.scores.slice(); e.matchWinner = s.matchWinner;
    var log = s.roundLog[s.roundLog.length - 1];
    if (log) e.loser = log[2];
  };

  // ホスト: 出す決まり手を参加者へ送る。参加者: ホストの決定が届いていれば、それを正とする
  NetSession.prototype.applyHostDecide = function (e) {
    if (this.isHost) {
      this.send({ t: 'decide', m: this.matchId, tick: e.tick, winner: e.winner, loser: e.loser, kimarite: e.kimarite,
        scores: e.scores.slice(), matchWinner: e.matchWinner });
      return;
    }
    var hd = this.hostDecides[e.tick];
    if (!hd) return;
    delete this.hostDecides[e.tick];
    if (hd.winner !== e.winner || hd.kimarite !== e.kimarite || hd.matchWinner !== e.matchWinner) this.stats.decideOverrides++;
    e.winner = hd.winner; e.loser = hd.loser; e.kimarite = hd.kimarite;
    e.scores = hd.scores.slice(); e.matchWinner = hd.matchWinner;
  };

  // ---- hash の交換と修復 ----
  NetSession.prototype.recordHash = function (tick) {
    this.hashes[tick] = Sim.hashState(this.state);
    if (this.isHost) this.hostStates[tick] = Sim.cloneState(this.state);
    delete this.hashCompared[tick];
  };

  NetSession.prototype.sendHashes = function () {
    var conf = this.confirmedTick();
    for (var key in this.hashes) {
      var tick = +key;
      if (tick - 1 > conf || this.hashSent[tick]) continue;
      this.hashSent[tick] = true;
      this.send({ t: 'hash', m: this.matchId, tick: tick, h: this.hashes[tick] });
      this.compareHash(tick);
    }
    this.pruneHashes(conf);
  };

  NetSession.prototype.compareHash = function (tick) {
    if (this.hashCompared[tick] !== undefined) return;
    var mine = this.hashes[tick], theirs = this.remoteHashes[tick];
    if (mine === undefined || theirs === undefined || !this.hashSent[tick]) return;
    if (mine === theirs) { this.hashCompared[tick] = 'ok'; return; }
    this.hashCompared[tick] = 'ng';
    this.stats.desyncs++;
    this.stats.lastDesync = { tick: tick, mine: mine, theirs: theirs,
      localIn: this.localIn.slice(Math.max(0, tick - 10), tick), remoteIn: this.remoteIn.slice(Math.max(0, tick - 10), tick) };
    if (root.console) console.warn('[koma-sumo] ずれを検出', this.stats.lastDesync);
    if (this.isHost && this.hostStates[tick]) {
      this.send({ t: 'snap', m: this.matchId, tick: tick, state: Sim.serializeState(this.hostStates[tick]) });
    }
  };

  NetSession.prototype.pruneHashes = function (conf) {
    var keepFrom = conf - C.HASH_INTERVAL_TICKS * C.HASH_KEEP;
    for (var key in this.hashes) {
      if (+key < keepFrom) {
        delete this.hashes[key]; delete this.remoteHashes[key]; delete this.hashSent[key];
        delete this.hostStates[key]; delete this.hashCompared[key];
      }
    }
  };

  // ---- 入力の送信（相手がまだ受け取っていない分をまとめて。最大 30 tick）----
  NetSession.prototype.flushInputs = function () {
    var from = this.localAcked + 1;
    var count = Math.min(C.MAX_INPUT_RESEND, this.localKnown - from + 1);
    var changed = this.localKnown !== this.lastSentKnown || this.remoteKnown !== this.lastSentAck;
    var stale = this.clock - this.lastSendAt >= C.INPUT_RESEND_MS;
    if (!changed && !(stale && count > 0)) return;
    var b = [];
    for (var i = 0; i < count; i++) b.push(this.localIn[from + i] & 1);
    this.send({ t: 'in', m: this.matchId, from: from, b: b, ack: this.remoteKnown, now: this.state.tick });
    this.lastSendAt = this.clock; this.lastSentKnown = this.localKnown; this.lastSentAck = this.remoteKnown;
  };

  // 描画・音用のイベントを取り出す
  NetSession.prototype.takeEvents = function () {
    var out = this.outEvents;
    this.outEvents = [];
    return out;
  };

  // 試合の入力ログ（確定した分。リプレイ・テスト用）
  NetSession.prototype.inputLog = function () {
    var conf = this.confirmedTick(), log = [];
    for (var t = 0; t <= conf; t++) {
      var row = [0, 0];
      row[this.local] = this.localIn[t] | 0;
      row[this.remote] = this.remoteIn[t] | 0;
      log.push(row);
    }
    return log;
  };

  // 往復時間から入力遅延 D を決める（12.4）
  function chooseDelay(rttMs) {
    var d = Math.ceil(rttMs / 2 / 16.7) - 1;
    return Math.max(C.INPUT_DELAY_MIN, Math.min(C.INPUT_DELAY_MAX, d));
  }

  KS.NetSession = NetSession;
  KS.NetSession.chooseDelay = chooseDelay;
})(typeof window !== 'undefined' ? window : globalThis);
