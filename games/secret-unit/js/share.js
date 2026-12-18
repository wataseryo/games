/*
 * share.js — 今日の任務の結果文面とコピー（絵文字は使わない。問題の中身・答えは書かない）
 *
 *   名無し班 今日の任務 12/10
 *   一 ◎◎◎  二 ◎×◎  三 ◎◎○
 *   2,340点 評価A 出勤5日目
 *   階級：腕利き
 *
 * コピーの順: navigator.clipboard.writeText → 隠し textarea＋execCommand('copy') → だめなら呼び出し側で文面を選択表示
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};

  var MISSION_KANJI = ['一', '二', '三', '四', '五'];
  var MARK = { perfect: '◎', ok: '○', fail: '×' };

  function withComma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  // dateStr: 'YYYY-MM-DD' / marks: [['◎','×','◎'], …]
  // practice なら見出しに「（練習）」を付け、出勤日数は書かない（練習は数えないため）
  function dailyText(dateStr, marks, score, rank, streak, rankName, practice) {
    var p = dateStr.split('-');
    var md = (+p[1]) + '/' + (+p[2]);
    var line2 = marks.map(function (m, i) { return MISSION_KANJI[i] + ' ' + m.join(''); }).join('  ');
    return '名無し班 今日の任務 ' + md + (practice ? '（練習）' : '') + '\n' + line2 + '\n' +
      withComma(score) + '点 評価' + rank + (practice ? '' : ' 出勤' + streak + '日目') + '\n' + '階級：' + rankName;
  }

  // コピーする。done(true|false) を呼ぶ（false なら呼び出し側で「長押しでコピー」を出す）
  function copy(text, done) {
    var fallback = function () { done(execCopy(text)); };
    try {
      if (root.navigator && root.navigator.clipboard && root.isSecureContext) {
        root.navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
        return;
      }
    } catch (e) { /* 下へ */ }
    fallback();
  }

  function execCopy(text) {
    try {
      var doc = root.document;
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      doc.body.appendChild(ta);
      ta.select();
      var ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  NN.Share = { dailyText: dailyText, copy: copy, MARK: MARK, withComma: withComma };
})(typeof window !== 'undefined' ? window : globalThis);
