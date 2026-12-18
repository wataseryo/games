/*
 * screens.js — 試合以外の画面（タイトル・地図・面えらび・あそびかた・記録・きせかえ・設定・せりふ・花火大会）と、
 * 試合に重ねる札（ポーズ・結果）。画面ごとに「ボタンの並び（build）」と「絵（draw）」の2つを持つ。
 *
 * 座標: メニューは横 960×540（ML）／縦 540×960（MP）。重ねる札は、その試合の配置の座標。
 * ボタンを押したときの動きは main.js の act(id)。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, P = TH.Paint, R = TH.Render, Save = TH.Save, Fx = TH.Fx;
  const label = P.label, fit = P.labelFit, COL = P.COL;
  const BTN = 76, BACK_W = 200;                       // 押す場所の最小の高さ
  const BLUE = '#34488f', GREEN = '#2c6f52', HOT = COL.hot, PLUM = '#69406e';

  function b(id, text, x, y, w, h, extra) { return Object.assign({ id: id, label: text, x: x, y: y, w: w, h: h }, extra); }
  function grid(n, cols, x, y, w, h, gx, gy, make) {
    const list = [];
    for (let i = 0; i < n; i++) list.push(make(i, x + (i % cols) * (w + gx), y + Math.floor(i / cols) * (h + gy), w, h));
    return list;
  }
  // 見出し。両わきに小さな提灯
  function header(c, tall, text) {
    const x = tall ? 270 : 480;
    c.font = '800 36px ' + P.FONT;
    const w = Math.min(c.measureText(text).width, tall ? 440 : 700) / 2 + 34;
    for (let s = -1; s <= 1; s += 2) P.lantern(c, '', x + s * w, 46, 13, 17, Math.sin(R.time() * 1.6 + s) * 0.06, true);
    fit(c, text, x, 46, 36, COL.gold, tall ? 440 : 700);
  }
  function back(tall) { return b('back', '← もどる', tall ? 30 : 40, tall ? 862 : 448, BACK_W, BTN, { size: 22 }); }
  function nextTo(id, text, tall, extra) { return b(id, text, tall ? 244 : 256, tall ? 862 : 448, tall ? 266 : 300, BTN, extra); }
  function panel(c, x, y, w, h) { P.box(c, x, y, w, h, 18, 'rgba(12,15,42,0.88)', 'rgba(255,255,255,0.25)', 2); }
  function soundLabel(app) { return app.save.muted ? '音 なし' : '音 あり'; }

  // ===== タイトル =====
  const title = {
    build: function (app, tall) {
      const sv = app.save, won = sv.tour.filter(function (t) { return t.won; }).length;
      const items = [['versus', '対戦', 'この画面で ふたり', HOT], ['coop', '協力', 'ふたりで 親玉退治', GREEN], ['solo', 'ひとりで', won ? '花火めぐり ' + won + '/8' : 'CPU・花火めぐり', BLUE], ['online', '離れた友達と', '部屋コードで つながる', PLUM]];
      const list = items.map(function (q, i) {
        const x = tall ? 50 : 40 + (i % 2) * 450, y = tall ? 306 + i * 112 : 158 + (i >> 1) * 142, w = tall ? 440 : 430, h = tall ? 102 : 130;
        return b(q[0], q[1], x, y, w, h, { sub: q[2], color: q[3], size: 38, draw: bigButton });
      });
      const small = [['howto', 'あそびかた'], ['records', '記録'], ['look', 'きせかえ'], ['settings', '設定'], ['mute', soundLabel(app)]];
      small.forEach(function (q, i) {
        if (tall) list.push(b(q[0], q[1], i < 3 ? 50 + i * 150 : 50 + (i - 3) * 225, i < 3 ? 762 : 850, i < 3 ? 140 : 215, BTN, { size: 22 }));
        else list.push(b(q[0], q[1], 40 + i * 178, 448, 168, BTN, { size: 22 }));
      });
      return list;
    },
    focus: function (app) { return ['versus', 'coop', 'solo', 'online'].indexOf(app.save.last); },
    draw: function (c, app, tall) {
      if (Save.rainbow(app.save)) TH.BossView.rainbow(c, tall ? 270 : 480, tall ? 430 : 380, tall ? 260 : 400);
      // 題字：「花火大会」は4つの提灯。ゆらゆらゆれる
      const t = R.time(), x0 = tall ? 93 : 462, gap = tall ? 118 : 98, ly = tall ? 182 : 66, rx = tall ? 54 : 46, ry = tall ? 50 : 40;
      P.rope(c, tall ? -20 : 400, tall ? 560 : 830, ly - ry - 20, 14);
      label(c, 'となり町の', tall ? 270 : 274, tall ? 84 : 66, tall ? 52 : 56, COL.gold);
      '花火大会'.split('').forEach(function (ch, i) { P.lantern(c, ch, x0 + i * gap, ly + Math.sin(i / 3 * Math.PI) * 5, rx, ry, app.calm ? 0 : Math.sin(t * 1.6 + i * 0.8) * 0.035, true); });
      const line = '同じ色で育てて、ちがう色で打ち上げ！ 雨雲を隣町へ';
      fit(c, line, tall ? 270 : 480, tall ? 264 : 130, 22, '#e6eaff', tall ? 500 : 800);
    }
  };
  // 花火玉のついた大きなボタン
  function bigButton(c, q) {
    const n = { versus: 1, coop: 2, solo: 3, online: 1 }[q.id], x = q.x + q.w / 2, y = q.y + q.h / 2;
    c.save(); c.globalAlpha = 0.22; Fx.drawPattern(c, 3 + n, q.x + q.w - 46, q.y + 44, 34, R.time() * 0.3); c.restore();
    c.save(); c.translate(q.x + 48, y); c.strokeStyle = 'rgba(255,240,200,0.35)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath();   // 玉のまわりの火花
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + R.time() * 0.2, r = 31 + Math.sin(R.time() * 2 + i) * 2; c.moveTo(Math.cos(a) * 27, Math.sin(a) * 27); c.lineTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5)); }
    c.stroke(); c.restore();
    P.ball(c, n, q.x + 48, y, 20);
    fit(c, q.label, x + 18, y - 18, q.size, '#fff', q.w - 110);
    fit(c, q.sub, x + 18, y + 28, 20, '#fff', q.w - 100, 'center', true);
  }

  // ===== ひとりで =====
  const solo = {
    build: function (app, tall) {
      const sv = app.save, won = sv.tour.filter(function (t) { return t.won; }).length;
      const list = [b('map', '花火めぐり', tall ? 50 : 40, tall ? 110 : 96, tall ? 440 : 880, tall ? 150 : 130, { sub: '8つの町の花火師に 挑戦（いま ' + won + '/8）', color: HOT, size: 38 })];
      for (let i = 0; i < 3; i++) list.push(b('cpu' + i, C.CPU[i].name, tall ? 50 : 40 + i * 300, tall ? 330 + i * 118 : 276, tall ? 440 : 280, tall ? 104 : 120, { sub: sv.solo[i].w + '勝 ' + sv.solo[i].l + '敗', color: BLUE, size: 30 }));
      list.push(b('coopSolo', '親玉退治（相棒はCPU）', tall ? 50 : 256, tall ? 720 : 448, tall ? 440 : 400, tall ? 100 : BTN, { color: GREEN, size: 24 }));
      list.push(back(tall));
      return list;
    },
    draw: function (c, app, tall) { header(c, tall, 'ひとりで'); label(c, 'CPUと対戦', tall ? 270 : 480, tall ? 300 : 252, 22, '#fff'); }
  };

  // ===== 花火めぐりの地図 =====
  function townSpot(i, tall) {   // くねくね道
    if (tall) { const row = i >> 1, col = row % 2 ? 1 - i % 2 : i % 2; return { x: 30 + col * 250, y: 96 + row * 188, w: 230, h: 176 }; }
    const row = i >> 2, col = row ? 7 - i : i;
    return { x: 40 + col * 223, y: 84 + row * 180, w: 211, h: 168 };
  }
  const map = {
    build: function (app, tall) {
      const list = TH.TOWNS.map(function (t, i) { const q = townSpot(i, tall); return b('town' + i, t.name, q.x, q.y, q.w, q.h, { off: !Save.townOpen(app.save, i), index: i, bare: true, draw: function (c, me, on) { townCard(c, me, app, on); } }); });
      list.push(back(tall));
      if (Save.allTowns(app.save)) list.push(nextTo('run', '一気めぐり', tall, { sub: app.save.tourRun ? '最高 ' + app.save.tourRun + '町' : '8町を続けて！', color: HOT, size: 24 }));
      return list;
    },
    focus: function (app) { return Save.nextTown(app.save); },
    draw: function (c, app, tall) {
      mapPaper(c, tall ? 14 : 24, 76, tall ? 512 : 912, tall ? 776 : 364);
      header(c, tall, '花火めぐり');
      // 道：歩いた所は金、これからは点線
      const n = Save.nextTown(app.save), done = Save.allTowns(app.save) ? 7 : n;
      c.lineCap = c.lineJoin = 'round';
      [[0, 7, 'rgba(90,70,50,0.75)', 12, []], [0, done, '#e8c474', 6, []], [done, 7, 'rgba(240,226,190,0.8)', 5, [2, 13]]].forEach(function (r) {
        c.strokeStyle = r[2]; c.lineWidth = r[3]; c.setLineDash(r[4]); c.beginPath();
        for (let i = r[0]; i <= r[1]; i++) { const q = townSpot(i, tall); c.lineTo(q.x + q.w / 2 - 26, q.y + 62); }
        c.stroke();
      });
      c.setLineDash([]);
    }
  };
  // 絵地図の紙：陸・海・川・山
  function mapPaper(c, x, y, w, h) {
    c.save();
    P.rr(c, x, y, w, h, 20); c.fillStyle = '#3f4a52'; c.fill(); c.strokeStyle = '#c9a873'; c.lineWidth = 4; c.stroke(); c.clip();
    c.fillStyle = '#2f4a66'; c.beginPath(); c.moveTo(x + w, y + h * 0.42); c.bezierCurveTo(x + w * 0.8, y + h * 0.5, x + w * 0.72, y + h * 0.72, x + w * 0.4, y + h); c.lineTo(x + w, y + h); c.fill();   // 海
    c.strokeStyle = 'rgba(200,222,255,0.25)'; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < 14; i++) { const a = x + w * (0.62 + (i * 0.618 % 1) * 0.36), b = y + h * (0.74 + (i * 0.377 % 1) * 0.24); c.moveTo(a, b); c.quadraticCurveTo(a + 8, b - 6, a + 16, b); }
    c.stroke();
    c.strokeStyle = '#3b5a78'; c.lineWidth = 12; c.beginPath(); c.moveTo(x + w * 0.48, y - 10); c.bezierCurveTo(x + w * 0.4, y + h * 0.3, x + w * 0.6, y + h * 0.5, x + w * 0.56, y + h * 0.9); c.stroke();   // 川
    for (let i = 0; i < 16; i++) {   // 山と木
      const a = x + w * (0.03 + (i * 0.618 % 1) * 0.94), b = y + h * (0.14 + (i * 0.729 % 1) * 0.5), s = 12 + i % 4 * 5;
      c.fillStyle = i % 3 ? 'rgba(74,94,84,0.8)' : 'rgba(96,92,100,0.8)'; c.beginPath();
      if (i % 3) c.arc(a, b, s * 0.6, 0, Math.PI * 2); else { c.moveTo(a - s * 1.4, b + s); c.lineTo(a, b - s); c.lineTo(a + s * 1.4, b + s); }
      c.fill();
    }
    c.restore();
  }
  // 地図の町：円い景色・花火師の顔・名札
  function townCard(c, q, app, focused) {
    const i = q.index, t = TH.TOWNS[i], rec = app.save.tour[i], x = q.x + q.w / 2, next = !q.off && !rec.won, mx = x - 26, my = q.y + 62, r = 56, ph = 54, py = q.y + q.h - ph;
    if (focused) { c.fillStyle = 'rgba(255,233,160,0.3)'; c.beginPath(); c.arc(mx, my, r + 13, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(mx, my + 5, r + 2, 0, Math.PI * 2); c.fill();
    TH.Scenery.medal(c, t, mx, my, r, q.off);
    P.box(c, q.x + 4, py, q.w - 8, ph, 12, q.off ? 'rgba(26,28,48,0.9)' : 'rgba(28,24,50,0.94)', focused ? '#fff' : q.off ? 'rgba(255,255,255,0.25)' : t.color, focused ? 4 : 2);
    if (q.off) { label(c, '？', mx, my, 44, '#a8aed0'); label(c, (i + 1) + '　？？？', x, py + ph / 2, 22, '#a8aed0'); return; }
    TH.People.face(c, t.id, x + 56, q.y + 76, 33, rec.won ? 'happy' : 'normal');
    fit(c, (i + 1) + '　' + t.name, x, py + 19, 22, '#fff', q.w - 22);
    fit(c, t.master, x, py + 41, 16, COL.pale, q.w - 22);
    if (rec.won) P.hanamaru(c, q.x + 24, q.y + 22, 22, rec.gold > 0);
    if (next) P.pill(c, mx, q.y + 8 + Math.abs(Math.sin(R.time() * 3)) * -5, 78, 30, COL.gold, 'つぎ！', 19, '#4a2a00');
  }

  // ===== 親玉えらび =====
  const stages = {
    build: function (app, tall) {
      const alone = app.partner, list = bossCards(app, tall, 'stage', alone ? 4 : 6, alone);
      list.push(back(tall));
      list.push(nextTo('partner', alone ? '相棒は CPU' : 'ふたりで 遊ぶ', tall, { sub: 'ここを押すと かわる', color: PLUM, size: 24 }));
      return list;
    },
    focus: function (app) { const list = Save.stageList(app.save, app.partner); let n = 0; for (let i = 0; i < (app.partner ? 4 : 6); i++) if (Save.stageOpen(app.save, i, app.partner)) { n = i; if (!list[i].w) break; } return n; },
    draw: function (c, app, tall) { header(c, tall, app.partner ? '親玉退治（相棒はCPU）' : '親玉退治'); }
  };
  function bossCards(app, tall, id, n, alone) {
    return grid(n, tall ? 2 : 3, tall ? 30 : 40, tall ? 96 : 84, tall ? 230 : 280, tall ? 222 : 168, 20, tall ? 18 : 12, function (i, x, y, w, h) {
      return b(id + i, TH.STAGES[i].name, x, y, w, h, { off: !Save.stageOpen(app.save, i, alone), index: i, color: 'rgba(22,27,68,0.88)', draw: function (c, me) { bossCard(c, me, app, alone); } });
    });
  }
  function bossCard(c, q, app, alone) {
    const i = q.index, rec = Save.stageList(app.save, alone)[i], x = q.x + q.w / 2, y = q.y + q.h * 0.4;
    if (q.off) { label(c, '？', x, y, 60, '#8a90b8'); label(c, '前の親玉に勝つと ひらく', x, q.y + q.h - 24, 18, '#8a90b8'); return; }
    TH.Bosses.draw(c, { look: i, x: x, y: y, k: 0.95, hit: 0, angry: false, pale: 0, time: R.time(), dir: 0, color: i === 2 ? 3 : 0, nextColor: 0, open: false, calm: true });
    fit(c, (i + 1) + '　' + TH.STAGES[i].name, x, q.y + q.h - 34, 22, '#fff', q.w - 12);
    for (let s = 0; s < 3; s++) P.star(c, q.x + 24 + s * 26, q.y + 24, 11, s < rec.star ? COL.star : 'rgba(255,255,255,0.18)');
    label(c, rec.best ? '最短 ' + Math.floor(rec.best) + '秒' : rec.l ? rec.l + '回 挑戦' : 'まだ', q.x + q.w - 12, q.y + 24, 17, COL.pale, 'right', true);
  }

  // ===== あそびかた =====
  const howto = {
    build: function (app, tall) { return [back(tall), nextTo('practice', '練習する', tall, { color: HOT })]; },
    draw: function (c, app, tall) {
      header(c, tall, 'あそびかた');
      for (let i = 0; i < 3; i++) lesson(c, i, tall ? 130 : 40 + i * 300, tall ? 84 + i * 236 : 84, 280, 226);
      const lines = ['雨雲が下に着くと、お客さんが1組帰る。5組とも帰ったら負け。', 'キー： 左 A S D F ／ 右 J K L ;　　スマホ： 自分の町の列をタップ'];
      if (tall) lines.push('協力： 4本の筒を2人で分け合う。★の大玉で消した雲が親玉に当たる');
      else lines.push('協力では、2人で4本の筒を分け合う。★の大玉で消した雲が、親玉に当たる。');
      lines.forEach(function (s, i) { fit(c, s, tall ? 270 : 480, (tall ? 796 : 342) + i * (tall ? 26 : 35), tall ? 19 : 20, '#e6eaff', tall ? 510 : 880); });
    }
  };
  // 動く3コマ
  function lesson(c, n, x, y, w, h) {
    panel(c, x, y, w, h);
    const k = (R.time() * 0.4) % 1, after = k > 0.5, grow = Math.min(1, (k - 0.5) * 5), rad = P.BALL_R;
    label(c, ['同じ色 → そだつ', 'ちがう色 → 打ち上げ！', '★の大玉 → 雲が隣町へ'][n], x + w / 2, y + 24, 21, [COL.grow, COL.fire, COL.star][n]);
    const tx = x + (n === 0 ? w / 2 : 80), ty = y + 140, sky = y + 82;
    P.box(c, tx - 36, ty, 72, 56, 10, '#0b0d24', 'rgba(255,255,255,0.5)', 2);
    if (n === 0) { P.ball(c, 1, tx, ty + 27, rad[after ? 3 : 2]); if (after) label(c, '＋', tx + 54, ty + 20, 30, COL.grow); }
    else P.ball(c, after ? 2 : 1, tx, ty + 27, rad[after ? 1 : n === 1 ? 2 : 3]);
    if (!after) P.ball(c, n === 0 ? 1 : 2, tx, y + 62 + Math.min(1, k / 0.45) * 50, 13);
    if (n === 1) {
      if (!after) R.cloud({ x: tx + 90, y: sky, hp: 2, hops: 0, k: 1 });
      else { miniBurst(c, tx + 90 * grow, sky, 40 * grow); if (k < 0.85) label(c, '×', tx + 90, sky, 44, COL.bad); }
    } else if (n === 2) {
      const f = after ? Math.min(1, (k - 0.5) / 0.35) : 0;
      if (after) miniBurst(c, tx, sky + 4, 52 * grow);
      R.cloud({ x: tx + 5 + f * 120, y: sky + (after ? 0 : -14) - Math.sin(f * Math.PI) * 18, hp: after ? 3 : 2, hops: after ? 1 : 0, from: 0, k: 1 });
      label(c, '隣町', x + w - 60, ty + 25, 20, COL.sides[1]);
      if (after) P.arrow(c, x + w / 2 + 12, ty + 22, 0, 18, '#ffd23f');
    }
    label(c, ['同じ色を重ねて、大玉に', 'その列の雨雲が消える', '相手の空がピンチに！'][n], x + w / 2, y + h - 14, 18, '#e6eaff');
  }
  function miniBurst(c, x, y, r) {
    c.strokeStyle = P.ballColor(1); c.lineWidth = 3; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; c.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.stroke();
  }

  // ===== 記録 =====
  const records = {
    build: function (app, tall) { return [back(tall)]; },
    draw: function (c, app, tall) {
      const sv = app.save, sec = function (v) { return v ? Math.floor(v) + '秒' : '—'; };
      header(c, tall, '記録');
      const x2 = tall ? 30 : 490, y2 = tall ? 470 : 84, w = tall ? 480 : 430;
      panel(c, tall ? 30 : 40, 84, w, 346); panel(c, x2, y2, w, 346);
      const x1 = tall ? 30 : 40;
      label(c, 'ひとりで・花火めぐり', x1 + w / 2, 112, 24, COL.gold);
      for (let i = 0; i < 3; i++) row(c, x1, w, 154 + i * 36, C.CPU[i].name, sv.solo[i].w + '勝 ' + sv.solo[i].l + '敗　最長 ' + sec(sv.solo[i].longest));
      row(c, x1, w, 270, '花火めぐり', sv.tour.filter(function (t) { return t.won; }).length + '/8町　金 ' + sv.tour.filter(function (t) { return t.gold; }).length);
      row(c, x1, w, 306, '一気めぐり', sv.tourRun ? '最高 ' + sv.tourRun + '町' : '—');
      row(c, x1, w, 342, '離れた友達と', sv.online.w + '勝 ' + sv.online.l + '敗');
      for (let i = 0; i < 8; i++) if (sv.tour[i].won) P.hanamaru(c, x1 + 46 + i * (w - 92) / 7, 396, 20, sv.tour[i].gold > 0); else { c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 2; c.beginPath(); c.arc(x1 + 46 + i * (w - 92) / 7, 396, 18, 0, 7); c.stroke(); }
      label(c, '親玉退治', x2 + w / 2, y2 + 28, 24, COL.gold);
      for (let i = 0; i < 6; i++) {
        const y = y2 + 70 + i * 46, r = sv.coop[i];
        label(c, TH.STAGES[i].name, x2 + 20, y, 20, '#fff', 'left');
        for (let s = 0; s < 3; s++) P.star(c, x2 + 206 + s * 28, y, 11, s < r.star ? COL.star : 'rgba(255,255,255,0.18)');
        label(c, sec(r.best), x2 + w - 20, y, 20, COL.pale, 'right');
      }
    }
  };
  function row(c, x, w, y, a, v) { label(c, a, x + 20, y, 20, '#fff', 'left'); label(c, v, x + w - 20, y, 20, COL.pale, 'right'); }

  // ===== きせかえ =====
  const look = {
    build: function (app, tall) {
      const list = [], sv = app.save, all = Save.allTowns(sv);
      [['lookT', 'town'], ['lookP', 'pattern']].forEach(function (q, n) {
        const g = grid(9, tall ? 5 : 9, tall ? 25 : 37, tall ? 130 + n * 330 : 108 + n * 172, 92, tall ? 120 : 124, 7, 14, function (i, x, y, w, h) {
          const no = i - 1, open = no < 0 || sv.tour[no].won > 0;
          return b(q[0] + no, '', x, y, w, h, { off: !open, color: sv.look[q[1]] === no ? '#7a5a2a' : 'rgba(22,27,68,0.88)', draw: function (c, me) { lookCard(c, me, no, n, open, sv.look[q[1]] === no); } });
        });
        list.push.apply(list, g);
      });
      list.push(back(tall));
      if (all) list.push(nextTo('show', '自由に打ち上げ', tall, { color: HOT }));
      return list;
    },
    draw: function (c, app, tall) {
      header(c, tall, 'きせかえ');
      label(c, '自分の町', tall ? 270 : 480, tall ? 104 : 88, 22, '#fff');
      label(c, '花火の柄（★3つ目から）', tall ? 270 : 480, tall ? 436 : 260, 22, '#fff');
    }
  };
  function lookCard(c, q, no, n, open, on) {
    const x = q.x + q.w / 2, y = q.y + 50, t = no < 0 ? TH.HOME_TOWN : TH.TOWNS[no];
    if (!open) { label(c, '？', x, y, 36, '#8a90b8'); label(c, (no + 1) + '町目', x, q.y + q.h - 18, 16, '#8a90b8', 'center', true); return; }
    if (n === 0) TH.Scenery.medal(c, t, x, y, 36, false);
    else if (no < 0) { c.strokeStyle = COL.gold; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 26, 0, 7); c.stroke(); }
    else Fx.drawPattern(c, no, x, y, 32, R.time() * 0.4);
    fit(c, n === 0 ? t.name : t.pattern, x, q.y + q.h - 18, 18, on ? COL.gold : '#fff', q.w - 6);
  }

  // ===== 設定 =====
  const settings = {
    build: function (app, tall) {
      const sv = app.save, onoff = function (v) { return v ? '入' : '切'; }, bar = function (n) { return n ? '●'.repeat(n) + '○'.repeat(3 - n) : '切'; };
      const items = [['volMusic', '音楽　' + bar(sv.vol.music)], ['volSe', '効果音　' + bar(sv.vol.se)], ['calm', '光をおだやかに　' + onoff(app.calm)], ['clear', '色をはっきり　' + onoff(sv.clear)],
        ['vibrate', '振動（スマホ）　' + onoff(sv.vibrate)], ['erase', app.erase === 1 ? 'ほんとうに消す？' : app.erase === 2 ? '記録を消しました' : '記録を消す']];
      const list = grid(6, tall ? 1 : 2, tall ? 50 : 40, 92, tall ? 440 : 430, tall ? 106 : 98, 20, 16, function (i, x, y, w, h) { return b(items[i][0], items[i][1], x, y, w, h, { color: i === 5 && app.erase === 1 ? HOT : undefined }); });
      list.push(back(tall), nextTo('mute', soundLabel(app), tall));
      return list;
    },
    draw: function (c, app, tall) { header(c, tall, '設定'); }
  };

  // ===== 試合の前のせりふ（花火めぐり・親玉）=====
  const talk = {
    build: function () { return []; },
    draw: function (c, app, tall) {
      const q = app.talk, W = tall ? 540 : 960, cx = W / 2, fy = tall ? 420 : 250, fx = tall ? 270 : 260;
      if (q.town >= 0) {
        const t = TH.TOWNS[q.town];
        TH.People.face(c, t.id, fx, fy, 110, q.town === 5 ? 'sleep' : 'normal');
        label(c, (q.town + 1) + '　' + t.name, cx, tall ? 110 : 60, 46, COL.gold);
        label(c, '花火師　' + t.master, cx, tall ? 170 : 112, 26, '#fff');
        balloon(c, tall ? 40 : 400, tall ? 580 : 180, tall ? 460 : 500, 120, '「' + t.before + '」', tall);
        fit(c, t.habit, tall ? 270 : 650, tall ? 750 : 340, 24, '#e6eaff', tall ? 500 : 500);
        if (q.rumor) fit(c, '町のうわさ： ' + t.rumor, cx, tall ? 800 : 400, 26, COL.grow, W - 40);
      } else {
        const st = TH.STAGES[q.stage];
        label(c, st.name, cx, tall ? 130 : 70, 48, COL.gold);
        TH.Bosses.draw(c, { look: q.stage, x: cx, y: tall ? 400 : 240, k: 2.2, hit: 0, angry: false, pale: 0, time: R.time(), dir: 0, color: q.stage === 2 ? 3 : 0, nextColor: 0, open: false, calm: true });
        P.box(c, 30, tall ? 560 : 356, W - 60, 60, 16, 'rgba(10,12,34,0.88)', COL.gold, 2);
        fit(c, st.hint, cx, tall ? 591 : 387, 30, '#fff', W - 90);
        fit(c, 'かけ声： 「' + st.shout + '」', cx, tall ? 660 : 446, 24, COL.grow, W - 60);
      }
      label(c, 'タップで はじめる', cx, tall ? 900 : 505, q.wait ? 28 + Math.sin(R.time() * 4) : 20, q.wait ? COL.gold : COL.pale);
    }
  };
  function balloon(c, x, y, w, h, text, tall) {
    P.box(c, x, y, w, h, 24, '#f4f0e6');
    c.beginPath();
    if (tall) { c.moveTo(x + w / 2 - 20, y + 4); c.lineTo(x + w / 2, y - 34); c.lineTo(x + w / 2 + 20, y + 4); } else { c.moveTo(x + 4, y + h / 2 - 16); c.lineTo(x - 32, y + h / 2); c.lineTo(x + 4, y + h / 2 + 16); }
    c.fillStyle = '#f4f0e6'; c.fill();
    fit(c, text, x + w / 2, y + h / 2, 34, '#2a2238', w - 40, 'center', true);
  }

  // ===== 合同花火大会 =====
  const show = {
    build: function (app, tall) { return app.show.done || app.show.free ? [back(tall)] : []; },
    draw: function (c, app, tall) {
      const cx = tall ? 270 : 480;
      c.globalAlpha = app.show.free ? 0 : Math.max(0, 1 - app.show.t / 5);
      if (c.globalAlpha > 0) { label(c, '合同花火大会', cx, 90, 56, COL.gold); label(c, '8つの町と、いっしょに', cx, 150, 26, '#fff'); }
      c.globalAlpha = 1;
      fit(c, app.show.done && !app.show.free ? '8つの町を めぐりきった！「一気めぐり」が ひらいたよ' : '画面をタップすると 花火が上がる', cx, tall ? 826 : 420, 24, '#fff', tall ? 500 : 800);
      // 花火師たちが並んで見上げる（もどるボタンが出たら、その右へ寄る）
      const n = 9, x0 = !tall && app.buttons.length ? 262 : 0, w = (tall ? 540 : 960) - x0, hop = Math.abs(Math.sin(R.time() * 3));
      P.rope(c, -20, tall ? 560 : 980, 4, 22);
      for (let i = 0; i < 11; i++) P.lantern(c, '', (tall ? 540 : 960) * (i + 0.5) / 11, 30 + Math.sin((i + 0.5) / 11 * Math.PI) * 9, 12, 15, Math.sin(R.time() * 1.5 + i) * 0.06, true);
      for (let i = 0; i < n; i++) TH.People.face(c, i === 4 ? 'river' : TH.TOWNS[i > 4 ? i - 1 : i].id, x0 + w * (i + 0.5) / n, (tall ? 760 : 500) + (i % 2) * 8 - (i % 2 ? hop : 1 - hop) * 6, tall ? 24 : 28, 'happy');
    }
  };

  // ===== 試合に重ねる札 =====
  const paused = {
    build: function (app, tall) {
      const x = tall ? 50 : 250, y = tall ? 330 : 130, w = tall ? 440 : 460;
      return [b('resume', 'つづける', x, y, w, 80, { color: HOT, size: 28 }),
        b('again', '最初から', x, y + 94, w / 2 - 6, 80), b('leave', 'もどる', x + w / 2 + 6, y + 94, w / 2 - 6, 80), b('mute', soundLabel(app), x, y + 188, w, 80)];
    },
    draw: function (c, app, tall) {
      R.applyView(0, 0); R.fillView('rgba(5,6,20,0.6)');
      P.box(c, tall ? 20 : 220, tall ? 230 : 50, tall ? 500 : 520, tall ? 400 : 390, 22, COL.panel, COL.gold, 3);
      label(c, 'ひとやすみ', tall ? 270 : 480, tall ? 280 : 92, 38, COL.gold);
    }
  };
  // 離れた友達との再戦：自分・相手が押したかどうか
  function rematchLabel(q) {
    if (q[0] !== 'netAgain') return q;
    const n = TH.Online.info();
    return [q[0], n.mine ? '相手を 待っています' : n.theirs ? 'もう1回（相手はOK！）' : q[1]];
  }
  const over = {
    build: function (app, tall) {
      const rs = app.resultInfo, list = rs ? rs.buttons.map(rematchLabel) : [], x0 = tall ? 40 : 210, w = tall ? 460 : 540;
      if (tall) return list.map(function (q, i) { return b(q[0], q[1], x0, 640 + i * 88, w, 78, { color: i ? undefined : HOT, size: i ? 22 : 30 }); });
      const wide = list.length === 3 ? 220 : 340, rest = (w - wide) / (list.length - 1 || 1) - 10;
      return list.map(function (q, i) { return b(q[0], q[1], i ? x0 + wide + 10 + (i - 1) * (rest + 10) : x0, 402, i ? rest : wide, 80, { color: i ? undefined : HOT, size: i ? 22 : 30 }); });
    },
    draw: function (c, app, tall) {
      const rs = app.resultInfo, x = tall ? 20 : 180, y = tall ? 200 : 40, w = tall ? 500 : 600, cx = x + w / 2;
      if (!rs) return;
      R.applyView(0, 0);
      P.box(c, x, y, w, tall ? (640 + rs.buttons.length * 88 - 190) : 454, 22, COL.panel, COL.gold, 3);
      // 見出しの後ろ：勝ったら金の光が広がる。両わきに提灯（負けたら灯っていない）
      if (rs.won) {
        c.save(); P.rr(c, x, y, w, 84, 22); c.clip(); c.translate(cx, y + 60); c.rotate(app.calm ? 0 : R.time() * 0.15); c.fillStyle = 'rgba(255,226,140,0.12)'; c.beginPath();
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.moveTo(0, 0); c.lineTo(Math.cos(a) * 400, Math.sin(a) * 400); c.lineTo(Math.cos(a + 0.26) * 400, Math.sin(a + 0.26) * 400); }
        c.fill(); c.restore();
      }
      for (let s = -1; s <= 1; s += 2) P.lantern(c, '', cx + s * (w / 2 - 34), y + 46, 17, 21, app.calm ? 0 : Math.sin(R.time() * 1.8 + s) * 0.07, rs.won);
      const pop = app.calm ? 1 : 1 + Math.max(0, 0.25 - (app.overT - 1.1)) * 0.9;
      fit(c, rs.head, cx, y + 44, 40 * Math.min(1.2, pop), rs.color, w - 120);
      let yy = y + 96;
      if (rs.stars) { starRow(c, cx, yy + 24, rs, app.overT); yy += 92; }
      if (rs.face) {
        TH.People.face(c, rs.face.id, x + 92, yy + 48, 48, rs.face.mood);
        balloon(c, x + 180, yy + 10, w - 210, 70, '「' + rs.face.say + '」', false);
        yy += 124;
      }
      for (let i = 0; i < rs.lines.length; i++) { fit(c, rs.lines[i].text, cx, yy, rs.lines[i].size || 22, rs.lines[i].color || '#fff', w - 40); yy += 38; }
    }
  };
  // 残ったお客さんの上に、★が1つずつともる
  function starRow(c, cx, y, rs, t) {
    for (let i = 0; i < 5; i++) TH.People.mark(c, cx + (i - 2) * 46, y + 34, i < rs.lives ? '#ffd9b0' : 'rgba(255,255,255,0.2)', 1.3);
    for (let i = 0; i < 3; i++) { const on = i < rs.stars && t > 1.3 + i * 0.4; P.star(c, cx + (i - 1) * 92, y - 12, on ? 24 : 18, on ? COL.star : 'rgba(255,255,255,0.18)', on ? '#8a5a00' : null); }
  }

  const ALL = { title: title, solo: solo, map: map, stages: stages, howto: howto, records: records, look: look, settings: settings, talk: talk, show: show, paused: paused, over: over };
  TH.Screens = {
    // netscreens.js が使う部品と、画面の追加
    parts: { button: b, header: header, soundLabel: soundLabel, bossCards: bossCards },
    add: function (more) { Object.assign(ALL, more); },
    has: function (name) { return !!ALL[name]; },
    build: function (app) { const s = ALL[app.screen]; return s ? s.build(app, app.tall) : []; },
    focus: function (app) { const s = ALL[app.screen]; return s && s.focus ? Math.max(0, s.focus(app)) : 0; },
    draw: function (app) {
      const s = ALL[app.screen], c = R.ctx();
      if (!s) return;
      s.draw(c, app, app.tall);
      P.buttons(c, app.buttons, app.focus);
    }
  };
})(window);
