/*
 * input.js — キーボードとポインターの受け取り。
 * 試合の入力は「人ごとの列（1〜4）」として並べておき、main が 1 tick に1つずつ取り出す。
 * オンラインを足すときは、poll(person) の代わりに通信の入力を渡せばよい。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};

  // キー → [人, 列(1〜4)]
  const LANE_KEYS = {
    KeyA: [0, 1], KeyS: [0, 2], KeyD: [0, 3], KeyF: [0, 4],
    KeyJ: [1, 1], KeyK: [1, 2], KeyL: [1, 3], Semicolon: [1, 4]
  };
  const DIGITS = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 };   // 1人用だけ
  const KEEP_DEFAULT = /^(F\d+|Tab)$/;                             // ブラウザに任せるキー
  const QUEUE_MAX = 2;                                             // 同じ tick の2つ目は次の tick に回す

  const queues = [[], []];

  function push(person, lane) {
    if (queues[person].length < QUEUE_MAX) queues[person].push(lane);
  }
  function poll(person) { return queues[person].length ? queues[person].shift() : 0; }
  function clear() { queues[0].length = queues[1].length = 0; }

  // そのキーは誰のどの列か（1人用は全部 P1）。関係ないキーなら null
  function laneOfKey(code, solo) {
    const k = LANE_KEYS[code];
    if (k) return { person: solo ? 0 : k[0], lane: k[1] };
    if (solo && DIGITS[code]) return { person: 0, lane: DIGITS[code] };
    return null;
  }

  function typing(e) { return !!e.target && e.target.tagName === 'INPUT'; }   // 部屋コードを打っているところ

  // handlers: key(code), down(x, y, 種類), anyGesture(), hide(), show()
  function init(canvas, handlers) {
    root.addEventListener('keydown', function (e) {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || KEEP_DEFAULT.test(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      handlers.anyGesture();
      handlers.key(e.code);
    });
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      handlers.anyGesture();
      handlers.down(e.clientX, e.clientY, e.pointerType);   // 指ごとに1回ずつ届く。なぞっても増えない
    });
    root.addEventListener('pointerup', handlers.anyGesture);  // iOS は指を離した時に音が許される
    ['contextmenu', 'gesturestart', 'dblclick', 'selectstart'].forEach(function (t) {
      document.addEventListener(t, function (e) { if (!typing(e)) e.preventDefault(); });
    });
    document.addEventListener('touchmove', function (e) { if (!typing(e)) e.preventDefault(); }, { passive: false });
    document.addEventListener('visibilitychange', function () { if (document.hidden) handlers.hide(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) handlers.show(); });
    root.addEventListener('blur', handlers.hide);
    root.addEventListener('focus', handlers.show);
  }

  TH.Input = { init: init, push: push, poll: poll, clear: clear, laneOfKey: laneOfKey };
})(window);
