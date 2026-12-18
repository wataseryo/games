/*
 * core.js — 盤面・滑り・最短手数探索（BFS）・指標・★評価（純粋関数。DOM を触らない）
 * Node のテストと生成ツールからもそのまま読み込む。
 *
 * 盤面の文字:
 *   '.' 床   '#' 段差（動かない壁）   'B' 湯ぶね（床の一種。止まらなければ通り過ぎる）
 *   'M' 足ふきマット（入ったコマはそこで止まる。出ていくのは自由）
 *   'D' アヒル（1〜2羽。区別しない）   'o' 桶（滑るコマ。区別しない）
 * 盤のふちは壁として扱う。
 *
 * 状態は「コマの位置の配列」pieces = [アヒル…, 桶…]（位置は y*w+x）。
 * アヒルどうし・桶どうしは区別しないので、探索のときはそれぞれ並べ替えて同じ状態にまとめる。
 * 1手 = { from: 動かしたコマの位置, dir: 0上 1右 2下 3左 }
 *   （コマの番号ではなく位置で持つので、並び順に左右されない）
 */
(function (root) {
  'use strict';
  var SB = root.SlideBath = root.SlideBath || {};

  var DX = [0, 1, 0, -1];
  var DY = [-1, 0, 1, 0];
  var DIR_NAMES = ['上', '右', '下', '左'];
  var MAX_CELLS = 64;          // 位置を6ビットに詰めるため、盤は64マス以内（8×8まで）
  var KEY_BASE = 64;
  var MAX_PIECES = 4;          // 動くコマの最大数（ヒントを画面内の探索で出すため）
  var LINK_BASE = 256;         // 探索の親リンク = 親キー * 256 + (from*4+dir)

  // ★評価
  var STAR2_MARGIN = 2;        // ★★になる最短からの超過手数
  var STAR2_MARGIN_SHORT = 1;  // 最短が短い問題での★★の超過手数
  var SHORT_PUZZLE_MAX = 4;    // 「短い問題」とみなす最短手数
  var HINT_STAR_CAP = 2;       // ヒントを使ったときの★の上限

  // ---------------------------------------------------------------
  // 盤面
  // ---------------------------------------------------------------
  function makeBoard(w, h, walls, mats, baths, duckCount) {
    var isBath = new Uint8Array(w * h);
    for (var b = 0; b < baths.length; b++) isBath[baths[b]] = 1;
    return { w: w, h: h, walls: walls, mats: mats, baths: baths.slice(), isBath: isBath, duckCount: duckCount };
  }

  function cloneBoard(board) {
    return makeBoard(board.w, board.h, new Uint8Array(board.walls), new Uint8Array(board.mats), board.baths, board.duckCount);
  }

  function parseStage(rows) {
    var h = rows.length, w = rows[0].length;
    if (w * h > MAX_CELLS) throw new Error('盤が大きすぎます: ' + w + 'x' + h);
    var walls = new Uint8Array(w * h), mats = new Uint8Array(w * h);
    var baths = [], ducks = [], tubs = [];
    for (var y = 0; y < h; y++) {
      if (rows[y].length !== w) throw new Error('行の長さがそろっていません: ' + y);
      for (var x = 0; x < w; x++) {
        var ch = rows[y][x], i = y * w + x;
        if (ch === '#') walls[i] = 1;
        else if (ch === 'M') mats[i] = 1;
        else if (ch === 'B') baths.push(i);
        else if (ch === 'D') ducks.push(i);
        else if (ch === 'o') tubs.push(i);
        else if (ch !== '.') throw new Error('知らない文字: ' + ch);
      }
    }
    if (!ducks.length || ducks.length !== baths.length) throw new Error('アヒルと湯ぶねの数が合いません');
    if (ducks.length + tubs.length > MAX_PIECES) throw new Error('動くコマが多すぎます');
    var board = makeBoard(w, h, walls, mats, baths, ducks.length);
    board.start = ducks.concat(tubs);
    return board;
  }

  function stageToRows(board, pieces) {
    var rows = [];
    for (var y = 0; y < board.h; y++) {
      var s = '';
      for (var x = 0; x < board.w; x++) {
        var i = y * board.w + x, k = pieces.indexOf(i);
        if (k >= 0) s += k < board.duckCount ? 'D' : 'o';
        else if (board.walls[i]) s += '#';
        else if (board.mats[i]) s += 'M';
        else if (board.isBath[i]) s += 'B';
        else s += '.';
      }
      rows.push(s);
    }
    return rows;
  }

  function isOccupied(pieces, i) {
    for (var k = 0; k < pieces.length; k++) if (pieces[k] === i) return true;
    return false;
  }

  // コマ k を dir へ滑らせたときに止まる位置（動けなければ今の位置）。
  // 段差・ふち・ほかのコマの手前で止まる。マットに入ったらその上で止まる。
  function slideEnd(board, pieces, k, dir) {
    var w = board.w, pos = pieces[k], x = pos % w, y = (pos / w) | 0, dx = DX[dir], dy = DY[dir];
    for (;;) {
      var nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= board.h) break;
      var i = ny * w + nx;
      if (board.walls[i] || isOccupied(pieces, i)) break;
      x = nx; y = ny;
      if (board.mats[i]) break;
    }
    return y * w + x;
  }

  // すべてのアヒルが湯ぶねにいればクリア（湯ぶねの数 = アヒルの数）
  function isCleared(board, pieces) {
    for (var k = 0; k < board.duckCount; k++) if (!board.isBath[pieces[k]]) return false;
    return true;
  }

  // ---------------------------------------------------------------
  // 状態キー: 並べ替えたアヒル + 並べ替えた桶 を 6ビットずつ詰めた整数（最大4コマ = 24ビット）
  // ---------------------------------------------------------------
  var sortScratch = [0, 0, 0, 0, 0, 0, 0, 0];
  function stateKey(pieces, duckCount) {
    var dc = duckCount || 1, n = pieces.length, key = 0, mul = 1;
    mul = packSorted(pieces, 0, dc, mul); key = packAcc;
    packSorted(pieces, dc, n, mul); key += packAcc;
    return key;
  }
  var packAcc = 0;
  // pieces[from..to) を並べ替えて mul から順に詰める。詰めた値は packAcc、次の mul を返す
  function packSorted(pieces, from, to, mul) {
    var m = to - from;
    for (var i = 0; i < m; i++) {
      var v = pieces[from + i], j = i;
      while (j > 0 && sortScratch[j - 1] > v) { sortScratch[j] = sortScratch[j - 1]; j--; }
      sortScratch[j] = v;
    }
    packAcc = 0;
    for (var s = 0; s < m; s++) { packAcc += sortScratch[s] * mul; mul *= KEY_BASE; }
    return mul;
  }

  function decodeKey(key, count, out) {
    for (var k = 0; k < count; k++) { out[k] = key % KEY_BASE; key = Math.floor(key / KEY_BASE); }
    return out;
  }

  function buildPath(link, key) {
    var path = [];
    for (var v = link.get(key); v !== -1; v = link.get(key)) {
      var mv = v % LINK_BASE;
      path.push({ from: (mv / 4) | 0, dir: mv % 4 });
      key = Math.floor(v / LINK_BASE);
    }
    return path.reverse();
  }

  // ---------------------------------------------------------------
  // 探索（BFS）
  // ---------------------------------------------------------------
  /*
   * 最短手数を求める。見つからなければ null。
   * opts.ducksOnly: 桶を動かさない（桶なしで解けるかの確認用）
   * opts.maxDepth: この手数を超えたら打ち切る
   * opts.countPaths: 最短手順の本数 optPaths も数える（最短の層を最後まで調べる）
   * 戻り値 { moves, path: [{from, dir}], states, optPaths }
   */
  function solve(board, start, opts) {
    opts = opts || {};
    var dc = board.duckCount, count = start.length;
    var movable = opts.ducksOnly ? dc : count;
    var maxDepth = opts.maxDepth || 99, countPaths = !!opts.countPaths;
    if (isCleared(board, start)) return { moves: 0, path: [], states: 1, optPaths: 1 };
    var startKey = stateKey(start, dc);
    var link = new Map(); link.set(startKey, -1);
    var counts = null, depthOf = null;
    if (countPaths) { counts = new Map(); depthOf = new Map(); counts.set(startKey, 1); depthOf.set(startKey, 0); }
    var frontier = [startKey], depth = 0, cur = new Array(count), goals = [];
    while (frontier.length && depth < maxDepth) {
      depth++;
      var next = [];
      for (var f = 0; f < frontier.length; f++) {
        var key = frontier[f], c = countPaths ? counts.get(key) : 0;
        decodeKey(key, count, cur);
        for (var k = 0; k < movable; k++) {
          var from = cur[k];
          for (var d = 0; d < 4; d++) {
            var to = slideEnd(board, cur, k, d);
            if (to === from) continue;
            cur[k] = to;
            var nk = stateKey(cur, dc), clear = k < dc && isCleared(board, cur);
            cur[k] = from;
            if (link.has(nk)) {
              if (countPaths && depthOf.get(nk) === depth) counts.set(nk, counts.get(nk) + c);
              continue;
            }
            link.set(nk, key * LINK_BASE + from * 4 + d);
            if (countPaths) { counts.set(nk, c); depthOf.set(nk, depth); }
            if (clear) {
              if (!countPaths) return { moves: depth, path: buildPath(link, nk), states: link.size, optPaths: 0 };
              goals.push(nk);
              continue;
            }
            next.push(nk);
          }
        }
      }
      if (goals.length) {
        var total = 0;
        for (var gi = 0; gi < goals.length; gi++) total += counts.get(goals[gi]);
        return { moves: depth, path: buildPath(link, goals[0]), states: link.size, optPaths: total };
      }
      frontier = next;
    }
    return null;
  }

  // 手順を最初から当てはめる。途中で当てはまらなければ null（テスト・ヒント用）
  function applyPath(board, start, path) {
    var pieces = start.slice();
    for (var s = 0; s < path.length; s++) {
      var k = pieces.indexOf(path[s].from);
      if (k < 0) return null;
      var to = slideEnd(board, pieces, k, path[s].dir);
      if (to === pieces[k]) return null;
      pieces[k] = to;
    }
    return pieces;
  }

  // 手順の圧縮表現（データファイル用）: 数値 from*4+dir の配列 ⇔ [{from, dir}]
  function packPath(path) { return path.map(function (m) { return m.from * 4 + m.dir; }); }
  function unpackPath(arr) { return arr.map(function (v) { return { from: (v / 4) | 0, dir: v % 4 }; }); }

  /*
   * 少しずつ進める BFS（ヒントと行き詰まり判定用）。
   * file:// では Web Worker が使えないブラウザがあるので、メインスレッドで毎フレーム step(ms) を呼ぶ。
   * step は終わったら true。result() は { moves, path } か、解けなければ null。
   * dead（任意）: 解けないと分かっている状態キーの Set。そこから先は調べない
   *   （解けない状態から行ける状態もすべて解けないので、枝刈りしても答えは変わらない）。
   * 解けないと分かったら addVisitedTo(dead) で、調べた状態をすべて dead に足せる。
   */
  function createSolver(board, pieces, dead) {
    var dc = board.duckCount, count = pieces.length;
    var link = new Map(), startKey = stateKey(pieces, dc);
    var frontier = [startKey], next = [], fi = 0, cur = new Array(count);
    var done = false, result = null;
    link.set(startKey, -1);
    if (isCleared(board, pieces)) { done = true; result = { moves: 0, path: [] }; }
    else if (dead && dead.has(startKey)) { done = true; result = null; }

    function expand(key) {
      decodeKey(key, count, cur);
      for (var k = 0; k < count; k++) {
        var from = cur[k];
        for (var d = 0; d < 4; d++) {
          var to = slideEnd(board, cur, k, d);
          if (to === from) continue;
          cur[k] = to;
          var nk = stateKey(cur, dc), clear = k < dc && isCleared(board, cur);
          cur[k] = from;
          if (link.has(nk)) continue;
          link.set(nk, key * LINK_BASE + from * 4 + d);
          if (clear) { var p = buildPath(link, nk); result = { moves: p.length, path: p }; return true; }
          if (!dead || !dead.has(nk)) next.push(nk);
        }
      }
      return false;
    }

    function step(budgetMs) {
      var t0 = nowMs(), n = 0;
      while (!done) {
        if (fi >= frontier.length) {
          if (!next.length) { done = true; result = null; break; }
          frontier = next; next = []; fi = 0;
          continue;
        }
        if (expand(frontier[fi++])) { done = true; break; }
        if ((++n & 31) === 0 && nowMs() - t0 >= budgetMs) break;
      }
      return done;
    }

    return {
      step: step,
      isDone: function () { return done; },
      result: function () { return result; },
      states: function () { return link.size; },
      addVisitedTo: function (set) { link.forEach(function (v, key) { set.add(key); }); }
    };
  }

  function nowMs() {
    return (root.performance && root.performance.now) ? root.performance.now() : Date.now();
  }

  // ---------------------------------------------------------------
  // 指標（生成ツールとテストで使う。ゲーム中には呼ばない）
  // ---------------------------------------------------------------
  // 1つの状態から指せる手を列挙して fn(k, from, to, dir) を呼ぶ
  function forEachMove(board, cur, movable, fn) {
    for (var k = 0; k < movable; k++) {
      var from = cur[k];
      for (var d = 0; d < 4; d++) {
        var to = slideEnd(board, cur, k, d);
        if (to !== from) fn(k, from, to, d);
      }
    }
  }

  // アヒルから湯ぶねまでの近さ（各アヒルから一番近い湯ぶねへのマンハッタン距離の合計）
  function duckDistance(board, pieces) {
    var w = board.w, sum = 0;
    for (var k = 0; k < board.duckCount; k++) {
      var px = pieces[k] % w, py = (pieces[k] / w) | 0, best = 1e9;
      for (var b = 0; b < board.baths.length; b++) {
        var bx = board.baths[b] % w, by = (board.baths[b] / w) | 0;
        best = Math.min(best, Math.abs(px - bx) + Math.abs(py - by));
      }
      sum += best;
    }
    return sum;
  }

  // from から to へ滑る途中（to を除く）で湯ぶねの上を通るか
  function passesBath(board, from, to, dir) {
    var w = board.w;
    for (var i = from + DX[dir] + DY[dir] * w; i !== to; i += DX[dir] + DY[dir] * w) {
      if (board.isBath[i]) return true;
    }
    return false;
  }

  /*
   * 1問の指標をまとめて求める（design.md「測る指標」）。解けなければ null。
   * 戻り値: { best, optPaths, optFirstMoves, firstMoves, reach, pass, greedyTrap,
   *           allPiecesUsed, matsUsed, tubsNeeded, matsNeeded, oneMove, path }
   */
  function analyze(board, start, maxDepth) {
    var dc = board.duckCount, count = start.length;
    if (isCleared(board, start)) return null;
    var startKey = stateKey(start, dc);
    var link = new Map(), depthOf = new Map(), counts = new Map();
    link.set(startKey, -1); depthOf.set(startKey, 0); counts.set(startKey, 1);
    var layers = [[startKey]], goals = [], cur = new Array(count), depth = 0;
    maxDepth = maxDepth || 99;
    while (!goals.length && layers[depth].length && depth < maxDepth) {
      var frontier = layers[depth], next = [];
      depth++;
      for (var f = 0; f < frontier.length; f++) {
        var key = frontier[f], c = counts.get(key);
        decodeKey(key, count, cur);
        forEachMove(board, cur, count, function (k, from, to, d) {
          cur[k] = to;
          var nk = stateKey(cur, dc), clear = k < dc && isCleared(board, cur);
          cur[k] = from;
          if (link.has(nk)) {
            if (depthOf.get(nk) === depth) counts.set(nk, counts.get(nk) + c);
            return;
          }
          link.set(nk, key * LINK_BASE + from * 4 + d); depthOf.set(nk, depth); counts.set(nk, c);
          if (clear) goals.push(nk); else next.push(nk);
        });
      }
      layers.push(next);
    }
    if (!goals.length) return null;
    var best = depth, optPaths = 0;
    for (var g = 0; g < goals.length; g++) optPaths += counts.get(goals[g]);

    // 最短手順の上にある状態に印をつける（ゴールから層を逆にたどる）
    var onOpt = new Set(goals);
    for (var dd = best - 1; dd >= 0; dd--) {
      var layer = layers[dd];
      for (var li = 0; li < layer.length; li++) {
        var lk = layer[li], hit = false;
        decodeKey(lk, count, cur);
        forEachMove(board, cur, count, function (k, from, to) {
          if (hit) return;
          cur[k] = to;
          var nk = stateKey(cur, dc);
          cur[k] = from;
          if (depthOf.get(nk) === dd + 1 && onOpt.has(nk)) hit = true;
        });
        if (hit) onOpt.add(lk);
      }
    }

    // 開始時の手: 総数・正しい1手目・通り過ぎ・欲張りの罠・1手で入浴
    var firstMoves = 0, optFirstMoves = 0, pass = false, oneMove = false;
    var greedyCount = 0, greedyOnOpt = 0, dist0 = duckDistance(board, start), s0 = start.slice();
    forEachMove(board, s0, count, function (k, from, to, d) {
      firstMoves++;
      s0[k] = to;
      var nk = stateKey(s0, dc), onPath = onOpt.has(nk) && depthOf.get(nk) === 1;
      var closer = k < dc && duckDistance(board, s0) < dist0;
      s0[k] = from;
      if (onPath) optFirstMoves++;
      if (k < dc) {
        if (passesBath(board, from, to, d)) pass = true;
        if (board.isBath[to]) oneMove = true;
        if (closer) { greedyCount++; if (onPath) greedyOnOpt++; }
      }
    });

    var path = buildPath(link, goals[0]);
    var usage = pathUsage(board, start, path);
    var tubsNeeded = true, matsNeeded = true;
    if (count > dc) tubsNeeded = !solve(board, start, { ducksOnly: true, maxDepth: best });
    if (hasAny(board.mats)) {
      var noMat = cloneBoard(board); noMat.mats = new Uint8Array(board.w * board.h);
      matsNeeded = !solve(noMat, start, { maxDepth: best });
    }
    return {
      best: best, optPaths: optPaths, optFirstMoves: optFirstMoves, firstMoves: firstMoves,
      reach: depthOf.size, pass: pass, greedyTrap: greedyCount > 0 && greedyOnOpt === 0,
      allPiecesUsed: usage.allPiecesUsed, matsUsed: usage.matsUsed,
      tubsNeeded: tubsNeeded, matsNeeded: matsNeeded, oneMove: oneMove, path: path
    };
  }

  function hasAny(arr) { for (var i = 0; i < arr.length; i++) if (arr[i]) return true; return false; }

  // 手順をなぞって、全コマが一度は動くか・全マットに一度はコマが止まるかを調べる
  function pathUsage(board, start, path) {
    var pieces = start.slice(), moved = [], matHit = {};
    for (var s = 0; s < path.length; s++) {
      var k = pieces.indexOf(path[s].from);
      moved[k] = true;
      pieces[k] = slideEnd(board, pieces, k, path[s].dir);
      if (board.mats[pieces[k]]) matHit[pieces[k]] = true;
    }
    var allPiecesUsed = true, matsUsed = true;
    for (var t = 0; t < start.length; t++) if (!moved[t]) allPiecesUsed = false;
    for (var i = 0; i < board.mats.length; i++) if (board.mats[i] && !matHit[i]) matsUsed = false;
    return { allPiecesUsed: allPiecesUsed, matsUsed: matsUsed };
  }

  // 桶を動かさなくても同じ手数で解けるなら桶の意味がない。さらに全部の桶が最短手順で動くこと
  function tubsAreNeeded(board, start, res) {
    if (solve(board, start, { ducksOnly: true, maxDepth: res.moves })) return false;
    return pathUsage(board, start, res.path).allPiecesUsed;
  }

  /*
   * 余計な段差を削る: 消しても best と optPaths が変わらない段差を、なくなるまで取り除く。
   * 新しい盤を返す（元の盤は変えない）。
   */
  function minimizeWalls(board, start) {
    var base = solve(board, start, { countPaths: true });
    if (!base) return board;
    var b = cloneBoard(board), changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < b.walls.length; i++) {
        if (!b.walls[i]) continue;
        b.walls[i] = 0;
        if (sameDifficulty(b, start, base)) { changed = true; } else { b.walls[i] = 1; }
      }
    }
    return b;
  }

  function sameDifficulty(board, start, base) {
    var r = solve(board, start, { countPaths: true, maxDepth: base.moves });
    return !!r && r.moves === base.moves && r.optPaths === base.optPaths;
  }

  // どの段差を1つ消しても best か optPaths が変わるか
  function wallsMinimal(board, start) {
    var base = solve(board, start, { countPaths: true });
    if (!base) return false;
    var b = cloneBoard(board);
    for (var i = 0; i < b.walls.length; i++) {
      if (!b.walls[i]) continue;
      b.walls[i] = 0;
      var same = sameDifficulty(b, start, base);
      b.walls[i] = 1;
      if (same) return false;
    }
    return true;
  }

  // 回転・反転（8通り）で同じ形の問題を同じ文字列にする（重複除去用）
  function canonicalKey(rows) {
    var h = rows.length, w = rows[0].length, bestKey = null;
    for (var t = 0; t < 8; t++) {
      var swap = t & 4, tw = swap ? h : w, th = swap ? w : h, out = [];
      for (var y = 0; y < th; y++) {
        var s = '';
        for (var x = 0; x < tw; x++) {
          var sx = swap ? y : x, sy = swap ? x : y;
          if (t & 1) sx = w - 1 - sx;
          if (t & 2) sy = h - 1 - sy;
          s += rows[sy][sx];
        }
        out.push(s);
      }
      var k = tw + 'x' + th + ':' + out.join('/');
      if (bestKey === null || k < bestKey) bestKey = k;
    }
    return bestKey;
  }

  // ---------------------------------------------------------------
  // ★評価（3 / 2 / 1）
  // ---------------------------------------------------------------
  function starsFor(moves, best, hintUsed) {
    var margin = best <= SHORT_PUZZLE_MAX ? STAR2_MARGIN_SHORT : STAR2_MARGIN;
    var s = moves <= best ? 3 : moves <= best + margin ? 2 : 1;
    if (hintUsed && s > HINT_STAR_CAP) s = HINT_STAR_CAP;
    return s;
  }

  // ---------------------------------------------------------------
  // 乱数（dice-delivery/js/rng.js から写したもの: FNV-1a と mulberry32）
  // ---------------------------------------------------------------
  function hash32(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function createRng(seedString) {
    var a = hash32(seedString);
    function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return { next: next, randInt: function (n) { return Math.floor(next() * n); } };
  }

  // ---------------------------------------------------------------
  // 候補の盤をランダムに作る（生成ツール用）
  // r = { w, h, ducks, tubs, mats, walls }  ※ tubs / mats / walls は回数（呼ぶ側で乱数から決める）
  // 湯ぶね・マットの上にはコマを置かない。マットと湯ぶねは同じマスにしない。
  // ---------------------------------------------------------------
  function randomCandidate(rng, r) {
    var n = r.w * r.h, walls = new Uint8Array(n), mats = new Uint8Array(n);
    for (var c = 0; c < r.walls; c++) walls[rng.randInt(n)] = 1;
    var free = [];
    for (var i = 0; i < n; i++) if (!walls[i]) free.push(i);
    var need = r.ducks * 2 + r.tubs + r.mats;
    if (free.length < need + 4) return null;
    shuffle(free, rng);
    var p = 0, baths = free.slice(p, p += r.ducks);
    for (var m = 0; m < r.mats; m++) mats[free[p++]] = 1;
    var start = free.slice(p, p + r.ducks + r.tubs);
    return { board: makeBoard(r.w, r.h, walls, mats, baths, r.ducks), start: start };
  }

  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = rng.randInt(i + 1), t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
  }

  SB.Core = {
    DX: DX, DY: DY, DIR_NAMES: DIR_NAMES, MAX_PIECES: MAX_PIECES,
    makeBoard: makeBoard, cloneBoard: cloneBoard, parseStage: parseStage, stageToRows: stageToRows,
    slideEnd: slideEnd, isCleared: isCleared, passesBath: passesBath,
    stateKey: stateKey, solve: solve, applyPath: applyPath, packPath: packPath, unpackPath: unpackPath,
    createSolver: createSolver,
    analyze: analyze, pathUsage: pathUsage, duckDistance: duckDistance, tubsAreNeeded: tubsAreNeeded,
    minimizeWalls: minimizeWalls, wallsMinimal: wallsMinimal, canonicalKey: canonicalKey,
    starsFor: starsFor, createRng: createRng, hash32: hash32, randomCandidate: randomCandidate, shuffle: shuffle
  };
})(typeof window !== 'undefined' ? window : globalThis);
