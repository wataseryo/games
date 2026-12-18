/*
 * netproto.js — 相手から届いたメッセージの検査。届いたものは全部ここを通す。
 * 知らない種類・型や範囲の違うもの・長すぎるものは捨てる（null）。通すときも、必要な項目だけを写した新しい物にする。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C;
  const ID_MAX = 2147483647, TICK_MAX = 10000000, U32 = 4294967295;

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function int(lo, hi) { return function (v) { return Number.isInteger(v) && v >= lo && v <= hi; }; }
  function oneOf(list) { return function (v) { return typeof v === 'string' && list.indexOf(v) >= 0; }; }
  const bool = function (v) { return v === true || v === false; };
  const id = int(1, ID_MAX), tick = int(0, TICK_MAX), u32 = int(0, U32), lookNo = int(-1, 7), mode = int(0, 1), stage = int(0, 5);
  const inputs = function (v) { return Array.isArray(v) && v.length <= C.MAX_INPUT_RESEND && v.every(int(0, C.LANES)); };
  const bigState = function (v) { return isObj(v) && JSON.stringify(v).length <= C.SNAP_MAX; };   // 中身は Sim.deserializeState が調べる

  const VERSION = { proto: int(0, 9999), rules: int(0, 9999), fp: u32, town: lookNo, pattern: lookNo };
  const TYPES = {
    hello: VERSION, welcome: VERSION,
    reject: { reason: oneOf(['full', 'version']) },
    choose: { mode: mode, stage: stage },
    start: { matchId: id, mode: mode, stage: stage, seed: u32, D: int(C.INPUT_DELAY_MIN, C.INPUT_DELAY_MAX), rb: int(0, C.MAX_ROLLBACK), guard: int(0, 60) },
    'in': { m: id, from: tick, b: inputs, ack: int(-1, TICK_MAX), now: tick },
    hash: { m: id, tick: tick, h: u32 },
    snap: { m: id, tick: tick, state: bigState },
    result: { m: id, tick: tick, result: int(1, 3) },
    emote: { id: int(0, 2), lane: int(0, C.LANES) },
    ping: { id: id }, pong: { id: id },
    away: {}, back: {}, lobby: { m: id },
    concede: { m: id }, 'void': { m: id }, forfeit: { m: id },
    rematch: { ready: bool },
    bye: {}
  };
  function validate(msg) {
    try {
      if (!isObj(msg) || typeof msg.t !== 'string' || !Object.prototype.hasOwnProperty.call(TYPES, msg.t)) return null;
      const q = TYPES[msg.t], out = { t: msg.t };
      for (const k in q) {
        if (!Object.prototype.hasOwnProperty.call(msg, k) || !q[k](msg[k])) return null;
        out[k] = msg[k];
      }
      return out;
    } catch (e) { return null; }
  }
  // 落としてもよいもの（?netsim の loss の対象）
  const LOSSY = { 'in': 1, hash: 1, ping: 1, pong: 1 };
  // ?netsim=lat:100,jitter:20,loss:5
  function parseNetsim(text) {
    const out = { lat: 0, jitter: 0, loss: 0 };
    String(text || '').split(',').forEach(function (part) {
      const kv = part.split(':'), v = Number(kv[1]);
      if (Object.prototype.hasOwnProperty.call(out, kv[0]) && v >= 0) out[kv[0]] = Math.min(v, kv[0] === 'loss' ? 90 : 5000);
    });
    return out.lat || out.jitter || out.loss ? out : null;
  }
  TH.NetProto = { validate: validate, LOSSY: LOSSY, parseNetsim: parseNetsim };
})(typeof window !== 'undefined' ? window : globalThis);
