/*
 * result.js — 試合の結果。記録を書きかえ、結果の札に出す中身（見出し・行・ボタン）を作る。
 *   Result.finish(app) → { head, color, lines, buttons: [[id, 文字]], stars?, lives?, face?, won }
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, COL = TH.Paint.COL, Save = TH.Save;
  const GREAT = { SEND_RATE: 2, SEND_MIN: 4, CLOSE: 3, FOURS: 3 };   // 称号の条件

  const DRAW_LINE = 'いい勝負！ もう一度だ';

  // 一言の称号（1つだけ）。p＝その人の番号
  function praise(app, p) {
    const s = app.match, mine = s.towns[p], foe = s.towns[1 - p], st = app.story;
    if (foe && mine.sent >= GREAT.SEND_MIN && mine.sent >= foe.sent * GREAT.SEND_RATE) return 'お届け上手';
    if (st.close[p] >= GREAT.CLOSE) return 'ひやひや名人';
    if (st.fours[p] >= GREAT.FOURS) return '特大玉職人';
    return 'いい花火でした';
  }
  function seconds(s) { return Math.floor(s.tick / C.TICK_RATE); }
  function tally(s, names) {
    const a = s.towns[0], b = s.towns[1];
    return [{ text: '送った雲　' + names[0] + ' ' + a.sent + '　' + names[1] + ' ' + b.sent }, { text: '最長ラリー ' + Math.max(a.rally, b.rally) + '回　最大の一撃 ' + a.bestShot + ' 対 ' + b.bestShot }];
  }
  function streakText(app, names) { return app.streak >= 2 ? '　' + names[app.streakWho - 1] + ' ' + app.streak + '連勝中！' : ''; }
  function countStreak(app, res) {
    if (res === C.DRAW) { app.streak = 0; app.streakWho = 0; return; }
    app.streak = app.streakWho === res ? app.streak + 1 : 1; app.streakWho = res;
  }

  const FINISH = {
    versus: function (app, s) {
      countStreak(app, s.result);
      const names = ['左', '右'], draw = s.result === C.DRAW;
      return {
        won: true, head: draw ? '引き分け！' : names[s.result - 1] + 'の町の勝ち！', color: draw ? '#fff' : COL.sides[s.result - 1],
        lines: [{ text: seconds(s) + '秒' + streakText(app, names), color: COL.gold }].concat(tally(s, names), draw ? [] : [{ text: names[s.result - 1] + 'の花火師は「' + praise(app, s.result - 1) + '」', color: COL.grow }]),
        buttons: [['again', 'もう1回'], ['leave', 'タイトルへ']]
      };
    },
    cpu: function (app, s) {
      countStreak(app, s.result);
      const r = app.save.solo[app.cfg.level], names = ['あなた', 'CPU'], won = s.result === C.WIN_P1;
      if (won) r.w++; else if (s.result === C.WIN_P2) r.l++;
      r.longest = Math.max(r.longest, s.tick / C.TICK_RATE);
      return {
        won: won, head: won ? 'あなたの勝ち！' : s.result === C.DRAW ? '引き分け！' : 'CPUの勝ち…', color: won ? COL.sides[0] : s.result === C.DRAW ? '#fff' : COL.sides[1],
        lines: [{ text: C.CPU[app.cfg.level].name + '　' + seconds(s) + '秒' + streakText(app, names), color: COL.gold }].concat(tally(s, names), won ? [{ text: '「' + praise(app, 0) + '」', color: COL.grow }] : [nearMiss(s)]),
        buttons: [['again', 'もう1回'], ['leave', 'もどる']]
      };
    },
    town: function (app, s) {
      const i = app.cfg.town, t = TH.TOWNS[i], rec = app.save.tour[i], won = s.result === C.WIN_P1, first = won && !rec.won, gold = won && s.towns[0].lives === C.LIVES, done = Save.allTowns(app.save);
      const draw = s.result === C.DRAW;
      if (won) { rec.won = 1; rec.w++; rec.lostRow = 0; if (gold) rec.gold = 1; } else if (!draw) { rec.l++; rec.lostRow++; }
      const lines = [{ text: seconds(s) + '秒　残ったお客さん ' + s.towns[0].lives + '組' + (gold ? '　金の花丸！' : ''), color: COL.gold }].concat(tally(s, ['あなた', t.master]).slice(0, 1));
      if (first) lines.push({ text: '「' + t.name + '」の見た目と、花火の柄「' + t.pattern + '」をもらった！', color: COL.grow, size: 20 });
      if (!won) lines.push(nearMiss(s));
      const finale = !done && Save.allTowns(app.save);
      return {
        won: won, head: won ? t.name + 'に 勝った！' : draw ? '引き分け！' : 'まけちゃった…', color: won ? COL.gold : draw ? '#fff' : COL.rain, face: { id: t.id, mood: won ? 'sad' : 'happy', say: won ? t.after : draw ? DRAW_LINE : TH.TOUR_LOSE_LINE },
        lines: lines, buttons: finale ? [['finale', '合同花火大会へ！']] : won ? [['leave', '地図へ'], ['again', 'もう1回']] : [['again', 'もう1回'], ['leave', '地図へ']]
      };
    },
    run: function (app, s) {
      const i = app.cfg.town, t = TH.TOWNS[i], won = s.result === C.WIN_P1, count = won ? i + 1 : i, best = count > app.save.tourRun;
      if (best) app.save.tourRun = count;
      const clear = won && i === 7, draw = s.result === C.DRAW;
      return {
        won: won, head: clear ? '8町 ぜんぶ 勝ちぬき！' : won ? count + '町 突破！' : draw ? '引き分け！' : count + '町で おしまい', color: won ? COL.gold : draw ? '#fff' : COL.rain, face: { id: t.id, mood: won ? 'sad' : 'happy', say: won ? t.after : draw ? DRAW_LINE : TH.TOUR_LOSE_LINE },
        lines: [{ text: '最高記録 ' + app.save.tourRun + '町' + (best ? '　新記録！' : ''), color: COL.gold }, won ? { text: '残ったお客さん ' + s.towns[0].lives + '組' } : nearMiss(s)],
        buttons: draw ? [['sameTown', 'もう一度 この町と'], ['leave', 'やめる']] : won && !clear ? [['nextTown', 'つぎの町へ'], ['leave', 'やめる']] : [['again', 'もう1回（1町目から）'], ['leave', '地図へ']]
      };
    },
    coop: function (app, s) {
      const i = app.cfg.stage, alone = app.cfg.type === 'coopSolo', rec = Save.stageList(app.save, alone)[i], won = s.result === C.COOP_WIN, lives = s.towns[0].lives, sec = s.tick / C.TICK_RATE, open = i < 5 && Save.stageOpen(app.save, i + 1, alone);
      const stars = !won ? 0 : lives >= C.LIVES ? 3 : lives >= 3 ? 2 : 1;
      if (won) { rec.w++; rec.lostRow = 0; rec.star = Math.max(rec.star, stars); if (!rec.best || sec < rec.best) rec.best = sec; } else { rec.l++; rec.lostRow++; }
      const hasNext = i < (alone ? 3 : 5), lines = [];
      if (won) lines.push({ text: seconds(s) + '秒（最短 ' + Math.floor(rec.best) + '秒）　当てた雲 ' + s.towns[0].sent, color: COL.gold });
      else { lines.push({ text: '親玉 あと ' + s.bossHp + '！', size: 44, color: COL.star }); lines.push({ text: '' }); lines.push({ text: seconds(s) + '秒　当てた雲 ' + s.towns[0].sent }); lines.push({ text: 'コツ： ' + TH.STAGES[i].hint, color: COL.grow }); }
      if (won && stars < 3) lines.push({ text: 'お客さんを 5組とも守ると ★3つ' });
      if (!won && !open && hasNext && Save.stageOpen(app.save, i + 1, alone)) lines.push({ text: 'つぎの親玉も 選べるようになったよ', color: COL.gold });
      return {
        won: won, head: won ? TH.STAGES[i].name + 'を 追い払った！' : 'お客さんが帰っちゃった…', color: won ? COL.gold : COL.rain, stars: won ? stars : 0, lives: lives, lines: lines,
        buttons: won && hasNext ? [['nextStage', 'つぎの親玉へ'], ['again', 'もう1回'], ['leave', 'もどる']] : [['again', 'もう1回'], ['leave', 'もどる']]
      };
    }
  };
  FINISH.coopSolo = FINISH.coop;
  // 離れた友達と。協力なら、この端末にも★と最短を記録する
  FINISH.online = function (app, s) {
    const n = TH.Online.info(), coop = s.mode === C.MODE_COOP, room = { text: 'この部屋で ' + n.room.w + '勝 ' + n.room.l + '敗', color: COL.grow };
    let info;
    if (coop) { info = FINISH.coop(app, s); info.lines = info.lines.slice(0, 4); }
    else {
      const names = ['あなた', 'あいて'], won = n.forfeit ? n.forfeit === 'win' : s.result === C.WIN_P1, draw = !n.forfeit && s.result === C.DRAW;
      const head = n.forfeit ? (won ? '不戦勝！' : '離れていたので 負け…') : draw ? '引き分け！' : won ? 'あなたの勝ち！' : 'あいての勝ち…';
      info = { won: won, head: head, color: won ? COL.sides[0] : draw ? '#fff' : COL.sides[1], lines: [{ text: seconds(s) + '秒', color: COL.gold }].concat(tally(s, names), won || n.forfeit ? [] : [nearMiss(s)]) };
    }
    info.lines.push(room);
    info.buttons = [['netAgain', 'もう1回'], ['netRoom', '部屋にもどる'], ['netLeave', '出る']];
    return info;
  };
  function nearMiss(s) { return { text: s.result === C.DRAW ? '同時だった！' : '相手のお客さん あと' + s.towns[1].lives + '組だった', color: COL.rain }; }

  TH.Result = {
    finish: function (app) {
      const info = FINISH[app.cfg.type](app, app.match);
      if (info.stars === 0) delete info.stars;
      return info;
    }
  };
})(window);
