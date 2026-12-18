/*
 * audio.js — 音（Web Audio だけで合成）
 *   play('名前', 左右 -1〜1) / hang('mine'|'theirs'|'') / wind(強さ 0〜1, 左右)
 * 出口は2つ：hall（体育館の音。滞空中はこもる）と clear（心音・打撃。いつもはっきり）
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley;
  var ctx = null, master = null, hall = null, low = null, clear = null, verb = null, noise = null, murmur = null, windGain = null, windBand = null, windPan = null;
  var muted = false, VOLUME = 0.6, OPEN_HZ = 18000, MUFFLED_HZ = 300;

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC(); build();
      }
      if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* 次の操作で */ }); }
    } catch (e) { ctx = null; }
  }
  function build() {
    var i, d, sr = ctx.sampleRate;
    master = ctx.createGain(); master.gain.value = muted ? 0 : VOLUME;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    master.connect(comp); comp.connect(ctx.destination);
    low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = OPEN_HZ; low.connect(master);
    hall = ctx.createGain(); hall.connect(low);
    clear = ctx.createGain(); clear.connect(master);
    noise = ctx.createBuffer(1, sr, sr); d = noise.getChannelData(0);
    for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 体育館の残響
    var imp = ctx.createBuffer(2, Math.round(sr * 0.9), sr);
    for (var c = 0; c < 2; c++) { d = imp.getChannelData(c); for (i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    verb = ctx.createConvolver(); verb.buffer = imp; var vg = ctx.createGain(); vg.gain.value = 0.22; verb.connect(vg); vg.connect(low);
    // ざわめき
    var br = ctx.createBuffer(1, sr * 4, sr), acc = 0; d = br.getChannelData(0);
    for (i = 0; i < d.length; i++) { acc = acc * 0.985 + (Math.random() * 2 - 1) * 0.05; d[i] = acc * (0.8 + 0.2 * Math.sin(i / sr * 1.57)); }
    var b = ctx.createBufferSource(); b.buffer = br; b.loop = true; murmur = ctx.createGain(); murmur.gain.value = 0.10;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.5; b.connect(bp); bp.connect(murmur); murmur.connect(low); b.start();
    // 風切り（鳴らしっぱなしで音量だけ変える）
    var w = ctx.createBufferSource(); w.buffer = noise; w.loop = true; windBand = ctx.createBiquadFilter(); windBand.type = 'bandpass'; windBand.Q.value = 1.4; windBand.frequency.value = 400;
    windGain = ctx.createGain(); windGain.gain.value = 0; w.connect(windBand); windBand.connect(windGain);
    if (ctx.createStereoPanner) { windPan = ctx.createStereoPanner(); windGain.connect(windPan); windPan.connect(clear); } else windGain.connect(clear);
    w.start();
  }
  function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : VOLUME; }
  function glide(param, v, sec) { param.cancelScheduledValues(ctx.currentTime); param.setTargetAtTime(v, ctx.currentTime, sec); }

  // ---- 部品 ----
  var out = null;   // いま鳴らす先（play が左右の位置に合わせて作る）
  function env(len, vol, at, atk) {
    var g = ctx.createGain(), t = ctx.currentTime + (at || 0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (atk || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out); return g;
  }
  function tone(type, f0, f1, len, vol, at, atk) {
    var o = ctx.createOscillator(), t = ctx.currentTime + (at || 0);
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    o.connect(env(len, vol, at, atk)); o.start(t); o.stop(t + len + 0.02);
  }
  function hiss(filter, freq, len, vol, at, q, f1) {
    var b = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime + (at || 0);
    b.buffer = noise; f.type = filter; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + len);
    if (q) f.Q.value = q;
    b.loop = true; b.connect(f); f.connect(env(len, vol, at)); b.start(t, Math.random() * 0.5); b.stop(t + len + 0.02);
  }
  var VOWEL = { o: [450, 900], a: [800, 1200], i: [300, 2300], u: [330, 1100], e: [500, 1900] };
  /** 仲間の声（母音をつないだ雰囲気だけ） */
  function voice(seq, len, vol, pitch) {
    var o = ctx.createOscillator(), t = ctx.currentTime, g = env(len, vol, 0, 0.03), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), i;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * 1.15, t); o.frequency.linearRampToValueAtTime(pitch * 0.9, t + len);
    f1.type = f2.type = 'bandpass'; f1.Q.value = 5; f2.Q.value = 8;
    for (i = 0; i < seq.length; i++) { var v = VOWEL[seq[i]], at = t + len * i / seq.length; f1.frequency.setTargetAtTime(v[0], at, 0.03); f2.frequency.setTargetAtTime(v[1], at, 0.03); }
    o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); o.start(t); o.stop(t + len + 0.02);
  }
  function roar(len, vol) { hiss('bandpass', 700, len, vol, 0, 0.6, 1100); hiss('bandpass', 1500, len * 0.8, vol * 0.5, 0.03, 0.8); for (var i = 0; i < 4; i++) tone('sawtooth', 300 + i * 47, 340 + i * 60, len * 0.6, vol * 0.025, i * 0.03, 0.1); }
  function slap(v) { hiss('highpass', 1500, 0.07, 0.9 * v); hiss('bandpass', 900, 0.11, 0.9 * v, 0, 0.8); tone('square', 330, 70, 0.10, 0.42 * v); tone('sine', 170, 50, 0.20, 0.9 * v); }
  function thud(v, at) { tone('sine', 130, 42, 0.26, 0.9 * v, at); hiss('lowpass', 420, 0.14, 0.6 * v, at); }
  function whistle(len, at) { tone('square', 2300, 2360, len, 0.06, at); tone('square', 2430, 2390, len, 0.05, at); }

  var SOUNDS = {
    ui: function () { tone('sine', 620, 840, 0.06, 0.25); },
    whistle: function () { whistle(0.34); hiss('bandpass', 2400, 0.34, 0.05, 0, 4); },
    over: function () { for (var i = 0; i < 3; i++) whistle(i === 2 ? 0.7 : 0.18, i * 0.28); },
    serve: function () { slap(0.45); },
    passA: function () { tone('sine', 300, 180, 0.12, 0.8); tone('triangle', 760, 620, 0.10, 0.35); hiss('lowpass', 1400, 0.04, 0.4); },
    passB: function () { tone('sine', 240, 150, 0.12, 0.8); hiss('lowpass', 900, 0.05, 0.4); },
    passC: function () { hiss('bandpass', 1300, 0.09, 0.9); tone('square', 210, 90, 0.10, 0.35); },
    set: function () { tone('sine', 520, 600, 0.05, 0.25); hiss('bandpass', 1800, 0.03, 0.12); },
    spike: function () { slap(1.15); thud(0.5, 0.01); },
    soft: function () { slap(0.35); },
    feint: function () { tone('sine', 380, 300, 0.07, 0.35); hiss('lowpass', 900, 0.04, 0.2); },
    stuff: function () { slap(0.8); tone('sine', 140, 38, 0.36, 1.2); hiss('lowpass', 600, 0.22, 0.9); },
    touch: function () { hiss('bandpass', 1500, 0.06, 0.6); tone('sine', 300, 220, 0.08, 0.35); },
    floor: function () { thud(1); hiss('highpass', 2600, 0.03, 0.2); },
    floorSoft: function () { thud(0.35); },
    step: function () { tone('sine', 110, 60, 0.07, 0.5); hiss('lowpass', 700, 0.05, 0.25); },
    jump: function () { tone('sine', 120, 50, 0.16, 0.8); hiss('bandpass', 3000, 0.09, 0.12, 0, 9, 3800); },
    squeak: function () { tone('sine', 2100, 2700, 0.07, 0.05); },
    heart: function () { tone('sine', 66, 40, 0.16, 1.1); tone('sine', 60, 38, 0.18, 0.8, 0.17); },
    breath: function () { hiss('bandpass', 900, 0.5, 0.10, 0, 1.2, 1700); },
    cheer: function () { roar(1.5, 0.5); },
    sigh: function () { hiss('bandpass', 520, 0.9, 0.22, 0, 0.8, 260); },
    vNice: function () { voice('aiu', 0.36, 0.30, 190); },
    vOrai: function () { voice('oai', 0.34, 0.22, 170); },
    vCover: function () { voice('aa', 0.30, 0.28, 200); }
  };
  var DRY = { heart: 1, spike: 1, stuff: 1, ui: 1 };
  function play(name, pan) {
    if (!ctx || muted || !SOUNDS[name]) return;
    try {
      out = ctx.createGain();
      var node = out;
      if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(p); node = p; }
      node.connect(DRY[name] ? clear : hall);
      if (name !== 'heart' && name !== 'ui') node.connect(verb);
      SOUNDS[name]();
    } catch (e) { /* 音が出なくても続ける */ }
  }
  /** 滞空の音の切替 */
  function hang(mode) {
    if (!ctx) return;
    glide(low.frequency, mode === 'mine' ? MUFFLED_HZ : mode === 'theirs' ? 1600 : OPEN_HZ, mode ? 0.04 : 0.008);
    glide(murmur.gain, mode ? 0.04 : 0.10, 0.05);
  }
  function wind(v, pan) {
    if (!ctx) return;
    glide(windGain.gain, v * 0.55, 0.02); windBand.frequency.setTargetAtTime(350 + 1500 * v, ctx.currentTime, 0.02);
    if (windPan) windPan.pan.value = Math.max(-1, Math.min(1, pan || 0));
  }

  MV.Audio = { unlock: unlock, play: play, hang: hang, wind: wind, setMuted: setMuted };
})(window);
