/*
 * input.js — キーボードとタッチを「P1 / P2 の 上・中・下 を押した」に変える
 * 1 tick に1つずつ取り出す。同じ tick に2つ押されたら、2つ目は次の tick に回す。
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley;
  var KEYS = {
    KeyW: [0, 1], KeyS: [0, 2], KeyX: [0, 3],
    ArrowUp: [1, 1], ArrowLeft: [1, 2], ArrowRight: [1, 2], ArrowDown: [1, 3]
  };
  var QUEUE_MAX = 3;
  var queues = [[], []];
  var solo = false;       // 1人用：どちら側を押しても P1
  var onPress = null;

  function push(side, value) {
    var p = solo ? 0 : side;
    if (queues[p].length < QUEUE_MAX) queues[p].push(value);
    if (onPress) onPress(side, value - 1);
  }
  function take(p) { return queues[p].length ? queues[p].shift() : 0; }
  function clear() { queues[0].length = 0; queues[1].length = 0; }

  /** el: ボタンを描いている canvas。toLogical(e) は画面座標を {x, y} に、hit(pt) は {side, lane} か null を返す */
  function init(el, isPlaying, toLogical, hit) {
    root.addEventListener('keydown', function (e) {
      var k = KEYS[e.code];
      if (!k || !isPlaying()) return;
      e.preventDefault();
      if (!e.repeat) push(k[0], k[1]);
    });
    el.addEventListener('pointerdown', function (e) {
      if (!isPlaying() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      var h = hit(toLogical(e));
      if (h) push(h.side, h.lane + 1);
    });
  }

  SV.Input = {
    init: init, take: take, clear: clear,
    setSolo: function (v) { solo = v; }, setOnPress: function (f) { onPress = f; }
  };
})(window);
