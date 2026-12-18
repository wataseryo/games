/*
 * codes.js — 部屋コード（ランダム5文字＋打ち間違いを見つける1文字）。DOM にも通信にも触らない。
 * 文字は、読み間違えやすい I・L・O・U を除いた32文字（Crockford Base32）。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', RANDOM_LEN = 5, LEN = RANDOM_LEN + 1, SALT = 'THROOM';
  const SEPARATORS = /[\s\-ー‐‑–—―−_.・]/g;

  function hash32(str) {   // FNV-1a
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function checkChar(head) { return ALPHA.charAt(hash32(SALT + head) % 32); }
  // 全角→半角、空白とハイフンを除き、大文字に。O→0、I・L→1
  function normalize(text) {
    return String(text === null || text === undefined ? '' : text).slice(0, 40).normalize('NFKC').toUpperCase().replace(SEPARATORS, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  }
  // values: 0〜31 の整数5つ
  function create(values) {
    let s = '';
    for (let i = 0; i < RANDOM_LEN; i++) s += ALPHA.charAt(values[i] & 31);
    return s + checkChar(s);
  }
  function valid(code) {
    return code.length === LEN && code.split('').every(function (ch) { return ALPHA.indexOf(ch) >= 0; }) && checkChar(code.slice(0, RANDOM_LEN)) === code.charAt(RANDOM_LEN);
  }
  // 打ち込まれた文字 → { ok, code, full }。full＝文字数は足りている（間違いを知らせてよい）
  function parse(text) {
    const code = normalize(text);
    return { ok: valid(code), code: code, full: code.length >= LEN };
  }
  function format(code) { return code.slice(0, 3) + '-' + code.slice(3); }
  function random() {
    const v = new Uint8Array(RANDOM_LEN);
    root.crypto.getRandomValues(v);
    return create(v);
  }
  TH.Codes = { LEN: LEN, create: create, valid: valid, parse: parse, format: format, random: random };
})(typeof window !== 'undefined' ? window : globalThis);
