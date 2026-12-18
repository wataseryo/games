/*
 * main.js — 画面の状態（title / play / pause / over / result）と、固定刻みのループ
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim, Cpu = MV.Cpu, GL = MV.GL, Scene = MV.Scene, Actors = MV.Actors, Overlay = MV.Overlay, Input = MV.Input, UI = MV.UI, A = MV.Audio;
  var PH = C.PHASE, K = C.KIND, TICK_MS = 1000 / C.TICK_RATE, LOGIC_H = 540, LOGIC_W_MIN = 720;
  var STOP_MS = { spike: 55, stuff: 130 };                 // 打った瞬間・止めた瞬間に、絵ごと少し止める
  var SLOW_FRAME_MS = 20, FRAME_SAMPLE = 60;

  var stage, glCv, uiCv, rotated = false, scale = 1, LW = 960, LH = LOGIC_H, dprCap = C.MAX_DPR;
  var screen = 'title', kind = 'solo', state = null, views = [], acc = 0, last = 0, stop = 0;
  var events = [], inputs = [0, 1, 2].map(function () { return { hx: 0, hy: 1000, btn: 0 }; }), prevBall = [0, 0, 0], dust = [];
  var stepPhase = 0, beat = 0, frames = 0, frameSum = 0;
  var save = load();

  function byId(i) { return document.getElementById(i); }

  // ---- 保存 ----
  function load() {
    var calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var d = { level: 1, speed: 1, muted: false, calm: calm, best: [0, 0, 0], streak: [0, 0, 0] };
    try {
      var v = JSON.parse(localStorage.getItem(C.SAVE_KEY) || '{}');
      if (v.level >= 0 && v.level <= 2) d.level = v.level | 0;
      if (v.speed >= 0 && v.speed <= 2) d.speed = v.speed | 0;
      if (v.muted !== undefined) d.muted = !!v.muted;
      if (v.calm !== undefined) d.calm = !!v.calm;
      for (var i = 0; i < 3; i++) { if (v.best && v.best[i] > 0) d.best[i] = v.best[i] | 0; if (v.streak && v.streak[i] > 0) d.streak[i] = v.streak[i] | 0; }
    } catch (e) { /* 保存が使えなくても遊べる */ }
    return d;
  }
  function store() { try { localStorage.setItem(C.SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } }

  // ---- 画面の大きさ（縦持ちのスマホは #stage ごと 90 度回す）----
  function isTouch() { return !!root.matchMedia && root.matchMedia('(pointer: coarse)').matches; }
  function layout() {
    var w = root.innerWidth, h = root.innerHeight, touch = isTouch();
    rotated = touch && h > w;
    var sw = rotated ? h : w, sh = rotated ? w : h;
    stage.classList.toggle('touch', touch);
    stage.style.width = sw + 'px'; stage.style.height = sh + 'px';
    stage.style.transform = rotated ? 'translate(' + w + 'px,0) rotate(90deg)' : '';
    scale = Math.min(sh / LOGIC_H, sw / LOGIC_W_MIN);
    LW = sw / scale; LH = sh / scale;
    var dpr = Math.min(root.devicePixelRatio || 1, dprCap), pw = Math.round(sw * dpr), ph = Math.round(sh * dpr);
    GL.resize(pw, ph);
    uiCv.width = pw; uiCv.height = ph; Overlay.resize(LW, LH, ph / LH);
    byId('ui').style.fontSize = scale * 10 + 'px'; byId('hud').style.fontSize = scale * 14 + 'px';
    placeViews();
  }
  function placeViews() {
    var n = views.length, pw = glCv.width, ph = glCv.height;
    for (var i = 0; i < n; i++) {
      var v = views[i]; v.lw = LW / n; v.lh = LH; v.lx = LW / n * i;
      v.x = Math.round(pw / n * i); v.w = Math.round(pw / n); v.y = 0; v.h = ph;
    }
  }
  function toLogical(e) {
    var x = rotated ? e.clientY : e.clientX, y = rotated ? root.innerWidth - e.clientX : e.clientY;
    return { x: x / scale, y: y / scale };
  }

  // ---- 試合 ----
  function names() { return kind === 'solo' ? ['あなた', 'CPU'] : kind === 'coop' ? ['ふたり', 'CPU'] : ['1P', '2P']; }
  /** demo: タイトルの後ろに見せる、止まった試合 */
  function begin(k, demo) {
    kind = k;
    var solo = k === 'solo', coop = k === 'coop';
    state = Sim.createMatch({
      seed: demo ? 1 : (Date.now() ^ (Math.random() * 0x7fffffff)) | 0, mode: coop ? C.MODE.COOP : C.MODE.VERSUS, speedPct: C.SPEED_PCT[save.speed], easy: solo,
      cpuLevel: solo ? [-1, save.level, -1] : coop ? [-1, -1, save.level] : [-1, -1, -1], firstServer: demo ? 1 : undefined
    });
    views = solo ? [Scene.makeView(0, 0)] : coop ? [Scene.makeView(0, 0), Scene.makeView(1, 0)] : [Scene.makeView(0, 0), Scene.makeView(1, 1)];
    views.forEach(function (v) { Scene.resetView(v); Overlay.reset(v); });
    stage.classList.toggle('solo', solo);
    Input.reset(solo);
    if (isTouch()) { Input.setDevice(0, 'touch'); Input.setDevice(1, 'touch'); } else if (!solo) Input.setDevice(0, 'key');
    Actors.reset(state); Scene.clearTrail();
    for (var i = 0; i < 3; i++) prevBall[i] = state.ball[i];
    acc = 0; stop = 0; dust = [];
    placeViews();
  }
  function start(k) { begin(k); go('play'); A.play('whistle'); }
  function go(to) {
    screen = to; Input.clear();
    byId('hud').classList.toggle('hidden', to !== 'play');
    stage.classList.toggle('playing', to === 'play');
    A.wind(0, 0); A.hang(to === 'play' ? hangMode() : '');
    if (to === 'play') UI.hide();
    else if (to === 'pause') UI.pause({ muted: save.muted, calm: save.calm });
    else if (to === 'title') { begin('solo', true); showTitle(); }
    sync();
  }
  function showTitle() {
    var r = [];
    for (var i = 0; i < 3; i++) if (save.best[i] || save.streak[i]) r.push(C.CPU[i].name + '：Aパス率 最高' + save.best[i] + '%' + (save.streak[i] ? '・' + save.streak[i] + '連勝' : ''));
    UI.title({ muted: save.muted, calm: save.calm, speed: save.speed, touch: isTouch(), record: r.join('　') });
  }
  function sync() { A.setMuted(save.muted); Scene.setCalm(save.calm); byId('muteBtn').classList.toggle('off', save.muted); }

  function passRate(p) { return state.receives[p] ? Math.round(100 * state.aPass[p] / state.receives[p]) : -1; }
  function finish() {
    var w = state.winner, mine = state, n = names(), note = [], lv = save.level, players = kind === 'coop' ? [0, 1, 2] : [0, 1];
    if (kind === 'solo') {
      save.streak[lv] = w === 0 ? save.streak[lv] + 1 : 0;
      if (passRate(0) > save.best[lv]) { save.best[lv] = passRate(0); note.push('Aパス率 自己ベスト！'); }
      if (save.streak[lv] > 1) note.push('CPU ' + C.CPU[lv].name + 'に ' + save.streak[lv] + '連勝中！');
      store();
    }
    note.push('最長ラリー ' + state.longest);
    UI.result({
      win: w === 0 || kind === 'versus', title: kind === 'versus' ? n[w] + ' の勝ち！' : w === 0 ? '勝った！' : '負けた… もう1回！', score: state.score[0] + ' - ' + state.score[1],
      names: kind === 'coop' ? ['1P', '2P', 'CPU'] : n,
      rows: [
        ['Aパス率', players.map(function (p) { return passRate(p) < 0 ? '−' : passRate(p) + '%'; })],
        ['決めた本数', players.map(function (p) { return state.kills[p]; })],
        ['止めた本数', players.map(function (p) { return state.blocks[p]; })]
      ],
      note: note.join('　')
    });
    screen = 'over'; Input.clear(); byId('hud').classList.add('hidden'); stage.classList.remove('playing'); A.wind(0, 0);
    // クリックの連打で再戦が始まらないよう、少しのあいだ受け付けない
    setTimeout(function () { if (screen === 'over' && state === mine) { screen = 'result'; UI.enable(); } }, C.RESULT_LOCK_MS);
  }

  // ---- ボタンとキー ----
  function act(a, arg) {
    A.unlock();
    switch (a) {
      case 'solo': save.level = +arg; store(); start('solo'); break;
      case 'versus': case 'coop': start(a); break;
      case 'speed': save.speed = +arg; store(); showTitle(); break;
      case 'mute': if (save.muted !== (+arg === 1)) toggleMute(); break;
      case 'calm': save.calm = +arg === 1; store(); refresh(); break;
      case 'resume': go('play'); break;
      case 'restart': start(kind); break;
      case 'title': go('title'); break;
    }
    A.play('ui');
  }
  function refresh() { sync(); if (screen === 'title') showTitle(); else if (screen === 'pause') UI.pause({ muted: save.muted, calm: save.calm }); }
  function toggleMute() { save.muted = !save.muted; store(); refresh(); }
  function onKey(e) {
    A.unlock();
    if (e.repeat) return;
    if (e.code === 'KeyM') toggleMute();
    else if (e.code === 'Escape') { if (screen === 'play') go('pause'); else if (screen === 'pause') go('play'); }
    else if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement.tagName !== 'BUTTON') { if (screen === 'result') start(kind); else if (screen === 'pause') go('play'); }
  }

  // ---- 音 ----
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* なくてよい */ } }
  function panOf(e) { return views.length > 1 && kind === 'versus' ? (e.team === 0 ? -0.5 : 0.5) : 0; }
  function hangMode() { return state.phase !== PH.HANG ? '' : Sim.isHumanTeam(state, state.team) ? 'mine' : 'theirs'; }
  function soundOf(e) {
    var human = e.team !== undefined && Sim.isHumanTeam(state, e.team);
    switch (e.type) {
      case 'serve': A.play('serve', panOf(e)); break;
      case 'receive':
        A.play(['passA', 'passB', 'passC'][e.grade], kind === 'versus' ? panOf(e) : e.x * 0.3);
        if (human) { if (e.grade === 0) A.play('vNice'); else if (e.grade === 2) A.play('vCover'); buzz(20); }
        break;
      case 'toss': A.play('set'); if (human) A.play('vOrai', 0.4); break;
      case 'hang': A.play('jump'); A.hang(hangMode()); if (!human) A.play('breath'); beat = 0; break;
      case 'spike': A.hang(''); A.play(e.kind === K.STRONG ? 'spike' : e.kind === K.FEINT ? 'feint' : 'soft'); if (human && e.kind === K.STRONG) buzz(40); break;
      case 'stuff': A.play('stuff'); if (human) buzz(60); break;
      case 'touch': A.play('touch'); break;
      case 'commit': if (human) A.play('squeak'); break;      // CPU が跳ぶ気配は音でも伝えない
      case 'floor': A.play(e.n === 1 ? 'floor' : 'floorSoft', Sim.clamp(e.x / 4, -1, 1)); break;
      case 'point': A.play('whistle'); A.play(human ? 'cheer' : 'sigh'); break;
      case 'over': A.play('over'); break;
    }
  }
  /** 足音・心音・風切り */
  function ambient(tf, dt) {
    if (Sim.roleOf(state, views[0].p) === 'run') {
      stepPhase += dt * 5;
      if (stepPhase >= 1) { stepPhase -= 1; if (state.phase === PH.TOSS || tf - state.t0 > 12) A.play('step'); }
    }
    if (state.phase === PH.HANG) { beat -= dt; if (beat <= 0) { beat = 0.5; A.play('heart'); } }
    var w = 0;
    if (state.phase === PH.FLIGHT && state.kind === K.STRONG && Sim.isHumanTeam(state, state.team)) w = Math.pow(Sim.clamp((tf - state.t0) / Math.max(1, state.at - state.t0), 0, 1), 2);
    A.wind(w, state.tx / 3);
  }

  // ---- ループ ----
  function tick() {
    var p, i;
    for (p = 0; p < Sim.PLAYERS; p++) {
      if (state.teamOf[p] < 0) continue;
      if (state.cpuLevel[p] >= 0) Cpu.think(state, p, inputs[p]);
      else Input.sample(p, state, viewOf(p), inputs[p], 1 / C.TICK_RATE);
    }
    for (i = 0; i < 3; i++) prevBall[i] = state.ball[i];
    events.length = 0;
    Sim.step(state, inputs, events);
    Actors.tick(state);
    for (i = 0; i < events.length; i++) onEvent(events[i]);
    if (state.phase === PH.OVER) finish();
  }
  function onEvent(e) {
    soundOf(e); Actors.onEvent(e, state); Scene.globalEvent(e);
    for (var i = 0; i < views.length; i++) { Scene.onEvent(views[i], e, state); Overlay.onEvent(views[i], e, state); }
    if (e.type === 'floor' && e.n === 1) { dust.push({ x: e.x, z: e.z, t: 0 }); if (state.kind === K.STRONG) views.forEach(Scene.floorHit); }
    if (e.type === 'spike' && e.kind === K.STRONG && Sim.isHumanTeam(state, e.team)) stop = STOP_MS.spike;
    if (e.type === 'stuff') stop = STOP_MS.stuff;
  }
  function viewOf(p) { for (var i = 0; i < views.length; i++) if (views[i].p === p) return views[i]; return views[0]; }

  function frame(now) {
    root.requestAnimationFrame(frame);
    var dt = Math.max(0, Math.min(100, now - last)), run = dt; last = now;
    watchSpeed(dt);
    if (stop > 0 && screen === 'play') { var cut = Math.min(stop, run); stop -= cut; run -= cut; }
    if (screen === 'play') {
      acc += run;
      for (var n = 0; acc >= TICK_MS && n < C.MAX_TICKS_PER_FRAME && screen === 'play' && stop <= 0; n++) { tick(); acc -= TICK_MS; }
      if (acc > TICK_MS) acc = 0;     // 追いつけないぶんは捨てる
    }
    render(dt / 1000);
  }
  function render(dt) {
    var alpha = screen === 'play' ? Math.min(1, acc / TICK_MS) : 1, tf = state.t - 1 + alpha, d = screen === 'pause' ? 0 : dt, i;
    Scene.beginFrame(state, prevBall, alpha, d, tf);
    var hint = kind === 'solo' && (save.level === 0 || state.points < C.EASY_POINTS) ? 0.5 : 0.18;
    for (i = 0; i < views.length; i++) Scene.drawView(views[i], state, tf, d);
    for (i = dust.length - 1; i >= 0; i--) { dust[i].t += d; if (dust[i].t > 0.6) dust.splice(i, 1); }
    Overlay.draw(views, state, tf, d, { playing: screen === 'play' || screen === 'pause', names: names(), solo: views.length === 1, devs: [Input.device(0), Input.device(1)], calm: save.calm, dust: dust, gapHint: hint });
    if (screen === 'play') ambient(tf, d);
  }
  /** 重い端末では、きめ細かさを下げる */
  function watchSpeed(dt) {
    if (screen !== 'play' || dt >= 100) return;
    frames++; frameSum += dt;
    if (frames < FRAME_SAMPLE) return;
    var avg = frameSum / frames; frames = 0; frameSum = 0;
    if (avg > SLOW_FRAME_MS && dprCap > 1) { dprCap = dprCap > 1.25 ? 1.25 : 1; layout(); }
  }

  function suppressBrowserGestures() {
    ['contextmenu', 'gesturestart', 'dblclick', 'selectstart'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }); });
    uiCv.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  }
  function inJumpButton(p, pt) { var v = viewOf(p), r = Overlay.jumpRect(v), x = pt.x - v.lx; return x >= r.x && x <= r.x + r.w && pt.y >= r.y - 8; }

  function init() {
    stage = byId('stage'); glCv = byId('game'); uiCv = byId('over');
    UI.init(act);
    if (!GL.init(glCv)) { byId('ui').style.fontSize = '8px'; UI.message('このブラウザでは 3D の表示（WebGL2）が使えません'); return; }
    Overlay.init(uiCv);
    Input.init({
      el: uiCv, playing: function () { return screen === 'play'; }, state: function () { return state; }, view: viewOf, toLogical: toLogical,
      width: function () { return LW; }, cssScale: function () { return scale; }, hitJump: inJumpButton, now: function () { return root.performance.now(); }
    });
    begin('solo', true); layout();
    uiCv.addEventListener('contextrestored', layout);
    root.addEventListener('resize', layout);
    root.addEventListener('orientationchange', function () { setTimeout(layout, 200); });
    root.addEventListener('keydown', onKey);
    // 指の pointerdown は「ユーザーの操作」に数えられないので、離した時に音を開始する
    root.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse') A.unlock(); }); root.addEventListener('touchend', A.unlock);
    document.addEventListener('visibilitychange', function () { if (document.hidden && screen === 'play') go('pause'); });
    byId('pauseBtn').addEventListener('click', function (e) { e.currentTarget.blur(); if (screen === 'play') go('pause'); });
    byId('muteBtn').addEventListener('click', function (e) { e.currentTarget.blur(); A.unlock(); toggleMute(); });
    suppressBrowserGestures();
    go('title');
    root.requestAnimationFrame(function (t) { last = t; frame(t); });
  }

  MV.App = { getState: function () { return state; }, getScreen: function () { return screen; }, getViews: function () { return views; } };   // 確認用（読むだけ）
  init();
})(window);
