/* well.js — 井戸の石と蛍を、シードから最初に全部決める */
(function (root) {
  'use strict';
  var KI = root.KI, C = KI.C, STONE = KI.STONE;

  function bandAt(y) {
    for (var i = 0; i < C.BANDS.length; i++) if (y < C.BANDS[i].until) return C.BANDS[i];
    return C.BANDS[C.BANDS.length - 1];
  }

  function buildWall(rand, count) {
    var wall = [], i, run = 0, span = C.SAFE_SPAN / C.STONE;
    for (i = 0; i < count; i++) {
      var b = bandAt(i * C.STONE), r = rand();
      wall.push(r < b.moss ? STONE.MOSS : r < b.moss + b.loose ? STONE.LOOSE : STONE.DRY);
    }
    // 保証1：400px ごとに、乾いた石が2つ続く場所を作る
    for (i = 0; i < count; i += span) {
      var at = i + Math.floor(rand() * (span - 1)), ok = false;
      for (var j = i; j < i + span - 1; j++) if (!wall[j] && !wall[j + 1]) ok = true;
      if (!ok) { wall[at] = STONE.DRY; wall[at + 1] = STONE.DRY; }
    }
    // 保証2：ひっつきにくい石は3つまでしか続かない
    for (i = 0; i < count; i++) {
      run = wall[i] === STONE.DRY ? 0 : run + 1;
      if (run > C.MAX_BAD_RUN) { wall[i] = STONE.DRY; run = 0; }
    }
    return wall;
  }

  function placeFlies(rand, wall) {
    var flies = [], i, per = C.FLY_BAND / C.STONE;
    for (i = 0; i < wall.length; i++) flies.push(0);
    for (var b = 0; b < wall.length; b += per) {
      var lo = b === 0 ? 4 : b, pick = [];    // 一番下（出発点のあたり）には置かない
      for (i = lo; i < b + per; i++) if (wall[i] === STONE.DRY) pick.push(i);
      for (var n = 0; n < C.FLIES_PER_BAND && pick.length; n++) {
        flies[pick.splice(Math.floor(rand() * pick.length), 1)[0]] = 1;
      }
    }
    return flies;
  }

  function build(seed) {
    var rand = KI.mulberry32(seed), n = C.WELL_HEIGHT / C.STONE;
    var stones = [buildWall(rand, n), buildWall(rand, n)];
    return { stones: stones, flies: [placeFlies(rand, stones[0]), placeFlies(rand, stones[1])] };
  }

  KI.Well = { build: build, bandAt: bandAt };
})(typeof window !== 'undefined' ? window : globalThis);
