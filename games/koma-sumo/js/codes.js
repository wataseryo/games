/*
 * codes.js — 部屋コード（design.md 12.6）
 * Crockford Base32 の 32 文字。ランダム 5 文字 ＋ チェック文字 1 文字（FNV1a("KSROOM" + 先頭5文字) mod 32）。
 * すべて純粋関数（乱数は呼び出し側が渡す）。Node のテストからも読む。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C;
  var hash32 = KS.Rng.hash32;
  var ALPHA = C.ROOM_CODE_ALPHABET;
  var RAND_LEN = C.ROOM_CODE_RANDOM_LEN;
  var CODE_LEN = RAND_LEN + 1;
  var CHECK_SALT = 'KSROOM';

  var SEP_RE = /[\s\-ー‐‑–—―−_.・]/g;

  function nfkc(text) {
    var s = String(text == null ? '' : text);
    try { return s.normalize ? s.normalize('NFKC') : s; } catch (e) { return s; }
  }

  // 全角→半角、空白・ハイフンを除いて大文字に。O→0、I→1、L→1
  function normalizeCode(text) {
    return nfkc(text).toUpperCase().replace(SEP_RE, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  }

  function checkChar(first5) {
    return ALPHA.charAt(hash32(CHECK_SALT + first5) % 32);
  }

  // randomValues: 0〜31 の整数 5 つ（crypto.getRandomValues などで作る）
  function createRoomCode(randomValues) {
    var s = '';
    for (var i = 0; i < RAND_LEN; i++) s += ALPHA.charAt(randomValues[i] & 31);
    return s + checkChar(s);
  }

  function isValidRoomCode(code) {
    if (typeof code !== 'string' || code.length !== CODE_LEN) return false;
    for (var i = 0; i < CODE_LEN; i++) if (ALPHA.indexOf(code.charAt(i)) < 0) return false;
    return checkChar(code.slice(0, RAND_LEN)) === code.charAt(RAND_LEN);
  }

  // 入力 → { ok, code } / { ok: false, reason: 'short' | 'chars' | 'check' }
  function parseRoomCode(text) {
    var code = normalizeCode(text);
    if (code.length < CODE_LEN) return { ok: false, reason: 'short', code: code };
    if (code.length > CODE_LEN) return { ok: false, reason: 'long', code: code };
    for (var i = 0; i < CODE_LEN; i++) if (ALPHA.indexOf(code.charAt(i)) < 0) return { ok: false, reason: 'chars', code: code };
    if (!isValidRoomCode(code)) return { ok: false, reason: 'check', code: code };
    return { ok: true, code: code };
  }

  function formatRoomCode(code) { return code.slice(0, 3) + '-' + code.slice(3); }
  function peerIdFor(code) { return C.PEER_ID_PREFIX + code; }

  // ブラウザの乱数で新しいコードを作る（crypto が無ければ Math.random。ルールには関係しない）
  function randomRoomCode() {
    var vals = [];
    try {
      var buf = new Uint8Array(RAND_LEN);
      root.crypto.getRandomValues(buf);
      for (var i = 0; i < RAND_LEN; i++) vals.push(buf[i] & 31);
    } catch (e) {
      for (var j = 0; j < RAND_LEN; j++) vals.push(Math.floor(Math.random() * 32));
    }
    return createRoomCode(vals);
  }

  KS.Codes = {
    normalizeCode: normalizeCode, createRoomCode: createRoomCode, isValidRoomCode: isValidRoomCode,
    parseRoomCode: parseRoomCode, formatRoomCode: formatRoomCode, peerIdFor: peerIdFor,
    randomRoomCode: randomRoomCode, CODE_LEN: CODE_LEN
  };
})(typeof window !== 'undefined' ? window : globalThis);
