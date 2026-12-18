/*
 * main.js — ループ・入力・一時停止・ミュート・起動
 * 画面の中身は scene-*.js、流れは app.js。
 *
 * URL の調整用パラメータ（?debug=1 を付けたときだけ有効）:
 *   ?debug=1&seed=1234&lv=5 … 連続任務をその任務番号・任務5から
 *   ?debug=1&chapter=3      … 第3章へ直接（章を解禁して始める）
 *   D キー                  … ①②の正解の札・③④の正解の人に印
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, Audio = NN.Audio, Render = NN.Render, Progress = NN.Progress;
  var S = A.SCREENS, ACT = A.ACTIONS, el = A.el;

  // ---------------------------------------------------------------
  // 一時停止・ミュート
  // ---------------------------------------------------------------
  A.setPaused = function (p) {
    if (p && !A.PAUSABLE[G.state]) return;
    G.paused = p;
    el.app.classList.toggle('paused', p);   // 場面とパネルを隠す（止めて考える抜け道をなくす。style.css）
    el.overlay.classList.toggle('hidden', !p);
  };
  function toggleMute() {
    A.save.muted = !A.save.muted;
    Audio.setMuted(A.save.muted);
    showMute();
    A.writeSave();
  }
  function showMute() {
    el.muteBtn.textContent = A.save.muted ? '音×' : '音';
    el.muteBtn.setAttribute('aria-pressed', String(A.save.muted));
  }

  // ---------------------------------------------------------------
  // 入力
  // ---------------------------------------------------------------
  // ボタンの割り当て（画面ごとに中身が変わるもの）
  ACT.answer = function (a) { var s = S[G.state]; if (s && s.answer) s.answer(+a); };
  ACT.pickConfirm = function () { var s = S[G.state]; if (s && s.confirm) s.confirm(); };

  function onPanelClick(e) {
    var t = e.target.closest('[data-act]');
    if (!t || t.disabled || G.paused) return;
    // マウス・タッチで押したボタンにはフォーカスを残さない（あとの Enter が別のボタンを押さないように）
    if (e.detail > 0 && t.blur) t.blur();
    var fn = ACT[t.getAttribute('data-act')];
    if (fn) fn(t.getAttribute('data-arg'));
  }

  function scenePos(e) {
    var r = el.scene.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function onScenePointerDown(e) {
    if (G.paused || e.button !== 0) return;   // 右クリックなどは無視
    var s = S[G.state];
    if (!s || !s.pointer) return;
    var p = scenePos(e);
    s.pointer(p.x, p.y);
  }

  function normKey(e) { return e.key.length === 1 ? e.key.toLowerCase() : e.key; }

  function onKey(e) {
    var tag = e.target && e.target.tagName;
    var k = normKey(e);
    Audio.unlock();
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if ((k === 'Enter' && tag === 'INPUT') || k === 'Escape') { e.preventDefault(); var scr = S[G.state]; if (scr && scr.key && !e.repeat) scr.key(k); }
      return;
    }
    // 押しっぱなしの繰り返しは無視（Space のスクロールやボタンの連打も起こさない）
    if (e.repeat) { if (k === 'Enter' || k === ' ' || k.indexOf('Arrow') === 0) e.preventDefault(); return; }
    if (k === 'm') { toggleMute(); return; }
    if (k === 'Escape' || k === 'p') {
      if (A.PAUSABLE[G.state] || G.paused) { setPausedToggle(); return; }
    }
    if (G.paused) {
      // Tab で選んだボタンがあれば、そのボタンに任せる
      if ((k === 'Enter' || k === ' ') && tag !== 'BUTTON') { e.preventDefault(); A.setPaused(false); }
      return;
    }
    if (k === 'd' && G.debug) { G.debugReveal = !G.debugReveal; A.applyDebugReveal(); return; }
    // フォーカス中のボタンでの Enter/Space はブラウザの click に任せる（二重に動かないように）
    if ((k === 'Enter' || k === ' ') && tag === 'BUTTON') return;
    if (k === ' ' || k.indexOf('Arrow') === 0) e.preventDefault();
    var s = S[G.state];
    if (s && s.key) s.key(k);
  }
  function setPausedToggle() { A.setPaused(!G.paused); }

  // ブラウザの「戻る」でページを離れないように、履歴に1つ足しておく（タイトルではそのまま離れてよい）
  var BACK_TO_TITLE = { FILE_SELECT: 1, ARCHIVE: 1, CODE_INPUT: 1, RIVAL_SETUP: 1, HANDOFF: 1, RIVAL_RESULT: 1, DAILY_RESULT: 1, GAMEOVER: 1 };
  function guardBack() { try { root.history.pushState({ nanashi: 1 }, ''); } catch (e) { /* 無視 */ } }
  function onBack() {
    if (G.state === 'TITLE') { backGuarded = false; return; }
    if (BACK_TO_TITLE[G.state]) { backGuarded = false; ACT.toTitle(); return; }
    guardBack();                                  // 任務の途中は一時停止、そのほかの画面では何もしない
    if (A.PAUSABLE[G.state]) A.setPaused(true);
  }
  var backGuarded = false;
  A.onStateChange = function (s) {
    if (s === 'TITLE' || backGuarded) return;
    backGuarded = true;
    guardBack();
  };

  // ---------------------------------------------------------------
  // ループ
  // ---------------------------------------------------------------
  var lastTs = 0;
  function frame(ts) {
    var dt = lastTs ? Math.min(C.MAX_DT, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    G.clock += dt;
    if (!G.paused) update(dt);
    Render.draw(G, G.clock);
    root.requestAnimationFrame(frame);
  }

  function update(dt) {
    G.stateTime += dt;
    if (G.wait) {
      G.wait.t -= dt;
      if (G.wait.t <= 0) { var fn = G.wait.fn; G.wait = null; fn(); }
    }
    var s = S[G.state];
    if (s && s.update) s.update(dt);
  }

  // ---------------------------------------------------------------
  // 起動
  // ---------------------------------------------------------------
  function readDebugParams() {
    try {
      var q = new URLSearchParams(root.location.search);
      if (q.get('debug') !== '1') return;
      G.debug = true;
      if (q.has('seed')) {
        G.debugStart = { seed: (parseInt(q.get('seed'), 10) || 0) % 10000, lv: Math.max(1, parseInt(q.get('lv'), 10) || 1) };
      }
      if (q.has('chapter')) G.debugChapter = Math.max(1, Math.min(NN.Story.CHAPTERS.length, parseInt(q.get('chapter'), 10) || 1)) - 1;
    } catch (e) { /* 無視 */ }
  }

  function boot() {
    ['app', 'panel', 'scene', 'hudMission', 'hudNo', 'hudSteps', 'hudEyes', 'hudScore', 'timerFill', 'overlay', 'muteBtn', 'pauseBtn'].forEach(function (id) { el[id] = A.$(id); });
    el.app.style.setProperty('--nega-sec', C.NEGA_FLIP_SEC + 's');
    var storage = A.storage();
    A.canSave = !!storage && Progress.canStore(storage);
    A.save = storage ? Progress.load(storage) : Progress.defaultSave();
    Audio.setMuted(A.save.muted);
    showMute();
    readDebugParams();

    Render.init(el.scene);
    el.panel.addEventListener('click', onPanelClick);
    el.overlay.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act]');
      if (!t) return;
      if (t.getAttribute('data-act') === 'resume') A.setPaused(false);
      else if (t.getAttribute('data-act') === 'toTitle') ACT.toTitle();
    });
    el.scene.addEventListener('pointerdown', onScenePointerDown);
    el.muteBtn.addEventListener('click', function () { Audio.unlock(); toggleMute(); el.muteBtn.blur(); });
    el.pauseBtn.addEventListener('click', function () { A.setPaused(!G.paused); el.pauseBtn.blur(); });
    // 音の解錠。iOS などは指を離したときでないと始められないことがあるので、いくつかの操作で試す
    ['pointerdown', 'pointerup', 'touchend', 'click'].forEach(function (ev) { document.addEventListener(ev, function () { Audio.unlock(); }, true); });
    root.addEventListener('popstate', onBack);
    document.addEventListener('keydown', onKey);
    document.addEventListener('contextmenu', function (e) { if (!(e.target && e.target.tagName === 'TEXTAREA')) e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) A.setPaused(true); else Audio.wake(); });
    root.addEventListener('resize', Render.resize);
    if (root.ResizeObserver) new root.ResizeObserver(function () { Render.resize(); }).observe(el.scene);

    // 確認・調整用（ブラウザのコンソールや自動確認から中身を見る）
    NN.debug = { G: G, A: A, step: function (sec) { for (var t = 0; t < sec; t += 0.05) update(0.05); } };

    if (G.debugChapter !== undefined) {
      for (var i = 0; i <= G.debugChapter; i++) A.save.chapters[i].unlocked = true;
      if (!A.save.codename) A.save.codename = C.CODENAMES[0];
      A.save.prologueSeen = true;
      A.startStory(G.debugChapter, true);
    } else if (!A.save.prologueSeen) A.setState('PROLOGUE');
    else A.setState('TITLE');
    root.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
