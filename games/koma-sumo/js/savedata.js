/*
 * savedata.js — 保存データの形を確かめ、既定値とまぜる（design.md 13.6）
 * localStorage は手で書き換えられたり、古い版のまま残っていたりする。
 * 読み込んだ値をそのまま使うと起動時に止まるので、ここで「使ってよい形」に直してから渡す。
 * すべて純粋関数（DOM・localStorage には触らない）。Node のテストからも読む。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C;
  var BIG = 1e9;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function int(v, min, max, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    v = Math.floor(v);
    return v < min || v > max ? fallback : v;
  }
  function bool(v, fallback) { return v === true || v === false ? v : fallback; }
  function oneOf(v, list, fallback) { return list.indexOf(v) >= 0 ? v : fallback; }
  function skinId(v) {
    if (typeof v !== 'string') return '';
    for (var i = 0; i < C.SKINS.length; i++) if (C.SKINS[i].id === v) return v;
    return '';
  }

  // ---- 設定 ----
  function settings(raw) {
    var r = isObj(raw) ? raw : {};
    return {
      roundsVersus: oneOf(r.roundsVersus, [1, 2, 3, 5], C.ROUNDS_TO_WIN_VERSUS),
      roundsCpu: oneOf(r.roundsCpu, [1, 2, 3], C.ROUNDS_TO_WIN_CPU),
      aimAssist: bool(r.aimAssist, true),
      comeback: bool(r.comeback, true),
      typeDiff: bool(r.typeDiff, true),
      volume: int(r.volume, 0, C.VOLUME_LEVELS.length - 1, 1),
      muted: bool(r.muted, false),
      bgm: bool(r.bgm, true),
      shake: oneOf(r.shake, ['normal', 'weak'], 'normal')
    };
  }

  // ---- 記録 ----
  function cpuRecord(raw) {
    var r = isObj(raw) ? raw : {};
    return { wins: int(r.wins, 0, BIG, 0), losses: int(r.losses, 0, BIG, 0), streak: int(r.streak, 0, BIG, 0), bestStreak: int(r.bestStreak, 0, BIG, 0) };
  }
  function records(raw) {
    var r = isObj(raw) ? raw : {};
    var cpu = [];
    for (var i = 0; i < C.CPU_PARAMS.length; i++) cpu.push(cpuRecord(Array.isArray(r.cpu) ? r.cpu[i] : null));
    var online = isObj(r.online) ? r.online : {};
    return {
      gauntletBest: int(r.gauntletBest, 0, BIG, 0),
      gauntletPlays: int(r.gauntletPlays, 0, BIG, 0),
      cpu: cpu,
      versusMatches: int(r.versusMatches, 0, BIG, 0),
      online: { wins: int(online.wins, 0, BIG, 0), losses: int(online.losses, 0, BIG, 0) },
      selfOuts: int(r.selfOuts, 0, BIG, 0),
      beatStrong: bool(r.beatStrong, false)
    };
  }

  // ---- 解放済みスキン（最初から使えるものは入れない）----
  function unlocks(raw) {
    var out = [];
    if (!Array.isArray(raw)) return out;
    raw.forEach(function (id) {
      var s = skinId(id);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  // ---- 前回の選択 ----
  function lastPick(raw) {
    var r = isObj(raw) ? raw : {};
    return { p1: skinId(r.p1), p2: skinId(r.p2), level: int(r.level, 0, C.CPU_PARAMS.length - 1, 1) };
  }

  // ---- 解放の判定（8.3）。新しく解放された ID の配列を返す ----
  function newUnlocks(rec, current) {
    var got = [];
    C.SKINS.forEach(function (sk) {
      if (!sk.unlock || current.indexOf(sk.id) >= 0) return;
      var u = sk.unlock, ok = false;
      if (u.kind === 'gauntlet') ok = rec.gauntletBest >= u.n;
      else if (u.kind === 'beatStrong') ok = rec.beatStrong;
      else if (u.kind === 'friendMatches') ok = rec.versusMatches + rec.online.wins + rec.online.losses >= u.n;
      else if (u.kind === 'selfOuts') ok = rec.selfOuts >= u.n;
      if (ok) got.push(sk.id);
    });
    return got;
  }

  function banzuke(n) {
    var name = C.BANZUKE[0][1];
    for (var i = 0; i < C.BANZUKE.length; i++) if (n >= C.BANZUKE[i][0]) name = C.BANZUKE[i][1];
    return name;
  }
  // 次の番付まであと何人か（最上位なら 0）
  function toNextBanzuke(n) {
    for (var i = 0; i < C.BANZUKE.length; i++) if (C.BANZUKE[i][0] > n) return { name: C.BANZUKE[i][1], need: C.BANZUKE[i][0] - n };
    return null;
  }

  KS.SaveData = {
    settings: settings, records: records, unlocks: unlocks, lastPick: lastPick,
    newUnlocks: newUnlocks, banzuke: banzuke, toNextBanzuke: toNextBanzuke
  };
})(typeof window !== 'undefined' ? window : globalThis);
