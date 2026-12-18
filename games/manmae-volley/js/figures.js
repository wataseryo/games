/*
 * figures.js — 人・手・支柱などの形。関節の位置を3Dで計算し、丸棒（GL.Batch）にして積む
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley;

  function rgb(h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; }
  var SKIN = [rgb(0xf0c096), rgb(0xe0a878), rgb(0xf3c9a4)];
  var TEAM = [
    { shirt: rgb(0xf47a20), dark: rgb(0x2a2d3a), line: rgb(0xffffff) },
    { shirt: rgb(0x2276d2), dark: rgb(0xf2f4f8), line: rgb(0xffffff) },
    { shirt: rgb(0xf4f1e6), dark: rgb(0x2b2f3c), line: rgb(0x3a4a7a) }   // 審判
  ];
  var WHITE = rgb(0xf6f5f0), BLACK = rgb(0x26262c), HAIR = [rgb(0x2a1d18), rgb(0x4a2c18), rgb(0x1c1c24)], EYE = rgb(0x1a1418);
  var UP = [0, 1, 0], ZERO = [0, 0, 0];

  // ---- ポーズ（値の並び）----
  // [しゃがみ, 前傾, ひねり, 倒れ, 左手(右・上・前), 右手, 左足, 右足, 頭の上下, 手の開き]
  var CR = 0, LEAN = 1, TW = 2, PITCH = 3, HL = 4, HR = 7, FL = 10, FR = 13, HEAD = 16, OPEN = 17, N = 18;
  var POSE = {
    stand:   [0.04, 0.04, 0, 0, -0.26, 0.82, 0.06, 0.26, 0.82, 0.06, -0.13, 0, 0, 0.13, 0, 0, 0, 0.3],
    ready:   [0.24, 0.26, 0, 0, -0.24, 0.84, 0.46, 0.24, 0.84, 0.46, -0.27, 0, 0.08, 0.27, 0, -0.06, 0.25, 0.6],
    receive: [0.34, 0.30, 0, 0, -0.045, 0.80, 0.60, 0.045, 0.80, 0.60, -0.30, 0, 0.12, 0.30, 0, -0.10, 0.2, 0],
    set:     [0.08, 0.0, 0, 0, -0.12, 1.88, 0.24, 0.12, 1.88, 0.24, -0.16, 0, 0.10, 0.16, 0, -0.10, 0.5, 1],
    run:     [0.14, 0.22, 0, 0, -0.28, 1.05, 0.10, 0.28, 1.05, 0.10, -0.12, 0, 0, 0.12, 0, 0, 0.3, 0.2],
    gather:  [0.34, 0.36, 0, 0, -0.34, 0.95, -0.46, 0.34, 0.95, -0.46, -0.15, 0, 0.18, 0.15, 0, -0.12, 0.4, 0.5],
    cock:    [0.0, -0.10, 0.65, 0, -0.10, 1.98, 0.36, 0.36, 1.78, -0.30, -0.14, 0.28, -0.34, 0.12, 0.36, -0.50, 0.3, 0.8],
    hit:     [0.0, 0.10, -0.15, 0, -0.22, 1.20, 0.15, 0.06, 2.12, 0.42, -0.14, 0.10, -0.10, 0.12, 0.18, -0.25, 0.1, 1],
    follow:  [0.04, 0.34, -0.50, 0, -0.26, 1.00, -0.10, -0.16, 0.95, 0.46, -0.16, 0.02, 0.10, 0.14, 0.05, -0.10, -0.1, 0.5],
    blockup: [0.20, 0.06, 0, 0, -0.30, 1.52, 0.32, 0.30, 1.52, 0.32, -0.17, 0, 0.03, 0.17, 0, -0.03, 0.3, 1],
    block:   [0.0, 0.08, 0, 0, -0.12, 2.05, 0.26, 0.12, 2.05, 0.26, -0.11, 0.06, -0.08, 0.11, 0.10, -0.12, 0.15, 0.6],
    dive:    [0.50, 0.30, 0, 1.15, -0.10, 1.95, 0.30, 0.10, 1.95, 0.30, -0.14, 0.0, -0.10, 0.14, 0.12, -0.20, 0.5, 0.6],
    cheer:   [0.02, -0.06, 0, 0, -0.40, 2.02, 0.10, 0.40, 2.02, 0.10, -0.18, 0, 0, 0.18, 0, 0, 0.3, 0],
    sad:     [0.26, 0.42, 0, 0, -0.18, 0.66, 0.34, 0.18, 0.66, 0.34, -0.20, 0, 0.05, 0.20, 0, 0, -0.6, 0.3],
    serve:   [0.06, 0.02, 0.2, 0, -0.06, 1.12, 0.42, 0.34, 1.10, 0.0, -0.12, 0, 0.16, 0.14, 0, -0.12, 0.1, 0.5],
    judge:   [0.0, 0, 0, 0, -0.14, 1.0, 0.16, 0.14, 1.0, 0.16, -0.1, 0, 0, 0.1, 0, 0, -0.2, 0]
  };

  // ---- からだの座標系（足もとが原点、前が c）----
  var fx = 0, fy = 0, fz = 0, fs = 0, fc = 1, fps = 0, fpc = 1, pivot = 0.9;
  function frame(x, y, z, yaw, pitch, pv) { fx = x; fy = y; fz = z; fs = Math.sin(yaw); fc = Math.cos(yaw); fps = Math.sin(pitch); fpc = Math.cos(pitch); pivot = pv; }
  function W(p, o) {
    var db = p[1] - pivot, b = pivot + db * fpc - p[2] * fps, c = p[2] * fpc + db * fps;
    o[0] = fx + p[0] * fc + c * fs; o[1] = Math.max(0.03, fy + b); o[2] = fz - p[0] * fs + c * fc; return o;
  }
  function D(p, o) { var b = p[1] * fpc - p[2] * fps, c = p[2] * fpc + p[1] * fps; o[0] = p[0] * fc + c * fs; o[1] = b; o[2] = -p[0] * fs + c * fc; return o; }
  var wa = [0, 0, 0], wb = [0, 0, 0], ws = [0, 0, 0];
  function limb(B, a, ra, b, rb, col, style, side, flat) { B.add(W(a, wa), ra, W(b, wb), rb, side ? D(side, ws) : ZERO, flat || 1, col, style); }
  function set(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; }
  function mix(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; }
  function norm(o) { var l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; }

  /** 2本の棒の関節（肘・膝）の位置。目標が遠ければ end を届く所へ縮める */
  function ik(a, t, l1, l2, px, py, pz, mid, end) {
    var dx = t[0] - a[0], dy = t[1] - a[1], dz = t[2] - a[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
    var m = (l1 + l2) * 0.995, dd = Math.min(d, m);
    dx /= d; dy /= d; dz /= d;
    set(end, a[0] + dx * dd, a[1] + dy * dd, a[2] + dz * dd);
    var x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    var k = px * dx + py * dy + pz * dz;
    px -= dx * k; py -= dy * k; pz -= dz * k;
    var pl = Math.sqrt(px * px + py * py + pz * pz) || 1;
    set(mid, a[0] + dx * x + px / pl * h, a[1] + dy * x + py / pl * h, a[2] + dz * x + pz / pl * h);
  }

  // ---- 手（世界の座標で）。dir = 指の向き、side = 親指と反対側へ向かう手の横、thumb = 親指の側（±1）----
  var ha = [0, 0, 0], hb = [0, 0, 0], hd = [0, 0, 0], hs = [0, 0, 0];
  function hand(B, w, dir, side, thumb, k, spread, col, style) {
    var i, j;
    norm(set(hd, dir[0], dir[1], dir[2]));
    var dt = side[0] * hd[0] + side[1] * hd[1] + side[2] * hd[2];
    norm(set(hs, side[0] - hd[0] * dt, side[1] - hd[1] * dt, side[2] - hd[2] * dt));
    for (j = 0; j < 3; j++) { ha[j] = w[j] + hd[j] * 0.025 * k; hb[j] = w[j] + hd[j] * 0.085 * k; }
    B.add(ha, 0.040 * k, hb, 0.050 * k, hs, 0.5, col, style);
    var fist = spread < 0.2 ? 0.3 : 1;      // にぎりこぶしのときは、指を短く
    for (i = 0; i < 4; i++) {
      var o = i - 1.5, len = (i === 1 || i === 2 ? 0.088 : 0.074) * k * fist;
      for (j = 0; j < 3; j++) { ha[j] = w[j] + hd[j] * 0.105 * k + hs[j] * o * 0.026 * k; hb[j] = ha[j] + (hd[j] + hs[j] * o * spread * 0.30) * len; }
      B.add(ha, (fist < 1 ? 0.021 : 0.0155) * k, hb, (fist < 1 ? 0.021 : 0.0125) * k, ZERO, 1, col, style);
    }
    for (j = 0; j < 3; j++) { ha[j] = w[j] + hd[j] * 0.045 * k + hs[j] * thumb * 0.038 * k; hb[j] = ha[j] + (hd[j] * 0.5 + hs[j] * thumb * (0.35 + spread * 0.6)) * 0.075 * k; }
    B.add(ha, 0.0175 * k, hb, 0.013 * k, ZERO, 1, col, style);
  }

  // ---- 人 ----
  var hipL = [0, 0, 0], hipR = [0, 0, 0], hipC = [0, 0, 0], shL = [0, 0, 0], shR = [0, 0, 0], chest = [0, 0, 0], neck = [0, 0, 0], head = [0, 0, 0];
  var t1 = [0, 0, 0], t2 = [0, 0, 0], mid = [0, 0, 0], end = [0, 0, 0], sideV = [1, 0, 0], fwd = [0, 0, 1], wE = [0, 0, 0], wM = [0, 0, 0], dV = [0, 0, 0], sV = [0, 0, 0];
  var HIP = 0.93, TORSO = 0.50, THIGH = 0.45, SHIN = 0.43, UARM = 0.30, FARM = 0.27;

  function leg(B, hip, pose, i, out, T, skin) {
    set(t1, pose[i], pose[i + 1] + 0.075, pose[i + 2]);
    ik(hip, t1, THIGH, SHIN, out * 0.25, 0.1, 1, mid, end);
    limb(B, hip, 0.088, mid, 0.064, skin);
    mix(t2, hip, mid, 0.62); limb(B, hip, 0.108, t2, 0.098, T.dark);
    limb(B, mid, 0.060, end, 0.042, skin);
    mix(t2, mid, end, 0.5); limb(B, t2, 0.056, end, 0.047, WHITE);
    mix(t2, mid, end, 0.04); limb(B, t2, 0.076, mid, 0.074, BLACK);
    var bend = Math.min(1, pose[i + 1] * 2.5);   // 浮いている足は、つま先が下がる
    set(t1, end[0], end[1] - 0.03, end[2] - 0.05); set(t2, end[0] + out * 0.03, end[1] - 0.035 - bend * 0.10, end[2] + 0.15 - bend * 0.06);
    limb(B, t1, 0.048, t2, 0.042, WHITE, 0, sideV, 0.8);
  }
  function arm(B, H, sh, pose, i, out, T, skin, detail, handScale) {
    set(t1, pose[i], pose[i + 1], pose[i + 2]);
    var up = pose[i + 1] > sh[1] + 0.12;
    ik(sh, t1, UARM, FARM, out * (up ? 0.8 : 0.7), up ? 0.0 : -0.7, up ? 0.45 : -0.35, mid, end);
    var A = detail ? H : B, st = detail ? 1 : 0;
    mix(t2, sh, mid, 0.6); limb(B, sh, 0.076, t2, 0.070, T.shirt, st);
    limb(A, sh, 0.052, mid, 0.045, skin, st); limb(A, mid, 0.045, end, 0.033, skin, st);
    W(end, wE); W(mid, wM);
    set(dV, wE[0] - wM[0], wE[1] - wM[1], wE[2] - wM[2]); D(sideV, sV);
    if (detail) hand(H, wE, dV, sV, -out, handScale, pose[OPEN], skin, 1);
    else {
      norm(dV); set(wa, wE[0] + dV[0] * 0.03, wE[1] + dV[1] * 0.03, wE[2] + dV[2] * 0.03); set(wb, wE[0] + dV[0] * 0.12, wE[1] + dV[1] * 0.12, wE[2] + dV[2] * 0.12);
      B.add(wa, 0.042, wb, 0.036, sV, 0.6, skin, 0);
    }
  }
  /**
   * 人を1人ぶん積む。m = { x, y, z, yaw, pose, team, hair, skin, look }。
   * B: ふつうの束 / H: 主役の束（detail のとき、腕と手を細かく・暗転の影響なしで積む）
   */
  function person(B, H, m, x, z, yaw, detail, handScale) {
    var p = m.pose, T = TEAM[m.team], skin = SKIN[m.skin], i;
    var hy = HIP - p[CR], ln = p[LEAN], sy = hy + Math.sqrt(Math.max(0.05, TORSO * TORSO - ln * ln)), back = -ln * 0.35;
    frame(x, m.y, z, yaw, p[PITCH], hy);
    set(hipC, 0, hy, back); set(hipL, -0.10, hy, back); set(hipR, 0.10, hy, back);
    set(chest, 0, sy - 0.10, back + ln * 0.85);
    var ct = Math.cos(p[TW]), st = Math.sin(p[TW]);
    set(shL, -0.205 * ct, sy, back + ln + 0.205 * st); set(shR, 0.205 * ct, sy, back + ln - 0.205 * st);
    leg(B, hipL, p, FL, -1, T, skin); leg(B, hipR, p, FR, 1, T, skin);
    // 胴
    limb(B, hipL, 0.112, hipR, 0.112, T.dark);
    set(t1, 0, hy + 0.10, back + ln * 0.15); set(sideV, ct, 0, -st);
    limb(B, t1, 0.150, chest, 0.185, T.shirt, 0, sideV, 0.66);
    mix(t1, shL, shR, 0.06); mix(t2, shL, shR, 0.94); limb(B, t1, 0.080, t2, 0.080, T.shirt);
    // シャツの線（背骨とすそ）。向きが分かりやすくなる
    set(t1, -st * 0.118, hy + 0.16, back + ln * 0.25 - ct * 0.092); set(t2, -st * 0.12, sy - 0.10, back + ln * 0.85 - ct * 0.112);
    limb(B, t1, 0.022, t2, 0.022, T.line, 2.99); 
    set(t1, st * 0.118, hy + 0.16, back + ln * 0.25 + ct * 0.092); set(t2, st * 0.12, sy - 0.10, back + ln * 0.85 + ct * 0.112);
    limb(B, t1, 0.022, t2, 0.022, T.line, 2.99);
    set(sideV, 1, 0, 0);
    arm(B, H, shL, p, HL, -1, T, skin, detail, handScale); arm(B, H, shR, p, HR, 1, T, skin, detail, handScale);
    // 首と頭
    var hp = p[HEAD], nod = Math.sin(hp), hc = back + ln + 0.03;
    set(neck, 0, sy + 0.02, back + ln); set(head, 0, sy + 0.235, hc - nod * 0.03);
    limb(B, neck, 0.052, head, 0.05, skin);
    set(t1, 0, head[1] - 0.035, head[2] + 0.005); set(t2, 0, head[1] + 0.03, head[2]);
    limb(B, t1, 0.098, t2, 0.108, skin);
    var hc3 = HAIR[m.hair], hr = m.hair === 1 ? 0.130 : 0.120;
    set(t1, 0, head[1] + 0.055, head[2] - 0.034 - nod * 0.02); set(t2, 0, head[1] + 0.02, head[2] - 0.045);
    limb(B, t1, hr, t2, hr * 0.95, hc3);
    if (m.hair === 2) { set(t1, 0, head[1] + 0.08, head[2] - 0.15); set(t2, 0, head[1] - 0.16, head[2] - 0.24); limb(B, t1, 0.052, t2, 0.028, hc3); }
    if (m.hair === 0) { set(t1, -0.07, head[1] + 0.10, head[2] + 0.045); set(t2, 0.07, head[1] + 0.10, head[2] + 0.045); limb(B, t1, 0.045, t2, 0.045, hc3); }
    // 目・眉（前から見たときだけ見える位置にある）
    for (i = -1; i <= 1; i += 2) {
      set(t1, i * 0.043, head[1] + 0.012 + nod * 0.04, head[2] + 0.093); set(t2, i * 0.043, head[1] - 0.012 + nod * 0.04, head[2] + 0.093); limb(B, t1, 0.017, t2, 0.017, EYE, 2.99);
      set(t1, i * 0.022, head[1] + 0.046 + nod * 0.04, head[2] + 0.098); set(t2, i * 0.066, head[1] + 0.056 + nod * 0.04, head[2] + 0.085); limb(B, t1, 0.010, t2, 0.009, hc3, 2.99);
    }
  }

  // ---- 体育館に置いてある物（毎フレーム同じ。world の束の先頭に積む）----
  var RED = rgb(0xd23a3a), PAD = rgb(0x2b5fa8), STEEL = rgb(0xc9ced4), RAIL = rgb(0x6f7a80), FLOOR2 = rgb(0x7d6a52);
  var CROWD = [rgb(0xe9564b), rgb(0x3f8fd0), rgb(0xf2c14b), rgb(0x57a866), rgb(0xf3efe6), rgb(0x8a65b5), rgb(0x4f5866)];
  var a3 = [0, 0, 0], b3 = [0, 0, 0];
  function bar(B, x0, y0, z0, x1, y1, z1, r, col, style) { B.add(set(a3, x0, y0, z0), r, set(b3, x1, y1, z1), r, ZERO, 1, col, style || 0); }
  function props(B) {
    var s, i;
    for (s = -1; s <= 1; s += 2) {
      bar(B, s * 3.5, 0, 0, s * 3.5, 2.5, 0, 0.05, STEEL); bar(B, s * 3.5, 0.15, 0, s * 3.5, 1.9, 0, 0.11, PAD);
      for (i = 0; i < 8; i++) bar(B, s * 3.02, 1.32 + i * 0.225, 0, s * 3.02, 1.32 + (i + 1) * 0.225, 0, 0.017, i % 2 ? WHITE : RED);
      bar(B, s * 3.02, 2.26, 0, s * 3.5, 2.26, 0, 0.012, WHITE);
    }
    // 審判台
    bar(B, 4.3, 0, -0.3, 4.2, 1.2, -0.2, 0.03, STEEL); bar(B, 4.3, 0, 0.3, 4.2, 1.2, 0.2, 0.03, STEEL); bar(B, 4.9, 0, -0.3, 4.8, 1.2, -0.2, 0.03, STEEL); bar(B, 4.9, 0, 0.3, 4.8, 1.2, 0.2, 0.03, STEEL);
    bar(B, 4.2, 1.22, 0, 4.9, 1.22, 0, 0.10, PAD);
    // ギャラリー（両側）
    var gy = MV.Room.GALLERY_Y, gz = MV.Room.GALLERY_Z;
    for (s = -1; s <= 1; s += 2) {
      bar(B, -8, gy + 0.02, s * gz, 8, gy + 0.02, s * gz, 0.07, WHITE);
      for (i = 0; i < 3; i++) bar(B, -8, gy + 0.35 + i * 0.28, s * gz, 8, gy + 0.35 + i * 0.28, s * gz, i === 2 ? 0.035 : 0.018, RAIL);
      for (i = -5; i <= 5; i++) bar(B, i * 1.5, gy, s * gz, i * 1.5, gy + 0.9, s * gz, 0.025, RAIL);
    }
  }
  /** 観客。excite 0〜1 ではねる */
  function crowd(B, time, excite) {
    var gy = MV.Room.GALLERY_Y, gz = MV.Room.GALLERY_Z;
    for (var s = -1; s <= 1; s += 2) for (var i = 0; i < 16; i++) {
      var k = (i * 7 + (s > 0 ? 0 : 3)) % 13, x = -7.2 + i * 0.96 + (k % 3) * 0.12;
      if (k === 5) continue;
      var hop = Math.abs(Math.sin(time * 9 + k * 1.7)) * 0.22 * excite + Math.sin(time * 1.6 + k) * 0.015, y = gy + 0.62 + (k % 4) * 0.06 + hop, z = s * (gz + 0.45);
      bar(B, x, y - 0.3, z, x, y + 0.12, z, 0.19, CROWD[k % 7]);
      bar(B, x, y + 0.45, z, x, y + 0.49, z, 0.12, SKIN[k % 3]);
      bar(B, x, y + 0.53, z + s * 0.05, x, y + 0.5, z + s * 0.05, 0.125, HAIR[k % 3]);
      if (excite > 0.2 && k % 2) { bar(B, x - 0.18, y + 0.1, z, x - 0.28, y + 0.62, z, 0.05, SKIN[k % 3]); bar(B, x + 0.18, y + 0.1, z, x + 0.28, y + 0.62, z, 0.05, SKIN[k % 3]); }
      else if (k % 3 === 0) { bar(B, x - 0.16, y + 0.02, z - s * 0.3, x + 0.16, y + 0.02, z - s * 0.3, 0.05, CROWD[(k + 2) % 7]); }
    }
  }

  MV.Figures = { person: person, hand: hand, ik: ik, props: props, crowd: crowd, POSE: POSE, N: N, HL: HL, HR: HR, FL: FL, FR: FR, TW: TW, CR: CR, LEAN: LEAN, HEAD: HEAD, SKIN: SKIN, TEAM: TEAM, WHITE: WHITE, BLACK: BLACK, rgb: rgb };
})(window);
