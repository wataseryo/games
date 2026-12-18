/*
 * 問題を作って js/stages-gen.js と js/daily.js に書き出す（ゲームには含めない開発用ツール）
 *   node slide-bath/tools/generate-stages.js              … 全部作って書き出す（tools/.cache にあるグループは再利用）
 *   node slide-bath/tools/generate-stages.js group ch3    … 1グループ（ch1〜ch6, daily0〜daily6）だけ作ってキャッシュ
 *   （時間がかかるので、group を並列に走らせてから最後に引数なしで実行すると速い）
 *
 * 流れ: 候補を作る → 指標(analyze) → 採用条件で絞る → 段差を削る → もう一度確かめる → 重複除去
 *       → 章ごとに難しさの点数でのこぎり型に並べる。シード固定なので毎回同じ結果になる。
 * 人の目で確かめるための一覧を tools/candidates.txt に書き出す。
 */
'use strict';
var fs = require('fs');
var path = require('path');
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'stages.js'));
var SB = globalThis.SlideBath, Core = SB.Core;
var Criteria = require('./criteria.js');
var REJECT_LIST = require('./reject-list.js');

// ---- 調整用の数値 ----
var SEED = 'slide-bath-v1';
var CANDIDATES_PER_CHAPTER = 60;      // 章ごとに集める候補数（ここから17問を選ぶ）
var GEN_SLOTS = 17;                   // 生成で埋める問題数（4〜20問目）
var MAX_ATTEMPTS_PER_GROUP = 400000;  // 候補探しを打ち切る試行回数
var DAILY_POOL_SIZE = 400;
var CLIMB_FROM_BEST = 0;              // 最短手数の下限がこれ以上の設定では山登りで手数を伸ばす（0 = いつも）
var CLIMB_STEPS = 60;                 // 山登りで試す変更の回数
var GROUP_SPARE = 4;                  // ほかのグループとの重複に備えて多めに作る数

// 盤の大きさごとの段差の数
var WALLS = { 5: [2, 6], 6: [3, 8], 7: [4, 10] };

function recipe(size, ducks, tubs, mats) {
  return { w: size, h: size, ducks: ducks, tubs: tubs, mats: mats, walls: WALLS[size] };
}

// 章ごとの設定（design.md「ステージ構成」の表）
var CHAPTERS = [
  { ch: 1, best: [3, 5], optPathsMax: Criteria.OPT_PATHS_MAX_EASY,
    recipes: [recipe(5, 1, [0, 0], [0, 0]), recipe(6, 1, [0, 0], [0, 0])] },
  { ch: 2, best: [3, 7], optPathsMax: Criteria.OPT_PATHS_MAX_EASY,
    recipes: [recipe(5, 1, [1, 1], [0, 0]), recipe(6, 1, [1, 1], [0, 0])] },
  { ch: 3, best: [5, 9], optPathsMax: Criteria.OPT_PATHS_MAX,
    recipes: [recipe(6, 1, [2, 2], [0, 0]), recipe(7, 1, [2, 2], [0, 0])] },
  { ch: 4, best: [4, 9], optPathsMax: Criteria.OPT_PATHS_MAX,
    recipes: [recipe(6, 1, [0, 1], [1, 2]), recipe(7, 1, [1, 2], [1, 2])] },
  { ch: 5, best: [5, 10], optPathsMax: Criteria.OPT_PATHS_MAX,
    recipes: [recipe(6, 2, [0, 1], [0, 1]), recipe(7, 2, [0, 1], [0, 1])] },
  { ch: 6, best: [7, 13], optPathsMax: Criteria.OPT_PATHS_MAX,
    recipes: [recipe(7, 1, [2, 3], [0, 2]), recipe(7, 2, [1, 1], [0, 2])] }
];

// デイリー: 曜日ごと（月〜日）の手数の範囲。月は易しく、日は難しく。
// デイリーは2章（桶）を開いたら遊べるので、まだ習っていないマット・子アヒルは出さない（アヒル1羽・桶・段差だけ）
var DAILY_DAYS = [
  { name: '月', best: [5, 6], recipes: [recipe(6, 1, [1, 1], [0, 0]), recipe(6, 1, [1, 2], [0, 0])] },
  { name: '火', best: [6, 7], recipes: [recipe(6, 1, [1, 2], [0, 0]), recipe(7, 1, [1, 2], [0, 0])] },
  { name: '水', best: [7, 8], recipes: [recipe(6, 1, [2, 2], [0, 0]), recipe(7, 1, [1, 2], [0, 0])] },
  { name: '木', best: [8, 9], recipes: [recipe(7, 1, [2, 2], [0, 0]), recipe(6, 1, [2, 3], [0, 0])] },
  { name: '金', best: [9, 10], recipes: [recipe(7, 1, [2, 3], [0, 0]), recipe(6, 1, [2, 3], [0, 0])] },
  { name: '土', best: [9, 11], recipes: [recipe(7, 1, [2, 3], [0, 0]), recipe(6, 1, [2, 3], [0, 0])] },
  { name: '日', best: [10, 12], recipes: [recipe(7, 1, [2, 3], [0, 0]), recipe(6, 1, [3, 3], [0, 0])] }
];

