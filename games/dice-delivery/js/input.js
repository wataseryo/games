/*
 * input.js — キーボードとポインター（マウス・タッチ）の入力（design.md 4章）
 * 入力を「操作の名前」に変えて handler(action, arg) に渡すだけ。ゲームの判断は main.js が行う。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;

  var KEY_ACTIONS = {
    ArrowUp: ['roll', 0], KeyW: ['roll', 0],
    ArrowRight: ['roll', 1], KeyD: ['roll', 1],
    ArrowDown: ['roll', 2], KeyS: ['roll', 2],
    ArrowLeft: ['roll', 3], KeyA: ['roll', 3],
    KeyZ: ['undo'], Backspace: ['undo'],
    KeyR: ['reset'],
    KeyH: ['guide'],
    Enter: ['confirm'], Space: ['confirm'], NumpadEnter: ['confirm'],
    Escape: ['pause'],
    KeyM: ['mute']
  };

  // anykey（リプレイの早送りなど）にしないキー: 修飾キー単独・Tab・IME など
  var NOT_ANYKEY = { Shift: true, Control: true, Alt: true, Meta: true, CapsLock: true, Tab: true, OS: true,
    AltGraph: true, Fn: true, NumLock: true, ScrollLock: true, Process: true, Unidentified: true, Dead: true,
    ContextMenu: true, F5: true, F11: true, F12: true };

  var handler = function () {};
  var pointer = { id: -1, startX: 0, startY: 0, fired: false, moved: 0 };

  function isTextField(el) {
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function onKeyDown(e) {
    if (isTextField(e.target)) return; // 文字入力中はゲームのキー操作をすべて無効
    // Ctrl/Cmd/Alt つきはブラウザの操作（再読み込み・コピーなど）に任せる
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var map = KEY_ACTIONS[e.code] || KEY_ACTIONS[e.key];
    if (!map) {
      if (!NOT_ANYKEY[e.key] && !e.repeat) handler('anykey', e.key);
      return;
    }
    if (e.repeat) { e.preventDefault(); return; } // 押しっぱなしのリピートは無視
    // ボタンにフォーカスがあるときの Enter/Space はボタン自身に任せる（2重に反応させない）
    if (map[0] === 'confirm' && e.target && e.target.tagName === 'BUTTON') return;
    var handled = handler(map[0], map[1], e);
    if (handled !== false) e.preventDefault();
  }

  function localPos(e, el) {
    var r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e) {
    if (pointer.id !== -1) return; // 2本目以降の指は使わない
    if (e.pointerType === 'mouse' && e.button !== 0) return; // 右クリック・中クリックでは転がさない
    pointer.id = e.pointerId;
    var p = localPos(e, e.currentTarget);
    pointer.startX = p.x; pointer.startY = p.y;
    pointer.fired = false; pointer.moved = 0;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    e.preventDefault();
  }

  function onPointerMove(e) {
    var p = localPos(e, e.currentTarget);
    if (pointer.id === -1) {
      if (e.pointerType === 'mouse') handler('hover', p);
      return;
    }
    if (e.pointerId !== pointer.id) return;
    var dx = p.x - pointer.startX, dy = p.y - pointer.startY;
    var dist = Math.max(Math.abs(dx), Math.abs(dy));
    pointer.moved = Math.max(pointer.moved, dist);
    if (pointer.fired || dist < C.SWIPE_MIN_PX) return;
    var ax = Math.abs(dx), ay = Math.abs(dy);
    var big = Math.max(ax, ay), small = Math.min(ax, ay);
    if (small > 0 && big / small < C.SWIPE_AXIS_RATIO) return; // 斜めすぎる
    pointer.fired = true; // 1回のタッチで1手だけ。指を離す前に確定する
    var dir = ax > ay ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    handler('roll', dir);
  }

  function onPointerUp(e) {
    if (e.pointerId !== pointer.id) return;
    if (!pointer.fired && pointer.moved <= C.TAP_MAX_MOVE_PX) {
      handler('tap', localPos(e, e.currentTarget));
    }
    resetPointer();
  }

  function resetPointer() { pointer.id = -1; pointer.fired = false; pointer.moved = 0; }

  function attach(canvas, fn) {
    handler = fn;
    root.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', function (e) { if (e.pointerId === pointer.id) resetPointer(); });
    // 捕捉が外れたとき（別の窓に移った・要素が消えたなど）も、指の状態を戻す
    canvas.addEventListener('lostpointercapture', function (e) { if (e.pointerId === pointer.id) resetPointer(); });
    canvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') handler('hover', null); });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  DD.Input = { attach: attach, isTextField: isTextField, resetPointer: resetPointer };
})(typeof window !== 'undefined' ? window : globalThis);
