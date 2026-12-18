/* ハコサッカー：音。ぜんぶその場で合成する。最初の操作のあとに start() を呼ぶ。 */
(function () {
  'use strict';
  var HS = globalThis.HS, ac, out, noise, engines = [], muted = false, music, step = 0, next = 0, playing = false;
  try { muted = localStorage.getItem('hako-soccer-mute') === '1'; } catch (e) { /* 保存できない環境 */ }
  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    var C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return;
    ac = new C(); var cmp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = muted ? 0 : .8; out.connect(cmp); cmp.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    music = ac.createGain(); music.gain.value = .16; music.connect(out);
  }
  function tone(f0, f1, t, v, type, at, dest) {
    if (!ac) return; var T = at || ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + t); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.0008, T + t);
    o.connect(g); g.connect(dest || out); o.start(T); o.stop(T + t + .02);
  }
  function hiss(f, t, v, q, type, at, dest, f1) {
    if (!ac) return; var T = at || ac.currentTime, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; b.type = type || 'bandpass'; b.Q.value = q || 1;
    b.frequency.setValueAtTime(f, T); if (f1) b.frequency.exponentialRampToValueAtTime(f1, T + t); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.0008, T + t);
    s.connect(b); b.connect(g); g.connect(dest || out); s.start(T, Math.random()); s.stop(T + t + .02);
  }
  // 歓声：ざわめきをゆっくり盛り上げて、しずめる
  function crowd(v, t) {
    if (!ac) return; var T = ac.currentTime;
    [500, 900, 1500].forEach(function (f, i) { var s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; s.playbackRate.value = .7 + i * .2; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.4; g.gain.setValueAtTime(.001, T); g.gain.linearRampToValueAtTime(v / (i + 1), T + .35); g.gain.exponentialRampToValueAtTime(.001, T + t); s.connect(b); b.connect(g); g.connect(out); s.start(T, i * .4); s.stop(T + t); });
  }
  function engine(i, speed, burn, th, on) {
    if (!ac) return; var e = engines[i];
    if (!e) {
      e = engines[i] = { o: ac.createOscillator(), o2: ac.createOscillator(), f: ac.createBiquadFilter(), g: ac.createGain(), s: ac.createBufferSource(), sf: ac.createBiquadFilter(), sg: ac.createGain() };
      e.o.type = 'sawtooth'; e.o2.type = 'square'; e.f.type = 'lowpass'; e.g.gain.value = 0; e.o.connect(e.f); e.o2.connect(e.f); e.f.connect(e.g); e.g.connect(out); e.o.start(); e.o2.start();
      e.s.buffer = noise; e.s.loop = true; e.sf.type = 'bandpass'; e.sf.frequency.value = 900; e.sf.Q.value = .6; e.sg.gain.value = 0; e.s.connect(e.sf); e.sf.connect(e.sg); e.sg.connect(out); e.s.start();
    }
    var T = ac.currentTime, f = 48 + speed * 5.2 + (th ? 8 : 0);
    e.o.frequency.setTargetAtTime(f, T, .05); e.o2.frequency.setTargetAtTime(f * .502, T, .05); e.f.frequency.setTargetAtTime(220 + speed * 34, T, .05);
    e.g.gain.setTargetAtTime(on ? .035 + .02 * (th ? 1 : 0) : 0, T, .06); e.sg.gain.setTargetAtTime(on && burn ? .16 : 0, T, .04); e.sf.frequency.setTargetAtTime(700 + speed * 30, T, .05);
  }
  function quiet() { for (var i = 0; i < engines.length; i++) if (engines[i]) engine(i, 0, false, false, false); }
  var FX = {
    hit: function (s) { var v = Math.min(1, .25 + s / 40); tone(170 + s * 2, 52, .22, .7 * v, 'sine'); hiss(1500 + s * 50, .09, .5 * v, .8); if (s > 22) { tone(70, 34, .45, .6); hiss(400, .3, .4, .5, 'lowpass'); } },
    bounce: function (s) { tone(130, 60, .14, Math.min(.4, s / 60)); }, land: function (s) { hiss(260, .12, Math.min(.35, s / 40), .7, 'lowpass'); tone(90, 45, .1, Math.min(.3, s / 40)); },
    jump: function () { tone(210, 430, .13, .13, 'triangle'); hiss(1200, .1, .10, 1); }, flip: function () { hiss(700, .3, .22, 1.4, 'bandpass', 0, 0, 2600); tone(260, 620, .2, .09, 'triangle'); },
    pad: function (big) { tone(big ? 520 : 700, big ? 1040 : 930, .16, .11, 'triangle'); if (big) tone(780, 1560, .25, .10, 'triangle', ac && ac.currentTime + .07); },
    bump: function (s) { hiss(900, .16, .5, .6); tone(120, 50, .2, Math.min(.6, s / 30), 'square'); },
    count: function () { tone(440, 440, .18, .2, 'triangle'); }, go: function () { tone(880, 880, .45, .24, 'triangle'); crowd(.10, 1.6); }, tick: function () { tone(990, 990, .07, .13, 'square'); },
    goal: function () { tone(90, 26, 1.1, .95); hiss(1800, 1.0, .6, .4, 'lowpass', 0, 0, 120); crowd(.42, 4.2); if (ac) [523, 659, 784, 1047].forEach(function (f, i) { tone(f, f, .35, .14, 'triangle', ac.currentTime + .25 + i * .11); }); },
    save: function () { tone(660, 1320, .18, .16, 'triangle'); crowd(.26, 1.8); }, mod: function () { if (ac) [392, 523, 659, 880, 1175].forEach(function (f, i) { tone(f, f * 1.02, .16, .13, 'square', ac.currentTime + i * .06); }); hiss(500, .6, .16, 1.2, 'bandpass', 0, 0, 5000); },
    over: function () { hiss(2600, .7, .16, 9); tone(2350, 2300, .7, .10, 'square'); crowd(.3, 4); }, sudden: function () { tone(300, 900, .8, .16, 'sawtooth'); }, ui: function () { tone(620, 880, .08, .12, 'triangle'); }
  };
  // 音楽：4小節のくり返し
  var ROOT = [45, 41, 48, 43], LEAD = [0, 7, 12, 7, 15, 12, 7, 3, 0, 7, 12, 14, 15, 14, 12, 7], MAJ = [0, 1, 1, 1];
  function hz(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function tickMusic() {
    if (!ac || !playing) return; if (next < ac.currentTime - .5) next = ac.currentTime + .05;
    while (next < ac.currentTime + .15) {
      var i = step % 16, bar = (step >> 4) % 4, r = ROOT[bar], n = LEAD[(i + bar * 3) % 16]; if (MAJ[bar] && n % 12 === 3) n++;
      if (i % 4 === 0) { tone(150, 42, .16, .9, 'sine', next, music); } if (i % 8 === 4) hiss(1900, .13, .5, .7, 'bandpass', next, music); if (i % 2) hiss(8000, .04, .22, 1, 'highpass', next, music);
      if (i % 4 === 2 || i % 8 === 7) tone(hz(r), hz(r), .2, .5, 'sawtooth', next, music);
      if ((step >> 6) % 2 === 0 ? i % 2 === 0 : i % 3 === 0) tone(hz(r + 24 + n), hz(r + 24 + n), .18, .20, 'triangle', next, music);
      step++; next += 60 / 132 / 4;
    }
  }
  HS.Audio = { start: start, fx: function (n, a) { if (ac && FX[n]) FX[n](a); }, engine: engine, quiet: quiet, tick: tickMusic, music: function (on) { playing = on; },
    mute: function () { muted = !muted; if (out) out.gain.value = muted ? 0 : .8; try { localStorage.setItem('hako-soccer-mute', muted ? '1' : '0'); } catch (e) { /* 保存できない環境 */ } return muted; }, isMuted: function () { return muted; } };
})();
