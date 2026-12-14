/*
 * 難所と人の絵（design.md 4.4・4.5・7.2）：ドア・障子・住人・停電・吊り上げの断面図・依頼人
 * どれも「関数(描画先 c, ワールドや現場, 時間)」。状態は変えない（artist 向け）
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics;
  var h0 = { x: 0, y: 0 };

  function text(c, str, x, y, size, color, stroke) {
    c.font = 'bold ' + size + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (stroke) { c.lineWidth = 3; c.strokeStyle = stroke; c.strokeText(str, x, y); }
    c.fillStyle = color; c.fillText(str, x, y);
  }

  // ---------------------------------------------------------------
  // 閉まるドア（ちょうつがいを中心に開く）
  // ---------------------------------------------------------------
  function doors(c, w) {
    for (var i = 0; i < w.doors.length; i++) {
      var d = w.doors[i], vertical = d.h > d.w, len = vertical ? d.h : d.w, px, py, dir;
      if (vertical) { px = d.x + d.w / 2; py = d.hinge === 'bottom' ? d.y + d.h : d.y; dir = d.hinge === 'bottom' ? -Math.PI / 2 : Math.PI / 2; }
      else { py = d.y + d.h / 2; px = d.hinge === 'right' ? d.x + d.w : d.x; dir = d.hinge === 'right' ? Math.PI : 0; }
      // 敷居
      c.fillStyle = 'rgba(80,50,25,0.35)'; c.fillRect(d.x, d.y, d.w, d.h);
      c.save(); c.translate(px, py); c.rotate(dir - d.o * Math.PI * 0.5);
      c.globalAlpha = d.blocking ? 1 : 0.65;
      c.fillStyle = d.state === 'closing' ? '#c9752f' : '#a5652c';
      c.fillRect(0, -5, len, 10);
      c.strokeStyle = '#5b3414'; c.lineWidth = 2; c.strokeRect(0, -5, len, 10);
      c.fillStyle = '#ffd76a'; c.beginPath(); c.arc(len - 10, 0, 3.5, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  // ---------------------------------------------------------------
  // 障子（破れたら枠だけ残る）
  // ---------------------------------------------------------------
  function shoji(c, w) {
    for (var i = 0; i < w.shoji.length; i++) {
      var r = w.shoji[i];
      if (!r.broken) {
        c.fillStyle = '#fbf6e6'; c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = '#6b4420'; c.lineWidth = 2; c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        for (var y = r.y + 16; y < r.y + r.h; y += 16) { c.beginPath(); c.moveTo(r.x, y); c.lineTo(r.x + r.w, y); c.stroke(); }
      } else {
        c.fillStyle = '#a9793f'; c.fillRect(r.x, r.y, r.w, 6); c.fillRect(r.x, r.y + r.h - 6, r.w, 6);
        c.fillStyle = 'rgba(251,246,230,0.8)';
        for (var k = 0; k < 5; k++) { c.beginPath(); c.moveTo(r.x + 2, r.y + 6 + k * 3); c.lineTo(r.x + 12, r.y + 8 + k * 2); c.lineTo(r.x + 5 + k, r.y + 18 + k * 3); c.fill(); }
      }
    }
  }

  // ---------------------------------------------------------------
  // 通りかかる住人（look：0 買い物袋 / 1 犬の散歩 / 2 新聞）
  // ---------------------------------------------------------------
  function walkers(c, w, time) {
    for (var i = 0; i < w.walkers.length; i++) {
      var k = w.walkers[i], scared = k.stopLeft > 0;
      var hop = scared ? Math.abs(Math.sin(time * 14)) * 6 : Math.abs(Math.sin(time * 6 + i)) * (k.vx || k.vy ? 2 : 0);
      var look = (k.look || 0) % 3;
      c.save(); c.translate(k.x, k.y);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.arc(2, 4, P.WALKER_RADIUS, 0, Math.PI * 2); c.fill();
      c.translate(0, -hop);
      if (look === 1) { c.fillStyle = '#b98a52'; c.beginPath(); c.ellipse(14, 12, 8, 5, 0.3, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = ['#c06a9a', '#5a9a6a', '#7a7a9a'][look]; c.beginPath(); c.arc(0, 0, P.WALKER_RADIUS, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f3c9a0'; c.beginPath(); c.arc(0, -2, 8, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5a4636'; c.beginPath(); c.arc(0, -4, 8, Math.PI, 0); c.fill();
      if (look === 0) { c.fillStyle = '#f4f1ea'; c.fillRect(9, 2, 9, 11); c.fillStyle = '#5cb85c'; c.fillRect(11, -2, 3, 5); }
      if (look === 2) { c.fillStyle = '#eee'; c.fillRect(-16, 2, 10, 8); }
      c.restore();
      if (scared) text(c, 'わっ！', k.x, k.y - 28, 14, '#fff', '#a33');
      else if (k.waiting) text(c, '…', k.x, k.y - 22, 16, '#fff', '#333');
    }
  }

  // ---------------------------------------------------------------
  // 停電：別の Canvas に闇を塗り、懐中電灯の形にくりぬく
  // ---------------------------------------------------------------
  var dark = null, dctx = null;
  var DARK_SCALE = 0.5;                  // ぼけてよいので半分の解像度で描く
  function cone(x, y, face) {
    var R = P.TORCH_RANGE, half = P.TORCH_ANGLE / 2;
    var g = dctx.createRadialGradient(x, y, 8, x, y, R);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.65, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g;
    dctx.beginPath(); dctx.moveTo(x, y); dctx.arc(x, y, R, face - half, face + half); dctx.closePath(); dctx.fill();
    hole(x, y, P.TORCH_FOOT, 0.9);
  }
  function hole(x, y, r, a) {
    var g = dctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.beginPath(); dctx.arc(x, y, r, 0, Math.PI * 2); dctx.fill();
  }
  // bodies … 作業員の見た目の位置、flash … {x,y,t} 火花の明かり、night … 証拠映像（暗視カメラで少し明るい）
  function darkness(c, w, bodies, flash, night) {
    if (!dark) {
      dark = document.createElement('canvas');
      dark.width = P.WORLD_W * DARK_SCALE; dark.height = P.WORLD_H * DARK_SCALE;
      dctx = dark.getContext('2d');
    }
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, dark.width, dark.height);
    dctx.fillStyle = 'rgba(4,6,18,' + (night ? 0.55 : 1 - P.DARK_FLOOR_ALPHA) + ')';
    dctx.fillRect(0, 0, dark.width, dark.height);
    dctx.setTransform(DARK_SCALE, 0, 0, DARK_SCALE, 0, 0);
    dctx.globalCompositeOperation = 'destination-out';
    for (var i = 0; i < 2; i++) cone(bodies[i].x, bodies[i].y, w.players[i].face);
    hole(w.item.x, w.item.y, w.item.shape.reach + 24, 0.62);   // 荷物のまわりはうっすら見える
    for (var k = 0; k < w.walkers.length; k++) hole(w.walkers[k].x, w.walkers[k].y, 42, 0.85);   // 住人の灯り
    if (flash && flash.t > 0) hole(flash.x, flash.y, 110, Math.min(1, flash.t * 5));
    c.drawImage(dark, 0, 0, P.WORLD_W, P.WORLD_H);
    // 置き場は暗くても点線がうっすら光る
    var g = w.goal;
    c.save(); c.translate(g.x, g.y); c.rotate(g.a); c.setLineDash([8, 6]);
    c.strokeStyle = 'rgba(255,240,150,0.75)'; c.lineWidth = 2.5;
    w.item.shape.rects.forEach(function (r) { c.strokeRect(r.x, r.y, r.w, r.h); });
    c.restore();
  }

  // ---------------------------------------------------------------
  // 吊り上げ（横から見た図）
  // ---------------------------------------------------------------
  // 部屋の層（動かないもの）
  function hoistRoom(c, level) {
    var h = level.hoist;
    var g = c.createLinearGradient(0, 0, 0, h.groundY);
    var sky = level.chapter === 5 ? ['#f2a98c', '#fde6c4'] : (h.wind ? ['#8fa6b8', '#d5dee4'] : ['#8ec8ee', '#dff1fb']);   // 夕焼け／風の日／晴れ
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
    c.fillStyle = g; c.fillRect(0, 0, P.WORLD_W, P.WORLD_H);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    [[110, 90, 46], [160, 100, 34], [800, 60, 40]].forEach(function (k) { c.beginPath(); c.ellipse(k[0], k[1], k[2], k[2] * 0.4, 0, 0, Math.PI * 2); c.fill(); });
    c.fillStyle = 'rgba(70,110,90,0.28)';                                // 遠くの町並み
    for (var t = 0; t < 12; t++) c.fillRect(t * 84, h.groundY - 40 - (t * 37) % 60, 70, 110);
    level.walls.forEach(function (r) {
      if (r.kind === 'window' || r.kind === 'pole') return;
      if (isEdge(r)) return;
      if (r.kind === 'ground') { c.fillStyle = '#8f9a6a'; c.fillRect(0, r.y, P.WORLD_W, P.WORLD_H - r.y); c.fillStyle = '#3c4528'; c.fillRect(0, r.y, P.WORLD_W, 3); return; }
      if (r.kind === 'balcony') {
        c.fillStyle = '#b9c0c6'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#8d979f';
        for (var x = r.x + 5; x < r.x + r.w; x += 9) c.fillRect(x, r.y + 5, 3, r.h - 10);
        c.strokeStyle = '#2a3036'; c.lineWidth = 2; c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);   // 当たる所のふち
        return;
      }
      c.fillStyle = '#d9cbb0'; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = 'rgba(120,100,70,0.35)'; c.lineWidth = 1;
      for (var y = r.y + 40; y < r.y + r.h; y += 40) { c.beginPath(); c.moveTo(r.x, y); c.lineTo(r.x + r.w, y); c.stroke(); }
      c.strokeStyle = '#3a2f22'; c.lineWidth = 3; c.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3);
    });
  }
  function isEdge(r) { return r.x === 0 || r.y === 0 || r.x >= 944 || r.y >= 524; }   // 画面のふち

  // 建物の窓と、ときどき顔を出す住人（騒ぎが起きると peek の近くの人がのぞく）
  var winCache = { level: null, list: [] };
  function buildingWindows(level) {
    if (winCache.level === level) return winCache.list;
    winCache.level = level; winCache.list = [];
    level.walls.forEach(function (r) {
      if (r.kind || isEdge(r)) return;
      for (var wy = r.y + 60; wy < r.y + r.h - 50; wy += 105) for (var wx = r.x + 80; wx < r.x + r.w - 50; wx += 90) winCache.list.push({ x: wx, y: wy });
    });
    return winCache.list;
  }
  var RESIDENT_HAIR = ['#3a2a20', '#b9b3ad', '#7a4a2a'], RESIDENT_WEAR = ['#c06a9a', '#5a9a6a', '#5a78b0'];
  function residents(c, level, time, peek) {
    var list = buildingWindows(level), near = -1, best = 1e9, i;
    if (peek && peek.t > 0) for (i = 0; i < list.length; i++) { var dd = Math.abs(list[i].x - peek.x) + Math.abs(list[i].y - peek.y); if (dd < best) { best = dd; near = i; } }
    for (i = 0; i < list.length; i++) {
      var q = list[i], ph = (time * 0.08 + i * 0.37) % 1, up = i === near ? Math.min(1, (peek.dur - peek.t) * 6) : (ph < 0.2 ? Math.min(1, Math.sin(ph / 0.2 * Math.PI) * 3) : 0);
      c.fillStyle = '#4a6076'; c.fillRect(q.x, q.y, 44, 44);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.moveTo(q.x + 4, q.y + 40); c.lineTo(q.x + 28, q.y + 4); c.lineTo(q.x + 36, q.y + 4); c.lineTo(q.x + 12, q.y + 40); c.fill();
      if (up > 0) {
        c.save(); c.beginPath(); c.rect(q.x, q.y, 44, 44); c.clip();
        var hx = q.x + 22, hy = q.y + 22 + (1 - up) * 36, mad = i === near;
        c.fillStyle = RESIDENT_WEAR[i % 3]; c.beginPath(); c.ellipse(hx, hy + 22, 17, 12, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#f3c9a0'; c.beginPath(); c.arc(hx, hy, 11, 0, Math.PI * 2); c.fill();
        c.fillStyle = RESIDENT_HAIR[i % 3]; c.beginPath(); c.arc(hx, hy - 3, 11, Math.PI, 0); c.fill();
        c.fillStyle = '#2b1d14'; c.beginPath(); c.arc(hx - 4, hy + 2, mad ? 2.2 : 1.4, 0, 7); c.arc(hx + 4, hy + 2, mad ? 2.2 : 1.4, 0, 7); c.fill();
        c.beginPath(); if (mad) c.ellipse(hx, hy + 7, 2.5, 3.2, 0, 0, 7); else c.rect(hx - 2, hy + 6, 4, 1.4); c.fill();
        c.restore();
      }
      c.strokeStyle = '#f3eee2'; c.lineWidth = 3; c.strokeRect(q.x, q.y, 44, 44);
      if (i === near && up > 0.6) text(c, peek.text, q.x + 22, q.y - 12, 16, '#fff', '#a33');
    }
  }
  // 荷物より奥：窓・物干し竿・滑車・目標の高さ。peek … {x,y,t,dur,text} 騒ぎの場所
  function hoistBack(c, w, time, peek) {
    var hs = w.hoist, h = hs.def, ok = w.goalOk;
    residents(c, w.level, time, peek);
    w.staticWalls.forEach(function (r) {
      if (r.kind === 'window') {
        c.fillStyle = r.broken ? '#2c3440' : '#9fd4ee'; c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = '#6b7680'; c.lineWidth = 2; c.strokeRect(r.x, r.y, r.w, r.h);
        if (r.broken) { c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(r.x, r.y + 4); c.lineTo(r.x + r.w, r.y + r.h / 2); c.lineTo(r.x, r.y + r.h - 4); c.stroke(); }
      } else if (r.kind === 'pole') {
        // 竿は当たり判定と同じ太さで描く。洗濯物は風でゆれる
        if (!r.hitDone) {
          var sway = Math.sin(time * 2.2 + r.x) * 2 + (hs.wind || 0) * 7;
          [['#ffffff', 8, 16, 24], ['#f2a0b8', 30, 14, 20], ['#9fc8f2', 50, 12, 22]].forEach(function (k) {
            if (k[1] + k[2] > r.w) return;
            c.fillStyle = k[0]; c.beginPath(); c.moveTo(r.x + k[1], r.y + r.h - 2); c.lineTo(r.x + k[1] + k[2], r.y + r.h - 2); c.lineTo(r.x + k[1] + k[2] + sway, r.y + r.h + k[3]); c.lineTo(r.x + k[1] + sway, r.y + r.h + k[3]); c.fill();
          });
        }
        c.fillStyle = r.hitDone ? '#8a8f94' : '#8fae5a'; c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = '#33401c'; c.lineWidth = 2; c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        c.beginPath(); for (var jx = r.x + 22; jx < r.x + r.w; jx += 22) { c.moveTo(jx, r.y); c.lineTo(jx, r.y + r.h); } c.stroke();
      }
    });
    // 滑車の腕
    c.strokeStyle = '#5a6470'; c.lineWidth = 8; c.beginPath(); c.moveTo(h.p1.x, h.pulley.y - 4); c.lineTo(h.pulley.x, h.pulley.y - 4); c.stroke();
    c.fillStyle = '#3a424c'; c.beginPath(); c.arc(h.pulley.x, h.pulley.y, 9, 0, Math.PI * 2); c.fill();
    // 目標
    c.setLineDash([8, 6]); c.lineDashOffset = -time * 20; c.lineWidth = ok ? 4 : 2; c.strokeStyle = ok ? '#ffd93b' : 'rgba(255,90,60,0.8)';
    if (h.down) {
      var rx = w.item.shape.reach;
      c.strokeRect(w.goal.x - 40, h.groundY - rx * 2 + 10, 80, rx * 2 - 12);
      c.setLineDash([]); text(c, 'ここに そっと下ろす', w.goal.x, h.groundY + 12, 13, '#fff', '#333');
    } else {
      c.strokeRect(h.pullX[0] - 30, h.pullY - P.HOIST_PULL_TOL, h.pullX[1] - h.pullX[0] + 60, P.HOIST_PULL_TOL * 2);
      c.setLineDash([]); text(c, ok ? '引き込め！' : '荷物の下を この高さに', h.pullX[0] - 110, h.pullY, 14, ok ? '#ffd93b' : '#fff', '#333');
    }
    c.setLineDash([]);
    if (h.wind) {
      var v = hs.wind || 0;
      text(c, '風 ' + (v > 0.2 ? '→→→'.slice(0, 1 + Math.round(v * 2)) : (v < -0.2 ? '←←←'.slice(0, 1 + Math.round(-v * 2)) : '・')), 480, 70, 22, '#fff', '#347');
    }
  }
  // ロープ
  function hoistRopes(c, w) {
    var hs = w.hoist, h = hs.def;
    Ph.handleWorld(w.item, 0, h0);
    c.strokeStyle = '#6b4a22'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(h.p1.x - 6, h.p1.y - 8); c.lineTo(h.pulley.x, h.pulley.y);
    var slack = hs.tension > 0 ? 0 : 14;
    c.quadraticCurveTo((h.pulley.x + h0.x) / 2 + slack, (h.pulley.y + h0.y) / 2, h0.x, h0.y); c.stroke();
    Ph.handleWorld(w.item, 1, h0);
    var p = w.players[1], sag = hs.guideTension > 0 ? 0 : 24;
    c.strokeStyle = hs.guideTension > P.GUIDE_MAX_FORCE * 0.7 ? '#e0533a' : '#c9a45c'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(h0.x, h0.y); c.quadraticCurveTo((h0.x + p.x) / 2, (h0.y + p.y) / 2 + sag, p.x, p.y - 8); c.stroke();
  }

  // ---------------------------------------------------------------
  // 依頼人の顔：mood 0 にっこり / 1 心配 / 2 引きつり / 3 白目
  // ---------------------------------------------------------------
  function client(c, id, x, y, mood, size) {
    c.save(); c.translate(x, y); c.scale(size || 1, size || 1);
    if (id === 'gentomi') { c.scale(0.8, 0.8); c.save(); c.translate(-17, 0); head(c, 'gen', mood); c.restore(); c.translate(17, 0); head(c, 'tomi', Math.max(0, mood - 1)); }
    else head(c, id, mood);
    c.restore();
  }
  function head(c, id, mood) {
    var skin = '#f6d2ae', hair = '#f4f1ea';
    if (id === 'matsuko') { c.fillStyle = hair; c.beginPath(); c.arc(0, -15, 8, 0, Math.PI * 2); c.fill(); }
    if (id === 'tomi') { c.fillStyle = '#b7a6c9'; c.beginPath(); c.arc(0, -3, 19, 0, Math.PI * 2); c.fill(); }
    if (id === 'tsuruko') { c.fillStyle = '#222'; c.beginPath(); c.arc(0, -8, 19, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e8c24a'; c.fillRect(8, -24, 12, 3); }
    c.fillStyle = skin; c.beginPath(); c.arc(0, 2, 16, 0, Math.PI * 2); c.fill();
    c.fillStyle = id === 'tsuruko' ? '#222' : hair;
    if (id === 'matsuko' || id === 'tsuruko') { c.beginPath(); c.arc(0, -4, 16, Math.PI * 1.05, Math.PI * 1.95); c.fill(); }
    if (id === 'yoneda') { c.strokeStyle = '#3a6ab0'; c.lineWidth = 5; c.beginPath(); c.arc(0, 2, 15, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); c.strokeStyle = '#c9a45c'; c.lineWidth = 3; c.beginPath(); c.moveTo(22, -16); c.lineTo(22, 18); c.stroke(); }
    if (id === 'gen') { c.fillStyle = '#3f6a4a'; c.beginPath(); c.arc(0, -2, 17, Math.PI, 0); c.fill(); c.fillRect(-22, -4, 14, 4); }
    c.strokeStyle = '#4a2b14'; c.fillStyle = '#4a2b14'; c.lineWidth = 2; c.lineCap = 'round';
    if (mood === 0) {
      c.beginPath(); c.arc(-6, 2, 3, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.beginPath(); c.arc(6, 2, 3, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.beginPath(); c.arc(0, 8, 5, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = 'rgba(240,120,120,0.5)'; c.beginPath(); c.arc(-10, 7, 3, 0, 7); c.arc(10, 7, 3, 0, 7); c.fill();
    } else if (mood === 1) {
      c.beginPath(); c.arc(-6, 3, 1.8, 0, 7); c.arc(6, 3, 1.8, 0, 7); c.fill();
      c.beginPath(); c.moveTo(-9, -3); c.lineTo(-3, -1); c.moveTo(9, -3); c.lineTo(3, -1); c.stroke();
      c.beginPath(); c.moveTo(-4, 11); c.lineTo(4, 11); c.stroke();
    } else if (mood === 2) {
      c.beginPath(); c.arc(-6, 3, 2, 0, 7); c.arc(6, 3, 2, 0, 7); c.fill();
      c.beginPath(); c.moveTo(-6, 11); c.lineTo(-3, 9); c.lineTo(0, 11); c.lineTo(3, 9); c.lineTo(6, 11); c.stroke();
      c.fillStyle = '#8fd0ff'; c.beginPath(); c.ellipse(12, -2, 2.5, 4, 0, 0, 7); c.fill();
    } else {
      c.fillStyle = '#fff'; c.lineWidth = 1;
      c.beginPath(); c.arc(-6, 2, 4, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.arc(6, 2, 4, 0, 7); c.fill(); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.ellipse(0, 11, 3, 4, 0, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(120,120,255,0.7)';
      c.beginPath(); c.moveTo(-12, -8); c.lineTo(-12, 0); c.moveTo(-9, -9); c.lineTo(-9, -2); c.stroke();
      // 口からふわっと魂が抜ける
      c.fillStyle = 'rgba(235,245,255,0.92)'; c.strokeStyle = '#7f9fc0'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(3, 11); c.quadraticCurveTo(16, 14, 15, 2); c.arc(19, -2, 6, Math.PI * 0.8, Math.PI * 2.4); c.quadraticCurveTo(20, 18, 3, 11); c.fill(); c.stroke();
      c.fillStyle = '#4a2b14'; c.beginPath(); c.arc(17, -3, 1, 0, 7); c.arc(21, -3, 1, 0, 7); c.fill();
    }
    if (mood === 2) {                    // 引きつり：青すじ
      c.strokeStyle = '#d2483a'; c.lineWidth = 1.6; c.beginPath();
      c.moveTo(-13, -8); c.lineTo(-9, -6); c.lineTo(-9, -10); c.moveTo(-7, -11); c.lineTo(-7, -6); c.lineTo(-3, -8); c.stroke();
    }
    c.lineCap = 'butt';
    if (id === 'tsuruko') { c.fillStyle = '#d95a7a'; c.beginPath(); c.moveTo(-20, 18); c.arc(-20, 18, 16, -Math.PI * 0.75, -Math.PI * 0.25); c.closePath(); c.fill(); }
  }

  // ---------------------------------------------------------------
  // 横から見た絵：タイトルの町並み（会社の成長 stage 0〜5）・紙芝居・請求書の顔
  // ---------------------------------------------------------------
  // ソファを運んで歩く2人。x,y … 足もとの中心、k … 大きさ
  function carriers(c, x, y, k, t, cols) {
    c.save(); c.translate(x, y); c.scale(k, k);
    var bob = Math.abs(Math.sin(t * 7)) * 3;
    for (var i = 0; i < 2; i++) {
      var px = i ? 52 : -52, st = Math.sin(t * 7 + i * 0.4) * 9;
      c.strokeStyle = '#33415c'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(px, -20); c.lineTo(px + st, -2); c.moveTo(px, -20); c.lineTo(px - st, -2); c.stroke();
      c.fillStyle = cols[i]; Items().roundRect(c, px - 11, -50 - bob, 22, 34, 8); c.fill();
      c.fillStyle = '#f3c9a0'; c.beginPath(); c.arc(px, -62 - bob, 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#3a2a20'; c.beginPath(); c.arc(px, -65 - bob, 14, Math.PI, 0); c.fill();
      c.fillStyle = '#fff'; c.fillRect(px - 14, -68 - bob, 28, 5); c.fillRect(px - 20, -67 - bob, 7, 3);
      c.fillStyle = '#222'; c.fillRect(px + 5, -60 - bob, 3, 4); c.fillRect(px - 1, -60 - bob, 3, 4);
    }
    c.fillStyle = '#b04a26'; Items().roundRect(c, -46, -66 - bob, 92, 22, 7); c.fill();
    c.fillStyle = '#e58250'; Items().roundRect(c, -40, -52 - bob, 80, 18, 6); c.fill();
    c.fillStyle = '#8a3519'; c.fillRect(-48, -58 - bob, 12, 26); c.fillRect(36, -58 - bob, 12, 26);
    var say = Math.floor(t * 1.1) % 2;
    text(c, say ? 'ほいさ' : 'えっさ', say ? 52 : -52, -92 - bob, 15, '#fff', '#5b3414');
    c.restore(); c.lineCap = 'butt';
  }
  function Items() { return FM.RenderItems; }
  function wheel(c, x, y, r) { c.fillStyle = '#2b2b2e'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.fillStyle = '#c9ced4'; c.beginPath(); c.arc(x, y, r * 0.45, 0, Math.PI * 2); c.fill(); }
  // 会社の乗り物。0 リヤカー / 1 2tトラック / 2〜3 社名入り / 4〜5 4tトラック
  function vehicle(c, x, y, k, stage, t) {
    c.save(); c.translate(x, y); c.scale(k, k);
    if (stage === 0) {
      c.strokeStyle = '#7a5230'; c.lineWidth = 7; c.beginPath(); c.moveTo(-70, -28); c.lineTo(80, -28); c.lineTo(104, -40); c.stroke();
      c.fillStyle = '#c99a5c'; c.fillRect(-50, -72, 46, 42); c.fillRect(2, -60, 38, 30); c.strokeStyle = '#8a6230'; c.lineWidth = 2; c.strokeRect(-50, -72, 46, 42); c.strokeRect(2, -60, 38, 30);
      wheel(c, 0, -20, 20);
    } else {
      var L = stage >= 4 ? 220 : 150, H = stage >= 4 ? 104 : 80;
      c.translate(0, Math.sin(t * 18) * 0.8);
      c.fillStyle = stage >= 2 ? '#f08a2a' : '#f5f2ea'; c.fillRect(-L / 2, -H - 18, L, H);
      c.fillStyle = '#fff'; c.fillRect(-L / 2, -H * 0.45 - 18, L, 8);
      c.fillStyle = '#4fb3e8'; Items().roundRect(c, L / 2 + 3, -66, 52, 52, 10); c.fill();
      c.fillStyle = '#dff2fb'; c.fillRect(L / 2 + 24, -58, 24, 20); c.fillStyle = '#ffe27a'; c.fillRect(L / 2 + 48, -30, 7, 8);
      c.fillStyle = '#3a3f46'; c.fillRect(-L / 2, -20, L + 55, 7);
      if (stage >= 2) text(c, 'えっさほいさ運送', 0, -H * 0.72 - 18, stage >= 4 ? 22 : 16, '#fff', '#8a3d08');
      wheel(c, -L / 2 + 30, -13, 14); wheel(c, L / 2 + 28, -13, 14); if (stage >= 4) wheel(c, -L / 2 + 62, -13, 14);
    }
    c.restore();
  }
  // 事務所。小屋 → 看板つき → ビル
  function office(c, x, y, k, stage) {
    var fl = stage >= 5 ? 3 : (stage >= 3 ? 2 : 1), w = stage >= 3 ? 190 : 130;
    c.save(); c.translate(x, y); c.scale(k, k);
    c.fillStyle = stage >= 3 ? '#f1e3c6' : '#b98d5e'; c.fillRect(0, -fl * 76, w, fl * 76);
    c.fillStyle = stage >= 3 ? '#b0472a' : '#7a5230'; c.beginPath(); c.moveTo(-12, -fl * 76); c.lineTo(w + 12, -fl * 76); c.lineTo(w - 14, -fl * 76 - 30); c.lineTo(14, -fl * 76 - 30); c.fill();
    for (var f = 1; f < fl; f++) for (var i = 0; i < 3; i++) { c.fillStyle = '#bfe3f3'; c.fillRect(22 + i * 54, -f * 76 - 58, 36, 34); c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(22 + i * 54, -f * 76 - 58, 36, 34); }
    c.fillStyle = '#5b3a22'; c.fillRect(w * 0.6, -56, 36, 56); c.fillStyle = '#ffe9a8'; c.fillRect(16, -50, w * 0.4, 30);
    if (stage >= 3) { c.fillStyle = '#f08a2a'; Items().roundRect(c, 6, -92, w - 12, 30, 6); c.fill(); text(c, 'えっさほいさ運送', w / 2, -77, 18, '#fff', '#8a3d08'); }
    else text(c, 'えっさほいさ', w / 2, -66, 13, '#fff', '#5b3414');
    c.restore();
  }
  function titleBackdrop(c, W, H, t, stage, cols) {
    var k = Math.max(0.55, Math.min(W / 1200, H / 700)), g = H * 0.8, i, x;
    c.fillStyle = '#a9daf2'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#c9e9f6'; c.fillRect(0, H * 0.3, W, H);
    c.fillStyle = '#eef3df'; c.fillRect(0, H * 0.56, W, H);
    c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(W * 0.9, H * 0.15, 42 * k, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (i = 0; i < 5; i++) { x = (i * 0.27 * W + t * (7 + i * 2)) % (W + 240) - 120; c.beginPath(); c.ellipse(x, H * (0.1 + (i * 0.07) % 0.22), 62 * k, 18 * k, 0, 0, Math.PI * 2); c.ellipse(x + 34 * k, H * (0.1 + (i * 0.07) % 0.22) - 14 * k, 36 * k, 18 * k, 0, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#9cc98a'; c.beginPath(); c.ellipse(W * 0.2, g, W * 0.4, H * 0.26, 0, Math.PI, 0); c.ellipse(W * 0.8, g, W * 0.45, H * 0.2, 0, Math.PI, 0); c.fill();
    var n = 5 + stage * 2, roofs = ['#b0574a', '#5f7a9a', '#7a6a4a', '#a0764a'];
    for (i = 0; i < n; i++) {                               // 会社が育つと町もにぎやかに
      x = (i + 0.5) / n * W; var hw = 62 * k, hh = (46 + (i * 37) % 44) * k;
      c.fillStyle = i % 2 ? '#f3e6cd' : '#e6dccb'; c.fillRect(x - hw / 2, g - hh, hw, hh);
      c.fillStyle = roofs[i % 4]; c.beginPath(); c.moveTo(x - hw * 0.62, g - hh); c.lineTo(x, g - hh - 26 * k); c.lineTo(x + hw * 0.62, g - hh); c.fill();
      c.fillStyle = '#8fb8cc'; c.fillRect(x - 10 * k, g - hh * 0.65, 20 * k, 16 * k);
    }
    c.fillStyle = '#d9cfba'; c.fillRect(0, g, W, H);
    c.fillStyle = '#7f858c'; c.fillRect(0, g + (H - g) * 0.42, W, H);
    c.fillStyle = '#f3efe2'; for (x = 0; x < W; x += 90) c.fillRect(x, g + (H - g) * 0.7, 46, 5);
    office(c, 12 * k, g + 6, k, stage);
    vehicle(c, W - 150 * k, g + (H - g) * 0.5, k, stage, t);
    if (stage >= 5) vehicle(c, W - 190 * k, g + 10, k * 0.7, 2, t + 1);
    var span = W + 300 * k;
    carriers(c, (t * 60 * k) % span - 150 * k, g + (H - g) * 0.36, k, t, cols);
  }

  // <canvas data-art="face:依頼人:表情"> と <canvas data-art="koma:章:0か1"> に絵を描く
  var KOMA_BG = { 1: '#cfe8c4', 2: '#cdd8e6', 3: '#d8dde0', 4: '#2c2f4a', 5: '#f8d3b4', end: '#fbe3b8' };
  function art(canvas) {
    var a = (canvas.getAttribute('data-art') || '').split(':'), c = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    var col = FM.Render.COLOR;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
    if (a[0] === 'face') { client(c, a[1], W / 2, H / 2 + 6, +a[2], W / 62); return; }
    var night = a[1] === '4', who = a[1] === 'end' ? 'matsuko' : FM.CHAPTERS[a[1] - 1].client;
    c.fillStyle = KOMA_BG[a[1]] || '#eee'; c.fillRect(0, 0, W, H);
    if (a[2] === '0') {
      c.fillStyle = night ? '#1d2036' : 'rgba(90,120,70,0.5)'; c.fillRect(0, H * 0.78, W, H);
      if (night) { c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(W * 0.86, 40, 18, 0, Math.PI * 2); c.fill(); }
      vehicle(c, W * 0.72, H * 0.86, 0.8, a[1] === '1' ? 0 : (a[1] === '5' || a[1] === 'end' ? 4 : 2), 0);
      carriers(c, W * 0.24, H * 0.92, 1, 0.32, [col.p1, col.p2]);
    } else {                                                // 依頼人のどアップ（集中線つき）
      c.fillStyle = night ? 'rgba(255,240,160,0.22)' : 'rgba(255,255,255,0.55)';
      for (var i = 0; i < 16; i++) { var r = i * Math.PI / 8; c.beginPath(); c.moveTo(W / 2, H / 2); c.lineTo(W / 2 + Math.cos(r) * W, H / 2 + Math.sin(r) * W); c.lineTo(W / 2 + Math.cos(r + 0.16) * W, H / 2 + Math.sin(r + 0.16) * W); c.fill(); }
      client(c, who, W / 2, H / 2 + 8, { 2: 2, 3: 1, 4: 1 }[a[1]] || 0, 2.9);
    }
  }
  function paintArt(root) { var list = root.querySelectorAll('canvas[data-art]'); for (var i = 0; i < list.length; i++) art(list[i]); }

  FM.RenderScene = {
    titleBackdrop: titleBackdrop, paintArt: paintArt,
    doors: doors, shoji: shoji, walkers: walkers, darkness: darkness,
    hoistRoom: hoistRoom, hoistBack: hoistBack, hoistRopes: hoistRopes, client: client
  };
})();
