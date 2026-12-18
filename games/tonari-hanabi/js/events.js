/*
 * events.js — 試合の出来事（sim の events）→ 音・演出・振動。ここから sim へは何も返さない。
 *   Events.handle(e, app) … main.js が1つずつ渡す
 * 【artist へ】「何が起きたら、どの音・どの演出か」は全部ここ。音そのものは audio.js、花火は fx.js。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, R = TH.Render, Fx = TH.Fx, Snd = TH.Audio, COL = TH.Paint.COL;
  const CLOSE_Y = 900;                      // ここより下で消したら「ぎりぎり！」
  const PAN = 0.45, OTHER_VOL = 0.5;        // 左右の振り分け／CPU（相手）の音の大きさ

  function isMine(app, person) { return app.local.indexOf(person) >= 0; }
  const opt = { pan: 0, vol: 1 };
  // 町 t の音を鳴らす。person が CPU なら小さく
  function sound(app, name, arg, t, person) {
    opt.pan = app.match.mode === C.MODE_COOP ? (person === 1 ? PAN : person === 0 ? -PAN : 0) : t ? PAN : -PAN;
    opt.vol = isMine(app, person === undefined ? t : person) ? 1 : OTHER_VOL;
    Snd.play(name, arg, opt);
  }
  function buzz(app, ms) {
    if (!app.save.vibrate || !root.navigator.vibrate) return;
    try { root.navigator.vibrate(ms); } catch (e) { /* 使えなくても続ける */ }
  }
  // 真ん中に出す大きな文字
  function shout(str, color, size) { const L = R.layout(), T = L.towns[0]; Fx.text(L.id === 'C' ? T.x + T.w / 2 : L.w / 2, T.top + (T.sky - T.top) * 0.3, str, color, size || 46, 1.6); }
  // 親玉の下の文字の高さ。仕掛けのひとこと（bossview.js の tip）と重なるなら、その下へ
  function underBoss(q) { const y = q.y + 64, tip = R.layout().towns[0].top + 24; return Math.abs(y - tip) < 40 ? tip + 46 : y; }
  function patternOf(app, t) { return t === 1 ? (app.foeTown >= 0 ? app.foeTown : app.foeLook.pattern) : app.save.look.pattern; }

  const ON = {
    put: function (e, app) {
      app.placed[e.person] = true;
      app.pop[e.town * C.LANES + e.lane] = 1;
      sound(app, 'put', e.level, e.town, e.person);
      const q = R.laneBox(e.town, e.lane);
      if (!R.layout().towns[e.town].small) Fx.drop(q.cx, (q.tubeTop + q.tubeBottom) / 2, e.color, e.level);
      if (e.level >= 2) R.react(e.town, e.level >= C.SEND_LEVEL ? 2 : 1);   // 育つと、お客さんが身を乗り出す
      if (e.level < C.SEND_LEVEL || app.story.star || app.practice || app.match.mode === C.MODE_COOP) return;
      app.story.star = true;                                   // その試合で初めての★
      const b = R.laneBox(e.town, e.lane);
      Fx.text(b.cx, b.tubeTop - 60 * b.k, '一番星！', COL.star, 30 * Math.max(0.8, b.k), 1.2, true);
    },
    fire: function (e, app) {
      const b = R.laneBox(e.town, e.lane), T = R.layout().towns[e.town], big = e.level >= C.SEND_LEVEL, max = e.level === C.MAX_LEVEL;
      const pts = e.hits.map(function (h) { return R.cloudPos(e.town, e.lane, h.y); });
      const top = pts.length ? pts[pts.length - 1].y : b.top + (b.sky - b.top) * (0.57 - 0.085 * e.level);   // 雲がなくても、きれいに上がる
      const killed = e.hits.filter(function (h) { return h.killed; }).length, size = Math.max(0.8, T.k), k = T.small ? 0.5 : 1;
      Fx.rocket(b.cx, b.tubeTop, b.cx, top, e.level, e.color, { hits: pts.slice(0, -1), pattern: patternOf(app, e.town), k: k });
      Fx.sparks(b.cx, b.tubeTop, e.color, e.level);
      // 大玉で飛ばした雲のうち、前に渡ってきたもの＝打ち返し（飛んでいる雲は state を読むだけ）
      const back = e.send ? app.match.flying.find(function (f) { return f.from === e.town && f.lane === e.lane && f.hops > 1 && app.match.tick - f.start < 3; }) : null;
      let rally = back ? back.hops : 1;
      e.hits.forEach(function (h, i) {
        const q = pts[i];
        if (!h.killed) Fx.after(Fx.RISE[e.level], function () { Fx.jolt(h.id); });
        else if (!e.send) Fx.ghost(q.x, q.y, h.hp0, T.k, Fx.RISE[e.level]);
        else Fx.after(R.SEND_HOLD, function () { Fx.blow(q.x, q.y, T.k, COL.sides[app.match && app.match.mode === C.MODE_COOP ? e.person : e.town], rally); });
      });
      if (back && e.person !== undefined) { Fx.after(R.SEND_HOLD, function () { Fx.addShake(3); }); sound(app, 'rally', back.hops, e.town, e.person); }
      R.react(e.town, e.level);
      sound(app, 'fire', e.level, e.town, e.person);
      if (killed) sound(app, e.send ? 'send' : 'vanish', 0, e.town, e.person);
      if (max) Snd.duck(0.5);
      if (big && isMine(app, e.person)) buzz(app, max ? 40 : 20);
      // 列の上端は「くるぞ！」の場所なので、ほめ言葉はその下から
      const y1 = b.top + (T.small ? 22 : (app.practice ? 130 : 84) * size), y2 = y1 + (T.small ? 26 : 38 * size);
      if (big) Fx.text(b.cx, y1, max ? '特大玉！' : '大玉！', COL.gold, (max ? 34 : 28) * size * (T.small ? 0.8 : 1), 0.9);
      if (max) app.story.fours[e.person]++;
      if (killed >= 2) Fx.text(b.cx, y2, killed + 'つ抜き！', COL.grow, 24 * size, 1, true);
      if (e.hits.some(function (h) { return h.killed && h.y >= CLOSE_Y; })) {
        app.story.close[e.person]++;
        Fx.text(b.cx, b.sky - 60 * size, 'ぎりぎり！', '#ffd0a0', 26 * size, 1, true);
        sound(app, 'cheer', 0, e.town, e.person);
      }
      if (e.send && killed && !app.story.send && app.match.mode === C.MODE_VERSUS && !app.practice) {
        app.story.send = true;
        Fx.text(b.cx, y2, '一番乗り！', COL.star, 28 * size, 1.2, true);
      }
      if (e.oops) { Fx.text(b.cx, b.sky - 20, 'あーっ！', '#ffb3c8', 28, 1.1, false, true); Snd.play('oops'); }
    },
    arrive: function (e, app) {
      const b = R.laneBox(e.town, e.lane);
      sound(app, 'arrive', e.hops, e.town);
      for (let i = -2; i <= 2; i++) Fx.puff(b.cx + i * 12 * b.k, b.top + 24 * b.k, i * 40, -14, 14 * b.k, 0.5);   // どすん、と届く
      if (e.hops >= 3) Fx.addShake(Math.min(3, e.hops - 1));
      if (e.hops >= 3) Fx.text(b.cx, b.top + 84 * b.k, 'ラリー' + e.hops + '！', COL.star, 26 * Math.max(0.8, b.k), 1.2, true);
    },
    danger: function (e, app) { sound(app, 'danger', 0, e.town, app.match.mode === C.MODE_COOP ? 0 : e.town); },
    rain: function (e, app) {
      const b = R.laneBox(e.town, e.lane), s = app.match, coop = s.mode === C.MODE_COOP;
      Fx.rain(b.x, b.w, b.sky - 70 * b.k, b.tubeBottom - 4, e.lane < 2 ? -1 : 1, b.k, e.lives);   // 帰るのは、いちばん右の組
      Fx.addShake(2);
      sound(app, 'rain', 0, e.town, coop ? 0 : e.town);
      if (coop || isMine(app, e.town)) buzz(app, 60);
      if (!coop && s.towns[0].lives === 1 && s.towns[1].lives === 1 && !app.story.final) { app.story.final = true; shout('大一番！', COL.gold, 60); }
      else Fx.text(b.cx, b.sky - 50 * b.k, e.lives === 1 ? 'あと1組！' : '雨だ…', e.lives === 1 ? COL.bad : COL.rain, 26 * Math.max(0.8, b.k), 1.4, false, true);
    },
    bump: function (e, app) {
      const b = R.laneBox(e.town, e.lane);
      Fx.text(b.cx + (e.person ? 26 : -26), b.tubeTop - 14, (app.local.length === 1 ? (isMine(app, e.person) ? '' : 'あいて ') : 'P' + (e.person + 1) + ' ') + 'コン', COL.sides[e.person], 22, 0.7, true, true);
      Snd.play('bump');
    },
    bossHit: function (e) {
      const q = TH.BossView.pos(), y = underBoss(q);
      if (e.blocked) { Fx.text(q.x, y, '傘に はじかれた！', COL.rain, 26, 1.1, false, true); Fx.ghost(q.x, q.y - 10, 2, 0.8, 0.05); Snd.play('blocked'); return; }
      Fx.bossHit = 1;
      Fx.burst(q.x, q.y, 3, 3, -1, e.mul > 1 ? 0.8 : 0.55);
      Fx.blow(q.x, q.y, e.mul > 1 ? 1.4 : 1, COL.star, e.mul > 1 ? 3 : 1);
      if (e.mul > 1) Fx.addShake(4);
      Fx.text(q.x, y, '−' + e.damage + (e.mul > 1 ? '！' : ''), COL.star, e.mul > 1 ? 54 : 36, 1.1, false, true);
      Snd.play('boss', e.mul > 1 ? e.damage * 2 : e.damage);
    },
    bossAngry: function () { shout('親玉が怒った！', COL.bad, 40); Fx.addShake(4); Snd.play('thunder'); },
    blackCloud: function (e) { const b = R.laneBox(0, e.lane); Fx.text(b.cx, b.top + 70, '黒い雲！', COL.star, 26, 1.2, true); Snd.play('thunder'); },
    bossMove: function () { Snd.play('drum'); },
    bossDress: function () { Snd.play('lamp'); },
    strikeWarn: function () { Snd.play('strikeWarn'); },
    strike: function (e, app) {
      const b = R.laneBox(0, e.lane);
      if (!e.hit) { Fx.text(b.cx, b.tubeTop - 30, 'セーフ！', COL.grow, 30, 1.1, false, true); Snd.play('safe'); return; }
      Fx.burst(b.cx, b.tubeTop + 20, 2, 3, -1, 1);
      Fx.text(b.cx, b.tubeTop - 30, 'バリッ！', COL.star, 34, 1.1, false, true);
      const q = TH.BossView.pos(); Fx.text(q.x, underBoss(q), '＋' + TH.Sim.stageOf(app.match).rule.STRIKE_HEAL + ' 回復', '#c9a0ff', 30, 1.3, false, true);
      Fx.addShake(3); Snd.play('strike');
    },
    lamp: function () { Snd.play('lamp'); },
    shieldOpen: function () { shout('傘が閉じた！ いまだ！', COL.grow, 42); Snd.play('shieldOpen'); },
    shieldClose: function () { Snd.play('shieldClose'); },
    bossPhase: function (e) { shout(e.n === 1 ? '雷をまとった！' : '傘をひらいた！', COL.bad, 42); Fx.addShake(4); Snd.play('phase'); },
    over: function () { /* main.js が扱う */ }
  };
  TH.Events = {
    handle: function (e, app) { ON[e.type](e, app); },
    shout: shout,
    freshStory: function () { return { star: false, send: false, final: false, storm: false, close: [0, 0], fours: [0, 0] }; }
  };
})(window);
