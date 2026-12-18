/*
 * audio.js — 効果音（Web Audio だけで合成）。呼び出しは SV.Audio.play('名前') だけ
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley;
  var ctx = null, master = null, noise = null, muted = false;
  var VOLUME = 0.5;

  function unlock() {
    try {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : VOLUME; master.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noise.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* 次の操作で */ }); }
    } catch (e) { ctx = null; }
  }
  function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : VOLUME; }

  function env(len, vol, at) {
    var g = ctx.createGain(), t = ctx.currentTime + (at || 0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(master); return g;
  }
  function tone(type, f0, f1, len, vol, at) {
    var o = ctx.createOscillator(), t = ctx.currentTime + (at || 0);
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    o.connect(env(len, vol, at)); o.start(t); o.stop(t + len + 0.02);
  }
  function hiss(filter, freq, len, vol, at) {
    var b = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime + (at || 0);
    b.buffer = noise; f.type = filter; f.frequency.value = freq;
    b.connect(f); f.connect(env(len, vol, at)); b.start(t); b.stop(t + len + 0.02);
  }

  var SOUNDS = {
    serve: function () { tone('sine', 260, 140, 0.12, 0.5); hiss('lowpass', 900, 0.08, 0.3); },
    passA: function () { tone('sine', 620, 780, 0.16, 0.5); tone('sine', 1240, 1560, 0.22, 0.2, 0.02); },
    passB: function () { tone('sine', 420, 360, 0.14, 0.5); },
    passC: function () { tone('triangle', 200, 110, 0.16, 0.6); hiss('lowpass', 500, 0.1, 0.3); },
    toss: function () { tone('sine', 540, 640, 0.06, 0.35); },
    spike: function () { hiss('highpass', 1200, 0.09, 0.8); tone('square', 240, 70, 0.1, 0.4); },
    weak: function () { tone('sine', 300, 220, 0.1, 0.4); },
    feint: function () { hiss('bandpass', 700, 0.14, 0.4); tone('sine', 500, 260, 0.14, 0.2); },
    stuff: function () { tone('sine', 150, 45, 0.3, 1); hiss('lowpass', 700, 0.18, 0.8); },
    touch: function () { hiss('bandpass', 1500, 0.06, 0.5); tone('sine', 340, 300, 0.08, 0.3); },
    whiff: function () { hiss('bandpass', 500, 0.12, 0.3); },
    jump: function () { tone('sine', 200, 320, 0.06, 0.12); },
    bump: function () { tone('square', 130, 70, 0.14, 0.4); tone('square', 110, 60, 0.14, 0.4, 0.06); },
    floor: function () { tone('sine', 120, 50, 0.16, 0.7); },
    whistle: function () { tone('square', 2300, 2350, 0.2, 0.1, 0.28); tone('square', 2420, 2390, 0.2, 0.08, 0.28); },
    over: function () { for (var i = 0; i < 3; i++) tone('square', 2300, 2350, i === 2 ? 0.5 : 0.14, 0.1, i * 0.24); },
    ui: function () { tone('sine', 600, 800, 0.06, 0.25); }
  };
  function play(name) { if (ctx && !muted && SOUNDS[name]) { try { SOUNDS[name](); } catch (e) { /* 音が出なくても続ける */ } } }

  SV.Audio = { unlock: unlock, play: play, setMuted: setMuted, isMuted: function () { return muted; } };
})(window);
