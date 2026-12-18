/*
 * game.js — 1問ぶんのプレイの進行（転がす・戻す・やり直し・入力バッファ・クリア判定）
 * モード（ステージ・タイムアタック等）には依存しない。ルールは Board.tryRoll だけを使う。
 *
 * 論理状態（die.x, die.y, die.o）はアニメーションの「開始時」に確定させ、
 * アニメーションは見た目だけ（design.md 13章）。
 * 効果音・粒子などは hooks（main.js が用意）を通して呼ぶ。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var Board = DD.Board;
  var Dice = DD.Dice;

  var NOOP_HOOKS = {
    onMove: function () {}, onBump: function () {}, onFall: function () {}, onUndo: function () {},
    onLand: function () {}, onClearInput: function () {}, onClearLanded: function () {}
  };

  function create(puzzle, hooks) {
    var g = {
      puzzle: puzzle,
      hooks: hooks || NOOP_HOOKS,
      die: { x: 0, y: 0, o: 0, anim: null, landAt: -1e9, breathe: true },
      history: [],
      boardMoves: 0, undoCount: 0, fallCount: 0,
      queued: null,
      cleared: false,
      trail: []
    };
    reset(g);
    return g;
  }

  function reset(g) {
    var s = g.puzzle.start;
    g.die.x = s.x; g.die.y = s.y; g.die.o = s.o;
    g.die.anim = null; g.die.landAt = -1e9;
    g.history.length = 0;
    g.boardMoves = 0; g.undoCount = 0; g.fallCount = 0;
    g.queued = null;
    g.cleared = false;
    g.trail = [{ x: s.x, y: s.y }];
  }

  // 画面に出す「評価手数」（design.md 3.6）
  function evalMoves(g) {
    return g.boardMoves + g.undoCount * C.UNDO_PENALTY + g.fallCount * C.FALL_PENALTY;
  }

  function isAnimating(g, now) {
    var a = g.die.anim;
    return !!a && now < a.start + a.dur;
  }

  function startAnim(g, kind, dir, dur, now) {
    g.die.anim = { kind: kind, dir: dir, start: now, dur: dur, x: g.die.x, y: g.die.y, o: g.die.o };
  }

  // 転がす入力。アニメーション中なら1つだけためる（新しい入力で上書き）
  function requestRoll(g, dir, now) {
    if (g.cleared) return false;
    if (isAnimating(g, now)) { g.queued = { kind: 'roll', dir: dir }; return true; }
    doRoll(g, dir, now);
    return true;
  }

  function requestUndo(g, now) {
    if (g.cleared) return false;
    if (isAnimating(g, now)) { g.queued = { kind: 'undo' }; return true; }
    return doUndo(g, now);
  }

  function doRoll(g, dir, now) {
    var r = Board.tryRoll(g.puzzle, g.die, dir);
    if (r.result === 'blocked') {
      startAnim(g, 'bump', dir, C.BUMP_MS, now);
      g.hooks.onBump(g, dir, now);
      return r.result;
    }
    if (r.result === 'fall') {
      startAnim(g, 'fall', dir, C.FALL_MS, now);
      g.fallCount++;
      g.hooks.onFall(g, dir, now, r.x, r.y);
      return r.result;
    }
    startAnim(g, 'roll', dir, C.ROLL_MS, now);
    g.history.push({ x: g.die.x, y: g.die.y, o: g.die.o, dir: dir });
    g.die.x = r.x; g.die.y = r.y; g.die.o = r.o;
    g.boardMoves++;
    g.trail.push({ x: r.x, y: r.y });
    g.hooks.onMove(g, dir, now);
    if (Board.isGoalReached(g.puzzle, r.x, r.y, r.o)) {
      g.cleared = true;
      g.queued = null; // クリアした瞬間以降の移動入力は捨てる
      g.hooks.onClearInput(g, now);
    }
    return r.result;
  }

  // 1手戻す: 逆方向に転がる見た目。盤上の手数 −1、戻し回数 +1
  function doUndo(g, now) {
    var prev = g.history.pop();
    if (!prev) return false;
    var back = (prev.dir + 2) % 4;
    g.die.anim = { kind: 'roll', dir: back, start: now, dur: C.UNDO_MS, x: g.die.x, y: g.die.y, o: g.die.o };
    g.die.x = prev.x; g.die.y = prev.y; g.die.o = prev.o;
    g.boardMoves--;
    g.undoCount++;
    g.hooks.onUndo(g, back, now);
    return true;
  }

  // 毎フレーム呼ぶ。アニメーションが終わったら着地処理とバッファの実行
  function update(g, now) {
    var a = g.die.anim;
    if (!a || now < a.start + a.dur) return;
    g.die.anim = null;
    if (a.kind === 'roll') {
      g.die.landAt = now;
      g.hooks.onLand(g, now);
      if (g.cleared) { g.hooks.onClearLanded(g, now); return; }
    }
    if (a.kind === 'hop') return;
    var q = g.queued;
    g.queued = null;
    if (q && !g.cleared) {
      if (q.kind === 'roll') doRoll(g, q.dir, now);
      else doUndo(g, now);
    }
  }

  // 方向の列を一気に適用する（最短手順の早送り用。アニメーションなし）
  function applyInstant(g, dirs) {
    for (var i = 0; i < dirs.length; i++) {
      var r = Board.tryRoll(g.puzzle, g.die, dirs[i]);
      if (r.result !== 'move') break;
      g.die.x = r.x; g.die.y = r.y; g.die.o = r.o;
      g.boardMoves++;
    }
    g.die.anim = null;
    g.queued = null;
  }

  function startHop(g, now, dur) {
    startAnim(g, 'hop', 0, dur, now);
  }

  // サイコロに隣り合うマスなら方向を返す。そうでなければ -1
  function dirToAdjacent(g, cell) {
    if (!cell) return -1;
    for (var d = 0; d < 4; d++) {
      if (g.die.x + C.DX[d] === cell.x && g.die.y + C.DY[d] === cell.y) return d;
    }
    return -1;
  }

  function topFace(g) { return Dice.TOP[g.die.o]; }

  DD.Game = {
    create: create, reset: reset, evalMoves: evalMoves, isAnimating: isAnimating,
    requestRoll: requestRoll, requestUndo: requestUndo, doRoll: doRoll, update: update,
    applyInstant: applyInstant, startHop: startHop, dirToAdjacent: dirToAdjacent, topFace: topFace
  };
})(typeof window !== 'undefined' ? window : globalThis);
