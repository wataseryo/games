/*
 * audio.js — Web Audio で合成する効果音と控えめな BGM（design.md 10.4）
 * 最初のユーザー操作で unlock() を呼ぶまで、効果音の呼び出しは何もしない。
 *
 * 音の流れ: 効果音 → sfxBus（やり直しで取り消せる）/ BGM → bgmGain → master（音量 C.MASTER_VOLUME、ミュートで 0）→ コンプレッサー → スピーカー
 *   コンプレッサーは、連打で音が重なっても割れないようにするためのもの。
 * artist 向け: 音色は SFX の各関数、音量・BGM は AUDIO の定数を触れば変えられる。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;

  // ================================================================
  // 調整用の定数（音量は 0〜1。さらに C.MASTER_VOLUME が掛かる）
  // ================================================================
  var AUDIO = {
    COMP_THRESHOLD_DB: -14, COMP_RATIO: 4,
    NOISE_JITTER: 0.08,              // ノイズのフィルタ周波数を毎回少しずらす（同じ音の繰り返しで耳が疲れないように）
    ROLL_SWISH_VOL: 0.05,            // 倒れはじめの「スッ」
    ROLL_KNOCK_VOL: 0.3,             // 着地の「コトッ」
    ROLL_BODY_VOL: 0.2,              // 箱の重み（低い「トン」）
    ROLL_NOTE_VOL: 0.15,             // 上の目の音程（ペンタトニック）
    BGM_ENABLED: true,               // false にすると BGM を鳴らさない
    BGM_VOLUME: 0.12,                // 効果音よりずっと小さく
    BGM_BPM: 84,
    BGM_LOOKAHEAD_SEC: 0.3,          // これだけ先までの音を予約しておく
    BGM_FADE_SEC: 0.6,
    BGM_DUCK_LEVEL: 0.3              // クリア演出の間は BGM をこの割合まで下げる
  };

  var ctx = null;
  var master = null;
  var bgmGain = null;
  var sfxBus = null;     // 効果音の通り道（master の手前）。cancelScheduled で差し替えると、予約済みの音がまとめて消える
  var noiseBuffer = null;
  var muted = false;

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        var out = ctx.destination;
        if (ctx.createDynamicsCompressor) {
          var comp = ctx.createDynamicsCompressor();
          comp.threshold.value = AUDIO.COMP_THRESHOLD_DB;
          comp.ratio.value = AUDIO.COMP_RATIO;
          comp.attack.value = 0.003;
          comp.release.value = 0.15;
          comp.connect(ctx.destination);
          out = comp;
        }
        master = ctx.createGain();
        master.gain.value = muted ? 0 : C.MASTER_VOLUME;
        master.connect(out);
        bgmGain = ctx.createGain();
        bgmGain.gain.value = 0;
        bgmGain.connect(master);
        sfxBus = makeSfxBus();
        noiseBuffer = makeNoise();
      }
      // 'suspended' のほか、iOS の 'interrupted'（電話・他のアプリの音）からも戻す
      if (ctx.state !== 'running' && !hiddenSuspended) resumeCtx();
    } catch (e) { ctx = null; }
  }

  function resumeCtx() {
    try {
      var p = ctx.resume();
      if (p && p.catch) p.catch(function () { /* 次のユーザー操作でもう一度試す */ });
    } catch (e) { /* 無視 */ }
  }

  // タブが隠れたら止め、戻ったら再開する（裏で BGM を鳴らし続けない・電池を使わない）
  var hiddenSuspended = false;
  function setPageHidden(hidden) {
    hiddenSuspended = !!hidden;
    if (!ctx) return;
    try {
      if (hidden) { if (ctx.state === 'running') ctx.suspend(); }
      else if (ctx.state !== 'running') resumeCtx();
    } catch (e) { /* 無視 */ }
  }

  function makeSfxBus() {
    var g = ctx.createGain();
    g.gain.value = 1;
    g.connect(master);
    return g;
  }

  /*
   * 予約済み・鳴っている途中の効果音をまとめて取り消す（池に落ちている途中でやり直したときなど）。
   * 効果音の通り道を新しくし、古い通り道はすぐ絞ってから切り離す（ブツッという音を避けるため短くフェード）。
   * BGM は別の系統なので止まらない
   */
  var CANCEL_FADE_SEC = 0.015;
  function cancelScheduled() {
    if (!ctx || !sfxBus) return;
    var old = sfxBus, t = ctx.currentTime;
    try {
      old.gain.cancelScheduledValues(t);
      old.gain.setValueAtTime(old.gain.value, t);
      old.gain.linearRampToValueAtTime(0, t + CANCEL_FADE_SEC);
    } catch (e) { /* 無視 */ }
    setTimeout(function () { try { old.disconnect(); } catch (e2) { /* 無視 */ } }, CANCEL_FADE_SEC * 1000 + 50);
    sfxBus = makeSfxBus();
  }

  function makeNoise() {
    var len = Math.floor(ctx.sampleRate * 0.5);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    var seed = 12345;
    for (var i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    return buf;
  }

  function setMuted(m) {
    muted = !!m;
    if (master) master.gain.setTargetAtTime(muted ? 0 : C.MASTER_VOLUME, ctx.currentTime, 0.01);
  }
  function isMuted() { return muted; }
  function ready() { return !!ctx && !muted; }

  /*
   * 音程つきの短い音。attack 秒で立ち上がり、durSec で消える。
   * dest を省くと効果音（sfxBus → master）へ、bgmGain を渡すと BGM の系統へつなぐ
   */
  function tone(freq, durSec, type, vol, delaySec, freqEnd, attack, dest) {
    var t = ctx.currentTime + Math.max(0, delaySec || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + durSec);
    var a = Math.min(attack || 0.005, durSec * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.3), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
    osc.connect(g); g.connect(dest || sfxBus);
    osc.start(t); osc.stop(t + durSec + 0.03);
  }

  // フィルタを通したノイズ。ftype は 'bandpass'（既定）/'lowpass'/'highpass'。freqEnd でフィルタを滑らせる
  function noise(durSec, freq, q, vol, delaySec, ftype, freqEnd, attack) {
    var t = ctx.currentTime + Math.max(0, delaySec || 0);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    var f = ctx.createBiquadFilter();
    var jitter = 1 + (Math.random() * 2 - 1) * AUDIO.NOISE_JITTER;
    f.type = ftype || 'bandpass';
    f.frequency.setValueAtTime(freq * jitter, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd * jitter, t + durSec);
    f.Q.value = q || 1;
    var g = ctx.createGain();
    if (attack) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.3), t + Math.min(attack, durSec * 0.5));
    } else {
      g.gain.setValueAtTime(vol || 0.3, t);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
    src.connect(f); f.connect(g); g.connect(sfxBus);
    src.start(t, Math.random() * 0.4); src.stop(t + durSec + 0.03);
  }

  function faceHz(top) { return C.FACE_NOTES_HZ[(top - 1) % 6]; }

  // 判子の「ポン」（クリア・対戦の勝敗で共通）
  function stampThump(delay) {
    tone(210, 0.14, 'sine', 0.34, delay, 70);
    noise(0.07, 500, 0.8, 0.24, delay, 'lowpass');
    noise(0.025, 2200, 1.2, 0.1, delay);
  }

  var SFX = {
    // 転がる: 倒れはじめの「スッ」→ 着地（landSec 後）に「コトッ」＋上の目の音程
    roll: function (top, landSec) {
      var d = landSec === undefined ? C.ROLL_MS / 1000 : landSec;
      noise(0.07, 1800, 0.8, AUDIO.ROLL_SWISH_VOL, 0, 'bandpass', 900, 0.03);
      noise(0.035, 1200, 1.5, AUDIO.ROLL_KNOCK_VOL, d);
      tone(170, 0.06, 'sine', AUDIO.ROLL_BODY_VOL, d, 80);
      tone(faceHz(top), 0.09, 'triangle', AUDIO.ROLL_NOTE_VOL, d + 0.005);
      tone(faceHz(top) * 2, 0.05, 'sine', AUDIO.ROLL_NOTE_VOL * 0.25, d + 0.005);
    },
    // 戻す: 巻き戻しの「シュッ」（上がる）→ 少し低く短い着地
    undo: function (top, landSec) {
      var d = landSec === undefined ? C.UNDO_MS / 1000 : landSec;
      noise(0.08, 700, 0.9, 0.06, 0, 'bandpass', 2400, 0.05);
      noise(0.03, 1000, 1.5, 0.22, d);
      tone(150, 0.05, 'sine', 0.14, d, 80);
      tone(faceHz(top) * 0.89, 0.07, 'triangle', 0.11, d + 0.005);
    },
    // 跳ね返り: ぶつかった相手で音を変える（どれも低く短く、うるさくしない）
    bump: function (kind) {
      switch (kind) {
        case 'crate': tone(120, 0.08, 'sine', 0.26, 0, 75); noise(0.05, 650, 4, 0.2); break;             // 木箱「ゴツッ」
        case 'hedge': tone(105, 0.07, 'sine', 0.22, 0, 70); noise(0.12, 3200, 0.7, 0.07, 0.005, 'bandpass', 1800, 0.01); break; // 葉っぱ「カサッ」
        case 'gate': tone(233, 0.06, 'triangle', 0.1); tone(196, 0.09, 'triangle', 0.1, 0.08); tone(1400, 0.06, 'sine', 0.04); break; // 「ブブッ」
        case 'oneway': tone(110, 0.06, 'sine', 0.2, 0, 80); noise(0.025, 2600, 3, 0.12); break;          // 石「コツ」
        default: tone(100, 0.06, 'sine', 0.22, 0, 70); noise(0.04, 400, 1, 0.1, 0, 'lowpass');           // 盤のふち
      }
    },
    // 池: 転がり込む → 「ボチャン」→ 泡 → 元のマスに「ポン」
    fall: function () {
      var s = C.FALL_MS / 1000 * 0.3, back = C.FALL_MS / 1000;
      tone(620, 0.3, 'sine', 0.2, s - 0.04, 150);
      noise(0.28, 900, 0.8, 0.28, s, 'lowpass', 180);
      tone(420, 0.05, 'sine', 0.06, s + 0.16, 720);
      tone(520, 0.04, 'sine', 0.05, s + 0.22, 900);
      tone(470, 0.05, 'sine', 0.05, s + 0.27, 800);
      tone(330, 0.07, 'sine', 0.12, back - 0.06, 660);
      noise(0.03, 1100, 1.5, 0.18, back);
      tone(160, 0.05, 'sine', 0.14, back, 80);
    },
    // 門を通った: 小さなベル
    gatePass: function (delay) { tone(1568, 0.3, 'sine', 0.06, delay); tone(2093, 0.22, 'sine', 0.035, (delay || 0) + 0.04); },
    // 違う目でお届け先に乗った: 「ん？」
    wrongGoal: function () { tone(392, 0.08, 'triangle', 0.07); tone(311.13, 0.14, 'triangle', 0.07, 0.09); },
    // 盤面に置かれる「ぽすっ」
    drop: function () { tone(190, 0.09, 'sine', 0.22, 0, 85); noise(0.05, 500, 1, 0.14, 0, 'lowpass'); },
    // やり直し: 「ひゅっ」（このあと drop が鳴る）
    reset: function () { noise(0.14, 500, 0.9, 0.07, 0, 'bandpass', 2600, 0.06); tone(880, 0.1, 'sine', 0.04, 0, 1320); },
    // 2回押しの1回目（「本当に？」）: 問いかけるように少し上がる2音。小さく
    confirm: function () { tone(587.33, 0.07, 'triangle', 0.07); tone(783.99, 0.1, 'triangle', 0.07, 0.07); },
    // 押せない（戻す手がない など）
    deny: function () { tone(180, 0.06, 'triangle', 0.08); tone(150, 0.08, 'triangle', 0.08, 0.07); },
    // クリア: 上の目の音から上がるアルペジオ → 判子の「ポン」（stampSec 後）。S は和音ときらめき、A は1音
    clear: function (top, rank, stampSec) {
      var base = faceHz(top), steps = [1, 1.25, 1.5, 2], st = stampSec || 0.5;
      for (var i = 0; i < steps.length; i++) {
        tone(base * steps[i], 0.14, 'triangle', 0.14, i * 0.07);
        tone(base * steps[i] * 2, 0.08, 'sine', 0.03, i * 0.07);
      }
      stampThump(st);
      if (rank === 'S') {
        var chord = [2, 2.5, 3];
        for (var k = 0; k < chord.length; k++) tone(base * chord[k] / 2, 0.8, 'sine', 0.06, st + 0.04, null, 0.02);
        var sparkle = [1568, 2093, 2637, 3136];
        for (var j = 0; j < sparkle.length; j++) tone(sparkle[j], 0.09, 'sine', 0.03, st + 0.1 + j * 0.07);
      } else if (rank === 'A') {
        tone(base, 0.35, 'sine', 0.05, st + 0.04, null, 0.02);
      }
    },
    // 惜しい（あと1手で S）: 2音の下降「ありゃ」
    almost: function (delay) { var d = delay || 0.5; tone(660, 0.12, 'triangle', 0.14, d); tone(494, 0.22, 'triangle', 0.14, d + 0.12); },
    // リザルトの星が1つずつ出る
    stars: function (count, startSec, stepSec) {
      var notes = [1046.5, 1318.5, 1568];
      for (var i = 0; i < count; i++) {
        tone(notes[i % 3], 0.16, 'triangle', 0.1, startSec + i * stepSec);
        tone(notes[i % 3] * 2, 0.08, 'sine', 0.02, startSec + i * stepSec);
      }
    },
    // 残り時間: チク・タクと交互、最後の3秒は少し高く
    tick: function (sec) {
      var hi = sec <= 3;
      tone(hi ? 1760 : (sec % 2 ? 1320 : 1180), 0.035, 'triangle', hi ? 0.1 : 0.07);
      noise(0.012, 4000, 1, 0.04, 0, 'highpass');
    },
    // 終了の笛「ピッ」（ビブラート付き）
    whistle: function () {
      var t = ctx.currentTime;
      var osc = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain(), g = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 2100;
      lfo.frequency.value = 32; depth.gain.value = 70;
      lfo.connect(depth); depth.connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.01);
      g.gain.setValueAtTime(0.13, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(g); g.connect(sfxBus);
      osc.start(t); lfo.start(t); osc.stop(t + 0.5); lfo.stop(t + 0.5);
      noise(0.4, 5000, 0.7, 0.025, 0, 'highpass');
    },
    countdown: function (last) {
      if (last) { tone(1046.5, 0.3, 'triangle', 0.16); tone(1568, 0.3, 'sine', 0.06); }
      else tone(784, 0.12, 'triangle', 0.15);
    },
    copy: function () { noise(0.07, 2500, 1, 0.14, 0, 'bandpass', 5500); },          // 紙をちぎる「チッ」
    click: function () { tone(620, 0.045, 'sine', 0.1, 0, 480); noise(0.015, 3000, 1, 0.04); }, // ボタンの「ぽち」
    reveal: function (i) {                                                            // 比較表の行がめくれる
      var steps = [1, 1.125, 1.25, 1.5, 1.667, 2];
      noise(0.04, 2800, 0.9, 0.08, 0, 'bandpass', 1600);
      tone(523.25 * steps[i % steps.length], 0.06, 'triangle', 0.05, 0.01);
    },
    stamp: function () { stampThump(0); },
    win: function () {
      var arp = [523.25, 659.25, 783.99];
      for (var i = 0; i < arp.length; i++) tone(arp[i], 0.12, 'triangle', 0.12, i * 0.09);
      var chord = [523.25, 659.25, 783.99, 1046.5];
      for (var k = 0; k < chord.length; k++) tone(chord[k], 0.8, 'triangle', 0.07, 0.3, null, 0.02);
    },
    lose: function () { tone(392, 0.2, 'triangle', 0.13); tone(311.13, 0.45, 'triangle', 0.13, 0.22); },
    draw: function () { tone(523.25, 0.15, 'triangle', 0.13); tone(523.25, 0.15, 'triangle', 0.13, 0.2); }
  };

  // 呼び出し側は DD.Audio.play('roll', top, landSec) のように使う
  function play(name, a, b, c) {
    if (!ready() || !SFX[name]) return;
    try { SFX[name](a, b, c); } catch (e) { /* 音が鳴らなくても続ける */ }
  }

  // ================================================================
  // BGM: オルゴールのような小さな曲。音階は転がる音と同じ C のペンタトニック。
  // 16小節（A → A' → B → B'、約46秒）。2周目は伴奏の分散和音が加わるので、同じ形に戻るのは約1分半ごと。
  // B の部分は少し高い音域で、分散和音がいつも鳴る（曲に山を作る）。
  // 毎フレーム updateBgm(want) を呼び、少し先までの音を予約する。ミュート中・BGM オフ・want=false は止める
  // ================================================================
  var C4 = 261.63, D4 = 293.66, E4 = 329.63, G4 = 392.0, A4 = 440.0, C5 = 523.25, D5 = 587.33, E5 = 659.25;
  // 和音（分散和音に使う3音）とベース
  var CHORDS = {
    C: { bass: 130.81, arp: [261.63, 329.63, 392.0] },
    Am: { bass: 110.0, arp: [220.0, 261.63, 329.63] },
    F: { bass: 87.31, arp: [174.61, 220.0, 261.63] },
    G: { bass: 98.0, arp: [196.0, 246.94, 293.66] },
    Em: { bass: 82.41, arp: [164.81, 196.0, 246.94] }
  };
  // 1小節 = 8分音符 8つ。0 は休み
  var BGM_SONG = [
    // A（はじまり）
    { c: 'C', m: [E4, 0, G4, 0, A4, 0, G4, 0] }, { c: 'Am', m: [E4, 0, D4, 0, C4, 0, 0, 0] },
    { c: 'F', m: [D4, 0, E4, 0, G4, 0, C5, 0] }, { c: 'G', m: [A4, 0, G4, 0, E4, 0, 0, 0] },
    // A'（少し上へ）
    { c: 'C', m: [G4, 0, A4, 0, C5, 0, A4, 0] }, { c: 'Am', m: [G4, 0, E4, 0, D4, 0, 0, 0] },
    { c: 'F', m: [E4, 0, G4, 0, A4, 0, G4, 0] }, { c: 'G', m: [D4, 0, E4, 0, C4, 0, 0, 0] },
    // B（山: 高い音で、のびやかに）
    { c: 'F', m: [C5, 0, 0, 0, D5, 0, C5, 0] }, { c: 'G', m: [A4, 0, 0, 0, G4, 0, 0, 0] },
    { c: 'Em', m: [E5, 0, D5, 0, C5, 0, A4, 0] }, { c: 'Am', m: [C5, 0, 0, 0, 0, 0, 0, 0] },
    // B'（ゆっくり降りて、はじめに戻る）
    { c: 'F', m: [A4, 0, C5, 0, D5, 0, E5, 0] }, { c: 'G', m: [D5, 0, C5, 0, A4, 0, G4, 0] },
    { c: 'C', m: [A4, 0, G4, 0, E4, 0, D4, 0] }, { c: 'C', m: [C4, 0, 0, 0, 0, 0, 0, 0] }
  ];
  var BGM_STEPS = BGM_SONG.length * 8;
  var B_SECTION_FROM = 8;                       // この小節から B（分散和音がいつも鳴る）
  var ARP_PATTERN = [0, 1, 2, 1, 0, 1, 2, 1];
  var bgm = { on: false, step: 0, loop: 0, nextTime: 0 };
  var bgmEnabled = true;

  function scheduleBgmStep(step, loop, delay) {
    var barIdx = Math.floor(step / 8), pos = step % 8, bar = BGM_SONG[barIdx], chord = CHORDS[bar.c];
    var f = bar.m[pos];
    var accent = pos === 0 ? 1.15 : 1;          // 小節の頭を少しだけ強く
    if (f) {
      tone(f, 1.0, 'sine', 0.42 * accent, delay, null, 0.004, bgmGain);
      tone(f * 2, 0.35, 'sine', 0.07, delay, null, 0.004, bgmGain);
    }
    if (pos % 4 === 0) tone(chord.bass, 0.8, 'triangle', 0.26, delay, null, 0.03, bgmGain);
    // 分散和音: B ではいつも、A では2周目（奇数周）だけ。メロディよりずっと小さく、短く
    if (barIdx >= B_SECTION_FROM || loop % 2 === 1) {
      tone(chord.arp[ARP_PATTERN[pos]] * 2, 0.22, 'triangle', 0.07, delay + 0.01, null, 0.006, bgmGain);
    }
  }

  function setBgmEnabled(on) { bgmEnabled = !!on; }

  function updateBgm(want) {
    if (!ctx || !bgmGain || !AUDIO.BGM_ENABLED) return;
    want = !!want && bgmEnabled && !muted && ctx.state === 'running';
    var t = ctx.currentTime;
    if (want !== bgm.on) {
      bgm.on = want;
      bgmGain.gain.cancelScheduledValues(t);
      bgmGain.gain.setValueAtTime(bgmGain.gain.value, t);
      bgmGain.gain.setTargetAtTime(want ? AUDIO.BGM_VOLUME : 0, t, AUDIO.BGM_FADE_SEC / 3);
      if (want) bgm.nextTime = t + 0.1;
    }
    if (!bgm.on) return;
    if (bgm.nextTime < t - 0.2) bgm.nextTime = t + 0.05; // タブ復帰などで遅れたら今から
    var stepSec = 60 / AUDIO.BGM_BPM / 2;
    while (bgm.nextTime < t + AUDIO.BGM_LOOKAHEAD_SEC) {
      scheduleBgmStep(bgm.step, bgm.loop, bgm.nextTime - t);
      bgm.step++;
      if (bgm.step >= BGM_STEPS) { bgm.step = 0; bgm.loop++; }
      bgm.nextTime += stepSec;
    }
  }

  // クリア演出の間など、BGM を一時的に小さくする
  function duckBgm(sec) {
    if (!ctx || !bgm.on) return;
    var t = ctx.currentTime, g = bgmGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(AUDIO.BGM_VOLUME * AUDIO.BGM_DUCK_LEVEL, t, 0.04);
    g.setTargetAtTime(AUDIO.BGM_VOLUME, t + sec, 0.3);
  }

  DD.Audio = { AUDIO: AUDIO, unlock: unlock, setPageHidden: setPageHidden, setMuted: setMuted, isMuted: isMuted, play: play,
    updateBgm: updateBgm, duckBgm: duckBgm, setBgmEnabled: setBgmEnabled, cancelScheduled: cancelScheduled };
})(typeof window !== 'undefined' ? window : globalThis);
