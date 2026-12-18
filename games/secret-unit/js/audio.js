/*
 * audio.js — 効果音（Web Audio で合成。素材ファイルなし）
 * 呼び出しは NN.Audio.play('名前') だけ。音色は下の SOUNDS 表で作る（artist が差し替えやすいように）。
 * 最初のユーザー操作で unlock() → AudioContext を作る。それまでの play() は何もしない。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};

  var MASTER_VOLUME = 0.5;
  // 同じ音が続けて鳴るときの最短の間隔（秒）。連打や秒針で耳障りにならないように
  var MIN_GAP = { type: 0.035, tap: 0.03, tick: 0.25, paper: 0.06, clash: 0.09, focus: 0.04, stamp: 0.08, heartbeat: 0.5, select: 0.03 };
  // 小さな音程の揺らぎ（同じ音の繰り返しを機械的に聞こえさせない）。1 = ±0% / 0.04 = ±4%
  var PITCH_JITTER = { type: 0.08, tap: 0.03, tick: 0.02, paper: 0.1, select: 0.04, clash: 0.05 };
  var ctx = null, master = null, noiseBuf = null, muted = false;
  var lastAt = {};
  var pitch = 1;   // いま鳴らしている音の音程の倍率（play() が決める）

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        // 音が重なったときに割れないよう、軽いコンプレッサーを通す
        var comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
        if (comp) {
          comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
          comp.attack.value = 0.003; comp.release.value = 0.15;
          master.connect(comp); comp.connect(ctx.destination);
        } else master.connect(ctx.destination);
        noiseBuf = makeNoise();
        applyGain();
      }
      if (ctx.state !== 'running' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () { /* 次の操作でまた試す */ });
      }
    } catch (e) { ctx = null; }
  }

  // もう始めている音が止まっていたら再開する（タブや画面の復帰のとき）
  function wake() { if (ctx) unlock(); }

  function applyGain() { if (master) master.gain.setValueAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime); }
  function setMuted(m) { muted = !!m; applyGain(); }
  function isMuted() { return muted; }

  function makeNoise() {
    var len = ctx.sampleRate;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---- 部品 ----
  // 単音: 周波数 f（終わりの周波数 f2 まで滑らせる）、長さ dur、波形 type、音量 vol、開始の遅れ delay
  function tone(f, dur, type, vol, delay, f2) {
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f * pitch, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2 * pitch, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // ノイズ: フィルタの種類 ft と周波数 ff（終わり ff2）
  function noise(dur, vol, ft, ff, delay, ff2) {
    var t = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; src.loop = true;   // 1秒より長い音（シャッター）が途中で切れないように
    flt.type = ft || 'bandpass';
    flt.frequency.setValueAtTime((ff || 2000) * pitch, t);
    if (ff2) flt.frequency.exponentialRampToValueAtTime(ff2 * pitch, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  // ---- 効果音の一覧（design.md「演出・効果音のイメージ」） ----
  // オルゴールの1音（基音＋2倍音を弱く。減衰を長めに）
  function bell(f, vol, delay, dur) {
    tone(f, dur || 0.9, 'sine', vol, delay);
    tone(f * 2, (dur || 0.9) * 0.5, 'sine', vol * 0.25, delay);
  }

  // 音色の方針: 成功＝明るく短い（0.3秒以内に山）/ 失敗＝低く丸い（のこぎり波を使わない）/ 操作＝小さく乾いた音
  var SOUNDS = {
    // カシャ: シャッター幕の「カ」→ ミラーの低い「トッ」→ 巻き上げの「シャ」
    shutter: function () { noise(0.035, 0.45, 'highpass', 3200); tone(160, 0.05, 'sine', 0.25, 0.01, 90); noise(0.08, 0.32, 'bandpass', 2600, 0.08, 5200); },
    type: function () { noise(0.022, 0.16, 'bandpass', 3200); tone(140, 0.02, 'sine', 0.08); },                   // タイプライター（打鍵の芯を少し）
    beep: function () { tone(1320, 0.08, 'sine', 0.18); tone(1320, 0.05, 'square', 0.04); },                      // 見張り残り1秒
    tap: function () { tone(1046, 0.035, 'triangle', 0.1); },                                                      // 文字を調べる
    select: function () { tone(660, 0.03, 'triangle', 0.1); tone(990, 0.05, 'sine', 0.07, 0.025); },              // 人・証人を選ぶ（小さな上向き）
    radio: function () { noise(0.4, 0.1, 'bandpass', 1400, 0, 900); tone(1000, 0.05, 'square', 0.05, 0.08); tone(1000, 0.1, 'square', 0.05, 0.17); tone(1500, 0.06, 'sine', 0.06, 0.32); },
    // 正解: 柔らかな底＋上がる2音（0.25秒で終わる）
    correct: function () { tone(262, 0.14, 'sine', 0.3); tone(784, 0.1, 'triangle', 0.2, 0.04); tone(1175, 0.2, 'triangle', 0.2, 0.11); tone(2350, 0.12, 'sine', 0.05, 0.11); },
    // 誤答: 下がる2音。低く丸く（悔しいが耳に刺さらない）
    wrong: function () { tone(294, 0.14, 'triangle', 0.22); tone(208, 0.24, 'triangle', 0.22, 0.12); noise(0.06, 0.12, 'lowpass', 500); },
    heartbeat: function () { tone(72, 0.12, 'sine', 0.55, 0.28); tone(58, 0.16, 'sine', 0.45, 0.48); },            // 怪しまれ度の目が開く
    paper: function () { noise(0.1, 0.13, 'highpass', 1800, 0, 5000); },                                           // 候補を消す・コマを置く
    chime: function () { [659, 523, 784, 1047].forEach(function (f, i) { bell(f, 0.16, i * 0.09, 0.45); }); },     // 接触成功
    // 判子「ドン」: 低い胴鳴り＋朱肉が紙に当たる「パ」
    stamp: function () { tone(110, 0.22, 'sine', 0.6, 0, 48); noise(0.06, 0.4, 'lowpass', 1100); noise(0.03, 0.12, 'bandpass', 3000, 0.01); },
    shutterDown: function () {                                                                                     // ガラガラ（板が当たる粒を足す）
      noise(1.3, 0.3, 'bandpass', 1600, 0, 260); tone(110, 1.1, 'triangle', 0.06, 0, 60);
      for (var i = 0; i < 9; i++) noise(0.03, 0.12, 'bandpass', 900, i * 0.13);
      tone(80, 0.25, 'sine', 0.45, 1.25, 45); noise(0.1, 0.25, 'lowpass', 700, 1.25);
    },
    timeout: function () { tone(523, 0.16, 'triangle', 0.18); tone(392, 0.28, 'triangle', 0.18, 0.15); },
    // ---- 完成版で足した音 ----
    focus: function () { noise(0.018, 0.22, 'bandpass', 5200); noise(0.018, 0.2, 'bandpass', 5800, 0.045); },      // ピントリング「チチッ」
    focusDone: function () {                                                                                       // ピントが合った（チチチッ → カシャ → 明るい2音）
      for (var i = 0; i < 3; i++) noise(0.016, 0.2, 'bandpass', 5000 + i * 500, i * 0.07);
      noise(0.035, 0.42, 'highpass', 3200, 0.26); noise(0.07, 0.28, 'bandpass', 2600, 0.33, 5200);   // 0.28秒でピントが合う絵に合わせる
      tone(880, 0.12, 'triangle', 0.18, 0.34); tone(1319, 0.22, 'triangle', 0.18, 0.42);
    },
    chimeBroadcast: function () { bell(784, 0.16, 0, 0.5); bell(622, 0.16, 0.32, 0.7); },                         // 商店街放送のチャイム（2音）
    blankPaper: function () { noise(0.22, 0.16, 'highpass', 1500, 0, 6000); tone(880, 0.12, 'triangle', 0.16, 0.14); tone(1320, 0.2, 'triangle', 0.16, 0.24); },
    tick: function () { noise(0.012, 0.26, 'bandpass', 4200); tone(2000, 0.01, 'sine', 0.05); },                   // 秒針
    decoy: function () { tone(196, 0.16, 'sine', 0.32); tone(147, 0.3, 'sine', 0.32, 0.15); noise(0.05, 0.1, 'lowpass', 400, 0.15); }, // おとり（低い2音）
    clash: function () { tone(330, 0.05, 'triangle', 0.14); noise(0.03, 0.14, 'lowpass', 800); },                 // コマが食いちがう「コツン」
    brush: function () { noise(0.28, 0.09, 'bandpass', 2400, 0, 800); noise(0.12, 0.05, 'highpass', 4000, 0.15); }, // 掟カード（筆が紙をこする）
    develop: function () { noise(0.6, 0.08, 'lowpass', 400, 0, 1400); tone(196, 0.5, 'sine', 0.05, 0.05, 262); },  // 現像液から像が浮かぶ
    peek: function () { noise(0.08, 0.14, 'highpass', 2200, 0, 4800); tone(600, 0.05, 'sine', 0.06, 0.02); },      // 伏せた写真を返す
    rankUp: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.28, 'triangle', 0.18, i * 0.1); }); tone(2093, 0.4, 'sine', 0.05, 0.32); },
    musicBox: function () {                                                                                        // 終章のオルゴール風
      [784, 659, 523, 587, 659, 784, 1047, 988].forEach(function (f, i) { bell(f, 0.13, i * 0.32, 1.0); });
      bell(1047, 0.1, 8 * 0.32 + 0.1, 1.6);
    }
  };

  function play(name) {
    if (!ctx || muted) return;
    if (ctx.state !== 'running') { unlock(); return; }   // 止まっていたら再開を試す
    var fn = SOUNDS[name];
    if (!fn) return;
    var now = ctx.currentTime;
    if (MIN_GAP[name] && lastAt[name] !== undefined && now - lastAt[name] < MIN_GAP[name]) return;
    lastAt[name] = now;
    var j = PITCH_JITTER[name] || 0;
    pitch = 1 + (Math.random() * 2 - 1) * j;
    try { fn(); } catch (e) { /* 音で落ちないように */ }
    pitch = 1;
  }

  NN.Audio = { unlock: unlock, wake: wake, play: play, setMuted: setMuted, isMuted: isMuted };
})(typeof window !== 'undefined' ? window : globalThis);
