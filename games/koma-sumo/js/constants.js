/*
 * constants.js — 調整用の定数（design.md 4章・8章・14章）
 * 時間は tick（1/60 秒）、速度は u/秒。tick あたりに換算した値は、計算せずリテラルで書く（12.5）。
 * 物理の値を変えたら RULES_VERSION を上げること（古い版とはオンラインで対戦できなくなる）。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};

  var C = {
    // ---- 版 ----
    APP_VERSION: '1.2.0',
    RULES_VERSION: 3,
    NET_PROTOCOL_VERSION: 2,

    // ---- 時間 ----
    TICK_RATE: 60,
    DT: 0.016666666666666666,
    DT_SLOW: 0.005833333333333333,          // DT × SLOW_SCALE(0.35)

    // ---- 土俵 ----
    RING_RADIUS: 300,
    RIM_WIDTH: 26,
    EDGE_ZONE: 46,
    SHRINK_WARN_TICK: 1080,
    SHRINK_START_TICK: 1200,
    SHRINK_RATE_1: 4,
    SHRINK_PHASE2_TICK: 3000,
    SHRINK_RATE_2: 5,
    RING_MIN_RADIUS: 130,
    ROUND_TIME_LIMIT: 4500,
    START_OFFSET: 90,                       // 設計では 110。外向き突進が俵で止まり、初撃が重くなるよう調整

    // ---- 矢印 ----
    ARROW_PHASE_FULL: 3600,
    ARROW_SPEED: 40,
    ARROW_SPEED_SLOW: 14,
    ARROW_SPEED_FINAL: 46,
    ARROW_HISTORY: 16,

    // ---- 突進・摩擦 ----
    DASH_KEEP: 0.25,
    FRICTION_MUL: 0.955,
    FRICTION_MUL_SLOW: 0.984013779495601,   // 0.955^0.35
    FRICTION_LIN_PER_TICK: 2.5,
    FRICTION_LIN_SLOW: 0.875,               // 2.5 × 0.35
    RIM_BRAKE_PER_TICK: 26.7,
    RIM_BRAKE_SLOW: 9.345,                  // 26.7 × 0.35
    SAVE_MARGIN: 13,
    SAVE_EVENT_GAP: 60,
    MAX_SPEED: 1600,

    // ---- 衝突 ----
    RESTITUTION: 0.6,
    CLASH_TIE_RATIO: 0.2,
    CLASH_MIN_ATK: 150,
    CONTACT_MIN_ATK: 60,                    // これ未満の「触れただけ」は演出・ヒットストップなし（実装で追加）
    KNOCK_BASE: 1.0,
    WINNER_STICK: 0.3,
    RECOIL_EXTRA: 150,
    WOBBLE_HIT_BASE: 10,
    WOBBLE_HIT_PER_ATK: 2,
    WOBBLE_TIE: 5,
    WOBBLE_KNOCK: 0.8,
    WOBBLE_MAX: 200,
    WOBBLE_RECOVER_DELAY: 90,
    WOBBLE_RECOVER_PER_TICK: 0.0667,        // 4%/秒
    EDGE_DASH_BONUS: 1.2,
    EDGE_GUARD: 0.85,
    COMEBACK_DASH_BONUS: 1.15,
    AIM_ASSIST_COS: 0.984807753012208,      // cos(10°)
    AIM_ASSIST_BLEND: 0.6,

    // ---- ヒットストップ・スロー ----
    HITSTOP_DIV: 150,
    HITSTOP_MIN: 2,
    HITSTOP_MAX: 8,
    EDGE_SLOW_MIN: 200,
    EDGE_SLOW_MAX: 700,
    EDGE_SLOW_TICKS: 40,
    EDGE_SLOW_COOLDOWN: 180,
    EDGE_SLOW_WINDOW: 30,

    // ---- ラウンド ----
    READY_TICKS: 54,
    DECIDE_TICKS: 120,
    DECIDE_SLOW_TICKS: 36,
    BIG_HIT_ATK: 1000,
    KIMARITE_NO_CONTACT_TICKS: 60,
    KIMARITE_RECENT_DASH_TICKS: 90,
    DENSHAMICHI_TICKS: 240,
    YORIKIRI_SPEED: 350,
    KNOCK_TRACK_MIN_SPEED: 30,              // ふっとばし距離の計測を終える速さ

    // ---- 進行・画面 ----
    ROUNDS_TO_WIN_VERSUS: 3,
    ROUNDS_TO_WIN_CPU: 2,
    ROUNDS_TO_WIN_ONLINE: 3,
    ROUNDS_TO_WIN_GAUNTLET: 1,
    ROUNDS_TO_WIN_GAUNTLET_EARLY: 2,       // 序盤（GAUNTLET_EARLY_UNTIL 人目まで）は2本先取にして、1回のミスで終わりにくくする
    GAUNTLET_EARLY_UNTIL: 10,
    TOUCH_DEAD_BAND: 0.04,
    PAUSE_LONG_PRESS_MS: 500,
    SELECT_LONG_PRESS_MS: 500,
    RESULT_INPUT_LOCK_MS: 800,
    CHECK_ADVANCE_MS: 600,
    SELECT_ADVANCE_MS: 500,
    GAUNTLET_INTRO_MS: 1500,
    MAX_TICKS_PER_FRAME: 5,
    MAX_FRAME_MS: 100,
    RING_SCREEN_FIT_W: 0.94,
    RING_SCREEN_FIT_H: 0.62,
    RING_SCREEN_FIT_H_SOLO: 0.66,
    RING_SCREEN_FIT_LANDSCAPE: 0.80,

    // ---- 演出 ----
    SHAKE_MAX_PX: 14,
    SHAKE_DIV: 80,
    SHAKE_DECAY_MS: 250,
    SPARK_MIN: 12,
    SPARK_MAX: 20,
    ZOOM_EDGE_SLOW: 1.08,
    ZOOM_DECIDE: 1.15,
    KIMARITE_SHOW_MS: 1100,
    CALLOUT_MS: 1000,
    RENDER_SMOOTH_MS: 80,
    MASTER_VOLUME: 0.6,
    VOLUME_LEVELS: [0.3, 0.6, 0.9],

    // ---- CPU ----
    CPU_HISTORY_TICKS: 30,
    CPU_MIN_REACTION: 9,                    // 0.15 秒より速く反応しない（6.3）
    DEMO_CPU_LEVEL: 1,

    // ---- オンライン ----
    PEER_ID_PREFIX: 'komasumo-r1-',
    ROOM_CODE_ALPHABET: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
    ROOM_CODE_RANDOM_LEN: 5,
    ROOM_CREATE_RETRY: 3,
    INPUT_DELAY_MIN: 2,
    INPUT_DELAY_MAX: 5,
    MAX_ROLLBACK_TICKS: 10,
    MAX_INPUT_RESEND: 30,
    TIME_SYNC_THRESHOLD: 2,
    TIME_SYNC_SKIP_EVERY: 20,
    PING_INTERVAL_SELECT_MS: 500,
    PING_INTERVAL_MATCH_MS: 1000,
    RTT_GOOD_MS: 80,
    RTT_OK_MS: 160,
    RTT_WARN_MS: 250,
    RTT_WARN_HOLD_MS: 5000,
    SERVER_OPEN_TIMEOUT_MS: 10000,
    CONNECT_TIMEOUT_MS: 15000,
    STALL_NOTICE_MS: 500,
    DISCONNECT_TIMEOUT_MS: 8000,
    AWAY_FORFEIT_MS: 20000,
    BACK_COUNTDOWN_MS: 3000,
    HASH_INTERVAL_TICKS: 60,
    HASH_KEEP: 10,
    DESYNC_WARN_COUNT: 3,
    DECIDE_VERIFY_TIMEOUT_MS: 1500,
    INPUT_RESEND_MS: 50
  };

  // ---- フェーズ（数値で持つ）----
  C.PHASE = { READY: 0, ACTIVE: 1, DECIDED: 2, MATCH_OVER: 3 };

  // ---- 決まり手 ----
  C.KIMARITE = {
    NONE: 0, DOUTAI: 1, ISAMIASHI: 2, FUMIHAZUSHI: 3, UCCHARI: 4,
    DENSHAMICHI: 5, HAJIKIDASHI: 6, YORIKIRI: 7, OSHIDASHI: 8, DRAW: 9
  };
  C.KIMARITE_TEXT = [
    { name: '', line: '' },
    { name: '同体', line: '同体！ 取り直し！' },
    { name: '勇み足', line: 'ひとりで落ちたー！' },
    { name: 'ふみ外し', line: '土俵が逃げた！' },
    { name: 'うっちゃり', line: '土俵際の大逆転！' },
    { name: '電車道', line: '一直線！' },
    { name: 'はじき出し', line: 'ふっとんだー！' },
    { name: '寄り切り', line: 'じわじわ押し切った！' },
    { name: '押し出し', line: '押し出し！' },
    { name: '時間いっぱい', line: '時間いっぱい！ 取り直し！' }
  ];

  // ---- コマのタイプ（8.2）。CPU つよいどうしの自動対戦で勝率 42〜58% に入るよう調整済み（design.md 8.2 に反映）----
  // 3番目からは、くせのあるタイプ。書かなければふつうと同じ
  //   fm / fmSlow … 1 tick の摩擦（大きいほどすべる。fmSlow は fm の 0.35 乗）、guard … はじかれる強さの倍率、
  //   bounce … ぶつかったときの跳ね返りの上乗せ、arrowPct … 矢印の速さ（%、整数）
  // 並び順は変えない・間に足さない（オンラインと保存が添字を使う）
  C.TYPES = [
    { id: 'heavy',  name: 'おもい', radius: 30, mass: 1.1,  dashSpeed: 805, cooldown: 50, note: '重くて 当たり負けしにくい' },
    { id: 'normal', name: 'ふつう', radius: 28, mass: 1.0, dashSpeed: 900, cooldown: 36, note: 'くせがなく あつかいやすい' },
    { id: 'light',  name: 'かるい', radius: 26, mass: 0.97, dashSpeed: 940, cooldown: 25, note: 'すばやく 何度もつっこめる' },
    { id: 'slip',   name: 'すべる', radius: 28, mass: 1.05, dashSpeed: 830, cooldown: 27, fm: 0.96, fmSlow: 0.9858132, note: 'つるーっと遠くまで すべる' },
    { id: 'guard',  name: 'ふんばる', radius: 28, mass: 1.0, dashSpeed: 860, cooldown: 38, guard: 0.8, note: 'はじかれても ふみとどまる' },
    { id: 'bounce', name: 'はねる', radius: 28, mass: 1.0, dashSpeed: 900, cooldown: 34, bounce: 0.3, note: 'ぶつかると ふたりとも大きく跳ねる' },
    { id: 'boar',   name: 'いっぱつ', radius: 28, mass: 1.02, dashSpeed: 975, cooldown: 65, note: '一撃がつよい。次まで時間がかかる' },
    { id: 'spin',   name: 'くるくる', radius: 27, mass: 0.96, dashSpeed: 875, cooldown: 42, arrowPct: 140, note: '矢印が はやく回る' }
  ];
  C.TYPE_NORMAL = 1;

  // ---- スキン（8.3）。type は C.TYPES の添字。colors は artist が描き分けに使う ----
  C.SKINS = [
    { id: 'daifuku',  name: 'だいふく', type: 0, base: '#f4efe4', accent: '#d9cfbd', unlock: null },
    { id: 'ishiusu',  name: 'いしうす', type: 0, base: '#8d8f94', accent: '#5d6066', unlock: null },
    { id: 'kohaku',   name: 'こはく',   type: 1, base: '#f6f1ea', accent: '#d7413a', unlock: null },
    { id: 'mikan',    name: 'みかん',   type: 1, base: '#f39a2b', accent: '#4c9a3a', unlock: null },
    { id: 'tonbo',    name: 'とんぼ',   type: 2, base: '#7cbf4a', accent: '#f0d23a', unlock: null },
    { id: 'ramune',   name: 'らむね',   type: 2, base: '#8fd3ef', accent: '#ffffff', unlock: null },
    { id: 'kingyo',   name: 'きんぎょ', type: 1, base: '#e2483a', accent: '#ffffff', unlock: { kind: 'gauntlet', n: 3, text: '勝ち抜き 3人' } },
    { id: 'kaminari', name: 'かみなり', type: 2, base: '#f5cf2e', accent: '#222222', unlock: { kind: 'beatStrong', text: 'CPU つよいに勝つ' } },
    { id: 'mizutama', name: 'みずたま', type: 1, base: '#f3a3bf', accent: '#ffffff', unlock: { kind: 'friendMatches', n: 5, text: 'ふたりで・オンラインを合わせて 5試合' } },
    { id: 'okkochoi', name: 'おっちょこちょい', type: 2, base: '#c99a63', accent: '#f4f0e6', unlock: { kind: 'selfOuts', n: 10, text: '勇み足を通算 10回' } },
    { id: 'kinkoma',  name: 'きんのコマ', type: 0, base: '#e9c04a', accent: '#fff3b0', unlock: { kind: 'gauntlet', n: 12, text: '勝ち抜き 12人' } },
    { id: 'yokozuna', name: 'よこづな', type: 0, base: '#2b2522', accent: '#f6f3ea', unlock: { kind: 'gauntlet', n: 25, text: '勝ち抜き 25人' } },
    { id: 'koori',    name: 'こおり',   type: 3, base: '#bfe6f2', accent: '#ffffff', unlock: null },
    { id: 'sekken',   name: 'せっけん', type: 3, base: '#f3c6dc', accent: '#ffffff', unlock: null },
    { id: 'tako',     name: 'たこ',     type: 4, base: '#d65a4a', accent: '#ffd9c9', unlock: null },
    { id: 'takenoko', name: 'たけのこ', type: 4, base: '#c79a5a', accent: '#7a5424', unlock: null },
    { id: 'purin',    name: 'ぷりん',   type: 5, base: '#f6d87a', accent: '#8a4a1c', unlock: null },
    { id: 'kaeru',    name: 'かえる',   type: 5, base: '#6dbb58', accent: '#d8f0b0', unlock: null },
    { id: 'shishi',   name: 'いのしし', type: 6, base: '#8a5a3a', accent: '#5a3820', unlock: null },
    { id: 'hanabi',   name: 'はなび',   type: 6, base: '#27305e', accent: '#ff8a5c', unlock: { kind: 'friendMatches', n: 10, text: 'ふたりで・オンラインを合わせて 10試合' } },
    { id: 'kazagu',   name: 'かざぐるま', type: 7, base: '#fff6e8', accent: '#e8563e', unlock: null },
    { id: 'taifu',    name: 'たいふう', type: 7, base: '#5a8fb0', accent: '#eaf6ff', unlock: { kind: 'gauntlet', n: 8, text: '勝ち抜き 8人' } }
  ];
  C.CPU_NAMES = ['すあま', 'きなこ', 'ぽんせん', 'あめだま', 'かりんとう', 'せんべい', 'わたあめ', 'こんぺいとう'];

  // ---- プレイヤーの色（8.4）----
  C.PLAYER_COLORS = ['#e8553d', '#2f6fd6'];

  // ---- CPU の難易度（6.3・6.5）。時間は tick・秒・ミリ秒を表のとおりに ----
  C.CPU_LEVEL_NAMES = ['よわい', 'ふつう', 'つよい'];
  C.CPU_LEVEL_NICK = ['ちびっこ', 'わんぱく', 'ガキ大将'];
  C.CPU_PARAMS = [
    // 初心者モデル（tests の novice）に対する勝率が 75 / 50 / 25% 前後になるよう調整済み
    { reactionDelay: 28, timingSigma: 160, thinkMin: 0.9,  thinkMax: 2.0, leadTime: 0,    dodgeRate: 0,    safetyRate: 0.5,  carelessRate: 0.35, ucchari: false },
    { reactionDelay: 14, timingSigma: 80,  thinkMin: 0.35, thinkMax: 0.9, leadTime: 0.1,  dodgeRate: 0.15, safetyRate: 0.85, carelessRate: 0.12, ucchari: false },
    { reactionDelay: 9,  timingSigma: 40,  thinkMin: 0.2,  thinkMax: 0.5, leadTime: 0.2,  dodgeRate: 0.45, safetyRate: 0.97, carelessRate: 0.04, ucchari: true }
  ];
  C.CPU_PARAMS_ONI = { reactionDelay: 9, timingSigma: 22, thinkMin: 0.15, thinkMax: 0.4, leadTime: 0.25, dodgeRate: 0.7, safetyRate: 0.99, carelessRate: 0.01, ucchari: true };
  // 勝ち抜きの節: [何人目, パラメータ]
  // 初心者モデルで平均 4.4 人抜き（tests の勝ち抜きの節）になるよう、強くなる段階を遅らせてある
  C.GAUNTLET_RAMP = [[6, 0], [12, 1], [16, 2], [20, 'oni']];

  // ---- 番付（7.2）----
  C.BANZUKE = [
    [0, '序ノ口'], [2, '序二段'], [3, '三段目'], [5, '幕下'], [7, '十両'],
    [9, '前頭'], [12, '小結'], [15, '関脇'], [18, '大関'], [25, '横綱']
  ];

  // 開発用: 突進距離・勝率の計算に使う
  C.DEV_BALANCE_ROUNDS = 600;

  KS.C = C;
})(typeof window !== 'undefined' ? window : globalThis);
