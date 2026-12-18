/*
 * audio.js — 効果音（Web Audio だけで合成。素材ファイルは使わない。design.md 10.5）
 *
 * 呼び出しは KS.Audio.play('名前', 値) の1か所だけ。音色は下の SOUNDS 表で作る（artist が差し替えやすいように）。
 * - 最初のユーザー操作で unlock() → AudioContext を作る／resume() する。その前の play() は何もしない
 * - マスターのゲインを1つ通し、ミュートはそれを 0 にする
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C;

  var ctx = null, master = null, sfxBus = null, bgmBus = null, noiseBuf = null;
  var muted = false, volume = C.MASTER_VOLUME;
  var lastPlayed = {};   // 名前 → 最後に鳴らした時刻（連打で音が重なりすぎないように）
  var MIN_GAP_MS = { brake: 70, denied: 60, dash: 30, beat: 200, clash: 40, cheer: 400, gasp: 500, rumble: 600 };
  var SFX_GAIN = 0.9;    // 効果音のまとめの音量
  var BGM_GAIN = 0.32;   // BGM の音量（効果音より控えめに。実況・衝突の音を邪魔しない）

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        // 音が重なっても割れないよう、最後に軽くコンプレッサーを通す
        var comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
        if (comp) {
          comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
          comp.attack.value = 0.003; comp.release.value = 0.15;
          master.connect(comp); comp.connect(ctx.destination);
        } else master.connect(ctx.destination);
        sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_GAIN; sfxBus.connect(master);
        bgmBus = ctx.createGain(); bgmBus.gain.value = BGM_GAIN; bgmBus.connect(master);
        applyGain();
        noiseBuf = makeNoise();
      }
      // iOS では 'interrupted' になることもあるので、'running' 以外なら起こす
      if (ctx.state !== 'running' && ctx.resume) { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* 次の操作で再挑戦 */ }); }
    } catch (e) { ctx = null; }
  }

  function applyGain() {
    if (master) master.gain.setValueAtTime(muted ? 0 : volume, ctx.currentTime);
    if (muted) bgmStop();
  }
  function setMuted(m) { muted = !!m; applyGain(); }
  function setVolume(v) { volume = v; applyGain(); }
  function isMuted() { return muted; }

  function makeNoise() {
    var len = ctx.sampleRate;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---- 部品 ----
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  // dest を省くと効果音のまとめ（sfxBus）へつなぐ
  function tone(type, freq, t, peak, attack, decay, freqEnd, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    env(g, t, peak, attack, decay);
    o.connect(g); g.connect(dest || sfxBus);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  function noise(t, peak, attack, decay, filterType, freq, freqEnd, q, dest) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = filterType; f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    f.Q.value = q || 1;
    env(g, t, peak, attack, decay);
    s.connect(f); f.connect(g); g.connect(dest || sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + attack + decay + 0.05);
  }
  // 撥（ばち）で弾いた弦（三味線っぽい音）。ノコギリ波をローパスで急に閉じる
  function pluck(freq, t, peak, decay, dest) {
    var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq * 1.025, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.03);   // 撥を当てた瞬間に少し高く
    f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(freq * 7, t);
    f.frequency.exponentialRampToValueAtTime(freq * 1.4, t + decay * 0.8);
    env(g, t, peak, 0.003, decay);
    o.connect(f); f.connect(g); g.connect(dest || sfxBus);
    o.start(t); o.stop(t + decay + 0.05);
  }
  // 太鼓「ドン」: 音程が下がる正弦波＋皮を叩くノイズ
  function taiko(t, peak, freq, decay, dest) {
    tone('sine', freq, t, peak, 0.003, decay, freq * 0.55, dest);
    tone('triangle', freq * 2.1, t, peak * 0.25, 0.002, decay * 0.35, freq * 1.3, dest);
    noise(t, peak * 0.35, 0.001, 0.05, 'lowpass', 500, null, 1, dest);
  }
  // 観客のざわめき（2つの帯域のノイズ）＋ぱらぱらの拍手
  function crowd(t, peak, attack, decay, claps) {
    noise(t, peak, attack, decay, 'bandpass', 600, 900, 1.6);
    noise(t + 0.03, peak * 0.6, attack, decay * 0.9, 'bandpass', 1500, 1100, 1.4);
    for (var i = 0; i < (claps || 0); i++) {
      noise(t + 0.05 + Math.random() * (attack + decay * 0.7), 0.05 + Math.random() * 0.05, 0.001, 0.025, 'highpass', 1500);
    }
  }
  function vary(x, amt) { return x * (1 + (Math.random() - 0.5) * amt); }   // 連続で鳴っても同じ音にならないよう少し揺らす

  // ---- 音色の表（10.5）。名前 → function(開始時刻, 値) ----
  var SOUNDS = {
    // 拍子木「カン」。v=1 は2回目（高い）
    hyoshigi: function (t, v) {
      var f = v ? 1900 : 1500;
      tone('square', f, t, 0.2, 0.002, 0.07);
      tone('sine', f * 1.5, t, 0.15, 0.002, 0.05);
      tone('sine', f * 0.5, t, 0.12, 0.002, 0.09);           // 木の胴鳴り
      noise(t, 0.3, 0.001, 0.03, 'highpass', 3000);
    },
    // 突進「シュッ」。v=プレイヤー（2人の音を少し変える）
    dash: function (t, p) {
      var f = vary(p === 1 ? 2700 : 3300, 0.12);
      noise(t, 0.32, 0.004, 0.1, 'bandpass', f, 650, 1.3);
      noise(t, 0.12, 0.01, 0.14, 'lowpass', 900, 300, 0.7);  // 低い風切り
    },
    // 衝突「ゴンッ／カコン」。v=攻撃力。木の胴の2つの共鳴＋クリック
    clash: function (t, atk) {
      var k = Math.min(1, (atk || 500) / 1100), f = vary(220 - 70 * k, 0.08);
      tone('sine', f, t, 0.45 + 0.35 * k, 0.002, 0.16 + 0.12 * k, f * 0.45);
      tone('sine', f * 2.76, t, 0.16 + 0.1 * k, 0.001, 0.06, f * 2.2);
      noise(t, 0.35 + 0.3 * k, 0.001, 0.045, 'lowpass', 2600);
      if (k > 0.85) {   // 強い一撃は「ドゴンッ」: 低いうなり
        tone('sine', 62, t, 0.6, 0.004, 0.38, 42);
        noise(t, 0.25, 0.002, 0.18, 'lowpass', 300, 120, 1);
      }
    },
    // 相打ち「ガキィン」: 少しずらした2音＋金属の響き
    tie: function (t) {
      tone('square', 880, t, 0.1, 0.002, 0.22);
      tone('square', 932, t + 0.01, 0.08, 0.002, 0.2);
      tone('sine', 1870, t, 0.08, 0.001, 0.32, 1840);
      tone('sine', 2650, t, 0.05, 0.001, 0.25);
      noise(t, 0.25, 0.001, 0.04, 'highpass', 2000);
    },
    // 俵のブレーキ「ギギッ」
    brake: function (t) { tone('sawtooth', vary(100, 0.2), t, 0.05, 0.005, 0.06); noise(t, 0.05, 0.005, 0.05, 'bandpass', 600, 400, 3); },
    // 残った！（観客の「おおっ」）
    save: function (t) {
      crowd(t, 0.22, 0.12, 0.6, 0);
      tone('sine', 180, t, 0.05, 0.1, 0.4, 230);
    },
    // 土俵際スロー（観客が息をのむ「おぉ…」）
    gasp: function (t) { noise(t, 0.12, 0.08, 0.45, 'bandpass', 900, 500, 2.2); },
    // 場外「ひゅ〜…」。着地の「ポテッ」は fx が LAND_DELAY_MS 後に 'land' で鳴らす
    // （オンラインで巻き戻して場外でなくなったときに、ポテッだけ鳴り残らないように分けてある）
    out: function (t) {
      tone('sine', 1400, t, 0.12, 0.02, 0.5, 350);
      tone('sine', 1405, t, 0.05, 0.02, 0.5, 352);            // 少しずらして口笛らしく
    },
    // 畳に落ちた「ポテッ」
    land: function (t) {
      tone('sine', 120, t, 0.5, 0.003, 0.12, 70);
      noise(t, 0.22, 0.002, 0.08, 'lowpass', 800);
    },
    // 決まり手の判子「ドン」
    stamp: function (t) { taiko(t, 0.8, 92, 0.38); noise(t, 0.2, 0.001, 0.03, 'bandpass', 1800, null, 2); },
    // 歓声。v=1 は優勝（長く大きく）
    cheer: function (t, v) { crowd(t, v ? 0.2 : 0.13, 0.15, v ? 1.6 : 0.9, v ? 18 : 8); },
    // 優勝「ドンドンドン」＋歓声
    win: function (t) {
      for (var i = 0; i < 3; i++) taiko(t + i * 0.22, 0.7, 95, 0.26);
      taiko(t + 0.7, 0.85, 80, 0.5);
      crowd(t + 0.6, 0.18, 0.2, 1.4, 16);
    },
    // ボタン「コッ」
    click: function (t) { tone('triangle', 900, t, 0.15, 0.001, 0.04, 600); noise(t, 0.08, 0.001, 0.015, 'bandpass', 2500, null, 3); },
    // オンライン: 相手が入室
    join: function (t) { SOUNDS.hyoshigi(t, 1); crowd(t + 0.08, 0.1, 0.08, 0.3, 0); },
    // オンライン: 切断「ポスッ」
    disconnect: function (t) { tone('sine', 300, t, 0.3, 0.005, 0.25, 120); },
    // 土俵が縮む区間の太鼓の拍
    beat: function (t) { taiko(t, 0.3, 110, 0.13); },
    // 「土俵が せまくなるぞ！」「大詰め！」の太鼓のロール
    rumble: function (t) {
      for (var i = 0; i < 6; i++) taiko(t + i * 0.07, 0.12 + i * 0.03, 100, 0.12);
      taiko(t + 0.45, 0.5, 85, 0.3);
    },
    // 気合い・背水の突進（赤い輪）「ハッ」
    kiai: function (t) { tone('triangle', 520, t, 0.12, 0.005, 0.15, 780); noise(t, 0.1, 0.005, 0.07, 'bandpass', 1400, 900, 2); }
  };

  function play(name, v) {
    if (!ctx || !master || muted) return;
    var fn = SOUNDS[name];
    if (!fn) return;
    var nowMs = ctx.currentTime * 1000;
    if (MIN_GAP_MS[name] && lastPlayed[name] !== undefined && nowMs - lastPlayed[name] < MIN_GAP_MS[name]) return;
    lastPlayed[name] = nowMs;
    try { fn(ctx.currentTime + 0.005, v); } catch (e) { /* 音が出なくても遊べる */ }
  }

  // =====================================================================
  // BGM（祭り囃子ふうの短いループを、その場で合成して鳴らす）
  // fx.js が毎フレーム bgm(盛り上がり 0〜3) を呼ぶ。0 なら止める。ミュート・BGM オフでも止まる
  // =====================================================================
  var BGM_BPM = [0, 108, 124, 140];        // 盛り上がりごとのテンポ（8分音符 = 1ステップ）
  var BGM_LOOKAHEAD = 0.15;                // 何秒先まで予約するか
  // 陽音階（D E G A B）。0 は休み
  var N = { D4: 293.66, E4: 329.63, G4: 392.0, A4: 440.0, B4: 493.88, D5: 587.33, E5: 659.26 };
  var BGM_MELODY = [
    [N.D5, 0, N.B4, N.A4, 0, N.G4, N.A4, 0, N.B4, 0, N.A4, N.G4, N.E4, 0, N.G4, 0],
    [N.D5, 0, N.E5, N.D5, 0, N.B4, N.A4, 0, N.G4, 0, N.A4, N.B4, N.A4, 0, 0, 0]
  ];
  var BGM_DON = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0];   // 太鼓「ドン　　ドドン」
  var BGM_KA  = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0];   // 太鼓のふち「カッ」
  var bgm = { enabled: true, level: 0, nextT: 0, step: 0, bar: 0 };

  function setBgm(on) { bgm.enabled = !!on; if (!on) bgmStop(); }
  function bgmStop() { bgm.level = 0; }
  function bgmPlaying() { return bgm.level > 0; }
  function bgmUpdate(level) {
    if (!ctx || !bgmBus || muted || !bgm.enabled || ctx.state !== 'running') level = 0;
    if (level <= 0) { bgm.level = 0; return; }
    var now = ctx.currentTime;
    if (bgm.level === 0 || bgm.nextT < now - 0.2) { bgm.nextT = now + 0.06; bgm.step = 0; bgm.bar = 0; }   // 鳴らし始め・タブから戻ったとき
    bgm.level = level;
    var stepDur = 60 / BGM_BPM[level] / 2;
    var count = 0;
    while (bgm.nextT < now + BGM_LOOKAHEAD && count < 8) {
      bgmStep(bgm.step, bgm.bar, bgm.nextT, level);
      bgm.nextT += stepDur;
      bgm.step = (bgm.step + 1) % 16;
      if (bgm.step === 0) bgm.bar++;
      count++;
    }
  }
  function bgmStep(s, bar, t, level) {
    try {
      if (BGM_DON[s] || (level >= 3 && s % 4 === 2)) taiko(t, s === 0 ? 0.5 : 0.36, 72, 0.2, bgmBus);
      if (BGM_KA[s]) noise(t, 0.12, 0.001, 0.025, 'bandpass', 2200, null, 3, bgmBus);
      var note = BGM_MELODY[bar % 2][s];
      if (note) pluck(level >= 2 ? note * 1.0595 : note, t, 0.12, 0.28, bgmBus);   // 縮み始めたら半音上げて焦らせる
      if (level >= 2 && s % 2 === 1) noise(t, 0.04, 0.001, 0.02, 'highpass', 6000, null, 1, bgmBus);   // 鉦（かね）の刻み
    } catch (e) { /* 音が出なくても遊べる */ }
  }

  KS.Audio = { unlock: unlock, play: play, setMuted: setMuted, setVolume: setVolume, isMuted: isMuted, SOUNDS: SOUNDS,
    bgm: bgmUpdate, setBgm: setBgm, bgmPlaying: bgmPlaying };
})(typeof window !== 'undefined' ? window : globalThis);
