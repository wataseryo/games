// はじけ鳳仙花 — 入力（キーボードと Pointer Events）。
// プレイ中は操作の意味（move / swap / soft / hardDrop / pause / mute）に、
// メニュー画面では（tap / menuMove / confirm / back / retry）に変換して main.js に渡す。
(function (root) {
  'use strict';

  // ===== 調整用の数値 =====
  const DAS_DELAY = 0.16;          // 押しっぱなしで連続移動が始まるまで（秒）
  const DAS_REPEAT = 0.055;        // 連続移動の間隔（秒）
  const DRAG_STEP = 30;            // 左右ドラッグで1マス動く距離（論理px）
  const TAP_MAX_MOVE = 12;         // これ以下の動きならタップ扱い（論理px）
  const TAP_MAX_TIME = 0.4;        // タップとみなす最長時間（秒）
  const FLICK_MIN_DY_ENDLESS = 45; // 下へはらう（一気に落とす）最小距離: とことん
  const FLICK_MIN_DY_ZEN = 60;     // 下へはらう（置く）最小距離: じっくり系（誤って置かないよう長め）
  const FLICK_MAX_TIME = 0.28;     // 下へはらうの最長時間
  const SOFT_START_DY = 36;        // 下へ押さえたまま、で速く落とし始める距離

  // handlers:
  //   anyInput() / isGameInput() / softEnabled()
  //   プレイ中: move(d) swap() soft(on) hardDrop() pause() mute() button(x, y) → 押したら true
  //   メニュー: tap(x, y) menuMove(d) confirm() back() retry() pKey()
  function createInput(canvas, toLogical, handlers) {
    let heldDir = 0, dasT = 0, dasStarted = false;
    let gesture = null;
    let flickMinDy = FLICK_MIN_DY_ENDLESS;
    // 押されている最中のキー。画面が切り替わった時に押されていたキーは「古い」印を付け、離すまで無視する
    const heldKeys = new Set();
    const staleKeys = new Set();
    // コピー欄（textarea）にフォーカスがあっても効かせるキー
    const TEXTAREA_KEYS = { Enter: 1, NumpadEnter: 1, KeyR: 1, Escape: 1 };

    // ---- キーボード ----
    const PREVENT = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Space: 1 };
    function onKeyDown(e) {
      const inTextarea = e.target && e.target.tagName === 'TEXTAREA';
      if (inTextarea && !TEXTAREA_KEYS[e.code]) return;      // 結果コピー欄で文字を選んでいる時（Ctrl+C など）
      if (PREVENT[e.code] || inTextarea) e.preventDefault();
      handlers.anyInput();
      if (e.repeat || staleKeys.has(e.code)) return;         // 前の画面から押しっぱなしのキーは受け付けない
      heldKeys.add(e.code);
      if (e.code === 'KeyM') { handlers.mute(); return; }
      if (handlers.isGameInput()) gameKey(e.code);
      else menuKey(e.code);
    }

    function gameKey(code) {
      switch (code) {
        case 'ArrowLeft': case 'KeyA': startDir(-1); break;
        case 'ArrowRight': case 'KeyD': startDir(1); break;
        case 'ArrowUp': case 'KeyX': case 'KeyZ': case 'KeyW': handlers.swap(); break;
        case 'ArrowDown': case 'KeyS':
          if (handlers.softEnabled()) handlers.soft(true); else handlers.hardDrop(); // じっくり系は ↓ で置く
          break;
        case 'Space': handlers.hardDrop(); break;
        case 'KeyP': case 'Escape': handlers.pause(); break;
      }
    }

    function menuKey(code) {
      switch (code) {
        case 'ArrowUp': case 'KeyW': case 'ArrowLeft': case 'KeyA': handlers.menuMove(-1); break;
        case 'ArrowDown': case 'KeyS': case 'ArrowRight': case 'KeyD': handlers.menuMove(1); break;
        case 'Space': case 'Enter': case 'NumpadEnter': handlers.confirm(); break;
        case 'KeyR': handlers.retry(); break;
        case 'Escape': handlers.back(); break;
        case 'KeyP': handlers.pKey(); break;   // ポーズを解くだけ（結果画面などでは何もしない）
      }
    }

    function onKeyUp(e) {
      heldKeys.delete(e.code);
      staleKeys.delete(e.code);
      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': if (heldDir === -1) heldDir = 0; break;
        case 'ArrowRight': case 'KeyD': if (heldDir === 1) heldDir = 0; break;
        case 'ArrowDown': case 'KeyS': handlers.soft(false); break;
      }
    }
    function startDir(d) {
      heldDir = d; dasT = 0; dasStarted = false;
      handlers.move(d);
    }

    // 押しっぱなしの連続移動
    function update(dt) {
      if (!heldDir) return;
      if (!handlers.isGameInput()) { heldDir = 0; return; }
      dasT += dt;
      if (!dasStarted && dasT >= DAS_DELAY) { dasStarted = true; dasT = 0; handlers.move(heldDir); }
      else if (dasStarted && dasT >= DAS_REPEAT) { dasT -= DAS_REPEAT; handlers.move(heldDir); }
    }

    // ---- タッチ・マウス ----
    function onPointerDown(e) {
      e.preventDefault();
      handlers.anyInput();
      const p = toLogical(e.clientX, e.clientY);
      if (!handlers.isGameInput()) { handlers.tap(p.x, p.y); return; }
      if (handlers.button(p.x, p.y)) return;
      // マルチタッチ: 操作中の指があるあいだ、別の指は無視する（速く落とすが押されっぱなしにならないように）
      if (gesture) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 使えなくても続ける */ }
      gesture = { id: e.pointerId, x0: p.x, y0: p.y, anchorX: p.x, t0: performance.now(), moved: false, soft: false };
    }

    function onPointerMove(e) {
      if (!gesture || e.pointerId !== gesture.id) return;
      e.preventDefault();
      const p = toLogical(e.clientX, e.clientY);
      let dx = p.x - gesture.anchorX;
      while (dx >= DRAG_STEP) { handlers.move(1); gesture.anchorX += DRAG_STEP; dx -= DRAG_STEP; gesture.moved = true; }
      while (dx <= -DRAG_STEP) { handlers.move(-1); gesture.anchorX -= DRAG_STEP; dx += DRAG_STEP; gesture.moved = true; }
      if (!handlers.softEnabled()) return; // じっくり系は「押さえて速く」が無い
      const dy = p.y - gesture.y0;
      const wantSoft = dy > SOFT_START_DY && dy > Math.abs(p.x - gesture.x0);
      if (wantSoft !== gesture.soft) { gesture.soft = wantSoft; handlers.soft(wantSoft); }
    }

    function onPointerUp(e) {
      if (!gesture || e.pointerId !== gesture.id) return;
      e.preventDefault();
      const p = toLogical(e.clientX, e.clientY);
      const dx = p.x - gesture.x0, dy = p.y - gesture.y0;
      const dt = (performance.now() - gesture.t0) / 1000;
      if (gesture.soft) handlers.soft(false);
      if (!gesture.moved && Math.abs(dx) < TAP_MAX_MOVE && Math.abs(dy) < TAP_MAX_MOVE && dt < TAP_MAX_TIME) {
        handlers.swap();
      } else if (dy > flickMinDy && dt < FLICK_MAX_TIME && dy > Math.abs(dx) * 1.5) {
        handlers.hardDrop();
      }
      gesture = null;
    }

    function onPointerCancel(e) {
      if (!gesture || (e && e.pointerId !== gesture.id)) return;
      if (gesture.soft) handlers.soft(false);
      gesture = null;
    }

    // 画面が切り替わる時に呼ぶ。押しっぱなしの操作をすべて止め、押されているキーは離すまで無視する
    function reset() {
      heldDir = 0;
      if (gesture && gesture.soft) handlers.soft(false);
      gesture = null;
      heldKeys.forEach(k => staleKeys.add(k));
    }
    // ウィンドウからフォーカスが外れた時は keyup が来ないので、押されている記録ごと消す
    function onBlur() { reset(); heldKeys.clear(); staleKeys.clear(); }

    // じっくり系は下へはらう距離を長めにする
    function setFlickForMode(gravity) { flickMinDy = gravity ? FLICK_MIN_DY_ENDLESS : FLICK_MIN_DY_ZEN; }

    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('blur', onBlur);

    return { update: update, reset: reset, setFlickForMode: setFlickForMode };
  }

  root.HHInput = { createInput: createInput };
})(window);
