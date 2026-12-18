/*
 * criteria.js — 問題の採用条件と難しさの点数（生成ツールとテストで共有。Node 専用）
 * design.md「ステージ生成と選別」の表をそのままコードにしたもの。
 */
'use strict';

// ---- 調整用の数値 ----
var OPT_PATHS_MAX = 3;            // 最短手順の本数の上限
var OPT_PATHS_MAX_EASY = 6;       // 1〜2章とデイリーはここまで許す
var OPT_FIRST_MOVES_MAX = 2;      // 正しい1手目の数の上限
var FIRST_MOVES_MAX = 12;         // 開始時に指せる手の数の上限
var SCORE_W = { best: 1.0, reach: 0.5, greedy: 1.5, paths: 0.3 };   // 難しさの係数（要調整）

/*
 * 採用条件を満たさない理由の一覧を返す（空配列なら合格）。
 * m: Core.analyze の結果、info: { tubs, mats }、crit: { minBest, maxBest, optPathsMax, allowOneMove }
 */
function failures(m, info, crit) {
  var out = [];
  if (!m) return ['解けない'];
  if (m.best < crit.minBest || m.best > crit.maxBest) out.push('手数が範囲外 ' + m.best);
  if (!m.allPiecesUsed) out.push('動かないコマがある');
  if (info.mats && !m.matsUsed) out.push('使わないマットがある');
  if (info.tubs && !m.tubsNeeded) out.push('桶なしでも同じ手数で解ける');
  if (info.mats && !m.matsNeeded) out.push('マットなしでも同じ手数で解ける');
  if (m.optPaths > (crit.optPathsMax || OPT_PATHS_MAX)) out.push('最短手順が多すぎる ' + m.optPaths);
  if (m.optFirstMoves > OPT_FIRST_MOVES_MAX) out.push('正しい1手目が多すぎる ' + m.optFirstMoves);
  if (m.firstMoves > FIRST_MOVES_MAX) out.push('開始時の手が多すぎる ' + m.firstMoves);
  if (m.oneMove && !crit.allowOneMove) out.push('1手で湯ぶねに入れる');
  return out;
}

// 難しさ = best × 1.0 + log2(reach) × 0.5 + greedyTrap × 1.5 − (optPaths − 1) × 0.3
function difficulty(m) {
  return m.best * SCORE_W.best + Math.log2(Math.max(1, m.reach)) * SCORE_W.reach +
    (m.greedyTrap ? 1 : 0) * SCORE_W.greedy - (m.optPaths - 1) * SCORE_W.paths;
}

// 盤の上のものを数える
function countInfo(board, start) {
  var mats = 0, walls = 0;
  for (var i = 0; i < board.mats.length; i++) { mats += board.mats[i]; walls += board.walls[i]; }
  return { ducks: board.duckCount, tubs: start.length - board.duckCount, mats: mats, walls: walls };
}

module.exports = {
  OPT_PATHS_MAX: OPT_PATHS_MAX, OPT_PATHS_MAX_EASY: OPT_PATHS_MAX_EASY,
  OPT_FIRST_MOVES_MAX: OPT_FIRST_MOVES_MAX, FIRST_MOVES_MAX: FIRST_MOVES_MAX,
  failures: failures, difficulty: difficulty, countInfo: countInfo
};
