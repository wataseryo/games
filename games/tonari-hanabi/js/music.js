/*
 * music.js — お囃子。すべてオリジナル。4拍子8小節のくり返し。町ごとに節・楽器・速さが違う。
 *   Music.update()           毎フレーム呼ぶ。0.1秒先までの音を予約する
 *   Music.choose(名前)        曲を選ぶ（町の id、'boss'、'general'）
 *   Music.set(場面, 段)       場面 'menu' | 'match' | 'off'、段 0〜4（楽器が重なり、速くなる）
 *   Music.tense(on)          残り1組：大太鼓を強く
 * 【artist へ】旋律は TUNES、楽器は LEADS・PARTS、速さは TEMPO を書き替えればよい。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const Snd = TH.Audio;
  const TEMPO = [112, 118, 124, 130, 138], MENU_TEMPO = 84, AHEAD = 0.1;
  const STEPS = 64;                           // 8分音符 × 8小節
  // 音階（ラを 1 とした高さの比）
  const SCALES = {
    yo: [1, 1.189, 1.335, 1.498, 1.782],      // ラ ド レ ミ ソ（民謡）
    miyako: [1, 1.059, 1.335, 1.498, 1.587],  // しっとり
    ritsu: [1, 1.122, 1.335, 1.498, 1.682],   // おごそか
    ryu: [1, 1.26, 1.335, 1.498, 1.888]       // 南の風
  };
  /*
   * 曲。m＝8分音符ごとの音（0〜4＝音階、5〜9＝1オクターブ上、.＝休み、-＝のばす。8つ×8小節）
   * lead＝主役の楽器（LEADS）、fast＝速さの足し引き、base＝ラの高さ、small・big・gong＝16拍の型、echo＝4つ遅れてこだまする
   */
  const TUNES = {
    river: { m: '3-432-0. 2-3210.. 3-45432. 32120--. 5-456-5. 43453-2. 34321-23 21010--.' },
    market: { m: '5.5.654. 5.4.345. 3.3.543. 23432.0. 5.5.678. 7.6.546. 54323.45 32012.0.', lead: 'shami', fast: 8, small: '1011101111101011' },                        // 朝市：せかせか三味線
    slope: { m: '9876543. 5.4.3-.. 8765432. 4.3.2-.. 0123456. 7.6.5-.. 6543210. 0.1.0-..', lead: 'wood', fast: 2, small: '1001001010010010' },                         // 坂：ころころ木琴
    temple: { m: '0---2--. 3---2--. 4---3-2- 0-----.. 5---4--. 3-2-3--. 2---1-0- 0-----..', lead: 'flute', scale: 'miyako', base: 392, fast: -14, small: '1000000010000000', bell: 16 },   // 山寺：鐘と笛
    mirror: { m: '3-5.4-.. 3-5.4-.. 6-5.3-.. 6-5.3-.. 2-3.5-.. 2-3.5-.. 4-3.2-0. 4-3.2-0.', lead: 'koto', scale: 'miyako', fast: -6, echo: true, small: '1000100010001000' },                // 水鏡：こだまする琴
    drum: { m: '0.00..2. 0.00..3. 5.55.43. 2-.20-.. 0.00..2. 0.00..4. 565.432. 0-0.0-..', lead: 'shami', base: 392, fast: 4, small: '1110111011101111', big: '1001001010010110', early: true },   // 太鼓：はじめから大太鼓
    light: { m: '0-..2-.. 3--.2-.. 4-..3-.. 2-----.. 5-..4-.. 6--.5-.. 4-3-2-1- 0-----..', lead: 'koto', scale: 'ritsu', fast: -10, wake: 18, small: '1000101010001010' },                        // 灯台：子守歌→夜ふけに急ぐ
    wind: { m: '02345-.. 53420-.. 13567-.. 75431-.. 24686-.. 64235-.. 5432-3-1 0----...', lead: 'flute', scale: 'ryu', fast: 4, small: '1010110010101100' },                                      // 風見：南の風
    capital: { m: '5654345. 7876567. 9-8765-4 3456789. 8-765-43 5434210. 2345678- 9-.9.9-.', lead: 'shami', fast: 8, small: '1011101110111111', big: '1000101010001010', both: true },            // 都：笛と三味線
    boss: { m: '0.0.2.0. 3-.2.0.. 0.0.2.3. 4-.3.2.. 5-4-3-2- 3-2-0-.. 0.2.3.5. 4-3-0-..', lead: 'reed', scale: 'miyako', base: 330, big: '1001001010010010', early: true },                       // 親玉
    general: { m: '0-0.3-2. 0-0.4-3. 5-5.7-6. 5-4-3-2- 0-0.3-2. 5-5.8-7. 9-8-7-5- 3-2-0-..', lead: 'reed', scale: 'miyako', base: 330, fast: 8, small: '1011101110111011', big: '1001001010011011', early: true, both: true }   // 総大将
  };
  const BASE = 440, SMALL = '1011101010111011', BIG = '1000001010000010', GONG = '0010001000100110', RUSH = '1111111111111111';
  Object.keys(TUNES).forEach(function (k) {
    const q = TUNES[k];
    q.notes = q.m.replace(/ /g, '').split('').map(function (c) { return c === '.' ? -1 : c === '-' ? -2 : +c; });
  });
  let scene = 'off', level = 0, nowLevel = 0, step = 0, nextAt = 0, tense = false, tune = TUNES.river, nowBeat = 0.27;

  function pitch(n) { return (tune.base || BASE) * SCALES[tune.scale || 'yo'][n % 5] * (n >= 5 ? 2 : 1); }
  function noteAt(i) { return tune.notes[(i + STEPS) % STEPS]; }
  function lengthAt(i) { let len = 1; while (noteAt(i + len) === -2) len++; return len; }
  function voice(t, dur, v) {
    const c = Snd.context(), g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(Snd.musicBus());
    return g;
  }
  function osc(type, f0, f1, t, dur, v) {
    const c = Snd.context(), o = c.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(voice(t, dur, v)); o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(type, f, t, dur, v) {
    const c = Snd.context(), s = c.createBufferSource(), q = c.createBiquadFilter();
    s.buffer = Snd.noiseBuffer(); q.type = type; q.frequency.value = f;
    s.connect(q); q.connect(voice(t, dur, v)); s.start(t, (step % 7) * 0.1, dur + 0.05);
  }
  // 主役の楽器。f＝高さ、d＝長さ（秒）、v＝音量
  const LEADS = {
    flute: function (f, t, d, v) { osc('sine', f * 1.02, f, t, d, v); osc('triangle', f * 2, f * 2, t, d * 0.75, v * 0.18); },
    shami: function (f, t, d, v) { osc('sawtooth', f / 2 * 1.01, f / 2, t, 0.22, v * 0.5); osc('triangle', f, f, t, 0.16, v * 0.7); hiss('highpass', 2500, t, 0.02, v * 0.5); },
    koto: function (f, t, d, v) { osc('triangle', f, f, t, Math.max(0.5, d), v); osc('sine', f * 2, f * 2, t, 0.3, v * 0.25); },
    wood: function (f, t, d, v) { osc('sine', f, f, t, 0.18, v * 1.1); osc('sine', f * 4, f * 3.9, t, 0.05, v * 0.3); },
    reed: function (f, t, d, v) { osc('square', f, f, t, d, v * 0.3); osc('triangle', f / 2, f / 2, t, d, v * 0.7); }
  };
  function beats(pattern) { return pattern[step % 16] === '1'; }
  const PARTS = {
    lead: function (t, beat, v, name) {
      const n = noteAt(step);
      if (n >= 0) LEADS[name](pitch(n), t, beat * lengthAt(step) * 0.95, v);
      const e = tune.echo ? noteAt(step - 4) : -1;                            // こだま
      if (e >= 0) LEADS[name](pitch(e) / 2, t, beat * lengthAt(step - 4) * 0.95, v * 0.45);
    },
    bass: function (t, beat) { if (step % 8 === 0) osc('triangle', pitch(0) / 2, pitch(0) / 2, t, beat * 3, 0.05); else if (step % 8 === 4) osc('triangle', pitch(3) / 4, pitch(3) / 4, t, beat * 3, 0.04); },
    bell: function (t) { if (step % 2 === 0) osc('sine', 2637, 2637, t, 0.12, 0.016); },
    temple: function (t) { osc('sine', 147, 146, t, 2.4, 0.16); osc('sine', 392, 390, t, 1.6, 0.04); },                                  // 寺の鐘
    small: function (t) { if (beats(level >= 4 ? RUSH : tune.small || SMALL)) { osc('triangle', 330, 200, t, 0.08, step % 2 ? 0.05 : 0.08); hiss('bandpass', 1800, t, 0.04, 0.06); } },   // 小太鼓
    big: function (t) { if (beats(tune.big || BIG)) { osc('sine', 105, 52, t, 0.32, tense ? 0.4 : 0.26); hiss('lowpass', 300, t, 0.06, 0.1); } },                                                   // 大太鼓
    gong: function (t) { if (beats(GONG)) { osc('square', 1480, 1470, t, 0.07, 0.022); osc('sine', 2960, 2950, t, 0.12, 0.016); } },   // 鉦
    insects: function (t) { if (step % 8 === 0) for (let i = 0; i < 4; i++) osc('sine', 4200, 4200, t + i * 0.06, 0.04, 0.008); }
  };
  function playStep(t, beat) {
    if (scene === 'menu') { if (step < 32) PARTS.lead(t, beat, 0.045, 'flute'); PARTS.insects(t); return; }
    const lead = tune.lead || 'flute';
    PARTS.lead(t, beat, 0.06, lead); PARTS.bass(t, beat);
    if (tune.bell) { if (step % tune.bell === 0) PARTS.temple(t); } else PARTS.bell(t);
    if (tune.both || level >= 4) PARTS.lead(t, beat, 0.03, lead === 'flute' ? 'shami' : 'flute');   // 終盤は笛と三味線が重なる
    if (level >= 1) PARTS.small(t);
    if (level >= 2 || tense || tune.early) PARTS.big(t);
    if (level >= 3) PARTS.gong(t);
  }
  function tempo() {
    if (scene === 'menu') return MENU_TEMPO;
    return TEMPO[nowLevel] + (tune.wake && nowLevel >= 2 ? tune.wake : tune.fast || 0) + (tense ? 6 : 0);
  }
  function update() {
    if (scene === 'off' || !Snd.ready()) { nextAt = 0; return; }
    const c = Snd.context();
    if (nextAt < c.currentTime - 0.3) nextAt = c.currentTime + 0.05;   // 止まっていたら、いまから
    while (nextAt < c.currentTime + AHEAD) {
      if (step % 8 === 0) nowLevel = level;                            // 速さは小節の頭で変える
      if (step % 8 === 0) nowBeat = 30 / tempo();
      const beat = nowBeat;
      playStep(nextAt, beat);
      nextAt += beat; step = (step + 1) % STEPS;
    }
  }
  function set(name, n) {
    if (name !== scene) { scene = name; step = 0; nextAt = 0; tense = false; }
    level = Math.max(0, Math.min(4, n || 0));
  }
  // 曲を選ぶ（TUNES の名前＝町の id。なければ川辺の曲）。変わったら頭から
  function choose(name) {
    const q = TUNES[name] || TUNES.river;
    if (q === tune) return;
    tune = q; step = 0; nextAt = 0;
  }
  TH.Music = { update: update, set: set, choose: choose, tense: function (on) { tense = on; } };
})(window);
