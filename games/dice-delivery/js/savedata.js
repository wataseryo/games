/*
 * savedata.js — 保存データの形を確かめ、既定値とまぜる（design.md 11章「保存」）
 * localStorage は手で書き換えられたり、古い版のまま残っていたりする。
 * 読み込んだ値をそのまま使うと起動時に止まるので、ここで「使ってよい形」に直してから渡す。
 * すべて純粋関数（DOM・localStorage には触らない）。Node のテストからも読み込む。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;

  var RANKS = { S: true, A: true, B: true };
  var ATTEMPT_STATUS = { started: true, done: true, aborted: true };
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  // ---- 小さな型の確認 ----
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function int(v, min, max, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    v = Math.floor(v);
    return v < min || v > max ? fallback : v;
  }
  function str(v, fallback, maxLen) {
    if (typeof v !== 'string') return fallback;
    return maxLen ? v.slice(0, maxLen) : v;
  }
  function rank(v) { return RANKS[v] === true ? v : ''; }
  function date(v) { return typeof v === 'string' && DATE_RE.test(v) ? v : ''; }
  var BIG = 1e9;

  // ---- ステージ: { records: { "1": { rank, best } }, last } ----
  function stages(raw) {
    var out = { records: {}, last: 1 };
    if (!isObj(raw)) return out;
    out.last = int(raw.last, 1, C.STAGE_COUNT, 1);
    if (isObj(raw.records)) {
      for (var n = 1; n <= C.STAGE_COUNT; n++) {
        var r = raw.records[n];
        if (!isObj(r) || !rank(r.rank)) continue;
        out.records[n] = { rank: r.rank, best: int(r.best, 1, BIG, 999) };
      }
    }
    return out;
  }

  // ---- 今日の配達: { lastDate, streak, sStreak, lastSDate, history: { 日付: {...} } } ----
  function daily(raw) {
    var out = { lastDate: '', streak: 0, sStreak: 0, lastSDate: '', history: {} };
    if (!isObj(raw)) return out;
    out.lastDate = date(raw.lastDate);
    out.lastSDate = date(raw.lastSDate);
    out.streak = int(raw.streak, 0, BIG, 0);
    out.sStreak = int(raw.sStreak, 0, BIG, 0);
    if (isObj(raw.history)) {
      Object.keys(raw.history).forEach(function (k) {
        var h = raw.history[k];
        if (!date(k) || !isObj(h)) return;
        var e = {};
        if (rank(h.firstRank)) e.firstRank = h.firstRank;
        if (rank(h.bestRank)) e.bestRank = h.bestRank;
        var bm = int(h.bestMoves, 1, BIG, 0);
        if (bm) e.bestMoves = bm;
        if (h.gaveUp === true) e.gaveUp = true;
        out.history[k] = e;
      });
    }
    return out;
  }

  // ---- タイムアタック: { best, bestCount, last } ----
  function timeAttack(raw) {
    var out = { best: 0, bestCount: 0, last: null };
    if (!isObj(raw)) return out;
    out.best = int(raw.best, 0, BIG, 0);
    out.bestCount = int(raw.bestCount, 0, BIG, 0);
    out.last = raw.last === null ? null : int(raw.last, 0, BIG, null);
    return out;
  }

  // ---- 設定: { muted, guide, bgm } ----（bgm は既定でオン。false のときだけオフ）
  function settings(raw) {
    return { muted: isObj(raw) && raw.muted === true, guide: isObj(raw) && raw.guide === true,
      bgm: !(isObj(raw) && raw.bgm === false) };
  }

  // ---- 対戦の部屋 ----
  function problem(p) {
    if (!isObj(p)) return null;
    var t = int(p.timeDs, 0, BIG, -1), m = int(p.moves, 0, BIG, -1);
    if (t < 0 || m < 0) return null;
    return { timeDs: t, moves: m, skipped: p.skipped === true };
  }

  // 挑戦1件。形が壊れていれば null（その挑戦だけ捨てる）
  function attempt(a, code) {
    if (!isObj(a) || ATTEMPT_STATUS[a.status] !== true) return null;
    var no = int(a.attemptNo, 1, BIG, 0);
    if (!no) return null;
    var probs = [];
    if (Array.isArray(a.problems)) {
      for (var i = 0; i < a.problems.length && i < C.ROOM_PROBLEM_COUNT; i++) {
        var p = problem(a.problems[i]);
        if (!p) return null;
        probs.push(p);
      }
    }
    if (a.status === 'done' && probs.length !== C.ROOM_PROBLEM_COUNT) return null; // 比較に使うので5問そろっていること
    return { at: int(a.at, 0, Number.MAX_SAFE_INTEGER, 0), status: a.status, problems: probs,
      resultCode: str(a.resultCode, ''), attemptNo: no, roomCode: code };
  }

  function rival(rv) {
    if (!isObj(rv) || typeof rv.resultCode !== 'string' || !rv.resultCode) return null;
    return { name: str(rv.name, 'ともだち', C.RIVAL_NAME_MAX_LEN) || 'ともだち', resultCode: rv.resultCode,
      addedAt: int(rv.addedAt, 0, Number.MAX_SAFE_INTEGER, 0) };
  }

  // 部屋1件。部屋コードや配列の形が壊れていれば null（その部屋だけ捨てる）
  function room(r, code) {
    if (!isObj(r) || !DD.Codes.isValidRoomCode(code)) return null;
    if (!Array.isArray(r.attempts) || !Array.isArray(r.rivals)) return null;
    var attempts = r.attempts.map(function (a) { return attempt(a, code); }).filter(Boolean)
      .slice(-C.ROOM_ATTEMPTS_MAX);
    var rivals = r.rivals.map(rival).filter(Boolean).slice(-C.ROOM_MAX_RIVALS);
    var first = r.first ? attempt(r.first, code) : null;
    if (first && first.status !== 'done') first = null;
    var count = int(r.attemptCount, 0, BIG, 0);
    attempts.forEach(function (a) { if (a.attemptNo > count) count = a.attemptNo; });
    return { createdByMe: r.createdByMe === true, lastPlayedAt: int(r.lastPlayedAt, 0, Number.MAX_SAFE_INTEGER, 0),
      attempts: attempts, rivals: rivals, attemptCount: Math.max(count, attempts.length), first: first };
  }

  function rooms(raw) {
    var out = {};
    if (!isObj(raw)) return out;
    Object.keys(raw).forEach(function (code) {
      var r = room(raw[code], code);
      if (r) out[code] = r;
    });
    return out;
  }

  DD.SaveData = { stages: stages, daily: daily, timeAttack: timeAttack, settings: settings, rooms: rooms, room: room };
})(typeof window !== 'undefined' ? window : globalThis);