// ================================================================
// 候補1つを評価する（合格なら記録を返す）
// ================================================================
function pickCount(rng, range) { return range[0] + rng.randInt(range[1] - range[0] + 1); }

function makeCandidate(rng, r) {
  return Core.randomCandidate(rng, {
    w: r.w, h: r.h, ducks: r.ducks, tubs: pickCount(rng, r.tubs), mats: pickCount(rng, r.mats), walls: pickCount(rng, r.walls)
  });
}

/*
 * 山登り: 長い問題はランダム配置ではほとんど出ないので、解ける盤から1か所ずつ変えて
 * 「最短手数が減らない変更」だけを残し、目標の手数まで伸ばす（段差の出し入れ・コマ/湯ぶね/マットの移動）。
 */
function climb(rng, cand, r, crit) {
  var q = Core.solve(cand.board, cand.start, { maxDepth: crit.maxBest });
  if (!q) return null;
  var best = q.moves, target = crit.minBest + rng.randInt(crit.maxBest - crit.minBest + 1);
  for (var s = 0; s < CLIMB_STEPS && best < target; s++) {
    var next = mutate(rng, cand, r);
    if (!next) continue;
    var q2 = Core.solve(next.board, next.start, { maxDepth: crit.maxBest });
    if (q2 && q2.moves >= best) { cand = next; best = q2.moves; }
  }
  return best >= crit.minBest ? cand : null;
}

function mutate(rng, cand, r) {
  var b = Core.cloneBoard(cand.board), start = cand.start.slice(), n = b.w * b.h;
  var cell = rng.randInt(n), kind = rng.randInt(3);
  var taken = function (i) { return b.walls[i] || b.mats[i] || b.isBath[i] || start.indexOf(i) >= 0; };
  if (kind === 0) {                       // 段差の出し入れ
    if (b.isBath[cell] || b.mats[cell] || start.indexOf(cell) >= 0) return null;
    var walls = Criteria.countInfo(b, start).walls;
    if (!b.walls[cell] && walls >= r.walls[1]) return null;
    b.walls[cell] = b.walls[cell] ? 0 : 1;
  } else if (kind === 1) {                // コマを空いた床へ
    if (taken(cell)) return null;
    start[rng.randInt(start.length)] = cell;
  } else {                                // 湯ぶね（またはマット）を空いた床へ
    if (taken(cell)) return null;
    var mats = [];
    for (var i = 0; i < n; i++) if (b.mats[i]) mats.push(i);
    if (mats.length && rng.randInt(2)) { b.mats[mats[rng.randInt(mats.length)]] = 0; b.mats[cell] = 1; }
    else {
      var baths = b.baths.slice(); baths[rng.randInt(baths.length)] = cell;
      b = Core.makeBoard(b.w, b.h, b.walls, b.mats, baths, b.duckCount);
    }
  }
  return { board: b, start: start };
}

function evaluate(cand, crit) {
  var board = cand.board, start = cand.start;
  // 安い確認から先に
  var quick = Core.solve(board, start, { maxDepth: crit.maxBest });
  if (!quick || quick.moves < crit.minBest) return null;
  if (!cheapChecks(board, start, quick)) return null;
  var m = Core.analyze(board, start, crit.maxBest);
  if (Criteria.failures(m, Criteria.countInfo(board, start), crit).length) return null;
  // 余計な段差を削ってから、もう一度すべて確かめる
  var slim = Core.minimizeWalls(board, start);
  var m2 = Core.analyze(slim, start, crit.maxBest);
  if (Criteria.failures(m2, Criteria.countInfo(slim, start), crit).length) return null;
  var rows = Core.stageToRows(slim, start);
  return {
    rows: rows, best: m2.best, path: Core.packPath(m2.path), score: Criteria.difficulty(m2),
    metrics: {
      optPaths: m2.optPaths, optFirstMoves: m2.optFirstMoves, firstMoves: m2.firstMoves, reach: m2.reach,
      pass: m2.pass, greedyTrap: m2.greedyTrap
    }
  };
}

