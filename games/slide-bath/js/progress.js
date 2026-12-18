/*
 * progress.js — 章と問題の並び・解放ルール・記録・デイリー（純粋関数。DOM を触らない）
 * 保存データ（save）の形:
 *   { stages: { '2-7': { best, stars, hintUsed } }, last: '2-7', muted: false, tutorialDone: false,
 *     daily: { days: { '2026-12-10': { moves, stars } }, streak: 3, lastDate: '2026-12-10' } }
 * Node のテストからも読み込む。
 */
(function (root) {
  'use strict';
  var SB = root.SlideBath = root.SlideBath || {};
  var Core = SB.Core;

  // ---- 調整用の数値 ----
  var STAGES_PER_CHAPTER = 20;
  var UNLOCK_AHEAD = 3;            // 章の中で、クリア済みの一番先の問題から先に開いておく数
  var CHAPTER_UNLOCK_CLEARS = 15;  // 次の章が開くクリア数
  var NOBOSE_STARS = 30;           // のぼせ問題（19・20問目）が開く章の★数
  var NOBOSE_FROM = 19;
  var DAILY_UNLOCK_CHAPTER = 2;    // この章が開いたらデイリーも開く
  var MS_PER_DAY = 86400000;

  var CHAPTER_NAMES = ['洗い場', '桶の湯', '桶ふたつ', '足ふきマット', '親子でひと風呂', '大浴場'];

  // ---------------------------------------------------------------
  // 章と問題の並び
  // ---------------------------------------------------------------
  // 手作り（各章1〜3問目）と生成（4〜20問目）を合わせて、章ごとの配列にする
  function buildChapters(hand, gen) {
    var chapters = CHAPTER_NAMES.map(function (name, i) { return { no: i + 1, name: name, stages: [] }; });
    hand.concat(gen).forEach(function (s) {
      var def = {
        id: s.chapter + '-' + s.no, chapter: s.chapter, no: s.no, best: s.best, rows: s.rows,
        name: s.name || (CHAPTER_NAMES[s.chapter - 1] + ' ' + s.no), hint: s.hint || '',
        path: s.path ? Core.unpackPath(s.path) : null, sig: stageSig(s.rows)
      };
      chapters[s.chapter - 1].stages[s.no - 1] = def;
    });
    return chapters;
  }

  // 盤面の署名（保存した記録がどの盤面のものかを確かめるため）
  function stageSig(rows) { return Core.hash32(rows.join('/')).toString(36); }

  // 全問題を章の順に1列にした配列
  function flatten(chapters) {
    var out = [];
    chapters.forEach(function (c) { out = out.concat(c.stages); });
    return out;
  }

  // ---------------------------------------------------------------
  // 記録と集計
  // ---------------------------------------------------------------
  function emptySave(version) {
    return { stageSet: version || '', stages: {}, last: '', muted: false, tutorialDone: false, daily: { days: {}, streak: 0, lastDate: '' } };
  }

  function isObj(v) { return !!v && typeof v === 'object'; }
  function posInt(v) { return typeof v === 'number' && isFinite(v) && v >= 1 ? Math.floor(v) : 0; }
  function clampStars(v) { var n = posInt(v); return n > 3 ? 3 : n; }

  // 1問の記録を { best, stars, hintUsed, sig } に正す。使えなければ null
  function cleanRecord(r) {
    if (!isObj(r)) return null;
    var best = posInt(r.best), stars = clampStars(r.stars);
    if (!best || !stars) return null;
    var out = { best: best, stars: stars, hintUsed: r.hintUsed === true };
    if (typeof r.sig === 'string') out.sig = r.sig;
    return out;
  }

  /*
   * 読み込んだデータの形をそろえる（壊れていても落ちない）。
   * chapters と version を渡すと、問題集の版が違うとき（作り直して並びが変わったとき）は、
   * 記録を盤面の署名で照合して今の問題番号へ付け替える。照合できない記録は捨てる（★の付け替え防止）。
   */
  function normalizeSave(s, chapters, version) {
    var d = emptySave(version);
    if (!isObj(s)) return d;
    var stages = isObj(s.stages) ? s.stages : {}, remap = null;
    if (chapters && version && s.stageSet !== version) {
      remap = {};
      flatten(chapters).forEach(function (def) { remap[def.sig] = def.id; });
    }
    Object.keys(stages).forEach(function (id) {
      var rec = cleanRecord(stages[id]);
      if (!rec) return;
      if (remap) { id = rec.sig ? remap[rec.sig] : null; if (!id) return; }
      d.stages[id] = rec;
    });
    d.last = typeof s.last === 'string' && (!remap || d.stages[s.last]) ? s.last : '';
    d.muted = s.muted === true;
    d.tutorialDone = s.tutorialDone === true;
    if (isObj(s.daily)) {
      var days = isObj(s.daily.days) ? s.daily.days : {};
      Object.keys(days).forEach(function (k) {
        var r = days[k];
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(r) && posInt(r.moves) && clampStars(r.stars)) {
          d.daily.days[k] = { moves: posInt(r.moves), stars: clampStars(r.stars) };
        }
      });
      d.daily.streak = Math.max(0, s.daily.streak | 0);
      d.daily.lastDate = typeof s.daily.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.daily.lastDate) ? s.daily.lastDate : '';
    }
    return d;
  }

  function record(save, id) { return save.stages[id]; }
  function isCleared(save, id) { return !!save.stages[id]; }
  function starsOf(save, id) { var r = save.stages[id]; return r ? r.stars | 0 : 0; }

  // クリアを記録する。戻り値 { isNewBest, prevBest }（prevBest は初回なら null）
  function recordClear(save, id, moves, stars, hintUsed, sig) {
    var r = save.stages[id], prevBest = r ? r.best : null;
    var isNewBest = !r || moves < r.best;
    if (!r) r = save.stages[id] = { best: moves, stars: stars, hintUsed: !!hintUsed };
    if (sig) r.sig = sig;
    if (moves < r.best) r.best = moves;
    if (stars > r.stars) r.stars = stars;
    if (hintUsed) r.hintUsed = true;
    return { isNewBest: isNewBest, prevBest: prevBest };
  }

  function chapterStats(save, chapter) {
    var clears = 0, stars = 0;
    chapter.stages.forEach(function (s) { if (isCleared(save, s.id)) clears++; stars += starsOf(save, s.id); });
    return { clears: clears, stars: stars, total: chapter.stages.length };
  }

  function totalStars(save, chapters) {
    var n = 0;
    chapters.forEach(function (c) { n += chapterStats(save, c).stars; });
    return n;
  }

  // ---------------------------------------------------------------
  // 解放ルール
  // ---------------------------------------------------------------
  // 1章は最初から。次の章は、前の章を15問クリアで開く（★の数は問わない）
  function isChapterUnlocked(save, chapters, ci) {
    if (ci <= 0) return true;
    return isChapterUnlocked(save, chapters, ci - 1) &&
      chapterStats(save, chapters[ci - 1]).clears >= CHAPTER_UNLOCK_CLEARS;
  }

  // 章の中は、クリア済みの一番先の問題 + 3 まで開く。のぼせ問題は章の★30で開く
  function isStageUnlocked(save, chapters, ci, si) {
    if (!isChapterUnlocked(save, chapters, ci)) return false;
    var chapter = chapters[ci], no = si + 1;
    if (no >= NOBOSE_FROM) return chapterStats(save, chapter).stars >= NOBOSE_STARS;
    var furthest = 0;
    for (var i = 0; i < NOBOSE_FROM - 1; i++) if (isCleared(save, chapter.stages[i].id)) furthest = i + 1;
    return no <= furthest + UNLOCK_AHEAD;
  }

  function isNobose(def) { return def.no >= NOBOSE_FROM; }

  /*
   * 「つづきから」:
   *   1. 最後に遊んだ問題が未クリアなら、その問題
   *   2. 最後に遊んだ問題より後ろで、開いていて未クリアの最初の問題（飛ばした古い問題には戻らない）
   *   3. それもなければ、章の順に開いていて未クリアの最初の問題。全部クリア済みなら最後に遊んだ問題
   */
  function continueTarget(save, chapters) {
    var all = flatten(chapters), li = indexOfId(all, save.last);
    if (li >= 0) {
      if (!isCleared(save, all[li].id)) return all[li];
      for (var j = li + 1; j < all.length; j++) {
        var s = all[j];
        if (!isCleared(save, s.id) && isStageUnlocked(save, chapters, s.chapter - 1, s.no - 1)) return s;
      }
    }
    for (var ci = 0; ci < chapters.length; ci++) {
      var st = chapters[ci].stages;
      for (var si = 0; si < st.length; si++) {
        if (!isCleared(save, st[si].id) && isStageUnlocked(save, chapters, ci, si)) return st[si];
      }
    }
    return findStage(chapters, save.last) || chapters[0].stages[0];
  }

  // 「次へ」: 今の問題より後ろで、最初に開いている問題（なければ null）
  function nextPlayable(save, chapters, id) {
    var all = flatten(chapters), i = indexOfId(all, id);
    for (var j = i + 1; j < all.length; j++) {
      var s = all[j];
      if (isStageUnlocked(save, chapters, s.chapter - 1, s.no - 1)) return s;
    }
    return null;
  }

  function indexOfId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }
  function findStage(chapters, id) {
    var all = flatten(chapters), i = indexOfId(all, id);
    return i < 0 ? null : all[i];
  }

  function isDailyUnlocked(save, chapters) { return isChapterUnlocked(save, chapters, DAILY_UNLOCK_CHAPTER - 1); }

  // ---------------------------------------------------------------
  // 日付とデイリー（日付は端末のローカル日付 YYYY-MM-DD）
  // ---------------------------------------------------------------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(date) { return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()); }

  // 1970-01-01 からの日数（タイムゾーンに左右されないよう UTC で数える）
  function dayNumber(key) {
    var p = key.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / MS_PER_DAY);
  }
  function keyFromDayNumber(n) {
    var d = new Date(n * MS_PER_DAY);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  // 月曜 = 0 … 日曜 = 6（1970-01-01 は木曜 = 3）
  function weekdayMon0(key) { return (dayNumber(key) + 3) % 7; }

  // その日の問題: 曜日で問題集を選び、週の番号で中の1問を選ぶ（同じ曜日は約1年重ならない）
  function dailyPick(pool, key) {
    var wd = weekdayMon0(key), list = pool[wd], week = Math.floor(dayNumber(key) / 7);
    var def = list[week % list.length];
    return {
      id: 'daily-' + key, dateKey: key, weekday: wd, best: def.best, rows: def.rows,
      name: '今日の一番風呂', hint: '', path: def.path ? Core.unpackPath(def.path) : null, daily: true, poolId: def.id
    };
  }

  // デイリーのクリアを記録して、連続日数を更新する
  function recordDaily(save, key, moves, stars) {
    var d = save.daily, prev = d.days[key];
    if (!prev || stars > prev.stars || (stars === prev.stars && moves < prev.moves)) d.days[key] = { moves: moves, stars: stars };
    if (d.lastDate !== key) {
      d.streak = d.lastDate && dayNumber(key) - dayNumber(d.lastDate) === 1 ? d.streak + 1 : 1;
      d.lastDate = key;
    }
    return d.days[key];
  }

  // 今の連続日数（昨日も今日もクリアしていなければ途切れて 0）
  function currentStreak(save, todayKey) {
    var d = save.daily;
    if (!d.lastDate) return 0;
    var gap = dayNumber(todayKey) - dayNumber(d.lastDate);
    return gap === 0 || gap === 1 ? d.streak : 0;
  }

  function starText(stars) {
    var s = '';
    for (var i = 0; i < 3; i++) s += i < stars ? '★' : '☆';
    return s;
  }

  // 結果のコピー用文字列（例: すべって湯ぶね 12/10 ★★★ 7手 連続12日）
  function shareText(key, result, streak) {
    var p = key.split('-');
    return 'すべって湯ぶね ' + (+p[1]) + '/' + (+p[2]) + ' ' + starText(result.stars) + ' ' + result.moves + '手 連続' + streak + '日';
  }

  SB.Progress = {
    STAGES_PER_CHAPTER: STAGES_PER_CHAPTER, UNLOCK_AHEAD: UNLOCK_AHEAD, CHAPTER_UNLOCK_CLEARS: CHAPTER_UNLOCK_CLEARS,
    NOBOSE_STARS: NOBOSE_STARS, NOBOSE_FROM: NOBOSE_FROM, DAILY_UNLOCK_CHAPTER: DAILY_UNLOCK_CHAPTER, CHAPTER_NAMES: CHAPTER_NAMES,
    buildChapters: buildChapters, flatten: flatten, stageSig: stageSig, findStage: findStage,
    emptySave: emptySave, normalizeSave: normalizeSave, record: record, isCleared: isCleared, starsOf: starsOf,
    recordClear: recordClear, chapterStats: chapterStats, totalStars: totalStars,
    isChapterUnlocked: isChapterUnlocked, isStageUnlocked: isStageUnlocked, isNobose: isNobose,
    continueTarget: continueTarget, nextPlayable: nextPlayable, isDailyUnlocked: isDailyUnlocked,
    dateKey: dateKey, dayNumber: dayNumber, keyFromDayNumber: keyFromDayNumber, weekdayMon0: weekdayMon0,
    dailyPick: dailyPick, recordDaily: recordDaily, currentStreak: currentStreak, starText: starText, shareText: shareText
  };
})(typeof window !== 'undefined' ? window : globalThis);
