/*
 * net.js — PeerJS の包み。部屋を作る・入る・送る・受ける。
 *
 * - PeerJS は「離れた友達と」を選んで load() を呼ぶまで読み込まない（1台で遊ぶ限り、通信は一切しない）
 * - シグナリングは PeerJS の既定のサーバー。中継(TURN)だけは /api/turn からもらう。送るのは netproto.js にある種類だけ
 * - 届いたものは NetProto.validate を通してから渡す
 * - ?netsim=lat:100,jitter:20,loss:5 … 送る手前でわざと遅らせる（確認用）
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Codes = TH.Codes, Proto = TH.NetProto;
  // 読み込み先・版・SRI は koma-sumo と同じもの（このゲームで使う、ただ1つの外部ライブラリ）
  const LIB_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
  const LIB_SRI = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
  const CONNECT = { reliable: true, serialization: 'json' };

  // ICE（STUN/TURN）。直接つながらない回線（会社や学校の Wi-Fi、スマホ回線など）では
  // 中継サーバー(TURN)が要る。PeerJS の既定に入っている TURN はすでに無くなっているので、
  // このサイトの /api/turn から資格情報をもらって足す。間に合わなければ STUN だけで進む。
  const STUNS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
  let autoTurn = null;
  try {
    root.fetch('/api/turn').then(r => (r.ok ? r.json() : null)).then(j => {
      const a = j && j.iceServers;
      if (a && a.length) autoTurn = a;
    }).catch(() => { /* 取れなければ STUN だけで進む */ });
  } catch (e) { /* fetch が無い環境 */ }
  function peerOptions() {
    let list = [{ urls: STUNS.slice() }];
    if (autoTurn) list = list.concat(autoTurn);
    return { debug: 0, config: { iceServers: list } };
  }
  const RECONNECT_MS = 1500, MESSAGES_PER_SEC = 400;
  const netsim = Proto.parseNetsim((/[?&]netsim=([^&]*)/.exec(root.location.search) || [])[1]);

  // ---------- PeerJS の読み込み ----------
  let loading = null;
  function load() {            // → Promise（失敗したら reject。次に呼べば、もう一度ためす）
    if (typeof root.Peer === 'function') return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (done, fail) {
      const el = document.createElement('script');
      const timer = root.setTimeout(function () { end(false); }, C.LIB_TIMEOUT_MS);
      function end(ok) {
        root.clearTimeout(timer);
        el.onload = el.onerror = null;
        loading = null;
        if (ok && typeof root.Peer === 'function') { done(); return; }
        el.remove();
        fail(new Error('peerjs'));
      }
      el.src = LIB_URL; el.integrity = LIB_SRI; el.crossOrigin = 'anonymous'; el.async = true;
      el.onload = function () { end(true); };
      el.onerror = function () { end(false); };
      document.head.appendChild(el);
    });
    return loading;
  }
  // PeerJS のエラー → このゲームの失敗の種類
  function kindOf(err) {
    const t = err && err.type;
    if (t === 'browser-incompatible') return 'unsupported';
    if (t === 'peer-unavailable') return 'notfound';
    if (t === 'unavailable-id') return 'taken';
    if (t === 'webrtc' || t === 'negotiation-failed') return 'p2p';
    return 'server';
  }

  // ---------- つながった相手との送受信 ----------
  function wrap(conn) {
    const w = { closed: false, onMessage: null, onClose: null };
    let lastAt = 0, second = 0, count = 0;
    conn.on('data', function (data) {
      const now = Math.floor(Date.now() / 1000);
      if (now !== second) { second = now; count = 0; }
      if (w.closed || ++count > MESSAGES_PER_SEC) return;
      const msg = Proto.validate(data);
      if (msg && w.onMessage) w.onMessage(msg);
    });
    function lost() { if (w.closed) return; w.closed = true; if (w.onClose) w.onClose(); }
    conn.on('close', lost);
    conn.on('error', lost);
    conn.on('iceStateChanged', function (st) { if (st === 'failed' || st === 'closed') lost(); });
    function raw(msg) { try { if (conn.open) conn.send(msg); } catch (e) { /* 送れなければ、切断の扱いに任せる */ } }
    w.send = function (msg) {
      if (w.closed) return;
      if (!netsim) { raw(msg); return; }
      if (Proto.LOSSY[msg.t] && Math.random() * 100 < netsim.loss) return;
      const now = Date.now();
      lastAt = Math.max(now + netsim.lat + Math.random() * netsim.jitter, lastAt);   // 順番は守る
      root.setTimeout(function () { if (!w.closed) raw(msg); }, lastAt - now);
    };
    w.close = function () { if (w.closed) return; w.closed = true; try { conn.close(); } catch (e) { /* もう閉じている */ } };
    return w;
  }
  function destroyPeer(peer) { if (peer) try { peer.destroy(); } catch (e) { /* もう閉じている */ } }

  // ---------- 部屋を作る ----------
  // on: { open(code), join(link), fail(kind), server(ok), missed() }
  function host(on) {
    const h = { dead: false, code: '', peer: null, close: close };
    let tries = 0, opened = false, openTimer = 0, backTimer = 0;
    function close() { h.dead = true; root.clearTimeout(openTimer); root.clearTimeout(backTimer); destroyPeer(h.peer); }
    function fail(kind) { if (h.dead) return; close(); on.fail(kind); }
    function create() {
      tries++;
      let peer;
      try { h.code = Codes.random(); peer = h.peer = new root.Peer(C.PEER_ID_PREFIX + h.code, peerOptions()); } catch (e) { root.setTimeout(function () { fail('unsupported'); }, 0); return; }
      openTimer = root.setTimeout(function () { if (!opened) fail('server'); }, C.SERVER_TIMEOUT_MS);
      peer.on('open', function () {
        if (h.dead || peer !== h.peer) return;
        root.clearTimeout(openTimer);
        if (opened) on.server(true); else { opened = true; on.open(h.code); }
      });
      peer.on('connection', function (conn) {
        if (h.dead) { try { conn.close(); } catch (e) { /* 閉じるだけ */ } return; }
        let ok = false;
        const timer = root.setTimeout(function () { if (ok || h.dead) return; try { conn.close(); } catch (e) { /* 閉じるだけ */ } on.missed(); }, C.CONNECT_TIMEOUT_MS);
        conn.on('open', function () { ok = true; root.clearTimeout(timer); if (!h.dead) on.join(wrap(conn)); });
      });
      peer.on('disconnected', function () {          // サーバーと切れても、つながった相手とは話せる。部屋を見つけてもらうため、つなぎ直す
        if (h.dead || peer !== h.peer || !opened) return;
        on.server(false);
        root.clearTimeout(backTimer);
        backTimer = root.setTimeout(function () { if (!h.dead && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* 次の機会に */ } }, RECONNECT_MS);
      });
      peer.on('error', function (err) {
        if (h.dead || peer !== h.peer) return;
        const kind = kindOf(err);
        if (kind === 'taken' && !opened && tries < C.ROOM_RETRY) { root.clearTimeout(openTimer); destroyPeer(peer); create(); return; }
        if (opened) { if (kind === 'server') on.server(false); return; }
        fail(kind === 'taken' ? 'server' : kind);
      });
    }
    create();
    return h;
  }

  // ---------- 部屋に入る ----------
  // on: { join(link), fail(kind) }
  function join(code, on) {
    const j = { dead: false, close: close };
    let peer = null, ok = false, timer = 0;
    function close() { j.dead = true; root.clearTimeout(timer); destroyPeer(peer); }
    function fail(kind) { if (j.dead || ok) return; close(); on.fail(kind); }
    try { peer = new root.Peer(peerOptions()); } catch (e) { root.setTimeout(function () { fail('unsupported'); }, 0); return j; }
    timer = root.setTimeout(function () { fail('server'); }, C.SERVER_TIMEOUT_MS);
    peer.on('open', function () {
      if (j.dead || ok) return;
      root.clearTimeout(timer);
      timer = root.setTimeout(function () { fail('p2p'); }, C.CONNECT_TIMEOUT_MS);
      const conn = peer.connect(C.PEER_ID_PREFIX + code, CONNECT);
      if (!conn) { fail('server'); return; }
      conn.on('open', function () { if (j.dead) return; ok = true; root.clearTimeout(timer); on.join(wrap(conn)); });
      conn.on('error', function () { fail('p2p'); });
      conn.on('iceStateChanged', function (st) { if (st === 'failed') fail('p2p'); });
    });
    peer.on('error', function (err) { fail(kindOf(err)); });   // つながった後のサーバーの不調は気にしない
    return j;
  }

  TH.Net = { load: load, host: host, join: join, netsim: netsim };
})(window);
