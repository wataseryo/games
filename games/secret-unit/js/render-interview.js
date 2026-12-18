/*
 * render-interview.js — ⑤聞き込みの絵: 商店街の手描き地図（店3〜4軒）と、証言どおりに置いた顔コマ
 *   「いた」      → その店に顔コマ
 *   「いなかった」→ その店に ✕ 付きの顔コマ
 *   「いっしょ」  → 地図の下に2人を結んだコマ（線で結ぶ）
 *   「ひとり」    → 地図の下に点線で囲んだコマ / 「先・あと」→ 地図の下に 先 → あと の矢印
 *   記録写真      → 店の右上に小さな写真（人数）
 * ぶつかる証言どうし（食いちがい）は、コマが赤く小刻みに震える（補助がある難易度のみ）。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, R = NN.Render, core = R.core;

  var PAL = R.PAL;
  var PIECE_R = 13;
  var LINK_ROW_H = 30;
  var LINK_TYPES = ['with', 'alone', 'before'];   // 店に置かず、地図の下の道に置く話
  // ---- ⑤の見た目の調整値 ----
  var IV = {
    MAP_PAPER: '#e8dab8', MAP_EDGE: '#5a4633', ROAD: '#d6c49c', SHOP: '#f3e9d0', AWNING: '#8a5a30',
    PIECE: '#fffaf0', PIECE_OUT: '#ddd4c2', PIECE_INK: '#2b2118',
    CLASH: '#e8483a', CLASH_LINE: 'rgba(232,72,58,0.75)',
    POP_SEC: 0.18,              // コマを置いたときの弾み
    POP_SCALE: 0.45,            // 弾みの大きさ（置いた瞬間 1+この値 → 1）
    ARROW: '#8a2a1a',           // 先 → あと の矢印
    JITTER_PX: 1.8              // 食いちがいのコマの震え
  };

  function initial(w) { return C.INTERVIEW_WITNESS_NAMES[w].charAt(0); }

  function jitter(t, k) { return Math.sin(t * 46 + k * 1.7) * IV.JITTER_PX; }

  // kind: 'in'（いた）/ 'out'（いなかった）/ 'blank'（正体がばれた白紙）
  function drawPiece(x, y, w, kind, clash, t, k, scale) {
    var ctx = core.ctx;
    if (clash) { x += jitter(t, k); y += jitter(t, k + 3) * 0.5; }
    ctx.save();
    ctx.translate(x, y);
    if (scale && scale !== 1) ctx.scale(scale, scale);
    if (kind === 'blank') {
      // 真っ白な紙（何も書いていない）
      ctx.rotate(Math.sin(k * 2.3) * 0.25);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-PIECE_R + 2, -PIECE_R + 3, PIECE_R * 2, PIECE_R * 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-PIECE_R, -PIECE_R, PIECE_R * 2, PIECE_R * 2);
      ctx.restore();
      return;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.arc(1.5, 2.5, PIECE_R, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, PIECE_R, 0, Math.PI * 2);
    ctx.fillStyle = clash ? IV.CLASH : (kind === 'out' ? IV.PIECE_OUT : IV.PIECE);
    ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = IV.PIECE_INK;
    if (kind === 'out') ctx.setLineDash([3, 3]);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = clash ? '#fff' : IV.PIECE_INK;
    ctx.font = 'bold 15px ' + NN.FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(initial(w), 0, 1);
    if (kind === 'out') {
      ctx.strokeStyle = clash ? '#fff' : '#8a2a1a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(9, 9); ctx.moveTo(9, -9); ctx.lineTo(-9, 9); ctx.stroke();
    }
    ctx.restore();
  }

  // 先 → あと の矢じり（2つのコマの間）
  function drawOrderArrow(x, y) {
    var ctx = core.ctx;
    ctx.fillStyle = IV.ARROW;
    ctx.beginPath(); ctx.moveTo(x - 4, y - 7); ctx.lineTo(x + 5, y); ctx.lineTo(x - 4, y + 7); ctx.closePath(); ctx.fill();
  }

  // 記録写真の位置（食いちがいの線の端）を返す
  function drawShop(x, y, w, h, name, photo, photoClash, t, out) {
    var ctx = core.ctx;
    ctx.save();
    // 店の箱とひさし（手描きの地図らしく、線は焦げ茶）
    ctx.fillStyle = IV.SHOP; ctx.strokeStyle = IV.MAP_EDGE; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(x, y + 18, w, h - 18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = IV.AWNING;
    ctx.beginPath(); ctx.rect(x - 2, y, w + 4, 20); ctx.fill(); ctx.stroke();
    // ひさしのしま
    ctx.fillStyle = 'rgba(255,240,210,0.25)';
    for (var sx = x; sx < x + w; sx += 12) ctx.fillRect(sx, y + 14, 6, 6);
    ctx.fillStyle = '#fff3d8'; ctx.font = 'bold 14px ' + NN.FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, x + w / 2, y + 10);
    // 記録写真（写真館の窓から撮った、うそをつかない記録）
    if (photo) {
      var px = x + w - 48, py = y + 25;
      if (photoClash) { px += jitter(t, 9); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px + 2, py + 3, 44, 28);
      ctx.fillStyle = PAL.photoEdge; ctx.strokeStyle = photoClash ? IV.CLASH : IV.MAP_EDGE; ctx.lineWidth = photoClash ? 3 : 1.5;
      ctx.beginPath(); ctx.rect(px, py, 44, 28); ctx.fill(); ctx.stroke();
      ctx.fillStyle = photoClash ? IV.CLASH : '#3a2f28'; ctx.font = 'bold 12px ' + NN.FONT;
      ctx.fillText(photo.count === 0 ? 'だれも' : photo.count + '人', px + 22, py + 15);
      if (out) { out.x = px + 22; out.y = py + 14; }
    }
    ctx.restore();
  }

  // コマの位置（食いちがいの線用）。毎フレーム作り直さない
  var piecePos = [], photoPos = [];
  function posAt(arr, i) { if (!arr[i]) arr[i] = { x: 0, y: 0, on: false }; return arr[i]; }

  // コマを置いた瞬間を覚えて、弾ませる
  function popScale(ph, w, now) {
    if (!ph._placedAt) { ph._placedAt = []; ph._placedPrev = []; }
    var on = !!(ph.placed && ph.placed[w]);
    if (on && !ph._placedPrev[w]) ph._placedAt[w] = now;
    ph._placedPrev[w] = on;
    var e = ph._placedAt[w] === undefined ? 99 : now - ph._placedAt[w];
    if (e >= IV.POP_SEC) return 1;
    var k = e / IV.POP_SEC;
    return 1 + IV.POP_SCALE * (1 - k) * Math.cos(k * Math.PI * 0.5);
  }

  R.scenes.INTERVIEW = function (G, t) {
    var ctx = core.ctx, view = core.view, iv = G.m.interview, ph = G.ph, now = G.stateTime;
    core.layout.n = 0;
    // 手描きの地図の紙
    ctx.fillStyle = '#2a2520'; ctx.fillRect(0, 0, view.W, view.H);
    ctx.fillStyle = IV.MAP_PAPER; ctx.fillRect(3, 3, view.W - 6, view.H - 6);
    ctx.fillStyle = IV.ROAD; ctx.fillRect(3, view.H - LINK_ROW_H - 8, view.W - 6, LINK_ROW_H + 5);
    ctx.strokeStyle = 'rgba(90,70,51,0.35)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(6, view.H - LINK_ROW_H - 8); ctx.lineTo(view.W - 6, view.H - LINK_ROW_H - 8); ctx.stroke(); ctx.setLineDash([]);
    var M = iv.places.length, margin = 10, gap = 8;
    var shopTop = 30, shopH = view.H - shopTop - LINK_ROW_H - 14;
    var shopW = (view.W - margin * 2 - gap * (M - 1)) / M;
    R.drawLabel(NN.GenInterview.topicOf(iv).map, 10, 6, PAL.label);

    var W = iv.witnessCount, w, k;
    for (w = 0; w < W; w++) posAt(piecePos, w).on = false;
    for (k = 0; k < iv.photos.length; k++) posAt(photoPos, k).on = false;
    var liarBlank = ph.success;   // 正体がばれたにせ者のコマと、にせ者の話のコマは白紙に
    function blankOr(who) { return liarBlank && (w === iv.liar || who === iv.liar) ? 'blank' : 'in'; }
    for (var p = 0; p < M; p++) {
      var sx = margin + p * (shopW + gap);
      var photoIdx = -1;
      for (k = 0; k < iv.photos.length; k++) if (iv.photos[k].place === p) photoIdx = k;
      var pp = photoIdx >= 0 ? posAt(photoPos, photoIdx) : null;
      drawShop(sx, shopTop, shopW, shopH, NN.GenInterview.placeName(iv, p), photoIdx >= 0 ? iv.photos[photoIdx] : null,
        photoIdx >= 0 && ph.clash && ph.clash[W + photoIdx], t, pp);
      if (pp) pp.on = true;
      // この店に置いたコマ
      var slot = 0;
      for (w = 0; w < W; w++) {
        var sc = popScale(ph, w, now);
        if (!ph.placed || !ph.placed[w]) continue;
        var st = iv.statements[w];
        if ((st.type !== 'at' && st.type !== 'notAt') || st.place !== p) continue;
        var cols = Math.max(1, Math.floor((shopW - 8) / (PIECE_R * 2 + 4)));
        var cx = sx + 6 + PIECE_R + (slot % cols) * (PIECE_R * 2 + 4);
        var cy = shopTop + 62 + PIECE_R + Math.floor(slot / cols) * (PIECE_R * 2 + 6);
        var kind = liarBlank && (w === iv.liar || st.who === iv.liar) ? 'blank' : (st.type === 'at' ? 'in' : 'out');
        drawPiece(cx, cy, st.who, kind, ph.clash && ph.clash[w], t, w, sc);
        var q = posAt(piecePos, w); q.x = cx; q.y = cy; q.on = true;
        slot++;
      }
    }
    // 「いっしょ・ひとり・先あと」のコマ（地図の下の道）
    var lx = margin + 4, ly = view.H - LINK_ROW_H / 2 - 6;
    for (w = 0; w < W; w++) {
      if (!ph.placed || !ph.placed[w] || LINK_TYPES.indexOf(iv.statements[w].type) < 0) continue;
      var s2 = iv.statements[w];
      var clash = ph.clash && ph.clash[w];
      var sc2 = popScale(ph, w, now);
      var q2 = posAt(piecePos, w); q2.y = ly; q2.on = true;
      ctx.strokeStyle = IV.PIECE_INK; ctx.lineWidth = 3;
      if (s2.type === 'alone') {
        drawPiece(lx + PIECE_R, ly, s2.who, blankOr(s2.who), clash, t, w, sc2 * 0.85);
        ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.arc(lx + PIECE_R, ly, PIECE_R + 2, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        q2.x = lx + PIECE_R;
        lx += PIECE_R * 2 + 18;
        continue;
      }
      ctx.beginPath(); ctx.moveTo(lx + PIECE_R * 2, ly); ctx.lineTo(lx + PIECE_R * 2 + 10, ly); ctx.stroke();
      drawPiece(lx + PIECE_R, ly, s2.who, blankOr(s2.who), clash, t, w, sc2);
      drawPiece(lx + PIECE_R * 3 + 10, ly, s2.other, blankOr(s2.other), clash, t, w + 5, sc2);
      if (s2.type === 'before') drawOrderArrow(lx + PIECE_R * 2 + 5, ly);
      q2.x = lx + PIECE_R * 2 + 5;
      lx += PIECE_R * 4 + 28;
    }
    // 食いちがいの線（第3章の最初の任務だけ。ぶつかる話どうしを赤い点線で結ぶ）
    if (iv.tutorial && ph.clash && !ph.done) {
      ctx.save();
      ctx.strokeStyle = IV.CLASH_LINE; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 20;
      iv.conflicts.forEach(function (pr) {
        var a = pr[0] < W ? piecePos[pr[0]] : photoPos[pr[0] - W];
        var b = pr[1] < W ? piecePos[pr[1]] : photoPos[pr[1] - W];
        if (!a || !b || !a.on || !b.on || !ph.clash[pr[0]] || !ph.clash[pr[1]]) return;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      });
      ctx.restore();
    }
    if (ph.revealLiar || ph.success) {
      R.drawLabel(ph.success ? 'にせ者は白紙だった' : 'にせ者は ' + C.INTERVIEW_WITNESS_NAMES[iv.liar], view.W - 180, 6, ph.success ? PAL.ok : PAL.label);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
