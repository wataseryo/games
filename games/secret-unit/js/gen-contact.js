/*
 * gen-contact.js — ③接触の問題生成（手がかりで連絡員がただ1人に決まる）
 *
 * 手がかり = { id, kind, text, word, test(index, lineup) }
 *   word があるものは②の暗号の答えにできる（C.VOCAB の語）。
 * 決め手の手がかり（keyClueIds）: 中段（②暗号か⑤聞き込み）から渡される1行。
 *   keyFrom = 'cipher'    … 語があり長さが合うもの（試作と同じ。乱数の使い方も同じ）
 *   keyFrom = 'interview' … 語彙に縛られない（位置の手がかりも可）
 * 採用条件:
 *   - 全部の手がかりで候補がちょうど1人（＝連絡員）
 *   - どの手がかりも、外すと候補が2人以上になる（飾りの手がかりを置かない）
 *   - 決め手それぞれを外すと候補が2人以上（上の条件に含まれる）
 *   - 手がかりの数が難易度の範囲内
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, People = NN.People;

  function clue(id, kind, text, word, test) {
    return { id: id, kind: kind, text: text, word: word || null, test: test };
  }

  // ---- 手がかりの候補を全部作る（その行列で意味のあるもの） ----
  function buildAllClues(lineup, cfg) {
    var kinds = cfg.clueKinds, traits = cfg.traits, n = lineup.length, out = [];
    addFeatureClues(out, traits);
    if (kinds.negation) addNegationClues(out, kinds);
    if (kinds.position) addPositionClues(out, n);
    if (kinds.relative) addRelativeClues(out, lineup);
    if (kinds.adjacent) addAdjacentClues(out, traits);
    return out;
  }

  function addFeatureClues(out, traits) {
    C.COLOR_NAMES.forEach(function (_, c) {
      out.push(clue('color' + c, 'feature', C.COLOR_ADJ[c] + '服を着ている', C.COLOR_WORDS[c],
        function (i, L) { return L[i].color === c; }));
    });
    C.ITEMS.forEach(function (name, it) {
      out.push(clue('item' + it, 'feature', name + 'を持っている', name,
        function (i, L) { return L[i].item === it; }));
    });
    if (traits.hat) {
      out.push(clue('hat1', 'feature', '帽子をかぶっている', 'ぼうし', function (i, L) { return L[i].hat; }));
      out.push(clue('hat0', 'feature', '帽子をかぶっていない', 'ぼうしなし', function (i, L) { return !L[i].hat; }));
    }
    if (traits.glasses) {
      out.push(clue('gl1', 'feature', 'めがねをかけている', 'めがね', function (i, L) { return L[i].glasses; }));
      out.push(clue('gl0', 'feature', 'めがねをかけていない', 'めがねなし', function (i, L) { return !L[i].glasses; }));
    }
  }

  function addNegationClues(out, kinds) {
    C.COLOR_NAMES.forEach(function (_, c) {
      out.push(clue('notcolor' + c, 'negation', C.COLOR_ADJ[c] + '服ではない', null,
        function (i, L) { return L[i].color !== c; }));
    });
    C.ITEMS.forEach(function (name, it) {
      out.push(clue('notitem' + it, 'negation', name + 'は持っていない', null,
        function (i, L) { return L[i].item !== it; }));
    });
    if (kinds.position) {
      out.push(clue('notedge', 'negation', 'はしにはいない', null,
        function (i, L) { return i !== 0 && i !== L.length - 1; }));
    }
  }

  // 1人に決めてしまう位置（「左から2番目」など）は飾りの手がかりを生むので、幅のある言い方にする
  function addPositionClues(out, n) {
    out.push(clue('edge', 'position', '列のはし（左はしか右はし）にいる', null,
      function (i, L) { return i === 0 || i === L.length - 1; }));
    for (var k = 2; k <= n - 2; k++) {
      out.push(leftWithin(k));
      out.push(rightWithin(k));
    }
  }
  function leftWithin(k) {
    return clue('left' + k, 'position', '左から' + k + '人目までにいる', null, function (i) { return i < k; });
  }
  function rightWithin(k) {
    return clue('right' + k, 'position', '右から' + k + '人目までにいる', null, function (i, L) { return i >= L.length - k; });
  }

  // 「あかい服の人より右にいる」は、その服の人が1人だけのときだけ使う（どの人のことか迷わない）
  function addRelativeClues(out, lineup) {
    C.COLOR_NAMES.forEach(function (_, c) {
      var idx = uniqueIndex(lineup, function (p) { return p.color === c; });
      if (idx < 0) return;
      pushRelative(out, 'c' + c, C.COLOR_ADJ[c] + '服の人', idx);
    });
    C.ITEMS.forEach(function (name, it) {
      var idx = uniqueIndex(lineup, function (p) { return p.item === it; });
      if (idx < 0) return;
      pushRelative(out, 'i' + it, name + 'を持った人', idx);
    });
  }
  function pushRelative(out, key, who, idx) {
    out.push(clue('rightof' + key, 'relative', who + 'より右にいる', null, function (i) { return i > idx; }));
    out.push(clue('leftof' + key, 'relative', who + 'より左にいる', null, function (i) { return i < idx; }));
  }
  function uniqueIndex(lineup, fn) {
    var found = -1;
    for (var i = 0; i < lineup.length; i++) {
      if (!fn(lineup[i])) continue;
      if (found >= 0) return -1;
      found = i;
    }
    return found;
  }

  function addAdjacentClues(out, traits) {
    function neighbor(fn) {
      return function (i, L) { return (i > 0 && fn(L[i - 1])) || (i < L.length - 1 && fn(L[i + 1])); };
    }
    C.COLOR_NAMES.forEach(function (_, c) {
      out.push(clue('nextcolor' + c, 'adjacent', 'となりに' + C.COLOR_ADJ[c] + '服の人がいる', null,
        neighbor(function (p) { return p.color === c; })));
    });
    C.ITEMS.forEach(function (name, it) {
      out.push(clue('nextitem' + it, 'adjacent', 'となりに' + name + 'を持った人がいる', null,
        neighbor(function (p) { return p.item === it; })));
    });
    if (traits.hat) out.push(clue('nexthat', 'adjacent', 'となりに帽子の人がいる', null, neighbor(function (p) { return p.hat; })));
    if (traits.glasses) out.push(clue('nextgl', 'adjacent', 'となりにめがねの人がいる', null, neighbor(function (p) { return p.glasses; })));
  }

  // ---- 候補の計算（総当たり） ----
  function candidates(lineup, clues) {
    var out = [];
    for (var i = 0; i < lineup.length; i++) {
      var ok = true;
      for (var k = 0; k < clues.length && ok; k++) ok = clues[k].test(i, lineup);
      if (ok) out.push(i);
    }
    return out;
  }

  // 採用条件を確かめる（テストからも使う）。問題があれば理由の文字列、なければ null
  function validate(puzzle, countRange) {
    var L = puzzle.lineup, clues = puzzle.clues;
    var all = candidates(L, clues);
    if (all.length !== 1 || all[0] !== puzzle.target) return '候補が1人に決まらない';
    for (var k = 0; k < clues.length; k++) {
      var rest = clues.slice(0, k).concat(clues.slice(k + 1));
      if (candidates(L, rest).length < 2) return '外しても決まる手がかりがある: ' + clues[k].text;
    }
    var keyIds = puzzle.keyClueIds || [];
    if (!keyIds.length) return '決め手の手がかりがない';
    for (var j = 0; j < keyIds.length; j++) {
      var keyClue = clues.filter(function (c) { return c.id === keyIds[j]; })[0];
      if (!keyClue) return '決め手の手がかりが手がかりの中にない';
      if (puzzle.keyFrom === 'cipher' && !keyClue.word) return '暗号の決め手に語がない';
      var others = clues.filter(function (c) { return c !== keyClue; });
      if (candidates(L, others).length < 2) return '決め手を外しても決まる';
    }
    if (countRange && (clues.length < countRange[0] || clues.length > countRange[1])) return '手がかりの数が範囲外';
    return null;
  }

  // ---- 1回ぶんの試行 ----
  // 速さのため、手がかりごとに「当てはまる人」をビットの集まり（mask）にして計算する（N≤9）。
  // 最後に validate() で関数版の総当たりをもう一度通す。
  function tryOnce(rng, cfg, n, countRange, keyFrom) {
    var lineup = People.randomLineup(rng, n, cfg.traits);
    var target = rng.int(n), targetBit = 1 << target, all = (1 << n) - 1;
    var truths = [];
    buildAllClues(lineup, cfg).forEach(function (c) {
      c.mask = maskOf(c, lineup);
      if (c.mask & targetBit) truths.push(c);
    });

    // 暗号の答えにする手がかり（語があり、長さが合い、候補を減らすもの）
    var cipherCands = truths.filter(function (c) {
      if (c.mask === all) return false;
      if (keyFrom === 'interview') return true;
      return c.word && c.word.length >= cfg.wordLen[0] && c.word.length <= cfg.wordLen[1];
    });
    if (!cipherCands.length) return null;
    var cipherClue = rng.pick(cipherCands);

    // 候補を減らす手がかりを乱数で足していき、1人になったら止める
    var chosen = [cipherClue], cands = cipherClue.mask;
    while (cands !== targetBit) {
      var reducing = truths.filter(function (c) { return chosen.indexOf(c) < 0 && (cands & c.mask) !== cands; });
      if (!reducing.length) return null;
      // 手がかりの数が下限に届きそうにないうちは、減らし方の弱いもの（残る人が多いもの）から選ぶ
      if (chosen.length < countRange[0] - 1) reducing = weakerHalf(reducing, cands);
      var pick = rng.pick(reducing);
      chosen.push(pick);
      cands &= pick.mask;
    }
    // 飾りになった手がかりを外す（暗号の手がかりは残す）
    rng.shuffle(chosen.slice(1)).forEach(function (c) {
      var rest = chosen.filter(function (x) { return x !== c; });
      if (andMasks(rest) === targetBit) chosen = rest;
    });
    if (chosen.length < countRange[0] || chosen.length > countRange[1]) return null;
    var puzzle = {
      lineup: lineup, target: target, clues: rng.shuffle(chosen), keyFrom: keyFrom,
      keyClueIds: [cipherClue.id], cipherClueId: keyFrom === 'cipher' ? cipherClue.id : null
    };
    return validate(puzzle, countRange) ? null : puzzle;
  }

  function maskOf(c, lineup) {
    var m = 0;
    for (var i = 0; i < lineup.length; i++) if (c.test(i, lineup)) m |= 1 << i;
    return m;
  }
  function andMasks(list) { var m = -1; for (var k = 0; k < list.length; k++) m &= list[k].mask; return m; }
  function popcount(m) { var k = 0; while (m) { m &= m - 1; k++; } return k; }

  function weakerHalf(list, cands) {
    var scored = list.map(function (c) { return { c: c, left: popcount(cands & c.mask) }; });
    scored.sort(function (a, b) { return b.left - a.left; });
    var cut = scored[Math.ceil(scored.length / 2) - 1].left;   // 上半分と同じ強さのものは含める
    return scored.filter(function (x) { return x.left >= cut; }).map(function (x) { return x.c; });
  }


  // ---- 生成（条件を満たすまで作り直す。だめなら手がかりの数の条件を1つゆるめる） ----
  // keyFrom: 'cipher'（既定）| 'interview'
  function generate(rng, cfg, keyFrom) {
    keyFrom = keyFrom || 'cipher';
    var n = Math.min(cfg.contactPeople, C.CONTACT_MAX_PEOPLE);
    var countRange = cfg.clueCount.slice();
    for (var relax = 0; relax < 4; relax++) {
      for (var t = 0; t < C.GEN_MAX_RETRY; t++) {
        var p = tryOnce(rng, cfg, n, countRange, keyFrom);
        if (p) { p.relaxed = relax; p.timeSec = cfg.contactSec; return p; }
      }
      // ゆるめる順: 下限を下げる → 上限を上げる
      if (relax % 2 === 0) countRange[0] = Math.max(2, countRange[0] - 1);
      else countRange[1] += 1;
    }
    throw new Error('③接触の問題を作れなかった');
  }

  // 人が手がかりのどれに合わないか（報告書の振り返り用）
  function firstFailedClue(puzzle, index) {
    for (var k = 0; k < puzzle.clues.length; k++) {
      if (!puzzle.clues[k].test(index, puzzle.lineup)) return puzzle.clues[k];
    }
    return null;
  }

  function keyClue(puzzle) {
    return puzzle.clues.filter(function (c) { return c.id === puzzle.keyClueIds[0]; })[0];
  }

  NN.GenContact = {
    keyClue: keyClue,
    generate: generate, validate: validate, candidates: candidates,
    buildAllClues: buildAllClues, firstFailedClue: firstFailedClue
  };
})(typeof window !== 'undefined' ? window : globalThis);
