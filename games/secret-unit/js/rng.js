/*
 * rng.js — シード付き乱数と、任務番号 → シード
 * 問題の生成には必ずここの乱数を使う（Math.random は見た目の揺れだけ）。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};

  // mulberry32: 32bit のシードから [0,1) を返す関数
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 整数をよく混ぜる（近いシードでも違う並びになるように）
  function mixSeed(n) {
    var h = (n >>> 0) ^ 0x9E3779B9;
    h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
    h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  // 便利関数つきの乱数オブジェクト
  function create(seed) {
    var next = mulberry32(mixSeed(seed));
    return {
      next: next,
      int: function (n) { return Math.floor(next() * n); },               // 0..n-1
      range: function (lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); }, // lo..hi
      bool: function (p) { return next() < (p === undefined ? 0.5 : p); },
      pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
      shuffle: function (arr) {
        for (var i = arr.length - 1; i > 0; i--) {
          var j = Math.floor(next() * (i + 1));
          var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        }
        return arr;
      }
    };
  }

  // design.md: シードは「任務番号 × 100 + 難易度段階」
  function missionSeed(missionNo, stage) { return missionNo * 100 + stage; }

  // 連続任務: 最初の任務番号から、k 番目（1始まり）の任務番号を決める（同じ番号なら同じ並び）
  function runMissionNo(startNo, k) {
    if (k <= 1) return startNo;
    var r = create(startNo * 7 + 12345);
    var no = startNo;
    for (var i = 2; i <= k; i++) no = r.int(10000);
    return no;
  }

  function formatNo(no) { return ('000' + no).slice(-4); }

  // 日付の文字列（'2026-12-10'）→ 32bit のシード（FNV-1a ハッシュ）。今日の任務に使う
  function daySeed(dateStr) {
    var h = 0x811C9DC5;
    for (var i = 0; i < dateStr.length; i++) {
      h ^= dateStr.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  NN.Rng = {
    mulberry32: mulberry32, create: create, missionSeed: missionSeed, runMissionNo: runMissionNo,
    formatNo: formatNo, daySeed: daySeed
  };
})(typeof window !== 'undefined' ? window : globalThis);
