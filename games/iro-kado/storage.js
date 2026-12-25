/*
 * いろかど：保存（localStorage）。使えない環境（例外・null）でもメモリに持って遊べるようにする。
 *   ブラウザ … window.IroStorage / Node … require('./storage.js')
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IroStorage = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = {
    settings: 'irokado.settings',
    best: 'irokado.best2',        // 人数×強さ（前の形 irokado.best は読まない）
    titles: 'irokado.titles',
    mute: 'irokado.mute',
    seenHowto: 'irokado.seenHowto',
  };
  const LEVELS = ['easy', 'normal', 'hard'];
  const COUNTS = [2, 3, 4];

  /** backend は localStorage と同じ形（getItem/setItem）。null や例外を投げるものでもよい */
  function createStore(backend) {
    const memory = {};
    function read(key, fallback) {
      try {
        if (backend) {
          const s = backend.getItem(key);
          if (s != null) return JSON.parse(s);
        }
      } catch (e) { /* 読めないときはメモリの値を使う */ }
      return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : fallback;
    }
    function write(key, value) {
      memory[key] = value;
      try { if (backend) backend.setItem(key, JSON.stringify(value)); } catch (e) { /* 保存できなくても遊べる */ }
    }
    return { read, write };
  }

  /** ブラウザの localStorage（使えなければ null） */
  function browserBackend() {
    try {
      const ls = window.localStorage;
      const k = '__irokado_probe';
      ls.setItem(k, '1');
      ls.removeItem(k);
      return ls;
    } catch (e) {
      return null;
    }
  }

  // ===== 自己ベスト（人間1人＋CPU の対局、人数×CPU の最強の強さ別） =====
  //   保存の形 { "2": { easy:{best,wins,games}, normal:…, hard:… }, "3": …, "4": … }（キー irokado.best2）
  //   前の形（人数の区別なし・キー irokado.best）は人数がわからないので読まない。消さずに残してある。
  function emptyRecord() { return { best: null, wins: 0, games: 0 }; }
  function emptyBest() {
    const b = {};
    for (const n of COUNTS) {
      b[n] = {};
      for (const lv of LEVELS) b[n][lv] = emptyRecord();
    }
    return b;
  }
  function countOf(v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : 0; }
  /** 壊れた値（数値でない・負の回数・勝ちが対局より多い）を直して1件ぶん読む */
  function cleanRecord(r) {
    const rec = emptyRecord();
    if (!r || typeof r !== 'object') return rec;
    if (typeof r.best === 'number' && isFinite(r.best)) rec.best = Math.round(r.best);
    rec.games = countOf(r.games);
    rec.wins = Math.min(countOf(r.wins), rec.games);
    return rec;
  }
  function loadBest(store) {
    const b = store.read(KEYS.best, null);
    const base = emptyBest();
    if (b && typeof b === 'object') {
      for (const n of COUNTS) {
        if (!b[n] || typeof b[n] !== 'object') continue;
        for (const lv of LEVELS) base[n][lv] = cleanRecord(b[n][lv]);
      }
    }
    return base;
  }
  /** 対局の結果を記録（count は人数 2〜4）。戻り値 { improved, prev, now } */
  function recordGame(store, count, level, total, won) {
    const all = loadBest(store);
    if (!all[count] || !all[count][level]) return { improved: false, prev: null, now: total };
    const rec = all[count][level];
    const prev = rec.best;
    const improved = prev == null || total < prev;
    if (improved) rec.best = total;
    rec.games++;
    if (won) rec.wins++;
    store.write(KEYS.best, all);
    return { improved, prev, now: total };
  }

  // ===== 称号 =====
  /** とった称号の ID。validIds を渡すと知らない ID を除く。文字列でないもの・重複も除く */
  function loadTitles(store, validIds) {
    const t = store.read(KEYS.titles, []);
    if (!Array.isArray(t)) return [];
    const out = [];
    for (const id of t) {
      if (typeof id !== 'string' || out.indexOf(id) >= 0) continue;
      if (validIds && validIds.indexOf(id) < 0) continue;
      out.push(id);
    }
    return out;
  }
  /** 称号を記録。初めてなら true */
  function addTitle(store, id) {
    const list = loadTitles(store);
    if (list.indexOf(id) >= 0) return false;
    list.push(id);
    store.write(KEYS.titles, list);
    return true;
  }

  return { KEYS, LEVELS, COUNTS, createStore, browserBackend, loadBest, recordGame, loadTitles, addTitle };
});