// analyze の前の安い確認。solve と analyze は同じ順で探索するので、最初に見つかる最短手順は同じ
// （= 桶・マットを使うかどうかの判定は analyze と一致する）
function cheapChecks(board, start, quick) {
  var info = Criteria.countInfo(board, start), use = Core.pathUsage(board, start, quick.path);
  if (!use.allPiecesUsed || (info.mats && !use.matsUsed)) return false;
  if (info.tubs && Core.solve(board, start, { ducksOnly: true, maxDepth: quick.moves })) return false;
  return true;
}

// 重複・除外リスト（回転・反転を同じものとみなす）。手作りの問題とも重ならないようにする
var BASE_SEEN = {};
REJECT_LIST.forEach(function (s) { BASE_SEEN[Core.canonicalKey(s.split('/'))] = 'reject'; });
SB.HAND_STAGES.forEach(function (s) { BASE_SEEN[Core.canonicalKey(s.rows)] = 'hand'; });

// recipes を順番に回して count 個の合格候補を集める（グループの中だけで重複を除く）
function collect(label, recipes, crit, count) {
  var out = [], seen = {}, t0 = Date.now();
  var rngs = recipes.map(function (r, i) { return Core.createRng(SEED + '/' + label + '/' + i); });
  for (var a = 0; a < MAX_ATTEMPTS_PER_GROUP && out.length < count; a++) {
    var ri = a % recipes.length, cand = makeCandidate(rngs[ri], recipes[ri]);
    if (!cand) continue;
    if (crit.minBest >= CLIMB_FROM_BEST) cand = climb(rngs[ri], cand, recipes[ri], crit);
    if (!cand) continue;
    var rec = evaluate(cand, crit);
    if (!rec) continue;
    var key = Core.canonicalKey(rec.rows);
    if (seen[key] || BASE_SEEN[key]) continue;
    seen[key] = true;
    rec.key = key;
    out.push(rec);
  }
  console.log('  ' + label + ': ' + out.length + ' 問（' + ((Date.now() - t0) / 1000).toFixed(1) + '秒）');
  return out;
}

// ================================================================
// グループ（章・曜日）ごとの生成とキャッシュ
// 時間がかかるので、グループごとに別プロセスで並列に作れるようにしてある:
//   node tools/generate-stages.js group ch6   … そのグループだけ作って tools/.cache/ch6.json に保存
// 設定が変わるとキャッシュは使われない（fingerprint で判定）。
// ================================================================
var CACHE_DIR = path.join(__dirname, '.cache');
var PER_DAY = Math.ceil(DAILY_POOL_SIZE / DAILY_DAYS.length);

function groups() {
  var list = CHAPTERS.map(function (c) {
    return { label: 'ch' + c.ch, recipes: c.recipes, count: CANDIDATES_PER_CHAPTER + GROUP_SPARE,
      crit: { minBest: c.best[0], maxBest: c.best[1], optPathsMax: c.optPathsMax } };
  });
  DAILY_DAYS.forEach(function (d, i) {
    list.push({ label: 'daily' + i, recipes: d.recipes, count: PER_DAY + GROUP_SPARE,
      crit: { minBest: d.best[0], maxBest: d.best[1], optPathsMax: Criteria.OPT_PATHS_MAX_EASY } });
  });
  return list;
}

function fingerprint(g) {
  return JSON.stringify([SEED, g, CLIMB_FROM_BEST, CLIMB_STEPS, MAX_ATTEMPTS_PER_GROUP, Criteria.OPT_FIRST_MOVES_MAX,
    Criteria.FIRST_MOVES_MAX, BASE_SEEN]);
}

function buildGroup(g, useCache) {
  var file = path.join(CACHE_DIR, g.label + '.json'), fp = fingerprint(g);
  if (useCache && fs.existsSync(file)) {
    var cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (cached.fingerprint === fp) { console.log('  ' + g.label + ': キャッシュを使用（' + cached.list.length + ' 問）'); return cached.list; }
  }
  var list = collect(g.label, g.recipes, g.crit, g.count);
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR);
  fs.writeFileSync(file, JSON.stringify({ fingerprint: fp, list: list }));
  return list;
}

