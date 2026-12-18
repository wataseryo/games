/* 丑三つ運送：操作・画面の文字・進行 */
(function () {
  'use strict';
  var US = globalThis.US, Sim = US.Sim, Gfx = US.Gfx, Au = US.Audio;
  function $(id) { return document.getElementById(id); }
  var FONT = '"Yu Mincho","Hiragino Mincho ProN",serif', SENS = .0024, EXIT = { x: 25, z: 32 }, SCARE_TIME = 1.5, SAVE = 'ushimitsu';
  var gc = $('gl'), hud = $('hud'), cx = hud.getContext('2d'), scr = $('screen');
  var state = 'title', s = null, t = 0, dpr = 1, W = 1, H = 1, mode = 'solo', diff = 0, page = 0, titleSim = null;
  var msg = { text: '', t: 0 }, scare = null, best = {};
  var touchMode = matchMedia('(pointer: coarse)').matches;
  if (touchMode) document.body.classList.add('touch');
  try { best = JSON.parse(localStorage.getItem(SAVE) || '{}') || {}; } catch (e) { best = {}; }

  var STORY = [
    '深夜1時40分。「丑三つ運送」の電話が鳴った。\n\n「実家が、朝には取り壊されるんです。\n思い出の品を、5つだけ運び出してほしいの」',
    '依頼人は千代さん、78歳。\nあの家には、60年だれも住んでいないという。\n\n「夜明けまでに、お願いね。それから……」',
    '「廊下で人形を見かけたら、\n目を離さないであげてください。\n\n……あの子、さみしがりなんです」'
  ];
  var ENDS = {
    fail: ['逃げ帰った', '気がつくと、トラックの運転席だった。\n屋敷の2階の窓から、小さな影がこちらを見ている。\n\n持ち出せたのは、半分だけ。'],
    leave: ['夜逃げ成功', 'トラックが走り出す。\nバックミラーの中で、人形がいつまでも手を振っていた。\n\n……連れて帰ってほしかったのかもしれない。'],
    dawn: ['夜明け', '鳥の声がする。夜が明けた。\n取り壊しの車が、門の前に止まった。\n\n人形の姿は、もうどこにもない。'],
    'true': ['おかえり、おはる', '千代さんは、古い人形をだきしめて泣いた。\n「置いていって、ごめんね。ずっと待っていたのね」\n\n人形は、もう動かない。けれど、たしかに笑っていた。\n\n――真の結末――']
  };

  function yen(n) { return '¥' + n.toLocaleString('ja-JP'); }
  function duo() { return mode !== 'solo'; }

  // ---------------------------------------------------------------
  // 画面
  // ---------------------------------------------------------------
  function show(html) {
    scr.innerHTML = '<div class="box">' + html + '</div>'; scr.classList.add('on'); document.body.classList.remove('play');
    if (document.pointerLockElement) document.exitPointerLock();
    var f = scr.querySelector('[data-f]'); if (f) f.focus();
  }
  function hide() { scr.classList.remove('on'); scr.innerHTML = ''; document.body.classList.add('play'); if (document.activeElement) document.activeElement.blur(); }
  function btn(a, text, extra) { return '<button data-a="' + a + '" ' + (extra || '') + '>' + text + '</button>'; }

  function title() {
    state = 'title';
    function m(v, n, d) { return '<button class="main ' + (mode === v ? 'on' : '') + '" data-a="mode" data-v="' + v + '"><b>' + n + '</b><span>' + d + '</span></button>'; }
    var rec = best[mode + diff];
    show('<h1>丑三つ運送</h1><p>幽霊屋敷から、夜明けまでに お宝を運び出せ</p>' +
      '<div>' + m('solo', 'ひとり', '物語つき') + m('coop', 'ふたりで協力', '逃げながら集める') + m('versus', 'ふたりで対戦', 'どっちが多く稼ぐか') + '</div>' +
      '<div>' + ['やさしい', 'ふつう', 'こわい'].map(function (n, i) { return btn('diff', n, 'data-v="' + i + '" class="' + (diff === i ? 'on' : '') + '"'); }).join('') + '</div>' +
      btn('begin', '屋敷に入る', 'class="main" data-f="1" style="border-color:#e0685a"') +
      '<small>' + (rec ? '最高 ' + yen(rec) + (best['true' + mode + diff] ? '　真の結末を見た' : '') + '<br>' : '') + '音が出ます。びっくりする演出があります（M：音を消す）' +
      (duo() && touchMode ? '<br>「ふたり」は、パソコンのキーボードかゲームパッドで遊べます' : '') + '</small>');
  }
  function rules() {
    state = 'rules';
    var ctl = duo()
      ? '<div><b>左の人</b><kbd>W</kbd><kbd>S</kbd> 前・後　<kbd>A</kbd><kbd>D</kbd> 向き<br><kbd>Space</kbd> 持つ・隠れる　<kbd>左Shift</kbd> 走る</div><div><b>右の人</b><kbd>↑</kbd><kbd>↓</kbd> 前・後　<kbd>←</kbd><kbd>→</kbd> 向き<br><kbd>Enter</kbd> 持つ・隠れる　<kbd>/</kbd> 走る</div>'
      : touchMode ? '<div><b>操作</b>左半分：歩く（大きく倒すと走る）<br>右半分：見まわす<br>ボタン：持つ・置く・隠れる</div>'
        : '<div><b>操作</b><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 歩く　マウスで見る<br><kbd>E</kbd>かクリック 持つ・隠れる<br><kbd>Shift</kbd> 走る（音が出る）</div>';
    show('<h2>' + (mode === 'versus' ? 'どっちが多く稼ぐか' : '生きて帰るために') + '</h2><div class="rules">' +
      '<div><b>お宝を玄関へ</b>ちょうちんのある玄関まで運ぶと、お金になる。' + (mode === 'versus' ? '7つ全部か、夜明けで終わり' : '玄関で長押しすると、そこで帰れる') + '</div>' +
      '<div><b>人形は、にらめば止まる</b>光を当てて見ている間は動けない。にらみ続けると消える</div>' +
      '<div><b>家守さまからは、逃げろ</b>白くて大きい。にらんでも止まらない。押し入れに隠れるか、玄関へ</div>' +
      '<div><b>大きいお宝</b>' + (mode === 'coop' ? 'ふたりで持つと速くて静か。ひとりだと引きずる。' : '引きずって運ぶ。遅くて、うるさい。') + '持つ間は明かりが消える</div>' +
      (mode === 'versus' ? '<div><b>捕まると</b>荷物を落として −¥5,000。落ちたお宝は横取りできる</div>' : '<div><b>お守り</b>捕まると1つ減る。なくなると、稼ぎが半分に</div>') +
      ctl + '</div>' + btn('go', 'はじめる', 'class="main" data-f="1"'));
  }
  function story() { state = 'story'; show('<div class="story">' + STORY[page] + '</div>' + btn('next', page < STORY.length - 1 ? 'つづき' : '屋敷へ', 'class="main" data-f="1"') + btn('skip', 'とばす')); }
  function begin() {
    Au.start(); hide(); clearIn();
    s = Sim.create({ players: duo() ? 2 : 1, versus: mode === 'versus', diff: diff, seed: (Date.now() & 0xfffffff) + 1 });
    state = 'play'; scare = null; say(mode === 'versus' ? 'たくさん運んだほうの勝ち！' : 'お宝を さがそう', 4);
    lock();
  }
  function resume() { hide(); clearIn(); state = 'play'; lock(); }
  // マウスで見まわせるようにする（ひとりのときだけ）
  function lock() {
    if (duo() || touchMode || !gc.requestPointerLock) return;
    try { var r = gc.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* 使えなくても矢印キーで遊べる */ }
  }
  function pause() {
    if (state !== 'play') return;
    state = 'pause';
    show('<h2>ひとやすみ</h2>' + btn('resume', 'つづける', 'class="main" data-f="1"') + btn('mute', Au.mute ? '音を出す' : '音を消す') + btn('title', 'タイトルへ'));
  }
  function finish(why) {
    state = 'end';
    var html, key = mode + diff;
    if (mode === 'versus') {
      var a = s.players[0].score, b = s.players[1].score;
      html = '<h2>' + (a === b ? '引き分け' : (a > b ? '左の人の勝ち！' : '右の人の勝ち！')) + '</h2><p style="font-size:26px">' + yen(a) + '　対　' + yen(b) + '</p><p>' + (Math.abs(a - b) <= 20000 ? '大接戦！ もう1回やれば、ひっくり返るかも' : '') + '</p>';
    } else {
      var rec = s.total > (best[key] || 0);
      if (rec) best[key] = s.total;
      if (why === 'true') best['true' + key] = 1;
      try { localStorage.setItem(SAVE, JSON.stringify(best)); } catch (e) { /* 保存できなくても遊べる */ }
      html = '<h2>' + ENDS[why][0] + '</h2><div class="story">' + ENDS[why][1] + '</div><p style="font-size:24px">運び賃 ' + yen(s.total) + (rec ? '　最高記録！' : '') + '</p><small>運び出したお宝 ' + s.done + ' / 5　捕まった回数 ' + s.caught + (why !== 'true' ? '<br>5つ全部運び出すと……？' : '') + '</small>';
    }
    show(html + '<div>' + btn('go', 'もう1回', 'class="main" data-f="1"') + btn('title', 'タイトルへ') + '</div>');
  }
  scr.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    Au.start();
    switch (b.dataset.a) {
      case 'mode': mode = b.dataset.v; title(); break;
      case 'diff': diff = +b.dataset.v; title(); break;
      case 'begin': if (mode === 'versus') rules(); else { page = 0; story(); } break;
      case 'next': if (++page < STORY.length) story(); else rules(); break;
      case 'skip': rules(); break;
      case 'go': begin(); break;
      case 'resume': resume(); break;
      case 'mute': Au.toggle(); state = 'play'; pause(); break;
      case 'title': s = null; title(); break;
    }
  });

  // ---------------------------------------------------------------
  // 操作
  // ---------------------------------------------------------------
  var keys = {}, look = { x: 0, y: 0 }, click = false, tp = {}, ts = { x: 0, y: 0 }, tact = false;
  function clearIn() { keys = {}; look.x = look.y = 0; click = tact = false; tp = {}; ts.x = ts.y = 0; $('stick').style.display = 'none'; }
  addEventListener('keydown', function (e) {
    if (e.code === 'KeyM' && !e.repeat) { Au.toggle(); return; }
    if (state === 'pause' && e.code === 'Escape') { resume(); return; }
    if (state !== 'play') return;
    if (e.code === 'Escape' || e.code === 'KeyP') { pause(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
    if (!e.repeat) keys[e.code] = true;
  });
  addEventListener('keyup', function (e) { keys[e.code] = false; if (e.code.indexOf('Shift') === 0 && !e.shiftKey) keys.ShiftLeft = keys.ShiftRight = false; });
  addEventListener('blur', function () { clearIn(); pause(); });
  document.addEventListener('pointerlockchange', function () { if (!document.pointerLockElement && state === 'play' && !duo() && !touchMode && s.t > .5) pause(); });
  document.addEventListener('mousemove', function (e) {
    if (!document.pointerLockElement) return;
    look.x -= Math.max(-200, Math.min(200, e.movementX)) * SENS; look.y -= Math.max(-200, Math.min(200, e.movementY)) * SENS;
  });
  gc.addEventListener('mousedown', function () { if (state !== 'play' || duo() || touchMode) return; if (!document.pointerLockElement) lock(); else click = true; });
  addEventListener('mouseup', function () { click = false; });
  gc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // タッチ：左がスティック、右が見まわし
  gc.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') return;
    e.preventDefault(); touchMode = true; document.body.classList.add('touch');
    var left = e.clientX < innerWidth * .45, k = $('stick');
    tp[e.pointerId] = { l: left, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    if (left) { k.style.display = 'block'; k.style.left = e.clientX + 'px'; k.style.top = e.clientY + 'px'; k.firstChild.style.transform = ''; }
  });
  addEventListener('pointermove', function (e) {
    var p = tp[e.pointerId]; if (!p) return;
    if (p.l) {
      var x = (e.clientX - p.sx) / 60, y = (e.clientY - p.sy) / 60, l = Math.hypot(x, y);
      if (l > 1.15) { x *= 1.15 / l; y *= 1.15 / l; }
      ts.x = x; ts.y = y; $('stick').firstChild.style.transform = 'translate(' + x * 45 + 'px,' + y * 45 + 'px)';
    } else { look.x -= (e.clientX - p.x) * .006; look.y -= (e.clientY - p.y) * .005; }
    p.x = e.clientX; p.y = e.clientY;
  });
  ['pointerup', 'pointercancel'].forEach(function (n) {
    addEventListener(n, function (e) { var p = tp[e.pointerId]; tact = false; if (!p) return; if (p.l) { ts.x = ts.y = 0; $('stick').style.display = 'none'; } delete tp[e.pointerId]; });
  });
  $('tact').addEventListener('pointerdown', function (e) { e.preventDefault(); tact = true; });
  function k(a) { return keys[a] ? 1 : 0; }
  function pad(i, o, dt) {                                // ゲームパッド：左で歩く、右で見る、A 持つ、B 走る
    var g;
    try { g = Array.prototype.filter.call(navigator.getGamepads(), function (p) { return p && p.connected; })[i]; } catch (e) { return; }
    if (!g) return;
    function ax(n) { var v = g.axes[n] || 0; return Math.abs(v) < .18 ? 0 : v; }
    function on(n) { return g.buttons[n] && g.buttons[n].pressed; }
    if (ax(0) || ax(1)) { o.mx = ax(0); o.mz = -ax(1); }
    o.turn -= ax(2) * 2.6 * dt; o.pitch -= ax(3) * 1.8 * dt;
    if (on(0)) o.act = true;
    if (on(1) || on(7)) o.run = true;
  }
  function inputs(dt) {
    var T = Sim.T.TURN * dt, r;
    if (duo()) r = [
      { mx: 0, mz: k('KeyW') - k('KeyS'), turn: (k('KeyA') - k('KeyD')) * T, pitch: 0, run: !!k('ShiftLeft'), act: !!k('Space') },
      { mx: 0, mz: k('ArrowUp') - k('ArrowDown'), turn: (k('ArrowLeft') - k('ArrowRight')) * T, pitch: 0, run: !!(k('Slash') || k('ShiftRight') || k('IntlRo')), act: !!k('Enter') }
    ];
    else {
      r = [{ mx: k('KeyD') - k('KeyA') + ts.x, mz: Math.max(k('KeyW'), k('ArrowUp')) - Math.max(k('KeyS'), k('ArrowDown')) - ts.y,
        turn: look.x + (k('ArrowLeft') - k('ArrowRight')) * T, pitch: look.y, run: !!(k('ShiftLeft') || k('ShiftRight')) || Math.hypot(ts.x, ts.y) > 1.02, act: !!(k('KeyE') || k('Space') || k('Enter')) || click || tact }];
    }
    look.x = look.y = 0;
    r.forEach(function (o, i) { pad(i, o, dt); });
    return r;
  }

  // ---------------------------------------------------------------
  // 出来事 → 音・せりふ
  // ---------------------------------------------------------------
  function say(text, time) { msg.text = text; msg.t = time || 3; }
  function events() {
    s.events.forEach(function (e) {
      var v = 1, pan = 0, b = null, it;
      if (e.x !== undefined) {
        s.players.forEach(function (p) { var dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 1; if (!b || d < b.d) b = { d: d, pan: (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / d * .8 }; });
        v = Math.min(1, 2.6 / (1 + b.d * .55)); pan = duo() ? 0 : b.pan;
      }
      Au.play(e, v, pan);
      switch (e.type) {
        case 'grab': it = s.items[e.item]; say(it.k.name + (it.k.yen ? '　' + yen(it.k.yen) : '　いっしょに、帰ろう') + (it.k.big ? (it.holders.length > 1 ? '　ふたりで持った！' : '　重い……引きずって運ぼう') : ''), 2.5); break;
        case 'deliver': say(e.item.k.memo && mode !== 'versus' ? e.item.k.memo : e.item.k.name + '　＋' + yen(e.item.k.yen), 5); break;
        case 'oni': say('家守さまが来る……　隠れろ！', 3); break;
        case 'onigone': if (!scare) say('……行ったようだ', 2.5); break;
        case 'finale': say('どこかで、おはるが泣いている。……連れて帰ろう', 7); break;
        case 'vanish': say('人形が消えた', 2); break;
        case 'caught': scare = { t: 0, i: e.i, by: e.by }; if (navigator.vibrate) navigator.vibrate(300); break;
      }
    });
    s.events.length = 0;
  }

  // ---------------------------------------------------------------
  // 3D の上に重ねる文字と演出
  // ---------------------------------------------------------------
  function size() {
    dpr = Math.min(1.75, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    Gfx.resize(Math.round(W * dpr), Math.round(H * dpr)); hud.width = Math.round(W * dpr); hud.height = Math.round(H * dpr);
  }
  addEventListener('resize', size);
  function txt(x, y, text, sz, col, al) {
    cx.font = 'bold ' + sz + 'px ' + FONT; cx.textAlign = al || 'left'; cx.textBaseline = 'middle'; cx.lineJoin = 'round'; cx.lineWidth = Math.max(3, sz * .2);
    cx.strokeStyle = 'rgba(0,0,0,.85)'; cx.strokeText(text, x, y); cx.fillStyle = col || '#efe6d4'; cx.fillText(text, x, y);
  }
  function bar(x, y, w, h, v, col) { cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); cx.fillStyle = col; cx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, v)), h); }
  function danger(p) {
    var d = 0, o = s.doll;
    if (Sim.safe(p.x, p.z)) return 0;
    if (o.gone <= 0) d = 1 - Math.hypot(o.x - p.x, o.z - p.z) / 9;
    if (s.oni.on > 0) d = Math.max(d, 1 - Math.hypot(s.oni.x - p.x, s.oni.z - p.z) / 14);
    return Math.max(0, d);
  }
  function prompt(p) {
    var key = touchMode ? 'ボタン' : duo() ? (p.i ? 'Enter' : 'Space') : 'E';
    if (p.hide >= 0) return key + '：出る' + (s.oni.saw === p.i && s.oni.on > 0 ? '　見られていた！' : '');
    if (p.closet >= 0) return key + '：押し入れに隠れる';
    if (p.near >= 0) { var it = s.items[p.near]; return key + '：' + it.k.name + (it.holders.length ? 'を いっしょに持つ' : 'を持つ') + (it.k.yen ? '（' + yen(it.k.yen) + '）' : ''); }
    return p.canLeave ? key + ' 長押し：' + yen(s.total) + ' 持って帰る' : '';
  }
  function view(p, x, w) {
    var f = Math.max(14, Math.min(22, Math.min(w, H * 1.6) / 38)), mid = x + w / 2, dg = danger(p), pr = prompt(p);
    cx.save(); cx.beginPath(); cx.rect(x, 0, w, H); cx.clip();
    var g = cx.createRadialGradient(mid, H / 2, H * .28, mid, H / 2, Math.max(w, H) * .68);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(' + Math.round(dg * 110) + ',0,0,' + (.55 + dg * .25) + ')'); cx.fillStyle = g; cx.fillRect(x, 0, w, H);
    if (p.hide >= 0) {                                    // 押し入れのすきま
      cx.fillStyle = '#060403'; cx.fillRect(x, 0, w * .36, H); cx.fillRect(x + w * .64, 0, w * .36, H); cx.fillRect(x, 0, w, H * .08); cx.fillRect(x, H * .92, w, H * .08);
    } else { cx.fillStyle = 'rgba(255,255,255,.5)'; cx.fillRect(mid - 1.5, H / 2 - 1.5, 3, 3); }
    if (pr) txt(mid, H * .62, pr, f, '#ffe3a0', 'center');
    if (p.canLeave && p.hold > 0) bar(mid, H * .66, 120, 6, p.hold / Sim.T.LEAVE, '#ffb35c');
    if (p.carry >= 0) {                                   // 玄関への矢印
      var a = Math.atan2(-(EXIT.x - p.x), -(EXIT.z - p.z)) - p.yaw;
      cx.save(); cx.translate(mid, H * .14); cx.rotate(-a); cx.fillStyle = 'rgba(255,170,70,.9)'; cx.beginPath(); cx.moveTo(0, -16); cx.lineTo(11, 10); cx.lineTo(0, 4); cx.lineTo(-11, 10); cx.fill(); cx.restore();
      txt(mid, H * .14 + 28, '玄関', f * .75, '#ffb35c', 'center');
    }
    if (p.stam < Sim.T.STAM - .05) bar(mid, H - 22, 120, 5, p.stam / Sim.T.STAM, p.tired ? '#d9473c' : '#9fd08a');
    if (mode === 'versus') txt(x + (p.i ? w - 14 : 14), H - 24, yen(p.score), f * 1.2, '#ffd86b', p.i ? 'right' : 'left');
    if (s.doll.gone <= 0 && s.doll.seen && p.light > .5 && Sim.los(p.x, p.z, s.doll.x, s.doll.z)) bar(mid, H * .42, 82, 4, s.doll.stare / Sim.T.STARE, '#e8dfcf');
    cx.restore();
  }
  // 捕まったとき：顔が飛び出す
  function face(x, w) {
    var q = Math.min(1, scare.t / .13), sh = (1 - Math.min(1, scare.t / 1.2)) * 16, r = Math.min(w, H) * (.2 + .24 * q + scare.t * .05), oni = scare.by === 'oni', g;
    function el(a, b, rx, ry, col) { cx.fillStyle = col; cx.beginPath(); cx.ellipse(a, b, rx, ry, 0, 0, 7); cx.fill(); }
    cx.save(); cx.beginPath(); cx.rect(x, 0, w, H); cx.clip(); cx.fillStyle = scare.t < .08 ? '#500' : '#020101'; cx.fillRect(x, 0, w, H);
    cx.translate(x + w / 2 + (Math.random() - .5) * sh, H / 2 + (Math.random() - .5) * sh);
    if (!oni) { el(0, -r * .1, r * 1.12, r * 1.2, '#0d0808'); cx.fillRect(-r * 1.1, 0, r * 2.2, r * 1.6); }
    g = cx.createRadialGradient(0, -r * .1, r * .1, 0, 0, r * 1.1); g.addColorStop(0, oni ? '#c9c5b8' : '#e8dccb'); g.addColorStop(1, oni ? '#2c2a27' : '#5a4436');
    el(0, 0, r * (oni ? .8 : .86), r * (oni ? 1.15 : 1), g);
    if (!oni) { cx.fillStyle = '#0d0808'; cx.fillRect(-r * .9, -r * 1.05, r * 1.8, r * .5); }
    [-1, 1].forEach(function (d) {
      el(d * r * .34, -r * .12, r * .23, r * (oni ? .36 : .22), '#000'); el(d * r * .34 + Math.random() * 2, -r * .12, r * .045, r * .045, oni ? '#fff' : '#f22');
      cx.strokeStyle = '#600'; cx.lineWidth = r * .03; cx.beginPath(); cx.moveTo(d * r * .34, r * .06); cx.lineTo(d * r * .36, r * .5); cx.stroke();
    });
    el(0, r * .52, r * (.16 + .1 * q), r * (.06 + .3 * q), '#150000'); cx.restore();
    if (scare.t > .6) txt(x + w / 2, H * .93, mode === 'versus' ? 'つかまった！ −¥5,000' : 'つかまった…… お守り あと' + s.lives, 24, '#ff6a5a', 'center');
  }
  function drawHud() {
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    if (!s || state === 'title') return;
    var w = W / s.players.length, f = Math.max(14, Math.min(22, W / 50)), sec = Math.ceil(s.time);
    s.players.forEach(function (p, i) { view(p, i * w, w); });
    if (duo()) { cx.fillStyle = '#000'; cx.fillRect(W / 2 - 2, 0, 4, H); }
    txt(W / 2, 22, '夜明けまで ' + Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2), f, sec < 30 ? '#ff9b6a' : '#efe6d4', 'center');
    if (mode !== 'versus') { txt(14, 22, yen(s.total) + '　' + s.done + '/5', f, '#ffd86b'); txt(W - 14, 22, 'お守り ' + new Array(Math.max(0, s.lives) + 1).join('●'), f, '#ff8d7a', 'right'); }
    if (msg.t > 0) {
      var fs = f * 1.15; cx.font = 'bold ' + fs + 'px ' + FONT;
      fs *= Math.min(1, (W - 30) / cx.measureText(msg.text).width);
      cx.globalAlpha = Math.min(1, msg.t * 2); txt(W / 2, H * .8, msg.text, fs, '#fff2d8', 'center'); cx.globalAlpha = 1;
    }
    if (scare) face(scare.i * w, w);
  }

  // ---------------------------------------------------------------
  var last = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.max(.001, Math.min(.05, (now - last) / 1000 || 0)), d = 0, v, pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    last = now; t += dt;
    if (state === 'play') {
      if (scare) { scare.t += dt; look.x = look.y = 0; if (scare.t > SCARE_TIME) scare = null; }
      else {
        Sim.step(s, inputs(dt), dt); events();
        if (touchMode) { var p = s.players[0]; $('tact').textContent = p.hide >= 0 ? '出る' : p.closet >= 0 ? '隠れる' : p.carry >= 0 ? '置く' : p.canLeave ? '帰る' : '持つ'; }
      }
      if (msg.t > 0) msg.t -= dt;
      if (s.state !== 'play' && !scare) finish(s.state);
    }
    if (s && state === 'play') s.players.forEach(function (p) { d = Math.max(d, danger(p)); });
    Au.update(dt, state === 'play' && !scare, d, !!s && s.oni.on > 0);
    v = s;
    if (!v) {                                             // タイトルの後ろ：廊下の奥の人形
      v = titleSim;
      v.players[0].yaw = Math.sin(t * .4) * .12; v.players[0].z = 27.4 + Math.sin(t * .2) * .4; v.doll.gone = 0; v.doll.x = 25; v.doll.z = 23.4; v.doll.yaw = Math.PI;
    }
    Gfx.draw(v, v.players.map(function (p, i) { var n = v.players.length; return [Math.round(pw * i / n), 0, Math.round(pw / n), ph]; }), t);
    drawHud();
  }
  if (!Gfx.init(gc)) { show('<h2>このブラウザでは 3D が表示できません</h2>'); return; }
  titleSim = Sim.create({ players: 1, diff: 0, seed: 3 }); size(); title(); requestAnimationFrame(loop);
  US.debug = { get s() { return s; }, get state() { return state; }, start: function (m, d) { mode = m; diff = d || 0; begin(); } };
})();
