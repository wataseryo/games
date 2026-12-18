/*
 * layout.js — 画面の配置。DOM には触らない純粋な関数だけ。描画もタップの判定も、必ずここの座標を使う。
 *
 *   Layout.get(kind)                     配置の定義（論理座標）
 *   Layout.kindOf({ coop, people, upright })  場面に合った配置の種類
 *   Layout.fit(kind, w, h, safe)         論理座標 ⇔ 画面座標の変換（view）
 *   Layout.toLogical(view, x, y) / toScreen(view, x, y)
 *   Layout.laneBox / cloudPos / hit / icons
 *
 * 配置: A 左右おなじ / B 協力2人 / C 自分を大きく / D 縦（対戦）/ DC 縦（協力）/ E 協力1人 / ML・MP メニュー（横・縦）
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C;
  const ICON = 76;          // ボタンの最小（いちばん小さい画面 568×320 でも 44px 以上になる大きさ）
  const CLOUD_PAD = 20, CLOUD_FOOT = 26;

  // 町の座標。k＝玉や雲の大きさの倍率、small＝相手の小さい町
  function town(x, laneW, top, sky, tubeBottom, tubeW, k, lives, name, small) {
    return { x: x, laneW: laneW, w: laneW * 4, top: top, sky: sky, tubeTop: sky, tubeBottom: tubeBottom, tubeW: tubeW, k: k, lives: lives, name: name, small: !!small };
  }
  const KINDS = {
    A: {
      w: 960, h: 540, turn: true,
      towns: [town(0, 110, 50, 400, 480, 78, 1, { x: 220, y: 28, dx: 30 }, { x: 60, y: 28 }), town(520, 110, 50, 400, 480, 78, 1, { x: 740, y: 28, dx: 30 }, { x: 900, y: 28 })],
      hands: [{ x: 70, y: 511 }, { x: 590, y: 511 }],
      clock: { x: 480, y: 26 }, pause: [442, 44], mute: [442, 122], storm: { x: 480, y: 222 },
      emote: [[442, 244, 76, 76], [442, 326, 76, 76], [442, 408, 76, 76]]
    },
    B: {
      w: 960, h: 540, turn: true, coop: true, panel: 236,
      towns: [town(240, 120, 96, 400, 480, 78, 1, { x: 440, y: 522, dx: 30 }, null)],
      boss: { x: 480, y: 66, k: 0.74, bar: [330, 2, 300, 22] },
      clock: { x: 600, y: 522 }, pause: [0, 0], mute: [884, 0], storm: { x: 680, y: 522 }
    },
    C: {
      w: 960, h: 540,
      towns: [town(0, 148, 50, 400, 480, 92, 1.2, { x: 296, y: 28, dx: 30 }, { x: 70, y: 28 }), town(668, 73, 90, 330, 384, 56, 0.66, { x: 814, y: 60, dx: 26 }, { x: 814, y: 28 }, true)],
      hands: [{ x: 146, y: 511 }, { x: 668, y: 411, k: 0.8 }],
      clock: { x: 630, y: 26 }, pause: [592, 60], mute: [592, 140], storm: { x: 630, y: 236 },
      emote: [[668, 450, 92, 80], [766, 450, 92, 80], [864, 450, 92, 80]]
    },
    D: {
      w: 540, h: 960,
      towns: [town(0, 135, 236, 716, 806, 96, 1.2, { x: 270, y: 218, dx: 34 }, { x: 70, y: 218 }), town(150, 77, 44, 150, 196, 62, 0.6, { x: 74, y: 134, dx: 24 }, { x: 74, y: 102 }, true)],
      hands: [{ x: 60, y: 852, k: 1.4 }, { x: 500, y: 130, mini: true }],
      clock: { x: 270, y: 22 }, pause: [0, 0], mute: [464, 0], storm: { x: 360, y: 22 },
      emote: [[10, 892, 168, 68], [186, 892, 168, 68], [362, 892, 168, 68]]
    },
    DC: {
      w: 540, h: 960, coop: true,
      towns: [town(0, 135, 236, 716, 806, 96, 1.2, { x: 190, y: 218, dx: 34 }, null)],
      boss: { x: 270, y: 142, k: 1.15, bar: [100, 44, 340, 26] },
      hands: [{ x: 60, y: 852, k: 1.4 }, { x: 490, y: 218, mini: true }],
      clock: { x: 270, y: 22 }, pause: [0, 0], mute: [464, 0], storm: { x: 360, y: 22 },
      emote: [[10, 892, 168, 68], [186, 892, 168, 68], [362, 892, 168, 68]]
    },
    E: {
      w: 960, h: 540, coop: true,
      towns: [town(180, 150, 96, 400, 480, 92, 1.1, { x: 440, y: 522, dx: 30 }, null)],
      boss: { x: 480, y: 66, k: 0.74, bar: [330, 2, 300, 22] },
      hands: [{ x: 85, y: 230, tall: true }, { x: 875, y: 230, tall: true }],
      clock: { x: 620, y: 522 }, pause: [884, 0], mute: [800, 0], storm: { x: 710, y: 522 },
      emote: [[6, 374, 160, 78], [6, 458, 160, 78], [794, 374, 160, 78]]
    },
    ML: { w: 960, h: 540, menu: true, towns: [] },
    MP: { w: 540, h: 960, menu: true, towns: [] }
  };
  Object.keys(KINDS).forEach(function (k) { KINDS[k].id = k; });

  function get(kind) { return KINDS[kind]; }
  // coop＝協力か、people＝この端末で遊ぶ人数、upright＝縦長の画面か
  function kindOf(q) {
    if (q.people === 2) return q.coop ? 'B' : 'A';
    if (q.upright) return q.coop ? 'DC' : 'D';
    return q.coop ? 'E' : q.online ? 'C' : 'A';
  }

  // ---------- 論理座標 ⇔ 画面座標 ----------
  // safe: { top, right, bottom, left }（ノッチの幅）。縦長の画面で turn の配置なら 90°回す
  function fit(kind, w, h, safe) {
    const L = KINDS[kind], q = safe || { top: 0, right: 0, bottom: 0, left: 0 };
    const rot = !!L.turn && h > w;
    const sw = Math.max(1, w - q.left - q.right), sh = Math.max(1, h - q.top - q.bottom);
    const s = rot ? Math.min(sh / L.w, sw / L.h) : Math.min(sw / L.w, sh / L.h);
    const v = { kind: kind, s: s, rot: rot, w: w, h: h };
    if (rot) { v.x0 = q.left + sw - (sw - L.h * s) / 2; v.y0 = q.top + (sh - L.w * s) / 2; }   // 論理の原点は右上
    else { v.x0 = q.left + (sw - L.w * s) / 2; v.y0 = q.top + (sh - L.h * s) / 2; }
    const a = toLogical(v, 0, 0), b = toLogical(v, w, h);
    v.left = Math.min(a.x, b.x); v.right = Math.max(a.x, b.x);      // 画面全体が論理座標でどこまでか
    v.top = Math.min(a.y, b.y); v.bottom = Math.max(a.y, b.y);
    return v;
  }
  function toLogical(v, x, y) {
    if (v.rot) return { x: (y - v.y0) / v.s, y: (v.x0 - x) / v.s };
    return { x: (x - v.x0) / v.s, y: (y - v.y0) / v.s };
  }
  function toScreen(v, x, y) {
    if (v.rot) return { x: v.x0 - y * v.s, y: v.y0 + x * v.s };
    return { x: v.x0 + x * v.s, y: v.y0 + y * v.s };
  }

  // ---------- 列 ----------
  function laneBox(kind, t, lane) {
    const T = KINDS[kind].towns[t], x = T.x + lane * T.laneW;
    return { x: x, w: T.laneW, cx: x + T.laneW / 2, top: T.top, sky: T.sky, tubeTop: T.tubeTop, tubeBottom: T.tubeBottom, k: T.k };
  }
  function cloudPos(kind, t, lane, y) {
    const b = laneBox(kind, t, lane), top = b.top + CLOUD_PAD * b.k;
    return { x: b.cx, y: top + y / C.LANE_LENGTH * (b.sky - CLOUD_FOOT * b.k - top) };
  }
  function clampLane(v) { return Math.max(0, Math.min(C.LANES - 1, Math.floor(v))) + 1; }

  // 押した場所 → { person, lane(1〜4) }。画面の余白まで、端の列として拾う。列でなければ null
  // two＝この端末で2人が遊んでいる、emote＝下に合図のボタンが出ている
  function hit(kind, view, x, y, two, emote) {
    const L = KINDS[kind];
    if (kind === 'B') {
      const w = L.panel - view.left, x1 = L.w - L.panel;
      if (x < L.panel) return { person: 0, lane: clampLane((x - view.left) / w * 4) };
      if (x > x1) return { person: 1, lane: clampLane((x - x1) / (view.right - x1) * 4) };
      return null;
    }
    if (kind === 'A') {
      if (x < L.towns[0].w) return { person: 0, lane: clampLane(x / L.towns[0].laneW) };
      if (x >= L.towns[1].x && two) return { person: 1, lane: clampLane((x - L.towns[1].x) / L.towns[1].laneW) };
      return null;
    }
    const T = L.towns[0];
    if (emote && L.h > L.w && y >= L.emote[0][1] - 2) return null;   // ボタンのすき間に、玉を入れない
    if (L.h > L.w) return y >= T.top ? { person: 0, lane: clampLane((x - T.x) / T.laneW) } : null;
    if (x < T.x || x >= T.x + T.w) return x < T.x && T.x === 0 ? { person: 0, lane: 1 } : null;
    return { person: 0, lane: clampLane((x - T.x) / T.laneW) };
  }
  // 協力2人の操作パネルの1列
  function panelKey(view, p, lane) {
    const L = KINDS.B, x0 = p ? L.w - L.panel : view.left, w = L.panel - view.left;
    return { x: x0 + w / 4 * lane, w: w / 4, x0: x0, panelW: w };
  }
  // 試合中の小さなボタン
  function icons(kind) {
    const L = KINDS[kind];
    return [['pause', L.pause], ['mute', L.mute]].map(function (a) { return { id: a[0], x: a[1][0], y: a[1][1], w: ICON, h: ICON }; });
  }

  // 離れて遊ぶときの、合図のボタンの場所
  function emotes(kind) { return (KINDS[kind].emote || []).map(function (q) { return { x: q[0], y: q[1], w: q[2], h: q[3] }; }); }

  TH.Layout = {
    ICON: ICON, KINDS: KINDS, get: get, kindOf: kindOf, fit: fit, toLogical: toLogical, toScreen: toScreen,
    laneBox: laneBox, cloudPos: cloudPos, hit: hit, icons: icons, emotes: emotes, panelKey: panelKey
  };
})(typeof window !== 'undefined' ? window : globalThis);
