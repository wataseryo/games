/*
 * main.js — 画面の状態（title / play / pause / over / result）と、固定刻みのループ
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley, C = SV.C, Sim = SV.Sim, Cpu = SV.Cpu, UI = SV.UI, Render = SV.Render, Input = SV.Input, A = SV.Audio;
  var TICK_MS = 1000 / C.TICK_RATE;

  var stage, canvas, rotated = false;
  var screen = 'title', state = null, kind = 'versus', acc = 0, last = 0;
  var events = [], inputs = [0, 0, 0];
  var streak = { side: -1, n: 0 };
  var save = load();
  var IDLE = { names: ['', ''], idle: true };
  var drawOpt = IDLE;

  function byId(id) { return document.getElementById(id); }

  // ---- 保存 ----
  function load() {
    var d = { level: 1, speed: 1, muted: false, record: [[0, 0], [0, 0], [0, 0]], longest: 0 };
    try {
      var v = JSON.parse(localStorage.getItem(C.SAVE_KEY) || '{}');
      if (v.level >= 0 && v.level <= 2) d.level = v.level | 0;
      if (v.speed >= 0 && v.speed <= 2) d.speed = v.speed | 0;
      d.muted = !!v.muted;
      if (v.longest > 0) d.longest = v.longest | 0;
      for (var i = 0; i < 3; i++) if (v.record && v.record[i]) d.record[i] = [v.record[i][0] | 0, v.record[i][1] | 0];
    } catch (e) { /* 保存が使えなくても遊べる */ }
    return d;
  }
  function store() { try { localStorage.setItem(C.SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } }

  // ---- 画面の大きさ（縦持ちのスマホは #stage ごと 90 度回す）----
  function isTouch() { return !!root.matchMedia && root.matchMedia('(pointer: coarse)').matches; }
  function layout() {
    var w = root.innerWidth, h = root.innerHeight, touch = isTouch();
    rotated = touch && h > w;
    stage.classList.toggle('touch', touch);
    var sw = rotated ? h : w, sh = rotated ? w : h;
    stage.style.width = sw + 'px'; stage.style.height = sh + 'px';
    stage.style.transform = rotated ? 'translate(' + w + 'px,0) rotate(90deg)' : '';
    Render.resize(sw, sh, Math.min(root.devicePixelRatio || 1, 2), touch);
    byId('ui').style.fontSize = Render.view.scale * 10 + 'px';
    byId('hud').style.fontSize = Render.view.scale * 14 + 'px';
  }
  function toLogical(e) {
    var x = rotated ? e.clientY : e.clientX, y = rotated ? root.innerWidth - e.clientX : e.clientY;
    return { x: x / Render.view.scale, y: y / Render.view.scale };
  }

  // ---- 試合の開始・画面の切替 ----
  function names() {
    if (kind === 'solo') return ['あなた', 'CPU ' + C.CPU[save.level].name];
    if (kind === 'practice') return ['あなた', 'CPU'];
    if (kind === 'coop') return ['ふたり', 'CPU ' + C.CPU[save.level].name];
    return ['左チーム', '右チーム'];
  }
  function cpuLevels() {
    if (kind === 'coop') return [-1, -1, save.level];
    if (kind === 'solo') return [-1, save.level, -1];
    if (kind === 'practice') return [-1, C.CPU_PRACTICE, -1];
    return [-1, -1, -1];
  }
  function start(k) {
    if (k !== kind) { streak.n = 0; streak.side = -1; }
    kind = k;
    var speed = C.SPEED_PCT[save.speed], practice = k === 'practice', solo = k === 'solo' || practice;
    state = Sim.createMatch({
      seed: (Date.now() ^ (Math.random() * 0x7fffffff)) | 0,
      mode: k === 'coop' ? C.MODE.COOP : C.MODE.VERSUS,
      practice: practice,
      speedPct: practice ? Math.round(C.PRACTICE_PCT * speed / 100) : speed,
      cpuLevel: cpuLevels()
    });
    drawOpt = { names: names(), solo: solo, practice: practice };
    Input.setSolo(solo);
    Render.reset(); acc = 0;
    go('play');
  }
  function go(to) {
    screen = to; Input.clear();
    byId('hud').classList.toggle('hidden', to !== 'play');
    if (to === 'play') UI.hide();
    else if (to === 'pause') UI.pause({ muted: save.muted });
    else if (to === 'title') { drawOpt = IDLE; resetCourt(); streak.n = 0; streak.side = -1; showTitle(); }
    syncMute();
  }
  /** タイトルの後ろに見せる、誰もいない試合 */
  function resetCourt() { state = Sim.createMatch({ seed: 1, mode: C.MODE.VERSUS, firstServer: 0 }); Render.reset(); }
  function showTitle() {
    var r = save.record[save.level], rec = [];
    if (r[0] + r[1]) rec.push('CPU' + C.CPU[save.level].name + 'に ' + r[0] + '勝' + r[1] + '敗');
    if (save.longest) rec.push('最長ラリー ' + save.longest);
    UI.title({ level: save.level, speed: save.speed, muted: save.muted, record: rec.join('　'), touch: isTouch() });
  }
  function syncMute() { A.setMuted(save.muted); byId('muteBtn').classList.toggle('off', save.muted); }

  // ---- 試合終了 ----
  function finish() {
    var w = state.winner, n = names(), note = [], mine = state;
    if (streak.side === w) streak.n++; else { streak.side = w; streak.n = 1; }
    if (kind === 'solo') save.record[save.level][w === 0 ? 0 : 1]++;
    if (streak.n >= 2) note.push(n[w] + ' ' + streak.n + '連勝中！');
    if (kind === 'coop') note.push('ナイスカバー ' + state.covers + '　ごっつん ' + state.bumps + '　お見合い ' + state.omiai);
    note.push('最長ラリー ' + state.longest + (state.longest > save.longest ? '（新記録！）' : ''));
    if (state.longest > save.longest) save.longest = state.longest;
    store();
    var players = kind === 'coop' ? [0, 1, 2] : [0, 1];
    UI.result({
      title: kind === 'coop' ? (w === 0 ? 'ふたりの勝ち！' : 'CPUの勝ち…') : n[w] + 'の勝ち！',
      score: state.score[0] + ' - ' + state.score[1],
      names: kind === 'coop' ? ['1P', '2P', n[1]] : n,
      rows: [
        ['Aパス率', players.map(passRate)],
        ['決めた本数', players.map(function (p) { return state.kills[p]; })],
        ['ブロック', players.map(function (p) { return state.blocks[p]; })]
      ],
      note: note.join('<br>')
    });
    screen = 'over'; Input.clear();
    byId('hud').classList.add('hidden');
    // サーブの連打で再戦が始まらないよう、少しのあいだ受け付けない
    setTimeout(function () { if (screen === 'over' && state === mine) { screen = 'result'; UI.enableButtons(); } }, C.RESULT_LOCK_MS);
  }
  function passRate(p) { return state.receives[p] ? Math.round(100 * state.aPass[p] / state.receives[p]) + '%' : '−'; }

  // ---- ボタンとキー ----
  function act(a, arg) {
    A.unlock();
    switch (a) {
      case 'versus': case 'coop': case 'solo': case 'practice': start(a); break;
      case 'level': save.level = +arg; store(); showTitle(); break;
      case 'speed': save.speed = +arg; store(); showTitle(); break;
      case 'mute': toggleMute(); break;
      case 'resume': go('play'); break;
      case 'restart': start(kind); break;
      case 'title': go('title'); break;
    }
    A.play('ui');
  }
  function toggleMute() {
    save.muted = !save.muted; store(); syncMute();
    if (screen === 'title') showTitle(); else if (screen === 'pause') UI.pause({ muted: save.muted });
  }
  function onKey(e) {
    A.unlock();
    if (e.repeat) return;
    if (e.code === 'KeyM') toggleMute();
    else if (e.code === 'Escape') { if (screen === 'play') go('pause'); else if (screen === 'pause') go('play'); }
    else if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement.tagName !== 'BUTTON') {
      if (screen === 'result') start(kind); else if (screen === 'pause') go('play');
    }
  }

  // ---- ループ ----
  function tick() {
    for (var p = 0; p < Sim.PLAYERS; p++) {
      inputs[p] = state.teamOf[p] < 0 ? 0 : state.cpuLevel[p] >= 0 ? Cpu.think(state, p) : Input.take(p);
    }
    events.length = 0;
    Sim.step(state, inputs, events);
    for (var i = 0; i < events.length; i++) Render.onEvent(events[i], state, drawOpt.names);
    if (state.phase === C.PHASE.OVER) finish();
  }
  function frame(now) {
    root.requestAnimationFrame(frame);
    var dt = Math.max(0, Math.min(100, now - last)); last = now;
    if (screen === 'play') {
      acc += dt;
      for (var n = 0; acc >= TICK_MS && n < C.MAX_TICKS_PER_FRAME && screen === 'play'; n++) { tick(); acc -= TICK_MS; }
      if (acc > TICK_MS) acc = 0;   // 追いつけないぶんは捨てる
    }
    Render.draw(state, screen === 'play' ? acc / TICK_MS : 0, screen === 'pause' ? 0 : dt / 1000, drawOpt);
  }

  function suppressBrowserGestures() {
    ['contextmenu', 'gesturestart', 'dblclick', 'selectstart'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }); });
    canvas.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  }
  function init() {
    stage = byId('stage'); canvas = byId('game');
    Render.init(canvas); layout(); Render.reset();
    UI.init(act);
    Input.init(canvas, function () { return screen === 'play'; }, toLogical, Render.hitButton);
    Input.setOnPress(function (side, lane) {
      // トスで選んだ列は画面に出さない決まりなので、光らせない
      if (Sim.roleOf(state, drawOpt.solo ? 0 : side) !== 'toss') Render.flashButton(side, lane);
    });
    root.addEventListener('resize', layout);
    root.addEventListener('orientationchange', function () { setTimeout(layout, 200); });
    root.addEventListener('keydown', onKey);
    root.addEventListener('pointerdown', A.unlock);
    root.addEventListener('touchend', A.unlock);
    document.addEventListener('visibilitychange', function () { if (document.hidden && screen === 'play') go('pause'); });
    byId('pauseBtn').addEventListener('click', function (e) { e.currentTarget.blur(); if (screen === 'play') go('pause'); });
    byId('muteBtn').addEventListener('click', function (e) { e.currentTarget.blur(); toggleMute(); });
    suppressBrowserGestures();
    go('title');
    root.requestAnimationFrame(function (t) { last = t; frame(t); });
  }

  SV.App = { getState: function () { return state; }, getScreen: function () { return screen; } };   // 確認用（読むだけ）
  init();
})(window);
