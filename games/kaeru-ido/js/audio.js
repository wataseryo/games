/* audio.js — 効果音（Web Audio で合成）。呼び出しは KI.Audio.play('名前') と charge(強さ) だけ */
(function (root) {
  'use strict';
  var KI = root.KI, ctx = null, master = null, noiseBuf = null, muted = false, hum = null, humGain = null;
  var VOLUME = 0.5;

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : VOLUME;
        master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        hum = ctx.createOscillator(); hum.type = 'triangle'; humGain = ctx.createGain(); humGain.gain.value = 0;
        hum.connect(humGain); humGain.connect(master); hum.start();
      }
      if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* 次の操作で再挑戦 */ }); }
    } catch (e) { ctx = null; }
  }
  function setMuted(m) { muted = !!m; if (master) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 0.01); }

  function tone(type, f0, f1, at, dur, vol) {
    var t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(freq, freqEnd, at, dur, vol, type) {
    var t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, dur + 0.05);
  }
  // かえるの声：短い粒を並べる
  function croak(f, at, grains, vol) { for (var i = 0; i < grains; i++) tone('sawtooth', f, f * 1.25, at + i * 0.035, 0.034, vol); }

  var S = {
    charge: function () { tone('sine', 200, 260, 0, 0.1, 0.15); },
    throw: function () { noise(500, 3000, 0, 0.22, 0.35, 'bandpass'); croak(330, 0, 2, 0.1); },
    sync: function () { croak(520, 0, 3, 0.16); croak(660, 0, 3, 0.16); croak(780, 0.13, 5, 0.14); croak(1040, 0.13, 5, 0.12); tone('sine', 1040, 1560, 0.14, 0.4, 0.2); },
    off: function () { croak(150, 0, 4, 0.2); tone('sawtooth', 170, 80, 0.15, 0.4, 0.14); },
    stick: function () { tone('sine', 900, 280, 0, 0.09, 0.4); noise(1800, 500, 0, 0.07, 0.3); },
    early: function () { tone('square', 240, 190, 0, 0.12, 0.1); },
    bonk: function () { noise(900, 200, 0, 0.16, 0.8); tone('square', 180, 60, 0, 0.16, 0.3); tone('sine', 700, 180, 0.2, 0.5, 0.2); },
    slide: function () { tone('sine', 1000, 330, 0, 0.55, 0.18); },
    slip: function () { tone('square', 500, 420, 0, 0.06, 0.08); },
    jerk: function () { tone('sawtooth', 130, 70, 0, 0.3, 0.2); noise(600, 200, 0, 0.25, 0.3); },
    crumble: function () { noise(700, 100, 0, 0.5, 0.8); },
    tired: function () { croak(260, 0, 5, 0.1); },
    dobon: function () { tone('sine', 220, 45, 0, 0.4, 0.8); noise(2500, 300, 0.08, 0.8, 0.8); tone('sine', 300, 700, 0.6, 0.12, 0.2); tone('sine', 400, 900, 0.8, 0.1, 0.15); },
    respawn: function () { croak(300, 0, 2, 0.1); },
    fly: function () { tone('sine', 1320, 1320, 0, 0.12, 0.25); tone('sine', 1760, 1760, 0.09, 0.3, 0.25); },
    auto: function () { tone('square', 660, 330, 0, 0.15, 0.12); },
    clear: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone('triangle', f, f, i * 0.12, 0.35, 0.3); }); croak(520, 0.7, 6, 0.14); croak(780, 0.7, 6, 0.14); },
    timeup: function () { [392, 349, 311, 262].forEach(function (f, i) { tone('triangle', f, f * 0.98, i * 0.22, 0.4, 0.25); }); },
    start: function () { tone('triangle', 523, 523, 0, 0.12, 0.2); tone('triangle', 784, 784, 0.12, 0.25, 0.2); },
    best: function () { tone('triangle', 1047, 1568, 0, 0.3, 0.2); }
  };

  function play(name) {
    if (!ctx || muted || ctx.state !== 'running' || !S[name]) return;
    try { S[name](); } catch (e) { /* 音が出なくても遊べる */ }
  }
  // ため中のうなり。強さ 0〜1、-1 で止める
  function charge(c) {
    if (!ctx) return;
    humGain.gain.setTargetAtTime(c < 0 ? 0 : 0.12, ctx.currentTime, 0.02);
    if (c >= 0) hum.frequency.setTargetAtTime(160 + c * 340, ctx.currentTime, 0.02);
  }
  KI.Audio = { unlock: unlock, play: play, charge: charge, setMuted: setMuted, isMuted: function () { return muted; } };
})(window);
