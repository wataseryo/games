/*
 * net.js — PeerJS の包み（design.md 12.6・12.8・12.9・12.13）
 *
 * - PeerJS（window.Peer）には、呼ばれるまで触らない。読み込めなくても他のモードは動く
 * - 公開シグナリングサーバー（0.peerjs.com。PeerJS の既定）を使う
 * - ICE サーバーは PeerJS 1.5.5 の既定（STUN と PeerJS 運営の無料 TURN。ユーザー承認済み。design.md 12.6）
 * - 受け取ったメッセージは NetProto.validateMessage を通してから渡す
 * - ?netsim=lat:100,jitter:20,loss:5 で、送信の手前にわざと遅れ・ばらつき・損失を入れる（loss は入力・hash・ping だけ）
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, Codes = KS.Codes, Proto = KS.NetProto;

  // ICE（STUN/TURN）。TURN があると、P2P で直接つながらない回線（会社・学校の Wi-Fi、
  // スマホ回線など）でも中継でつながる。PeerJS 1.5.5 の既定に入っている TURN は
  // すでに無くなっているので、このサイトの /api/turn から資格情報をもらって足す。
  // 間に合わなければ STUN だけで進む（同じ回線同士や ふつうの家庭回線同士なら それでつながる）。
  // 開発用: ?ice=relay で TURN 経由だけに絞る（中継でつながるかの確認用）
  var STUNS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
  var autoTurn = null;
  try {
    root.fetch('/api/turn').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var a = j && j.iceServers;
      if (a && a.length) autoTurn = a;
    }).catch(function () { /* 取れなければ STUN だけで進む */ });
  } catch (e) { /* fetch が無い環境 */ }

  var relayOnly = false;
  function iceServers() {
    var list = [{ urls: STUNS.slice() }];
    if (autoTurn) list = list.concat(autoTurn);
    return list;
  }
  function peerOptions() {
    var cfg = { iceServers: iceServers() };
    if (relayOnly) cfg.iceTransportPolicy = 'relay';
    return { debug: 0, config: cfg };
  }
  function setRelayOnly(on) { relayOnly = !!on; }
  var CONNECT_OPTIONS = { reliable: true, serialization: 'json' };   // PeerJS 1.5.5 で確認済みのオプション名
  var RECONNECT_DELAY_MS = 1500;
  var HOST_CONN_OPEN_TIMEOUT_MS = 15000;
  var ROOM_FOUND_POLL_MS = 250;            // 参加者: 部屋の主の応答（answer）が届いたかを見る間隔   // ホスト: 入ろうとした相手との P2P がこの時間で開かなければ「回線の相性」と知らせる

  var scriptState = 'loading';   // 'loading' | 'ok' | 'failed'
  var netsim = null;

  KS.onPeerScript = function (ok) { scriptState = ok ? 'ok' : 'failed'; if (KS.onNetAvailability) KS.onNetAvailability(); };

  function availability() {
    if (typeof root.Peer === 'function') {
      if (!root.RTCPeerConnection) return 'unsupported';
      return 'ok';
    }
    return scriptState === 'failed' ? 'failed' : (scriptState === 'ok' ? 'failed' : 'loading');
  }

  function setNetsim(cfg) { netsim = cfg; }

  // PeerJS のエラーの種類 → このゲームの失敗の種類（12.8）
  function mapError(err) {
    var t = err && err.type;
    if (t === 'browser-incompatible') return 'unsupported';
    if (t === 'peer-unavailable') return 'notfound';
    if (t === 'unavailable-id') return 'idtaken';
    if (t === 'webrtc' || t === 'negotiation-failed') return 'p2p';
    return 'server';
  }

  // =====================================================================
  // 接続の包み（送受信・netsim・切断）
  // =====================================================================
  function wrapConnection(conn) {
    var w = { raw: conn, closed: false, onMessage: null, onClose: null, lastDeliverAt: 0 };
    conn.on('data', function (data) {
      if (w.closed) return;
      var msg = Proto.validateMessage(data);
      if (msg && w.onMessage) w.onMessage(msg);
    });
    conn.on('close', function () { finish('close'); });
    conn.on('error', function () { finish('error'); });
    conn.on('iceStateChanged', function (state) { if (state === 'failed' || state === 'closed') finish('ice'); });
    function finish(reason) {
      if (w.closed) return;
      w.closed = true;
      if (w.onClose) w.onClose(reason);
    }
    w.send = function (msg) {
      if (w.closed) return;
      if (!netsim) { rawSend(conn, msg); return; }
      if (netsim.loss && Proto.LOSSY[msg.t] && Math.random() * 100 < netsim.loss) return;
      var nowMs = Date.now();
      var at = Math.max(nowMs + netsim.lat + Math.random() * netsim.jitter, w.lastDeliverAt);   // 順番は保つ（信頼できる通信路と同じ）
      w.lastDeliverAt = at;
      setTimeout(function () { if (!w.closed) rawSend(conn, msg); }, at - nowMs);
    };
    w.close = function () {
      if (w.closed) return;
      w.closed = true;
      try { conn.close(); } catch (e) { /* 無視 */ }
    };
    return w;
  }
  function rawSend(conn, msg) {
    try { if (conn.open) conn.send(msg); } catch (e) { /* 送れなければ切断の扱いに任せる */ }
  }

  // =====================================================================
  // ホスト: 部屋を作って待つ
  // handlers: onOpen(code), onConnection(wrapped), onError(kind), onServerLost(), onServerBack(), onConnectFailed()
  // =====================================================================
  function createHost(handlers) {
    var h = { peer: null, code: '', destroyed: false, attempt: 0, openTimer: 0, reconnectTimer: 0 };
    function tryCreate() {
      h.attempt++;
      h.code = Codes.randomRoomCode();
      var peer;
      try { peer = new root.Peer(Codes.peerIdFor(h.code), peerOptions()); } catch (e) { fail('unsupported'); return; }
      h.peer = peer;
      h.openTimer = setTimeout(function () { if (!h.opened) fail('server'); }, C.SERVER_OPEN_TIMEOUT_MS);
      peer.on('open', function () {
        clearTimeout(h.openTimer);
        if (h.destroyed) return;
        var first = !h.opened;
        h.opened = true;
        if (first) handlers.onOpen(h.code); else if (handlers.onServerBack) handlers.onServerBack();
      });
      peer.on('connection', function (conn) {
        if (h.destroyed) { try { conn.close(); } catch (e) { /* 無視 */ } return; }
        var opened = false;
        var openTimer = setTimeout(function () {
          if (opened || h.destroyed) return;
          try { conn.close(); } catch (e) { /* 無視 */ }
          if (handlers.onConnectFailed) handlers.onConnectFailed();
        }, HOST_CONN_OPEN_TIMEOUT_MS);
        conn.on('open', function () { opened = true; clearTimeout(openTimer); handlers.onConnection(wrapConnection(conn)); });
      });
      peer.on('disconnected', function () {
        if (h.destroyed) return;
        if (handlers.onServerLost) handlers.onServerLost();
        clearTimeout(h.reconnectTimer);
        h.reconnectTimer = setTimeout(function () { if (!h.destroyed && peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch (e) { /* 無視 */ } } }, RECONNECT_DELAY_MS);
      });
      peer.on('error', function (err) {
        if (h.destroyed) return;
        var kind = mapError(err);
        if (kind === 'idtaken' && h.attempt < C.ROOM_CREATE_RETRY) {
          clearTimeout(h.openTimer);
          try { peer.destroy(); } catch (e) { /* 無視 */ }
          tryCreate();
          return;
        }
        if (kind === 'notfound') return;            // ホスト側では起きないはず
        if (h.opened && kind === 'server') {         // 開いた後のサーバーの不調は、つながった相手には影響しない
          if (handlers.onServerLost) handlers.onServerLost();
          return;
        }
        fail(kind === 'idtaken' ? 'server' : kind);
      });
    }
    function fail(kind) {
      if (h.destroyed) return;
      destroy();
      handlers.onError(kind);
    }
    function destroy() {
      h.destroyed = true;
      clearTimeout(h.openTimer); clearTimeout(h.reconnectTimer);
      if (h.peer) { try { h.peer.destroy(); } catch (e) { /* 無視 */ } }
    }
    h.destroy = destroy;
    tryCreate();
    return h;
  }

  // =====================================================================
  // 参加者: コードで入る
  // handlers: onConnected(wrapped), onError(kind), onRoomFound()（部屋の主が応答して、P2P の接続を試し始めた）
  // =====================================================================
  function join(code, handlers) {
    var j = { peer: null, destroyed: false, timer: 0, foundTimer: 0 };
    var peer;
    try { peer = new root.Peer(peerOptions()); } catch (e) { setTimeout(function () { handlers.onError('unsupported'); }, 0); return j; }
    j.peer = peer;
    j.timer = setTimeout(function () { fail('server'); }, C.SERVER_OPEN_TIMEOUT_MS);
    peer.on('open', function () {
      if (j.destroyed) return;
      clearTimeout(j.timer);
      j.timer = setTimeout(function () { fail('p2p'); }, C.CONNECT_TIMEOUT_MS);
      var conn = peer.connect(Codes.peerIdFor(code), CONNECT_OPTIONS);
      // 部屋の主の応答（SDP の answer）が届いたら「部屋が見つかった」。部屋が無いときは届かない
      j.foundTimer = setInterval(function () {
        var pc = conn.peerConnection;
        if (j.destroyed || j.connected) { clearInterval(j.foundTimer); return; }
        if (pc && pc.remoteDescription) {
          clearInterval(j.foundTimer);
          if (handlers.onRoomFound) handlers.onRoomFound();
        }
      }, ROOM_FOUND_POLL_MS);
      conn.on('open', function () {
        if (j.destroyed) return;
        clearTimeout(j.timer); clearInterval(j.foundTimer);
        j.connected = true;
        handlers.onConnected(wrapConnection(conn));
      });
      conn.on('error', function () { if (!j.connected) fail('p2p'); });
      conn.on('iceStateChanged', function (state) { if (!j.connected && state === 'failed') fail('p2p'); });
    });
    peer.on('error', function (err) {
      if (j.destroyed) return;
      if (j.connected) return;                       // つながった後のサーバーの不調は無視（P2P は続く）
      fail(mapError(err));
    });
    function fail(kind) {
      if (j.destroyed || j.connected) return;
      destroy();
      handlers.onError(kind);
    }
    function destroy() {
      j.destroyed = true;
      clearTimeout(j.timer); clearInterval(j.foundTimer);
      try { peer.destroy(); } catch (e) { /* 無視 */ }
    }
    j.destroy = destroy;
    return j;
  }

  KS.Net = {
    availability: availability, createHost: createHost, join: join, setNetsim: setNetsim, setRelayOnly: setRelayOnly,
    getNetsim: function () { return netsim; }, mapError: mapError
  };
})(typeof window !== 'undefined' ? window : globalThis);
