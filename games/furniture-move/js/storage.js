/*
 * 記録の保存（localStorage, design.md 8.4〜8.6・5.3）。使えない環境（プライベートモード等）でも落ちないようにする。
 * v2 の中身
 * - sound: 0 全部オン / 1 BGM だけ切る / 2 全部オフ（6.4）
 * - records[mode][id] = { stars, bestPay, bestTime, minRepair }   mode: duo / solo / dual
 * - pairs: [{ a, b, records: { id: { stars, bestPay } } }]（最大8組）, pairIndex: 選んでいるペア（-1 なし）
 * - titles: { 称号名: 取った回数 }, special: 特別称号を取ったか
 * - totalPay: 累計手取り（会社の成長）, colors: [P1の色番号, P2の色番号]
 * - ghosts[mode][id] = [x,y,a, x,y,a, ...]（最高手取りのときの荷物の動き。0.1 秒ごと）
 * - seenStory: { 章番号: true }、seenRules: { 現場ID: true }（新しいルールの札を見たか）
 * 試作（v1, 'esahoisa-unso-v1'）の記録は、初回に v2 へ移す（L1〜L6→1-1〜1-6、L7→2-1、L8→3-1、L9→1-EX）。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var KEY = 'esahoisa-unso-v2';
  var OLD_KEY = 'esahoisa-unso-v1';
  var MODES = ['duo', 'solo', 'dual'];
  var V1_IDS = { 1: '1-1', 2: '1-2', 3: '1-3', 4: '1-4', 5: '1-5', 6: '1-6', 7: '2-1', 8: '3-1', 9: '1-EX' };
  var MAX_PAIRS = 8;

  function emptyData() {
    return {
      version: 2, sound: 0, records: { duo: {}, solo: {}, dual: {} }, pairs: [], pairIndex: -1,
      titles: {}, special: false, totalPay: 0, colors: [0, 1], ghosts: { duo: {}, solo: {}, dual: {} }, seenStory: {}, seenRules: {}
    };
  }
  var data = emptyData();

  function storage() {
    try { return globalThis.localStorage || null; } catch (e) { return null; }
  }

  function load() {
    var ls = storage();
    if (!ls) return;
    try {
      var raw = ls.getItem(KEY);
      if (raw) { merge(JSON.parse(raw)); return; }
      var old = ls.getItem(OLD_KEY);
      if (old) { migrateV1(JSON.parse(old)); save(); }
    } catch (e) { /* 読めなければ初期値のまま */ }
  }
  function merge(d) {
    if (!d || typeof d !== 'object') return;
    data = emptyData();
    data.sound = int(d.sound, 0, 2, 0);
    MODES.forEach(function (m) {
      data.records[m] = cleanRecords(obj(d.records)[m]);
      var g = obj(obj(d.ghosts)[m]);
      for (var id in g) if (Array.isArray(g[id]) && g[id].every(isNum)) data.ghosts[m][id] = g[id];
    });
    data.pairs = (Array.isArray(d.pairs) ? d.pairs : []).filter(function (p) { return p && typeof p.a === 'string' && typeof p.b === 'string'; })
      .slice(0, MAX_PAIRS).map(function (p) { return { a: p.a, b: p.b, records: cleanRecords(p.records) }; });
    data.pairIndex = int(d.pairIndex, -1, data.pairs.length - 1, -1);
    var t = obj(d.titles);
    for (var name in t) if (isNum(t[name]) && t[name] > 0) data.titles[name] = t[name];
    data.special = d.special === true;
    data.totalPay = isNum(d.totalPay) ? Math.max(0, d.totalPay) : 0;
    if (Array.isArray(d.colors) && d.colors.length === 2) data.colors = [int(d.colors[0], 0, MAX_COLOR, 0), int(d.colors[1], 0, MAX_COLOR, 1)];
    var s = obj(d.seenStory);
    for (var ch in s) if (s[ch]) data.seenStory[ch] = true;
    var ru = obj(d.seenRules);
    for (var rid in ru) if (ru[rid]) data.seenRules[rid] = true;
  }
  // --- 型の検査：保存データがこわれていても起動できるように ---
  var MAX_COLOR = 9;
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function int(v, lo, hi, def) { return isNum(v) && v >= lo && v <= hi ? Math.floor(v) : def; }
  function numOrNull(v) { return isNum(v) ? v : null; }
  function cleanRecords(src) {
    var out = {};
    src = obj(src);
    for (var id in src) {
      var r = src[id];
      if (!r || typeof r !== 'object') continue;
      out[id] = { stars: int(r.stars, 0, 3, 0), bestPay: numOrNull(r.bestPay), bestTime: numOrNull(r.bestTime), minRepair: numOrNull(r.minRepair) };
    }
    return out;
  }
  // 試作の記録を移す。★だけ引き継ぐ（時間や報酬の決まりが変わったので、金額・タイムは捨てる）
  function migrateV1(d) {
    if (!d || typeof d !== 'object') return;
    data.sound = d.muted ? 2 : 0;
    if (!d.records) return;
    MODES.forEach(function (m) {
      var src = obj(obj(d.records)[m]);
      for (var oldId in src) {
        var id = V1_IDS[oldId];
        if (!id) continue;
        var r = src[oldId];
        data.records[m][id] = { stars: int(obj(r).stars, 0, 3, 0), bestPay: null, bestTime: null, minRepair: null };
      }
    });
  }
  function save() {
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 保存できなくても遊べる */ }
  }

  function record(mode, id) { return data.records[mode][id] || null; }

  // 結果を記録。どの項目を更新したかは Billing.compareBest で先に調べておく
  function putResult(mode, id, inv, ghost) {
    if (!inv.cleared) return;
    var r = data.records[mode][id] || { stars: 0, bestPay: null, bestTime: null, minRepair: null };
    var newPay = r.bestPay === null || inv.total > r.bestPay;
    r.stars = Math.max(r.stars, inv.stars);
    if (newPay) r.bestPay = inv.total;
    if (r.bestTime === null || inv.time < r.bestTime) r.bestTime = inv.time;
    if (r.minRepair === null || r.minRepair === undefined || inv.repairs < r.minRepair) r.minRepair = inv.repairs;
    data.records[mode][id] = r;
    if (newPay && ghost && ghost.length) data.ghosts[mode][id] = ghost;
    data.totalPay += Math.max(0, inv.total);
    if (inv.title) data.titles[inv.title] = (data.titles[inv.title] || 0) + 1;
    // ペア記録（2人で遊んだときだけ）
    var pr = currentPair();
    if (pr && mode === 'duo') {
      var pr2 = pr.records[id] || { stars: 0, bestPay: null };
      pr2.stars = Math.max(pr2.stars, inv.stars);
      if (pr2.bestPay === null || inv.total > pr2.bestPay) pr2.bestPay = inv.total;
      pr.records[id] = pr2;
    }
    save();
  }

  // 現場の★（どのモードでもいちばん良いもの）
  function bestStars(id) {
    var s = 0;
    for (var i = 0; i < MODES.length; i++) {
      var r = data.records[MODES[i]][id];
      if (r && r.stars > s) s = r.stars;
    }
    return s;
  }
  function totalStars(mode) {
    var t = 0, recs = data.records[mode];
    for (var k in recs) t += recs[k].stars || 0;
    return t;
  }
  // 全モードを合わせた★の合計（現場ごとに最良）
  function allStars() {
    var ids = {}, t = 0;
    MODES.forEach(function (m) { for (var k in data.records[m]) ids[k] = 1; });
    for (var id in ids) t += bestStars(id);
    return t;
  }

  // --- ペア記録（5.3） ---
  function currentPair() { return data.pairIndex >= 0 ? data.pairs[data.pairIndex] || null : null; }
  function addPair(a, b) {
    a = String(a || '').trim().slice(0, 8); b = String(b || '').trim().slice(0, 8);
    if (!a || !b) return -1;
    for (var i = 0; i < data.pairs.length; i++) if (data.pairs[i].a === a && data.pairs[i].b === b) { data.pairIndex = i; save(); return i; }
    if (data.pairs.length >= MAX_PAIRS) data.pairs.shift();
    data.pairs.push({ a: a, b: b, records: {} });
    data.pairIndex = data.pairs.length - 1;
    save();
    return data.pairIndex;
  }
  function selectPair(i) { data.pairIndex = (i >= 0 && i < data.pairs.length) ? i : -1; save(); }
  function removePair(i) {
    if (i < 0 || i >= data.pairs.length) return;
    data.pairs.splice(i, 1);
    if (data.pairIndex === i) data.pairIndex = -1;
    else if (data.pairIndex > i) data.pairIndex--;
    save();
  }
  // 現場ごとのペア別ランキング（上位5組）
  function pairRanking(id) {
    return data.pairs.filter(function (p) { return p.records[id] && p.records[id].bestPay !== null; })
      .map(function (p) { return { a: p.a, b: p.b, stars: p.records[id].stars, bestPay: p.records[id].bestPay }; })
      .sort(function (x, y) { return y.bestPay - x.bestPay; }).slice(0, 5);
  }

  function setSound(v) { data.sound = v; save(); }
  function setColors(c0, c1) { data.colors = [c0, c1]; save(); }
  function markStory(ch) { data.seenStory[ch] = true; save(); }
  function markRule(id) { data.seenRules[id] = true; save(); }
  function setSpecial() { if (!data.special) { data.special = true; save(); return true; } return false; }
  function ghost(mode, id) { return data.ghosts[mode] ? data.ghosts[mode][id] || null : null; }
  function titleCount() { var n = 0; for (var k in data.titles) n++; return n; }

  // テスト用：中身を差しかえる
  function _reset(d) { data = emptyData(); if (d) merge(d); }

  FM.Storage = {
    load: load, save: save, record: record, putResult: putResult, bestStars: bestStars,
    totalStars: totalStars, allStars: allStars, ghost: ghost,
    currentPair: currentPair, addPair: addPair, selectPair: selectPair, removePair: removePair, pairRanking: pairRanking,
    setSound: setSound, setColors: setColors, markStory: markStory, markRule: markRule, setSpecial: setSpecial, titleCount: titleCount,
    migrateV1: migrateV1, _reset: _reset,
    get data() { return data; },
    get sound() { return data.sound; },
    get muted() { return data.sound === 2; }
  };
})();
