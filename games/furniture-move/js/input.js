/*
 * 入力（design.md 6章、13.4）
 * - キーボード：event.code で押下状態を持つ（ShiftLeft と ShiftRight を区別するため）
 * - タッチ：Pointer Events の pointerId で指を追う。横向きの画面を左右に分け、
 *   自分の側で最初に触れた指＝スティック、よいしょボタン or 2本目の指＝持ち上げ
 * - ドアのある現場だけ：Q（前田）／.（後藤）の長押し、またはよいしょの上の「手」ボタンで、荷物から手を離す
 * - 毎フレーム FM.Input.read(i) で {x, y, lift, letGo} を読む
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P;

  var KEYMAP = {
    duo: [
      { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], lift: ['Space', 'ShiftLeft'], letGo: ['KeyQ'] },
      { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], lift: ['ShiftRight', 'Enter', 'NumpadEnter', 'Slash', 'Numpad0'], letGo: ['Period', 'NumpadDecimal'] }
    ],
    solo: [
      { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
        lift: ['Space', 'ShiftLeft', 'ShiftRight', 'Enter', 'NumpadEnter'], letGo: ['KeyQ', 'Period'] }
    ]
  };
  KEYMAP.dual = KEYMAP.duo;
  // ブラウザのスクロールなどを止めるキー
  var BLOCK_KEYS = { Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Slash: 1, Enter: 1 };

  var keys = {};
  var mode = 'duo';
  var hoist = false;                // 吊り上げ：前田は上下だけ、後藤は左右だけ
  var letGoVisible = false;         // 手を離すボタンを出すか（ドアのある現場だけ）
  var touchLetGo = [false, false];
  var liftVisible = false;          // よいしょボタンを出すか（持ち上げのあるレベルだけ）
  var touchUsed = false;
  var pointers = {};                // pointerId → { player, role, cx, cy, x, y }
  var sticks = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  var touchLift = [false, false];
  // よいしょ：一度持ち上がったら、キーを離しても持ち上げたまま。もう一度押すと下ろす。
  // （押したまま動くと、同時押しが多すぎて矢印が届かないキーボードがあるため）
  var TAP_MS = 280;                 // これより短く離したら「ポンと押した」
  var JOIN_MS = 900;                // 相方がポンと押して待っているときは、これより短く離しても「ポンと押した」あつかい（うっかり落とさない）
  var itemLifted = false;           // いま荷物が持ち上がっているか
  var liftedAt = 0;
  var LIFT_GRACE_MS = 500;          // 持ち上がった直後の一押しは「せーの」のずれとみなし、下ろさない
  var LATCH_WAIT_MS = 2500;         // 相方が合わせないまま、これだけたったらあきらめる
  var latch = [newLatch(), newLatch()];
  var onAnyInput = null;            // 最初の操作（音の開始など）

  function init(canvas, anyInputCallback) {
    onAnyInput = anyInputCallback;
    window.addEventListener('keydown', function (e) {
      if (isTyping(e)) return;                     // 名前の入力中はゲームの操作にしない
      clearStuckShift(e);
      if (BLOCK_KEYS[e.code] && isGameKeyTarget(e)) e.preventDefault();
      if (!(e.repeat && e.code === 'KeyR')) keys[e.code] = true;   // R の押しっぱなしで、やり直しが続かないように
      if (onAnyInput) onAnyInput(e);
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; clearStuckShift(e); });
    window.addEventListener('blur', clearAll);

    canvas.addEventListener('pointerdown', onDown, { passive: false });
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp, { passive: false });
    window.addEventListener('pointercancel', onUp, { passive: false });
    // 長押しメニュー・ダブルタップ拡大・ピンチを止める
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('touchmove', function (e) { if (e.target === canvas) e.preventDefault(); }, { passive: false });
  }
  // ボタンにフォーカスがあるときの Enter / Space はボタンを押す動作に任せる
  function isGameKeyTarget(e) {
    var t = e.target;
    return !(t && (t.tagName === 'BUTTON' || t.tagName === 'INPUT')) || (e.code !== 'Enter' && e.code !== 'Space');
  }

  function isTyping(e) { return !!(e.target && e.target.tagName === 'INPUT'); }

  // Windows では左右の Shift を一緒に押すと、片方の「離した」が届かない。Shift が全部離れていたら、両方離したことにする
  function clearStuckShift(e) { if (!e.shiftKey && (e.type === 'keyup' || e.code.indexOf('Shift') !== 0)) keys.ShiftLeft = keys.ShiftRight = false; }

  function newLatch() { return { raw: false, on: false, skip: false, at: 0, since: 0, quiet: 0 }; }
  function resetLatch() { itemLifted = false; latch = [newLatch(), newLatch()]; }
  // 荷物が下りた・落ちたとき。持ち上げたままをやめる
  function unlatch() { latch[0].on = latch[1].on = false; }
  // 相方が合わせてくれないまま時間がたったら、やめる
  function checkLatch(lifted) {
    var now = performance.now();
    if (lifted && !itemLifted) liftedAt = now;
    itemLifted = lifted;
    for (var i = 0; i < 2; i++) {
      if (lifted) latch[i].since = now;
      else if (latch[i].on && now - latch[i].since > LATCH_WAIT_MS) latch[i].on = false;
    }
  }
  function applyLatch(player, raw) {
    var l = latch[player], now = performance.now();
    if (raw && !l.raw) {
      var lower = l.on && itemLifted && now - liftedAt > LIFT_GRACE_MS;               // 持ち上げたままの時に押す＝下ろす（まだ持ち上がっていなければ、押し直し）
      l.at = now; l.skip = lower || now < l.quiet; l.on = false;
      if (lower) { unlatch(); latch[1 - player].quiet = now + 600; latch[1 - player].skip = true; }   // ふたり一緒に下ろす。少しおくれた相方の一押しは数えない
    } else if (!raw && l.raw) {
      if (!l.skip && (itemLifted || now - l.at < (latch[1 - player].on ? JOIN_MS : TAP_MS))) { l.on = true; l.since = now; }
      l.skip = false;
    }
    l.raw = raw;
    return l.on || (raw && !l.skip);
  }

  function clearAll() {
    keys = {};
    resetLatch();
    pointers = {};
    sticks[0].x = sticks[0].y = sticks[1].x = sticks[1].y = 0;
    touchLift[0] = touchLift[1] = touchLetGo[0] = touchLetGo[1] = false;
  }

  function setMode(m, showLift, isHoist, showLetGo) {
    mode = m; liftVisible = !!showLift; hoist = !!isHoist; letGoVisible = !!showLetGo;
    pointers = {};
    resetLatch();
    touchLift[0] = touchLift[1] = touchLetGo[0] = touchLetGo[1] = false;
  }

  // --- タッチ ---
  function liftButtonCenter(player) {
    var r = P.LIFT_BUTTON_SIZE / 2, m = 22;
    var w = window.innerWidth, h = window.innerHeight;
    if (mode === 'solo') return { x: w - m - r, y: h - m - r, r: r };
    return player === 0 ? { x: m + r, y: h - m - r, r: r } : { x: w - m - r, y: h - m - r, r: r };
  }
  // 手を離すボタン：よいしょボタンの上
  function letGoButtonCenter(player) {
    var b = liftButtonCenter(player);
    return { x: b.x, y: b.y - b.r - LET_GO_GAP - LET_GO_R, r: LET_GO_R };
  }
  var LET_GO_R = 30, LET_GO_GAP = 20;
  function inCircle(e, b, margin) { var dx = e.clientX - b.x, dy = e.clientY - b.y; return dx * dx + dy * dy <= (b.r + margin) * (b.r + margin); }
  function playerForX(x) {
    if (mode === 'solo') return 0;
    return x < window.innerWidth / 2 ? 0 : 1;
  }
  function hasRole(player, role) {
    for (var id in pointers) if (pointers[id].player === player && pointers[id].role === role) return true;
    return false;
  }

  function onDown(e) {
    if (e.pointerType === 'mouse') return;         // マウスはメニュー操作だけ
    e.preventDefault();
    touchUsed = true;
    if (onAnyInput) onAnyInput(e);
    var player = playerForX(e.clientX), role = 'stick';
    if (liftVisible && !(hoist && player === 1) && inCircle(e, liftButtonCenter(player), 12)) role = 'lift';
    else if (letGoVisible && inCircle(e, letGoButtonCenter(player), 6)) role = 'letGo';
    if (role === 'stick' && hasRole(player, 'stick')) role = 'lift';   // 2本目の指＝持ち上げ
    pointers[e.pointerId] = { player: player, role: role, cx: e.clientX, cy: e.clientY, x: e.clientX, y: e.clientY };
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    refreshTouch();
  }
  function onMove(e) {
    var p = pointers[e.pointerId];
    if (!p) return;
    e.preventDefault();
    p.x = e.clientX; p.y = e.clientY;
    refreshTouch();
  }
  function onUp(e) {
    if (!pointers[e.pointerId]) return;
    delete pointers[e.pointerId];
    refreshTouch();
  }

  function refreshTouch() {
    sticks[0].x = sticks[0].y = sticks[1].x = sticks[1].y = 0;
    touchLift[0] = touchLift[1] = touchLetGo[0] = touchLetGo[1] = false;
    for (var id in pointers) {
      var p = pointers[id];
      if (p.role === 'lift') { touchLift[p.player] = true; continue; }
      if (p.role === 'letGo') { touchLetGo[p.player] = true; continue; }
      var dx = (p.x - p.cx) / P.STICK_RADIUS, dy = (p.y - p.cy) / P.STICK_RADIUS;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len < P.STICK_DEADZONE) { dx = 0; dy = 0; }
      else if (len > 1) { dx /= len; dy /= len; }
      sticks[p.player].x = dx; sticks[p.player].y = dy;
    }
  }

  // --- 読み取り ---
  function anyKey(list) {
    for (var i = 0; i < list.length; i++) if (keys[list[i]]) return true;
    return false;
  }
  function read(player, out) {
    out = out || { x: 0, y: 0, lift: false };
    var map = KEYMAP[mode][player];
    var x = 0, y = 0, lift = false, letGo = false;
    if (map) {
      if (anyKey(map.left)) x -= 1;
      if (anyKey(map.right)) x += 1;
      if (anyKey(map.up)) y -= 1;
      if (anyKey(map.down)) y += 1;
      lift = anyKey(map.lift);
      letGo = letGoVisible && anyKey(map.letGo);
    }
    if (sticks[player].x || sticks[player].y) { x = sticks[player].x; y = sticks[player].y; }
    var len = Math.sqrt(x * x + y * y);
    if (len > 1) { x /= len; y /= len; }
    out.x = x; out.y = y; out.lift = lift || touchLift[player];
    out.letGo = letGo || touchLetGo[player];
    readPad(player, out);
    if (!hoist) out.lift = applyLatch(player, out.lift);
    if (hoist) { if (player === 0) out.x = 0; else { out.y = 0; out.lift = false; } }
    return out;
  }

  // ゲームパッド：1台目＝前田、2台目＝後藤。左スティックか十字キーで移動、A で持ち上げ、B 長押しで手を離す
  function readPad(player, out) {
    if (!navigator.getGamepads) return;
    var pads;
    try { pads = navigator.getGamepads(); } catch (e) { return; }
    var n = 0, pad = null;
    for (var i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected && n++ === player) { pad = pads[i]; break; }
    if (!pad) return;
    var b = pad.buttons, dead = 0.25;
    var x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    if (Math.sqrt(x * x + y * y) < dead) { x = y = 0; }
    if (b[14] && b[14].pressed) x = -1; if (b[15] && b[15].pressed) x = 1;
    if (b[12] && b[12].pressed) y = -1; if (b[13] && b[13].pressed) y = 1;
    if (x || y) { var l = Math.max(1, Math.sqrt(x * x + y * y)); out.x = x / l; out.y = y / l; }
    if (b[0] && b[0].pressed) out.lift = true;
    if (b[1] && b[1].pressed && letGoVisible) out.letGo = true;
  }

  // 描画用：いま出ているスティック（CSS px）
  function activeSticks() {
    var list = [];
    for (var id in pointers) {
      var p = pointers[id];
      if (p.role === 'stick') list.push(p);
    }
    return list;
  }

  function pressedKeyList() {
    var l = [];
    for (var k in keys) if (keys[k]) l.push(k);
    return l;
  }

  FM.Input = {
    init: init, setMode: setMode, isTyping: isTyping, read: read, unlatch: unlatch, checkLatch: checkLatch, clearAll: clearAll,
    isDown: function (code) { return !!keys[code]; },
    activeSticks: activeSticks, liftButtonCenter: liftButtonCenter, pressedKeyList: pressedKeyList,
    get touchUsed() { return touchUsed; },
    get liftVisible() { return liftVisible; },
    letGoButtonCenter: letGoButtonCenter,
    get letGoVisible() { return letGoVisible; },
    touchLift: touchLift, touchLetGo: touchLetGo
  };
})();
