// はじけ鳳仙花 — 効果音（Web Audio の発振器とノイズだけ）。
// 音を変えたいときは SOUNDS と POP_VOICES の中だけ触ればよい。
(function (root) {
  'use strict';

  const MASTER_VOLUME = 0.35;
  // 連鎖の音の並び: 五音音階（ド・レ・ミ・ソ・ラ）を1段ずつ上がる。どこで止まっても響きがきれい
  const CHAIN_SCALE = [0, 2, 4, 7, 9];
  const POP_BASE_FREQ = 523;   // 1連鎖目のはじけ音（ド）
  const FIFTH_FROM_CHAIN = 7;  // この連鎖以上で5度上の音を重ねる
  const MUTE_KEY = 'hajike-hosenka.muted';
  const POP_DETUNE = 0.012;    // はじけ音の高さを毎回ほんの少しずらす（同じ音の連打で耳が疲れないように）
  const BIG_GROUP = 6;         // この数以上のかたまりは「ぽん」に低い胴鳴りを足す
  const SPARKLE_FROM_CHAIN = 4; // この連鎖以上できらきらを足す
  const CHAIN_MAX_SEMITONES = 24; // 連鎖の音は2オクターブ上がったら頭打ち（耳が痛くならないように）
  const NYQUIST_SAFETY = 0.45;    // 鳴らす高さの上限 = サンプリング周波数 × これ（ナイキスト周波数より下）

  // ---- 環境音（虫の音）。ミュートに従い、別に「切／小／ふつう」を選べる ----
  const AMBIENT_KEY = 'hajike-hosenka.ambient';
  const AMBIENT_LEVELS = [0, 0.5, 1];          // 切 / 小 / ふつう
  const AMBIENT_LEVEL_NAMES = ['切', '小', 'ふつう'];
  const AMBIENT_VOLUME = 0.1;                // ふつうの時の音量（MASTER_VOLUME に掛かる）
  const AMBIENT_GAP_MIN = 3, AMBIENT_GAP_MAX = 7;   // 鳴き声の間（秒）
  const CRICKET_FREQ = 4200;                   // 鈴虫の高さ
  const CRICKET_TREMOLO = 38;                  // 「りーん」の細かい震え（Hz）

  let ctx = null, master = null, noiseBuf = null, ambGain = null;
  let muted = loadMuted();
  let popVoice = 'default';    // はじけ音の音色（花暦で解放: default / mokkin / suzu）
  let ambientLevel = loadAmbient();
  let ambientNext = 1.5, ambientFactor = -1;
  let schedOffset = 0;         // playIn で「何秒後に鳴らすか」を一時的に足す

  function loadMuted() {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
  }
  function loadAmbient() {
    try {
      const v = parseInt(localStorage.getItem(AMBIENT_KEY), 10);
      return v >= 0 && v < AMBIENT_LEVELS.length ? v : 1;
    } catch (e) { return 1; }
  }

  // 最初のユーザー操作で呼ぶ
  function unlock() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { ctx = null; return; }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_VOLUME;
      // 大連鎖で音が重なっても割れないよう、軽くまとめる
      let out = ctx.destination;
      if (ctx.createDynamicsCompressor) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
        comp.attack.value = 0.004; comp.release.value = 0.2;
        comp.connect(ctx.destination);
        out = comp;
      }
      master.connect(out);
      ambGain = ctx.createGain();
      ambGain.gain.value = 0;
      ambGain.connect(master);
      noiseBuf = makeNoise(0.5);
    }
    // suspended だけでなく iOS の interrupted（電話・他アプリの音の後）からも戻す
    if (ctx.state !== 'running' && ctx.resume) {
      try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 次の操作でまた試す */ }
    }
  }

  function makeNoise(sec) {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* 保存できなくても続ける */ }
    if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.02);
  }

  function setPopVoice(name) { popVoice = POP_VOICES[name] ? name : 'default'; }

  // N連鎖目の音の高さ（五音音階で1段ずつ。5段で1オクターブ）
  function chainFreq(chain) {
    const i = Math.max(0, chain - 1);
    const semis = Math.min(CHAIN_MAX_SEMITONES, Math.floor(i / CHAIN_SCALE.length) * 12 + CHAIN_SCALE[i % CHAIN_SCALE.length]);
    return POP_BASE_FREQ * Math.pow(2, semis / 12);
  }

  // 鳴らせる高さに収める（ナイキスト周波数を超えると折り返しの雑音になる）
  function safeFreq(f) { return Math.min(f, ctx.sampleRate * NYQUIST_SAFETY); }

  // ---- 部品 ----
  function tone(type, f0, f1, dur, vol, delay, dest) {
    const t = ctx.currentTime + schedOffset + (delay || 0);
    f0 = safeFreq(f0); f1 = safeFreq(f1);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // ---- 虫の音（鈴虫風: 高い正弦波を細かく震わせて「りーん」）----
  function cricket(delay, dur, freq, pan) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const trem = ctx.createGain();      // 震え（0〜1 を行き来）
    trem.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = CRICKET_TREMOLO + Math.random() * 6;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.5;
    lfo.connect(lfoAmt).connect(trem.gain);
    const env = ctx.createGain();       // 鳴き始め・終わりをやわらかく
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + 0.04);
    env.gain.setValueAtTime(1, t + dur - 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o.connect(trem).connect(env);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(ambGain);
    o.start(t); lfo.start(t);
    o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  }

  function cricketPhrase() {
    const freq = CRICKET_FREQ + (Math.random() * 2 - 1) * 400;
    const pan = (Math.random() * 2 - 1) * 0.6;
    const n = 1 + Math.floor(Math.random() * 3);   // 「りーん、りーん」と1〜3回
    let d = 0;
    for (let i = 0; i < n; i++) {
      const dur = 0.28 + Math.random() * 0.3;
      cricket(d, dur, freq, pan);
      d += dur + 0.1 + Math.random() * 0.08;
    }
  }

  // 毎フレーム呼ぶ。factor: 0 = 鳴らさない（ポーズ中など）、1 = いつもの大きさ
  function updateAmbient(dt, factor) {
    if (!ctx || !ambGain || ctx.state !== 'running') return;
    const level = AMBIENT_LEVELS[ambientLevel] * factor;
    if (level !== ambientFactor) {
      ambientFactor = level;
      ambGain.gain.setTargetAtTime(AMBIENT_VOLUME * level, ctx.currentTime, 0.3);
    }
    if (muted || level <= 0) return;
    ambientNext -= dt;
    if (ambientNext > 0) return;
    ambientNext = AMBIENT_GAP_MIN + Math.random() * (AMBIENT_GAP_MAX - AMBIENT_GAP_MIN);
    cricketPhrase();
  }

  function cycleAmbient() {
    ambientLevel = (ambientLevel + 1) % AMBIENT_LEVELS.length;
    try { localStorage.setItem(AMBIENT_KEY, String(ambientLevel)); } catch (e) { /* 保存できなくても続ける */ }
    ambientFactor = -1;
    ambientNext = 0.2; // 選んだらすぐ聞こえるように
    return ambientLevel;
  }

  function noise(dur, vol, freq, delay) {
    const t = ctx.currentTime + schedOffset + (delay || 0);
    freq = safeFreq(freq);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // ---- はじけ音の音色（f = その連鎖の高さ）----
  const POP_VOICES = {
    default(f) { // 「ぽん！」: 正弦波の高さを急に下げる
      tone('sine', f * 1.6, f, 0.12, 0.28);
      tone('triangle', f * 1.5, f * 1.5, 0.12, 0.12, 0.05);
    },
    mokkin(f) {  // 木琴: 短く乾いた音＋高い倍音
      tone('sine', f, f, 0.16, 0.3);
      tone('sine', f * 4, f * 4, 0.05, 0.08);
    },
    suzu(f) {    // 鈴: 整数倍でない倍音で金属っぽく
      tone('sine', f * 2, f * 2, 0.35, 0.16);
      tone('sine', f * 2 * 2.76, f * 2 * 2.76, 0.22, 0.07);
      tone('sine', f * 2 * 5.4, f * 2 * 5.4, 0.12, 0.04);
    }
  };

  // ---- 効果音の一覧 ----
  const SOUNDS = {
    move()  { tone('square', 330 * (1 + (Math.random() - 0.5) * 0.04), 300, 0.035, 0.045); },
    swap()  { tone('triangle', 620, 930, 0.07, 0.12); tone('sine', 1240, 1400, 0.04, 0.04, 0.03); },
    land()  { tone('sine', 190, 90, 0.11, 0.25); noise(0.03, 0.12, 400); },
    hardDrop() { noise(0.06, 0.12, 2200); noise(0.08, 0.35, 300, 0.04); tone('sine', 150, 60, 0.12, 0.3, 0.04); }, // ひゅっ、とん
    blocked() { tone('sine', 140, 110, 0.05, 0.1); noise(0.02, 0.06, 500); },
    // chain = 何連鎖目か、size = 同時にはじけた実の数
    pop(chain, size) {
      const f = chainFreq(chain) * (1 + (Math.random() * 2 - 1) * POP_DETUNE);
      POP_VOICES[popVoice](f);
      if ((size || 0) >= BIG_GROUP) tone('sine', f / 2, f / 4, 0.18, 0.18); // 大きなかたまりは胴鳴り
      if (chain >= FIFTH_FROM_CHAIN) tone('triangle', f * 1.5, f * 1.5, 0.2, 0.12, 0.02); // 5度上を重ねる
      if (chain >= SPARKLE_FROM_CHAIN) { // 連鎖が伸びるほど、上できらきら
        const n = Math.min(4, chain - SPARKLE_FROM_CHAIN + 2);
        for (let i = 0; i < n; i++) tone('sine', f * 4 * (1 + i * 0.25), f * 4 * (1 + i * 0.25), 0.08, 0.025, 0.08 + i * 0.05);
      }
      const seeds = 3 + Math.min(2, chain - 1);
      for (let i = 0; i < seeds; i++) noise(0.03, 0.15, 3500 + i * 400 + Math.random() * 300, 0.06 + i * 0.045 + Math.random() * 0.015); // ぱちぱち
    },
    chainEnd(chain) { // 上がりきった音から1オクターブ下の短い和音（長い連鎖ほど長く響く）
      const f = chainFreq(chain) / 2;
      const dur = Math.min(0.7, 0.3 + chain * 0.04);
      [1, 1.25, 1.5].forEach((k, i) => tone('triangle', f * k, f * k, dur, 0.07, 0.05 + i * 0.03));
      if (chain >= FIFTH_FROM_CHAIN) tone('sine', f * 2, f * 2, dur, 0.05, 0.14);
    },
    tick() { tone('sine', 1800, 1800, 0.02, 0.03); },  // 結果の数え上げ（ごく小さく）
    wiltPop() { // ゲームオーバー: しおれた実がまとめて小さくはじける（柔らかく）
      for (let i = 0; i < 5; i++) tone('sine', 420 - i * 40, 200 - i * 20, 0.08, 0.06, i * 0.035);
      noise(0.12, 0.08, 900, 0.02);
    },
    crack() { noise(0.05, 0.3, 1200); tone('square', 900, 500, 0.05, 0.05); },
    levelUp() { tone('triangle', 660, 990, 0.12, 0.12); tone('triangle', 990, 990, 0.12, 0.1, 0.1); },
    allClear() {
      [0, 4, 7, 12].forEach((s, i) => tone('triangle', 784 * Math.pow(2, s / 12), 784 * Math.pow(2, s / 12), 0.2, 0.16, i * 0.09));
      for (let i = 0; i < 6; i++) noise(0.04, 0.12, 6000 + i * 300, 0.3 + i * 0.06);
    },
    newRecord() { [0, 4, 7, 12, 16].forEach((s, i) => tone('square', 523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), 0.14, 0.06, i * 0.12)); },
    finish() { [0, 7, 12].forEach((s, i) => tone('triangle', 392 * Math.pow(2, s / 12), 392 * Math.pow(2, s / 12), 0.25, 0.12, i * 0.14)); },
    // 危険の心音: スマホの小さなスピーカーでも聞こえるよう 100〜140Hz に、倍音のある三角波で
    heartbeat() { tone('triangle', 140, 100, 0.11, 0.1); tone('triangle', 130, 95, 0.11, 0.07, 0.17); },
    unlock() { tone('triangle', 880, 1320, 0.15, 0.1); tone('sine', 1760, 1760, 0.2, 0.06, 0.12); },
    select() { tone('triangle', 520, 700, 0.06, 0.1); },
    start() { [0, 4, 7, 12].forEach((s, i) => tone('triangle', 440 * Math.pow(2, s / 12), 440 * Math.pow(2, s / 12), 0.12, 0.14, i * 0.07)); },
    gameover() { [0, -4, -7].forEach((s, i) => tone('triangle', 392 * Math.pow(2, s / 12), 392 * Math.pow(2, s / 12) * 0.97, 0.28, 0.12, i * 0.2)); },
    pause() { tone('sine', 520, 520, 0.06, 0.1); }
  };

  function play(name, arg, arg2) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const fn = SOUNDS[name];
    if (fn) fn(arg, arg2);
  }

  // delay 秒後に鳴らす（AudioContext の時刻で予約するので、フレームの揺れに左右されず絵と揃う）
  function playIn(delay, name, arg, arg2) {
    schedOffset = Math.max(0, delay || 0);
    try { play(name, arg, arg2); } finally { schedOffset = 0; }
  }

  root.HHAudio = {
    unlock: unlock, play: play, playIn: playIn, setMuted: setMuted, setPopVoice: setPopVoice, isMuted: () => muted,
    updateAmbient: updateAmbient, cycleAmbient: cycleAmbient,
    ambientName: () => AMBIENT_LEVEL_NAMES[ambientLevel]
  };
})(window);
