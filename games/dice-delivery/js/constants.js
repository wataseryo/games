/*
 * constants.js — 調整用の定数（design.md 11章）
 * すべてのファイルは名前空間 DiceDelivery（DD）にぶら下げる。
 * Node（テスト）でも読み込めるよう、window が無ければ globalThis を使う。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};

  DD.C = {
    // ---- 盤面・表示 ----
    BOARD_MAX_W: 8,
    BOARD_MAX_H: 8,
    PITCH_DEG: 60,
    HUD_TOP_CSS_PX: 96,
    HUD_BOTTOM_CSS_PX: 80,
    // 横持ちの小さい画面（HUD を盤面の左右に置き、リザルトのカードを右に出す）の条件。
    // style.css の「@media (orientation: landscape) and (max-height: 540px)」と必ず同じ文字列にする
    // （main.js の起動時の確認で、ずれていたら console に警告を出す）
    SIDE_LAYOUT_MEDIA: '(orientation: landscape) and (max-height: 540px)',
    // 一言ヒント（hint 欄に出す）
    DAILY_BEGINNER_HINT: '上の目がお届け目になるように転がそう。数字は転がした先で上に来る目',
    DAILY_BEGINNER_UNTIL_STAGE: 5, // この面をクリアしていない人の「今日の配達」はガイド ON＋一言ヒントで始める
    WALL_HEIGHT: 0.6,
    BOARD_THICKNESS: 0.25, // 盤面の手前の厚み（マス単位）
    DPR_MAX: 3,
    MAX_FRAME_DT_MS: 100, // 1フレームの delta の上限

    // ---- アニメーション（ms） ----
    ROLL_MS: 140,
    UNDO_MS: 110,
    BUMP_MS: 120,
    BUMP_ANGLE_DEG: 12,
    FALL_MS: 450,
    LAND_SQUASH_MS: 70,
    LAND_SQUASH_RATIO: 0.06,
    CLEAR_SEQUENCE_MS: 900,
    REPLAY_STEP_MS: 350,
    BOARD_INTRO_ROW_DELAY_MS: 15,
    BOARD_INTRO_ROW_MS: 160,
    COMPARE_ROW_REVEAL_MS: 250,
    INPUT_BUFFER_SIZE: 1,
    IDLE_BREATH_PERIOD_MS: 1600,
    IDLE_BREATH_RATIO: 0.02,
    COUNTDOWN_STEP_MS: 700,
    TOAST_MS: 1500,
    INPUT_LOCK_MS: 350,     // 画面が変わった直後、Enter・Space・タップを受け付けない時間（連打の誤操作防止）
    CONFIRM_TWICE_MS: 3000, // 「答えを見る」「スキップ」の2回押しの受付時間

    // ---- 入力 ----
    SWIPE_MIN_PX: 24,
    SWIPE_AXIS_RATIO: 1.2,
    TAP_MAX_MOVE_PX: 10,

    // ---- ルール・スコア ----
    UNDO_PENALTY: 1,
    FALL_PENALTY: 2,
    RANK_A_MARGIN: 2,
    TA_DURATION_SEC: 180,
    TA_BONUS_SEC_S: 5,
    TA_BONUS_SEC_A: 2,
    TA_SKIP_PENALTY_SEC: 10,
    TA_POINTS_PER_OPT: 10,
    TA_RANK_MULT: { S: 2.0, A: 1.5, B: 1.0 },
    TA_STREAK_BONUS: 10,
    TA_STREAK_BONUS_MAX: 100,
    TA_WARNING_SEC: 10,

    // ---- 対戦コード ----
    ROOM_CODE_ALPHABET: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
    ROOM_CODE_RANDOM_LEN: 5,
    ROOM_PROBLEM_COUNT: 5,
    ROOM_EXCESS_PENALTY_SEC: 5,
    ROOM_SKIP_TIME_SEC: 120,
    ROOM_PROBLEM_TIME_CAP_SEC: 600,
    RESULT_CODE_PREFIX: 'DD1',
    RESULT_FORMAT_VERSION: 1,
    RESULT_VERSION_BITS: 4,
    RESULT_ATTEMPT_BITS: 4,
    RESULT_TIME_BITS: 13,
    RESULT_MOVES_BITS: 7,
    RESULT_PAYLOAD_CHARS: 23,
    RESULT_CHECK_CHARS: 3,
    // 秘密情報ではない（ソースに書いてよい）。変えると過去の結果コードが読めなくなる
    CHECK_SALT: 'korokoro-dice-binn',
    ROOM_MAX_RIVALS: 8,
    ROOM_HISTORY_MAX: 30,
    ROOM_ATTEMPTS_MAX: 15,
    ROOM_RECENT_SHOWN: 5,
    RIVAL_NAME_MAX_LEN: 8,

    // ---- 生成 ----
    GENERATOR_VERSION: 'v1',
    GEN_MAX_ATTEMPTS: 300,
    GEN_MIN_REACHABLE: 0.6,
    DAILY_EPOCH: '2026-12-15',
    DAILY_HISTORY_DAYS: 60,
    STAGE_COUNT: 30,
    HANDMADE_COUNT: 10,

    // ---- 音 ----
    MASTER_VOLUME: 0.5,
    FACE_NOTES_HZ: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
  };

  // 生成パラメータ（7章・8章・5.3.3 の表をそのままデータに）
  // randomOrient=false なら開始向きは標準（上1・南2・東3）
  function P(W, H, walls, holes, oneways, gates, optMin, optMax, minDetour, minDist, randomOrient) {
    return { W: W, H: H, walls: walls, holes: holes, oneways: oneways, gates: gates,
      optMin: optMin, optMax: optMax, minDetour: minDetour, minDist: minDist, randomOrient: randomOrient };
  }

  // ステージ 11〜30。from〜to の面に適用（10面＝7×7・最短14 の手作り面から、なだらかに上がるように）
  // hint は、その区間の最初の面（from）だけに出す一言
  DD.C.STAGE_PARAMS = [
    { from: 11, to: 14, params: P(6, 6, 4, 1, 1, 0, 8, 10, 2, 4, false),
      hint: 'ここからは配達所が作った町。新しい道も試してみよう' },
    { from: 15, to: 18, params: P(6, 6, 4, 2, 1, 0, 9, 11, 2, 5, true),
      hint: '最初の目をよく見て（ここからスタートの向きが毎回ちがいます）' },
    { from: 19, to: 22, params: P(6, 6, 5, 3, 1, 1, 10, 12, 4, 5, true) },
    { from: 23, to: 26, params: P(7, 7, 6, 4, 2, 1, 12, 14, 4, 6, true) },
    { from: 27, to: 28, params: P(7, 7, 7, 5, 2, 2, 14, 16, 6, 6, true) },
    { from: 29, to: 30, params: P(7, 7, 7, 5, 2, 2, 15, 17, 6, 6, true) }
  ];

  // タイムアタック。minSolved 以上で適用（minDist は表に無いので盤面サイズから決めた）
  DD.C.TA_TIERS = [
    { minSolved: 0, params: P(5, 5, 2, 0, 0, 0, 4, 6, 2, 3, false) }, // 最初の段は標準の向き（ウォームアップ）
    { minSolved: 3, params: P(5, 5, 3, 2, 0, 0, 6, 8, 2, 4, true) },
    { minSolved: 6, params: P(6, 6, 4, 3, 1, 0, 7, 10, 2, 5, true) },
    { minSolved: 10, params: P(6, 6, 4, 3, 1, 1, 8, 11, 4, 5, true) },
    { minSolved: 15, params: P(7, 7, 6, 4, 2, 1, 10, 13, 4, 6, true) }
  ];

  DD.C.DAILY_PARAMS = P(6, 6, 5, 3, 1, 1, 10, 13, 4, 5, true);

  // 対戦コードの5問（5.3.3）
  DD.C.ROOM_PROBLEM_PARAMS = [
    P(5, 5, 3, 1, 0, 0, 5, 7, 2, 4, true),
    P(5, 5, 3, 2, 0, 0, 6, 8, 2, 4, true),
    P(6, 6, 4, 2, 1, 0, 8, 10, 2, 5, true),
    P(6, 6, 4, 3, 1, 1, 9, 12, 4, 5, true),
    P(7, 7, 6, 4, 2, 1, 11, 14, 4, 6, true)
  ];

  // 方向: 0=北, 1=東, 2=南, 3=西
  DD.C.DX = [0, 1, 0, -1];
  DD.C.DY = [-1, 0, 1, 0];
  DD.C.DIR_NAMES = ['北', '東', '南', '西'];
})(typeof window !== 'undefined' ? window : globalThis);
