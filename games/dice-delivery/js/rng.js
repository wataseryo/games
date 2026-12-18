/*
 * rng.js — シード付き乱数とハッシュ（純粋関数）
 * 32ビット整数演算（Math.imul, >>> 0）だけで作り、どの端末でも同じ値になる。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};

  // FNV-1a 32bit。文字列 → 符号なし32ビット整数
  function hash32(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  // mulberry32。返す関数は [0,1) の数を返す（t / 2^32 なので全ブラウザで同じ）
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // シード文字列から乱数器を作る。randInt(n) は 0〜n-1 の整数
  function createRng(seedString) {
    var next = mulberry32(hash32(seedString));
    return {
      next: next,
      randInt: function (n) { return Math.floor(next() * n); }
    };
  }

  DD.Rng = { hash32: hash32, mulberry32: mulberry32, createRng: createRng };
})(typeof window !== 'undefined' ? window : globalThis);
