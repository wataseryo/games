/*
 * 章ファイルを全部読んだあとに置く：
 * 自動生成した経路と時間（solutions.js）を現場に入れ、1個の書き方と連続搬入の書き方をそろえる
 */
(function () {
  'use strict';
  var sols = FM.SOLUTIONS || {}, times = FM.LEVEL_TIMES || {};
  FM.LEVELS.forEach(function (lv) {
    if (lv.solution || lv.solutions) lv.handSolved = true;
    else if (sols[lv.id]) lv.solutions = sols[lv.id];
    if (lv.timeLimit) lv.handTimes = true;
    else if (times[lv.id]) { lv.timeLimit = times[lv.id][0]; lv.star3Time = times[lv.id][1]; }
    FM.LevelKit.normalize(lv);
  });
})();
