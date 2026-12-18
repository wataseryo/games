/*
 * fx.js — 演出（火花・土ぼこり・衝撃の輪・実況の文字・判子・画面の揺れ・カメラの寄り）
 * シミュレーションの events を受けて、見た目と音を出す（design.md 10章）。
 * 「どのイベントで何を出すか」は handleEvent の1か所にまとめてある（artist が手を入れる場所）。
 * 演出は描画だけの話で、シミュレーションには一切書き戻さない。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, Audio = KS.Audio, KIM = C.KIMARITE;

  // ---- 調整用の定数（演出の長さ・量）----
  var POOL_SIZE = 420;            // 粒（火花・土ぼこり・紙吹雪）の上限。満杯なら新しい粒は出さない（60fps を守る）
  var WAVE_MAX = 12;              // 衝撃の輪・光の星の同時表示の上限
  var WORD_MAX = 4;               // 擬音の文字の同時表示の上限
  var STAMP_DELAY_MS = 750;       // 決着から判子までの間（決着スローを見せる）。場外なら「ポテッ」（LAND_DELAY_MS）の後に押す
  var FLASH_MS = 70;              // 衝突でコマが真っ白に光る長さ（明滅は1回だけ）
  var DENIED_MS = 180;            // 押せなかったときに矢印が震える長さ
  var PRESS_FLASH_MS = 140;       // 押した瞬間に矢印が白く光る長さ
  var HIT_FACE_MS = 600;          // 「><」の顔の長さ
  var KIAI_RING_MS = 380;         // 気合い・背水の赤い輪
  var RING_WAVE_MS = 260;         // 衝撃の輪
  var BURST_MS = 150;             // 衝突点の光の星
  var PUFF_MS = 220;              // 突進の踏み切りの輪
  var DASH_STRETCH_MS = 170;      // 突進の伸び（squash & stretch）
  var SQUASH_MS = 240;            // 衝突のつぶれ
  var WORD_MS = 650;              // 擬音（ゴン！ ドーン！ ポテッ）
  var ROPE_SWAY_MS = 560;         // 「残った！」で俵がたわむ長さ
  var LAND_DELAY_MS = 550;        // 場外から畳に落ちるまで（render の落下アニメ・audio の「ポテッ」と合わせる）
  var CAM_KICK_MS = 170;          // 衝突でカメラがぐっと寄る長さ
  var TRAIL_DUST_MS = 45;         // ふっ飛び中の土ぼこりの間隔
  var BRAKE_DUST_MS = 70;         // 俵のブレーキ中の土ぼこりの間隔
  var CONFETTI_FINAL = 110;       // 優勝が決まった判子の紙吹雪
  var CONFETTI_ROUND = 26;        // 1本取った判子の紙吹雪
  var SHAKE_FREQ = 0.075;         // 揺れの振動の速さ（rad/ms。約 12Hz の「ドン」）
  var REDUCED_SHAKE = 0.35;       // prefers-reduced-motion のときの揺れの倍率
  var COLORS = {
    spark: '#ffd25a', sparkHot: '#fff4c8', sparkTie: '#dfe8ff', wobbleStar: '#ffe066',
    dust: 'rgba(190,160,120,0.55)', dustDark: 'rgba(120,95,60,0.5)', tatamiDust: 'rgba(150,160,95,0.55)',
    confetti: ['#e8553d', '#2f6fd6', '#f0c040', '#fffaf0', '#4c9a3a', '#f3a3bf']
  };

  // 粒の種類: 1=線の火花 2=星の火花 3=土ぼこり（以上ワールド座標） 4=紙吹雪（画面座標）
  var particles = [];
  for (var i = 0; i < POOL_SIZE; i++) particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, kind: 0, size: 1, color: '#fff', rot: 0, spin: 0, g: 0 });
  var waves = [];        // 衝撃の輪 { kind: 'ring'|'burst'|'puff', x, y, t, max, big, rot }
  var words = [];        // 擬音 { text, x, y, t, dur, style, tilt }
  var later = [];        // 少し後に出す演出 { at, kind, p }
  var reducedMQ = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var fx = {
    now: 0,
    shakeAmp: 0, shakeT: 0, shakeX: 0, shakeY: 0, shakeDX: 0, shakeDY: 1, shakeScale: 1,
    zoom: 1, zoomTarget: 1, focusX: 0, focusY: 0, focusW: 0,   // focus はワールド座標（render のカメラが少し寄せる）
    camKick: 0, camKickT: 0, kickNow: 0,
    callout: null,     // { text, t, dur }
    stamp: null,       // { name, line, t, dur, tilt, kimarite, winner, final, dots }
    pendingStamp: null,
    bigFlash: 0,       // 大きな一撃の集中線（1回だけ）
    rope: null,        // 俵のたわみ { ang, t }
    koma: [newKomaFx(), newKomaFx()],
    lastCalloutText: '',
    beatAt: 0,
    silent: false,
    suppressDash: [0, 0]
  };
  function newKomaFx() {
    return { flash: 0, denied: 0, press: 0, hitFace: 0, kiai: 0, save: 0,
      dashT: -1e9, dashDX: 0, dashDY: 1, squashT: -1e9, squashDX: 0, squashDY: 1, squashAmt: 0, trailAt: 0, brakeAt: 0 };
  }
  function noop() {}
  function isReduced() { return !!(reducedMQ && reducedMQ.matches); }

  function reset() {
    // 紙吹雪（画面座標）だけは次のラウンドに入っても舞い終わるまで残す
    for (var i = 0; i < particles.length; i++) if (particles[i].kind !== 4) particles[i].alive = false;
    waves.length = 0; words.length = 0; later.length = 0;
    fx.shakeAmp = 0; fx.zoom = 1; fx.zoomTarget = 1; fx.focusW = 0; fx.callout = null; fx.stamp = null; fx.pendingStamp = null;
    fx.bigFlash = 0; fx.lastCalloutText = ''; fx.rope = null; fx.camKick = 0;
    fx.koma = [newKomaFx(), newKomaFx()];
  }

  function spawn(kind, x, y, vx, vy, life, size, color) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (p.alive) continue;
      p.alive = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.max = life; p.size = size; p.color = color; p.rot = Math.random() * 6.28;
      p.spin = (Math.random() - 0.5) * 12; p.g = 0;
      return p;
    }
    return null;
  }

  // ---- 実況の文字（同じ文字を続けて出さない）----
  function callout(text, dur) {
    if (text === fx.lastCalloutText && fx.callout && fx.now - fx.callout.t < fx.callout.dur) return;
    fx.lastCalloutText = text;
    fx.callout = { text: text, t: fx.now, dur: dur || C.CALLOUT_MS };
  }

  // 揺れ（dx, dy はワールドの向き。衝突の向きに沿って「ドン」と揺らす）
  function shake(amount, dx, dy) {
    var amp = Math.min(C.SHAKE_MAX_PX, amount) * fx.shakeScale * (isReduced() ? REDUCED_SHAKE : 1);
    if (amp < fx.shakeAmp * (1 - (fx.now - fx.shakeT) / C.SHAKE_DECAY_MS)) return;   // 今の揺れのほうが大きい
    var l = Math.sqrt((dx || 0) * (dx || 0) + (dy || 0) * (dy || 0));
    if (l > 0) { fx.shakeDX = dx / l; fx.shakeDY = dy / l; }
    else { var a = Math.random() * 6.28; fx.shakeDX = Math.cos(a); fx.shakeDY = Math.sin(a); }
    fx.shakeAmp = amp;
    fx.shakeT = fx.now;
  }
  // カメラがぐっと寄る（衝突の重さ）。揺れを控えめにする設定のときは出さない
  function kick(v) {
    if (isReduced()) return;
    var cur = fx.kickNow;
    fx.camKick = Math.max(cur, v); fx.camKickT = fx.now;
  }
  function focus(x, y) { fx.focusX = x; fx.focusY = y; }

  function sparks(x, y, nx, ny, atk, tie, wobble) {
    var k = Math.min(1, atk / 1100), wk = Math.min(1, (wobble || 0) / 150);
    var n = Math.round(C.SPARK_MIN + (C.SPARK_MAX - C.SPARK_MIN) * k + 10 * wk);
    for (var i = 0; i < n; i++) {
      var side = tie ? (i % 2 ? 1 : -1) : 1;
      var a = Math.atan2(ny, nx) + (tie ? Math.PI / 2 * side : 0) + (Math.random() - 0.5) * (tie ? 1.2 : 2.4);
      var sp = 220 + Math.random() * 520 * (0.5 + k + wk * 0.5);
      var col = tie ? COLORS.sparkTie : (i % 4 === 0 ? COLORS.sparkHot : COLORS.spark);
      spawn(i % 3 === 0 ? 2 : 1, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 220 + Math.random() * 220, 2 + Math.random() * 3 * (0.6 + k), col);
    }
  }
  function dust(x, y, n, spread, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.28, sp = 30 + Math.random() * (spread || 90);
      spawn(3, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 400 + Math.random() * 300, 6 + Math.random() * 8, color || COLORS.dust);
    }
  }
  // 後ろ向きの扇形に土ぼこり（突進の踏み切り・踏ん張り）
  function dustCone(x, y, dx, dy, n) {
    var base = Math.atan2(dy, dx);
    for (var i = 0; i < n; i++) {
      var a = base + (Math.random() - 0.5) * 1.6, sp = 60 + Math.random() * 120;
      spawn(3, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 320 + Math.random() * 240, 5 + Math.random() * 7, COLORS.dust);
    }
  }
  function squash(p, dx, dy, amt) {
    var kf = fx.koma[p];
    if (!kf) return;
    kf.squashT = fx.now; kf.squashDX = dx; kf.squashDY = dy; kf.squashAmt = amt;
  }
  function addWave(kind, x, y, max, big) {
    if (waves.length >= WAVE_MAX) waves.shift();
    waves.push({ kind: kind, x: x, y: y, t: fx.now, max: max, big: !!big, rot: Math.random() * 6.28 });
  }
  // 擬音。nx, ny は衝突の向き（render がこれと直角の側、2つのコマと矢印の外へ逃がして置く）
  function word(text, x, y, style, nx, ny) {
    if (words.length >= WORD_MAX) words.shift();
    words.push({ text: text, x: x, y: y, nx: nx || 0, ny: ny || 0, t: fx.now, dur: WORD_MS, style: style, tilt: (Math.random() - 0.5) * 0.24 });
  }
  function schedule(ms, kind, p) { later.push({ at: fx.now + ms, kind: kind, p: p }); }

  // 紙吹雪（画面座標。上から舞い落ちる）
  function confetti(n) {
    var Lr = KS.Render && KS.Render.L;
    if (!Lr || fx.silent) return;
    if (isReduced()) n = Math.round(n * 0.4);
    for (var i = 0; i < n; i++) {
      var p = spawn(4, Math.random() * Lr.W, -10 - Math.random() * Lr.H * 0.35, (Math.random() - 0.5) * 140, 40 + Math.random() * 160,
        1700 + Math.random() * 900, 5 + Math.random() * 4, COLORS.confetti[i % COLORS.confetti.length]);
      if (p) p.g = 240;
    }
  }
  // 判子のまわりの墨のはね（判子ごとに1回だけ作って、毎フレームは同じ形を描く）
  function inkDots() {
    var out = [], n = 5 + Math.floor(Math.random() * 4);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.28, d = 0.55 + Math.random() * 0.35;
      out.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.6, r: 0.015 + Math.random() * 0.035 });
    }
    return out;
  }

  /*
   * シミュレーションのイベント → 見た目と音（ここが演出の入口）
   * view: { localPlayer: オンラインでの自分（無ければ -1） }
   */
  function handleEvent(e, state, view) {
    var play = fx.silent ? noop : Audio.play;
    switch (e.type) {
      case 'roundStart': {
        // 判子は次のラウンドに入っても押し終わるまで残す（オンラインでは決着の確定が遅れて、判子の途中で次のラウンドが来るため。engineer）
        var keepStamp = fx.stamp, keepPending = fx.pendingStamp;
        reset();
        fx.stamp = keepStamp; fx.pendingStamp = keepPending;
        play('hyoshigi', 0);
        if (e.finalRound) callout('大一番！', 1300);
        break;
      }
      case 'go':
        play('hyoshigi', 1);
        callout('のこった！', 800);
        kick(0.03);
        break;
      case 'dash': {
        var kf = fx.koma[e.p], k = state.koma[e.p];
        kf.dashT = fx.now; kf.dashDX = e.dx; kf.dashDY = e.dy;
        if (fx.now > fx.suppressDash[e.p]) play('dash', e.p);
        if (e.edge || e.comeback) { kf.kiai = fx.now; play('kiai'); }
        if (k) {
          var bx = k.x - e.dx * k.radius, by = k.y - e.dy * k.radius;
          dustCone(bx, by, -e.dx, -e.dy, 7);
          addWave('puff', bx, by, PUFF_MS, false);
        }
        break;
      }
      case 'denied':
        fx.koma[e.p].denied = fx.now;
        break;
      case 'clash': {
        var tie = e.kind === 2;
        var big = !tie && e.atk >= C.BIG_HIT_ATK;
        var lk = state.koma[e.l];
        var wob = (!tie && lk) ? lk.wobble : 0;            // はじかれた側のぐらつき（高いほど派手に）
        var power = Math.min(1, e.atk / 1100);
        var hype = Math.min(1.6, power + wob / 200);
        // 勝った側 → 負けた側 の向き
        var dx = e.w === e.i ? e.nx : -e.nx, dy = e.w === e.i ? e.ny : -e.ny;
        fx.koma[e.i].flash = fx.now; fx.koma[e.j].flash = fx.now;
        if (!tie) {
          fx.koma[e.l].hitFace = fx.now;
          squash(e.l, dx, dy, 0.16 + 0.14 * power);
          squash(e.w, dx, dy, 0.07);
          var wk = state.koma[e.w];
          if (wk) dustCone(wk.x - dx * wk.radius, wk.y - dy * wk.radius, -dx, -dy, 4);   // 勝った側は踏ん張る
        } else {
          fx.koma[e.i].hitFace = fx.now; fx.koma[e.j].hitFace = fx.now;
          squash(e.i, e.nx, e.ny, 0.14); squash(e.j, e.nx, e.ny, 0.14);
        }
        sparks(e.x, e.y, tie ? e.nx : dx, tie ? e.ny : dy, e.atk, tie, wob);
        addWave('ring', e.x, e.y, RING_WAVE_MS, big || wob >= 100);
        addWave('burst', e.x, e.y, BURST_MS, big);
        shake(e.atk / C.SHAKE_DIV * (1 + wob / 250), dx, dy);
        kick(0.02 + 0.035 * hype);
        word(tie ? 'ガキン！' : (big || wob >= 100 ? 'ドーン！' : 'ゴン！'), e.x, e.y, tie ? 'tie' : (big || wob >= 100 ? 'big' : 'hit'), e.nx, e.ny);
        if (big) { fx.bigFlash = fx.now; callout('ふっとんだー！', 900); }
        play(tie ? 'tie' : 'clash', e.atk);
        break;
      }
      case 'save': {
        fx.koma[e.p].save = fx.now;
        dust(e.x, e.y, 10, 70);
        fx.rope = { ang: Math.atan2(e.y, e.x), t: fx.now };
        shake(4, e.x, e.y);
        callout('残った残った！', 1000);
        play('save');
        break;
      }
      case 'edgeSlow':
        callout('あぶなーい！', 900);
        fx.zoomTarget = C.ZOOM_EDGE_SLOW;
        if (state.koma[e.p]) focus(state.koma[e.p].x, state.koma[e.p].y);
        play('gasp');
        break;
      case 'out':
        play('out');
        dust(e.x, e.y, 8, 120);
        fx.zoomTarget = C.ZOOM_DECIDE;
        focus(e.x, e.y);
        schedule(LAND_DELAY_MS, 'land', e.p);
        break;
      case 'shrinkWarn':
        callout('土俵が せまくなるぞ！', 1300);
        play('rumble');
        break;
      case 'shrink':
        kick(0.02);
        play('beat');
        break;
      case 'oozume':
        callout('大詰め！', 1200);
        play('rumble');
        break;
      case 'decide': {
        var t = C.KIMARITE_TEXT[e.kimarite] || C.KIMARITE_TEXT[0];
        fx.pendingStamp = { at: fx.now + STAMP_DELAY_MS, name: t.name, line: t.line, kimarite: e.kimarite,
          winner: e.winner, final: e.matchWinner >= 0 };
        break;
      }
      case 'matchOver':
        play('win');
        break;
    }
  }

  // 少し後に出す演出（畳に「ポテッ」と落ちた瞬間など）
  function runLater(state) {
    for (var i = later.length - 1; i >= 0; i--) {
      var l = later[i];
      if (fx.now < l.at) continue;
      later.splice(i, 1);
      if (l.kind === 'land' && state && state.koma[l.p] && !state.koma[l.p].alive) {
        var k = state.koma[l.p];
        dust(k.x, k.y, 10, 110, COLORS.tatamiDust);
        word('ポテッ', k.x, k.y, 'soft');
        if (!fx.silent) Audio.play('land');
        shake(3, 0, 1);
      }
    }
  }

  // ふっ飛び中・俵のブレーキ中の土ぼこり（間隔を空けて出す）
  function trails(state) {
    if (!state || state.hitstop > 0) return;
    for (var i = 0; i < state.koma.length; i++) {
      var k = state.koma[i], kf = fx.koma[i];
      if (!kf || !k.alive) continue;
      var sp2 = k.vx * k.vx + k.vy * k.vy;
      if (k.knockActive && sp2 > 380 * 380 && fx.now - kf.trailAt > TRAIL_DUST_MS) {
        kf.trailAt = fx.now;
        var sp = Math.sqrt(sp2);
        var p = spawn(3, k.x - k.vx / sp * k.radius, k.y - k.vy / sp * k.radius, -k.vx * 0.08, -k.vy * 0.08, 360, 6 + Math.random() * 6, COLORS.dust);
        if (k.wobble >= 100) spawn(2, k.x, k.y, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 320, 2.5, COLORS.wobbleStar);
      }
      if (k.brake && fx.now - kf.brakeAt > BRAKE_DUST_MS) {
        kf.brakeAt = fx.now;
        var r = Math.sqrt(k.x * k.x + k.y * k.y) || 1;
        dustCone(k.x + k.x / r * k.radius * 0.8, k.y + k.y / r * k.radius * 0.8, k.x / r, k.y / r, 2);
      }
    }
  }

  // オンラインで押した瞬間の手ごたえ（音と矢印の光。シミュレーションには触らない）
  function pressFeedback(p, canDash) {
    var kf = fx.koma[p];
    kf.press = fx.now;
    if (canDash) {
      if (!fx.silent) Audio.play('dash', p);
      fx.suppressDash[p] = fx.now + 250;
    } else {
      kf.denied = fx.now;
    }
  }

  function update(dtMs, state) {
    fx.now += dtMs;
    var dt = dtMs / 1000;
    var dragDust = Math.pow(0.9, dtMs / 16.7), dragSpark = Math.pow(0.94, dtMs / 16.7), dragPaper = Math.pow(0.985, dtMs / 16.7);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (!p.alive) continue;
      p.life -= dtMs;
      if (p.life <= 0) { p.alive = false; continue; }
      var drag = p.kind === 3 ? dragDust : (p.kind === 4 ? dragPaper : dragSpark);
      p.vx *= drag; p.vy *= drag;
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += dt * (p.kind === 4 ? p.spin : 8);
    }
    for (i = waves.length - 1; i >= 0; i--) if (fx.now - waves[i].t > waves[i].max) waves.splice(i, 1);
    for (i = words.length - 1; i >= 0; i--) if (fx.now - words[i].t > words[i].dur) words.splice(i, 1);
    runLater(state);
    // 揺れ（衝突の向きに沿って行き来しながら減っていく）
    var el = fx.now - fx.shakeT, st = el / C.SHAKE_DECAY_MS;
    if (st >= 1 || fx.shakeAmp <= 0) { fx.shakeAmp = 0; fx.shakeX = 0; fx.shakeY = 0; }
    else {
      var amp = fx.shakeAmp * (1 - st), osc = Math.cos(el * SHAKE_FREQ);
      fx.shakeX = (fx.shakeDX * osc + (Math.random() - 0.5) * 0.4) * amp;
      fx.shakeY = (fx.shakeDY * osc + (Math.random() - 0.5) * 0.4) * amp;
    }
    // カメラの「ぐっ」と寄り
    var kt = (fx.now - fx.camKickT) / CAM_KICK_MS;
    fx.kickNow = kt >= 1 ? 0 : fx.camKick * (1 - kt) * (1 - kt);
    // カメラの寄り（スロー・決着のときだけ）
    if (state) {
      var slowNow = state.slow > 0 || (state.phase === C.PHASE.DECIDED && state.phaseTick < C.DECIDE_SLOW_TICKS);
      if (!slowNow && state.phase !== C.PHASE.DECIDED) fx.zoomTarget = 1;
      if (state.phase === C.PHASE.READY) { fx.zoomTarget = 1; }
    }
    var k = 1 - Math.pow(0.0005, dt);
    fx.zoom += (fx.zoomTarget - fx.zoom) * k;
    fx.focusW += ((fx.zoomTarget > 1 ? 1 : 0) - fx.focusW) * k;
    // 判子
    if (fx.pendingStamp && fx.now >= fx.pendingStamp.at) {
      var ps = fx.pendingStamp;
      fx.pendingStamp = null;
      fx.stamp = { name: ps.name, line: ps.line, t: fx.now, dur: C.KIMARITE_SHOW_MS + 300, tilt: (Math.random() - 0.5) * 0.22,
        kimarite: ps.kimarite, winner: ps.winner, final: ps.final, dots: inkDots() };
      if (!fx.silent) {
        Audio.play('stamp');
        if (ps.winner >= 0) Audio.play('cheer', ps.final ? 1 : 0);
      }
      shake(6, 0, 1);
      kick(0.025);
      // 紙吹雪は人が取ったときだけ（CPU の勝ち・オンラインの相手の勝ちでは出さない）
      if (ps.winner >= 0 && celebrate[ps.winner]) confetti(ps.final ? CONFETTI_FINAL : CONFETTI_ROUND);
    }
    trails(state);
    if (state && !fx.silent) soundLoops(state);
    Audio.bgm(fx.silent ? 0 : bgmLevel(state));
  }

  // BGM の盛り上がり: 0=止める 1=ふつう 2=土俵が縮む 3=大詰め・大一番
  function bgmLevel(state) {
    var app = KS.App && KS.App.app;
    if (!state || (app && app.paused) || state.phase === C.PHASE.MATCH_OVER) return 0;
    if (state.roundTick >= C.SHRINK_PHASE2_TICK || state.finalRound) return 3;
    if (state.roundTick >= C.SHRINK_START_TICK) return 2;
    return 1;
  }

  // 俵のブレーキ音と、土俵が縮む区間の太鼓（BGM が鳴っているときは BGM の太鼓が速くなるので鳴らさない）
  function soundLoops(state) {
    for (var i = 0; i < state.koma.length; i++) if (state.koma[i].brake && state.koma[i].alive) { Audio.play('brake'); break; }
    if (Audio.bgmPlaying()) return;
    if (state.phase !== C.PHASE.ACTIVE || state.roundTick < C.SHRINK_START_TICK || state.hitstop > 0) return;
    var interval = state.roundTick >= C.SHRINK_PHASE2_TICK ? 500 : 1000;
    if (fx.now - fx.beatAt >= interval) { fx.beatAt = fx.now; Audio.play('beat'); }
  }

  // 判子を出し終わるまでの残り時間（ms）。オンラインのリザルトの切り替えを待つのに使う
  function stampBusyMs() {
    var dur = C.KIMARITE_SHOW_MS + 300;
    if (fx.pendingStamp) return fx.pendingStamp.at - fx.now + dur;
    if (fx.stamp) return Math.max(0, fx.stamp.t + fx.stamp.dur - fx.now);
    return 0;
  }

  function setSilent(s) { fx.silent = !!s; }
  // 紙吹雪を出してよいプレイヤー [P1, P2]（main.js / online.js が試合の始めに決める）
  var celebrate = [true, true];
  function setCelebrate(mask) { celebrate = mask && mask.length === 2 ? [!!mask[0], !!mask[1]] : [true, true]; }
  // 画面に残った演出を全部消す（切断の札など、試合が途中で終わったとき。紙吹雪も消す）
  function clearAll() {
    for (var i = 0; i < particles.length; i++) particles[i].alive = false;
    reset();
  }
  function setShakeScale(v) { fx.shakeScale = v; }

  KS.Fx = {
    state: fx, particles: particles, waves: waves, words: words,
    reset: reset, handleEvent: handleEvent, update: update, pressFeedback: pressFeedback,
    callout: callout, setSilent: setSilent, setCelebrate: setCelebrate, clearAll: clearAll, stampBusyMs: stampBusyMs, setShakeScale: setShakeScale, isReduced: isReduced,
    FLASH_MS: FLASH_MS, DENIED_MS: DENIED_MS, PRESS_FLASH_MS: PRESS_FLASH_MS, HIT_FACE_MS: HIT_FACE_MS,
    KIAI_RING_MS: KIAI_RING_MS, DASH_STRETCH_MS: DASH_STRETCH_MS, SQUASH_MS: SQUASH_MS, ROPE_SWAY_MS: ROPE_SWAY_MS,
    LAND_DELAY_MS: LAND_DELAY_MS
  };
})(typeof window !== 'undefined' ? window : globalThis);