// ほかのグループとの重複を除いて、先頭から count 個
function takeUnique(list, globalSeen, count) {
  var out = [];
  for (var i = 0; i < list.length && out.length < count; i++) {
    if (globalSeen[list[i].key]) continue;
    globalSeen[list[i].key] = true;
    out.push(list[i]);
  }
  return out;
}

// ================================================================
// 章の中の並べ方（のこぎり型）
// 1. のぼせ枠（19・20問目）は、難しさの点数の上位2問
// 2. 残り15問は、章の手数の範囲に散らばるよう「目標の手数」に一番近い候補から選ぶ（同じ近さなら良問を優先）
// 3. 選んだ15問を「手数 → 点数」の順に並べ、SLOT_ORDER で問題番号に割り当てる（9・15問目が息抜き）
//    （点数だけで並べると、手数の幅が狭い章で手数が前後するため、手数を先に見る）
// ================================================================
// 15問の目標（章の手数の範囲の中の位置。0 = 下限, 1 = 上限）。易しい順の p0..p14 に対応。
// 中盤（p7〜p11）は 0.75 までに抑えて章の上限に届かせない。同じ手数が長く続かないよう、段を分けて散らす
var PICK_TARGETS = [0, 0.05, 0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.48, 0.55, 0.75, 0.75, 0.85, 0.9, 0.95];
function arrangeKey(rec) { return rec.best * 100 + rec.score; }
// 点数の低い順の 15問 p0..p14 を 4〜18問目へ: 4〜8 = p1〜p4,p6、9 = p0、10〜14 = p7〜p11、15 = p5、16〜18 = p12〜p14
var SLOT_ORDER = [1, 2, 3, 4, 6, 0, 7, 8, 9, 10, 11, 5, 12, 13, 14];

function quality(rec, ch) {
  var q = Math.log2(Math.max(1, rec.metrics.reach)) * 0.15;
  if (rec.metrics.pass) q += ch <= 2 ? 2 : 0.7;
  if (rec.metrics.greedyTrap) q += 1;
  return q;
}

function arrangeChapter(cands, cfg) {
  var ch = cfg.ch, lo = cfg.best[0], hi = cfg.best[1];
  var list = cands.slice().sort(function (a, b) { return a.score - b.score; });
  if (list.length < GEN_SLOTS) throw new Error(ch + '章の候補が足りません: ' + list.length);
  var nobose = list.slice(-2);                     // [19問目, 20問目]
  var pool = list.slice(0, -2), picks = [];
  // 候補に下限の手数が無い章（2章など）では、実際の最小手数を目標の下限にする（同じ手数が続くのを防ぐ）
  lo = Math.max(cfg.best[0], Math.min.apply(null, pool.map(function (rec) { return rec.best; })));
  PICK_TARGETS.forEach(function (f) {
    var target = lo + Math.round(f * (hi - lo)), bestI = -1, bestCost = Infinity;
    pool.forEach(function (rec, i) {
      var cost = Math.abs(rec.best - target) * 10 - quality(rec, ch);
      if (cost < bestCost) { bestCost = cost; bestI = i; }
    });
    picks.push(pool.splice(bestI, 1)[0]);
  });
  picks.sort(function (a, b) { return arrangeKey(a) - arrangeKey(b); });
  var ordered = SLOT_ORDER.map(function (p) { return picks[p]; }).concat(nobose);
  return ordered.map(function (rec, s) {
    var no = s + 4;
    return { id: ch + '-' + no, chapter: ch, no: no, best: rec.best, rows: rec.rows, path: rec.path,
      metrics: round2(rec.metrics, rec.score) };
  });
}

function round2(metrics, score) {
  var m = {};
  for (var k in metrics) m[k] = metrics[k];
  m.score = Math.round(score * 100) / 100;
  return m;
}

// ================================================================
// 書き出し
// ================================================================
var HEADER = function (name, what) {
  return '/*\n * ' + name + ' — ' + what + '（tools/generate-stages.js が書き出したもの。手で直さない）\n' +
    ' * best は BFS で求めた最短手数、path は最短手順（数値 = 位置*4+向き。向き 0上 1右 2下 3左）。\n' +
    ' * tests/run-tests.js がもう一度確かめる。file:// でも読めるよう、普通の script として読み込む。\n */\n';
};

function stageLine(s, extra) {
  return '    { id: ' + JSON.stringify(s.id) + extra + ', best: ' + s.best +
    ', path: ' + JSON.stringify(s.path) + ',\n      rows: ' + JSON.stringify(s.rows).replace(/","/g, '", "') +
    (s.metrics ? ',\n      metrics: ' + JSON.stringify(s.metrics) : '') + ' }';
}

