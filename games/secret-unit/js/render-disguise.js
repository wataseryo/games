/*
 * render-disguise.js — ④見破りの絵: 館主が現像した写真（上）と、柱の前の人の列（下）
 * 背丈が見て分かるよう、写真にも列にも同じ「柱の目盛り」（3本の線）を描く。線は頭のてっぺんの高さ。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, People = NN.People, R = NN.Render, core = R.core;

  var PAL = R.PAL;
  var PHOTO_BAND = 0.40;        // 上の写真の帯（高さの割合）
  var MAX_SCALE = Math.max.apply(null, C.DISGUISE_HEIGHT_SCALE);
  var HEIGHT_MARK_LABELS = ['高', '中', '低'];
  var photoRect = { x: 0, y: 0, w: 0, h: 0 };   // タップ判定用

  // ---- ④の演出の調整値 ----
  var DG = {
    PHOTO_TILT: -0.025,         // 写真の傾き（ラジアン。机に置いた感じ）
    DEVELOP_SEC: 0.3,           // 段の始めに写真が現像液から浮かぶ時間（写真を見る時間を削らないよう短く）
    DEVELOP_DARK: 0.55,         // そのときの暗さ（始めから人物は見分けられる）
    FLIP_SEC: 0.18,             // 写真を伏せる・返すときの裏返し
    FOCUS_SEC: 0.28,            // 見破り: ぼけからピントが合うまで（効果音 focusDone のシャッターと合わせる）
    FOCUS_BLUR_PX: 8,           // ぼけの幅（縮尺1のとき）
    MISS_SEC: 0.9,              // 人違い: 写真の重ね（ずれ）を見せる時間
    MISS_BLINK_SEC: 0.3,        // 合わない所の赤い印の点滅の周期（2回だけ）
    MISS_BLINKS: 2,
    PILLAR_W: 9,                // 柱の幅
    BAND_FILL: ['rgba(255,226,160,0.07)', 'rgba(255,226,160,0.035)']   // 目盛りの間の帯（背丈の段が見分けやすいように）
  };
  // 合わない所の印の位置（人の足元からの高さ。縮尺1・背丈ふつうのとき）
  var MISS_SPOT = { shoes: { x: 0, y: -6, r: 16 }, item: { x: 27, y: -28, r: 16 }, glasses: { x: 0, y: -74, r: 13 }, hat: { x: 0, y: -82, r: 18 } };

  // 柱の目盛り: footY・縮尺 s に合わせて、背丈3段の頭の高さに線。hiIndex の線は強調（選んだ人の背丈）
  function drawHeightMarks(x0, x1, footY, s, color, hiIndex, onPhoto) {
    var ctx = core.ctx;
    var ys = [];
    for (var i = 0; i < C.DISGUISE_HEIGHT_SCALE.length; i++) ys.push(footY - People.HEAD_TOP * s * C.DISGUISE_HEIGHT_SCALE[i]);
    ctx.save();
    // 段の間をうっすら塗り分ける（「高」と「中」の間に頭が来るか、が一目で分かる）
    if (!onPhoto) {
      for (i = 0; i < ys.length - 1; i++) { ctx.fillStyle = DG.BAND_FILL[i % 2]; ctx.fillRect(x0 + DG.PILLAR_W + 4, ys[i], x1 - x0, ys[i + 1] - ys[i]); }
    }
    // 柱（木）
    var px = x0 + 2, pTop = ys[0] - 12;
    ctx.fillStyle = onPhoto ? 'rgba(90,67,48,0.5)' : PAL.wood;
    ctx.fillRect(px, pTop, DG.PILLAR_W, footY - pTop);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px + 1, pTop, 2, footY - pTop);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.font = 'bold 12px ' + NN.FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (i = 0; i < ys.length; i++) {
      var hi = i === hiIndex;
      ctx.strokeStyle = hi ? PAL.markStrong : color;
      ctx.lineWidth = hi ? 2.5 : 1.5;
      ctx.beginPath(); ctx.moveTo(px + DG.PILLAR_W, ys[i]); ctx.lineTo(x1, ys[i]); ctx.stroke();
      // 柱の刻みと字（字は柱の上に白抜きで）
      ctx.fillStyle = hi ? PAL.markStrong : (onPhoto ? 'rgba(60,40,20,0.9)' : '#f6e6c4');
      ctx.fillRect(px, ys[i] - 1, DG.PILLAR_W + 3, 2);
      if (!onPhoto) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(px + DG.PILLAR_W + 3, ys[i] - 8, 16, 16);
        ctx.fillStyle = hi ? PAL.markStrong : '#f6e6c4';
        ctx.fillText(HEIGHT_MARK_LABELS[i], px + DG.PILLAR_W + 11, ys[i] + 1);
      } else {
        ctx.fillText(HEIGHT_MARK_LABELS[i], px + DG.PILLAR_W + 9, ys[i] - 6);
      }
    }
    ctx.restore();
  }

  // 写真の中身（表）。人はぼかさずに描く
  function drawPhotoFace(G, ix, iy, iw, ih) {
    var ctx = core.ctx, dg = G.m.disguise;
    ctx.fillStyle = PAL.photoBg; ctx.fillRect(ix, iy, iw, ih);
    // 写真館の白い背景幕（店先写真らしく）
    ctx.fillStyle = 'rgba(255,245,225,0.25)'; ctx.fillRect(ix + iw * 0.2, iy, iw * 0.6, ih * 0.85);
    ctx.save();
    ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
    var footY = iy + ih - 8;
    var s = Math.min((ih - 10) / (People.HEIGHT * MAX_SCALE), 1.3);
    drawHeightMarks(ix, ix + iw - 4, footY, s, 'rgba(60,40,20,0.7)', -1, true);
    People.drawPerson(ctx, dg.photo, ix + iw / 2 + 8, footY, s, null);
    ctx.restore();
  }

  // 写真の裏（伏せたとき）: 写真館の裏判と、見返しの案内
  function drawPhotoBack(G, ix, iy, iw, ih) {
    var ctx = core.ctx, ph = G.ph;
    ctx.fillStyle = '#efe6d2'; ctx.fillRect(ix, iy, iw, ih);
    ctx.strokeStyle = 'rgba(90,70,51,0.25)'; ctx.lineWidth = 1;
    for (var y = iy + 10; y < iy + ih; y += 10) { ctx.beginPath(); ctx.moveTo(ix + 6, y); ctx.lineTo(ix + iw - 6, y); ctx.stroke(); }
    ctx.strokeStyle = PAL.shu; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ix + iw - 22, iy + 22, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PAL.shu; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px ' + NN.FONT_MINCHO; ctx.fillText('み', ix + iw - 22, iy + 23);
    ctx.fillStyle = '#4a3420';
    ctx.font = 'bold 15px ' + NN.FONT;
    ctx.fillText('伏せた写真', ix + iw / 2, iy + ih / 2 - 4);
    ctx.font = 'bold 12px ' + NN.FONT;
    ctx.fillText(ph.peeksLeft > 0 ? 'タップで見返す（' + ph.peeksLeft + '回）' : 'もう見返せない', ix + iw / 2, iy + ih / 2 + 16);
  }

  function drawPhoto(G) {
    var ctx = core.ctx, view = core.view, ph = G.ph, st = G.stateTime;
    var bandH = view.H * PHOTO_BAND;
    var h = bandH - 14, w = Math.min(view.W * 0.5, h * 0.95);
    var x = (view.W - w) / 2, y = 7;
    photoRect.x = x; photoRect.y = y; photoRect.w = w; photoRect.h = h;
    // 伏せる・返すときの裏返し（横につぶれて、もう片面）
    var hidden = !!ph.photoHidden;
    if (ph._photoHidden === undefined) ph._photoHidden = hidden;
    if (ph._photoHidden !== hidden) { ph._photoHidden = hidden; ph._flipT = st; }
    var fk = ph._flipT === undefined ? 1 : Math.min(1, (st - ph._flipT) / DG.FLIP_SEC);
    var sx = Math.abs(Math.cos(fk * Math.PI));               // 1 → 0 → 1
    var showBack = fk < 0.5 ? !hidden : hidden;
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2); ctx.rotate(DG.PHOTO_TILT); ctx.scale(Math.max(0.04, sx), 1); ctx.translate(-w / 2, -h / 2);
    // 影・白い縁・押さえのテープ
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(4, 5, w, h);
    ctx.fillStyle = PAL.photoEdge; ctx.fillRect(0, 0, w, h);
    var pad = 7, iw = w - pad * 2, ih = h - pad * 2 - 12;
    if (showBack) drawPhotoBack(G, pad, pad, iw, ih);
    else drawPhotoFace(G, pad, pad, iw, ih);
    // 現像: 段の始めは暗いセピアから浮かび上がる
    if (st < DG.DEVELOP_SEC && !showBack) {
      ctx.globalAlpha = DG.DEVELOP_DARK * (1 - st / DG.DEVELOP_SEC);
      ctx.fillStyle = '#2a1a0e'; ctx.fillRect(pad, pad, iw, ih);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(240,230,190,0.75)'; ctx.fillRect(w / 2 - 18, -5, 36, 11);
    ctx.fillStyle = '#5a4633'; ctx.font = 'bold 11px ' + NN.FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('館主が現像した写真', w / 2, h - 3);
    ctx.restore();
  }

  // 見破り成功: 写真の人物が本人に重なり、ぼけからピントが合う。合った瞬間にシャッターのフラッシュと判子
  function drawFocus(G, x, footY, s) {
    var ctx = core.ctx, ph = G.ph, dg = G.m.disguise;
    var e = G.stateTime - ph._fxOkT, p = dg.lineup[dg.target];
    var k = Math.max(0, 1 - e / DG.FOCUS_SEC);
    k = k * k;                                         // イーズアウトで合っていく
    if (k > 0) {
      // 写真の人物（半透明）が重なる
      People.drawPerson(ctx, dg.photo, x, footY, s, { alpha: 0.4 * k, noShadow: true });
      // ぼけ: ずらした写しを4つ（ctx.filter を使わず軽く）
      var r = DG.FOCUS_BLUR_PX * s * k;
      var offs = [[r, 0], [-r, 0], [0, r * 0.6], [0, -r * 0.6]];
      for (var i = 0; i < offs.length; i++) People.drawPerson(ctx, p, x + offs[i][0], footY + offs[i][1], s, { alpha: 0.28, noShadow: true });
    }
    // ファインダーの角（大きい枠から本人にしぼる）
    var hTop = R.headTopY(p, s);
    var bw = 34 * s + 50 * k * s, top = hTop - 12 - 30 * k, bottom = footY + 6 + 10 * k;
    ctx.save();
    ctx.strokeStyle = k > 0 ? 'rgba(255,246,200,0.9)' : PAL.ok; ctx.lineWidth = 2.5;
    var L = 10;
    [[x - bw, top, 1, 1], [x + bw, top, -1, 1], [x - bw, bottom, 1, -1], [x + bw, bottom, -1, -1]].forEach(function (c) {
      ctx.beginPath(); ctx.moveTo(c[0], c[1] + c[3] * L); ctx.lineTo(c[0], c[1]); ctx.lineTo(c[0] + c[2] * L, c[1]); ctx.stroke();
    });
    ctx.restore();
    if (e >= DG.FOCUS_SEC && !ph._fxFocused) {
      ph._fxFocused = true;
      R.flash('#ffffff', 0.55);
      R.burst(x, hTop, 26, R.FX.SUCCESS_PAPER, 260);
      R.shake(3, 0.18);
    }
    if (ph._fxFocused) R.drawStampMark(x + 28 * s, hTop + 12, '済', e - DG.FOCUS_SEC);
  }

  // おとりを選んだ: 写真をその人に重ねて少しずらし、合わない所に赤い印（2回だけ点滅）
  function drawMiss(G, i, x, footY, s) {
    var ctx = core.ctx, ph = G.ph, dg = G.m.disguise;
    var e = G.stateTime - ph._fxWrongT;
    if (e < 0 || e > DG.MISS_SEC) return;
    var p = dg.lineup[i], photo = dg.photo;
    var slide = Math.min(1, e / 0.25); slide = 1 - (1 - slide) * (1 - slide);
    var fade = 1 - Math.max(0, (e - DG.MISS_SEC * 0.6) / (DG.MISS_SEC * 0.4));
    People.drawPerson(ctx, photo, x + 12 * s * slide, footY, s, { alpha: 0.45 * fade, noShadow: true });
    var blinkOn = e < DG.MISS_BLINK_SEC * DG.MISS_BLINKS && (e % DG.MISS_BLINK_SEC) < DG.MISS_BLINK_SEC * 0.6;
    if (!blinkOn) return;
    ctx.save();
    ctx.strokeStyle = PAL.ng; ctx.lineWidth = 3;
    if (p.height !== photo.height) {
      // 背丈: 写真の頭の高さと、その人の頭の高さに赤い線
      var y1 = R.headTopY(p, s), y2 = R.headTopY(photo, s);
      ctx.beginPath(); ctx.moveTo(x - 30 * s, y1); ctx.lineTo(x + 30 * s, y1); ctx.moveTo(x - 30 * s, y2); ctx.lineTo(x + 30 * s, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 34 * s, y1); ctx.lineTo(x + 34 * s, y2); ctx.stroke();
    } else {
      for (var k = 0; k < dg.keys.length; k++) {
        var key = dg.keys[k];
        if (p[key] === photo[key] || !MISS_SPOT[key]) continue;
        var sp = MISS_SPOT[key], hs = People.heightScale(p);
        ctx.beginPath(); ctx.arc(x + sp.x * s * hs, footY + sp.y * s * hs, sp.r * s * hs, 0, Math.PI * 2); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  R.scenes.DISGUISE = function (G, t) {
    var view = core.view, layout = core.layout, dg = G.m.disguise, ph = G.ph;
    var top = view.H * PHOTO_BAND;
    R.computeLayout(dg.lineup.length, top + 4, view.H, MAX_SCALE);
    R.drawBackground(G.m.place, layout.footY - 6);
    ph._fxTarget = -1;                                 // ④の当たりは跳ねずに「ピント」で見せる
    var ev = R.trackPick(G);
    if (ev === 'wrong') R.pickBurst('wrong');
    drawPhoto(G);
    // 選んだ人の線は光らせない（「高・中・低」の答え合わせになり、背丈を見くらべる遊びがなくなるため）
    drawHeightMarks(2, view.W - 4, layout.footY, layout.s, PAL.mark, -1, false);
    var showTarget = ph.revealTarget || ph.success || G.debugReveal;
    var focusing = ph.success && ph._fxOkT !== undefined && G.stateTime - ph._fxOkT < DG.FOCUS_SEC;
    R.drawLineup(dg.lineup, function (i) {
      var o = R.pickMotion(G, i, R.pickOpts(ph, i, dg.target, showTarget));
      if (focusing && i === dg.target) { o.alpha = 0; o.glow = null; }   // ピントを合わせている間は drawFocus が描く
      return o;
    });
    if (ph.success && ph._fxOkT !== undefined) {
      if (focusing) People.drawPerson(core.ctx, dg.lineup[dg.target], layout.xs[dg.target], layout.footY, layout.s, { alpha: 0.5 });
      drawFocus(G, layout.xs[dg.target], layout.footY, layout.s);
    }
    // おとりのときだけ（ほかの人違いで写真を重ねると、伏せた写真の中身が見えてしまう）
    if (ph._fxWrongT !== undefined && dg.decoys.indexOf(ph._fxWrongI) >= 0) drawMiss(G, ph._fxWrongI, layout.xs[ph._fxWrongI], layout.footY, layout.s);
    R.drawNumbers(dg.lineup.length);
    var label = ph.success ? '見破った' : (ph.revealTarget ? '本人はこの人だった' : '');
    if (label) R.drawLabel(label, 10, top - 18, ph.success ? PAL.ok : PAL.label);
  };

  // CSS 座標が写真の上か
  function photoHit(cssX, cssY) {
    var p = R.toLogical(cssX, cssY);
    return p.x >= photoRect.x && p.x <= photoRect.x + photoRect.w && p.y >= photoRect.y && p.y <= photoRect.y + photoRect.h;
  }

  R.disguisePhotoHit = photoHit;
})(typeof window !== 'undefined' ? window : globalThis);
