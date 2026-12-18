/*
 * input.js — マウス・キー・指を「手の目標（mm）とボタン」に変える。1人ぶんが slots[p]
 * マウス＝自分の手（画面の位置）/ 指＝トラックパッド式（動かした分だけ）/ キー＝一定の速さ
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C, Sim = MV.Sim, PH = C.PHASE;
  var FLICK_PX = 45, TAP_PX = 12, FLICK_MS = 180, SLIDE_WIDTH = 0.22, SLIDE_M = 2.0, FLICK_RANGE = 50 * Math.PI / 180;
  var MOUSE_EDGE = 0.92, MOUSE_Y = [1.75, 0.45], BLOCK_EDGE = 0.8, TOSS_EDGE = 1.0, KEY_AIM_SPEED = 3.2;
  var slots = [], solo = true, hooks = null;
  // [人, 動き]
  var KEYS = {
    KeyA: [0, 'l'], KeyD: [0, 'r'], KeyW: [0, 'u'], KeyS: [0, 'd'], Space: [0, 'act'],
    ArrowLeft: [1, 'l'], ArrowRight: [1, 'r'], ArrowUp: [1, 'u'], ArrowDown: [1, 'd'], Enter: [1, 'act'], NumpadEnter: [1, 'act']
  };

  function makeSlot() { return { dev: 'mouse', x: 0, y: 1, q: 0, btn: 0, keys: {}, mx: 0.5, my: 0.6, touch: null, seq: -1 }; }
  function reset(isSolo) { solo = isSolo; slots = [makeSlot(), makeSlot()]; }
  function slotFor(p) { return slots[solo ? 0 : p]; }

  /** 毎 tick の前に呼ぶ。out に {hx, hy, btn} を入れる */
  function sample(p, s, view, out, dt) {
    var t = slots[p], role = Sim.roleOf(s, p), q;
    if (!t) { out.hx = 0; out.hy = 1000; out.btn = 0; return out; }
    if (t.seq !== s.seq) {
      t.seq = s.seq;
      // 滞空の始めに、指・キーの手は中央へ。指は触れている所から測り直す
      if (s.phase === PH.HANG || s.phase === PH.SERVE) { if (t.dev !== 'mouse') { t.x = 0; t.y = 1; } t.q = 0; rebase(t); }
      if (s.phase === PH.SERVE) t.btn = 0;
    }
    if (t.dev === 'key') moveByKey(t, role, dt);
    var aiming = role === 'spike' || role === 'serve';
    if (aiming) {
      q = t.q;
      if (t.dev === 'mouse') q = role === 'spike' ? MV.Scene.netX(view, t.mx) / C.CROSS_X : (t.mx - 0.5) * 2.6;
      out.hx = Math.round(Sim.clamp(q, -1, 1) * 1000); out.hy = 1000;
    } else {
      var x = t.x, y = t.y;
      if (t.dev === 'mouse') {
        var nx = Sim.clamp((t.mx - 0.5) * 2 / MOUSE_EDGE, -1, 1);
        x = nx * (role === 'block' ? BLOCK_EDGE : role === 'toss' ? TOSS_EDGE : C.HAND_X); y = MOUSE_Y[0] + (MOUSE_Y[1] - MOUSE_Y[0]) * t.my;
      }
      if (role === 'toss') x = -x;      // 協力のトスは自分のコートを向くので、左右が逆になる
      out.hx = Math.round(x * 1000); out.hy = Math.round(y * 1000);
    }
    out.btn = t.btn | (t.dev === 'key' ? C.BTN.KBD : 0);
    t.btn = 0;
    return out;
  }
  function moveByKey(t, role, dt) {
    var k = t.keys, dx = (k.r ? 1 : 0) - (k.l ? 1 : 0), dy = (k.u ? 1 : 0) - (k.d ? 1 : 0);
    if (role === 'spike' || role === 'serve') { t.q = Sim.clamp(t.q + dx * KEY_AIM_SPEED * dt, -1, 1); return; }
    var sp = role === 'block' ? C.BLOCK_HAND_SPEED : C.HAND_SPEED, lim = role === 'block' ? C.BLOCK_X : C.HAND_X;
    if (dx && dy) sp *= 0.75;
    t.x = Sim.clamp(t.x + dx * sp * dt, -lim, lim); t.y = Sim.clamp(t.y + dy * sp * dt, C.HAND_Y_MIN, C.HAND_Y_MAX);
  }

  // ---- キー ----
  function onKey(e, down) {
    var k = KEYS[e.code];
    if (!k || !hooks.playing()) return;
    e.preventDefault();
    var p = solo ? 0 : k[0], t = slots[p], s = hooks.state();
    if (t.dev !== 'key') { if (down) { t.dev = 'key'; t.x = s.hand[p] ? s.hand[p][0] : 0; t.y = 1; } }
    if (k[1] !== 'act') { t.keys[k[1]] = down; return; }
    if (down && !e.repeat) t.btn |= t.keys.d && Sim.roleOf(s, p) === 'spike' ? C.BTN.FEINT : C.BTN.ACT;
  }

  // ---- マウス ----
  function mouseSlot() { return solo ? 0 : 1; }
  function onMouse(pt, e) {
    var p = mouseSlot(), t = slots[p], v = hooks.view(p);
    t.dev = 'mouse';
    t.mx = Sim.clamp((pt.x - v.lx) / v.lw, 0, 1); t.my = Sim.clamp(pt.y / v.lh, 0, 1);
    if (!e.down) return;
    if (e.button === 0) t.btn |= C.BTN.ACT;
    if (e.button === 2 && Sim.roleOf(hooks.state(), p) === 'spike') t.btn |= C.BTN.FEINT;
  }

  // ---- 指 ----
  function rebase(t) { if (t.touch) { t.touch.log = [[t.touch.x, t.touch.y, hooks.now()]]; t.touch.done = false; t.touch.start = t.touch.log[0]; } }
  function touchDown(pt) {
    var p = solo ? 0 : pt.x < hooks.width() / 2 ? 0 : 1, t = slots[p], s = hooks.state();
    if (Sim.canJump(s, p) && hooks.hitJump(p, pt)) t.btn |= C.BTN.ACT;   // そのまま指をすべらせれば、手も動く
    if (t.touch) return null;   // 2本目の指は使わない
    if (t.dev !== 'touch') { t.x = s.hand[p][0]; t.y = s.hand[p][1]; }
    t.dev = 'touch';
    t.touch = { x: pt.x, y: pt.y, px: pt.x, py: pt.y, log: [], start: null, done: false, p: p };
    rebase(t);
    return t;
  }
  function touchMove(t, pt) {
    var c = t.touch, p = c.p, s = hooks.state(), role = Sim.roleOf(s, p), v = hooks.view(p), now = hooks.now();
    c.x = pt.x; c.y = pt.y;
    if (role === 'spike' || role === 'serve') {
      c.log.push([pt.x, pt.y, now]);
      while (c.log.length > 1 && now - c.log[0][2] > FLICK_MS) c.log.shift();
      var dx = pt.x - c.log[0][0], dy = pt.y - c.log[0][1];
      if (!c.done && Math.hypot(dx, dy) * hooks.cssScale() >= FLICK_PX) flick(t, dx, dy);
    } else {
      var k = SLIDE_M / (v.lw * SLIDE_WIDTH * (v.lw > 600 ? 1 : 1.5));
      t.x = Sim.clamp(t.x + (pt.x - c.px) * k, -C.HAND_X, C.HAND_X); t.y = Sim.clamp(t.y - (pt.y - c.py) * k, C.HAND_Y_MIN, C.HAND_Y_MAX);
      if (role === 'block') t.x = Sim.clamp(t.x, -C.BLOCK_X, C.BLOCK_X);
      rebase(t);
    }
    c.px = pt.x; c.py = pt.y;
  }
  function flick(t, dx, dy) {
    t.touch.done = true;
    t.q = Sim.clamp(Math.atan2(dx, Math.abs(dy)) / FLICK_RANGE, -1, 1); t.btn |= C.BTN.ACT;
  }
  function touchUp(t) {
    var c = t.touch, p = c.p, s = hooks.state(), role = Sim.roleOf(s, p), v = hooks.view(p);
    if ((role === 'spike' || role === 'serve') && !c.done) {
      var dx = c.x - c.start[0], dy = c.y - c.start[1], d = Math.hypot(dx, dy) * hooks.cssScale();
      if (d >= TAP_PX) flick(t, dx, dy);
      else { t.q = Sim.clamp(((c.x - v.lx) / v.lw - 0.5) * 2.4, -1, 1); t.btn |= role === 'spike' ? C.BTN.FEINT : C.BTN.ACT; }
    }
    t.touch = null;
  }

  /** hooks = { el, playing, state, view(p), toLogical(e), width(), cssScale(), hitJump(p, pt), now() } */
  function init(h) {
    hooks = h;
    var owners = {};
    root.addEventListener('keydown', function (e) { onKey(e, true); });
    root.addEventListener('keyup', function (e) { onKey(e, false); });
    h.el.addEventListener('pointerdown', function (e) {
      if (!h.playing()) return;
      e.preventDefault();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      var pt = h.toLogical(e);
      if (e.pointerType === 'mouse') { pt.down = true; onMouse(pt, { down: true, button: e.button }); return; }
      var t = touchDown(pt); if (t) owners[e.pointerId] = t;
    });
    root.addEventListener('pointermove', function (e) {
      if (!h.playing()) return;
      if (e.pointerType === 'mouse') { onMouse(h.toLogical(e), { down: false }); return; }
      var t = owners[e.pointerId]; if (t && t.touch) touchMove(t, h.toLogical(e));
    });
    function up(e) { var t = owners[e.pointerId]; if (!t) return; delete owners[e.pointerId]; if (t.touch) { if (h.playing() && e.type === 'pointerup') touchUp(t); else t.touch = null; } }
    root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    root.addEventListener('blur', function () { slots.forEach(function (t) { t.keys = {}; }); });
  }
  /** ポーズなどで、押しっぱなしを忘れる */
  function clear() { slots.forEach(function (t) { t.btn = 0; t.keys = {}; t.touch = null; }); }

  MV.Input = { init: init, reset: reset, clear: clear, sample: sample, device: function (p) { return slots[p] ? slots[p].dev : 'mouse'; }, setDevice: function (p, d) { slots[p].dev = d; } };
})(window);
