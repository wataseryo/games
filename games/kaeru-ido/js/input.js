/*
 * input.js — キーボードとポインターを「1 tick に1人1つの数」（押した・離した・取り消し）に変える
 * 変化の瞬間だけを列に積み、sim が 1 tick に1つずつ取り出す。
 */
(function (root) {
  'use strict';
  var KI = root.KI, IN = KI.IN;
  var MAX_QUEUE = 8;
  var queue = [[], []], holds = {};      // holds: キーやポインターの id → プレイヤー
  var hooks = { routeKey: null, routePointer: null, key: null };

  function holding(p) { for (var k in holds) if (holds[k] === p) return true; return false; }
  function push(p, code) { if (queue[p].length < MAX_QUEUE || code !== IN.PRESS) queue[p].push(code); }

  function press(id, p) {
    if (p < 0 || holds[id] !== undefined) return;
    var already = holding(p);
    holds[id] = p;
    if (!already) push(p, IN.PRESS);
  }
  function release(id, code) {
    var p = holds[id];
    if (p === undefined) return;
    delete holds[id];
    if (!holding(p)) push(p, code);
  }
  // 途中でやめる（ポーズ・タブ切り替えなど）。投げずに取り消す
  function cancelAll() { for (var k in holds) release(k, IN.CANCEL); }
  function clear() { holds = {}; queue[0].length = queue[1].length = 0; }
  function take(p) { return queue[p].length ? queue[p].shift() : IN.NONE; }

  function isField(el) { return !!el && el.tagName === 'INPUT'; }
  function onKeyDown(e) {
    if (isField(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    var p = hooks.routeKey(e.code);
    if (p >= 0 || e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
    if (e.repeat) return;
    if (hooks.key(e.code, e)) { e.preventDefault(); return; }
    if (p >= 0) press('k' + e.code, p);
  }
  function onPointerMove(e) {
    var out = e.clientX < 0 || e.clientY < 0 || e.clientX >= root.innerWidth || e.clientY >= root.innerHeight;
    if (out) release('p' + e.pointerId, IN.CANCEL);      // 画面の外へずれたら取り消し
  }

  function init(canvas, h) {
    hooks = h;
    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('keyup', function (e) { release('k' + e.code, IN.RELEASE); });
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      press('p' + e.pointerId, hooks.routePointer(e.clientX));
    });
    root.addEventListener('pointerup', function (e) { release('p' + e.pointerId, IN.RELEASE); });
    root.addEventListener('pointercancel', function (e) { release('p' + e.pointerId, IN.CANCEL); });
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('blur', cancelAll);
    root.addEventListener('contextmenu', function (e) { if (!isField(e.target)) e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); });
    document.addEventListener('touchmove', function (e) {
      if (!(e.target.closest && e.target.closest('.panel'))) e.preventDefault();
    }, { passive: false });
  }

  KI.Input = { init: init, take: take, clear: clear, cancelAll: cancelAll, holding: holding };
})(window);
