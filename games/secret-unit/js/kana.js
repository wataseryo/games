/*
 * kana.js — 五十音の並び（46文字の輪）、濁点・半濁点の分解と付け直し、ずらし
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};

  var SEQ = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  var DAKU_CHARS = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ';
  var DAKU_BASES = 'かきくけこさしすせそたちつてとはひふへほ';
  var HANDAKU_CHARS = 'ぱぴぷぺぽ';
  var HANDAKU_BASES = 'はひふへほ';
  var MARK_DAKU = '゛', MARK_HANDAKU = '゜';

  // 五十音表（11列×5段）。null は空きマス。列は あ行 → ん
  var TABLE_COLUMNS = [
    ['あ', 'い', 'う', 'え', 'お'], ['か', 'き', 'く', 'け', 'こ'], ['さ', 'し', 'す', 'せ', 'そ'],
    ['た', 'ち', 'つ', 'て', 'と'], ['な', 'に', 'ぬ', 'ね', 'の'], ['は', 'ひ', 'ふ', 'へ', 'ほ'],
    ['ま', 'み', 'む', 'め', 'も'], ['や', null, 'ゆ', null, 'よ'], ['ら', 'り', 'る', 'れ', 'ろ'],
    ['わ', null, null, null, 'を'], ['ん', null, null, null, null]
  ];

  // 1文字 → { base: 清音, mark: '' | '゛' | '゜' }
  function decompose(ch) {
    var i = DAKU_CHARS.indexOf(ch);
    if (i >= 0) return { base: DAKU_BASES[i], mark: MARK_DAKU };
    i = HANDAKU_CHARS.indexOf(ch);
    if (i >= 0) return { base: HANDAKU_BASES[i], mark: MARK_HANDAKU };
    return { base: ch, mark: '' };
  }

  // 清音＋点 → 1文字（付け直せないときは null）
  function compose(base, mark) {
    if (!mark) return base;
    var i;
    if (mark === MARK_DAKU) { i = DAKU_BASES.indexOf(base); return i >= 0 ? DAKU_CHARS[i] : null; }
    i = HANDAKU_BASES.indexOf(base);
    return i >= 0 ? HANDAKU_CHARS[i] : null;
  }

  function shiftBase(base, n) {
    var i = SEQ.indexOf(base);
    if (i < 0) throw new Error('五十音にない文字: ' + base);
    var len = SEQ.length;
    return SEQ[((i + n) % len + len) % len];
  }

  // 言葉を暗号にする。encShift 文字だけ先へずらす。
  // 返り値: [{ base, mark, text, loose }]（loose = 点を付け直せないので右上に小さく描く）
  function encode(word, encShift) {
    var out = [];
    for (var k = 0; k < word.length; k++) {
      var d = decompose(word[k]);
      var b = shiftBase(d.base, encShift);
      var composed = compose(b, d.mark);
      out.push({ base: b, mark: d.mark, text: composed || b, loose: !composed && !!d.mark });
    }
    return out;
  }

  // 暗号を decShift だけずらして読む（付け直せない点はそのまま後ろに付ける）
  function decode(tokens, decShift) {
    var s = '';
    for (var k = 0; k < tokens.length; k++) {
      var b = shiftBase(tokens[k].base, decShift);
      var c = compose(b, tokens[k].mark);
      s += c || (b + tokens[k].mark);
    }
    return s;
  }

  // 語の「形」＝文字数と濁点・半濁点の位置（暗号のままでも見えてしまう情報）
  function shape(word) {
    var s = '';
    for (var k = 0; k < word.length; k++) s += decompose(word[k]).mark || '・';
    return s;
  }

  // 見た目の文字数（濁音も1文字）
  function wordLength(word) { return word.length; }

  function isSupported(word) {
    for (var k = 0; k < word.length; k++) {
      if (SEQ.indexOf(decompose(word[k]).base) < 0) return false;
    }
    return true;
  }

  NN.Kana = {
    SEQ: SEQ, TABLE_COLUMNS: TABLE_COLUMNS, MARK_DAKU: MARK_DAKU, MARK_HANDAKU: MARK_HANDAKU,
    decompose: decompose, compose: compose, shiftBase: shiftBase,
    encode: encode, decode: decode, wordLength: wordLength, shape: shape, isSupported: isSupported
  };
})(typeof window !== 'undefined' ? window : globalThis);
