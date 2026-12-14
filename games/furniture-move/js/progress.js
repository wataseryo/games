/*
 * 解放要素（design.md 8.6）。記録（FM.Storage）とレベル一覧（FM.LEVELS）から判断する。DOM に触らない。
 * - 次の現場：章の中で、前の現場を★1
 * - 次の章：前の章の最後の現場（大仕事。1章は 1-6）を★1
 * - 上級現場：その章のふつうの現場の★の合計が UNLOCK_EX_STARS 以上
 * - 作業着の色（8種）：★の合計 15/30/45/60/75/90、称号帳 12/24
 * - 会社の成長：累計手取りで5段階
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P;

  // 作業着の色。はじめの2つ（前田のオレンジ・後藤の水色）はいつでも使える
  var COLORS = [
    { name: 'オレンジ', body: '#f08a2a', band: '#ffffff' },
    { name: '水色', body: '#4fb3e8', band: '#ffffff' },
    { name: '若草', body: '#6cc24a', band: '#fff27a', need: { stars: 15 } },
    { name: '桜', body: '#f29bb8', band: '#ffffff', need: { stars: 30 } },
    { name: '紺', body: '#3b4f9a', band: '#f05050', need: { stars: 45 } },
    { name: '山吹', body: '#f2c232', band: '#c0392b', need: { stars: 60 } },
    { name: '紫', body: '#9a5ec8', band: '#ffe08a', need: { stars: 75 } },
    { name: '金', body: '#d9a514', band: '#222222', need: { stars: 90 } },
    { name: '市松', body: '#3e8e6e', band: '#111111', need: { titles: 12 } },
    { name: '紅白', body: '#e04848', band: '#ffffff', need: { titles: 24 } }
  ];
  var COMPANY = [
    { pay: 0, name: 'リヤカーの引越し屋' },
    { pay: 100000, name: '2tトラックを買った' },
    { pay: 250000, name: 'トラックに社名を描いた' },
    { pay: 500000, name: '事務所に看板' },
    { pay: 1000000, name: '4tトラックが来た' },
    { pay: 2000000, name: '町いちばんの運送屋' }
  ];

  function levelsOf(ch) { return FM.LEVELS.filter(function (l) { return l.chapter === ch; }); }
  function normalLevelsOf(ch) { return levelsOf(ch).filter(function (l) { return !l.advanced; }); }

  function chapterStars(ch) {
    var t = 0;
    normalLevelsOf(ch).forEach(function (l) { t += FM.Storage.bestStars(l.id); });
    return t;
  }
  function chapterOpen(ch) {
    if (ch <= 1) return true;
    var prev = normalLevelsOf(ch - 1);
    if (!prev.length) return false;
    return FM.Storage.bestStars(prev[prev.length - 1].id) >= 1 && chapterOpen(ch - 1);
  }
  function exOpen(ch) { return chapterOpen(ch) && chapterStars(ch) >= P.UNLOCK_EX_STARS; }

  function isUnlocked(lv) {
    if (!chapterOpen(lv.chapter)) return false;
    if (lv.advanced) return exOpen(lv.chapter);
    var list = normalLevelsOf(lv.chapter), i = list.indexOf(lv);
    if (i <= 0) return true;
    return FM.Storage.bestStars(list[i - 1].id) >= 1;
  }

  function colorOpen(i) {
    var need = COLORS[i].need;
    if (!need) return true;
    if (need.stars) return FM.Storage.allStars() >= need.stars;
    if (need.titles) return FM.Storage.titleCount() >= need.titles;
    return false;
  }
  function colorNeedText(i) {
    var need = COLORS[i].need;
    if (!need) return '';
    return need.stars ? '★' + need.stars : '称号' + need.titles;
  }

  function companyStage() {
    var pay = FM.Storage.data.totalPay, s = 0;
    for (var i = 0; i < COMPANY.length; i++) if (pay >= COMPANY[i].pay) s = i;
    return s;
  }

  FM.Progress = {
    COLORS: COLORS, COMPANY: COMPANY,
    levelsOf: levelsOf, normalLevelsOf: normalLevelsOf, chapterStars: chapterStars,
    chapterOpen: chapterOpen, exOpen: exOpen, isUnlocked: isUnlocked,
    colorOpen: colorOpen, colorNeedText: colorNeedText, companyStage: companyStage
  };
})();
