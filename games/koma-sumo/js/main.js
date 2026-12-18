/*
 * main.js — 画面遷移とゲームループ（design.md 7章・13.4）
 *
 * - requestAnimationFrame の経過時間を積み立て、1/60 秒ごとに tick を進める（1フレーム最大 5 tick、経過は 100ms で打ち切り）
 * - 描画は最新の状態をそのまま描く（補間しない）
 * - 入力は「押した瞬間」に、そのプレイヤーの latch を立てるだけ（どのプレイヤーかは routePress が決める）
 * - オンラインの試合の進め方は online.js（NetSession）に任せる
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo;
  var C = KS.C, Sim = KS.Sim, Cpu = KS.Cpu, Input = KS.Input, Audio = KS.Audio, Fx = KS.Fx;
  var Render = KS.Render, UI = KS.UI, Storage = KS.Storage, SD = KS.SaveData, Rng = KS.Rng;
  var PHASE = C.PHASE, KIM = C.KIMARITE;
  var TICK_MS = 1000 / 60;
  // CPU やデモが使うコマ（はじめから選べるもの）
  var OPEN_SKINS = [];
  C.SKINS.forEach(function (sk, i) { if (!sk.unlock) OPEN_SKINS.push(i); });
  var SETTING_VALUES = {
    roundsVersus: [1, 2, 3, 5], roundsCpu: [1, 2, 3], aimAssist: [true, false], comeback: [true, false],
    typeDiff: [true, false], volume: [0, 1, 2], muted: [false, true], bgm: [true, false], shake: ['normal', 'weak']
  };
  var KEY_NAMES = { versus: ['A', '→'] };

  var app = {
    screen: 'boot', mode: 'demo',
    settings: null, records: null, unlocks: null, lastPick: null, tutorialSeen: false,
    match: null, demo: null, paused: false,
    touchMode: false, checkedThisSession: false, resultLockUntil: 0,
    versusStreak: { p: -1, n: 0 }, gauntlet: null, sel: null, check: null, result: null,
    pauseHold: null, debug: false, lastFrame: 0, rand: Rng.mulberry32((Date.now() ^ 0x5bd1e995) >>> 0)
  };
  var evBuf = [];

  // =====================================================================
  // 起動
  // =====================================================================
  function boot() {
    var params = parseParams();
    app.debug = params.debug;
    if (params.netsim) KS.Net.setNetsim(params.netsim);
    if (params.relay) KS.Net.setRelayOnly(true);   // 開発用: TURN 経由だけでつなぐ
    loadSaves();
    applySettings();
    Render.init(document.getElementById('game'));
    UI.init();
    Input.init(document.getElementById('game'), { keyDown: onKeyDown, keyUp: onKeyUp, pointerDown: onCanvasPointer, pointerUp: onPointerUp,
      allowNativeConfirm: allowNativeConfirm });
    bindDom();
    onResize();
    if (app.debug) { root.KomaSumoDebug = { app: app, Sim: Sim, Cpu: Cpu }; Sim.logDashDistances(); }
    KS.onNetAvailability = function () { if (app.screen === 'title') showTitle(); };
    showTitle();
    requestAnimationFrame(frame);
  }

  function parseParams() {
    var out = { debug: false, netsim: null, relay: false };
    try {
      var q = new URLSearchParams(root.location.search);
      out.debug = q.has('debug');
      out.netsim = KS.NetProto.parseNetsim(q.get('netsim'));
      out.relay = q.get('ice') === 'relay';
    } catch (e) { /* 無視 */ }
    return out;
  }

  function loadSaves() {
    app.settings = SD.settings(Storage.load('settings', null));
    app.records = SD.records(Storage.load('records', null));
    app.unlocks = SD.unlocks(Storage.load('unlocks', null));
    app.lastPick = SD.lastPick(Storage.load('lastPick', null));
    app.tutorialSeen = Storage.load('tutorialSeen', false) === true;
  }
  function saveSettings() { Storage.save('settings', app.settings); }
  function saveRecords() { Storage.save('records', app.records); }

  function applySettings() {
    Audio.setMuted(app.settings.muted);
    Audio.setVolume(C.VOLUME_LEVELS[app.settings.volume]);
    Audio.setBgm(app.settings.bgm);
    Fx.setShakeScale(app.settings.shake === 'weak' ? 0.5 : 1);
    var mb = document.getElementById('muteBtn');
    if (mb) { mb.textContent = app.settings.muted ? '×' : '♪'; mb.setAttribute('aria-pressed', app.settings.muted ? 'true' : 'false'); }
  }

  function bindDom() {
    root.addEventListener('resize', onResize);
    root.addEventListener('orientationchange', onResize);
    if (root.visualViewport) root.visualViewport.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) onHidden(); else onVisible();
    });
    root.addEventListener('blur', function () { if (isLocalMatch() && !app.paused) pauseMatch(); });
    // 最初のユーザー操作で音を使えるようにする
    var unlock = function () { Audio.unlock(); };
    // スマホのブラウザによっては pointerdown では音を起こせない（ユーザー操作と認めるのが touchend / click のみ）ので全部で試す
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (type) { root.addEventListener(type, unlock, true); });
    // 画面のボタン（data-action）
    var scr = UI.el();
    scr.addEventListener('click', function (e) {
      var b = e.target.closest('[data-action]');
      if (!b || b.disabled) return;
      Audio.play('click');
      action(b.getAttribute('data-action'), b);
    });
    // 「自分の半分をタップ」（ふたりでの操作確認・リザルト）。ボタン以外の場所
    scr.addEventListener('pointerdown', function (e) {
      noteTouch(e.pointerType);
      if (e.target.closest('button,input,a')) return;
      var half = e.target.closest('[data-half]');
      if (half) halfPress(+half.getAttribute('data-half'));
    });
    scr.addEventListener('input', function (e) { if (KS.Online) KS.Online.onInput(e); });
    var mute = document.getElementById('muteBtn');
    mute.addEventListener('click', function () { toggleMute(); });
    var pb = document.getElementById('pauseBtn');
    pb.addEventListener('pointerdown', onPauseDown);
    pb.addEventListener('pointerup', onPauseUp);
    pb.addEventListener('pointercancel', onPauseCancel);
    pb.addEventListener('pointerleave', onPauseCancel);
    pb.addEventListener('click', function (e) { e.preventDefault(); });
    document.getElementById('netBtn').addEventListener('click', function () { if (KS.Online) KS.Online.toggleNetInfo(); });
  }

  function onResize() {
    Render.resize();
    layoutHudButtons();
  }

  function noteTouch(type) {
    app.touchMode = type === 'touch' || type === 'pen';
    document.body.classList.toggle('touch-mode', app.touchMode);
  }

  // =====================================================================
  // ゲームループ
  // =====================================================================
  var hudScreen = '';   // 小さなボタンを最後に置いたときの画面
  function frame(t) {
    var dt = app.lastFrame ? t - app.lastFrame : TICK_MS;
    app.lastFrame = t;
    if (dt > C.MAX_FRAME_MS) dt = C.MAX_FRAME_MS;
    if (dt < 0) dt = 0;
    var state = null;
    if (KS.Online && KS.Online.inMatch()) {
      KS.Online.update(dt);
      state = KS.Online.state();
    } else if (app.match) {
      if (!app.paused && app.screen === 'match') runLocal(dt);
      // 勝ち抜きでは決着の tick の中で app.match が null に戻ることがある
      state = app.match ? app.match.state : null;
    } else {
      runDemo(dt);
      state = app.demo ? app.demo.state : null;
    }
    if (KS.Online && !KS.Online.inMatch()) KS.Online.idle(dt);
    Fx.update(dt, state);
    var view = buildView();
    Render.layout(view);
    Render.draw(state, view, dt);
    UI.tick(dt);
    if (app.screen !== hudScreen) { hudScreen = app.screen; layoutHudButtons(); }   // 画面が変わったら小さなボタンを置き直す
    tickHolds();
    requestAnimationFrame(frame);
  }

  function runLocal(dt) {
    var m = app.match;
    m.acc += dt;
    var n = 0;
    while (m.acc >= TICK_MS && n < C.MAX_TICKS_PER_FRAME && app.match === m) {
      tickLocal(m);
      m.acc -= TICK_MS;
      n++;
    }
    if (n === C.MAX_TICKS_PER_FRAME && m.acc > TICK_MS) m.acc = TICK_MS;
  }

  function tickLocal(m) {
    var s = m.state, row = [0, 0];
    for (var i = 0; i < m.sources.length; i++) row[i] = m.sources[i].poll(s.tick, s);
    m.log.push(row);
    evBuf.length = 0;
    Sim.step(s, row, evBuf);
    for (var e = 0; e < evBuf.length; e++) onMatchEvent(evBuf[e], m);
  }

  function onMatchEvent(e, m) {
    Fx.handleEvent(e, m.state, null);
    if (e.type === 'go' && m.guide && !app.tutorialSeen) {
      app.tutorialSeen = true;
      Storage.save('tutorialSeen', true);
    }
    if (e.type === 'matchOver') finishLocalMatch(m);
  }

  // ---- タイトルの後ろのデモ（CPU どうし。音なし）----
  function runDemo(dt) {
    if (!app.demo || app.demo.state.phase === PHASE.MATCH_OVER) newDemo();
    var d = app.demo;
    Fx.setSilent(true);
    d.acc += dt;
    var n = 0;
    while (d.acc >= TICK_MS && n < C.MAX_TICKS_PER_FRAME) {
      var s = d.state, row = [d.sources[0].poll(s.tick, s), d.sources[1].poll(s.tick, s)];
      evBuf.length = 0;
      Sim.step(s, row, evBuf);
      for (var e = 0; e < evBuf.length; e++) Fx.handleEvent(evBuf[e], s, null);
      d.acc -= TICK_MS; n++;
    }
    if (d.acc > TICK_MS) d.acc = TICK_MS;
  }
  function newDemo() {
    var a = pickCpuSkin(-1), b = pickCpuSkin(a);
    var cfg = { types: [C.SKINS[a].type, C.SKINS[b].type], skins: [C.SKINS[a].id, C.SKINS[b].id], roundsToWin: 3, aimAssist: true, comeback: true, typeDiff: true };
    var seed = Math.floor(app.rand() * 1e9);
    var lv = C.CPU_PARAMS[C.DEMO_CPU_LEVEL];
    app.demo = { state: Sim.createMatch(cfg), skinIdx: [a, b], sources: [new Cpu.CpuSource(lv, seed, 0), new Cpu.CpuSource(lv, seed + 1, 1)], acc: 0 };
    Fx.reset();
  }

  // ---- 描画に渡す見え方 ----
  function buildView() {
    if (KS.Online && KS.Online.inMatch()) return KS.Online.view();
    if (app.match && app.screen !== 'title') {
      var m = app.match, versus = m.mode === 'versus';
      var guide = m.guide && m.state.roundNo === 1 && m.state.phase === PHASE.READY;
      return {
        mode: m.mode, split: versus && app.touchMode, touch: app.touchMode, guest: false, local: -1,
        skins: m.skinIdx.map(function (i) { return C.SKINS[i]; }), names: m.names, hud: true,
        guide: guide, guideText: guideTexts(m),
        keyHints: versus && !app.touchMode, keyLabels: KEY_NAMES.versus,
        cpuAim: [-1, m.cpu ? m.cpu.aimPhase : -1]
      };
    }
    var d = app.demo;
    return { mode: 'demo', split: false, touch: false, guest: false, local: -1,
      skins: d ? d.skinIdx.map(function (i) { return C.SKINS[i]; }) : [], names: ['', ''], hud: false,
      cpuAim: d ? [d.sources[0].aimPhase, d.sources[1].aimPhase] : [-1, -1] };
  }
  function guideTexts(m) {
    if (m.mode === 'versus') return app.touchMode ? ['自分の側をタップで突進！', '自分の側をタップで突進！'] : ['A を押すと矢印の方へ突進！', '→ を押すと矢印の方へ突進！'];
    return [app.touchMode ? 'タップすると矢印の方へ突進！' : 'Space / クリックで矢印の方へ突進！', ''];
  }

  // =====================================================================
  // 入力の振り分け
  // =====================================================================
  function onKeyDown(code, e) {
    if (code === 'KeyM') { toggleMute(); return; }
    if (KS.Online && KS.Online.handlesKey(code)) return;
    switch (app.screen) {
      case 'match': matchKey(code); break;
      case 'select': selectKeyDown(code); break;
      case 'check': checkKey(code); break;
      case 'result': resultKey(code); break;
      case 'gResult':
        if (isConfirmKey(code) && resultUnlocked()) action('gauntletAgain');
        else moveMenuFocus(code);
        break;
      case 'level': levelKey(code); break;
      default: if (code === 'Escape') backFromMenu(); else moveMenuFocus(code); break;
    }
  }
  // フォーカス中のボタンを Enter / Space で押せる画面（コマ選び・操作確認・試合中はゲームのキー操作を優先）
  function allowNativeConfirm() {
    return app.screen !== 'select' && app.screen !== 'check' && app.screen !== 'match';
  }
  // ↑↓（←→）で札の中のボタンを順に選ぶ
  var NAV_KEYS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
  function moveMenuFocus(code) {
    var dir = NAV_KEYS[code];
    if (!dir) return false;
    var list = Array.prototype.filter.call(UI.el().querySelectorAll('button, input'), function (b) {
      return !b.disabled && b.offsetParent !== null;
    });
    if (!list.length) return true;
    var i = list.indexOf(document.activeElement);
    var next = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    list[next].focus({ preventScroll: false });
    return true;
  }
  function onKeyUp(code, held) {
    if (app.screen === 'select') selectKeyUp(code, held);
  }
  function isConfirmKey(code) { return code === 'Enter' || code === 'NumpadEnter' || code === 'Space'; }

  function matchKey(code) {
    var m = app.match;
    if (!m) return;
    if (code === 'Escape' || code === 'KeyP') { if (app.paused) resumeMatch(); else pauseMatch(); return; }
    if (app.paused) { if (code === 'Enter') resumeMatch(); return; }
    var p = routeKey(code, m.mode);
    if (p >= 0) Input.setLatch(p);
  }

  // キー → プレイヤー（5.2・5.3）
  function routeKey(code, mode) {
    if (mode === 'versus') {
      if (code === 'KeyA' || code === 'KeyZ') return 0;
      if (code === 'ArrowRight' || code === 'Numpad0') return 1;
      return -1;   // Space・Shift などは使わない
    }
    return (code === 'Space' || code === 'KeyA' || code === 'ArrowRight') ? 0 : -1;
  }

  // キャンバスへのタップ・クリック
  function onCanvasPointer(info) {
    noteTouch(info.type);
    if (KS.Online && KS.Online.inMatch()) { KS.Online.pointerPress(info); return; }
    if (app.screen !== 'match' || !app.match || app.paused) return;
    var p = routePointer(info, app.match.mode);
    if (p >= 0) Input.setLatch(p);
  }
  function onPointerUp() { /* 離した瞬間は使わない（5.1） */ }

  // ポインター → プレイヤー（5.4・5.5）
  function routePointer(info, mode) {
    if (mode !== 'versus') return 0;
    if (info.type === 'mouse') return -1;                  // ふたりででは、どちらの入力か分からないマウスは無効
    var L = Render.L, band = Math.min(L.W, L.H) * C.TOUCH_DEAD_BAND;
    if (L.landscape) {
      if (info.x < L.W / 2 - band) return 0;
      if (info.x > L.W / 2 + band) return 1;
    } else {
      if (info.y > L.H / 2 + band) return 0;
      if (info.y < L.H / 2 - band) return 1;
    }
    return -1;
  }

  function toggleMute() {
    app.settings.muted = !app.settings.muted;
    applySettings();
    saveSettings();
    if (app.screen === 'settings') showSettings();
  }

  // =====================================================================
  // 画面のボタン
  // =====================================================================
  function action(name, el) {
    if (KS.Online && KS.Online.action(name, el)) return;
    switch (name) {
      case 'title': showTitle(); break;
      case 'solo': showLevel(); break;
      case 'versus': startVersusFlow(); break;
      case 'gauntlet': openSelect('gauntlet'); break;
      case 'records': showRecords(); break;
      case 'settings': showSettings(); break;
      case 'level': app.cpuLevel = +el.getAttribute('data-level'); app.lastPick.level = app.cpuLevel; Storage.save('lastPick', app.lastPick); openSelect('cpu'); break;
      case 'pickItem': pickItem(+el.getAttribute('data-p'), +el.getAttribute('data-i')); break;
      case 'decide': decideSelect(+el.getAttribute('data-p')); break;
      case 'selectBack': if (app.sel && app.sel.mode === 'online') KS.Online.leave(); else if (app.sel && app.sel.mode === 'cpu') showLevel(); else showTitle(); break;
      case 'resume': resumeMatch(); break;
      case 'restart': restartMatch(); break;
      case 'rematch': if (resultUnlocked()) rematch(); break;
      case 'rematchPad': if (resultUnlocked()) { if (el && app.touchMode === false) rematch(); else halfPress(+el.getAttribute('data-p')); } break;
      case 'changeKoma': openSelect(app.result.mode); break;
      // 同じコマのまま、すぐ1人目の紹介へ。コマを変えるのは別のボタン
      case 'gauntletAgain': if (resultUnlocked() && app.gauntlet) startGauntlet(app.gauntlet.mySkin); else if (resultUnlocked()) openSelect('gauntlet'); break;
      case 'gauntletChange': if (resultUnlocked()) openSelect('gauntlet'); break;
      case 'setOpt': setOption(el.getAttribute('data-key'), +el.getAttribute('data-val')); break;
    }
  }

  function backFromMenu() {
    if (app.screen === 'records' || app.screen === 'settings' || app.screen === 'level') showTitle();
  }

  // =====================================================================
  // タイトル・メニュー
  // =====================================================================
  function showTitle() {
    endMatch();
    if (KS.Online) KS.Online.shutdown();
    app.screen = 'title'; app.mode = 'demo';
    UI.show(UI.title({ online: KS.Net.availability(), gauntletBest: app.records.gauntletBest }), 'menu-screen');
    layoutHudButtons();
  }

  function showLevel() {
    app.screen = 'level';
    var faces = [4, 3, 1];
    UI.show(UI.level({ records: app.records, last: app.lastPick.level, faces: faces }), 'menu-screen');
    focusFirst('.focus');
  }
  function levelKey(code) {
    if (code === 'Escape') { showTitle(); return; }
    var btns = UI.el().querySelectorAll('[data-action="level"]');
    var cur = app.lastPick.level;
    if (code === 'ArrowDown' || code === 'ArrowRight') cur = Math.min(2, cur + 1);
    else if (code === 'ArrowUp' || code === 'ArrowLeft') cur = Math.max(0, cur - 1);
    else if (isConfirmKey(code)) { action('level', btns[cur]); return; }
    else return;
    app.lastPick.level = cur;
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('focus', i === cur);
  }
  function focusFirst(sel) { var b = UI.el().querySelector(sel); if (b && b.focus) b.focus({ preventScroll: true }); }

  function showRecords() {
    app.screen = 'records';
    UI.show(UI.records({ records: app.records, unlocks: app.unlocks }), 'menu-screen');
  }
  function showSettings() {
    app.screen = 'settings';
    UI.show(UI.settings({ settings: app.settings }), 'menu-screen');
  }
  function setOption(key, idx) {
    if (!SETTING_VALUES[key]) return;
    app.settings[key] = SETTING_VALUES[key][idx];
    app.settings = SD.settings(app.settings);
    applySettings(); saveSettings(); showSettings();
  }

  // =====================================================================
  // ふたりで: 操作確認 → コマ選び
  // =====================================================================
  function startVersusFlow() {
    if (app.checkedThisSession) { openSelect('versus'); return; }
    app.screen = 'check';
    app.check = { ok: [false, false], touch: app.touchMode, done: false, skins: [2, 5] };
    renderCheck();
  }
  function renderCheck() { UI.show(UI.check(app.check), 'split-screen'); }
  function checkKey(code) {
    if (code === 'Escape') { showTitle(); return; }
    var p = routeKey(code, 'versus');
    if (p >= 0) checkOk(p);
  }
  function checkOk(p) {
    var c = app.check;
    if (!c || c.ok[p]) return;
    c.ok[p] = true;
    Audio.play('dash');
    renderCheck();
    if (c.ok[0] && c.ok[1] && !c.done) {
      c.done = true;
      setTimeout(function () { if (app.screen === 'check') { app.checkedThisSession = true; openSelect('versus'); } }, C.CHECK_ADVANCE_MS);
    }
  }
  function halfPress(p) {
    if (app.screen === 'check') checkOk(p);
    else if (app.screen === 'result' && app.result && app.result.split) resultPad(p);
  }

  // =====================================================================
  // コマ選び（7.2）
  // =====================================================================
  function availableSkins() {
    var out = [];
    C.SKINS.forEach(function (sk, i) { if (!sk.unlock || app.unlocks.indexOf(sk.id) >= 0) out.push(i); });
    return out;
  }
  function skinIndexById(id) {
    for (var i = 0; i < C.SKINS.length; i++) if (C.SKINS[i].id === id) return i;
    return -1;
  }

  function openSelect(mode) {
    endMatch();
    app.screen = 'select';
    var items = [-1].concat(availableSkins());
    var players = mode === 'versus' ? 2 : 1;
    var panels = [];
    for (var p = 0; p < players; p++) {
      var last = skinIndexById(p === 0 ? app.lastPick.p1 : app.lastPick.p2);
      var idx = items.indexOf(last);
      panels.push({ p: p, items: items, idx: idx < 0 ? 0 : idx, decided: false, color: C.PLAYER_COLORS[p], label: 'P' + (p + 1),
        keyHelp: selectKeyHelp(mode, p), holdStart: 0, holdCode: '', consumed: false });
    }
    app.sel = { mode: mode, panels: panels, single: players === 1, done: false, remote: '' };
    renderSelect();
  }
  function selectKeyHelp(mode, p) {
    if (app.touchMode) return 'コマをタップして「決定」';
    if (mode === 'versus') return (p === 0 ? 'A' : '→') + ' : 次へ ・ 長押しで決定';
    return 'Space / → : 次へ ・ 長押し（または Enter）で決定';
  }
  function renderSelect() {
    if (app.screen !== 'select' || !app.sel) return;
    UI.show(UI.select(app.sel), app.sel.single ? 'menu-screen' : 'split-screen');
  }
  function selectKeyFor(code) {
    var s = app.sel;
    if (s.mode === 'versus') {
      if (code === 'KeyA' || code === 'KeyZ') return { p: 0, kind: 'hold' };
      if (code === 'ArrowRight' || code === 'Numpad0') return { p: 1, kind: 'hold' };
      return null;
    }
    if (code === 'Space' || code === 'KeyA' || code === 'ArrowRight') return { p: 0, kind: 'hold' };
    if (code === 'ArrowLeft') return { p: 0, kind: 'prev' };
    if (code === 'Enter' || code === 'NumpadEnter') return { p: 0, kind: 'decide' };
    return null;
  }
  function selectKeyDown(code) {
    var s = app.sel;
    if (!s) return;
    if (code === 'Escape') { action('selectBack'); return; }
    var k = selectKeyFor(code);
    if (!k) return;
    var pn = s.panels[k.p];
    if (!pn || pn.decided) return;
    if (k.kind === 'prev') { pn.idx = (pn.idx - 1 + pn.items.length) % pn.items.length; afterPick(); }
    else if (k.kind === 'decide') decideSelect(k.p);
    else { pn.holdStart = Input.now(); pn.holdCode = code; pn.consumed = false; }
  }
  function selectKeyUp(code, held) {
    var s = app.sel;
    if (!s) return;
    for (var i = 0; i < s.panels.length; i++) {
      var pn = s.panels[i];
      if (pn.holdCode !== code) continue;
      pn.holdCode = '';
      setHoldGauge(i, 0);
      if (!pn.consumed && !pn.decided && held < C.SELECT_LONG_PRESS_MS) { pn.idx = (pn.idx + 1) % pn.items.length; afterPick(); }
    }
  }
  function afterPick() {
    Audio.play('click');
    renderSelect();
    if (app.sel && app.sel.mode === 'online' && KS.Online) KS.Online.sendPick();
  }
  function pickItem(p, i) {
    var pn = app.sel && app.sel.panels[p];
    if (!pn || pn.decided) return;
    pn.idx = i;
    afterPick();
  }
  function decideSelect(p) {
    var s = app.sel, pn = s && s.panels[p];
    if (!pn || pn.decided) return;
    pn.decided = true;
    pn.consumed = true;
    Audio.play('hyoshigi', 1);
    renderSelect();
    if (s.mode === 'online') { KS.Online.sendPick(); return; }
    if (s.panels.every(function (q) { return q.decided; }) && !s.done) {
      s.done = true;
      setTimeout(function () { if (app.sel === s && app.screen === 'select') startFromSelect(s); }, C.SELECT_ADVANCE_MS);
    }
  }
  // 長押しのゲージと決定（毎フレーム）
  function tickHolds() {
    if (app.screen === 'select' && app.sel) {
      for (var i = 0; i < app.sel.panels.length; i++) {
        var pn = app.sel.panels[i];
        if (!pn.holdCode || pn.decided || pn.consumed) continue;
        var held = Input.now() - pn.holdStart;
        setHoldGauge(i, Math.min(1, held / C.SELECT_LONG_PRESS_MS));
        if (held >= C.SELECT_LONG_PRESS_MS) { pn.consumed = true; decideSelect(pn.p); }
      }
    }
    if (app.pauseHold) {
      var f = Math.min(1, (Input.now() - app.pauseHold.start) / C.PAUSE_LONG_PRESS_MS);
      document.getElementById('pauseBtn').style.setProperty('--hold', f);
      if (f >= 1) { app.pauseHold = null; document.getElementById('pauseBtn').style.setProperty('--hold', 0); pauseMatch(); }
    }
  }
  function setHoldGauge(p, f) {
    var btn = UI.el().querySelector('.decide-btn[data-p="' + p + '"] .hold-gauge');
    if (btn) btn.style.setProperty('--hold', f);
  }

  // 選んだもの（おまかせならランダム）
  function resolvePick(pn) {
    var v = pn.items[pn.idx];
    if (v >= 0) return v;
    var list = pn.items.filter(function (x) { return x >= 0; });
    return list[Math.floor(app.rand() * list.length)];
  }
  function rememberPick(s) {
    app.lastPick.p1 = s.panels[0].items[s.panels[0].idx] >= 0 ? C.SKINS[s.panels[0].items[s.panels[0].idx]].id : '';
    if (s.panels[1]) app.lastPick.p2 = s.panels[1].items[s.panels[1].idx] >= 0 ? C.SKINS[s.panels[1].items[s.panels[1].idx]].id : '';
    Storage.save('lastPick', app.lastPick);
  }

  function startFromSelect(s) {
    rememberPick(s);
    var mySkin = resolvePick(s.panels[0]);
    if (s.mode === 'versus') startVersus([mySkin, resolvePick(s.panels[1])]);
    else if (s.mode === 'cpu') startCpu(mySkin, app.cpuLevel);
    else if (s.mode === 'gauntlet') startGauntlet(mySkin);
  }

  // =====================================================================
  // 試合の開始（ローカル）
  // =====================================================================
  function matchConfig(skins, roundsToWin) {
    return {
      types: skins.map(function (i) { return C.SKINS[i].type; }), skins: skins.map(function (i) { return C.SKINS[i].id; }),
      roundsToWin: roundsToWin, aimAssist: app.settings.aimAssist, comeback: app.settings.comeback, typeDiff: app.settings.typeDiff
    };
  }

  function startLocalMatch(opts) {
    app.lastMatchOpts = opts;   // 再戦用に覚える
    var cfg = matchConfig(opts.skins, opts.roundsToWin);
    app.match = {
      mode: opts.mode, config: cfg, state: Sim.createMatch(cfg), sources: opts.sources, log: [], acc: 0,
      skinIdx: opts.skins.slice(), names: opts.names, cpu: opts.cpu || null, cpuLevel: opts.cpuLevel, over: false, opts: opts,
      guide: !app.tutorialSeen   // 初回起動の最初の試合だけ、1ラウンド目の「はっけよい」中に案内を出す
    };
    app.mode = opts.mode;
    app.paused = false;
    app.screen = 'match';
    Input.clearLatches();
    Render.clearCorrection();
    Fx.reset(); Fx.setSilent(false);
    Fx.setCelebrate(opts.mode === 'versus' ? [true, true] : [true, false]);   // 紙吹雪は人が取ったときだけ（CPU の勝ちでは出さない）
    Audio.play('hyoshigi', 0);
    UI.hide();
    layoutHudButtons();
  }

  function startCpu(mySkin, level) {
    var cpuSkin = pickCpuSkin(mySkin);
    var cpu = new Cpu.CpuSource(C.CPU_PARAMS[level], Math.floor(app.rand() * 1e9), 1, { level: level });
    startLocalMatch({ mode: 'cpu', skins: [mySkin, cpuSkin], roundsToWin: app.settings.roundsCpu,
      sources: [new Input.LatchSource(0), cpu], cpu: cpu, cpuLevel: level, names: ['あなた', C.CPU_LEVEL_NICK[level]] });
  }
  function pickCpuSkin(avoid) {
    var s;
    do { s = OPEN_SKINS[Math.floor(app.rand() * OPEN_SKINS.length)]; } while (s === avoid);
    return s;
  }

  function startVersus(skins) {
    startLocalMatch({ mode: 'versus', skins: skins, roundsToWin: app.settings.roundsVersus,
      sources: [new Input.LatchSource(0), new Input.LatchSource(1)], names: ['P1', 'P2'] });
  }

  function endMatch() {
    app.match = null;
    app.paused = false;
    app.pauseHold = null;
    Input.clearLatches();
  }

  // =====================================================================
  // ポーズ（ローカルのみ。オンラインは online.js）
  // =====================================================================
  function isLocalMatch() { return app.screen === 'match' && !!app.match; }
  function pauseMatch() {
    if (!isLocalMatch() || app.paused || app.match.over) return;
    app.paused = true;
    var splitPause = app.match.mode === 'versus' && app.touchMode;
    UI.show(UI.pause({ online: false, split: splitPause }), splitPause ? 'overlay split-screen' : 'overlay');
    layoutHudButtons();
  }
  function resumeMatch() {
    if (KS.Online && KS.Online.inMatch()) { KS.Online.closeMenu(); return; }
    if (!app.paused) return;
    app.paused = false;
    app.match.acc = 0;
    Input.clearLatches();
    UI.hide();
    layoutHudButtons();
  }
  function restartMatch() {
    var m = app.match;
    if (!m) return;
    if (m.mode === 'gauntlet') { openSelect('gauntlet'); return; }
    rematchWith(m);
  }
  function onHidden() {
    if (KS.Online && KS.Online.onHidden()) return;
    if (isLocalMatch() && !app.paused) pauseMatch();
  }
  function onVisible() {
    app.lastFrame = 0;
    if (KS.Online) KS.Online.onVisible();
  }

  // ポーズボタン: ふたりで（タッチ）は 0.5 秒の長押し、それ以外は1タップ
  function onPauseDown(e) {
    e.preventDefault(); e.stopPropagation();
    if (KS.Online && KS.Online.inMatch()) { KS.Online.openMenu(); return; }
    if (!isLocalMatch()) return;
    if (app.paused) return;
    if (app.match.mode === 'versus' && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      app.pauseHold = { start: Input.now() };
    } else pauseMatch();
  }
  function onPauseUp() { onPauseCancel(); }
  function onPauseCancel() {
    if (!app.pauseHold) return;
    app.pauseHold = null;
    document.getElementById('pauseBtn').style.setProperty('--hold', 0);
  }

  // 試合中の小さなボタンの置き場所
  function layoutHudButtons() {
    var hb = document.getElementById('hudButtons');
    var inMatch = app.screen === 'match' || (KS.Online && KS.Online.inMatch());
    var split = inMatch && app.match && app.match.mode === 'versus' && app.touchMode;
    // ふたりでのリザルト（上下・左右の札）では、ミュートを札の角ではなく境目に置く（artist）
    var splitResult = app.screen === 'result' && app.result && app.result.split;
    hb.className = 'hud-buttons' + (split || splitResult ? (Render.L.landscape ? ' split-landscape' : ' split-portrait') : '') +
      (split && app.paused ? ' under-menu' : '');   // 画面の真ん中のボタンがポーズの札にかぶらないように
    document.getElementById('pauseBtn').classList.toggle('hidden', !inMatch);
    document.getElementById('pauseBtn').classList.toggle('holdable', !!split);
    document.getElementById('netBtn').classList.toggle('hidden', !(KS.Online && KS.Online.inMatch()));
  }

  // =====================================================================
  // 試合の終わり → 記録 → リザルト
  // =====================================================================
  function finishLocalMatch(m) {
    if (m.over) return;
    m.over = true;
    if (m.mode === 'gauntlet') { finishGauntletRound(m); return; }
    var s = m.state, winner = s.matchWinner;
    var unlocked = updateRecordsLocal(m, winner);
    showResult(buildResult(m, winner, unlocked));
  }

  function countKimarite(s, player, kim) {
    var n = 0;
    s.roundLog.forEach(function (r) { if (r[1] === kim && r[2] === player) n++; });
    return n;
  }
  function funStats(s, labels, colors) {
    return s.koma.map(function (k, i) {
      return { label: labels[i], color: colors[i], dashes: k.dashes, hits: k.hits, maxKnock: Math.round(k.maxKnock), selfOuts: countKimarite(s, i, KIM.ISAMIASHI) };
    });
  }
  function kimariteList(s) {
    var circled = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮';
    return s.roundLog.map(function (r, i) { return (circled.charAt(i) || (i + 1) + '.') + ' ' + C.KIMARITE_TEXT[r[1]].name; });
  }
  // 惜しかった感（場外になったときの外向きの速さが小さい）
  function closeCall(s, loser) {
    var k = s.koma[loser];
    return k && !k.alive && k.outVr <= C.YORIKIRI_SPEED;
  }

  function updateRecordsLocal(m, winner) {
    var r = app.records, s = m.state;
    if (m.mode === 'cpu') {
      var c = r.cpu[m.cpuLevel];
      if (winner === 0) { c.wins++; c.streak++; c.bestStreak = Math.max(c.bestStreak, c.streak); if (m.cpuLevel === 2) r.beatStrong = true; }
      else { c.losses++; c.streak = 0; }
      r.selfOuts += countKimarite(s, 0, KIM.ISAMIASHI);
    } else if (m.mode === 'versus') {
      r.versusMatches++;
      r.selfOuts += countKimarite(s, 0, KIM.ISAMIASHI) + countKimarite(s, 1, KIM.ISAMIASHI);
      if (app.versusStreak.p === winner) app.versusStreak.n++; else app.versusStreak = { p: winner, n: 1 };
    }
    return commitUnlocks();
  }
  // 記録を保存し、新しく解放されたスキンの名前を返す
  function commitUnlocks() {
    var got = SD.newUnlocks(app.records, app.unlocks);
    got.forEach(function (id) { app.unlocks.push(id); });
    saveRecords();
    Storage.save('unlocks', app.unlocks);
    return got.map(function (id) { return C.SKINS[skinIndexById(id)].name; });
  }

  function buildResult(m, winner, unlocked) {
    var s = m.state, versus = m.mode === 'versus';
    var labels = versus ? ['P1', 'P2'] : ['あなた', m.names[1]];
    var colors = C.PLAYER_COLORS;
    var loser = 1 - winner;
    var res = {
      mode: m.mode, split: versus, winner: winner, winnerSkin: m.skinIdx[winner], winnerColor: colors[winner],
      happy: versus || winner === 0,   // 紙吹雪を出すか（自分が勝ったとき）
      title: versus ? labels[winner] + ' の優勝！' : (winner === 0 ? 'あなたの優勝！' : m.names[1] + ' の優勝…'),
      score: s.scores[0] + ' − ' + s.scores[1], kimarite: kimariteList(s), stats: funStats(s, labels, colors), extra: [], ok: [false, false],
      keyHelp: app.touchMode ? ['自分の側をタップ', '自分の側をタップ'] : ['A キー', '→ キー']
    };
    // 「あと少しで残ってた！」は負けた人にだけ見せる（ふたりでは負けた側の札だけ）
    var close = closeCall(s, loser);
    if (close && !versus && loser === 0) res.extra.push('あと少しで残ってた！');
    if (m.mode === 'cpu') {
      var c = app.records.cpu[m.cpuLevel];
      if (winner === 0 && c.streak >= 2) res.extra.push(C.CPU_LEVEL_NAMES[m.cpuLevel] + 'に ' + c.streak + '連勝中');
    }
    if (versus && app.versusStreak.n >= 2) res.extra.push(labels[app.versusStreak.p] + ' ' + app.versusStreak.n + '連勝中！');
    unlocked.forEach(function (u) { res.extra.push('新しいコマ「' + u + '」が使えるようになった！'); });
    if (versus) {
      var common = res.extra.join(' / ');
      res.extraBy = [common, common];
      if (close) res.extraBy[loser] = ['あと少しで残ってた！'].concat(res.extra).join(' / ');
    }
    res.buttons = versus
      ? [{ action: 'changeKoma', label: 'コマを変える' }, { action: 'title', label: 'タイトルへ' }]
      : [{ action: 'rematch', label: 'もう1回', big: true, sub: app.touchMode ? '' : 'Enter / Space' }, { action: 'changeKoma', label: 'コマを変える' }, { action: 'title', label: 'タイトルへ' }];
    return res;
  }

  function showResult(res) {
    app.result = res;
    app.screen = 'result';
    app.resultLockUntil = Input.now() + C.RESULT_INPUT_LOCK_MS;
    UI.show(UI.result(res), res.split ? 'split-screen result-screen' : 'menu-screen result-screen');
    UI.announce(res.title);
    layoutHudButtons();
  }
  function resultUnlocked() { return Input.now() >= app.resultLockUntil; }

  function resultKey(code) {
    var r = app.result;
    if (!r || !resultUnlocked()) return;
    if (r.split) {
      var p = routeKey(code, 'versus');
      if (p >= 0) { resultPad(p); return; }
      if (code === 'Enter' || code === 'NumpadEnter') rematch();
      return;
    }
    if (isConfirmKey(code)) rematch();
    else if (code === 'Escape') showTitle();
    else moveMenuFocus(code);
  }
  // ふたりでの再戦は2人の合意（5.6）
  function resultPad(p) {
    var r = app.result;
    if (!r || !resultUnlocked() || r.ok[p]) return;
    r.ok[p] = true;
    Audio.play('hyoshigi', p);
    UI.show(UI.result(r), 'split-screen result-screen');
    if (r.ok[0] && r.ok[1]) setTimeout(function () { if (app.result === r && app.screen === 'result') rematch(); }, 300);
  }

  function rematch() {
    var r = app.result;
    if (!r) return;
    if (r.mode === 'online') return;
    var last = app.lastMatchOpts;
    if (!last) { showTitle(); return; }
    rematchWith({ opts: last, mode: last.mode });
  }
  function rematchWith(m) {
    var o = m.opts;
    if (o.mode === 'cpu') startCpu(o.skins[0], o.cpuLevel);
    else if (o.mode === 'versus') startVersus(o.skins);
  }

  // =====================================================================
  // 勝ち抜き（6.5・9.3）
  // =====================================================================
  function startGauntlet(mySkin) {
    app.gauntlet = { n: 1, mySkin: mySkin, rand: Rng.mulberry32((Date.now() >>> 0) ^ 0x9e3779b9), lastTypes: [], names: C.CPU_NAMES.slice(), last: null };
    showGauntletIntro();
  }
  function nextOpponent(g) {
    var skin, tries = 0;
    var blocked = g.lastTypes.length >= 2 && g.lastTypes[0] === g.lastTypes[1] ? g.lastTypes[0] : -1;   // 同じタイプは連続2回まで
    do { skin = OPEN_SKINS[Math.floor(g.rand() * OPEN_SKINS.length)]; tries++; } while ((C.SKINS[skin].type === blocked || skin === g.mySkin) && tries < 50);
    var name = g.names[Math.floor(g.rand() * g.names.length)];
    return { skin: skin, name: name };
  }
  // 強さの札（GAUNTLET_RAMP の節の間を、近いほうの名前で呼ぶ）
  function strengthLabel(n) {
    if (n >= 20) return 'おに';
    if (n >= 14) return 'つよい';
    if (n >= 9) return 'ふつう';
    return 'よわい';
  }
  function gauntletRounds(n) { return n <= C.GAUNTLET_EARLY_UNTIL ? C.ROUNDS_TO_WIN_GAUNTLET_EARLY : C.ROUNDS_TO_WIN_GAUNTLET; }
  function showGauntletIntro() {
    var g = app.gauntlet;
    g.opp = nextOpponent(g);
    app.screen = 'gIntro';
    app.match = null;
    UI.show(UI.gauntletIntro({ n: g.n, skin: g.opp.skin, name: g.opp.name, strength: strengthLabel(g.n) }), 'menu-screen');
    Audio.play('hyoshigi', 0);
    setTimeout(function () { if (app.screen === 'gIntro' && app.gauntlet === g) startGauntletMatch(); }, C.GAUNTLET_INTRO_MS);
  }
  function startGauntletMatch() {
    var g = app.gauntlet;
    g.lastTypes.unshift(C.SKINS[g.opp.skin].type);
    g.lastTypes.length = Math.min(g.lastTypes.length, 2);
    var cpu = new Cpu.CpuSource(Cpu.gauntletParams(g.n), Math.floor(g.rand() * 1e9), 1);
    startLocalMatch({ mode: 'gauntlet', skins: [g.mySkin, g.opp.skin], roundsToWin: gauntletRounds(g.n),
      sources: [new Input.LatchSource(0), cpu], cpu: cpu, names: ['あなた', g.n + '人目 ' + g.opp.name] });
  }
  function finishGauntletRound(m) {
    var g = app.gauntlet, s = m.state;
    var last = s.roundLog[s.roundLog.length - 1];
    app.records.selfOuts += countKimarite(s, 0, KIM.ISAMIASHI);
    if (s.matchWinner === 0) {
      g.n++;
      showGauntletIntro();
      saveRecords();
      return;
    }
    var cleared = g.n - 1;
    var r = app.records, isNew = cleared > r.gauntletBest;
    r.gauntletPlays++;
    if (isNew) r.gauntletBest = cleared;
    var unlocked = commitUnlocks();
    app.screen = 'gResult';
    app.resultLockUntil = Input.now() + C.RESULT_INPUT_LOCK_MS;
    app.match = null;
    UI.show(UI.gauntletResult({ n: cleared, best: r.gauntletBest, isNew: isNew && cleared > 0, next: SD.toNextBanzuke(cleared),
      lastName: g.opp.name, lastKimarite: last ? C.KIMARITE_TEXT[last[1]].name : '', unlocked: unlocked }), 'menu-screen result-screen');
    layoutHudButtons();
  }

  // ---- online.js から使う ----
  KS.App = {
    app: app, showTitle: showTitle, openSelect: openSelect, renderSelect: renderSelect, resolvePick: resolvePick,
    rememberPick: rememberPick, layoutHudButtons: layoutHudButtons, endMatch: endMatch, skinIndexById: skinIndexById,
    funStats: funStats, kimariteList: kimariteList, closeCall: closeCall, commitUnlocks: commitUnlocks, saveRecords: saveRecords,
    showResult: showResult, resultUnlocked: resultUnlocked, isConfirmKey: isConfirmKey, routeKey: routeKey, moveMenuFocus: moveMenuFocus, guideTexts: guideTexts
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
