/*
 * main.js — 画面の切り替え・入力・1問の進行・ヒント・保存・ゲームループ
 *
 * 画面（app.screen）: title / chapters / stages / daily / play / pause / clear
 * 1問の状態（app.game）: 盤・コマの位置・手数・履歴（1手戻す用）・選択中のコマ・動きのアニメ・ヒント
 * コマの位置は手を指した瞬間に確定し、アニメは見た目だけ（連打しても状態は壊れない）。
 * 効果音と演出の呼び出しは「演出の呼び出し口」の節にまとめてある。
 */
(function (root) {
  'use strict';
  var SB = root.SlideBath;
  var Core = SB.Core, Progress = SB.Progress, Render = SB.Render, Audio = SB.Audio;

  // ---- 調整用の数値 ----
  var CONFIG = {
    SLIDE_MS_PER_CELL: 60,     // 1マス滑るのにかかる時間
    SLIDE_MS_MIN: 110,
    SLIDE_MS_MAX: 380,
    UNDO_MS: 120,
    CLEAR_DELAY_MS: 900,       // 湯ぶねに入ってからクリア画面まで
    STAR_DROP_INTERVAL_MS: 280,// ★が1つずつ落ちる間隔
    STAR_LAND_MS: 290,         // ★が落ち始めてから床に着く（カコーン）まで。style.css の .star の drop（480ms の 60%）と合わせる
    STAR_LOST_SFX_DELAY_MS: 120, // HUD の★が湯気で消える音: 滑り終わり（コツン）からこれだけ遅らせる
    STAR_INTERVAL_REDUCED_MS: 150, // 動きを減らす設定のとき: ★はすぐ並ぶので、音だけ短い間隔で鳴らす
    STEAM_MIN_BEST: 2,         // 問題一覧の「湯気の高さ」: この最短手数で一番低く
    STEAM_MAX_BEST: 13,        //                          この最短手数で一番高く
    SWIPE_MIN_PX: 22,          // これ以上指が動いたらスワイプとみなす（指を離した時点で判定）
    DT_MAX_MS: 50,
    MAX_CELL_PX: 92,
    SOLVER_MS_PER_FRAME: 8,    // ヒントの探索に1フレームで使う時間
    LANDSCAPE_MIN_W: 640,      // これより広い横長画面は右パネルのレイアウト
    COMPACT_MAX_H: 500,        // 右パネルのレイアウトでこれより低い画面（スマホ横持ち）は詰めた表示
    PANEL_W: 300, PANEL_W_COMPACT: 250,   // style.css の --panel-w と合わせる
    BAR_H_DEFAULT: 80,         // 下の帯をまだ測れていないときの仮の高さ
    COPY_NOTE_MS: 1800,
    SAVE_KEY: 'slideBath.v1'
  };

  var CHAPTERS = Progress.buildChapters(SB.HAND_STAGES, SB.GEN_STAGES);
  var TOTAL_STAGES = Progress.flatten(CHAPTERS).length;

  var app = {
    screen: 'title',
    game: null,
    layout: null,
    save: loadSave(),
    pointer: null,       // { id, x0, y0, cell }
    clearAt: 0,
    menuChapter: 0,      // 問題一覧で見ている章（0始まり）
    landscape: false,
    sfxQueue: [],        // 少し後で鳴らす効果音 { t, name, arg }
    noboseFresh: -1,     // のぼせ問題が開いたばかりの章（0始まり）。問題一覧で1回だけ開く演出をする（保存しない）
    reduced: false,      // 動きを減らす設定（prefers-reduced-motion）
    dailyKey: '',        // デイリー画面に出している日付
    barH: 0, hudBottom: 0   // プレイ中の帯の大きさの記憶（ポーズ・クリアで盤が跳ねないように）
  };
  SB.app = app;

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game'), screenEl = $('screen'), hud = $('hud'), bottom = $('bottomBar');

  // ================================================================
  // 保存（localStorage が使えなくても落ちない）
  // ================================================================
  function loadSave() {
    try {
      var raw = root.localStorage.getItem(CONFIG.SAVE_KEY);
      return Progress.normalizeSave(raw ? JSON.parse(raw) : null, CHAPTERS, SB.STAGESET_VERSION);
    } catch (e) { return Progress.emptySave(SB.STAGESET_VERSION); }
  }
  function writeSave() {
    try { root.localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(app.save)); } catch (e) { /* 保存できなくても遊べる */ }
  }

  function todayKey() { return Progress.dateKey(new Date()); }

  // ================================================================
  // 1問の進行
  // ================================================================
  // def: 問題（本編は CHAPTERS の要素、デイリーは Progress.dailyPick の戻り値）
  // keepHint: やり直しのときだけ true（その回のヒント使用は消えない）
  function startStage(def, keepHint) {
    var board = Core.parseStage(def.rows), n = board.start.length;
    var prevHint = keepHint && app.game && app.game.def.id === def.id && app.game.hintUsed;
    var bumps = [], facing = [];
    for (var k = 0; k < n; k++) { bumps.push({ t0: -1e9, dir: 0, power: 1 }); facing.push(1); }
    app.game = {
      def: def, board: board,
      pieces: board.start.slice(), history: [], moves: 0,
      selected: 0, preview: [0, 0, 0, 0], anim: null, bumps: bumps, facing: facing,
      won: false, hintUsed: !!prevHint, hint: null, search: null, message: '', undoGlow: false,
      // 解けないと分かった盤面（ヒントの探索の枝刈りに使う）。同じ問題のやり直しなら引き継ぐ
      deadKeys: app.game && app.game.def.id === def.id ? app.game.deadKeys : new Set(),
      pathKeys: def.path ? pathStateKeys(board, def.path) : null
    };
    if (!def.daily) { app.save.last = def.id; writeSave(); }
    app.clearAt = 0;
    app.sfxQueue.length = 0;
    Render.Fx.clear();
    Render.setChapter(def.daily ? 1 : def.chapter);
    updatePreview();
    setScreen('play');
  }

  // 保存してある最短手順の各段階の状態キー（ヒントを即座に出すため）
  function pathStateKeys(board, path) {
    var keys = [], pieces = board.start.slice();
    for (var s = 0; s < path.length; s++) {
      keys.push(Core.stateKey(pieces, board.duckCount));
      var k = pieces.indexOf(path[s].from);
      if (k < 0) return null;
      pieces[k] = Core.slideEnd(board, pieces, k, path[s].dir);
    }
    return keys;
  }

  function currentKey() { var g = app.game; return Core.stateKey(g.pieces, g.board.duckCount); }

  function updatePreview() {
    var g = app.game;
    for (var d = 0; d < 4; d++) g.preview[d] = Core.slideEnd(g.board, g.pieces, g.selected, d);
  }

  function selectPiece(k) {
    var g = app.game;
    if (k === g.selected) return;
    g.selected = k;
    updatePreview();
    sfx('select');
  }

  // 盤が変わったら、古い盤面へのヒント・探索・行き詰まり表示は捨てる
  function onBoardChanged() {
    var g = app.game;
    g.hint = null; g.search = null; g.message = ''; g.undoGlow = false;
    updatePreview();
    updateHud();
  }

  function countDucksIn(g) {
    var n = 0;
    for (var k = 0; k < g.board.duckCount; k++) if (g.board.isBath[g.pieces[k]]) n++;
    return n;
  }

  function tryMove(k, dir) {
    var g = app.game;
    if (!g || g.won || app.screen !== 'play') return;
    var t = now();
    finishAnim(t);
    g.selected = k;
    var from = g.pieces[k], to = Core.slideEnd(g.board, g.pieces, k, dir);
    if (to === from) { fxBlocked(k, dir, t); updatePreview(); return; }
    var inBefore = countDucksIn(g);
    g.history.push(g.pieces.slice());
    g.pieces[k] = to;
    g.moves++;
    if (Core.DX[dir]) g.facing[k] = Core.DX[dir];
    var cells = cellDistance(g.board.w, from, to);
    var dur = clamp(cells * CONFIG.SLIDE_MS_PER_CELL, CONFIG.SLIDE_MS_MIN, CONFIG.SLIDE_MS_MAX);
    var isDuck = k < g.board.duckCount;
    g.anim = {
      k: k, from: from, to: to, dir: dir, start: t, dur: dur, cells: cells, knock: true,
      bathIn: isDuck && countDucksIn(g) > inBefore
    };
    var firstMove = !app.save.tutorialDone;
    if (firstMove) app.save.tutorialDone = true;
    if (Core.isCleared(g.board, g.pieces)) commitClear(g);
    else if (firstMove) writeSave();
    fxSlide(g, k, from, to, dir, cells, dur, t);
    onBoardChanged();
  }

  function cellDistance(w, a, b) {
    return Math.abs(a % w - b % w) + Math.abs(((a / w) | 0) - ((b / w) | 0));
  }

  // アニメが終わった（または次の入力で打ち切られた）ときの「コツン」
  function finishAnim(t) {
    var g = app.game, a = g && g.anim;
    if (!a) return;
    g.anim = null;
    if (a.knock) fxLand(g, a, t);
  }

  function undo() {
    var g = app.game;
    if (!g || g.won || !g.history.length || app.screen !== 'play') return;
    var t = now();
    finishAnim(t);
    var prev = g.history.pop();
    for (var k = 0; k < prev.length; k++) {
      if (prev[k] !== g.pieces[k]) {
        g.anim = { k: k, from: g.pieces[k], to: prev[k], dir: 0, start: t, dur: CONFIG.UNDO_MS, cells: 1, knock: false, bathIn: false };
        g.selected = k;
      }
    }
    g.pieces = prev;
    g.moves--;
    app.sfxQueue.length = 0;
    sfx('undo');
    onBoardChanged();
  }

  // やり直し（その回のヒント使用は残る）
  function restart() {
    if (!app.game || app.game.won) return;
    startStage(app.game.def, true);
  }

  function cycleSelection(step) {
    var g = app.game, n = g.pieces.length;
    selectPiece((g.selected + step + n) % n);
  }

  // ================================================================
  // ヒント（2段階）と行き詰まり
  // 1段目: 次に動かすコマが光る → 2段目: 向きの矢印も出る。今の盤面からの最短手順で出す。
  // 保存済みの最短手順の途中なら即座に、外れていれば画面内で BFS を数フレームに分けて回す。
  // ================================================================
  function requestHint() {
    var g = app.game;
    if (!g || g.won || app.screen !== 'play') return;
    finishAnim(now());
    var key = currentKey();
    if (g.hint && g.hint.key === key) {
      if (g.hint.level < 2) { g.hint.level = 2; sfx('hint'); }
      return;
    }
    if (g.search) return;                       // 探しているところ
    var i = g.pathKeys ? g.pathKeys.indexOf(key) : -1;
    if (i >= 0) { showHint(g.def.path[i], key); return; }
    g.search = { mode: 'hint', key: key, solver: Core.createSolver(g.board, g.pieces, g.deadKeys), idx: -1 };
    updateHud();
  }

  function showHint(step, key) {
    var g = app.game, k = g.pieces.indexOf(step.from);
    if (k < 0) return;
    g.hint = { k: k, dir: step.dir, level: 1, key: key };
    g.hintUsed = true;
    g.selected = k;
    updatePreview();
    sfx('hint');
    updateHud();
  }

  // 毎フレーム、時間を区切って探索を進める
  function stepSearch() {
    var g = app.game, s = g && g.search;
    if (!s || !s.solver.step(CONFIG.SOLVER_MS_PER_FRAME)) return;
    var res = s.solver.result();
    if (!res) s.solver.addVisitedTo(g.deadKeys);
    if (s.mode === 'hint') {
      g.search = null;
      if (res && res.path.length) { showHint(res.path[0], s.key); return; }
      // 今の盤面からは解けない: 解ける盤面まで何手戻せばよいかを、新しい方から順に調べる
      g.message = '行き止まり。何手か戻そう';
      g.undoGlow = true;
      startBackSearch(g, g.history.length - 1);
    } else if (res) {
      g.search = null;
      g.message = (g.history.length - s.idx) + '手戻そう';
    } else {
      startBackSearch(g, s.idx - 1);
    }
    updateHud();
  }

  function startBackSearch(g, idx) {
    g.search = idx >= 0 ? { mode: 'back', key: '', idx: idx, solver: Core.createSolver(g.board, g.history[idx], g.deadKeys) } : null;
  }

  // ================================================================
  // クリア
  // ================================================================
  // 勝った瞬間に記録を確定して保存する（クリア画面が出る前にポーズ・タブ切替・終了されても★を失わない）
  function commitClear(g) {
    var def = g.def, stars = Core.starsFor(g.moves, def.best, g.hintUsed), info;
    g.won = true;
    if (def.daily) {
      Progress.recordDaily(app.save, def.dateKey, g.moves, stars);
      info = { isNewBest: false, prevBest: null };
    } else {
      // のぼせ問題がこのクリアで開いたかどうか（演出のためだけに前後を比べる。ルールはそのまま）
      var ci = def.chapter - 1, nb = Progress.NOBOSE_FROM - 1;
      var noboseWasOpen = Progress.isStageUnlocked(app.save, CHAPTERS, ci, nb);
      info = Progress.recordClear(app.save, def.id, g.moves, stars, g.hintUsed, def.sig);
      info.noboseOpened = !noboseWasOpen && Progress.isStageUnlocked(app.save, CHAPTERS, ci, nb);
      if (info.noboseOpened) app.noboseFresh = ci;
    }
    writeSave();
    g.result = { stars: stars, info: info };
    bottom.classList.add('hidden');      // 勝ったあとは押せるボタンを出さない（盤の大きさは記憶したまま）
  }

  // クリア画面を出す（記録は commitClear で済んでいる）
  function onCleared() {
    var g = app.game, res = g.result;
    app.screen = 'clear';
    app.sfxQueue.length = 0;
    bottom.classList.add('hidden');
    showClear(g, res.stars, res.info);
    fxClear(res.stars, res.info);
  }

  function nextStage() {
    var g = app.game;
    if (!g || g.def.daily) { setScreen('title'); return; }
    var next = Progress.nextPlayable(app.save, CHAPTERS, g.def.id);
    if (next) startStage(next, false); else setScreen('chapters');
  }

  function retryFromClear() { if (app.game) startStage(app.game.def, false); }

  // ================================================================
  // 演出の呼び出し口（効果音と Render.Fx はここからだけ呼ぶ。artist はここを直せばよい）
  // ================================================================
  function sfx(name, arg) { Audio.play(name, arg); }
  function queueSfx(name, delayMs, arg) { app.sfxQueue.push({ t: now() + delayMs, name: name, arg: arg }); }

  // クリア画面: ★が1つずつ「カコーン」（CSS の落下と同じ時刻）→ ★3 なら「ごくらく」→ のぼせ問題が開いたら知らせる
  function fxClear(stars, info) {
    for (var i = 0; i < stars; i++) queueSfx('star', starLandMs(i), i);
    var after = starLandMs(3);
    if (stars === 3) queueSfx('gokuraku', after);
    if (info.noboseOpened) queueSfx('unlock', after + 500);
  }
  function starDelayMs(i) { return (i + 1) * CONFIG.STAR_DROP_INTERVAL_MS; }
  // ★の「カコーン」の時刻。動きを減らす設定では★の落下アニメがないので、短い間隔ですぐ鳴らす
  function starLandMs(i) {
    return app.reduced ? i * CONFIG.STAR_INTERVAL_REDUCED_MS : starDelayMs(i) + CONFIG.STAR_LAND_MS;
  }

  function fxBlocked(k, dir, t) {
    var b = app.game.bumps[k];
    b.t0 = t; b.dir = dir; b.power = 0.5;
    sfx('blocked');
  }

  function fxSlide(g, k, from, to, dir, cells, dur, t) {
    var w = g.board.w;
    sfx('slide', dur / 1000);
    Render.Fx.trail(from, to, w, t, dur);
    if (k >= g.board.duckCount) return;
    // アヒルが湯ぶねを通り過ぎる: 通過する瞬間に波紋と水音
    var step = Core.DX[dir] + Core.DY[dir] * w, n = 0;
    for (var i = from + step; i !== to; i += step) {
      n++;
      if (!g.board.isBath[i]) continue;
      var delay = dur * n / cells;
      Render.Fx.ripple(i % w, (i / w) | 0, t + delay);
      queueSfx('passBath', delay);
    }
  }

  function fxLand(g, a, t) {
    var w = g.board.w, x = a.to % w, y = (a.to / w) | 0, isDuck = a.k < g.board.duckCount;
    var b = g.bumps[a.k];
    b.t0 = t; b.dir = a.dir; b.power = a.cells >= 6 ? 1.4 : a.cells >= 4 ? 1.2 : 1;
    if (a.bathIn) {
      Render.Fx.splash(x, y, t, g.won);
      sfx(g.won ? 'bathIn' : 'bathInHalf');
      if (g.won) app.clearAt = t + CONFIG.CLEAR_DELAY_MS;
    } else if (g.board.mats[a.to]) {
      Render.Fx.mat(x, y, t, w);
      sfx('knockMat');
    } else {
      Render.Fx.knock(x, y, a.dir, t, a.cells, isDuck);
      sfx(isDuck ? 'knockDuck' : 'knockTub', b.power);
    }
  }

  // ================================================================
  // 画面（HTML）
  // ================================================================
  function setScreen(name) {
    app.screen = name;
    app.sfxQueue.length = 0;
    var inGame = name === 'play' || name === 'pause' || name === 'clear';
    hud.classList.toggle('hidden', !inGame);
    bottom.classList.toggle('hidden', name !== 'play');
    if (!inGame) Render.setChapter(name === 'stages' ? app.menuChapter + 1 : 1);
    if (name === 'title') showTitle();
    else if (name === 'chapters') showChapters();
    else if (name === 'stages') showStages();
    else if (name === 'daily') showDaily();
    else if (name === 'play') { screenEl.innerHTML = ''; updateHud(); }
    else if (name === 'pause') showPause();
    Render.setTitleCanvas(name === 'title' ? $('titleScene') : null);
    relayout(name === 'play');
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function starsHtml(n, cls) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="' + (cls || 'st') + (i < n ? ' on' : '') + '">★</span>';
    return s;
  }
  function btn(action, label, cls, extra) {
    return '<button type="button" class="btn ' + (cls || '') + '" data-action="' + action + '"' + (extra || '') + '>' + label + '</button>';
  }

  function showTitle() {
    var stars = Progress.totalStars(app.save, CHAPTERS), anyClear = Object.keys(app.save.stages).length > 0;
    var dailyOpen = Progress.isDailyUnlocked(app.save, CHAPTERS);
    var dailyDone = !!app.save.daily.days[todayKey()];
    screenEl.innerHTML =
      '<div class="card title-card">' +
      '<div class="noren" aria-hidden="true"><span>ゆ</span></div>' +
      '<h1>すべって湯ぶね</h1>' +
      '<canvas id="titleScene" class="title-scene" aria-hidden="true"></canvas>' +
      '<p class="total-stars">★ ' + stars + ' / ' + TOTAL_STAGES * 3 + '</p>' +
      btn('continue', anyClear ? 'つづきから' : 'はじめる', 'big primary') +
      btn('chapters', '章をえらぶ') +
      btn('daily', '今日の一番風呂' + (dailyOpen && !dailyDone ? ' <span class="steam-mark">♨</span>' : ''), dailyOpen ? '' : 'locked',
        dailyOpen ? '' : ' disabled') +
      (dailyOpen ? '' : '<p class="note">2章が開くと入れます</p>') +
      '<p class="howto">コマをスワイプ（またはタップで選んで点線の先をタップ）<br>' +
      'キー: 矢印/WASD 滑らす・Space/Tab 切替・Z 戻す・R やり直し・H ヒント・Esc ポーズ・M 音</p>' +
      '</div>';
  }

  function showChapters() {
    var html = '<div class="card wide"><h2>章をえらぶ</h2><div class="chapter-list">';
    CHAPTERS.forEach(function (c, ci) {
      var open = Progress.isChapterUnlocked(app.save, CHAPTERS, ci), st = Progress.chapterStats(app.save, c);
      html += '<button type="button" class="chapter-card ch' + c.no + (open ? '' : ' locked') + '" data-action="openChapter" data-n="' + ci + '"' + (open ? '' : ' disabled') + '>' +
        '<span class="ch-no">' + c.no + '章</span><span class="ch-name">' + esc(c.name) + '</span>' +
        (open ? '<span class="ch-stat">クリア ' + st.clears + '/' + st.total + '　★ ' + st.stars + '/' + st.total * 3 + '</span>'
          : '<span class="ch-stat">前の章を ' + Progress.CHAPTER_UNLOCK_CLEARS + '問クリアで開く</span>') +
        '</button>';
    });
    html += '</div>' + btn('title', 'もどる') + '</div>';
    screenEl.innerHTML = html;
  }

  function showStages() {
    var ci = app.menuChapter, c = CHAPTERS[ci], st = Progress.chapterStats(app.save, c);
    var html = '<div class="card wide"><h2>' + c.no + '章 ' + esc(c.name) + '</h2>' +
      '<p class="note">クリア ' + st.clears + '/' + st.total + '　★ ' + st.stars + '/' + st.total * 3 + '</p><div class="grid">';
    var fresh = app.noboseFresh === ci;
    c.stages.forEach(function (s, si) {
      var open = Progress.isStageUnlocked(app.save, CHAPTERS, ci, si), rec = Progress.record(app.save, s.id);
      var nobose = Progress.isNobose(s);
      var cls = 'cell-btn' + (open ? '' : ' locked') + (nobose ? ' nobose' : '') + (rec ? ' cleared' : '') + (fresh && nobose && open ? ' fresh' : '');
      var sub = rec ? '<span class="cs">' + starsHtml(rec.stars) + '</span><span class="cb">' + rec.best + '手</span>'
        : open ? '<span class="cb">最短' + s.best + '</span>'
        : nobose ? '<span class="cb">★' + Progress.NOBOSE_STARS + 'で開く</span>' : '<span class="lock-icon"></span>';
      // 最短手数を「湯気の高さ」で見せる（開いている問題だけ）
      var steam = open ? '<span class="steam-meter" style="height:' + steamPercent(s.best) + '%"></span>' : '';
      html += '<button type="button" class="' + cls + '" data-action="play" data-id="' + s.id + '"' + (open ? '' : ' disabled') + '>' +
        steam + '<span class="num">' + s.no + '</span>' + sub + '</button>';
    });
    if (fresh) app.noboseFresh = -1;
    html += '</div>' + btn('chapters', 'もどる') + '</div>';
    screenEl.innerHTML = html;
  }

  function steamPercent(best) {
    var u = (best - CONFIG.STEAM_MIN_BEST) / (CONFIG.STEAM_MAX_BEST - CONFIG.STEAM_MIN_BEST);
    return Math.round(18 + clamp(u, 0, 1) * 72);
  }

  function showDaily() {
    var key = todayKey(), rec = app.save.daily.days[key], streak = Progress.currentStreak(app.save, key);
    var p = key.split('-'), changed = app.dailyKey && app.dailyKey !== key;
    app.dailyKey = key;
    screenEl.innerHTML = '<div class="card"><h2>今日の一番風呂</h2>' +
      '<p class="daily-date">' + (+p[1]) + '月' + (+p[2]) + '日</p>' +
      (changed ? '<p class="note">日付が変わりました。きょうの問題です</p>' : '') +
      '<p>連続入浴 <b>' + streak + '</b> 日</p>' +
      (rec ? '<p class="score">きょうの記録 ' + starsHtml(rec.stars) + ' ' + rec.moves + '手</p>' : '<p class="note">毎日1問。曜日で難しさが変わります（月曜がやさしく、日曜がむずかしい）</p>') +
      btn('playDaily', rec ? 'もう一度入る' : '入る', 'big primary') +
      (rec ? btn('copy', '結果をコピー') + '<p id="copyNote" class="note"></p>' : '') +
      btn('title', 'もどる') + '</div>';
  }

  function showPause() {
    var daily = app.game && app.game.def.daily;
    screenEl.innerHTML = '<div class="card"><h2>ひと休み</h2>' +
      btn('resume', 'つづける', 'big primary') + btn('restart', 'やり直す') +
      (daily ? '' : btn('list', '問題一覧')) + btn('title', 'タイトル') + '</div>';
  }

  function showClear(g, stars, info) {
    var def = g.def, over = g.moves - def.best;
    var afterStars = starDelayMs(3) + CONFIG.STAR_LAND_MS;
    // ★3 は「ごくらく！」が★のあとに湯気から浮かぶ。それ以外は「ちゃぽん！」がすぐ弾む
    var title = stars === 3
      ? '<h2 class="clear-title steam-title" style="animation-delay:' + afterStars + 'ms">ごくらく！</h2>'
      : '<h2 class="clear-title">ちゃぽん！</h2>';
    var starRow = '';
    for (var i = 0; i < 3; i++) {
      starRow += '<span class="star' + (i < stars ? ' on' : '') + '" style="animation-delay:' + starDelayMs(i) + 'ms">★</span>';
    }
    var html = '<div class="card clear-card">' + title +
      '<div class="star-row">' + starRow + '</div>' +
      '<p class="score">最短 <b>' + def.best + '</b>手 ／ あなた <b>' + g.moves + '</b>手</p>' +
      (info.isNewBest && info.prevBest !== null ? '<p class="badge" style="animation-delay:' + afterStars + 'ms">新記録</p>' : '') +
      (info.noboseOpened ? '<p class="unlock-note" style="animation-delay:' + (afterStars + 500) + 'ms">のぼせ問題が開いた！（' +
        def.chapter + '-' + Progress.NOBOSE_FROM + '・' + def.chapter + '-' + (Progress.NOBOSE_FROM + 1) + '）</p>' : '') +
      (g.hintUsed ? '<p class="note">ヒントなしで★★★に挑戦しよう</p>' : '');
    var retryLabel = over > 0 ? 'もう一度（あと' + over + '手！）' : 'もう一度';
    if (def.daily) {
      var streak = Progress.currentStreak(app.save, def.dateKey);
      html += '<p>連続入浴 <b>' + streak + '</b> 日</p>' +
        btn('copy', '結果をコピー', 'big primary') + '<p id="copyNote" class="note"></p>' +
        btn('retry', retryLabel) + btn('title', 'タイトルへ');
    } else {
      var hasNext = !!Progress.nextPlayable(app.save, CHAPTERS, def.id);
      var nextLabel = hasNext ? '次へ' : '章えらびへ';
      html += stars < 3
        ? '<div class="btn-row">' + btn('retry', retryLabel, 'big primary grow') + btn('next', nextLabel, 'side') + '</div>'
        : btn('next', nextLabel, 'big primary') + btn('retry', 'もう一度');
      html += btn('list', '問題一覧');
    }
    screenEl.innerHTML = html + '</div>';
  }

  function updateHud() {
    var g = app.game;
    if (!g) return;
    var def = g.def;
    if (def.daily) {
      var p = def.dateKey.split('-');
      $('hudNo').textContent = '一番風呂 ' + (+p[1]) + '/' + (+p[2]);
      $('hudName').textContent = '';
    } else {
      $('hudNo').textContent = def.id;
      $('hudName').textContent = def.name;
    }
    // 手数は変わったときだけ書き直し、数字を弾ませる（毎回書き直すとアニメが途中で切れるため）
    if (g.hudMovesShown !== g.moves) {
      var over = g.moves > def.best, bump = g.hudMovesShown !== undefined;
      $('hudMoves').innerHTML = '手数 <b class="' + (over ? 'over' : '') + (bump ? ' bump' : '') + '">' + g.moves + '</b> ／ 最短 ' + def.best;
      g.hudMovesShown = g.moves;
    }
    updateHudStars(g);
    var msg = g.message || (g.search && g.search.mode === 'hint' ? '湯気の向こうを探しています…' : '') ||
      (g.moves === 0 ? def.hint : '');
    $('hudMsg').textContent = msg;
    $('undoBtn').disabled = !g.history.length;
    $('undoBtn').classList.toggle('glow', g.undoGlow);
  }

  // 「今の手数で取れる★」: 取れなくなった★は湯気になって消え（poof）、1手戻して取り戻せばぽんと戻る（pop）
  function updateHudStars(g) {
    var n = Core.starsFor(g.moves, g.def.best, g.hintUsed), prev = g.hudStarsShown;
    if (n === prev) return;
    var s = '';
    for (var i = 0; i < 3; i++) {
      var on = i < n, cls = 'hs' + (on ? ' on' : '');
      if (prev !== undefined) {
        if (!on && i < prev) cls += ' poof';
        else if (on && i >= prev) cls += ' pop';
      }
      s += '<span class="' + cls + '">★</span>';
    }
    $('hudStars').innerHTML = s;
    // 滑り終わって「コツン」と止まってから、★が湯気になって消える音
    var slideMs = g.anim && g.anim.knock ? g.anim.dur : 0;
    if (prev !== undefined && n < prev) queueSfx('starLost', slideMs + CONFIG.STAR_LOST_SFX_DELAY_MS);
    g.hudStarsShown = n;
  }

  function setMuted(m) {
    app.save.muted = m; writeSave();
    Audio.setMuted(m);
    var b = $('muteBtn');
    b.textContent = m ? '音 OFF' : '音 ON';
    b.setAttribute('aria-pressed', m ? 'true' : 'false');
  }

  // 結果のコピー（クリップボード API がなければ textarea で）
  function copyDailyResult() {
    var key = app.game && app.game.def.daily ? app.game.def.dateKey : todayKey();
    var rec = app.save.daily.days[key];
    if (!rec) return;
    var text = Progress.shareText(key, rec, Progress.currentStreak(app.save, key));
    var done = function (ok) {
      var el = $('copyNote');
      if (el) { el.textContent = ok ? 'コピーしました: ' + text : 'コピーできませんでした: ' + text; }
    };
    try {
      if (root.navigator.clipboard && root.isSecureContext) {
        root.navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(copyFallback(text)); });
        return;
      }
    } catch (e) { /* 下の方法で */ }
    done(copyFallback(text));
  }
  function copyFallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // ボタン（data-action）
  var ACTIONS = {
    continue: function () { startStage(Progress.continueTarget(app.save, CHAPTERS), false); },
    chapters: function () { setScreen('chapters'); },
    openChapter: function (el) { app.menuChapter = +el.getAttribute('data-n'); setScreen('stages'); },
    title: function () { setScreen('title'); },
    play: function (el) { startStage(Progress.findStage(CHAPTERS, el.getAttribute('data-id')), false); },
    daily: function () { if (Progress.isDailyUnlocked(app.save, CHAPTERS)) setScreen('daily'); },
    playDaily: function () {
      // 画面を開いたまま日付をまたいだら、新しい日付で描き直してから入ってもらう
      if (app.screen === 'daily' && app.dailyKey !== todayKey()) { showDaily(); return; }
      startStage(Progress.dailyPick(SB.DAILY_POOL, todayKey()), false);
    },
    copy: copyDailyResult,
    resume: function () { if (app.screen === 'pause') setScreen('play'); },
    pause: function () { if (canPause()) setScreen('pause'); },
    restart: restart,
    retry: retryFromClear,
    undo: undo,
    hint: requestHint,
    next: nextStage,
    list: function () {
      if (!app.game || app.game.def.daily) { setScreen('title'); return; }
      app.menuChapter = app.game.def.chapter - 1;
      setScreen('stages');
    },
    mute: function () { setMuted(!app.save.muted); }
  };
  var SILENT_ACTIONS = { undo: true, hint: true };   // 自分の効果音を持つもの

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    Audio.unlock();
    var name = el.getAttribute('data-action'), act = ACTIONS[name];
    if (!act) return;
    if (!SILENT_ACTIONS[name]) sfx('button');
    act(el);
  });

  // ================================================================
  // 入力: ポインタ（スワイプ／タップで選ぶ／点線の先をタップ／右クリックで戻す）
  // ================================================================
  function pieceAtCell(cell) { return cell < 0 ? -1 : app.game.pieces.indexOf(cell); }

  // 選択中のコマから見て、そのマスが滑る道すじ上にあれば向きを返す
  function dirTowardCell(cell) {
    var g = app.game, w = g.board.w, pos = g.pieces[g.selected];
    var px = pos % w, py = (pos / w) | 0, cx = cell % w, cy = (cell / w) | 0;
    for (var d = 0; d < 4; d++) {
      var end = g.preview[d];
      if (end === pos) continue;
      var ex = end % w, ey = (end / w) | 0;
      var onLine = (Core.DX[d] && cy === py && between(cx, px, ex)) || (Core.DY[d] && cx === px && between(cy, py, ey));
      if (onLine && cell !== pos) return d;
    }
    return -1;
  }
  function between(v, a, b) { return v >= Math.min(a, b) && v <= Math.max(a, b); }

  function canPlayInput() { return app.screen === 'play' && app.game && !app.game.won; }
  // 勝ったあと（クリア画面待ち）はポーズに入らない
  function canPause() { return canPlayInput(); }

  canvas.addEventListener('pointerdown', function (e) {
    Audio.unlock();
    if (!canPlayInput()) return;
    e.preventDefault();
    if (e.button === 2) { undo(); return; }
    var cell = Render.cellAt(app.layout, e.clientX, e.clientY), k = pieceAtCell(cell);
    if (k >= 0) selectPiece(k);
    app.pointer = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cell: cell };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* なくても動く */ }
  });

  canvas.addEventListener('pointerup', function (e) {
    var p = app.pointer;
    if (!p || p.id !== e.pointerId) return;
    app.pointer = null;
    if (!canPlayInput()) return;
    var dx = e.clientX - p.x0, dy = e.clientY - p.y0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= CONFIG.SWIPE_MIN_PX) {
      // スワイプ: コマから始めたらそのコマ、ほかの場所からなら選択中のコマ
      tryMove(app.game.selected, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
      return;
    }
    // タップ: コマの上なら選んだだけ。点線の上なら、その向きへ滑らせる
    if (p.cell < 0 || pieceAtCell(p.cell) >= 0) return;
    var d = dirTowardCell(p.cell);
    if (d >= 0) tryMove(app.game.selected, d);
  });
  canvas.addEventListener('pointercancel', function () { app.pointer = null; });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  // ================================================================
  // 入力: キーボード
  // ================================================================
  var KEY_DIRS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

  function onPlayKey(e, code) {
    var g = app.game;
    // 押しっぱなしのキーリピートでは滑らせない・ヒントを進めない・やり直さない
    if (e.repeat && (KEY_DIRS[code] !== undefined || code === 'KeyH' || code === 'KeyR')) {
      if (KEY_DIRS[code] !== undefined) e.preventDefault();
      return;
    }
    if (KEY_DIRS[code] !== undefined) { e.preventDefault(); tryMove(g.selected, KEY_DIRS[code]); }
    else if (code === 'Space' || code === 'Tab') { e.preventDefault(); cycleSelection(e.shiftKey ? -1 : 1); }
    else if (code === 'KeyZ' || code === 'Backspace') { e.preventDefault(); undo(); }
    else if (code === 'KeyR') restart();
    else if (code === 'KeyH') requestHint();
    else if (code === 'Escape' || code === 'KeyP') { if (canPause()) setScreen('pause'); }
    else if (/^Digit[1-4]$/.test(code)) { var k = +code.slice(5) - 1; if (k < g.pieces.length) selectPiece(k); }
  }

  function onClearKey(e, code) {
    var g = app.game, stars = Core.starsFor(g.moves, g.def.best, g.hintUsed);
    if (code === 'Enter') { e.preventDefault(); if (stars < 3 || g.def.daily) retryFromClear(); else nextStage(); }
    else if (code === 'KeyN') { if (!g.def.daily) nextStage(); }
    else if (code === 'KeyR') retryFromClear();
    else if (code === 'Escape') ACTIONS.list();
  }

  document.addEventListener('keydown', function (e) {
    Audio.unlock();
    var code = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (code === 'KeyM') { setMuted(!app.save.muted); return; }
    // ボタンにフォーカスがあるときの Enter は、ブラウザの既定動作（そのボタンを押す）に任せる
    var ae = document.activeElement;
    if (code === 'Enter' && ae && ae.tagName === 'BUTTON') return;
    var s = app.screen;
    if (s === 'play') onPlayKey(e, code);
    else if (s === 'pause') { if (code === 'Escape' || code === 'KeyP' || code === 'Enter') { e.preventDefault(); setScreen('play'); } }
    else if (s === 'clear') onClearKey(e, code);
    else if (s === 'title') { if (code === 'Enter') { e.preventDefault(); ACTIONS.continue(); } }
    else if (s === 'chapters' || s === 'daily') { if (code === 'Escape') setScreen('title'); }
    else if (s === 'stages') { if (code === 'Escape') setScreen('chapters'); }
  });

  // タブが見えなくなったら一時停止
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && canPause()) setScreen('pause');
  });

  // ================================================================
  // レイアウト（スマホ縦: 上に情報・下にボタン ／ PC横: 右にパネル）
  // ================================================================
  /*
   * fresh = true（プレイ画面に入ったとき）は帯の実際の大きさを測って記憶する。
   * それ以外（ポーズ・クリア・画面サイズの変化）は記憶した大きさで計算するので、帯が隠れても盤の大きさが跳ねない。
   */
  function relayout(fresh) {
    var w = root.innerWidth, h = root.innerHeight;
    var land = w > h && w >= CONFIG.LANDSCAPE_MIN_W, compact = land && h < CONFIG.COMPACT_MAX_H;
    if (land !== app.landscape) { app.landscape = land; document.body.classList.toggle('landscape', land); }
    document.body.classList.toggle('compact', compact);
    Render.resize();
    if (!app.game) return;
    if (fresh !== true && fresh !== false) fresh = app.screen === 'play' && !app.game.won;
    if (!land) measureBars(fresh || !app.barH);
    var rect = land
      ? { x: 0, y: 0, w: w - (compact ? CONFIG.PANEL_W_COMPACT : CONFIG.PANEL_W), h: h }
      : { x: 0, y: app.hudBottom, w: w, h: h - (app.barH || CONFIG.BAR_H_DEFAULT) - app.hudBottom };
    app.layout = Render.computeLayout(app.game.board, rect, CONFIG.MAX_CELL_PX);
  }

  // 縦画面: 上の帯（ポーズ・クリアでも出ている）は毎回、下の帯（隠れることがある）は出ているときだけ測る
  function measureBars(measureBar) {
    if (!hud.classList.contains('hidden')) app.hudBottom = hud.getBoundingClientRect().bottom;
    if (measureBar && !bottom.classList.contains('hidden')) app.barH = root.innerHeight - bottom.getBoundingClientRect().top;
  }
  function onResize() { relayout(app.screen === 'play' && app.game && !app.game.won); }
  root.addEventListener('resize', onResize);

  // ================================================================
  // ループ
  // ================================================================
  function now() { return root.performance.now(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var view = { game: null, layout: null, screen: '', showBoard: false, showPreview: false, hint: null, searching: false, tutorial: false };
  var lastT = now();
  function loop(t) {
    var dt = Math.min(t - lastT, CONFIG.DT_MAX_MS); lastT = t;
    update(t, dt);
    var g = app.game, playing = app.screen === 'play' && !!g && !g.won;
    view.game = g; view.layout = app.layout; view.screen = app.screen;
    view.showBoard = !!g && (app.screen === 'play' || app.screen === 'pause' || app.screen === 'clear');
    view.showPreview = playing && !g.anim;
    view.hint = playing && !g.anim ? g.hint : null;
    view.searching = playing && !!g.search;          // ヒントも「何手戻すか」の探索も、くるくるを出す
    view.tutorial = playing && !app.save.tutorialDone && g.def.id === '1-1' && g.moves === 0;
    Render.frame(t, view);
    root.requestAnimationFrame(loop);
  }

  function update(t) {
    for (var i = app.sfxQueue.length - 1; i >= 0; i--) {
      if (t >= app.sfxQueue[i].t) { sfx(app.sfxQueue[i].name, app.sfxQueue[i].arg); app.sfxQueue.splice(i, 1); }
    }
    var g = app.game;
    if (!g) return;
    if (g.anim && t >= g.anim.start + g.anim.dur) finishAnim(t);
    if (app.screen === 'play') stepSearch();
    if (g.won && app.screen === 'play' && app.clearAt && !g.anim && t >= app.clearAt) { app.clearAt = 0; onCleared(); }
  }

  // テスト（tests/smoke-ui.js）から操作するための入口
  SB.Main = {
    actions: ACTIONS, tryMove: tryMove, undo: undo, restart: restart, requestHint: requestHint,
    startStage: startStage, chapters: CHAPTERS, config: CONFIG, relayout: relayout, applyReducedMotion: applyReducedMotion
  };

  // ---- 動きを減らす設定（OS の設定に合わせて切り替える） ----
  function applyReducedMotion(on) { app.reduced = !!on; Render.setReducedMotion(app.reduced); }
  (function watchReducedMotion() {
    var mq = null;
    try { mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) { mq = null; }
    if (!mq) return;
    applyReducedMotion(mq.matches);
    var onChange = function (e) { applyReducedMotion(e.matches); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  })();

  // ---- 起動 ----
  Render.init(canvas);
  setMuted(app.save.muted);
  setScreen('title');
  root.requestAnimationFrame(loop);
})(window);
