/*
 * netproto.js — 通信メッセージの形の確認（design.md 12.6・12.11）
 * 受け取ったものはすべてここを通す。知らない種類・範囲外の数・長すぎる配列は黙って捨てる（null を返す）。
 * 通るものは、必要なフィールドだけを持つ新しいオブジェクトにして返す（余計なものを持ち込まない）。
 * 純粋関数。Node のテストからも読む。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C;

  var MAX_ID = 2147483647;
  var MAX_TICK = 10000000;
  var SKIN_ID_RE = /^[a-z0-9_]{1,24}$/;
  var BYE_REASONS = { leave: true, forfeit: true, timeout: true, away: true };
  var REJECT_REASONS = { full: true, version: true };
  var MAX_KIMARITE = 20;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isInt(v, lo, hi) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi; }
  function isBool(v) { return v === true || v === false; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function validConfig(c) {
    if (!isObj(c)) return null;
    if (!Array.isArray(c.types) || c.types.length !== 2) return null;
    if (!Array.isArray(c.skins) || c.skins.length !== 2) return null;
    for (var i = 0; i < 2; i++) {
      if (!isInt(c.types[i], 0, C.TYPES.length - 1)) return null;
      if (typeof c.skins[i] !== 'string' || !SKIN_ID_RE.test(c.skins[i])) return null;
    }
    if (!isInt(c.roundsToWin, 1, 5) || !isBool(c.aimAssist) || !isBool(c.comeback) || !isBool(c.typeDiff)) return null;
    return { types: c.types.slice(), skins: c.skins.slice(), roundsToWin: c.roundsToWin,
      aimAssist: c.aimAssist, comeback: c.comeback, typeDiff: c.typeDiff };
  }

  var VALIDATORS = {
    hello: function (m) {
      if (!isInt(m.proto, 0, 1000) || !isInt(m.rules, 0, 1000) || !isInt(m.fp, 0, 4294967295)) return null;
      if (typeof m.app !== 'string' || m.app.length > 32) return null;
      return { t: 'hello', proto: m.proto, rules: m.rules, fp: m.fp, app: m.app };
    },
    welcome: function (m) {
      if (!isInt(m.proto, 0, 1000) || !isInt(m.rules, 0, 1000) || !isInt(m.fp, 0, 4294967295)) return null;
      return { t: 'welcome', proto: m.proto, rules: m.rules, fp: m.fp };
    },
    reject: function (m) {
      if (!REJECT_REASONS[m.reason]) return null;
      return { t: 'reject', reason: m.reason };
    },
    ping: function (m) {
      if (!isInt(m.id, 0, MAX_ID) || !isNum(m.ts)) return null;
      return { t: 'ping', id: m.id, ts: m.ts };
    },
    pong: function (m) {
      if (!isInt(m.id, 0, MAX_ID) || !isNum(m.ts)) return null;
      return { t: 'pong', id: m.id, ts: m.ts };
    },
    pick: function (m) {
      if (typeof m.skin !== 'string' || !SKIN_ID_RE.test(m.skin) || !isInt(m.type, 0, C.TYPES.length - 1) || !isBool(m.decided)) return null;
      return { t: 'pick', skin: m.skin, type: m.type, decided: m.decided };
    },
    start: function (m) {
      var cfg = validConfig(m.config);
      if (!cfg || !isInt(m.matchId, 1, MAX_ID) || !isInt(m.D, C.INPUT_DELAY_MIN, C.INPUT_DELAY_MAX)) return null;
      if (!isInt(m.rb, 0, C.MAX_ROLLBACK_TICKS)) return null;
      return { t: 'start', matchId: m.matchId, config: cfg, D: m.D, rb: m.rb };
    },
    'in': function (m) {
      if (!isInt(m.m, 1, MAX_ID) || !isInt(m.from, 0, MAX_TICK) || !isInt(m.ack, -1, MAX_TICK) || !isInt(m.now, 0, MAX_TICK)) return null;
      if (!Array.isArray(m.b) || m.b.length > C.MAX_INPUT_RESEND) return null;
      for (var i = 0; i < m.b.length; i++) if (!isInt(m.b[i], 0, 255)) return null;
      return { t: 'in', m: m.m, from: m.from, b: m.b.slice(), ack: m.ack, now: m.now };
    },
    hash: function (m) {
      if (!isInt(m.m, 1, MAX_ID) || !isInt(m.tick, 0, MAX_TICK) || !isInt(m.h, 0, 4294967295)) return null;
      return { t: 'hash', m: m.m, tick: m.tick, h: m.h };
    },
    snap: function (m) {
      if (!isInt(m.m, 1, MAX_ID) || !isInt(m.tick, 0, MAX_TICK) || !isObj(m.state)) return null;
      return { t: 'snap', m: m.m, tick: m.tick, state: m.state };  // 中身は Sim.deserializeState で確かめる
    },
    decide: function (m) {
      if (!isInt(m.m, 1, MAX_ID) || !isInt(m.tick, 0, MAX_TICK) || !isInt(m.winner, -1, 1) || !isInt(m.loser, -1, 1)) return null;
      if (!isInt(m.kimarite, 0, MAX_KIMARITE) || !isInt(m.matchWinner, -1, 1)) return null;
      if (!Array.isArray(m.scores) || m.scores.length !== 2 || !isInt(m.scores[0], 0, 9) || !isInt(m.scores[1], 0, 9)) return null;
      return { t: 'decide', m: m.m, tick: m.tick, winner: m.winner, loser: m.loser, kimarite: m.kimarite,
        scores: m.scores.slice(), matchWinner: m.matchWinner };
    },
    concede: function (m) {
      if (!isInt(m.m, 0, MAX_ID)) return null;
      return { t: 'concede', m: m.m };
    },
    away: function () { return { t: 'away' }; },
    back: function () { return { t: 'back' }; },
    rematch: function (m) {
      if (!isBool(m.ready)) return null;
      return { t: 'rematch', ready: m.ready, change: m.change === true };
    },
    bye: function (m) {
      if (!BYE_REASONS[m.reason]) return null;
      return { t: 'bye', reason: m.reason };
    }
  };

  function validateMessage(msg) {
    if (!isObj(msg) || typeof msg.t !== 'string' || !Object.prototype.hasOwnProperty.call(VALIDATORS, msg.t)) return null;
    try { return VALIDATORS[msg.t](msg); } catch (e) { return null; }
  }

  // ?netsim=lat:100,jitter:20,loss:5 を読む（12.13）
  function parseNetsim(text) {
    var out = { lat: 0, jitter: 0, loss: 0 };
    if (!text) return null;
    String(text).split(',').forEach(function (part) {
      var kv = part.split(':');
      var key = kv[0] && kv[0].trim(), val = Number(kv[1]);
      if (Object.prototype.hasOwnProperty.call(out, key) && isFinite(val) && val >= 0) out[key] = Math.min(val, key === 'loss' ? 90 : 5000);
    });
    return out.lat || out.jitter || out.loss ? out : null;
  }

  // 落としてよいメッセージ（netsim の loss の対象）。制御のメッセージは落とさない
  var LOSSY = { 'in': true, hash: true, ping: true, pong: true };

  KS.NetProto = { validateMessage: validateMessage, validConfig: validConfig, parseNetsim: parseNetsim, LOSSY: LOSSY };
})(typeof window !== 'undefined' ? window : globalThis);