function stageSetVersion(stages) {
  var text = SB.HAND_STAGES.concat(stages).map(function (s) { return s.chapter + '-' + s.no + ':' + s.rows.join('/'); }).join('|');
  return Core.hash32(text).toString(36);
}

function writeChapters(stages) {
  var body = HEADER('stages-gen.js', '本編の生成問題（各章4〜20問目）') +
    '(function (root) {\n  \'use strict\';\n  var SB = root.SlideBath = root.SlideBath || {};\n' +
    '  // 問題集の版（全問題の盤面から作る）。並びが変わったら保存データの★を盤面で照合し直す\n' +
    '  SB.STAGESET_VERSION = ' + JSON.stringify(stageSetVersion(stages)) + ';\n  SB.GEN_STAGES = [\n' +
    stages.map(function (s) { return stageLine(s, ', chapter: ' + s.chapter + ', no: ' + s.no); }).join(',\n') +
    '\n  ];\n})(typeof window !== \'undefined\' ? window : globalThis);\n';
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'stages-gen.js'), body);
}

function writeDaily(pool) {
  var body = HEADER('daily.js', '今日の一番風呂の問題集（曜日ごと。0 = 月曜 … 6 = 日曜）') +
    '(function (root) {\n  \'use strict\';\n  var SB = root.SlideBath = root.SlideBath || {};\n  SB.DAILY_POOL = [\n' +
    pool.map(function (day, d) {
      return '  [ // ' + DAILY_DAYS[d].name + '曜（最短 ' + DAILY_DAYS[d].best.join('〜') + ' 手）\n' +
        day.map(function (s) { return stageLine(s, ''); }).join(',\n') + '\n  ]';
    }).join(',\n') +
    '\n  ];\n})(typeof window !== \'undefined\' ? window : globalThis);\n';
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'daily.js'), body);
}

function asciiList(title, cands, chosenIds) {
  var lines = ['==== ' + title + ' ===='];
  cands.forEach(function (c, i) {
    lines.push('#' + (i + 1) + (chosenIds && chosenIds[c.rows.join('/')] ? ' [採用 ' + chosenIds[c.rows.join('/')] + ']' : '') +
      '  best ' + c.best + '  score ' + c.score.toFixed(2) + '  ' + JSON.stringify(c.metrics));
    c.rows.forEach(function (r) { lines.push('    ' + r); });
  });
  return lines.join('\n') + '\n';
}

// ================================================================
// 実行
// ================================================================
module.exports = { CHAPTERS: CHAPTERS, DAILY_DAYS: DAILY_DAYS, collect: collect, evaluate: evaluate, climb: climb };
if (require.main === module) main(process.argv[2] || 'all', process.argv[3]);

function main(mode, arg) {
  var all = groups();
  if (mode === 'group') {
    var g = all.filter(function (x) { return x.label === arg; })[0];
    if (!g) throw new Error('グループがありません: ' + arg);
    buildGroup(g, false);
    return;
  }
  // all: キャッシュがあれば使い、なければ作る。章 → デイリーの順に重複を除いて書き出す
  var globalSeen = {}, stages = [], preview = '', pool = [], total = 0;
  CHAPTERS.forEach(function (c, i) {
    var cands = takeUnique(buildGroup(all[i], true), globalSeen, CANDIDATES_PER_CHAPTER);
    var arranged = arrangeChapter(cands, c), chosen = {};
    arranged.forEach(function (s) { chosen[s.rows.join('/')] = s.id; });
    stages = stages.concat(arranged);
    preview += asciiList(c.ch + '章の候補', cands.slice().sort(function (a, b) { return a.score - b.score; }), chosen);
  });
  writeChapters(stages);
  console.log('本編: ' + stages.length + ' 問を書き出しました');
  DAILY_DAYS.forEach(function (d, i) {
    var want = Math.min(PER_DAY, DAILY_POOL_SIZE - total);
    var list = takeUnique(buildGroup(all[CHAPTERS.length + i], true), globalSeen, want);
    if (list.length < want) console.log('  注意: ' + d.name + '曜の問題が足りません ' + list.length + ' / ' + want);
    total += list.length;
    pool.push(list.map(function (rec, k) { return { id: 'd' + i + '-' + (k + 1), best: rec.best, rows: rec.rows, path: rec.path }; }));
  });
  writeDaily(pool);
  console.log('デイリー: ' + total + ' 問を書き出しました');
  fs.writeFileSync(path.join(__dirname, 'candidates.txt'), preview);
}
