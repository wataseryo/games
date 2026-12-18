/*
 * online.js — 「離れた友達と」の流れ。部屋・試合・再戦・困ったときの案内。
 * 通信は net.js、試合の進め方は netsession.js、絵は netscreens.js。画面の切り替えは main.js から受け取った hooks で行う。
 *
 * 段階（on.phase）: none / busy / entry / wait / code / room / match / result / message
 * sim では ホスト＝P1・ゲスト＝P2。画面では、どちらの端末でも自分を P1（左の町）として描く（viewOf・mirror）。
 */
(function (root) {
  'use strict';
  const TH = root.TH;
  const C = TH.C, Sim = TH.Sim, Net = TH.Net, Codes = TH.Codes, NetSession = TH.NetSession;
  const RTT_KEEP = 9, RTT_FIRST = 60, QUEUE_MAX = 300, BYE_WAIT = 200, PINGS_MAX = 30;
  const INPUT = document.getElementById('codeInput');
  let app = null, hooks = null, fp = -1;
  let on = blank();

  function blank() {
    return {
      phase: 'none', role: '', code: '', note: '', error: '', message: null,
      host: null, join: null, link: null, helloTimer: 0,
      foeLook: { town: -1, pattern: -1 }, room: { w: 0, l: 0 }, choose: null,
      rtts: [], pings: new Map(), pingNo: 0, pingAt: 0, tickAt: 0, heardAt: 0, slowAt: 0, slowTold: false,
      foeAway: 0, selfAway: 0, holdUntil: 0,                  // 離れた時刻（0＝いる）、3・2・1 の終わり
      session: null, start: null, starting: 0, queued: [],
      mine: false, theirs: false, lobby: false, forfeit: '',  // もう1回を押したか・相手が部屋へ戻ったか・不戦勝
      emoteAt: -1e9
    };
  }
  function now() { return root.performance.now(); }
  function fingerprint() { if (fp < 0) fp = Sim.fingerprint(); return fp; }
  function send(msg) { if (on.link) on.link.send(msg); }
  function show(phase, screen) { on.phase = phase; syncInput(); hooks.go(screen); }

  // ---------- 案内の言葉 ----------
  const CHECK_NET = ['ネットの接続を たしかめてね', '（ほかの遊びは このまま遊べます）'];
  const FAIL = {
    lib: ['通信の準備が できませんでした', CHECK_NET],
    server: ['通信サーバーに つながりませんでした', CHECK_NET],
    notfound: ['部屋が 見つかりません', ['コードと、友達が部屋を開いているか', 'たしかめてね']],
    full: ['この部屋は もういっぱいです', ['']],
    version: ['ゲームの版が ちがいます', ['2人とも 読みこみ直してね']],
    p2p: ['2人の回線の組み合わせでは つながりませんでした', ['① 片方をスマホのモバイル回線（テザリング）にする', '② 部屋を作る人を 入れかえる', '③ 同じWi-Fiで遊ぶ　 を、ためしてね']],
    unsupported: ['このブラウザでは 使えません', ['ほかのブラウザで ためしてね']]
  };
  const AGAIN = { lib: 'netEnter', server: 'netEnter', notfound: 'netCode', full: 'netCode', p2p: 'netEnter' };
  function fail(kind) {
    const q = FAIL[kind], list = [], code = on.code;
    if (AGAIN[kind]) list.push([AGAIN[kind], AGAIN[kind] === 'netCode' ? 'コードを入れ直す' : 'もう一度']);
    if (kind === 'p2p') list.push(['netLocal', 'この画面で ふたりで']);
    list.push(['netHome', 'もどる']);
    closeAll();
    on = blank();
    on.code = code;
    on.message = { head: q[0], lines: q[1], buttons: list };
    show('message', 'netMsg');
  }

  // ---------- 入口 ----------
  function busy(text) { on.note = text; show('busy', 'netBusy'); }
  function withLib(next) {             // PeerJS を用意してから next へ
    const me = on;
    Net.load().then(function () { if (on === me) next(); }, function () { if (on === me) fail('lib'); });
  }
  function enter() {
    closeAll();
    on = blank();
    busy('通信の準備をしています…');
    withLib(function () { show('entry', 'netEntry'); });
  }
  function openCode() {
    const q = Codes.parse(on.code || INPUT.value);
    closeAll();
    on = blank();
    INPUT.value = q.ok ? Codes.format(q.code) : q.code;
    show('code', 'netCode');
  }

  // ---------- 部屋を作る ----------
  function makeRoom() {
    closeAll();
    on = blank();
    on.role = 'host';
    busy('部屋を用意しています…');
    withLib(function () {
      let h = null;
      const mine = function (f) { return function (x) { if (h && on.host === h) f(x); }; };   // 閉じた部屋からの知らせは無視する
      h = on.host = Net.host({
        open: mine(function (code) { on.code = code; waitFriend(); }),
        join: mine(onGuest),
        fail: mine(fail),
        server: mine(function (ok) { note(ok ? '' : 'サーバーに つなぎ直しています…'); }),
        missed: mine(function () { note('だれかが入ろうとしたけれど、つながりませんでした'); })
      });
    });
  }
  function note(text) { if (on.phase === 'wait') { on.note = text; hooks.rebuild(); } }
  function waitFriend() { on.note = ''; show('wait', 'netWait'); }
  function onGuest(link) {
    if (on.phase === 'message' && !on.link) waitAgain();   // 「切れました」の札のあいだに、相手が戻ってきた
    if (on.link || on.phase !== 'wait') {
      link.send({ t: 'reject', reason: 'full' });
      root.setTimeout(link.close, BYE_WAIT * 2);
      return;
    }
    attach(link);
    on.helloTimer = root.setTimeout(function () { if (on.link === link && on.phase === 'wait') dropLink(); }, C.HELLO_TIMEOUT_MS);
  }
  // 同じ部屋で、次の人を待つ
  function waitAgain() {
    if (!on.host || on.host.dead) { makeRoom(); return; }
    dropLink();
    on = Object.assign(blank(), { host: on.host, code: on.code, role: 'host' });
    waitFriend();
  }

  // ---------- 部屋に入る ----------
  function submitCode() {
    const q = Codes.parse(INPUT.value);
    if (!q.ok) { on.error = q.full ? 'コードが ちがうようです。もう一度 たしかめてね' : 'コードは 6文字です'; hooks.rebuild(); return; }
    if (!app.save.practiced) { on.phase = 'none'; syncInput(); hooks.practice(openCode); return; }   // 招待から来た人も、先に練習
    closeAll();
    on = blank();
    on.role = 'guest'; on.code = q.code;
    busy('つないでいます…');
    withLib(function () {
      const me = on;
      on.join = Net.join(q.code, {
        join: function (link) {
          if (on !== me) { link.close(); return; }
          attach(link);
          send(hello('hello'));
          on.helloTimer = root.setTimeout(function () { if (on === me && on.phase === 'busy') fail('p2p'); }, C.HELLO_TIMEOUT_MS);
        },
        fail: function (kind) { if (on === me) fail(kind); }
      });
    });
  }
  function hello(t) { const L = app.save.look; return { t: t, proto: C.NET_PROTOCOL, rules: C.RULES_VERSION, fp: fingerprint(), town: L.town, pattern: L.pattern }; }
  function sameVersion(m) { return m.proto === C.NET_PROTOCOL && m.rules === C.RULES_VERSION && m.fp === fingerprint(); }

  // ---------- 受信 ----------
  function attach(link) {
    on.link = link; on.heardAt = now();
    link.onMessage = function (msg) { if (on.link !== link) return; on.heardAt = now(); if (ON[msg.t]) ON[msg.t](msg); };
    link.onClose = function () { if (on.link === link) lost('通信が切れました'); };
  }
  function toSession(m) {
    if (on.session && m.m === on.session.matchId) on.session.onMessage(m);
    else if (on.queued.length < QUEUE_MAX) on.queued.push(m);             // start より先に着いた分
  }
  const ON = {
    hello: function (m) {
      if (on.role !== 'host' || on.phase !== 'wait') return;
      root.clearTimeout(on.helloTimer);
      if (!sameVersion(m)) {
        const link = on.link;
        send({ t: 'reject', reason: 'version' });
        on.link = null;
        root.setTimeout(link.close, BYE_WAIT * 2);
        note('ゲームの版が ちがう人が来ました。2人とも 読みこみ直してね');
        return;
      }
      send(hello('welcome'));
      connected(m);
    },
    welcome: function (m) {
      if (on.role !== 'guest' || on.phase !== 'busy') return;
      root.clearTimeout(on.helloTimer);
      if (!sameVersion(m)) { fail('version'); return; }
      connected(m);
    },
    reject: function (m) { if (on.role === 'guest' && on.phase === 'busy') fail(m.reason); },
    choose: function (m) { if (on.role === 'guest') { on.choose = m; hooks.rebuild(); } },
    start: function (m) { if (on.role === 'guest' && (on.phase === 'room' || on.phase === 'result')) beginMatch(m); },
    'in': toSession, hash: toSession, snap: toSession, result: toSession,
    emote: function (m) { if (on.phase === 'match') hooks.emote(false, m.id, m.lane); },
    ping: function (m) { send({ t: 'pong', id: m.id }); },
    pong: function (m) {
      const at = on.pings.get(m.id);
      if (at === undefined) return;
      on.pings.delete(m.id);
      on.rtts.push(now() - at);
      if (on.rtts.length > RTT_KEEP) on.rtts.shift();
    },
    away: function () { if (!on.foeAway) on.foeAway = now(); hooks.rebuild(); },
    back: function () { on.foeAway = 0; if (on.phase === 'match') on.holdUntil = now() + C.START_COUNT_MS; hooks.rebuild(); rematchIfReady(); },
    concede: function (m) { if (isMatch(m.m)) forfeit('win'); },    // 離れすぎたと、相手が認めた
    forfeit: function (m) { if (isMatch(m.m)) forfeit('lose'); },   // 自分が離れすぎたと、相手が判断した
    'void': function (m) { if (isMatch(m.m)) voidMatch(); },        // 2人とも離れすぎた
    rematch: function (m) { on.theirs = m.ready; hooks.rebuild(); rematchIfReady(); },
    lobby: function (m) { if (on.starting || !on.start || m.m !== on.start.matchId) return; if (on.phase === 'result') toRoom(); else if (on.phase === 'match') on.lobby = true; },
    bye: function () { lost('相手が 部屋を出ました'); }
  };
  function isMatch(id) { return on.phase === 'match' && on.session.matchId === id; }

  // ---------- 部屋 ----------
  function connected(m) {
    on.foeLook = { town: m.town, pattern: m.pattern };
    hooks.sound('star');
    toRoom();
    if (document.hidden) hidden();          // 画面を隠したまま、つながった
  }
  function toRoom() {
    on.session = null; on.mine = on.theirs = on.lobby = false; on.choose = null; on.forfeit = ''; on.starting = 0; on.queued.length = 0;
    hooks.endMatch();
    show('room', 'netRoom');
  }
  function rtt() {
    if (!on.rtts.length) return RTT_FIRST;
    const a = on.rtts.slice().sort(function (x, y) { return x - y; });
    return a[a.length >> 1];
  }
  // ホスト：試合を始める
  function start(mode, stage) {
    if (on.role !== 'host' || (on.phase !== 'room' && on.phase !== 'result') || on.foeAway || on.selfAway || on.starting) return;
    const me = on, id = 1 + Math.floor(Math.random() * 2000000000), wait = rtt() / 2;
    const m = { t: 'start', matchId: id, mode: mode, stage: stage, seed: hooks.seed(), D: NetSession.chooseDelay(rtt()), rb: C.MAX_ROLLBACK, guard: C.GUARD_ONLINE };
    send(m);
    on.starting = id;
    root.setTimeout(function () { if (on === me && on.starting === id && on.link) beginMatch(m); }, wait);   // 相手に届くころに始める
  }
  function beginMatch(m) {
    const coop = m.mode === C.MODE_COOP, host = on.role === 'host', early = on.queued;
    on.start = m; on.starting = 0; on.mine = on.theirs = on.lobby = false; on.forfeit = ''; on.choose = null; on.queued = [];
    on.holdUntil = now() + C.START_COUNT_MS;
    if (on.foeAway) on.foeAway = now();
    on.session = new NetSession({ local: host ? 0 : 1, D: m.D, config: { mode: m.mode, seed: m.seed, stage: m.stage, guard: m.guard }, matchId: m.matchId, maxRollback: m.rb, isHost: host, send: send });
    early.forEach(function (q) { on.session.onMessage(q); });
    on.phase = 'match';
    if (document.hidden) { if (on.selfAway) on.selfAway = now(); else hidden(); }
    hooks.startMatch({ type: 'online', stage: coop ? m.stage : undefined }, viewOf(on.session));
  }

  // ---------- 画面用の state：自分をいつも P1（左の町）にする ----------
  function viewOf(ses) {
    const s = ses.state;
    if (ses.local === 0) return s;
    const coop = s.mode === C.MODE_COOP, a = s.persons[0], b = s.persons[1];
    const v = Object.assign({}, s, { persons: coop ? [b, a] : [Object.assign({}, b, { town: 0 }), Object.assign({}, a, { town: 1 })] });
    if (coop) {
      v.towns = [Object.assign({}, s.towns[0], { tubes: s.towns[0].tubes.map(function (t) { return Object.assign({}, t, { by: t.by < 0 ? -1 : 1 - t.by }); }) })];
      v.boss = Object.assign({}, s.boss, { lamp0: s.boss.lamp1, lamp1: s.boss.lamp0 });
      return v;
    }
    v.towns = [s.towns[1], s.towns[0]];
    v.flying = s.flying.map(function (f) { return Object.assign({}, f, { from: 1 - f.from, to: 1 - f.to }); });
    if (s.result === C.WIN_P1) v.result = C.WIN_P2; else if (s.result === C.WIN_P2) v.result = C.WIN_P1;
    return v;
  }
  function mirror(ses, e) {
    if (ses.local === 0) return e;
    const o = Object.assign({}, e);
    if (o.person !== undefined) o.person = 1 - o.person;
    if (o.town !== undefined && ses.mode === C.MODE_VERSUS) o.town = 1 - o.town;
    return o;
  }

  // ---------- 試合 ----------
  function blocked() { return on.foeAway > 0 || on.selfAway > 0 || now() < on.holdUntil; }
  function play(dt) {                                  // main.js から毎フレーム
    const ses = on.session;
    if (!ses || on.phase !== 'match') return;
    ses.rttMs = rtt();
    ses.hold = blocked();
    if (ses.hold) ses.clearPresses();
    ses.update(dt * 1000);
    app.match = viewOf(ses);
    app.acc = ses.alpha() / C.TICK_RATE;
    app.count = on.foeAway ? 0 : Math.max(0, (on.holdUntil - now()) / 1000);
    const list = ses.takeEvents();
    for (let i = 0; i < list.length; i++) hooks.event(mirror(ses, list[i]));
    if (ses.finalResult()) { app.match = viewOf(ses); finish(); return; }
    if (on.foeAway && now() - on.foeAway > C.AWAY_FORFEIT_MS) { send({ t: 'forfeit', m: ses.matchId }); forfeit('win'); return; }
    if (ses.stalled && ses.stallMs > C.DISCONNECT_TIMEOUT_MS) lost('通信が切れました');
  }
  // lane: 1〜4。戻り値 true なら、押した手ごたえ（光と音）を出してよい
  function press(lane) {
    const ses = on.session;
    if (!ses || on.phase !== 'match' || blocked() || ses.state.result) return false;
    ses.press(lane);
    return ses.state.persons[ses.local].reload <= C.LATCH + ses.D;
  }
  function finish() {
    on.phase = 'result';
    on.starting = 0; on.mine = false;
    const coop = on.session.mode === C.MODE_COOP, res = app.match.result, won = on.forfeit ? on.forfeit === 'win' : res === C.WIN_P1;
    if (on.forfeit || coop || res !== C.DRAW) {
      if (won) on.room.w++; else on.room.l++;
      if (!coop) { if (won) app.save.online.w++; else app.save.online.l++; }
    }
    hooks.over();
    if (on.lobby) toRoom();
  }
  function forfeit(who) {               // 離席の印（foeAway）は、相手が戻った知らせ（back）が届くまで残す
    if (on.session.mode === C.MODE_COOP) { voidMatch(); return; }
    on.forfeit = who;
    app.match = viewOf(on.session);
    finish();
  }
  function voidMatch() { toRoom(); hooks.toast('離れていたので、この試合は なしになりました'); }
  // 再戦：2人とも押したら、ホストが始める
  function again() {
    if (on.phase !== 'result' || on.mine) return;
    on.mine = true;
    send({ t: 'rematch', ready: true });
    hooks.rebuild();
    rematchIfReady();
  }
  function rematchIfReady() { if (on.role === 'host' && on.phase === 'result' && on.mine && on.theirs) start(on.start.mode, on.start.stage); }
  function backToRoom() {
    if (on.starting) return;                              // もう「始める」を送った（行き違いを防ぐ）
    if (on.start) send({ t: 'lobby', m: on.start.matchId });
    toRoom();
  }
  function emote(id) {
    if (on.phase !== 'match' || now() - on.emoteAt < C.EMOTE_GAP_MS) return;
    on.emoteAt = now();
    const lane = on.session.mode === C.MODE_COOP && id === 2 ? app.lastLane : 0;   // 「せーの！」には、最後に押した列を添える
    send({ t: 'emote', id: id, lane: lane });
    hooks.emote(true, id, lane);
  }

  // ---------- 切れた・出る ----------
  function lost(text) {
    if (on.phase === 'none' || on.phase === 'message') return;
    if (on.phase === 'wait') { dropLink(); return; }
    if (on.phase === 'busy') { fail('p2p'); return; }
    const ses = on.session, done = on.phase === 'match' && !!ses.state.result && ses.rollbackFrom < 0 && ses.remoteKnown >= ses.state.tick - 1;
    let last = '';
    if (done) {                              // 決着はついている。結果を残してから
      if (ses.hostResult) ses.state.result = ses.hostResult;
      app.match = viewOf(ses); on.lobby = false;
      finish();
      last = '直前の試合： ' + app.resultInfo.head;
    }
    const during = on.phase === 'match', keep = { host: on.host, code: on.code, role: on.role }, j = on.join;
    dropLink();
    if (j) j.close();
    on = Object.assign(blank(), keep);
    hooks.endMatch();
    hooks.sound('lose');
    const open = on.host && !on.host.dead;
    on.message = { head: text, lines: [during ? 'この試合は なしになりました' : last], buttons: [open ? ['netWaitAgain', '同じ部屋で 待つ'] : ['netEnter', 'もう一度'], ['netHome', 'もどる']] };
    show('message', 'netMsg');
  }
  function dropLink() {
    root.clearTimeout(on.helloTimer);
    const link = on.link;
    on.link = null;
    if (link) link.close();
  }
  // 部屋もつながりも閉じる。相手には bye を届けてから
  function closeAll() {
    root.clearTimeout(on.helloTimer);
    send({ t: 'bye' });
    const link = on.link, h = on.host, j = on.join;
    on.link = on.host = on.join = null;
    if (link) link.onClose = link.onMessage = null;
    if (link || h || j) root.setTimeout(function () { if (link) link.close(); if (h) h.close(); if (j) j.close(); }, link ? BYE_WAIT : 0);
    on.session = null;
    hooks.endMatch();
  }
  function home() { closeAll(); on = blank(); syncInput(); hooks.go('title'); }
  function leave() { closeAll(); on = blank(); show('entry', 'netEntry'); }
  function local() { home(); hooks.local(); }

  // ---------- 毎フレームの見張り ----------
  function tick() {
    if (!on.link || (on.phase !== 'room' && on.phase !== 'match' && on.phase !== 'result')) return;
    const t = now();
    if (on.phase === 'result' && on.session) on.session.linger(Math.min(1000, t - on.tickAt));   // 最後の入力を相手が受け取るまで
    on.tickAt = t;
    if (t - on.pingAt > C.PING_MS) {
      on.pingAt = t;
      on.pings.set(++on.pingNo, t);
      if (on.pings.size > PINGS_MAX) on.pings.delete(on.pings.keys().next().value);
      send({ t: 'ping', id: on.pingNo });
    }
    if (!on.foeAway && !on.selfAway && t - on.heardAt > C.DISCONNECT_TIMEOUT_MS) { lost('通信が切れました'); return; }
    if (rtt() < C.RTT_WARN_MS) on.slowAt = 0;
    else if (!on.slowAt) on.slowAt = t;
    else if (on.phase === 'match' && !on.slowTold && t - on.slowAt > C.RTT_WARN_HOLD_MS) { on.slowTold = true; hooks.toast('通信が遅めです'); }
  }
  // 試合の上に出す知らせ
  function banner() {
    if (on.phase !== 'match') return '';
    if (on.foeAway) return '相手が 画面を離れています（あと ' + Math.max(0, Math.ceil((C.AWAY_FORFEIT_MS - now() + on.foeAway) / 1000)) + '秒）';
    return on.session.stalled && on.session.stallMs > C.STALL_NOTICE_MS ? '通信待ち…' : '';
  }
  function hidden() {
    if (!on.link || on.selfAway) return;
    on.selfAway = now();
    send({ t: 'away' });
  }
  function visible() {
    if (!on.selfAway) return;
    const gone = now() - on.selfAway;
    on.selfAway = 0; on.heardAt = now();
    if (on.phase === 'match' && gone > C.AWAY_FORFEIT_MS && on.foeAway) { send({ t: 'void', m: on.session.matchId }); send({ t: 'back' }); voidMatch(); return; }   // 2人とも離れていた
    if (on.phase === 'match' && gone > C.AWAY_FORFEIT_MS) { send({ t: 'concede', m: on.session.matchId }); send({ t: 'back' }); forfeit('lose'); return; }
    send({ t: 'back' });
    if (on.phase === 'match') on.holdUntil = now() + C.START_COUNT_MS;
    rematchIfReady();
  }

  // ---------- コードの入力欄（HTML の input を重ねる）・コピー ----------
  function syncInput() {
    const open = on.phase === 'code';
    INPUT.hidden = !open;
    if (!open) INPUT.blur();
  }
  function placeInput(box, view) {
    const a = TH.Layout.toScreen(view, box.x, box.y), st = INPUT.style;
    st.left = a.x + 'px'; st.top = a.y + 'px'; st.width = box.w * view.s + 'px'; st.height = box.h * view.s + 'px';
    st.fontSize = Math.max(16, box.h * view.s * 0.5) + 'px';
  }
  function copy() {
    let text = 'となり町の花火大会で勝負！ 部屋コード ' + Codes.format(on.code);
    if (/^https?:$/.test(root.location.protocol)) text += '\n' + root.location.origin + root.location.pathname + '#room=' + on.code;
    const done = function () { hooks.toast('コピーしました'); };
    const other = function () {
      const el = document.createElement('textarea');
      el.value = text; el.style.position = 'fixed'; el.style.opacity = '0';
      document.body.appendChild(el); el.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      el.remove();
      if (ok) done(); else hooks.toast('コピーできませんでした。コードを伝えてね');
    };
    try { if (root.navigator.clipboard) root.navigator.clipboard.writeText(text).then(done, other); else other(); } catch (e) { other(); }
  }

  // ---------- ボタン ----------
  const ACT = {
    online: enter, netEnter: enter, netMake: makeRoom, netCode: openCode, netGo: submitCode, netCopy: copy, netHome: home, netLocal: local,
    netLeave: leave, netWaitAgain: waitAgain, netAgain: again, netRoom: backToRoom,
    netVersus: function () { start(C.MODE_VERSUS, 0); },
    netCoop: function () { send({ t: 'choose', mode: C.MODE_COOP, stage: 0 }); hooks.go('netStage'); },
    netPick: function () { send({ t: 'choose', mode: C.MODE_VERSUS, stage: 0 }); hooks.go('netRoom'); },
    emote0: function () { emote(0); }, emote1: function () { emote(1); }, emote2: function () { emote(2); }
  };
  // 画面ごとの「もどる」（Esc）
  const ESC = { netBusy: 'netHome', netEntry: 'netHome', netWait: 'netEnter', netCode: 'netHome', netRoom: 'netLeave', netStage: 'netPick', netMsg: 'netHome' };
  function act(id) {
    const st = /^netStage(\d)$/.exec(id);
    if (st) { start(C.MODE_COOP, +st[1]); return true; }
    if (!ACT[id]) return false;
    ACT[id]();
    return true;
  }
  // http(s) で #room=コード から開いたら、入れておくだけ（つながない）
  function fromLink() {
    const m = /^#room=([0-9A-Za-z-]{6,8})$/.exec(root.location.hash);
    if (!m || !/^https?:$/.test(root.location.protocol)) return;
    on.code = ''; INPUT.value = m[1];
    openCode();
  }
  // main.js が最初に1度呼ぶ
  function init(theApp, theHooks) {
    app = theApp; hooks = theHooks;
    INPUT.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) submitCode(); else if (e.key === 'Escape') home(); });
    INPUT.addEventListener('input', function () { if (on.error) { on.error = ''; hooks.rebuild(); } });
    document.addEventListener('visibilitychange', function () { if (document.hidden) hidden(); else visible(); });
    root.addEventListener('hashchange', function () { if (app.screen === 'title' || app.screen === 'netEntry' || app.screen === 'netCode') fromLink(); });   // 開いたままのタブで招待を押した
    fromLink();
  }

  TH.Online = {
    init: init, act: act, play: play, tick: tick, press: press, banner: banner, placeInput: placeInput, rtt: rtt,
    back: function (screen) { if (ESC[screen]) act(ESC[screen]); },
    inMatch: function () { return on.phase === 'match' || on.phase === 'result'; },
    info: function () { return on; }
  };
})(window);
