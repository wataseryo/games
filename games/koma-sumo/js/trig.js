/*
 * trig.js — 四則演算だけで作る方向の表（design.md 12.5）
 * Math.sin / Math.cos はブラウザによって最後の桁が違うことがあるので、シミュレーションでは使わない。
 * 0〜45° をテイラー級数で計算し、対称性で 360° を埋める。π もリテラル。
 * COS_TABLE[d], SIN_TABLE[d]（d = 0〜359、1°単位）。角度は y 下向きの画面で時計回り。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};

  var PI = 3.141592653589793;
  var SERIES_TERMS = 12; // x ≤ π/4 なら 12 項で倍精度の限界まで収束する

  // テイラー級数（+ − × ÷ だけ）
  function seriesSin(x) {
    var term = x, sum = x, x2 = x * x;
    for (var k = 1; k <= SERIES_TERMS; k++) {
      term = -term * x2 / ((2 * k) * (2 * k + 1));
      sum = sum + term;
    }
    return sum;
  }
  function seriesCos(x) {
    var term = 1, sum = 1, x2 = x * x;
    for (var k = 1; k <= SERIES_TERMS; k++) {
      term = -term * x2 / ((2 * k - 1) * (2 * k));
      sum = sum + term;
    }
    return sum;
  }

  // 0〜90° の sin / cos（45° を境に級数の得意な側を使う）
  function quarter(d) {
    if (d <= 45) {
      var x = d * PI / 180;
      return { s: seriesSin(x), c: seriesCos(x) };
    }
    var y = (90 - d) * PI / 180;
    return { s: seriesCos(y), c: seriesSin(y) };
  }

  var COS_TABLE = new Array(360);
  var SIN_TABLE = new Array(360);
  for (var d = 0; d < 360; d++) {
    var q;
    if (d <= 90) { q = quarter(d); COS_TABLE[d] = q.c; SIN_TABLE[d] = q.s; }
    else if (d <= 180) { q = quarter(180 - d); COS_TABLE[d] = -q.c; SIN_TABLE[d] = q.s; }
    else if (d <= 270) { q = quarter(d - 180); COS_TABLE[d] = -q.c; SIN_TABLE[d] = -q.s; }
    else { q = quarter(360 - d); COS_TABLE[d] = q.c; SIN_TABLE[d] = -q.s; }
  }
  // 端の値をきっちり 0 / ±1 にそろえる（-0 を避ける）
  [0, 90, 180, 270].forEach(function (a) {
    COS_TABLE[a] = a === 0 ? 1 : (a === 180 ? -1 : 0);
    SIN_TABLE[a] = a === 90 ? 1 : (a === 270 ? -1 : 0);
  });

  KS.Trig = { COS_TABLE: COS_TABLE, SIN_TABLE: SIN_TABLE, PI: PI };
})(typeof window !== 'undefined' ? window : globalThis);
