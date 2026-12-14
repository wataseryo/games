/*
 * 描画（Canvas 1枚）。design.md 13.5
 * - 論理解像度 960×(44+540)。画面に収まるよう拡大縮小し、devicePixelRatio に合わせて実解像度を決める
 * - 床・壁・家具・段差・階段と「床の跡（引きずり跡・キズ・水たまり）」は別の Canvas（room）に描きためる
 * - 見た目を直すときは draw〇〇 関数を見ればよい（artist 向けに部品ごとに分けてある）
 *   荷物の絵は render-items.js、ドア・住人・停電・吊り上げ・依頼人の絵は render-scene.js
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics, Items = FM.RenderItems, Scene = FM.RenderScene;
  var ELEV_DOOR_X = 8, ELEV_DOOR_W = 124;   // エレベーターの扉：かごの左端からの位置と幅（間取りと合わせる）

  var LOGICAL_W = P.WORLD_W, LOGICAL_H = P.WORLD_H + P.HUD_H;
  var canvas, ctx, dpr = 1, cssW = 0, cssH = 0, scale = 1, ox = 0, oy = 0;
  var uiK = 1;                              // 情報帯・名札・ヒントの文字の倍率
  var room = { canvas: null, ctx: null, rs: 1, level: null };
  var marks = [];
  var MAX_MARKS = 4000;

  // 色（artist が調整しやすいようにまとめる）
  var COLOR = {
    bg: '#231d18', hud: '#2d2620', floor: '#d8b98b', floorLine: 'rgba(120,80,40,0.12)',
    wall: '#5a4a3e', wallTop: '#7b6756', furniture: '#8d6b4b', furnitureTop: '#a7845f',
    outside: '#8f998e', truck: '#5f7189', truckRib: '#536379', genkan: '#c9c2b5', tile: '#e6e1d6', tatami: '#cfc787', landing: '#cbb08a',
    stair: '#c49a68', slope: '#b9ad8f', stairLine: 'rgba(80,50,20,0.45)',
    p1: '#f08a24', p2: '#5ec3e8', skin: '#f3c9a0', murata: '#f2c94c', band1: '#ffffff', band2: '#ffffff',
    drag: 'rgba(105,65,30,0.45)', goal: '#17804e', goalOk: '#ffb400',
    step: '#7a5230', box: '#c99a5c', boxTape: '#a7773a'
  };
  // 章ごとの配色。床は明るく・壁は濃く（荷物と壁のすきまが床の色ではっきり見えるように）
  // pattern 床の模様：plank 板張り / wide 幅広の板 / check 市松のビニール床 / tile コンクリート
  // out 外の地面：grass / asphalt / paver / gravel / petal
  var THEMES = {
    1: { floor: '#ecd6ab', shade: 'rgba(190,140,80,0.13)', line: 'rgba(120,80,40,0.17)', pattern: 'plank', wall: '#6b5140', wallTop: '#86684f', edge: '#2a1b12', outside: '#a8bb8c', out: 'grass', light: 'rgba(255,253,225,0.30)' },
    2: { floor: '#e2e6d0', shade: 'rgba(120,150,110,0.16)', line: 'rgba(70,100,70,0.10)', pattern: 'check', wall: '#4c655c', wallTop: '#648075', edge: '#17231f', outside: '#a7abad', out: 'asphalt', light: null },
    3: { floor: '#e0e3e4', shade: 'rgba(120,135,150,0.10)', line: 'rgba(80,95,110,0.16)', pattern: 'tile', wall: '#64707d', wallTop: '#808d9a', edge: '#20272f', outside: '#bdc3b4', out: 'paver', light: 'rgba(255,255,255,0.35)' },
    4: { floor: '#e6c598', shade: 'rgba(150,80,40,0.12)', line: 'rgba(90,40,20,0.22)', pattern: 'wide', wall: '#4a2c27', wallTop: '#74463a', edge: '#180b08', outside: '#b5b69f', out: 'gravel', light: null },
    5: { floor: '#f5dcb8', shade: 'rgba(225,130,90,0.13)', line: 'rgba(150,80,50,0.17)', pattern: 'plank', wall: '#7a4d47', wallTop: '#98685d', edge: '#321917', outside: '#cdb29b', out: 'petal', light: 'rgba(255,170,90,0.20)' }
  };
  function themeOf(level) { return THEMES[level.chapter] || THEMES[1]; }
  // 演出の調整値
  var HUD_MARGIN = 100;                     // スマホで情報帯を左右にはみ出させる幅（論理 px）
  var GAP_SHOW = 7, GAP_DANGER = 3.5;       // 荷物と壁のすきまがこの px 以下で壁ぎわを光らせる／赤くする
  var GAP_DANGER_SPEED = 30;                // 赤くするのは、壁へこの速さ（px/秒）以上で近づいているときだけ
  var SMALL_SCALE = 0.75, SMALL_TEXT = 1.5; // 画面の縮尺がこれより小さい（スマホ）ときは、文字をこの倍率で大きく
  var BUTTONS_HALF = 74;                    // 上部中央のボタンの半分の幅（CSS px、style.css の .hud-buttons）
  var LIFT_SCALE = 1.025;                   // 持ち上げ中の荷物の拡大（大きくしすぎると、すきまを見まちがえる）
  var EVIDENCE_ZOOM = 1.35;                 // 証拠映像で事故に寄る倍率
  var TAG_FADE_AFTER = 5, TAG_FADE = 0.6;   // 名札を薄くするまでの秒数と、その濃さ
  var FONT = '"Hiragino Maru Gothic ProN","Yu Gothic UI","Meiryo",sans-serif';
  var PLAYER_NAMES = ['前田', '後藤'];

  function init(c) {
    canvas = c;
    ctx = canvas.getContext('2d');
    room.canvas = document.createElement('canvas');
    room.ctx = room.canvas.getContext('2d');
    resize();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cssW = window.innerWidth; cssH = window.innerHeight;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    scale = Math.min(cssW / LOGICAL_W, cssH / LOGICAL_H);
    uiK = scale < SMALL_SCALE ? SMALL_TEXT : 1;
    ox = (cssW - LOGICAL_W * scale) / 2;
    oy = (cssH - LOGICAL_H * scale) / 2;
    if (room.level) buildRoom(room.level);
  }

  // ---------------------------------------------------------------
  // 部屋（静的な層）と床の跡
  // ---------------------------------------------------------------
  function setLevel(level) {
    marks = [];
    buildRoom(level);
  }

  function buildRoom(level) {
    room.level = level;
    room.rs = Math.min(2, Math.max(1, dpr * scale));
    room.canvas.width = Math.round(P.WORLD_W * room.rs);
    room.canvas.height = Math.round(P.WORLD_H * room.rs);
    var c = room.ctx;
    c.setTransform(room.rs, 0, 0, room.rs, 0, 0);
    if (level.hoist) Scene.hoistRoom(c, level);
    else drawFloor(c, level);
    (level.stairs || []).forEach(function (s) { drawStairs(c, s); });
    (level.lows || []).forEach(function (r) { drawLow(c, r); });
    var th = themeOf(level), solid = [], furn = [];
    level.walls.forEach(function (r) {
      if (r.kind === 'shoji') return;                              // 障子は破れるので毎フレーム描く
      if (level.hoist && !(r.x === 0 || r.y === 0 || r.x >= 944 || r.y >= 524)) return;   // 吊り上げは Scene.hoistRoom が描く
      (r.kind === 'furniture' ? furn : solid).push(r);
    });
    paintWalls(c, solid, furn, th, !!level.dark);
    (level.labels || []).forEach(function (l) { label(c, l.text, l.x, l.y, 'rgba(80,50,20,0.35)', 40); });
    for (var i = 0; i < marks.length; i++) paintMark(c, marks[i]);
  }

  // --- 壁（現場を開いたときに1回だけ描く）---
  // つながった壁を1つの形として塗り、「濃いふち → 本体 → 明るい上面」の3段にする。
  // ふちは当たり判定とぴったり同じ位置。影は床の側に少しだけ落とす。
  var scratchCv = [], roomEdge = null;      // roomEdge … 停電用の、壁のふちだけの絵
  function scratch(n) {
    var k = scratchCv[n] || (scratchCv[n] = document.createElement('canvas'));
    k.width = room.canvas.width; k.height = room.canvas.height;   // 大きさを入れ直すと中身も消える
    return k;
  }
  // 形 src を色 color で塗った絵を、(dx,dy) ずらして c に重ねる
  function tint(c, src, color, dx, dy) {
    var k = scratch(2), kc = k.getContext('2d');
    kc.drawImage(src, 0, 0);
    kc.globalCompositeOperation = 'source-in';
    kc.fillStyle = color; kc.fillRect(0, 0, k.width, k.height);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(k, (dx || 0) * room.rs, (dy || 0) * room.rs);
    c.restore();
  }
  // 形を px だけ内側に縮める（上下左右にずらした絵の重なりだけを残す）
  function erode(src, px) {
    var k = scratch(1), kc = k.getContext('2d'), d = px * room.rs;
    kc.drawImage(src, d, 0);
    kc.globalCompositeOperation = 'destination-in';
    kc.drawImage(src, -d, 0); kc.drawImage(src, 0, d); kc.drawImage(src, 0, -d);
    return k;
  }
  function wallMask(lists) {
    var m = scratch(0), mc = m.getContext('2d');
    mc.setTransform(room.rs, 0, 0, room.rs, 0, 0);
    lists.forEach(function (rects) { rects.forEach(function (r) { mc.fillRect(r.x - 0.2, r.y - 0.2, r.w + 0.4, r.h + 0.4); }); });
    return m;
  }
  function paintWalls(c, solid, furn, th, dark) {
    var m = wallMask([solid, furn]);
    tint(c, m, 'rgba(50,30,10,0.16)', 3, 4);            // 床に落ちる影
    if (dark) {
      roomEdge = roomEdge || document.createElement('canvas');
      roomEdge.width = room.canvas.width; roomEdge.height = room.canvas.height;
      var ec = roomEdge.getContext('2d');
      tint(ec, m, '#a9bcff');
      ec.globalCompositeOperation = 'destination-out';
      ec.drawImage(erode(m, 2), 0, 0);
    } else roomEdge = null;
    m = wallMask([solid]);
    tint(c, m, th.edge);
    tint(c, erode(m, 2.5), th.wall);
    tint(c, erode(m, 6), th.wallTop);
    furn.forEach(function (r) { drawFurniture(c, r); });
  }

  function drawFloor(c, level) {
    var th = themeOf(level), x, y, n = 0, i;
    c.fillStyle = th.floor;
    c.fillRect(0, 0, P.WORLD_W, P.WORLD_H);
    c.strokeStyle = th.line; c.lineWidth = 1;
    if (th.pattern === 'plank' || th.pattern === 'wide') {
      var bh = th.pattern === 'wide' ? 36 : 24, bl = th.pattern === 'wide' ? 240 : 150;
      for (y = 0; y < P.WORLD_H; y += bh, n++) {
        i = 0;
        for (x = -((n * 67) % bl); x < P.WORLD_W; x += bl, i++) {
          if ((n * 3 + i * 5) % 7 < 3) { c.fillStyle = th.shade; c.fillRect(x, y, bl, bh); }
          c.strokeRect(x, y, bl, bh);
        }
      }
    } else {
      var cs = th.pattern === 'check' ? 30 : 60;
      for (y = 0; y < P.WORLD_H; y += cs, n++) {
        i = 0;
        for (x = 0; x < P.WORLD_W; x += cs, i++) { if ((n + i) % 2) { c.fillStyle = th.shade; c.fillRect(x, y, cs, cs); } c.strokeRect(x, y, cs, cs); }
      }
    }
    if (th.light && !level.dark) {          // 窓からの日ざし
      c.fillStyle = th.light;
      for (i = 0; i < 3; i++) { x = 470 + i * 150; c.beginPath(); c.moveTo(x, 250); c.lineTo(x + 70, 250); c.lineTo(x + 150, 420); c.lineTo(x + 60, 420); c.fill(); }
    }
    (level.zones || []).forEach(function (z) {
      c.fillStyle = th[z.kind] || COLOR[z.kind] || th.floor;
      c.fillRect(z.x, z.y, z.w, z.h);
      if (z.kind === 'truck') {
        c.strokeStyle = COLOR.truckRib; c.lineWidth = 3;
        for (x = z.x + 10; x < z.x + z.w; x += 18) { c.beginPath(); c.moveTo(x, z.y + 4); c.lineTo(x, z.y + z.h - 4); c.stroke(); }
        // ふちは会社の色の細い線（当たらないので、壁と見まちがえない細さにする）
        c.strokeStyle = '#f0a04a'; c.lineWidth = 2; c.strokeRect(z.x + 1, z.y + 1, z.w - 2, z.h - 2);
        label(c, 'えっさほいさ運送', z.x + z.w / 2, z.y + 14, 'rgba(255,255,255,0.75)', 13);
      } else if (z.kind === 'tile') {
        c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 1;
        for (var tx = z.x; tx < z.x + z.w; tx += 24) { c.beginPath(); c.moveTo(tx, z.y); c.lineTo(tx, z.y + z.h); c.stroke(); }
        for (var ty = z.y; ty < z.y + z.h; ty += 24) { c.beginPath(); c.moveTo(z.x, ty); c.lineTo(z.x + z.w, ty); c.stroke(); }
      } else if (z.kind === 'tatami') {
        c.strokeStyle = 'rgba(90,80,20,0.35)'; c.lineWidth = 2;
        for (var qx = z.x; qx < z.x + z.w; qx += 90) for (var qy = z.y; qy < z.y + z.h; qy += 45) c.strokeRect(qx, qy, 90, 45);
      } else if (z.kind === 'outside') {
        drawOutside(c, z, th.out);
      }
    });
  }
  // 外の地面（章ごと）
  function drawOutside(c, z, kind) {
    var k, x, y;
    c.save(); c.beginPath(); c.rect(z.x, z.y, z.w, z.h); c.clip();
    c.lineWidth = 2;
    if (kind === 'paver') {
      c.strokeStyle = 'rgba(70,80,60,0.18)';
      for (y = z.y; y < z.y + z.h; y += 26) for (x = z.x - ((y - z.y) / 26 % 2) * 26; x < z.x + z.w; x += 52) c.strokeRect(x, y, 52, 26);
    } else if (kind === 'gravel') {           // 枯山水の砂の筋
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      for (y = z.y + 8; y < z.y + z.h; y += 13) { c.beginPath(); c.moveTo(z.x, y); for (x = z.x; x < z.x + z.w; x += 40) c.quadraticCurveTo(x + 20, y + (x / 40 % 2 < 1 ? 6 : -6), x + 40, y); c.stroke(); }
    } else {
      c.fillStyle = kind === 'grass' ? 'rgba(60,95,40,0.28)' : (kind === 'petal' ? 'rgba(255,190,200,0.75)' : 'rgba(40,45,50,0.14)');
      for (k = 0; k < 150; k++) {
        x = z.x + ((k * 97 + (k * k) % 31) % z.w); y = z.y + ((k * 53 + (k * 7) % 19) % z.h);
        if (kind === 'grass') { c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x - 4, y - 6); c.lineTo(x, y); c.lineTo(x + 2, y - 7); c.lineTo(x + 3, y); c.fill(); }
        else if (kind === 'petal') { c.beginPath(); c.ellipse(x, y, 4, 2.2, k, 0, Math.PI * 2); c.fill(); }
        else c.fillRect(x, y, 3, 2);
      }
      if (kind === 'asphalt') { c.fillStyle = 'rgba(255,255,255,0.55)'; for (y = z.y + 10; y < z.y + z.h; y += 62) c.fillRect(z.x + 6, y, 5, 34); }
    }
    c.restore();
  }

  function drawStairs(c, s) {
    c.fillStyle = s.slope ? COLOR.slope : COLOR.stair;
    c.fillRect(s.x, s.y, s.w, s.h);
    c.strokeStyle = COLOR.stairLine; c.lineWidth = 2;
    var step = P.STAIR_STEP_PX;
    if (s.slope) { /* 坂道は段の線なし */ }
    else if (s.down.x !== 0) {
      for (var x = s.x + step; x < s.x + s.w; x += step) { c.beginPath(); c.moveTo(x, s.y); c.lineTo(x, s.y + s.h); c.stroke(); }
    } else {
      for (var y = s.y + step; y < s.y + s.h; y += step) { c.beginPath(); c.moveTo(s.x, y); c.lineTo(s.x + s.w, y); c.stroke(); }
    }
    // 上り方向の矢印（坂道は下り向き）
    var cx = s.x + s.w / 2, cy = s.y + s.h / 2, sg = s.slope ? 1 : -1, ux = s.down.x * sg, uy = s.down.y * sg;
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx - ux * 40, cy - uy * 40); c.lineTo(cx + ux * 40, cy + uy * 40);
    c.moveTo(cx + ux * 40, cy + uy * 40); c.lineTo(cx + ux * 26 - uy * 12, cy + uy * 26 + ux * 12);
    c.moveTo(cx + ux * 40, cy + uy * 40); c.lineTo(cx + ux * 26 + uy * 12, cy + uy * 26 - ux * 12);
    c.stroke(); c.lineCap = 'butt';
    // 矢印の横に「上り」
    label(c, s.slope ? '下り坂' : '上り', cx + (s.down.y !== 0 ? 28 : 0), cy + (s.down.x !== 0 ? 22 : 0), 'rgba(255,255,255,0.85)', 12);
  }

  function drawLow(c, r) {
    if (r.kind === 'box') {
      c.fillStyle = COLOR.box; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = COLOR.boxTape; c.lineWidth = 6;
      c.beginPath(); c.moveTo(r.x + r.w / 2, r.y); c.lineTo(r.x + r.w / 2, r.y + r.h); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1.5; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    } else {
      // 段差：黄色いふち＝「持ち上げて越える」しるし（壁の色とはっきり分ける）
      c.fillStyle = COLOR.step; c.fillRect(r.x, r.y, r.w, r.h);
      c.fillStyle = '#ffcf3a'; c.fillRect(r.x, r.y, 2.5, r.h); c.fillRect(r.x + r.w - 2.5, r.y, 2.5, r.h);
      label(c, '段差', r.x + r.w / 2, r.y + r.h / 2, '#fff', 11, 0, true);
    }
  }

  function drawFurniture(c, r) {
    c.fillStyle = '#2c1b0e'; c.fillRect(r.x, r.y, r.w, r.h);             // ふち＝当たり判定
    c.fillStyle = COLOR.furniture; c.fillRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
    if (r.w > 24 && r.h > 24) {
      c.fillStyle = COLOR.furnitureTop; c.fillRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
      c.strokeStyle = 'rgba(70,40,15,0.22)'; c.lineWidth = 1;           // 木目
      for (var y = r.y + 14; y < r.y + r.h - 8; y += 9) { c.beginPath(); c.moveTo(r.x + 8, y); c.lineTo(r.x + r.w - 8, y + (y * 7 % 5) - 2); c.stroke(); }
    }
    if (r.label) label(c, r.label, r.x + r.w / 2, r.y + r.h / 2, '#4a2c12', 14, 0, r.h > r.w * 1.5);
  }

  function label(c, text, x, y, color, size, dy, vertical) {
    c.save();
    c.translate(x, y + (dy || 0));
    if (vertical) c.rotate(-Math.PI / 2);
    c.fillStyle = color; c.font = 'bold ' + size + 'px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 0, 0);
    c.restore();
  }

  // 跡を追加（room に描き足す）
  function addMark(m) {
    if (marks.length >= MAX_MARKS) marks.shift();
    marks.push(m);
    var c = room.ctx;
    c.setTransform(room.rs, 0, 0, room.rs, 0, 0);
    paintMark(c, m);
  }

  // 証拠映像のあいだ跡を差しかえる（戻すときは同じ関数に元の列を渡す）
  function swapMarks(list) {
    var old = marks;
    marks = list || [];
    if (room.level) buildRoom(room.level);
    return old;
  }

  function paintMark(c, m) {
    switch (m.type) {
      case 'drag': {
        // 荷物の四隅あたりの「脚」が床をこすった線
        c.strokeStyle = COLOR.drag; c.lineWidth = 2;
        var feet = m.feet;
        c.beginPath();
        for (var i = 0; i < feet.length; i++) {
          var f = feet[i];
          c.moveTo(m.x0 + f[0] * Math.cos(m.a0) - f[1] * Math.sin(m.a0), m.y0 + f[0] * Math.sin(m.a0) + f[1] * Math.cos(m.a0));
          c.lineTo(m.x1 + f[0] * Math.cos(m.a1) - f[1] * Math.sin(m.a1), m.y1 + f[0] * Math.sin(m.a1) + f[1] * Math.cos(m.a1));
        }
        c.stroke();
        break;
      }
      case 'scratch': {
        var s = m.big ? 9 : 5;
        if (m.big) {                        // 大キズ：しっくいがはがれて下地が見える
          c.fillStyle = '#efe6d6'; c.beginPath();
          for (var q = 0; q < 8; q++) { var qa = q * Math.PI / 4 + m.x, qr = 10 + (q * 5 + m.y) % 6; c.lineTo(m.x + Math.cos(qa) * qr, m.y + Math.sin(qa) * qr); }
          c.fill();
        }
        c.strokeStyle = m.big ? 'rgba(40,25,15,0.9)' : 'rgba(255,245,230,0.9)'; c.lineWidth = m.big ? 2.5 : 2;
        c.beginPath();
        c.moveTo(m.x - s, m.y - s); c.lineTo(m.x + s, m.y + s);
        c.moveTo(m.x + s, m.y - s); c.lineTo(m.x - s, m.y + s);
        if (m.big) { c.moveTo(m.x, m.y); c.lineTo(m.x + s * 1.6, m.y - s * 0.4); c.moveTo(m.x, m.y); c.lineTo(m.x - s * 0.5, m.y + s * 1.5); }
        c.stroke();
        break;
      }
      case 'dent':
        c.fillStyle = 'rgba(60,35,15,0.25)';
        c.beginPath(); c.ellipse(m.x, m.y, 30, 18, m.a || 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(60,35,15,0.35)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(m.x - 12, m.y - 4); c.lineTo(m.x + 3, m.y + 2); c.lineTo(m.x + 14, m.y - 6); c.stroke();
        break;
      case 'puddle':
        c.fillStyle = 'rgba(110,180,230,0.35)';
        c.beginPath(); c.ellipse(m.x, m.y, 14 + (m.r || 0), 9 + (m.r || 0) * 0.6, m.a || 0, 0, Math.PI * 2); c.fill();
        break;
      case 'shards':
        c.fillStyle = m.color || '#5d8fd6';
        for (var k = 0; k < 9; k++) {
          var ang = k * 0.7 + m.x, d = 4 + (k * 7) % 14;
          var sx = m.x + Math.cos(ang) * d, sy = m.y + Math.sin(ang) * d;
          c.beginPath(); c.moveTo(sx - 4, sy - 2); c.lineTo(sx + 4, sy - 1); c.lineTo(sx - 1, sy + 4); c.fill();
        }
        if (m.vase) {                       // こぼれた水と、しおれた花
          c.fillStyle = 'rgba(110,180,230,0.35)'; c.beginPath(); c.ellipse(m.x + 3, m.y + 2, 20, 13, 0.5, 0, Math.PI * 2); c.fill();
          c.strokeStyle = '#3f8a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(m.x - 8, m.y + 6); c.lineTo(m.x + 6, m.y - 4); c.stroke();
          c.fillStyle = '#e84d7a'; c.beginPath(); c.arc(m.x + 8, m.y - 5, 4, 0, Math.PI * 2); c.fill();
        }
        if (m.soil) {
          c.fillStyle = 'rgba(90,55,25,0.75)';
          c.beginPath(); c.ellipse(m.x, m.y, 16, 11, 0.4, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#3f8a3a'; c.fillRect(m.x - 6, m.y - 3, 10, 4);
        }
        break;
      case 'frameFallen':
        c.save(); c.translate(m.x, m.y); c.rotate(0.5);
        c.fillStyle = '#8a5a2b'; c.fillRect(-12, -9, 24, 18);
        c.fillStyle = '#cfe3f0'; c.fillRect(-8, -5, 16, 10);
        c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.moveTo(-8, -5); c.lineTo(4, 5); c.moveTo(2, -5); c.lineTo(-3, 3); c.stroke();
        c.restore();
        break;
    }
  }

  // ---------------------------------------------------------------
  // 1フレームの描画
  // ---------------------------------------------------------------
  var shakeOff = { x: 0, y: 0 };
  var tmpH = { x: 0, y: 0 };

  // s: main から渡される描画用の状態
  function draw(s) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (s.titleStage >= 0) {            // タイトル：会社の成長で変わる町並み
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      Scene.titleBackdrop(ctx, cssW, cssH, s.time, s.titleStage, [COLOR.p1, COLOR.p2]);
      return;
    }
    var w = s.world;
    if (!w) return;
    trackTime(w, s);
    FM.Fx.shakeOffset(shakeOff);
    // ワールド
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (ox + shakeOff.x * scale), dpr * (oy + (P.HUD_H + shakeOff.y) * scale));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, P.WORLD_W, P.WORLD_H); ctx.clip();
    var ev = s.evidence && s.evidence.show ? s.evidence : null;
    var zoom = ev ? 1 + (EVIDENCE_ZOOM - 1) * easeOut((ev.t - ev.showT) / 0.25) : 1;
    ctx.save();
    if (ev) { ctx.translate(ev.x, ev.y); ctx.scale(zoom, zoom); ctx.translate(-ev.x, -ev.y); }
    ctx.drawImage(room.canvas, 0, 0, P.WORLD_W, P.WORLD_H);
    if (w.hoist) Scene.hoistBack(ctx, w, s.time, s.peek);
    else drawGoal(w, s.time);
    drawElevator(w, s.time);
    Scene.shoji(ctx, w);
    drawProps(w, s.time);
    for (var ci = 0; ci < w.cats.length; ci++) drawCat(w.cats[ci], s.time);
    for (var pi = 0; pi < w.placed.length; pi++) drawItem(w.placed[pi].item, s, null);
    drawDebris(w, s.time);
    Scene.doors(ctx, w);
    var it = w.item;
    if (s.ghost) drawGhost(w, s.ghost);
    if (!w.hoist) drawItemShadow(it);
    // 作業員は荷物の端の外側に立っているように描く（頭は荷物より上なので、持ち上げ中も作業員が上）
    computeBodyPositions(w);
    if (w.hoist) Scene.hoistRopes(ctx, w);
    drawItem(it, s, w);
    if (it.def.piano && w.state === 'play') { ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.a); frontArrow(it.def, s.time); ctx.restore(); }
    Scene.walkers(ctx, w, s.time);
    if (!w.hoist) drawArms(w, s);
    drawPlayers(w, s);
    if (s.dark) { Scene.darkness(ctx, w, bodies, s.flash, !!s.evidence); drawDarkGuides(w, s.time); }
    drawClearance(w, s);
    drawGoalReversed(w, s.time);
    drawNameTags(w, s);
    drawLiftGauge(w);
    FM.Fx.draw(ctx);
    drawBubbles(w, s);
    ctx.restore();
    if (ev) drawEvidence(ev, zoom);
    if (s.debugColliders) drawDebug(w);
    if (s.debugGap) drawDebugGap(w);
    ctx.restore();
    // 情報帯（揺らさない）
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    drawHud(w, s);
    drawFloorInfo(w, s);
    if (s.hint) drawHint(s.hint, s.hintAlpha);
    if (w.state === 'intro' && s.showIntro) drawIntro(w, s);
    // 画面座標（CSS px）：タッチのスティックとボタン
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTouchUi(s);
    if (s.debugKeys) drawDebugKeys(s.debugKeys);
  }

  function easeOut(x) { x = x < 0 ? 0 : (x > 1 ? 1 : x); return 1 - (1 - x) * (1 - x) * (1 - x); }

  // 描画だけで使う時間の記録：足踏みの周期・結果が出てからの秒数・情報帯の数字の弾み
  var anim = { world: null, last: 0, endAt: -1, walk: [0, 0], paid: 0, lastRepairs: 0, payPop: 0, mood: 0, moodPop: 0 };
  function trackTime(w, s) {
    var dt = Math.max(0, Math.min(0.1, s.time - anim.last)), i;
    anim.last = s.time;
    if (anim.world !== w) { anim.world = w; anim.endAt = -1; anim.paid = anim.lastRepairs = w.bill.repairs; anim.payPop = 0; anim.mood = FM.Billing.clientMood(w); anim.moodPop = 0; }
    if (anim.endAt < 0 && (w.state === 'clear' || w.state === 'fail')) anim.endAt = s.time;
    for (i = 0; i < 2; i++) {
      var p = w.players[i];
      anim.walk[i] += Math.sqrt(p.vx * p.vx + p.vy * p.vy) * dt / 9;      // 歩いた距離で足踏みが進む
    }
    if (w.bill.repairs > anim.lastRepairs + 100) anim.payPop = 1;
    anim.lastRepairs = w.bill.repairs;
    anim.paid += (w.bill.repairs - anim.paid) * Math.min(1, dt * 3);
    anim.payPop = Math.max(0, anim.payPop - dt * 3);
    var mood = FM.Billing.clientMood(w);
    if (mood !== anim.mood) { anim.mood = mood; anim.moodPop = 1; }
    anim.moodPop = Math.max(0, anim.moodPop - dt * 2);
  }

  // --- 荷物と壁のすきま：近い壁ぎわを光らせる（黄＝ぎりぎり、赤＝もう当たる） ---
  function drawClearance(w, s) {
    if (w.state !== 'play' || s.evidence) return;
    var it = w.item, cs = it.shape.circles, list = w.itemWalls;
    ctx.lineCap = 'round';
    for (var i = 0; i < cs.length; i++) {
      Ph.toWorld(it, cs[i].x, cs[i].y, tmpH);
      var r = cs[i].r, reach = r + GAP_SHOW;
      for (var k = 0; k < list.length; k++) {
        var q = list[k];
        if (q.broken || q.kind === 'ground') continue;
        var dx = tmpH.x < q.x ? tmpH.x - q.x : (tmpH.x > q.x + q.w ? tmpH.x - q.x - q.w : 0);
        var dy = tmpH.y < q.y ? tmpH.y - q.y : (tmpH.y > q.y + q.h ? tmpH.y - q.y - q.h : 0);
        if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
        var d = Math.sqrt(dx * dx + dy * dy), gap = d - r;
        if (d < 0.01 || gap > GAP_SHOW) continue;
        var px = tmpH.x - dx, py = tmpH.y - dy, tx = -dy / d * 8, ty = dx / d * 8;
        ctx.globalAlpha = Math.min(1, 0.15 + (1 - Math.max(0, gap) / GAP_SHOW) * 0.85);
        // 当たり円が壁へ近づく速さ
        var vx = it.vx - it.w * (tmpH.y - it.y), vy = it.vy + it.w * (tmpH.x - it.x);
        var danger = gap < GAP_DANGER && -(vx * dx + vy * dy) / d >= GAP_DANGER_SPEED;
        ctx.strokeStyle = danger ? '#ff3b2a' : '#ffd23a'; ctx.lineWidth = danger ? 4 : 3;
        ctx.beginPath(); ctx.moveTo(px - tx, py - ty); ctx.lineTo(px + tx, py + ty); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }

  // --- 停電のとき、闇の上に重ねるうすい目印：壁のふち・ドア・荷物・2人 ---
  function drawDarkGuides(w, time) {
    var i;
    if (roomEdge) { ctx.globalAlpha = 0.34; ctx.drawImage(roomEdge, 0, 0, P.WORLD_W, P.WORLD_H); ctx.globalAlpha = 1; }
    ctx.strokeStyle = 'rgba(169,188,255,0.4)'; ctx.lineWidth = 2;
    for (i = 0; i < w.doors.length; i++) ctx.strokeRect(w.doors[i].x, w.doors[i].y, w.doors[i].w, w.doors[i].h);
    for (i = 0; i < w.shoji.length; i++) if (!w.shoji[i].broken) ctx.strokeRect(w.shoji[i].x, w.shoji[i].y, w.shoji[i].w, w.shoji[i].h);
    for (i = 0; i < w.placed.length; i++) for (var k = 0; k < w.placed[i].rects.length; k++) { var r = w.placed[i].rects[k]; ctx.strokeRect(r.x, r.y, r.w, r.h); }
    var it = w.item;
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.a);
    Items.outlinePath(ctx, it, 1); ctx.strokeStyle = 'rgba(255,226,160,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    drawDarkThings(w, time);
  }
  // 停電でも見えるもの：段差の黄色い線・割れ物のうすい輪郭・猫の光る目・住人の灯り
  function drawDarkThings(w, time) {
    var i, r;
    ctx.strokeStyle = 'rgba(255,217,59,0.85)'; ctx.lineWidth = 2.5;
    for (i = 0; i < w.lows.length; i++) { r = w.lows[i]; ctx.strokeRect(r.x, r.y, r.w, r.h); }
    for (i = 0; i < w.stairs.length; i++) { r = w.stairs[i]; ctx.strokeRect(r.x, r.y, r.w, r.h); }
    ctx.strokeStyle = 'rgba(190,215,255,0.6)'; ctx.lineWidth = 1.5;
    for (i = 0; i < w.props.length; i++) {
      var p = w.props[i];
      if (p.type === 'frame' || p.state > 0) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
    }
    for (i = 0; i < w.cats.length; i++) {
      var c = w.cats[i], open = (time * 0.35 + c.x * 0.01) % 1 < 0.06 ? 0.4 : 3.2;     // ときどきまばたき
      ctx.fillStyle = 'rgba(190,255,120,0.22)'; ctx.beginPath(); ctx.arc(c.x, c.y - 4, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d6ff6a';
      for (var e = -1; e <= 1; e += 2) { ctx.beginPath(); ctx.ellipse(c.x + e * 6, c.y - 4, 3.2, open, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    for (i = 0; i < w.walkers.length; i++) {                                             // 手に持った小さな灯り
      var k = w.walkers[i];
      ctx.fillStyle = 'rgba(255,200,90,0.28)'; ctx.beginPath(); ctx.arc(k.x, k.y, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(k.x + 12, k.y + 4, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  // --- 置き場 ---
  function drawGoal(w, time) {
    var g = w.goal, def = w.item.def, rects = w.item.shape.rects;
    ctx.save();
    ctx.translate(g.x, g.y); ctx.rotate(g.a);
    var ok = w.goalOk;
    ctx.fillStyle = ok ? 'rgba(255,217,59,0.5)' : 'rgba(60,190,120,0.26)';
    rects.forEach(function (r) { ctx.fillRect(r.x, r.y, r.w, r.h); });
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5;
    rects.forEach(function (r) { ctx.strokeRect(r.x, r.y, r.w, r.h); });
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -time * 20;
    ctx.strokeStyle = ok ? COLOR.goalOk : COLOR.goal; ctx.lineWidth = ok ? 4 : 2.5;
    rects.forEach(function (r) { ctx.strokeRect(r.x, r.y, r.w, r.h); });
    ctx.setLineDash([]);
    if (def.piano) drawPianoSide(def, time);
    ctx.restore();
    if (w.goalHold > 0) {
      ctx.strokeStyle = COLOR.goalOk; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(g.x, g.y, w.item.shape.reach + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, w.goalHold / P.GOAL_HOLD_TIME));
      ctx.stroke();
    }
    if (w.state !== 'clear') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = COLOR.goal; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.font = 'bold 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeText('置き場', g.x, g.y); ctx.fillText('置き場', g.x, g.y);
    }
  }

  // --- エレベーター（ドアは上の辺。閉まるときは左右から） ---
  // ピアノの置き場：鍵盤がくる側に、鍵盤の絵と「こっち向き」の矢印（座標は置き場の中心から）
  function drawPianoSide(def, time) {
    var x0 = -def.length / 2 + 6, w = def.length - 12, y = def.thick / 2 - 16;
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(x0, y, w, 12);
    ctx.fillStyle = '#222';
    for (var x = x0 + 4; x < x0 + w - 4; x += 9) ctx.fillRect(x, y, 4, 7);
    ctx.strokeStyle = '#d0342c'; ctx.lineWidth = 3; ctx.strokeRect(x0, y, w, 12);
    frontArrow(def, time);
  }
  // 荷物・置き場の前側（+y）の外に出す三角。荷物の三角と置き場の三角をそろえると正しい向き
  function frontArrow(def, time) {
    var b = def.thick / 2 + 6 + Math.sin(time * 5) * 2;
    ctx.fillStyle = '#e8402f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-13, b); ctx.lineTo(13, b); ctx.lineTo(0, b + 15); ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  // 位置は合っているのに向きが逆
  function drawGoalReversed(w, time) {
    if (!w.goalReversed || w.state !== 'play') return;
    var it = w.item, y = it.y - it.shape.reach * 0.5 - 20, k = 1 + Math.abs(Math.sin(time * 5)) * 0.08;
    ctx.save(); ctx.translate(it.x, Math.max(30, y)); ctx.scale(k, k);
    ctx.font = '900 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.strokeText('向きが逆！', 0, 0);
    ctx.fillStyle = '#d0281c'; ctx.fillText('向きが逆！', 0, 0);
    ctx.restore();
  }

  function drawElevator(w, time) {
    var lv = w.level.elevator, e = w.elev;
    if (!lv) return;
    var boxes = [lv.a, lv.b];
    for (var k = 0; k < 2; k++) {
      var box = boxes[k], side = k === 0 ? 'a' : 'b';
      var dx0 = box.x + ELEV_DOOR_X, dw = ELEV_DOOR_W, dy = box.y - 16;
      var close = 0;
      if (e.side === side) {
        if (e.phase === 'closing') close = Math.min(1, e.t / P.ELEV_CLOSE);
        else if (e.phase === 'opening') close = 1 - Math.min(1, e.t / P.ELEV_OPEN);
      } else if (side === 'b' && e.side === 'a') close = 1;   // 5階のドアは着くまで閉まっている
      ctx.fillStyle = '#9aa7b4';
      var half = dw / 2 * close;
      ctx.fillRect(dx0, dy + 4, half, 8); ctx.fillRect(dx0 + dw - half, dy + 4, half, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(k === 0 ? 'エレベーター 1F' : 'エレベーター 5F', box.x + box.w / 2, box.y + box.h + 9);
      if (side === 'a' && e.side === 'a' && e.phase === 'open' && e.hold > 0) {
        ctx.strokeStyle = '#ffd93b'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(box.x + box.w / 2, box.y + box.h / 2, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e.hold / P.ELEV_HOLD); ctx.stroke();
      }
    }
  }

  // --- 花瓶・植木鉢・額縁 ---
  function drawProps(w, time) {
    for (var i = 0; i < w.props.length; i++) {
      var p = w.props[i];
      if (p.type === 'frame') { drawFrame(p, time); continue; }
      if (p.state > 0) continue;   // 割れた物は跡として room に描いてある
      var shiver = itemNear(w.item, p, 16) ? Math.sin(time * 45) * 1.6 : 0;   // 荷物が近づくとカタカタふるえる
      ctx.save(); ctx.translate(shiver, 0);
      if (p.type === 'vase') {
        ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#4f7fd0'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e9f0ff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.45, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e84d7a'; ctx.beginPath(); ctx.arc(p.x - 3, p.y - 3, 3, 0, Math.PI * 2); ctx.arc(p.x + 3, p.y - 1, 3, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c8673a'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3f9a45';
        for (var k = 0; k < 5; k++) { var a = k * 1.256 + 0.3; ctx.beginPath(); ctx.ellipse(p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6, 6, 3, a, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.strokeStyle = '#1c2440'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  // 荷物の当たり円が、小物のふちから margin 以内に来ているか
  function itemNear(it, p, margin) {
    for (var c = 0; c < it.shape.circles.length; c++) {
      var q = it.shape.circles[c];
      Ph.toWorld(it, q.x, q.y, tmpH);
      var dx = tmpH.x - p.x, dy = tmpH.y - p.y, lim = q.r + p.r + margin;
      if (dx * dx + dy * dy < lim * lim) return true;
    }
    return false;
  }
  function drawFrame(p, time) {
    if (p.state >= 2) return;
    var ang = { right: 0, left: Math.PI, down: Math.PI / 2, up: -Math.PI / 2 }[p.face] || 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    // 壁から少し出た所に掛かっている（真上から見て薄い板）
    var tilt = p.state === 1 ? 0.35 + Math.sin(time * 6) * 0.05 : 0;
    ctx.rotate(tilt);
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(0, -16, 6, 32);
    ctx.fillStyle = '#ffe08a'; ctx.fillRect(2, -12, 3, 24);
    ctx.restore();
  }

  // --- 猫（こんぶ） ---
  function drawCat(c, time) {
    ctx.save();
    ctx.translate(c.x, c.y);
    if (c.state === 'run') {
      // 毛を逆立てて全力で逃げる（走る向きに体を向け、足をばたつかせる）
      var to = c.spots[c.spot], run = Math.sin(time * 40) * 5;
      ctx.fillStyle = '#fff'; ctx.font = '900 20px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.strokeStyle = '#a33'; ctx.lineWidth = 4;
      ctx.strokeText('！', 0, -24); ctx.fillText('！', 0, -24);
      ctx.rotate(Math.atan2(to.y - c.fromY, to.x - c.fromX));
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-24, -5); ctx.lineTo(-44, -7); ctx.moveTo(-24, 5); ctx.lineTo(-40, 7); ctx.stroke();
      ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 4; ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(-14 + run, -11); ctx.moveTo(-10, 0); ctx.lineTo(-14 - run, 11); ctx.moveTo(10, 0); ctx.lineTo(14 - run, -11); ctx.moveTo(10, 0); ctx.lineTo(14 + run, 11); ctx.moveTo(-18, 0); ctx.lineTo(-32, run * 0.5); ctx.stroke();
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath();
      for (var q = 0; q < 24; q++) { var qa = q * Math.PI / 12, qr = q % 2 ? 1 : 1.25; ctx.lineTo(Math.cos(qa) * 20 * qr, Math.sin(qa) * 9 * qr); }
      ctx.fill();
      ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(15, -4, 2.4, 0, Math.PI * 2); ctx.arc(15, 4, 2.4, 0, Math.PI * 2); ctx.fill();
    } else {
      var breath = 1 + Math.sin(time * 2) * 0.03, twitch = (time * 0.4 + c.x) % 1 < 0.06 ? 4 : 0;   // 寝息と、ぴくっと動く耳
      ctx.scale(breath, breath);
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(0, 0, P.CAT_RADIUS + 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1b1b';
      ctx.beginPath(); ctx.arc(0, 0, P.CAT_RADIUS, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(-6 - twitch, -20); ctx.lineTo(-2, -12); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(6, -20); ctx.lineTo(2, -12); ctx.fill();
      ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(4, 4, 17, 0.2, 1.6); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-3, -4); ctx.moveTo(3, -4); ctx.lineTo(7, -4); ctx.stroke();
      var zz = (time * 0.8) % 1;
      ctx.fillStyle = 'rgba(255,255,255,' + (1 - zz) + ')'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('z', 14 + zz * 8, -16 - zz * 14);
    }
    ctx.restore();
  }

  // --- こぼれ物 ---
  function drawDebris(w, time) {
    for (var i = 0; i < w.debris.length; i++) {
      var d = w.debris[i];
      ctx.save();
      var hop = d.kind === 'fish' ? Math.abs(Math.sin(time * 8 + i)) * 11 : 0;
      if (d.kind === 'fish') {          // 水たまりと影の上でぴちぴち跳ねる
        ctx.fillStyle = 'rgba(110,180,230,0.35)'; ctx.beginPath(); ctx.ellipse(d.x, d.y + 3, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(d.x, d.y + 3, 8 - hop * 0.3, 3, 0, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'kotatsuTop') { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(d.x - 24, d.y - 22, 54, 54); }
      ctx.translate(d.x, d.y - hop); ctx.rotate(d.kind === 'fish' ? Math.sin(time * 16 + i) * 0.9 : d.rot);
      switch (d.kind) {
        case 'cushion': ctx.fillStyle = '#e8a33c'; roundRect(-10, -10, 20, 20, 5); ctx.fill(); ctx.strokeStyle = '#b87414'; ctx.lineWidth = 1.5; ctx.stroke(); break;
        case 'egg': ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.ellipse(0, 0, 6, 4.5, 0, 0, Math.PI * 2); ctx.fill(); break;
        case 'pudding': ctx.fillStyle = '#f5d36b'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#7a4416'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill(); break;
        case 'milk': ctx.fillStyle = '#fff'; ctx.fillRect(-4, -7, 8, 14); ctx.fillStyle = '#3a7bd5'; ctx.fillRect(-4, -2, 8, 4); break;
        case 'takuan': ctx.fillStyle = '#f2d21c'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#c9a90c'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.stroke(); break;
        case 'mikan': ctx.fillStyle = '#ff9a2a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#3f8a3a'; ctx.fillRect(-1, -7, 3, 3); break;
        case 'kotatsuTop': ctx.fillStyle = '#c98f52'; roundRect(-27, -27, 54, 54, 4); ctx.fill(); ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = 2; ctx.stroke(); break;
        case 'fish':
          ctx.fillStyle = '#ff6a1a'; ctx.strokeStyle = '#8a2a05'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-15, -6 + Math.sin(time * 30) * 3); ctx.lineTo(-15, 6 + Math.sin(time * 30) * 3); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, -1, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(5.5, -1, 1.1, 0, Math.PI * 2); ctx.fill();
          break;
      }
      ctx.restore();
    }
  }

  // --- 荷物 ---
  function drawItemShadow(it) {
    var def = it.def;
    var heavy = def.mass >= P.HEAVY_DROP_MASS;
    var off = it.lifted ? (heavy ? 7 : 11) : 3;       // 重い荷物はあまり浮かない
    var sx = off, sy = off + 1;
    if (it.tilt >= 0) {
      // 下がっている側（押していない側）へ影がずれる
      Ph.handleWorld(it, 1 - it.tilt, tmpH);
      sx += (tmpH.x - it.x) * 0.08; sy += (tmpH.y - it.y) * 0.08;
    }
    ctx.save();
    ctx.translate(it.x + sx, it.y + sy); ctx.rotate(it.a);
    ctx.fillStyle = it.lifted ? 'rgba(0,0,0,0.18)' : (heavy ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.26)');
    it.shape.rects.forEach(function (r) { roundRect(r.x, r.y, r.w, r.h, 6); ctx.fill(); });
    ctx.restore();
  }

  // w … 運んでいる荷物のとき（置いたものは null）
  function drawItem(it, s, w) {
    var L = it.def.length, T = it.def.thick;
    ctx.save();
    ctx.translate(it.x, it.y); ctx.rotate(it.a);
    var sc = w && it.lifted ? LIFT_SCALE : 1;
    if (w && s.squash > 0) { var sq = Math.sin(s.squash * Math.PI * 1.5) * s.squash; ctx.scale(1 - 0.08 * sq, 1 + 0.16 * sq); }   // 落ちてつぶれ、ぷるんと戻る
    ctx.scale(sc, sc);
    Items.draw(ctx, it, s.time, w);
    if (w && it.lifted) { Items.outlinePath(ctx, it, 0); ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.stroke(); }   // 浮いているしるし
    if (w) {
      // 片持ち：下がっている側を暗く
      if (it.tilt >= 0) {
        var side = it.tilt === 0 ? 1 : -1;  // 押していない側の端
        var g = ctx.createLinearGradient(0, 0, side * L / 2, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
        ctx.fillStyle = g; ctx.fillRect(-L / 2, -T / 2, L, T);
      }
      // 取っ手（A=前田、B=後藤）の印
      var h = it.shape.handles;
      for (var i = 0; i < 2; i++) {           // 前田＝まる、後藤＝ひし形（色だけに頼らない）
        ctx.fillStyle = playerColor(i, s); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        mark(i, h[i].x, h[i].y, 5); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }
  // ベストの幽霊：{x, y, a}
  function drawGhost(w, g) {
    ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.a);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.fillStyle = 'rgba(180,220,255,0.12)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
    w.item.shape.rects.forEach(function (r) { roundRect(r.x, r.y, r.w, r.h, 6); ctx.fill(); ctx.stroke(); });
    ctx.restore();
  }
  // 証拠映像：事故の瞬間の赤丸と「犯人」の札
  // まわりを暗くし、赤ペンでぐるっと丸を描き、犯人を点線で囲み、木の札がドンと押される
  function drawEvidence(e, zoom) {
    var k = e.t - e.showT, R = 58;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.rect(0, 0, P.WORLD_W, P.WORLD_H); ctx.arc(e.x, e.y, R + 6, 0, Math.PI * 2); ctx.fill('evenodd');
    ctx.strokeStyle = '#ff2a1a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(e.x, e.y, R, -2, -2 + Math.PI * 2.1 * easeOut(k / 0.3)); ctx.stroke();
    var c0 = e.who === 0 || e.who === 1 ? e.who : -1;
    // 犯人の作業員をスポットライトで囲んで「ギクッ」
    for (var i = 0; i < 2; i++) {
      if (c0 >= 0 && i !== c0) continue;
      var bx = e.x + (bodies[i].x - e.x) * zoom, by = e.y + (bodies[i].y - e.y) * zoom;
      ctx.strokeStyle = i === 0 ? COLOR.p1 : COLOR.p2; ctx.lineWidth = 4; ctx.setLineDash([7, 8]);
      ctx.beginPath(); ctx.arc(bx, by, 26, e.t * 3, e.t * 3 + Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '900 18px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#222'; ctx.fillStyle = '#fff'; ctx.strokeText('ギクッ', bx, by + 40); ctx.fillText('ギクッ', bx, by + 40);
    }
    ctx.lineCap = 'butt';
    var s = k < 0.15 ? 0 : 1 + (1 - easeOut((k - 0.15) / 0.22)) * 1.6;     // 上から降ってきて押される
    if (s <= 0) return;
    ctx.font = '900 30px ' + FONT;
    var tw = ctx.measureText(e.label).width + 44;
    var x = Math.max(tw / 2 + 20, Math.min(P.WORLD_W - tw / 2 - 20, e.x)), y = e.y > 190 ? e.y - R - 52 : e.y + R + 60;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.06); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(-tw / 2 + 4, -24, tw, 58, 6); ctx.fill();
    ctx.fillStyle = '#e9c88f'; roundRect(-tw / 2, -29, tw, 58, 6); ctx.fill();
    ctx.strokeStyle = '#6b3d12'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,70,20,0.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-tw / 2 + 8, -14); ctx.lineTo(tw / 2 - 8, -17); ctx.moveTo(-tw / 2 + 8, 16); ctx.lineTo(tw / 2 - 8, 18); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 6; ctx.strokeStyle = '#fff';
    ctx.strokeText(e.label, 0, 1); ctx.fillStyle = '#c21d12'; ctx.fillText(e.label, 0, 1);
    ctx.restore();
  }
  function playerColor(i, s) { return i === 0 ? COLOR.p1 : (s.mode === 'solo' ? COLOR.murata : COLOR.p2); }
  // 前田＝まる、後藤＝ひし形の印
  function mark(i, x, y, r) {
    ctx.beginPath();
    if (i === 0) ctx.arc(x, y, r, 0, Math.PI * 2);
    else { r *= 1.25; ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
  }

  // --- 作業員と腕 ---
  // 見た目の位置：持っている間は、取っ手から荷物の外側へ BODY_OFFSET ずらす（当たり判定は p.x, p.y のまま）
  var BODY_OFFSET = P.PLAYER_RADIUS + 5;
  var bodies = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  function computeBodyPositions(w) {
    var it = w.item, c = Math.cos(it.a), sn = Math.sin(it.a);
    for (var i = 0; i < 2; i++) {
      var p = w.players[i], d = it.shape.handleDirs[i];
      var dx = d.x * c - d.y * sn, dy = d.x * sn + d.y * c;
      if (p.holding && !w.hoist) { bodies[i].x = p.x + dx * BODY_OFFSET; bodies[i].y = p.y + dy * BODY_OFFSET; }
      else { bodies[i].x = p.x; bodies[i].y = p.y; }
    }
  }

  function drawPlayers(w, s) {
    for (var i = 0; i < 2; i++) drawWorker(w, i, s);
  }
  function drawWorker(w, i, s) {
    var p = w.players[i], color = playerColor(i, s), murata = i === 1 && s.mode === 'solo';
    var b = bodies[i], R = P.PLAYER_RADIUS, t = s.time;
    var strain = p.holding && p.stretch > P.GRIP_BREAK_DIST * P.ARM_STRAIN_RATIO;
    var groan = w.item.tilt >= 0 && w.item.tilt !== i && p.holding;       // 片持ちで重い側
    var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy), moving = sp > 12;
    var heavy = p.holding && w.item.def.mass >= P.HEAVY_DROP_MASS;
    var ph = anim.walk[i] * (heavy ? 1.6 : 1), swing = moving ? Math.sin(ph) : 0;   // 重い荷物ほど小またで、体が左右に揺れる
    var since = anim.endAt >= 0 ? t - anim.endAt : -1;
    var cheer = w.state === 'clear' && since >= 0, sad = w.state === 'fail';
    var hop = cheer ? Math.abs(Math.sin(since * 8)) * 12 * Math.max(0.25, 1 - since * 0.5) : 0;
    var dir = s.facing[i] + swing * (heavy ? 0.22 : 0.1);
    var fall = p.stun > 0 ? 1 - p.stun / P.STUN_TIME : -1;                // 0→1：後ろへ1回転して尻もち
    var ex, k;
    if (fall >= 0) dir += (1 - easeOut(fall / 0.55)) * Math.PI * 2;

    // 影と、足もとの色の輪（2人を見分けるしるし）
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(b.x + 2, b.y + 3, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.arc(b.x, b.y, R + 2.5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();

    ctx.save();
    ctx.translate(b.x, b.y - hop); ctx.rotate(dir);      // ここから先は右（+x）が体の前
    if (fall >= 0) { var sq = 1 + Math.sin(Math.min(1, fall / 0.55) * Math.PI) * 0.35; ctx.scale(sq, 2 - sq); }
    // 足
    ctx.fillStyle = '#3b2a1f';
    if (fall >= 0) { ctx.beginPath(); ctx.ellipse(13, -6, 5, 3.5, -0.4, 0, Math.PI * 2); ctx.ellipse(13, 6, 5, 3.5, 0.4, 0, Math.PI * 2); ctx.fill(); }   // 投げ出した足
    else {
      var stride = heavy ? 4 : 8;
      ctx.beginPath(); ctx.ellipse(swing * stride + 1, -6, 6, 3.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-swing * stride + 1, 6, 6, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 体（作業着）：前田は白いたすき、後藤は横しま
    ctx.fillStyle = color; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-1, 0, 9.5, R, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath();
    if (i === 0) { ctx.moveTo(-8, -6); ctx.lineTo(5, 9); ctx.moveTo(-8, 6); ctx.lineTo(5, -9); }
    else { ctx.moveTo(-8, -9.5); ctx.lineTo(6, -9.5); ctx.moveTo(-8, 9.5); ctx.lineTo(6, 9.5); }
    ctx.stroke();
    // 手（荷物を持っていないとき）
    if (!p.holding && !w.hoist && fall < 0 && !cheer) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 1;
      for (k = -1; k <= 1; k += 2) { ctx.beginPath(); ctx.arc(3 - k * swing * 6, k * 13, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
    // 頭
    var red = strain || groan;
    ctx.fillStyle = red ? '#f0776a' : (sad ? '#dfc3ae' : COLOR.skin); ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(2, 0, 8.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 髪・帽子：前田＝黒の短髪、後藤＝茶色のつんつん髪、ムラタくん＝後ろ前の帽子
    ctx.fillStyle = murata ? '#3f7a46' : (i === 0 ? '#241a15' : '#8a5426');
    ctx.beginPath(); ctx.arc(2, 0, 8.8, 1.45, Math.PI * 2 - 1.45); ctx.fill();
    if (murata) { ctx.fillRect(-12, -5, 6, 10); }
    else if (i === 1) { ctx.beginPath(); for (k = -2; k <= 2; k++) { ctx.moveTo(-4, k * 3.2 - 2.4); ctx.lineTo(-11, k * 4); ctx.lineTo(-4, k * 3.2 + 2.4); } ctx.fill(); }
    // はちまき（結び目のはしが歩くたびに揺れる）
    if (!murata) {
      var band = i === 0 ? COLOR.band1 : COLOR.band2, wag = Math.sin(t * 9 + i) * (moving ? 3 : 1);
      for (k = 0; k < 2; k++) {                // 濃いふち → 布の色
        ctx.strokeStyle = k ? band : '#2b1d14'; ctx.lineWidth = k ? 3 : 4.6;
        ctx.beginPath(); ctx.moveTo(4, -8.5); ctx.lineTo(4, 8.5); ctx.stroke();
        if (k) ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-14, -4 + wag); ctx.moveTo(-5, 0); ctx.lineTo(-13, 5 + wag); ctx.stroke();
      }
    }
    // 顔
    ctx.fillStyle = ctx.strokeStyle = '#221610'; ctx.lineWidth = 1.5;
    for (k = -1; k <= 1; k += 2) {
      ex = 7.4;
      ctx.beginPath();
      if (fall >= 0) { ctx.moveTo(ex - 2, k * 3.4 - 2); ctx.lineTo(ex + 2, k * 3.4 + 2); ctx.moveTo(ex - 2, k * 3.4 + 2); ctx.lineTo(ex + 2, k * 3.4 - 2); ctx.stroke(); }
      else if (red) { ctx.moveTo(ex - 1.5, k * 5); ctx.lineTo(ex + 1, k * 2.2); ctx.stroke(); }                     // ぎゅっとつぶった目
      else if (cheer) { ctx.arc(ex - 1, k * 3.4, 2, -1.2, 1.2); ctx.stroke(); }                                    // にっこり
      else { ctx.arc(ex, k * 3.2, 1.6, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();

    // 腕を上げて大喜び（その場でエア・ハイタッチ）／汗／しょんぼり／頭をかくムラタくん
    if (cheer) arms(b.x, b.y - hop, color, since);
    if (red) sweat(b.x, b.y, t, i);
    if (sad) gloom(b.x, b.y, t);
    if (murata && !moving && !cheer && fall < 0 && w.bill.blame[1] > w.bill.blame[0]) scratchHead(b.x, b.y, color, t);
    // 尻もちの星
    if (p.stun > 0) {
      for (k = 0; k < 3; k++) {
        var a = t * 6 + k * 2.1;
        star(b.x + Math.cos(a) * 15, b.y - 18 + Math.sin(a) * 5, 5, '#ffe14d');
      }
    }
  }
  function arms(x, y, color, since) {
    var wave = Math.sin(since * 16) * 2;
    for (var k = -1; k <= 1; k += 2) {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(x + k * 9, y); ctx.lineTo(x + k * 15 + wave, y - 20); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = 5.5; ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + k * 15 + wave, y - 22, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    if (since < 0.5) star(x + 15, y - 24, 6 + since * 16, 'rgba(255,225,77,' + (1 - since * 2).toFixed(2) + ')');   // パン！
  }
  function sweat(x, y, t, seed) {
    ctx.fillStyle = '#6fc3f2';
    for (var k = 0; k < 3; k++) {
      var f = (t * 2.2 + k * 0.33 + seed * 0.17) % 1, a = -0.6 - k * 0.95;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * (12 + f * 16), y + Math.sin(a) * (12 + f * 16), 2.6 * (1 - f * 0.6), 3.6 * (1 - f * 0.6), 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  function gloom(x, y, t) {
    ctx.strokeStyle = '#4b5a8a'; ctx.lineWidth = 2;
    ctx.beginPath(); for (var k = -2; k <= 2; k++) { ctx.moveTo(x + k * 5, y - 24); ctx.lineTo(x + k * 5, y - 15 + Math.sin(t * 2 + k) * 1.5); } ctx.stroke();
  }
  function scratchHead(x, y, color, t) {
    var sx = x + 9 + Math.sin(t * 18) * 2.5, sy = y - 6;
    ctx.lineCap = 'round'; ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + 12, y + 8); ctx.quadraticCurveTo(x + 22, y, sx, sy); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6fc3f2'; ctx.beginPath(); ctx.ellipse(x - 12, y - 10, 2.5, 4, 0.4, 0, Math.PI * 2); ctx.fill();
  }

  // 名札・かけ声・持ち直しの目印（停電でも見えるよう、闇より上に描く）
  var tagWidth = {};
  function drawNameTags(w, s) {
    for (var i = 0; i < 2; i++) {
      var p = w.players[i], b = bodies[i], color = playerColor(i, s), name = s.names[i];
      if (s.dark) { ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.x, b.y, P.PLAYER_RADIUS + 2.5, 0, Math.PI * 2); ctx.stroke(); }
      if (!p.holding && !w.hoist && w.state === 'play') {        // 手が離れている：取っ手で待つ印と、そこへの点線
        Ph.handleWorld(w.item, i, tmpH);
        var pulse = 12 + Math.sin(s.time * 6) * 3;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; mark(i, tmpH.x, tmpH.y, pulse); ctx.stroke();
        ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
        ctx.setLineDash([4, 7]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(tmpH.x, tmpH.y); ctx.stroke(); ctx.setLineDash([]);
      }
      var k = uiK, key = name + k;
      ctx.font = 'bold ' + 13 * k + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      var tw = tagWidth[key] || (tagWidth[key] = ctx.measureText(name).width);
      var y = Math.max(11 * k, b.y - 21 - 9 * k), W = tw + 30 * k;
      ctx.globalAlpha = w.state === 'play' && w.time > TAG_FADE_AFTER && !s.evidence ? TAG_FADE : 1;
      ctx.fillStyle = 'rgba(35,24,16,0.82)'; roundRect(b.x - W / 2, y - 9 * k, W, 18 * k, 9 * k); ctx.fill();
      ctx.fillStyle = color; mark(i, b.x - W / 2 + 10 * k, y, 5 * k); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(name, b.x + 7 * k, y + 0.5);
      ctx.globalAlpha = 1;
      if (s.essa && s.essa.i === i && s.essa.t > 0) {
        var lift = (1 - s.essa.t / 0.4) * 8, say = i === 0 ? 'えっさ' : 'ほいさ';
        ctx.fillStyle = '#ffe9a8'; ctx.strokeStyle = '#5b3414'; ctx.lineWidth = 4; ctx.font = '900 ' + 16 * k + 'px ' + FONT;
        ctx.strokeText(say, b.x, y - 18 * k - lift); ctx.fillText(say, b.x, y - 18 * k - lift);
      }
      if (w.item.tilt >= 0 && w.item.tilt !== i && p.holding) {   // 片持ちで重い側
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7a1c12'; ctx.lineWidth = 4; ctx.font = '900 16px ' + FONT;
        ctx.strokeText('ぐぬぬ…', b.x, b.y + 30); ctx.fillText('ぐぬぬ…', b.x, b.y + 30);
      }
    }
  }

  function drawArms(w, s) {
    var it = w.item, time = s.time, shake = w.vibe && w.vibe.strongLeft > 0 ? Math.sin(time * 70) * 5 : 0;   // マッサージチェア強モードは腕が波打つ
    for (var i = 0; i < 2; i++) {
      var p = w.players[i], color = playerColor(i, s);
      // すっぽ抜けた腕：ゴムのように縮んで戻る
      var sn = s.snap && s.snap[i];
      if (sn && sn.t > 0) {
        var f = sn.t / sn.dur, sx = bodies[i].x + (sn.x - bodies[i].x) * f * f, sy = bodies[i].y + (sn.y - bodies[i].y) * f * f;
        ctx.lineCap = 'round'; ctx.strokeStyle = COLOR.skin; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(bodies[i].x, bodies[i].y);
        for (var q = 1; q <= 6; q++) ctx.lineTo(bodies[i].x + (sx - bodies[i].x) * q / 6 + (q < 6 ? (q % 2 ? 5 : -5) : 0), bodies[i].y + (sy - bodies[i].y) * q / 6);
        ctx.stroke(); ctx.lineCap = 'butt';
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();
      }
      if (!p.holding) continue;
      Ph.handleWorld(it, i, tmpH);
      var ratio = Math.min(1, p.stretch / P.GRIP_BREAK_DIST);
      var b = bodies[i];
      var dx = tmpH.x - b.x, dy = tmpH.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
      var width = 5.5 - ratio * 3;             // 伸びるほど細く、赤くなる
      var wob = shake + (ratio > P.ARM_STRAIN_RATIO ? Math.sin(time * 60) * 4 * (ratio - P.ARM_STRAIN_RATIO) / (1 - P.ARM_STRAIN_RATIO) : 0);
      var nx = d > 0 ? -dy / d : 0, ny = d > 0 ? dx / d : 0;
      ctx.lineCap = 'round';
      for (var side = -1; side <= 1; side += 2) {   // 両手
        var ox0 = b.x + nx * 8 * side, oy0 = b.y + ny * 8 * side, tx = tmpH.x + nx * 5 * side, ty = tmpH.y + ny * 5 * side;
        ctx.beginPath(); ctx.moveTo(ox0, oy0);
        ctx.quadraticCurveTo((ox0 + tx) / 2 + nx * wob, (oy0 + ty) / 2 + ny * wob, tx, ty);
        ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = width + 2.5; ctx.stroke();
        ctx.strokeStyle = ratio > P.ARM_STRAIN_RATIO ? '#f0776a' : color; ctx.lineWidth = width; ctx.stroke();
        // 軍手
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
  }

  // 持ち上げゲージ（荷物の上の弧）
  function drawLiftGauge(w) {
    if (!w.liftEnabled || w.hoist) return;
    var it = w.item, max = it.def.liftTime;
    if (!it.lifted && it.liftGauge >= max - 0.01) return;
    var r = 18, x = it.x, y = it.y - it.shape.reach - 14;
    var frac = it.liftGauge / max;
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = frac > 0.3 ? (it.lifted ? '#7be07b' : '#cfe8cf') : '#ff6b5b';
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI, Math.PI + Math.PI * frac); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // 吹き出し：依頼人はHUD、ムラタくんは作業員の上
  function drawBubbles(w, s) {
    if (s.murataSay && s.murataSay.t > 0) {
      var p = bodies[1];
      bubble(s.murataSay.text, p.x, p.y - 12 - 30 * uiK, 13 * uiK, 'rgba(255,255,255,0.95)', '#123');
    }
  }
  function bubble(text, x, y, size, bg, fg) {
    ctx.font = 'bold ' + size + 'px sans-serif';
    var tw = ctx.measureText(text).width + 14, th = size + 10;
    var bx = Math.max(4, Math.min(P.WORLD_W - tw - 4, x - tw / 2));
    ctx.fillStyle = bg;
    roundRect(bx, y - th / 2, tw, th, 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 5, y + th / 2 - 1); ctx.lineTo(x + 5, y + th / 2 - 1); ctx.lineTo(x, y + th / 2 + 7); ctx.fill();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + tw / 2, y);
  }

  // --- 情報帯 ---
  function drawHud(w, s) {
    ctx.fillStyle = COLOR.hud;
    var k = uiK, left = k > 1 ? -Math.min(HUD_MARGIN, ox / scale) : 0;   // スマホは左右の余白も使う
    ctx.fillRect(left, 0, LOGICAL_W - left * 2, P.HUD_H);
    // 残り時間
    var t = Math.ceil(w.timeLeft);
    var danger = w.timeLeft <= 10 && w.state === 'play';
    var pulse = danger ? 1 + 0.15 * Math.abs(Math.sin(s.time * Math.PI * 2)) : 1;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#bfae99'; ctx.font = 'bold ' + 12 * k + 'px sans-serif';
    ctx.fillText('残り', left + 14, P.HUD_H / 2);
    ctx.save(); ctx.translate(left + 14 + 34 * k, P.HUD_H / 2); ctx.scale(pulse, pulse);
    ctx.fillStyle = danger ? '#ff5544' : '#fff'; ctx.font = 'bold ' + 26 * k + 'px sans-serif';
    ctx.fillText(String(t), 0, 1);
    ctx.restore();
    ctx.fillStyle = '#bfae99'; ctx.font = 'bold ' + 12 * k + 'px sans-serif';
    ctx.fillText('秒', left + 14 + 78 * k, P.HUD_H / 2);
    // 現場名は、上部中央のボタンに触れない幅まで縮める
    var nameX = left + 14 + 106 * k, nameW = LOGICAL_W / 2 - BUTTONS_HALF / scale - 8 - nameX;
    var title = w.level.id + '　' + w.level.name + (w.kinds.length > 1 ? '　荷物 ' + (w.itemIndex + 1) + '/' + w.kinds.length : '');
    ctx.fillStyle = '#e8d9c4'; fitFont(title, 14 * k, nameW);
    ctx.fillText(title, nameX, k > 1 ? 13 : 15);
    // ★3 の条件（時間と修理代）
    var s3 = (w.level.star3Time || 0) * (w.timeLimit / w.level.timeLimit / P.TIME_EASE) - (w.timeLimit - w.timeLeft);
    var limit = FM.Billing.repairLimitFor(w.level);
    var okRepair = w.bill.repairs <= limit;
    ctx.font = 'bold ' + 11 * k + 'px sans-serif';
    ctx.fillStyle = s3 > 0 && okRepair ? '#ffd76a' : '#cbbca8';
    ctx.fillText(s3 > 0 && okRepair ? '★3 あと' + Math.ceil(s3) + '秒' + (k > 1 ? '' : '・修理代 ' + FM.Billing.yen(limit) + ' まで') : '★2ねらい！', nameX, 34);
    // 手取りメーター（基本報酬から減っていく）
    var base = w.level.basePay, now = base - w.bill.repairs;
    var mw = 200, mx = Math.max(600, LOGICAL_W / 2 + BUTTONS_HALF / scale + 8);   // 上部中央のボタン（一時停止など）と重ならない位置
    ctx.save();
    ctx.translate(mx + mw / 2 + Math.sin(anim.payPop * 30) * anim.payPop * 5, P.HUD_H / 2); ctx.scale(1 + anim.payPop * 0.12, 1 + anim.payPop * 0.12); ctx.translate(-mx - mw / 2, -P.HUD_H / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(mx, 10, mw, 24, 7); ctx.fill();
    var frac = Math.max(0, Math.min(1, now / base)), lag = Math.max(frac, Math.min(1, (base - anim.paid) / base));
    ctx.fillStyle = '#ff5a48'; roundRect(mx, 10, mw * lag, 24, 7); ctx.fill();       // 減った分は赤く残り、あとから縮む
    ctx.fillStyle = frac > 0.6 ? '#4fae52' : (frac > 0.3 ? '#d99a22' : '#c9402f');
    roundRect(mx, 10, mw * frac, 24, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.font = 'bold ' + Math.min(22, 16 * k) + 'px ' + FONT; ctx.textAlign = 'center';
    ctx.strokeText('手取り ' + FM.Billing.yen(now), mx + mw / 2, P.HUD_H / 2 + 1); ctx.fillText('手取り ' + FM.Billing.yen(now), mx + mw / 2, P.HUD_H / 2 + 1);
    ctx.restore();
    // 依頼人：表情が変わるとぴょんと弾み、大事件のときは身を乗り出して白目
    var cl = FM.Story.clientOf(w.level), shock = s.clientShock > 0 ? Math.min(1, s.clientShock * 4) : 0;
    var jit = shock ? Math.sin(s.time * 55) * 2 : 0;
    Scene.client(ctx, cl.id, 905 + jit, P.HUD_H / 2 + 2 + shock * 16 - Math.sin(anim.moodPop * Math.PI) * 4, shock ? 3 : FM.Billing.clientMood(w), 0.9 + shock * 0.75 + Math.sin(anim.moodPop * Math.PI) * 0.25);
    if (s.clientSay && s.clientSay.t > 0) {
      ctx.save();
      ctx.font = 'bold ' + 15 * k + 'px ' + FONT;
      var tw = ctx.measureText(s.clientSay.text).width + 18, bh = 24 * k;
      var bx = 860 - tw, by = P.HUD_H + 8;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      roundRect(bx, by, tw, bh, 8); ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx + tw - 14, by); ctx.lineTo(bx + tw - 4, by); ctx.lineTo(bx + tw + 6, by - 8); ctx.fill();
      ctx.fillStyle = '#4a2b14'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.clientSay.text, bx + tw / 2, by + bh / 2);
      ctx.restore();
    }
  }

  // 幅 maxW に収まる大きさの文字にする（size より大きくはしない）。前回と同じなら測り直さない
  var fitCache = {};
  function fitFont(text, size, maxW) {
    var key = text + '|' + size + '|' + Math.round(maxW), font = fitCache[key];
    if (!font) {
      ctx.font = 'bold ' + size + 'px sans-serif';
      var tw = ctx.measureText(text).width;
      font = fitCache[key] = 'bold ' + (tw > maxW ? size * maxW / tw : size).toFixed(1) + 'px sans-serif';
    }
    ctx.font = font;
  }

  // いま運んでいる荷物で床が削れるか。削っている間は赤く点滅する
  function drawFloorInfo(w, s) {
    if (w.hoist || (w.state !== 'intro' && w.state !== 'play')) return;
    var it = w.item, info = P.floorInfo(it.kind), bad = it.dragging, safe = it.def.dragScratch === 'always' && it.lifted;
    var text = it.def.name + '　' + (bad ? '床が削れてる！' : safe ? '床：今は削れない' : info.short);
    var k = uiK, h = 26 * k;
    ctx.save();
    ctx.font = 'bold ' + 14 * k + 'px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    var tw = ctx.measureText(text).width + 22, x = 10, y = P.HUD_H + 6;
    ctx.fillStyle = bad ? (Math.sin(s.time * 14) > 0 ? 'rgba(214,40,30,0.95)' : 'rgba(150,24,18,0.95)') : 'rgba(30,22,15,0.82)';
    roundRect(x, y, tw, h, 8); ctx.fill();
    ctx.fillStyle = bad ? '#fff' : (safe ? '#9fe0a0' : info.color);
    ctx.fillText(text, x + 11, y + h / 2 + 1);
    ctx.restore();
  }

  function drawHint(text, alpha) {
    var h = 36 * uiK;
    ctx.save();
    ctx.globalAlpha = alpha;
    fitFont(text, 18 * uiK, LOGICAL_W - 60);
    var tw = ctx.measureText(text).width + 32;
    var x = LOGICAL_W / 2 - tw / 2, y = P.HUD_H + 60;
    ctx.fillStyle = 'rgba(30,22,15,0.85)'; roundRect(x, y, tw, h, 10); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, LOGICAL_W / 2, y + h / 2);
    ctx.restore();
  }

  function drawIntro(w, s) {
    ctx.save();
    ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = '#4a2b14'; ctx.fillStyle = '#fff6d8';
    var y = P.HUD_H + P.WORLD_H / 2;
    var hello = '「' + FM.Story.clientOf(w.level).hello.replace(/[「」]/g, ' ').trim() + '」';
    ctx.strokeText(hello, LOGICAL_W / 2, y); ctx.fillText(hello, LOGICAL_W / 2, y);
    ctx.lineWidth = 4;
    var sub = '荷物：' + w.kinds.map(function (k) { return FM.ITEMS[k].name; }).join(' → ');
    var lines = [sub];
    if (!w.hoist && w.kinds.length === 1) lines.push(P.floorInfo(w.kinds[0]).short);
    if (w.hoist) lines.push('前田：上下でロープを巻く・ゆるめる' + (w.hoist.def.down ? '' : '、赤い線の高さで「引き込む」'), '後藤：左右に歩いて、ロープで荷物を引っぱる');
    if (FM.Input.letGoVisible) lines.push(s.touch ? '「手」ボタン長押し：荷物を置いて、ドアを開けに行ける' : 'Q（前田）／ .（後藤）長押し：荷物を置いて、ドアを開けに行ける');
    lines.forEach(function (t, i) { var ly = y + 12 + (i + 1) * 24 * uiK; fitFont(t, 16 * uiK, LOGICAL_W - 40); ctx.strokeText(t, LOGICAL_W / 2, ly); ctx.fillText(t, LOGICAL_W / 2, ly); });
    ctx.restore();
  }

  // --- タッチ UI（CSS px 座標） ---
  function drawTouchUi(s) {
    if (!s.touch) return;
    var list = FM.Input.activeSticks();
    for (var i = 0; i < list.length; i++) {
      var p = list[i], col = p.player === 0 ? COLOR.p1 : COLOR.p2;
      ctx.globalAlpha = 0.35; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(p.cx, p.cy, P.STICK_RADIUS, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.8;
      var dx = p.x - p.cx, dy = p.y - p.cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > P.STICK_RADIUS) { dx *= P.STICK_RADIUS / d; dy *= P.STICK_RADIUS / d; }
      ctx.beginPath(); ctx.arc(p.cx + dx, p.cy + dy, 24, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (FM.Input.liftVisible) {
      var hoist = s.world && s.world.hoist;
      var players = s.mode === 'solo' || hoist ? [0] : [0, 1];
      players.forEach(function (pi) {
        var b = FM.Input.liftButtonCenter(pi), on = FM.Input.touchLift[pi];
        ctx.globalAlpha = on ? 0.9 : 0.5;
        ctx.fillStyle = pi === 0 ? COLOR.p1 : COLOR.p2;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (on ? 0.92 : 1), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(hoist ? '引き込む' : 'よいしょ', b.x, b.y);
      });
    }
    if (FM.Input.letGoVisible && s.world && s.world.state === 'play') {       // 手を離すボタン（ドアのある現場）
      for (var q = 0; q < (s.mode === 'solo' ? 1 : 2); q++) {
        var lb = FM.Input.letGoButtonCenter(q), pressed = FM.Input.touchLetGo[q], free = !s.world.players[q].holding;
        ctx.globalAlpha = pressed ? 0.95 : 0.55; ctx.fillStyle = free ? '#5b4a3a' : (q === 0 ? COLOR.p1 : COLOR.p2);
        ctx.beginPath(); ctx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(free ? '持つ' : '手', lb.x, lb.y);
      }
    }
    if (s.mode !== 'solo' && s.showDivider) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.moveTo(cssW / 2, 60); ctx.lineTo(cssW / 2, cssH); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // --- デバッグ ---
  function drawDebug(w) {
    var it = w.item;
    ctx.strokeStyle = 'rgba(255,0,255,0.8)'; ctx.lineWidth = 1;
    for (var i = 0; i < it.shape.circles.length; i++) {
      var c = it.shape.circles[i];
      Ph.toWorld(it, c.x, c.y, tmpH);
      ctx.beginPath(); ctx.arc(tmpH.x, tmpH.y, c.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,255,255,0.6)';
    w.itemWalls.forEach(function (r) { ctx.strokeRect(r.x, r.y, r.w, r.h); });
    ctx.strokeStyle = 'rgba(255,255,0,0.8)';
    (w.lows || []).forEach(function (r) { ctx.strokeRect(r.x, r.y, r.w, r.h); });
    for (var k = 0; k < 2; k++) {
      var p = w.players[k];
      Ph.handleWorld(it, k, tmpH);
      ctx.strokeStyle = p.holding ? '#0f0' : '#f00';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tmpH.x, tmpH.y); ctx.stroke();
      ctx.beginPath(); ctx.arc(tmpH.x, tmpH.y, P.GRIP_BREAK_DIST, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // いちばん壁に近い当たり円を赤く（G キー）
  function drawDebugGap(w) {
    var it = w.item, best = 1e9, bx = 0, by = 0, br = 0;
    it.shape.circles.forEach(function (c) {
      Ph.toWorld(it, c.x, c.y, tmpH);
      w.itemWalls.forEach(function (r) {
        var dx = Math.max(r.x - tmpH.x, 0, tmpH.x - r.x - r.w), dy = Math.max(r.y - tmpH.y, 0, tmpH.y - r.y - r.h);
        var g = Math.sqrt(dx * dx + dy * dy) - c.r;
        if (g < best) { best = g; bx = tmpH.x; by = tmpH.y; br = c.r; }
      });
    });
    ctx.fillStyle = 'rgba(255,0,0,0.6)'; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(best.toFixed(1) + 'px', bx, by - br - 10);
  }
  function drawDebugKeys(list) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(4, cssH - 26, Math.min(cssW - 8, 600), 22);
    ctx.fillStyle = '#9f9'; ctx.font = '12px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('keys: ' + list.join(' '), 10, cssH - 15);
  }

  // --- 小道具 ---
  function roundRect(x, y, w, h, r) {
    if (w <= 0 || h <= 0) { ctx.beginPath(); return; }
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function star(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }

  // 画面（CSS px）→ ワールド座標
  function screenToWorld(x, y) { return { x: (x - ox) / scale, y: (y - oy) / scale - P.HUD_H }; }

  FM.Render = {
    init: init, resize: resize, setLevel: setLevel, addMark: addMark, swapMarks: swapMarks, draw: draw,
    screenToWorld: screenToWorld, COLOR: COLOR, PLAYER_NAMES: PLAYER_NAMES
  };
})();
