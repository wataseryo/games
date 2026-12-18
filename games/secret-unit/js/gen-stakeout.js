/*
 * gen-stakeout.js — ①張り込みの問題生成（見た人の列についての質問）
 *
 * 質問 = { type, text, choices: [{ label, value, swatch }], answerIndex, spec }
 *   spec は「行列から答えを計算し直す」ための材料。truthOf() で各選択肢が正しいかを総当たりで確かめる。
 * 型: count(数える) / position(位置) / combo(組み合わせ) / exists(有無: 段2まで)
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, People = NN.People;
  var EXISTS_MAX_STAGE = 2;

  // ---- 特徴の読み書き ----
  function attrOf(p, attr) { return p[attr]; }
  function valueLabel(attr, v) {
    if (attr === 'color') return C.COLOR_NAMES[v];
    if (attr === 'item') return C.ITEMS[v];
    return String(v);
  }
  function choiceFor(attr, v) {
    return { label: valueLabel(attr, v), value: v, swatch: attr === 'color' ? C.COLOR_CSS[v] : null };
  }
  function whoText(attr, v) {
    if (attr === 'color') return C.COLOR_ADJ[v] + '服の人';
    if (attr === 'item') return C.ITEMS[v] + 'を持っていた人';
    if (attr === 'hat') return '帽子をかぶった人';
    return 'めがねの人';
  }
  function valueCount(attr) { return attr === 'color' ? C.COLOR_NAMES.length : C.ITEMS.length; }

  // ---- 正解の計算（総当たり） ----
  function truthOf(q, lineup, value) {
    var s = q.spec;
    if (q.type === 'count') {
      return People.countWhere(lineup, function (p) { return attrOf(p, s.attr) === s.value; }) === value;
    }
    if (q.type === 'position') {
      var idx = s.from === 'left' ? s.k - 1 : lineup.length - s.k;
      return attrOf(lineup[idx], s.attr) === value;
    }
    if (q.type === 'combo') {
      return lineup.some(function (p) { return attrOf(p, s.knownAttr) === s.knownValue && attrOf(p, s.askAttr) === value; });
    }
    // exists
    var found = lineup.some(function (p) { return attrOf(p, s.a.attr) === s.a.value && attrOf(p, s.b.attr) === s.b.value; });
    return found === value;
  }

  function validateQuestion(q, lineup) {
    var correct = [];
    for (var i = 0; i < q.choices.length; i++) {
      for (var j = 0; j < i; j++) if (q.choices[j].value === q.choices[i].value) return '選択肢が重複';
      if (truthOf(q, lineup, q.choices[i].value)) correct.push(i);
    }
    if (correct.length !== 1) return '正解が ' + correct.length + ' 個';
    if (correct[0] !== q.answerIndex) return '正解の位置が違う';
    return null;
  }

  // ---- 各型の作り方（作れないときは null） ----
  function makeCount(rng, lineup, cfg) {
    var attrs = ['color', 'item'];
    if (cfg.traits.hat) attrs.push('hat');
    if (cfg.traits.glasses) attrs.push('glasses');
    var attr = rng.pick(attrs);
    var value = (attr === 'hat' || attr === 'glasses') ? true : rng.int(valueCount(attr));
    var answer = People.countWhere(lineup, function (p) { return p[attr] === value; });
    var start = Math.max(0, answer - rng.int(4));
    var choices = [];
    for (var k = start; k < start + 4; k++) choices.push({ label: k + '人', value: k, swatch: null });
    return finish('count', whoText(attr, value) + 'は何人いた？', choices, answer, { attr: attr, value: value });
  }

  function makePosition(rng, lineup) {
    var n = lineup.length, k = rng.range(1, n), from = rng.bool() ? 'left' : 'right';
    var attr = rng.bool() ? 'item' : 'color';
    var person = lineup[from === 'left' ? k - 1 : n - k];
    var side = from === 'left' ? '左' : '右';
    var where = k === 1 ? side + 'はしの人' : side + 'から' + k + '番目の人';
    var text = attr === 'item' ? where + 'が持っていたのは？' : where + 'の服の色は？';
    return finish('position', text, valueChoices(rng, attr, person[attr]), person[attr], { from: from, k: k, attr: attr });
  }

  // 1人しかいない特徴から、その人の別の特徴を聞く
  function makeCombo(rng, lineup) {
    var options = [];
    ['color', 'item'].forEach(function (knownAttr) {
      for (var v = 0; v < valueCount(knownAttr); v++) {
        var holders = lineup.filter(function (p) { return p[knownAttr] === v; });
        if (holders.length === 1) options.push({ knownAttr: knownAttr, knownValue: v, person: holders[0] });
      }
    });
    if (!options.length) return null;
    var o = rng.pick(options);
    var askAttr = o.knownAttr === 'color' ? 'item' : 'color';
    var text = o.knownAttr === 'item'
      ? C.ITEMS[o.knownValue] + 'を持っていた人の服の色は？'
      : C.COLOR_ADJ[o.knownValue] + '服の人が持っていたのは？';
    return finish('combo', text, valueChoices(rng, askAttr, o.person[askAttr]), o.person[askAttr],
      { knownAttr: o.knownAttr, knownValue: o.knownValue, askAttr: askAttr });
  }

  function makeExists(rng, lineup, cfg) {
    if (cfg.stage > EXISTS_MAX_STAGE) return null;
    // 半分は実在する人から組み合わせを作る（「いた」と「いなかった」が偏らないように）
    var base = rng.bool() ? rng.pick(lineup) : People.randomPerson(rng, cfg.traits);
    var pairs = [['item', 'color']];
    if (cfg.traits.hat) pairs.push(['hat', 'color'], ['hat', 'item']);
    var pair = rng.pick(pairs);
    var a = { attr: pair[0], value: base[pair[0]] }, b = { attr: pair[1], value: base[pair[1]] };
    var text = existsText(a, b);
    var answer = lineup.some(function (p) { return p[a.attr] === a.value && p[b.attr] === b.value; });
    var choices = [{ label: 'いた', value: true, swatch: null }, { label: 'いなかった', value: false, swatch: null }];
    return finish('exists', text, choices, answer, { a: a, b: b });
  }
  function existsText(a, b) {
    var first;
    if (a.attr === 'hat') first = a.value ? '帽子をかぶった、' : '帽子をかぶっていない、';
    else first = C.ITEMS[a.value] + 'を持った、';
    var second = b.attr === 'color' ? C.COLOR_ADJ[b.value] + '服の人' : C.ITEMS[b.value] + 'を持った人';
    return first + second + 'はいた？';
  }

  function valueChoices(rng, attr, correct) {
    var others = [];
    for (var v = 0; v < valueCount(attr); v++) if (v !== correct) others.push(v);
    var vals = rng.shuffle(others).slice(0, 3).concat([correct]);
    return rng.shuffle(vals).map(function (v) { return choiceFor(attr, v); });
  }

  function finish(type, text, choices, answerValue, spec) {
    var idx = -1;
    for (var i = 0; i < choices.length; i++) if (choices[i].value === answerValue) idx = i;
    return { type: type, text: text, choices: choices, answerIndex: idx, spec: spec };
  }

  var MAKERS = { count: makeCount, position: makePosition, combo: makeCombo, exists: makeExists };
  var TYPES = ['count', 'position', 'combo', 'exists'];

  function generate(rng, cfg) {
    for (var t = 0; t < C.GEN_MAX_RETRY; t++) {
      var lineup = People.randomLineup(rng, cfg.stakeoutPeople, cfg.traits);
      var qs = makeQuestions(rng, lineup, cfg);
      if (qs) return { lineup: lineup, questions: qs, showSec: Math.max(cfg.showSec, C.STAKEOUT_MIN_SHOW_SEC) };
    }
    throw new Error('①張り込みの問題を作れなかった');
  }

  // 同じ型を続けず、同じ質問文を出さない
  function makeQuestions(rng, lineup, cfg) {
    var qs = [], prevType = null;
    for (var n = 0; n < cfg.questions; n++) {
      var q = null;
      var order = rng.shuffle(TYPES.filter(function (ty) { return ty !== prevType; }));
      for (var k = 0; k < order.length && !q; k++) {
        var cand = MAKERS[order[k]](rng, lineup, cfg);
        if (cand && !validateQuestion(cand, lineup) && !qs.some(function (x) { return x.text === cand.text; })) q = cand;
      }
      if (!q) return null;
      qs.push(q);
      prevType = q.type;
    }
    return qs;
  }

  NN.GenStakeout = { generate: generate, validateQuestion: validateQuestion, truthOf: truthOf };
})(typeof window !== 'undefined' ? window : globalThis);
