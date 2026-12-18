/*
 * gen-cipher.js — ②暗号受信の問題生成
 * 答えの言葉は最終段の「決め手」の語。4択のはずれは語彙から選ぶ。
 *   ③接触へ渡すとき … C.VOCAB。答えと同じ形（文字数・濁点の位置）の語を必ず1つ以上入れる
 *   ④見破りへ渡すとき … C.DISGUISE_VOCAB（4語。全部4文字・濁点なし）
 *   → どちらも、文字数と濁点だけでは答えが1つに決まらない
 * 一意性: 決められた鍵で読むと答えになり、ほかの選択肢は同じ鍵では出てこない。
 *         さらに、向きや数を間違えて読んだ（±CIPHER_CHECK_SHIFT_RANGE）ときに別の選択肢にならないことも確かめる。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C, Kana = NN.Kana;
  var CHOICES = 4;

  // 鍵の読み方（そのまま画面に出す）
  function keyLabel(decShift) {
    return decShift < 0 ? '← ' + (-decShift) + 'つもどす' : '→ ' + decShift + 'つすすむ';
  }

  function pickDistractors(rng, answer, stage, vocab) {
    var pool = rng.shuffle(vocab.filter(function (w) { return w !== answer; }));
    if (stage >= 3) {
      // 1文字目だけ解いて当てずっぽうにできないよう、1文字目か文字数が同じ語を先に
      var similar = function (w) { return w[0] === answer[0] || w.length === answer.length; };
      pool = pool.filter(similar).concat(pool.filter(function (w) { return !similar(w); }));
    }
    // 同じ形の語を1つ先頭へ（文字数と濁点だけで当てられないように）
    var shape = Kana.shape(answer);
    for (var i = 0; i < pool.length; i++) {
      if (Kana.shape(pool[i]) === shape) { pool.unshift(pool.splice(i, 1)[0]); break; }
    }
    return pool.slice(0, CHOICES - 1);
  }

  // 別のずらし方で読んでも、選択肢のほかの語にならないか
  function isUnambiguous(tokens, decShift, choices, answer) {
    if (Kana.decode(tokens, decShift) !== answer) return false;
    for (var s = -C.CIPHER_CHECK_SHIFT_RANGE; s <= C.CIPHER_CHECK_SHIFT_RANGE; s++) {
      if (s === decShift) continue;
      var read = Kana.decode(tokens, s);
      if (read !== answer && choices.indexOf(read) >= 0) return false;
    }
    // 選択肢が重複していない
    for (var i = 0; i < choices.length; i++) if (choices.indexOf(choices[i]) !== i) return false;
    return choices.indexOf(answer) >= 0;
  }

  function generate(rng, cfg, answerWord, vocab) {
    vocab = vocab || C.VOCAB;
    for (var t = 0; t < C.GEN_MAX_RETRY; t++) {
      var decShift = rng.pick(cfg.cipherShifts);
      var tokens = Kana.encode(answerWord, -decShift);
      var choices = rng.shuffle(pickDistractors(rng, answerWord, cfg.stage, vocab).concat([answerWord]));
      if (!isUnambiguous(tokens, decShift, choices, answerWord)) continue;
      return {
        answer: answerWord, tokens: tokens, decShift: decShift, keyLabel: keyLabel(decShift),
        choices: choices, answerIndex: choices.indexOf(answerWord),
        firstCharHint: cfg.firstCharHint ? answerWord[0] : null, vocab: vocab,
        timeSec: cfg.cipherSec
      };
    }
    throw new Error('②暗号の問題を作れなかった');
  }

  NN.GenCipher = { generate: generate, keyLabel: keyLabel, isUnambiguous: isUnambiguous };
})(typeof window !== 'undefined' ? window : globalThis);
