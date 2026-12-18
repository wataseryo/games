/*
 * netscreens.js — 「離れた友達と」の画面の絵とボタン（screens.js と同じ形。build＝ボタン、draw＝絵）。
 * 中身（いまの段階・コード・相手の様子）は Online.info() を読むだけ。ボタンの動きは online.js の ACT。
 */
(function (root) {
  'use strict';
  const TH = root.TH;
  const C = TH.C, P = TH.Paint, R = TH.Render, Online = TH.Online, Codes = TH.Codes, S = TH.Screens.parts;
  const label = P.label, fit = P.labelFit, COL = P.COL, b = S.button;
  const HOT = COL.hot, GREEN = '#2c6f52', PLUM = '#69406e';

  function cx(tall) { return tall ? 270 : 480; }
  function width(tall) { return tall ? 480 : 860; }
  // まん中に縦に並べるボタン
  function column(list, tall, top) {
    const w = tall ? 440 : 420, h = tall ? 100 : 84;
    return list.map(function (q, i) { return b(q[0], q[1], cx(tall) - w / 2, top + i * (h + 16), w, h, Object.assign({ size: 28, color: i ? undefined : HOT }, q[2])); });
  }
  function escButton(id, text, tall) { return b(id, text, tall ? 30 : 40, tall ? 862 : 448, 200, 76, { size: 22 }); }
  function lines(c, list, tall, y, gap, size, color) { list.forEach(function (s, i) { fit(c, s, cx(tall), y + i * gap, size, color || '#e6eaff', width(tall)); }); }
  function dots() { return '・'.repeat(1 + Math.floor(R.time() * 2) % 3); }

  const netEntry = {
    build: function (app, tall) { return column([['netMake', '部屋を 作る'], ['netCode', 'コードで 入る', { color: GREEN }]], tall, tall ? 340 : 150).concat([escButton('netHome', '← もどる', tall)]); },
    draw: function (c, app, tall) {
      S.header(c, tall, '離れた友達と');
      P.box(c, tall ? 20 : 120, tall ? 226 : 84, tall ? 500 : 720, tall ? 66 : 52, 16, 'rgba(10,12,34,0.75)');
      lines(c, ['1人が部屋を作って、コードを友達に伝えよう'], tall, tall ? 260 : 110, 34, 24);
      lines(c, ['つながらないときは、片方をモバイル回線に'], tall, tall ? 640 : 390, 30, 20, COL.pale);
    }
  };
  const netBusy = {
    build: function (app, tall) { return column([['netHome', 'やめる', { color: undefined }]], tall, tall ? 560 : 330); },
    draw: function (c, app, tall) { const n = Online.info(); lines(c, [n.note], tall, tall ? 400 : 190, 0, 34, COL.gold); label(c, dots(), cx(tall), tall ? 470 : 250, 34, COL.gold); }
  };
  const netWait = {
    build: function (app, tall) { return column([['netCopy', 'コードを コピー'], ['netEnter', 'やめる']], tall, tall ? 560 : 310); },
    draw: function (c, app, tall) {
      const n = Online.info(), y = tall ? 290 : 150;
      S.header(c, tall, 'このコードを 友達に伝えてね');
      P.box(c, cx(tall) - 232, y - 62, 464, 124, 22, 'rgba(10,12,34,0.92)', COL.gold, 3);
      const code = Codes.format(n.code || '------');          // 1文字ずつ札にして、読み上げやすく
      for (let i = 0; i < code.length; i++) {
        const x = cx(tall) + (i - (code.length - 1) / 2) * 63;
        if (code[i] !== '-') P.box(c, x - 28, y - 44, 56, 88, 10, '#f4ecd8', '#b08a4c', 3);
        label(c, code[i], x, y + 2, 54, code[i] === '-' ? COL.gold : '#3a2030', 'center', code[i] !== '-');
      }
      fit(c, n.note || '友達を 待っています' + dots(), cx(tall), y + 104, 24, n.note ? COL.rain : '#fff', width(tall));
    }
  };
  function inputBox(tall) { return { x: cx(tall) - 190, y: tall ? 220 : 130, w: 380, h: 84 }; }
  const netCode = {
    build: function (app, tall) { return [b('netGo', 'つなぐ', cx(tall) - 190, tall ? 370 : 272, 380, 90, { color: HOT, size: 30 }), escButton('netHome', '← もどる', tall)]; },
    draw: function (c, app, tall) {
      const n = Online.info();
      S.header(c, tall, '友達の 部屋コード');
      Online.placeInput(inputBox(tall), R.view());
      fit(c, n.error || '例： K7Q-M2P', cx(tall), tall ? 336 : 242, 22, n.error ? COL.bad : COL.pale, width(tall));
    }
  };
  // 電波の印と、相手の様子
  function status(c, x, y) {
    const n = Online.info(), ms = Online.rtt(), bad = ms >= C.RTT_WARN_MS;
    for (let i = 0; i < 3; i++) { c.fillStyle = i < (ms < C.RTT_GOOD_MS ? 3 : bad ? 1 : 2) ? (bad ? COL.bad : COL.grow) : 'rgba(255,255,255,0.25)'; c.fillRect(x + i * 9, y - 4 - i * 5, 6, 8 + i * 5); }
    return n.foeAway ? '相手が 画面を離れています' : '';
  }
  // つながった2人の提灯。あいだを火の玉が行き来する
  function pair(c, tall, away) {
    const y = tall ? 296 : 290, x0 = tall ? 70 : 130, x1 = tall ? 470 : 830, t = R.time(), u = 0.5 - 0.5 * Math.cos(t * 1.6), rx = tall ? 40 : 58, ry = tall ? 38 : 56;
    if (tall && away) return;                // 縦では、知らせの文字にゆずる
    P.lantern(c, '', x0, y, rx, ry, Math.sin(t * 1.5) * 0.05, true); P.lantern(c, '', x1, y, rx, ry, Math.sin(t * 1.5 + 1) * 0.05, !away, '#4a64a8');
    fit(c, 'あなた', x0, y + 2, 26, '#fff', rx * 1.7); fit(c, 'あいて', x1, y + 2, 26, '#fff', rx * 1.7);
    if (tall && !away) { P.flame(c, x0 + rx + 20 + (x1 - x0 - rx * 2 - 40) * u, y, 10, t); }
  }
  const netRoom = {
    build: function (app, tall) {
      const n = Online.info(), host = n.role === 'host', list = host ? column([['netVersus', '対戦', { off: !!n.foeAway }], ['netCoop', '協力（親玉をえらぶ）', { color: GREEN, off: !!n.foeAway }]], tall, tall ? 360 : 200) : [];
      return list.concat([escButton('netLeave', '部屋を 出る', tall)]);
    },
    draw: function (c, app, tall) {
      const n = Online.info(), host = n.role === 'host';
      S.header(c, tall, 'つながりました！');
      fit(c, 'この部屋で ' + n.room.w + '勝 ' + n.room.l + '敗', cx(tall), tall ? 150 : 100, 24, '#fff', width(tall));
      fit(c, '通話しながら遊ぶと 楽しいよ', cx(tall), tall ? 200 : 136, 22, COL.pale, width(tall));
      const sx = tall ? 436 : 800, sy = tall ? 154 : 104, ms = Online.rtt(), note = status(c, sx, sy);
      label(c, ms >= C.RTT_WARN_MS ? '遅め' : ms < C.RTT_GOOD_MS ? '良好' : 'ふつう', sx + 32, sy - 3, 18, COL.pale, 'left');
      pair(c, tall, !!n.foeAway);
      if (note) fit(c, note, cx(tall), tall ? 300 : 170, 24, COL.rain, width(tall));
      if (!host) fit(c, n.choose && n.choose.mode === C.MODE_COOP ? '相手が 親玉を えらんでいます' + dots() : '相手が えらんでいます' + dots(), cx(tall), tall ? 460 : 280, 32, COL.gold, width(tall));
    }
  };
  const netStage = {
    build: function (app, tall) { return S.bossCards(app, tall, 'netStage', 6, false).concat([escButton('netPick', '← もどる', tall)]); },
    draw: function (c, app, tall) { S.header(c, tall, 'どの親玉に 挑む？'); }
  };
  const netMsg = {
    build: function (app, tall) { const m = Online.info().message; return m ? column(m.buttons.map(function (q, i) { return [q[0], q[1], i ? undefined : { color: HOT }]; }), tall, tall ? 520 : 540 - 30 - m.buttons.length * 100) : []; },
    draw: function (c, app, tall) {
      const m = Online.info().message;
      if (!m) return;
      fit(c, m.head, cx(tall), tall ? 220 : 52, 38, COL.gold, width(tall));
      lines(c, m.lines, tall, tall ? 310 : 108, tall ? 44 : 36, 26);
    }
  };
  // 試合中の Esc。試合は止まらない
  const netMenu = {
    build: function (app, tall) { return column([['netResume', 'つづける'], ['mute', S.soundLabel(app), { color: undefined }], ['netLeave', '部屋を 出る', { color: PLUM }]], tall, tall ? 360 : 180); },
    draw: function (c, app, tall) {
      R.applyView(0, 0); R.fillView('rgba(5,6,20,0.45)');
      P.box(c, tall ? 20 : 230, tall ? 250 : 70, tall ? 500 : 500, tall ? 480 : 420, 22, COL.panel, COL.gold, 3);
      fit(c, '部屋を出る？', cx(tall), tall ? 296 : 108, 34, COL.gold, 440);
      fit(c, '（試合は 止まりません）', cx(tall), tall ? 334 : 146, 20, COL.pale, 440);
    }
  };
  TH.Screens.add({ netEntry: netEntry, netBusy: netBusy, netWait: netWait, netCode: netCode, netRoom: netRoom, netStage: netStage, netMsg: netMsg, netMenu: netMenu });

  // ---------- 試合の上に重ねる物：合図のボタン・知らせ・電波 ----------
  const EMOTES = { versus: ['たまやー', 'やるね', 'まいった'], coop: ['まって', 'うって！', 'せーの！'] };
  function emotes(coop) { return TH.Layout.emotes(R.kind()).map(function (q, i) { return Object.assign({ id: 'emote' + i, label: EMOTES[coop ? 'coop' : 'versus'][i] }, q); }); }
  function overlay(c, coop) {
    R.applyView(0, 0);
    emotes(coop).forEach(function (q) { P.box(c, q.x + 3, q.y + 3, q.w - 6, q.h - 6, 14, 'rgba(20,25,64,0.85)', 'rgba(255,255,255,0.45)', 2); fit(c, q.label, q.x + q.w / 2, q.y + q.h / 2, 20, '#fff', q.w - 12); });
    const L = R.layout(), text = Online.banner();
    status(c, L.clock.x + (L.h > L.w ? -70 : 30), L.clock.y + 6);
    if (!text) return;
    const w = Math.min(L.w - 20, 620);
    P.box(c, L.w / 2 - w / 2, L.h * 0.42 - 36, w, 72, 18, 'rgba(8,10,30,0.92)', COL.gold, 3);
    fit(c, text, L.w / 2, L.h * 0.42, 30, COL.gold, w - 30);
  }
  // 合図を出す（mine＝自分が押した）
  function sayEmote(mine, id, lane, coop) {
    const L = R.layout(), T = L.towns[!coop && !mine ? 1 : 0], text = EMOTES[coop ? 'coop' : 'versus'][id] + (lane ? '（' + lane + '番）' : '');
    TH.Fx.text(T.x + T.w / 2, T.top + (T.sky - T.top) * (coop && mine ? 0.62 : 0.45), (mine ? '' : coop ? '相手「' : '「') + text + (mine ? '' : '」'), mine ? COL.pale : COL.gold, (mine ? 24 : 42) * (T.small ? 0.6 : 1), 1.2, false, true);
  }
  TH.NetScreens = { emotes: emotes, overlay: overlay, say: sayEmote };
})(window);
