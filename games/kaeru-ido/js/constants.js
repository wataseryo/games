/* constants.js — 調整用の数値（時間は tick＝1/60秒、長さは px。100px＝1m。高さは上が正） */
(function (root) {
  'use strict';
  var KI = root.KI = root.KI || {};
  KI.C = {
    WELL_HEIGHT: 2400, STONE: 40,
    TIME_LIMIT: 7200, VERSUS_TIME_LIMIT: 5400,
    STAR2_TICKS: 4800, STAR3_TICKS: 3600,
    // 高さの帯ごとの難しさ（until px まで）
    BANDS: [
      { until: 400,  moss: 0,    loose: 0,    charge: 48 },
      { until: 800,  moss: 0.20, loose: 0,    charge: 48 },
      { until: 1600, moss: 0.35, loose: 0.10, charge: 42 },
      { until: 99999, moss: 0.45, loose: 0.15, charge: 36 }
    ],
    MAX_BAD_RUN: 3, SAFE_SPAN: 400,
    START_Y: [80, 120],
    // 投げ
    REACH_MIN: 40, REACH_RANGE: 120,      // 仕様 160 → 120（CPU計測で易しすぎ＝クリア中央値42秒だったため）
    SYNC_WINDOW: 6, SYNC_MULT: 1.5, OFFSYNC_WINDOW: 20, OFFSYNC_MULT: 0.6,
    // ↑ SYNC_MULT は仕様 1.35 → 1.5（せーのを使いたくなるように）
    // 飛ぶ・ひっつく
    FLIGHT_TICKS: 54, STICK_EARLY: 8, STICK_LATE: 6, SLIDE_SPEED: 4,
    // ぶら下がり
    ROPE_LENGTH: 320, HANG_OFFSET: 160, HANG_TICKS: 45, JERK_DROP: 40,
    // 疲れ
    TIRE_START: 240, TIRE_SPEED: 0.5, TIRE_START2: 300, TIRE_SPEED2: 1, TIRE_MOSS_SPEED: 3,
    CRUMBLE_TICKS: 150,
    // 水
    // 仕様は 80/120 で再開（水面は開始時 0）だが、最初の1回の失敗で必ず即どぼんになり「支える」場面が起きないため 160px 離した
    WATER_START: -160, WATER_SPEED: 0.15, SPLASH_TICKS: 90, RESPAWN_LOW: 240, RESPAWN_HIGH: 280,
    // 対戦
    VERSUS_AUTO_THROW: 180, AUTO_THROW_C: 0.5, EXIT_POINTS: 3, FLIES_PER_BAND: 2, FLY_BAND: 400,
    // 井戸・進行
    STANDARD_SEED: 1192, MAX_TICKS_PER_FRAME: 5, RESULT_LOCK_MS: 750, READY_SECONDS: 1.6, HINT_THROWS: 5
  };
  KI.MODE = { COOP: 0, VERSUS: 1 };
  KI.ST = { STICK: 0, FLY: 1, SLIDE: 2, HANG: 3, SPLASH: 4 };   // かえるの状態
  KI.STONE = { DRY: 0, MOSS: 1, LOOSE: 2 };
  KI.IN = { NONE: 0, PRESS: 1, RELEASE: 2, CANCEL: 3 };         // 1tick・1人ぶんの入力
  KI.OVER = { NONE: 0, EXIT: 1, TIME: 2 };
  KI.SYNC = { NONE: 0, OK: 1, OFF: 2 };
  KI.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
