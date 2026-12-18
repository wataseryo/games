/*
 * gen-disguise.js — ④見破りの問題生成（design.md「④見破り」）
 *
 * ルール: 写真の人物は着がえている。背丈と、決め手で知らされた「変えないもの」が写真と同じ人を1人選ぶ。
 * 問題 = { photo, lineup, target, keys: ['shoes', …], decoys: [番号…], photoHideSec, timeSec }
 *   keys は決め手（くつ／もちもの／めがね／ぼうし から1つ。特別任務は2つ）。背丈はいつも変えないもの。
 * 採用条件（validate）:
 *   - 背丈＋決め手すべてが写真と一致するのは本人だけ
 *   - 背丈だけでしぼると2人以上残る／決め手それぞれを外すと2人以上残る
 *   - おとり（写真とそっくりで、変えないもの1つだけがちがう人）が指定の人数いる
 *   - 写真と同じ格好（服・帽子・めがね・持ち物）の人は、おとり以外にいない
 *   - 本人は服の色を必ず変え、変えてよい特徴を1つ以上変えている
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, People = NN.People;

  var OUTFIT = ['color', 'hat', 'glasses', 'item'];             // 「格好」
  var ALL_FEATURES = ['color', 'hat', 'glasses', 'item', 'height', 'shoes'];

  // ---- 特徴の値を変える ----
  function otherValue(rng, feature, v) {
    if (feature === 'hat' || feature === 'glasses') return !v;
    if (feature === 'color') return (v + 1 + rng.int(C.COLOR_NAMES.length - 1)) % C.COLOR_NAMES.length;
    if (feature === 'item') return (v + 1 + rng.int(C.ITEMS.length - 1)) % C.ITEMS.length;
    var list = feature === 'height' ? C.HEIGHTS : C.SHOES;
    var others = list.filter(function (x) { return x !== v; });
    return rng.pick(others);
  }

  function sameOn(a, b, features) {
    for (var k = 0; k < features.length; k++) if (a[features[k]] !== b[features[k]]) return false;
    return true;
  }
  function diffFeatures(a, b) { return ALL_FEATURES.filter(function (f) { return a[f] !== b[f]; }); }

  function availableKeys(traits) {
    return C.DISGUISE_KEYS.filter(function (k) {
      if (k === 'hat') return !!traits.hat;
      if (k === 'glasses') return !!traits.glasses;
      return true;
    });
  }
  function changeableFeatures(traits, keys) {
    return ['item', 'shoes', 'hat', 'glasses'].filter(function (f) {
      if (keys.indexOf(f) >= 0) return false;
      if (f === 'hat') return !!traits.hat;
      if (f === 'glasses') return !!traits.glasses;
      return true;
    });
  }

  // 決め手が2つのときは、決め手ちがいのおとりが決め手の数だけいるようにする
  function decoyKindsFor(cfg, keyCount) {
    var kinds = cfg.decoyKinds.slice();
    if (keyCount < 2) return kinds;
    var keyKinds = kinds.filter(function (k) { return k === 'key'; }).length;
    for (var i = 0; i < kinds.length && keyKinds < keyCount; i++) {
      if (kinds[i] === 'height') { kinds[i] = 'key'; keyKinds++; }
    }
    return kinds;
  }

  // ---- 1回ぶんの試行 ----
  function tryOnce(rng, cfg, n, keyCount, fixedPhoto) {
    var traits = cfg.traits;
    var photo = fixedPhoto ? People.copyPerson(fixedPhoto) : People.randomFullPerson(rng, traits);
    var keys = rng.shuffle(availableKeys(traits)).slice(0, keyCount);
    var fixed = ['height'].concat(keys);

    // 本人: 服の色は必ず変え、変えてよい特徴を1つ以上変える
    var target = People.copyPerson(photo);
    target.color = otherValue(rng, 'color', photo.color);
    var changeable = rng.shuffle(changeableFeatures(traits, keys));
    var changeCount = rng.range(1, changeable.length);
    for (var c = 0; c < changeCount; c++) target[changeable[c]] = otherValue(rng, changeable[c], photo[changeable[c]]);

    // おとり: 写真とそっくりで、変えないもの1つだけがちがう
    var decoys = [], keyTurn = 0;
    decoyKindsFor(cfg, keyCount).forEach(function (kind) {
      var d = makeDecoy(rng, photo, kind === 'key' ? keys[keyTurn++ % keys.length] : 'height');
      if (decoys.some(function (x) { return sameOn(x, d, ALL_FEATURES); })) d = makeDecoy(rng, photo, 'height');
      decoys.push(d);
    });
    if (decoys.length + 1 > n) return null;

    // 残りは乱数（本人と同じ条件の人・写真と同じ格好の人は入れない）
    var others = [];
    for (var r = 0; r < n - 1 - decoys.length; r++) {
      var p = null;
      for (var t = 0; t < 30 && !p; t++) {
        var cand = People.randomFullPerson(rng, traits);
        if (!sameOn(cand, photo, fixed) && !sameOn(cand, photo, OUTFIT)) p = cand;
      }
      if (!p) return null;
      others.push(p);
    }

    // 並べる
    var entries = [{ p: target, role: 't' }];
    decoys.forEach(function (d) { entries.push({ p: d, role: 'd' }); });
    others.forEach(function (o) { entries.push({ p: o, role: 'o' }); });
    rng.shuffle(entries);
    var puzzle = { photo: photo, keys: keys, lineup: [], target: -1, decoys: [] };
    entries.forEach(function (e, i) {
      puzzle.lineup.push(e.p);
      if (e.role === 't') puzzle.target = i;
      if (e.role === 'd') puzzle.decoys.push(i);
    });
    return validate(puzzle, cfg) ? null : puzzle;
  }

  function makeDecoy(rng, photo, feature) {
    var d = People.copyPerson(photo);
    d[feature] = otherValue(rng, feature, photo[feature]);
    return d;
  }

  // ---- 採用条件（テストからも使う）。問題があれば理由の文字列、なければ null ----
  function matching(puzzle, features) {
    var out = [];
    for (var i = 0; i < puzzle.lineup.length; i++) if (sameOn(puzzle.lineup[i], puzzle.photo, features)) out.push(i);
    return out;
  }

  function validate(puzzle, cfg) {
    var photo = puzzle.photo, L = puzzle.lineup, keys = puzzle.keys;
    var fixed = ['height'].concat(keys);
    var all = matching(puzzle, fixed);
    if (all.length !== 1 || all[0] !== puzzle.target) return '背丈＋決め手で本人だけにならない';
    if (matching(puzzle, ['height']).length < 2) return '背丈だけで決まってしまう';
    for (var k = 0; k < keys.length; k++) {
      var rest = fixed.filter(function (f) { return f !== keys[k]; });
      if (matching(puzzle, rest).length < 2) return '決め手を外しても決まる: ' + keys[k];
    }
    // 本人の着がえ
    var t = L[puzzle.target];
    if (t.color === photo.color) return '本人が服の色を変えていない';
    var changed = changeableFeatures(cfg.traits, keys).filter(function (f) { return t[f] !== photo[f]; });
    if (!changed.length) return '本人が服以外を何も変えていない';
    // おとり
    if (puzzle.decoys.length !== cfg.decoyKinds.length) return 'おとりの数がちがう';
    for (var d = 0; d < puzzle.decoys.length; d++) {
      var diff = diffFeatures(L[puzzle.decoys[d]], photo);
      if (diff.length !== 1 || fixed.indexOf(diff[0]) < 0) return 'おとりが写真とそっくりでない';
    }
    // 写真と同じ格好はおとりだけ
    for (var i = 0; i < L.length; i++) {
      if (puzzle.decoys.indexOf(i) >= 0) continue;
      if (sameOn(L[i], photo, OUTFIT)) return '写真と同じ格好の人がおとり以外にいる';
    }
    // 使わない特徴は全員同じ
    for (i = 0; i < L.length; i++) {
      if (!cfg.traits.hat && L[i].hat) return '帽子を使わない段で帽子';
      if (!cfg.traits.glasses && L[i].glasses) return 'めがねを使わない段でめがね';
    }
    return null;
  }

  // ---- 生成 ----
  // fixedPhoto: 写真の人物を決めておくとき（物語の修整屋など）
  function generate(rng, cfg, keyCount, fixedPhoto) {
    keyCount = keyCount || 1;
    var n = Math.min(cfg.disguisePeople, C.DISGUISE_MAX_PEOPLE);
    for (var t = 0; t < C.GEN_MAX_RETRY; t++) {
      var p = tryOnce(rng, cfg, n, keyCount, fixedPhoto);
      if (!p) continue;
      p.photoHideSec = cfg.photoHideSec;
      p.timeSec = cfg.disguiseSec + (keyCount >= 2 ? C.SPECIAL_DISGUISE_EXTRA_SEC : 0);
      p.tries = t + 1;
      return p;
    }
    throw new Error('④見破りの問題を作れなかった');
  }

  // 報告書用: その人が写真と食いちがう「変えないもの」の名前（なければ null）
  function mismatchName(puzzle, index) {
    var p = puzzle.lineup[index], photo = puzzle.photo;
    if (p.height !== photo.height) return '背丈';
    for (var k = 0; k < puzzle.keys.length; k++) {
      if (p[puzzle.keys[k]] !== photo[puzzle.keys[k]]) return C.DISGUISE_KEY_NAMES[puzzle.keys[k]];
    }
    return null;
  }

  NN.GenDisguise = {
    generate: generate, validate: validate, matching: matching, mismatchName: mismatchName,
    OUTFIT: OUTFIT, decoyKindsFor: decoyKindsFor
  };
})(typeof window !== 'undefined' ? window : globalThis);
