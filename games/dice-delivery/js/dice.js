/*
 * dice.js — サイコロの向き（24通り）と転がしの表（design.md 3.3〜3.4）
 *
 * 座標: X=東, Y=上, Z=南（画面の下）。
 * サイコロのローカル座標での面: +Y=1, +Z=2, +X=3, -X=4, -Z=5, -Y=6。
 * 向きは 3x3 の整数回転行列 R（world = R * local）で持ち、
 * 初期向き（単位行列）から 北→東→南→西 の順の幅優先で 24 通りを列挙して番号を振る。
 * この番号付けは対戦コードの互換性に関わるので変えないこと。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};

  // 進行方向の水平ベクトル（world）
  var DIR_VEC = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];

  // 転がす軸 = 上(0,1,0) × 進行方向。この軸のまわりに +角度 回すと進行方向へ倒れる
  function rollAxis(dir) {
    var d = DIR_VEC[dir];
    return [d[2], 0, -d[0]];
  }

  function matMul(a, b) {
    var out = new Array(9);
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
      }
    }
    return out;
  }

  // 単位軸 k のまわりに +90° 回す整数行列（K + k k^T）
  function rot90Matrix(k) {
    var x = k[0], y = k[1], z = k[2];
    return [
      x * x, -z + x * y, y + x * z,
      z + y * x, y * y, -x + y * z,
      -y + z * x, x + z * y, z * z
    ];
  }

  // ローカル法線 → 面の数字
  function faceOfNormal(x, y, z) {
    if (y === 1) return 1;
    if (z === 1) return 2;
    if (x === 1) return 3;
    if (x === -1) return 4;
    if (z === -1) return 5;
    return 6;
  }

  // world 方向 (行 row) を向いているローカル面 = R^T の列 = R の行
  function faceFacing(R, row) {
    return faceOfNormal(R[row * 3], R[row * 3 + 1], R[row * 3 + 2]);
  }

  var DIR_ROT = [0, 1, 2, 3].map(function (d) { return rot90Matrix(rollAxis(d)); });

  // ---- 24 通りを列挙 ----
  var matrices = [];
  var keyToIndex = {};
  var rollTable = [];
  (function enumerate() {
    var identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    matrices.push(identity);
    keyToIndex[identity.join(',')] = 0;
    for (var head = 0; head < matrices.length; head++) {
      for (var dir = 0; dir < 4; dir++) {
        var m = matMul(DIR_ROT[dir], matrices[head]);
        var key = m.join(',');
        if (keyToIndex[key] === undefined) {
          keyToIndex[key] = matrices.length;
          matrices.push(m);
        }
      }
    }
    for (var o = 0; o < matrices.length; o++) {
      rollTable.push([0, 1, 2, 3].map(function (d) {
        return keyToIndex[matMul(DIR_ROT[d], matrices[o]).join(',')];
      }));
    }
  })();

  var ORIENT_COUNT = matrices.length; // 24
  var TOP = new Int8Array(ORIENT_COUNT);
  var SOUTH = new Int8Array(ORIENT_COUNT);
  var EAST = new Int8Array(ORIENT_COUNT);
  for (var o = 0; o < ORIENT_COUNT; o++) {
    TOP[o] = faceFacing(matrices[o], 1);
    SOUTH[o] = faceFacing(matrices[o], 2);
    EAST[o] = faceFacing(matrices[o], 0);
  }

  // (上, 南, 東) から向きの番号を探す（テスト・検算用）
  function orientFromFaces(top, south, east) {
    for (var i = 0; i < ORIENT_COUNT; i++) {
      if (TOP[i] === top && SOUTH[i] === south && EAST[i] === east) return i;
    }
    return -1;
  }

  // 3.4 の表（面の数字だけで計算する版）。行列の結果と一致するかの検算に使う
  function rollFacesByTable(t, s, e, dir) {
    if (dir === 0) return [s, 7 - t, e];
    if (dir === 2) return [7 - s, t, e];
    if (dir === 1) return [7 - e, s, t];
    return [e, s, 7 - t];
  }

  // 起動時の自己確認（design.md 3.4）。問題があれば false
  function selfCheck() {
    var ok = ORIENT_COUNT === 24;
    for (var o = 0; o < ORIENT_COUNT; o++) {
      for (var d = 0; d < 4; d++) {
        var exp = rollFacesByTable(TOP[o], SOUTH[o], EAST[o], d);
        var n = rollTable[o][d];
        if (TOP[n] !== exp[0] || SOUTH[n] !== exp[1] || EAST[n] !== exp[2]) ok = false;
        if (rollTable[n][(d + 2) % 4] !== o) ok = false; // 往復で元に戻る
      }
    }
    if (TOP[0] !== 1 || SOUTH[0] !== 2 || EAST[0] !== 3) ok = false;
    return ok;
  }

  DD.Dice = {
    ORIENT_COUNT: ORIENT_COUNT,
    DIR_VEC: DIR_VEC,
    matrices: matrices,
    rollTable: rollTable,
    TOP: TOP,
    SOUTH: SOUTH,
    EAST: EAST,
    rollAxis: rollAxis,
    faceOfNormal: faceOfNormal,
    orientFromFaces: orientFromFaces,
    rollFacesByTable: rollFacesByTable,
    selfCheck: selfCheck,
    top: function (o) { return TOP[o]; }
  };

  if (typeof console !== 'undefined' && console.assert) {
    console.assert(selfCheck(), '[dice] 向きの表と 3.4 の表が一致しません');
  }
})(typeof window !== 'undefined' ? window : globalThis);
