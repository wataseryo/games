/* 特務オペレーター ― このゲームのためだけに、プリミティブから組み立てる人型。
 *
 * 外部の3D素材を一切使わない。形はすべてこのファイルのコードが作るので、
 * 素材の再配布にあたらず、ライセンスの心配がない。
 *
 * ゲーム側(index.html)が名前で探しにくるノードがあるので、名前は変えないこと:
 *   mixamorigHead        ヘルメットの装備を付ける先
 *   mixamorigSpine1      しゃがみ時に前傾させる
 *   mixamorigSpine2      胸の装備を付ける先
 *   mixamorigRightArm / RightForeArm / RightHand   銃を構えるIKの右腕
 *   mixamorigLeftArm  / LeftForeArm  / LeftHand    同じく左腕
 * 名前が mixamorig 始まりなのは、元のモデルから置き換えたときに
 * ゲーム側を書き換えずに済ませるため。
 *
 * 背丈は約1.78m。足の裏が y=0 に来るように組んである(銃の位置 y=1.42 と揃う)。
 * 色は facMat() が陣営色で塗り替えるので、ここでの色は明暗の差をつけるためだけのもの。
 */
import * as THREE from 'three';

const COL = {
  armor: 0x454c59, armorHi: 0x59616f, cloth: 0x282c33, rig: 0x1d2026,
  visor: 0x8fdcff, accent: 0xc1543f,
};
const mk = (color, rough, metal, extra) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const M = {
  armor:   mk(COL.armor,   0.58, 0.30),
  armorHi: mk(COL.armorHi, 0.50, 0.40),
  cloth:   mk(COL.cloth,   0.92, 0.03),
  rig:     mk(COL.rig,     0.86, 0.07),
  accent:  mk(COL.accent,  0.55, 0.15),
  visor:   mk(COL.visor,   0.18, 0.80, { emissive: COL.visor, emissiveIntensity: 1.2 }),
};

