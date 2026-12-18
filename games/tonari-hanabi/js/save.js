/*
 * save.js — 記録と設定。読めない項目は初期値に戻し、保存できない環境でもそのまま遊べる。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const KEY = 'tonari-hanabi.v1';   // 試作と同じ鍵（試作の戦績を引き継ぐ）

  function times(n, f) { const a = []; for (let i = 0; i < n; i++) a.push(f(i)); return a; }
  function fresh() {
    return {
      muted: false, vol: { music: 2, se: 3 }, calm: null, clear: false, vibrate: true, practiced: false,   // calm: null＝端末の設定に合わせる
      solo: times(3, function () { return { w: 0, l: 0, longest: 0 }; }),
      coopBest: 0,                                                 // 試作の協力の記録（表示だけ）
      tour: times(8, function () { return { won: 0, gold: 0, w: 0, l: 0, lostRow: 0 }; }), tourRun: 0, finale: 0,
      coop: times(6, function () { return { star: 0, best: 0, w: 0, l: 0, lostRow: 0 }; }),
      coopSolo: times(6, function () { return { star: 0, best: 0, w: 0, l: 0, lostRow: 0 }; }),
      look: { town: -1, pattern: -1 }, online: { w: 0, l: 0 }, last: 'versus', partner: false
    };
  }
  // 形（初期値 d）に合わせて、v から読めるものだけを取る
  function merge(d, v) {
    if (Array.isArray(d)) return d.map(function (x, i) { return merge(x, Array.isArray(v) ? v[i] : undefined); });
    if (d !== null && typeof d === 'object') {
      const o = {}, src = v !== null && typeof v === 'object' ? v : {};
      Object.keys(d).forEach(function (k) { o[k] = merge(d[k], src[k]); });
      return o;
    }
    if (d === null) return typeof v === 'boolean' ? v : null;
    if (typeof d === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : d;
    return typeof v === typeof d ? v : d;
  }
  function tidy(s) {
    ['music', 'se'].forEach(function (k) { s.vol[k] = Math.max(0, Math.min(3, Math.round(s.vol[k]))); });
    ['town', 'pattern'].forEach(function (k) {                     // まだ手に入れていない見た目なら、はじめのものに
      const n = s.look[k];
      if (!Number.isInteger(n) || n < -1 || n > 7 || (n >= 0 && !s.tour[n].won)) s.look[k] = -1;
    });
    if (['versus', 'coop', 'solo', 'online'].indexOf(s.last) < 0) s.last = 'versus';
    return s;
  }
  function parse(text) {
    let v = null;
    try { v = JSON.parse(text); } catch (e) { /* 壊れていたら最初から */ }
    return tidy(merge(fresh(), v));
  }
  function load() {
    try { return parse(root.localStorage.getItem(KEY)); } catch (e) { return fresh(); }
  }
  function write(s) {
    try { root.localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
  }

  // ---------- 進み具合 ----------
  function townOpen(s, i) { return i === 0 || s.tour[i - 1].won > 0 || s.tour[i].won > 0; }
  function nextTown(s) { for (let i = 0; i < 8; i++) if (!s.tour[i].won) return i; return 7; }
  function allTowns(s) { return s.tour.every(function (t) { return t.won; }); }
  function stageList(s, solo) { return solo ? s.coopSolo : s.coop; }
  // 前の面に勝つか、同じ面で3回負けると開く
  function stageOpen(s, i, solo) {
    if (i === 0) return true;
    if (solo && i > 3) return false;
    const list = stageList(s, solo);
    return list[i].w > 0 || list[i - 1].w > 0 || list[i - 1].l >= 3;
  }
  function rainbow(s) { return s.coop.every(function (c) { return c.star >= 3; }); }

  TH.Save = { KEY: KEY, fresh: fresh, parse: parse, load: load, write: write, townOpen: townOpen, nextTown: nextTown, allTowns: allTowns, stageList: stageList, stageOpen: stageOpen, rainbow: rainbow };
})(typeof window !== 'undefined' ? window : globalThis);
