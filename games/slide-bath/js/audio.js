/*
 * audio.js — 効果音（Web Audio API で合成。音声ファイルは使わない）
 * 最初のユーザー操作で unlock() を呼ぶと AudioContext を作る。
 * 音の種類はすべて SOUNDS にまとめてある（artist はここを直せばよい）。
 */
(function (root) {
  'use strict';
  var SB = root.SlideBath = root.SlideBath || {};

  // ---- 調整用の数値 ----
  var MASTER_VOLUME = 0.5;
  // 銭湯らしい残響（ディレイ2本のフィードバック。起動時に1回だけ作る）
  var REVERB = { DELAY_A_S: 0.113, DELAY_B_S: 0.171, FEEDBACK_A: 0.42, FEEDBACK_B: 0.36, TONE_HZ: 2400, WET: 0.35 };
  var PITCH_JITTER = 0.035;        // 連続で鳴っても同じ音にならないよう、ピッチを ±3.5% ゆらす
  // 同じ音がこれより短い間隔で重なったら鳴らさない（連打で耳障りにならないように）
  var COOLDOWN_MS = { select: 45, knockDuck: 35, knockTub: 35, knockMat: 35, blocked: 70, passBath: 60, button: 40, starLost: 200 };
  var STAR_NOTES = [523, 587, 784]; // ★1つめ・2つめ・3つめの「カコーン」の高さ（ド・レ・ソ）

  var ctx = null, master = null, reverbIn = null, noiseBuffer = null, muted = false;
  var lastPlayed = {};

  function unlock() {
    if (ctx) { resume(); return; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_VOLUME;
      master.connect(ctx.destination);
      noiseBuffer = makeNoise();
      reverbIn = buildReverb();
    } catch (e) { ctx = null; }
  }

  // 'suspended' だけでなく iOS の 'interrupted' なども、'running' でなければ起こし直す
  function resume() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || !ctx.resume) return;
    try { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* 次の操作でもう一度 */ }); } catch (e) { /* 次の操作でもう一度 */ }
  }

  // 入力 → [遅延 → ローパス → 戻し] ×2 → 出力。湯気のこもったタイル張りの響きのつもり
  function buildReverb() {
    var input = ctx.createGain(), wet = ctx.createGain();
    wet.gain.value = REVERB.WET;
    wet.connect(master);
    [[REVERB.DELAY_A_S, REVERB.FEEDBACK_A], [REVERB.DELAY_B_S, REVERB.FEEDBACK_B]].forEach(function (p) {
      var d = ctx.createDelay(1), lp = ctx.createBiquadFilter(), fb = ctx.createGain();
      d.delayTime.value = p[0];
      lp.type = 'lowpass'; lp.frequency.value = REVERB.TONE_HZ;
      fb.gain.value = p[1];
      input.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet);
    });
    return input;
  }

  function jit(f) { return f * (1 + (Math.random() * 2 - 1) * PITCH_JITTER); }

  // 声部の出口: 素の音は master へ、send > 0 なら残響にも送る
  function route(node, send) {
    node.connect(master);
    if (send > 0 && reverbIn) {
      var s = ctx.createGain();
      s.gain.value = send;
      node.connect(s); s.connect(reverbIn);
    }
  }

  function makeNoise() {
    var len = Math.floor(ctx.sampleRate * 1.2);   // 再生位置を最大 0.3 秒ずらしても足りる長さ
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function setMuted(m) {
    muted = !!m;
    if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.02);
  }

  // ---- 部品 ----
  // 単音。f0 → f1 へ指数で滑る。send は残響への送り量、attack は立ち上がり秒
  function tone(type, f0, f1, dur, vol, delay, send, attack) {
    var t = ctx.currentTime + (delay || 0), at = attack || 0.005;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); route(g, send || 0);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // ゴムの「キュッ」: いったん上がってから少し下がるピッチ
  function squeak(f0, fPeak, f1, dur, vol, delay) {
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(fPeak, t + dur * 0.35);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); route(g, 0);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(filterType, freq0, freq1, dur, vol, delay, send, q) {
    var t = ctx.currentTime + (delay || 0);
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuffer;
    f.type = filterType; f.Q.value = q || 1.2;
    f.frequency.setValueAtTime(freq0, t);
    f.frequency.exponentialRampToValueAtTime(freq1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); route(g, send || 0);
    // バッファ内の再生位置をずらして、同じノイズの繰り返しに聞こえないようにする
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }

  function powerOf(p) { return typeof p === 'number' && p > 0 ? p : 1; }

  // ---- 効果音の一覧（引数: slide は秒、knock 系は強さ 1 / 1.2 / 1.4、star は何個目か） ----
  var SOUNDS = {
    // コマを選ぶ: 小さく「ぽ」
    select: function () { tone('sine', jit(620), jit(900), 0.06, 0.1); },
    // 滑る: はじいた瞬間の「シュッ」＋ぬれた床をこする「シュー」（長さは滑る時間）
    slide: function (sec) {
      noise('highpass', 3200, 2600, 0.05, 0.05);
      noise('bandpass', jit(2500), 1300, Math.max(0.08, sec || 0.1), 0.065);
    },
    // アヒルが止まる: ゴムの「キュッ」＋やわらかい当たり。長く滑ったほど少し大きい
    knockDuck: function (p) {
      p = powerOf(p);
      squeak(jit(850), jit(1500), jit(1150), 0.085, 0.13 * p);
      tone('sine', 240, 120, 0.07, 0.22 * p);
    },
    // 桶が止まる: 木の「カコッ」（2回の打音＋うつろな胴鳴り）。長く滑ったほど低く大きい
    knockTub: function (p) {
      p = powerOf(p);
      var f = jit(470) / Math.sqrt(p);
      noise('bandpass', 1900, 1700, 0.025, 0.28 * p, 0, 0.08, 5);
      tone('triangle', f, f * 0.9, 0.09, 0.26 * p, 0, 0.12);
      tone('sine', f * 2.4, f * 2.3, 0.05, 0.06 * p);
      noise('bandpass', 1300, 1200, 0.02, 0.12 * p, 0.045, 0, 5);
    },
    // 動けない向き: 低く短い「とっ」。叱らない音量
    blocked: function () { tone('triangle', 170, 120, 0.06, 0.08); },
    // 1手戻す: 巻き戻るような短い音
    undo: function () { noise('bandpass', 1600, 700, 0.1, 0.045); tone('sine', 760, 420, 0.09, 0.08); },
    // マットで止まる: 柔らかい「ぽふ」（段差の「コツン」と区別できる低くこもった音）
    knockMat: function () { noise('lowpass', 800, 200, 0.12, 0.24); tone('sine', 200, 140, 0.1, 0.1); },
    // 湯ぶねを通り過ぎた: 小さな「ちゃぷ」（惜しい）
    passBath: function () { tone('sine', jit(520), jit(1100), 0.06, 0.07); noise('bandpass', 1800, 900, 0.1, 0.06); },
    // 湯ぶねにぴったり: 「ちゃぽん」＋残響つきのチャイム（最後の1羽）
    bathIn: function () {
      tone('sine', 300, 950, 0.09, 0.26);
      noise('lowpass', 2600, 300, 0.38, 0.26, 0.03);
      [784, 988, 1175, 1568].forEach(function (f, i) { tone('triangle', f, f, 0.4, 0.09, 0.2 + i * 0.085, 0.45); });
    },
    // 子アヒル面で1羽目が入った: 小さな「ちゃぽん」だけ
    bathInHalf: function () { tone('sine', 320, 900, 0.08, 0.18); noise('lowpass', 2000, 300, 0.25, 0.16, 0.02); },
    // ★が落ちる「カコーン」: 木の打音＋響く胴鳴り（残響多め）。1つごとに少し高く
    star: function (i) {
      var f = STAR_NOTES[Math.max(0, Math.min(STAR_NOTES.length - 1, i | 0))];
      noise('bandpass', 2600, 2200, 0.02, 0.22, 0, 0.3, 4);
      tone('triangle', f, f * 0.97, 0.55, 0.2, 0, 0.55);
      tone('sine', f * 2.76, f * 2.7, 0.14, 0.05, 0, 0.3);   // 木の倍音
    },
    // HUD の★が湯気になって消える: ごく小さく高い「ふしゅ」（短め。コツンのあとに鳴る）
    starLost: function () { noise('bandpass', 2800, 5200, 0.14, 0.03); },
    // ★3 のあと「ごくらく」: ふわっと広がる和音
    gokuraku: function () {
      [523, 659, 784, 1047].forEach(function (f, i) { tone('sine', f, f, 1.1, 0.045, i * 0.04, 0.5, 0.12); });
    },
    // のぼせ問題が開いた: のぼっていく音
    unlock: function () {
      noise('bandpass', 900, 3000, 0.5, 0.05);
      [659, 784, 988, 1319, 1568].forEach(function (f, i) { tone('triangle', f, f, 0.25, 0.08, i * 0.07, 0.4); });
    },
    // ヒント: 湯気の「ふわん」
    hint: function () { tone('sine', 520, 780, 0.25, 0.09, 0, 0.3, 0.03); noise('bandpass', 1200, 2400, 0.3, 0.035); },
    button: function () { tone('sine', jit(660), jit(720), 0.045, 0.07); }
  };

  function play(name, arg) {
    if (!ctx || muted || !SOUNDS[name]) return;
    var cd = COOLDOWN_MS[name];
    if (cd) {
      var t = root.performance ? root.performance.now() : Date.now();
      if (lastPlayed[name] && t - lastPlayed[name] < cd) return;
      lastPlayed[name] = t;
    }
    try { SOUNDS[name](arg); } catch (e) { /* 音が鳴らなくても遊べる */ }
  }

  SB.Audio = { unlock: unlock, play: play, setMuted: setMuted, isMuted: function () { return muted; } };
})(typeof window !== 'undefined' ? window : globalThis);
