/*
 * storage.js — localStorage の読み書き（design.md 13.6）
 * 使えない環境（file:// の一部・プライベートモード）ではメモリに持ち、遊び続けられるようにする。
 * キーはすべて "komaSumo.v1." で始める。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};

  var PREFIX = 'komaSumo.v1.';
  var memory = {};
  var memoryWins = {};   // 書き込みに失敗したキーは、メモリの値を正とする

  function readStorage(key) {
    try { return root.localStorage ? root.localStorage.getItem(PREFIX + key) : null; } catch (e) { return null; }
  }

  function load(key, fallback) {
    var raw = memoryWins[key] ? memory[key] : readStorage(key);
    if ((raw === null || raw === undefined) && memory[key] !== undefined) raw = memory[key];
    if (raw === null || raw === undefined) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  function save(key, value) {
    var raw = JSON.stringify(value);
    memory[key] = raw;
    try {
      if (!root.localStorage) throw new Error('no localStorage');
      root.localStorage.setItem(PREFIX + key, raw);
      memoryWins[key] = false;
    } catch (e) {
      memoryWins[key] = true;
    }
  }

  KS.Storage = { load: load, save: save };
})(typeof window !== 'undefined' ? window : globalThis);
