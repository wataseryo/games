/*
 * gen-interview.js — ⑤聞き込みの問題生成（design.md「⑤聞き込み」）
 *
 * ルール: 「ゆうべ6時、だれがどの店にいたか」について、常連さん（証人）が1つずつ話す。
 *         うそをついているにせ者は1人だけ。話の食いちがいから、にせ者を選ぶ。
 *
 * 店は M 軒（ローカル番号 0..M-1、名前は places[]）、証人は W 人。居場所 pos[w] は 0..M-1。
 * 項目（item）= 証言 W 個（番号＝証人の番号）＋ 記録写真（必ず本当）。
 *   at     { who, place }        「わたしは ほんや に いた」          pos[who] === place
 *   with   { who, other }        「わたしは うめさん と いっしょ だった」 pos[who] === pos[other]
 *   notAt  { speaker, who, place }「まつさん は ゆや には いなかった」  pos[who] !== place
 *   alone  { speaker, who }      「うめさん は ひとりで いた」      ほかに同じ店の人がいない（段4から）
 *   before { speaker, who, other }「うめさん は まつさん より 先に 来た」 pos[who] < pos[other]（段5から・時刻の話題だけ）
 *   photo  { place, count }      「ゆうべ6時の やおや：写っているのは 2人」 その店にいる人数 === count
 *
 * 話題（topic）: 店のほか、時刻・持ち物もある（C.INTERVIEW_TOPICS）。どれも「1人に答えが1つ」なので、上の「店」を読み替えるだけ。
 *
 * 採用条件（validate、居場所の組み合わせ最大 4^4=256 通りを総当たり）:
 *   - 「X がにせ者（X の証言はうそ、ほかと記録写真は本当）」が成り立つ組み合わせがある X は、にせ者 L だけ
 *   - 本当の居場所で、L の証言だけがうそ、ほかの証言と記録写真は本当
 *   - 食いちがい（2項目だけで両立しない組）には必ず L が入っている
 *   - L は食いちがいを2組以上持つか、記録写真との食いちがいを持つ
 *
 * にせ者のうそは自分の話とは限らない（ほかの人についてうそをつくこともある）。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C;

  // ---- 居場所の組み合わせ（W 人 × M 軒）を全部並べる ----
  var assignCache = {};
  function allAssignments(W, M) {
    var key = W + 'x' + M;
    if (assignCache[key]) return assignCache[key];
    var list = [], total = Math.pow(M, W);
    for (var code = 0; code < total; code++) {
      var a = [], c = code;
      for (var w = 0; w < W; w++) { a.push(c % M); c = Math.floor(c / M); }
      list.push(a);
    }
    assignCache[key] = list;
    return list;
  }

  function holds(item, pos) {
    if (item.type === 'at') return pos[item.who] === item.place;
    if (item.type === 'with') return pos[item.who] === pos[item.other];
    if (item.type === 'notAt') return pos[item.who] !== item.place;
    if (item.type === 'alone') return countAt(pos, pos[item.who]) === 1;
    if (item.type === 'before') return pos[item.who] < pos[item.other];
    var n = 0;
    for (var i = 0; i < pos.length; i++) if (pos[i] === item.place) n++;
    return n === item.count;
  }

  // 項目が、どの組み合わせで本当か（1/0 の列）。同じ項目は使い回す（速さのため）
  var truthCache = {};
  function truthOf(item, W, M) {
    var key = W + 'x' + M + item.type + item.who + '/' + item.other + '/' + item.place + '/' + item.count;
    if (truthCache[key]) return truthCache[key];
    var A = allAssignments(W, M), v = new Uint8Array(A.length);
    for (var i = 0; i < A.length; i++) v[i] = holds(item, A[i]) ? 1 : 0;
    truthCache[key] = v;
    return v;
  }
  function truthsOf(puzzle) {
    return items(puzzle).map(function (it) { return truthOf(it, puzzle.witnessCount, puzzle.places.length); });
  }
  // 2つの話は両立しないか
  function neverBoth(va, vb) {
    for (var i = 0; i < va.length; i++) if (va[i] && vb[i]) return false;
    return true;
  }

  function items(puzzle) { return puzzle.statements.concat(puzzle.photos); }

  // X をにせ者としたとき、矛盾なく成り立つ居場所があるか
  function canBeLiar(puzzle, X) {
    var v = truthsOf(puzzle);
    for (var a = 0; a < v[0].length; a++) {
      var ok = !v[X][a];
      for (var k = 0; k < v.length && ok; k++) if (k !== X && !v[k][a]) ok = false;
      if (ok) return true;
    }
    return false;
  }

  // 2項目だけで両立しない組（食いちがい）。[i, j]（項目の番号）
  function conflicts(puzzle) {
    var v = truthsOf(puzzle), out = [];
    for (var i = 0; i < v.length; i++) {
      for (var j = i + 1; j < v.length; j++) if (neverBoth(v[i], v[j])) out.push([i, j]);
    }
    return out;
  }

  // ---- 採用条件（テストからも使う）。問題があれば理由の文字列、なければ null ----
  function validate(puzzle, cfg) {
    var W = puzzle.witnessCount, L = puzzle.liar, list = items(puzzle);
    if (puzzle.statements.length !== W) return '証言の数がちがう';
    for (var X = 0; X < W; X++) {
      if (canBeLiar(puzzle, X) !== (X === L)) return X === L ? 'にせ者が成り立たない' : 'にせ者になれる人が2人以上: ' + X;
    }
    for (var k = 0; k < list.length; k++) {
      if (holds(list[k], puzzle.pos) !== (k !== L)) return '本当の居場所と証言が合わない: ' + k;
    }
    var cs = conflicts(puzzle), liarConf = 0, withPhoto = false;
    for (var c = 0; c < cs.length; c++) {
      if (cs[c][0] !== L && cs[c][1] !== L) return 'にせ者の入らない食いちがいがある';
      liarConf++;
      var other = cs[c][0] === L ? cs[c][1] : cs[c][0];
      if (other >= W) withPhoto = true;
    }
    if (liarConf < 2 && !withPhoto) return '食いちがいが1組だけで、どちらがにせ者か分からない';
    if (cfg) {
      if (cfg.interviewTopics.indexOf(puzzle.topic) < 0) return 'この段で使わない話題';
      for (var s = 0; s < W; s++) {
        if (cfg.statementKinds.indexOf(puzzle.statements[s].type) < 0) return 'この段で使わない証言の型';
      }
      if (puzzle.photos.length < cfg.photoCount[0] || puzzle.photos.length > cfg.photoCount[1]) return '記録写真の枚数が範囲外';
    }
    return null;
  }

  // ---- 文章 ----
  function topicOf(puzzle) { return C.INTERVIEW_TOPICS[puzzle.topic]; }
  function placeName(puzzle, p) { return topicOf(puzzle).values[puzzle.places[p]]; }
  function witnessName(w) { return C.INTERVIEW_WITNESS_NAMES[w]; }

  function fillText(tpl, o) { return tpl.replace(/\{(\w+)\}/g, function (_, k) { return o[k] === undefined ? '' : o[k]; }); }

  function textOf(puzzle, it) {
    var T = topicOf(puzzle);
    if (it.type === 'photo') {
      return fillText(T.photo, { v: placeName(puzzle, it.place) }) + fillText(it.count === 0 ? T.none : T.some, { n: it.count });
    }
    function name(w) { return w === it.speaker ? 'わたし' : witnessName(w); }
    function subject(w) { return w === it.speaker ? 'わたしは' : witnessName(w) + ' は'; }
    var o = { W: subject(it.who), who: name(it.who) };
    if (it.place !== undefined) o.v = placeName(puzzle, it.place);
    if (it.other !== undefined) o.other = name(it.other);
    if (it.type === 'before' && it.other === it.speaker) { o.W = subject(it.other); return fillText(T.after, o); }   // 自分が後のほうなら「〜よりあとに」
    return fillText(T[it.type], o);
  }

  // ---- 生成 ----
  function countAt(pos, p) { var n = 0; for (var i = 0; i < pos.length; i++) if (pos[i] === p) n++; return n; }

  // ---- 話（項目）を全部並べる。居場所 pos で本当かうそかに分けて使う ----
  function allStatements(W, M, kinds) {
    var out = [];
    function has(k) { return kinds.indexOf(k) >= 0; }
    for (var w = 0; w < W; w++) {
      for (var p = 0; p < M; p++) {
        out.push({ type: 'at', who: w, place: p });
        if (has('notAt')) out.push({ type: 'notAt', who: w, place: p });
      }
      if (has('alone')) out.push({ type: 'alone', who: w });
      for (var v = 0; v < W; v++) {
        if (v > w && has('with')) out.push({ type: 'with', who: w, other: v });
        if (v !== w && has('before')) out.push({ type: 'before', who: w, other: v });
      }
    }
    return out;
  }
  function mentions(it, w) { return it.who === w || it.other === w; }
  // 「わたしは ゆや には いなかった」は手がかりとして弱いので言わせない
  function canSay(w, it) { return !(it.type === 'notAt' && it.who === w); }
  function spokenBy(w, it) {
    var o = { type: it.type, who: it.who, speaker: w };
    if (it.place !== undefined) o.place = it.place;
    if (it.other !== undefined) o.other = it.other;
    if (o.type === 'with' && o.other === w) { o.other = o.who; o.who = w; }   // 自分が入る話は「わたしは…」から
    return o;
  }
  function sameItem(a, b) { return a.type === b.type && a.who === b.who && a.place === b.place && a.other === b.other; }

  // 型が偏らないよう、まず型を選んでから中身を選ぶ
  function pickByType(rng, list) {
    var types = [];
    list.forEach(function (o) { if (types.indexOf(o.type) < 0) types.push(o.type); });
    var ty = rng.pick(types);
    return rng.pick(list.filter(function (o) { return o.type === ty; }));
  }

  function clashes(a, b, W, M) { return neverBoth(truthOf(a, W, M), truthOf(b, W, M)); }

  // ---- 1回ぶんの試行 ----
  // にせ者のうそは、自分の話（INTERVIEW_SELF_LIE_RATE）か、ほかの人の話。
  // うそは「本物2人の話」か「記録写真」とぶつける。残りの本物は、うそとぶつからない本当の話で、ほかの本物の名を出す
  // （「自分の話をした人」「名指しが多い人」「空の写真の店を言った人」を選ぶだけでは当たらないようにするため）。
  // 本物の話と写真は全部本当なので、上の2つのどちらかがあれば、にせ者は必ず1人に決まる（validate でも確かめる）
  function tryOnce(rng, cfg) {
    var W = cfg.witnesses, M = cfg.interviewPlaces;
    var topic = cfg.interviewTopics.length > 1 ? rng.pick(cfg.interviewTopics) : cfg.interviewTopics[0];
    // 先・あとは時刻の話題だけ
    var kinds = cfg.statementKinds.filter(function (k) { return k !== 'before' || topic === 'time'; });
    var places = rng.shuffle([0, 1, 2, 3]).slice(0, M).sort();
    var pos = [], honest = [], w;
    for (w = 0; w < W; w++) pos.push(rng.int(M));
    var L = rng.int(W);
    for (w = 0; w < W; w++) if (w !== L) honest.push(w);
    rng.shuffle(honest);
    var photoN = rng.range(cfg.photoCount[0], cfg.photoCount[1]);

    // うそ
    var all = allStatements(W, M, kinds), truths = [], lies = [];
    var selfLie = rng.bool(C.INTERVIEW_SELF_LIE_RATE);
    all.forEach(function (it) {
      if (holds(it, pos)) truths.push(it);
      else if (mentions(it, L) === selfLie && canSay(L, it)) lies.push(it);
    });
    if (!lies.length) return null;
    var lie = pickByType(rng, lies);
    var proofs = [], plain = [];
    truths.forEach(function (it) { (clashes(it, lie, W, M) ? proofs : plain).push(it); });

    // うそとぶつかる記録写真
    var proofPhotos = [], otherPhotos = [];
    for (var p = 0; p < M; p++) {
      var ph = { type: 'photo', place: p, count: countAt(pos, p) };
      (clashes(ph, lie, W, M) ? proofPhotos : otherPhotos).push(ph);
    }
    var byPhoto = photoN > 0 && proofPhotos.length > 0 && (!proofs.length || rng.bool(C.INTERVIEW_PHOTO_PROOF_RATE));
    if (!byPhoto && !proofs.length) return null;

    var statements = [];
    statements[L] = spokenBy(L, lie);
    honest.forEach(function (hw, k) {
      var mine = proofs.filter(function (it) { return canSay(hw, it); });
      if (!byPhoto && k < 2) {
        // 1人目と2人目は、うそとぶつかる話（できれば別の話）
        var fresh = mine.filter(function (it) { return k === 0 || !sameItem(it, statements[honest[0]] || {}); });
        if (fresh.length || mine.length) { statements[hw] = spokenBy(hw, pickByType(rng, fresh.length ? fresh : mine)); return; }
      }
      // 残りは、うそとぶつからない本当の話。ほかの本物の名を出す話を優先
      var free = plain.filter(function (it) { return canSay(hw, it); });
      var naming = free.filter(function (it) {
        return honest.some(function (x) { return x !== hw && mentions(it, x); }) && !mentions(it, L);
      });
      var pool = naming.length && rng.bool(0.7) ? naming : (free.length ? free : mine);
      statements[hw] = spokenBy(hw, pickByType(rng, pool));
    });

    var photos = byPhoto ? [rng.pick(proofPhotos)] : [];
    rng.shuffle(otherPhotos);
    while (photos.length < photoN && otherPhotos.length) photos.push(otherPhotos.pop());

    var puzzle = { topic: topic, witnessCount: W, places: places, pos: pos, liar: L, statements: statements, photos: photos,
      form: (selfLie ? '自分' : '他人') + '/' + lie.type + '/' + (byPhoto ? '写真' : '証言') };
    if (validate(puzzle, cfg)) return null;
    items(puzzle).forEach(function (it) { it.text = textOf(puzzle, it); });
    puzzle.conflicts = conflicts(puzzle);
    return puzzle;
  }

  function generate(rng, cfg) {
    for (var t = 0; t < C.GEN_MAX_RETRY; t++) {
      var p = tryOnce(rng, cfg);
      if (!p) continue;
      p.timeSec = cfg.interviewSec;
      p.assist = !!cfg.interviewAssist;
      p.tries = t + 1;
      return p;
    }
    throw new Error('⑤聞き込みの問題を作れなかった');
  }

  // 報告書用: にせ者とぶつかっていた項目を1つ
  function liarConflictPartner(puzzle) {
    var L = puzzle.liar;
    for (var c = 0; c < puzzle.conflicts.length; c++) {
      var pr = puzzle.conflicts[c];
      if (pr[0] === L) return items(puzzle)[pr[1]];
      if (pr[1] === L) return items(puzzle)[pr[0]];
    }
    return null;
  }

  NN.GenInterview = {
    generate: generate, validate: validate, canBeLiar: canBeLiar, conflicts: conflicts, holds: holds,
    items: items, topicOf: topicOf, textOf: textOf, placeName: placeName, witnessName: witnessName,
    allAssignments: allAssignments, liarConflictPartner: liarConflictPartner
  };
})(typeof window !== 'undefined' ? window : globalThis);
