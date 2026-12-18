/*
 * constants.js — 調整用の数値（ここだけ触れば難しさが変わる）
 * 時間の単位は tick（60 tick = 1秒）。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};

  TH.C = {
    TICK_RATE: 60,
    MODE_VERSUS: 0,
    MODE_COOP: 1,

    // ---- ここから STORM_MIN までは対戦の数値。変えない（tests/same-as-proto.js が見張る）----
    LANES: 4,            // 筒（列）の数
    LIVES: 5,            // お客さんの組数
    RELOAD: 40,          // 玉を入れてから次に入れられるまで
    LATCH: 10,           // 待ちの終わりに先行入力を受け付ける長さ
    COLORS: 3,           // 玉の色数（1=赤 2=青 3=黄、0=空）
    BAG_EACH: 2,         // 1袋に入る各色の数
    MAX_LEVEL: 4,
    POWER: [0, 1, 3, 6, 10],   // 段階ごとの威力（添字＝段階）
    SEND_LEVEL: 3,       // この段階以上で消した雲は相手（親玉）へ飛ぶ
    SEND_TICKS: 45,      // 飛んでいく時間
    SEND_ADD: 1,         // 送るたびに増える厚さ
    HP_MAX: 8,           // 送られた雲の厚さの上限

    LANE_LENGTH: 1000,   // 空の長さ（論理値）
    DANGER_Y: 800,       // ここより下は危険（警告）
    FIRST_CLOUD: 60,     // 最初の雲が出る tick

    // 難易度曲線。from: この tick から / interval: 雲の間隔 / fall: 上から下までの tick / hp: [厚さ, 割合%]
    WAVES: [
      { from: 0,    interval: 240, fall: 1008, hp: [[1, 60], [2, 25], [3, 15]] },
      { from: 1800, interval: 220, fall: 960, hp: [[1, 30], [2, 30], [3, 25], [4, 15]] },
      { from: 3600, interval: 204, fall: 900, hp: [[2, 40], [3, 30], [4, 30]] },
      { from: 5400, interval: 186, fall: 840, hp: [[2, 25], [3, 30], [4, 20], [6, 25]] },
      { from: 7200, interval: 168, fall: 780, hp: [[3, 40], [4, 30], [6, 30]] }
    ],
    STORM_FROM: 7200,    // 「夕立」。ここからさらに間隔が縮む
    STORM_STEP: 900,     // この tick ごとに
    STORM_CUT: 16,       // これだけ縮み
    STORM_MIN: 60,       // ここで止まる

    // 協力モード（面ごとの数値は stages.js）
    COOP_HP_DEN: 10,     // 厚さの倍率の分母
    COOP_HP_MAX: 10,
    ANGRY_FIRST: 120,    // 怒ってから最初の黒い雲まで
    ANGRY_HP: 8,
    GUARD_LOCAL: 12,     // 筒のゆずり合い：1台で遊ぶとき
    GUARD_ONLINE: 24,    // 〃 離れて遊ぶとき
    RULES_VERSION: 2,    // sim・stages の数値を変えたら上げる

    // 離れた友達と（時間はミリ秒、TICKS と書いたものは tick）
    NET_PROTOCOL: 2,
    PEER_ID_PREFIX: 'tonarihanabi-r1-',
    INPUT_DELAY_MIN: 2, INPUT_DELAY_MAX: 5,   // 自分の入力を遅らせる tick
    MAX_ROLLBACK: 15,                         // 相手の入力なしで先へ進んでよい tick
    MAX_INPUT_RESEND: 30,                     // 1通にのせる入力の数
    INPUT_RESEND_MS: 50,
    TIME_SYNC_THRESHOLD: 2, TIME_SYNC_EVERY: 20,   // 相手より進みすぎたら、この間隔で1 tick 待つ
    HASH_TICKS: 60, HASH_KEEP: 10,            // ずれの検出の間隔と、覚えておく数
    SNAP_MAX: 65536, SNAP_GAP_MS: 2000,       // 修復用の state の大きさと、送る間隔
    RESULT_WAIT_MS: 1500,                     // ゲストが、ホストの結果を待つ長さ
    ROOM_RETRY: 3,
    LIB_TIMEOUT_MS: 10000, SERVER_TIMEOUT_MS: 10000, CONNECT_TIMEOUT_MS: 15000, HELLO_TIMEOUT_MS: 8000,
    PING_MS: 700, STALL_NOTICE_MS: 500, DISCONNECT_TIMEOUT_MS: 8000, AWAY_FORFEIT_MS: 20000,
    START_COUNT_MS: 1500, EMOTE_GAP_MS: 1000,
    RTT_GOOD_MS: 100, RTT_WARN_MS: 250, RTT_WARN_HOLD_MS: 5000,

    // 試合の結果（state.result）
    PLAYING: 0, WIN_P1: 1, WIN_P2: 2, DRAW: 3,   // 対戦
    COOP_WIN: 1, COOP_LOSE: 2,                    // 協力

    // CPU: interval＝入れる間隔、noise＝でたらめに選ぶ割合(%)、depth＝何手先まで読むか
    CPU: [
      { name: 'よわい', interval: 100, noise: 35, depth: 1 },
      { name: 'ふつう', interval: 72,  noise: 10, depth: 2 },
      { name: 'つよい', interval: 52,  noise: 0,  depth: 3 }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
