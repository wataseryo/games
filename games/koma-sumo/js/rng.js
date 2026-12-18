/*
 * rng.js — シード付き乱数（CPU 用）と文字列ハッシュ
 * シミュレーションには乱数を使わない。ここは CPU・デモ・コマのおまかせ選びだけで使う。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};

  // mulberry32: 32bit のシードから [0,1) の数を作る関数を返す
  function mulberry32(seed) {
    var a = seed >>> 0;
    var next = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.getState = function () { return a; };
    next.setState = function (s) { a = s >>> 0; };
    return next;
  }

  // 平均 0・標準偏差 1 の正規乱数（Box-Muller。CPU の外側なので Math.log 等を使ってよい）
  function gaussian(rand) {
    var u = 1 - rand(), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // FNV-1a（文字列 → 32bit 符号なし整数）
  function hash32(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  KS.Rng = { mulberry32: mulberry32, gaussian: gaussian, hash32: hash32 };
})(typeof window !== 'undefined' ? window : globalThis);
