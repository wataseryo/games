/*
 * storage.js — localStorage の読み書き（design.md 11章「保存」）
 * 使えない環境（file:// の一部・プライベートモード）ではメモリに持ち、遊び続けられるようにする。
 * 書き込みに失敗したキー（容量オーバーなど）は、localStorage に古い値が残っていても
 * メモリ側の新しい値を優先して読む（保存した直後に古い記録へ戻って見えないように）。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};

  var PREFIX = 'diceDelivery.v1.';
  var memory = {};      // キー → JSON 文字列（最後に save した値）
  var memoryWins = {};  // キー → true: localStorage への書き込みに失敗したので、メモリの値が正しい

  function readStorage(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(PREFIX + key) : null;
    } catch (e) { return null; }
  }

  function load(key, fallback) {
    var raw = memoryWins[key] ? memory[key] : readStorage(key);
    if ((raw === null || raw === undefined) && memory[key] !== undefined) raw = memory[key];
    if (raw === null || raw === undefined) return fallback;
    try { return JSON.parse(raw); } catch (e2) { return fallback; }
  }

  function save(key, value) {
    var raw = JSON.stringify(value);
    memory[key] = raw;
    try {
      if (!root.localStorage) throw new Error('no localStorage');
      root.localStorage.setItem(PREFIX + key, raw);
      memoryWins[key] = false; // 書けたので、次からは localStorage の値をそのまま読んでよい
    } catch (e) {
      memoryWins[key] = true;  // 保存できなくても遊べる（このタブの間はメモリの値を使う）
    }
  }

  DD.Storage = { load: load, save: save };
})(typeof window !== 'undefined' ? window : globalThis);
