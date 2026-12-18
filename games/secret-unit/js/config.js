/*
 * config.js — 調整用の定数・難易度表・語彙・指令文（design.md「調整用パラメータ一覧」）
 * グローバルは window.NN（名無し）1つだけ。Node のテストからも読み込める（DOM を触らない）。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};

  var C = {
    // ---- 怪しまれ度 ----
    SUSPICION_MAX: 3,
    SUSPICION_RECOVER_ON_PERFECT: 1,
    STORY_RETRY_SUSPICION: 1,        // 物語で出直すときの怪しまれ度

    // ---- 点数 ----
    SCORE_STAKEOUT_CORRECT: 100,
    SCORE_STAKEOUT_FAST: 20,
    STAKEOUT_FAST_SEC: 3,
    SCORE_CIPHER_FIRST: 150,
    SCORE_CIPHER_SECOND: 50,
    SCORE_INTERVIEW_FIRST: 150,
    SCORE_INTERVIEW_SECOND: 50,
    SCORE_CONTACT: 200,
    SCORE_DISGUISE: 200,
    SCORE_PER_SEC_LEFT: 5,
    SCORE_PERFECT_MISSION: 200,
    RIVAL_WRONG_CONTACT_PENALTY: 50, // 班員対抗・今日の任務で③④を人違いしたとき
    RANK_S_CONTACT_SEC_LEFT: 20,     // S評価: 最終段の残り秒

    // ---- 連続任務の後半（制限時間を短くしていく） ----
    LATE_MISSION_FROM: 15,           // この任務から
    LATE_TIME_STEP: 0.03,            // 1任務ごとに短くなる割合
    LATE_TIME_MIN: 0.7,              // 下限（もとの秒数に対する割合）

    // ---- 生成 ----
    STAKEOUT_MIN_SHOW_SEC: 4.5,
    CONTACT_MAX_PEOPLE: 9,
    DISGUISE_MAX_PEOPLE: 8,
    GEN_MAX_RETRY: 200,
    CIPHER_CHECK_SHIFT_RANGE: 6,     // 「別のずらし方でも選択肢の語になる」ことがないか調べる範囲（±）

    // ---- ④見破り ----
    SPECIAL_DISGUISE_EXTRA_SEC: 10,  // 特別任務の④の延長秒
    DISGUISE_HEIGHT_SCALE: [1.2, 1.0, 0.8],   // 背丈（たかい／ふつう／ひくい）の倍率
    DISGUISE_PEEK_SEC: 2,            // 伏せた写真を見返せる秒数
    DISGUISE_PEEK_COUNT: 1,          // 見返せる回数
    DISGUISE_LATE_MEMO_STAGE: 5,     // この段からは、写真が伏せられるまで決め手のメモを見せない
    PICK_AGAIN_GUARD_SEC: 0.4,       // 選んだ直後のこの秒数は「もう一度タップで決定」にしない（③④⑤）

    // ---- ⑤聞き込み ----
    // 聞き込みの話題。どれも「常連さん1人につき答えは1つ」なので、解き方は同じ（段4から place 以外も出る）
    //   {W}＝「わたしは」か「うめさん は」/ {who}・{other}＝人の呼び名 / {v}＝店・時刻・持ち物 / {n}＝人数
    INTERVIEW_TOPICS: {
      place: { question: 'ゆうべ6時、だれがどの店にいたか', map: 'ゆうべ6時、だれがどの店に？', values: ['やおや', 'ほんや', 'ゆや', 'きっさ'],
        at: '{W} {v} に いた', notAt: '{W} {v} には いなかった', with: '{W} {other} と いっしょ だった', alone: '{who} と おなじ店に いた人は いない',
        photo: 'ゆうべ6時の {v}：', none: 'だれも写っていない', some: '写っているのは {n}人' },
      time: { question: 'ゆうべ、だれが何時に写真館へ来たか', map: 'ゆうべ、だれが何時に来た？', values: ['5時', '6時', '7時', '8時'],
        at: '{W} {v} に 来た', notAt: '{W} {v} には 来ていない', with: '{W} {other} と おなじ時間に 来た', alone: '{who} と おなじ時間に 来た人は いない',
        before: '{W} {other} より 先に 来た', after: '{W} {who} より あとに 来た',
        photo: '{v}の 写真館：', none: 'だれも写っていない', some: '写っているのは {n}人' },
      item: { question: 'ゆうべ、だれが何を持っていたか（1人に1つ）', map: 'ゆうべ、だれが何を持っていた？', values: ['かさ', 'しんぶん', 'はなたば', 'かばん'],
        at: '{W} {v} を 持っていた', notAt: '{W} {v} を 持っていなかった', with: '{W} {other} と おなじ物だった', alone: '{who} と おなじ物の人は いない',
        photo: 'ゆうべの {v}：', none: 'だれも持っていない', some: '持って写っているのは {n}人' }
    },
    INTERVIEW_WITNESS_NAMES: ['たけさん', 'うめさん', 'まつさん', 'きくさん'],
    INTERVIEW_SELF_LIE_RATE: 0.4,    // にせ者が自分の話でうそをつく割合（残りは、ほかの人についてうそをつく）
    INTERVIEW_PHOTO_PROOF_RATE: 0.35, // 記録写真がうその決め手になる割合（写真のある段・どちらも作れるとき）
    INTERVIEW_STATEMENT_SEC: 0.35,   // 証言が1つずつ出る間隔（全部出てから時間が減り始める）

    // ---- 任務の型（連続任務） ----
    MISSION_TYPE_WEIGHTS: { contact: 4, chase: 3, interview: 3 },
    SPECIAL_EVERY: 5,                // 連続任務で特別任務が出る間隔
    SAME_TYPE_MAX_STREAK: 2,         // 同じ型が続く上限

    // ---- 階級・功績 ----
    RANK_TABLE: [0, 1500, 4000, 9000, 18000, 32000, 50000],
    RANK_NAMES: ['見習い', '新米', '班員', '腕利き', '古株', '名人', '語り草'],
    // 階級に必要な章のクリア（章の番号 0 始まり。-1 は不要）
    RANK_NEED_CHAPTER: [-1, -1, -1, -1, -1, 4, 5],
    DAILY_PRACTICE_MERIT_RATE: 0.5,

    // ---- 今日の任務 ----
    DAILY_LEVELS: [3, 4, 5],
    DAILY_MISSIONS: 3,

    // ---- 班員対抗 ----
    RIVAL_MISSIONS: 3,
    RIVAL_LEVELS: [1, 3, 5],         // 何番目の任務の難易度を使うか
    RIVAL_MIN_PLAYERS: 2,
    RIVAL_MAX_PLAYERS: 4,

    // ---- 指令 ----
    POSTSCRIPT_RATE: 0.33,           // 指令に追伸が付く割合（物語以外）

    // ---- 演出の時間（秒） ----
    TYPEWRITER_CHAR_SEC: 0.04,
    BRIEFING_HOLD_SEC: 1.6,          // 打ち終わってから自動で進むまで
    FEEDBACK_SEC: 1.0,               // 正解・誤答を見せる時間
    FEEDBACK_LONG_SEC: 1.8,          // 正解を見せる（誤答・時間切れ）時間
    TIMEOUT_GRACE_SEC: 0.3,          // 時間切れ直後のタップを受け付ける猶予
    CIPHER_REVEAL_CHAR_SEC: 0.18,    // 暗号文が1文字ずつ出る間隔
    STAKEOUT_CLOSE_SEC: 1.2,         // 見張り: 双眼鏡が一気に閉じる残り秒（それまでは全員見える）
    STAKEOUT_BEEP_SEC: 1.0,          // 見張りの残りこの秒で「ピッ」
    TIMER_TICK_SEC: 5,               // 秒針の音を鳴らし始める残り秒
    NEGA_FLIP_SEC: 0.4,              // 表→裏のネガ反転の長さ
    FINAL_SUCCESS_SEC: 1.6,          // ③④の成功を見せる時間
    MAX_DT: 0.1,                     // 1フレームの dt の上限

    // ---- 画面 ----
    LOGICAL_WIDTH: 480,              // シーン Canvas の論理幅（高さは表示領域に合わせる）

    STORAGE_KEY: 'nanashi-han.save.v2',
    STORAGE_KEY_V1: 'nanashi-han.save.v1'
  };

  // ---- 人の特徴 ----
  C.COLOR_NAMES = ['あか', 'あお', 'きいろ', 'みどり'];
  C.COLOR_ADJ = ['あかい', 'あおい', 'きいろい', 'みどりの'];     // 「あかい服」
  C.COLOR_WORDS = ['あかいふく', 'あおいふく', 'きいろいふく', 'みどりのふく'];
  C.COLOR_CSS = ['#d8473c', '#3d6fd6', '#e9c43a', '#3c9a55'];
  C.COLOR_PATTERNS = ['plain', 'stripe', 'dot', 'check'];        // 色覚に配慮した模様（色ごとに固定）
  C.PATTERN_NAMES = { plain: '無地', stripe: 'しま', dot: '水玉', check: '格子' };
  C.ITEMS = ['かさ', 'しんぶん', 'はなたば', 'かばん', 'ふうとう'];
  // ④見破り用（④以外では全員 'mid' / 'shoe'）
  C.HEIGHTS = ['tall', 'mid', 'short'];
  C.HEIGHT_NAMES = ['たかい', 'ふつう', 'ひくい'];
  C.SHOES = ['shoe', 'boots', 'geta'];
  C.SHOE_NAMES = ['くつ', 'ながぐつ', 'げた'];

  // ---- 暗号の語彙（答え＝③の手がかりの1つ） ----
  // 文字数と濁点の位置だけで当てられないよう、選択肢には答えと同じ形の語が必ず1つ以上入る（gen-cipher.js）。
  // そのため、どの答えにも同じ形の相手がいるように、はずれ専用の語（下2行）を足してある
  C.VOCAB = [
    'あかいふく', 'あおいふく', 'きいろいふく', 'みどりのふく',
    'かさ', 'しんぶん', 'はなたば', 'かばん', 'ふうとう',
    'ぼうし', 'ぼうしなし', 'めがね', 'めがねなし',
    'ひだりはし', 'みぎはし', 'まんなか',
    'ほん', 'せんべい', 'はなかご', 'ふうせん', 'ぼたん', 'ぼたんなし', 'かばんなし',
    'はいいろふく', 'あずきのふく'
  ];
  // ④の「変えないもの」。NAMES＝画面に出す名前 / WORDS＝暗号の答え（班の隠し言葉。全部4文字・濁点なし）
  C.DISGUISE_KEYS = ['shoes', 'item', 'glasses', 'hat'];
  C.DISGUISE_KEY_NAMES = { shoes: 'くつ', item: 'もちもの', glasses: 'めがね', hat: 'ぼうし' };
  C.DISGUISE_KEY_WORDS = { shoes: 'はきもの', item: 'もちもの', glasses: 'かけもの', hat: 'のせもの' };
  C.DISGUISE_VOCAB = ['はきもの', 'もちもの', 'かけもの', 'のせもの'];

  // ---- 任務の型（段の組み合わせ） ----
  C.MISSION_TYPES = {
    contact: { name: '接触任務', steps: ['stakeout', 'cipher', 'contact'], keys: ['cipher'] },
    chase: { name: '追跡任務', steps: ['stakeout', 'cipher', 'disguise'], keys: ['cipher'] },
    interview: { name: '聞き込み任務', steps: ['stakeout', 'interview', 'contact'], keys: ['interview'] },
    special: { name: '特別任務', steps: ['stakeout', 'cipher', 'interview', 'disguise'], keys: ['cipher', 'interview'] }
  };
  C.STEP_MARKS = { stakeout: '①', cipher: '②', contact: '③', disguise: '④', interview: '⑤' };
  C.STEP_NAMES = { stakeout: '張り込み', cipher: '暗号', contact: '接触', disguise: '見破り', interview: '聞き込み' };
  // 段 → 掟の番号（掟カード）
  C.STEP_RULE = { stakeout: 1, cipher: 2, contact: 3, disguise: 4, interview: 5 };

  // ---- 難易度表（design.md の表。stage は表の行） ----
  // cipherShifts: 解読のずらし（負＝「← もどす」、正＝「→ すすむ」）
  // clueKinds: feature(特徴) / position(はし・何人目まで) / relative(より右・左) / adjacent(となり) / negation(ではない)
  // ④ disguisePeople / photoHideSec（null＝見えたまま）/ decoyKinds（'height'＝背丈ちがい、'key'＝決め手ちがい）/ disguiseSec
  // ⑤ witnesses / interviewPlaces / interviewTopics（話題） / statementKinds / photoCount [最小, 最大] / interviewSec / interviewAssist
  //   段1・2には④⑤の列がない（表の「—」）。任務番号のモードなどで出たときのため、段2・段3の値を入れておく。
  var IV_EASY = { witnesses: 3, interviewPlaces: 3, interviewTopics: ['place'], statementKinds: ['at', 'with'], photoCount: [1, 1], interviewSec: 40, interviewAssist: true };
  C.DIFFICULTY_TABLE = [
    null,
    merge({ stage: 1, fromMission: 1, stakeoutPeople: 4, showSec: 7.0, traits: { hat: false, glasses: false }, questions: 2,
      cipherShifts: [-1], wordLen: [2, 3], cipherSec: 35, contactPeople: 5, clueCount: [2, 2],
      clueKinds: { feature: true }, contactSec: 45, firstCharHint: true, memoAssist: true,
      disguisePeople: 5, photoHideSec: null, decoyKinds: ['height'], disguiseSec: 45 }, IV_EASY),
    merge({ stage: 2, fromMission: 2, stakeoutPeople: 4, showSec: 6.5, traits: { hat: true, glasses: false }, questions: 2,
      cipherShifts: [-1], wordLen: [2, 4], cipherSec: 35, contactPeople: 5, clueCount: [2, 2],
      clueKinds: { feature: true }, contactSec: 45, firstCharHint: false, memoAssist: true,
      disguisePeople: 5, photoHideSec: null, decoyKinds: ['height'], disguiseSec: 45 }, IV_EASY),
    merge({ stage: 3, fromMission: 3, stakeoutPeople: 5, showSec: 6.0, traits: { hat: true, glasses: true }, questions: 2,
      cipherShifts: [-2], wordLen: [3, 5], cipherSec: 35, contactPeople: 6, clueCount: [3, 3],
      clueKinds: { feature: true, position: true }, contactSec: 45, firstCharHint: false, memoAssist: true,
      disguisePeople: 6, photoHideSec: null, decoyKinds: ['height'], disguiseSec: 45 }, IV_EASY),
    { stage: 4, fromMission: 4, stakeoutPeople: 5, showSec: 5.5, traits: { hat: true, glasses: true }, questions: 3,
      cipherShifts: [-2, 1], wordLen: [3, 5], cipherSec: 30, contactPeople: 7, clueCount: [3, 3],
      clueKinds: { feature: true, position: true, relative: true }, contactSec: 40, firstCharHint: false, memoAssist: false,
      disguisePeople: 6, photoHideSec: 8, decoyKinds: ['key'], disguiseSec: 40,
      witnesses: 3, interviewPlaces: 3, interviewTopics: ['place', 'time'], statementKinds: ['at', 'with', 'notAt', 'alone'], photoCount: [1, 1], interviewSec: 40, interviewAssist: true },
    { stage: 5, fromMission: 6, stakeoutPeople: 6, showSec: 5.0, traits: { hat: true, glasses: true }, questions: 3,
      cipherShifts: [-1, -2, -3, 1, 2], wordLen: [4, 6], cipherSec: 30, contactPeople: 8, clueCount: [3, 4],
      clueKinds: { feature: true, position: true, relative: true, adjacent: true, negation: true }, contactSec: 40, firstCharHint: false, memoAssist: false,
      disguisePeople: 7, photoHideSec: 6, decoyKinds: ['key', 'height'], disguiseSec: 40,
      witnesses: 4, interviewPlaces: 4, interviewTopics: ['place', 'time', 'item'], statementKinds: ['at', 'with', 'notAt', 'alone', 'before'], photoCount: [0, 1], interviewSec: 35, interviewAssist: true },
    { stage: 6, fromMission: 9, stakeoutPeople: 7, showSec: 4.5, traits: { hat: true, glasses: true }, questions: 3,
      cipherShifts: [-1, -2, -3, -4, 1, 2, 3], wordLen: [4, 6], cipherSec: 25, contactPeople: 9, clueCount: [4, 4],
      clueKinds: { feature: true, position: true, relative: true, adjacent: true, negation: true }, contactSec: 35, firstCharHint: false, memoAssist: false,
      disguisePeople: 8, photoHideSec: 5, decoyKinds: ['key', 'key'], disguiseSec: 35,
      witnesses: 4, interviewPlaces: 4, interviewTopics: ['place', 'time', 'item'], statementKinds: ['at', 'with', 'notAt', 'alone', 'before'], photoCount: [0, 0], interviewSec: 35, interviewAssist: false }
  ];
  C.STAGE_COUNT = C.DIFFICULTY_TABLE.length - 1;

  function merge(a, b) { for (var k in b) a[k] = b[k]; return a; }

  // 何番目の任務か → 難易度表の段
  C.stageForMission = function (missionIndex) {
    var stage = 1;
    for (var s = 1; s <= C.STAGE_COUNT; s++) {
      if (missionIndex >= C.DIFFICULTY_TABLE[s].fromMission) stage = s;
    }
    return stage;
  };

  // ---- 指令文と場所（場所の名前と背景の色を変えるだけ） ----
  C.BRIEFING_TEMPLATES = [
    '{place}で連絡員と接触せよ。',
    '{place}の連絡員から封筒を受け取れ。',
    '{place}に現れる連絡員に合図を送れ。',
    '{place}で連絡員から写真の包みを受け取れ。',
    '{place}の連絡員に新しい合言葉を伝えよ。',
    '{place}で待つ連絡員を探し出せ。',
    '{place}の人ごみにまぎれた連絡員と落ち合え。',
    '{place}で連絡員にフィルムを手渡せ。',
    '{place}にいる連絡員から小さな鍵を受け取れ。',
    '{place}の連絡員と、だれにも気づかれずに会え。'
  ];
  // 型ごとの指令文（接触任務は試作の10種をそのまま使う）
  C.BRIEFING_BY_TYPE = {
    contact: C.BRIEFING_TEMPLATES,
    chase: ['{place}に白紙の下見役が戻った。写真と見比べよ。', '{place}で、着がえた白紙の者を見破れ。'],
    interview: ['{place}の常連さんに、にせ者がまぎれている。', '{place}で聞きこみ、にせ者を見つけよ。'],
    special: ['{place}で白紙が動く。四つの段で追いつめよ。']
  };
  C.PLACES = [
    { name: '駅前', sky: '#1d2a4a', ground: '#3b3f52' },
    { name: '商店街', sky: '#2a2140', ground: '#4a3d4f' },
    { name: 'バス停', sky: '#18304a', ground: '#38464f' },
    { name: '公園の広場', sky: '#14303a', ground: '#2f4a3a' },
    { name: '朝の市場', sky: '#2c3050', ground: '#4f4a40' },
    { name: '図書館前', sky: '#222a48', ground: '#3e3a4a' },
    { name: '映画館前', sky: '#301c3a', ground: '#45324a' },
    { name: '川沿いの道', sky: '#13293f', ground: '#2c4048' },
    { name: '歩道橋の下', sky: '#1f2433', ground: '#3a3d44' },
    { name: '松の湯の前', sky: '#24203a', ground: '#4a3f3a' },
    { name: '三つ角の交差点', sky: '#1c2640', ground: '#3d3f4c' },
    { name: '喫茶ともしびの前', sky: '#2a1f30', ground: '#4a3a38' },
    { name: '古本屋の店先', sky: '#22243a', ground: '#45403a' }
  ];
  // つばめの追伸（物語以外の指令に、ときどき）
  C.POSTSCRIPTS = [
    '追伸 帰りに豆腐二丁 —つばめ',
    '追伸 キャベツが安い —つばめ',
    '追伸 館主の機嫌、ふつう —つばめ',
    '追伸 雨になるかも。かさ持った？ —つばめ',
    '追伸 赤ランプ、点いてた？ —つばめ',
    '追伸 松の湯、今日は薬湯 —つばめ',
    '追伸 自転車のベル直した —つばめ',
    '追伸 ともしびの新作プリン —つばめ'
  ];
  // コードネーム（掟の零: 鳥の名で呼び合う）。v1 の「ふくろう」は「ひばり」に置き換える
  C.CODENAMES = ['すずめ', 'からす', 'ひばり', 'めじろ'];
  C.CODENAMES_V1 = ['すずめ', 'からす', 'ふくろう', 'つばめ'];

  NN.C = C;
})(typeof window !== 'undefined' ? window : globalThis);
