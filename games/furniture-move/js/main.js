/*
 * ゲーム進行：状態遷移、ループ、物理イベント → 音・演出・床の跡 への振り分け（onGameEvent に集約）。
 * 状態 state：title（メニュー類）/ select / story / play / pause / clip（証拠映像）/ result
 * 画面の HTML は screens.js、描画は render.js。
 */
(function () {
  'use strict';
  var FM = globalThis.FM;
  var P = FM.P, Ph = FM.Physics, Audio = FM.Audio, Fx = FM.Fx, Render = FM.Render, Input = FM.Input, Storage = FM.Storage;
  var Screens = FM.Screens, Replay = FM.Replay, Progress = FM.Progress;
  var DT = P.PHYSICS_DT;

  // 調整用
  var CLIP_FREEZE = 1.4;            // 証拠映像：事故の瞬間に止める秒数
  var HIGHLIGHT_MIN = 1000;         // 本日のハイライトを流す修理代の下限
  var HIGHLIGHT_PRE = 1.1, HIGHLIGHT_POST = 0.3, HIGHLIGHT_FREEZE = 0.6;   // 合わせて HIGHLIGHT_TIME 秒
  var ESSA_EVERY = 0.45;            // 「えっさ」「ほいさ」の間隔
  // 手触り（物理の刻みは変えず、進める速さだけを一瞬変える。記録・再現には影響しない）
  var SLOWMO_TIME = 0.3, SLOWMO_RATE = 0.3;      // 花瓶・鏡・窓が割れた瞬間のスロー（実時間の秒・速さ）
  var HITSTOP_DROP = 0.05, HITSTOP_GRIP = 0.06;
  var SNAP_TIME = 0.28;                          // すっぽ抜けた腕が縮む秒数
  var PEEK_TIME = 2.4;                           // 騒ぎで住人が窓から顔を出す秒数
  var BIG_MONEY = 5000;                          // これ以上の修理代は大きな文字で
  var BIG_JOB_BGM = 1.08;                        // 最後の大仕事（5-5）の BGM の速さ
  var BGM_HURRY_RATIO = 0.2, BGM_HURRY_SPEED = 1.15;
  var RESULT_GUARD = 0.8;                        // 請求書が出てからこの秒数は操作を受け付けない（連打で飛ばさない）
  var ROUTE_EVERY = 0.25, ROUTE_TOL = 4;   // 経路記録（K キー）

  var params = new URLSearchParams(location.search);
  var DEBUG = params.get('debug') === '1';
  var IS_TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);   // 指が主な操作の端末

  // ---------------------------------------------------------------
  // 状態
  // ---------------------------------------------------------------
  var state = 'title';
  var mode = 'duo';               // duo | solo | dual
  var chapter = 1;                // 現場一覧で開いている章
  var levelIndex = 0;
  var world = null, events = [], acc = 0, hitstop = 0, slowmo = 0, endTimer = -1;
  var inputs = [{ x: 0, y: 0, lift: false }, { x: 0, y: 0, lift: false }];
  var recorder = null;            // 入力の記録（証拠映像用）
  var ghostRec = [], ghostNext = 0, ghostBest = null;   // ベストの幽霊
  var cpu = null, cpuSay = 0, auto = null, autoOn = false;
  var guardUntil = 0, guardKeys = {};   // 請求書の誤操作よけ：この時刻まで／出たときに押されていたキー
  var restartHold = 0, lastTickSec = -1, hurry = false;
  var essaTimer = 0, essaWho = 0;
  var demo = null;                // タイトル裏で動く見本
  var resultTimers = [], afterStory = null, storyCh = null;
  var resultInfo = null;          // 請求書に戻るための { inv, node }
  var clip = null;                // 証拠映像の再生
  var route = null;               // 経路記録（デバッグ）
  var screenEl = document.getElementById('screen');
  var hudButtons = document.getElementById('hudButtons');
  var muteBtn = document.getElementById('muteBtn');
  var ghostPose = { x: 0, y: 0, a: 0 }, essaView = { i: 0, t: 0 };

  var view = {
    world: null, time: 0, facing: [0, Math.PI], squash: 0,
    names: Render.PLAYER_NAMES.slice(), mode: 'duo', touch: false, showDivider: false, showIntro: false,
    clientSay: { text: '', t: 0 }, clientShock: 0, murataSay: { text: '', t: 0 },
    hint: null, hintAlpha: 0, dark: false, flash: { x: 0, y: 0, t: 0 }, ghost: null, essa: essaView, evidence: null,
    titleStage: -1,                                                       // タイトルの町並み（-1 は出さない）
    snap: [{ x: 0, y: 0, t: 0, dur: SNAP_TIME }, { x: 0, y: 0, t: 0, dur: SNAP_TIME }],   // すっぽ抜けた腕
    peek: { x: 0, y: 0, t: 0, dur: PEEK_TIME, text: '' },                 // 窓から顔を出す住人
    debugColliders: false, debugGap: false, debugKeys: null
  };
  var hintTime = 0, hintDismissed = false;

  var MURATA = { start: '了解っす！', hit: 'え、どっちっすか！？', lift: 'よいしょっす！', drop: 'すんませんっす…' };

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function say(text, t) { view.clientSay.text = text; view.clientSay.t = t || 1.8; }
  function sayLine(w, scene, t) { if (state !== 'clip') say(pick(FM.Story.linesFor(w.level, scene)), t); }
  function murata(text) { if (mode === 'solo' && state === 'play') { view.murataSay.text = text; view.murataSay.t = 1.5; } }

  // ---------------------------------------------------------------
  // 起動
  // ---------------------------------------------------------------
  function boot() {
    Storage.load();
    Audio.setMode(Storage.sound);
    updateMuteButton();
    applyColors();
    chapter = lastOpenChapter();
    var canvas = document.getElementById('game');
    Render.init(canvas);
    Input.init(canvas, function () { Audio.unlock(); });
    window.addEventListener('resize', function () { Render.resize(); });
    window.addEventListener('orientationchange', function () { setTimeout(Render.resize, 200); });
    document.addEventListener('visibilitychange', function () { if (document.hidden && state === 'play') pause(); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    screenEl.addEventListener('click', onScreenClick);
    // プレイ中のボタンはクリック後にフォーカスを外す（Space＝よいしょ でボタンが押されないように）
    document.getElementById('pauseBtn').addEventListener('click', function (e) { e.currentTarget.blur(); Audio.unlock(); if (state === 'play') pause(); });
    document.getElementById('restartBtn').addEventListener('click', function (e) { e.currentTarget.blur(); Audio.unlock(); if (state === 'play') { pause(); showConfirmRestart(); } });
    muteBtn.addEventListener('click', function (e) { e.currentTarget.blur(); Audio.unlock(); cycleSound(); });
    document.addEventListener('pointerdown', function () { Audio.unlock(); }, { passive: true });
    startDemo();
    showTitle();
    requestAnimationFrame(loop);
  }
  function lastOpenChapter() {
    var c = 1;
    for (var i = 1; i <= FM.CHAPTERS.length; i++) if (Progress.chapterOpen(i)) c = i;
    return c;
  }
  function applyColors() {
    var c = Storage.data.colors, a = Progress.COLORS[c[0]] || Progress.COLORS[0], b = Progress.COLORS[c[1]] || Progress.COLORS[1];
    Render.COLOR.p1 = a.body; Render.COLOR.band1 = a.band;
    Render.COLOR.p2 = b.body; Render.COLOR.band2 = b.band;
  }
  function playerNames() {
    var pr = Storage.currentPair();
    if (mode === 'solo') return ['前田', 'ムラタくん'];
    return pr ? [pr.a, pr.b] : Render.PLAYER_NAMES.slice();
  }

  // ---------------------------------------------------------------
  // ループ
  // ---------------------------------------------------------------
  var lastTs = 0;
  function loop(ts) {
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, P.MAX_FRAME_DT) : 0;
    lastTs = ts;
    var held = isPortraitTouch();   // 縦持ちの案内が出ている間は止める
    if (state === 'play' && !held) updatePlay(dt);
    else if (state === 'title' || state === 'select' || state === 'story' || (state === 'rule' && demo && view.world === demo.world)) updateDemo(dt);
    else if (state === 'clip') updateClip(dt);
    else if (state === 'result') updateAfterEnd(dt);
    if (state !== 'pause') {
      Fx.update(dt);
      updateView(dt);
    }
    Audio.update();
    view.titleStage = state === 'title' ? Progress.companyStage() : -1;
    Render.draw(view);
    requestAnimationFrame(loop);
  }

  function isPortraitTouch() { return IS_TOUCH && window.innerHeight > window.innerWidth; }

  function updatePlay(dt) {
    // R 長押しでやり直し
    if (Input.isDown('KeyR')) {
      restartHold += dt;
      if (restartHold >= P.RESTART_HOLD) { restartHold = 0; startLevel(levelIndex); return; }
    } else restartHold = 0;

    if (hitstop > 0) { hitstop -= dt; return; }
    if (slowmo > 0) { slowmo -= dt; acc += dt * SLOWMO_RATE; }
    else acc += dt;
    var steps = 0;
    while (acc >= DT && steps < P.MAX_SUBSTEPS) {
      stepWorld();
      acc -= DT; steps++;
    }
    if (steps >= P.MAX_SUBSTEPS) acc = 0;   // 処理が追いつかないときは捨てる
    tickSounds();
    updateEssa(dt);
    if ((world.state === 'clear' || world.state === 'fail') && endTimer < 0) endTimer = P.RESULT_DELAY;
    if (endTimer >= 0) {
      endTimer -= dt;
      Audio.play('clock');           // 惨状を見せるあいだは、時計の音だけ
      if (endTimer <= 0) { endTimer = -1; finishLevel(); }
    }
  }
  var UNLATCH = { lower: 1, gaugeEmpty: 1, gripBreak: 1, nextItem: 1 };    // これが起きたら、ポンと押したよいしょを解く
  function stepWorld() {
    readInputs();
    Replay.quantize(inputs[0]); Replay.quantize(inputs[1]);      // 記録と本番で同じ丸めを通す
    Replay.record(recorder, world.stepNo + 1, inputs);
    events.length = 0;
    Ph.step(world, inputs, events);
    for (var i = 0; i < events.length; i++) {
      if (UNLATCH[events[i].type]) Input.unlatch();
      onGameEvent(events[i], world);
    }
    Input.checkLatch(world.item.lifted);
    if (world.state === 'play') { recordGhost(); recordRoute(); }
  }

  // 請求書を出したあとも、こぼれ物などは少し動かしておく
  function updateAfterEnd(dt) {
    acc += dt;
    var n = 0;
    while (acc >= DT && n < P.MAX_SUBSTEPS) { events.length = 0; Ph.step(world, [NO_IN, NO_IN], events); acc -= DT; n++; }
    if (n >= P.MAX_SUBSTEPS) acc = 0;
  }
  var NO_IN = { x: 0, y: 0, lift: false };

  function readInputs() {
    if (autoOn && auto && world.state === 'play') {
      FM.Autopilot.think(auto, world, DT, inputs);
      if (mode === 'solo') FM.Cpu.think(cpu, world, 1, inputs[0], DT, inputs[1]);
      return;
    }
    Input.read(0, inputs[0]);
    if (mode === 'solo') {
      FM.Cpu.think(cpu, world, 1, inputs[0], DT, inputs[1]);
      if (cpu.say && cpu.sayId !== cpuSay) { cpuSay = cpu.sayId; murata(cpu.say); }
    } else Input.read(1, inputs[1]);
    if (!hintDismissed && world.state === 'play' && hintTime <= P.HINT_TIME - P.HINT_MIN &&
        (inputs[0].x || inputs[0].y || inputs[1].x || inputs[1].y)) hintDismissed = true;
  }

  function tickSounds() {
    if (world.state !== 'play') return;
    var sec = Math.ceil(world.timeLeft);
    if (world.timeLeft <= 10 && sec !== lastTickSec) { lastTickSec = sec; Audio.play('tick'); }
    if (!hurry && world.timeLeft < world.timeLimit * BGM_HURRY_RATIO) { hurry = true; Audio.bgmSpeed(BGM_HURRY_SPEED); }
    if (world.item.dragging) Audio.play('scrape');
    for (var d = 0; d < world.debris.length; d++) if (world.debris[d].kind === 'fish') { Audio.play('flop'); break; }
    if (world.hoist) return;
    for (var i = 0; i < 2; i++) {
      var p = world.players[i];
      if (p.holding && p.stretch > P.GRIP_BREAK_DIST * P.ARM_STRAIN_RATIO) Audio.play('strain');
    }
  }

  // えっさほいさ：2人が同じ向きにそろって歩いていると、交互に声が出る
  function updateEssa(dt) {
    if (essaView.t > 0) essaView.t -= dt;
    if (world.state !== 'play' || world.hoist) return;
    var a = world.players[0], b = world.players[1];
    var sa = Math.hypot(a.vx, a.vy), sb = Math.hypot(b.vx, b.vy);
    var need = P.PLAYER_SPEED * world.item.def.carrySpeed * P.ESSA_MIN_SPEED;
    var sync = a.holding && b.holding && sa >= need && sb >= need && (a.vx * b.vx + a.vy * b.vy) / (sa * sb) >= P.ESSA_ALIGN;
    if (!sync) { essaTimer = ESSA_EVERY; return; }
    essaTimer -= dt;
    if (essaTimer > 0) return;
    essaTimer = ESSA_EVERY; essaWho = 1 - essaWho;
    essaView.i = essaWho; essaView.t = 0.4;
    Audio.play('essa' + essaWho);
  }

  // ベストの幽霊（荷物1個の現場だけ）：0.1 秒ごとの姿勢
  function recordGhost() {
    if (world.kinds.length > 1 || world.time < ghostNext || ghostRec.length >= P.GHOST_MAX * 3) return;
    ghostNext += P.GHOST_SAMPLE;
    ghostRec.push(Math.round(world.item.x), Math.round(world.item.y), Math.round(world.item.a * 100) / 100);
  }
  function updateGhostView() {
    view.ghost = null;
    if (!ghostBest || state !== 'play' || !world || world.state !== 'play') return;
    var f = world.time / P.GHOST_SAMPLE, i = Math.floor(f) * 3, t = f - Math.floor(f);
    if (i + 5 >= ghostBest.length) return;
    ghostPose.x = ghostBest[i] + (ghostBest[i + 3] - ghostBest[i]) * t;
    ghostPose.y = ghostBest[i + 1] + (ghostBest[i + 4] - ghostBest[i + 1]) * t;
    ghostPose.a = ghostBest[i + 2];
    view.ghost = ghostPose;
  }

  function updateView(dt) {
    view.time += dt;
    if (view.clientSay.t > 0) view.clientSay.t -= dt;
    if (view.murataSay.t > 0) view.murataSay.t -= dt;
    if (view.clientShock > 0) view.clientShock -= dt;
    if (view.flash.t > 0) view.flash.t -= dt;
    if (view.snap[0].t > 0) view.snap[0].t -= dt;
    if (view.snap[1].t > 0) view.snap[1].t -= dt;
    if (view.peek.t > 0) view.peek.t -= dt;
    if (view.squash > 0) view.squash = Math.max(0, view.squash - dt * 5);
    var w = view.world;
    if (w) {
      for (var i = 0; i < 2; i++) {
        var p = w.players[i], sp = Math.hypot(p.vx, p.vy);
        if (sp > 20) {
          var target = Math.atan2(p.vy, p.vx), d = Ph.wrapAngle(target - view.facing[i]);
          view.facing[i] += d * Math.min(1, dt * 12);
        }
      }
    }
    updateGhostView();
    // ヒント：HINT_TIME 秒で消える。操作し始めても HINT_MIN 秒は出しておく
    if (view.hint) {
      if (w && w.state === 'play') hintTime -= dt;
      var ended = w && (w.state === 'clear' || w.state === 'fail');
      var fading = hintDismissed || hintTime <= 0 || ended;
      view.hintAlpha = fading ? Math.max(0, view.hintAlpha - dt * 3) : 1;
      if (fading && view.hintAlpha <= 0) view.hint = null;
    }
    if (Input.touchUsed && state === 'play') view.touch = true;     // タッチもできる PC
    view.debugKeys = DEBUG ? Input.pressedKeyList() : null;
  }

  // ---------------------------------------------------------------
  // 物理イベント → 音・演出・床の跡（artist が手を入れる場所）
  // ---------------------------------------------------------------
  // w … そのイベントが起きたワールド（証拠映像の再生中は再生用のワールド）
  // 床や壁に残る跡（プレイ中・証拠映像の再生中・その早送り中で共通）
  function markFor(e, w) {
    switch (e.type) {
      case 'hit': Render.addMark({ type: 'scratch', x: e.x, y: e.y, big: e.big }); break;
      case 'drop': Render.addMark({ type: 'dent', x: e.x, y: e.y, a: w.item.a }); break;
      case 'splash': Render.addMark({ type: 'puddle', x: e.x + e.ux * 10, y: e.y + e.uy * 10, r: Math.random() * 8, a: Math.random() * 3 }); break;
      case 'break': Render.addMark({ type: 'shards', x: e.x, y: e.y, color: e.prop === 'vase' ? '#5d8fd6' : '#c8673a', soil: e.prop === 'pot', vase: e.prop === 'vase' }); break;
      case 'mirrorBreak': Render.addMark({ type: 'shards', x: e.x, y: e.y, color: '#dff4ff' }); break;
      case 'frameFall': Render.addMark({ type: 'frameFallen', x: e.x + frameFloorOffset(e.face).x, y: e.y + frameFloorOffset(e.face).y }); break;
      case 'dragMark': Render.addMark({ type: 'drag', x0: e.x0, y0: e.y0, a0: e.a0, x1: e.x1, y1: e.y1, a1: e.a1, feet: Ph.shapeOf(e.kind || w.item.kind).feet }); break;
    }
  }
  // 大事件：一瞬スロー、依頼人が身を乗り出して白目
  function bigTrouble(shock) { slowmo = SLOWMO_TIME; view.clientShock = shock; }
  // 吊り上げ：騒ぎの近くの住人が窓から顔を出す
  var PEEK_LINES = ['あらー', 'なにごと！？', 'こらー！', 'うちの窓！'];
  function peek(e, text) { view.peek.x = e.x; view.peek.y = e.y; view.peek.t = PEEK_TIME; view.peek.text = text || pick(PEEK_LINES); }

  function onGameEvent(e, w) {
    markFor(e, w);
    switch (e.type) {
      case 'start':
        Audio.play('start'); murata(MURATA.start);
        break;
      case 'hit':
        if (e.piano) { Audio.play(e.big ? 'pianoBig' : 'pianoSmall'); Fx.burst('note', e.x, e.y, e.big ? 8 : 3, ['#ffe14d', '#ff8fb0', '#8fd6f2'], 130); }
        else Audio.play(e.big ? 'hitBig' : 'hitSmall', Math.min(1, e.speed / P.HIT_SPEED_BIG));
        Fx.burst('spark', e.x, e.y, e.big ? 12 : 6, '#fff6c8', e.big ? 190 : 120);
        view.flash.x = e.x; view.flash.y = e.y; view.flash.t = 0.25;
        if (w.hoist) peek(e);
        if (e.big) {
          Fx.shake(P.SHAKE_HIT_BIG, 0.25); hitstop = P.HITSTOP_BIG;
          Fx.burst('plaster', e.x, e.y, 10, ['#efe6d6', '#cbbfa8'], 140);
          Fx.ring(e.x, e.y, 46, '#fff6c8', 0.3);
          Fx.text('ゴンッ！', e.x, e.y - 34, 'big');
          sayLine(w, 'big');
        } else if (Math.random() < 0.5) sayLine(w, 'hit');
        if (Math.random() < 0.6) murata(MURATA.hit);
        break;
      case 'bump':
        Audio.play('bump');
        break;
      case 'money':
        Fx.text('−' + FM.Billing.yen(e.amount), e.x, e.y - 10, e.amount >= BIG_MONEY ? 'moneyBig' : 'money');
        Audio.play('money');
        break;
      case 'drop':
        var heavy = w.item.def.mass >= P.HEAVY_DROP_MASS;
        if (w.item.def.piano) { Audio.play('pianoDrop'); Fx.burst('note', e.x, e.y, 10, ['#ffe14d', '#ff8fb0', '#8fd6f2'], 160); }
        Audio.play(heavy ? 'dropHeavy' : 'drop');
        Fx.shake(w.item.def.dropShake || P.SHAKE_DROP, heavy ? 0.45 : 0.3); view.squash = 1; hitstop = HITSTOP_DROP;
        Fx.burst('dust', e.x, e.y, heavy ? 26 : 16, '#c9b896', heavy ? 150 : 110);
        Fx.ring(e.x, e.y, w.item.shape.reach + (heavy ? 46 : 24), 'rgba(150,125,90,0.9)', heavy ? 0.6 : 0.4);
        Fx.text(heavy ? 'ズシーン！！' : 'ドスン！', e.x, e.y - 36, 'big');
        if (w.hoist) peek(e, '揺れた！？');
        sayLine(w, 'drop'); murata(MURATA.drop);
        break;
      case 'gripBreak':
        Audio.play('pop');
        var snap = view.snap[e.who];
        Ph.handleWorld(w.item, e.who, snap); snap.t = SNAP_TIME;       // ゴムのように伸びた腕が戻る
        hitstop = HITSTOP_GRIP;
        Fx.text('すっぽーん！', e.x, e.y - 34, 'big');
        Fx.text('どてっ', e.x, e.y + 26, 'info');
        Fx.burst('dust', e.x, e.y, 10, '#c9b896', 80);
        Fx.burst('star', snap.x, snap.y, 5, '#ffe14d', 120);
        break;
      case 'regrab':
        Audio.play('regrab');
        break;
      case 'lift':
        Audio.play('lift');
        if (e.perfect) { Audio.play('perfect'); Fx.text('ピッタリ！', e.x, e.y - 40, 'gold'); Fx.burst('star', e.x, e.y, 10, '#ffe14d', 140); Fx.ring(e.x, e.y, w.item.shape.reach + 16, '#ffe14d', 0.35); }
        else Fx.text('せーの！', e.x, e.y - 40, 'info');
        if (Math.random() < 0.4) murata(MURATA.lift);
        break;
      case 'lower':
        Audio.play('lower');
        break;
      case 'gaugeEmpty':
        Fx.text('もう無理〜！', e.x, e.y - 40, 'info');
        break;
      case 'tilt':
        Audio.play('tilt');
        Fx.text('かたむいた！', e.x, e.y - 40, 'info');
        break;
      case 'spill':
        Audio.play('spill');
        break;
      case 'splash':
        Audio.play('splash');
        Fx.burst('drop', e.x, e.y, 16, ['#6fb7ea', '#c9ecff'], 130, e.ux, e.uy);
        break;
      case 'fish':
        Audio.play('fish'); sayLine(w, 'fish');
        Fx.text('ぴちぴち！', e.x, e.y - 34, 'info'); Fx.burst('drop', e.x, e.y, 8, '#6fb7ea', 120);
        break;
      case 'break':
        Audio.play('crash');
        Fx.burst('shard', e.x, e.y, 18, e.prop === 'vase' ? ['#5d8fd6', '#e9f0ff'] : ['#c8673a', '#5a3a1c'], 170);
        Fx.ring(e.x, e.y, 50, '#fff', 0.35); Fx.shake(3, 0.2);
        Fx.text('ガシャーン！', e.x, e.y - 34, 'big');
        sayLine(w, e.prop, 2.4);
        bigTrouble(e.prop === 'vase' ? 1.4 : 1.0);
        break;
      case 'frameTilt':
        Audio.play('frameTilt');
        Fx.text('カタッ', e.x, e.y, 'info');
        break;
      case 'frameFall':
        Audio.play('crash');
        Fx.burst('shard', e.x, e.y, 12, '#cfe3f0', 130); Fx.text('パリン！', e.x, e.y - 30, 'big');
        sayLine(w, 'frame', 2.4); bigTrouble(1.0);
        break;
      case 'catWake':
        Audio.play('cat');
        Fx.text('フギャッ', e.x, e.y - 20, 'info');
        Fx.burst('dust', e.x, e.y, 8, '#555', 140);
        sayLine(w, 'cat');
        break;
      case 'stairBump':
        Audio.play('stair');
        Fx.text('ゴトン', e.x, e.y - 30, 'info');
        break;
      case 'dragMark':
        if (Math.random() < 0.25) Fx.burst('dust', e.x1, e.y1, 1, '#c9b896', 30);
        break;
      case 'clear':
        if (state === 'play') Audio.bgm(null);      // 設置のあとは曲を止めて、ジングルと時計の音だけ
        Audio.play('goal'); Audio.play('clap');
        view.squash = 0.6;
        Fx.text('ピタッ！', e.x, e.y - 30, 'big');
        Fx.ring(e.x, e.y, w.item.shape.reach + 40, '#ffe14d', 0.5);
        Fx.burst('confetti', e.x, e.y - 20, 70, ['#f08a24', '#5ec3e8', '#ffe14d', '#7be07b', '#f6a2c8'], 230);
        sayLine(w, 'clear', 3);
        break;
      // --- 完成版で足したイベント ---
      case 'doorOpen': Audio.play('doorOpen'); break;
      case 'doorShut': Audio.play('doorShut'); break;
      case 'doorBang': Audio.play('doorBang'); Fx.text('バタン！', e.x, e.y - 20, 'info'); break;
      case 'shoji':
        Audio.play('shoji'); Fx.text('バリッ', e.x, e.y - 20, 'info');
        Fx.burst('shard', e.x, e.y, 14, '#fbf6e6', 140); sayLine(w, 'shoji', 2);
        break;
      case 'walkerScare':
        Audio.play('scare'); sayLine(w, 'walker', 2);
        break;
      case 'mirrorCrack':
        Audio.play('crack'); Fx.text('ピシッ', e.x, e.y - 20, 'info');
        Fx.burst('star', e.x, e.y, 6, '#ffffff', 110);
        break;
      case 'mirrorBreak':
        Audio.play('mirrorBreak'); Fx.text('パリーン！', e.x, e.y - 30, 'big');
        Fx.burst('shard', e.x, e.y, 30, ['#dff4ff', '#ffffff', '#a9d6ea'], 210); Fx.burst('star', e.x, e.y, 8, '#ffffff', 160);
        Fx.shake(5, 0.3); Fx.ring(e.x, e.y, 80, '#ffffff', 0.45);
        sayLine(w, 'mirror', 2.4); bigTrouble(1.4);
        break;
      case 'topRattle': Audio.play('rattle'); if (Math.random() < 0.3) Fx.text('カタカタ', e.x, e.y - 50, 'info'); break;
      case 'topFall':
        Audio.play('topFall'); Fx.text('ガタン！', e.x, e.y - 30, 'big'); sayLine(w, 'kotatsu', 2);
        Fx.burst('dust', e.x + e.ux * 50, e.y + e.uy * 50, 10, '#c9b896', 90); Fx.shake(4, 0.25); view.clientShock = 0.8;
        break;
      case 'vibeWarn': Audio.play('vibeWarn'); Fx.text('ウィーン…', e.x, e.y - 50, 'info'); break;
      case 'vibeStrong': Audio.play('vibeStrong'); Fx.text('ガガガガ！', e.x, e.y - 50, 'big'); Fx.shake(2, 1.1); break;
      case 'placed':
        Audio.play('placed'); Audio.play('clap'); Fx.text('ピタッ！', e.x, e.y - 30, 'big');
        Fx.ring(e.x, e.y, 90, '#ffe14d', 0.45); Fx.burst('confetti', e.x, e.y, 24, ['#ffe14d', '#7be07b', '#f6a2c8'], 180);
        break;
      case 'nextItem':
        Audio.play('nextItem'); Fx.shake(3, 0.2);
        Fx.text('次は ' + FM.ITEMS[e.kind].name + '！', e.x, e.y - 50, 'gold');
        Fx.burst('dust', e.x, e.y, 12, '#d8cbb5', 80);
        break;
      case 'windowBreak':
        Audio.play('crash'); Fx.burst('shard', e.x, e.y, 22, ['#bfe6f7', '#ffffff'], 180); sayLine(w, 'window', 2.4); bigTrouble(1.4);
        Fx.text('ガシャン！', e.x, e.y - 30, 'big'); Fx.shake(3, 0.2); peek(e, 'うちの窓ー！');
        break;
      case 'poleHit':          // 洗濯物が下に落ちる
        Audio.play('pole'); Fx.text('ばさっ', e.x, e.y + 24, 'info'); peek(e, '洗濯物がー！');
        Fx.burst('cloth', e.rect.x + e.rect.w / 2, e.rect.y + 14, 3, ['#ffffff', '#f2a0b8', '#9fc8f2'], 60);
        break;
      case 'pullIn': Audio.play('placed'); break;
      case 'pullMiss': Audio.play('pullMiss'); Fx.text('まだ！', e.x, e.y - 40, 'info'); break;
      case 'elevWrong':
        Audio.play('pullMiss'); Fx.text(e.text || 'この荷物は1階だよ', e.x, e.y - 20, 'gold');
        break;
      case 'letGo':            // 自分から手を離した
        Audio.play('lower'); Fx.text('そっと置いた', e.x, e.y - 34, 'info');
        break;
      case 'elevClose':
        Audio.play('elevDoor');
        Fx.text('ドアが閉まります', e.x, e.y - 10, 'info');
        break;
      case 'elevJam':
        Audio.play('hitSmall');
        Fx.text('ガコン！', e.x, e.y - 10, 'info');
        say('はさまってる！');
        break;
      case 'elevArrive':
        Audio.play('chime');
        Fx.text('チーン　5階です', e.x, e.y - 60, 'gold');
        break;
      case 'fail':
        if (state === 'play') Audio.bgm(null);
        Audio.play('fail'); view.clientShock = 1;
        sayLine(w, 'fail', 3);
        break;
    }
  }

  // 額縁が落ちる床の位置（壁の向きの外側）
  var FRAME_OFFSET = { right: { x: 18, y: 0 }, left: { x: -18, y: 0 }, down: { x: 0, y: 18 }, up: { x: 0, y: -18 } };
  function frameFloorOffset(face) { return FRAME_OFFSET[face] || FRAME_OFFSET.right; }

  // ---------------------------------------------------------------
  // レベル開始・終了
  // ---------------------------------------------------------------
  // 章のはじめての現場なら、先に紙芝居
  function openLevel(idx) {
    var ch = FM.LEVELS[idx].chapter;
    chapter = ch;
    if (!Storage.data.seenStory[ch]) { showStory(ch, function () { openRule(idx); }); return; }
    openRule(idx);
  }

  // 新しいルールのある現場は、はじめての1回だけ先に説明の札を出す
  var RULE_LOCK = 500;            // 連打で読む前に閉じないように（ミリ秒）
  var afterRule = null, ruleAt = 0;
  function openRule(idx) {
    var lv = FM.LEVELS[idx];
    if (Storage.data.seenRules[lv.id] || !FM.Rules.info(lv, mode, IS_TOUCH)) { startLevel(idx); return; }
    ensureDemo();
    showRule(lv, false, function () { Storage.markRule(lv.id); startLevel(idx); });
  }
  function showRule(lv, fromPause, then) {
    state = 'rule'; afterRule = then; ruleAt = performance.now();
    screenEl.innerHTML = Screens.rule(FM.Rules.info(lv, mode, IS_TOUCH), fromPause);
    FM.Rules.start(screenEl.querySelector('.rule-art'));
    focusFirstButton();
  }
  function endRule() {
    if (state !== 'rule' || performance.now() - ruleAt < RULE_LOCK) return;
    var f = afterRule;
    afterRule = null;
    f();
  }
  function showPauseMenu() {
    state = 'pause';
    screenEl.innerHTML = Screens.pause('音：' + SOUND_NAME[Storage.sound], !!FM.Rules.info(world.level, mode, IS_TOUCH));
    focusFirstButton();
  }

  function startLevel(idx) {
    leaveResult();
    levelIndex = idx;
    var lv = FM.LEVELS[idx];
    chapter = lv.chapter;
    var seed = (Date.now() & 0xffff) + 1;
    world = Ph.createWorld(lv, { mode: mode, seed: seed });
    recorder = Replay.createRecorder(lv, mode, seed);
    ghostRec = []; ghostNext = 0; ghostBest = lv.items.length === 1 ? Storage.ghost(mode, lv.id) : null;
    events.length = 0; acc = 0; hitstop = 0; slowmo = 0; endTimer = -1; lastTickSec = -1; restartHold = 0; hurry = false;
    essaView.t = 0; route = null;
    cpu = FM.Cpu.create(lv); cpuSay = cpu.sayId;
    auto = null; autoOn = false;
    Fx.clear();
    Render.setLevel(lv);
    Input.setMode(mode, !!lv.lift || (!!lv.hoist && !lv.hoist.down), !!lv.hoist, !!(lv.doors && lv.doors.length));
    setView(world);
    view.mode = mode; view.names = playerNames();
    view.touch = IS_TOUCH; view.showDivider = IS_TOUCH && mode !== 'solo'; view.showIntro = true;
    say(FM.Story.clientOf(lv).hello, P.INTRO_TIME + 0.4);
    view.hint = lv.hint || null; view.hintAlpha = 1; hintTime = P.HINT_TIME; hintDismissed = false;
    state = 'play';
    screenEl.innerHTML = '';
    hudButtons.classList.remove('hidden');
    blurActive();
    Input.clearAll();
    Audio.bgm(lv.chapter, { dark: !!lv.dark, speed: lv.id === '5-5' ? BIG_JOB_BGM : 1 });
  }
  // 描くワールドを切りかえる
  function setView(w) {
    view.world = w;
    view.dark = !!w.level.dark;
    view.facing = [w.players[0].face, w.players[1].face];
    view.clientShock = 0; view.squash = 0; view.flash.t = 0; view.murataSay.t = 0; view.evidence = null;
    view.snap[0].t = view.snap[1].t = view.peek.t = 0;
  }

  function finishLevel() {
    var lv = world.level, inv = FM.Billing.computeInvoice(world);
    var rec = Storage.record(mode, lv.id);
    var cmp = FM.Billing.compareBest(inv, rec);      // 記録を書きかえる前に比べる
    var special = false;
    // デバッグの自動運転や時間停止の結果は記録しない
    if (!(DEBUG && (autoOn || world.timerStopped))) {
      Storage.putResult(mode, lv.id, inv, lv.items.length === 1 ? ghostRec : null);
      if (inv.cleared && lv.id === '5-EX') special = Storage.setSpecial();
    }
    resultInfo = { inv: inv, cmp: cmp, special: special, node: null };
    hudButtons.classList.add('hidden');
    Audio.bgm(null);
    var hl = Replay.highlight(world.bill);
    if (hl && hl.amount >= HIGHLIGHT_MIN) startClip(hl, true);
    else showResult();
  }

  // 次に遊べる現場の番号（なければ -1）
  function nextLevelIndex() {
    for (var i = levelIndex + 1; i < FM.LEVELS.length; i++) if (DEBUG || Progress.isUnlocked(FM.LEVELS[i])) return i;
    return -1;
  }

  function showResult() {
    state = 'result';
    view.evidence = null;
    guardResult();
    if (resultInfo.node) {       // 証拠映像から戻ってきた：同じ請求書をそのまま出す
      screenEl.innerHTML = '';
      resultInfo.node.classList.add('instant');
      screenEl.appendChild(resultInfo.node);
      return;
    }
    var inv = resultInfo.inv;
    var o = {
      inv: inv, level: world.level, world: world, mode: mode, names: view.names, cmp: resultInfo.cmp, special: resultInfo.special,
      hasNext: inv.cleared && nextLevelIndex() >= 0,
      sound: function (sec, name) { later(sec, function () { Audio.play(name); if (name === 'redStamp') Fx.shake(6, 0.3); if (name === 'redStamp' || name === 'stampBig') joltPaper(name === 'redStamp'); }); }
    };
    screenEl.innerHTML = inv.cleared ? Screens.result(o) : Screens.resultFail(o);
    FM.RenderScene.paintArt(screenEl);
    resultInfo.node = screenEl.firstElementChild;
    focusFirstButton();
  }
  // 請求書の誤操作よけ：出てすぐの操作と、前から押しっぱなしのキーは受け付けない
  function guardResult() {
    guardUntil = performance.now() + RESULT_GUARD * 1000;
    guardKeys = {};
    Input.pressedKeyList().forEach(function (k) { guardKeys[k] = true; });
  }
  function resultLocked(code) { return state === 'result' && (performance.now() < guardUntil || !!guardKeys[code]); }
  // 大きな判子で請求書の紙が揺れる（赤字の判子は大きくゆがむ）
  function joltPaper(hard) {
    var p = screenEl.querySelector('.invoice');
    if (!p) return;
    p.classList.remove('jolt', 'jolt-hard');
    void p.offsetWidth;                 // 同じアニメーションをもう一度始めるため
    p.classList.add(hard ? 'jolt-hard' : 'jolt');
  }
  // 請求書を離れる
  function leaveResult() {
    clearResultTimers();
    resultInfo = null; clip = null; view.evidence = null;
  }
  // 請求書から次へ進む。最後の大仕事を終えたら、はじめの1回だけエンディング
  function leaveWithEnding(fn) {
    var cleared = resultInfo && resultInfo.inv.cleared, id = world && world.level.id;
    leaveResult();
    if (cleared && id === '5-5' && !Storage.data.seenStory.end) { showStory('end', fn); return; }
    fn();
  }
  function clearResultTimers() {
    resultTimers.forEach(function (t) { clearTimeout(t); });
    resultTimers.length = 0;
  }
  function later(sec, fn) { resultTimers.push(setTimeout(fn, sec * 1000)); }

  // ---------------------------------------------------------------
  // 証拠映像（8.1）：記録した入力で頭から計算し直し、事故の少し前から見せる
  // ---------------------------------------------------------------
  function startClip(accident, isHighlight) {
    clearResultTimers();
    var r = isHighlight ? Replay.clipRange(accident.step, HIGHLIGHT_PRE, HIGHLIGHT_POST) : Replay.clipRange(accident.step);
    state = 'clip';
    var oldMarks = Render.swapMarks([]);
    var pb = Replay.createPlayback(recorder);
    Replay.fastForward(pb, r.from, function (e) { clipMark(e, pb.world); });
    Fx.clear();
    setView(pb.world);
    view.names = playerNames();
    view.showIntro = false; view.hint = null;
    var who = accident.who === 0 || accident.who === 1 ? view.names[accident.who] : 'ふたりとも';
    view.evidence = { x: accident.x, y: accident.y, label: '犯人：' + who, who: accident.who, show: false, t: 0, showT: 0 };
    clip = { pb: pb, range: r, highlight: isHighlight, speed: isHighlight ? 1 : P.REPLAY_SPEED, acc: 0, freeze: -1, marks: oldMarks };
    screenEl.innerHTML = Screens.clip(isHighlight);
    blurActive();
  }
  // 早送り中に付いた床の跡だけ描く（音や粒は出さない）
  function clipMark(e, w) { markFor(e, w); }
  function updateClip(dt) {
    var c = clip;
    if (!c) return;
    view.evidence.t += dt;
    if (c.freeze > 0) {
      c.freeze -= dt;
      if (c.freeze <= 0) { c.freeze = 0; view.evidence.show = false; }
      return;
    }
    c.acc += dt * c.speed;
    var w = c.pb.world, n = 0;
    while (c.acc >= DT && n++ < P.MAX_SUBSTEPS) {
      c.acc -= DT;
      Replay.stepPlayback(c.pb, function (e) { onGameEvent(e, w); });
      if (w.stepNo === c.range.at && c.freeze < 0) {   // 事故の瞬間：止めて赤丸
        c.freeze = c.highlight ? HIGHLIGHT_FREEZE : CLIP_FREEZE;
        c.acc = 0;
        view.evidence.show = true; view.evidence.showT = view.evidence.t;
        Audio.play('shutter'); Audio.play('culprit');
        return;
      }
      if (w.stepNo >= c.range.to || w.stepNo >= recorder.steps) { endClip(); return; }
    }
  }
  function endClip() {
    if (!clip) return;
    Render.swapMarks(clip.marks);
    clip = null;
    hitstop = 0; slowmo = 0;
    Fx.clear();
    setView(world);
    showResult();
  }

  // ---------------------------------------------------------------
  // タイトル裏の見本（1-1 を自動運転で運び続ける）
  // ---------------------------------------------------------------
  function startDemo() {
    var lv = FM.LEVELS[0];
    demo = { world: Ph.createWorld(lv, { mode: 'duo', seed: 1 }), auto: FM.Autopilot.create(lv), acc: 0, ev: [], outs: [{ x: 0, y: 0, lift: false }, { x: 0, y: 0, lift: false }], wait: 0 };
    demo.world.intro = 0.3;
    Render.setLevel(lv);
    setView(demo.world);
    view.names = Render.PLAYER_NAMES.slice(); view.mode = 'duo'; view.hint = null; view.touch = false; view.showIntro = false;
    view.clientSay.t = 0;
    Audio.bgm(chapter);
  }
  function ensureDemo() {
    hudButtons.classList.add('hidden');
    if (!demo || view.world !== demo.world) startDemo();
  }
  function updateDemo(dt) {
    if (!demo) return;
    demo.acc += dt;
    while (demo.acc >= DT) {
      demo.acc -= DT;
      demo.ev.length = 0;
      if (demo.world.state === 'play') FM.Autopilot.think(demo.auto, demo.world, DT, demo.outs);
      Ph.step(demo.world, demo.outs, demo.ev);
    }
    if (demo.world.state !== 'play' && demo.world.state !== 'intro') {
      demo.wait += dt;
      if (demo.wait > 1.5) startDemo();
    }
  }

  // ---------------------------------------------------------------
  // メニュー画面
  // ---------------------------------------------------------------
  function showMenu(html, sel) {
    ensureDemo();
    screenEl.innerHTML = html;
    FM.RenderScene.paintArt(screenEl);       // 紙芝居などの小さな絵
    focusFirstButton(sel);
  }
  function showTitle() { state = 'title'; showMenu(Screens.title({ touch: IS_TOUCH, debug: DEBUG, sound: SOUND_NAME[Storage.sound] })); }
  function showSelect() { state = 'select'; showMenu(Screens.select({ mode: mode, chapter: chapter, touch: IS_TOUCH, debug: DEBUG, sound: SOUND_NAME[Storage.sound] }), '.card:not(.locked)'); }
  function showStory(ch, then) {
    state = 'story'; storyCh = ch; afterStory = then;
    showMenu(Screens.story(ch));
  }
  function endStory() {
    var f = afterStory;
    Storage.markStory(storyCh);
    afterStory = null;
    if (f) f(); else showTitle();
  }

  function pause() {
    if (state !== 'play') return;
    Input.clearAll();
    showPauseMenu();
  }
  function resume() {
    if (state !== 'pause') return;
    state = 'play';
    screenEl.innerHTML = '';
    blurActive();
    lastTs = 0;
    Input.clearAll();
  }
  function showConfirmRestart() {
    screenEl.innerHTML = Screens.confirmRestart();
    focusFirstButton();
  }

  // ---------------------------------------------------------------
  // 操作（ボタン・キー）
  // ---------------------------------------------------------------
  function onScreenClick(e) {
    var b = e.target.closest('[data-action]');
    if (!b) return;
    if (resultLocked('')) return;
    Audio.unlock();
    Audio.play('click');
    doAction(b.getAttribute('data-action'), b);
  }
  function num(el, name) { return +el.getAttribute('data-' + name); }

  function doAction(action, el) {
    switch (action) {
      case 'mode': mode = el.getAttribute('data-mode'); showSelect(); break;
      case 'mode-tab': mode = el.getAttribute('data-mode'); showSelect(); break;
      case 'chapter': chapter = num(el, 'ch'); Audio.bgm(chapter); showSelect(); break;
      case 'level': openLevel(num(el, 'index')); break;
      case 'title': showTitle(); break;
      case 'select': goSelect(); break;
      case 'resume': resume(); break;
      case 'confirm-restart': showConfirmRestart(); break;
      case 'restart': startLevel(levelIndex); break;
      case 'next': goNext(); break;
      case 'mute': cycleSound(); if (state === 'pause') { state = 'play'; pause(); } else if (state === 'title') showTitle(); else if (state === 'select') showSelect(); break;
      case 'evidence': showEvidence(num(el, 'step'), el.getAttribute('data-key')); break;
      case 'clip-skip': endClip(); break;
      case 'story-next': endStory(); break;
      case 'rule-next': endRule(); break;
      case 'rule': showRule(world.level, true, showPauseMenu); break;
      case 'titles': showMenu(Screens.titles()); break;
      case 'colors': showMenu(Screens.colors()); break;
      case 'color': setColor(num(el, 'who'), num(el, 'c')); break;
      case 'pairs': showMenu(Screens.pairs()); break;
      case 'pair-pick': Storage.selectPair(num(el, 'i')); showMenu(Screens.pairs()); break;
      case 'pair-del': Storage.removePair(num(el, 'i')); showMenu(Screens.pairs()); break;
      case 'pair-add': addPair(); break;
      case 'pair-rank': showMenu(Screens.pairRank(chapter)); break;
    }
  }
  function goSelect() { leaveWithEnding(showSelect); }
  function goNext() {
    var n = nextLevelIndex();
    leaveWithEnding(function () { if (n >= 0) openLevel(n); else showSelect(); });
  }
  // 同じ瞬間に別の事故も起きるので、項目名も合わせて探す
  function showEvidence(step, key) {
    if (state !== 'result' || !resultInfo) return;
    var log = world.bill.log;
    for (var i = 0; i < log.length; i++) if (log[i].step === step && log[i].key === key) { startClip(log[i], false); return; }
  }
  function setColor(who, c) {
    var cur = Storage.data.colors;
    Storage.setColors(who === 0 ? c : cur[0], who === 1 ? c : cur[1]);
    applyColors();
    showMenu(Screens.colors());
  }
  function addPair() {
    var i = Storage.addPair(document.getElementById('pairA').value, document.getElementById('pairB').value);
    showMenu(Screens.pairs(i < 0 ? '名前を2つ入れてね' : ''));
  }

  var RESULT_KEYS = { Space: 1, Enter: 1, NumpadEnter: 1, KeyR: 1, KeyN: 1, Escape: 1 };
  function onKeyUp(e) {
    if (resultLocked(e.code)) e.preventDefault();      // 選ばれているボタンが、離した瞬間に押されないように
    delete guardKeys[e.code];
  }
  function onKey(e) {
    if (Input.isTyping(e)) { if (e.code === 'Enter' && !e.isComposing) addPair(); return; }
    if (state === 'result' && RESULT_KEYS[e.code] && (e.repeat || resultLocked(e.code))) { e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.code === 'KeyM') { cycleSound(); return; }
    var go = e.code === 'Space' || e.code === 'Enter';
    if (state === 'play') {
      if (e.code === 'Escape' || e.code === 'KeyP') pause();
      else if (DEBUG) debugKey(e.code);
    } else if (state === 'pause') {
      if (e.code === 'Escape' || e.code === 'KeyP') resume();
    } else if (state === 'clip') {
      if (go || e.code === 'Escape') { e.preventDefault(); endClip(); }
    } else if (state === 'story') {
      if (go || e.code === 'Escape') { e.preventDefault(); endStory(); }
    } else if (state === 'rule') {
      if (go || e.code === 'Escape') { e.preventDefault(); endRule(); }
    } else if (state === 'result') {
      var b = document.activeElement, onBtn = b && b.tagName === 'BUTTON' && b.getAttribute('data-action') !== 'restart';
      if (go && onBtn) return;        // ほかのボタンを選んでいるときは、そのボタンに任せる
      if (go || e.code === 'KeyR') { e.preventDefault(); startLevel(levelIndex); }
      else if (e.code === 'KeyN' && resultInfo && resultInfo.inv.cleared && nextLevelIndex() >= 0) goNext();
      else if (e.code === 'Escape') goSelect();
    } else if (state === 'select') {
      if (e.code === 'Escape') showTitle();
      var n = parseInt(e.key, 10), lv = n >= 1 ? Progress.levelsOf(chapter)[n - 1] : null;
      if (lv && (DEBUG || Progress.isUnlocked(lv))) openLevel(FM.LEVELS.indexOf(lv));
    } else if (state === 'title') {
      if (e.code === 'Escape') showTitle();
    }
  }

  function debugKey(code) {
    if (code === 'Semicolon') view.debugColliders = !view.debugColliders;
    else if (code === 'KeyG') view.debugGap = !view.debugGap;
    else if (code === 'KeyL') view.dark = !view.dark;
    else if (code === 'BracketLeft') startLevel((levelIndex + FM.LEVELS.length - 1) % FM.LEVELS.length);
    else if (code === 'BracketRight') startLevel((levelIndex + 1) % FM.LEVELS.length);
    else if (code === 'KeyT') world.timerStopped = !world.timerStopped;
    else if (code === 'KeyO') { autoOn = !autoOn; if (autoOn) auto = FM.Autopilot.create(world.level, { control: mode === 'solo' ? [true, false] : [true, true] }); }
    else if (code === 'KeyK') toggleRoute();
  }

  // ---------------------------------------------------------------
  // 経路記録（デバッグ、K キー）：遊んだ荷物の動きを wp(...) の列にしてコンソールへ
  // ---------------------------------------------------------------
  function toggleRoute() {
    if (!route) { route = { pts: [], next: 0 }; console.log('経路記録 開始'); return; }
    var pts = simplifyRoute(route.pts);
    route = null;
    console.log('経路記録 ' + world.level.id + '\n' + pts.map(function (p) {
      return "wp(" + Math.round(p.x) + ', ' + Math.round(p.y) + ', ' + (p.a / Math.PI).toFixed(3) + (p.lift ? ', { lift: true }' : '') + ')';
    }).join(',\n'));
  }
  function recordRoute() {
    if (!route || world.time < route.next) return;
    route.next = world.time + ROUTE_EVERY;
    route.pts.push({ x: world.item.x, y: world.item.y, a: world.item.a, lift: world.item.lifted });
  }
  // まっすぐな所の点を間引く（持ち上げの切りかわりは残す）
  function simplifyRoute(pts) {
    if (pts.length < 3) return pts;
    var R = world.item.shape.halfLen, out = [pts[0]], from = 0;
    for (var i = 2; i < pts.length; i++) {
      if (!straight(pts, from, i, R) || pts[i - 1].lift !== pts[from].lift) { out.push(pts[i - 1]); from = i - 1; }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function straight(pts, i, j, R) {
    var p = pts[i], q = pts[j];
    for (var k = i + 1; k < j; k++) {
      var t = (k - i) / (j - i), m = pts[k];
      if (Math.hypot(m.x - p.x - (q.x - p.x) * t, m.y - p.y - (q.y - p.y) * t) + Math.abs(m.a - p.a - (q.a - p.a) * t) * R > ROUTE_TOL) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------
  // 音・フォーカス
  // ---------------------------------------------------------------
  var SOUND_NAME = ['全部オン', 'BGM オフ', '全部オフ'];
  function cycleSound() {
    Storage.setSound((Storage.sound + 1) % 3);
    Audio.setMode(Storage.sound);
    updateMuteButton();
  }
  function updateMuteButton() {
    var v = Storage.sound;
    muteBtn.textContent = v === 1 ? '効' : '♪';
    muteBtn.classList.toggle('muted', v === 2);
    muteBtn.setAttribute('aria-label', '音：' + SOUND_NAME[v]);
    muteBtn.title = '音：' + SOUND_NAME[v];
  }
  function blurActive() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
  function focusFirstButton(sel) {
    if (IS_TOUCH) return;
    var b = screenEl.querySelector(sel || '.btn, .card');
    if (b) b.focus({ preventScroll: true });
  }

  boot();

  // 確認用（?debug=1 のときだけ）：tests/tools/browser-check.js が使う
  if (DEBUG) {
    FM.Debug = {
      get state() { return state; }, get world() { return view.world; }, get clip() { return clip; },
      start: function (id, m) { mode = m || 'duo'; startLevel(FM.LEVELS.indexOf(FM.LEVELS.filter(function (l) { return l.id === id; })[0])); },
      auto: function (jitter) { autoOn = true; auto = FM.Autopilot.create(world.level, { control: mode === 'solo' ? [true, false] : [true, true], jitter: jitter || null }); },
      noRecord: function () { autoOn = false; },
      run: function (sec) { for (var t = 0; t < sec && state === 'play'; t += 1 / 60) updatePlay(1 / 60); return state; },
      runClip: function (sec) { for (var t = 0; t < sec && state === 'clip'; t += 1 / 60) updateClip(1 / 60); return state; },
      draw: function () { Render.draw(view); }, action: doAction
    };
  }
})();
