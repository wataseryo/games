/*
 * camera.js — カメラと投影の計算（DOM も WebGL も使わない）
 * カメラ = {x, y, z, yaw, pitch, f, ox, oy}。f は高さ 540px に対する焦点距離、ox/oy は画面のゆれ（論理px）。
 * 座標は「その人のチームから見た値」（右が x＋、上が y＋、相手の方が z＋）。傾き（ロール）は持たない。
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley;
  var NEAR = 0.05, FAR = 60, CLIP = 0.15, BASE_H = 540;

  function make() { return { x: 0, y: 1.6, z: -4.6, yaw: 0, pitch: 0, f: 400, ox: 0, oy: 0 }; }

  /** 点を「カメラから見た座標」に変える */
  function toView(cam, x, y, z, out) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var fw = dx * sy + dz * cy;
    out[0] = dx * cy - dz * sy; out[1] = dy * cp - fw * sp; out[2] = fw * cp + dy * sp;
    return out;
  }
  /** カメラから見た座標 → 世界（自分の腕を置くのに使う） */
  function fromView(cam, a, b, c, out) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var fw = c * cp - b * sp, up = c * sp + b * cp;
    out[0] = cam.x + a * cy + fw * sy; out[1] = cam.y + up; out[2] = cam.z - a * sy + fw * cy;
    return out;
  }
  var tv = [0, 0, 0];
  /** 画面の点へ投影。手前すぎる・後ろなら false。out = [x, y, 1mのpx数, 奥行き] */
  function project(cam, w, h, x, y, z, out) {
    toView(cam, x, y, z, tv);
    if (!(tv[2] >= CLIP)) return false;
    var s = cam.f * h / BASE_H / tv[2];
    out[0] = w / 2 + tv[0] * s + cam.ox * h / BASE_H;
    out[1] = h / 2 - tv[1] * s + cam.oy * h / BASE_H;
    out[2] = s; out[3] = tv[2];
    return true;
  }
  var va = [0, 0, 0], vb = [0, 0, 0];
  /** 線分を投影。手前の面で切り取る。全部が手前なら false。out = [x0, y0, x1, y1] */
  function projectLine(cam, w, h, a, b, out) {
    toView(cam, a[0], a[1], a[2], va); toView(cam, b[0], b[1], b[2], vb);
    if (va[2] < CLIP && vb[2] < CLIP) return false;
    clipEnd(va, vb); clipEnd(vb, va);
    var k = cam.f * h / BASE_H;
    out[0] = w / 2 + va[0] * k / va[2]; out[1] = h / 2 - va[1] * k / va[2];
    out[2] = w / 2 + vb[0] * k / vb[2]; out[3] = h / 2 - vb[1] * k / vb[2];
    return true;
  }
  function clipEnd(p, q) {
    if (p[2] >= CLIP) return;
    var t = (CLIP - p[2]) / (q[2] - p[2]);
    p[0] += (q[0] - p[0]) * t; p[1] += (q[1] - p[1]) * t; p[2] = CLIP;
  }
  /** WebGL 用の行列（列優先 16個） */
  function matrix(cam, aspect, m) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var ky = cam.f / (BASE_H / 2), kx = ky / aspect, A = (FAR + NEAR) / (FAR - NEAR), B = -2 * FAR * NEAR / (FAR - NEAR);
    var jx = cam.ox / (BASE_H / 2 * aspect), jy = -cam.oy / (BASE_H / 2);
    var f0 = sy * cp, f1 = sp, f2 = cy * cp;
    var ex = cam.x, ey = cam.y, ez = cam.z;
    var r0 = cy, r2 = -sy, u0 = -sy * sp, u1 = cp, u2 = -cy * sp;
    var rt = -(r0 * ex + r2 * ez), ut = -(u0 * ex + u1 * ey + u2 * ez), ft = -(f0 * ex + f1 * ey + f2 * ez);
    m[0] = kx * r0 + jx * f0; m[4] = jx * f1; m[8] = kx * r2 + jx * f2; m[12] = kx * rt + jx * ft;
    m[1] = ky * u0 + jy * f0; m[5] = ky * u1 + jy * f1; m[9] = ky * u2 + jy * f2; m[13] = ky * ut + jy * ft;
    m[2] = A * f0; m[6] = A * f1; m[10] = A * f2; m[14] = A * ft + B;
    m[3] = f0; m[7] = f1; m[11] = f2; m[15] = ft;
    return m;
  }

  MV.Camera = { make: make, project: project, projectLine: projectLine, fromView: fromView, toView: toView, matrix: matrix, BASE_H: BASE_H };
})(typeof window !== 'undefined' ? window : globalThis);
