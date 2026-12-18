/* main.js — 画面の移り変わり（title → ready → play ⇔ pause → ending → result）とループ */
(function (root) {
  'use strict';
  var KI = root.KI, C = KI.C, Sim = KI.Sim, Cpu = KI.Cpu, Render = KI.Render, Audio = KI.Audio, Input = KI.Input, NAME = KI.Frog.NAME;
  var TICK = 1 / 60, MAX_DT = 0.1, ENDING_SECONDS = 2.2, SAVE_KEY = 'kaeru-ido', NO_INPUT = [0, 0];
  var MODES = {
    coop2: { mode: 0, cpu: false, label: 'ふたりで協力' }, versus2: { mode: 1, cpu: false, label: 'ふたりで対戦' },
    coopCpu: { mode: 0, cpu: true, label: 'CPUと協力' }, versusCpu: { mode: 1, cpu: true, label: 'CPUと対戦' },
    hands: { mode: 0, cpu: false, label: '両手で2匹' }
  };

  var save = loadSave(), $ = function (id) { return document.getElementById(id); };
  var G = {
    phase: 'title', s: null, alpha: 0, acc: 0, cpus: [null, null], play: 'coop2', solo: false, touch: false,
    wellType: 'std', seed: C.STANDARD_SEED, best: 0, timer: 0, resultAt: 0, resumeTo: 'play'
  };
  var events = [], inputs = [0, 0];

  // ---- 保存 ----
  function loadSave() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { /* 使えない環境では記録なし */ }
    d = d && typeof d === 'object' ? d : {};
    if (!d.best || typeof d.best !== 'object') d.best = {};
    return d;
  }
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } }
  function bestOf() { return G.wellType === 'std' && MODES[G.play].mode === 0 ? save.best[G.play] || { h: 0, t: 0 } : null; }

  // ---- 試合の開始 ----
  function newSeed() { return 1 + Math.floor(Math.random() * 9999); }
  function setGame(mode, seed, cpu0, cpu1) {
    G.s = Sim.createGame({ seed: seed, mode: mode });
    G.cpus = [cpu0 ? Cpu.create(0, newSeed()) : null, cpu1 ? Cpu.create(1, newSeed()) : null];
    G.acc = 0; G.alpha = 0; Input.clear(); Audio.charge(-1); Render.reset(G.s);
  }
  function startGame(play) {
    G.play = play || G.play;
    var m = MODES[G.play];
    G.solo = m.cpu; G.best = bestOf() ? bestOf().h : 0;
    setGame(m.mode, G.seed, false, m.cpu);
    G.phase = 'ready'; G.timer = C.READY_SECONDS;
    show(''); Audio.play('start');
  }
  function toTitle() {
    G.phase = 'title'; G.solo = false; G.best = 0;
    setGame(0, newSeed(), true, true);       // 後ろでは CPU どうしが登っている
    showTitle();
  }
  function pause() {
    if (G.phase !== 'play' && G.phase !== 'ready') return;
    G.resumeTo = G.phase; G.phase = 'pause'; Input.cancelAll(); Audio.charge(-1);
    show('<div class="panel small"><h2>ひとやすみ</h2>' + btn('resume', 'つづける', 'main') + btn('retry', 'はじめから') + btn('title', 'タイトルへ') + '</div>');
  }
  function resume() { G.phase = G.resumeTo; show(''); }

  // ---- 画面（HTML）----
  function btn(act, label, cls, sub) { return '<button type="button" class="btn ' + (cls || '') + '" data-act="' + act + '">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</button>'; }
  function show(html) {
    $('screen').innerHTML = html; $('screen').className = html ? 'on' : '';
    $('hud').className = G.phase === 'title' || G.phase === 'result' ? 'off' : '';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function recordLine() {
    var b = save.best.coop2;
    return !b || !b.h ? '' : '<p class="note">ふたりの自己ベスト：' + (b.t ? (b.t / 60).toFixed(1) + '秒で脱出' : (b.h / 100).toFixed(1) + 'm') + '</p>';
  }
  function showTitle() {
    var rand = G.wellType === 'rand';
    show('<div class="panel title"><h1>井の中かえる</h1><p class="lead">ロープでつながった2匹で、井戸の外へ！ ボタンは1人1つ</p>' +
      '<div class="howto"><figure><canvas></canvas><figcaption>上のかえるが<br>長押し→はなす</figcaption></figure><figure><canvas></canvas><figcaption>下も同時に押すと<br>高く飛ぶ</figcaption></figure><figure><canvas></canvas><figcaption>輪が重なったら<br>押す（緑の苔はすべる）</figcaption></figure></div>' +
      '<div class="modes">' + btn('play:coop2', 'ふたりで協力', 'main', '120秒で脱出') + btn('play:versus2', 'ふたりで対戦', 'main vs', '蛍を集める 90秒') + '</div>' +
      '<div class="solo"><span>ひとりで</span>' + btn('play:coopCpu', '協力', '', 'CPUと') + btn('play:versusCpu', '対戦', '', 'CPUと') + btn('play:hands', '両手', '', '2匹とも') + '</div>' +
      '<div class="well">' + btn('well:std', 'いつもの井戸', rand ? 'tab' : 'tab on') + btn('well:rand', 'おまかせ', rand ? 'tab on' : 'tab') +
      (rand ? '<label>番号 <input id="seed" type="number" inputmode="numeric" min="1" max="999999" value="' + G.seed + '"></label>' : '') + '</div>' +
      '<p class="note">' + (G.touch ? '画面の左半分＝あまがえる　右半分＝ひきがえる' : '左：F（A）　右：J（←）　Esc 休む　M 音') + '</p>' + recordLine() + '</div>');
    var cs = $('screen').querySelectorAll('.howto canvas');
    for (var i = 0; i < cs.length; i++) Render.drawHowto(cs[i], i);
  }

  function finish() {
    var s = G.s, b = bestOf(), news = false;
    if (b) {
      var clear = s.over === KI.OVER.EXIT;
      news = clear ? !b.t || s.tick < b.t : s.maxY > b.h;
      if (news) { save.best[G.play] = { h: Math.max(b.h, s.maxY), t: clear ? s.tick : b.t }; writeSave(); }
    }
    G.phase = 'result'; G.resultAt = performance.now(); Input.clear();
    show(s.mode ? versusResult(s) : coopResult(s, news, b));
  }
  function rows(list) {
    return '<table><tr><th>' + NAME[0] + '</th><th></th><th>' + NAME[1] + '</th></tr>' + list.map(function (r) { return '<tr><td>' + r[1][0] + '</td><th>' + r[0] + '</th><td>' + r[1][1] + '</td></tr>'; }).join('') + '</table>';
  }
  function coopResult(s, news, old) {
    var ok = s.over === KI.OVER.EXIT, stars = !ok ? 0 : s.tick <= C.STAR3_TICKS ? 3 : s.tick <= C.STAR2_TICKS ? 2 : 1;
    var head = ok ? '脱出！ ' + (s.tick / 60).toFixed(1) + '秒' : 'あと ' + ((C.WELL_HEIGHT - s.maxY) / 100).toFixed(1) + 'm！';
    var line = ok ? '<div class="stars">' + '★★★'.slice(0, stars) + '<i>' + '★★★'.slice(stars) + '</i></div>' : '<p class="lead">' + (s.maxY / 100).toFixed(1) + 'm まで登った</p>';
    var record = news ? '<p class="new">自己ベスト！</p>' : old && old.t ? '<p class="note">自己ベスト ' + (old.t / 60).toFixed(1) + '秒</p>' : '';
    return resultPanel(head, line + record + '<p class="lead">せーの ' + s.syncOk + '回　ずれた ' + s.syncOff + '回</p>' +
      rows([['どぼんの原因', s.dobon], ['べちっ', s.bonk], ['すべった', s.slide], ['ずるっ（支えた）', s.jerk]]) + '<p class="note">' + blame(s) + '</p>');
  }
  // なすりつけ合い用のひとこと
  function blame(s) {
    var m = [0, 1].map(function (i) { return s.dobon[i] * 3 + s.bonk[i] + s.slide[i]; });
    if (m[0] + m[1] === 0) return 'ふたりとも、もんくなし！';
    if (m[0] === m[1]) return '足を引っぱったのは…ふたりとも！';
    return '足を引っぱったのは…' + NAME[m[0] > m[1] ? 0 : 1] + '！';
  }
  function versusResult(s) {
    var a = s.score[0], b = s.score[1], win = a === b ? '引き分け！' : NAME[a > b ? 0 : 1] + 'の勝ち！';
    return resultPanel(win, '<div class="score"><span>' + NAME[0] + '</span><b>' + a + ' ― ' + b + '</b><span>' + NAME[1] + '</span></div>' +
      (s.exitBy >= 0 ? '<p class="note">' + NAME[s.exitBy] + 'が脱出（＋' + C.EXIT_POINTS + '点）</p>' : '') +
      rows([['相手を苔に投げた', s.mossThrow], ['自分も落ちた', s.jerk], ['どぼんの原因', s.dobon]]));
  }
  function resultPanel(head, body) {
    return '<div class="panel result"><h2>' + head + '</h2>' + body + btn('retry', 'もう1回！', 'main', G.touch ? '画面のどこでも' : 'どちらのボタンでも') +
      '<div class="row">' + btn('newwell', '別の井戸') + btn('title', 'タイトルへ') + '</div><p class="note">' + MODES[G.play].label + '・' + (G.wellType === 'std' ? 'いつもの井戸' : '井戸の番号 ' + G.seed) + '</p></div>';
  }

  // ---- ボタンの受け付け ----
  function readSeed() { var el = $('seed'), v = el ? Math.floor(+el.value) : 0; if (v >= 1 && v <= 999999) G.seed = v; }
  function act(name) {
    var p = name.split(':');
    readSeed();
    if (p[0] === 'play') startGame(p[1]);
    else if (p[0] === 'well') { G.wellType = p[1]; G.seed = p[1] === 'std' ? C.STANDARD_SEED : newSeed(); showTitle(); }
    else if (p[0] === 'resume') resume();
    else if (p[0] === 'title') toTitle();
    else if (p[0] === 'newwell') { if (!resultLocked()) { G.wellType = 'rand'; G.seed = newSeed(); startGame(); } }
    else if (p[0] === 'retry') { if (G.phase === 'pause' || !resultLocked()) startGame(); }
  }
  function resultLocked() { return performance.now() - G.resultAt < C.RESULT_LOCK_MS; }
  function toggleMute() { Audio.setMuted(!Audio.isMuted()); save.muted = Audio.isMuted(); writeSave(); paintMute(); }
  function paintMute() { $('mute').textContent = Audio.isMuted() ? '×' : '♪'; $('mute').classList.toggle('dim', Audio.isMuted()); }

  function routeKey(code) {
    var left = code === 'KeyF' || code === 'KeyA', right = code === 'KeyJ' || code === 'ArrowLeft';
    if (G.phase === 'title' || G.phase === 'pause') return -1;
    if (G.solo) return left || right || code === 'Space' ? 0 : -1;
    return left ? 0 : right ? 1 : -1;
  }
  function routePointer(x) {
    if (G.phase !== 'play' && G.phase !== 'ready') return -1;
    return G.solo || x < root.innerWidth / 2 ? 0 : 1;
  }
  // true を返すと、ゲームの入力にはしない
  function onKey(code, e) {
    Audio.unlock();
    if (code === 'KeyM') { toggleMute(); return true; }
    if (code === 'Escape') { if (G.phase === 'pause') resume(); else pause(); return true; }
    if (G.phase === 'result') {
      var onBtn = e.target && e.target.tagName === 'BUTTON';
      if (routeKey(code) >= 0 || (!onBtn && (code === 'Enter' || code === 'Space'))) { if (!(onBtn && code === 'Space')) act('retry'); return !(onBtn && code === 'Space'); }
    }
    return false;
  }

  // ---- 進行 ----
  function think(i, code) { return G.cpus[i] ? Cpu.think(G.cpus[i], G.s) : code; }
  function tick(s) {
    inputs[0] = think(0, Input.take(0)); inputs[1] = think(1, Input.take(1));
    Sim.step(s, inputs, events);
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      Render.onEvent(e, G);
      if (G.phase === 'title') continue;             // うしろの実演は音なし
      Audio.play(e.t === 'exit' ? 'clear' : e.t === 'stick' && e.got ? 'fly' : e.t);
    }
    events.length = 0;
  }
  function update(dt) {
    var s = G.s;
    if (G.phase === 'ready') { G.timer -= dt; Input.clear(); if (G.timer <= 0) G.phase = 'play'; return; }
    if (G.phase === 'ending') { G.timer -= dt; if (G.timer <= 0) finish(); return; }
    if (G.phase !== 'play' && G.phase !== 'title') return;
    G.acc += dt;
    for (var n = 0; G.acc >= TICK && !s.over; n++) {
      if (n >= C.MAX_TICKS_PER_FRAME) { G.acc = 0; break; }
      G.acc -= TICK; tick(s);
    }
    G.alpha = Math.min(1, G.acc / TICK);
    if (G.phase === 'title') { if (s.over) setGame(0, newSeed(), true, true); return; }
    Audio.charge(s.charging ? Sim.currentStrength(s) : -1);
    if (s.over) { G.phase = 'ending'; G.timer = ENDING_SECONDS; Audio.charge(-1); }
  }

  var last = 0;
  function frame(now) {
    var dt = Math.min(MAX_DT, (now - last) / 1000 || 0); last = now;
    update(dt);
    Render.draw(G, G.phase === 'pause' ? 0 : dt);
    requestAnimationFrame(frame);
  }

  function boot() {
    G.touch = !!(root.matchMedia && matchMedia('(pointer: coarse)').matches);
    Audio.setMuted(!!save.muted); paintMute();
    Render.init($('game'));
    Input.init($('game'), { routeKey: routeKey, routePointer: routePointer, key: onKey });
    root.addEventListener('pointerdown', function (e) { Audio.unlock(); G.touch = e.pointerType === 'touch'; }, true);
    root.addEventListener('pointerup', Audio.unlock, true);       // iOS は指を離したときに音が始まる
    root.addEventListener('resize', Render.resize);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { Input.cancelAll(); pause(); } });
    $('screen').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (b) act(b.getAttribute('data-act'));
      else if (G.phase === 'result') act('retry');
    });
    $('pause').addEventListener('click', function () { if (G.phase === 'pause') resume(); else pause(); });
    $('mute').addEventListener('click', function () { Audio.unlock(); toggleMute(); this.blur(); });
    toTitle();
    requestAnimationFrame(frame);
  }
  KI.App = { G: G };       // 動作確認用
  boot();
})(window);
