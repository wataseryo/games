/*
 * people.js — 人のデータの生成と、Canvas での記号的な描画（全段で共用）
 * 人 = { color: 0..3, item: 0..4, hat: bool, glasses: bool, height: 'tall'|'mid'|'short', shoes: 'shoe'|'boots'|'geta' }
 * 使わない特徴は全員同じ（帽子なし・めがねなし・ふつうの背丈・ふつうのくつ）。
 * height / shoes は④見破りだけで変える。ここでは乱数を使わない（試作と同じ問題を再現するため）。
 */
(function (root) {
  'use strict';
  var NN = root.NN = root.NN || {};
  var C = NN.C;

  // ---------------- 生成 ----------------
  function randomPerson(rng, traits) {
    return {
      color: rng.int(C.COLOR_NAMES.length),
      item: rng.int(C.ITEMS.length),
      hat: traits.hat ? rng.bool() : false,
      glasses: traits.glasses ? rng.bool() : false,
      height: 'mid',
      shoes: 'shoe'
    };
  }

  // ④見破り用: 6特徴すべてを乱数で
  function randomFullPerson(rng, traits) {
    var p = randomPerson(rng, traits);
    p.height = rng.pick(C.HEIGHTS);
    p.shoes = rng.pick(C.SHOES);
    return p;
  }

  function copyPerson(p) {
    return { color: p.color, item: p.item, hat: p.hat, glasses: p.glasses, height: p.height, shoes: p.shoes };
  }

  function heightScale(p) {
    var i = C.HEIGHTS.indexOf(p.height || 'mid');
    return C.DISGUISE_HEIGHT_SCALE[i < 0 ? 1 : i];
  }

  function randomLineup(rng, n, traits) {
    var list = [];
    for (var i = 0; i < n; i++) list.push(randomPerson(rng, traits));
    return list;
  }

  function countWhere(lineup, fn) {
    var n = 0;
    for (var i = 0; i < lineup.length; i++) if (fn(lineup[i], i)) n++;
    return n;
  }

  // ---------------- 描画 ----------------
  // 人は「足元の中心 (x, footY)」と縮尺 s で描く。高さはおよそ 110*s。
  // opts: { alpha, gray, selected, glow, mark, dx, dy, sx, sy, t, noShadow }
  //   mark: 'x' で人違いの印 / dx・dy: 位置のずれ（揺れ・跳ね）/ sx・sy: 足元を軸にした伸び縮み / t: 選択の輪の動き
  var PERSON = {
    LEG_H: 22, BODY_H: 40, BODY_TOP_W: 26, BODY_BOTTOM_W: 38,
    HEAD_R: 13, SKIN: '#f1cfa8', LEG: '#2a2a35', INK: '#1b1b22',
    SHADOW: 'rgba(0,0,0,0.32)', RING: '#fff6c8'
  };

  // 頭のてっぺん（帽子なし）の高さ。背丈の目盛りと合わせる
  var HEAD_TOP = 22 + 40 + 25;

  function drawPerson(ctx, p, x, footY, s, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(x + (opts.dx || 0), footY + (opts.dy || 0));
    var hs = heightScale(p);
    ctx.scale(s * hs * (opts.sx || 1), s * hs * (opts.sy || 1));
    ctx.globalAlpha *= opts.alpha === undefined ? 1 : opts.alpha;   // 呼び出し側の透明度（フェード）に掛ける

    // 足元の影（地面に立っている感じ。跳ねている間は小さく薄く）
    if (!opts.noShadow) {
      var lift = Math.min(1, Math.max(0, -(opts.dy || 0) / 30));
      ctx.fillStyle = PERSON.SHADOW;
      ctx.beginPath(); ctx.ellipse(0, -(opts.dy || 0) / (s * hs), 22 * (1 - lift * 0.4), 4.5 * (1 - lift * 0.4), 0, 0, Math.PI * 2); ctx.fill();
    }
    if (opts.glow) drawGlow(ctx, opts.glow);
    if (opts.selected) drawSelectRing(ctx, opts.t || 0);

    var color = opts.gray ? '#7d7d86' : C.COLOR_CSS[p.color];
    var bodyBottom = -PERSON.LEG_H, bodyTop = bodyBottom - PERSON.BODY_H;
    // 脚
    ctx.fillStyle = PERSON.LEG;
    ctx.fillRect(-11, -PERSON.LEG_H, 8, PERSON.LEG_H);
    ctx.fillRect(3, -PERSON.LEG_H, 8, PERSON.LEG_H);
    drawShoes(ctx, p.shoes || 'shoe', opts.gray);
    // 体（台形）＋模様
    bodyPath(ctx, bodyTop, bodyBottom);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.save();
    bodyPath(ctx, bodyTop, bodyBottom);
    ctx.clip();
    drawPattern(ctx, C.COLOR_PATTERNS[p.color], bodyTop, bodyBottom);
    ctx.restore();
    bodyPath(ctx, bodyTop, bodyBottom);
    ctx.lineWidth = 2; ctx.strokeStyle = PERSON.INK; ctx.stroke();
    // 頭
    var headY = bodyTop - PERSON.HEAD_R + 1;
    ctx.beginPath(); ctx.arc(0, headY, PERSON.HEAD_R, 0, Math.PI * 2);
    ctx.fillStyle = opts.gray ? '#b5b0aa' : PERSON.SKIN; ctx.fill(); ctx.stroke();
    if (p.glasses) drawGlasses(ctx, headY);
    if (p.hat) drawHat(ctx, headY);
    drawItem(ctx, p.item, PERSON.BODY_BOTTOM_W / 2 + 8, bodyBottom - 6, opts.gray);
    if (opts.mark === 'x') drawCross(ctx, headY);
    ctx.restore();
  }

  // くつの3形（形でも色でもはっきり違うように）: くつ＝低い黒の楕円 / ながぐつ＝ひざまで高い黄色 / げた＝白い足袋と、高い台の下に歯2枚
  function drawShoes(ctx, kind, gray) {
    ctx.save();
    ctx.strokeStyle = PERSON.INK; ctx.lineWidth = 1.5;
    for (var side = -1; side <= 1; side += 2) {
      var cx = side * 7;
      if (kind === 'boots') {
        ctx.fillStyle = gray ? '#a8a8a8' : '#e8b42a';
        ctx.beginPath(); ctx.rect(cx - 6, -21, 12, 21); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - 6, -16); ctx.lineTo(cx + 6, -16); ctx.stroke();
        ctx.fillStyle = PERSON.INK; ctx.fillRect(cx - 6, -3, 12, 3);
      } else if (kind === 'geta') {
        ctx.fillStyle = '#f4f1e6';
        ctx.beginPath(); ctx.rect(cx - 4.5, -14, 9, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = gray ? '#a89f94' : '#c8843c';
        ctx.beginPath(); ctx.rect(cx - 7, -8.5, 14, 4); ctx.fill(); ctx.stroke();
        ctx.fillRect(cx - 5.5, -4.5, 3, 4.5); ctx.fillRect(cx + 2.5, -4.5, 3, 4.5);
        ctx.strokeRect(cx - 5.5, -4.5, 3, 4.5); ctx.strokeRect(cx + 2.5, -4.5, 3, 4.5);
      } else {
        ctx.fillStyle = gray ? '#666' : '#2b1d14';
        ctx.beginPath(); ctx.ellipse(cx + side * 1.5, -2.5, 6.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function bodyPath(ctx, top, bottom) {
    ctx.beginPath();
    ctx.moveTo(-PERSON.BODY_TOP_W / 2, top);
    ctx.lineTo(PERSON.BODY_TOP_W / 2, top);
    ctx.lineTo(PERSON.BODY_BOTTOM_W / 2, bottom);
    ctx.lineTo(-PERSON.BODY_BOTTOM_W / 2, bottom);
    ctx.closePath();
  }

  function drawPattern(ctx, pattern, top, bottom) {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    var w = PERSON.BODY_BOTTOM_W, y;
    if (pattern === 'stripe') {
      for (y = top + 6; y < bottom; y += 9) { ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(w, y); ctx.stroke(); }
    } else if (pattern === 'dot') {
      for (y = top + 7; y < bottom; y += 11) {
        for (var x = -w / 2 + ((y / 11) % 2 ? 6 : 0); x < w / 2; x += 12) {
          ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (pattern === 'check') {
      ctx.lineWidth = 2;
      for (y = top + 8; y < bottom; y += 10) { ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(w, y); ctx.stroke(); }
      for (var xx = -w / 2 + 4; xx < w / 2; xx += 10) { ctx.beginPath(); ctx.moveTo(xx, top); ctx.lineTo(xx, bottom); ctx.stroke(); }
    }
  }

  function drawGlasses(ctx, headY) {
    ctx.save();
    ctx.lineWidth = 2; ctx.strokeStyle = PERSON.INK; ctx.fillStyle = 'rgba(200,230,255,0.6)';
    for (var sx = -1; sx <= 1; sx += 2) {
      ctx.beginPath(); ctx.arc(sx * 5.5, headY + 3, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-1.3, headY + 3); ctx.lineTo(1.3, headY + 3); ctx.stroke();
    ctx.restore();
  }

  function drawHat(ctx, headY) {
    // 頭のてっぺんより上に出さない（背丈を読み違えないように）。頭の上半分にかぶせ、つばを横に広げる
    var top = headY - PERSON.HEAD_R, brimY = headY - 5;
    ctx.save();
    ctx.fillStyle = '#6b4a2c'; ctx.strokeStyle = PERSON.INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(-12.5, top, 25, brimY - top); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, brimY, 20, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawCross(ctx, headY) {
    ctx.save();
    ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, headY - 14); ctx.lineTo(14, headY + 14);
    ctx.moveTo(14, headY - 14); ctx.lineTo(-14, headY + 14); ctx.stroke();
    ctx.restore();
  }

  function drawGlow(ctx, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha *= 0.35;
    ctx.beginPath(); ctx.ellipse(0, -55, 34, 66, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 選択中の輪: 点線がゆっくり回り、足元の三角が小さく上下する（ファインダーで狙っている感じ）
  function drawSelectRing(ctx, t) {
    ctx.save();
    ctx.strokeStyle = PERSON.RING; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -t * 18;
    ctx.beginPath(); ctx.ellipse(0, -55, 32, 64, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    var bob = Math.sin(t * 6) * 2;
    ctx.fillStyle = PERSON.RING;
    ctx.beginPath(); ctx.moveTo(0, 6 + bob); ctx.lineTo(-8, 18 + bob); ctx.lineTo(8, 18 + bob); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 持ち物の小さな絵（(x, y) は手の位置）。暮らしの中のありふれた物だけ
  function drawItem(ctx, item, x, y, gray) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2; ctx.strokeStyle = PERSON.INK;
    var name = C.ITEMS[item];
    if (name === 'かさ') {
      ctx.fillStyle = gray ? '#999' : '#7a4fb0';
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(-5, 10); ctx.lineTo(5, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, 18); ctx.arc(-3, 18, 3, 0, Math.PI); ctx.stroke();
    } else if (name === 'しんぶん') {
      ctx.fillStyle = '#f4f1e6';
      ctx.fillRect(-7, -12, 14, 22); ctx.strokeRect(-7, -12, 14, 22);
      ctx.lineWidth = 1.5;
      for (var ly = -7; ly < 8; ly += 4) { ctx.beginPath(); ctx.moveTo(-4, ly); ctx.lineTo(4, ly); ctx.stroke(); }
    } else if (name === 'はなたば') {
      ctx.strokeStyle = '#2f7a3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(-4, -4); ctx.moveTo(0, 14); ctx.lineTo(4, -4); ctx.moveTo(0, 14); ctx.lineTo(0, -6); ctx.stroke();
      var petals = gray ? ['#aaa', '#bbb', '#999'] : ['#ff7aa8', '#ffd04a', '#ff9a4a'];
      ctx.strokeStyle = PERSON.INK; ctx.lineWidth = 1.5;
      var pos = [[-5, -7], [5, -7], [0, -11]];
      for (var i = 0; i < 3; i++) {
        ctx.fillStyle = petals[i];
        ctx.beginPath(); ctx.arc(pos[i][0], pos[i][1], 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (name === 'かばん') {
      ctx.fillStyle = gray ? '#888' : '#8a5a2b';
      ctx.beginPath(); ctx.rect(-9, -4, 18, 14); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -4, 5, Math.PI, 0); ctx.stroke();
    } else if (name === 'ふうとう') {
      ctx.fillStyle = '#f3e2b5';
      ctx.beginPath(); ctx.rect(-10, -6, 20, 13); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(0, 2); ctx.lineTo(10, -6); ctx.stroke();
    }
    ctx.restore();
  }

  NN.People = {
    randomPerson: randomPerson, randomFullPerson: randomFullPerson, randomLineup: randomLineup,
    copyPerson: copyPerson, heightScale: heightScale, countWhere: countWhere,
    drawPerson: drawPerson, drawItem: drawItem, HEIGHT: 110, HEAD_TOP: HEAD_TOP
  };
})(typeof window !== 'undefined' ? window : globalThis);
