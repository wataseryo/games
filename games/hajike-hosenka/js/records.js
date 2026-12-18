// はじけ鳳仙花 — 記録（保存形式 v2）・花暦（解放要素）・今日の庭の連続日数・結果コピーの文。
// DOM に依存しない。保存先（localStorage など）は引数で受け取るので、Node でもテストできる。
(function (root) {
  'use strict';
  const L = (typeof module !== 'undefined' && module.exports) ? require('./logic.js') : root.HHLogic;

  const STORAGE_KEY = 'hajike-hosenka.v2';
  const LEGACY_KEY = 'hajike-hosenka.records';   // 試作の保存キー（hi / maxChain / maxGroup）
  const VERSION = 2;

  // ===== 花暦（はなごよみ）: 12の目標。解放されるのは見た目だけ =====
  //   test(st) の st は「今回のプレイの数値＋記録」（buildAlmanacStats 参照）
  //   progress(rec) は「つぎの花暦」表示用のいまの値（無ければ null）
  const ALMANAC_THRESHOLDS = {
    CHAIN_A: 3, CHAIN_B: 5, CHAIN_C: 7, CHAIN_D: 10,
    BIG_GROUP: 15, SIMUL: 3, SURVIVE_SEC: 180, ZEN_SCORE: 5000, STREAK: 7
  };
  const T = ALMANAC_THRESHOLDS;
  const ALMANAC = [
    { id: 1,  goal: 'はじめてはじく',          reward: '庭「縁側の昼」',       test: st => st.popped > 0 },
    { id: 2,  goal: T.CHAIN_A + '連鎖',        reward: '庭「夕焼け」',         test: st => st.maxChain >= T.CHAIN_A, progress: r => bestOf(r, 'maxChain'), unit: '最高' },
    { id: 3,  goal: T.CHAIN_B + '連鎖',        reward: '種の粒「花びら」',     test: st => st.maxChain >= T.CHAIN_B, progress: r => bestOf(r, 'maxChain'), unit: '最高' },
    { id: 4,  goal: T.CHAIN_C + '連鎖',        reward: '庭「月夜」',           test: st => st.maxChain >= T.CHAIN_C, progress: r => bestOf(r, 'maxChain'), unit: '最高' },
    { id: 5,  goal: T.CHAIN_D + '連鎖',        reward: '種の粒「金の粉」',     test: st => st.maxChain >= T.CHAIN_D, progress: r => bestOf(r, 'maxChain'), unit: '最高' },
    { id: 6,  goal: T.BIG_GROUP + '個以上のかたまりをはじく', reward: '光り方「ゆらめき」', test: st => st.maxGroup >= T.BIG_GROUP, progress: r => bestOf(r, 'maxGroup'), unit: '最大' },
    { id: 7,  goal: T.SIMUL + 'か所同時にはじく', reward: '連鎖の文字「筆」',  test: st => st.maxSimul >= T.SIMUL },
    { id: 8,  goal: 'まっさらを出す',          reward: '庭「朝露」',           test: st => st.clears > 0 },
    { id: 9,  goal: 'とことんで3分生きのびる', reward: 'はじけ音「木琴」',     test: st => st.mode === 'endless' && st.time >= T.SURVIVE_SEC },
    { id: 10, goal: 'じっくりで ' + T.ZEN_SCORE.toLocaleString('en-US') + '点', reward: 'はじけ音「鈴」', test: st => st.mode === 'zen' && st.score >= T.ZEN_SCORE, progress: r => r.zen.hi, unit: 'ベスト' },
    { id: 11, goal: '今日の庭を' + T.STREAK + '日連続', reward: '庭「雪見」',  test: st => st.streak >= T.STREAK, progress: r => r.daily.streak, unit: 'いま' },
    { id: 12, goal: 'すべて達成',              reward: 'タイトルの鳳仙花が満開に', test: (st, done) => ALMANAC.every(a => a.id === 12 || done.indexOf(a.id) >= 0) }
  ];

  // 飾りの選択肢と、解放に必要な花暦の番号（0 = 最初から）
  const DECOR = {
    theme:     [{ id: 'engawa', name: '縁側の昼', need: 0 }, { id: 'yuyake', name: '夕焼け', need: 2 },
                { id: 'tsukiyo', name: '月夜', need: 4 }, { id: 'asatsuyu', name: '朝露', need: 8 },
                { id: 'yukimi', name: '雪見', need: 11 }],
    seedStyle: [{ id: 'seed', name: '種', need: 0 }, { id: 'petal', name: '花びら', need: 3 }, { id: 'gold', name: '金の粉', need: 5 }],
    ripeStyle: [{ id: 'normal', name: 'ふつう', need: 0 }, { id: 'yurameki', name: 'ゆらめき', need: 6 }],
    chainFont: [{ id: 'maru', name: '丸', need: 0 }, { id: 'fude', name: '筆', need: 7 }],
    popSound:  [{ id: 'default', name: 'ぽん', need: 0 }, { id: 'mokkin', name: '木琴', need: 9 }, { id: 'suzu', name: '鈴', need: 10 }]
  };

  function bestOf(rec, field) {
    return Math.max(rec.endless[field] | 0, rec.zen[field] | 0, rec.daily[field] | 0);
  }

  // ---------- 初期値と正規化 ----------
  function emptyModeRecord() { return { hi: 0, maxChain: 0, maxGroup: 0, plays: 0, clears: 0 }; }
  function emptyDaily() {
    return { lastDate: 0, todayBest: 0, todayTries: 0, allTimeBest: 0, streak: 0, lastPlayedDate: 0, maxChain: 0, maxGroup: 0, plays: 0, clears: 0 };
  }
  function createDefault() {
    return {
      version: VERSION,
      endless: emptyModeRecord(),
      zen: emptyModeRecord(),
      daily: emptyDaily(),
      almanac: [],
      theme: 'engawa', seedStyle: 'seed', ripeStyle: 'normal', chainFont: 'maru', popSound: 'default',
      seenHowTo: false
    };
  }

  const num = v => (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : 0;

  function normalizeFields(base, src) {
    const out = {};
    for (const k in base) out[k] = num(src && src[k]);
    return out;
  }

  // 壊れたデータでも落ちないよう、型を確かめながら既定値に重ねる
  function normalize(raw) {
    const r = createDefault();
    if (!raw || typeof raw !== 'object') return r;
    r.endless = normalizeFields(r.endless, raw.endless);
    r.zen = normalizeFields(r.zen, raw.zen);
    r.daily = normalizeFields(r.daily, raw.daily);
    if (Array.isArray(raw.almanac)) {
      // 知らない番号と重複を取り除く
      r.almanac = raw.almanac.filter((n, i, arr) => typeof n === 'number' && ALMANAC.some(a => a.id === n) && arr.indexOf(n) === i);
    }
    for (const key in DECOR) {
      if (DECOR[key].some(o => o.id === raw[key])) r[key] = raw[key];
    }
    r.seenHowTo = raw.seenHowTo === true;
    return r;
  }

  // ---------- 読み書き ----------
  // storage: getItem / setItem を持つもの（localStorage）。使えない環境でも初期値で続ける
  function load(storage) {
    let raw = null;
    try {
      raw = storage.getItem(STORAGE_KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* v2 が読めない・壊れている → 試作の記録から作り直す */ }
    let rec;
    try { rec = migrateLegacy(storage.getItem(LEGACY_KEY)); } catch (e) { rec = createDefault(); }
    // 壊れた v2 でも「遊び方を見た」印が読み取れれば残す（毎回遊び方が出ないように）
    if (raw && /"seenHowTo"\s*:\s*true/.test(String(raw))) rec.seenHowTo = true;
    return rec;
  }

  // 試作の記録（hajike-hosenka.records）を「とことん」に移す
  function migrateLegacy(rawText) {
    const r = createDefault();
    if (!rawText) return r;
    try {
      const old = JSON.parse(rawText);
      r.endless.hi = num(old.hi);
      r.endless.maxChain = num(old.maxChain);
      r.endless.maxGroup = num(old.maxGroup);
      // 試作を遊んだ人は遊び方を知っているので、初回の遊び方は出さない
      if (r.endless.hi > 0) r.seenHowTo = true;
    } catch (e) { /* 壊れていたら引き継がない */ }
    return r;
  }

  function save(storage, rec) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(rec)); return true; } catch (e) { return false; }
  }

  // ---------- 今日の庭 ----------
  // 日付が変わっていたら「今日のベスト」と「挑戦回数」を新しい日にする
  function rollDaily(rec, today) {
    const d = rec.daily;
    if (d.lastDate !== today) { d.lastDate = today; d.todayBest = 0; d.todayTries = 0; }
  }

  // 表示用の連続日数（昨日より前で途切れていたら 0）
  function currentStreak(rec, today) {
    const d = rec.daily;
    if (d.lastPlayedDate === today || d.lastPlayedDate === L.prevDateKey(today)) return d.streak;
    return 0;
  }

  // 庭じまいまで遊んだ日を記録する。前回が昨日なら +1、今日なら変化なし、それより前なら 1
  function markDailyCompleted(rec, today) {
    const d = rec.daily;
    if (d.lastPlayedDate === today) return;
    d.streak = d.lastPlayedDate === L.prevDateKey(today) ? d.streak + 1 : 1;
    d.lastPlayedDate = today;
  }

  function startPlay(rec, mode, today) {
    if (mode === 'daily') { rollDaily(rec, today); rec.daily.todayTries++; rec.daily.plays++; }
    else if (rec[mode]) rec[mode].plays++;
  }

  // ---------- 1プレイの結果を記録に反映 ----------
  // result: { mode, score, maxChain, maxGroup, clears, endReason }（endReason: 'finish' / 'overflow' / 'quit' = ポーズからやめた）
  // 戻り値: { newRecord, prevBest }
  function applyResult(rec, result, today) {
    if (result.mode === 'daily') return applyDailyResult(rec, result, today);
    const m = rec[result.mode];
    if (!m) return { newRecord: false, prevBest: 0 };
    const prevBest = m.hi;
    m.hi = Math.max(m.hi, result.score);
    m.maxChain = Math.max(m.maxChain, result.maxChain);
    m.maxGroup = Math.max(m.maxGroup, result.maxGroup);
    m.clears += result.clears;
    return { newRecord: result.score > prevBest && result.score > 0, prevBest: prevBest };
  }

  function applyDailyResult(rec, result, today) {
    rollDaily(rec, today);
    const d = rec.daily;
    const prevBest = d.todayBest;
    d.todayBest = Math.max(d.todayBest, result.score);
    d.allTimeBest = Math.max(d.allTimeBest, result.score);
    d.maxChain = Math.max(d.maxChain, result.maxChain);
    d.maxGroup = Math.max(d.maxGroup, result.maxGroup);
    d.clears += result.clears;
    // 連続日数は庭じまい（finish）の時だけ。あふれ・途中でやめた（quit）は数えない
    if (result.endReason === 'finish') markDailyCompleted(rec, today);
    return { newRecord: result.score > prevBest && result.score > 0, prevBest: prevBest };
  }

  // ---------- 花暦 ----------
  // game: 今回のプレイ（maxChain / maxGroup / maxSimul / clears / popped / time / score / mode）
  function buildAlmanacStats(rec, game, today) {
    return {
      mode: game ? game.mode : '',
      maxChain: game ? game.maxChain : 0,
      maxGroup: game ? game.maxGroup : 0,
      maxSimul: game ? game.maxSimul : 0,
      clears: game ? game.clears : 0,
      popped: game ? game.popped : 0,
      time: game ? game.time : 0,
      score: game ? game.score : 0,
      streak: currentStreak(rec, today)
    };
  }

  // 新しく達成した花暦の番号を返し、記録に足す
  function evaluateAlmanac(rec, stats) {
    const added = [];
    for (const a of ALMANAC) {
      if (rec.almanac.indexOf(a.id) >= 0) continue;
      if (a.test(stats, rec.almanac)) { rec.almanac.push(a.id); added.push(a.id); }
    }
    return added;
  }

  function almanacById(id) { return ALMANAC.find(a => a.id === id) || null; }

  // タイトルに出す「つぎの花暦」（まだの中で一番番号が小さいもの）
  function nextAlmanacHint(rec) {
    for (const a of ALMANAC) {
      if (a.id === 12 || rec.almanac.indexOf(a.id) >= 0) continue;
      const p = a.progress ? a.progress(rec) : null;
      return 'つぎの花暦: ' + a.goal + (p != null ? '（' + a.unit + ' ' + p + '）' : '');
    }
    return rec.almanac.indexOf(12) >= 0 ? '花暦 すべて達成！' : '';
  }

  function isUnlocked(rec, need) { return need === 0 || rec.almanac.indexOf(need) >= 0; }

  // 飾りを次の（解放済みの）選択肢に切り替える
  function cycleDecor(rec, key) {
    const opts = DECOR[key];
    if (!opts) return rec[key];
    let i = opts.findIndex(o => o.id === rec[key]);
    for (let n = 0; n < opts.length; n++) {
      i = (i + 1) % opts.length;
      if (isUnlocked(rec, opts[i].need)) { rec[key] = opts[i].id; break; }
    }
    return rec[key];
  }

  // ---------- 結果のコピー文 ----------
  function formatNumber(n) {
    return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  // 結果画面に出す「通算」の1行（遊んだ回数・まっさら回数、今日の庭はこれまでの最高も）
  function totalsText(rec, mode) {
    const m = rec[mode];
    if (!m) return '';
    let s = '通算 ' + m.plays + '回　まっさら 通算 ' + m.clears + '回';
    if (mode === 'daily') s += '　最高 ' + formatNumber(m.allTimeBest);
    return s;
  }

  function shareText(today, score, maxChain, tries) {
    const md = (Math.floor(today / 100) % 100) + '/' + (today % 100);
    return 'はじけ鳳仙花 今日の庭 ' + md + '　' + formatNumber(score) + '点　最大' + maxChain + 'れんさ　(' + tries + '回目)';
  }

  const api = {
    STORAGE_KEY, LEGACY_KEY, VERSION, ALMANAC, ALMANAC_THRESHOLDS, DECOR,
    createDefault, normalize, load, save, migrateLegacy,
    rollDaily, currentStreak, markDailyCompleted, startPlay, applyResult,
    buildAlmanacStats, evaluateAlmanac, almanacById, nextAlmanacHint, isUnlocked, cycleDecor,
    formatNumber, shareText, totalsText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HHRecords = api;
})(typeof window !== 'undefined' ? window : this);
