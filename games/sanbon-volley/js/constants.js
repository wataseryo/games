/*
 * constants.js — 調整用の数値はすべてここ（時間の単位は tick。60 tick = 1秒）
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley = root.SanbonVolley || {};

  SV.C = {
    TICK_RATE: 60,
    MAX_TICKS_PER_FRAME: 5,

    MODE: { VERSUS: 0, COOP: 1 },
    LANE: { UP: 0, MID: 1, DOWN: 2 },

    // 場面。SERVE: サーブ待ち / FLIGHT: 相手コートへ飛行中 / PASS: セッターへ / TOSS: 打点へ / POINT: 得点後 / OVER: 試合終了
    PHASE: { SERVE: 0, FLIGHT: 1, PASS: 2, TOSS: 3, POINT: 4, OVER: 5 },
    // ネットを越えるボールの種類
    KIND: { SERVE: 0, STRONG: 1, FEINT: 2, WEAK: 3, CHANCE: 4, TOUCH: 5 },
    GRADE: { A: 0, B: 1, C: 2 },
    // 得点の理由
    REASON: { NONE: 0, OMIAI: 1, WRONG_LANE: 2, EARLY: 3, SHUTOUT: 4 },

    // ---- サーブ・レシーブ ----
    SERVE_FLIGHT: 78,
    SERVE_TIMEOUT: 180,
    SERVE_GUARD: 12,          // サーブ待ちになった直後の誤操作よけ（前の得点の連打でサーブが出ないように）
    // [A, B, C] それぞれの [早い側, 遅い側]
    RECEIVE_WINDOW_HARD: [[-3, 3], [-8, 5], [-14, 8]],
    RECEIVE_WINDOW_SOFT: [[-6, 6], [-10, 7], [-16, 9]],
    WHIFF_LOCK: 24,
    RECEIVE_GUARD: 7,

    // ---- トス ----
    PASS_TICKS: [54, 60, 72],   // レシーブ→セッター（A B C）
    TOSS_TICKS: [39, 54, 75],   // セッター→打点（A B C）
    COOP_TOSS_GUARD: 10,

    // ---- スパイク・ブロック ----
    SPIKE_FLIGHT: [27, 33, 39], // 列の差 0・1・2
    FEINT_FLIGHT: 45,
    WEAK_FLIGHT: 57,
    CHANCE_FLIGHT: 78,
    ONETOUCH_FLIGHT: 54,
    FEINT_FROM: -18,            // これより早い押下は無視
    SPIKE_JUST: 5,              // ±この範囲が強打
    SPIKE_LATE: 11,             // ここまでが弱い返球
    FEINT_TELL: -6,             // フェイントの絵を見せ始める時刻
    BLOCK_READY: 18,

    // ---- ラリー・得点 ----
    RALLY_SPEEDUP: 3,           // %
    RALLY_SPEEDUP_FROM: 4,
    RALLY_SPEEDUP_MAX: 18,
    WIN_POINTS: 7,
    POINT_CAP: 9,
    POINT_WAIT: 90,
    RESULT_LOCK_MS: 750,        // 結果画面でキーを受け付けない時間（45 tick）
    STUFF_FREEZE: 10,           // どシャットの絵を止める長さ（描画だけ）

    SPEED_PCT: [120, 100, 88],  // ゆっくり・ふつう・はやい
    SPEED_NAMES: ['ゆっくり', 'ふつう', 'はやい'],
    PRACTICE_PCT: 160,

    // ---- CPU ----（% と tick）
    // hard/soft: 正しい列で拾おうとする率  fooled: フェイントに釣られる率  follow: トスを見てブロックに動く率
    CPU: [
      { name: 'よわい', hard: 50, soft: 88, sigma: 6, react: 34, guess: 10, strong: 65, feint: 8, avoid: 60, follow: 45, fooled: 40 },
      { name: 'ふつう', hard: 64, soft: 95, sigma: 5, react: 24, guess: 25, strong: 72, feint: 18, avoid: 85, follow: 50, fooled: 32 },
      { name: 'つよい', hard: 74, soft: 98, sigma: 4, react: 18, guess: 30, strong: 73, feint: 23, avoid: 92, follow: 55, fooled: 25 },
      { name: 'れんしゅう', hard: 85, soft: 100, sigma: 3, react: 40, guess: 0, strong: 40, feint: 5, avoid: 70, follow: 35, fooled: 30 }
    ],
    CPU_PRACTICE: 3,
    CPU_COOP_HARD_BONUS: 8,
    CPU_COOP_AVOID_BONUS: 10,
    CPU_FAST_ADJUST: [-10, 1, 5], // 強打の速さ（列の差 0・1・2）による拾いやすさの差（%）
    CPU_HABIT_BONUS: 12,        // 同じ列ばかり／ななめばかり狙われたとき、拾えるようになる量（%）
    CPU_HABIT_FOLLOW: 15,       // ストレートが1本多いごとに、ブロックへ動く率に足す量（%）
    CPU_FOOLED_LEARN: 14,       // フェイントを見るたびに、釣られる率が下がる量（%）
    HISTORY: 4,                 // CPU が覚えている、相手の直近の攻撃の数

    // ---- 画面（論理座標）----
    VIEW_W: 960,
    VIEW_H: 540,
    LANE_Y: [190, 300, 410],
    BUTTON_W_TOUCH: 0.18,
    BUTTON_W_PC: 0.13,
    TEAM_COLOR: ['#ff8a2b', '#25b36b'],
    TEAM_DARK: ['#b4530a', '#0d6e3e'],
    LANE_NAME: ['上', '中', '下'],
    GRADE_TEXT: ['Aパス！', 'Bパス', 'C…二段！'],
    SAVE_KEY: 'sanbon-volley'
  };
})(typeof window !== 'undefined' ? window : globalThis);
