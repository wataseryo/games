/*
 * input.js — キーボードとポインター（マウス・タッチ）の受け取り（design.md 5章・13.5）
 * ここでは「どのキー／どこが押された・離された」を main.js に伝えるだけ。
 * どのプレイヤーの押下にするかは main.js（routePress）が画面の向きとモードで決める。
 *
 * 入力の差し替え口（InputSource）:
 *   LatchSource(player) … 人の押下。押した瞬間に latch を立て、次の tick の始めに読んで下ろす
 *   CpuSource            … cpu.js
 *   ReplaySource(log)    … 入力ログの再生
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};

  // ゲームで使うキー（ブラウザの既定動作＝スクロールなどを止める）
  var GAME_KEYS = {
    Space: true, KeyA: true, KeyZ: true, ArrowRight: true, ArrowLeft: true, ArrowUp: true, ArrowDown: true,
    Numpad0: true, Enter: true, NumpadEnter: true, Escape: true, KeyP: true, KeyM: true
  };

  var handlers = null;
  var keyDownAt = {};          // code → 押し始めた時刻（長押しの判定用）
  var latch = [false, false];  // プレイヤーごとの「押した」

  function isTextField(el) {
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  // 画面の札（#screen）の中のボタンにフォーカスがあるときの Enter / Space は、ブラウザの既定（そのボタンを押す）に任せる
  //（右上の ♪・ポーズのボタンは除く。試合中の Space が「ミュート」にならないように）
  var CONFIRM_KEYS = { Enter: true, NumpadEnter: true, Space: true };
  function isMenuButtonFocus(el) {
    return !!el && el.tagName === 'BUTTON' && !el.disabled && !!el.closest && !!el.closest('#screen');
  }

  function onKeyDown(e) {
    if (isTextField(e.target)) return;               // 部屋コードの入力中はゲームのキー操作を無効
    if (e.ctrlKey || e.metaKey || e.altKey) return;  // ブラウザの操作に任せる
    if (CONFIRM_KEYS[e.code] && isMenuButtonFocus(e.target) && (!handlers.allowNativeConfirm || handlers.allowNativeConfirm())) return;
    if (GAME_KEYS[e.code]) e.preventDefault();
    if (e.repeat) return;                            // 押しっぱなしのリピートは無視
    keyDownAt[e.code] = now();
    if (handlers) handlers.keyDown(e.code, e);
  }
  function onKeyUp(e) {
    var held = keyDownAt[e.code] !== undefined ? now() - keyDownAt[e.code] : 0;
    delete keyDownAt[e.code];
    if (isTextField(e.target)) return;
    if (handlers && handlers.keyUp) handlers.keyUp(e.code, held, e);
  }
  function isKeyDown(code) { return keyDownAt[code] !== undefined; }
  function keyHeldMs(code) { return keyDownAt[code] !== undefined ? now() - keyDownAt[code] : 0; }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (handlers) handlers.pointerDown({ id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType }, e);
    e.preventDefault();
  }
  function onPointerEnd(e) {
    if (handlers && handlers.pointerUp) handlers.pointerUp({ id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, cancel: e.type === 'pointercancel' }, e);
  }

  function now() { return root.performance && performance.now ? performance.now() : Date.now(); }

  function init(canvas, h) {
    handlers = h;
    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointerup', onPointerEnd);
    root.addEventListener('pointercancel', onPointerEnd);
    // 長押しメニュー・右クリックメニュー・ダブルタップ拡大・ピンチを止める（部屋コードの入力欄は除く）
    root.addEventListener('contextmenu', function (e) { if (!isTextField(e.target)) e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('dblclick', function (e) { if (!isTextField(e.target)) e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', function (e) {
      if (!isTextField(e.target) && !(e.target.closest && e.target.closest('.scrollable'))) e.preventDefault();
    }, { passive: false });
    // フォーカスが外れたらキーの押しっぱなし状態を捨てる（戻ったときに長押し扱いにしない）
    root.addEventListener('blur', function () { keyDownAt = {}; });
  }

  // ---- InputSource ----
  function setLatch(p) { latch[p] = true; }
  function clearLatches() { latch[0] = false; latch[1] = false; }

  function LatchSource(player) { this.player = player; }
  LatchSource.prototype.poll = function () {
    var v = latch[this.player] ? 1 : 0;
    latch[this.player] = false;
    return v;
  };

  function ReplaySource(log, player) { this.log = log; this.player = player; }
  ReplaySource.prototype.poll = function (tick) {
    var row = this.log[tick];
    return row ? row[this.player] | 0 : 0;
  };

  KS.Input = {
    init: init, isKeyDown: isKeyDown, keyHeldMs: keyHeldMs, isTextField: isTextField,
    setLatch: setLatch, clearLatches: clearLatches,
    LatchSource: LatchSource, ReplaySource: ReplaySource, now: now
  };
})(typeof window !== 'undefined' ? window : globalThis);
