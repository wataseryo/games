/*
 * online.js — オンライン対戦の画面の流れ（design.md 12.1・12.7・12.8）
 * 通信は net.js、試合の tick の進め方は netsession.js。ここはそれらをつなぐ係。
 *
 *   ホスト: 部屋を作る → 待機 → hello を受けて welcome → コマ選び → start を送る → 試合 → リザルト（再戦の合意）
 *   参加者: コード入力 → 接続 → hello → welcome → コマ選び → start を受ける → 試合 → リザルト
 *
 * シミュレーション上は ホスト = P1（0）、参加者 = P2（1）。参加者の画面はワールドを 180° 回して自分を手前に描く。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo;
  var C = KS.C, Sim = KS.Sim, Net = KS.Net, NetSession = KS.NetSession, Codes = KS.Codes;
  var UI = KS.UI, App = KS.App, Fx = KS.Fx, Audio = KS.Audio, Render = KS.Render, Input = KS.Input;
  var app = App.app;
  var PHASE = C.PHASE;
  var HELLO_TIMEOUT_MS = 8000;
  var MATCH_OVER_HOLD_MAX_MS = 2200;   // 試合終了からリザルトまで、最後の判子を見せる時間の上限
  var RTT_KEEP = 15;

  var on = blank();
  var myFingerprint = -1;
  var bannerEl, netInfoEl, debugEl, netBtn;
  var rbParam = C.MAX_ROLLBACK_TICKS;

  function blank() {
    return {
      role: null, phase: 'none', code: '', host: null, join: null, conn: null,
      rtts: [], pingId: 0, pingAcc: 0, lastRecvAt: 0, clock: 0,
      remoteAway: false, remoteAwayAt: 0, selfAwayAt: 0, holdUntil: 0,
      mine: { skin: 'random', type: 1, decided: false }, theirs: { skin: 'random', type: 1, decided: false },
      session: null, matchId: 0, config: null, pendingStart: null, queued: [],
      room: { wins: 0, losses: 0 }, rematch: { mine: false, theirs: false }, menuOpen: false,
      warnedSlow: false, slowSince: 0, helloTimer: 0, remoteFp: -1, result: null, stallShown: false,
      lastLocalStats: null, matchOverWinner: undefined, matchOverAt: 0, canRejoin: false
    };
  }

  function now() { return Input.now(); }

  function init() {
    bannerEl = document.getElementById('banner');
    netInfoEl = document.getElementById('netInfo');
    debugEl = document.getElementById('debugInfo');
    netBtn = document.getElementById('netBtn');
    try {
      var q = new URLSearchParams(root.location.search);
      if (q.has('rb')) rbParam = Math.max(0, Math.min(C.MAX_ROLLBACK_TICKS, parseInt(q.get('rb'), 10) || 0));
    } catch (e) { /* 無視 */ }
    // http(s) で #room=XXXXXX から開いたら、コード入力に入れておく（勝手には接続しない）
    var m = /^#room=([0-9A-Za-z-]{6,8})$/.exec(root.location.hash || '');
    if (m && /^https?:$/.test(root.location.protocol)) setTimeout(function () { showJoinInput(m[1]); }, 0);
  }

  function fingerprint() {
    if (myFingerprint < 0) myFingerprint = Sim.fingerprint();
    return myFingerprint;
  }

  // =====================================================================
  // 画面
  // =====================================================================
  function enter() {
    var av = Net.availability();
    if (av !== 'ok') {
      var text = av === 'loading' ? '通信の準備中です。少し待ってから、もう一度押してください' :
        (av === 'unsupported' ? 'このブラウザではオンライン対戦が使えません' : '通信の準備ができませんでした（インターネット接続を確認してください）。オンライン以外のモードは遊べます');
      UI.toast(text, 3200);
      return;
    }
    shutdown();
    app.screen = 'onEntry';
    on.phase = 'entry';
    UI.show(UI.onlineEntry(), 'menu-screen');
  }

  function showMessage(title, text, buttons) {
    app.screen = 'onMessage';
    on.phase = 'message';
    hideBanner();
    UI.show(UI.onlineMessage({ title: title, text: text, buttons: buttons }), 'menu-screen');
  }

  var ERRORS = {
    server: { title: 'つながりませんでした', text: '通信サーバーにつながりませんでした。インターネット接続を確認して、もう一度ためしてください' },
    notfound: { title: '部屋が見つかりません', text: '部屋が見つかりません。コードが合っているか、相手が部屋を開いたままか確認してください' },
    full: { title: '入れませんでした', text: 'この部屋はもう対戦中です' },
    version: { title: '版がちがいます', text: 'ゲームの版がちがいます。2人とも画面を再読み込みしてください' },
    p2p: { title: '相手とつながりませんでした', text: '相手とつながりませんでした。会社・学校の Wi-Fi や一部のモバイル回線では、つながらないことがあります。別の回線（スマホのテザリングなど）で試すか、『ふたりで』で同じ画面で遊んでね。部屋を作った人も、別の回線で作り直すと入れることがあります' },
    unsupported: { title: 'オンライン対戦が使えません', text: 'このブラウザではオンライン対戦が使えません' }
  };
  function showError(kind, retryAction) {
    var e = ERRORS[kind] || ERRORS.server;
    var buttons = [];
    if (kind === 'notfound' || kind === 'full') buttons.push({ action: 'onJoinInput', label: 'コードを入れなおす', big: true });
    else if (retryAction && kind !== 'version' && kind !== 'unsupported') buttons.push({ action: retryAction, label: 'もう一度', big: true });
    buttons.push({ action: 'online', label: 'もどる' });
    closeNet();
    Audio.play('disconnect');
    showMessage(e.title, e.text, buttons);
  }

  // =====================================================================
  // ホスト
  // =====================================================================
  function startHost() {
    shutdown();
    on.role = 'host';
    on.phase = 'hostOpening';
    app.screen = 'onHost';
    UI.show(UI.onlineHost({ code: '' }), 'menu-screen');
    on.host = Net.createHost({
      onOpen: function (code) {
        on.code = code;
        on.phase = 'hostWaiting';
        renderHostWaiting('');
      },
      onConnection: onHostConnection,
      onError: function (kind) { on.host = null; showError(kind, 'onHost'); },
      onServerLost: function () { if (on.phase === 'hostWaiting') renderHostWaiting('サーバーに再接続中…'); },
      onServerBack: function () { if (on.phase === 'hostWaiting') renderHostWaiting(''); },
      onConnectFailed: function () {
        if (on.phase === 'hostWaiting') renderHostWaiting('だれかが入ろうとしましたが、つながりませんでした（回線の相性）。別の回線で試してね');
      }
    });
  }
  function renderHostWaiting(status) {
    app.screen = 'onHost';
    UI.show(UI.onlineHost({ code: on.code, status: status }), 'menu-screen');
  }

  function onHostConnection(conn) {
    if (on.phase === 'message' && on.canRejoin && !on.conn) waitAgain();
    if (on.conn || on.phase !== 'hostWaiting') {   // 最初の1人だけ受け入れる
      conn.send({ t: 'reject', reason: 'full' });
      setTimeout(function () { conn.close(); }, 400);
      return;
    }
    on.conn = conn;
    on.lastRecvAt = now();
    attachConn(conn);
    clearTimeout(on.helloTimer);
    on.helloTimer = setTimeout(function () { if (on.conn === conn && on.phase === 'hostWaiting') { conn.close(); on.conn = null; } }, HELLO_TIMEOUT_MS);
  }

  // =====================================================================
  // 参加者
  // =====================================================================
  function showJoinInput(prefill) {
    if (Net.availability() !== 'ok') { enter(); return; }
    closeNet();
    on.phase = 'joinInput';
    app.screen = 'onJoin';
    var v = prefill || '';
    var p = Codes.parseRoomCode(v);
    UI.show(UI.onlineJoin({ value: v, ready: p.ok, error: v && !p.ok && p.code.length >= 6 ? '部屋コードが正しくありません' : '' }), 'menu-screen');
    var input = document.getElementById('codeInput');
    if (input) {
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); startJoin(); } });
      if (!prefill && !app.touchMode) input.focus();
    }
  }
  function onInput(e) {
    if (!e.target || e.target.id !== 'codeInput') return;
    var p = Codes.parseRoomCode(e.target.value);
    var btn = document.getElementById('joinBtn'), err = document.getElementById('codeErr');
    if (btn) btn.disabled = !p.ok;
    if (err) err.textContent = (!p.ok && p.code.length >= Codes.CODE_LEN) ? '部屋コードが正しくありません' : '';
  }
  function startJoin() {
    var input = document.getElementById('codeInput');
    var p = Codes.parseRoomCode(input ? input.value : '');
    if (!p.ok) { var err = document.getElementById('codeErr'); if (err) err.textContent = '部屋コードが正しくありません'; return; }
    shutdown();
    on.role = 'guest';
    on.code = p.code;
    on.phase = 'joining';
    app.screen = 'onJoining';
    UI.show(UI.onlineBusy({ title: '部屋をさがしています…', text: Codes.formatRoomCode(p.code) }), 'menu-screen');
    on.join = Net.join(p.code, {
      onConnected: function (conn) {
        on.conn = conn;
        on.lastRecvAt = now();
        attachConn(conn);
        conn.send({ t: 'hello', proto: C.NET_PROTOCOL_VERSION, rules: C.RULES_VERSION, fp: fingerprint(), app: C.APP_VERSION });
        on.helloTimer = setTimeout(function () { if (on.phase === 'joining') showError('p2p', 'onJoinRetry'); }, HELLO_TIMEOUT_MS);
      },
      onError: function (kind) { on.join = null; showError(kind, 'onJoinRetry'); },
      onRoomFound: function () {
        // 部屋の主が応答した。ここから P2P がつながるまで（回線によっては時間がかかる・つながらない）
        if (on.phase === 'joining') UI.show(UI.onlineBusy({ title: '部屋が見つかりました。相手とつないでいます…', text: Codes.formatRoomCode(on.code) }), 'menu-screen');
      }
    });
  }

  // =====================================================================
  // 受信
  // =====================================================================
  function attachConn(conn) {
    conn.onMessage = function (msg) { if (on.conn === conn) onMessage(msg); };
    conn.onClose = function () { if (on.conn === conn) onDisconnect('close'); };
  }

  function onMessage(msg) {
    on.lastRecvAt = now();
    switch (msg.t) {
      case 'ping': send({ t: 'pong', id: msg.id, ts: msg.ts }); break;
      case 'pong': if (msg.ts <= now()) addRtt(now() - msg.ts); break;
      case 'hello': onHello(msg); break;
      case 'welcome': onWelcome(msg); break;
      case 'reject': showError(msg.reason === 'full' ? 'full' : 'version'); break;
      case 'pick': on.theirs = { skin: msg.skin, type: msg.type, decided: msg.decided }; updateRemoteStatus(); maybeStartAsHost(); break;
      case 'start': if (on.role === 'guest') beginMatch(msg.matchId, msg.config, msg.D, msg.rb); break;
      case 'in': case 'hash': case 'snap': case 'decide': routeToSession(msg); break;
      case 'away': on.remoteAway = true; on.remoteAwayAt = now(); break;
      case 'back': onRemoteBack(); break;
      case 'concede': if (msg.m === on.matchId) onConcede(); break;
      case 'rematch': onRematch(msg); break;
      case 'bye': onBye(msg.reason); break;
    }
  }

  // 相手が画面に戻った: 試合中なら 3,2,1 から再開。コマ選び・リザルトで止めていた開始をやり直す
  function onRemoteBack() {
    on.remoteAway = false;
    if (on.phase === 'match') on.holdUntil = now() + C.BACK_COUNTDOWN_MS;
    maybeStartAsHost();
    maybeRematch();
  }
  // 相手が「離れすぎたので負け」と自分で認めた（相手の画面ではもう負けのリザルト）
  function onConcede() {
    if (on.phase !== 'match') return;
    on.remoteAway = false;
    finishMatch(on.session ? on.session.local : 0, 'forfeitWin');
  }

  function onHello(msg) {
    if (on.role !== 'host' || on.phase !== 'hostWaiting') return;
    clearTimeout(on.helloTimer);
    if (msg.proto !== C.NET_PROTOCOL_VERSION || msg.rules !== C.RULES_VERSION) {
      send({ t: 'reject', reason: 'version' });
      var c = on.conn; on.conn = null;
      setTimeout(function () { if (c) c.close(); }, 400);
      return;
    }
    on.remoteFp = msg.fp;
    send({ t: 'welcome', proto: C.NET_PROTOCOL_VERSION, rules: C.RULES_VERSION, fp: fingerprint() });
    connected();
  }
  function onWelcome(msg) {
    if (on.role !== 'guest' || on.phase !== 'joining') return;
    clearTimeout(on.helloTimer);
    if (msg.proto !== C.NET_PROTOCOL_VERSION || msg.rules !== C.RULES_VERSION) { showError('version'); return; }
    on.remoteFp = msg.fp;
    connected();
  }
  function connected() {
    Audio.play('join');
    UI.toast('つながりました！', 1500);
    on.room = { wins: 0, losses: 0 };
    if (on.remoteFp !== fingerprint()) UI.toast('この組み合わせでは動きがずれることがあります（自動で直します）', 3500);
    enterSelect();
  }

  function send(msg) { if (on.conn) on.conn.send(msg); }

  // =====================================================================
  // コマ選び（オンライン）
  // =====================================================================
  function enterSelect() {
    endSession();
    on.phase = 'select';
    on.mine = { skin: 'random', type: 1, decided: false };
    on.theirs.decided = false;
    on.rematch = { mine: false, theirs: false };
    App.openSelect('online');
    updateRemoteStatus();
    sendPick();
  }
  function sendPick() {
    var s = app.sel;
    if (!s || s.mode !== 'online' || on.phase !== 'select') return;
    var pn = s.panels[0];
    if (pn.decided && !on.mine.decided) {
      var skin = App.resolvePick(pn);
      App.rememberPick(s);
      on.mine = { skin: C.SKINS[skin].id, type: C.SKINS[skin].type, decided: true, idx: skin };
    } else if (!pn.decided) {
      var cur = pn.items[pn.idx];
      on.mine = { skin: cur >= 0 ? C.SKINS[cur].id : 'random', type: cur >= 0 ? C.SKINS[cur].type : 1, decided: false };
    }
    send({ t: 'pick', skin: on.mine.skin, type: on.mine.type, decided: on.mine.decided });
    updateRemoteStatus();
    maybeStartAsHost();
  }
  function updateRemoteStatus() {
    if (!app.sel || app.sel.mode !== 'online') return;
    var t = on.theirs, name = '';
    var idx = App.skinIndexById(t.skin);
    if (idx >= 0) name = C.SKINS[idx].name;
    var txt = t.decided ? 'あいて: ' + (name || C.TYPES[t.type].name + 'のコマ') + ' に決定！' : 'あいて: えらび中…';
    var rtt = medianRtt();
    if (rtt > 0) txt += '　（通信 ' + Math.round(rtt) + 'ms）';
    if (on.mine.decided && !t.decided) txt += '　あいてを待っています';
    app.sel.remote = txt;
    App.renderSelect();
  }

  function maybeStartAsHost() {
    if (on.role !== 'host' || on.phase !== 'select' || !on.mine.decided || !on.theirs.decided || on.pendingStart) return;
    if (on.remoteAway || on.selfAwayAt) return;   // どちらかが画面を離れている間は始めない（戻ったら始める）
    var theirIdx = App.skinIndexById(on.theirs.skin);
    var theirSkin = theirIdx >= 0 && C.SKINS[theirIdx].type === on.theirs.type ? on.theirs.skin : baseSkinOfType(on.theirs.type);
    var config = { types: [on.mine.type, on.theirs.type], skins: [on.mine.skin, theirSkin], roundsToWin: C.ROUNDS_TO_WIN_ONLINE,
      aimAssist: true, comeback: true, typeDiff: true };
    startNewMatchAsHost(config);
  }
  function startNewMatchAsHost(config) {
    var rtt = medianRtt();
    var D = rbParam > 0 ? NetSession.chooseDelay(rtt) : lockstepDelay(rtt);
    var matchId = 1 + Math.floor(Math.random() * 2000000000);   // 前の試合の遅れたメッセージと混ざらないよう毎回変える
    if (matchId === on.matchId) matchId = matchId % 2000000000 + 1;
    on.pendingStart = { matchId: matchId, config: config, D: D };
    send({ t: 'start', matchId: matchId, config: config, D: D, rb: rbParam });
    // 参加者に届くまでの片道ぶん待ってから tick 0 を始める（12.6）
    setTimeout(function () {
      var ps = on.pendingStart;
      if (!ps || ps.matchId !== matchId || !on.conn) return;
      on.pendingStart = null;
      beginMatch(matchId, config, D, rbParam);
    }, rtt / 2);
  }
  // 段階1（ロックステップ）だけで遊ぶとき（?rb=0）は、片道ぶん + 1 tick の遅延にする
  function lockstepDelay(rtt) {
    return Math.max(C.INPUT_DELAY_MIN, Math.min(C.INPUT_DELAY_MAX, Math.ceil(rtt / 2 / 16.7) + 1));
  }
  function baseSkinOfType(type) {
    for (var i = 0; i < C.SKINS.length; i++) if (!C.SKINS[i].unlock && C.SKINS[i].type === type) return C.SKINS[i].id;
    return C.SKINS[2].id;
  }

  // =====================================================================
  // 試合
  // =====================================================================
  function beginMatch(matchId, config, D, rb) {
    endSession();
    App.endMatch();
    on.matchId = matchId;
    on.config = config;
    var local = on.role === 'host' ? 0 : 1;
    on.session = new NetSession({ local: local, D: D, config: config, matchId: matchId, maxRollback: rb, isHost: on.role === 'host', send: send });
    on.session.rttMs = medianRtt();
    on.phase = 'match';
    on.menuOpen = false;
    on.rematch = { mine: false, theirs: false };
    on.result = null;
    on.stallShown = false;
    clearMatchOver();
    // コマ選びの間から離れていた分は数えない（試合の始まりから 20 秒。両方の画面で同じ基準にする）
    if (on.remoteAway) on.remoteAwayAt = now();
    if (on.selfAwayAt) on.selfAwayAt = now();
    app.screen = 'match';
    app.mode = 'online';
    on.skinIdx = config.skins.map(function (id, i) { var k = App.skinIndexById(id); return k >= 0 ? k : App.skinIndexById(baseSkinOfType(config.types[i])); });
    Input.clearLatches();
    Render.clearCorrection();
    Fx.reset(); Fx.setSilent(false);
    Fx.setCelebrate([local === 0, local === 1]);   // 紙吹雪は自分が取ったときだけ
    Audio.play('hyoshigi', 0);
    UI.hide();
    App.layoutHudButtons();
    // 先に届いていた、この試合の入力を流し込む
    var q = on.queued; on.queued = [];
    q.forEach(function (m) { if (m.m === matchId) on.session.onMessage(m); });
  }

  function routeToSession(msg) {
    if (on.session && msg.m === on.matchId) on.session.onMessage(msg);
    else if (on.pendingStart && msg.m === on.pendingStart.matchId) on.queued.push(msg);
    else if (on.role === 'host' && !on.session && on.phase === 'select') on.queued.push(msg);
  }

  function inMatch() { return on.phase === 'match' && !!on.session; }
  function state() { return on.session ? on.session.state : null; }

  function update(dt) {
    common(dt);
    var s = on.session;
    if (!s || on.phase !== 'match') return;
    s.rttMs = medianRtt();
    // 相手が離れている・自分が離れている・戻った直後の 3,2,1 の間は進めない
    s.hold = pressBlocked();
    if (s.hold) s.pressLatch = false;
    // 試合が決まったら、最後の決まり手の判子を見せ終わってからリザルトへ
    //（参加者は決着の確定が遅れて届くので、判子の前にリザルトに切り替わってしまうことがある）
    if (on.matchOverWinner !== undefined) {
      if (now() >= on.matchOverAt) { var w = on.matchOverWinner; on.matchOverWinner = undefined; finishMatch(w, ''); }
      return;
    }
    s.update(dt);
    var evs = s.takeEvents();
    for (var i = 0; i < evs.length; i++) {
      Fx.handleEvent(evs[i], s.state, null);
      if (evs[i].type === 'matchOver') {
        on.matchOverWinner = evs[i].winner;
        on.matchOverAt = now() + Math.min(MATCH_OVER_HOLD_MAX_MS, Fx.stampBusyMs());
        return;
      }
    }
    for (var k = 0; k < 2; k++) {
      if (s.correction[k].dx || s.correction[k].dy) { Render.addCorrection(k, s.correction[k].dx, s.correction[k].dy); s.correction[k].dx = s.correction[k].dy = 0; }
    }
    matchBanners(s);
    if (s.stalled && s.stallMs >= C.DISCONNECT_TIMEOUT_MS && !on.remoteAway && !on.selfAwayAt) onDisconnect('stall');
    updateNetButton();
    if (app.debug) showDebug(s);
  }

  // 「通信待ち…」・相手が離れたときのカウントダウン・再開の 3,2,1
  function matchBanners(s) {
    var t = now();
    if (on.remoteAway) {
      var left = Math.ceil((C.AWAY_FORFEIT_MS - (t - on.remoteAwayAt)) / 1000);
      if (left <= 0) { forfeitWin(); return; }
      showBanner('相手が画面を離れました…（あと ' + left + ' 秒で不戦勝）');
    } else if (t < on.holdUntil) {
      showBanner(String(Math.ceil((on.holdUntil - t) / 1000)));
    } else if (s.stalled && s.stallMs >= C.STALL_NOTICE_MS) {
      showBanner('通信待ち…');
    } else hideBanner();
  }

  // 押した瞬間: 突進の予約と、音・矢印の光（12.4）
  function press() {
    var s = on.session;
    if (!s || on.menuOpen || on.matchOverWinner !== undefined) return;
    // 相手を待つ間（離席・3,2,1）と、はっけよいの前の押下は捨てる（ローカル対戦と同じ。D tick 後に効いてしまわないように）
    if (pressBlocked() || s.state.phase !== PHASE.ACTIVE) return;
    s.press();
    var k = s.state.koma[s.local];
    var canDash = k.alive && s.state.phase === PHASE.ACTIVE && k.cooldown <= s.D;
    Fx.pressFeedback(s.local, canDash);
  }
  function pressBlocked() { return now() < on.holdUntil || on.remoteAway || on.selfAwayAt > 0; }
  function pointerPress(info) {
    if (on.menuOpen) return;
    press();
  }

  function view() {
    var s = on.session, local = s ? s.local : 0;
    var names = local === 0 ? ['あなた', 'あいて'] : ['あいて', 'あなた'];
    return { mode: 'online', split: false, touch: app.touchMode, guest: local === 1, local: local,
      skins: (on.skinIdx || [2, 5]).map(function (i) { return C.SKINS[i]; }), names: names, hud: true,
      guide: false, keyHints: false, cpuAim: [-1, -1] };
  }

  // =====================================================================
  // 試合の終わり・リザルト・再戦
  // =====================================================================
  function finishMatch(winner, reason) {
    on.matchOverWinner = undefined;
    var s = on.session;
    var local = s ? s.local : (on.role === 'host' ? 0 : 1);
    var st = s ? s.state : null;
    on.phase = 'result';
    hideBanner();
    var won = winner === local;
    recordMatch(winner, local, st);
    var names = local === 0 ? ['あなた', 'あいて'] : ['あいて', 'あなた'];
    var colors = local === 0 ? C.PLAYER_COLORS : [C.PLAYER_COLORS[1], C.PLAYER_COLORS[0]];
    var unlocked = App.commitUnlocks();
    var res = {
      mode: 'online', split: false, winner: winner, happy: won,
      winnerSkin: winner >= 0 && on.skinIdx ? on.skinIdx[winner] : -1, winnerColor: winner === local ? C.PLAYER_COLORS[0] : C.PLAYER_COLORS[1],
      title: reason === 'forfeitWin' ? '不戦勝！' : (reason === 'forfeitLose' ? '時間切れで負けになりました' : (won ? 'あなたの優勝！' : 'あいての優勝…')),
      score: st ? (st.scores[local] + ' − ' + st.scores[1 - local]) : '',
      kimarite: st ? App.kimariteList(st) : [], stats: st ? App.funStats(st, names, colors) : [], extra: [],
      buttons: [{ action: 'onRematch', label: 'もう1回', big: true, sub: app.touchMode ? '' : 'Enter / Space' },
        { action: 'onChangeKoma', label: 'コマを変える' }, { action: 'onlineLeave', label: '部屋を出る' }]
    };
    // 「あと少しで残ってた！」は負けた側にだけ出す
    if (st && winner >= 0 && !won && App.closeCall(st, local)) res.extra.push('あと少しで残ってた！');
    res.extra.push('この部屋で ' + on.room.wins + '勝' + on.room.losses + '敗');
    unlocked.forEach(function (u) { res.extra.push('新しいコマ「' + u + '」が使えるようになった！'); });
    on.result = res;
    endSession();
    App.showResult(res);
    renderRematchState();
  }

  // 戦績に1試合を足す（保存は呼び出し側の commitUnlocks で）
  function recordMatch(winner, local, st) {
    if (winner >= 0) {
      if (winner === local) { app.records.online.wins++; on.room.wins++; } else { app.records.online.losses++; on.room.losses++; }
    }
    if (st) app.records.selfOuts += st.roundLog.filter(function (r) { return r[1] === C.KIMARITE.ISAMIASHI && r[2] === local; }).length;
  }

  function renderRematchState() {
    var btn = UI.el().querySelector('[data-action="onRematch"]');
    if (!btn) return;
    if (on.rematch.mine) btn.innerHTML = 'OK！<small>あいてを待っています</small>';
    else if (on.rematch.theirs) btn.innerHTML = 'もう1回<small>あいては OK！</small>';
  }

  function requestRematch() {
    if (on.phase !== 'result' || on.rematch.mine || !App.resultUnlocked()) return;
    on.rematch.mine = true;
    send({ t: 'rematch', ready: true });
    Audio.play('hyoshigi', 1);
    renderRematchState();
    maybeRematch();
  }
  function onRematch(msg) {
    if (msg.change) {
      if (on.phase === 'match' && on.matchOverWinner !== undefined) finishMatch(on.matchOverWinner, '');   // 判子を待っている間に相手が「コマを変える」
      if (on.phase === 'result') enterSelect();   // コマ選びの最中に届いたものは無視する（自分の選びかけを消さない）
      return;
    }
    on.rematch.theirs = msg.ready;
    renderRematchState();
    maybeRematch();
  }
  function maybeRematch() {
    if (on.role !== 'host' || on.phase !== 'result' || !on.rematch.mine || !on.rematch.theirs || !on.config) return;
    if (on.remoteAway || on.selfAwayAt || on.pendingStart) return;
    startNewMatchAsHost(on.config);
  }
  function changeKoma() {
    send({ t: 'rematch', ready: false, change: true });
    enterSelect();
  }

  // 相手が戻らなかった（20 秒）→ 不戦勝
  function forfeitWin() {
    if (on.phase !== 'match') return;
    send({ t: 'bye', reason: 'forfeit' });
    var local = on.session ? on.session.local : 0;
    on.remoteAway = false;
    finishMatch(local, 'forfeitWin');
  }

  // =====================================================================
  // 切断・部屋を出る
  // =====================================================================
  function onBye(reason) {
    if (reason === 'forfeit') {
      // 相手の画面で時間切れになった（自分が離れていた）
      if (on.phase === 'match') { var local = on.session ? on.session.local : 0; finishMatch(1 - local, 'forfeitLose'); }
      return;
    }
    onDisconnect('leave');
  }

  function onDisconnect(why) {
    if (on.phase === 'none' || on.phase === 'message') return;
    var wasMatch = on.phase === 'match';
    var s = on.session, decided = false;
    if (wasMatch && s && on.matchOverWinner !== undefined) {
      // 試合は決まっていて、最後の判子を見せている間に切れた → 結果をそのまま記録する
      recordMatch(on.matchOverWinner, s.local, s.state);
      App.commitUnlocks();
      decided = true;
    } else if (wasMatch && s) {
      // 2 本以上リードしていたら不戦勝として記録する（12.8）
      var local = s.local, sc = s.state.scores;
      if (sc[local] - sc[1 - local] >= 2) { app.records.online.wins++; App.saveRecords(); }
    }
    endSession();
    if (on.conn) { on.conn.close(); on.conn = null; }
    if (on.join) { on.join.destroy(); on.join = null; }
    Fx.clearAll();   // 切断の札の後ろに紙吹雪・判子が残らないように（artist）
    Audio.play('disconnect');
    var text = why === 'leave' ? '相手が部屋を出ました' : '相手との通信が切れました';
    if (decided) text += '（この試合の結果は記録しました）';
    var buttons = [];
    if (on.role === 'host' && on.host && !on.host.destroyed) buttons.push({ action: 'onWaitAgain', label: '同じ部屋で待つ', big: true });
    buttons.push({ action: 'title', label: 'タイトルへ' });
    on.phase = 'message';
    App.endMatch();
    app.screen = 'onMessage';
    hideBanner();
    on.canRejoin = on.role === 'host' && !!on.host && !on.host.destroyed;
    UI.show(UI.onlineMessage({ title: wasMatch && !decided ? '試合は無効になりました' : '切断', text: text, buttons: buttons }), 'menu-screen');
    App.layoutHudButtons();
  }

  function waitAgain() {
    if (!on.host || on.host.destroyed) { startHost(); return; }
    if (on.conn) { on.conn.close(); on.conn = null; }
    clearTimeout(on.helloTimer);
    on.canRejoin = false;
    on.phase = 'hostWaiting';
    on.remoteAway = false; on.remoteAwayAt = 0; on.holdUntil = 0;
    on.theirs = { skin: 'random', type: 1, decided: false };
    renderHostWaiting('');
  }

  function leave() {
    send({ t: 'bye', reason: 'leave' });
    var c = on.conn;
    on.conn = null;
    setTimeout(function () { if (c) c.close(); closeNet(); enter(); }, 150);
    endSession();
    on.phase = 'none';
    hideBanner();
  }

  function clearMatchOver() { on.matchOverWinner = undefined; on.matchOverAt = 0; }
  function endSession() {
    clearMatchOver();
    on.session = null;
    on.pendingStart = null;
    hideBanner();
    if (netBtn) netBtn.classList.add('hidden');
    if (debugEl) debugEl.classList.add('hidden');
  }

  function closeNet() {
    clearTimeout(on.helloTimer);
    if (on.conn) { on.conn.close(); on.conn = null; }
    if (on.host) { on.host.destroy(); on.host = null; }
    if (on.join) { on.join.destroy(); on.join = null; }
  }

  // 何もかも閉じる（タイトルへ戻るときなど）
  function shutdown() {
    if (on.conn && (on.phase === 'select' || on.phase === 'match' || on.phase === 'result')) on.conn.send({ t: 'bye', reason: 'leave' });
    var c = on.conn, h = on.host, j = on.join;
    on.conn = null; on.host = null; on.join = null;
    // bye が届くよう、閉じるのを少し待つ
    setTimeout(function () { if (c) c.close(); if (h) h.destroy(); if (j) j.destroy(); }, 150);
    clearTimeout(on.helloTimer);
    endSession();
    var room = on.room;
    on = blank();
    on.room = room;
    hideBanner();
    if (netInfoEl) netInfoEl.classList.add('hidden');
  }

  // =====================================================================
  // 共通の見張り（ping・無通信の切断・タブを離れた時間）
  // =====================================================================
  function common(dt) {
    on.clock += dt;
    if (!on.conn || on.phase === 'message' || on.phase === 'none') return;
    var interval = on.phase === 'select' ? C.PING_INTERVAL_SELECT_MS : C.PING_INTERVAL_MATCH_MS;
    on.pingAcc += dt;
    if (on.pingAcc >= interval) { on.pingAcc = 0; send({ t: 'ping', id: ++on.pingId, ts: now() }); }
    if (!on.remoteAway && !on.selfAwayAt && now() - on.lastRecvAt > C.DISCONNECT_TIMEOUT_MS && on.phase !== 'joining' && on.phase !== 'hostWaiting') onDisconnect('timeout');
    slowWarning();
  }
  function idle(dt) { common(dt); }

  function addRtt(ms) {
    on.rtts.push(ms);
    if (on.rtts.length > RTT_KEEP) on.rtts.shift();
    if (on.phase === 'select') updateRemoteStatus();
  }
  function medianRtt() {
    if (!on.rtts.length) return 60;
    var a = on.rtts.slice().sort(function (x, y) { return x - y; });
    return a[a.length >> 1];
  }
  function slowWarning() {
    if (on.phase !== 'match' || on.warnedSlow) return;
    if (medianRtt() >= C.RTT_WARN_MS) {
      if (!on.slowSince) on.slowSince = now();
      if (now() - on.slowSince >= C.RTT_WARN_HOLD_MS) { on.warnedSlow = true; UI.toast('通信が遅めです。動きがカクつくことがあります', 3000); }
    } else on.slowSince = 0;
  }

  function updateNetButton() {
    if (!netBtn) return;
    netBtn.classList.remove('hidden');
    var rtt = medianRtt();
    netBtn.setAttribute('data-q', rtt < C.RTT_GOOD_MS ? 'good' : (rtt < C.RTT_OK_MS ? 'ok' : 'bad'));
    var warn = netBtn.querySelector('.net-warn');
    if (warn) warn.classList.toggle('hidden', !(on.session && desyncCount(on.session) > C.DESYNC_WARN_COUNT));
    if (netInfoEl && !netInfoEl.classList.contains('hidden') && on.session) {
      netInfoEl.textContent = '通信 ' + Math.round(rtt) + 'ms ・ 遅延 ' + on.session.D + ' コマ';
    }
  }
  // ずれの回数（ホストも参加者も同じ数え方。参加者の「ずれ→修復」を2回に数えない）
  function desyncCount(s) { return Math.max(s.stats.desyncs, s.stats.repairs); }
  function toggleNetInfo() { if (netInfoEl) netInfoEl.classList.toggle('hidden'); }

  function showDebug(s) {
    if (!debugEl) return;
    debugEl.classList.remove('hidden');
    var ok = 0;
    for (var k in s.hashCompared) if (s.hashCompared[k] === 'ok') ok++;
    debugEl.textContent = 'RTT ' + Math.round(medianRtt()) + 'ms D=' + s.D + ' rb=' + s.maxRollback + ' tick ' + s.state.tick +
      ' 確定 ' + s.confirmedTick() + ' 巻戻し ' + s.stats.rollbacks + '(最大' + s.stats.maxDepth + ') 待ち ' + s.stats.stallCount +
      ' hash一致 ' + ok + ' ずれ ' + s.stats.desyncs + ' 修復 ' + s.stats.repairs + (Net.getNetsim() ? ' netsim ' + JSON.stringify(Net.getNetsim()) : '');
  }

  function showBanner(text) { if (bannerEl) { bannerEl.textContent = text; bannerEl.classList.remove('hidden'); } }
  function hideBanner() { if (bannerEl) bannerEl.classList.add('hidden'); }

  // ---- タブを隠した・戻った（12.8）----
  function onHidden() {
    if (!on.conn || on.phase === 'none' || on.phase === 'message') return false;
    on.selfAwayAt = now();
    send({ t: 'away' });
    return true;
  }
  function onVisible() {
    if (!on.conn || !on.selfAwayAt) return;
    var away = now() - on.selfAwayAt;
    on.selfAwayAt = 0;
    on.lastRecvAt = now();
    if (on.phase === 'match' && away >= C.AWAY_FORFEIT_MS) {
      // 離れすぎた → 自分の負け。相手にも「負けを認めた」と伝えて、両方の結果をそろえる
      var local = on.session ? on.session.local : 0;
      send({ t: 'concede', m: on.matchId });
      finishMatch(1 - local, 'forfeitLose');
      send({ t: 'back' });
      return;
    }
    send({ t: 'back' });
    if (on.phase === 'match') on.holdUntil = now() + C.BACK_COUNTDOWN_MS;
    maybeStartAsHost();
    maybeRematch();
  }

  // ---- 試合中のメニュー（オンラインにポーズはない）----
  function openMenu() {
    if (on.menuOpen) return;
    on.menuOpen = true;
    UI.show(UI.pause({ online: true }), 'overlay');
  }
  function closeMenu() {
    on.menuOpen = false;
    UI.hide();
  }

  // ---- キー（オンラインの画面にいるときだけ横取りする）----
  function handlesKey(code) {
    if (on.phase === 'match' && on.session) {
      if (code === 'Escape' || code === 'KeyP') { if (on.menuOpen) closeMenu(); else openMenu(); return true; }
      if (!on.menuOpen && App.routeKey(code, 'online') === 0) press();
      return true;
    }
    if (on.phase === 'result' && app.screen === 'result') {
      if (App.isConfirmKey(code)) requestRematch();
      else if (!App.moveMenuFocus(code) && App.routeKey(code, 'online') === 0) requestRematch();
      return true;
    }
    if ((on.phase === 'entry' || on.phase === 'message' || on.phase === 'joinInput') && code === 'Escape') { action('online'); return true; }
    return false;
  }

  // ---- ボタン ----
  function action(name) {
    switch (name) {
      case 'online': enter(); return true;
      case 'onHost': startHost(); return true;
      case 'onJoinInput': showJoinInput(on.code && on.role === 'guest' ? on.code : ''); return true;
      case 'onJoin': startJoin(); return true;
      case 'onJoinRetry': showJoinInput(on.code); return true;
      case 'onCopy': copyCode(); return true;
      case 'onCancel': shutdown(); enter(); return true;
      case 'onlineLeave': leave(); return true;
      case 'onWaitAgain': waitAgain(); return true;
      case 'onRematch': requestRematch(); return true;
      case 'onChangeKoma': changeKoma(); return true;
    }
    return false;
  }

  // 部屋コードのコピー（clipboard → execCommand → 選択して表示）
  function copyCode() {
    var text = 'ぶつかりコマ相撲で勝負！ 部屋コード ' + Codes.formatRoomCode(on.code);
    if (/^https?:$/.test(root.location.protocol)) text += '\n' + root.location.origin + root.location.pathname + '#room=' + on.code;
    var done = function () { UI.toast('コピーしました', 1500); };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) { done(); return; }
      var codeEl = document.getElementById('roomCode');
      if (codeEl) { var r = document.createRange(); r.selectNodeContents(codeEl); var sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      UI.toast('コードを選んだので、長押しや Ctrl+C でコピーしてね', 3000);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  KS.Online = {
    init: init, inMatch: inMatch, state: state, update: update, idle: idle, view: view, pointerPress: pointerPress,
    handlesKey: handlesKey, action: action, onInput: onInput, sendPick: sendPick, leave: leave, shutdown: shutdown,
    onHidden: onHidden, onVisible: onVisible, openMenu: openMenu, closeMenu: closeMenu, toggleNetInfo: toggleNetInfo,
    debugState: function () { return on; }
  };
  init();
})(typeof window !== 'undefined' ? window : globalThis);
