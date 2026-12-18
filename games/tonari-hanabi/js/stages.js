/*
 * stages.js — 協力モード「親玉退治」6面の数値と言葉。難しさの調整はここだけで行う。
 * 時間の単位は tick（60 tick = 1秒）。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};

  // 仕掛けの種類（state.boss.gimmick に入る番号）
  const G = TH.GIMMICK = { NONE: 0, LANE: 1, COLOR: 2, STRIKE: 3, UMBRELLA: 4, GENERAL: 5 };

  // 仕掛けの数値（面ごとに rule で上書きできる）
  const RULE = {
    MUL: 3,                                             // ぴったりの雲が効く倍率
    LANE_EVERY: 480, LANE_WARN: 60,                     // のしのし：動く間隔／行き先を向く時間
    COLOR_EVERY: 900, COLOR_WARN: 120,                  // おめかし：着替える間隔／次の色が見える時間
    STRIKE_FIRST: 600, STRIKE_EVERY: 540, STRIKE_WARN: 150, STRIKE_HEAL: 14,   // ごろごろ
    LAMP: 80, OPEN: 360,                                // からかさ：提灯がともる長さ／傘が閉じている長さ
    PHASE_REST: 60                                      // 総大将：姿が変わるときの間
  };

  // hp=体力 / hpNum=雲の厚さの倍率(×1/10) / lead=難易度の先取り / black=黒い雲の間隔
  function stage(name, gimmick, hp, hpNum, lead, black, hint, shout, rule) {
    return { name: name, gimmick: gimmick, hp: hp, hpNum: hpNum, lead: lead, black: black, hint: hint, shout: shout, rule: Object.assign({}, RULE, rule) };
  }
  TH.STAGES = [
    stage('もくもく親方', G.NONE, 110, 15, 900, 900, '★の大玉で消した雲が、親玉に当たる', '3番、撃って！'),
    stage('のしのし雲', G.LANE, 230, 16, 600, 600, '親玉の真下から飛ばすと 3倍きく', '次、4番の上！'),
    stage('おめかし雲', G.COLOR, 276, 16, 900, 600, '前掛けと同じ色の大玉が 3倍きく', '黄色の大玉つくろう'),
    stage('ごろごろ大王', G.STRIKE, 106, 17, 900, 600, '印のついた筒に雷！ その前に打とう', '2番ねらわれてる、撃って！'),
    stage('からかさ雲', G.UMBRELLA, 88, 16, 300, 720, '2人で続けて大玉を打つと 傘が閉じる', 'せーの！'),
    stage('夕立の総大将', G.GENERAL, 130, 16, 300, 600, '姿が変わる。足→雷→傘！', 'ぜんぶ いくよ！')
  ];
  TH.PHASE_GIMMICKS = [G.LANE, G.STRIKE, G.UMBRELLA];   // 総大将の仕掛けの順
})(typeof window !== 'undefined' ? window : globalThis);
