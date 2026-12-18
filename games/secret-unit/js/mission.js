/*
 * mission.js — 1任務ぶんの問題をまとめて作る＋任務の型の決め方
 *
 * 生成の順番（design.md「任務の生成順」）:
 *   最終段（③接触か④見破り。決め手を決める）→ 中段（②は決め手から暗号の語を決める／⑤は独立に作り決め手の文を添える）
 *   → ①張り込み（独立）→ 場所・指令文
 * 接触任務の③は試作と同じ順で乱数を使うので、同じ任務番号・同じ段なら試作と同じ列・手がかりになる
 * （②は語彙を見直したので、②と、そのあとに作る①は試作と変わる）。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, Rng = NN.Rng;

  var KEY_SOURCE_LABEL = { cipher: '暗号より', interview: '常連さんより' };

  // 型 type: 'contact' | 'chase' | 'interview' | 'special'
  // photo: ④の写真の人物を決めておくとき（修整屋など。省略すると乱数）
  function generate(missionNo, stage, type, photo) {
    type = type || 'contact';
    var def = C.MISSION_TYPES[type];
    var cfg = C.DIFFICULTY_TABLE[stage];
    var rng = Rng.create(Rng.missionSeed(missionNo, stage));
    var m = { no: missionNo, stage: stage, cfg: cfg, type: type, steps: def.steps.slice(), keyClues: [] };
    var finalStep = def.steps[def.steps.length - 1];

    if (finalStep === 'contact') {
      m.contact = NN.GenContact.generate(rng, cfg, def.keys[0]);
      var kc = NN.GenContact.keyClue(m.contact);
      if (def.keys[0] === 'cipher') m.cipher = NN.GenCipher.generate(rng, cfg, kc.word);
      else m.interview = NN.GenInterview.generate(rng, cfg);
      m.keyClues.push({ from: def.keys[0], text: KEY_SOURCE_LABEL[def.keys[0]] + '：連絡員は ' + kc.text, clueId: kc.id });
    } else {
      m.disguise = NN.GenDisguise.generate(rng, cfg, def.keys.length, photo);
      def.keys.forEach(function (from, k) {
        var key = m.disguise.keys[k], word = C.DISGUISE_KEY_WORDS[key], name = C.DISGUISE_KEY_NAMES[key];
        if (from === 'cipher') m.cipher = NN.GenCipher.generate(rng, cfg, word, C.DISGUISE_VOCAB);
        else m.interview = NN.GenInterview.generate(rng, cfg);
        m.keyClues.push({ from: from, feature: key,
          text: KEY_SOURCE_LABEL[from] + '：' + (from === 'cipher' && word !== name ? word + '（' + name + '）' : name) + 'は変えない' });
      });
    }
    m.stakeout = NN.GenStakeout.generate(rng, cfg);
    m.place = rng.pick(C.PLACES);
    m.briefing = rng.pick(C.BRIEFING_BY_TYPE[type]).replace('{place}', m.place.name);
    return m;
  }

  // 中段 from から渡される決め手の文
  function keyClueFrom(m, from) {
    return m.keyClues.filter(function (k) { return k.from === from; })[0] || null;
  }

  // ---- 型の決め方 ----
  // 班員対抗: 番号 mod 10 が 0〜3＝接触、4〜6＝追跡、7〜9＝聞き込み。段1は接触に固定。
  function typeForNumber(no, stage) {
    if (stage <= 1) return 'contact';
    var d = no % 10;
    return d <= 3 ? 'contact' : (d <= 6 ? 'chase' : 'interview');
  }

  // 連続任務・任務番号: 任務1〜2は接触。以降は重みつきで（同じ型は SAME_TYPE_MAX_STREAK 回まで）。
  // SPECIAL_EVERY の倍数は特別任務。startNo だけで決まるので、同じ番号ならだれが遊んでも同じ並び
  // （物語の進み具合では変えない。初めての段は掟カードと⑤のチュートリアルで補う）。
  function soloTypeAt(startNo, index) {
    var rng = Rng.create(startNo * 31 + 9001);
    var history = [];
    for (var i = 1; i <= index; i++) history.push(pickSoloType(rng, i, history));
    return history[index - 1];
  }

  function pickSoloType(rng, i, history) {
    var r = rng.next();   // 毎回1つ使う（並びを安定させる）
    if (i <= 2) return 'contact';
    if (i % C.SPECIAL_EVERY === 0) return 'special';
    var streakType = sameStreak(history);
    var pool = [], total = 0;
    ['contact', 'chase', 'interview'].forEach(function (t) {
      if (t === streakType) return;
      pool.push(t); total += C.MISSION_TYPE_WEIGHTS[t];
    });
    var x = r * total;
    for (var k = 0; k < pool.length; k++) {
      x -= C.MISSION_TYPE_WEIGHTS[pool[k]];
      if (x < 0) return pool[k];
    }
    return pool[pool.length - 1];
  }

  // 直前に同じ型が上限まで続いていたら、その型を返す
  function sameStreak(history) {
    var n = history.length;
    if (n < C.SAME_TYPE_MAX_STREAK) return null;
    var t = history[n - 1];
    for (var k = 2; k <= C.SAME_TYPE_MAX_STREAK; k++) if (history[n - k] !== t) return null;
    return t;
  }

  // 連続任務の後半: 制限時間の倍率（任務 LATE_MISSION_FROM から少しずつ短く、下限あり）
  function timeRate(index) {
    if (index < C.LATE_MISSION_FROM) return 1;
    return Math.max(C.LATE_TIME_MIN, 1 - C.LATE_TIME_STEP * (index - C.LATE_MISSION_FROM + 1));
  }
  function shortenTime(m, rate) {
    if (rate >= 1) return;
    ['cipher', 'interview', 'contact', 'disguise'].forEach(function (s) { if (m[s]) m[s].timeSec = Math.round(m[s].timeSec * rate); });
  }

  // 今日の任務: 日付から3任務（任務番号・型・段）を決める
  function dailyPlan(dateStr) {
    var rng = Rng.create(Rng.daySeed(dateStr));
    var lv = C.DAILY_LEVELS;
    return [
      { no: rng.int(10000), type: 'contact', stage: lv[0] },
      { no: rng.int(10000), type: rng.pick(['chase', 'interview']), stage: lv[1] },
      { no: rng.int(10000), type: rng.pick(['contact', 'chase', 'interview']), stage: lv[2] }
    ];
  }

  NN.Mission = {
    generate: generate, keyClueFrom: keyClueFrom, typeForNumber: typeForNumber,
    soloTypeAt: soloTypeAt, timeRate: timeRate, shortenTime: shortenTime, dailyPlan: dailyPlan, KEY_SOURCE_LABEL: KEY_SOURCE_LABEL
  };
})(typeof window !== 'undefined' ? window : globalThis);
