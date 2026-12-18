/*
 * netsession.js — 離れて遊ぶ試合の進め方。通信そのもの（PeerJS）にも画面にも触らない。
 *
 * 2台が同じ sim を動かし、送り合うのは入力（0〜4）だけ。
 *   - 自分の入力は D tick 先に予約して、その間に相手へ届ける
 *   - 届いていない相手の入力は「押していない」と予測して先へ進み、違っていたら、その tick まで巻き戻して計算し直す
 *   - 60 tick ごとに state の hash を見せ合い、ずれたらホストの state（snap）で直す
 *
 *   new NetSession({ local, D, config, matchId, maxRollback, isHost, send })   local: ホスト0・ゲスト1
 *   press(lane) / update(ms) / onMessage(msg) / takeEvents() / finalResult()
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Sim = TH.Sim;
  const TICK_MS = 1000 / C.TICK_RATE, MAX_TICKS = 5, MAX_FRAME_MS = 100, PRESS_MAX = 2, EVENT_KEEP = 600, FAR = 600;
  // 巻き戻しで取り消されると困る知らせは、相手の入力がそろって確定してから出す（over は finalResult で見る）
  const CONFIRM = { over: 1, rain: 1, bossHit: 1, bossAngry: 1, bossPhase: 1, strike: 1, shieldOpen: 1 };

  function NetSession(o) {
    this.local = o.local; this.remote = 1 - o.local;
    this.D = o.D; this.matchId = o.matchId; this.maxRollback = o.maxRollback; this.isHost = !!o.isHost; this.send = o.send;
    this.state = Sim.createMatch(o.config);
    this.mode = this.state.mode;
    this.localIn = []; for (let t = 0; t < o.D; t++) this.localIn.push(0);
    this.remoteIn = [];
    this.localKnown = o.D - 1;        // 自分の入力が決まっている、いちばん先の tick
    this.remoteKnown = -1;            // 相手の入力が、とぎれずに届いている tick
    this.localAcked = -1;             // 相手が受け取ったと言ってきた tick
    this.rollbackFrom = -1;
    this.presses = [];
    this.snaps = new Map();           // tick → その tick を計算する直前の state（まだ確定していない分だけ）
    this.acc = 0; this.clock = 0; this.frame = 0;
    this.hold = false;                // 3・2・1 や、相手が離れている間は進めない
    this.stalled = false; this.stallMs = 0;
    this.remoteNow = -1; this.remoteNowAt = 0; this.rttMs = 60;
    this.lastSendAt = -1e9; this.sentKnown = -2; this.sentAck = -2;
    this.out = []; this.waiting = []; this.emitted = new Map(); this.releasedTo = -1;
    this.hashes = new Map();          // tick → { h, sent, state(ホストだけ), ok }
    this.remoteHashes = new Map();
    this.snapAt = -1e9;
    this.hostResult = 0; this.finalSince = -1; this.resultSent = false;
    this.stats = { rollbacks: 0, depth: 0, desyncs: 0, repairs: 0, stalls: 0 };
  }
  const P = NetSession.prototype;

  P.press = function (lane) { if (this.presses.length < PRESS_MAX) this.presses.push(lane); };
  P.clearPresses = function () { this.presses.length = 0; };
  P.confirmed = function () { return Math.min(this.remoteKnown, this.state.tick - 1); };   // この tick の入力までは、もう変わらない
  P.alpha = function () { return Math.min(1, this.acc / TICK_MS); };

  // ---------- 受信 ----------
  P.onMessage = function (msg) {
    if (msg.m !== this.matchId) return;
    if (msg.t === 'in') this.onInput(msg);
    else if (msg.t === 'hash' && Math.abs(msg.tick - this.state.tick) < FAR * 2) { this.remoteHashes.set(msg.tick, msg.h); this.compare(msg.tick); }
    else if (msg.t === 'snap') this.onSnap(msg);
    else if (msg.t === 'result' && !this.isHost) this.hostResult = msg.result;
  };
  P.onInput = function (msg) {
    for (let i = 0; i < msg.b.length; i++) {
      const t = msg.from + i;
      if (t <= this.remoteKnown) continue;
      if (t !== this.remoteKnown + 1 || t > this.state.tick + FAR) break;   // 抜けがある（次の通を待つ）／先すぎる
      this.remoteIn[t] = msg.b[i]; this.remoteKnown = t;
      if (msg.b[i] !== 0 && t < this.state.tick && this.rollbackFrom < 0) this.rollbackFrom = t;   // 予測が外れた
    }
    this.localAcked = Math.max(this.localAcked, Math.min(msg.ack, this.localKnown));
    if (msg.now > this.remoteNow) { this.remoteNow = msg.now; this.remoteNowAt = this.clock; }
  };
  // ホストの state で直す（ゲストだけ）
  P.onSnap = function (msg) {
    if (this.isHost || msg.tick > this.state.tick || msg.tick < this.state.tick - FAR) return;   // 古すぎる（計算し直しが長くなる）
    const s = Sim.deserializeState(msg.state, this.mode);
    if (!s || s.tick !== msg.tick || s.stage !== this.state.stage) return;
    const to = this.state.tick;
    this.state = s;
    this.dropAfter(msg.tick);
    this.hashes.delete(msg.tick);
    this.resimulate(to);
    this.rollbackFrom = -1;
    this.stats.repairs++;
  };

  // ---------- 毎フレーム ----------
  P.update = function (ms) {
    this.clock += ms; this.frame++;
    if (this.rollbackFrom >= 0) this.rollback();
    if (this.hold) { this.acc = 0; this.stalled = false; this.stallMs = 0; } else this.advance(ms);
    this.release();
    this.sendHashes();
    this.flush();
  };
  P.advance = function (ms) {
    this.acc = Math.min(this.acc + Math.min(ms, MAX_FRAME_MS), TICK_MS * MAX_TICKS);
    if (this.tooFast()) this.acc -= TICK_MS;
    let ran = 0, blocked = false;
    while (this.acc >= TICK_MS && !this.state.result) {
      if (this.state.tick > this.remoteKnown + this.maxRollback) { blocked = true; break; }
      this.schedule();
      this.simulate();
      this.acc -= TICK_MS; ran++;
    }
    if (this.state.result) this.acc = 0;
    if (blocked && ran) { this.acc = Math.min(this.acc, TICK_MS); this.stalled = false; this.stallMs = 0; return; }   // 少しでも進めたなら、切れていない
    if (!blocked) { if (ran || this.state.result) { this.stalled = false; this.stallMs = 0; } return; }
    if (!this.stalled) this.stats.stalls++;
    this.stalled = true; this.stallMs += ms;
    this.acc = Math.min(this.acc, TICK_MS);              // 待った分を一気に進めない
  };
  // 相手（の推定）より先へ行きすぎていたら、たまに1 tick 待つ
  P.tooFast = function () {
    if (this.remoteNow < 0 || this.frame % C.TIME_SYNC_EVERY !== 0) return false;
    const guess = this.remoteNow + (this.clock - this.remoteNowAt + this.rttMs / 2) / TICK_MS;
    return this.state.tick - guess >= C.TIME_SYNC_THRESHOLD;
  };
  // 自分の入力を D tick 先に予約する
  P.schedule = function () {
    const t = this.state.tick + this.D;
    if (t <= this.localKnown) return;
    this.localIn[t] = this.presses.length ? this.presses.shift() : 0;
    this.localKnown = t;
  };
  // 1 tick 計算する（初めてでも、計算し直しでも）
  P.simulate = function () {
    const t = this.state.tick, inputs = [0, 0], ev = [];
    if (t > this.remoteKnown) this.snaps.set(t, Sim.cloneState(this.state));
    inputs[this.local] = this.localIn[t] || 0;
    inputs[this.remote] = t <= this.remoteKnown ? this.remoteIn[t] : 0;
    Sim.step(this.state, inputs, ev);
    const now = this.state.tick, count = {};
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i], base = [e.type, now, e.person, e.town, e.lane].join('|');
      e.tick = now;
      count[base] = (count[base] || 0) + 1;
      if (CONFIRM[e.type]) { if (now > this.releasedTo) this.waiting.push(e); }          // 修復の計算し直しで、出した知らせを繰り返さない
       else this.emit(e, base + '|' + count[base]);
    }
    if (now % C.HASH_TICKS === 0 || this.state.result) this.hashes.set(now, { h: Sim.hashState(this.state), sent: false, ok: 0, state: this.isHost ? Sim.cloneState(this.state) : null });
    if (now % EVENT_KEEP === 0) this.emitted.forEach(function (at, k, m) { if (at < now - EVENT_KEEP) m.delete(k); });
  };
  P.emit = function (e, key) {                           // 計算し直しで同じ知らせを2度出さない
    if (this.emitted.has(key)) return;
    this.emitted.set(key, e.tick);
    this.out.push(e);
  };

  // ---------- 巻き戻し ----------
  P.rollback = function () {
    const from = this.rollbackFrom, to = this.state.tick, snap = this.snaps.get(from);
    this.rollbackFrom = -1;
    if (from >= to || !snap) return;
    this.state = snap;
    this.dropAfter(from);
    this.resimulate(to);
    this.stats.rollbacks++;
    this.stats.depth = Math.max(this.stats.depth, to - from);
  };
  P.resimulate = function (to) { while (this.state.tick < to && !this.state.result) this.simulate(); };
  P.dropAfter = function (tick) {                        // tick より後の、取り消された知らせと hash を捨てる
    this.waiting = this.waiting.filter(function (e) { return e.tick <= tick; });
    this.hashes.forEach(function (v, t, m) { if (t > tick) m.delete(t); });
    this.snaps.forEach(function (v, t, m) { if (t >= tick) m.delete(t); });
  };
  P.release = function () {
    const conf = this.confirmed();
    this.releasedTo = Math.max(this.releasedTo, conf + 1);
    while (this.waiting.length && this.waiting[0].tick - 1 <= conf) { const e = this.waiting.shift(); if (e.type !== 'over') this.out.push(e); }
    this.snaps.forEach(function (v, t, m) { if (t <= conf) m.delete(t); });
  };
  P.takeEvents = function () { const list = this.out; this.out = []; return list; };

  // ---------- 試合の終わり ----------
  // 確定した結果（まだなら 0）。ゲストはホストの値を少し待ち、食い違えばホストに合わせる
  P.finalResult = function () {
    const r = this.state.result;
    if (!r || this.rollbackFrom >= 0 || this.remoteKnown < this.state.tick - 1) { this.finalSince = -1; return 0; }
    if (this.isHost) {
      if (!this.resultSent) { this.resultSent = true; this.send({ t: 'result', m: this.matchId, tick: this.state.tick, result: r }); }
      return r;
    }
    if (this.hostResult) { this.state.result = this.hostResult; return this.hostResult; }
    if (this.finalSince < 0) this.finalSince = this.clock;
    return this.clock - this.finalSince >= C.RESULT_WAIT_MS ? r : 0;
  };

  // ---------- ずれの検出と修復 ----------
  P.sendHashes = function () {
    const conf = this.confirmed(), self = this, old = conf - C.HASH_TICKS * C.HASH_KEEP;
    this.hashes.forEach(function (v, t, m) {
      if (t < old) { m.delete(t); self.remoteHashes.delete(t); return; }
      if (v.sent || t - 1 > conf) return;
      v.sent = true;
      self.send({ t: 'hash', m: self.matchId, tick: t, h: v.h });
      self.compare(t);
    });
  };
  P.compare = function (t) {
    const mine = this.hashes.get(t), theirs = this.remoteHashes.get(t);
    if (!mine || !mine.sent || mine.ok || theirs === undefined) return;
    mine.ok = mine.h === theirs ? 1 : -1;
    if (mine.ok > 0) return;
    this.stats.desyncs++;
    if (!this.isHost || this.clock - this.snapAt < C.SNAP_GAP_MS) return;
    this.snapAt = this.clock;
    this.send({ t: 'snap', m: this.matchId, tick: t, state: mine.state });
  };

  // ---------- 入力の送信 ----------
  // 相手がまだ受け取っていない分を、まとめて送る
  P.flush = function () {
    const from = this.localAcked + 1, n = Math.min(C.MAX_INPUT_RESEND, this.localKnown - from + 1);
    const changed = this.localKnown !== this.sentKnown || this.remoteKnown !== this.sentAck;
    if (!changed && this.clock - this.lastSendAt < C.INPUT_RESEND_MS) return;
    this.send({ t: 'in', m: this.matchId, from: from, b: this.localIn.slice(from, from + Math.max(0, n)), ack: this.remoteKnown, now: this.state.tick });
    this.lastSendAt = this.clock; this.sentKnown = this.localKnown; this.sentAck = this.remoteKnown;
  };

  P.linger = function (ms) { this.clock += ms; this.flush(); };   // 決着のあとも、届いていない入力を送り直す

  // 往復の時間から D を決める
  NetSession.chooseDelay = function (rttMs) {
    return Math.max(C.INPUT_DELAY_MIN, Math.min(C.INPUT_DELAY_MAX, Math.ceil(rttMs / 2 / 16.7) - 1));
  };
  TH.NetSession = NetSession;
})(typeof window !== 'undefined' ? window : globalThis);
