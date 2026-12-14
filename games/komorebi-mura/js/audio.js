/* こもれび村：音（Web Audio だけで作る。音楽・しぜんの音・効果音・住民の声） */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, ac = null, out, mus, amb, sfx, rev, muted = false, musicOn = true, N = {}, noiseBuf, st = { hour: 10, season: 0, rain: 0, sea: 0, fest: false, dry: 0, snow: 0, shop: false }, next = 0, beat = 0, sec = 0;
  try { muted = localStorage.getItem('komorebi-mute') === '1'; musicOn = localStorage.getItem('komorebi-music') !== '0'; } catch (e) { }
  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; } var C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C();
    out = ac.createGain(); var cp = ac.createDynamicsCompressor(); cp.threshold.value = -16; cp.ratio.value = 4; out.connect(cp); cp.connect(ac.destination); out.gain.value = muted ? 0 : .9;
    mus = ac.createGain(); mus.gain.value = musicOn ? .5 : 0; amb = ac.createGain(); amb.gain.value = .8; sfx = ac.createGain(); sfx.gain.value = .85;
    var soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 5200; soft.Q.value = .4;      // 効果音の かたい高音を まるくする
    rev = ac.createConvolver(); var L = ac.sampleRate * 2.2 | 0, b = ac.createBuffer(2, L, ac.sampleRate); for (var c = 0; c < 2; c++) { var d = b.getChannelData(c); for (var i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); } rev.buffer = b; var rg = ac.createGain(); rg.gain.value = .22; rev.connect(rg); rg.connect(out);
    mus.connect(out); mus.connect(rev); amb.connect(out); sfx.connect(soft); soft.connect(out); var s2 = ac.createGain(); s2.gain.value = .35; soft.connect(s2); s2.connect(rev);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); var n = noiseBuf.getChannelData(0); for (i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    N.sea = loop('lowpass', 420, .7); N.wind = loop('bandpass', 700, .5); N.rain = loop('highpass', 2600, .4); next = ac.currentTime + .3;
  }
  function loop(type, f, q) { var s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(amb); s.start(0, Math.random() * 2); return { g: g, f: fl }; }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function tone(m, t, d, v, type, dest, a, slide) { var o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(hz(m), t); if (slide) o.frequency.exponentialRampToValueAtTime(hz(m + slide), t + d); a = a || .005; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + Math.max(d, a + .02)); o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + d + .05); }
  function hiss(t, d, v, f, type, q, f2, dest) { var s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; fl.type = type || 'bandpass'; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + d); fl.Q.value = q || 1; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(fl); fl.connect(g); g.connect(dest || sfx); s.start(t, Math.random() * 2); s.stop(t + d + .05); }
  // 楽器：木琴・親指ピアノ・オルゴール・ウクレレ・オカリナ・やわらかい和音
  function marimba(m, t, v) { tone(m, t, .55, v, 'sine', mus); tone(m + 24, t, .10, v * .3, 'sine', mus); }
  function kalimba(m, t, v) { tone(m, t, 1.0, v, 'sine', mus, .003); tone(m + 12, t, .35, v * .22, 'triangle', mus, .003); tone(m + 29, t, .06, v * .16, 'sine', mus, .002); }
  function box(m, t, v) { tone(m, t, 1.8, v, 'sine', mus); tone(m + 12, t, .8, v * .28, 'triangle', mus); tone(m + 31, t, .2, v * .10, 'sine', mus); }
  function uke(m, t, v) { tone(m, t, .42, v, 'triangle', mus, .004); tone(m + 12, t, .16, v * .35, 'sine', mus, .003); }
  function ocarina(m, t, d, v) { var o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), g2 = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.frequency.setValueAtTime(hz(m - .35), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + .07); o2.type = 'triangle'; o2.frequency.value = hz(m); g2.gain.value = .16; l.frequency.value = 4.8; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(hz(m) * .006, t + Math.min(.4, d)); l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .06); g.gain.setTargetAtTime(v * .75, t + .08, .2); g.gain.setTargetAtTime(0, t + d * .88, .05); o.connect(g); o2.connect(g2); g2.connect(g); g.connect(mus); [o, o2, l].forEach(function (q) { q.start(t); q.stop(t + d + .35); }); }
  function pad(m, t, d, v) { var o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.value = 680; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .35); g.gain.linearRampToValueAtTime(0, t + d * 1.12); o.connect(g); g.connect(f); f.connect(mus); o.start(t); o.stop(t + d * 1.15); }
  // 曲：8小節（1小節＝8分音符8こ）。数字はドからの高さ、- はのばす。C は和音の名前
  var CH = { C: [0, 4, 7], Dm: [2, 5, 9], Em: [4, 7, 11], F: [5, 9, 12], G: [7, 11, 14], Am: [9, 12, 16] };
  function tune(c, m) { return { c: c.split(' '), m: m.split('|').map(function (b) { return b.trim().split(/ +/).map(function (x) { return x === '-' ? null : +x; }); }) }; }
  var TUNES = {
    village: [
      tune('C Am F G C Em Dm C', '4 - 7 - 9 - 7 - | 4 - 0 - 2 4 - - | 5 - 9 - 12 - 9 - | 7 - - - - - 2 4 | 4 - 7 - 9 - 7 - | 11 - 7 - 4 - 7 - | 9 - 7 5 4 - 2 - | 0 - - - - - - -'),
      tune('F G Em Am Dm G C C', '9 - 12 - 9 7 - - | 7 - 11 - 7 5 - - | 4 5 7 - 11 - 7 - | 9 - - - - 7 9 - | 5 - 9 - 5 4 - - | 2 4 5 - 7 - 11 - | 12 - 7 - 4 - 2 - | 0 - - - - - - -'),
      tune('C F C G Am F G C', '7 - - 9 7 - 4 - | 5 - - 4 5 - 9 - | 7 - - 4 2 - 0 - | 2 - - - - - - - | 0 - 4 - 9 - 7 - | 5 - 9 - 12 - 9 - | 7 - 5 - 4 - 2 - | 0 - - - - - - -'),
      tune('C C F C Am Dm G C', '0 2 4 - 7 - 4 - | 7 - - - 4 - - - | 9 - 9 7 5 - 9 - | 7 - - - - - - - | 12 - 11 9 7 - 4 - | 5 - 4 - 2 - 5 - | 4 - 2 - 7 - 2 - | 0 - - - - - - -')],
    desert: [tune('Dm Dm F G Dm F C Dm', '2 - 9 - 7 5 7 - | 5 - 2 - - - 0 2 | 5 - 7 - 9 - 12 - | 11 - - 7 9 - - - | 14 - 12 - 9 - 7 - | 5 7 9 - 5 - 2 - | 0 - 2 - 5 - 4 - | 2 - - - - - - -')],
    snow: [tune('F Em Dm C F G Dm C', '12 - - 11 9 - - - | 11 - - 7 4 - - - | 9 - - 5 2 - 4 - | 7 - - - - - - - | 12 - - 14 16 - - - | 14 - - 11 7 - - - | 9 - 7 - 5 - 2 - | 4 - - - - - - -')],
    night: [tune('C Am F G C Em F C', '7 - - - 4 - - - | 9 - - - 4 - - - | 5 - - - 0 - - - | 2 - - - - - - - | 7 - - - 12 - - - | 11 - - - 7 - - - | 9 - 5 - 4 - 2 - | 0 - - - - - - -')],
    shop: [tune('C Am Dm G C Am G C', '0 - 4 7 - 4 9 - | 7 - 4 - - - - - | 5 - 9 12 - 9 7 - | 5 - 2 - - - - - | 4 - 7 11 - 7 12 - | 9 - 7 - 4 - - - | 5 4 2 - 7 - 11 - | 12 - - - 7 - 12 -')],
    fest: [tune('Am Am C Am Am F G Am', '9 - 9 12 - 14 12 9 | 7 - 9 - - - 4 7 | 9 - 9 12 - 14 16 14 | 12 - 9 - - - - - | 16 - 14 12 - 9 12 - | 9 - 7 - 4 - 7 - | 7 9 12 - 14 - 12 - | 9 - - - 9 - 9 -')] };
  var BPM = { village: 86, desert: 80, snow: 66, night: 58, shop: 104, fest: 120 }, KEY = [60, 62, 57, 60], BARS = 8, place = '', cur = null, round = 0;
  function where() { return st.fest ? 'fest' : st.shop ? 'shop' : st.snow > .5 ? 'snow' : st.dry > .5 ? 'desert' : st.hour > 20.5 || st.hour < 5.5 ? 'night' : 'village'; }
  function newTune() { var l = TUNES[place], n = l.length > 1 ? l.filter(function (q) { return q !== cur; }) : l; cur = U.pick(n); }
  function lenOf(bar, i) { var n = 1, f = cur.m[bar]; while (i + n < 8 && f[i + n] === null) n++; return n; }
  // 1回目は ひとりで、2回目は 重ねて、3回目は 伴奏だけ（しぜんの音を聞く時間）
  function music() {
    if (!musicOn || muted) { next = ac.currentTime + .1; return; } if (next < ac.currentTime - .5) next = ac.currentTime + .05;
    while (next < ac.currentTime + .35) {
      var w = where(); if (w !== place && (beat % 8 === 0 || w === 'shop' || place === 'shop')) { place = w; beat = round = 0; newTune(); if (w !== 'shop') next += .5; }
      var i = beat % 8, bar = Math.floor(beat / 8) % BARS; if (beat && beat % (BARS * 8) === 0) { round++; if (round % 3 === 0) newTune(); }
      var part = place === 'shop' || place === 'fest' ? 1 : round % 3, e = 60 / (BPM[place] * (st.rain > .5 ? .88 : 1)) / 2, k = place === 'village' ? KEY[st.season] : 60, ch = CH[cur.c[bar]], n = cur.m[bar][i], t = next + (i % 2 ? e * (place === 'night' || place === 'snow' ? 0 : .16) : 0), d = n === null ? 0 : e * lenOf(bar, i) * .95;
      if (i === 0 && place !== 'fest') ch.forEach(function (c) { pad(k + c - (c > 9 ? 12 : 0), t, e * 8, .042); }); if (n !== null && part === 2 && place !== 'night') n = null;
      if (place === 'village') {
        if (i === 0 || i === 4) tone(k + ch[i ? 2 : 0] - 24, t, .9, .17, 'sine', mus, .015); if (i % 2 || i === 2 || i === 6) uke(k + ch[[0, 2, 1, 2, 0, 1, 2, 1][i]] - (ch[2] > 12 ? 12 : 0), t, .055); if (i % 2) hiss(t, .035, .018, 6000, 'bandpass', 1, 0, mus);
        if (n !== null) { if (part) ocarina(k + 12 + n, t, d, .10); kalimba(k + 12 + n, t, part ? .06 : .15); }
      } else if (place === 'desert') {
        if (i === 0 || i === 3 || i === 6) tone(43, t, .18, i ? .12 : .20, 'sine', mus, .003, -7); if (i === 2 || i === 5 || i === 7) tone(64, t, .06, .045, 'sine', mus, .002, -5); if (i === 1 || i === 4) uke(k + ch[i === 1 ? 1 : 2] - 12, t, .07); if (n !== null) { kalimba(k + n, t, .15); if (part) ocarina(k + 12 + n, t, d, .055); }
      } else if (place === 'snow') { if (i === 0 || i === 3 || i === 6) box(k + ch[i / 3] + (i ? 0 : -12), t, .05); if (n !== null) box(k + 12 + n, t, .10); if (i === 4 && bar % 4 === 3) [24, 28, 31].forEach(function (q, j) { tone(k + 12 + q, t + j * .12, 1, .014, 'sine', mus); }); }
      else if (place === 'night') { if (i === 2 || i === 6) marimba(k + ch[i === 2 ? 1 : 2] - 12, t, .04); if (n !== null) box(k + 12 + n, t, .085); }
      else if (place === 'shop') { if (i % 4 === 0) tone(k + ch[i ? 2 : 0] - 24, t, .3, .18, 'sine', mus, .01); if (i % 4 === 2) ch.forEach(function (c, j) { uke(k + c - (c > 11 ? 12 : 0), t + j * .012, .05); }); if (i % 2) hiss(t, .03, .022, 6000, 'bandpass', 1, 0, mus); if (n !== null) marimba(k + 12 + n, t, .15); }
      else { if (i % 2 === 0) tone(40, t, .18, i % 4 ? .18 : .30, 'sine', mus, .002, -12); if (i === 3 || i === 7) tone(76, t, .05, .05, 'triangle', mus, .002, -4); if (i % 4 === 2) uke(k + ch[1] - 12, t, .06); if (n !== null) { ocarina(k + 12 + n, t, d, .11); marimba(k + n, t, .10); } }
      next += e; beat++;
    }
  }
  function ambience() {
    var t = ac.currentTime, night = st.hour > 19.5 || st.hour < 5, set = function (n, v) { n.g.gain.setTargetAtTime(v, t, .8); };
    set(N.sea, (.018 + st.sea * .11) * (1 + Math.sin(t * .55) * .45)); set(N.wind, .008 + Math.sin(t * .21) * .004 + st.rain * .015 + (st.dry + st.snow) * (.010 + Math.sin(t * .37) * .008)); N.wind.f.frequency.setTargetAtTime(700 - st.dry * 280 + st.snow * 260, t, 1);
    if (st.snow > .5 && Math.random() < .03) tone(U.pick([96, 98, 100, 103, 105]), t, 1.4, .010, 'sine', amb, .01); set(N.rain, st.season === 3 ? 0 : st.rain * .07);
    if (!night && st.rain < .3 && st.season !== 3 && st.dry < .5 && Math.random() < .055) { var m = 90 + Math.random() * 10, n = 2 + Math.random() * 4 | 0, v = .012 + Math.random() * .02; for (var i = 0; i < n; i++) tone(m + (i % 2 ? 3 : 0) + Math.random(), t + i * .11, .08, v, 'sine', amb, .01, Math.random() < .5 ? 4 : -4); }
    if (night && st.season !== 3 && st.rain < .3 && Math.random() < .16) for (i = 0; i < 4; i++) tone(101 + (st.season === 2 ? 2 : 0), t + i * .055, .04, .010, 'sine', amb, .005);
    if (!night && st.season === 1 && st.rain < .2 && Math.random() < .012) for (i = 0; i < 22; i++) hiss(t + i * .06, .05, .012 * Math.sin(i / 22 * 3.1), 5200, 'bandpass', 9, 0, amb);
  }
  function frame(dt, s) { if (!ac) return; Object.assign(st, s); sec += dt; music(); if (sec > .2) { sec = 0; ambience(); } }
  var last = {};
  function play(n, p) {
    var i;
    if (!ac || muted) return; var t = ac.currentTime + .004; if (last[n] && t - last[n] < .035) return; last[n] = t; p = p || 0;
    switch (n) {
      case 'chop': tone(64 + Math.random() * 3, t, .10, .34, 'sine', sfx, .002, -5); tone(76, t, .05, .12, 'triangle', sfx, .002, -6); hiss(t, .05, .20, 1100, 'bandpass', 1.2, 500); break;
      case 'tree': hiss(t, .7, .28, 1500, 'lowpass', .5, 300); tone(45, t + .35, .3, .4, 'sine', sfx, .006, -8); [72, 76, 79].forEach(function (m, i) { tone(m, t + .45 + i * .07, .3, .07, 'sine'); }); break;
      case 'pick': tone(81 + Math.random() * 4, t, .16, .15, 'sine', sfx, .002); tone(62, t, .08, .26, 'sine', sfx, .002, -7); hiss(t, .04, .18, 2400, 'bandpass', 1.5); break;
      case 'dig': hiss(t, .12, .34, 650, 'lowpass', 1, 260); tone(55 + Math.random() * 3, t, .09, .20, 'sine', sfx, .003, -6); break; case 'grass': hiss(t, .16, .32, 4200, 'bandpass', .8, 2200); break;
      case 'put': tone(67 + p, t, .10, .26, 'sine', sfx, .002, 5); tone(55 + p, t, .06, .16, 'sine', sfx, .002, -4); hiss(t, .03, .10, 1300); break; case 'putsoft': hiss(t, .09, .3, 900, 'lowpass'); tone(67, t, .07, .12, 'sine'); break;
      case 'remove': tone(66, t, .12, .22, 'triangle', sfx, .002, -9); hiss(t, .07, .2, 1000); break; case 'pop': tone(72 + p, t, .10, .16, 'sine', sfx, .002, 7); break;
      case 'swing': hiss(t, .14, .28, 1500, 'bandpass', .9, 3600); break; case 'hit': hiss(t, .06, .28, 900, 'bandpass', 1, 400); tone(62 + p, t, .13, .40, 'sine', sfx, .002, -12); tone(74 + p, t, .06, .10, 'triangle', sfx, .002, -8); break;
      case 'hurt': tone(58, t, .20, .34, 'triangle', sfx, .004, -9); hiss(t, .10, .2, 500, 'lowpass'); break; case 'down': tone(64, t, .30, .22, 'triangle', sfx, .004, -20); hiss(t + .05, .35, .25, 1400, 'bandpass', .7, 300); tone(86, t + .12, .22, .10, 'sine', sfx, .005, 7); break;
      case 'foe': tone(41 + p, t, .55, .13, 'triangle', sfx, .12, -3); tone(47 + p, t + .08, .45, .06, 'sine', sfx, .12, -4); break; case 'bow': tone(70, t, .10, .24, 'triangle', sfx, .002, -18); hiss(t, .12, .25, 2600, 'bandpass', 1, 900); break; case 'orb': tone(84, t, .25, .10, 'sine', sfx, .005, -9); break;
      case 'ko': [64, 60, 55, 48].forEach(function (m, i) { tone(m, t + i * .16, .4, .2, 'triangle'); }); break; case 'craft': tone(79, t, .12, .2, 'triangle', sfx, .002); tone(86, t + .09, .22, .16, 'triangle', sfx, .002); hiss(t, .05, .3, 2400, 'bandpass', 1.5); break; case 'eat': hiss(t, .05, .16, 1500, 'bandpass', 2); hiss(t + .13, .05, .16, 1300, 'bandpass', 2); vox(70, t + .28, .16, 'ん', 2, .2, sfx, 'ま', 3); break;
      case 'star': [84, 88, 91, 96, 100].forEach(function (m, i) { tone(m, t + i * .06, .8, .09, 'sine'); }); break; case 'night': [45, 48, 52].forEach(function (m, i) { tone(m, t + i * .28, 1.4, .13, 'triangle', sfx, .15); }); break; case 'boss': [38, 39, 38, 33].forEach(function (m, i) { tone(m, t + i * .34, .7, .26, 'triangle', sfx, .05); }); break;
      case 'coin': tone(88, t, .16, .14, 'sine', sfx, .002); tone(95, t + .07, .4, .13, 'sine', sfx, .002); tone(107, t + .07, .12, .03, 'sine', sfx, .002); break; case 'mix': [72, 76, 79, 84, 88, 91].forEach(function (m, i) { tone(m, t + i * .07, .5, .13, 'triangle'); tone(m + 12, t + i * .07 + .03, .4, .05, 'sine'); }); break; case 'fizz': hiss(t, .4, .25, 900, 'lowpass', 1, 200); tone(50, t, .3, .12, 'sine', sfx, .01, -5); break;
      case 'moo': vox(50 + p, t, .75, 'う', 0, .34, amb, 'お', -2); break; case 'cluck': for (i = 0; i < 3; i++) vox(76 + p + (i === 2 ? 3 : 0), t + i * .12, i === 2 ? .12 : .07, 'こ', 1, .18, amb); break; case 'neigh': for (i = 0; i < 6; i++) vox(70 + p - i * .8 + (i % 2 ? 1.5 : 0), t + i * .075, .09, 'い', 3, .16, amb); break; case 'clop': hiss(t, .04, .22, 1500, 'bandpass', 3); tone(62 + p, t, .04, .12, 'triangle', sfx, .002, -6); break;
      case 'no': tone(64, t, .10, .18, 'sine', sfx, .004, -2); tone(59, t + .10, .16, .18, 'sine', sfx, .004, -2); break; case 'click': tone(79, t, .07, .12, 'sine'); tone(91, t, .03, .03, 'sine'); break; case 'open': tone(67, t, .08, .13, 'sine'); tone(74, t + .06, .12, .13, 'sine'); break; case 'close': tone(74, t, .07, .10, 'sine'); tone(67, t + .05, .10, .10, 'sine'); break;
      case 'gain': tone(79 + p, t, .12, .12, 'sine'); tone(84 + p, t + .06, .18, .12, 'sine'); break; case 'heart': tone(76 + p, t, .16, .12, 'sine'); tone(83 + p, t + .08, .3, .12, 'sine'); break;
      case 'done': [0, 4, 7, 12, 16].forEach(function (k, i) { tone(67 + k, t + i * .08, .5, .17, 'triangle'); tone(79 + k, t + i * .08, .3, .05, 'sine'); }); break;
      case 'wish': [0, 7, 4, 12].forEach(function (k, i) { tone(72 + k, t + i * .1, .5, .16, 'sine'); tone(84 + k, t + i * .1, .25, .05, 'triangle'); }); break;
      case 'level': [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach(function (k, i) { tone(60 + k, t + i * .11, .7, .18, 'triangle'); tone(72 + k, t + i * .11, .5, .09, 'sine'); }); [0, 4, 7].forEach(function (k) { tone(72 + k, t + 1.05, 1.8, .13, 'triangle', sfx, .05); }); break;
      case 'boat': tone(50, t, 1.2, .20, 'triangle', rev, .12); tone(57, t, 1.2, .15, 'triangle', rev, .12); tone(50, t, 1.2, .08, 'sine', sfx, .12); break; case 'arrive': [0, 4, 7, 11, 12].forEach(function (k, i) { tone(72 + k, t + i * .07, .35, .13, 'sine'); }); break;
      case 'cast': hiss(t, .28, .25, 1200, 'bandpass', 2, 3600); break; case 'plop': tone(74, t, .14, .3, 'sine', sfx, .002, -14); hiss(t, .12, .18, 1500); break; case 'nibble': tone(80, t, .06, .12, 'sine', sfx, .002, -5); break; case 'bite': hiss(t, .25, .25, 900, 'lowpass', 1, 2400); tone(86, t, .10, .20, 'triangle'); tone(91, t + .12, .14, .20, 'triangle'); break;
      case 'step': hiss(t, .045, .10 + Math.random() * .03, p === 1 ? 2200 : p === 2 ? 1500 : 800, 'bandpass', 1.3); break; case 'jump': tone(62, t, .12, .09, 'sine', sfx, .004, 9); break; case 'splash': hiss(t, .4, .35, 1100, 'lowpass', .8, 3000); break;
      case 'fire': tone(40, t, .25, .4, 'sine', sfx, .002, -12); for (var i = 0; i < 9; i++) hiss(t + .05 + Math.random() * .7, .05, .10, 3000 + Math.random() * 3000, 'bandpass', 2); break; case 'launch': tone(74, t, .9, .05, 'sine', sfx, .05, 14); break; case 'sleep': [12, 7, 4, 0].forEach(function (k, i) { tone(67 + k, t + i * .22, .9, .12, 'sine'); }); break;
      case 'photo': hiss(t, .04, .4, 3500, 'highpass'); hiss(t + .09, .05, .3, 2500, 'highpass'); break;
    }
  }
  // 住民の声：「ほにょほにょ」。文字の母音に合わせて 口の形（2つの共鳴）を動かす。性格で 高さ・速さ・ゆれ方が変わる
  var VO = { 'あ': [880, 1450], 'い': [360, 2500], 'う': [400, 1300], 'え': [590, 2150], 'お': [540, 960], 'ん': [300, 1100] }, ROWS = { 'あ': 'あかさたなはまやらわがざだばぱぁゃ', 'い': 'いきしちにひみりぎじぢびぴぃ', 'う': 'うくすつぬふむゆるぐずづぶぷぅゅっ', 'え': 'えけせてねへめれげぜでべぺぇ', 'お': 'おこそとのほもよろをごぞどぼぽぉょ', 'ん': 'ん' }, VOW = {};
  Object.keys(ROWS).forEach(function (v) { ROWS[v].split('').forEach(function (c) { VOW[c] = v; }); });
  function vowel(c) { var n = c.charCodeAt(0); if (n >= 0x30a1 && n <= 0x30f6) c = String.fromCharCode(n - 0x60); return VOW[c] || ['あ', 'お', 'う', 'い', 'お', 'え'][n % 6]; }
  // lead 0:にょ 1:ほ 2:も 3:そのまま
  function vox(m, t, d, c, lead, v, dest, c2, slide) {
    var a = VO[vowel(c)], b = c2 ? VO[vowel(c2)] : a, o = ac.createOscillator(), s = ac.createOscillator(), g = ac.createGain(), env = ac.createGain(), from = lead === 0 ? [300, 2300] : lead === 2 ? [280, 900] : a, on = t + (lead === 1 ? .022 : 0), k = d * .38; o.type = 'sawtooth'; s.type = 'sine';
    [o, s].forEach(function (q) { q.frequency.setValueAtTime(hz(m - 1.2), on); q.frequency.exponentialRampToValueAtTime(hz(m + .5), on + k); q.frequency.exponentialRampToValueAtTime(hz(m + (slide || -.4)), on + d); });
    [0, 1].forEach(function (i) { var f = ac.createBiquadFilter(), fg = ac.createGain(); f.type = 'bandpass'; f.Q.value = i ? 7 : 4.5; f.frequency.setValueAtTime(from[i], on); f.frequency.exponentialRampToValueAtTime(a[i], on + k); f.frequency.linearRampToValueAtTime(b[i], on + d); fg.gain.value = i ? .55 : 1; o.connect(f); f.connect(fg); fg.connect(env); }); g.gain.value = .30; s.connect(g); g.connect(env);
    env.gain.setValueAtTime(0, on); env.gain.linearRampToValueAtTime(v * (lead === 0 || lead === 2 ? .45 : .9), on + .014); env.gain.linearRampToValueAtTime(v, on + k); env.gain.setTargetAtTime(0, on + d * .72, d * .13); env.connect(dest || sfx); if (lead === 1) hiss(t, .04, v * .22, 1700, 'bandpass', .8, 0, dest); o.start(on); s.start(on); o.stop(on + d + .12); s.stop(on + d + .12);
  }
  // 高さ・1音の長さ・ゆれ幅・1秒に出る文字数
  var PERS = { genki: [71, .090, 3.4, 21], non: [61, .150, 1.6, 12], shikkari: [67, .100, 2.0, 18], tereya: [73, .110, 1.6, 14], monoshiri: [57, .125, 2.2, 14], sumashi: [69, .120, 2.8, 16] }, MUTE = /[、。…！？!?ー〜\s「」『』（）・]/, freeT = 0, side = 0;
  function rate(pers) { return (PERS[pers] || PERS.shikkari)[3]; }
  function syllable(pers, line, i, sd, t, v, dest) { var q = PERS[pers] || PERS.shikkari, c = line[i], rest = line.slice(i + 1), end = rest.search(/[。！？!?]/), q2 = end >= 0 && end < 3 && /[？?]/.test(rest[end]), n = c.charCodeAt(0), up = side++ % 2 ? 1 : -1, m = q[0] + (sd % 5) - 2 + up * q[2] * (.35 + (n % 5) * .13) - Math.min(i, 20) * .07 + (q2 ? 4 : 0), d = q[1] * (end >= 0 && end < 2 ? 1.5 : 1); vox(m, t, d, c, [0, 1, 0, 2, 0, 3, 1][(n + i) % 7], v, dest, null, q2 ? 4 : 0); return d; }
  function voice(pers, line, i, sd) { if (!ac || muted || !line[i] || MUTE.test(line[i])) return; var t = ac.currentTime + .004; if (t < freeT) return; freeT = t + syllable(pers, line, i, sd, t, .40, sfx) * .98; }
  // ひとことを まとめてしゃべる（商人のあいさつ・住民どうしの おしゃべり）
  function speak(pers, line, sd, vol, most) { if (!ac || muted) return 0; var t = ac.currentTime + .02, t0 = t; if (!vol && t < freeT - .3) return 0; for (var i = 0, n = 0; i < line.length && n < (most || 14); i += 2) { if (MUTE.test(line[i])) { t += .09; i--; continue; } t += syllable(pers, line, i, sd, t, (vol || 1) * .40, vol ? amb : sfx) * 1.02; n++; } if (!vol) freeT = t; return t - t0; }
  function mute(v) { if (v !== undefined) { muted = v; try { localStorage.setItem('komorebi-mute', v ? '1' : '0'); } catch (e) { } if (ac) out.gain.setTargetAtTime(v ? 0 : .9, ac.currentTime, .05); } return muted; }
  function bgm(v) { if (v !== undefined) { musicOn = v; try { localStorage.setItem('komorebi-music', v ? '1' : '0'); } catch (e) { } if (ac) mus.gain.setTargetAtTime(v ? .5 : 0, ac.currentTime, .2); } return musicOn; }
  function hush(v) { if (ac) { if (v) ac.suspend(); else ac.resume(); } }
  KM.Audio = { start: start, frame: frame, play: play, voice: voice, speak: speak, rate: rate, mute: mute, bgm: bgm, hush: hush };
})();
