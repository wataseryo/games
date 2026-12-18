/*
 * render.js — 描画。state と events を読むだけで、書き換えない
 * 座標：u は -1（左端）〜+1（右端）で 0 がネット。y は列の位置、z は高さ（上向き px）
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley, C = SV.C, Sim = SV.Sim;
  var PH = C.PHASE, K = C.KIND, G = C.GRADE, RS = C.REASON;
  var TAU = Math.PI * 2;
  var FONT = '"Hiragino Maru Gothic ProN","BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif';

  // 位置（u）
  var U_RECEIVE = 0.64, U_SETTER = 0.2, U_HIT = 0.12, U_BLOCK = 0.065, U_BASE = 0.64, U_SERVE = 0.95, U_APPROACH = 0.46;
  var SETTER_Y = 262;
  // 高さ（z）
  var Z_RECEIVE = 34, Z_SET = 82, Z_HIT = 108, Z_SERVE = 70, NET_H = 74, JUMP = 40;
  var BALL_R = 10;
  var RING = { R: 19, GROW: 1.9, MAX: 100 };
  var POP_LIFE = 0.95;
  var ROLE = {
    serve:   { text: 'サーブ', icon: '●', color: '#2aa7b8', sub: '打つ列' },
    receive: { text: 'レシーブ', icon: '◡', color: '#2f7fe0', sub: '来る列を！' },
    toss:    { text: 'トス', icon: '▲', color: '#d99a06', sub: '上げる列' },
    spike:   { text: 'スパイク', icon: '★', color: '#e0402f', sub: '打ちこむ列' },
    block:   { text: 'ブロック', icon: '▮', color: '#8250c4', sub: '止める列' },
    ready:   { text: 'かまえて', icon: '', color: '#3d566b', sub: '' },
    leave:   { text: 'まかせる', icon: '', color: '#4a5866', sub: '' },
    wait:    { text: '', icon: '', color: '#34495c', sub: '' }
  };
  var KEY_LABEL = [['W', 'S', 'X'], ['↑', '← →', '↓']];
  // 手の位置 [奥の手 x, y, 手前の手 x, y]（x は向きに合わせて反転）
  var HANDS = {
    ready: [13, -32, 15, -34], receive: [25, -30, 26, -33], set: [5, -84, 13, -84], serve: [16, -56, -8, -74],
    wind: [17, -80, -16, -76], swing: [10, -40, 25, -84], soft: [6, -44, 15, -88],
    block: [8, -94, 13, -94], half: [13, -66, 16, -68], dive: [4, -92, 10, -92],
    omiai: [24, -46, 22, -38], cheer: [-14, -86, 14, -86], sad: [-4, -24, 6, -24]
  };

  var cv, g, view = { w: 960, h: 540, scale: 1, dpr: 1, oy: 0, cx: 480, hw: 300, btn: 170, touch: false };
  var people = [], order = [], pops = [], flashes = [[0, 0, 0], [0, 0, 0]];
  var shake = 0, banner = null, faceMark = [-1, -1], time = 0;

  function init(canvas) { cv = canvas; g = cv.getContext('2d'); if (!g.roundRect) g.roundRect = g.rect; }

  /** cssW/cssH は（回した後の）横長の大きさ */
  function resize(cssW, cssH, dpr, touch) {
    view.scale = Math.min(cssW / C.VIEW_W, cssH / C.VIEW_H);
    view.dpr = dpr;
    view.w = cssW / view.scale; view.h = cssH / view.scale;
    view.oy = (view.h - C.VIEW_H) / 2;
    view.btn = view.w * (touch ? C.BUTTON_W_TOUCH : C.BUTTON_W_PC);
    view.cx = view.w / 2;
    view.hw = Math.min(520, (view.w - view.btn * 2) / 2 - 8);
    view.touch = touch;
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
  }
  function hitButton(pt) {
    var side = pt.x < view.btn ? 0 : pt.x > view.w - view.btn ? 1 : -1;
    if (side < 0) return null;
    return { side: side, lane: clamp(Math.floor(pt.y / view.h * 3), 0, 2) };
  }

  function reset() {
    people.length = 0; pops.length = 0; shake = 0; banner = null; faceMark = [-1, -1];
    for (var team = 0; team < 2; team++) for (var i = 0; i < 4; i++) {
      people.push({ team: team, i: i, u: sideOf(team) * (i === 3 ? U_SETTER : U_BASE), y: i === 3 ? SETTER_Y : C.LANE_Y[i], z: 0,
        pose: 'ready', run: 0, tu: 0, ty: 0, tj: 0, tag: '' });
    }
    order = people.slice();
  }
  function sideOf(team) { return team === 0 ? -1 : 1; }
  function sx(u, y) { return view.cx + u * view.hw * (0.88 + 0.12 * (y - 150) / 300); }
  function sy(y, z) { return view.oy + y - (z || 0); }
  function depth(y) { return 0.84 + 0.22 * (y - 190) / 220; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ============================================================ イベント → 演出
  function pop(text, u, y, z, color, size) {
    if (pops.length > 12) pops.shift();
    pops.push({ text: text, u: u, y: y, z: z, color: color, size: size || 24, life: 0 });
  }
  function onEvent(e, s, names) {
    var A = SV.Audio, sd = sideOf(e.team), y = e.lane !== undefined ? C.LANE_Y[e.lane] : 300;
    switch (e.type) {
      case 'serve': A.play('serve'); break;
      case 'receive': onReceive(e, s, sd, y); break;
      case 'claim': if (s.mode === C.MODE.COOP && e.team === 0 && s.phase === PH.FLIGHT) pop('オーライ！', sd * U_RECEIVE, y, 96, '#fff', 22); break;
      case 'toss': A.play('toss'); break;
      case 'spike': onSpike(e, sd); break;
      case 'block': A.play('jump'); if (e.dup) pop('かぶった！', sd * U_BLOCK, y, 130, '#ffb08a', 22); break;
      case 'stuff': A.play('stuff'); shake = 14; pop('どシャット！', sd * U_BLOCK, y, 150, '#fff27a', 40); break;
      case 'onetouch': A.play('touch'); pop('ワンタッチ！', sd * U_BLOCK, y, 140, '#bfe6ff', 26); break;
      case 'whiff':
        A.play('whiff');
        pop(e.reason === RS.EARLY ? '早い！' : '逆の列！', sd * U_RECEIVE, y, 92, '#ff9a8a', 24);
        break;
      case 'bump': A.play('bump'); break;
      case 'miss':
        A.play('floor');
        pop(e.reason === RS.OMIAI ? 'お見合い…' : 'とどかない！', sd * U_RECEIVE, y, 84, '#ff9a8a', 26);
        break;
      case 'point': onPoint(e, s, names); break;
      case 'over': A.play('over'); break;
    }
  }
  function onReceive(e, s, sd, y) {
    var u = sd * U_RECEIVE;
    for (var i = pops.length - 1; i >= 0; i--) if (pops[i].text === 'オーライ！') pops.splice(i, 1);   // 文字が重ならないように
    SV.Audio.play(['passA', 'passB', 'passC'][e.grade]);
    if (e.bump) pop('ごっつん！', u, y, 118, '#ff9a8a', 28);
    else if (e.cover) pop('ナイスカバー！', u, y, 124, '#8dffb0', 26);
    if (e.grade === G.C && e.late && !e.bump) { pop('顔面！', u, y, 118, '#ffb08a', 26); faceMark = [e.team * 4 + e.lane, s.t + 150]; }
    pop(C.GRADE_TEXT[e.grade], u, y, 88, ['#fff27a', '#d8f0ff', '#ffb08a'][e.grade], e.grade === G.A ? 32 : 24);
  }
  function onSpike(e, sd) {
    var A = SV.Audio, u = sd * U_HIT, y = C.LANE_Y[e.from];
    if (e.kind === K.STRONG) { A.play('spike'); shake = 8; }
    else if (e.kind === K.FEINT) { A.play('feint'); pop('フェイント', u, y, 150, '#e3b8ff', 24); }
    else { A.play('weak'); if (e.kind === K.CHANCE) pop('チャンスボール', u, y, 140, '#ccffee', 22); }
  }
  var WHY = ['', 'お見合い…', '逆の列に動いた！', '早く出すぎた！', 'どシャット！'];
  function onPoint(e, s, names) {
    SV.Audio.play('whistle');
    banner = { text: names[e.team] + 'の得点！', sub: WHY[e.reason] + (e.rally >= 6 ? '（ラリー ' + e.rally + '）' : ''), team: e.team, until: s.t + 84 };
  }
  function flashButton(side, lane) { flashes[side][lane] = 1; }

  // ============================================================ ボールの位置
  var ball = { u: 0, y: 0, z: 0, trail: 0, color: '' };
  function arc(out, u0, y0, z0, u1, y1, z1, k, peak) {
    out.u = lerp(u0, u1, k); out.y = lerp(y0, y1, k);
    out.z = lerp(z0, z1, k) + peak * 4 * k * (1 - k);
  }
  function lateDrop(late) { return Math.min(46, late * late * 0.35); }

  function flightPos(s, t, out) {
    var sd = sideOf(s.team), k = (t - s.t0) / (s.at - s.t0);
    var y1 = C.LANE_Y[s.lane], y0 = C.LANE_Y[s.fromLane], u0 = -sd * U_HIT, z0 = Z_HIT - lateDrop(s.hitLate), peak = 0;
    if (s.kind === K.SERVE) { u0 = -sd * U_SERVE; y0 = 300; z0 = Z_SERVE; peak = 86; }
    else if (s.kind === K.FEINT) peak = 56;
    else if (s.kind === K.WEAK) peak = 62;
    else if (s.kind === K.CHANCE) peak = 96;
    else if (s.kind === K.TOUCH) { u0 = sd * U_BLOCK; z0 = 96; peak = 60; }
    if (k <= 1) { arc(out, u0, y0, z0, sd * U_RECEIVE, y1, Z_RECEIVE, k, peak); return; }
    var m = t - s.at;   // 届いたあと（遅れて触るまで）
    out.u = sd * (U_RECEIVE + 0.006 * m); out.y = y1; out.z = Math.max(BALL_R, Z_RECEIVE - 2.4 * m);
  }
  function tossPos(s, t, out) {
    var sd = sideOf(s.team), k = (t - s.t0) / (s.at - s.t0);
    arc(out, sd * U_SETTER, SETTER_Y, Z_SET, sd * U_HIT, C.LANE_Y[s.tossLane], Z_HIT, Math.min(1, k), [22, 48, 74][s.grade]);
    if (k > 1) out.z -= lateDrop(t - s.at);
  }
  /** 得点後：床に落ちて転がる */
  function deadPos(s, m, out) {
    var sd = sideOf(s.team);
    if (s.reason === RS.SHUTOUT) {   // 打った側の足もとへ叩き落とされる
      m = Math.max(0, m - C.STUFF_FREEZE);
      var k = Math.min(1, m / 12), over = Math.max(0, m - 12);
      out.u = sd * (lerp(U_BLOCK, 0.26, k) + 0.004 * over); out.y = C.LANE_Y[s.fromLane];
      out.z = k < 1 ? lerp(100, BALL_R, k) : BALL_R + Math.max(0, 40 - over * 2) * Math.abs(Math.sin(over * 0.13));
    } else {
      out.u = sd * Math.min(1.1, U_RECEIVE + 0.05 + 0.007 * m); out.y = C.LANE_Y[s.lane];
      out.z = BALL_R + Math.max(0, 46 - m * 1.1) * Math.abs(Math.sin(m * 0.12));
    }
  }
  function computeBall(s, t) {
    var sd = sideOf(s.team);
    ball.trail = 0;
    switch (s.phase) {
      case PH.SERVE:
        ball.u = sd * (U_SERVE - 0.03); ball.y = 300; ball.z = 46 + Math.abs(Math.sin((t - s.t0) * 0.08)) * 18;
        break;
      case PH.FLIGHT:
        flightPos(s, t, ball);
        if (s.kind === K.STRONG) { ball.trail = 1; ball.color = '#ff5a45'; } else if (s.kind === K.FEINT) { ball.trail = 1; ball.color = '#c58bff'; }
        break;
      case PH.PASS:
        arc(ball, sd * U_RECEIVE, C.LANE_Y[s.lane], Z_RECEIVE, sd * U_SETTER, SETTER_Y, Z_SET, clamp((t - s.t0) / (s.at - s.t0), 0, 1), [52, 64, 98][s.grade]);
        break;
      case PH.TOSS: tossPos(s, t, ball); break;
      default: deadPos(s, t - s.t0, ball);
    }
  }

  // ============================================================ 選手の動き（すべて自動）
  function setTarget(p, u, y, pose, jump) { p.tu = u; p.ty = y; p.pose = pose; p.tj = jump || 0; }
  function jumpCurve(k, len) { var x = clamp(k / len, 0, 1); return 4 * x * (1 - x); }

  function targetFor(s, p, t) {
    var sd = sideOf(p.team), mine = p.team === s.team, y = p.i === 3 ? SETTER_Y : C.LANE_Y[p.i];
    p.tag = '';
    setTarget(p, sd * (p.i === 3 ? U_SETTER : U_BASE), y, 'ready');
    switch (s.phase) {
      case PH.SERVE: if (mine && p.i === 1) setTarget(p, sd * U_SERVE, 300, 'serve'); break;
      case PH.FLIGHT: flightTarget(s, p, t, sd, y, mine); break;
      case PH.PASS: if (mine) passTarget(s, p, t, sd, y); else blockTarget(s, p, t, sd, y); break;
      case PH.TOSS: if (mine) tossTarget(s, p, t, sd, y); else blockTarget(s, p, t, sd, y); break;
      default: pointTarget(s, p, t, sd, y);
    }
  }
  function flightTarget(s, p, t, sd, y, mine) {
    var age = t - s.t0, q;
    if (mine) {
      if (p.i === s.lane) setTarget(p, sd * (U_RECEIVE + 0.03), y, t - s.at > -24 ? 'receive' : 'ready');
      else if (age < 14 && s.kind !== K.SERVE) {
        for (q = 0; q < 3; q++) if (s.teamOf[q] === p.team && s.block[q] === p.i) setTarget(p, sd * U_BLOCK, y, 'block', jumpCurve(age, 16));
      }
    } else if (p.i === s.fromLane && s.kind !== K.SERVE && s.kind !== K.TOUCH && age < 18) {
      setTarget(p, sd * (U_HIT + 0.05), y, s.kind === K.FEINT ? 'soft' : 'swing', jumpCurve(age + 10, 28));
    }
  }
  function passTarget(s, p, t, sd, y) {
    if (p.i === 3) setTarget(p, sd * (U_SETTER + 0.02), SETTER_Y, t - s.at > -22 ? 'set' : 'ready');
    else if (p.i === s.lane && t - s.t0 < 16) setTarget(p, sd * (U_RECEIVE + 0.03), y, 'receive');
    else setTarget(p, sd * U_APPROACH, y, 'ready');
  }
  function tossTarget(s, p, t, sd, y) {
    var d = t - s.at;
    if (p.i === 3) setTarget(p, sd * (U_SETTER + 0.02), SETTER_Y, t - s.t0 < 14 ? 'set' : 'ready');
    else if (p.i === s.tossLane) {   // 打つ人：助走して、打点でいちばん高く
      var soft = s.spikeKind === K.FEINT && d >= C.FEINT_TELL;
      var air = d + 20;
      setTarget(p, sd * lerp(U_APPROACH, U_HIT + 0.05, clamp((d + 34) / 26, 0, 1)), y, air > 0 ? (soft ? 'soft' : 'wind') : 'ready', air > 0 ? jumpCurve(Math.min(air, 24), 40) : 0);
    } else setTarget(p, sd * lerp(U_APPROACH, 0.3, clamp((t - s.t0) / 24, 0, 1)), y, 'ready');
  }
  function blockTarget(s, p, t, sd, y) {
    var d = t - s.at;
    for (var q = 0; q < 3; q++) {
      if (s.teamOf[q] !== p.team || s.block[q] !== p.i) continue;
      var ready = t - s.blockAt[q] >= C.BLOCK_READY;
      if (p.pose === 'block' && !ready) continue;
      var jump = s.phase === PH.TOSS && d > -12 ? jumpCurve(Math.min(d + 12, 14), 28) : 0;
      setTarget(p, sd * U_BLOCK, y, ready ? 'block' : 'half', ready ? jump : jump * 0.5);
    }
  }
  function pointTarget(s, p, t, sd, y) {
    var m = t - s.t0, won = p.team === s.pointTeam;
    if (s.reason === RS.SHUTOUT && m < C.STUFF_FREEZE + 8 && p.i === s.fromLane) {
      if (won) setTarget(p, sd * U_BLOCK, y, 'block', 1); else setTarget(p, sd * (U_HIT + 0.05), y, 'swing', 0.7);
      return;
    }
    if (won) { p.pose = 'cheer'; p.tj = Math.abs(Math.sin(m * 0.12 + p.i)) * 0.35; return; }
    var mate = s.lane === 1 ? 0 : 1;
    if (s.reason === RS.OMIAI && (p.i === s.lane || p.i === mate)) {   // お見合い：「どうぞどうぞ」
      var mid = (C.LANE_Y[s.lane] + C.LANE_Y[mate]) / 2;
      setTarget(p, sd * (U_RECEIVE + (p.i === s.lane ? 0.02 : -0.05)), lerp(y, mid, 0.45), 'omiai');
    } else if (s.reason !== RS.SHUTOUT && p.i === s.lane && m < 60) setTarget(p, sd * (U_RECEIVE + 0.02), y, 'dive');
    else p.pose = 'sad';
  }

  function updatePeople(s, t, dt) {
    var k = 1 - Math.exp(-dt * 11), kz = 1 - Math.exp(-dt * 24);
    for (var i = 0; i < people.length; i++) {
      var p = people[i], u0 = p.u;
      targetFor(s, p, t);
      p.u += (p.tu - p.u) * k; p.y += (p.ty - p.y) * k;
      p.z += (p.tj * JUMP - p.z) * kz;
      p.run = Math.abs(p.u - u0) * view.hw > 0.7 ? p.run + dt * 16 : 0;
    }
    if (s.mode === C.MODE.COOP) tagPlayers(s);
  }
  /** 協力モード：触る選手の頭上に 1・2 の印 */
  function tagPlayers(s) {
    if (s.team === 1) {
      if (s.phase === PH.PASS || s.phase === PH.TOSS) for (var q = 0; q < 2; q++) if (s.block[q] >= 0) addTag(s.block[q], q);
      return;
    }
    if (s.phase === PH.SERVE) addTag(1, Sim.serverPlayer(s));
    else if (s.phase === PH.FLIGHT && s.claim >= 0) addTag(s.lane, s.claim);
    else if (s.phase === PH.PASS) { addTag(s.lane, s.receiver); addTag(3, Sim.tosser(s)); }
    else if (s.phase === PH.TOSS) addTag(s.tossLane, s.spiker);
  }
  function addTag(i, q) { people[i].tag += (people[i].tag ? '・' : '') + (q + 1); }

  // ============================================================ 選手の絵
  function line(x0, y0, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); if (x2 !== undefined) g.lineTo(x2, y2); g.stroke(); }
  function disc(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }

  function drawPerson(p, t) {
    var f = -sideOf(p.team), x = sx(p.u, p.y), y = sy(p.y, p.z), k = depth(p.y) * 1.12;
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x, sy(p.y) + 2, 18 * k, 6 * k, 0, 0, TAU); g.fill();
    g.save(); g.translate(x, y); g.scale(k, k);
    if (p.pose === 'dive') { g.translate(0, -12); g.rotate(f * 1.25); g.translate(0, 30); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    drawBody(p, f, t);
    g.restore();
    if (p.pose === 'block' || p.pose === 'half') drawWall(p, x + f * 10, y, k);
    if (p.tag) badge(p.tag, x, y - 92 * k);
  }
  function drawBody(p, f, t) {
    var low = p.pose === 'receive' || p.pose === 'ready' ? 5 : 0, bob = p.run ? Math.sin(p.run) * 1.5 : 0;
    var hip = -26 + low, sh = -50 + low + bob, hd = -65 + low + bob, lean = p.pose === 'receive' ? f * 4 : 0;
    var skin = '#f2c79b', hands = HANDS[p.pose], hx = lean + f * 1.5;
    var step = p.run ? Math.sin(p.run) * 9 : 0, w = low ? 9 : 6, swing = p.run && p.pose === 'ready' ? Math.sin(p.run) * 7 : 0;
    // 足
    g.strokeStyle = '#27323c'; g.lineWidth = 6;
    if (p.z > 8) { line(-4, hip, -5 - f * 5, hip + 12, -5 - f * 12, hip + 20); line(4, hip, 4 - f * 3, hip + 13, 4 - f * 9, hip + 23); }
    else { line(-4, hip, -w + step, 0); line(4, hip, w - step, 0); }
    // 奥の腕
    g.strokeStyle = skin; g.lineWidth = 5.5;
    line(lean - f * 7, sh + 4, f * (hands[0] - 2) - swing, hands[1] + low);
    // 胴（左チームは横じま、右は無地）
    g.fillStyle = C.TEAM_COLOR[p.team]; g.strokeStyle = C.TEAM_DARK[p.team]; g.lineWidth = 2;
    g.beginPath(); g.roundRect(lean - 10, sh, 20, hip - sh + 5, 6); g.fill();
    if (p.team === 0) { g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(lean - 10, sh + 5, 20, 3); g.fillRect(lean - 10, hip - 4, 20, 3); }
    g.beginPath(); g.roundRect(lean - 10, sh, 20, hip - sh + 5, 6); g.stroke();
    g.fillStyle = '#fff'; g.font = '700 12px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.i + 1, lean, (sh + hip) / 2 + 2);
    // 頭
    g.fillStyle = skin; disc(hx, hd, 10.5);
    g.fillStyle = p.team === 0 ? '#3a2a20' : '#20303a';
    g.beginPath(); g.arc(hx, hd - 1, 10.8, Math.PI * (f > 0 ? 0.85 : 1), Math.PI * (f > 0 ? 2 : 2.15)); g.fill();
    if (p.i === 3) { g.strokeStyle = '#fff'; g.lineWidth = 3; line(hx - 10, hd - 2, hx + 10, hd - 2); }   // セッターは鉢巻き
    g.fillStyle = '#222'; disc(lean + f * 6, hd + 2, 1.7);
    if (faceMark[0] === p.team * 4 + p.i && t < faceMark[1]) {   // 顔面レシーブの跡
      g.fillStyle = 'rgba(230,70,60,.75)'; disc(lean + f * 4, hd + 2, 6.5);
      g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); g.arc(lean + f * 4, hd + 2, 4, 0.5, 2.6); g.stroke();
    }
    // 手前の腕
    g.strokeStyle = skin; g.lineWidth = 5.5;
    line(lean + f * 7, sh + 4, f * (hands[2] + 2) + swing, hands[3] + low);
  }
  /** ブロックの壁（完成すると白く高くなる） */
  function drawWall(p, x, y, k) {
    var ready = p.pose === 'block', top = y - (ready ? 118 : 90) * k;
    g.globalAlpha = ready ? 0.8 : 0.35; g.fillStyle = ready ? '#fff' : C.TEAM_COLOR[p.team];
    g.beginPath(); g.roundRect(x - 5, top, 10, 46 * k, 4); g.fill();
    g.globalAlpha = 1; g.strokeStyle = C.TEAM_COLOR[p.team]; g.lineWidth = 2; g.stroke();
  }
  function badge(text, x, y) {
    g.font = '800 15px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    var w = Math.max(24, g.measureText(text).width + 14);
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - w / 2, y - 12, w, 24, 12); g.fill();
    g.fillStyle = '#16324a'; g.fillText(text, x, y + 1);
  }

  // ============================================================ コート
  function quad(u0, y0, u1, y1) {
    g.beginPath(); g.moveTo(sx(u0, y0), sy(y0)); g.lineTo(sx(u1, y0), sy(y0)); g.lineTo(sx(u1, y1), sy(y1)); g.lineTo(sx(u0, y1), sy(y1)); g.closePath();
  }
  function courtLine(u0, y0, u1, y1) { line(sx(u0, y0), sy(y0), sx(u1, y1), sy(y1)); }
  var LANE_TOP = [140, 242, 352], LANE_BOTTOM = [242, 352, 465];

  function drawCourt(s) {
    var l;
    g.fillStyle = '#17324a'; g.fillRect(-20, -20, view.w + 40, view.h + 40);
    quad(-1.12, 118, 1.12, 486); g.fillStyle = '#2c6b78'; g.fill();
    for (l = 0; l < 3; l++) {
      quad(-1, LANE_TOP[l], 0, LANE_BOTTOM[l]); g.fillStyle = l === 1 ? '#e9b173' : '#e2a564'; g.fill();
      quad(0, LANE_TOP[l], 1, LANE_BOTTOM[l]); g.fillStyle = l === 1 ? '#dcb57c' : '#d4aa6d'; g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
    quad(-1, 140, 1, 465); g.stroke();
    courtLine(-0.34, 140, -0.34, 465); courtLine(0.34, 140, 0.34, 465);
    g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.setLineDash([8, 7]);
    courtLine(-1, 242, 1, 242); courtLine(-1, 352, 1, 352); g.setLineDash([]);
    g.fillStyle = 'rgba(90,50,10,.5)'; g.font = '800 20px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (l = 0; l < 3; l++) for (var sd = -1; sd <= 1; sd += 2) g.fillText(C.LANE_NAME[l], sx(sd * 0.93, C.LANE_Y[l]), sy(C.LANE_Y[l]));
    // ボールの行き先の列を光らせる
    if (s.phase === PH.FLIGHT) highlight(s.team, s.lane, s.kind === K.STRONG ? '255,80,60' : s.kind === K.FEINT ? '190,120,255' : '255,235,80', 0.5 + 0.15 * Math.sin(time * 14), 1);
    else if (s.phase === PH.TOSS) highlight(s.team, s.tossLane, '255,235,80', 0.35, 0.4);
  }
  function highlight(team, lane, rgb, alpha, uMax) {
    var sd = sideOf(team), y = C.LANE_Y[lane];
    quad(0, LANE_TOP[lane], sd * uMax, LANE_BOTTOM[lane]); g.fillStyle = 'rgba(' + rgb + ',' + alpha.toFixed(2) + ')'; g.fill();
    if (uMax < 1) return;
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4;
    for (var i = 0; i < 3; i++) { var x = sx(sd * (0.2 + i * 0.12), y); line(x - sd * 7, sy(y) - 9, x + sd * 5, sy(y), x - sd * 7, sy(y) + 9); }
  }
  function drawNet() {
    var yT = 136, yB = 470, x = sx(0, yT);
    g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x - 3, sy(yT, NET_H), 6, yB - yT + NET_H - 22);
    g.strokeStyle = '#fff'; g.lineWidth = 5; line(x, sy(yT, NET_H), x, sy(yB, 22));
    g.strokeStyle = 'rgba(30,50,70,.45)'; g.lineWidth = 1;
    for (var i = 0; i < 24; i++) { var y = sy(yT, NET_H) + 6 + i * 16; line(x - 2.5, y, x + 2.5, y); }
    g.strokeStyle = '#33424e'; g.lineWidth = 7; line(x, sy(yB, 22), x, sy(yB, 0));
  }

  // ============================================================ ボールと輪
  var TRAIL = 7, tail = { u: 0, y: 0, z: 0 };
  function drawBall(s, t) {
    var x = sx(ball.u, ball.y), y = sy(ball.y, ball.z), i;
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(x, sy(ball.y) + 2, 11, 5, 0, 0, TAU); g.fill();
    if (ball.trail) {
      g.fillStyle = ball.color;
      for (i = TRAIL; i >= 1; i--) {
        flightPos(s, Math.max(s.t0, t - i * 1.3), tail);
        g.globalAlpha = 0.5 * (1 - i / (TRAIL + 1));
        disc(sx(tail.u, tail.y), sy(tail.y, tail.z), BALL_R * (1.15 - i * 0.07));
      }
      g.globalAlpha = 1;
    }
    g.save(); g.translate(x, y); g.rotate(t * 0.14 * -sideOf(s.team));
    g.fillStyle = '#fffdf2'; g.strokeStyle = '#37424c'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, BALL_R, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#2b78c4'; g.beginPath(); g.arc(-7, 0, 9, -0.9, 0.9); g.stroke();
    g.strokeStyle = '#e0a21b'; g.beginPath(); g.arc(7, 0, 9, 2.25, 4.05); g.stroke();
    g.restore();
  }

  /** 押しどきの輪：白い印と重なった瞬間が「いま」。色は、いま押すと何になるか */
  function drawRing(s, t) {
    var d = t - s.at, sd = sideOf(s.team), col, now, x, y;
    if (s.phase === PH.FLIGHT && s.claim < 0) {
      var w = Sim.receiveWindow(s);
      x = sx(sd * U_RECEIVE, C.LANE_Y[s.lane]); y = sy(C.LANE_Y[s.lane], Z_RECEIVE);
      now = d >= w[0][0] && d <= w[0][1];
      col = now ? '#fff27a' : d >= w[1][0] && d <= w[1][1] ? '#7ef0a5' : d >= w[2][0] ? '#6fc4ff' : '#fff';
    } else if (s.phase === PH.TOSS && s.spikeKind < 0) {
      x = sx(sd * U_HIT, C.LANE_Y[s.tossLane]); y = sy(C.LANE_Y[s.tossLane], Z_HIT);
      now = Math.abs(d) <= C.SPIKE_JUST;
      col = now ? '#ff4a35' : d < C.FEINT_FROM ? '#fff' : d < 0 ? '#d09bff' : '#9fb2bf';
    } else return;
    circle(x, y, RING.R, 3, '#fff');
    circle(x, y, clamp(RING.R - d * RING.GROW, 6, RING.MAX), 5, col);
    if (now) { g.globalAlpha = 0.5; g.fillStyle = col; disc(x, y, RING.R); g.globalAlpha = 1; }
  }
  function circle(x, y, r, width, color) {
    g.beginPath(); g.arc(x, y, r, 0, TAU);
    g.lineWidth = width + 3; g.strokeStyle = 'rgba(10,25,40,.55)'; g.stroke();
    g.lineWidth = width; g.strokeStyle = color; g.stroke();
  }

  // ============================================================ 左右のボタン
  function drawButtons(s, o) {
    for (var side = 0; side < 2; side++) {
      var p = o.solo ? 0 : side, role = Sim.roleOf(s, p), w = view.btn, x = side ? view.w - w : 0, h = view.h / 3;
      var done = (role === 'receive' && s.claim >= 0 && s.mode !== C.MODE.COOP) || (role === 'spike' && s.spikeKind >= 0);
      var hint = o.practice && role === 'receive' ? s.lane : -1;   // れんしゅうでは、来る列のボタンも光る
      for (var l = 0; l < 3; l++) drawButton(side, l, x, l * h, w, h, ROLE[role], { done: done, hint: hint === l, dead: role === 'toss' && s.grade === G.C && l === 1 });
      g.fillStyle = C.TEAM_COLOR[s.teamOf[p]]; g.fillRect(side ? x : x + w - 6, 0, 6, view.h);
      if (s.mode === C.MODE.COOP) badge((side + 1) + 'P', side ? x + 28 : x + w - 28, 20);
    }
  }
  function drawButton(side, l, x, y, w, h, R, st) {
    var mx = x + w / 2, my = y + h / 2, fl = flashes[side][l];
    g.fillStyle = '#17324a'; g.fillRect(x, y, w, h);
    g.globalAlpha = st.done ? 0.5 : 1; g.fillStyle = st.dead ? '#4a5560' : R.color; g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3); g.globalAlpha = 1;
    if (st.hint) { g.fillStyle = 'rgba(255,240,120,' + (0.4 + 0.2 * Math.sin(time * 10)).toFixed(2) + ')'; g.fillRect(x, y, w, h); }
    if (fl > 0) { g.fillStyle = 'rgba(255,255,255,' + (fl * 0.6).toFixed(2) + ')'; g.fillRect(x, y, w, h); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = st.dead ? '#8b98a3' : '#fff';
    g.font = '800 ' + Math.min(50, w * 0.36) + 'px ' + FONT; g.fillText(C.LANE_NAME[l], mx, my - 34);
    g.font = '800 ' + Math.min(30, w * 0.2) + 'px ' + FONT; g.fillText(R.text, mx, my + 10);
    g.globalAlpha = 0.9; g.font = '700 ' + Math.min(17, w * 0.125) + 'px ' + FONT;
    if (R.icon && !st.dead) g.fillText(R.icon + ' ' + R.sub, mx, my + 38);
    if (!view.touch) { g.globalAlpha = 0.75; g.font = '700 14px ' + FONT; g.fillText('[' + KEY_LABEL[side][l] + ']', mx, my + 62); }
    g.globalAlpha = 1;
  }

  // ============================================================ 文字
  function outlined(text, x, y, size, color) {
    g.font = '800 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = size * 0.22; g.strokeStyle = 'rgba(16,36,54,.9)'; g.strokeText(text, x, y);
    g.fillStyle = color; g.fillText(text, x, y);
  }
  var NAME_COLOR = ['#ffb25e', '#5fe0a0'];
  function drawHud(s, o, t) {
    if (o.practice) outlined('れんしゅう', view.cx, 28, 24, '#fff');
    else {
      outlined(s.score[0] + ' - ' + s.score[1], view.cx, 28, 38, '#fff');
      outlined(o.names[0], view.cx - 120, 62, 18, NAME_COLOR[0]); outlined(o.names[1], view.cx + 120, 62, 18, NAME_COLOR[1]);
    }
    if (s.crossings >= 2) outlined('ラリー ' + s.crossings, view.cx, 62, 18, s.crossings > C.RALLY_SPEEDUP_FROM ? '#ffd35c' : '#cfe3f2');
    var showBanner = banner && t < banner.until && s.phase >= PH.POINT;
    var hint = o.practice ? practiceHint(s) : turnHint(s, o);
    if (hint && !showBanner) outlined(hint, view.cx, view.h - 26, 21, '#fff');
    if (showBanner && t - s.t0 > 14) {
      outlined(banner.text, view.cx, view.oy + 270, 44, NAME_COLOR[banner.team]);
      outlined(banner.sub, view.cx, view.oy + 316, 26, '#fff');
    }
  }
  var PRACTICE = {
    serve: 'サーブ：打ちたい列を押そう', receive: 'ボールが来る列を、輪が重なったときに！', toss: 'トス：上げる列をえらぼう',
    spike: '打ちこむ列を、輪が重なったときに！（早いとフェイント）', block: 'ブロック：打ってくる列を押して、壁をつくろう', ready: '相手のサーブ。どの列に来る？', wait: '相手のばん。かまえて！'
  };
  function practiceHint(s) { return s.phase === PH.POINT ? '' : PRACTICE[Sim.roleOf(s, 0)] || ''; }
  function turnHint(s, o) {
    if (s.phase !== PH.SERVE) return '';
    var who = s.mode === C.MODE.COOP && s.server === 0 ? (s.serveTurn + 1) + 'P' : o.names[s.server];
    return who + ' のサーブ' + (s.cpuLevel[Sim.serverPlayer(s)] < 0 ? '（列を押す）' : '');
  }
  function drawPops(dt) {
    for (var i = pops.length - 1; i >= 0; i--) {
      var p = pops[i]; p.life += dt;
      if (p.life > POP_LIFE) { pops.splice(i, 1); continue; }
      var grow = p.life < 0.1 ? 0.6 + p.life * 5 : 1.1 - Math.min(0.1, p.life - 0.1);
      g.globalAlpha = p.life > 0.7 ? (POP_LIFE - p.life) * 4 : 1;
      outlined(p.text, sx(p.u, p.y), Math.max(24, sy(p.y, p.z + Math.min(p.life, 0.3) * 40)), p.size * grow, p.color);
      g.globalAlpha = 1;
    }
  }

  // ============================================================ 1フレーム
  function byY(a, b) { return a.y - b.y; }
  /** alpha: 次の tick までの割合（なめらかに見せるため） */
  function draw(s, alpha, dt, o) {
    var t = s.t + alpha, i;
    time += dt;
    for (i = 0; i < 6; i++) { var fl = flashes[i < 3 ? 0 : 1]; fl[i % 3] = Math.max(0, fl[i % 3] - dt * 6); }
    shake = Math.max(0, shake - dt * 40);
    var z = view.scale * view.dpr, off = Math.sin(time * 90) * Math.min(4, shake);
    g.setTransform(z, 0, 0, z, 0, 0);
    g.save(); g.translate(off, off * 0.5);
    computeBall(s, t);
    var frozen = s.phase === PH.POINT && s.reason === RS.SHUTOUT && t - s.t0 < C.STUFF_FREEZE;   // どシャットの「止め」は絵だけ
    if (!frozen || t - s.t0 < 2) updatePeople(s, t, dt);
    drawCourt(s);
    drawNet();
    order.sort(byY);
    for (i = 0; i < order.length; i++) drawPerson(order[i], t);
    drawRing(s, t);
    drawBall(s, t);
    g.restore();
    if (o.idle) return;   // タイトルの後ろでは、コートだけ
    drawButtons(s, o);
    drawHud(s, o, t);
    drawPops(dt);
  }

  SV.Render = { init: init, resize: resize, reset: reset, draw: draw, onEvent: onEvent, flashButton: flashButton, hitButton: hitButton, view: view };
})(window);
