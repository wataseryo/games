/*
 * app.js — ゲームの中心: 状態・保存・任務の流れ（モード・段の並び）・点数とミス・上部帯
 *
 * 画面（状態）は scene-*.js が NN.App.SCREENS[状態名] = { enter, update(dt), key(k) } で登録する。
 * ボタンの動きは NN.App.ACTIONS[名前] = function (arg) で登録し、HTML の data-act="名前" data-arg="…" から呼ばれる。
 *
 * 任務の流れ:
 *   BRIEFING → 段（型の steps を順に。各段の最初に未読なら RULE_CARD）→ DEBRIEF
 *   → 物語: TALK（暗室の会話）→ 次の任務 / CHAPTER_END
 *   → 連続任務・任務番号: 次の任務（怪しまれ度3か「ここで切り上げる」で GAMEOVER）
 *   → 今日の任務: 3任務で DAILY_RESULT / 班員対抗: HANDOFF・RIVAL_RESULT
 *   階級が上がったら、次の区切りで RANK_UP をはさむ。
 * 一時停止は状態ではなくフラグ（G.paused）。時間制限・演出の待ちは一時停止中に進まない。
 * 効果音は A.sfx() だけで鳴らす。絵は render*.js。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, Rng = NN.Rng, Audio = NN.Audio, Render = NN.Render, Progress = NN.Progress, Story = NN.Story;

  // 段 → その段の最初の状態
  var STEP_STATE = { stakeout: 'STAKEOUT_SHOW', cipher: 'CIPHER', contact: 'CONTACT', disguise: 'DISGUISE', interview: 'INTERVIEW' };
  var STATE_STEP = { STAKEOUT_SHOW: 'stakeout', STAKEOUT_QUIZ: 'stakeout', CIPHER: 'cipher', CONTACT: 'contact', DISGUISE: 'disguise', INTERVIEW: 'interview' };
  var PAUSABLE = { BRIEFING: 1, STAKEOUT_SHOW: 1, STAKEOUT_QUIZ: 1, CIPHER: 1, CONTACT: 1, DISGUISE: 1, INTERVIEW: 1 };
  var MISSION_KANJI = ['一', '二', '三'];

  var G = {
    state: 'TITLE', stateTime: 0, paused: false, clock: 0,
    run: null,         // いまの遊び（モードごとの情報）。newRun() を見る
    m: null,           // いまの任務の問題（NN.Mission.generate）
    res: null,         // いまの任務の結果
    stepIdx: -1,       // いまの段（G.m.steps の番号）
    ph: {},            // いまの画面の一時的な状態（setState で空になる）
    wait: null,        // 演出の待ち { t, fn }
    pendingRank: -1,   // 上がった階級（次の区切りで RANK_UP を出す）
    debug: false,      // ?debug=1
    debugReveal: false,
    debugStart: null   // ?debug=1&seed=1234&lv=5
  };

  var A = {
    G: G, SCREENS: {}, ACTIONS: {}, el: {}, save: null,
    STEP_STATE: STEP_STATE, STATE_STEP: STATE_STEP, PAUSABLE: PAUSABLE
  };

  // ---------------------------------------------------------------
  // 小道具
  // ---------------------------------------------------------------
  A.$ = function (id) { return document.getElementById(id); };
  A.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  A.fmt = function (no) { return Rng.formatNo(no); };
  A.randomNo = function () { return Math.floor(Math.random() * 10000); };   // 任務番号を選ぶだけ（問題の中身はシード乱数）
  A.codename = function () { return A.save.codename || C.CODENAMES[0]; };
  A.today = function () { return Progress.localDateStr(new Date()); };
  A.storage = function () { try { return root.localStorage; } catch (e) { return null; } };
  A.writeSave = function () { var st = A.storage(); return !!st && Progress.write(st, A.save); };
  A.rankName = function () { return Progress.rankName(A.save); };

  // 効果音の呼び出し口（ここだけで鳴らす）
  A.sfx = function (name) { Audio.play(name); };

  A.setPanel = function (html) {
    A.el.panel.innerHTML = html; A.el.panel.scrollTop = 0;
    Render.paintPictures(A.el.panel);   // <canvas data-pic> の小さな写真を一度だけ描く（render.js）
  };
  A.schedule = function (sec, fn) { G.wait = { t: sec, fn: fn }; };
  A.isBusy = function () { return !!G.wait; };

  // 画面ごとの見た目（#app のクラス）: 表の顔＝front / 暗室＝redroom / 報告の紙＝paper、上部帯・時間バー・シーン
  var LOOK = {
    front: { TITLE: 1, CODE_INPUT: 1, RIVAL_SETUP: 1, FILE_SELECT: 1, ARCHIVE: 1 },
    redroom: { BRIEFING: 1, TALK: 1, RULE_CARD: 1, PROLOGUE: 1 },
    paper: { DEBRIEF: 1, RIVAL_RESULT: 1, CHAPTER_END: 1, DAILY_RESULT: 1, RANK_UP: 1 },
    timer: { CIPHER: 1, CONTACT: 1, DISGUISE: 1, INTERVIEW: 1 },
    scene: { STAKEOUT_SHOW: 'tall', STAKEOUT_QUIZ: 1, CONTACT: 1, DISGUISE: 'tall', INTERVIEW: 'map' }
  };
  function applyLook(s) {
    var c = A.el.app.classList, inMission = !!G.m && !!G.run;
    c.toggle('look-front', !!LOOK.front[s]);
    c.toggle('look-redroom', !!LOOK.redroom[s]);
    c.toggle('look-paper', !!LOOK.paper[s]);
    c.toggle('show-hud', inMission && (!!STATE_STEP[s] || s === 'BRIEFING' || s === 'DEBRIEF' || s === 'RULE_CARD'));
    c.toggle('show-timer', !!LOOK.timer[s]);
    c.toggle('show-scene', !!LOOK.scene[s]);
    c.toggle('scene-tall', LOOK.scene[s] === 'tall');
    c.toggle('scene-map', LOOK.scene[s] === 'map');
    c.toggle('pausable', !!PAUSABLE[s]);
  }

  A.setState = function (s) {
    G.state = s; G.stateTime = 0; G.wait = null; G.ph = {};
    A.el.app.dataset.state = s;
    if (A.onStateChange) A.onStateChange(s);   // 「戻る」の備え（main.js）
    applyLook(s);
    var scr = A.SCREENS[s];
    if (scr && scr.enter) scr.enter();
    A.updateHud();
    Render.resize();   // シーンの表示/非表示で大きさが変わる
  };

  // 表→裏の切り替え（ネガ反転）。決まり演出
  A.negaFlip = function () {
    var app = A.el.app;
    app.classList.remove('nega'); void app.offsetWidth; app.classList.add('nega');
    root.setTimeout(function () { app.classList.remove('nega'); }, C.NEGA_FLIP_SEC * 1000);
  };

  // ---------------------------------------------------------------
  // モードの規則
  // ---------------------------------------------------------------
  // 身元発覚がある（物語・連続任務・任務番号）
  A.canBust = function () { return !!G.run && (G.run.mode === 'story' || G.run.mode === 'solo' || G.run.mode === 'code'); };
  // 班員対抗のルール（②⑤は何度でも、③④の人違いは減点）
  A.rivalRules = function () { return !!G.run && (G.run.mode === 'rival' || G.run.mode === 'daily'); };

  // ---------------------------------------------------------------
  // 遊びの開始
  // ---------------------------------------------------------------
  function newRun(mode, extra) {
    var run = { mode: mode, index: 1, score: 0, suspicion: 0, done: 0, sCount: 0, ranks: [], marks: [], retried: false,
      missionStart: { score: 0, suspicion: 0 } };
    for (var k in extra) run[k] = extra[k];
    return run;
  }

  // 章を始める。途中まで進んでいれば次の任務から（fresh なら章の最初から）
  A.startStory = function (ci, fresh) {
    var ch = A.save.chapters[ci], r = fresh ? null : ch.resume;
    G.run = newRun('story', { chapter: ci });
    G.m = null;
    A.negaFlip();
    if (!r) { A.beginMission(); return; }
    var run = G.run;
    run.index = r.done; run.done = r.done; run.score = r.score; run.suspicion = r.suspicion; run.ranks = r.ranks.slice();
    run.resumed = true;
    afterStoryMission();   // まだ読んでいない会話があればそこから
  };

  // 連続任務（mode 'solo'）と任務番号（mode 'code'）。任務の並びは startNo だけで決まる
  A.startSolo = function (startNo, startIndex, mode) {
    var idx = startIndex || 1;
    G.run = newRun(mode || 'solo', { startNo: startNo, index: idx, offset: idx - 1, bestAtStart: { missions: A.save.best.missions, score: A.save.best.score } });
    A.negaFlip();
    A.beginMission();
  };

  A.startDaily = function () {
    var today = A.today(), save = A.save;
    var run = G.run = newRun('daily', { date: today, plan: NN.Mission.dailyPlan(today), practice: Progress.dailyDone(save, today) });
    A.negaFlip();
    var p = Progress.dailyProgress(save, today);
    if (!run.practice && p) {
      // 続きから。途中でやめた任務はやり直せない（失敗として次へ）
      if (p.started > p.done) Progress.abandonDailyMission(save, C.MISSION_TYPES[run.plan[p.started - 1].type].steps.length);
      A.writeSave();
      run.score = p.score; run.ranks = p.ranks.slice(); run.marks = p.marks.slice(); run.index = p.done + 1;
      if (p.done >= C.DAILY_MISSIONS) { G.m = null; A.setState('DAILY_RESULT'); return; }
    }
    A.beginMission();
  };

  A.startRival = function (players, no) {
    var scores = [];
    for (var i = 0; i < players; i++) scores.push(0);
    G.run = newRun('rival', { no: no, players: players, cur: 0, scores: scores, step: 0, interviewTutorial: !A.save.rulesSeen[C.STEP_RULE.interview] });
    G.m = null;
    A.setState('HANDOFF');
  };

  // ---------------------------------------------------------------
  // 任務（番号・段・型）を決める
  // ---------------------------------------------------------------
  A.storyChapter = function () { return Story.CHAPTERS[G.run.chapter]; };
  A.storyMission = function () { return G.run && G.run.mode === 'story' ? A.storyChapter().missions[G.run.index - 1] : null; };

  function missionPlan() {
    var run = G.run;
    if (run.mode === 'story') {
      var def = A.storyMission();
      return { no: A.randomNo(), stage: def.stage, type: def.type };
    }
    if (run.mode === 'daily') return run.plan[run.index - 1];
    if (run.mode === 'rival') {
      var stage = C.RIVAL_LEVELS[run.step];
      return { no: run.no, stage: stage, type: NN.Mission.typeForNumber(run.no, stage) };
    }
    var no = Rng.runMissionNo(run.startNo, run.index - run.offset);
    var st = C.stageForMission(run.index);
    return { no: no, stage: st, type: NN.Mission.soloTypeAt(run.startNo, run.index), timeRate: NN.Mission.timeRate(run.index) };
  }

  A.beginMission = function () {
    var plan = missionPlan();
    var def = A.storyMission();
    G.m = NN.Mission.generate(plan.no, plan.stage, plan.type, def && def.photo);
    if (plan.timeRate) NN.Mission.shortenTime(G.m, plan.timeRate);
    if (G.m.interview) setupInterview(G.m.interview, def);
    if (G.run.mode === 'daily' && !G.run.practice) { Progress.startDailyMission(A.save, G.run); A.writeSave(); }
    G.res = { points: 0, misses: 0, stakeout: [], cipher: null, interview: null,
      final: { step: G.m.steps[G.m.steps.length - 1], result: null, wrongs: [], left: 0 }, rank: '' };
    G.stepIdx = -1;
    G.run.missionStart = { score: G.run.score, suspicion: G.run.suspicion };
    A.setState('BRIEFING');
  };

  // ⑤が初めてなら、どのモードでもチュートリアル（赤い震えの補助つき）
  function setupInterview(iv, def) {
    if (def && def.noAssist) iv.assist = false;
    var first = G.run.mode === 'rival' ? G.run.interviewTutorial : !A.save.rulesSeen[C.STEP_RULE.interview];
    iv.tutorial = first || !!(def && def.tutorial);
    if (iv.tutorial) iv.assist = true;
  }

  // 次の段へ（最初の段なら指令のあと）。掟が未読なら掟カードをはさむ
  A.nextStep = function () {
    G.stepIdx++;
    if (G.stepIdx >= G.m.steps.length) { A.finishMission(); return; }
    var step = G.m.steps[G.stepIdx];
    A.showRuleOnce(C.STEP_RULE[step], function () { A.setState(STEP_STATE[step]); });
  };

  // 段が終わった（身元がばれていれば GAMEOVER）
  A.stepDone = function () { A.continueOr(A.nextStep); };

  // 決め手（中段 from が渡す1行）
  A.keyClue = function (from) { return NN.Mission.keyClueFrom(G.m, from); };

  // ---------------------------------------------------------------
  // 点数・ミス
  // ---------------------------------------------------------------
  A.addScore = function (n) {
    G.res.points += n;
    if (G.run.mode === 'rival') G.run.scores[G.run.cur] += n;
    else G.run.score += n;
    A.updateHud();
    // 点数が弾む（加点は金、減点は朱）
    var sc = A.el.hudScore;
    sc.classList.remove('bump', 'minus'); void sc.offsetWidth;
    sc.classList.add(n >= 0 ? 'bump' : 'minus');
  };

  // ミス1つ。身元発覚のあるモードでは怪しまれ度が1たまる
  A.addMiss = function () {
    G.res.misses++;
    if (A.canBust()) {
      G.run.suspicion = Math.min(C.SUSPICION_MAX, G.run.suspicion + 1);
      A.sfx('heartbeat');
      var eyes = A.el.hudEyes;
      eyes.classList.remove('pop'); void eyes.offsetWidth; eyes.classList.add('pop');
    }
    A.updateHud();
  };
  A.busted = function () { return A.canBust() && G.run.suspicion >= C.SUSPICION_MAX; };
  // 身元がばれていればゲームオーバー、そうでなければ fn
  A.continueOr = function (fn) { if (A.busted()) A.setState('GAMEOVER'); else fn(); };

  // 最終段（③④）の人違い: 班員対抗のルールでは減点
  A.finalWrongPenalty = function () { if (A.rivalRules()) A.addScore(-C.RIVAL_WRONG_CONTACT_PENALTY); };

  // ---------------------------------------------------------------
  // 任務の終わり
  // ---------------------------------------------------------------
  A.finishMission = function () {
    var res = G.res, run = G.run;
    var ok = res.final.result === 'ok';
    var perfect = ok && res.misses === 0;
    if (perfect) {
      A.addScore(C.SCORE_PERFECT_MISSION);
      if (A.canBust()) run.suspicion = Math.max(0, run.suspicion - C.SUSPICION_RECOVER_ON_PERFECT);
    }
    res.perfect = perfect;
    if (!ok || res.misses >= 2) res.rank = 'C';
    else if (res.misses === 1) res.rank = 'B';
    else res.rank = res.final.left >= C.RANK_S_CONTACT_SEC_LEFT ? 'S' : 'A';
    if (ok) run.done++;
    run.ranks.push(res.rank);
    run.marks.push(stepMarks(res));
    if (res.rank === 'S') {
      run.sCount++;
      if (run.mode !== 'rival') A.save.sCount++;   // 班員対抗は数人で回すので、個人の回数に入れない
    }
    // 功績（班員対抗は数人で回すので入れない。今日の任務の練習は半分）
    if (run.mode !== 'rival') {
      var merit = Math.max(0, res.points) * (run.mode === 'daily' && run.practice ? C.DAILY_PRACTICE_MERIT_RATE : 1);
      noteRankUp(Progress.addMerit(A.save, merit));
    }
    if (run.mode === 'story') Progress.recordMission(A.save, run.chapter, run);
    if (run.mode === 'daily' && !run.practice) Progress.endDailyMission(A.save, run);
    A.noteBest();
    A.writeSave();
    A.setState('DEBRIEF');
  };

  // 連続任務・任務番号の自己ベスト（任務を終えるたび・身元がばれたとき）
  A.noteBest = function () {
    var run = G.run;
    if (run.mode === 'solo' || run.mode === 'code') Progress.recordBest(A.save, run.done, run.score);
  };

  function noteRankUp(r) { if (r > G.pendingRank) G.pendingRank = r; }
  A.noteRankUp = noteRankUp;

  // 段ごとの ◎○× （今日の任務の結果・報告書）
  function stepMarks(res) {
    var M = NN.Share.MARK;
    return G.m.steps.map(function (step) {
      if (step === 'stakeout') {
        var okN = res.stakeout.filter(function (s) { return s.ok; }).length;
        return okN === res.stakeout.length ? M.perfect : (okN > 0 ? M.ok : M.fail);
      }
      if (step === 'cipher' || step === 'interview') {
        var r = res[step] ? res[step].result : 'none';
        return r === 'first' ? M.perfect : (r === 'second' ? M.ok : M.fail);
      }
      var f = res.final;
      return f.result === 'ok' ? (f.wrongs.length ? M.ok : M.perfect) : M.fail;
    });
  }

  // 報告書の「次へ」
  A.nextAfterDebrief = function () {
    var run = G.run;
    if (run.mode === 'story') { A.withRankUp(afterStoryMission); return; }
    if (run.mode === 'solo' || run.mode === 'code') { A.withRankUp(function () { run.index++; A.beginMission(); }); return; }
    if (run.mode === 'daily') {
      A.withRankUp(function () {
        if (run.index < C.DAILY_MISSIONS) { run.index++; A.beginMission(); }
        else A.setState('DAILY_RESULT');
      });
      return;
    }
    run.step++;
    if (run.step < C.RIVAL_MISSIONS) { A.beginMission(); return; }
    run.cur++; run.step = 0;
    G.m = null;
    A.setState(run.cur < run.players ? 'HANDOFF' : 'RIVAL_RESULT');
  };

  // 物語: 暗室の会話（出直し・つづきからで既読なら出さない）→ 次の任務 / 章の終わり
  function afterStoryMission() {
    var run = G.run, ch = A.save.chapters[run.chapter], k = run.index - 1;
    var def = A.storyMission();
    var go = function () {
      if (run.index < A.storyChapter().missions.length) { run.index++; run.retried = false; run.resumed = false; A.beginMission(); }
      else A.finishChapter();
    };
    if ((run.retried || run.resumed) && ch.talkSeen[k]) { go(); return; }
    ch.talkSeen[k] = true;
    A.writeSave();
    A.showTalk(def.talk, def.place, go);
  }

  A.finishChapter = function () {
    var run = G.run;
    var stamp = Progress.chapterStamp(run.ranks);
    var rec = Progress.recordChapter(A.save, run.chapter, stamp);
    noteRankUp(Progress.refreshRank(A.save));   // 名人・語り草は章のクリアも要る
    A.writeSave();
    G.chapterResult = { chapter: run.chapter, stamp: stamp, firstClear: rec.firstClear, improved: rec.improved };
    G.m = null;
    A.setState('CHAPTER_END');
  };

  // 物語で身元がばれた: その任務の最初から、怪しまれ度1で出直す（問題は別のものになる）
  A.retryStoryMission = function () {
    var run = G.run;
    run.score = run.missionStart.score;
    run.suspicion = C.STORY_RETRY_SUSPICION;
    run.ranks = run.ranks.slice(0, run.index - 1);
    run.marks = run.marks.slice(0, run.index - 1);
    run.retried = true;
    A.negaFlip();
    A.beginMission();
  };

  // ---------------------------------------------------------------
  // 物語の差しこみ画面（掟カード・会話・階級）
  // ---------------------------------------------------------------
  // 掟 i が未読ならカードを見せてから then。既読ならすぐ then
  A.showRuleOnce = function (i, then) {
    if (A.save.rulesSeen[i]) { then(); return; }
    G.next = then;
    G.ruleToShow = i;
    A.setState('RULE_CARD');
  };
  A.showTalk = function (lines, place, then) {
    G.next = then;
    G.talkPlace = place;
    G.talkLines = lines;
    A.setState('TALK');
  };
  A.withRankUp = function (then) {
    if (G.pendingRank < 0) { then(); return; }
    G.next = then;
    A.setState('RANK_UP');
  };
  // 差しこみ画面を閉じて続きへ
  A.proceed = function () {
    var fn = G.next;
    G.next = null;
    if (fn) fn(); else A.setState('TITLE');
  };

  // ---------------------------------------------------------------
  // 上部帯（HUD）
  // ---------------------------------------------------------------
  A.missionLabel = function () {
    var run = G.run;
    if (!run) return '';
    if (run.mode === 'story') return A.storyChapter().label + ' その' + run.index;
    if (run.mode === 'daily') return '今日の任務 ' + MISSION_KANJI[run.index - 1] + (run.practice ? '（練習）' : '');
    if (run.mode === 'rival') return '班員' + (run.cur + 1) + '  ' + (run.step + 1) + '/' + C.RIVAL_MISSIONS;
    return '任務 ' + run.index;
  };
  A.totalScore = function () { return G.run.mode === 'rival' ? G.run.scores[G.run.cur] : G.run.score; };

  A.updateHud = function () {
    var el = A.el;
    if (!G.m || !G.run) return;
    el.hudMission.textContent = A.missionLabel();
    el.hudScore.textContent = A.totalScore() + '点';
    var eyes = el.hudEyes.children;
    for (var i = 0; i < eyes.length; i++) eyes[i].classList.toggle('open', i < G.run.suspicion);
    el.app.classList.toggle('nobust', !A.canBust());
    el.app.classList.toggle('tense', A.canBust() && G.run.suspicion >= C.SUSPICION_MAX - 1);
    el.hudNo.textContent = 'No.' + A.fmt(G.m.no);
    // 段の丸（型に合わせて3つか4つ）
    var marks = G.m.steps.map(function (s) { return C.STEP_MARKS[s]; }).join('');
    if (el.hudSteps.getAttribute('data-marks') !== marks) {
      el.hudSteps.setAttribute('data-marks', marks);
      el.hudSteps.innerHTML = G.m.steps.map(function (s) { return '<i>' + C.STEP_MARKS[s] + '</i>'; }).join('');
    }
    var cur = STATE_STEP[G.state] ? G.stepIdx : (G.state === 'DEBRIEF' ? G.m.steps.length : (G.state === 'RULE_CARD' ? G.stepIdx : -1));
    var steps = el.hudSteps.children;
    for (var k = 0; k < steps.length; k++) {
      steps[k].classList.toggle('on', k === cur);
      steps[k].classList.toggle('past', k < cur);
    }
  };

  // 残り時間バーと、残り TIMER_TICK_SEC 秒からの秒針
  A.setTimerBar = function (left, total) {
    var p = Math.max(0, Math.min(1, left / total));
    A.el.timerFill.style.transform = 'scaleX(' + p + ')';
    A.el.timerFill.classList.toggle('low', left < 8);
    var sec = Math.ceil(left);
    if (left > 0 && sec <= C.TIMER_TICK_SEC && G.ph.lastTick !== sec) { G.ph.lastTick = sec; A.sfx('tick'); }
  };

  // ---------------------------------------------------------------
  // 共通の部品
  // ---------------------------------------------------------------
  A.choiceButtons = function (choices, cls) {
    return '<div class="choices ' + (cls || '') + (choices.length === 2 ? ' two' : '') + '">' + choices.map(function (c, i) {
      var sw = c.swatch ? '<i class="swatch" style="background:' + c.swatch + '"></i>' : '';
      return '<button class="card" data-act="answer" data-arg="' + i + '"><small>' + (i + 1) + '</small>' + sw + A.esc(c.label) + '</button>';
    }).join('') + '</div>';
  };

  // 札の上に「済」などの判子
  A.stampOn = function (target, text) {
    var s = document.createElement('span');
    s.className = 'stamp';
    s.textContent = text;
    target.appendChild(s);
  };

  // 決め手を受け取った知らせ（②の再送・⑤のあと）
  A.keyNotice = function (from, lead) {
    var kc = A.keyClue(from);
    if (!kc) return '';
    return '<div class="key-notice"><b>' + A.esc(lead) + '</b>' + A.esc(kc.text) + '</div>';
  };

  // 顔アイコン（丸に1文字）
  A.faceIcon = function (who) {
    var sp = Story.SPEAKERS[who];
    if (!sp || !sp.icon) return '';
    return '<span class="face" style="background:' + sp.color + '">' + A.esc(sp.icon) + '</span>';
  };

  // デバッグ: D キーで正解の札に印（?debug=1 のときだけ）
  A.applyDebugReveal = function () {
    var idx = -1;
    if (G.state === 'STAKEOUT_QUIZ') idx = G.m.stakeout.questions[G.ph.q].answerIndex;
    else if (G.state === 'CIPHER') idx = G.m.cipher.answerIndex;
    var cards = A.el.panel.querySelectorAll('.card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('debug-answer', G.debugReveal && i === idx);
  };

  NN.App = A;
})(window);
