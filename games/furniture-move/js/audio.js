/*
 * 効果音と BGM（Web Audio で合成、音声ファイルなし）。design.md 6.4・7.6
 * - 最初のユーザー操作で FM.Audio.unlock() を呼ぶ（自動再生の制限対策）
 * - 鳴らすのは FM.Audio.play('名前', 強さ) だけ。音の中身を直すときはこのファイルの SOUNDS を見る（artist 向け）
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};

  var ctx = null, sfx = null, bgmBus = null, out = null, noiseBuf = null;
  var soundMode = 0;            // 0 全部オン / 1 BGM だけ切る / 2 全部オフ
  var MASTER_VOLUME = 0.5;
  var lastPlayed = {};          // 同じ音の連打を間引く
  var MIN_INTERVAL = { hitSmall: 0.07, hitBig: 0.1, spill: 0.05, money: 0.1, strain: 0.25, splash: 0.08, tick: 0.1, flop: 0.8, clock: 0.5, scrape: 0.16, rattle: 0.2, crash: 0.12 };
  // この音が鳴るあいだ、BGM を少し下げる（大事件を目立たせる）
  var DUCK = { hitBig: 0.35, drop: 0.5, crash: 0.8, mirrorBreak: 1.2, pianoBig: 0.8, pianoDrop: 1.5, vibeStrong: 1.0 };
  function vary(f) { return f * (0.93 + Math.random() * 0.14); }   // 連続で鳴っても単調にならないよう、高さを少し変える

  function unlock() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { ctx = null; return; }
      sfx = ctx.createGain(); bgmBus = ctx.createGain();
      // 音が重なっても割れないように、最後に軽く押さえる
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5; comp.release.value = 0.15;
      comp.connect(ctx.destination);
      sfx.connect(comp); bgmBus.connect(ctx.destination);
      out = sfx;
      applyVolume();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function setMode(m) { soundMode = m; applyVolume(); }
  function applyVolume() {
    if (!ctx) return;
    sfx.gain.setTargetAtTime(soundMode === 2 ? 0 : MASTER_VOLUME, ctx.currentTime, 0.02);
    bgmBus.gain.cancelScheduledValues(ctx.currentTime);
    bgmBus.gain.setTargetAtTime(bgmLevel(), ctx.currentTime, 0.05);
  }
  function bgmLevel() { return soundMode > 0 ? 0 : MASTER_VOLUME * FM.P.BGM_VOLUME * (song.dark ? 0.5 : 1); }
  function duck(sec) {
    if (soundMode > 0) return;
    var g = bgmBus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(bgmLevel() * 0.25, t, 0.02);
    g.setTargetAtTime(bgmLevel(), t + sec, 0.2);
  }

  // --- 部品 ---
  function tone(type, f0, f1, dur, vol, delay, at) {
    var t = (at || ctx.currentTime) + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(filterType, freq, dur, vol, delay, q, at) {
    var t = (at || ctx.currentTime) + (delay || 0);
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = filterType; f.frequency.value = freq; f.Q.value = q || 1;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function note(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  // ピアノっぽい1音（倍音2つ＋ゆっくり減衰）
  function pianoKey(midi, vol, delay, len) {
    var f = note(midi);
    tone('triangle', f, f, len || 1.2, vol, delay);
    tone('sine', f * 2, f * 2, (len || 1.2) * 0.6, vol * 0.3, delay);
  }

  // --- 音の一覧（名前 → 鳴らし方）。power は 0〜1 の強さ ---
  var SOUNDS = {
    hitSmall: function (p) { tone('sine', vary(150), 60, 0.12, 0.3 + 0.3 * p); noise('lowpass', 900, 0.08, 0.35); tone('square', vary(240), 180, 0.03, 0.08); },
    hitBig: function () { tone('sine', vary(110), 36, 0.34, 0.9); noise('lowpass', 600, 0.25, 0.7); noise('bandpass', 2500, 0.1, 0.25); [0.14, 0.2, 0.29].forEach(function (d) { noise('bandpass', vary(1800), 0.03, 0.2, d, 4); }); },
    bump: function () { tone('sine', vary(200), 120, 0.06, 0.25); },
    drop: function () { tone('sine', 80, 30, 0.4, 0.9); noise('lowpass', 400, 0.35, 0.6); tone('sine', 60, 34, 0.18, 0.5, 0.2); },
    dropHeavy: function () { tone('sine', 62, 24, 0.8, 1); noise('lowpass', 240, 0.7, 0.8); tone('sine', 52, 26, 0.3, 0.7, 0.26); noise('bandpass', 1400, 0.3, 0.2, 0.3, 3); },
    // すっぽ抜け：ゴムが伸びて「ポンッ」、少し遅れて「どてっ」
    pop: function () { tone('sawtooth', 260, 760, 0.07, 0.1); tone('sine', 420, 1250, 0.06, 0.45, 0.05); tone('sine', 150, 60, 0.16, 0.6, 0.2); noise('lowpass', 500, 0.1, 0.4, 0.2); },
    scrape: function () { noise('bandpass', vary(900), 0.16, 0.1, 0, 5); },
    regrab: function () { tone('square', 660, 660, 0.04, 0.12); },
    lift: function () { tone('triangle', note(76), note(76), 0.1, 0.35); tone('triangle', note(81), note(81), 0.16, 0.35, 0.1); },
    perfect: function () { [84, 88, 91, 96].forEach(function (m, i) { tone('triangle', note(m), note(m), 0.18, 0.3, i * 0.05); }); },
    lower: function () { tone('sine', 220, 140, 0.1, 0.25); },
    tilt: function () { noise('bandpass', 1200, 0.08, 0.4, 0, 3); tone('square', 180, 120, 0.06, 0.15); },
    spill: function () { tone('sine', 1000, 600, 0.1, 0.3); tone('sine', 800, 500, 0.08, 0.2, 0.09); },
    splash: function () { noise('highpass', 2000, 0.25, 0.4); noise('bandpass', 700, 0.15, 0.3); },
    fish: function () { tone('sine', 1500, 2200, 0.04, 0.25); tone('sine', 1500, 2400, 0.04, 0.2, 0.12); tone('sine', 1300, 2000, 0.04, 0.15, 0.26); },
    flop: function () { tone('sine', vary(1400), 2100, 0.035, 0.07); noise('highpass', 2500, 0.03, 0.05); },
    // ガシャーン：割れる音のあと、破片がちりちり落ちる
    crash: function () {
      noise('highpass', 3000, 0.5, 0.7); noise('bandpass', 5000, 0.3, 0.5, 0.05, 4); tone('sine', 190, 80, 0.15, 0.4);
      for (var i = 0; i < 5; i++) { var f = vary(2600 + i * 350); tone('sine', f, f, 0.14, 0.09, 0.15 + i * 0.07); }
    },
    clock: function () { tone('square', 1500, 1400, 0.02, 0.06); },
    clap: function () { noise('bandpass', 1600, 0.09, 0.7, 0, 1.5); noise('highpass', 3000, 0.05, 0.3, 0.01); },
    // 証拠映像の「犯人」：ジャジャン！
    culprit: function () { [[48, 0], [51, 0], [54, 0], [47, 0.16], [50, 0.16], [53, 0.16]].forEach(function (k) { tone('sawtooth', note(k[0]), note(k[0]), k[1] ? 0.7 : 0.12, 0.1, 0.12 + k[1]); }); },
    stampBig: function () { tone('sine', 120, 50, 0.2, 0.8); noise('lowpass', 900, 0.12, 0.5); },
    frameTilt: function () { tone('square', 900, 700, 0.04, 0.2); },
    cat: function () { tone('sawtooth', 300, 900, 0.18, 0.25); tone('sawtooth', 700, 400, 0.12, 0.2, 0.18); },
    goal: function () {
      tone('sine', 130, 60, 0.15, 0.5); tone('square', 1200, 1200, 0.05, 0.15);
      [67, 72, 76].forEach(function (m, i) { tone('triangle', note(m), note(m), 0.14, 0.25, 0.08 + i * 0.09); });
      [72, 76, 79, 84].forEach(function (m) { tone('triangle', note(m), note(m), 0.8, 0.18, 0.36); });
    },
    start: function () { tone('triangle', note(79), note(79), 0.12, 0.25); tone('triangle', note(84), note(84), 0.2, 0.25, 0.12); },
    fail: function () { [67, 63, 60].forEach(function (m, i) { tone('triangle', note(m), note(m), 0.35, 0.3, i * 0.22); }); },
    money: function () { tone('square', 1320, 990, 0.05, 0.1); tone('square', 990, 660, 0.07, 0.1, 0.05); },
    stamp: function () { tone('sine', 160, 80, 0.08, 0.5); noise('lowpass', 1500, 0.05, 0.3); },
    redStamp: function () { tone('sine', 90, 35, 0.5, 0.9); noise('lowpass', 500, 0.4, 0.6); },
    star: function () { tone('triangle', note(88), note(100), 0.25, 0.3); },
    elevDoor: function () { noise('lowpass', 500, 1.0, 0.15); tone('sine', 220, 200, 0.6, 0.08); },
    chime: function () { tone('sine', note(88), note(88), 0.9, 0.3); tone('sine', note(84), note(84), 1.2, 0.3, 0.35); },
    tick: function () { tone('square', 2000, 2000, 0.02, 0.12); },
    strain: function () { tone('sawtooth', 300, 520, 0.22, 0.05); },
    stair: function () { tone('sine', 120, 70, 0.1, 0.5); noise('lowpass', 700, 0.08, 0.3); },
    // --- 完成版で足した音 ---
    doorOpen: function () { noise('bandpass', 500, 0.18, 0.25, 0, 4); },
    doorShut: function () { tone('sine', 130, 70, 0.12, 0.5); noise('lowpass', 800, 0.08, 0.35); },
    doorBang: function () { tone('sine', 170, 60, 0.18, 0.7); noise('lowpass', 1200, 0.12, 0.6); },
    shoji: function () { noise('highpass', 1800, 0.12, 0.6); noise('bandpass', 3200, 0.2, 0.4, 0.05, 2); },
    scare: function () { tone('triangle', 500, 980, 0.12, 0.3); tone('triangle', 900, 520, 0.14, 0.25, 0.12); },
    crack: function () { noise('highpass', 5000, 0.06, 0.6); tone('square', 3200, 2200, 0.05, 0.12); },
    mirrorBreak: function () { noise('highpass', 4200, 0.8, 0.7); [95, 99, 102, 106].forEach(function (m, i) { tone('sine', note(m), note(m), 0.5, 0.12, 0.05 + i * 0.06); }); },
    rattle: function () { [0, 0.06, 0.12].forEach(function (d) { tone('square', 420, 380, 0.03, 0.1, d); }); },
    topFall: function () { noise('lowpass', 700, 0.25, 0.4); tone('sine', 190, 60, 0.2, 0.6, 0.2); noise('lowpass', 900, 0.1, 0.5, 0.2); },
    vibeWarn: function () { tone('sawtooth', 120, 260, 0.5, 0.15); },
    vibeStrong: function () { for (var i = 0; i < 10; i++) tone('sawtooth', 90 + (i % 2) * 30, 80, 0.1, 0.14, i * 0.11); },
    placed: function () { tone('sine', 110, 60, 0.18, 0.5); [72, 79].forEach(function (m, i) { tone('triangle', note(m), note(m), 0.3, 0.25, 0.1 + i * 0.1); }); },
    nextItem: function () { tone('sine', 90, 45, 0.3, 0.7); noise('lowpass', 500, 0.25, 0.5); },
    pole: function () { tone('triangle', 900, 700, 0.15, 0.25); noise('lowpass', 1200, 0.3, 0.25, 0.1); },
    pullMiss: function () { tone('square', 200, 150, 0.08, 0.15); },
    essa0: function () { tone('triangle', note(64), note(62), 0.06, 0.14); noise('lowpass', 500, 0.04, 0.15); },
    essa1: function () { tone('triangle', note(67), note(65), 0.06, 0.14); noise('lowpass', 420, 0.04, 0.15); },
    best: function () { [72, 76, 79, 84].forEach(function (m, i) { tone('square', note(m), note(m), i === 3 ? 0.5 : 0.12, 0.14, i * 0.11); }); },
    shutter: function () { noise('highpass', 2500, 0.04, 0.5); noise('highpass', 2500, 0.05, 0.4, 0.09); },
    click: function () { tone('triangle', 700, 900, 0.05, 0.2); },
    // ピアノ：小キズ＝低音2音、大キズ＝不協和の4音＋余韻、落下＝全鍵盤
    pianoSmall: function () {
      var b = 36 + Math.floor(Math.random() * 12);
      pianoKey(b, 0.25); pianoKey(b + 1 + Math.floor(Math.random() * 2), 0.22);
    },
    pianoBig: function () {
      var b = 40 + Math.floor(Math.random() * 10);
      [0, 1, 6, 11].forEach(function (d) { pianoKey(b + d, 0.2, 0, 2.2); });
    },
    pianoDrop: function () {
      for (var m = 30; m < 90; m += 3) pianoKey(m, 0.06, (m - 30) * 0.002, 2.5);
    }
  };

  function play(name, power) {
    if (!ctx || soundMode === 2 || ctx.state !== 'running') return;
    var fn = SOUNDS[name];
    if (!fn) return;
    var now = ctx.currentTime, gap = MIN_INTERVAL[name] || 0.03;
    if (lastPlayed[name] !== undefined && now - lastPlayed[name] < gap) return;
    lastPlayed[name] = now;
    if (DUCK[name]) duck(DUCK[name]);
    try { fn(power === undefined ? 1 : power); } catch (e) { /* 音が鳴らなくてもゲームは続ける */ }
  }

  // ---------------------------------------------------------------
  // BGM（ステップシーケンサ）：章ごとに1曲。8分音符 32 個（4小節）×2 をくり返す
  // bass / lead は MIDI 番号（0＝休み）、wood は 'x' で鳴らす。曲を直すときはここだけ見ればよい
  // ---------------------------------------------------------------
  var SONGS = {
    1: { bpm: 104, leadType: 'sine', leadLen: 1.0, // のんびりした下町
      bass: [48, 0, 55, 0, 48, 0, 55, 0, 53, 0, 57, 0, 55, 0, 50, 0, 45, 0, 52, 0, 50, 0, 57, 0, 55, 0, 50, 0, 48, 0, 43, 0],
      lead: [76, 0, 79, 76, 74, 0, 72, 0, 77, 0, 76, 74, 79, 0, 0, 0, 72, 0, 76, 79, 81, 0, 79, 77, 76, 0, 74, 0, 72, 0, 0, 0],
      leadB: [67, 0, 72, 0, 76, 0, 74, 72, 69, 0, 72, 0, 71, 0, 74, 0, 72, 71, 69, 0, 74, 0, 77, 0, 74, 0, 71, 0, 72, 0, 0, 0],
      wood: 'x.xxx.x.' },
    2: { bpm: 112, leadType: 'triangle', leadLen: 0.7, swing: 0.18, // ジャズっぽい坂道
      bass: [45, 0, 48, 0, 52, 0, 54, 0, 50, 0, 53, 0, 57, 0, 53, 0, 47, 0, 50, 0, 52, 0, 56, 0, 45, 0, 52, 0, 45, 43, 42, 41],
      lead: [0, 72, 0, 76, 0, 79, 78, 76, 0, 77, 0, 74, 0, 72, 0, 0, 0, 74, 0, 77, 0, 80, 79, 76, 0, 76, 0, 72, 69, 0, 0, 0],
      leadB: [76, 0, 75, 76, 0, 72, 0, 69, 0, 74, 0, 77, 0, 81, 0, 0, 80, 0, 77, 0, 76, 0, 74, 0, 72, 0, 0, 69, 0, 0, 0, 0],
      wood: 'x.x.x.xx' },
    3: { bpm: 100, leadType: 'sine', leadLen: 1.6, // 団地の昼下がり（チャイム風）
      bass: [53, 0, 0, 57, 60, 0, 57, 0, 50, 0, 0, 53, 57, 0, 53, 0, 55, 0, 0, 58, 62, 0, 58, 0, 48, 0, 0, 52, 55, 0, 52, 0],
      lead: [81, 0, 77, 0, 79, 0, 72, 0, 0, 0, 72, 0, 79, 0, 81, 0, 77, 0, 0, 0, 82, 0, 81, 0, 79, 0, 76, 0, 77, 0, 0, 0],
      leadB: [72, 0, 0, 69, 0, 72, 77, 0, 74, 0, 0, 69, 0, 74, 77, 0, 79, 0, 0, 74, 0, 77, 79, 0, 76, 0, 72, 0, 77, 0, 0, 0],
      wood: 'x...x.x.' },
    4: { bpm: 84, leadType: 'triangle', leadLen: 0.5, pluck: true, // 琴風
      bass: [50, 0, 0, 0, 57, 0, 0, 0, 51, 0, 0, 0, 57, 0, 0, 0, 55, 0, 0, 0, 58, 0, 0, 0, 57, 0, 0, 0, 50, 0, 0, 0],
      lead: [74, 0, 75, 79, 81, 0, 0, 0, 82, 81, 79, 0, 75, 0, 74, 0, 79, 0, 81, 82, 86, 0, 0, 0, 81, 0, 79, 75, 74, 0, 0, 0],
      leadB: [86, 0, 0, 82, 0, 81, 0, 0, 79, 0, 0, 81, 0, 0, 0, 0, 82, 0, 81, 79, 0, 75, 0, 0, 74, 0, 75, 0, 74, 0, 0, 0],
      wood: 'x.......' },
    5: { bpm: 122, leadType: 'sine', leadLen: 0.9, // 1章のメロディを明るく
      bass: [50, 57, 0, 57, 50, 57, 0, 57, 55, 62, 0, 62, 57, 64, 0, 64, 47, 54, 0, 54, 52, 59, 0, 59, 57, 64, 0, 64, 50, 57, 50, 45],
      lead: [78, 0, 81, 78, 76, 0, 74, 0, 79, 0, 78, 76, 81, 0, 83, 81, 74, 0, 78, 81, 83, 0, 81, 79, 78, 0, 76, 0, 74, 0, 86, 0],
      leadB: [69, 0, 74, 0, 78, 0, 81, 0, 79, 0, 83, 0, 81, 0, 76, 0, 78, 0, 74, 0, 76, 0, 79, 0, 81, 0, 79, 76, 74, 0, 0, 0],
      wood: 'x.xxx.xx' }
  };
  var LOOKAHEAD = 0.18;          // この秒数先まで予約する
  var song = { def: null, key: 0, step: 0, next: 0, speed: 1, dark: false };

  function bgm(chapter, opts) {
    opts = opts || {};
    song.def = SONGS[chapter] || null; song.key = chapter;
    song.step = 0; song.next = 0; song.speed = opts.speed || 1; song.dark = !!opts.dark;
    applyVolume();
  }
  function bgmSpeed(v) { song.speed = v; }
  // 毎フレーム呼ぶ：近い未来の音を予約する
  function update() {
    if (!ctx || ctx.state !== 'running' || !song.def || soundMode > 0) { song.next = 0; return; }
    var now = ctx.currentTime;
    if (song.next < now) song.next = now + 0.05;
    while (song.next < now + LOOKAHEAD) {
      var len = 30 / (song.def.bpm * song.speed);   // 8分音符の長さ
      var sw = song.def.swing && song.step % 2 ? song.def.swing * len : 0;
      playStep(song.def, song.step, song.next + sw, len);
      song.next += len; song.step++;
    }
  }
  function playStep(d, step, at, len) {
    var i = step % d.bass.length;
    out = bgmBus;
    try {
      if (d.bass[i]) tone('triangle', note(d.bass[i]), note(d.bass[i]), len * 1.6, 0.5, 0, at);
      if (song.dark) return;                       // 停電：低い音だけ
      // メロディは A・A・B・休み（伴奏だけ）の順にくり返す。休みがあるので長く遊んでも耳につきにくい
      var part = Math.floor(step / d.bass.length) % 4;
      var m = part === 3 ? 0 : (part === 2 && d.leadB ? d.leadB : d.lead)[i];
      if (m) {
        tone(d.leadType, note(m), note(m), len * d.leadLen * 1.6, d.pluck ? 0.4 : 0.28, 0, at);
        if (d.pluck) tone('sine', note(m + 12), note(m + 12), len * 0.5, 0.1, 0, at);
      }
      if (d.wood.charAt(step % d.wood.length) === 'x') noise('bandpass', step % 4 ? 1500 : 1100, 0.05, 0.35, 0, 8, at);
    } finally { out = sfx; }
  }

  FM.Audio = {
    unlock: unlock, play: play, setMode: setMode, bgm: bgm, bgmSpeed: bgmSpeed, update: update,
    get mode() { return soundMode; }
  };
})();
