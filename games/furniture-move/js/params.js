/*
 * 調整用パラメータ（design.md 11章）と荷物の表（4章）
 * 数値をいじるときはここだけを見ればよいようにまとめてある。
 * DOM を触らないので Node のテストからも読み込める。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};

  var P = {
    // --- 画面・時間 ---
    WORLD_W: 960,
    WORLD_H: 540,
    HUD_H: 44,                 // ワールドの上に置く情報帯の高さ（論理px）
    PHYSICS_DT: 1 / 120,
    MAX_SUBSTEPS: 8,
    MAX_FRAME_DT: 0.1,         // 1フレームの経過時間の上限（タブ復帰時などの暴走防止）
    INTRO_TIME: 1.2,           // 「よろしくねぇ」の間は動けない（時計も止まっている）
    HOIST_INTRO_TIME: 3.0,     // 吊り上げは操作説明が長いので、読む時間をとる

    // --- 作業員 ---
    PLAYER_RADIUS: 13,
    PLAYER_MASS: 1,
    PLAYER_SPEED: 150,
    PLAYER_ACCEL: 1200,
    PLAYER_DECEL: 1600,
    STAIR_WALK_MULT: 0.75,

    // --- 手と取っ手のバネ ---
    GRIP_STIFFNESS: 260,
    GRIP_DAMPING: 22,
    // 仕様は 0.35。0.35 だと引き戻しが歩く加速(1200)を 13px の伸びで上回り、
    // 手が絶対にすっぽ抜けない（笑いが消える）ため下げた。報告に記載。
    PULLBACK_RATIO: 0.1,
    GRIP_BREAK_DIST: 42,
    GRIP_BREAK_TIME: 0.15,
    REGRAB_DIST: 22,
    STUN_TIME: 0.6,
    GRIP_PARTNER_GRACE: 0.4,   // 片方が抜けた直後、もう片方が続けて抜けない猶予
    ARM_STRAIN_RATIO: 0.7,     // 伸びがこの割合をこえると腕がぷるぷる

    // --- 荷物の減衰 ---
    DAMP_CARRY: 6,
    ANG_DAMP_CARRY: 8,
    DAMP_DROP: 20,
    CASTER_DAMP_MULT: 0.25,
    CASTER_ANG_DAMP_MULT: 0.4,
    INERTIA_SCALE: 1.0,
    MAX_ITEM_SPEED: 400,
    MAX_ANG_SPEED: 6,
    CORNER_CIRCLE_R: 7,        // 当たり円：四隅に足す小さい円の半径

    // --- 壁 ---
    WALL_RESTITUTION: 0.15,
    WALL_FRICTION: 0.3,
    COLLISION_ITERATIONS: 4,
    SLOP: 0.5,
    PUSH_RATIO: 0.8,
    HIT_SPEED_SMALL: 55,
    HIT_SPEED_BIG: 170,
    HIT_COOLDOWN: 0.35,

    // --- 壊れ物 ---
    BREAK_SPEED: 60,
    PROP_TOUCH_MARGIN: 4,
    FRAME_RANGE: 30,
    FRAME_COOLDOWN: 0.5,

    // --- 持ち上げ ---
    LIFT_SPEED_MULT: 0.8,
    LIFT_RECOVER: 1.5,
    SYNC_PERFECT: 0.2,
    SYNC_BONUS: 0.25,
    TILT_GRACE: 0.4,
    TILT_SPEED_MULT: 0.6,
    TILT_SPILL_INTERVAL: 1.0,
    HEAVY_DROP_MASS: 2.0,      // 持ち上げ中に片方が離すと落下扱いになる重さ

    LOWER_GRACE: 0.25,         // 重い荷物を下ろすとき、2人の離すタイミングのずれをここまで許す（荷物の lowerGrace があればそちら）
    LET_GO_TIME: 0.4,          // ドアのある現場：手を離すボタンをこの秒数押し続けると、荷物をそっと置く

    // --- 階段 ---
    STAIR_SLIDE_ACCEL: 140,
    STAIR_SLIDE_SPEED: 70,     // 滑り落ちる速さの上限（仕様にない値。下ろすと必ず滑るように）
    STAIR_STEP_PX: 24,         // この距離すべるごとに「ゴトン」

    // --- 水槽 ---
    SLOSH_K: 30,
    SLOSH_DAMP: 3,
    // 仕様は 0.004。その値だと壁に全力でぶつけても水面が 0.1 しか傾かず一滴もこぼれないため上げた。
    SLOSH_GAIN: 0.024,
    SLOSH_SPLASH_COOLDOWN: 0.3,
    WATER_PER_SPLASH: 3,
    WATER_PER_TILT: 5,
    FISH_JUMP_CHANCE: 0.25,

    // --- 猫 ---
    CAT_RADIUS: 16,
    CAT_WAKE_DIST: 30,
    CAT_RUN_TIME: 0.9,
    CAT_RESPAWN_MIN_DIST: 150,

    // --- エレベーター ---
    ELEV_HOLD: 1.5,            // 全員がかごに入ってからドアが閉まり始めるまで
    ELEV_CLOSE: 1.2,           // ドアが閉まる時間（この間にはみ出すと はさまる）
    ELEV_OPEN: 0.6,

    // --- こぼれ物 ---
    DEBRIS_FRICTION: 260,      // 床を転がるときの減速（px/秒²）
    DEBRIS_RADIUS: 6,

    // --- 置き場 ---
    GOAL_POS_TOL: 18,
    GOAL_ANGLE_TOL: 20 * Math.PI / 180,
    GOAL_MAX_SPEED: 20,
    GOAL_HOLD_TIME: 1.0,

    // --- お金 ---
    TIME_BONUS_PER_SEC: 100,
    // ★2：手取り ≥ 基本報酬 × STAR2_RATIO
    // ★3：レベルごとの star3Time 秒以内 かつ 修理代 ≤ 基本報酬 × STAR3_REPAIR_RATIO（ほぼノーキズ）
    STAR2_RATIO: 0.75,
    STAR3_REPAIR_RATIO: 0.05,
    COST: {
      smallHit: 1500,
      bigHit: 4000,
      dragPerPx: 15,
      drop: 3000,
      vase: 10000,
      pot: 4000,
      frame: 6000,
      waterPerPct: 150,
      fish: 2500,
      cat: 1000,
      stair: 1500
    },
    DRAG_MIN_SPEED: 8,         // これより遅い動きでは引きずり跡を付けない
    DRAG_MONEY_STEP: 1000,     // 引きずり跡の修理代はこの額ごとに「−¥」を浮かべる

    // --- モード ---
    TIME_EASE: 2.0,            // 制限時間のゆとり。全現場の制限時間にかける（★3 の時間には、かけない）
    SOLO_TIME_MULT: 1.3,
    DUAL_TIME_MULT: 1.5,
    CPU_LIFT_DELAY: 0.15,
    CPU_RELEASE_DELAY: 0.1,

    // --- タッチ・演出 ---
    STICK_RADIUS: 60,
    STICK_DEADZONE: 0.12,
    LIFT_BUTTON_SIZE: 88,
    SHAKE_HIT_BIG: 4,
    SHAKE_DROP: 6,
    HITSTOP_BIG: 0.05,
    RESTART_HOLD: 0.5,
    RESULT_DELAY: 1.2,         // 部屋の惨状を見せてから請求書を出すまで
    HINT_TIME: 4.0,            // ヒントを出しておく秒数
    HINT_MIN: 2.5,             // 動き出しても、最低この秒数は出しておく

    // =============================================================
    // 完成版で足した値（design.md 10.2）
    // =============================================================
    // --- 章ごとの難しさ（4.3）。limit = timeLimit / T、star3 = star3Time / T（T＝自動運転の時間） ---
    CHAPTER_TIME_BANDS: {
      1: { limit: [1.6, 2.0], star3: [1.15, 1.3] },
      2: { limit: [1.6, 2.1], star3: [1.15, 1.35] },
      3: { limit: [1.6, 2.1], star3: [1.15, 1.35] },
      4: { limit: [1.6, 2.1], star3: [1.15, 1.35] },
      5: { limit: [1.6, 2.1], star3: [1.15, 1.35] },
      EX: { limit: [1.6, 1.9], star3: [1.2, 1.3] }
    },
    // 経路の一番せまい所のすきま（下限 px）。1章は試作の実測値（0.5px）をそのまま下限にする
    CHAPTER_MIN_GAP: { 1: 0.5, 2: 6, 3: 5, 4: 4, 5: 3, EX: 3 },
    STAR3_REPAIR_RATIO_EX: 0.03,
    STAR3_REPAIR_MIN_EX: 1500,   // 上級の★3：小キズ1回ぶんまでは必ず許す

    // --- 閉まるドア ---
    DOOR_OPEN_TIME: 0.25,
    DOOR_STAY: 1.2,
    DOOR_CLOSE_TIME: 0.4,
    DOOR_TOUCH: 12,            // 作業員の体からこの距離までドアに手が届く
    DOOR_BLOCK_OPEN: 0.35,     // 開き具合がこれ未満のドアは壁
    DOOR_BANG_COOLDOWN: 0.6,

    // --- 通りかかる住人 ---
    WALKER_RADIUS: 14,
    WALKER_STOP: 1.5,
    WALKER_SCARE_COOLDOWN: 2.0,

    // --- 障子・坂道・停電 ---
    SHOJI_BREAK_SPEED: 40,
    SLOPE_SLIDE_SPEED: 30,
    SLOPE_SLIDE_SPEED_LIFTED: 10,
    TORCH_RANGE: 170,
    TORCH_ANGLE: 70 * Math.PI / 180,
    TORCH_FOOT: 40,
    DARK_FLOOR_ALPHA: 0.08,

    // --- こたつの天板 ---
    TOP_K: 20,
    TOP_DAMP: 2.5,
    TOP_GAIN: 0.03,            // 仕様は 0.018。歩く速さ(127px/秒)で壁に当てても天板が落ちないため上げた
    TOP_RATTLE: 0.6,

    // --- マッサージチェア ---
    VIBE_FORCE: 90,
    VIBE_TURN_EVERY: 0.8,
    VIBE_STRONG_MIN: 7,
    VIBE_STRONG_MAX: 11,
    VIBE_STRONG_TIME: 1.2,
    VIBE_STRONG_MULT: 3,
    VIBE_STRONG_TORQUE: 1.6,   // 強モードの回す力（rad/秒² × 慣性モーメント）
    VIBE_WARN: 0.6,

    // --- 姿見 ---
    MIRROR_MAX_CRACKS: 3,

    // --- 吊り上げ（4.5） ---
    HOIST_GRAVITY: 400,
    ROPE_STIFFNESS: 900,
    ROPE_DAMPING: 30,
    GUIDE_STIFFNESS: 120,
    GUIDE_DAMPING: 10,
    GUIDE_SLACK: 24,           // 誘導ロープのたるみ（横にこれ以上ずれると引く）
    GUIDE_MAX_FORCE: 320,
    WINCH_SPEED: 70,
    WINCH_ACCEL: 220,
    ROPE_MIN: 30,
    HOIST_PULL_TOL: 12,
    HOIST_AIR_DAMP: 0.6,
    HOIST_AIR_ANG_DAMP: 2.0,
    HOIST_LIFTOFF: 8,          // 地面からこれだけ浮いたら「吊った」とみなす（以後の着地は落下）
    HOIST_PULL_MAX_SPEED: 80,
    WINDOW_BREAK_SPEED: 20,
    HOIST_WIND_FORCE: 60,
    HOIST_WIND_PERIOD: 6,
    HOIST_DOWN_SPEED: 25,      // 吊り下ろし：この速さ以下で地面に着けば設置

    // --- ムラタくん（5.3） ---
    CPU_LOOKAHEAD: 40,
    CPU_LIFT_CALL: 0.6,
    CPU_LIFT_GIVEUP: 0.3,      // 声を掛けて押したのに相方が押さない → この秒数で離す（片持ちの前に）
    CPU_LIFT_RECALL: 1.5,
    CPU_GAUGE_WARN: 0.25,

    // --- リプレイ・幽霊 ---
    REPLAY_PRE: 2.5,
    REPLAY_POST: 0.5,
    REPLAY_SPEED: 0.5,
    HIGHLIGHT_TIME: 2.0,
    INPUT_QUANT: 64,           // 入力を 1/64 刻みに丸める
    GHOST_SAMPLE: 0.1,
    GHOST_MAX: 900,

    // --- えっさほいさ・解放 ---
    ESSA_ALIGN: 0.8,
    ESSA_MIN_SPEED: 0.5,
    UNLOCK_EX_STARS: 12,
    BGM_VOLUME: 0.4
  };
  P.COST.drop = 3000;
  P.COST.doorHit = 1500;
  P.COST.shoji = 2000;
  P.COST.walker = 1500;
  P.COST.kotatsuTop = 3000;
  P.COST.mikan = 200;
  P.COST.mirrorCrack = 2000;
  P.COST.mirrorBreak = 15000;
  P.COST.window = 8000;
  P.COST.pole = 2000;

  /*
   * 荷物の表（4章）
   * dragScratch: 'loose' … 1人以下で持って動かすと跡 / 'always' … 持ち上げないと必ず跡 / null … 跡なし
   * spill: こぼれる物の種類
   */
  // 床が削れるかどうか（画面に出す言葉）
  var FLOOR_INFO = {
    always: { short: '床：持ち上げないと削れる', color: '#ffb35c' },
    loose: { short: '床：ふたりで持てば削れない', color: '#9fe0a0' },
    none: { short: '床：削れない', color: '#9fd8ff' }
  };
  P.floorInfo = function (kind) { return FLOOR_INFO[ITEMS[kind].dragScratch || 'none']; };

  var ITEMS = {
    sofa: {
      name: '2人掛けソファ', length: 120, thick: 44, mass: 1.0, carrySpeed: 0.9, dampDrag: 10, liftTime: 6.0,
      dragScratch: 'loose', spill: 'cushion', spillMax: 2, symmetric: true
    },
    shelf: {
      name: '長い本棚', length: 200, thick: 26, mass: 0.8, carrySpeed: 0.9, dampDrag: 10, liftTime: 6.0,
      dragScratch: 'loose', spill: null, spillMax: 0, symmetric: true
    },
    fridge: {
      name: '冷蔵庫', length: 64, thick: 56, mass: 2.2, carrySpeed: 0.7, dampDrag: 40, liftTime: 4.0,
      dragScratch: 'always', spill: 'food', spillMax: 6, symmetric: true
    },
    tank: {
      name: '水槽', length: 100, thick: 46, mass: 1.5, carrySpeed: 0.75, dampDrag: 14, liftTime: 5.0,
      dragScratch: 'loose', spill: 'water', spillMax: 3, symmetric: true, slosh: true
    },
    piano: {
      name: 'ピアノ', length: 130, thick: 60, mass: 3.0, carrySpeed: 0.6, dampDrag: 3, liftTime: 3.0,
      dragScratch: null, spill: null, spillMax: 0, symmetric: false, caster: true, piano: true, dropCost: 6000
    },
    // L字ソファ：腕A 130×44 ＋ 腕B 100×44（直角）。取っ手は両方の腕の先端。重心は角の内側へずれる
    lsofa: {
      name: 'L字ソファ', length: 130, thick: 44, mass: 1.6, carrySpeed: 0.8, dampDrag: 12, liftTime: 5.0,
      dragScratch: 'loose', spill: 'cushion', spillMax: 3, symmetric: false,
      parts: [{ x: 0, y: 0, w: 130, h: 44 }, { x: 0, y: 44, w: 44, h: 56 }],
      handles: [{ x: 117, y: 22 }, { x: 22, y: 87 }]
    },
    // --- 完成版の新しい荷物（5.1） ---
    kotatsu: {
      name: 'こたつ', length: 80, thick: 80, mass: 1.2, carrySpeed: 0.85, dampDrag: 12, liftTime: 5.0,
      dragScratch: 'loose', spill: 'mikan', spillMax: 5, symmetric: true, top: true
    },
    // 金庫の liftTime は仕様では 1.5。荷物の幅＋段差（約86px）を越えるのに 2 秒かかり通れないため 2.4 にした
    safe: {
      name: '金庫', length: 70, thick: 60, mass: 4.0, carrySpeed: 0.45, dampDrag: 80, liftTime: 2.4,
      dragScratch: 'always', spill: null, spillMax: 0, symmetric: true, dropCost: 8000, dropShake: 10, lowerGrace: 0.35
    },
    chair: {
      name: 'マッサージチェア', length: 90, thick: 70, mass: 2.0, carrySpeed: 0.7, dampDrag: 20, liftTime: 4.0,
      dragScratch: 'loose', spill: null, spillMax: 0, symmetric: true, vibe: true
    },
    // 姿見は薄い（20px）ので、取っ手の作業員（半径13）が少しはみ出す。テストでは例外にしている
    mirror: {
      name: '姿見', length: 110, thick: 20, mass: 0.6, carrySpeed: 0.95, dampDrag: 10, liftTime: 8.0,
      dragScratch: 'loose', spill: null, spillMax: 0, symmetric: true, mirror: true
    }
  };

  // こぼれ物の名前と修理代（4.1）
  var SPILL_INFO = {
    cushion: { label: 'クッション', cost: 1500 },
    food: { label: '冷蔵庫の中身', cost: 400 },
    fish: { label: '金魚', cost: 2500 },
    mikan: { label: 'みかん', cost: 200 }
  };
  var FOOD_KINDS = ['egg', 'pudding', 'milk', 'takuan'];

  FM.P = P;
  FM.ITEMS = ITEMS;
  FM.SPILL_INFO = SPILL_INFO;
  FM.FOOD_KINDS = FOOD_KINDS;
})();
