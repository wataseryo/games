/*
 * リプレイ（design.md 8.1・9.3）
 * 物理は固定刻み・乱数は種つきなので、「開始時の種」と「毎ステップの2人の入力」があれば同じ結果を再現できる。
 * - 入力は 1/INPUT_QUANT 刻みの整数に丸める。本番も丸めた値で動かす（quantize を通す）
 * - 記録は入力が変わったステップだけ（1現場 90 秒でも数十KB以下）
 * - 証拠映像：記録した入力でワールドを頭から画面に出さずに進め、事故の 2.5 秒前から描画しながら再生する
 * DOM に触らないので Node のテストからも使う。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics;
  var Q = P.INPUT_QUANT;

  // 入力を丸める（その場で書きかえる）
  function quantize(inp) {
    var x = Math.round((inp.x || 0) * Q), y = Math.round((inp.y || 0) * Q);
    inp.x = x / Q; inp.y = y / Q; inp.lift = !!inp.lift; inp.letGo = !!inp.letGo;
    return inp;
  }

  // 記録を始める。level・モード・種を覚える
  function createRecorder(level, mode, seed) {
    return { levelId: level.id, level: level, mode: mode, seed: seed, frames: [], last: [999, 999, -1, 999, 999, -1], steps: 0 };
  }
  // ボタン：1＝よいしょ、2＝手を離す
  function buttons(inp) { return (inp.lift ? 1 : 0) | (inp.letGo ? 2 : 0); }
  // ステップを進める直前の入力を記録（quantize 済みのもの）
  function record(rec, stepNo, inputs) {
    var a = rec.last;
    var x0 = Math.round(inputs[0].x * Q), y0 = Math.round(inputs[0].y * Q), l0 = buttons(inputs[0]);
    var x1 = Math.round(inputs[1].x * Q), y1 = Math.round(inputs[1].y * Q), l1 = buttons(inputs[1]);
    if (x0 !== a[0] || y0 !== a[1] || l0 !== a[2] || x1 !== a[3] || y1 !== a[4] || l1 !== a[5]) {
      rec.frames.push([stepNo, x0, y0, l0, x1, y1, l1]);
      a[0] = x0; a[1] = y0; a[2] = l0; a[3] = x1; a[4] = y1; a[5] = l1;
    }
    rec.steps = stepNo;
  }

  // 記録から再生するワールドを作る
  function createPlayback(rec) {
    var w = Ph.createWorld(rec.level, { mode: rec.mode, seed: rec.seed });
    return { rec: rec, world: w, cursor: 0, inputs: [{ x: 0, y: 0, lift: false }, { x: 0, y: 0, lift: false }], events: [] };
  }
  // 1ステップ進める。onEvent(e) があればイベントを渡す
  function stepPlayback(pb, onEvent) {
    var w = pb.world, f = pb.rec.frames, next = w.stepNo + 1;
    while (pb.cursor < f.length && f[pb.cursor][0] <= next) {
      var r = f[pb.cursor++];
      pb.inputs[0].x = r[1] / Q; pb.inputs[0].y = r[2] / Q; pb.inputs[0].lift = !!(r[3] & 1); pb.inputs[0].letGo = !!(r[3] & 2);
      pb.inputs[1].x = r[4] / Q; pb.inputs[1].y = r[5] / Q; pb.inputs[1].lift = !!(r[6] & 1); pb.inputs[1].letGo = !!(r[6] & 2);
    }
    pb.events.length = 0;
    Ph.step(w, pb.inputs, pb.events);
    if (onEvent) for (var i = 0; i < pb.events.length; i++) onEvent(pb.events[i]);
  }
  // 画面に出さずに stepNo まで進める
  function fastForward(pb, stepNo, onEvent) {
    while (pb.world.stepNo < stepNo && pb.world.stepNo < pb.rec.steps) stepPlayback(pb, onEvent);
  }

  // 証拠映像の区間 [開始, 事故, 終わり] のステップ番号
  function clipRange(eventStep, pre, post) {
    var sps = Math.round(1 / P.PHYSICS_DT);
    return { from: Math.max(0, eventStep - Math.round((pre === undefined ? P.REPLAY_PRE : pre) * sps)), at: eventStep, to: eventStep + Math.round((post === undefined ? P.REPLAY_POST : post) * sps) };
  }

  // 請求書の明細ごとに「証拠」にする事故（その項目でいちばん高かった1件）を選ぶ
  function evidenceFor(bill, key) {
    var best = null;
    for (var i = 0; i < bill.log.length; i++) {
      var e = bill.log[i];
      if (e.key !== key) continue;
      if (!best || e.amount > best.amount) best = e;
    }
    return best;
  }
  // 本日のハイライト：いちばん高い事故
  function highlight(bill) {
    var best = null;
    for (var i = 0; i < bill.log.length; i++) if (bill.log[i].amount > 0 && (!best || bill.log[i].amount > best.amount)) best = bill.log[i];
    return best;
  }

  FM.Replay = {
    quantize: quantize, createRecorder: createRecorder, record: record,
    createPlayback: createPlayback, stepPlayback: stepPlayback, fastForward: fastForward,
    clipRange: clipRange, evidenceFor: evidenceFor, highlight: highlight
  };
})();
