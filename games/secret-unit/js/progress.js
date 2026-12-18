/*
 * progress.js — 保存（v1→v2 移行）、階級・功績、章の判子、今日の任務の記録と出勤日数
 * DOM を触らない（Node のテストからも使う）。localStorage は引数で受け取り、使えなくても落ちない。
 *
 * 保存の形（v2）:
 *   { v: 2, codename: 'ひばり'|null, prologueSeen, merit, rank,
 *     chapters: [{ unlocked, cleared, stamp: 'S'|'A'|'B'|'C'|null, talkSeen: [bool…],
 *       resume: null | { done: 終えた任務の数, score, suspicion, ranks } }],   … 章の途中の進み具合
 *     rulesSeen: { 0..5: true }, archiveSeen: { key: true },
 *     best: { missions, score }, sCount, muted,
 *     daily: { date, score, marks, rank, streak, lastDate,   … 本番の結果
 *       progress: null | { date, started: 始めた任務の数, done: 終えた任務の数, score, ranks, marks } } }   … 本番の途中
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C;

  var STAMP_ORDER = { C: 0, B: 1, A: 2, S: 3 };

  function chapterCount() { return NN.Story ? NN.Story.CHAPTERS.length : 6; }

  function defaultSave() {
    var chapters = [];
    for (var i = 0; i < chapterCount(); i++) {
      var n = NN.Story ? NN.Story.CHAPTERS[i].missions.length : 3;
      chapters.push({ unlocked: i === 0, cleared: false, stamp: null, talkSeen: new Array(n).fill(false), resume: null });
    }
    return {
      v: 2, codename: null, prologueSeen: false, merit: 0, rank: 0,
      chapters: chapters, rulesSeen: {}, archiveSeen: {},
      best: { missions: 0, score: 0 },
      daily: { date: null, score: 0, marks: null, rank: null, streak: 0, lastDate: null, progress: null },
      sCount: 0, muted: false
    };
  }

  // v2 のデータを既定値に重ねる（足りない項目があっても動くように）
  function normalize(d) {
    var s = defaultSave();
    if (!d || typeof d !== 'object') return s;
    s.prologueSeen = !!d.prologueSeen; s.muted = !!d.muted;
    s.merit = count(d.merit); s.sCount = count(d.sCount);
    if (d.codename !== undefined && d.codename !== null) s.codename = codenameFromV1(d.codename);
    ['rulesSeen', 'archiveSeen'].forEach(function (k) { if (isObject(d[k])) s[k] = d[k]; });
    if (d.best) { s.best.missions = count(d.best.missions); s.best.score = count(d.best.score); }
    s.daily = normalizeDaily(d.daily);
    if (Array.isArray(d.chapters)) {
      s.chapters.forEach(function (ch, i) {
        var o = d.chapters[i];
        if (!o) return;
        ch.unlocked = !!o.unlocked || i === 0; ch.cleared = !!o.cleared; ch.stamp = isStamp(o.stamp) ? o.stamp : null;
        if (Array.isArray(o.talkSeen)) ch.talkSeen = ch.talkSeen.map(function (_, k) { return !!o.talkSeen[k]; });
        ch.resume = normalizeResume(o.resume, ch.talkSeen.length);
      });
    }
    s.rank = rankIndex(s);
    return s;
  }

  // ---- 値の検査（保存データが壊れていても動くように） ----
  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isStamp(v) { return typeof v === 'string' && STAMP_ORDER.hasOwnProperty(v); }
  function isDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
  // 0以上の整数にする（数でなければ 0）
  function count(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  // ◎○× の列の列
  function isMarks(v, n) {
    return Array.isArray(v) && v.length === n && v.every(function (m) {
      return Array.isArray(m) && m.length > 0 && m.every(function (x) { return x === '◎' || x === '○' || x === '×'; });
    });
  }

  function normalizeDaily(d) {
    var s = defaultSave().daily;
    if (!isObject(d)) return s;
    if (isDate(d.lastDate)) { s.lastDate = d.lastDate; s.streak = count(d.streak); }
    if (isDate(d.date)) {
      s.date = d.date; s.score = count(d.score);
      s.rank = isStamp(d.rank) ? d.rank : 'C';
      s.marks = isMarks(d.marks, C.DAILY_MISSIONS) ? d.marks : null;
    }
    s.progress = normalizeDailyProgress(d.progress);
    return s;
  }
  function normalizeDailyProgress(p) {
    if (!isObject(p) || !isDate(p.date)) return null;
    var done = count(p.done), started = count(p.started);
    if (done > started || started > C.DAILY_MISSIONS || started - done > 1) return null;
    if (!Array.isArray(p.ranks) || p.ranks.length !== done || !p.ranks.every(isStamp) || !isMarks(p.marks, done)) return null;
    return { date: p.date, started: started, done: done, score: count(p.score), ranks: p.ranks.slice(), marks: p.marks };
  }

  // 章の途中の進み具合。おかしな値なら null（章の最初から）
  function normalizeResume(r, missionCount) {
    if (!r || !(r.done >= 1 && r.done <= missionCount) || r.done !== Math.floor(r.done)) return null;
    if (!Array.isArray(r.ranks) || r.ranks.length !== r.done || r.ranks.some(function (k) { return STAMP_ORDER[k] === undefined; })) return null;
    var sus = Math.max(0, Math.min(C.SUSPICION_MAX - 1, Math.floor(+r.suspicion) || 0));
    return { done: r.done, score: count(r.score), suspicion: sus, ranks: r.ranks.slice() };
  }

  // v1 のコードネーム（番号か名前）→ v2 の名前。「ふくろう」は「ひばり」、班員の名と重なる「つばめ」は「めじろ」
  function codenameFromV1(v) {
    var name = typeof v === 'number' ? C.CODENAMES_V1[v] : v;
    if (name === 'ふくろう') return 'ひばり';
    if (name === 'つばめ') return 'めじろ';
    return C.CODENAMES.indexOf(name) >= 0 ? name : C.CODENAMES[0];
  }

  // v1 → v2: 最高任務数・最高点・コードネーム・S回数・ミュートを引き継ぎ、物語は第1章から
  function migrateV1(d) {
    var s = defaultSave();
    if (!d || typeof d !== 'object') return s;
    s.best.missions = count(d.bestMissions);
    s.best.score = count(d.bestScore);
    s.sCount = count(d.sCount);
    s.muted = !!d.muted;
    if (d.codename !== undefined) s.codename = codenameFromV1(d.codename);
    return s;
  }

  function load(storage) {
    // v2 が壊れていたら v1 から、それもなければ新しく
    var d = readJson(storage, C.STORAGE_KEY);
    if (d && d.v === 2) return normalize(d);
    var old = readJson(storage, C.STORAGE_KEY_V1);
    return old ? migrateV1(old) : (d ? normalize(d) : defaultSave());
  }
  function readJson(storage, key) {
    try {
      var d = JSON.parse(storage.getItem(key));
      return isObject(d) ? d : null;
    } catch (e) { return null; }
  }

  // 保存できる環境か（プライベートブラウズなどでは書けないことがある）
  function canStore(storage) {
    var key = C.STORAGE_KEY + '.test';
    try { storage.setItem(key, '1'); storage.removeItem(key); return true; } catch (e) { return false; }
  }

  function write(storage, save) {
    try { storage.setItem(C.STORAGE_KEY, JSON.stringify(save)); return true; } catch (e) { return false; }
  }

  // ---------------- 階級・功績 ----------------
  function rankIndex(save) {
    var r = 0;
    for (var i = 1; i < C.RANK_TABLE.length; i++) {
      if (save.merit < C.RANK_TABLE[i]) break;
      var need = C.RANK_NEED_CHAPTER[i];
      if (need >= 0 && !(save.chapters[need] && save.chapters[need].cleared)) break;
      r = i;
    }
    return r;
  }
  function rankName(save) { return C.RANK_NAMES[rankIndex(save)]; }

  // 功績を足す。階級が上がったら新しい階級の番号、上がらなければ -1
  function addMerit(save, points) {
    if (points > 0) save.merit += Math.round(points);
    return refreshRank(save);
  }
  function refreshRank(save) {
    var before = save.rank, after = rankIndex(save);
    save.rank = after;
    return after > before ? after : -1;
  }

  // 次の階級まで: { name, need（あと何点）, ratio（0..1）, lockedBy（章が要るなら章の番号） }
  function nextRankInfo(save) {
    var r = rankIndex(save);
    if (r >= C.RANK_TABLE.length - 1) return null;
    var lo = C.RANK_TABLE[r], hi = C.RANK_TABLE[r + 1];
    var need = Math.max(0, hi - save.merit);
    var lockedBy = C.RANK_NEED_CHAPTER[r + 1];
    if (lockedBy >= 0 && save.chapters[lockedBy] && save.chapters[lockedBy].cleared) lockedBy = -1;
    return { name: C.RANK_NAMES[r + 1], need: need, ratio: Math.min(1, (save.merit - lo) / (hi - lo)), lockedBy: lockedBy };
  }

  // ---------------- 章 ----------------
  function stampBetter(a, b) { return (a ? STAMP_ORDER[a] : -1) > (b ? STAMP_ORDER[b] : -1); }

  // 章の判子＝任務の評価のうちいちばん低いもの（S/A/B は判子、C は判子なし）
  function chapterStamp(ranks) {
    var low = 'S';
    ranks.forEach(function (r) { if (STAMP_ORDER[r] < STAMP_ORDER[low]) low = r; });
    return low;
  }

  // 章クリアを記録。{ firstClear, newStamp } を返す
  function recordChapter(save, ci, stamp) {
    var ch = save.chapters[ci];
    var firstClear = !ch.cleared;
    ch.cleared = true;
    ch.resume = null;
    var improved = stampBetter(stamp, ch.stamp);
    if (improved) ch.stamp = stamp;
    if (save.chapters[ci + 1]) save.chapters[ci + 1].unlocked = true;
    return { firstClear: firstClear, improved: improved };
  }

  // 物語の任務を1つ終えた: 章の途中の進み具合を覚える
  function recordMission(save, ci, run) {
    save.chapters[ci].resume = { done: run.index, score: run.score, suspicion: run.suspicion, ranks: run.ranks.slice() };
  }
  // 次に始まる任務の番号（1〜）。途中でなければ 1
  function nextMissionNo(save, ci) {
    var ch = save.chapters[ci];
    return ch.resume ? Math.min(ch.resume.done + 1, ch.talkSeen.length) : 1;
  }

  // つづきから: まだクリアしていない最初の解禁ずみの章（全部クリアなら -1）
  function continueChapter(save) {
    for (var i = 0; i < save.chapters.length; i++) if (save.chapters[i].unlocked && !save.chapters[i].cleared) return i;
    return -1;
  }

  // 身元がばれた: 出直しでも棚から入り直しても、怪しまれ度は同じところから
  function recordBust(save, ci) {
    var r = save.chapters[ci].resume;
    if (r) r.suspicion = C.STORY_RETRY_SUSPICION;
  }

  // 連続任務の自己ベスト。どちらかを更新したら true
  function recordBest(save, missions, score) {
    var b = save.best, better = missions > b.missions || score > b.score;
    b.missions = Math.max(b.missions, missions);
    b.score = Math.max(b.score, score);
    return better;
  }

  function dailyUnlocked(save) { return !!(save.chapters[0] && save.chapters[0].cleared); }

  // ---------------- 今日の任務 ----------------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  // 端末のローカル日付 'YYYY-MM-DD'
  function localDateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function prevDateStr(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    d.setDate(d.getDate() - 1);
    return localDateStr(d);
  }

  function dailyDone(save, today) { return save.daily.date === today; }

  // 表示する出勤日数（1日空くと0）
  function streakShown(save, today) {
    var last = save.daily.lastDate;
    if (last === today || last === prevDateStr(today)) return save.daily.streak || 0;
    return 0;
  }

  // 今日の本番の結果を記録（練習なら何もしない）。記録したら true
  function recordDaily(save, today, result) {
    if (dailyDone(save, today)) return false;
    var d = save.daily;
    d.streak = d.lastDate === prevDateStr(today) ? (d.streak || 0) + 1 : 1;
    d.lastDate = today;
    d.date = today;
    d.score = result.score; d.marks = result.marks; d.rank = result.rank;
    d.progress = null;
    return true;
  }

  // 本番の途中（今日の分がなければ null。前の日の分は捨てる）
  function dailyProgress(save, today) {
    var p = save.daily.progress;
    return p && p.date === today && !dailyDone(save, today) ? p : null;
  }
  // 任務 index を始めた（ここから先でやめると、その任務はやり直せない）
  function startDailyMission(save, run) {
    var p = dailyProgress(save, run.date);
    if (!p) p = save.daily.progress = { date: run.date, started: 0, done: 0, score: 0, ranks: [], marks: [] };
    p.started = run.index;
  }
  // 任務を1つ終えた
  function endDailyMission(save, run) {
    save.daily.progress = { date: run.date, started: run.ranks.length, done: run.ranks.length, score: run.score,
      ranks: run.ranks.slice(), marks: run.marks.slice() };
  }
  // 途中でやめた任務を「失敗」にして閉じる。stepCount＝その任務の段の数
  function abandonDailyMission(save, stepCount) {
    var p = save.daily.progress, marks = [];
    if (!p || p.started <= p.done) return;
    for (var i = 0; i < stepCount; i++) marks.push('×');
    p.done = p.started;
    p.ranks.push('C');
    p.marks.push(marks);
  }

  NN.Progress = {
    STAMP_ORDER: STAMP_ORDER, defaultSave: defaultSave, normalize: normalize, migrateV1: migrateV1,
    codenameFromV1: codenameFromV1, load: load, write: write,
    rankIndex: rankIndex, rankName: rankName, addMerit: addMerit, refreshRank: refreshRank, nextRankInfo: nextRankInfo,
    stampBetter: stampBetter, chapterStamp: chapterStamp, recordChapter: recordChapter, recordMission: recordMission, nextMissionNo: nextMissionNo, continueChapter: continueChapter,
    recordBust: recordBust, recordBest: recordBest, canStore: canStore,
    dailyProgress: dailyProgress, startDailyMission: startDailyMission, endDailyMission: endDailyMission, abandonDailyMission: abandonDailyMission,
    dailyUnlocked: dailyUnlocked,
    localDateStr: localDateStr, prevDateStr: prevDateStr, dailyDone: dailyDone, streakShown: streakShown, recordDaily: recordDaily
  };
})(typeof window !== 'undefined' ? window : globalThis);