/* 角を落とした箱。面取りがあるだけでブロック感がかなり減る */
const boxCache = new Map();
function rbox(w, h, d, r = 0.02) {
  const key = [w, h, d, r].join(',');
  if (boxCache.has(key)) return boxCache.get(key);
  /* 角丸が成立する条件は r <= 辺/4。これを超えると形が破綻して棘が出る */
  r = Math.min(r, w / 4, h / 4, d / 4);
  /* 面取りは外側に r だけ膨らむので、先に縮めておく。こうすると最終サイズが w×h×d になる */
  const iw = w - r * 2, ih = h - r * 2;
  const s = new THREE.Shape(), x = iw / 2 - r, y = ih / 2 - r;
  s.moveTo(-x, -ih / 2); s.lineTo(x, -ih / 2);
  s.quadraticCurveTo(iw / 2, -ih / 2, iw / 2, -y); s.lineTo(iw / 2, y);
  s.quadraticCurveTo(iw / 2, ih / 2, x, ih / 2);   s.lineTo(-x, ih / 2);
  s.quadraticCurveTo(-iw / 2, ih / 2, -iw / 2, y); s.lineTo(-iw / 2, -y);
  s.quadraticCurveTo(-iw / 2, -ih / 2, -x, -ih / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - r * 2, bevelEnabled: true,
    bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, -(d - r * 2) / 2);
  g.computeVertexNormals();
  boxCache.set(key, g);
  return g;
}
const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 3, 8);
function put(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
function nd(parent, name, x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

/* 背丈1.78m。足の裏が y=0 */
export function buildOperative() {
  const root = new THREE.Group(); root.name = 'operative';
  /* ゲームは -Z を前として銃を置くので、体の正面をそちらに向ける */
  root.rotation.y = Math.PI;

  const hips = nd(root, 'mixamorigHips', 0, 0.95, 0);
  put(hips, rbox(0.275, 0.19, 0.195, 0.05), M.armor, 0, -0.03);
  put(hips, rbox(0.33, 0.06, 0.23, 0.025), M.rig, 0, 0.06);            /* ベルト */
  put(hips, rbox(0.08, 0.16, 0.07, 0.02), M.rig, 0.17, -0.10, 0.01);   /* 腿のホルスター */

  const spine1 = nd(hips, 'mixamorigSpine1', 0, 0.11, 0);
  put(spine1, rbox(0.30, 0.20, 0.21, 0.05), M.cloth, 0, 0.07);

  const spine2 = nd(spine1, 'mixamorigSpine2', 0, 0.17, 0);
  put(spine2, rbox(0.345, 0.27, 0.215, 0.055), M.armor, 0, 0.07);         /* 胸部装甲 */
  put(spine2, rbox(0.25, 0.15, 0.05, 0.025), M.armorHi, 0, 0.08, 0.125);/* 前面プレート */
  put(spine2, rbox(0.045, 0.045, 0.02, 0.012), M.accent, 0.14, 0.155, 0.135); /* 部隊章 */
  put(spine2, rbox(0.19, 0.17, 0.065, 0.025), M.rig, 0, 0.045, -0.135);  /* 背嚢 */

  const neck = nd(spine2, 'mixamorigNeck', 0, 0.21, 0);
  put(neck, cap(0.045, 0.05), M.cloth, 0, 0.02);

  const head = nd(neck, 'mixamorigHead', 0, 0.07, 0);
  put(head, rbox(0.185, 0.20, 0.205, 0.065), M.armor, 0, 0.085);        /* ヘルメット */
  put(head, rbox(0.145, 0.065, 0.035, 0.022), M.visor, 0, 0.075, 0.098);/* バイザー */
  put(head, rbox(0.125, 0.085, 0.11, 0.035), M.cloth, 0, 0.0, 0.015);   /* 口元の覆い */
  put(head, rbox(0.04, 0.055, 0.045, 0.015), M.armorHi, 0.088, 0.115, -0.015);

  /* 腕: 上腕0.29 / 前腕0.25 / 手0.09。IKの2関節チェーンになる */
  const arm = (side) => {
    const s = side === 'Left' ? 1 : -1;
    const sh = nd(spine2, 'mixamorigShoulder' + side, 0.145 * s, 0.155, 0);
    put(sh, rbox(0.125, 0.125, 0.165, 0.05), M.armorHi, 0.045 * s, 0.0);  /* 肩当て */
    const up = nd(sh, 'mixamorig' + side + 'Arm', 0.055 * s, -0.02, 0);
    put(up, cap(0.047, 0.17), M.cloth, 0, -0.145);
    put(up, rbox(0.10, 0.12, 0.105, 0.03), M.armor, 0, -0.075);
    const fo = nd(up, 'mixamorig' + side + 'ForeArm', 0, -0.29, 0);
    put(fo, cap(0.041, 0.145), M.cloth, 0, -0.125);
    put(fo, rbox(0.09, 0.13, 0.09, 0.028), M.armor, 0, -0.095);
    const hd = nd(fo, 'mixamorig' + side + 'Hand', 0, -0.25, 0);
    put(hd, rbox(0.065, 0.095, 0.05, 0.022), M.rig, 0, -0.045);
    return sh;
  };
  arm('Left'); arm('Right');

  /* 脚: 腿0.45 / 脛0.42 / 足首から接地0.08 */
  const leg = (side) => {
    const s = side === 'Left' ? 1 : -1;
    const th = nd(hips, 'mixamorig' + side + 'UpLeg', 0.095 * s, -0.07, 0);
    put(th, cap(0.066, 0.30), M.cloth, 0, -0.215);
    put(th, rbox(0.145, 0.20, 0.155, 0.045), M.armor, 0, -0.12, 0.005);
    const sn = nd(th, 'mixamorig' + side + 'Leg', 0, -0.43, 0);
    put(sn, cap(0.052, 0.27), M.cloth, 0, -0.185);
    put(sn, rbox(0.115, 0.22, 0.115, 0.035), M.armor, 0, -0.15, 0.012);  /* 脛当て */
    const ft = nd(sn, 'mixamorig' + side + 'Foot', 0, -0.37, 0);
    put(ft, rbox(0.12, 0.09, 0.25, 0.03), M.rig, 0, -0.035, 0.045);      /* ブーツ(底が y=0) */
    return th;
  };
  leg('Left'); leg('Right');

  return root;
}

/* ---- アニメーション ---- */
const RAD = THREE.MathUtils.degToRad;
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
function rot(name, axis, times, degs) {
  const v = [];
  for (const d of degs) {
    _e.set(axis === 'x' ? RAD(d) : 0, axis === 'y' ? RAD(d) : 0, axis === 'z' ? RAD(d) : 0);
    _q.setFromEuler(_e); v.push(_q.x, _q.y, _q.z, _q.w);
  }
  return new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, v);
}
const bob = (times, ys) => new THREE.VectorKeyframeTrack('mixamorigHips.position',
  times, ys.flatMap(y => [0, y, 0]));

export function buildClips() {
  /* Idle: 呼吸で胸と頭がわずかに上下。腕は体側に下ろす(銃を持つときはIKが上書きする) */
  const ti = [0, 1.5, 3.0];
  const idle = new THREE.AnimationClip('Idle', 3.0, [
    rot('mixamorigSpine2', 'x', ti, [-1.5, 1.0, -1.5]),
    rot('mixamorigHead', 'x', ti, [1.5, -1.0, 1.5]),
    rot('mixamorigShoulderLeft', 'z', ti, [4, 3, 4]),
    rot('mixamorigShoulderRight', 'z', ti, [-4, -3, -4]),
    rot('mixamorigLeftArm', 'x', ti, [-6, -4, -6]),
    rot('mixamorigRightArm', 'x', ti, [-6, -4, -6]),
    rot('mixamorigLeftForeArm', 'x', ti, [-16, -14, -16]),
    rot('mixamorigRightForeArm', 'x', ti, [-16, -14, -16]),
    bob(ti, [0.95, 0.938, 0.95]),
  ]);

  /* Walk: 2歩で1周(1.0秒) */
  const tw = [0, 0.25, 0.5, 0.75, 1.0];
  const walk = new THREE.AnimationClip('Walk', 1.0, [
    rot('mixamorigLeftUpLeg', 'x', tw, [25, 0, -22, -2, 25]),
    rot('mixamorigRightUpLeg', 'x', tw, [-22, -2, 25, 0, -22]),
    rot('mixamorigLeftLeg', 'x', tw, [-5, -28, -3, -8, -5]),
    rot('mixamorigRightLeg', 'x', tw, [-3, -8, -5, -28, -3]),
    rot('mixamorigLeftFoot', 'x', tw, [8, 12, 2, 4, 8]),
    rot('mixamorigRightFoot', 'x', tw, [2, 4, 8, 12, 2]),
    rot('mixamorigLeftArm', 'x', tw, [-26, -6, 18, -6, -26]),
    rot('mixamorigRightArm', 'x', tw, [18, -6, -26, -6, 18]),
    rot('mixamorigLeftForeArm', 'x', tw, [-20, -16, -14, -16, -20]),
    rot('mixamorigRightForeArm', 'x', tw, [-14, -16, -20, -16, -14]),
    rot('mixamorigSpine2', 'y', tw, [5, 0, -5, 0, 5]),
    rot('mixamorigHips', 'y', tw, [-5, 0, 5, 0, -5]),
    bob(tw, [0.928, 0.957, 0.928, 0.957, 0.928]),
  ]);

  /* Run: 歩幅と前傾を強め、周期を詰める */
  const tr = [0, 0.17, 0.34, 0.51, 0.68];
  const run = new THREE.AnimationClip('Run', 0.68, [
    rot('mixamorigLeftUpLeg', 'x', tr, [52, 2, -40, 2, 52]),
    rot('mixamorigRightUpLeg', 'x', tr, [-40, 2, 52, 2, -40]),
    rot('mixamorigLeftLeg', 'x', tr, [-20, -68, -6, -30, -20]),
    rot('mixamorigRightLeg', 'x', tr, [-6, -30, -20, -68, -6]),
    rot('mixamorigLeftFoot', 'x', tr, [16, 22, 0, 8, 16]),
    rot('mixamorigRightFoot', 'x', tr, [0, 8, 16, 22, 0]),
    rot('mixamorigLeftArm', 'x', tr, [-58, -20, 34, -20, -58]),
    rot('mixamorigRightArm', 'x', tr, [34, -20, -58, -20, 34]),
    rot('mixamorigLeftForeArm', 'x', tr, [-74, -62, -52, -62, -74]),
    rot('mixamorigRightForeArm', 'x', tr, [-52, -62, -74, -62, -52]),
    rot('mixamorigSpine1', 'x', tr, [9, 10, 9, 10, 9]),
    rot('mixamorigSpine2', 'y', tr, [9, 0, -9, 0, 9]),
    rot('mixamorigHips', 'y', tr, [-9, 0, 9, 0, -9]),
    bob(tr, [0.916, 0.985, 0.916, 0.985, 0.916]),
  ]);

  return [idle, walk, run];
}
