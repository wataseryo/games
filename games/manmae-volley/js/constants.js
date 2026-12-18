/*
 * constants.js — 調整用の数値（時間は tick。60 tick = 1秒。長さは m）
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley = root.ManmaeVolley || {};

  MV.C = {
    TICK_RATE: 60,
    MAX_TICKS_PER_FRAME: 5,
    SAVE_KEY: 'manmae-volley-v1',

    MODE: { VERSUS: 0, COOP: 1 },
    PHASE: { SERVE: 0, FLIGHT: 1, PASS: 2, TOSS: 3, HANG: 4, POINT: 5, OVER: 6 },
    KIND: { SERVE: 0, STRONG: 1, WEAK: 2, FEINT: 3, CHANCE: 4, TOUCH: 5 },
    GRADE: { A: 0, B: 1, C: 2 },
    BTN: { ACT: 1, FEINT: 2, KBD: 4 },

    // ---- 試合 ----
    WIN_POINTS: 7, POINT_CAP: 9, POINT_WAIT: 100,
    SERVE_TIMEOUT: 150, SERVE_GUARD: 20,
    EASY_POINTS: 2, EASY_PCT: 130,      // ひとり用：最初の2点はゆっくり

    // ---- ボールの時間 ----
    SERVE_FLIGHT: 84, CHANCE_FLIGHT: 84, SOFT_FLIGHT: 60, TOUCH_FLIGHT: 66,
    STRONG_FLIGHT: 36,                  // 対戦のとき（CPU が打つときは CPU の表）
    STRONG_FLIGHT_VS_CPU: 33,           // 人が CPU に打つとき。速いほど打った手応えが出る
    PASS_TICKS: [52, 56, 66], TOSS_TICKS: [54, 54, 60], HANG_TICKS: [60, 48, 36],
    RALLY_SPEEDUP: 3, RALLY_SPEEDUP_FROM: 4, RALLY_SPEEDUP_MAX: 15,

    // ---- レシーブ ----
    GRADE_DIST: [0.20, 0.38, 0.62],
    TOSS_DIST: [0.20, 0.35],            // 協力のトス（A・B。それより外は C）
    STILL_SPEED: 1.5, SPEED_SPAN: 6,    // 手の速さは直前 SPEED_SPAN tick の移動から
    HAND_SPEED: 5.5, KBD_ASSIST: 0.8,
    HAND_X: 2.2, HAND_Y_MIN: 0.4, HAND_Y_MAX: 1.9, HAND_HOME_Y: 1.0,
    AUTO_RECEIVE: [0, 50, 85, 75, 85, 90],  // 自分が跳んだとき、相棒が拾う率（KIND の順）
    AUTO_B_PCT: 70,

    // ---- スパイク・ブロック ----
    SWEET: [0.30, 0.80],
    BLOCK_SHUT: 0.14, BLOCK_TOUCH: 0.23, BLOCK_RISE: 12,
    BLOCK_HAND_SPEED: 2.0, BLOCK_X: 0.65,
    BLOCK_B_WIDTH: 0.7, BLOCK_MAIN_WIDTH: 1.4,   // 2枚目の幅（B のとき）／人が自分で跳んだときの幅
    BLOCK_SINGLE: [-0.35, 0, 0.35],
    BLOCK_PAIRS: [[-0.43, 0.04], [-0.04, 0.43], [-0.45, 0.45]],
    HUMAN_PARTNER_DRIFT: 0.15,          // 人のチームの相棒の手が流れる速さ
    REACH_X: 2.0, CROSS_X: 0.65,

    // ---- 位置（自分のチームから見た値。z は奥が＋）----
    NET_TOP: 2.30, NET_BOTTOM: 1.30, BALL_R: 0.105, COURT_X: 3, COURT_Z: 6,
    HAND_Z: -3.6, HIT: [0, 2.95, -1.5], HANG_DROP: 0.10,
    SERVE_POS: [0, 2.2, -6.3], SET_POS: [0.9, 2.1, -0.9],
    COOP_TOSS_POS: [0, 2.05, -1.3], COOP_TOSS_X: 0.5,
    TOUCH_X: 1.0,                       // チャンス・ワンタッチの届く横幅
    HISTORY: 5,
    PEAK: [1.6, 0.15, 0.9, 1.0, 2.2, 1.0],            // KIND の順
    TARGET_Y: [[0.7, 1.2], [0.6, 1.5], [0.7, 1.2], [0.5, 0.65], [1.1, 1.1], [1.1, 1.1]],
    PASS_PEAK: [1.2, 1.6, 2.4], TOSS_PEAK: [1.1, 1.3, 1.6],
    GRAVITY: 9.8 / 3600,

    // ---- 見た目 ----
    BALL_DRAW_SCALE: 1.6, SHAKE: 1.0, MAX_DPR: 2,
    RESULT_LOCK_MS: 750,

    SPEED_PCT: [120, 100, 88], SPEED_NAMES: ['ゆっくり', 'ふつう', 'はやい'],

    COOP_FLIGHT_CUT: 4,                 // 協力のときは、CPU の強打をこの tick だけ速く

    // ---- CPU ----
    // flight: 強打が届くまで / react: レシーブの動き出し / hard, soft, feint: 狙いのずれ（標準偏差 m）
    // jump: ブロックに跳ぶ率 / drift: ブロックの手の速さ / mix: 強打・フェイントの率 / gap: すき間へ打つ率 / tell: ねらいを肩に出す時期 / habit: 相手がよく打つ方へ、先に寄る度合い / recheck: 打つ何 tick 前に、ふさがれたねらいを選び直すか（0＝しない。跳んで止める人が、ぎりぎりで動く余地）
    CPU: [
      { name: 'よわい', flight: 50, react: 20, hard: 0.60, soft: 0.30, feint: 0.42, jump: 20, drift: 0, strong: 55, feintPct: 8, gap: 40, tell: 24, habit: 0, recheck: 0 },
      { name: 'ふつう', flight: 40, react: 14, hard: 0.54, soft: 0.22, feint: 0.36, jump: 35, drift: 0.3, strong: 70, feintPct: 15, gap: 65, tell: 18, habit: 0.5, recheck: 0 },
      { name: 'つよい', flight: 34, react: 10, hard: 0.45, soft: 0.16, feint: 0.28, jump: 50, drift: 0.6, strong: 73, feintPct: 22, gap: 82, tell: 14, habit: 0.8, recheck: 9 }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
