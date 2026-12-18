/*
 * audio.js — 効果音（Web Audio の発振器とノイズだけ）。
 *   Audio.play(名前, 値, { pan: -1〜1, vol: 0〜1 })
 * 【artist へ】音を変えたいときは SOUNDS の中だけ触ればよい。部品は tone（音程）と noise（ざーっ）。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const VOLUME = 0.4;
  const VOICES = 64, SOFT_VOICES = 26;      // 同時に鳴らす音の数の上限／これを超えたら、パラパラと歓声をあきらめる
  const NOISE_SEC = 2, ECHO_SEC = 0.31, ECHO_BACK = 0.38;
  const ECHO = [0, 0, 0.08, 0.4, 0.75];     // 花火の段階ごとの、山びこの強さ
  const SAME_GAP = 0.05;                    // 同じ音を続けて鳴らさない間（下の名前だけ）
  const THIN = { danger: 1, heart: 1, cheer: 1, rain: 1, thunder: 1, arrive: 1, vanish: 1, lamp: 1, rally: 1 };
  let echoBus = null, voices = 0;
  const playedAt = {};
  const STEPS = [0, 0.4, 0.7, 1];           // 設定 0〜3 の音量
  let ctx = null, master = null, seBus = null, musicBus = null, noiseBuf = null, muted = false;
  const vol = { music: 2, se: 3 };
  let out = null;                            // いま鳴らす音の出口（play が決める）

  function unlock() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      const comp = ctx.createDynamicsCompressor();   // 音が重なっても割れないように
      comp.threshold.value = -14; comp.ratio.value = 4;
      const limit = ctx.createDynamicsCompressor();  // 最後の歯止め（音割れ防止）
      limit.threshold.value = -3; limit.ratio.value = 20; limit.knee.value = 0; limit.attack.value = 0.002; limit.release.value = 0.12;
      master = ctx.createGain(); seBus = ctx.createGain(); musicBus = ctx.createGain();
      master.gain.value = muted ? 0 : VOLUME;
      seBus.connect(master); musicBus.connect(master); master.connect(comp); comp.connect(limit); limit.connect(ctx.destination);
      // 山びこ（大玉の「遅れて来る響き」）。低い音だけが、だんだん小さく返ってくる
      echoBus = ctx.createGain();
      const delay = ctx.createDelay(1), low = ctx.createBiquadFilter(), back = ctx.createGain();
      delay.delayTime.value = ECHO_SEC; low.type = 'lowpass'; low.frequency.value = 650; back.gain.value = ECHO_BACK;
      echoBus.connect(delay); delay.connect(low); low.connect(back); back.connect(delay); low.connect(seBus);
      applyVolume();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * NOISE_SEC, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running' && !document.hidden) { const p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
  }
  function applyVolume() { if (!ctx) return; seBus.gain.value = STEPS[vol.se]; musicBus.gain.value = STEPS[vol.music]; }
  function setVolume(music, se) { vol.music = music; vol.se = se; applyVolume(); }
  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : VOLUME, ctx.currentTime, 0.02);
  }
  // 音楽を少しのあいだ小さくする（特大玉のとき）
  function duck(sec) {
    if (!ctx) return;
    const g = musicBus.gain, t = ctx.currentTime, v = STEPS[vol.music];
    g.cancelScheduledValues(t); g.setTargetAtTime(v * 0.25, t, 0.03); g.setTargetAtTime(v, t + sec, 0.1);
  }

  // ---- 部品 ----
  function envelope(t, dur, v, bus) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(bus || out || seBus);
    return g;
  }
  function count(node) { voices++; node.onended = function () { voices--; }; }
  function tone(type, f0, f1, dur, v, delay) {
    if (voices >= VOICES) return;
    const t = ctx.currentTime + (delay || 0), o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(envelope(t, dur, v));
    o.start(t); o.stop(t + dur + 0.02); count(o);
  }
  function noise(filter, f0, f1, dur, v, delay) {
    if (voices >= VOICES) return;
    const t = ctx.currentTime + (delay || 0), src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuf;
    f.type = filter;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(f); f.connect(envelope(t, dur, v));
    src.start(t, Math.random() * 0.3, Math.min(NOISE_SEC - 0.31, dur + 0.02)); count(src);
  }
  // お客さんの「おおー」「あぁ…」（f0 から f1 へすべる、少しずれた何人かの声と、ざわめき）
  function crowd(f0, f1, dur, v, delay) {
    if (voices > SOFT_VOICES) return;
    for (let i = 0; i < 4; i++) { const k = 1 + (i - 1.5) * 0.07; tone('triangle', f0 * k, f1 * k, dur * (0.85 + i * 0.07), v * 0.35, delay + i * 0.03); }
    noise('bandpass', f0 * 2.4, f1 * 2.4, dur, v, delay);
  }
  function chord(type, list, dur, v, gap, delay) { list.forEach(function (f, i) { tone(type, f, f, dur, v, (delay || 0) + i * gap); }); }

  function sparkle(n, t0, gap, v) { for (let i = 0; i < n && voices < SOFT_VOICES; i++) noise('highpass', 3200 + Math.random() * 2600, 6500, 0.03 + Math.random() * 0.03, v * (1 - i / n * 0.7), t0 + i * gap + Math.random() * gap); }   // パラパラ
  // 花火が開く音（添字＝段階、r 秒後に開く）
  const BOOM = [
    null,
    function (r) { tone('sine', 420, 130, 0.11, 0.32, r); noise('bandpass', 1500, 600, 0.07, 0.25, r); },                                  // ポン
    function (r) { tone('sine', 250, 60, 0.26, 0.5, r); noise('lowpass', 2600, 250, 0.2, 0.4, r); sparkle(4, r + 0.15, 0.05, 0.08); },       // パン
    function (r) {                                                                                                                           // ドン、パラパラ
      tone('sine', 140, 36, 0.75, 0.85, r); tone('triangle', 90, 40, 0.3, 0.3, r); noise('lowpass', 3200, 110, 0.55, 0.5, r);
      sparkle(9, r + 0.35, 0.06, 0.14); crowd(250, 340, 0.6, 0.06, r + 0.25);
    },
    function (r) {                                                                                                                           // …ドドン、シャラララ
      tone('sine', 110, 30, 1.0, 0.95, r); noise('lowpass', 4200, 80, 0.8, 0.6, r);
      tone('sine', 82, 25, 1.4, 0.95, r + 0.13); noise('lowpass', 1400, 60, 1.1, 0.4, r + 0.13);
      noise('highpass', 5200, 3600, 1.5, 0.05, r + 0.4); sparkle(16, r + 0.4, 0.08, 0.15); crowd(260, 430, 0.9, 0.09, r + 0.3);
    }
  ];
  const SOUNDS = {
    // 育つほど音階をかけ上がる（1つ目「コト」→ 4つ目はきらきら）
    put: function (level) {
      const up = [392, 523, 659, 784];
      noise('lowpass', 700, 300, 0.05, 0.45); tone('sine', 150, 90, 0.07, 0.3);
      for (let i = Math.max(0, level - 2); i < level; i++) tone('triangle', up[i], up[i], 0.14, 0.32, (i - Math.max(0, level - 2)) * 0.06);
      if (level >= 3) chord('sine', [1047, 1319], 0.25, 0.1, 0.06, 0.1);
      if (level >= 4) { chord('sine', [1568, 2093, 2637], 0.35, 0.09, 0.07, 0.2); tone('sine', 98, 98, 0.4, 0.25); }
    },
    fire: function (level) {
      const r = TH.Fx.RISE[level];
      tone('square', 180, 90, 0.05, 0.12); noise('lowpass', 1200, 200, 0.09, 0.3 + level * 0.08);             // 筒から出る「シュポッ」
      tone('sine', 620 + level * 60, 1500 + level * 260, r, 0.05 + level * 0.02);                             // ヒュー
      if (level >= 3) tone('sine', 640 + level * 60, 1530 + level * 270, r, 0.06, 0.015);
      BOOM[level](r);
    },
    rally: function (hops) { const k = 1 + Math.min(hops, 6) * 0.06; chord('triangle', [988 * k, 1480 * k], 0.35, 0.22, 0.02); tone('sine', 2470 * k, 2440 * k, 0.5, 0.07); noise('bandpass', 1500, 4000, 0.12, 0.3); },   // 打ち返し「カーン」
    vanish: function () { noise('lowpass', 1000, 300, 0.2, 0.35, 0.15); tone('sine', 500, 900, 0.1, 0.08, 0.16); },   // 雲が消える「ぽふっ」
    send: function () { noise('bandpass', 500, 2600, 0.42, 0.28, 0.28); tone('triangle', 330, 1100, 0.42, 0.16, 0.28); },   // 風に乗って「ひゅるる」
    arrive: function (hops) { tone('sawtooth', 150, 80, 0.3, 0.13 + Math.min(hops, 5) * 0.02); noise('lowpass', 700, 150, 0.25, 0.3); tone('triangle', 620, 480, 0.12, 0.12); },
    danger: function () { for (let i = 0; i < 2; i++) { noise('bandpass', 1400, 1100, 0.05, 0.5, i * 0.13); tone('triangle', 720, 640, 0.06, 0.2, i * 0.13); } },   // 木の板を「カッカッ」
    rain: function () { noise('highpass', 3000, 1800, 1.3, 0.2); noise('bandpass', 1800, 900, 0.8, 0.25); crowd(400, 210, 0.7, 0.16, 0.1); },     // ざーっ、「あぁ…」
    cheer: function () { crowd(330, 520, 0.5, 0.16, 0); noise('bandpass', 1200, 2200, 0.5, 0.18, 0.05); chord('triangle', [523, 659, 784], 0.3, 0.1, 0.04); },   // わぁっ
    drum: function () { tone('sine', 120, 50, 0.3, 0.8); noise('lowpass', 500, 120, 0.12, 0.4); },
    heart: function () { tone('sine', 70, 45, 0.16, 0.5); tone('sine', 64, 42, 0.16, 0.35, 0.18); },
    bump: function () { tone('triangle', 880, 700, 0.07, 0.25); },
    boss: function (dmg) { tone('sawtooth', 110, 45, 0.45, Math.min(0.5, 0.3 + dmg * 0.01)); noise('lowpass', 1500, 200, 0.35, 0.5); },
    blocked: function () { tone('square', 1300, 1200, 0.12, 0.12); tone('triangle', 1900, 1800, 0.2, 0.15); },   // 傘に弾かれる「カン！」
    thunder: function () { noise('lowpass', 3000, 60, 0.65, 0.8); tone('sine', 60, 35, 1.2, 0.4); },
    strikeWarn: function () { for (let i = 0; i < 6; i++) noise('highpass', 3000, 4200, 0.06, 0.22, i * 0.1); },
    strike: function () { noise('highpass', 5000, 900, 0.18, 0.7); noise('lowpass', 1500, 60, 0.65, 0.6, 0.1); tone('sine', 70, 30, 1.2, 0.4, 0.15); },
    safe: function () { [660, 880].forEach(function (f, i) { tone('triangle', f, f, 0.18, 0.25, i * 0.09); }); },
    lamp: function () { tone('sine', 520, 780, 0.2, 0.35); },
    shieldOpen: function () { noise('lowpass', 1600, 300, 0.25, 0.6); [523, 659, 880].forEach(function (f, i) { tone('triangle', f, f, 0.25, 0.28, 0.1 + i * 0.09); }); },
    shieldClose: function () { noise('lowpass', 600, 1600, 0.2, 0.5); },
    phase: function () { tone('sawtooth', 80, 160, 0.6, 0.3); noise('lowpass', 300, 2000, 0.6, 0.5); },
    oops: function () { tone('triangle', 500, 300, 0.25, 0.25); },
    tap: function () { tone('triangle', 300, 220, 0.05, 0.14); },                               // 押した瞬間の「コトッ」
    ui: function () { tone('triangle', 660, 880, 0.08, 0.25); },
    count: function () { tone('triangle', 520, 520, 0.12, 0.3); },
    star: function () { tone('triangle', 1047, 1319, 0.25, 0.3); },
    win: function () { chord('triangle', [523, 659, 784, 1047], 0.3, 0.28, 0.12); chord('sine', [1047, 1319, 1568], 0.9, 0.12, 0, 0.5); tone('sine', 110, 50, 0.35, 0.7); tone('sine', 110, 50, 0.4, 0.7, 0.48); crowd(330, 480, 1, 0.14, 0.3); },
    lose: function () { chord('triangle', [440, 392, 330], 0.4, 0.24, 0.2); tone('sine', 165, 160, 0.7, 0.2, 0.4); }
  };
  function ready() { return !!ctx && ctx.state === 'running'; }
  function play(name, arg, opt) {
    if (!ready() || muted || !vol.se) return;
    if (THIN[name]) { if (ctx.currentTime - (playedAt[name] || -1) < SAME_GAP) return; playedAt[name] = ctx.currentTime; }
    out = seBus;
    if (opt) {
      out = ctx.createGain(); out.gain.value = opt.vol === undefined ? 1 : opt.vol;
      if (opt.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = opt.pan; out.connect(p); p.connect(seBus); } else out.connect(seBus);
      if (name === 'fire' && ECHO[arg]) { const e = ctx.createGain(); e.gain.value = ECHO[arg]; out.connect(e); e.connect(echoBus); }
    }
    SOUNDS[name](arg);
    out = null;
  }
  function suspend() { if (ctx && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(function () {}); } }

  TH.Audio = {
    unlock: unlock, wake: function () { if (ctx) unlock(); }, suspend: suspend, setMuted: setMuted, setVolume: setVolume, play: play, ready: ready, duck: duck,
    context: function () { return ctx; }, musicBus: function () { return musicBus; }, noiseBuffer: function () { return noiseBuf; }
  };
})(window);
