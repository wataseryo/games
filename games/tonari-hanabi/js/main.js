/*
 * main.js — 起動・ループ・画面の切り替え・操作の受け取り。
 *
 * 画面（app.screen）: title / solo / map / stages / howto / records / look / settings / talk / show … メニュー（screens.js）
 *                     playing / paused / over … 試合（app.practice があれば練習）
 *                     net…  … 離れた友達と（netscreens.js。流れは online.js）。netMenu は試合中の Esc（試合は止まらない）
 * 遊び（app.cfg）: { type: 'versus' | 'cpu' | 'town' | 'run' | 'coop' | 'coopSolo' | 'online', level?, town?, stage? }
 */
(function (root) {
  'use strict';
  const TH = root.TH, C = TH.C, Sim = TH.Sim, Input = TH.Input, R = TH.Render, Fx = TH.Fx, Snd = TH.Audio, Music = TH.Music;
  const Save = TH.Save, Screens = TH.Screens, Lay = TH.Layout, Practice = TH.Practice, Events = TH.Events, Online = TH.Online, NetScreens = TH.NetScreens;

  // ===== 調整用の数値（秒）=====
  const TICK = 1 / C.TICK_RATE, MAX_TICKS = 5, MAX_DT = 0.1;
  const OVER_PANEL = 1.1;         // 試合が終わってから結果の札が出るまで（この間は受け付けない）
  const LOST_HINT = 0.5;          // 「あと1つで4段階だった筒」を光らせる長さ
  const SLOW_TIME = 0.6, SLOW_RATE = 0.35;   // 決着の「ゆっくり」（見た目だけ）
  const SHOW_EVERY = 0.55, MENU_EVERY = 1.3; // 試合後・メニューの花火の間隔
  const OPEN_GUARD = 0.25;        // 始まってすぐの、押しまちがいを捨てる長さ
  const CURTAIN = 0.8, COUNT_STEP = 0.5, COUNT_FROM = 3;
  const TALK_TIME = 2, TALK_LONG = 3.5;      // せりふ／手がかりや親玉の説明があるとき
  const FINALE_TIME = 20;
  const TOAST_TIME = 2.5;
  const RUMOR_AFTER = 2;                     // 同じ町で続けて負けたら、うわさを出す

  const coarse = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
  const lessMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const app = {
    save: Save.load(), screen: 'title', buttons: [], focus: 0, tall: false, calm: false, erase: 0,
    cfg: null, match: null, cpu: null, practice: null, local: [0], partner: false, foeTown: -1, foeLook: { town: -1, pattern: -1 }, lastLane: 0, toast: { text: '', left: 0 }, cameFrom: 'title',
    acc: 0, overT: 0, showT: 0, curtainT: 9, count: 0, heartT: 0,
    placed: [false, false], pop: [0, 0, 0, 0, 0, 0, 0, 0], story: Events.freshStory(),
    streakWho: 0, streak: 0, idle: false,   // idle＝窓を離れている
     resultInfo: null, talk: null, show: { t: 0, done: false, free: false },
    showKeys: !coarse
  };
  const save = app.save;

  // ---------- 設定 ----------
  function writeSave() { Save.write(save); }
  function applySettings() {
    app.calm = save.calm === null ? lessMotion : save.calm;
    Fx.calm = app.calm;
    TH.Paint.setClear(save.clear);
    Snd.setMuted(save.muted);
    Snd.setVolume(save.vol.music, save.vol.se);
  }
  function changed() { applySettings(); writeSave(); rebuild(); }
  function toggleMute() { save.muted = !save.muted; changed(); }
  function eraseAll() {
    const d = Save.fresh(), keep = { muted: 1, vol: 1, calm: 1, clear: 1, vibrate: 1, practiced: 1 };
    Object.keys(d).forEach(function (k) { if (!keep[k]) save[k] = d[k]; });
    writeSave();
  }

  // ---------- 画面の切り替え ----------
  function inPlay() { return app.screen === 'playing' || app.screen === 'netMenu'; }   // 試合が動いている画面
  function inMatch() { return inPlay() || app.screen === 'paused' || app.screen === 'over'; }
  function online() { return !!app.cfg && app.cfg.type === 'online' && Online.inMatch(); }
  function isCoop() { return !!app.match && app.match.mode === C.MODE_COOP; }
  function people() { return app.local.length; }
  // いまの場面に合った配置にする
  function place() {
    const up = R.upright();
    R.use(inMatch() ? Lay.kindOf({ coop: isCoop(), people: people(), upright: up, online: online() }) : up ? 'MP' : 'ML');
    const L = R.layout();
    app.tall = L.h > L.w;
    R.setThemes(themesNow());
  }
  function homeTheme() { return save.look.town >= 0 ? TH.TOWNS[save.look.town] : TH.HOME_TOWN; }
  function themesNow() {
    if (inMatch()) return isCoop() ? [homeTheme()] : [homeTheme(), app.foeTown >= 0 ? TH.TOWNS[app.foeTown] : online() && app.foeLook.town >= 0 ? TH.TOWNS[app.foeLook.town] : TH.HILL_TOWN];
    if (app.screen === 'talk' && app.talk.town >= 0) return [TH.TOWNS[app.talk.town]];
    if (app.screen === 'show' && Save.allTowns(save)) return TH.TOWNS;     // 合同花火大会：8町が並ぶ
    if (app.screen === 'show' || app.screen === 'talk') return [homeTheme()];
    return [homeTheme(), TH.HILL_TOWN];
  }
  // いまの試合のお囃子（協力は親玉の曲、花火めぐりは相手の町の曲）
  function tuneNow() {
    if (!app.practice && isCoop()) return app.match.stage === TH.STAGES.length - 1 ? 'general' : 'boss';
    return app.foeTown >= 0 ? TH.TOWNS[app.foeTown].id : 'river';
  }
  function rebuild() { app.buttons = Screens.build(app); app.focus = Math.min(app.focus, Math.max(0, app.buttons.length - 1)); }
  function go(screen) {
    app.screen = screen;
    app.erase = 0;
    Fx.show = !inPlay();
    place();
    rebuild();
    app.focus = Screens.focus(app);
    Input.clear();
    if (inPlay()) Music.choose(tuneNow());
    if (inPlay()) Music.set('match', app.match ? R.stageOf(app.match, isCoop()) : 0);
    else Music.set(screen === 'paused' ? 'off' : screen === 'over' ? 'off' : 'menu', 0);
  }
  const BACK = { solo: 'title', map: 'solo', howto: 'title', records: 'title', look: 'title', settings: 'title' };
  function goBack() {
    if (app.screen === 'stages') go(app.cameFrom);
    else if (app.screen === 'show') go(app.show.free ? 'look' : 'map');
    else if (BACK[app.screen]) go(BACK[app.screen]);
  }
  // 試合から抜ける
  function leave() {
    Fx.clear();
    const type = app.cfg ? app.cfg.type : 'versus', practicing = !!app.practice;
    app.match = null; app.cpu = null; app.practice = null;
    go(practicing ? 'title' : { versus: 'title', cpu: 'solo', town: 'map', run: 'map', coop: 'stages', coopSolo: 'stages' }[type]);
  }

  // ---------- ボタン ----------
  const ACT = {
    mute: toggleMute,
    online: function () { remember('online'); goOnline(); },
    netResume: function () { go('playing'); },
    versus: function () { remember('versus'); begin({ type: 'versus' }); },
    coop: function () { remember('coop'); app.partner = false; app.cameFrom = 'title'; go('stages'); },
    solo: function () { remember('solo'); go('solo'); },
    coopSolo: function () { app.partner = true; app.cameFrom = 'solo'; go('stages'); },
    partner: function () { app.partner = !app.partner; go('stages'); },
    run: function () { begin({ type: 'run', town: 0 }); },
    practice: function () { app.cfg = null; startPractice(1, function () { go('howto'); }); },
    back: goBack, leave: leave,
    pause: function () { go('paused'); },
    resume: function () { go('playing'); app.count = COUNT_STEP * COUNT_FROM; app.acc = 0; },
    again: again,
    skip: function () { app.practice.done = true; endPractice(); },
    nextTown: function () { begin({ type: 'run', town: app.cfg.town + 1 }); },
    sameTown: function () { begin({ type: 'run', town: app.cfg.town }); },
    nextStage: function () { begin({ type: app.cfg.type, stage: app.cfg.stage + 1 }); },
    finale: function () { save.finale = 1; writeSave(); openShow(false); },
    show: function () { openShow(true); },
    volMusic: function () { save.vol.music = (save.vol.music + 1) % 4; changed(); },
    volSe: function () { save.vol.se = (save.vol.se + 1) % 4; changed(); Snd.play('put', 2); },
    calm: function () { save.calm = !app.calm; changed(); },
    clear: function () { save.clear = !save.clear; changed(); },
    vibrate: function () { save.vibrate = !save.vibrate; changed(); },
    erase: function () { if (app.erase === 1) { eraseAll(); app.erase = 2; } else app.erase = 1; rebuild(); }
  };
  ['howto', 'records', 'look', 'settings', 'map'].forEach(function (n) { ACT[n] = function () { go(n); }; });
  // 番号つきのボタン（cpu0〜2 / town0〜7 / stage0〜5 / lookT・lookP -1〜7）
  function actNumbered(id) {
    const m = /^([a-zA-Z]+?)(-?\d)$/.exec(id);
    if (!m) return;
    const n = +m[2];
    if (m[1] === 'cpu') begin({ type: 'cpu', level: n });
    else if (m[1] === 'town') begin({ type: 'town', town: n });
    else if (m[1] === 'stage') begin({ type: app.partner ? 'coopSolo' : 'coop', stage: n });
    else if (m[1] === 'lookT') { save.look.town = n; changed(); place(); }
    else if (m[1] === 'lookP') { save.look.pattern = n; changed(); }
  }
  function act(b) {
    if (b.off) return;
    if (b.id !== 'mute') Snd.play('ui');
    if (b.id === 'online') { ACT.online(); return; }
    if (Online.act(b.id)) return;
    if (b.id !== 'erase' && app.erase) { app.erase = 0; rebuild(); }
    if (ACT[b.id]) ACT[b.id](); else actNumbered(b.id);
  }
  function remember(name) { save.last = name; writeSave(); }
  function openShow(free) {
    app.match = null; app.cpu = null;
    app.show = { t: 0, done: false, free: free };
    Fx.clear();
    go('show');
  }

  // ---------- 離れた友達と ----------
  function goOnline() {
    if (save.practiced) Online.act('netEnter');
    else { app.cfg = null; startPractice(1, function () { Online.act('netEnter'); }); }
  }
  function toast(text) { app.toast.text = text; app.toast.left = TOAST_TIME; }
  function startOnline(cfg, view) {
    Fx.clear();
    app.cfg = cfg; app.match = view; app.cpu = null; app.practice = null; app.local = [0]; app.foeTown = -1; app.lastLane = 0;
    app.foeLook = Online.info().foeLook;
    go('playing');
    freshMatch();
  }
  // 押した瞬間の手ごたえ（実際に入るのは、入力の遅れのあと）
  function pressOnline(lane) {
    app.lastLane = lane;
    if (!Online.press(lane)) return;
    const b = R.laneBox(0, lane - 1);
    Fx.tap(b.x, b.w, b.top, b.tubeBottom);
    Snd.play('tap');
  }
  // 1台で遊ぶとき：押した瞬間に、必ず何か反応する（列の光と軽い音）
  function pressLocal(person, lane) {
    Input.push(person, lane);
    const pr = app.match.persons[person];
    if (!pr) return;
    const b = R.laneBox(pr.town, lane - 1);
    Fx.tap(b.x, b.w, b.sky - 60 * b.k, b.tubeBottom);
    Snd.play('tap');
  }
  // 試合の state を片付ける（部屋にもどる・切れた）
  function endOnline() {
    if (!online() && !(app.cfg && app.cfg.type === 'online')) return;
    Fx.clear();
    app.match = null; app.cfg = null; app.resultInfo = null;
  }

  // ---------- 試合を始めるまで：練習 → せりふ → 試合 ----------
  function begin(cfg) {
    app.cfg = cfg;
    app.streak = 0; app.streakWho = 0;
    if (!save.practiced) startPractice(cfg.type === 'versus' ? 2 : 1, openTalk);
    else openTalk();
  }
  function again() {
    if (app.practice) { startPractice(app.practice.people, app.afterPractice); return; }
    if (app.cfg.type === 'run') { begin({ type: 'run', town: 0 }); return; }
    if (app.cfg.type === 'town' && save.tour[app.cfg.town].lostRow >= RUMOR_AFTER && app.screen === 'over') openTalk();
    else startMatch();
  }
  function openTalk() {
    const q = app.cfg;
    if (q.type === 'versus' || q.type === 'cpu') { startMatch(); return; }
    const town = q.town === undefined ? -1 : q.town, rumor = town >= 0 && save.tour[town].lostRow >= RUMOR_AFTER;
    app.talk = { town: town, stage: q.stage, rumor: rumor, wait: town < 0 && !triedStage(q.stage), left: rumor || town < 0 ? TALK_LONG : TALK_TIME };
    app.match = null;
    Fx.clear();
    go('talk');
  }
  function triedStage(i) { return [save.coop, save.coopSolo].some(function (list) { return list[i] && list[i].w + list[i].l > 0; }); }   // はじめての親玉は、説明を読み終えるまで待つ
  function startPractice(n, after) {
    Fx.clear();
    app.practice = Practice.create(n);
    app.afterPractice = after;
    app.match = app.practice.state; app.cpu = null; app.foeTown = -1;
    app.local = n === 2 ? [0, 1] : [0];
    freshMatch();
    app.curtainT = CURTAIN;
    go('playing');
  }
  function endPractice() {
    const after = app.afterPractice;
    if (!save.practiced) { save.practiced = true; writeSave(); }
    app.practice = null; app.match = null;
    Fx.clear();
    after();
  }
  function freshMatch() {
    app.acc = 0; app.overT = 0; app.showT = 0; app.count = 0; app.curtainT = 0; app.heartT = 0;
    app.placed = [false, false]; app.pop.fill(0); app.story = Events.freshStory(); app.resultInfo = null;
    R.resetMatch();
  }
  function newSeed() {
    const m = /[?&]seed=(\d+)/.exec(location.search);   // ?seed=12 で同じ試合を再現できる
    return m ? +m[1] : (Math.random() * 4294967296) >>> 0;
  }
  function startMatch() {
    const q = app.cfg, seed = newSeed(), coop = q.stage !== undefined, town = q.town === undefined ? -1 : q.town;
    Fx.clear();
    app.match = Sim.createMatch(coop ? { mode: C.MODE_COOP, seed: seed, stage: q.stage, guard: C.GUARD_LOCAL } : { mode: C.MODE_VERSUS, seed: seed });
    app.local = q.type === 'versus' || q.type === 'coop' ? [0, 1] : [0];
    app.foeTown = town;
    app.cpu = q.type === 'cpu' ? TH.Cpu.create(q.level, 1, seed) : town >= 0 ? TH.Cpu.createStyle(TH.TOWNS[town].style, 1, seed) : q.type === 'coopSolo' ? TH.Cpu.createPartner(1, seed) : null;
    go('playing');
    freshMatch();
  }

  // ---------- 試合の1刻み ----------
  // 人ごとの入力の差し替え口（あとでオンラインもここで差し替える）
  function inputOf(p) { return app.cpu && p === 1 ? app.cpu.poll(app.match) : Input.poll(p); }
  const inputs = [0, 0];
  function tickMatch() {
    const ev = [];
    inputs[0] = inputOf(0); inputs[1] = inputOf(1);
    if (app.practice) Practice.step(app.practice, inputs, ev); else Sim.step(app.match, inputs, ev);
    for (let i = 0; i < ev.length; i++) { Events.handle(ev[i], app); if (ev[i].type === 'over') onOver(); }
    if (app.practice && app.practice.done) { endPractice(); return; }
    moodSounds();
  }
  function updateOnline(dt) {
    const before = Math.ceil(app.count / COUNT_STEP);
    Online.play(dt);
    if (!app.match || !inPlay()) return;
    const now = Math.ceil(app.count / COUNT_STEP);
    if (now && now !== before) Snd.play('count');
    moodSounds();
  }
  // 時間の節目と、町の様子の音
  function moodSounds() {
    const s = app.match;
    if (app.practice || s.result) return;
    if (!app.story.storm && R.stageOf(s, isCoop()) === 4) { app.story.storm = true; Events.shout('夕立だ！', '#ff9c8a', 54); Snd.play('thunder'); }
    if (app.cpu && app.cpu.mood && app.cpu.mood(s) === 'soon' && s.tick % 20 === 0) Snd.play('drum');
  }
  function onOver() {
    app.count = 0;
    app.resultInfo = TH.Result.finish(app);
    writeSave();
    Snd.play(app.resultInfo.won ? 'win' : 'lose');
    app.overT = 0; app.starsLit = 0;
    go('over');
  }
  // 試合後：勝った町に花火、負けた町に雨
  function updateOver(dt) {
    app.overT += dt; app.showT -= dt;
    const lit = app.resultInfo.stars ? Math.min(app.resultInfo.stars, Math.floor((app.overT - 0.9) / 0.4)) : 0;
    if (lit > app.starsLit) { app.starsLit = lit; Snd.play('star'); }
    if (app.showT > 0) return;
    app.showT = SHOW_EVERY;
    const res = app.match.result, lane = Math.floor(Math.random() * C.LANES);
    if (isCoop()) { celebrate(0, lane, res === C.COOP_WIN); return; }
    const given = online() && Online.info().forfeit;        // 不戦勝・不戦敗（sim の結果は出ていない）
    celebrate(0, lane, given ? given === 'win' : res === C.WIN_P1);
    celebrate(1, lane, given ? given !== 'win' : res === C.WIN_P2);
  }
  function celebrate(t, lane, won) {
    const b = R.laneBox(t, lane), small = R.layout().towns[t].small;
    if (!won) { Fx.rain(b.x, b.w, b.top, b.tubeBottom - 4, t ? 1 : -1, b.k); return; }
    Fx.rocket(b.cx, b.tubeTop, b.cx, b.top + (b.sky - b.top) * (0.1 + Math.random() * 0.3), C.MAX_LEVEL, 1 + Math.floor(Math.random() * 3), { pattern: t ? app.foeTown : save.look.pattern, k: small ? 0.4 : 0.8 });
    Snd.play('fire', 2);
  }

  // ---------- 操作 ----------
  function menuReady() { return app.screen !== 'over' || app.overT >= OVER_PANEL; }
  function skipButton() {
    const L = R.layout();
    return { id: 'skip', label: 'とばす', x: L.w - 150, y: L.h > L.w ? 84 : 0, w: 150, h: Lay.ICON, size: 24, color: 'rgba(24,29,72,0.95)' };
  }
  function inBox(b, q) { return q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h; }

  function onKey(code) {
    if (code === 'KeyM') { toggleMute(); return; }
    if (app.screen === 'playing') { playKey(code); return; }
    if (app.screen === 'netMenu' && code === 'Escape') { go('playing'); return; }
    if (code === 'Escape' && /^net/.test(app.screen)) { Online.back(app.screen); return; }
    if (app.screen === 'talk') { if (code === 'Escape') leave(); else startMatch(); return; }
    if (!menuReady()) return;
    if (code === 'Escape') { if (app.screen === 'paused') ACT.resume(); else if (app.screen === 'over') { if (online()) Online.act('netRoom'); else leave(); } else goBack(); }
    else if (/^Arrow/.test(code)) moveFocus(code);
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (app.buttons[app.focus]) act(app.buttons[app.focus]);
      else if (app.screen === 'show') launch(100 + Math.random() * (R.layout().w - 200), 80 + Math.random() * 250);
    }
  }
  function playKey(code) {
    if (code === 'Escape') { go(online() ? 'netMenu' : 'paused'); return; }
    if (app.practice && code === 'Enter') { ACT.skip(); return; }
    const k = Input.laneOfKey(code, people() === 1);
    if (!k || app.count > 0 || justBegan()) return;
    app.showKeys = true;
    if (online()) pressOnline(k.lane); else pressLocal(k.person, k.lane);
  }
  // 矢印の向きにある、いちばん近いボタンへ
  function moveFocus(code) {
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[code], a = app.buttons[app.focus];
    if (!dir || !a) return;
    let best = -1, score = Infinity;
    app.buttons.forEach(function (b, i) {
      if (b === a) return;
      const dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2, along = dx * dir[0] + dy * dir[1], side = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      if (along < 10) return;
      const v = along + side * 2;
      if (v < score) { score = v; best = i; }
    });
    if (best >= 0) app.focus = best;
  }
  function onDown(cx, cy, type) {
    const q = R.toLogical(cx, cy);
    if (type === 'touch') app.showKeys = false;
    if (app.screen === 'playing') { playDown(q); return; }
    if (app.screen === 'talk') { startMatch(); return; }
    if (!menuReady()) return;
    const b = app.buttons.find(function (x) { return inBox(x, q); });
    if (b) { app.focus = app.buttons.indexOf(b); act(b); }
    else if (app.screen === 'show') launch(q.x, q.y);
  }
  function justBegan() { return app.curtainT < OPEN_GUARD; }   // 「もう1回」の2度押しを、玉にしない
  function playDown(q) {
    if (app.practice && inBox(skipButton(), q)) { ACT.skip(); return; }
    const icon = Lay.icons(R.kind()).find(function (b) { return inBox(b, q); });
    if (icon) { if (icon.id === 'pause' && online()) go('netMenu'); else act(icon); return; }
    const say = online() && NetScreens.emotes(isCoop()).find(function (b) { return inBox(b, q); });
    if (say) { Online.act(say.id); return; }
    if (app.count > 0 || justBegan()) return;
    const hit = Lay.hit(R.kind(), R.view(), q.x, q.y, people() === 2, online());
    if (!hit) return;
    if (online()) pressOnline(hit.lane); else pressLocal(hit.person, hit.lane);
  }
  function onHide() {
    if (app.screen === 'playing' && !online()) go('paused');
    app.idle = true;
    if (document.hidden) Snd.suspend();
  }
  function onShow() { app.idle = false; if (!document.hidden) Snd.wake(); }
  function onResize() { R.resize(); place(); rebuild(); }

  // ---------- 合同花火大会 ----------
  function launch(x, y) {
    const L = R.layout(), level = 2 + Math.floor(Math.random() * 3), won = [];
    save.tour.forEach(function (t, i) { if (t.won) won.push(i); });
    Fx.rocket(x, L.h * 0.85, x, Math.min(y, L.h * 0.75), level, 1 + Math.floor(Math.random() * 3), { pattern: won.length ? won[Math.floor(Math.random() * won.length)] : -1, sec: 0.5 });
    Snd.play('fire', level);
  }
  function updateShow(dt) {
    const q = app.show;
    q.t += dt; app.showT -= dt;
    if (!q.done && q.t >= FINALE_TIME) { q.done = true; rebuild(); }
    if (app.showT > 0 || (q.free && q.t > 2)) return;
    const L = R.layout();
    app.showT = q.t > FINALE_TIME - 5 && !q.done ? 0.3 : 0.8;
    launch(60 + Math.random() * (L.w - 120), 70 + Math.random() * L.h * 0.3);
  }

  // ---------- ループ ----------
  let last = 0;
  function frame(now) {
    root.requestAnimationFrame(frame);
    const dt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    Fx.measure(dt);
    Online.tick();
    if (app.screen !== 'paused') update(dt);
    draw(app.screen === 'paused' ? 0 : dt);
    drawToast(dt);
    Music.update();
  }
  function update(dt) {
    if (inPlay()) updatePlay(dt);
    else if (app.screen === 'over') updateOver(dt);
    else if (app.screen === 'talk') { if (!app.idle && !app.talk.wait) app.talk.left -= dt; if (app.talk.left <= 0) startMatch(); }
    else if (app.screen === 'show') updateShow(dt);
    else updateMenu(dt);
    for (let i = 0; i < app.pop.length; i++) app.pop[i] = Math.max(0, app.pop[i] - dt * 6);
    Fx.bossHit = Math.max(0, Fx.bossHit - dt * 3);
    Fx.update(app.screen === 'over' && app.overT < SLOW_TIME && !app.calm ? dt * SLOW_RATE : dt);
  }
  function updatePlay(dt) {
    app.curtainT += dt;
    if (online()) { updateOnline(dt); afterTicks(dt); return; }
    if (app.count > 0) {                       // 再開の 3・2・1
      const before = Math.ceil(app.count / COUNT_STEP);
      app.count -= dt;
      if (Math.ceil(app.count / COUNT_STEP) !== before) Snd.play('count');
      return;
    }
    app.acc += dt;
    for (let n = 0; n < MAX_TICKS && app.acc >= TICK && app.screen === 'playing'; n++) { app.acc -= TICK; tickMatch(); }
    if (app.acc >= TICK) app.acc = 0;          // 追いつけない分は捨てる
    afterTicks(dt);
  }
  function afterTicks(dt) {                     // 音楽と鼓動
    if (!inPlay() || app.practice || !app.match) return;
    const s = app.match, tense = s.towns.some(function (t) { return t.lives === 1; });
    Music.set('match', R.stageOf(s, isCoop())); Music.tense(tense);
    app.heartT -= dt;
    if (tense && app.heartT <= 0) { app.heartT = 1; Snd.play('heart'); }
  }
  function updateMenu(dt) {
    app.showT -= dt;
    if (app.showT > 0) return;
    app.showT = MENU_EVERY;
    const L = R.layout(), x = 60 + Math.random() * (L.w - 120);
    Fx.rocket(x, L.h * 0.8, x, 60 + Math.random() * L.h * 0.35, 2 + Math.floor(Math.random() * 2), 1 + Math.floor(Math.random() * 3), { pattern: save.look.pattern, k: 0.8, sec: 0.4 });
  }

  const drawArg = {};
  function draw(dt) {
    if (inMatch()) drawGame(dt); else drawMenu(dt);
  }
  function drawMenu(dt) {
    R.addTime(dt);
    R.backdrop(app.screen === 'title' ? 1 : 2, dt);
    Fx.drawBack(R.ctx()); Fx.drawFront(R.ctx());
    Screens.draw(app);
  }
  function drawGame(dt) {
    const m = drawArg, over = app.screen === 'over', coop = isCoop();
    m.state = app.match; m.alpha = over ? 0 : Math.min(1, app.acc / TICK); m.dt = dt; m.local = app.local; m.calm = app.calm;
    m.showKeys = app.showKeys; m.placed = app.placed; m.pop = app.pop; m.practice = app.practice;
    m.showLost = over && app.overT < LOST_HINT;
    m.names = online() ? ['あなた', 'あいて'] : [TH.HOME_TOWN.name, app.foeTown >= 0 ? TH.TOWNS[app.foeTown].name : TH.HILL_TOWN.name];
    m.cpuName = online() ? 'あいて' : coop ? '相棒' : app.foeTown >= 0 ? 'あいて' : 'CPU';
    m.mood = app.cpu && app.cpu.mood ? app.cpu.mood(app.match) : '';
    R.drawMatch(m);
    if (inPlay()) {
      if (app.curtainT < CURTAIN && !app.practice) R.curtain(app.curtainT / CURTAIN);
      R.drawIcons(Lay.icons(R.kind()), save.muted);
      if (app.practice) TH.Paint.button(R.ctx(), skipButton(), false);
      if (online()) NetScreens.overlay(R.ctx(), coop);
      if (app.count > 0) R.countdown(Math.ceil(app.count / COUNT_STEP));
      if (app.screen === 'netMenu') Screens.draw(app);
    } else if (menuReady()) Screens.draw(app);
  }

  function drawToast(dt) {
    const q = app.toast, L = R.layout(), tall = L.h > L.w;
    if (q.left <= 0) return;
    q.left -= dt;
    R.applyView(0, 0);
    TH.Paint.box(R.ctx(), L.w / 2 - (tall ? 250 : 320), L.h * 0.12 - 28, tall ? 500 : 640, 56, 16, 'rgba(8,10,30,0.92)', TH.Paint.COL.gold, 2);
    TH.Paint.labelFit(R.ctx(), q.text, L.w / 2, L.h * 0.12, 24, '#fff', tall ? 480 : 610);
  }

  // ---------- 起動 ----------
  const canvas = document.getElementById('game');
  R.init(canvas);
  applySettings();
  root.addEventListener('resize', onResize);
  root.addEventListener('orientationchange', function () { root.setTimeout(onResize, 250); });
  Input.init(canvas, { key: onKey, down: onDown, anyGesture: Snd.unlock, hide: onHide, show: onShow });
  go('title');
  Online.init(app, {
    go: go, rebuild: function () { rebuild(); }, seed: newSeed, toast: toast, startMatch: startOnline, endMatch: endOnline, over: onOver,
    event: function (e) { Events.handle(e, app); }, sound: function (name) { Snd.play(name); },
    emote: function (mine, id, lane) { NetScreens.say(mine, id, lane, isCoop()); Snd.play('ui'); },
    local: function () { ACT.versus(); },
    practice: function (after) { app.cfg = null; startPractice(1, after); }
  });
  root.requestAnimationFrame(function (t) { last = t; root.requestAnimationFrame(frame); });
  TH.app = app;   // 動作確認用
})(window);
