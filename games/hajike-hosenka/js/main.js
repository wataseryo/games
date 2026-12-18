// はじけ鳳仙花 — 本体（状態管理・ループ・画面サイズ・記録・出来事→音と演出）
// 状態: title / howto / playing / paused / result / replay / almanac / themes
(function (root) {
  'use strict';
  const L = root.HHLogic;
  const G = root.HHGame;
  const Rec = root.HHRecords;
  const HowTo = root.HHHowTo;
  const R = root.HHRender;
  const Audio = root.HHAudio;
  const Fx = root.HHFx;

  // ===== 調整用の数値 =====
  const MAX_DT = 1 / 20;              // 大きすぎる経過時間は切る（タブ復帰など）
  const RESTART_AFTER_PANEL = 0.6;    // 結果が出てから「もう1回」などを受け付けるまで（プレイ中の連打で押さないように）
  const RESULT_PANEL_DELAY_OVER = 0.78; // ゲームオーバー: 実がしおれて（R.WILT_SEC）まとめてはじけてから結果を出す
  const RESULT_PANEL_DELAY_FINISH = 0.2;
  const NEW_RECORD_SOUND_AT = 0.9;    // 結果が出てから新記録の音までの秒数
  const BEST_HINT_RATIO = 0.8;        // 「ベストまであと」を出し始める割合（とことん）
  const REPLAY_END_WAIT = 1.4;        // リプレイが終わってから結果に戻るまで
  const HOWTO_OK_WAIT = 1.8;          // 遊び方: できた後、次へ進むまで
  const HOWTO_RETRY_WAIT = 1.1;       // 遊び方: 失敗の後、やり直すまで
  const TOAST_SEC = 2.4;
  const HEARTBEAT_SEC = 1.0;          // 危険時の心音の間隔
  const TITLE_POP_EVERY = 2.6;        // タイトルの実がときどきはじける間隔
  const TITLE_POP_HIDE = 0.9;
  const DATE_CHECK_EVERY = 1;         // タイトル表示中、日付が変わったかを確かめる間隔（秒）
  const PLACE_TWEEN_SEC = 0.1;        // じっくり系: 置いた房が着地点へ落ちる見た目の時間
  const REPLAY_MIN_CHAIN = 2;         // この連鎖以上の時だけ「最大連鎖をもう一度見る」を出す
  const LEVEL_UP_TEXT = { colors: '4色に！', speed: 'はやく！', special: '殻の実が出るように！' };
  // --- 手触り（見た目と音だけ）---
  const MOVE_SLIDE_PX = 14;           // 左右移動: 前の位置からすべってくる量
  const BLOCKED_NUDGE_PX = 4;         // 壁にぶつかった時に押し返す量
  const WOBBLE_RADIUS = 1;            // はじけた実から何マス先まで揺らすか
  const SCORE_FLY_ARRIVE = 0.7;       // 点数がスコア欄に届く秒数（fx の FLY_TIME と合わせる）
  const RESULT_TICK_EVERY = 0.055;    // 結果の数え上げの音の間隔
  const AMBIENT_FACTOR = { title: 1, result: 1, almanac: 1, themes: 1, playing: 0.7, howto: 0.5, replay: 0.5, paused: 0.5 };
  const CHAIN_FIREWORK_FROM = 5;
  const CHAIN_BIG_FLASH_FROM = 7;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const storage = safeStorage();

  const s = {
    state: 'title',
    records: Rec.load(storage),
    game: null,           // いま遊んでいるプレイ
    viewGame: null,       // 画面に描くゲーム（プレイ・リプレイ・遊び方）
    replayGame: null,
    currentMode: 'endless',
    gameDay: 0,           // 遊び始めた日（今日の庭の記録に使う）
    sessionUnlocks: [],
    muted: Audio.isMuted(),
    focus: '',
    clock: 0,
    overT: 0,
    canRestart: false,
    replayEndT: 0,
    dangerT: 0,
    hud: { best: null, bestLabel: '', hint: '', hintHot: false, almanacHint: '', lastScore: -1, lastGame: null },
    titleInfo: {},
    titleDay: 0,          // タイトルの表示を作った日（日付が変わったら作り直す）
    dateCheckT: 0,
    placeRows: 0,         // じっくり系: いま置いた房が落ちた段数（着地の演出を遅らせるのに使う）
    title: { hidden: -1, popT: 0, index: 0 },
    result: null,
    howto: null,
    toast: { text: '', t: 0 },
    copyLabel: '',
    layout: R.LAYOUTS.portrait
  };
  let view = { scale: 1, offX: 0, offY: 0, dpr: 1 };

  // ---------- 保存 ----------
  function safeStorage() {
    try { return root.localStorage; } catch (e) { return { getItem: () => null, setItem: () => {} }; }
  }
  function save() { Rec.save(storage, s.records); }
  function today() { return L.dateKey(new Date()); }

  // ---------- 画面サイズ（縦横でレイアウトを切り替え、高DPIに対応）----------
  function resize() {
    const dpr = Math.min(root.devicePixelRatio || 1, 3);
    const w = root.innerWidth, h = root.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    s.layout = R.chooseLayout(w, h);
    R.setLayout(s.layout);
    const scale = Math.min(w / s.layout.w, h / s.layout.h);
    view = { scale: scale, offX: (w - s.layout.w * scale) / 2, offY: (h - s.layout.h * scale) / 2, dpr: dpr };
  }
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: (clientX - rect.left - view.offX) / view.scale, y: (clientY - rect.top - view.offY) / view.scale };
  }

  // ---------- 少し後に起こす演出（はじける瞬間を、ふくらみ終わりに合わせる等）----------
  // ヒットストップ・ポーズ中は進めない。数は1連鎖で数個なので小さな配列で足りる
  const timers = [];
  function later(delay, fn) { timers.push({ t: delay, fn: fn }); }
  function updateTimers(dt) {
    for (let i = timers.length - 1; i >= 0; i--) {
      const tm = timers[i];
      tm.t -= dt;
      if (tm.t <= 0) { timers.splice(i, 1); tm.fn(); }
    }
  }
  function clearFx() { Fx.clear(); timers.length = 0; }

  // ---------- 飾り（花暦で解放した見た目・音）----------
  function applyDecor() {
    Audio.setPopVoice(s.records.popSound);
    Fx.setSeedStyle(s.records.seedStyle);
  }

  // ---------- 状態の切り替え ----------
  function goTitle() {
    s.state = 'title';
    s.viewGame = null;
    s.focus = 'mode:' + s.currentMode;
    refreshTitleInfo();
    hideShareBox();
    clearFx();
    input.reset();
  }

  function refreshTitleInfo() {
    const r = s.records, d = r.daily, t = today();
    const isToday = d.lastDate === t;
    s.titleDay = t;
    s.titleInfo = {
      endless: 'ベスト ' + Rec.formatNumber(r.endless.hi) + '　最大 ' + r.endless.maxChain + ' れんさ',
      zen: 'ベスト ' + Rec.formatNumber(r.zen.hi) + '　最大 ' + r.zen.maxChain + ' れんさ',
      daily: '今日のベスト ' + Rec.formatNumber(isToday ? d.todayBest : 0) + streakText(Rec.currentStreak(r, t)),
      dailyNew: !isToday || d.todayTries === 0,
      almanacHint: Rec.nextAlmanacHint(r)
    };
  }

  function startGame(mode) {
    if (!s.records.seenHowTo) { startHowTo(mode); return; }
    s.currentMode = mode;
    s.gameDay = today();
    const seed = mode === 'daily' ? L.dailySeed(new Date()) : undefined;
    s.game = G.createGame({ mode: mode, seed: seed });
    s.viewGame = s.game;
    Rec.startPlay(s.records, mode, s.gameDay);
    save();
    s.state = 'playing';
    s.sessionUnlocks = [];
    s.canRestart = false;
    s.copyLabel = '';
    s.dangerT = 0;
    hideShareBox();
    clearFx();
    input.reset();
    input.setFlickForMode(s.game.gravity);
    Audio.play('start');
  }

  function pause() {
    if (s.state !== 'playing') return;
    s.state = 'paused';
    s.focus = 'resume';
    s.game.setSoft(false);
    input.reset();
    Audio.play('pause');
  }
  function resume() {
    if (s.state !== 'paused') return;
    s.state = 'playing';
    Audio.play('pause');
  }

  function toggleMute() {
    s.muted = !s.muted;
    Audio.setMuted(s.muted);
  }

  function showToast(textStr) { s.toast.text = textStr; s.toast.t = TOAST_SEC; }

  // ---------- 終了と結果 ----------
  function endGame() {
    const g = s.game, r = s.records;
    s.state = 'result';
    s.overT = 0;
    s.canRestart = false;
    s.focus = 'retry';
    input.reset();
    const res = Rec.applyResult(r, {
      mode: g.mode, score: g.score, maxChain: g.maxChain, maxGroup: g.maxGroup, clears: g.clears, endReason: g.endReason
    }, s.gameDay);
    collectUnlocks(Rec.evaluateAlmanac(r, Rec.buildAlmanacStats(r, g, today())), false);
    save();
    s.result = buildResult(g, res);
    Audio.play(g.endReason === 'finish' ? 'finish' : 'gameover');
  }

  // ポーズから「やり直す」「モード選択へ」でやめた時も、そこまでのスコア等を記録する
  // （endReason = 'quit'。今日の庭の連続日数は庭じまいの時だけなので、ここでは増えない）
  function recordQuit() {
    const g = s.game;
    if (s.state !== 'paused' || !g || g.isEnded()) return;
    Rec.applyResult(s.records, {
      mode: g.mode, score: g.score, maxChain: g.maxChain, maxGroup: g.maxGroup, clears: g.clears, endReason: 'quit'
    }, s.gameDay);
    save();
  }

  function buildResult(g, res) {
    const best = Math.max(res.prevBest, g.score);
    const heading = g.mode === 'endless' ? 'おしまい' : (g.endReason === 'finish' ? '庭じまい' : 'あふれ');
    const panelDelay = g.endReason === 'overflow' ? RESULT_PANEL_DELAY_OVER : RESULT_PANEL_DELAY_FINISH;
    return {
      heading: heading,
      score: g.score,
      newRecord: res.newRecord,
      toBest: res.newRecord ? 0 : best - g.score,
      maxChain: g.maxChain, maxGroup: g.maxGroup, popped: g.popped, multiChains: g.multiChains,
      nearCount: g.nearReady.size,
      extra: resultExtraLine(g),
      unlocks: s.sessionUnlocks.map(Rec.almanacById).filter(Boolean),
      canReplay: !!g.bestChainSnapshot && g.bestChainSnapshot.chain >= REPLAY_MIN_CHAIN,
      canCopy: g.mode === 'daily',
      panelDelay: panelDelay,
      restartAt: panelDelay + RESTART_AFTER_PANEL,   // ここから「もう1回」などのボタンを出して受け付ける
      totals: Rec.totalsText(s.records, g.mode),
      recordSoundDone: false
    };
  }

  // 連続日数の表示（0日なら出さない）
  function streakText(n) { return n > 0 ? '　連続 ' + n + '日' : ''; }

  function resultExtraLine(g) {
    const r = s.records;
    const clears = g.clears > 0 ? '　まっさら ' + g.clears + '回' : '';
    if (g.mode === 'daily') {
      return '今日のベスト ' + Rec.formatNumber(r.daily.todayBest) + '（' + r.daily.todayTries + '回目）' + streakText(Rec.currentStreak(r, today())) + clears;
    }
    if (g.mode === 'endless') {
      const sec = Math.floor(g.time);
      return 'じかん ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + clears;
    }
    return clears.trim();
  }

  // ---------- 花暦 ----------
  function checkAlmanacLive(g) {
    collectUnlocks(Rec.evaluateAlmanac(s.records, Rec.buildAlmanacStats(s.records, g, today())), true);
  }

  function collectUnlocks(ids, live) {
    if (!ids.length) return;
    for (const id of ids) s.sessionUnlocks.push(id);
    const a = Rec.almanacById(ids[ids.length - 1]);
    if (live && a) { showToast('花暦「' + a.goal + '」達成！'); Audio.play('unlock'); }
    save();
  }

  // ---------- リプレイ ----------
  function startReplay() {
    const snap = s.game && s.game.bestChainSnapshot;
    if (!snap) return;
    s.replayGame = G.createGame({ mode: 'replay', snapshot: snap });
    s.viewGame = s.replayGame;
    s.replayEndT = 0;
    s.state = 'replay';
    clearFx();
  }
  function backToResult() {
    s.state = 'result';
    s.viewGame = s.game;
    s.replayGame = null;
    s.overT = Math.max(s.overT, 3);   // 結果はすぐ出す（数え上げも終わった状態）
    s.focus = 'retry';
    clearFx();
  }

  // ---------- 遊び方 ----------
  function startHowTo(afterMode) {
    s.howto = { step: 0, game: null, afterMode: afterMode || null, result: '', message: '', t: 0 };
    loadHowToStep(0);
    s.state = 'howto';
    input.reset();
    input.setFlickForMode(false);
    clearFx();
  }
  function loadHowToStep(i) {
    const h = s.howto;
    h.step = i; h.result = ''; h.message = ''; h.t = 0;
    h.game = HowTo.createStepGame(i);
    s.viewGame = h.game;
  }
  function updateHowTo(dt) {
    const h = s.howto;
    h.game.update(dt);
    handleEvents(h.game, false);
    if (!h.game.isEnded()) return;
    if (!h.result) {
      const ok = HowTo.isStepCleared(h.step, h.game);
      h.result = ok ? 'ok' : 'retry';
      h.message = ok ? HowTo.STEPS[h.step].praise : 'おしい！ もう一度やってみよう';
      h.t = 0;
      if (ok) Audio.play('unlock');
    }
    h.t += dt;
    if (h.result === 'ok' && h.t >= HOWTO_OK_WAIT) {
      if (h.step + 1 < HowTo.STEPS.length) loadHowToStep(h.step + 1);
      else finishHowTo();
    } else if (h.result === 'retry' && h.t >= HOWTO_RETRY_WAIT) loadHowToStep(h.step);
  }
  function finishHowTo() {
    const after = s.howto ? s.howto.afterMode : null;
    s.records.seenHowTo = true;
    save();
    s.howto = null;
    if (after) startGame(after); else goTitle();
  }

  // ---------- 結果のコピー（通信はしない）----------
  function copyResult() {
    if (!s.game || s.game.mode !== 'daily') return;
    const txt = Rec.shareText(s.gameDay, s.game.score, s.game.maxChain, s.records.daily.todayTries);
    const fallback = () => {
      if (legacyCopy(txt)) s.copyLabel = 'コピーしました';
      else { showShareBox(txt); s.copyLabel = '選んでコピーしてね'; }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => { s.copyLabel = 'コピーしました'; }, fallback);
        return;
      }
    } catch (e) { /* 下の方法へ */ }
    fallback();
  }
  function legacyCopy(txt) {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  // 自動コピーができない環境では、文字を選択状態で見せる
  function showShareBox(txt) {
    const box = document.getElementById('share-box');
    if (!box) return;
    box.value = txt;
    box.hidden = false;
    box.focus();
    box.select();
  }
  function hideShareBox() {
    const box = document.getElementById('share-box');
    if (box && !box.hidden) { box.hidden = true; box.blur(); }
  }

  // ---------- メニュー操作 ----------
  const DEFAULT_FOCUS = { title: 'mode:endless', paused: 'resume', result: 'retry', almanac: 'back', themes: 'decor:theme' };

  function activate(id) {
    if (!id) return;
    if (id.indexOf('mode:') === 0) { startGame(id.slice(5)); return; }
    if (id.indexOf('decor:') === 0) { changeDecor(id.slice(6)); return; }
    switch (id) {
      case 'mute': toggleMute(); break;
      case 'pause': if (s.state === 'playing') pause(); else if (s.state === 'paused') resume(); break;
      case 'skip': finishHowTo(); break;
      case 'howto': startHowTo(null); break;
      case 'almanac': s.state = 'almanac'; s.focus = 'back'; Audio.play('select'); break;
      case 'themes': s.state = 'themes'; s.focus = 'decor:theme'; Audio.play('select'); break;
      case 'resume': resume(); break;
      case 'restart': case 'retry': recordQuit(); startGame(s.currentMode); break;
      case 'toTitle': case 'back': recordQuit(); goTitle(); break;
      case 'replay': startReplay(); break;
      case 'copy': copyResult(); break;
      case 'ambient': Audio.cycleAmbient(); Audio.play('select'); break;
    }
  }

  function changeDecor(key) {
    Rec.cycleDecor(s.records, key);
    applyDecor();
    save();
    if (key === 'popSound') Audio.play('pop', 1); else Audio.play('select');
  }

  function menuMove(d) {
    if (s.state === 'result') return;   // 結果画面は Space/Enter = もう1回 に固定（ボタンはタップ・クリックで）
    const order = R.focusOrder();
    if (!order.length) return;
    const i = order.indexOf(s.focus);
    s.focus = order[i < 0 ? 0 : (i + d + order.length) % order.length];
    Audio.play('move');
  }

  function confirm() {
    if (s.state === 'replay') { backToResult(); return; }
    if (s.state === 'result') { retry(); return; }   // 結果画面の Space/Enter は常に「もう1回」
    activate(s.focus || DEFAULT_FOCUS[s.state] || '');
  }

  function back() {
    if (s.state === 'paused') resume();
    else if (s.state === 'replay') backToResult();
    else if (s.state === 'result') { if (s.canRestart) goTitle(); }
    else if (s.state === 'almanac' || s.state === 'themes') goTitle();
  }

  function retry() { if (s.state === 'result' && s.canRestart) startGame(s.currentMode); }
  // P キー: ポーズを解くだけ（結果画面・花暦などでは何もしない）
  function pKey() { if (s.state === 'paused') resume(); }

  function tap(x, y) {
    hideShareBox();
    if (s.state === 'replay') { backToResult(); return; }
    const id = R.hitTest(x, y);
    if (!id) return;
    if (s.state === 'result' && !s.canRestart && id !== 'mute') return; // 結果が落ち着くまで受け付けない
    s.focus = id;
    activate(id);
  }

  // プレイ中・遊び方の右上ボタン
  function hitPlayButton(x, y) {
    const id = R.hitTest(x, y);
    if (id !== 'mute' && id !== 'pause' && id !== 'skip') return false;
    activate(id);
    return true;
  }

  function controlledGame() {
    if (s.state === 'playing') return s.game;
    if (s.state === 'howto' && s.howto) return s.howto.game;
    return null;
  }

  const input = root.HHInput.createInput(canvas, toLogical, {
    anyInput: () => Audio.unlock(),
    isGameInput: () => s.state === 'playing' || s.state === 'howto',
    softEnabled: () => s.state === 'playing' && s.game.gravity,
    move: d => { const g = controlledGame(); if (g) g.move(d); },
    swap: () => { const g = controlledGame(); if (g) g.swap(); },
    soft: on => { const g = controlledGame(); if (g) g.setSoft(on); },
    hardDrop: () => { const g = controlledGame(); if (g) g.hardDrop(); },
    pause: () => { if (s.state === 'playing') pause(); else if (s.state === 'howto') finishHowTo(); },
    mute: toggleMute,
    button: hitPlayButton,
    tap: tap,
    menuMove: menuMove,
    confirm: confirm,
    back: back,
    retry: retry,
    pKey: pKey
  });

  // ---------- ゲームの出来事 → 音と演出（artist はここを触る） ----------
  // live: 本番のプレイなら true（記録・花暦・終了処理を行う）。リプレイ・遊び方は false
  function handleEvents(g, live) {
    for (let i = 0; i < g.events.length; i++) {
      const e = g.events[i];
      switch (e.type) {
        case 'move': Audio.play('move'); Fx.slidePiece(-(e.dx || 0) * MOVE_SLIDE_PX); break;
        case 'blocked': Audio.play('blocked'); Fx.slidePiece((e.dx || 0) * BLOCKED_NUDGE_PX); break;
        case 'swap': Audio.play('swap'); Fx.bumpSwap(); break;
        case 'land': onLand(e); break;
        case 'hardDrop': onHardDrop(e); break;
        case 'spawn': if (live) checkAlmanacLive(g); break;
        case 'hitstop': Fx.addEdge(1); break;
        case 'pop': onPop(e, g); if (live) checkAlmanacLive(g); break;
        case 'chainEnd': onChainEnd(e); if (live) checkAlmanacLive(g); break;
        case 'allClear': onAllClear(e); if (live) checkAlmanacLive(g); break;
        case 'levelUp': onLevelUp(e); break;
        case 'gameover': case 'finish': if (live) endGame(); break;
      }
    }
    g.events.length = 0;
  }

  // 一気に落とす（とことん）/ 置く（じっくり系）。置く時は画面を揺らさない（何十回も置くので疲れないように）
  function onHardDrop(e) {
    s.placeRows = e.place ? e.rows : 0;
    if (e.rows <= 0) return;
    Audio.play('hardDrop');
    if (!e.place) Fx.addShake(2);
  }

  // 着地: 「ぽす」＋置いた3つがたわむ＋土ぼこり
  // じっくり系で置いた時は、房が約0.1秒で着地点へ落ちてから着地の演出を出す
  function onLand(e) {
    const rows = s.placeRows;
    s.placeRows = 0;
    if (rows > 0) {
      Fx.dropTween(e.x, e.y - (L.PIECE_LEN - 1), L.PIECE_LEN, rows, PLACE_TWEEN_SEC);
      later(PLACE_TWEEN_SEC, () => landEffects(e));
    } else landEffects(e);
  }
  function landEffects(e) {
    Audio.play('land');
    for (let i = 0; i < L.PIECE_LEN; i++) Fx.squashCell((e.y - i) * L.COLS + e.x);
    const p = R.cellCenter(e.x, e.y);
    Fx.dust(p.x, p.y + R.CELL / 2 - 2);
  }

  // はじけ: 描画側で 0.08秒ほどふくらんでから、ぱちんと割れる。音と粒はその割れる瞬間に合わせる
  function onPop(e, g) {
    const dur = e.dur || G.popDuration(e.chain);
    const swell = dur * R.POP_SWELL_RATIO;
    if (e.chain >= 2) Fx.punchChain();                      // 「N れんさ」の文字が弾む
    if (e.chain >= 3) Fx.setBloom(e.chain - 2);             // 背景の鳳仙花が1輪ずつ咲く
    // 音は AudioContext の時刻で予約する（フレームの揺れに左右されず、割れる絵と揃う）
    Audio.playIn(swell, 'pop', e.chain, e.count);
    if (e.cracks.length) Audio.playIn(swell, 'crack');
    later(swell, () => burstPop(e, g));
  }

  function burstPop(e, g) {
    for (const [x, y] of e.cracks) { const p = R.cellCenter(x, y); Fx.shards(p.x, p.y, R.SHELL_STYLE.fill); }
    let sx = 0, sy = 0;
    const ground = R.boardBottom();
    const crowd = e.cells.length;
    for (const c of e.cells) {
      const p = R.cellCenter(c.x, c.y);
      sx += p.x; sy += p.y;
      Fx.burst(p.x, p.y, R.FRUIT_STYLES[c.fruit.c].fill, e.chain, ground, crowd);
    }
    wobbleNeighbors(e.cells, g.board);
    const cx = sx / e.cells.length, cy = sy / e.cells.length;
    const anchor = R.scoreAnchor();
    const big = e.chain >= 2 || e.count >= 6;
    Fx.flyText(cx, cy, anchor.x, anchor.y, '+' + Rec.formatNumber(e.gained), big ? R.CHAIN_TEXT_COLORS[Math.min(e.chain - 1, 6)] : '#ffffff', big ? 19 : 16);
    later(SCORE_FLY_ARRIVE, () => Fx.bumpScore(Math.min(1, 0.45 + e.chain * 0.12)));
    Fx.addShake(2 + 1.5 * (e.chain - 1));                  // 1連鎖目 2px、連鎖ごとに +1.5px（上限は fx 側）
    if (e.chain >= 2) Fx.addFlash(Math.min(1, 0.3 + e.chain * 0.15));
    if (e.chain >= CHAIN_FIREWORK_FROM) {
      const col = R.CHAIN_TEXT_COLORS[Math.min(e.chain - 1, 6)];
      Fx.fireworks(R.boardCenterX() - 50 + Math.random() * 100, R.boardTop() + 30, col);
    }
    if (e.chain >= CHAIN_BIG_FLASH_FROM) Fx.addFlash(1);
  }

  // 種がとなりの実に当たったように、まわりの実を小さく揺らす（見た目だけ）
  function wobbleNeighbors(cells, board) {
    for (const c of cells) {
      for (let dy = -WOBBLE_RADIUS; dy <= WOBBLE_RADIUS; dy++) {
        for (let dx = -WOBBLE_RADIUS; dx <= WOBBLE_RADIUS; dx++) {
          if (!dx && !dy) continue;
          const x = c.x + dx, y = c.y + dy;
          if (x < 0 || x >= L.COLS || y < 0 || y >= L.ROWS || !board[y][x]) continue;
          Fx.wobbleCell(y * L.COLS + x, Math.hypot(dx, dy) * R.CELL, dx || (Math.random() < 0.5 ? -1 : 1));
        }
      }
    }
  }

  function onChainEnd(e) {
    Fx.closeBloom();
    if (e.chain < 2) return;
    // 最後の「ぱちん」の後に締める（はじけの音と重ならないよう少し待つ）
    later(0.12, () => {
      Audio.play('chainEnd', e.chain);
      const font = R.FONTS[s.records.chainFont];
      const size = Math.min(36, 24 + e.chain * 2);
      Fx.centerText(R.boardCenterX(), R.boardTop() + 200, '合計 +' + Rec.formatNumber(e.total), '#ffe27a', size, 1.2 + Math.min(0.6, e.chain * 0.05), font);
    });
  }

  function onAllClear(e) {
    later(0.2, () => {
      Audio.play('allClear');
      Fx.addGoldGlow();
      Fx.addShake(4);
      Fx.centerText(R.boardCenterX(), R.boardTop() + 260, 'まっさら！ +' + Rec.formatNumber(e.bonus), '#ffd84a', 30, 1.8);
      for (let i = 0; i < 4; i++) Fx.fireworks(R.boardCenterX() - 90 + i * 60, R.boardTop() - 30, '#ff9ec4');
      const left = R.boardCenterX() - R.CELL * L.COLS / 2;
      Fx.petalRain(left, left + R.CELL * L.COLS, R.boardTop() - R.CELL * 2, 36, '#ffb3cf'); // 空の段から花びら
    });
  }

  function onLevelUp(e) {
    Audio.play('levelUp');
    Fx.addFrameGlow();
    Fx.popText(R.boardCenterX(), R.boardTop() + 60, LEVEL_UP_TEXT[e.kind] || 'はやく！', '#ffffff', 18, 1.4);
  }

  // ---------- HUD の文言（点か表示中のゲームが変わった時だけ作り直す）----------
  function refreshHud(g) {
    const h = s.hud;
    if (h.lastScore === g.score && h.lastGame === g) return;
    h.lastScore = g.score;
    h.lastGame = g;
    const r = s.records;
    h.hint = ''; h.hintHot = false;
    if (g.mode === 'endless') {
      h.best = r.endless.hi; h.bestLabel = 'ベスト';
      if (h.best > 0 && g.score > h.best) { h.hint = 'ベスト更新中！'; h.hintHot = true; }
      else if (h.best > 0 && g.score >= h.best * BEST_HINT_RATIO) h.hint = 'ベストまで あと ' + Rec.formatNumber(h.best - g.score);
    } else if (g.mode === 'zen') { h.best = r.zen.hi; h.bestLabel = 'ベスト'; }
    else if (g.mode === 'daily') { h.best = r.daily.lastDate === s.gameDay ? r.daily.todayBest : 0; h.bestLabel = '今日のベスト'; }
    else h.best = null;
    h.almanacHint = Rec.nextAlmanacHint(r);
  }

  // ---------- 状態ごとの更新 ----------
  function updatePlaying(dt) {
    input.update(dt);
    const g = s.game;
    g.update(dt);
    handleEvents(g, true);
    if (s.state !== 'playing') return;
    updateDangerSound(g, dt);
  }

  function updateDangerSound(g, dt) {
    if (!R.isDanger(g.board)) { s.dangerT = 0; return; }
    s.dangerT += dt;
    if (s.dangerT >= HEARTBEAT_SEC) { s.dangerT -= HEARTBEAT_SEC; Audio.play('heartbeat'); }
  }

  function updateResult(dt) {
    s.overT += dt;
    const r = s.result;
    if (r && s.overT >= r.restartAt) s.canRestart = true;
    if (r && s.game.endReason === 'overflow' && !r.wiltPopped && s.overT >= R.WILT_SEC) wiltBurst(r);
    if (r) countTicks(r, dt);
    if (r && r.newRecord && !r.recordSoundDone && s.overT >= r.panelDelay + NEW_RECORD_SOUND_AT) {
      r.recordSoundDone = true;
      Audio.play('newRecord');
    }
  }

  // ゲームオーバー: しおれきった実がまとめて小さくはじける（「あと1つ」の光る実だけは残して見せる）
  function wiltBurst(r) {
    r.wiltPopped = true;
    const g = s.game, b = g.board;
    let any = false;
    for (let y = 0; y < L.ROWS; y++) {
      for (let x = 0; x < L.COLS; x++) {
        if (!b[y][x] || R.keepsAfterWilt(g, x, y)) continue;
        const p = R.cellCenter(x, y);
        Fx.wiltPop(p.x, p.y, R.WILT_STYLE.fill);
        any = true;
      }
    }
    if (any) { Audio.play('wiltPop'); Fx.addShake(3); }
  }

  // 結果のスコアが数え上がる間、ごく小さく「ちちち」と鳴らす
  function countTicks(r, dt) {
    if (r.score <= 0 || r.tickDone) return;
    const t = s.overT - r.panelDelay;
    if (t < 0) return;
    if (t >= R.RESULT_COUNT_SEC) { r.tickDone = true; return; }
    r.tickT = (r.tickT || 0) - dt;
    if (r.tickT <= 0) { r.tickT = RESULT_TICK_EVERY; Audio.play('tick'); }
  }

  function updateReplay(dt) {
    const g = s.replayGame;
    g.update(dt);
    handleEvents(g, false);
    if (!g.isEnded()) return;
    s.replayEndT += dt;
    if (s.replayEndT >= REPLAY_END_WAIT) backToResult();
  }

  // タイトルの実がときどきはじける
  function updateTitle(dt) {
    s.dateCheckT += dt;
    if (s.dateCheckT >= DATE_CHECK_EVERY) {     // 日付が変わったら「新しい庭」と今日のベストを作り直す
      s.dateCheckT = 0;
      if (today() !== s.titleDay) refreshTitleInfo();
    }
    const t = s.title;
    t.popT += dt;
    if (t.hidden >= 0 && t.popT >= TITLE_POP_HIDE) t.hidden = -1;
    if (t.popT < TITLE_POP_EVERY) return;
    t.popT = 0;
    t.index = (t.index + 1) % 4;
    t.hidden = t.index;
    const p = R.titleFruitPos(t.index);
    Fx.burst(p.x, p.y, R.FRUIT_STYLES[t.index].fill, 1, p.y + 30);
  }

  // ---------- ループ ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    s.clock += dt;
    const frozen = s.viewGame && s.viewGame.phase === 'hitstop';
    switch (s.state) {
      case 'playing': updatePlaying(dt); break;
      case 'howto': input.update(dt); updateHowTo(dt); break;
      case 'result': updateResult(dt); break;
      case 'replay': updateReplay(dt); break;
      case 'title': updateTitle(dt); break;
    }
    if (s.state !== 'paused' && !frozen) { updateTimers(dt); Fx.update(dt); }
    Audio.updateAmbient(dt, AMBIENT_FACTOR[s.state] != null ? AMBIENT_FACTOR[s.state] : 1);
    if (s.toast.t > 0) s.toast.t -= dt;
    if (s.viewGame) refreshHud(s.viewGame);
    s.muted = Audio.isMuted();
    draw();
    root.requestAnimationFrame(frame);
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = R.themeBg(s.records.theme); // レターボックスの余白も背景色で塗る
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const k = view.dpr * view.scale;
    ctx.setTransform(k, 0, 0, k, view.offX * view.dpr, view.offY * view.dpr);
    if (!s.focus) s.focus = DEFAULT_FOCUS[s.state] || '';
    R.drawFrame(ctx, s, s.layout);
  }

  // ---------- 起動 ----------
  root.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  // PC でウィンドウからフォーカスが外れたら、とことん（時間で落ちる）だけポーズする
  root.addEventListener('blur', () => { if (s.state === 'playing' && s.game && s.game.gravity) pause(); });
  resize();
  applyDecor();
  goTitle();
  s.focus = 'mode:endless';
  root.requestAnimationFrame(frame);

  // 確認用（ヘッドレス検証で状態を読む）
  root.__hh = s;
})(window);
