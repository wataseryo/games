/* こもれび村：操作のれんしゅう。押すキーの絵・行き先のやじるし・押すボタンの光を出す。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, V = U.V, D = KM.D, OB = D.OBJS, W = KM.World, L = KM.Life, P = KM.Play, N = KM.Shops;
  var $ = function (id) { return document.getElementById(id); };
  var LOOK = 6.5, RUN = 6, GOAL_FAR = 8, GOAL_R = 1.3, FIND = 60, OK_TIME = 1.1, TICK = .15;   // 練習の速さ、歩く目印の遠さ、さがす広さ（マス）、ほめる長さ（秒）
  var NAME = { ArrowRight: '→', ArrowLeft: '←', ShiftLeft: 'Shift', Space: 'Space' }, spot = null, spotStep = '', at = null, find = 0, tick = 0, okT = 0, okMsg = '', last = '', lastYaw = 0, air = false, shown = false, sp = 0;
  function code(k) { return NAME[k] || k.replace(/^(Key|Digit)/, ''); }

  // ---------- 行き先（やじるしの先） ----------
  function nearest(test) { var b = null, bd = FIND, me = P.P.p; W.objs.forEach(function (o) { if (!test(OB[o.type], o)) return; var c = W.center(o), d = Math.hypot(c[0] - me[0], c[2] - me[2]) + Math.abs(o.y - me[1]) * 2; if (d < bd) { bd = d; b = [c[0], o.y + Math.min(OB[o.type].tree ? 2.4 : 1.5, OB[o.type].h + .5), c[2]]; } }); return b; }
  function person(test) { var b = null, bd = 1e9, me = P.P.p; L.folk.forEach(function (f) { if (f.act && f.act.k === 'sleep' || !test(f)) return; var d = Math.hypot(f.p[0] - me[0], f.p[2] - me[2]); if (d < bd) { bd = d; b = [f.p[0], f.p[1] + 2.1, f.p[2]]; } }); return b; }
  function up(p, h) { return p && [p[0], p[1] + h, p[2]]; }
  function pier() { return up(W.pier, 1.6); }
  function slotKey(k) { var i = L.S.bar.findIndex(function (b) { return b && b[0] === 'tool' && b[1] === k; }); return i; }
  // 道具を使う段：持っていなければ番号、持ったら F
  function tool(k, what, how) { if (P.sel.kind === 'tool' && P.sel.key === k && !P.sel.item) return { keys: ['KeyF'], tip: how }; var i = slotKey(k); return i < 0 ? { keys: ['KeyI'], tip: 'バッグで「' + what + '」を 番号に入れよう' } : { keys: ['Digit' + (i + 1)], tip: (i + 1) + ' をおして「' + what + '」を 持とう', glow: ['#hot .slot:nth-child(' + (i + 1) + ')'] }; }
  // 建てる・置く段：「つくる」→ 分類 → カード → 置く
  function make(cat, key, name) { var s = P.sel; if (s.kind !== 'tool' && s.key === key) return { keys: ['KeyF'], tip: '置きたい場所へ歩いて F（マウスで えらんで クリックでもOK）。R で向き' }; return { keys: ['KeyB'], tip: 'B で「つくる」→「' + cat + '」→「' + name + '」', glow: ['#bbtn'], cat: cat, card: name }; }
  function tree(d) { return d.tree; }
  var HOW = {
    right: function () { return { keys: ['ArrowRight'], tip: '→ を おしたままにすると 右にまわるよ（マウスの右ボタンで ドラッグでも）' }; },
    left: function () { return { keys: ['ArrowLeft'], tip: '← を おしたままにしてみよう。↑ ↓ で 上と下も見える' }; },
    walk: function () { return { keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], tip: 'W 前・S うしろ・A 左・D 右。光っている所まで 行ってみよう', at: up(spot, 1.2) }; },
    run: function () { return { keys: ['ShiftLeft', 'KeyW'], plus: 1, tip: 'Shift を おしながら 歩くと 走るよ' }; },
    jump: function () { return { keys: ['Space'], tip: '1だんの だんさは、歩くだけで のぼれるよ' }; },
    wood: function () { return { keys: ['KeyF'], tip: 'やじるしの木に近づいて、F を おしたままに しよう', find: function () { return nearest(tree); } }; },
    straw: function () { return { keys: ['KeyF'], tip: '長い草に近づいて F', find: function () { return nearest(function (d, o) { return o.type === 'tallgrass'; }); } }; },
    dig: function () { return tool('shovel', 'シャベル', '足もとの地面に F。土や砂が手に入るよ（Z で もとにもどせる）'); },
    till: function () { return tool('hoe', 'くわ', '草の地面に F。たがやした所に 種をまけるよ'); },
    hut: function () { return make('家', 'hut', 'わらの小屋'); },
    boat: function () { return { keys: [], tip: 'やじるしの さん橋に 船で来るよ。ベッドのある家が できるのを 待っているんだ', find: pier }; },
    talk: function () { return { keys: ['KeyE'], tip: '住民の近くで E。毎日話すと なかよくなるよ', find: function () { return person(function () { return true; }); } }; },
    bag: function () { return { keys: ['KeyI'], tip: '持ち物が見られる。1〜9 に入れる物も ここで変えられるよ。とじるのも I', glow: ['#bagbtn'] }; },
    map: function () { return { keys: ['KeyM'], tip: '砂漠や 雪の里の場所が わかるよ。とじるのも M', glow: ['#mapbtn'] }; },
    myhut: function () { return make('家', 'myhut', 'わたしの小屋'); },
    sword: function () { return { keys: ['KeyE'], tip: '作業台の そばで E →「木の剣」をえらぼう', find: function () { return nearest(function (d, o) { return o.type === 'workbench' && o.mine; }); } }; },
    sleep: function () { var h = L.hour(), n = h >= 18.5 || h < 5; return { keys: n ? ['KeyE'] : [], tip: n ? '自分のベッドの そばで E。朝まで ねられるよ' : '夕方6時半から ねられるよ。それまでは 好きなことをしよう', find: n && function () { return nearest(function (d) { return d.own; }); } }; },
    seed: function () { return make('にわ', P.sel.kind === 'obj' && P.sel.def.crop ? P.sel.key : 'cropCarrot', 'にんじんの種'); },
    water: function () { var q = tool('hand', '手', '作物のそばで F。早くそだつよ'); q.find = function () { return nearest(function (d, o) { return d.crop && o.mine && (o.g || 0) < 3; }); }; return q; },
    wish: function () { return { keys: ['KeyE'], tip: '「！」が出ている住民と 話そう', find: function () { return person(function (f) { return f.wish; }); } }; },
    beast: function () { return { find: function () { var b = null, bd = FIND, me = P.P.p; KM.Beasts.list.forEach(function (q) { var d = Math.hypot(q.p[0] - me[0], q.p[2] - me[2]); if (!q.tame && d < bd) { bd = d; b = [q.p[0], q.p[1] + 2, q.p[2]]; } }); return b; } }; },
    komari: function () { return { find: function () { var n = N.get('komari'); return N.here(n) ? up(N.pos('komari'), 2.2) : null; } }; },
    fish: function () { var q = tool('rod', 'つりざお', '水にむかって F。「！」が出たら もう一度 F'); q.find = pier; return q; },
    desert: function () { return { find: function () { return up(W.bazaar, 3); } }; },
    snow: function () { return { find: function () { return up(W.snowv, 3); } }; }
  };

  // ---------- れんしゅうの進みぐあい ----------
  // 見ている方向の 歩いて行ける所に 目印を置く
  function setSpot() { var me = P.P.p, y = P.cam.yaw; spot = null; for (var i = 0; i < 24 && !spot; i++) { var a = y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5, r = GOAL_FAR - (i / 8 | 0) * 2, x = me[0] - Math.sin(a) * r, z = me[2] - Math.cos(a) * r, s = W.snap(x, me[1], z); if (!s || Math.abs(s[1] - me[1]) > 1.2 || W.waterAt(s[0], s[1] - 1, s[2]) || Math.hypot(s[0] + .5 - me[0], s[2] + .5 - me[2]) < 3) continue; if (W.path(me, s, 2500)) spot = [s[0] + .5, s[1], s[2] + .5]; } if (!spot) spot = me.slice(); }
  function drill(id, dt) {
    var c = P.cam, d = c.yT - lastYaw, moving = P.P.move > .5; lastYaw = c.yT;
    if (id === 'right' && d < 0) L.tr(id, -d * LOOK); else if (id === 'left' && d > 0) L.tr(id, d * LOOK);
    else if (id === 'walk') { if (spotStep !== id || !spot) { setSpot(); spotStep = id; } sp -= dt; if (sp < 0) { sp = .16; KM.Fx.spark([spot[0], spot[1] + .25, spot[2]], 3); } if (Math.hypot(spot[0] - P.P.p[0], spot[2] - P.P.p[2]) < GOAL_R) { KM.Fx.spark(up(spot, .6), 24); L.tr(id, 1); spot = null; spotStep = ''; } }
    else if (id === 'run' && moving && (P.keys.ShiftLeft || P.keys.ShiftRight)) L.tr(id, dt * RUN);
    else if (id === 'jump') { var f = !P.P.ground && P.P.v[1] > 3; if (f && !air) L.tr(id, 1); air = f; }
  }

  // ---------- 表示 ----------
  function keyHtml(q) { return (q.keys || []).map(function (k) { return '<kbd data-k="' + k + '"' + (k === 'Space' || k === 'ShiftLeft' ? ' class="w"' : '') + '>' + code(k) + '</kbd>'; }).join(q.plus ? '<em>＋</em>' : ''); }
  function panel(g, q) {
    var e = $('coach'), on = okT > 0 || q && q.keys && !KM.UI.isTouch && !KM.UI.busy(); document.body.classList.toggle('coached', !!on); shown = !!on; if (!on) return;
    var h = okT > 0 ? '<div class="ck ok">🌟</div><div class="ct"><b>できた！</b><span>' + okMsg + '</span></div>' : (q.keys.length ? '<div class="ck' + (g.id === 'walk' ? ' wasd' : '') + '">' + keyHtml(q) + '</div>' : '') + '<div class="ct"><small>' + (g.tr ? 'れんしゅう' : 'つぎにやること') + '</small><b>' + g.text + '</b><span>' + q.tip + '</span><div class="gb"><i></i></div></div>' + (g.tr ? '<button id="skip">とばす</button>' : '<em class="cn"></em>');
    if (h !== last) { last = h; e.innerHTML = h; e.classList.toggle('good', okT > 0); var s = $('skip'); if (s) s.onclick = function (v) { v.stopPropagation(); s.blur(); L.skipTr(); KM.Audio.play('click'); tick = 0; }; }
    if (okT > 0) return; e.querySelector('.gb i').style.width = g.n / g.of * 100 + '%'; var c = e.querySelector('.cn'); if (c) c.textContent = g.n + ' / ' + g.of; e.querySelectorAll('kbd').forEach(function (k) { k.classList.toggle('dn', !!P.keys[k.dataset.k]); });
  }
  function glow(q) {                                       // 押すボタンを光らせる
    var want = []; if (q && okT <= 0) { if (q.glow && !KM.UI.busy()) q.glow.forEach(function (s) { var e = document.querySelector(s); if (e) want.push(e); }); if (q.cat && KM.UI.open === 'build') { var card = Array.from(document.querySelectorAll('#bgrid .card')).find(function (c) { return c.querySelector('b').textContent === q.card; }); if (card) want.push(card); else document.querySelectorAll('#btabs button').forEach(function (b) { if (b.textContent.indexOf(q.cat) === 0) want.push(b); }); } }
    document.querySelectorAll('.glow').forEach(function (e) { if (want.indexOf(e) < 0) e.classList.remove('glow'); }); want.forEach(function (e) { e.classList.add('glow'); });
  }
  function arrow() {
    var e = $('arrow'), me = P.P.p; if (!at || okT > 0 || KM.UI.busy()) { e.className = ''; return; } var d = Math.hypot(at[0] - me[0], at[2] - me[2]), p = KM.Gfx.project(at), w = innerWidth, h = innerHeight, side = 0;
    if (!p.front || p.x < .06 || p.x > .94) { var y = P.cam.yaw, dx = at[0] - P.cam.e[0], dz = at[2] - P.cam.e[2]; side = dx * Math.cos(y) - dz * Math.sin(y) > 0 ? 1 : -1; }
    var x = side ? (side > 0 ? w - 250 : 250) : p.x * w, y2 = side ? h * .5 : U.clamp(p.y * h, 190, h - 170); e.className = 'on' + (side ? side > 0 ? ' r' : ' l' : ''); e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y2.toFixed(1) + 'px)';
    var t = side ? (KM.UI.isTouch ? 'こっち' : (side > 0 ? '→' : '←') + ' キーで 見よう') : d > 3 ? 'あと ' + Math.round(d) + '歩' : 'ここ！', s = e.lastElementChild; if (s.textContent !== t) s.textContent = t;
  }
  function step(dt) {
    var g = L.guide(), id = g && g.id, how = id && HOW[id]; if (okT > 0) okT -= dt; if (g && g.tr && !KM.UI.busy()) drill(id, dt); else lastYaw = P.cam.yT; if (id !== 'walk') { spot = null; spotStep = ''; }
    g = L.guide(); id = g && g.id; how = id && HOW[id]; tick -= dt; if (tick <= 0 || okT > 0 && last.indexOf('できた') < 0) { tick = TICK; var q = how ? how() : null; find -= TICK; if (q && q.at !== undefined) at = q.at; else if (!q || !q.find) at = null; else if (find <= 0 || step.id !== id) { find = .5; at = q.find(); } step.id = id; panel(g, q); glow(q); }
    arrow();
  }
  function done(e) { if (!shown && !(e.id && L.GUIDE.some(function (g) { return g.id === e.id && g.tr; }))) return false; okT = OK_TIME; okMsg = e.text + (e.coin ? '　＋' + e.coin + 'コイン' : ''); last = ''; return true; }
  KM.Coach = { step: step, done: done, HOW: HOW, get at() { return at; } };
})();
