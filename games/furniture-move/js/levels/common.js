/*
 * レベルデータの共通部品（design.md 4章・9.2）
 * 各章のファイル（ch1.js〜ch5.js）が FM.LEVELS.push(...) で現場を足す。
 * 座標はワールド 960×540 px。壁は軸平行の長方形。
 *
 * 現場の項目
 * - id: '1-1' / '2-EX' のような文字列、chapter: 章の番号、advanced: 上級、bigJob: 大仕事（連続搬入）
 * - item / start / goal / solution … 荷物1個の現場（試作と同じ書き方）
 * - items / starts / goals / solutions … 連続搬入（荷物2〜3個）。1個目を置くと壁になり、次の荷物が starts[i] に出る
 * - walls  … 壁（kind:'furniture' は家具として描くだけ、kind:'shoji' は障子＝破れる薄い壁）
 * - lows   … 低い障害物（持ち上げ中だけ荷物が通れる）
 * - stairs … 階段（down の向きへ滑り落ちる）。slope:true は坂道（弱い滑り・段キズなし）
 * - doors  … 閉まるドア [{x,y,w,h,hinge:'top'|'bottom'|'left'|'right'}]
 * - walkers … 通りかかる住人 [{path:[[x,y],...], speed, pause, delay, look}]
 * - dark   … 停電（描画だけ）
 * - hoist  … 吊り上げ（横から見た図）。js/hoist.js を参照
 * - props  … 花瓶 vase・植木鉢 pot・額縁 frame
 * - zones / labels … 床の色分け・文字（見た目だけ）
 * - solution … 荷物の姿勢の列（自動運転がなぞる）。tests/ で実際に通れることを確かめている。
 *     lift:true … そこから次の点までは持ち上げる / wait:秒 … そこで下ろして休む
 *     ride:true … エレベーターで上の階へ / door:番号 … そのドアが開くまで待つ
 *     walker:[番号, 距離] … その住人が離れるまで待つ / shoji:true … 障子を破って通る区間
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var PI = Math.PI;

  FM.LEVELS = FM.LEVELS || [];

  // 画面の外周（厚さ16）
  function frame() {
    return [
      { x: 0, y: 0, w: 960, h: 16 }, { x: 0, y: 524, w: 960, h: 16 },
      { x: 0, y: 0, w: 16, h: 540 }, { x: 944, y: 0, w: 16, h: 540 }
    ];
  }
  function walls(list) { return frame().concat(list); }

  // 経路の点：角度は π の倍数で書く（例 0.5 → 90°）
  function wp(x, y, aPi, extra) {
    var p = { x: x, y: y, a: aPi * PI };
    for (var k in extra) p[k] = extra[k];
    return p;
  }

  // 金庫のように「持ち上げ → 休む」を小刻みにくり返す経路を作る。
  // pts の区間を chunk px ごとに区切り、各区切りに lift と wait を交互に付ける。
  function liftChunks(pts, chunk, rest) {
    var out = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var p = pts[i], q = pts[i + 1];
      var len = Math.hypot(q.x - p.x, q.y - p.y);
      var n = Math.max(1, Math.ceil(len / chunk));
      for (var k = 0; k < n; k++) {
        var t = k / n;
        var o = { x: Math.round(p.x + (q.x - p.x) * t), y: Math.round(p.y + (q.y - p.y) * t), a: p.a + (q.a - p.a) * t, lift: true };
        if (i > 0 || k > 0) o.wait = rest;
        if (k === 0) copyFlags(p, o);
        out.push(o);
      }
    }
    var last = pts[pts.length - 1];
    out.push({ x: last.x, y: last.y, a: last.a });
    // 始点はスタートと一致させる（テストが確かめる）
    out[0].x = pts[0].x; out[0].y = pts[0].y; out[0].a = pts[0].a;
    return out;
  }
  function copyFlags(from, to) {
    ['door', 'walker', 'ride', 'shoji'].forEach(function (k) { if (from[k] !== undefined) to[k] = from[k]; });
  }

  // 章の情報（依頼人など）。セリフと紙芝居は js/story.js
  FM.CHAPTERS = [
    { no: 1, name: '町の一軒家', client: 'matsuko' },
    { no: 2, name: '坂の下のアパート', client: 'yoneda' },
    { no: 3, name: 'ひばりが丘団地', client: 'gentomi' },
    { no: 4, name: '丘の上のお屋敷', client: 'tsuruko' },
    { no: 5, name: 'まつ子さんの引越し', client: 'matsuko' }
  ];

  // 1個の書き方と連続搬入の書き方をそろえる（items / starts / goals / solutions を必ず持たせる）
  function normalize(lv) {
    if (!lv.items) lv.items = [lv.item];
    if (!lv.starts) lv.starts = [lv.start];
    if (!lv.goals) lv.goals = [lv.goal];
    if (!lv.solutions) lv.solutions = lv.solution ? [lv.solution] : [];
    lv.item = lv.items[0]; lv.start = lv.starts[0]; lv.goal = lv.goals[0]; lv.solution = lv.solutions[0];
    if (lv.items.length > 1) lv.bigJob = true;
    return lv;
  }

  FM.LevelKit = { PI: PI, frame: frame, walls: walls, wp: wp, liftChunks: liftChunks, normalize: normalize };
})();
