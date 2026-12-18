/* 丑三つ運送：音（Web Audio でその場で合成） */
(function () {
  'use strict';
  var US = globalThis.US, VOL = 0.8, ac, out, drone, chase, noiseBuf, mute = false;
  function start() {
    if (ac) { ac.resume(); return; }
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C(); out = ac.createGain(); out.gain.value = mute ? 0 : VOL;
    var cp = ac.createDynamicsCompressor(); out.connect(cp); cp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 低いうなりと、すきま風
    drone = ac.createGain(); drone.gain.value = 0; drone.connect(out);
    [41, 43.6, 61.4].forEach(function (f) { var o = ac.createOscillator(), l = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = 140; o.connect(l); l.connect(drone); o.start(); });
    var n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    n.buffer = noiseBuf; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 3; g.gain.value = .25; n.connect(bp); bp.connect(g); g.connect(drone); n.start();
    lfo.frequency.value = .09; lg.gain.value = 160; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
    chase = ac.createGain(); chase.gain.value = 0; chase.connect(out);
  }
  function chain(vol, pan) {
    var g = ac.createGain(); g.gain.value = vol;
    if (ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); p.connect(out); } else g.connect(out);
    return g;
  }
  function tone(f, f2, t, vol, type, pan, dl, to) {
    var o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + (dl || 0), h;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), n + t);
    g.gain.setValueAtTime(.0001, n); g.gain.linearRampToValueAtTime(1, n + Math.min(.015, t / 4)); g.gain.exponentialRampToValueAtTime(.001, n + t);
    o.connect(g);
    if (to) { h = ac.createGain(); h.gain.value = vol; h.connect(to); } else h = chain(vol, pan);
    g.connect(h); o.start(n); o.stop(n + t + .02);
  }
  function hiss(f, q, t, vol, pan, dl) {
    var s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), n = ac.currentTime + (dl || 0);
    s.buffer = noiseBuf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(1, n); g.gain.exponentialRampToValueAtTime(.001, n + t);
    s.connect(b); b.connect(g); g.connect(chain(vol, pan)); s.start(n, Math.random()); s.stop(n + t + .02);
  }
  var FX = {
    step: function (e) { hiss(e.run ? 260 : 180, 2, .09, e.run ? .5 : .28); if (Math.random() < .12) tone(330 + Math.random() * 200, 420 + Math.random() * 150, .22, .03, 'sawtooth'); },
    dollstep: function (e, v, p) { tone(900, 500, .05, .35 * v, 'square', p); hiss(1400, 4, .05, .5 * v, p, .06); },
    onistep: function (e, v, p) { tone(58, 30, .3, 1.2 * v, 'sine', p); hiss(110, 1, .2, .8 * v, p); },
    drag: function () { hiss(190, 1.5, .5, .55); hiss(700, 5, .4, .1); },
    grab: function () { hiss(800, 1, .08, .3); tone(220, 300, .1, .15, 'triangle'); },
    drop: function (e) { hiss(e.big ? 120 : 300, 1, .3, e.big ? 1 : .5); tone(e.big ? 80 : 160, 40, .25, .5); },
    deliver: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, f, .5, .16, 'triangle', 0, i * .09); }); },
    door: function () { hiss(420, 2, .28, .5); tone(120, 70, .15, .3, 'triangle', 0, .22); },
    laugh: function (e, v, p) { for (var i = 0; i < 4; i++) tone(820 - i * 50, 640 - i * 50, .16, .22 * Math.max(.25, v), 'triangle', p, i * .2); },
    alert: function () { tone(1500, 1480, .7, .06); tone(1590, 1570, .7, .06); },
    seen: function () { tone(190, 180, .5, .14, 'sawtooth'); tone(201, 191, .5, .14, 'sawtooth'); },
    vanish: function () { hiss(2200, 1, .7, .3); tone(700, 90, .8, .12); },
    flick: function () { hiss(3000, 8, .06, .2); hiss(3000, 8, .05, .2, 0, .16); },
    bong: function (e, v, p) { [98, 197, 296, 523].forEach(function (f, i) { tone(f, f * .995, 2.4, .4 / (i + 1), 'sine', p); }); },
    oni: function () { [55, 58.3, 82, 87].forEach(function (f) { tone(f, f * .9, 2.2, .3, 'sawtooth'); }); hiss(300, .7, 1.6, .5); },
    onigone: function () { tone(120, 40, 1.4, .2); },
    caught: function () { [740, 785, 1110, 1480, 1570].forEach(function (f) { tone(f, f * .55, 1.1, .17, 'sawtooth'); }); hiss(1600, .6, .9, .7); },
    end: function (e) {
      if (e.why === 'fail') [220, 207, 196, 98].forEach(function (f, i) { tone(f, f, 1.2, .2, 'triangle', 0, i * .35); });
      else [392, 494, 587, 784, 988].forEach(function (f, i) { tone(f, f, 1.4, .14, 'triangle', 0, i * .16); });
    },
    finale: function () { [392, 440, 523, 440, 392].forEach(function (f, i) { tone(f, f, .9, .14, 'sine', 0, i * .4); }); }
  };
  function play(e, vol, pan) { if (ac && FX[e.type]) FX[e.type](e, vol === undefined ? 1 : vol, pan || 0); }
  // 毎フレーム。danger 0〜1：お化けの近さ（心臓の音） oni：追われている
  var RIFF = [0, 0, 3, 0, 1, 0, 6, 5], heart = 0, beat = 0, bn = 0;
  function update(dt, on, danger, oni) {
    if (!ac) return;
    var n = ac.currentTime;
    drone.gain.setTargetAtTime(on ? .16 + danger * .16 : .07, n, .5); chase.gain.setTargetAtTime(on && oni ? 1 : 0, n, .4);
    heart -= dt;
    if (on && danger > .05 && heart <= 0) { heart = 1.15 - danger * .65; tone(62, 40, .16, .8 * danger); tone(52, 34, .2, .6 * danger, 'sine', 0, .18); }
    beat -= dt;
    if (on && oni && beat <= 0) {
      beat = .24;
      var q = RIFF[bn++ % 8];
      tone(55 * Math.pow(2, q / 12), 54, .2, .3, 'sawtooth', 0, 0, chase);
      if (bn % 2) tone(660 * Math.pow(2, (q + (bn % 16 > 7 ? 1 : 0)) / 12), 640, .18, .05, 'square', 0, 0, chase);
      if (bn % 4 === 1) tone(95, 40, .16, .5, 'sine', 0, 0, chase);
    }
  }
  US.Audio = { start: start, play: play, update: update, toggle: function () { mute = !mute; if (out) out.gain.value = mute ? 0 : VOL; return mute; }, get mute() { return mute; } };
})();
