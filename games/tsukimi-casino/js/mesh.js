// 形を組み立てる道具。頂点 = 位置3 法線3 色3 材質1 uv2
'use strict';
(() => {
  const { hex, sub, cross, norm, rng } = SC.U;
  // 材質の番号。+0.5 すると建物ごとの色ちがい（tint）がかかる
  const BEVEL_RATE = .1, BEVEL_MAX = .09, BEVEL_MIN = .012;   // 面取りの大きさ（幅の何割か・最大・これより小さければしない）
  const MAT = { plain: 0, win: 1, glass: 2, ribbon: 3, lamp: 4, leaf: 5, shop: 6, pool: 7, grass: 8, pave: 9, net: 10, tile: 11, T: .5 };
  class Mesh {
    constructor(seed = 1) { this.v = []; this.r = rng(seed); this.t = null; }
    at(x, y, z, rot, fn) { const old = this.t, c = Math.cos(rot || 0), s = Math.sin(rot || 0);
      const f = (p, n) => { const q = [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; if (!n) { q[0] += x; q[1] += y; q[2] += z; } return old ? old(q, n) : q; };
      this.t = f; fn(this); this.t = old; return this; }
    tri(a, b, c, col, mat = 0, ua, ub, uc, nrm) { const C = typeof col === 'number' ? hex(col) : col, n = norm(cross(sub(b, a), sub(c, a)));
      [[a, ua, 0], [b, ub, 1], [c, uc, 2]].forEach(([p, u, i]) => { let q = p, m = nrm ? nrm[i] : n; if (this.t) { q = this.t(p); m = this.t(m, 1); } this.v.push(q[0], q[1], q[2], m[0], m[1], m[2], C[0], C[1], C[2], mat, u ? u[0] : 0, u ? u[1] : 0); }); }
    quad(a, b, c, d, col, mat, u = 1, v = 1, nrm) { this.tri(a, b, c, col, mat, [0, 0], [u, 0], [u, v], nrm && [nrm[0], nrm[1], nrm[2]]); this.tri(a, c, d, col, mat, [0, 0], [u, v], [0, v], nrm && [nrm[0], nrm[2], nrm[3]]); }
    // 底の中心 x,y,z。o: {mat, cw 窓の幅, fh 階の高さ, top 屋上の色, topMat, taper 上の細さ}
    // 角を面取りした箱（角ばって見えすぎないように）。とても薄い・小さい物と、先の細い物は前の作り方
    box(x, y, z, w, h, d, col, o = {}) { const r = Math.min(BEVEL_MAX, Math.min(w, d) * BEVEL_RATE), rt = Math.min(r, h * .35);
      if ((o.taper !== undefined && o.taper !== 1) || o.sharp || r < BEVEL_MIN || rt < BEVEL_MIN * .5) return this.boxSharp(x, y, z, w, h, d, col, o);
      const m = o.mat || 0, plain = m - Math.floor(m), cw = o.cw || .3, fh = o.fh || .28, a = w / 2, b = d / 2, Yw = y + h - rt, Y = y + h, top = o.top === undefined ? col : o.top;
      const ring = (A, B) => [[x - A + r, z + B], [x + A - r, z + B], [x + A, z + B - r], [x + A, z - B + r], [x + A - r, z - B], [x - A + r, z - B], [x - A, z - B + r], [x - A, z + B - r]];
      const P = ring(a, b), Q = ring(a - rt, b - rt), nv = Math.max(1, Math.round((Yw - y) / fh));
      for (let k = 0; k < 8; k++) { const p = P[k], q = P[(k + 1) % 8], pi = Q[k], qi = Q[(k + 1) % 8], side = k % 2 === 0, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        this.quad([p[0], y, p[1]], [q[0], y, q[1]], [q[0], Yw, q[1]], [p[0], Yw, p[1]], col, side ? m : plain, Math.max(1, Math.round(len / cw)), nv);
        this.quad([p[0], Yw, p[1]], [q[0], Yw, q[1]], [qi[0], Y, qi[1]], [pi[0], Y, pi[1]], side ? col : top, plain); }
      const uv = p => [(p[0] - x + a) * 4, (p[1] - z + b) * 4];
      for (let k = 1; k < 7; k++) this.tri([Q[0][0], Y, Q[0][1]], [Q[k][0], Y, Q[k][1]], [Q[k + 1][0], Y, Q[k + 1][1]], top, o.topMat || 0, uv(Q[0]), uv(Q[k]), uv(Q[k + 1]));
      return this; }
    boxSharp(x, y, z, w, h, d, col, o = {}) { const m = o.mat || 0, cw = o.cw || .3, fh = o.fh || .28, t = o.taper === undefined ? 1 : o.taper, a = w / 2, b = d / 2, A = a * t, B = b * t, Y = y + h;
      const nu = Math.max(1, Math.round(w / cw)), nd = Math.max(1, Math.round(d / cw)), nv = Math.max(1, Math.round(h / fh));
      this.quad([x - a, y, z + b], [x + a, y, z + b], [x + A, Y, z + B], [x - A, Y, z + B], col, m, nu, nv);
      this.quad([x + a, y, z - b], [x - a, y, z - b], [x - A, Y, z - B], [x + A, Y, z - B], col, m, nu, nv);
      this.quad([x + a, y, z + b], [x + a, y, z - b], [x + A, Y, z - B], [x + A, Y, z + B], col, m, nd, nv);
      this.quad([x - a, y, z - b], [x - a, y, z + b], [x - A, Y, z + B], [x - A, Y, z - B], col, m, nd, nv);
      this.quad([x - A, Y, z + B], [x + A, Y, z + B], [x + A, Y, z - B], [x - A, Y, z - B], o.top === undefined ? col : o.top, o.topMat || 0, w * 4, d * 4); return this; }
    cyl(x, y, z, r0, r1, h, n, col, o = {}) { const m = o.mat || 0, nv = Math.max(1, Math.round(h / (o.fh || .28))), k = Math.max(1, Math.round(6.28 * r0 / n / (o.cw || .3)));
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), sl = (r0 - r1) / h;
        const na = norm([ca, sl, -sa]), nb = norm([cb, sl, -sb]);
        this.quad([x + ca * r0, y, z - sa * r0], [x + cb * r0, y, z - sb * r0], [x + cb * r1, y + h, z - sb * r1], [x + ca * r1, y + h, z - sa * r1], col, m, k, nv, o.flat ? null : [na, nb, nb, na]);
        if (r1 > .01) this.tri([x, y + h, z], [x + ca * r1, y + h, z - sa * r1], [x + cb * r1, y + h, z - sb * r1], o.top === undefined ? col : o.top, o.topMat || 0, [0, 0], [ca * 3, sa * 3], [cb * 3, sb * 3]); } return this; }
    // 点の列（上から見て反時計まわり [x,z]）をまっすぐ上に伸ばす
    extrude(pts, y, h, col, o = {}) { const n = pts.length, nv = Math.max(1, Math.round(h / (o.fh || .28))); let cx = 0, cz = 0; pts.forEach(p => { cx += p[0] / n; cz += p[1] / n; });
      const t = o.taper === undefined ? 1 : o.taper, U = p => [cx + (p[0] - cx) * t, y + h, cz + (p[1] - cz) * t];
      for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; this.quad([p[0], y, p[1]], [q[0], y, q[1]], U(q), U(p), col, o.mat || 0, Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / (o.cw || .3))), nv);
        this.tri([cx, y + h, cz], U(p), U(q), o.top === undefined ? col : o.top, o.topMat || 0); } return this; }
    gable(x, y, z, w, h, d, col, wall, mat = 0, over = .06) { const a = w / 2, b = d / 2 + over, e = a + over, dy = h * over / a;
      this.quad([x - e, y - dy, z + b], [x, y + h, z + b], [x, y + h, z - b], [x - e, y - dy, z - b], col, mat); this.v.length -= 72;
      this.quad([x - e, y - dy, z - b], [x - e, y - dy, z + b], [x, y + h, z + b], [x, y + h, z - b], col, mat); this.quad([x + e, y - dy, z + b], [x + e, y - dy, z - b], [x, y + h, z - b], [x, y + h, z + b], col, mat);
      const c = d / 2; this.tri([x - a, y, z + c], [x + a, y, z + c], [x, y + h, z + c], wall, 0); this.tri([x + a, y, z - c], [x - a, y, z - c], [x, y + h, z - c], wall, 0);
      return this; }
    hip(x, y, z, w, h, d, col, mat = 0, over = .08) { const a = w / 2 + over, b = d / 2 + over, r = Math.max(0, (d - w) / 2), A = [x - a, y, z + b], B = [x + a, y, z + b], C = [x + a, y, z - b], D = [x - a, y, z - b], P = [x, y + h, z + r], Q = [x, y + h, z - r];
      this.tri(A, B, P, col, mat); this.tri(C, D, Q, col, mat); this.quad(B, C, Q, P, col, mat); this.quad(D, A, P, Q, col, mat); return this; }
    beam(p, q, r, col, mat = 0) { const d = norm(sub(q, p)), s = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), k = (o, i, j) => [o[0] + (s[0] * i + u[0] * j) * r, o[1] + (s[1] * i + u[1] * j) * r, o[2] + (s[2] * i + u[2] * j) * r];
      [[-1, -1, -1, 1], [-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1]].forEach(([a, b, c, e]) => this.quad(k(p, a, b), k(q, a, b), k(q, c, e), k(p, c, e), col, mat)); return this; }
    // でこぼこの丸（木の葉・岩）
    blob(x, y, z, r, col, o = {}) { const t = 1.618, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => { const n = norm(p), k = r * (1 + (this.r() - .5) * (o.j === undefined ? .3 : o.j)); return [x + n[0] * k, y + n[1] * k * (o.sy || 1), z + n[2] * k]; });
      const c = [x, y - r * .3, z], leafy = (o.mat === undefined || Math.floor(o.mat) === MAT.leaf) && !o.low, mid = {}, N = V.map(p => norm(sub(p, c))), half = (a, b) => { const k = Math.min(a, b) + '_' + Math.max(a, b); if (mid[k] === undefined) { const q = [0, 1, 2].map(i => (V[a][i] + V[b][i]) / 2), e = sub(q, [x, y, z]), l = Math.hypot(...e) || 1, w = r * (o.sy || 1) * (.86 + this.r() * .34); mid[k] = V.length; V.push([x + e[0] / l * w, y + e[1] / l * w, z + e[2] / l * w]); N.push(norm(sub(V[mid[k]], c))); } return mid[k]; };
      [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].forEach(([a, b, d]) => { const f = (a, b, d) => this.tri(V[a], V[b], V[d], col, o.mat === undefined ? MAT.leaf : o.mat, 0, 0, 0, o.flat ? null : [N[a], N[b], N[d]]); if (!leafy) return f(a, b, d); const p = half(a, b), q = half(b, d), s = half(d, a); f(a, p, s); f(p, b, q); f(s, q, d); f(p, q, s); }); return this; }
    data() { return new Float32Array(this.v); }
  }
  SC.Mesh = Mesh; SC.MAT = MAT;
})();
