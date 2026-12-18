/*
 * main.js — 画面遷移・モード・ゲームループ
 *
 * 画面（app.screen）: title / stageSelect / play / result / replay / taResult / countdown
 *                      / vsEntry / vsLobby / vsResult / vsCompare（対戦コードは vsmode.js）
 * 一時停止は app.paused（play 中だけ）。モードごとの違いは app.mode（下の Modes）にまとめる。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery;
  var C = DD.C, G = DD.Generator, Game = DD.Game, Render = DD.Render, UI = DD.UI;
  var Audio = DD.Audio, Storage = DD.Storage, Rules = DD.Rules, Dice = DD.Dice, Solver = DD.Solver, Board = DD.Board;
  var esc = UI.esc;
  var FX = Render.FX;

  // 画面の演出のタイミング（見た目だけ。ルール・難易度の数値は constants.js）
  var UI_FX = {
    RESULT_STAR_START_MS: 260,   // リザルトのカードが出てから1つ目の星が弾むまで
    RESULT_STAR_STEP_MS: 140,    // 星と星の間隔（style.css の .stars i の animation-delay と合わせる）
    TITLE_STRIP_MARGIN_PX: 8     // タイトルのカードと、下で転がるサイコロの道とのすき間
  };

  var app = {
    now: 0,
    screen: 'title',
    paused: false,
    mode: null,          // 現在のモード（Modes.stage など）
    game: null,          // 遊んでいる1問（Game）
    guideOn: false,
    hoverCell: null,
    countdown: null,     // { msLeft, onDone }
    clearSeq: null,      // { start, rank, done }
    replay: null,
    settings: { muted: false, guide: false },
    view: { now: 0, puzzle: null, die: null, hidden: false, guide: false, hoverCell: null, trail: null,
      solution: null, stamp: null, introStart: undefined, introDieStart: 0, hopSpin: false, goalGlowStart: 0,
      tension: 0, titleDie: null, titleArea: null, menuDecor: false },
    introPending: null,  // { at } サイコロが盤面に置かれる時刻（土ぼこりと音を出す）
    lastRollDir: 2,
    titleDie: { x: 0, y: 0, o: 0, anim: null, landAt: -1e9, breathe: false, step: 0, nextAt: 0 },
    hud: {}              // HUD の要素の参照
  };
  DD.app = app;

  // ================================================================
  // 効果（音・粒子）の呼び出し口。artist はここで演出を足せる
  // ================================================================
  // 入力が来たら、上から置かれている途中のサイコロはすぐ置き終わったことにする
  function cancelIntroDrop() { app.view.introDieStart = 0; app.introPending = null; }

  var Fx = {
    // 転がる: 音は「倒れはじめ」と「着地」の2段。門・矢印を通ったらそのマスが反応する
    move: function (g, dir, now) {
      cancelIntroDrop();
      refreshHover();
      app.lastRollDir = dir;
      var a = g.die.anim, landSec = (a ? a.dur : C.ROLL_MS) / 1000;
      Audio.play('roll', Dice.TOP[g.die.o], landSec);
      var ch = Board.cellAt(g.puzzle, g.die.x, g.die.y);
      if (Board.gateNumber(ch)) {
        var at = now + landSec * 500;
        Render.cellFx('gatePass', g.die.x, g.die.y, at);
        // きらきらは門の床マス（render.js の drawGateFloor）のふちのあたりから、サイコロのまわりに出す
        Render.spawnSparkles(g.die.x + 0.5, 0.15, g.die.y + 0.5, 4, 0.55, at);
        Audio.play('gatePass', landSec * 0.5);
      } else if (Board.isOneway(ch)) {
        Render.cellFx('onewayPass', g.die.x, g.die.y, now);
      }
    },
    undo: function (g, dir) {
      cancelIntroDrop();
      refreshHover();
      app.lastRollDir = dir;
      Audio.play('undo', Dice.TOP[g.die.o], C.UNDO_MS / 1000);
    },
    // 跳ね返り: ぶつかった相手（盤のふち・生け垣・木箱・矢印・門）で音と反応を変える
    bump: function (g, dir, now) {
      cancelIntroDrop();
      var p = g.puzzle, tx = g.die.x + C.DX[dir], ty = g.die.y + C.DY[dir];
      var kind = 'edge';
      if (tx >= 0 && ty >= 0 && tx < p.W && ty < p.H) {
        var ch = Board.cellAt(p, tx, ty);
        if (ch === Board.CELL.WALL) kind = Render.wallStyleAt(tx, ty);
        else if (Board.isOneway(ch)) kind = 'oneway';
        else if (Board.gateNumber(ch)) kind = 'gate';
      }
      Audio.play('bump', kind);
      // 門・矢印は床のマスなので、空中の衝撃線は出さず床の反応（赤く光る・×）と土ぼこりだけにする
      Render.spawnImpact(g.die.x, g.die.y, dir, now, kind === 'gate' || kind === 'oneway');
      Render.kick(dir, FX.BUMP_KICK_PX, FX.BUMP_KICK_MS, now);
      if (kind === 'hedge' || kind === 'crate') Render.cellFx('wallHit', tx, ty, now);
      if (kind === 'hedge') Render.spawnLeaves(tx, ty, dir, now);
      if (kind === 'oneway') Render.cellFx('onewayDeny', tx, ty, now);
      if (kind === 'gate') Render.cellFx('gateDeny', tx, ty, now);
    },
    // 池: しぶき → 泡 → 元のマスに上から戻って土ぼこり
    fall: function (g, dir, now, hx, hy) {
      cancelIntroDrop();
      var splashAt = now + C.FALL_MS * 0.3, backAt = now + C.FALL_MS;
      Audio.play('fall');
      Render.spawnSplash(hx, hy, splashAt);
      Render.spawnDroplets(hx, hy, splashAt);
      Render.spawnBubbles(hx, hy, now + C.FALL_MS * 0.5);
      Render.noteLanding(backAt);
      Render.spawnDust(g.die.x, g.die.y, backAt);
    },
    // 着地: 土ぼこり＋盤面がほんの少し押される。違う目でお届け先に乗ったら「ん？」
    land: function (g, now) {
      refreshHover();
      Render.spawnDust(g.die.x, g.die.y, now);
      Render.kick(app.lastRollDir, FX.LAND_KICK_PX, FX.LAND_KICK_MS, now);
      var p = g.puzzle;
      if (app.screen === 'play' && !g.cleared && g.die.x === p.goal.x && g.die.y === p.goal.y && Dice.TOP[g.die.o] !== p.goal.top) {
        Render.cellFx('goalWrong', p.goal.x, p.goal.y, now);
        Audio.play('wrongGoal');
      }
    },
    // サイコロ本体をタップした: 転がらないことを、首振り＋「押せない」音で伝える。動いている途中・クリア後は何もしない
    tapDie: function (g, now) {
      if (g.cleared || Game.isAnimating(g, now)) return;
      cancelIntroDrop();
      Audio.play('deny');
      Render.dieNope(now);
    },
    clear: function (top, rank, almost, stampSec) {
      Audio.play('clear', top, rank, stampSec);
      Audio.duckBgm(C.CLEAR_SEQUENCE_MS / 1000 + 0.6);
      if (almost) Audio.play('almost', stampSec + 0.35);
    }
  };

  function playHooks() {
    return {
      onMove: Fx.move, onUndo: Fx.undo, onBump: Fx.bump, onFall: Fx.fall, onLand: Fx.land,
      onClearInput: function (g, now) { if (app.mode && app.mode.onClearInput) app.mode.onClearInput(g, now); },
      onClearLanded: function (g, now) { startClearSequence(g, now); }
    };
  }

  // ================================================================
  // 保存データ
  // ================================================================
  // 読むたびに既定値とまぜ、型を確かめる（壊れた・古い保存データで止まらないように。savedata.js）
  var SaveData = DD.SaveData;
  var save = {
    stages: function () { return SaveData.stages(Storage.load('stages', null)); },
    daily: function () { return SaveData.daily(Storage.load('daily', null)); },
    ta: function () { return SaveData.timeAttack(Storage.load('timeAttack', null)); },
    rooms: function () { return SaveData.rooms(Storage.load('rooms', null)); },
    settings: function () { return SaveData.settings(Storage.load('settings', null)); }
  };
  DD.save = save;

  // ================================================================
  // 日付（ローカル日付。toISOString は UTC なので使わない）
  // ================================================================
  function localDateStr(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayNumber(dateStr) {
    var a = dateStr.split('-').map(Number), b = C.DAILY_EPOCH.split('-').map(Number);
    return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(b[0], b[1] - 1, b[2])) / 86400000) + 1;
  }
  function addDays(dateStr, n) {
    var a = dateStr.split('-').map(Number);
    return localDateStr(new Date(a[0], a[1] - 1, a[2] + n));
  }
  function dailyLabel(dateStr) {
    var n = dayNumber(dateStr);
    return n >= 1 ? '#' + n : '（先行配達）';
  }
  function timeToTomorrow() {
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var min = Math.ceil((next - now) / 60000);
    return Math.floor(min / 60) + '時間' + (min % 60) + '分';
  }

  // ================================================================
  // プレイの開始と HUD
  // ================================================================
  // 画面が変わった直後は、Enter・Space・タップをしばらく受け付けない（前の画面での連打が次の画面に効かないように）
  function lockConfirmInput() { app.inputLockUntil = app.now + C.INPUT_LOCK_MS; }
  function isConfirmLocked() { return app.now < (app.inputLockUntil || 0); }

  function startPuzzle(puzzle, mode) {
    resetPinchZoom();
    app.mode = mode;
    app.game = Game.create(puzzle, playHooks());
    app.screen = 'play';
    app.paused = false;
    app.clearSeq = null;
    app.hoverCell = null;
    lockConfirmInput();
    app.view.stamp = null;
    app.view.goalGlowStart = 0;
    app.view.hopSpin = false;
    app.view.introStart = app.now;
    startDieDrop(app.now + FX.INTRO_DIE_DELAY_MS);
    Render.clearParticles();
    Render.layoutBoard(puzzle.W, puzzle.H);
    UI.setScreen('');
    buildHud();
  }

  /*
   * 文字の多いカード（.card.zoomable）で拡大したまま盤面の画面に来たとき、拡大を戻す。
   * viewport の maximum-scale を一瞬 1 にしてから元に戻す（Android の Chrome などで効く）。
   * iOS では戻らないことがあるが、盤面を伴う画面のカードでは拡大させない方針（main.js の gesturestart・style.css）なので、
   * 拡大できるのは盤面の無い画面だけ
   */
  var ZOOM_EPSILON = 0.01;
  function resetPinchZoom() {
    var vv = root.visualViewport, meta = document.querySelector('meta[name="viewport"]');
    if (!vv || !meta || vv.scale <= 1 + ZOOM_EPSILON) return;
    var original = meta.getAttribute('content');
    meta.setAttribute('content', original + ', maximum-scale=1');
    setTimeout(function () { meta.setAttribute('content', original); }, 0);
  }

  // サイコロが上から盤面に置かれる演出（startAt から FX.INTRO_DIE_MS かけて落ちる）
  function startDieDrop(startAt) {
    app.view.introDieStart = startAt;
    app.introPending = { at: startAt + FX.INTRO_DIE_MS };
  }

  function updateIntro(now) {
    var ip = app.introPending;
    if (!ip || now < ip.at) return;
    app.introPending = null;
    if (!app.view.introDieStart || !app.game) return;
    Render.spawnDust(app.game.die.x, app.game.die.y, now);
    Render.kick(2, FX.LAND_KICK_PX * 1.5, FX.LAND_KICK_MS, now);
    Audio.play('drop');
  }

  function hudButton(action, label, extra) {
    return '<button type="button" data-action="' + action + '"' + (extra || '') + '>' + label + '</button>';
  }

  /*
   * HUD の並び（見た目は style.css）
   *   上: 1段目 = 題名（＋モードごとの札: タイムアタックの残り時間など）、2段目 = 手数/目標・お届け目
   *   下: ≡（メニュー）・戻す・やり直し・ガイド・モードのボタンを1段に。≡ は親指の届く下に置く
   *   横長の小さい画面では、上の札は盤面の左、下のボタンは盤面の右に縦に並ぶ（CSS の media query）
   */
  function buildHud() {
    var m = app.mode, p = app.game.puzzle;
    var title = m.title();
    var html = '<div class="hud-top">' +
      '<div class="hud-row1">' + (title ? '<span class="hud-title">' + esc(title) + '</span>' : '') +
      (m.hudRow1Html ? m.hudRow1Html() : '') + '</div>' +
      '<div class="hud-row2">' + (m.hudStatsHtml ? m.hudStatsHtml() : '') +
      // 手数と目標は1枚の札に（「手数 3 /目標 5」）。目標を超えると S・A の消えた印が付く（CSS）
      '<span class="hud-stat hud-moves" id="hudMoves" aria-label="手数と目標">手数 <b>0</b><span class="of">/目標 ' + p.opt + '</span></span>' +
      '<span class="hud-stat hud-goal">お届け目 ' + UI.faceHtml(p.goal.top, 'face-icon') + '</span>' +
      '</div>' +
      (m.hint && m.hint() ? '<div class="hint">' + esc(m.hint()) + '</div>' : '') +
      '</div>' +
      '<div class="hud-bottom">' + hudButton('pause', '≡', ' class="menu-btn" aria-label="メニュー"') +
      hudButton('undo', '戻す<small>+1手</small>', ' aria-label="戻す（1手ふえる）"') + hudButton('reset', 'やり直し') +
      (m.guideAllowed ? hudButton('guide', 'ガイド', ' id="hudGuide" aria-pressed="false"') : '') +
      (m.hudButtonsHtml ? m.hudButtonsHtml() : '') + '</div>';
    UI.setHud(html);
    var hudRoot = UI.hudRoot();
    app.hud = {
      moves: hudRoot.querySelector('#hudMoves'),
      movesNum: hudRoot.querySelector('#hudMoves b'),
      guide: hudRoot.querySelector('#hudGuide'),
      lastMoves: -1
    };
    if (m.bindHud) m.bindHud(hudRoot);
    refreshGuideButton();
    measureHud();
    watchHudSize();
    refreshHover();
  }

  // HUD の高さは、文字の読み込み・数字の桁・折り返しで後から変わる。変わるたびに測り直して盤面を置き直す
  var hudObserver = null;
  function watchHudSize() {
    if (!root.ResizeObserver) return; // 無い環境では resize のときだけ測る
    if (!hudObserver) {
      hudObserver = new root.ResizeObserver(function () {
        if (app.screen === 'play') measureHud();
      });
    }
    hudObserver.disconnect();
    var r = UI.hudRoot();
    var top = r.querySelector('.hud-top'), bottom = r.querySelector('.hud-bottom');
    if (top) hudObserver.observe(top);
    if (bottom) hudObserver.observe(bottom);
  }

  // HUD の実際の大きさを測り、盤面がかぶらないように配置し直す。
  // 横長の小さい画面（CSS で .hud が横並び）では、HUD は盤面の左右にあるので left / right を測る
  var HUD_GAP_PX = 4;
  function measureHud() {
    var root0 = UI.hudRoot();
    var top = root0.querySelector('.hud-top'), bottom = root0.querySelector('.hud-bottom');
    if (!top || !bottom || root0.classList.contains('hidden')) {
      Render.setHudInsets(C.HUD_TOP_CSS_PX, C.HUD_BOTTOM_CSS_PX);
      return;
    }
    var sc = Render.getScreen(), cs = root.getComputedStyle(root0);
    var tr = top.getBoundingClientRect(), br = bottom.getBoundingClientRect();
    var padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0; // safe-area
    if (cs.flexDirection === 'row') {
      Render.setHudInsets(HUD_GAP_PX * 2, HUD_GAP_PX * 2, false, tr.right + HUD_GAP_PX, sc.cssW - br.left + HUD_GAP_PX);
      root.document.documentElement.style.setProperty('--hud-bottom-h', '0px');
    } else {
      var bottomH = sc.cssH - br.top;
      Render.setHudInsets(tr.bottom + HUD_GAP_PX, bottomH + HUD_GAP_PX, false, padL, padR);
      // トーストを下のボタンより上に出すため（style.css の .toast）
      root.document.documentElement.style.setProperty('--hud-bottom-h', Math.round(bottomH) + 'px');
    }
  }

  function updateHud() {
    if (!app.game || !app.hud.movesNum) return;
    var mv = Game.evalMoves(app.game), opt = app.game.puzzle.opt;
    if (mv !== app.hud.lastMoves) {
      var el = app.hud.moves;
      var wasOverS = app.hud.lastMoves > opt, wasOverA = app.hud.lastMoves > opt + C.RANK_A_MARGIN;
      UI.setText(app.hud.movesNum, String(mv));
      el.classList.toggle('over-s', mv > opt && mv <= opt + C.RANK_A_MARGIN);
      el.classList.toggle('over-a', mv > opt + C.RANK_A_MARGIN);
      if ((mv > opt && !wasOverS) || (mv > opt + C.RANK_A_MARGIN && !wasOverA)) {
        UI.restartAnim(el, 'poyon'); // 目標を超えた瞬間: ぽよんと揺れて灰色に
      } else if (mv > app.hud.lastMoves && app.hud.lastMoves >= 0) {
        UI.restartAnim(app.hud.movesNum, 'pop'); // 1手ごとに数字が小さく弾む
      }
      app.hud.lastMoves = mv;
    }
    if (app.mode.updateHud) app.mode.updateHud();
  }

  function refreshGuideButton() {
    if (app.hud.guide) {
      app.hud.guide.classList.toggle('on', app.guideOn);
      app.hud.guide.setAttribute('aria-pressed', app.guideOn ? 'true' : 'false');
    }
  }

  function toggleGuide() {
    if (!app.mode || !app.mode.guideAllowed) return;
    app.guideOn = !app.guideOn;
    app.settings.guide = app.guideOn;
    Storage.save('settings', app.settings);
    refreshGuideButton();
  }

  // ================================================================
  // クリア演出
  // ================================================================
  function startClearSequence(g, now) {
    var moves = Game.evalMoves(g), opt = g.puzzle.opt;
    var rank = Rules.rankFor(moves, opt);
    app.clearSeq = { start: now, rank: rank, moves: moves, done: false };
    // サイコロが跳ねる（S は空中で1回転）→ マットが光る → 判子がドンと押される
    Game.startHop(g, now, FX.CLEAR_HOP_MS);
    app.view.hopSpin = rank === 'S';
    app.view.goalGlowStart = now;
    var stampAt = now + FX.STAMP_DELAY_MS, impactAt = stampAt + FX.STAMP_DROP_MS;
    app.view.stamp = { rank: rank, start: stampAt, dockAt: 0 };
    Render.shake(FX.CLEAR_SHAKE_PX * (rank === 'S' ? 1.25 : 1), FX.CLEAR_SHAKE_MS, impactAt);
    Render.celebrate(g.puzzle.goal.x, g.puzzle.goal.y, rank, now + FX.CLEAR_HOP_MS * 0.72);
    Fx.clear(Dice.TOP[g.die.o], rank, moves === opt + 1, (impactAt - now) / 1000);
  }

  function updateClearSequence(now) {
    var cs = app.clearSeq;
    if (!cs || cs.done || now - cs.start < C.CLEAR_SEQUENCE_MS) return;
    cs.done = true;
    app.mode.onClearDone(app.game, cs.rank, cs.moves);
  }

  // ================================================================
  // 一時停止
  // ================================================================
  // ≡ ボタン・Esc での一時停止（メニュー）はどのモードでも出せる。
  // タブが隠れた・ウィンドウからフォーカスが外れたときの自動ポーズは、時間を計るモード（タイムアタック・対戦コード）だけ
  function autoPause() {
    if (app.screen === 'play' && app.mode && app.mode.hideOnPause) pause();
  }

  // クリアの手を入れてから演出が終わるまで（約 0.9 秒）は一時停止しない（判子の途中で止まらないように）
  function inClearSequence() {
    return !!((app.game && app.game.cleared) || (app.clearSeq && !app.clearSeq.done));
  }

  // 一時停止中は HUD を薄くして押せなくする（≡ だけは押せて、押すと再開。style.css の .hud.is-paused）
  function setHudPaused(on) {
    UI.hudRoot().classList.toggle('is-paused', on);
    var menu = UI.hudRoot().querySelector('.menu-btn');
    if (menu) menu.setAttribute('aria-label', on ? 'つづける' : 'メニュー');
  }

  function pause() {
    if (app.screen !== 'play' || app.paused || inClearSequence()) return;
    syncNow();
    app.paused = true;
    if (app.game) app.game.queued = null;
    Input.resetPointer();
    setHudPaused(true);
    var m = app.mode;
    if (m.onPause) m.onPause(app.now);
    var items = '<button type="button" class="primary" data-action="resume" data-autofocus>つづける</button>' +
      '<button type="button" data-action="reset">やり直し</button>' +
      (m.name === 'stage' ? '<button type="button" data-action="stageSelect">ステージ選択</button>' : '') +
      '<button type="button" data-action="toTitle">タイトルへ</button>';
    var note = m.hideOnPause ? '<p class="sub">一時停止中はタイマーが止まり、盤面は隠れます</p>' : '';
    // over-hud: 横持ちでは左右の HUD の列を避けて、間にカードを置く（style.css）
    UI.setScreen('<div class="card rise pause-card"><h2>一時停止</h2>' + note + '<div class="btn-col">' + items + '</div>' +
      settingsRowHtml() +
      (m.name === 'vs' ? '<p class="sub">タイトルへ戻ると、この挑戦は「中断」になり結果コードは出ません</p>' : '') + '</div>', { overHud: true });
  }

  // ≡ ボタン: 遊んでいる間は一時停止、一時停止中は再開
  function togglePause() {
    if (app.paused) resume(); else pause();
  }

  // 設定の行（BGM のオン/オフ）。効果音ごと消したいときは右上の ♪（ミュート）
  // ♪ でミュート中は、オンでも鳴らない理由が分かるように書き添える
  function bgmLabel() {
    return 'BGM: ' + (app.settings.bgm !== false ? 'オン' : 'オフ') + (app.settings.muted ? '（ミュート中）' : '');
  }
  // 開いている設定の行の札を、今の状態に合わせて書き直す（ミュートを切り替えたとき）
  function refreshBgmLabels() {
    var els = document.querySelectorAll('[data-action="toggleBgm"]');
    for (var i = 0; i < els.length; i++) els[i].textContent = bgmLabel();
  }
  function settingsRowHtml() {
    return '<div class="btn-row settings-row"><button type="button" class="small" data-action="toggleBgm" aria-pressed="' +
      (app.settings.bgm !== false ? 'true' : 'false') + '">' + bgmLabel() + '</button></div>';
  }
  function toggleBgm(el) {
    app.settings.bgm = app.settings.bgm === false;
    Audio.setBgmEnabled(app.settings.bgm);
    Storage.save('settings', app.settings);
    if (el) { el.textContent = bgmLabel(); el.setAttribute('aria-pressed', app.settings.bgm ? 'true' : 'false'); }
  }

  function resume() {
    if (!app.paused) return;
    syncNow();
    app.paused = false;
    setHudPaused(false);
    if (app.mode && app.mode.onResume) app.mode.onResume(app.now);
    UI.setScreen('');
  }

  // app.now を今の時刻に合わせる（rAF が止まっている間に来たイベントでも時刻がずれないように）
  function syncNow() {
    if (root.performance) app.now = Math.max(app.now, root.performance.now());
  }

  function resetPuzzle() {
    if (!app.game) return;
    if (!app.game.cleared) {
      Game.reset(app.game);
      Render.cancelScheduled(app.now); // 落下のしぶきなど、予約済みの演出が遅れて出ないように
      Audio.cancelScheduled();         // 落下の「ボチャン」「ポン」など、予約済みの音も
      Audio.play('reset');
      startDieDrop(app.now); // サイコロがスタートに「ぽすっ」と置き直される
      refreshHover();
    }
    if (app.paused) resume();
  }

  // マウスを乗せているマスの光る枠。サイコロが動いたら、同じマウス位置で選び直す
  function refreshHover() {
    var g = app.game, pos = app.hoverPos;
    if (!g || !pos || app.screen !== 'play') { app.hoverCell = null; return; }
    var cell = Render.screenToCell(pos.x, pos.y, g.die);
    app.hoverCell = Game.dirToAdjacent(g, cell) >= 0 ? cell : null;
  }

  /*
   * 押し間違いを防ぐ2回押し（「答えを見る」「スキップ」）。
   * 1回目はボタンの中身を confirmHtml に変えて false、受付時間内の2回目で true を返す。
   * confirmHtml はこちらで書いた固定の文言だけ（ユーザーの入力は入れない）。<small> で2行にできる。
   * 確認中は .confirming（朱色＋受付時間が減っていく線。style.css）
   */
  var confirmState = { key: '', until: 0, timer: 0, btn: null, label: '' };
  function confirmTwice(key, btn, confirmHtml) {
    var cs = confirmState;
    if (cs.key === key && app.now <= cs.until && cs.btn === btn) {
      clearConfirm();
      return true;
    }
    clearConfirm();
    cs.key = key; cs.until = app.now + C.CONFIRM_TWICE_MS; cs.btn = btn;
    if (btn) {
      cs.label = btn.innerHTML; btn.innerHTML = confirmHtml;
      btn.style.setProperty('--confirm-ms', C.CONFIRM_TWICE_MS + 'ms');
      btn.classList.add('confirming');
    }
    Audio.play('confirm');
    cs.timer = setTimeout(clearConfirm, C.CONFIRM_TWICE_MS);
    return false;
  }
  function clearConfirm() {
    var cs = confirmState;
    clearTimeout(cs.timer);
    if (cs.btn) { cs.btn.innerHTML = cs.label; cs.btn.classList.remove('confirming'); }
    cs.key = ''; cs.until = 0; cs.btn = null;
  }

  // 戻せる手がないときも、押した手応えだけは返す（ボタンが首を振る）
  function denyUndo() {
    Audio.play('deny');
    UI.restartAnim(UI.hudRoot().querySelector('[data-action="undo"]'), 'nope');
  }
  function tryUndo() {
    var g = app.game;
    if (!g || app.paused || g.cleared) return;
    if (!Game.requestUndo(g, app.now) && !g.history.length) denyUndo();
  }

  // ================================================================
  // タイトル
  // ================================================================
  function showTitle() {
    if (app.mode && app.mode.onLeave) app.mode.onLeave();
    app.mode = null; app.game = null; app.paused = false; app.replay = null; app.countdown = null;
    app.screen = 'title';
    Render.clearParticles(); // リザルトの紙吹雪・対戦の紙吹雪が残らないように
    UI.setHud('');
    var st = save.stages(), stars = totalStars(st.records);
    var today = localDateStr(new Date());
    var daily = save.daily(), dh = daily.history[today];
    var dailyBadge = dh ? (dh.bestRank ? ' 【' + dh.bestRank + '】' : (dh.gaveUp ? ' 【答えを見た】' : '')) : '';
    var streak = currentStreak(daily, today);
    var ta = save.ta();
    UI.setScreen('<div class="card title-card rise">' +
      '<h1 class="title-logo" aria-label="ころころダイス便">' + titleLogoHtml() + '</h1>' +
      '<p class="sub">指定の目を上にして、お届け先へ転がそう</p>' +
      '<div class="btn-col">' +
      '<button type="button" class="primary" data-action="stageSelect" data-autofocus>ステージ<small>★ ' + stars + ' / ' + (C.STAGE_COUNT * 3) + '</small></button>' +
      '<button type="button" data-action="daily">今日の配達' + (dayNumber(today) >= 1 ? ' ' : '') + esc(dailyLabel(today)) + esc(dailyBadge) + '<small>全員が同じ1問</small></button>' +
      '<button type="button" data-action="timeAttack">タイムアタック<small>ベスト ' + ta.best + '点</small></button>' +
      '<button type="button" data-action="vsEntry">対戦コード<small>友達と同じ問題で勝負</small></button>' +
      '</div>' +
      (streak > 0 ? '<p class="sub">連続 ' + streak + '日</p>' : '') +
      '<p class="sub small-note">操作: 矢印キー/WASD・スワイプ・隣のマスをタップ</p>' +
      settingsRowHtml() +
      '</div>', { top: true });
    measureTitleArea();
  }

  // ロゴ: 1文字ずつ弾む。「ダイス便」は朱色
  function titleLogoHtml() {
    var text = 'ころころダイス便', html = '';
    for (var i = 0; i < text.length; i++) {
      html += '<span class="logo-ch' + (i >= 4 ? ' accent' : '') + '" style="animation-delay:' + (i * 90) + 'ms" aria-hidden="true">' + text.charAt(i) + '</span>';
    }
    return html;
  }

  // タイトルのカードの下の空き（ここでサイコロが転がる）。カードと重ならないように測る
  function measureTitleArea() {
    var card = UI.screenRoot().querySelector('.title-card');
    if (!card) { app.view.titleArea = null; return; }
    // transform（登場アニメーション）の影響を受けない offsetTop で測る
    var top = card.offsetTop + card.offsetHeight + UI_FX.TITLE_STRIP_MARGIN_PX;
    app.view.titleArea = { top: top, bottom: Render.getScreen().cssH - UI_FX.TITLE_STRIP_MARGIN_PX };
  }

  function totalStars(records) {
    var sum = 0;
    for (var n = 1; n <= C.STAGE_COUNT; n++) if (records[n]) sum += Rules.RANK_STARS[records[n].rank] || 0;
    return sum;
  }

  function currentStreak(daily, today) {
    if (daily.lastDate === today || daily.lastDate === addDays(today, -1)) return daily.streak || 0;
    return 0;
  }

  // タイトルの待機アニメーション: 左右に3マスずつ転がり続ける
  function updateTitleDie(now) {
    var d = app.titleDie;
    if (d.anim && now >= d.anim.start + d.anim.dur) { d.anim = null; d.landAt = now; Render.spawnDust(d.x, d.y, now); }
    if (d.anim || now < d.nextAt) return;
    var dir = (Math.floor(d.step / 5) % 2 === 0) ? 1 : 3;
    d.anim = { kind: 'roll', dir: dir, start: now, dur: C.ROLL_MS * 2, x: d.x, y: d.y, o: d.o };
    d.x += C.DX[dir]; d.o = Dice.rollTable[d.o][dir];
    d.step++;
    d.nextAt = now + 700;
  }

  // ================================================================
  // ステージ
  // ================================================================
  function stageUnlocked(records, n) { return n === 1 || !!records[n - 1]; }

  function showStageSelect() {
    if (app.mode && app.mode.onLeave) app.mode.onLeave();
    app.mode = null; app.game = null; app.paused = false; app.replay = null;
    app.screen = 'stageSelect';
    Render.clearParticles();
    UI.setHud('');
    var st = save.stages();
    // 未クリアで遊べる最初の面。全部クリア済みなら最後に遊んだ面
    var focusN = st.last || 1;
    for (var k = 1; k <= C.STAGE_COUNT; k++) {
      if (stageUnlocked(st.records, k) && !st.records[k]) { focusN = k; break; }
    }
    var cells = '';
    for (var n = 1; n <= C.STAGE_COUNT; n++) {
      var rec = st.records[n], open = stageUnlocked(st.records, n);
      var stars = rec ? '★★★'.slice(0, Rules.RANK_STARS[rec.rank]) + '☆☆☆'.slice(Rules.RANK_STARS[rec.rank]) : '☆☆☆';
      var cls = open ? (rec ? 'rank-' + rec.rank : 'fresh') : 'locked';
      cells += '<button type="button" class="' + cls + '" data-action="playStage" data-n="' + n + '" data-idx="' + (n - 1) + '"' +
        (open ? '' : ' disabled aria-label="未解放"') + (n === focusN ? ' data-autofocus' : '') +
        ' style="animation-delay:' + ((n - 1) * 12) + 'ms">' +
        (open ? n : '<span class="lock" aria-hidden="true"></span>') + '<span class="st">' + (open ? stars : '') + '</span></button>';
    }
    UI.setScreen('<div class="card rise"><h2>ステージ選択</h2><p class="sub">★ ' + totalStars(st.records) + ' / ' +
      (C.STAGE_COUNT * 3) + '</p><div class="stage-grid" id="stageGrid">' + cells + '</div>' +
      '<div class="btn-row"><button type="button" data-action="toTitle">タイトルへ</button></div></div>');
  }

  // ステージ選択で矢印キーのフォーカス移動
  function moveStageFocus(dir) {
    var grid = document.getElementById('stageGrid');
    if (!grid) return;
    var btns = grid.querySelectorAll('button');
    var cur = Array.prototype.indexOf.call(btns, document.activeElement);
    if (cur < 0) cur = 0;
    var next = cur + [-5, 1, 5, -1][dir];
    if (next >= 0 && next < btns.length && !btns[next].disabled) btns[next].focus();
  }

  function startStage(n) {
    var st = save.stages();
    st.last = n;
    Storage.save('stages', st);
    var puzzle = G.getStagePuzzle(n);
    app.guideOn = n <= 5 ? true : !!app.settings.guide;
    startPuzzle(puzzle, Modes.stage(n));
  }

  // ================================================================
  // リザルト（ステージ / 今日の配達）
  // ================================================================
  // quiet=true は描き直し（最短手順の再生から戻ったとき）。星の音・NEW の弾み・読み上げ・カードの登場を繰り返さない
  function showResultCard(info, quiet) {
    app.screen = 'result';
    lockConfirmInput();
    app.lastResultInfo = info;
    UI.setHud('');
    var g = app.game;
    var stars = Rules.RANK_STARS[info.rank];
    // 星は1つずつ弾んで出る（取れなかった星は薄く）
    var starHtml = '';
    // 星の枠（薄い星）を先に3つ見せておき、その上に取った星が弾んで乗る（途中で「星1つ」に見えないように）
    for (var si = 0; si < 3; si++) {
      starHtml += '<span class="star-slot"><i class="' + (si < stars ? 'got' : 'miss') + '" style="animation-delay:' +
        (UI_FX.RESULT_STAR_START_MS + si * UI_FX.RESULT_STAR_STEP_MS) + 'ms">' + (si < stars ? '★' : '☆') + '</i></span>';
    }
    var lines = '<div><span class="stars" aria-label="星' + stars + 'つ">' + starHtml + '</span>' +
      (info.isNew ? '<span class="new-badge">NEW</span>' : '') + '</div>' +
      '<p>ランク <b class="rank-' + info.rank + '">' + info.rank + '</b> ／ 手数 <b>' + info.moves + '</b> / 最短 ' + g.puzzle.opt + '</p>';
    var extra = [];
    if (g.undoCount) extra.push('戻し ' + g.undoCount + '回');
    if (g.fallCount) extra.push('落下 ' + g.fallCount + '回');
    if (extra.length) lines += '<p class="sub">' + extra.join(' ／ ') + '</p>';
    if (info.moves === g.puzzle.opt + 1) lines += '<p class="almost">惜しい！ あと1手で S</p>';
    if (info.note) lines += '<p class="sub">' + info.note + '</p>';
    UI.setScreen('<div class="card' + (quiet ? ' no-anim' : ' rise') + '"><h2>' + esc(info.title) + '</h2>' + lines +
      '<div class="btn-col">' + info.primaryHtml + '</div><div class="btn-row">' +
      '<button type="button" data-action="retry">もう1回</button>' +
      '<button type="button" data-action="replay">最短手順を見る</button>' +
      (info.extraHtml || '') + '</div></div>', { bottom: true });
    fitBoardAboveCard();
    if (quiet) return;
    UI.announce(info.title + ' ランク' + info.rank + '、' + info.moves + '手');
    if (app.view.stamp) app.view.stamp.dockAt = app.now; // 判子は盤面の右上へ移る
    Audio.play('stars', stars, (UI_FX.RESULT_STAR_START_MS + 120) / 1000, UI_FX.RESULT_STAR_STEP_MS / 1000);
  }

  // 横持ちの小さい画面か（HUD は盤面の左右、リザルトのカードは右）。条件は CSS と同じ C.SIDE_LAYOUT_MEDIA
  var sideLayoutMql = root.matchMedia ? root.matchMedia(C.SIDE_LAYOUT_MEDIA) : null;
  function isSideLayout() { return !!(sideLayoutMql && sideLayoutMql.matches); }

  // CSS 側の条件がずれていないか確かめる（style.css はその media query の中で --side-layout: 1 にしている）
  function checkSideLayoutSync() {
    if (!sideLayoutMql) return;
    var css = root.getComputedStyle(document.documentElement).getPropertyValue('--side-layout').trim();
    if ((css === '1') !== isSideLayout()) console.warn('[layout] style.css の横持ちの条件と C.SIDE_LAYOUT_MEDIA がずれています');
  }

  // 下に出したカードにかからないよう、盤面をカードの上の空きに収め直す（なめらかに移動）。
  // 横長の小さい画面ではカードが右に出る（style.css）ので、盤面はカードの左の空きに収める
  function fitBoardAboveCard() {
    var scr = UI.screenRoot(), card = scr.querySelector('.card');
    if (!card || !app.game) return;
    var sc = Render.getScreen(), cs = root.getComputedStyle(scr);
    var padL = parseFloat(cs.paddingLeft) || 0, padT = parseFloat(cs.paddingTop) || 0;
    if (isSideLayout()) {
      Render.setHudInsets(padT * 0.5, parseFloat(cs.paddingBottom) || 8, true, padL, sc.cssW - card.offsetLeft + 8);
    } else {
      Render.setHudInsets(C.HUD_TOP_CSS_PX * 0.6, sc.cssH - card.offsetTop + 8, true, padL, parseFloat(cs.paddingRight) || 0);
    }
  }

  // ================================================================
  // 最短手順の再生
  // ================================================================
  function startReplay(puzzle, trail, onBack, label) {
    var rg = Game.create(puzzle, {
      onMove: Fx.move, onUndo: function () {}, onBump: function () {}, onFall: function () {},
      onLand: Fx.land, onClearInput: function () {}, onClearLanded: function () {}
    });
    app.replay = { game: rg, dirs: puzzle.solutionDirs, index: 0, nextAt: app.now + 500, finished: false, trail: trail, onBack: onBack };
    app.screen = 'replay';
    app.view.stamp = null;
    app.view.goalGlowStart = 0;
    app.view.hopSpin = false;
    cancelIntroDrop();
    Render.clearParticles();
    Render.setHudInsets(C.HUD_TOP_CSS_PX, C.HUD_BOTTOM_CSS_PX);
    Render.layoutBoard(puzzle.W, puzzle.H);
    UI.setScreen('');
    UI.setHud('<div class="hud-top"><div class="hud-row1"><span class="hud-title">' + esc(label || '最短手順') + '（' + puzzle.opt + '手）</span></div>' +
      '<div class="hint" id="replayHint">タップ / キーで早送り</div></div><div class="hud-bottom">' +
      '<button type="button" data-action="replayAdvance">早送り</button></div>');
    measureHud(); // 横長の画面では HUD が左右に並ぶので、実際の位置で盤面を置き直す
  }

  function updateReplay(now) {
    var r = app.replay;
    Game.update(r.game, now);
    if (r.finished || now < r.nextAt) return;
    if (r.index < r.dirs.length) {
      Game.doRoll(r.game, r.dirs[r.index++], now);
      r.nextAt = now + C.REPLAY_STEP_MS;
    } else if (!Game.isAnimating(r.game, now)) {
      finishReplay(now);
    }
  }

  function finishReplay(now) {
    var r = app.replay;
    r.finished = true;
    app.view.goalGlowStart = now;
    var hint = document.getElementById('replayHint');
    UI.setText(hint, 'もう一度タップ / キーで戻る');
    var btn = UI.hudRoot().querySelector('[data-action="replayAdvance"]');
    if (btn) btn.textContent = '戻る';
  }

  function replayAdvance() {
    var r = app.replay;
    if (!r) return;
    if (!r.finished) {
      Game.applyInstant(r.game, r.dirs.slice(r.index));
      r.index = r.dirs.length;
      r.game.die.landAt = app.now;
      finishReplay(app.now);
      return;
    }
    app.replay = null;
    r.onBack();
  }

  // ================================================================
  // カウントダウン（3,2,1）
  // ================================================================
  function startCountdown(onDone) {
    app.screen = 'countdown';
    app.countdown = { msLeft: C.COUNTDOWN_STEP_MS * 3, onDone: onDone, shown: -1 };
    UI.setHud('');
    UI.setScreen('<div class="big-count" id="countNum">3</div>');
  }

  function updateCountdown(dt) {
    var cd = app.countdown;
    cd.msLeft -= dt;
    var n = Math.ceil(cd.msLeft / C.COUNTDOWN_STEP_MS);
    if (n !== cd.shown && n > 0) {
      cd.shown = n;
      var el = document.getElementById('countNum');
      UI.setText(el, String(n));
      UI.restartAnim(el, 'pop'); // 数字ごとにポンと出る
      Audio.play('countdown', false);
    }
    if (cd.msLeft <= 0) {
      app.countdown = null;
      Audio.play('countdown', true);
      cd.onDone();
    }
  }

  // ================================================================
  // モード
  // ================================================================
  var Modes = {};

  Modes.stage = function (n) {
    return {
      name: 'stage', guideAllowed: true, hideOnPause: false,
      title: function () { return 'ステージ ' + n + '「' + (app.game.puzzle.name || '') + '」'; },
      hint: function () { return app.game.puzzle.hint; },
      onClearDone: function (g, rank, moves) {
        var st = save.stages(), prev = st.records[n];
        var isNew = !prev || Rules.betterRank(prev.rank, rank) !== prev.rank || moves < prev.best;
        st.records[n] = { rank: Rules.betterRank(prev && prev.rank, rank), best: prev ? Math.min(prev.best, moves) : moves };
        Storage.save('stages', st);
        var hasNext = n < C.STAGE_COUNT;
        showResultCard({
          title: 'ステージ ' + n + ' クリア！', rank: rank, moves: moves, isNew: isNew,
          primaryHtml: hasNext ? '<button type="button" class="primary" data-action="nextStage">次へ</button>'
            : '<button type="button" class="primary" data-action="stageSelect">ステージ選択へ</button>',
          extraHtml: '<button type="button" data-action="stageSelect">メニュー</button>'
        });
        app.resultPrimary = hasNext ? function () { startStage(n + 1); } : showStageSelect;
        app.resultRetry = function () { startStage(n); };
      }
    };
  };

  // beginner=true: ステージ C.DAILY_BEGINNER_UNTIL_STAGE をまだクリアしていない人。ガイド ON＋一言ヒントで始める
  Modes.daily = function (dateStr, beginner) {
    return {
      name: 'daily', guideAllowed: true, hideOnPause: false, dateStr: dateStr, beginner: !!beginner,
      title: function () { return '今日の配達 ' + dailyLabel(dateStr); },
      hint: function () { return beginner ? C.DAILY_BEGINNER_HINT : ''; },
      hudButtonsHtml: function () { return hudButton('giveUp', '答え<small>を見る</small>', ' id="hudGiveUp"'); },
      giveUp: function () {
        if (!app.game || app.game.cleared) return; // クリアの手を入れた後（演出中）は押せない
        if (!confirmTwice('giveUp', document.getElementById('hudGiveUp'), '本当に？<small>もう1回で見る</small>')) return; // 押し間違い防止に2回押し
        var d = save.daily();
        var h = d.history[dateStr] || {};
        if (!h.firstRank) { h.gaveUp = true; d.history[dateStr] = h; Storage.save('daily', d); }
        var puzzle = app.game.puzzle, trail = app.game.trail.slice(), mode = this;
        startReplay(puzzle, trail, function () {
          startPuzzle(puzzle, mode);
          app.guideOn = dailyGuideDefault(beginner);
          refreshGuideButton();
        }, '答え');
      },
      onClearDone: function (g, rank, moves) {
        var res = recordDaily(dateStr, rank, moves);
        var shareText = 'ころころダイス便 今日の配達 ' + dailyLabel(dateStr) + ' ランク' + rank + ' ' + moves + '手/最短' + g.puzzle.opt + '手';
        showResultCard({
          title: '今日の配達 ' + dailyLabel(dateStr), rank: rank, moves: moves, isNew: res.isNew,
          note: (res.reference ? '答えを見たので参考記録です。' : '') + '連続 ' + res.streak + '日（S 連続 ' + res.sStreak + '日）／ 次の問題まで ' + timeToTomorrow(),
          primaryHtml: '<button type="button" class="primary" data-action="toTitle">タイトルへ</button>',
          extraHtml: res.reference ? '' : '<button type="button" data-action="copyDaily">結果をコピー</button>'
        });
        app.dailyShareText = shareText;
        app.resultPrimary = showTitle;
        app.resultRetry = function () { startDailyPuzzle(dateStr); };
      }
    };
  };

  // 今日の配達の記録（初回ランク・最高ランク・連続日数）
  function recordDaily(dateStr, rank, moves) {
    var d = save.daily();
    var h = d.history[dateStr] || {};
    var out = { isNew: false, reference: false, streak: d.streak || 0, sStreak: d.sStreak || 0 };
    if (h.gaveUp && !h.firstRank) {
      out.reference = true;
      out.streak = currentStreak(d, dateStr);
      return out;
    }
    if (!h.firstRank) {
      h.firstRank = rank;
      d.streak = d.lastDate === addDays(dateStr, -1) ? (d.streak || 0) + 1 : (d.lastDate === dateStr ? d.streak : 1);
      d.lastDate = dateStr;
    }
    out.isNew = !h.bestRank || Rules.betterRank(h.bestRank, rank) !== h.bestRank || moves < h.bestMoves;
    h.bestRank = Rules.betterRank(h.bestRank, rank);
    h.bestMoves = h.bestMoves ? Math.min(h.bestMoves, moves) : moves;
    if (rank === 'S' && d.lastSDate !== dateStr) {
      d.sStreak = d.lastSDate === addDays(dateStr, -1) ? (d.sStreak || 0) + 1 : 1;
      d.lastSDate = dateStr;
    }
    d.history[dateStr] = h;
    // 直近 DAILY_HISTORY_DAYS 日分だけ残す
    var limit = addDays(dateStr, -C.DAILY_HISTORY_DAYS);
    Object.keys(d.history).forEach(function (k) { if (k < limit) delete d.history[k]; });
    Storage.save('daily', d);
    out.streak = d.streak; out.sStreak = d.lastSDate === dateStr ? d.sStreak : 0;
    return out;
  }

  // 初めての人か（ステージ C.DAILY_BEGINNER_UNTIL_STAGE をまだクリアしていない）
  function isDailyBeginner() { return !save.stages().records[C.DAILY_BEGINNER_UNTIL_STAGE]; }
  // 初めての人は、保存した設定は変えずに、この1問だけガイド ON で始める
  function dailyGuideDefault(beginner) { return beginner ? true : !!app.settings.guide; }

  function startDailyPuzzle(dateStr) {
    var beginner = isDailyBeginner();
    app.guideOn = dailyGuideDefault(beginner);
    startPuzzle(G.getDailyPuzzle(dateStr), Modes.daily(dateStr, beginner));
  }

  // ---- タイムアタック ----
  Modes.ta = function () {
    var ta = {
      timeLeftMs: C.TA_DURATION_SEC * 1000, solved: 0, score: 0, sStreak: 0, maxStreak: 0, sCount: 0,
      problemIndex: 0, seedBase: 'dd-' + C.GENERATOR_VERSION + '-ta-' + Date.now(), next: null, nextTimer: 0, lastWarnSec: -1, ended: false
    };
    var els = {};
    function gen(index, solved) {
      var params = G.taParams(solved);
      var p = G.generatePuzzle(ta.seedBase + '-' + index, params);
      p.taParams = params;
      return p;
    }
    function prefetch() {
      clearTimeout(ta.nextTimer);
      var idx = ta.problemIndex + 1, solvedIfClear = ta.solved + 1;
      ta.nextTimer = setTimeout(function () { ta.next = { index: idx, puzzle: gen(idx, solvedIfClear) }; }, 0);
    }
    function nextPuzzle() {
      ta.problemIndex++;
      var want = G.taParams(ta.solved);
      var p = (ta.next && ta.next.index === ta.problemIndex && ta.next.puzzle.taParams === want) ? ta.next.puzzle : gen(ta.problemIndex, ta.solved);
      ta.next = null;
      startPuzzle(p, mode);
      prefetch();
    }
    function end() {
      if (ta.ended) return;
      ta.ended = true;
      clearTimeout(ta.nextTimer);
      Audio.play('whistle');
      showTaResult(ta);
    }
    var mode = {
      name: 'ta', guideAllowed: true, hideOnPause: true, state: ta,
      // 題名の代わりに、1段目へ残り時間と「解いた数・得点」を置く（札の段を減らして盤面を大きく）
      title: function () { return ''; },
      hint: function () { return ''; },
      hudRow1Html: function () {
        return '<span class="hud-time" id="taTime" aria-label="残り時間"></span>' +
          '<span class="hud-stat hud-score"><b id="taSolved">' + ta.solved + '</b>問 <span class="dot">・</span><b id="taScore">' + ta.score + '</b>点</span>';
      },
      hudButtonsHtml: function () { return hudButton('skip', 'スキップ<small>−' + C.TA_SKIP_PENALTY_SEC + '秒</small>', ' id="hudSkip"'); },
      bindHud: function (r) { els.time = r.querySelector('#taTime'); els.skip = r.querySelector('#hudSkip'); },
      updateHud: function () {
        var sec = Math.ceil(ta.timeLeftMs / 1000);
        UI.setText(els.time, UI.formatClock(sec));
        if (els.time) els.time.classList.toggle('warn', sec <= C.TA_WARNING_SEC);
      },
      update: function (dt) {
        // クリアの手を入れてから（着地前も含めて）演出が終わるまでは時間を止める
        if (app.screen !== 'play' || app.paused || app.clearSeq || (app.game && app.game.cleared)) return;
        ta.timeLeftMs -= dt;
        var sec = Math.ceil(ta.timeLeftMs / 1000);
        if (sec <= C.TA_WARNING_SEC && sec > 0 && sec !== ta.lastWarnSec) {
          ta.lastWarnSec = sec;
          Audio.play('tick', sec);
          UI.restartAnim(els.time, 'beat'); // 1秒ごとに残り時間がドクンと脈打つ（点滅はしない）
        }
        if (ta.timeLeftMs <= 0) { ta.timeLeftMs = 0; end(); }
      },
      skip: function () {
        if (ta.ended || app.clearSeq || (app.game && app.game.cleared)) return; // クリアの手を入れた後は取り消さない
        if (!confirmTwice('skip', els.skip, '本当に？<small>−' + C.TA_SKIP_PENALTY_SEC + '秒</small>')) return;
        ta.timeLeftMs -= C.TA_SKIP_PENALTY_SEC * 1000;
        ta.sStreak = 0;
        if (ta.timeLeftMs <= 0) { ta.timeLeftMs = 0; end(); return; }
        nextPuzzle();
      },
      onClearDone: function (g, rank) {
        ta.solved++;
        ta.sStreak = rank === 'S' ? ta.sStreak + 1 : 0;
        ta.maxStreak = Math.max(ta.maxStreak, ta.sStreak);
        if (rank === 'S') ta.sCount++;
        var pts = Rules.taPoints(g.puzzle.opt, rank, ta.sStreak);
        ta.score += pts;
        var bonus = Rules.taBonusSec(rank);
        ta.timeLeftMs += bonus * 1000;
        UI.toast('+' + pts + '点' + (bonus ? '　+' + bonus + '秒' : ''), 900);
        nextPuzzle();
      },
      onLeave: function () { clearTimeout(ta.nextTimer); },
      begin: function () { startPuzzle(gen(0, 0), mode); prefetch(); }
    };
    return mode;
  };

  function startTimeAttack() {
    app.guideOn = !!app.settings.guide;
    var mode = Modes.ta();
    app.mode = mode;
    startCountdown(function () { mode.begin(); });
  }

  function showTaResult(ta) {
    app.screen = 'taResult';
    lockConfirmInput();
    app.game = null;
    UI.setHud('');
    var rec = save.ta();
    var isNew = ta.score > rec.best;
    var diff = rec.last !== null && rec.last !== undefined ? ta.score - rec.last : null;
    rec.best = Math.max(rec.best, ta.score);
    rec.bestCount = Math.max(rec.bestCount, ta.solved);
    rec.last = ta.score;
    Storage.save('timeAttack', rec);
    UI.setScreen('<div class="card rise"><h2>タイムアップ！</h2>' +
      '<div class="rank-big">' + ta.score + '<small style="font-size:0.4em">点</small>' + (isNew ? '<span class="new-badge">NEW</span>' : '') + '</div>' +
      (diff !== null ? '<p class="sub">前回より ' + (diff >= 0 ? '+' : '') + diff + '点</p>' : '') +
      '<p>解いた問題 <b>' + ta.solved + '</b> ／ S <b>' + ta.sCount + '</b> ／ 最大 S 連続 <b>' + ta.maxStreak + '</b></p>' +
      '<p class="sub">ハイスコア ' + rec.best + '点 ／ 最多 ' + rec.bestCount + '問</p>' +
      '<div class="btn-col"><button type="button" class="primary" data-action="timeAttack">もう1回</button>' +
      '<button type="button" data-action="toTitle">タイトルへ</button></div></div>');
    app.resultPrimary = startTimeAttack;
    UI.announce('タイムアップ。' + ta.score + '点');
  }

  // ================================================================
  // 入力の振り分け
  // ================================================================
  var LOCKABLE = { confirm: true, tap: true, anykey: true };

  function onInput(action, arg) {
    // 入力の時刻はイベントの瞬間に合わせる（rAF が遅れても入力が詰まらないように）
    syncNow();
    // 手動コピーの枠が出ている間は、うしろの画面を動かさない。Esc は枠を閉じ、ほかのキーは捨てる
    if (UI.hasManualCopy()) {
      if (action === 'pause') UI.closeManualCopy();
      return action !== 'hover'; // マウスの移動は捨てるだけ（既定の動きを止める必要はない）
    }
    if (action === 'mute') { toggleMute(); return true; }
    if (action === 'hover') app.hoverPos = arg; // サイコロが動いた後にも光る枠を選び直せるよう、位置を覚えておく
    // 画面が変わった直後の Enter・Space・タップは捨てる（前の画面での連打が効かないように）
    if (LOCKABLE[action] && isConfirmLocked()) return true;
    switch (app.screen) {
      case 'play': return onPlayInput(action, arg);
      case 'result':
        if (action === 'confirm' && app.resultPrimary) { app.resultPrimary(); return true; }
        if (action === 'roll') return moveMenuFocus(arg);
        return false;
      case 'taResult':
        if (action === 'confirm') { startTimeAttack(); return true; }
        if (action === 'roll') return moveMenuFocus(arg);
        return false;
      case 'replay':
        if (action === 'hover') return false;
        if (action === 'pause' || action === 'confirm' || action === 'roll' || action === 'tap' || action === 'anykey' ||
          action === 'undo' || action === 'reset' || action === 'guide') { replayAdvance(); return true; }
        return false;
      case 'stageSelect':
        if (action === 'roll') { moveStageFocus(arg); return true; }
        if (action === 'pause') { showTitle(); return true; }
        return false;
      default:
        if (DD.VsUI && DD.VsUI.onInput && DD.VsUI.onInput(action, arg)) return true;
        if (action === 'roll') return moveMenuFocus(arg);
        return false;
    }
  }

  // メニュー（タイトル・リザルトなど）で、矢印キーでボタンを順に移る（↑←: 前、↓→: 次）
  function moveMenuFocus(dir) {
    if (app.screen === 'play' || app.screen === 'countdown') return false;
    var all = UI.screenRoot().querySelectorAll('button:not([disabled])');
    var btns = Array.prototype.filter.call(all, function (b) { return b.offsetParent !== null; });
    if (!btns.length) return false;
    var cur = btns.indexOf(document.activeElement);
    var step = dir === 0 || dir === 3 ? -1 : 1;
    var next = cur < 0 ? 0 : (cur + step + btns.length) % btns.length;
    btns[next].focus({ preventScroll: false });
    return true;
  }

  function onPlayInput(action, arg) {
    var g = app.game;
    if (app.paused) {
      if (action === 'pause') { resume(); return true; }
      return false;
    }
    switch (action) {
      case 'roll': Game.requestRoll(g, arg, app.now); return true;
      case 'undo': tryUndo(); return true;
      case 'reset': resetPuzzle(); return true;
      case 'guide': toggleGuide(); return true;
      case 'pause': pause(); return true;
      case 'tap': {
        // サイコロ本体をタップしたときは転がさず、小さく首を振って「ここじゃないよ」と返す
        // （screenToCell が先にサイコロの外形で当たりを取るので、北どなりのマスの下半分もここに入る）
        if (Render.hitsDie(arg.x, arg.y, g.die)) { Fx.tapDie(g, app.now); return true; }
        var d = Game.dirToAdjacent(g, Render.screenToCell(arg.x, arg.y, g.die));
        if (d >= 0) Game.requestRoll(g, d, app.now);
        return true;
      }
      case 'hover': refreshHover(); return true;
      default: return false;
    }
  }

  // HTML のボタン（data-action）
  var ACTIONS = {
    mute: toggleMute,
    toggleBgm: toggleBgm,
    toTitle: function () {
      if (app.mode && app.mode.onAbort && app.screen === 'play') app.mode.onAbort();
      showTitle();
    },
    stageSelect: showStageSelect,
    playStage: function (el) { startStage(Number(el.getAttribute('data-n'))); },
    nextStage: function () { if (app.resultPrimary) app.resultPrimary(); },
    retry: function () { if (app.resultRetry) app.resultRetry(); },
    replay: function () {
      var puzzle = app.game.puzzle, trail = app.game.trail.slice();
      var info = app.lastResultInfo;
      startReplay(puzzle, trail, function () {
        Render.layoutBoard(puzzle.W, puzzle.H);
        showResultCard(info, true);
        // 判子はすでに押してあるので、最初から右上に置いた状態で出す
        app.view.stamp = { rank: info.rank, start: app.now - 2000, dockAt: app.now - 1000 };
      });
    },
    replayAdvance: replayAdvance,
    daily: function () { startDailyPuzzle(localDateStr(new Date())); },
    copyDaily: function () { copyWithFeedback(app.dailyShareText); },
    timeAttack: startTimeAttack,
    pause: togglePause,
    resume: resume,
    reset: resetPuzzle,
    undo: tryUndo,
    guide: toggleGuide,
    skip: function () { if (app.mode && app.mode.skip && !app.paused) app.mode.skip(); },
    giveUp: function () { if (app.mode && app.mode.giveUp && !app.paused) app.mode.giveUp(); }
  };
  DD.ACTIONS = ACTIONS;

  function onClick(e) {
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el || el.disabled) return;
    // 手動コピーの枠が出ている間は、Tab でうしろのボタンにフォーカスが移っても押させない
    if (UI.hasManualCopy()) return;
    var fn = ACTIONS[el.getAttribute('data-action')];
    if (!fn) return;
    syncNow();
    Audio.unlock();
    var action0 = el.getAttribute('data-action');
    // 画面が変わった直後のタップ・Enter（リザルトのカードのボタンなど）は捨てる。ミュートはいつでも押せる
    if (action0 !== 'mute' && isConfirmLocked() && el.closest('#screen')) return;
    // 一時停止中の HUD は ≡（再開）だけ押せる。CSS でも押せなくしているが、キーボードのフォーカス経由も止める
    if (app.paused && el.closest('#hud') && action0 !== 'pause') return;
    // HUD のボタンはフォーカスを外す（Space/Enter が2重に効かないように）
    if (el.closest('#hud') || el.id === 'muteBtn') el.blur();
    var action = el.getAttribute('data-action');
    fn(el, e);
    // ボタンの「ぽち」。戻す・やり直しは専用の音があり、コピーはコピー成功の音を鳴らすので除く
    if (SILENT_CLICK[action] !== true) Audio.play('click');
  }
  var SILENT_CLICK = { undo: true, reset: true, copyDaily: true, vsCopyInvite: true, vsCopyResult: true, vsRevealSkip: true };

  function copyWithFeedback(text, onManual) {
    return UI.copyText(text).then(function (res) {
      if (res === 'ok') { UI.toast('コピーしました'); Audio.play('copy'); }
      else if (onManual) onManual(text);
      else UI.showManualCopy(text);
      return res;
    });
  }
  DD.copyWithFeedback = copyWithFeedback;

  function toggleMute() {
    Audio.unlock();
    app.settings.muted = !app.settings.muted;
    Audio.setMuted(app.settings.muted);
    UI.setMuteIcon(app.settings.muted);
    refreshBgmLabels();
    Storage.save('settings', app.settings);
  }

  // ================================================================
  // ゲームループ
  // ================================================================
  var lastTs = 0;
  function frame(ts) {
    var dt = lastTs ? Math.min(C.MAX_FRAME_DT_MS, ts - lastTs) : 0;
    lastTs = ts;
    app.now = Math.max(app.now, ts);
    update(dt, app.now);
    draw(app.now);
    // BGM はカウントダウン中とタイムアタックの残りわずか（チクタク音を聞かせる）では止める
    Audio.updateBgm(app.screen !== 'countdown' && !(app.view.tension > 0));
    root.requestAnimationFrame(frame);
  }

  function update(dt, now) {
    if (app.countdown) updateCountdown(dt);
    if (app.mode && app.mode.update) app.mode.update(dt);
    if (app.screen === 'play' && app.game && !app.paused) {
      Game.update(app.game, now);
      updateIntro(now);
      updateClearSequence(now);
    }
    if (app.screen === 'play') updateHud();
    if (app.screen === 'replay' && app.replay) updateReplay(now);
    if (app.screen === 'title') updateTitleDie(now);
  }

  function draw(now) {
    var v = app.view;
    v.now = now;
    v.titleDie = null; v.puzzle = null; v.trail = null; v.solution = null; v.hoverCell = null; v.guide = false;
    v.hidden = false;
    v.menuDecor = true; // 盤面のない画面では、背景に小包がのぼっていく
    v.tension = taTension();
    if (app.screen === 'title') {
      v.titleDie = app.titleDie;
    } else if (app.screen === 'replay' && app.replay) {
      v.puzzle = app.replay.game.puzzle; v.die = app.replay.game.die;
      v.trail = app.replay.trail; v.solution = app.replay.dirs; v.stamp = null;
    } else if (app.game && (app.screen === 'play' || app.screen === 'result' || (DD.VsUI && DD.VsUI.showsBoard(app.screen)))) {
      v.puzzle = app.game.puzzle; v.die = app.game.die;
      v.hidden = app.paused && app.mode && app.mode.hideOnPause;
      v.guide = app.screen === 'play' && app.guideOn && app.mode && app.mode.guideAllowed && !app.game.cleared;
      v.hoverCell = app.screen === 'play' ? app.hoverCell : null;
      app.game.die.breathe = !app.game.cleared;
    } else if (app.screen === 'countdown') {
      v.hidden = true;
    }
    Render.drawFrame(v);
  }

  // タイムアタックの残りわずか: 0（平常）〜1（残り0秒）。画面のふちの赤みに使う
  function taTension() {
    if (app.screen !== 'play' || !app.mode || app.mode.name !== 'ta' || !app.mode.state) return 0;
    var ms = app.mode.state.timeLeftMs, warnMs = C.TA_WARNING_SEC * 1000;
    if (ms > warnMs) return 0;
    return 0.35 + 0.65 * (1 - Math.max(0, ms) / warnMs);
  }

  // ================================================================
  // 起動
  // ================================================================
  var Input = DD.Input;

  function boot() {
    UI.init();
    app.settings = save.settings();
    Audio.setMuted(app.settings.muted);
    Audio.setBgmEnabled(app.settings.bgm !== false);
    UI.setMuteIcon(app.settings.muted);

    var canvas = document.getElementById('game');
    Render.init(canvas);
    Input.attach(canvas, onInput);
    document.addEventListener('click', onClick);

    // 最初のユーザー操作で AudioContext を作る。止まっていたら（iOS の割り込みなど）操作のたびに再開を試す
    var unlock = function () { Audio.unlock(); };
    ['pointerdown', 'pointerup', 'click', 'keydown', 'touchend'].forEach(function (type) {
      root.addEventListener(type, unlock, true);
    });

    var onResize = function () {
      Render.resize();
      if (app.screen === 'play' || app.screen === 'replay') measureHud();
      else if (app.screen === 'title') measureTitleArea();
      else if (app.screen === 'result') fitBoardAboveCard();
    };
    root.addEventListener('resize', onResize);
    root.addEventListener('orientationchange', function () { setTimeout(onResize, 100); });
    // タブが隠れた・ウィンドウから離れたら、時間を計るモードは自動でポーズ。音も止める
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) autoPause();
      Audio.setPageHidden(document.hidden);
    });
    root.addEventListener('blur', autoPause);
    // iOS: 文字入力のキーボードを閉じたとき、ずれた画面を元に戻す
    document.addEventListener('focusout', function (e) {
      if (Input.isTextField(e.target)) setTimeout(function () { if (!Input.isTextField(document.activeElement)) root.scrollTo(0, 0); }, 50);
    });
    // iOS: ピンチ拡大は、文字の多い画面のカード（.card.zoomable: しくみ・比較・結果コードの入力など。vsmode.js）の上だけ許す。
    // 盤面を伴う画面（プレイ・リザルト・一時停止など）では拡大させない（拡大したままプレイに入ると戻せないことがあるため）
    document.addEventListener('gesturestart', function (e) {
      var t = e.target;
      if (!(t && t.closest && t.closest('.card.zoomable'))) e.preventDefault();
    });
    document.addEventListener('dblclick', function (e) { if (!Input.isTextField(e.target)) e.preventDefault(); });

    if (!Dice.selfCheck()) console.error('[dice] 向きの表が 3.4 の表と一致しません');
    checkSideLayoutSync();
    if (root.location && /[?&]debug/.test(root.location.search)) logHandmade();

    showTitle();
    root.requestAnimationFrame(frame);
  }

  // 開発用: 手作り面を全部 BFS して最短手数を一覧表示（URL に ?debug を付けると起動時に出る）
  function logHandmade() {
    var rows = [];
    for (var n = 1; n <= C.HANDMADE_COUNT; n++) {
      var p = G.loadHandmade(n);
      rows.push({ stage: n, name: p.name, opt: p.opt, solution: p.solutionDirs.map(function (d) { return 'NESW'.charAt(d); }).join(''),
        verified: Solver.verifySolution(p, p.solutionDirs) });
    }
    console.table(rows);
    return rows;
  }
  DD.logHandmade = logHandmade;

  // 対戦コード（vsmode.js）から使う関数
  DD.Main = {
    startPuzzle: startPuzzle, startCountdown: startCountdown, startReplay: startReplay, showTitle: showTitle,
    hudButton: hudButton, refreshGuideButton: refreshGuideButton, pause: pause,
    confirmTwice: confirmTwice, lockConfirmInput: lockConfirmInput
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
