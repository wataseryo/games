/*
 * render.js — 擬似3D の盤面とサイコロの描画、アニメーションの見た目（design.md 10.2〜10.3）
 *
 * 座標: world (X=東, Y=上, Z=南)、1マス=1。マス (x,y) は X∈[x,x+1], Z∈[y,y+1]。
 * 画面: sx = ox + (X − Y*OBLIQUE)*T,  sy = oy + Z*T*sin(PITCH) − Y*T*cos(PITCH)
 *   斜めの平行投影（オブリーク）。床（Y=0）は今までどおりの長方形のマス目のまま、
 *   高さのあるものだけが左上へずれるので、サイコロ・壁の「右の面（東の面）」が見える。
 *   床の当たり判定（screenToCell）は高さに関係しないので変わらない。
 *
 * artist メモ:
 *  - 色はすべて PALETTE（style.css の :root の変数も同じ色にそろえてある）
 *  - 演出の強さ・長さは FX。ルールに関わる数値は constants.js にあり、ここでは見た目だけを決める
 *  - 背景（空・丘・町並み）とタイムアタックの赤いふちは、画面サイズが変わったときだけ裏のキャンバスに描き、
 *    毎フレームは drawImage するだけ（グラデーションを毎フレーム作らない）
 *  - prefers-reduced-motion のときは、揺れ・雲の流れ・タイルの跳ね・待機の呼吸を控えめにする
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var Dice = DD.Dice;
  var Board = DD.Board;

  // ================================================================
  // 配色。やわらかい箱庭のミニチュア（design.md 10.1）
  // 'r,g,b' の形のものは rgba() の中で透明度を変えて使う
  // ================================================================
  var PALETTE = {
    // 空・遠景
    skyTop: '#bfe3f5', skyMid: '#d8eef6', skyBottom: '#e8f5dc',
    sun: '255,250,225',
    cloud: 'rgba(255,255,255,0.88)',
    hillFar: '#d3ead0', hillNear: '#c2e1b0',
    townWall: '#f6ecd6', townRoofA: '#eaa985', townRoofB: '#a9cbe2', townRoofC: '#f0c87a', townWindow: '#c9b48a', tree: '#a9d391',
    // 盤面
    floorA: '#a8d98a', floorB: '#9bcf7c', floorShade: 'rgba(50,100,40,0.10)',
    tuft: '#7fb865', flower: '#fff4b8', flowerCenter: '#f2a65a',
    boardRim: '#86bf6c', boardGrass: '#6fa85a', boardSoil: '#b98a5e', boardSoilDark: '#946a45', boardShadow: 'rgba(40,70,40,0.16)',
    startMark: 'rgba(255,255,255,0.8)',
    // 壁（生け垣・木箱）。上面 → 手前の面 → 右の面 の順に暗くする
    hedgeTop: '#62a455', hedgeLeaf: '#7bbb68', hedgeFront: '#4c8843', hedgeSide: '#3f7a39', hedgeDark: '#3c6e35', hedgeOutline: '#2f5a2b',
    crateTop: '#d39a63', crateFront: '#b07a4a', crateSide: '#94633a', crateLine: '#7a4e2c',
    // 池
    pondRim: '#e2d8c0', pondRimDark: '#c9bc9c', hole: '#5aa6d6', holeDeep: '#3f86b8',
    wave: 'rgba(255,255,255,0.7)', holeShine: 'rgba(255,255,255,0.35)',
    // 一方通行（矢印の石畳）
    oneway: '#e6d3a8', onewayJoint: '#d2bb8a', arrow: '#8a6238', arrowFlow: 'rgba(255,248,220,0.95)',
    // 目の検問所（門）: 朱色の判子のような床マス。お届け目のマット（橙）・一方通行（ベージュの石畳と茶の矢印）と
    // まぎれないよう、下地は白っぽい桜色、ふちと目は赤みの強い朱
    gate: '#d4432c', gateDark: '#9c2f1d', gateFloor: '#fbe7dc',
    gateStudShine: 'rgba(255,235,225,0.85)', gatePassGlow: '255,236,150',
    // ゴール（玄関マット）
    goalMat: '#f2a65a', goalMatEdge: '#d4833a', goalFringe: '#fbe3b8', goalStripe: 'rgba(255,255,255,0.22)', goalGlow: '255,236,150',
    // サイコロ小包
    dieFace: '#fff6e0', dieEdge: '#d9c9a3', pip: '#2d3a5a', pipOne: '#e0533d',
    dieOutline: '#6b543f',        // サイコロの輪郭（こげ茶。紺の目とけんかしない）
    shadeTint: '#6e5440',         // 陰の面は黒ではなく、このあたたかい茶色へ寄せる
    shadow: 'rgba(30,50,30,0.28)', contactShadow: 'rgba(25,45,25,0.42)',
    // 補助表示
    ink: '#2d3a5a', guideChip: 'rgba(255,250,240,0.92)', guideChipEdge: 'rgba(45,58,90,0.25)',
    hover: 'rgba(255,255,255,0.42)', hoverArrow: 'rgba(45,58,90,0.5)',
    trail: 'rgba(120,80,40,0.35)', solution: '#e0533d',
    // 粒子
    dust: '#f3ead2', splash: 'rgba(255,255,255,0.9)', droplet: '#e3f4fc', impact: '#5a4630', leaf: '#5f9f50', sparkle: '#fff3a8',
    confetti: ['#e0533d', '#f2a65a', '#f0c63c', '#7fb865', '#5aa6d6', '#9b86d6'],
    // 判子・弾かれ・残り時間
    stampS: '#e0533d', stampA: '#e08a3d', stampB: '#5a7fb0', stampPaper: 'rgba(255,250,240,0.9)', stampRay: '240,198,60',
    deny: '224,83,61', tension: '224,83,61'
  };

  // ================================================================
  // 演出の調整用（時間は ms、高さ・距離はマス単位、px は CSS px）
  // ================================================================
  var FX = {
    FONT: '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif',
    PARTICLE_MAX: 96,             // 粒子の上限（プールが埋まったら新しい粒子は出さない）
    DUST_COUNT: 6,                // 着地の土ぼこり（design.md 10.3）
    DROPLET_COUNT: 7,             // 池のしぶき
    CONFETTI_COUNT: { S: 34, A: 16, B: 8 },
    SPARKLE_COUNT_S: 8,
    REDUCED_SHAKE_SCALE: 0,       // 動きを減らす設定のときの揺れの倍率（0 = 揺らさない）
    REDUCED_CONFETTI_RATIO: 0.25, // 動きを減らす設定のときの紙吹雪の量
    REDUCED_STAMP_SCALE0: 1.15,   // 動きを減らす設定のときの判子の降りはじめの大きさ（通常は 2.0）
    // サイコロの見た目
    DIE_SIZE: 0.88,               // 1マスに対するサイコロの大きさ（まわりに床が見えて「マスに乗っている」とわかる）
    DIE_OUTLINE_RATIO: 0.034,     // 輪郭の太さ（1マスの何倍か）
    DIE_AMBIENT: 0.62, DIE_DIFFUSE: 0.4, // 面の明るさ = AMBIENT + DIFFUSE × 光の当たり具合（上面 > 手前 > 右）
    SHADE_TINT_STRENGTH: 1.2,     // 暗い面を shadeTint へ寄せる強さ
    WALL_INSET: 0.02,             // 壁をマスより少し小さく（隣の壁との境目が見える）
    // 目の検問所（門）の床マス。大きさは半マス（マスの中心から辺まで）に対する割合
    // 主役は目。ふちは細く、鋲は小さく控えめに
    GATE_BORDER: 0.09,            // 朱色のふちの太さ
    GATE_BORDER_INSET: 0.04,      // ふちをマスの辺から内へ寄せる量（隣のマスとの境目を残す）
    GATE_STUD_AT: 0.8, GATE_STUD_R: 0.05, // 四隅の鋲の位置と半径（床に打った平らな鋲。高さはない）
    GATE_PIP_SPREAD: 0.3,         // 目と目の間隔（目の中心が面の中心からどれだけ離れるか）
    GATE_PIP_R: 0.14, GATE_PIP1_R: 0.27, // 目の半径（1 の目は大きく）。半マス 0.14 ＝ 0.07 マス
    // 目をマスの奥寄りに描く量。南どなりのサイコロ（高さ 0.88）は、このマスの中心より少し奥
    // （+0.06 くらい）まで隠すので、下の段の目まで見えるように奥へずらす
    // （下の段の目の下端 = −SHIFT + SPREAD + PIP_R + 影 ≈ 0.06）
    GATE_FACE_SHIFT: 0.42,
    GATE_DENY_X: 0.26,            // 目違いのとき目の上に出る × の大きさ
    GATE_DENY_WOBBLE: 0.1,        // 目違いで首を振る幅
    GATE_PASS_POP: 0.22,          // 通ったときに目が弾む大きさ
    GATE_RING_GROW: 0.45,         // 通ったときに床に広がる光の輪の広がり
    GOAL_XRAY_ALPHA: 0.6,         // お届け先の真南に壁があるとき、壁ごしに透かすマットの濃さ
    GOAL_ICON_FADE_MS: 120,      // クリアの瞬間、お届け目の吹き出しが消えるまで
    // サイコロの面の見かけの面積（正面から見た面 = 1）がこれより小さいと目を描かない（右の面は約 0.16）。
    // SHOW 以上で目をはっきり描き、その間は薄く（転がる途中で目がふっと現れる）
    PIP_HIDE_OPEN: 0.22, PIP_SHOW_OPEN: 0.38,
    PIP_MIN_LIGHT: 0.9,          // 目は暗い面でもこれより暗くしない（右の面の目を読みやすく）
    LAND_KICK_PX: 1.2, LAND_KICK_MS: 90,          // 着地の「コトッ」で盤面がほんの少し押される
    BUMP_KICK_PX: 2.2, BUMP_KICK_MS: 110,
    BUMP_SLIDE: 0.07,                             // 跳ね返りで壁側へ寄る量
    LAND_REBOUND_MS: 90, LAND_REBOUND_RATIO: 0.025, // つぶれた後、少し伸びて戻る
    DIE_NOPE_MS: 340, DIE_NOPE_YAW: 0.16, DIE_NOPE_SWINGS: 2, // サイコロ本体をタップした: 小さく首を振る（時間・角度[rad]・往復の数）
    CLEAR_HOP_MS: 420, CLEAR_HOP_HEIGHT: 0.55,    // クリアのジャンプ（S は空中で1回転）
    CLEAR_SHAKE_PX: 4, CLEAR_SHAKE_MS: 240,       // 判子が押された瞬間の揺れ
    STAMP_DELAY_MS: 350,                          // クリアから判子が降りはじめるまで
    STAMP_DROP_MS: 150, STAMP_PRESS_MS: 60, STAMP_RELEASE_MS: 160, // 2.0倍→押し込み（止め）→1.0倍
    STAMP_RADIUS_RATIO: 0.17,                     // 画面の短辺に対する判子の半径
    STAMP_DOCK_MS: 420, STAMP_DOCK_SCALE: 0.55,   // リザルト中は盤面の右上へ小さく移る
    INTRO_TILE_SCALE0: 0.55,                      // 盤面登場: タイルが小さい状態からポンと出る
    INTRO_OBJ_DELAY_MS: 70, INTRO_OBJ_MS: 260, INTRO_OBJ_DROP: 1.2, // 壁・門・お届け目は少し遅れて上から降りる
    INTRO_DIE_DELAY_MS: 140, INTRO_DIE_MS: 230, INTRO_DIE_HEIGHT: 2.4, INTRO_DIE_STRETCH: 0.08,
    RESPAWN_HEIGHT: 1.1,                          // 池から戻るとき、上から落ちてくる高さ
    LAYOUT_TWEEN_MS: 260,                         // リザルトのカードが出たとき盤面が移動する時間
    CELL_FX_MS: 360, GATE_POP_MS: 320, GOAL_WRONG_MS: 560,
    CLOUD_SPEED: 0.004,                           // 雲の流れ（px/ms）
    PARCEL_SPEED: 0.012,                          // メニュー背景の小包が上る速さ（px/ms）
    TENSION_PULSE_MS: 1000                        // 残り時間わずかのときの、ふちの脈の周期
  };

  // ================================================================
  // 見下ろし方と盤面の置き方（見た目だけ。盤面の大きさ・余白はここで調整する）
  // ================================================================
  var VIEW = {
    OBLIQUE: 0.18,          // 高さ1あたり左へずらす量（マス単位）。大きいほど右の面が太く見える
    TILE_MAX_PX: 96,        // 1マスの最大（CSS px）。広い画面では盤面を大きく
    TILE_MIN_PX: 12,
    SIDE_MARGIN_PX: 8,      // 盤面の左右のすき間（最小）
    MARGIN_RATIO: 0.02,     // 画面の短辺に対する上下左右のすき間
    EXTRA_TOP: 1.2,         // 奥の列のサイコロ・壁・お届け目が上にはみ出す分（高さ、マス単位）
    // 盤面の左のふち（草）の幅（マス単位）。左の列のサイコロは上の角が斜めに左へずれる
    // （0.06 − 0.88 × OBLIQUE ≈ −0.10 ＋輪郭）ので、それより広くして盤の外へはみ出さないようにする
    EXTRA_LEFT: 0.2,
    BOARD_RIM: 0.07         // 盤面の上・右・手前のふちの幅（マス単位）
  };
  var OBL = VIEW.OBLIQUE;

  // ---- 動きを減らす設定（OS の「視差効果を減らす」など） ----
  var reducedMotion = false;
  (function watchReducedMotion() {
    try {
      var mq = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)');
      if (!mq) return;
      reducedMotion = !!mq.matches;
      var onChange = function () { reducedMotion = !!mq.matches; };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) { reducedMotion = false; }
  })();

  var PITCH = C.PITCH_DEG * Math.PI / 180;
  var SIN_P = Math.sin(PITCH), COS_P = Math.cos(PITCH);
  // カメラの方向（画面上で1点につぶれる向き）。面の法線がこちらを向いていれば見える。
  // OBLIQUE > 0 なので東の面（+X）が見え、西の面は見えない
  var CAM = [OBL, 1, COS_P / SIN_P];
  var LIGHT = normalize([-0.35, 0.85, 0.45]);

  // 面: 法線 n、面内の軸 u, v（ローカル座標）
  var FACES = [
    { face: 1, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { face: 2, n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0] },
    { face: 3, n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0] },
    { face: 4, n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] },
    { face: 5, n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
    { face: 6, n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1] }
  ];
  // 面の中心・u 方向の辺の中点・v 方向の辺の中点（ローカル座標）を先に計算しておく
  FACES.forEach(function (F) {
    F.c = [F.n[0] * 0.5, F.n[1] * 0.5, F.n[2] * 0.5];
    F.pu = [F.c[0] + F.u[0] * 0.5, F.c[1] + F.u[1] * 0.5, F.c[2] + F.u[2] * 0.5];
    F.pv = [F.c[0] + F.v[0] * 0.5, F.c[1] + F.v[1] * 0.5, F.c[2] + F.v[2] * 0.5];
  });
  var PIP_D = 0.5;
  var PIPS = {
    1: [[0, 0]],
    2: [[-PIP_D, -PIP_D], [PIP_D, PIP_D]],
    3: [[-PIP_D, -PIP_D], [0, 0], [PIP_D, PIP_D]],
    4: [[-PIP_D, -PIP_D], [PIP_D, -PIP_D], [-PIP_D, PIP_D], [PIP_D, PIP_D]],
    5: [[-PIP_D, -PIP_D], [PIP_D, -PIP_D], [0, 0], [-PIP_D, PIP_D], [PIP_D, PIP_D]],
    6: [[-PIP_D, -PIP_D], [-PIP_D, 0], [-PIP_D, PIP_D], [PIP_D, -PIP_D], [PIP_D, 0], [PIP_D, PIP_D]]
  };

  var canvas, ctx;
  var screen = { cssW: 1, cssH: 1, dpr: 1 };
  var layout = { T: 48, ox: 0, oy: 0, W: 5, H: 5 };
  // HUD・カードが占める上下左右の幅（CSS px）。main.js が実際の HUD・カードを測って入れる。
  // 横長の画面では HUD が盤面の左右に並ぶので left / right も使う（safe-area もここに含める）
  var insets = { top: C.HUD_TOP_CSS_PX, bottom: C.HUD_BOTTOM_CSS_PX, left: 0, right: 0 };
  function setHudInsets(top, bottom, animate, left, right) {
    insets.top = top; insets.bottom = bottom;
    insets.left = left || 0; insets.right = right || 0;
    if (layout.puzzleW) layoutBoard(layout.puzzleW, layout.puzzleH, animate);
  }

  // ================================================================
  // 粒子（毎フレームの生成を避けるため固定長のプール）
  // x, y, z は world 座標（'sconf' だけは画面の CSS px）。速度は 1秒あたり。
  // born を未来の時刻にすると、その時刻から現れる（池のしぶきなどのタイミング合わせ）
  // ================================================================
  var particles = [];
  for (var pi = 0; pi < FX.PARTICLE_MAX; pi++) {
    particles.push({ alive: false, kind: '', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, born: 0, life: 0, color: '', rot: 0, vr: 0 });
  }

  function spawnParticle(kind, x, y, z, vx, vy, vz, now, life, color) {
    for (var i = 0; i < FX.PARTICLE_MAX; i++) {
      var p = particles[i];
      if (p.alive) continue;
      p.alive = true; p.kind = kind; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
      p.born = now; p.life = life; p.color = color || '';
      p.rot = Math.random() * Math.PI * 2; p.vr = (Math.random() * 2 - 1) * 9;
      return p;
    }
    return null;
  }

  // 着地の土ぼこり（輪のように広がる）
  function spawnDust(cellX, cellY, now) {
    for (var i = 0; i < FX.DUST_COUNT; i++) {
      var a = (i / FX.DUST_COUNT) * Math.PI * 2 + 0.3;
      spawnParticle('dust', cellX + 0.5 + Math.cos(a) * 0.4, 0.05, cellY + 0.5 + Math.sin(a) * 0.4,
        Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6, now, 320);
    }
  }
  // 池に落ちたときの水の輪
  function spawnSplash(cellX, cellY, now) {
    spawnParticle('ring', cellX + 0.5, 0, cellY + 0.5, 0, 0, 0, now, 450);
    spawnParticle('ring', cellX + 0.5, 0, cellY + 0.5, 0, 0, 0, now + 120, 450);
  }
  // 池のしぶき（放物線で飛んで水面に戻る）
  function spawnDroplets(cellX, cellY, now) {
    for (var i = 0; i < FX.DROPLET_COUNT; i++) {
      var a = (i / FX.DROPLET_COUNT) * Math.PI * 2 + 0.4;
      var sp = 0.7 + (i % 3) * 0.25;
      spawnParticle('droplet', cellX + 0.5, 0.05, cellY + 0.5, Math.cos(a) * sp, 2.4 + (i % 2) * 0.8, Math.sin(a) * sp, now, 600);
    }
  }
  // 沈んだあとの泡
  function spawnBubbles(cellX, cellY, now) {
    for (var i = 0; i < 3; i++) {
      spawnParticle('bubble', cellX + 0.38 + i * 0.12, 0, cellY + 0.45 + (i % 2) * 0.12, 0, 0, 0, now + i * 90, 480);
    }
  }
  // 跳ね返り: ぶつかった所に衝撃線と小さな土ぼこり。
  // floorOnly=true（門・矢印のような床のマス）のときは衝撃線を出さない（見えない壁に当たったように見えるため）
  function spawnImpact(cellX, cellY, dir, now, floorOnly) {
    var ix = cellX + 0.5 + C.DX[dir] * 0.55, iz = cellY + 0.5 + C.DY[dir] * 0.55;
    if (!floorOnly) {
      var p = spawnParticle('impact', ix, 0.5, iz, 0, 0, 0, now, 200);
      if (p) p.rot = dir; // 衝撃線の向き
    }
    for (var s = -1; s <= 1; s += 2) {
      spawnParticle('dust', ix, 0.05, iz, -C.DX[dir] * 0.3 + C.DY[dir] * 0.5 * s, 0, -C.DY[dir] * 0.3 + C.DX[dir] * 0.5 * s, now, 260);
    }
  }
  // 生け垣にぶつかったとき、葉っぱが数枚こぼれる
  function spawnLeaves(cellX, cellY, dir, now) {
    for (var i = 0; i < 4; i++) {
      var side = (i - 1.5) * 0.3;
      spawnParticle('leaf',
        cellX + 0.5 - C.DX[dir] * 0.45 + C.DY[dir] * side, C.WALL_HEIGHT, cellY + 0.5 - C.DY[dir] * 0.45 + C.DX[dir] * side,
        -C.DX[dir] * 0.5 + (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.6, -C.DY[dir] * 0.5 + (Math.random() - 0.5) * 0.4,
        now, 650, PALETTE.leaf);
    }
  }
  // きらきら（門を通った・S ランク）
  function spawnSparkles(wx, wy, wz, n, spread, now) {
    for (var k = 0; k < n; k++) {
      var b = (k / n) * Math.PI * 2 + 0.5;
      spawnParticle('sparkle', wx + Math.cos(b) * spread, wy + (k % 3) * 0.15, wz + Math.sin(b) * spread, 0, 0, 0, now + k * 60, 520);
    }
  }
  // クリアの紙吹雪。ランクで量を変える
  function celebrate(goalX, goalY, rank, now) {
    var n = FX.CONFETTI_COUNT[rank] || FX.CONFETTI_COUNT.B;
    if (reducedMotion) n = Math.round(n * FX.REDUCED_CONFETTI_RATIO);
    var cols = PALETTE.confetti;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 1.1;
      spawnParticle('confetti', goalX + 0.5, 1.0, goalY + 0.5, Math.cos(a) * sp, 2.6 + Math.random() * 1.8, Math.sin(a) * sp,
        now + Math.random() * 60, 1100 + Math.random() * 300, cols[i % cols.length]);
    }
    if (rank === 'S') spawnSparkles(goalX + 0.5, 0.5, goalY + 0.5, FX.SPARKLE_COUNT_S, 0.75, now);
  }
  // 画面の上から降る紙吹雪（対戦の「勝ち！」など、盤面のない画面用）
  function screenConfetti(now, count) {
    var cols = PALETTE.confetti;
    if (reducedMotion) count = Math.round(count * FX.REDUCED_CONFETTI_RATIO);
    for (var i = 0; i < count; i++) {
      spawnParticle('sconf', Math.random() * screen.cssW, -10 - Math.random() * 60, 0, (Math.random() - 0.5) * 60,
        110 + Math.random() * 120, 0, now + Math.random() * 500, 2800, cols[i % cols.length]);
    }
  }
  function clearParticles() {
    nopeAt = -1e9;
    for (var i = 0; i < FX.PARTICLE_MAX; i++) particles[i].alive = false;
    for (var k = 0; k < CELL_FX_MAX; k++) cellFxList[k].kind = '';
    extraLandAt = -1e9;
  }
  // まだ始まっていない（未来の時刻に予約した）演出だけを取り消す。やり直しで、落下のしぶきなどが遅れて出ないように
  function cancelScheduled(now) {
    for (var i = 0; i < FX.PARTICLE_MAX; i++) if (particles[i].alive && particles[i].born > now) particles[i].alive = false;
    for (var k = 0; k < CELL_FX_MAX; k++) if (cellFxList[k].start > now) cellFxList[k].kind = '';
    if (extraLandAt > now) extraLandAt = -1e9;
    if (shakeState.start > now) shakeState.until = shakeState.start;
    if (kickState.start > now) kickState.start = -1e9;
  }

  // ---- マスごとの反応（壁が揺れる・門が首を振る・矢印が光る など） ----
  var CELL_FX_MAX = 8;
  var cellFxList = [], cellFxNext = 0;
  for (var ci = 0; ci < CELL_FX_MAX; ci++) cellFxList.push({ kind: '', x: -1, y: -1, start: 0 });

  // kind: 'wallHit' | 'gateDeny' | 'gatePass' | 'onewayDeny' | 'onewayPass' | 'goalWrong'
  function cellFx(kind, x, y, now) {
    var e = cellFxList[cellFxNext];
    cellFxNext = (cellFxNext + 1) % CELL_FX_MAX;
    e.kind = kind; e.x = x; e.y = y; e.start = now;
  }
  // 反応の進み具合 0〜1。反応中でなければ −1
  function cellFxT(kind, x, y, now, dur) {
    var best = -1;
    for (var i = 0; i < CELL_FX_MAX; i++) {
      var e = cellFxList[i];
      if (e.kind !== kind || e.x !== x || e.y !== y) continue;
      var t = (now - e.start) / dur;
      if (t >= 0 && t < 1 && (best < 0 || t < best)) best = t;
    }
    return best;
  }

  // ---- 画面の揺れ（shake: 全体のゆさぶり / kick: 一方向にトンと押される） ----
  var shakeX = 0, shakeY = 0;
  var shakeState = { start: 0, until: 0, amp: 0 };
  var kickState = { start: -1e9, dur: 1, dx: 0, dy: 0, px: 0 };
  function shake(ampPx, durMs, startAt) {
    shakeState.start = startAt; shakeState.until = startAt + durMs; shakeState.amp = ampPx;
  }
  function kick(dir, px, durMs, now) {
    kickState.start = now; kickState.dur = durMs; kickState.px = px;
    kickState.dx = C.DX[dir]; kickState.dy = C.DY[dir] * SIN_P;
  }
  function computeShake(now) {
    var k = reducedMotion ? FX.REDUCED_SHAKE_SCALE : 1;
    shakeX = 0; shakeY = 0;
    if (now >= shakeState.start && now < shakeState.until) {
      var t = (now - shakeState.start) / (shakeState.until - shakeState.start);
      var a = shakeState.amp * (1 - t) * k;
      shakeX += Math.sin(now * 0.09) * a;
      shakeY += Math.cos(now * 0.113) * a * 0.75;
    }
    var kt = (now - kickState.start) / kickState.dur;
    if (kt >= 0 && kt < 1) {
      var m = Math.sin(Math.PI * kt) * kickState.px * k;
      shakeX += kickState.dx * m; shakeY += kickState.dy * m;
    }
  }

  // ゲームの状態に残らない「着地」（池から戻った瞬間など）。つぶれの演出に使う
  var extraLandAt = -1e9;
  function noteLanding(at) { extraLandAt = at; }

  // サイコロ本体をタップしたときの首振り（止まっているときだけ。computeRest で yaw に足す）
  var nopeAt = -1e9;
  function dieNope(now) { nopeAt = now; }

  // ---- 数学 ----
  function normalize(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function matVec(m, v, out) {
    out[0] = m[0] * v[0] + m[1] * v[1] + m[2] * v[2];
    out[1] = m[3] * v[0] + m[4] * v[1] + m[5] * v[2];
    out[2] = m[6] * v[0] + m[7] * v[1] + m[8] * v[2];
    return out;
  }
  // 軸 k（単位ベクトル）のまわりに角度 a 回す（ロドリゲスの式）
  function rotateAxis(v, k, a, out) {
    var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c);
    var x = v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d;
    var y = v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d;
    var z = v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d;
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  }
  function clamp01(t) { return t < 0 ? 0 : (t > 1 ? 1 : t); }
  // ---- イージング ----
  function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }
  function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1, u = t - 1; return 1 + c3 * u * u * u + c1 * u * u; }
  function easeOutBounce(t) {
    var n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
    if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
    t -= 2.625 / d1; return n1 * t * t + 0.984375;
  }
  // マスの位置から決まる疑似乱数（草むら・木箱の配置など。毎回同じ見た目にする）
  function cellHash(x, y) {
    var h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function project(X, Y, Z, out) {
    out[0] = layout.ox + (X - Y * OBL) * layout.T;
    out[1] = layout.oy + Z * layout.T * SIN_P - Y * layout.T * COS_P;
    return out;
  }

  // ---- 画面サイズ ----
  function init(cv) {
    canvas = cv;
    ctx = canvas.getContext('2d');
    resize();
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    screen.cssW = Math.max(1, rect.width);
    screen.cssH = Math.max(1, rect.height);
    screen.dpr = Math.min(C.DPR_MAX, root.devicePixelRatio || 1);
    canvas.width = Math.round(screen.cssW * screen.dpr);
    canvas.height = Math.round(screen.cssH * screen.dpr);
    buildBackground();
    buildVignette();
    if (layout.puzzleW) layoutBoard(layout.puzzleW, layout.puzzleH);
  }

  function nowMs() { return root.performance ? root.performance.now() : Date.now(); }

  // 盤面の大きさから 1マスの大きさ T と原点を決める。
  // animate=true のときは、同じ盤面なら今の位置からなめらかに移る（リザルトのカードが出たときなど）
  var layoutTween = null;
  function layoutBoard(W, H, animate) {
    var sameBoard = layout.puzzleW === W && layout.puzzleH === H;
    layout.puzzleW = W; layout.puzzleH = H;
    var margin = Math.min(screen.cssW, screen.cssH) * VIEW.MARGIN_RATIO;
    var sideM = Math.max(VIEW.SIDE_MARGIN_PX, margin);
    var availLeft = insets.left + sideM;
    var availW = screen.cssW - insets.left - insets.right - sideM * 2;
    var availTop = insets.top + margin * 0.5;
    var availH = screen.cssH - insets.top - insets.bottom - margin;
    var extraTop = VIEW.EXTRA_TOP * COS_P; // 奥の列のサイコロ・壁・門・お届け目が上にはみ出す分
    var depth = H * SIN_P + extraTop + C.BOARD_THICKNESS * COS_P;
    var span = W + VIEW.EXTRA_LEFT + VIEW.BOARD_RIM; // 左右のふち（左は斜めにずれる分だけ広い）も含めた横幅
    var T = Math.min(VIEW.TILE_MAX_PX, availW / span, availH / depth);
    T = Math.max(VIEW.TILE_MIN_PX, T);
    var ox = availLeft + (availW - span * T) / 2 + VIEW.EXTRA_LEFT * T;
    // 上下の中央に置くのは「床（＋手前の厚み）」。奥の列の高いもの用の余白は、上が足りないときだけ確保する
    // （余白ごと中央に置くと、見た目の盤面が下に寄って見えるため）
    var floorH = (H * SIN_P + C.BOARD_THICKNESS * COS_P) * T;
    var oy = Math.max(availTop + (availH - floorH) / 2, availTop + extraTop * T);
    if (animate && sameBoard && !reducedMotion) {
      layoutTween = { from: { T: layout.T, ox: layout.ox, oy: layout.oy }, to: { T: T, ox: ox, oy: oy }, start: nowMs(), dur: FX.LAYOUT_TWEEN_MS };
    } else {
      layoutTween = null;
      layout.T = T; layout.ox = ox; layout.oy = oy;
    }
    layout.W = W; layout.H = H;
  }

  function stepLayoutTween(now) {
    var tw = layoutTween;
    if (!tw) return;
    var e = easeInOutCubic(clamp01((now - tw.start) / tw.dur));
    layout.T = tw.from.T + (tw.to.T - tw.from.T) * e;
    layout.ox = tw.from.ox + (tw.to.ox - tw.from.ox) * e;
    layout.oy = tw.from.oy + (tw.to.oy - tw.from.oy) * e;
    if (e >= 1) layoutTween = null;
  }

  // サイコロ（マスの中央に置いた DIE_SIZE の立方体）の画面上の外形に入っているか。
  // 斜めの投影なので、外形は「上面・手前の面・右の面」をあわせた六角形になる（drawDie の輪郭と同じ形）。
  // 頂点は時計回り: 上面の奥左 → 上面の奥右 → 右の面の奥下 → 手前の右下 → 手前の左下 → 上面の手前左
  var hitHex = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
  function hitsDieAt(sx, sy, cx, cy) {
    var m = (1 - FX.DIE_SIZE) / 2, s = FX.DIE_SIZE;
    var X0 = cx + m, X1 = cx + 1 - m, Z0 = cy + m, Z1 = cy + 1 - m;
    project(X0, s, Z0, hitHex[0]); project(X1, s, Z0, hitHex[1]); project(X1, 0, Z0, hitHex[2]);
    project(X1, 0, Z1, hitHex[3]); project(X0, 0, Z1, hitHex[4]); project(X0, s, Z1, hitHex[5]);
    // 凸な多角形: どの辺に対しても点が同じ側（内側）にあれば中
    for (var i = 0; i < 6; i++) {
      var a = hitHex[i], b = hitHex[(i + 1) % 6];
      if ((b[0] - a[0]) * (sy - a[1]) - (b[1] - a[1]) * (sx - a[0]) < 0) return false;
    }
    return true;
  }
  function hitsDie(sx, sy, die) {
    if (!die) return false;
    if (hitsDieAt(sx, sy, die.x, die.y)) return true;
    var a = die.anim; // 転がっている途中なら、動き始めのマスも本体とみなす
    return !!a && hitsDieAt(sx, sy, a.x, a.y);
  }

  // 画面座標（CSS px）→ 床のマス。盤外なら null。
  // die を渡すと、先にサイコロ本体の当たりを取り、サイコロに当たったら null（奥のマスへ転がさない）
  function screenToCell(sx, sy, die) {
    if (die && hitsDie(sx, sy, die)) return null;
    var X = (sx - layout.ox) / layout.T;
    var Z = (sy - layout.oy) / (layout.T * SIN_P);
    var x = Math.floor(X), y = Math.floor(Z);
    if (x < 0 || y < 0 || x >= layout.W || y >= layout.H) return null;
    return { x: x, y: y };
  }

  // ---- サイコロの見た目の状態 ----
  /*
   * die = { x, y, o, anim, landAt, breathe }
   * anim = { kind:'roll'|'bump'|'fall'|'hop', dir, start, dur, x, y, o }（x,y,o は動き始めの状態）
   * opts = { introDieStart, hopSpin }（上から置かれる演出の開始時刻・S のクリアで空中1回転するか）
   * 戻り値: 描画用の { cx, cz, lift, R, axis, angle, pivot, scale, squash(負なら縦に伸びる), yaw, alpha, row }
   */
  // row / col は「どのマスの順番で描くか」（奥の行から、同じ行は西から。転がり中は行き先側）
  var dieView = { cx: 0, cz: 0, lift: 0, R: null, axis: [1, 0, 0], angle: 0, pivot: [0, 0, 0], scale: 1, squash: 0, row: 0, col: 0, alpha: 1, yaw: 0 };
  var Y_AXIS = [0, 1, 0], ZERO3 = [0, 0, 0], NO_OPTS = {};

  function setPivot(dir) {
    var d = Dice.DIR_VEC[dir];
    dieView.pivot[0] = d[0] * 0.5; dieView.pivot[1] = -0.5; dieView.pivot[2] = d[2] * 0.5;
    var k = Dice.rollAxis(dir);
    dieView.axis[0] = k[0]; dieView.axis[1] = k[1]; dieView.axis[2] = k[2];
  }

  // 倒れ込みは加速しながら（easeInQuad 気味）、最後にストンと着地する
  function rollEase(t) { return 0.35 * t + 0.65 * t * t; }

  function computeDieView(die, now, opts) {
    var v = dieView;
    opts = opts || NO_OPTS;
    v.lift = 0; v.angle = 0; v.scale = 1; v.squash = 0; v.alpha = 1; v.yaw = 0;
    var a = die.anim;
    var bx = die.x, by = die.y, bo = die.o, offX = 0, offZ = 0;
    if (a) {
      var t = clamp01((now - a.start) / a.dur);
      bx = a.x; by = a.y; bo = a.o;
      if (a.kind === 'roll') {
        setPivot(a.dir);
        var e = rollEase(t);
        v.angle = e * Math.PI / 2;
        // サイコロはマスより小さい（DIE_SIZE）ので、角を軸に倒れるだけでは1マス進みきらない。足りない分を平行に足す
        offX = C.DX[a.dir] * (1 - FX.DIE_SIZE) * e; offZ = C.DY[a.dir] * (1 - FX.DIE_SIZE) * e;
        v.row = Math.max(a.y, a.y + C.DY[a.dir]);
        v.col = Math.max(a.x, a.x + C.DX[a.dir]);
      } else if (a.kind === 'bump') {
        // 素早く傾いて壁側へ寄り、ゆっくり戻る
        var k = t < 0.3 ? Math.sin(t / 0.3 * Math.PI / 2) : Math.cos((t - 0.3) / 0.7 * Math.PI / 2);
        setPivot(a.dir);
        v.angle = k * C.BUMP_ANGLE_DEG * Math.PI / 180;
        offX = C.DX[a.dir] * FX.BUMP_SLIDE * k; offZ = C.DY[a.dir] * FX.BUMP_SLIDE * k;
        v.row = a.y; v.col = a.x;
      } else if (a.kind === 'fall') {
        computeFall(a, t);
        return v;
      } else if (a.kind === 'hop') {
        computeHop(t, !!opts.hopSpin);
        v.row = a.y; v.col = a.x;
      }
    } else {
      v.row = by; v.col = bx;
      if (!computeIntroDrop(now, opts.introDieStart)) computeRest(die, now, opts.introDieStart);
    }
    v.cx = bx + 0.5 + offX; v.cz = by + 0.5 + offZ; v.R = Dice.matrices[bo];
    return v;
  }

  // 盤面の登場・やり直しで、サイコロが上から「ぽすっ」と置かれる。落下中なら true
  function computeIntroDrop(now, start) {
    if (!start) return false;
    var t = (now - start) / FX.INTRO_DIE_MS;
    if (t >= 1) return false;
    var v = dieView;
    if (t < 0) { v.alpha = 0; v.lift = FX.INTRO_DIE_HEIGHT; return true; }
    v.lift = FX.INTRO_DIE_HEIGHT * (1 - t * t);
    v.alpha = Math.min(1, t * 4);
    v.squash = -FX.INTRO_DIE_STRETCH * t; // 落ちながら少し縦に伸びる
    return true;
  }

  // 止まっているとき: 着地のつぶれ → 少し伸びて戻る → 待機の呼吸
  function computeRest(die, now, introStart) {
    var v = dieView;
    var landAt = die.landAt || -1e9;
    if (extraLandAt <= now && extraLandAt > landAt) landAt = extraLandAt;
    if (introStart) {
      var introLand = introStart + FX.INTRO_DIE_MS;
      if (introLand <= now && introLand > landAt) landAt = introLand;
    }
    var since = now - landAt;
    if (since >= 0 && since < C.LAND_SQUASH_MS) {
      v.squash = Math.sin(Math.PI * since / C.LAND_SQUASH_MS) * C.LAND_SQUASH_RATIO;
    } else if (since >= C.LAND_SQUASH_MS && since < C.LAND_SQUASH_MS + FX.LAND_REBOUND_MS) {
      v.squash = -Math.sin(Math.PI * (since - C.LAND_SQUASH_MS) / FX.LAND_REBOUND_MS) * FX.LAND_REBOUND_RATIO;
    } else if (die.breathe && !reducedMotion) {
      v.squash = (Math.sin(now / C.IDLE_BREATH_PERIOD_MS * Math.PI * 2) * 0.5 + 0.5) * C.IDLE_BREATH_RATIO;
    }
    var nt = (now - nopeAt) / FX.DIE_NOPE_MS;
    if (nt >= 0 && nt < 1) {
      // 動きを減らす設定では振れ幅を小さく（音で伝わるので消しはしない）
      var amp = FX.DIE_NOPE_YAW * (reducedMotion ? 0.3 : 1) * (1 - nt);
      v.yaw = Math.sin(nt * Math.PI * 2 * FX.DIE_NOPE_SWINGS) * amp;
    }
  }

  // クリアのジャンプ: しゃがむ → 伸びて跳ぶ（S は空中で1回転）→ 着地でつぶれる
  function computeHop(t, spin) {
    var v = dieView, CROUCH = 0.15, AIR_END = 0.72;
    if (t < CROUCH) {
      v.squash = Math.sin(t / CROUCH * Math.PI / 2) * 0.1;
    } else if (t < AIR_END) {
      var s = (t - CROUCH) / (AIR_END - CROUCH);
      v.lift = Math.sin(Math.PI * s) * FX.CLEAR_HOP_HEIGHT;
      v.squash = -0.08 * (1 - s);
      if (spin && !reducedMotion) v.yaw = easeInOutCubic(s) * Math.PI * 2;
    } else {
      var u = (t - AIR_END) / (1 - AIR_END);
      v.squash = Math.sin(Math.PI * u) * 0.1 * (1 - 0.5 * u);
    }
  }

  // 落下: 池へ転がる → ゆらゆら沈みながら消える → 元のマスに上から「ポン」と戻る
  function computeFall(a, t) {
    var v = dieView;
    var ROLL_PART = 0.3, SINK_END = 0.72;
    if (t < ROLL_PART) {
      setPivot(a.dir);
      var re = rollEase(t / ROLL_PART);
      v.angle = re * Math.PI / 2;
      v.cx = a.x + 0.5 + C.DX[a.dir] * (1 - FX.DIE_SIZE) * re; v.cz = a.y + 0.5 + C.DY[a.dir] * (1 - FX.DIE_SIZE) * re;
      v.R = Dice.matrices[a.o];
      v.row = Math.max(a.y, a.y + C.DY[a.dir]);
      v.col = Math.max(a.x, a.x + C.DX[a.dir]);
    } else if (t < SINK_END) {
      var s = (t - ROLL_PART) / (SINK_END - ROLL_PART), e = s * s;
      v.cx = a.x + C.DX[a.dir] + 0.5; v.cz = a.y + C.DY[a.dir] + 0.5;
      v.R = Dice.matrices[Dice.rollTable[a.o][a.dir]];
      v.lift = -e * 0.95; v.scale = 1 - e * 0.4; v.alpha = 1 - e;
      v.yaw = reducedMotion ? 0 : Math.sin(s * Math.PI * 2) * 0.15;
      v.row = a.y + C.DY[a.dir]; v.col = a.x + C.DX[a.dir];
    } else {
      var p = (t - SINK_END) / (1 - SINK_END);
      v.cx = a.x + 0.5; v.cz = a.y + 0.5; v.R = Dice.matrices[a.o];
      v.lift = (1 - p * p) * FX.RESPAWN_HEIGHT;
      v.alpha = Math.min(1, p * 3);
      v.squash = -0.05 * (1 - p);
      v.row = a.y; v.col = a.x;
    }
  }

  // ---- サイコロの描画 ----
  var tmpA = [0, 0, 0], tmpB = [0, 0, 0], tmpS = [0, 0], tmpS2 = [0, 0], tmpS3 = [0, 0];

  // ローカル座標の点 → world（つぶれ・空中の回転・転がりの回転・縮みを反映）
  function dieLocalToWorld(v, local, out, isDir) {
    matVec(v.R, local, out);
    var sq = v.squash;
    if (sq) {
      out[0] *= 1 + sq * 0.5; out[2] *= 1 + sq * 0.5;
      out[1] = isDir ? out[1] * (1 - sq) : (out[1] + 0.5) * (1 - sq) - 0.5;
    }
    if (v.yaw) rotateAxis(out, Y_AXIS, v.yaw, out);
    if (v.angle) {
      if (isDir) {
        rotateAxis(out, v.axis, v.angle, out);
      } else {
        out[0] -= v.pivot[0]; out[1] -= v.pivot[1]; out[2] -= v.pivot[2];
        rotateAxis(out, v.axis, v.angle, out);
        out[0] += v.pivot[0]; out[1] += v.pivot[1]; out[2] += v.pivot[2];
      }
    }
    if (!isDir) {
      var sc = v.scale * FX.DIE_SIZE;
      out[0] = v.cx + out[0] * sc;
      out[1] = 0.5 * sc + v.lift + out[1] * sc;
      out[2] = v.cz + out[2] * sc;
    }
    return out;
  }

  // 影は「サイコロの中心の真下」に落とす。高く上がるほど小さく薄く、着地でつぶれると広がる。
  // 薄く広い影の上に、接地しているときだけ濃い影を重ねる（床にしっかり乗って見えるように）
  function drawDieShadow(v) {
    if (v.lift < -0.05) return; // 水に沈んでいる間は影なし
    var c = dieLocalToWorld(v, ZERO3, tmpA, false);
    var sc = v.scale * FX.DIE_SIZE;
    var h = Math.max(0, c[1] - 0.5 * sc);
    var k = 1 / (1 + h * 0.9);
    var s = sc * k * (1 + Math.max(0, v.squash) * 1.5);
    project(c[0], 0, c[2], tmpS);
    var T = layout.T, a = k * Math.min(1, 0.3 + v.alpha);
    // 光は左上奥から来るので、影は少し右（東）へずらす
    var sx = tmpS[0] + T * 0.05 * s, sy = tmpS[1] + T * 0.03 * s;
    ctx.globalAlpha = a;
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(sx, sy, T * 0.62 * s, T * 0.6 * SIN_P * s, 0, 0, Math.PI * 2);
    ctx.fill();
    var contact = a * clamp01(1 - h * 3); // 高く上がると消える
    if (contact > 0.02) {
      ctx.globalAlpha = contact;
      ctx.fillStyle = PALETTE.contactShadow;
      ctx.beginPath();
      ctx.ellipse(sx, sy, T * 0.5 * s, T * 0.5 * SIN_P * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 見えている面（平行投影の立方体では最大3面）を集めてから、輪郭 → 面 → 稜線 の順に描く
  var faceBuf = [];
  for (var fbI = 0; fbI < 3; fbI++) faceBuf.push({ face: 1, light: 1, sx: 0, sy: 0, ux: 0, uy: 0, vx: 0, vy: 0 });
  function faceQuadPath(fb) {
    ctx.moveTo(fb.sx - fb.ux - fb.vx, fb.sy - fb.uy - fb.vy);
    ctx.lineTo(fb.sx + fb.ux - fb.vx, fb.sy + fb.uy - fb.vy);
    ctx.lineTo(fb.sx + fb.ux + fb.vx, fb.sy + fb.uy + fb.vy);
    ctx.lineTo(fb.sx - fb.ux + fb.vx, fb.sy - fb.uy + fb.vy);
    ctx.closePath();
  }

  // 沈むサイコロの「水面より上」の外形（上面・手前・右の面の六角形）で切り抜く。全部沈んでいたら false。
  // 水面の線になる手前・右の辺はゆらゆら回る分（yaw）だけ少し広げ、上と左奥は輪郭の線が切れないよう大きく広げる
  var waterHex = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
  var SINK_CLIP_SPREAD = 1.08, SINK_CLIP_PAD = 0.3;
  function clipAboveWater(v) {
    var sc = v.scale * FX.DIE_SIZE, top = v.lift + sc;
    if (top <= 0) return false;
    var hw = sc / 2 * SINK_CLIP_SPREAD;
    var X0 = v.cx - hw - SINK_CLIP_PAD, X1 = v.cx + hw, Z0 = v.cz - hw - SINK_CLIP_PAD, Z1 = v.cz + hw;
    var Yt = top + SINK_CLIP_PAD;
    project(X0, Yt, Z0, waterHex[0]); project(X1, Yt, Z0, waterHex[1]); project(X1, 0, Z0, waterHex[2]);
    project(X1, 0, Z1, waterHex[3]); project(X0, 0, Z1, waterHex[4]); project(X0, Yt, Z1, waterHex[5]);
    ctx.beginPath();
    ctx.moveTo(waterHex[0][0], waterHex[0][1]);
    for (var i = 1; i < 6; i++) ctx.lineTo(waterHex[i][0], waterHex[i][1]);
    ctx.closePath();
    ctx.clip();
    return true;
  }

  function drawDie(v) {
    if (v.alpha <= 0.01) return;
    var dpr = screen.dpr, n = 0, i;
    for (var f = 0; f < FACES.length && n < 3; f++) {
      var F = FACES[f];
      var nw = dieLocalToWorld(v, F.n, tmpA, true);
      var facing = dot(nw, CAM);
      if (facing <= 1e-4) continue;
      var nlen = Math.hypot(nw[0], nw[1], nw[2]) || 1;
      var fb = faceBuf[n++];
      fb.face = F.face;
      fb.light = FX.DIE_AMBIENT + FX.DIE_DIFFUSE * Math.max(0, dot(nw, LIGHT) / nlen);
      // 面の中心と、u・v 方向の半辺ベクトルを画面へ
      var c = dieLocalToWorld(v, F.c, tmpB, false);
      project(c[0], c[1], c[2], tmpS);
      var pu = dieLocalToWorld(v, F.pu, tmpB, false);
      project(pu[0], pu[1], pu[2], tmpS2);
      var pv = dieLocalToWorld(v, F.pv, tmpB, false);
      project(pv[0], pv[1], pv[2], tmpS3);
      fb.sx = tmpS[0]; fb.sy = tmpS[1];
      fb.ux = tmpS2[0] - tmpS[0]; fb.uy = tmpS2[1] - tmpS[1];
      fb.vx = tmpS3[0] - tmpS[0]; fb.vy = tmpS3[1] - tmpS[1];
    }
    if (!n) return;
    var ow = Math.max(1.2, layout.T * FX.DIE_OUTLINE_RATIO * v.scale);
    ctx.save();
    // 池に沈んでいる間は、水面（高さ0）より上の部分だけを見せる
    if (v.lift < 0 && !clipAboveWater(v)) { ctx.restore(); return; }
    ctx.globalAlpha *= v.alpha;
    // 1. 輪郭: 見えている面を全部まとめて太くなぞる（面を描くと内側の半分が隠れ、外側だけが残る。角は丸くなる）
    ctx.beginPath();
    for (i = 0; i < n; i++) faceQuadPath(faceBuf[i]);
    ctx.lineJoin = 'round';
    ctx.lineWidth = ow * 2;
    ctx.strokeStyle = PALETTE.dieOutline;
    ctx.fillStyle = PALETTE.dieOutline;
    ctx.stroke();
    ctx.fill();
    // 2. 面と目（面ごとの座標系に切り替えて描く）。
    // 画面上で細く見える面（右の面など）は、目が線のようにつぶれて読めないので目を描かず陰影だけにする。
    // 転がって面が開いていくと、目がだんだん現れる
    var half = layout.T * FX.DIE_SIZE * v.scale * 0.5, faceRef = half * half;
    for (i = 0; i < n; i++) {
      var q = faceBuf[i];
      var open = Math.abs(q.ux * q.vy - q.uy * q.vx) / faceRef; // 正面から見た面を 1 とした、見かけの面積
      var pipAlpha = clamp01((open - FX.PIP_HIDE_OPEN) / (FX.PIP_SHOW_OPEN - FX.PIP_HIDE_OPEN));
      ctx.setTransform(q.ux * dpr, q.uy * dpr, q.vx * dpr, q.vy * dpr, (q.sx + shakeX) * dpr, (q.sy + shakeY) * dpr);
      drawFaceContent(q.face, q.light, false, pipAlpha);
    }
    // 3. 面と面の境目（稜線）を細く入れて、角がどこかをはっきりさせる
    ctx.setTransform(dpr, 0, 0, dpr, shakeX * dpr, shakeY * dpr);
    ctx.globalAlpha *= 0.55;
    ctx.lineWidth = Math.max(1, ow * 0.6);
    ctx.beginPath();
    for (i = 0; i < n; i++) faceQuadPath(faceBuf[i]);
    ctx.stroke();
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, shakeX * dpr, shakeY * dpr);
  }

  // 面ローカル座標 [-1,1] の正方形に、面と目を描く（サイコロ・お届け目の絵などで共通）。
  // rounded=true は平らな札（お届け目など）用で、外側の角も丸める
  // pipAlpha: 目の濃さ（省略時 1。0 なら目を描かない）
  function drawFaceContent(face, light, rounded, pipAlpha) {
    ctx.fillStyle = shadeColor(PALETTE.dieEdge, light);
    if (rounded) { roundRectPath(-1, -1, 2, 2, 0.42); ctx.fill(); }
    else ctx.fillRect(-1, -1, 2, 2);
    ctx.fillStyle = shadeColor(PALETTE.dieFace, light);
    roundRectPath(-0.88, -0.88, 1.76, 1.76, 0.34);
    ctx.fill();
    if (pipAlpha === undefined) pipAlpha = 1;
    if (pipAlpha <= 0) return;
    var keepA = ctx.globalAlpha;
    ctx.globalAlpha = keepA * pipAlpha;
    drawFacePips(face, light);
    ctx.globalAlpha = keepA;
  }
  function drawFacePips(face, light) {
    // 目は暗い面（右の面）でも濃いままにして、面とのコントラストを保つ
    var pipLight = Math.max(light, FX.PIP_MIN_LIGHT);
    if (face === 1) {
      // 1の目は朱色の「配達印」: 赤い丸の内側に細い輪
      ctx.fillStyle = shadeColor(PALETTE.pipOne, pipLight);
      ctx.beginPath(); ctx.arc(0, 0, 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = shadeColor(PALETTE.dieFace, light);
      ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(0, 0, 0.21, 0, Math.PI * 2); ctx.stroke();
      return;
    }
    var pips = PIPS[face];
    ctx.fillStyle = shadeColor(PALETTE.pip, pipLight);
    ctx.beginPath();
    for (var i = 0; i < pips.length; i++) {
      ctx.moveTo(pips[i][0] + 0.17, pips[i][1]);
      ctx.arc(pips[i][0], pips[i][1], 0.17, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // 面の明るさ k（1 = そのままの色）に応じて、色を PALETTE.shadeTint（あたたかい茶色）へ寄せる。
  // 黒へ暗くするより、クリーム色の面が濁らず「陰」に見える。結果は 20 段階でキャッシュする
  var shadeCache = {};
  var tintRGB = null;
  function shadeColor(hex, k) {
    var q = Math.max(0, Math.min(20, Math.round(k * 20)));
    var key = hex + q;
    if (shadeCache[key]) return shadeCache[key];
    if (!tintRGB) { var tn = parseInt(PALETTE.shadeTint.slice(1), 16); tintRGB = [(tn >> 16) & 255, (tn >> 8) & 255, tn & 255]; }
    var n = parseInt(hex.slice(1), 16);
    var t = clamp01((1 - q / 20) * FX.SHADE_TINT_STRENGTH);
    var r = Math.round(((n >> 16) & 255) * (1 - t) + tintRGB[0] * t);
    var g = Math.round(((n >> 8) & 255) * (1 - t) + tintRGB[1] * t);
    var b = Math.round((n & 255) * (1 - t) + tintRGB[2] * t);
    shadeCache[key] = 'rgb(' + r + ',' + g + ',' + b + ')';
    return shadeCache[key];
  }

  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ================================================================
  // 盤面の登場: 奥の左上から手前の右下へ、斜めの波でタイルがポンと出て、
  // 少し遅れて壁・門・お届け目が上から降り、最後にサイコロが置かれる
  // ================================================================
  function introT(view, x, y, extraMs, durMs) {
    if (view.introStart === undefined || view.introStart === null) return 1;
    var t = (view.now - view.introStart - (x + y) * C.BOARD_INTRO_ROW_DELAY_MS - extraMs) / durMs;
    return clamp01(t);
  }
  function introScale(t) {
    if (t >= 1 || reducedMotion) return 1;
    return FX.INTRO_TILE_SCALE0 + (1 - FX.INTRO_TILE_SCALE0) * easeOutBack(t);
  }
  function introDrop(t) {
    if (t >= 1 || reducedMotion) return 0;
    return (1 - easeOutBounce(t)) * FX.INTRO_OBJ_DROP;
  }

  // ================================================================
  // 背景（空・雲・丘・コロコロ町）
  // 動かない部分は画面サイズが変わったときだけ裏のキャンバスに描く
  // ================================================================
  var bgCanvas = null, vignetteCanvas = null;

  function buildBackground() {
    if (!root.document) return;
    if (!bgCanvas) bgCanvas = root.document.createElement('canvas');
    bgCanvas.width = canvas.width; bgCanvas.height = canvas.height;
    var b = bgCanvas.getContext('2d');
    var W = screen.cssW, H = screen.cssH;
    b.setTransform(screen.dpr, 0, 0, screen.dpr, 0, 0);
    var g = b.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.skyTop); g.addColorStop(0.55, PALETTE.skyMid); g.addColorStop(1, PALETTE.skyBottom);
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    // やわらかい日だまり
    var sr = Math.max(W, H) * 0.45;
    var sg = b.createRadialGradient(W * 0.15, H * 0.08, 0, W * 0.15, H * 0.08, sr);
    sg.addColorStop(0, 'rgba(' + PALETTE.sun + ',0.8)'); sg.addColorStop(1, 'rgba(' + PALETTE.sun + ',0)');
    b.fillStyle = sg; b.fillRect(0, 0, W, H);
    // 遠くの丘 → 町並み → 手前の丘
    var unit = Math.max(8, Math.min(W, H) * 0.03);
    var farBase = H * 0.74, nearBase = H * 0.85;
    hillPath(b, W, H, farBase, unit * 1.6, 1.3, 0.7);
    b.fillStyle = PALETTE.hillFar; b.fill();
    drawTown(b, W, farBase, unit * 1.6, unit);
    hillPath(b, W, H, nearBase, unit * 1.2, 0.8, 2.1);
    b.fillStyle = PALETTE.hillNear; b.fill();
  }
  function hillY(x, W, base, amp, freq, phase) {
    var u = x / W * Math.PI * 2 * freq + phase;
    return base - (Math.sin(u) * 0.6 + Math.sin(u * 2.3 + phase) * 0.4) * amp;
  }
  function hillPath(b, W, H, base, amp, freq, phase) {
    var N = 32;
    b.beginPath(); b.moveTo(0, H);
    for (var i = 0; i <= N; i++) { var x = W * i / N; b.lineTo(x, hillY(x, W, base, amp, freq, phase)); }
    b.lineTo(W, H); b.closePath();
  }
  // 遠くの「コロコロ町」: 小さな家と丸い木を丘の上に並べる（固定の乱数なので毎回同じ並び）
  function drawTown(b, W, base, amp, unit) {
    var seed = 20261215;
    var rnd = function () { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
    var roofs = [PALETTE.townRoofA, PALETTE.townRoofB, PALETTE.townRoofC];
    var x = rnd() * unit * 2;
    while (x < W + unit) {
      var r = rnd();
      var gy = hillY(x, W, base, amp, 1.3, 0.7) + unit * 0.35;
      if (r < 0.45) {
        var w = unit * (1.1 + rnd() * 0.7), h = unit * (0.8 + rnd() * 0.6);
        b.fillStyle = PALETTE.townWall; b.fillRect(x - w / 2, gy - h, w, h);
        b.fillStyle = roofs[Math.floor(rnd() * roofs.length)];
        b.beginPath(); b.moveTo(x - w / 2 - unit * 0.15, gy - h); b.lineTo(x, gy - h - unit * 0.7); b.lineTo(x + w / 2 + unit * 0.15, gy - h);
        b.closePath(); b.fill();
        b.fillStyle = PALETTE.townWindow; b.fillRect(x - unit * 0.15, gy - h * 0.62, unit * 0.3, unit * 0.3);
        x += w + unit * (0.3 + rnd() * 0.8);
      } else if (r < 0.75) {
        b.fillStyle = PALETTE.tree;
        b.beginPath(); b.arc(x, gy - unit * 0.7, unit * 0.5, 0, Math.PI * 2); b.fill();
        x += unit * (1.0 + rnd());
      } else {
        x += unit * (1.5 + rnd() * 2);
      }
    }
  }

  // タイムアタックの残りわずかで重ねる、ふちの赤み（低解像度で作って拡大して描く）
  function buildVignette() {
    if (!root.document) return;
    if (!vignetteCanvas) vignetteCanvas = root.document.createElement('canvas');
    var w = 256, h = Math.max(64, Math.round(256 * screen.cssH / screen.cssW));
    vignetteCanvas.width = w; vignetteCanvas.height = h;
    var v = vignetteCanvas.getContext('2d');
    var r = Math.hypot(w, h) / 2;
    var g = v.createRadialGradient(w / 2, h / 2, r * 0.5, w / 2, h / 2, r);
    g.addColorStop(0, 'rgba(' + PALETTE.tension + ',0)');
    g.addColorStop(1, 'rgba(' + PALETTE.tension + ',0.6)');
    v.fillStyle = g; v.fillRect(0, 0, w, h);
  }

  var CLOUDS = [
    { x: 0.08, y: 0.10, s: 1.0, v: 1.0 }, { x: 0.52, y: 0.06, s: 0.7, v: 0.6 },
    { x: 0.78, y: 0.20, s: 0.85, v: 0.8 }, { x: 0.30, y: 0.28, s: 0.55, v: 0.45 }
  ];

  function drawBackground(now) {
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, screen.cssW, screen.cssH);
    else { ctx.fillStyle = PALETTE.skyMid; ctx.fillRect(0, 0, screen.cssW, screen.cssH); }
    drawClouds(now);
  }

  function blob(x, y, rx, ry) { ctx.moveTo(x + rx, y); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }

  function drawClouds(now) {
    var W = screen.cssW, H = screen.cssH, unit = Math.min(W, H) * 0.09;
    var drift = reducedMotion ? 0 : now * FX.CLOUD_SPEED;
    ctx.fillStyle = PALETTE.cloud;
    ctx.beginPath();
    for (var i = 0; i < CLOUDS.length; i++) {
      var c = CLOUDS[i], s = unit * c.s, span = W + s * 5;
      var x = ((c.x * span + drift * c.v) % span) - s * 2.5, y = c.y * H;
      blob(x, y, s * 1.1, s * 0.42);
      blob(x - s * 0.65, y + s * 0.08, s * 0.6, s * 0.34);
      blob(x + s * 0.6, y + s * 0.04, s * 0.68, s * 0.36);
      blob(x + s * 0.05, y - s * 0.24, s * 0.55, s * 0.42);
    }
    ctx.fill();
  }

  // 残り時間わずか: 画面のふちがゆっくり赤く脈打つ（点滅はしない）
  function drawOverlay(view) {
    var k = view.tension || 0;
    if (k <= 0 || !vignetteCanvas) return;
    var pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(view.now / FX.TENSION_PULSE_MS * Math.PI * 2);
    ctx.setTransform(screen.dpr, 0, 0, screen.dpr, 0, 0);
    ctx.globalAlpha = Math.min(1, k * (0.55 + 0.45 * pulse));
    ctx.drawImage(vignetteCanvas, 0, 0, screen.cssW, screen.cssH);
    ctx.globalAlpha = 1;
  }

  // メニュー・対戦画面の背景: 小包（サイコロ）がふわふわと空へのぼっていく
  var PARCELS = [
    { x: 0.10, s: 0.9, sp: 1.0, ph: 0.05, face: 3 }, { x: 0.86, s: 0.7, sp: 0.8, ph: 0.35, face: 5 },
    { x: 0.25, s: 0.6, sp: 0.7, ph: 0.62, face: 1 }, { x: 0.70, s: 1.0, sp: 1.1, ph: 0.82, face: 6 },
    { x: 0.48, s: 0.55, sp: 0.6, ph: 0.20, face: 2 }, { x: 0.94, s: 0.5, sp: 0.9, ph: 0.55, face: 4 }
  ];
  function drawMenuDecor(now) {
    var W = screen.cssW, H = screen.cssH, unit = Math.max(18, Math.min(W, H) * 0.07);
    var tm = reducedMotion ? 0 : now;
    for (var i = 0; i < PARCELS.length; i++) {
      var q = PARCELS[i], size = unit * q.s, span = H + size * 3;
      var y = H + size * 1.5 - ((tm * FX.PARCEL_SPEED * q.sp + q.ph * span) % span);
      var x = q.x * W + Math.sin(tm / 1900 + q.ph * 6) * unit * 0.4;
      drawFlatFace(x, y, size, q.face, 0.38, Math.sin(tm / 2300 + q.ph * 5) * 0.35);
    }
  }

  function tileRect(x, y, out) {
    project(x, 0, y, tmpS);
    out.x = tmpS[0]; out.y = tmpS[1]; out.w = layout.T; out.h = layout.T * SIN_P;
    return out;
  }
  var rect = { x: 0, y: 0, w: 0, h: 0 };
  function scaleRect(r, s) {
    if (s === 1) return r;
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    r.w *= s; r.h *= s; r.x = cx - r.w / 2; r.y = cy - r.h / 2;
    return r;
  }
  function ellipseFill(x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
  function circleSub(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }

  // 壁の見た目（生け垣か木箱か）。位置から決まるので毎回同じ
  function wallStyleAt(x, y) { return cellHash(x, y) % 3 === 0 ? 'crate' : 'hedge'; }

  // 盤面の土台: 草のふち＋手前の厚み（草の層と土の断面）＋下に落ちる影
  function drawBoardBase(p, alpha) {
    if (alpha <= 0) return;
    var T = layout.T, rim = T * VIEW.BOARD_RIM, rimL = T * VIEW.EXTRA_LEFT;
    project(0, 0, 0, tmpS);
    var x0 = tmpS[0] - rimL, y0 = tmpS[1] - rim * SIN_P, w = p.W * T + rimL + rim;
    var floorH = (p.H * T + rim * 2) * SIN_P;
    var th = C.BOARD_THICKNESS * T * COS_P, fy = y0 + floorH;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.boardShadow;
    ctx.fillRect(x0 + T * 0.12, fy + th * 0.4, w, th + T * 0.08);
    ctx.fillStyle = PALETTE.boardRim;
    ctx.fillRect(x0, y0, w, floorH);
    ctx.fillStyle = PALETTE.boardGrass;
    ctx.fillRect(x0, fy, w, th * 0.38);
    ctx.fillStyle = PALETTE.boardSoil;
    ctx.fillRect(x0, fy + th * 0.38, w, th * 0.62);
    // 土の中の小石
    ctx.fillStyle = PALETTE.boardSoilDark;
    var n = p.W * 2;
    for (var i = 0; i < n; i++) {
      var h = cellHash(i, 99);
      ctx.fillRect(x0 + (i + 0.2 + (h % 60) / 100) * (w / n), fy + th * (0.55 + ((h >>> 8) % 25) / 100),
        Math.max(1.5, T * 0.05), Math.max(1, T * 0.03));
    }
    ctx.globalAlpha = 1;
  }

  function drawFloorTile(p, x, y, now, s) {
    var ch = Board.cellAt(p, x, y);
    var r = scaleRect(tileRect(x, y, rect), s);
    ctx.fillStyle = (x + y) % 2 ? PALETTE.floorB : PALETTE.floorA;
    ctx.fillRect(r.x, r.y, r.w + 0.5, r.h + 0.5);
    ctx.fillStyle = PALETTE.floorShade; // 手前のふちを少し濃く（マス目が読みやすくなる）
    ctx.fillRect(r.x, r.y + r.h * 0.9, r.w + 0.5, r.h * 0.1 + 0.5);
    var isGoal = p.goal.x === x && p.goal.y === y, isStart = p.start.x === x && p.start.y === y;
    var gateNum = Board.gateNumber(ch);
    if (ch === Board.CELL.HOLE) drawHole(r, now);
    else if (gateNum) drawGateFloor(r, gateNum, now, x, y);
    else if (Board.isOneway(ch)) drawOneway(r, Board.ONEWAY_DIR[ch], now, x, y);
    else if (ch === Board.CELL.FLOOR && !isGoal && !isStart) drawFloorDecor(r, x, y);
    if (isGoal) drawGoalMat(r);
    if (isStart) drawStartMark(r);
  }

  // 床の小さな飾り（草むら・小さな花）。目立たない程度に
  function drawFloorDecor(r, x, y) {
    var h = cellHash(x, y), kind = h & 7;
    if (kind > 2) return;
    var px = r.x + r.w * (0.22 + ((h >>> 3) & 15) / 30), py = r.y + r.h * (0.3 + ((h >>> 7) & 15) / 32);
    var u = r.w * 0.07;
    if (kind < 2) {
      ctx.strokeStyle = PALETTE.tuft;
      ctx.lineWidth = Math.max(1, r.w * 0.025);
      ctx.beginPath();
      ctx.moveTo(px - u, py); ctx.lineTo(px - u * 1.4, py - u * 1.2);
      ctx.moveTo(px, py); ctx.lineTo(px, py - u * 1.6);
      ctx.moveTo(px + u, py); ctx.lineTo(px + u * 1.4, py - u * 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.flower;
      ctx.beginPath(); circleSub(px, py, u * 0.6); circleSub(px + u * 1.6, py + u * 0.5, u * 0.5); ctx.fill();
      ctx.fillStyle = PALETTE.flowerCenter;
      ctx.beginPath(); circleSub(px, py, u * 0.22); circleSub(px + u * 1.6, py + u * 0.5, u * 0.18); ctx.fill();
    }
  }

  // スタート地点: 四隅のかぎ括弧（集荷場所の印）
  function drawStartMark(r) {
    var m = r.w * 0.16, L = r.w * 0.18, Ly = L * SIN_P;
    var x0 = r.x + m, x1 = r.x + r.w - m, y0 = r.y + m * SIN_P, y1 = r.y + r.h - m * SIN_P;
    ctx.strokeStyle = PALETTE.startMark;
    ctx.lineWidth = Math.max(2, r.w * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0 + Ly); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0);
    ctx.moveTo(x1 - L, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + Ly);
    ctx.moveTo(x1, y1 - Ly); ctx.lineTo(x1, y1); ctx.lineTo(x1 - L, y1);
    ctx.moveTo(x0 + L, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - Ly);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // 池: 石のふち → 深い水 → 水面 → 光 → ゆっくり揺れる波線
  function drawHole(r, now) {
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.fillStyle = PALETTE.pondRimDark;
    ellipseFill(cx, cy + r.h * 0.03, r.w * 0.47, r.h * 0.46);
    ctx.fillStyle = PALETTE.pondRim;
    ellipseFill(cx, cy, r.w * 0.47, r.h * 0.44);
    ctx.fillStyle = PALETTE.holeDeep;
    ellipseFill(cx, cy, r.w * 0.40, r.h * 0.37);
    ctx.fillStyle = PALETTE.hole;
    ellipseFill(cx, cy + r.h * 0.05, r.w * 0.38, r.h * 0.30);
    ctx.fillStyle = PALETTE.holeShine;
    ellipseFill(cx - r.w * 0.14, cy - r.h * 0.02, r.w * 0.09, r.h * 0.035);
    ctx.strokeStyle = PALETTE.wave;
    ctx.lineWidth = Math.max(1, r.w * 0.025);
    var phase = reducedMotion ? 0 : now / 600;
    ctx.beginPath();
    for (var i = 0; i < 2; i++) {
      var yy = r.y + r.h * (0.45 + i * 0.18);
      for (var k = 0; k <= 6; k++) {
        var xx = r.x + r.w * (0.3 + k * 0.067 + i * 0.06);
        var dy = Math.sin(phase + k + i * 2) * r.h * 0.035;
        if (k === 0) ctx.moveTo(xx, yy + dy); else ctx.lineTo(xx, yy + dy);
      }
    }
    ctx.stroke();
  }

  // 一方通行の印: 山形を2つ重ねた「進め」の矢印（上向きで作り、向きは回転で変える）。
  // 塗りの矢印は上向きのとき家の形に見えたので、太い線の山形にした
  var CHEVRON_HALF_W = 0.66, CHEVRON_RISE = 0.56, CHEVRON_GAP = 0.62, CHEVRON_LINE = 0.34;
  function arrowPath(s) {
    ctx.beginPath();
    for (var i = 0; i < 2; i++) {
      var tipY = (-0.66 + i * CHEVRON_GAP) * s;
      ctx.moveTo(-CHEVRON_HALF_W * s, tipY + CHEVRON_RISE * s);
      ctx.lineTo(0, tipY);
      ctx.lineTo(CHEVRON_HALF_W * s, tipY + CHEVRON_RISE * s);
    }
  }

  // 一方通行: 石畳＋矢印。矢印の向きに光がゆっくり流れる。逆から入ろうとすると赤く首を振る
  function drawOneway(r, dir, now, x, y) {
    var deny = cellFxT('onewayDeny', x, y, now, FX.CELL_FX_MS);
    var pass = cellFxT('onewayPass', x, y, now, FX.GATE_POP_MS);
    ctx.fillStyle = PALETTE.oneway;
    ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    // 石畳の目地（ずらした継ぎ目。矢印の形とまぎれないよう薄く）
    ctx.strokeStyle = PALETTE.onewayJoint;
    ctx.lineWidth = 1;
    var keepA = ctx.globalAlpha;
    ctx.globalAlpha = keepA * 0.6;
    ctx.beginPath();
    ctx.moveTo(r.x + 1, r.y + r.h * 0.5); ctx.lineTo(r.x + r.w - 1, r.y + r.h * 0.5);
    ctx.moveTo(r.x + r.w * 0.3, r.y + 1); ctx.lineTo(r.x + r.w * 0.3, r.y + r.h * 0.5);
    ctx.moveTo(r.x + r.w * 0.7, r.y + r.h * 0.5); ctx.lineTo(r.x + r.w * 0.7, r.y + r.h - 1);
    ctx.stroke();
    ctx.globalAlpha = keepA;
    var wob = deny >= 0 ? Math.sin(deny * Math.PI * 6) * (1 - deny) * r.w * 0.05 : 0;
    var pop = pass >= 0 ? 1 + Math.sin(pass * Math.PI) * 0.18 : 1;
    var s = r.w * 0.32;
    ctx.save();
    ctx.translate(r.x + r.w / 2 + wob, r.y + r.h / 2);
    ctx.scale(pop, SIN_P * pop);
    ctx.rotate(dir * Math.PI / 2);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = s * CHEVRON_LINE;
    arrowPath(s);
    ctx.strokeStyle = PALETTE.arrow;
    ctx.stroke();
    if (deny >= 0) { ctx.strokeStyle = 'rgba(' + PALETTE.deny + ',' + (0.85 * (1 - deny)).toFixed(3) + ')'; ctx.stroke(); }
    if (pass >= 0) { ctx.strokeStyle = 'rgba(255,248,220,' + (0.7 * (1 - pass)).toFixed(3) + ')'; ctx.stroke(); }
    if (!reducedMotion) {
      // 進む向きへ流れる細い光（山形の上をなぞって奥へ抜ける）
      var ph = (now % 1500) / 1500, py = s * 0.7 - ph * s * 1.6;
      ctx.globalAlpha *= Math.sin(Math.PI * ph) * 0.8;
      ctx.strokeStyle = PALETTE.arrowFlow;
      ctx.lineWidth = s * 0.12;
      ctx.beginPath();
      ctx.moveTo(-CHEVRON_HALF_W * s * 0.8, py + CHEVRON_RISE * s * 0.8); ctx.lineTo(0, py); ctx.lineTo(CHEVRON_HALF_W * s * 0.8, py + CHEVRON_RISE * s * 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 玄関マット: ふさ付きのマットに2本の白い線
  function drawGoalMat(r) {
    var x = r.x + r.w * 0.11, y = r.y + r.h * 0.13, w = r.w * 0.78, h = r.h * 0.74;
    ctx.strokeStyle = PALETTE.goalFringe;
    ctx.lineWidth = Math.max(1, r.w * 0.02);
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var fy = y + h * (i + 0.5) / 5;
      ctx.moveTo(x - r.w * 0.06, fy); ctx.lineTo(x + 1, fy);
      ctx.moveTo(x + w - 1, fy); ctx.lineTo(x + w + r.w * 0.06, fy);
    }
    ctx.stroke();
    ctx.fillStyle = PALETTE.goalMatEdge;
    roundRectPath(x, y, w, h, Math.min(w, h) * 0.16); ctx.fill();
    ctx.fillStyle = PALETTE.goalMat;
    roundRectPath(x + w * 0.07, y + h * 0.1, w * 0.86, h * 0.8, Math.min(w, h) * 0.12); ctx.fill();
    ctx.fillStyle = PALETTE.goalStripe;
    ctx.fillRect(x + w * 0.12, y + h * 0.3, w * 0.76, h * 0.08);
    ctx.fillRect(x + w * 0.12, y + h * 0.62, w * 0.76, h * 0.08);
  }

  // 壁ごしのお届け先: 直前に描いた壁（boxPt に残っている形）の中だけに、マットを薄く重ねて描く。
  // 壁は不透明のまま（生け垣の重なりが汚く見えないように）、隠れたマットの位置だけが透けて見える
  function drawGoalThroughWall(p) {
    ctx.save();
    silhouettePath();
    ctx.clip();
    ctx.globalAlpha *= FX.GOAL_XRAY_ALPHA;
    drawGoalMat(tileRect(p.goal.x, p.goal.y, rect));
    ctx.restore();
  }

  // 平らな「目の面」（お届け目・背景の小包に使う）
  function drawFlatFace(cx, cy, size, face, alpha, rot) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.scale(size / 2, size / 2);
    drawFaceContent(face, 1, true);
    // 細い輪郭（1.2px 相当）。空や草の上でも札の形がはっきりする
    ctx.lineWidth = 2.4 / Math.max(1, size);
    ctx.strokeStyle = PALETTE.dieOutline;
    roundRectPath(-1, -1, 2, 2, 0.42); ctx.stroke();
    ctx.restore();
  }

  // ---- 箱（壁）の8つの角のうち、見える7つを画面へ ----
  // 0:上面の奥左 1:上面の奥右 2:上面の手前右 3:上面の手前左 4:手前の左下 5:手前の右下 6:右の面の奥下
  var boxPt = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
  function projectBox(X0, X1, Z0, Z1, Yb, Yt, dx) {
    project(X0, Yt, Z0, boxPt[0]); project(X1, Yt, Z0, boxPt[1]); project(X1, Yt, Z1, boxPt[2]); project(X0, Yt, Z1, boxPt[3]);
    project(X0, Yb, Z1, boxPt[4]); project(X1, Yb, Z1, boxPt[5]); project(X1, Yb, Z0, boxPt[6]);
    for (var i = 0; i < 7; i++) boxPt[i][0] += dx;
  }
  function polyPath(a, b, c, d) {
    ctx.beginPath();
    ctx.moveTo(boxPt[a][0], boxPt[a][1]); ctx.lineTo(boxPt[b][0], boxPt[b][1]);
    ctx.lineTo(boxPt[c][0], boxPt[c][1]); ctx.lineTo(boxPt[d][0], boxPt[d][1]);
    ctx.closePath();
  }
  function silhouettePath() {
    ctx.beginPath();
    ctx.moveTo(boxPt[0][0], boxPt[0][1]); ctx.lineTo(boxPt[1][0], boxPt[1][1]); ctx.lineTo(boxPt[6][0], boxPt[6][1]);
    ctx.lineTo(boxPt[5][0], boxPt[5][1]); ctx.lineTo(boxPt[4][0], boxPt[4][1]); ctx.lineTo(boxPt[3][0], boxPt[3][1]);
    ctx.closePath();
  }
  // 手前の面の中の点（u: 左0→右1、w: 下0→上1）
  function frontPt(u, w, out) {
    out[0] = boxPt[4][0] + (boxPt[5][0] - boxPt[4][0]) * u + (boxPt[3][0] - boxPt[4][0]) * w;
    out[1] = boxPt[4][1] + (boxPt[5][1] - boxPt[4][1]) * u + (boxPt[3][1] - boxPt[4][1]) * w;
    return out;
  }

  // 壁: 生け垣（丸みのある緑）か木箱（板目と筋交い）。上面・手前・右の3面を描き、輪郭で囲む。ぶつかると少し揺れる
  function drawWall(x, y, drop, now) {
    var T = layout.T, h = C.WALL_HEIGHT, ins = FX.WALL_INSET;
    var hit = cellFxT('wallHit', x, y, now, FX.CELL_FX_MS);
    var wob = hit >= 0 ? Math.sin(hit * Math.PI * 5) * (1 - hit) * T * 0.035 : 0;
    projectBox(x + ins, x + 1 - ins, y + ins, y + 1 - ins, drop, drop + h, wob);
    var ow = Math.max(1, T * 0.03);
    var topX = boxPt[0][0], topY = boxPt[0][1], topW = boxPt[1][0] - boxPt[0][0], topH = boxPt[3][1] - boxPt[0][1];
    ctx.lineJoin = 'round';
    if (wallStyleAt(x, y) === 'crate') {
      silhouettePath();
      ctx.lineWidth = ow * 2; ctx.strokeStyle = PALETTE.crateLine; ctx.stroke();
      polyPath(3, 2, 5, 4); ctx.fillStyle = PALETTE.crateFront; ctx.fill();
      polyPath(2, 1, 6, 5); ctx.fillStyle = PALETTE.crateSide; ctx.fill();
      ctx.fillStyle = PALETTE.crateTop; ctx.fillRect(topX, topY, topW, topH);
      ctx.strokeStyle = PALETTE.crateLine;
      ctx.lineWidth = ow;
      ctx.beginPath();
      // 上面の板目
      ctx.moveTo(topX, topY + topH / 3); ctx.lineTo(topX + topW, topY + topH / 3);
      ctx.moveTo(topX, topY + topH * 2 / 3); ctx.lineTo(topX + topW, topY + topH * 2 / 3);
      // 手前の面: 内側の枠と筋交い
      frontPt(0.07, 0.12, tmpS); ctx.moveTo(tmpS[0], tmpS[1]);
      frontPt(0.93, 0.12, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      frontPt(0.93, 0.88, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      frontPt(0.07, 0.88, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      ctx.closePath();
      frontPt(0.1, 0.16, tmpS); ctx.moveTo(tmpS[0], tmpS[1]);
      frontPt(0.9, 0.84, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      // 稜線
      ctx.moveTo(boxPt[3][0], boxPt[3][1]); ctx.lineTo(boxPt[2][0], boxPt[2][1]); ctx.lineTo(boxPt[1][0], boxPt[1][1]);
      ctx.moveTo(boxPt[2][0], boxPt[2][1]); ctx.lineTo(boxPt[5][0], boxPt[5][1]);
      ctx.stroke();
    } else {
      silhouettePath();
      ctx.lineWidth = ow * 2; ctx.strokeStyle = PALETTE.hedgeOutline; ctx.stroke();
      polyPath(3, 2, 5, 4); ctx.fillStyle = PALETTE.hedgeFront; ctx.fill();
      // 根元の濃い帯
      ctx.beginPath();
      ctx.moveTo(boxPt[4][0], boxPt[4][1]); ctx.lineTo(boxPt[5][0], boxPt[5][1]);
      frontPt(1, 0.3, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      frontPt(0, 0.3, tmpS); ctx.lineTo(tmpS[0], tmpS[1]);
      ctx.closePath(); ctx.fillStyle = PALETTE.hedgeDark; ctx.fill();
      polyPath(2, 1, 6, 5); ctx.fillStyle = PALETTE.hedgeSide; ctx.fill();
      // 上面（角の丸い長方形）＋手前のふちのもこもこ
      ctx.fillStyle = PALETTE.hedgeTop;
      roundRectPath(topX, topY, topW, topH, T * 0.1); ctx.fill();
      var bump = T * 0.075;
      ctx.beginPath();
      for (var b = 0; b < 4; b++) circleSub(topX + topW * (0.14 + b * 0.24), topY + topH, bump);
      ctx.fill();
      var lr = T * 0.1;
      ctx.fillStyle = PALETTE.hedgeLeaf;
      ctx.beginPath();
      for (var i = 0; i < 3; i++) circleSub(topX + topW * (0.22 + i * 0.28), topY + topH * (0.3 + (i % 2) * 0.25), lr);
      ctx.fill();
      var hh = cellHash(x, y);
      ctx.fillStyle = PALETTE.hedgeOutline;
      ctx.beginPath();
      for (var k = 0; k < 3; k++) {
        frontPt(0.12 + ((hh >>> (k * 4)) & 15) / 20, 0.55 - k * 0.12, tmpS);
        circleSub(tmpS[0], tmpS[1], T * 0.025);
      }
      ctx.fill();
    }
    ctx.lineJoin = 'miter';
  }

  /*
   * 目の検問所（門）: 高さのある物は立てず、床マスそのものを「朱色の判子」のように塗る。
   *   白っぽい桜色の下地 → 細い朱のふち（角丸）→ 四隅の小さな鋲 → 大きな朱の目（主役。マスの奥寄り）
   * 床なので奥行き方向は SIN_P でつぶして描く（マスの上に寝ている目）。
   * サイコロが乗ると目は隠れるが、ふちはサイコロのまわりに見えたまま。
   * 目違いで弾かれると、ふちと目が赤く光って首を振り、目の上に × が出る。通ると目が弾み、下地がふわっと光る
   * （床に広がる光の輪は drawGatePassRings。隣のマスに隠れないよう、床をすべて描いた後に描く）
   */
  function drawGateFloor(r, num, now, x, y) {
    var deny = cellFxT('gateDeny', x, y, now, FX.CELL_FX_MS);
    var pass = cellFxT('gatePass', x, y, now, FX.GATE_POP_MS);
    var h = r.w / 2;
    var wob = deny >= 0 ? Math.sin(deny * Math.PI * 6) * (1 - deny) * h * FX.GATE_DENY_WOBBLE : 0;
    var pop = pass >= 0 ? 1 + Math.sin(pass * Math.PI) * FX.GATE_PASS_POP : 1;
    var denyA = deny >= 0 ? (1 - deny) : 0, passA = pass >= 0 ? (1 - pass) : 0;
    ctx.save();
    ctx.translate(r.x + h, r.y + r.h / 2);
    ctx.scale(1, SIN_P);
    // 下地（目違いのときは赤く、通ったときは明るく光る）
    ctx.fillStyle = PALETTE.gateFloor;
    ctx.fillRect(-h + 1, -h + 1, r.w - 2, r.w - 2);
    if (denyA > 0) { ctx.fillStyle = 'rgba(' + PALETTE.deny + ',' + (0.22 * denyA).toFixed(3) + ')'; ctx.fillRect(-h + 1, -h + 1, r.w - 2, r.w - 2); }
    var faceY = -h * FX.GATE_FACE_SHIFT;
    if (passA > 0) {
      ctx.fillStyle = 'rgba(' + PALETTE.gatePassGlow + ',' + (0.75 * passA).toFixed(3) + ')';
      ctx.beginPath(); circleSub(0, faceY, h * 0.62); ctx.fill();
    }
    ctx.translate(wob, 0);
    // 朱のふち（判子の枠。目より目立たないよう細め）
    var bw = Math.max(1.5, h * FX.GATE_BORDER), e = h * (1 - FX.GATE_BORDER_INSET) - bw / 2;
    roundRectPath(-e, -e, e * 2, e * 2, h * 0.16);
    ctx.lineWidth = bw;
    ctx.strokeStyle = PALETTE.gate; ctx.stroke();
    if (denyA > 0) { ctx.strokeStyle = 'rgba(' + PALETTE.deny + ',' + (0.9 * denyA).toFixed(3) + ')'; ctx.stroke(); }
    if (passA > 0) { ctx.strokeStyle = 'rgba(' + PALETTE.gatePassGlow + ',' + (0.7 * passA).toFixed(3) + ')'; ctx.stroke(); }
    // 四隅の平らな鋲（ふちの内側に打つ。高さはないので隣のマス・サイコロとは重ならない）
    var sa = h * FX.GATE_STUD_AT, sr = Math.max(1.2, h * FX.GATE_STUD_R);
    ctx.fillStyle = PALETTE.gateDark;
    ctx.beginPath(); circleSub(-sa, -sa, sr); circleSub(sa, -sa, sr); circleSub(-sa, sa, sr); circleSub(sa, sa, sr); ctx.fill();
    ctx.fillStyle = PALETTE.gateStudShine;
    var so = sr * 0.3, sr2 = sr * 0.38;
    ctx.beginPath(); circleSub(-sa - so, -sa - so, sr2); circleSub(sa - so, -sa - so, sr2); circleSub(-sa - so, sa - so, sr2); circleSub(sa - so, sa - so, sr2); ctx.fill();
    // 大きな朱の目（判子を押したような、少し濃い影つき）。南どなりのサイコロに隠れないよう奥寄りに
    ctx.translate(0, faceY);
    ctx.scale(pop, pop);
    // PIPS の位置は ±PIP_D なので、目の中心が ±GATE_PIP_SPREAD になるよう掛ける
    var f = h * FX.GATE_PIP_SPREAD / PIP_D, pips = PIPS[num];
    var pr = h * (num === 1 ? FX.GATE_PIP1_R : FX.GATE_PIP_R), sh = Math.max(1, h * 0.04);
    ctx.fillStyle = PALETTE.gateDark;
    ctx.beginPath();
    for (var i = 0; i < pips.length; i++) circleSub(pips[i][0] * f, pips[i][1] * f + sh, pr);
    ctx.fill();
    ctx.beginPath();
    for (i = 0; i < pips.length; i++) circleSub(pips[i][0] * f, pips[i][1] * f, pr);
    ctx.fillStyle = PALETTE.gate; ctx.fill();
    if (denyA > 0) { ctx.fillStyle = 'rgba(' + PALETTE.deny + ',' + (0.9 * denyA).toFixed(3) + ')'; ctx.fill(); }
    if (passA > 0) { ctx.fillStyle = 'rgba(255,248,220,' + (0.55 * passA).toFixed(3) + ')'; ctx.fill(); }
    if (denyA > 0) {
      // 目違い: 目の上に小さな ×（白いふち＋赤）。ポンと出て薄れて消える
      var xs = h * FX.GATE_DENY_X * (deny < 0.2 ? 0.6 + deny * 2 : 1);
      ctx.globalAlpha *= Math.min(1, denyA * 1.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-xs, -xs); ctx.lineTo(xs, xs); ctx.moveTo(xs, -xs); ctx.lineTo(-xs, xs);
      ctx.lineWidth = h * 0.2; ctx.strokeStyle = PALETTE.gateFloor; ctx.stroke();
      ctx.lineWidth = h * 0.11; ctx.strokeStyle = 'rgb(' + PALETTE.deny + ')'; ctx.stroke();
    }
    ctx.restore();
  }

  // 門を通ったとき、床に広がる光の輪（床をすべて描いた後に描く。サイコロ・壁より下）
  function drawGatePassRings(now) {
    for (var i = 0; i < CELL_FX_MAX; i++) {
      var fx = cellFxList[i];
      if (fx.kind !== 'gatePass') continue;
      var t = (now - fx.start) / FX.GATE_POP_MS;
      if (t < 0 || t >= 1) continue;
      tileRect(fx.x, fx.y, rect);
      var h = rect.w / 2, e = h * (1 + easeOutCubic(t) * FX.GATE_RING_GROW);
      ctx.save();
      ctx.translate(rect.x + h, rect.y + rect.h / 2);
      ctx.scale(1, SIN_P);
      roundRectPath(-e, -e, e * 2, e * 2, h * 0.2);
      ctx.lineWidth = Math.max(1, h * 0.12 * (1 - t));
      ctx.strokeStyle = 'rgba(' + PALETTE.gatePassGlow + ',' + (0.85 * (1 - t)).toFixed(3) + ')';
      ctx.stroke();
      ctx.restore();
    }
  }

  // お届け目の絵（吹き出し）。サイコロが近づくと上へよけ、違う目で乗ると首をかしげる
  function drawGoalIcon(p, now, dv, alpha, drop) {
    var T = layout.T, gx = p.goal.x + 0.5, gz = p.goal.y + 0.5;
    var bob = reducedMotion ? 0 : Math.sin(now / C.IDLE_BREATH_PERIOD_MS * Math.PI * 2) * 0.06;
    var near = Math.max(0, 1 - Math.hypot(dv.cx - gx, dv.cz - gz));
    var wrong = cellFxT('goalWrong', p.goal.x, p.goal.y, now, FX.GOAL_WRONG_MS);
    if (near < 0.5) {
      project(gx, 0, gz, tmpS);
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = PALETTE.shadow;
      ellipseFill(tmpS[0], tmpS[1], T * 0.17 * (1 - bob), T * 0.17 * SIN_P * (1 - bob));
      ctx.globalAlpha = 1;
    }
    // 吹き出しは「マットの真上」に見せたいので、高さによる左へのずれを打ち消す
    var iconY = 1.15 + bob + near * 0.5 + drop;
    project(gx + iconY * OBL, iconY, gz, tmpS);
    var size = T * 0.42 * (wrong >= 0 ? 1 + Math.sin(wrong * Math.PI) * 0.15 : 1);
    var rot = wrong >= 0 ? Math.sin(wrong * Math.PI * 5) * (1 - wrong) * 0.35 : 0;
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = PALETTE.dieEdge;
    ctx.beginPath();
    ctx.moveTo(tmpS[0] - size * 0.14, tmpS[1] + size * 0.45);
    ctx.lineTo(tmpS[0], tmpS[1] + size * 0.75);
    ctx.lineTo(tmpS[0] + size * 0.14, tmpS[1] + size * 0.45);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    drawFlatFace(tmpS[0], tmpS[1], size, p.goal.top, alpha * 0.92, rot);
  }

  // 次の目ガイド: 隣のマスに、転がしたら上に来る目を丸い札で。
  // 入れないマス（門・逆向きの矢印）と池は札を薄くする（GUIDE_DIM_ALPHA）
  var GUIDE_DIM_ALPHA = 0.38;
  var GUIDE_GATE_X = 0.9; // 門のマスでの札の横位置（マスの左端 0 〜 右端 1）
  var guideCache = { p: null, x: -1, y: -1, o: -1, ok: [true, true, true, true] };
  function guideMoveOk(p, die) {
    var gc = guideCache;
    if (gc.p !== p || gc.x !== die.x || gc.y !== die.y || gc.o !== die.o) { // サイコロが動いたときだけ調べ直す
      gc.p = p; gc.x = die.x; gc.y = die.y; gc.o = die.o;
      for (var d = 0; d < 4; d++) gc.ok[d] = Board.tryRoll(p, die, d).result === 'move';
    }
    return gc.ok;
  }
  function drawGuide(p, die) {
    if (die.anim) return;
    var T = layout.T, rr = Math.max(9, T * 0.17);
    var ok = guideMoveOk(p, die);
    ctx.font = 'bold ' + Math.max(11, Math.round(T * 0.26)) + 'px ' + FX.FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 1.5;
    for (var d = 0; d < 4; d++) {
      var nx = die.x + C.DX[d], ny = die.y + C.DY[d];
      if (nx < 0 || ny < 0 || nx >= p.W || ny >= p.H) continue;
      var nch = Board.cellAt(p, nx, ny);
      if (nch === Board.CELL.WALL) continue;
      // 奥（北）のマスの札は、サイコロの上の面に重ならないよう少し奥へずらす。
      // 門のマスでは、床に描いた目を隠さないよう右のふちへ寄せる
      var gx = Board.gateNumber(nch) ? GUIDE_GATE_X : 0.5;
      project(nx + gx, 0, ny + (d === 0 ? 0.3 : 0.5), tmpS);
      ctx.globalAlpha = ok[d] ? 1 : GUIDE_DIM_ALPHA;
      ctx.fillStyle = PALETTE.guideChip;
      ctx.beginPath(); ctx.arc(tmpS[0], tmpS[1], rr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.guideChipEdge; ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(String(Dice.TOP[Dice.rollTable[die.o][d]]), tmpS[0], tmpS[1] + 0.5);
    }
    ctx.globalAlpha = 1;
  }

  // マウスを乗せた隣のマス: 白く光らせ、転がる向きの山形を出す
  function drawHover(cell, die) {
    tileRect(cell.x, cell.y, rect);
    ctx.fillStyle = PALETTE.hover;
    roundRectPath(rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4, rect.h * 0.18);
    ctx.fill();
    var dir = -1;
    for (var d = 0; d < 4; d++) if (die.x + C.DX[d] === cell.x && die.y + C.DY[d] === cell.y) dir = d;
    if (dir < 0) return;
    var s = rect.w * 0.12;
    ctx.save();
    ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
    ctx.scale(1, SIN_P);
    ctx.rotate(dir * Math.PI / 2);
    ctx.translate(0, -rect.w * 0.3);
    ctx.strokeStyle = PALETTE.hoverArrow;
    ctx.lineWidth = Math.max(2, rect.w * 0.05);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-s, s * 0.5); ctx.lineTo(0, -s * 0.4); ctx.lineTo(s, s * 0.5); ctx.stroke();
    ctx.restore();
  }

  function drawTrail(trail) {
    ctx.fillStyle = PALETTE.trail;
    for (var i = 0; i < trail.length; i++) {
      project(trail[i].x + 0.5, 0, trail[i].y + 0.5, tmpS);
      ctx.beginPath();
      ctx.ellipse(tmpS[0], tmpS[1], layout.T * 0.12, layout.T * 0.12 * SIN_P, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 最短手順の点線。点が進む向きへゆっくり流れる
  function drawSolutionPath(start, dirs, now) {
    var dashLen = layout.T * 0.22;
    ctx.strokeStyle = PALETTE.solution;
    ctx.lineWidth = Math.max(2, layout.T * 0.06);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([layout.T * 0.12, layout.T * 0.1]);
    ctx.lineDashOffset = reducedMotion ? 0 : -((now * 0.03) % dashLen);
    ctx.beginPath();
    var x = start.x, y = start.y;
    project(x + 0.5, 0, y + 0.5, tmpS);
    ctx.moveTo(tmpS[0], tmpS[1]);
    for (var i = 0; i < dirs.length; i++) {
      x += C.DX[dirs[i]]; y += C.DY[dirs[i]];
      project(x + 0.5, 0, y + 0.5, tmpS);
      ctx.lineTo(tmpS[0], tmpS[1]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }

  function starPath(x, y, r) {
    var q = r * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + q, y - q); ctx.lineTo(x + r, y); ctx.lineTo(x + q, y + q);
    ctx.lineTo(x, y + r); ctx.lineTo(x - q, y + q); ctx.lineTo(x - r, y); ctx.lineTo(x - q, y - q);
    ctx.closePath();
  }

  function drawParticles(now) {
    var T = layout.T;
    for (var i = 0; i < FX.PARTICLE_MAX; i++) {
      var p = particles[i];
      if (!p.alive) continue;
      var age = now - p.born;
      if (age < 0) continue;
      if (age > p.life) { p.alive = false; continue; }
      var t = age / p.life, s = age / 1000;
      switch (p.kind) {
        case 'dust':
          project(p.x + p.vx * t * 0.4, p.y + t * 0.2, p.z + p.vz * t * 0.4, tmpS);
          ctx.globalAlpha = (1 - t) * 0.9;
          ctx.fillStyle = PALETTE.dust;
          ctx.beginPath(); ctx.arc(tmpS[0], tmpS[1], T * 0.06 * (1 + t), 0, Math.PI * 2); ctx.fill();
          break;
        case 'ring': {
          project(p.x, 0, p.z, tmpS);
          var rr = T * (0.15 + 0.35 * t);
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = PALETTE.splash; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(tmpS[0], tmpS[1], rr, rr * SIN_P, 0, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'impact': {
          project(p.x, 0.5, p.z, tmpS);
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = PALETTE.impact; ctx.lineWidth = 2;
          var dir = p.rot, r0 = T * 0.08, r1 = T * (0.18 + 0.1 * t);
          ctx.beginPath();
          for (var k = -1; k <= 1; k++) {
            var ang = Math.atan2(C.DY[dir], C.DX[dir]) + k * 0.5;
            ctx.moveTo(tmpS[0] + Math.cos(ang) * r0, tmpS[1] + Math.sin(ang) * r0);
            ctx.lineTo(tmpS[0] + Math.cos(ang) * r1, tmpS[1] + Math.sin(ang) * r1);
          }
          ctx.stroke();
          break;
        }
        case 'droplet': {
          var dy = p.y + p.vy * s - 6 * s * s;
          if (dy < 0) { p.alive = false; break; }
          project(p.x + p.vx * s, dy, p.z + p.vz * s, tmpS);
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = PALETTE.droplet;
          ctx.beginPath(); ctx.arc(tmpS[0], tmpS[1], Math.max(1.5, T * 0.045), 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'bubble':
          project(p.x, 0.02 + s * 0.25, p.z, tmpS);
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = PALETTE.splash; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(tmpS[0], tmpS[1], Math.max(1.5, T * 0.03 * (1 + t)), 0, Math.PI * 2); ctx.stroke();
          break;
        case 'confetti':
        case 'leaf': {
          var leaf = p.kind === 'leaf';
          var cy = Math.max(0, p.y + p.vy * s - (leaf ? 3 : 4.2) * s * s);
          var drift = leaf ? Math.sin(s * 6 + p.rot) * 0.15 : 0;
          project(p.x + p.vx * s + drift, cy, p.z + p.vz * s, tmpS);
          var sz = T * (leaf ? 0.08 : 0.09), flip = Math.abs(Math.cos(p.rot + p.vr * s));
          ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
          ctx.fillStyle = p.color;
          ctx.fillRect(tmpS[0] - sz / 2, tmpS[1] - sz * flip / 2, sz, Math.max(1, sz * flip));
          break;
        }
        case 'sparkle':
          project(p.x, p.y + s * 0.6, p.z, tmpS);
          ctx.globalAlpha = 1;
          ctx.fillStyle = PALETTE.sparkle;
          starPath(tmpS[0], tmpS[1], T * 0.13 * Math.sin(Math.PI * t));
          ctx.fill();
          break;
        case 'sconf': {
          var sx = p.x + p.vx * s + Math.sin(s * 3 + p.rot) * 12, sy = p.y + p.vy * s;
          if (sy > screen.cssH + 20) { p.alive = false; break; }
          var f2 = Math.abs(Math.cos(p.rot + p.vr * s * 0.6));
          ctx.globalAlpha = t > 0.85 ? (1 - t) / 0.15 : 1;
          ctx.fillStyle = p.color;
          ctx.fillRect(sx - 4, sy - 3 * f2, 8, Math.max(1, 6 * f2));
          break;
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  function stampColor(rank) { return rank === 'S' ? PALETTE.stampS : (rank === 'A' ? PALETTE.stampA : PALETTE.stampB); }

  /*
   * 判子（ランク）。stamp = { rank, start, dockAt }
   * 2.0倍から加速して降り → 0.94倍で一瞬止まる（ヒットストップ）→ 1.0倍に戻る。
   * dockAt 以降は盤面の右上へ小さく移る（リザルトのカードと盤面が見えるように）
   */
  function drawStamp(stamp, now) {
    var t0 = now - stamp.start;
    if (t0 < 0) return;
    var R = Math.min(Math.min(screen.cssW, screen.cssH) * FX.STAMP_RADIUS_RATIO, layout.W * layout.T * 0.38);
    var scale, alpha = 1;
    if (t0 < FX.STAMP_DROP_MS) {
      var d = t0 / FX.STAMP_DROP_MS;
      var s0 = reducedMotion ? FX.REDUCED_STAMP_SCALE0 : 2.0; // 動きを減らす設定では大きくしない
      scale = s0 - (s0 - 0.94) * d * d; alpha = 0.25 + 0.75 * d;
    } else if (t0 < FX.STAMP_DROP_MS + FX.STAMP_PRESS_MS) {
      scale = 0.94;
    } else {
      scale = 0.94 + 0.06 * easeOutBack(clamp01((t0 - FX.STAMP_DROP_MS - FX.STAMP_PRESS_MS) / FX.STAMP_RELEASE_MS));
    }
    var cx = layout.ox + layout.W * layout.T / 2, cy = layout.oy + layout.H * layout.T * SIN_P * 0.45;
    if (stamp.dockAt && now > stamp.dockAt) {
      var k = easeInOutCubic(clamp01((now - stamp.dockAt) / FX.STAMP_DOCK_MS));
      var dockR = R * FX.STAMP_DOCK_SCALE;
      var dx = layout.ox + layout.W * layout.T - dockR * 0.6, dy = layout.oy + dockR * 0.2;
      cx += (dx - cx) * k; cy += (dy - cy) * k;
      scale *= 1 + (FX.STAMP_DOCK_SCALE - 1) * k;
    }
    var color = stampColor(stamp.rank), pressed = t0 >= FX.STAMP_DROP_MS;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.14);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    // S だけ: 後ろに金色の光の筋
    if (stamp.rank === 'S' && pressed) {
      var ra = Math.min(1, (t0 - FX.STAMP_DROP_MS) / 200) * 0.4;
      var rot = reducedMotion ? 0 : now * 0.0006;
      ctx.fillStyle = 'rgba(' + PALETTE.stampRay + ',' + ra.toFixed(3) + ')';
      ctx.beginPath();
      for (var i = 0; i < 12; i++) {
        var a = rot + i * Math.PI / 6;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - 0.1) * R * 1.7, Math.sin(a - 0.1) * R * 1.7);
        ctx.lineTo(Math.cos(a + 0.1) * R * 1.7, Math.sin(a + 0.1) * R * 1.7);
        ctx.closePath();
      }
      ctx.fill();
    }
    // 紙の下地（盤面の上でも読めるように）→ 外の太い輪 → 内の細い輪 → 文字
    ctx.fillStyle = PALETTE.stampPaper;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = R * 0.13;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.88, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = R * 0.035;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.68, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.round(R * 0.8) + 'px ' + FX.FONT;
    ctx.fillText(stamp.rank, 0, -R * 0.1);
    ctx.font = 'bold ' + Math.max(9, Math.round(R * 0.18)) + 'px ' + FX.FONT;
    ctx.fillText('お届け完了', 0, R * 0.42);
    // 押した瞬間に飛ぶインクの粒
    if (pressed) {
      var sp = clamp01((t0 - FX.STAMP_DROP_MS) / 120);
      ctx.beginPath();
      for (var j = 0; j < 7; j++) {
        var ang = j * 0.9 + 0.4, dist = R * (1.04 + (j % 3) * 0.08);
        circleSub(Math.cos(ang) * dist, Math.sin(ang) * dist, R * (0.035 + (j % 2) * 0.025) * sp);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  // クリアしたゴール: マットが光り、光の筋がゆっくり回る
  function drawGoalGlow(p, view) {
    if (!view.goalGlowStart) return;
    var el = view.now - view.goalGlowStart;
    if (el < 0) return;
    var k = clamp01(el / 500);
    tileRect(p.goal.x, p.goal.y, rect);
    ctx.fillStyle = 'rgba(' + PALETTE.goalGlow + ',' + (0.6 * (1 - k) + 0.18).toFixed(3) + ')';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    var a = Math.min(1, el / 180) * (0.34 - 0.2 * k);
    var len = layout.T * 2.4;
    project(p.goal.x + 0.5, 0.5, p.goal.y + 0.5, tmpS);
    var cx = tmpS[0], cy = tmpS[1], rot = reducedMotion ? 0 : view.now * 0.0005;
    ctx.fillStyle = 'rgba(' + PALETTE.goalGlow + ',' + a.toFixed(3) + ')';
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var ang = rot + i * Math.PI / 4;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang - 0.11) * len, cy + Math.sin(ang - 0.11) * len * SIN_P);
      ctx.lineTo(cx + Math.cos(ang + 0.11) * len, cy + Math.sin(ang + 0.11) * len * SIN_P);
      ctx.closePath();
    }
    ctx.fill();
  }

  /*
   * 1フレームの描画。view = {
   *   now, puzzle, die, hidden, guide, hoverCell, trail, solution, stamp,
   *   introStart, introDieStart, hopSpin, goalGlowStart, tension(0〜1),
   *   titleDie, titleArea {top,bottom}, menuDecor }
   */
  function drawFrame(view) {
    var dpr = screen.dpr, now = view.now;
    stepLayoutTween(now);
    computeShake(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    drawBackground(now);
    if (view.titleDie) { drawTitleScene(view); drawOverlay(view); return; }
    var p = view.puzzle;
    if (!p || view.hidden) {
      if (view.menuDecor) drawMenuDecor(now);
      drawParticles(now);
      drawOverlay(view);
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, shakeX * dpr, shakeY * dpr);

    var dv = computeDieView(view.die, now, view);
    var x, y;
    drawBoardBase(p, Math.min(1, introT(view, 0, 0, 0, C.BOARD_INTRO_ROW_MS) * 2));
    for (y = 0; y < p.H; y++) {
      for (x = 0; x < p.W; x++) {
        var k = introT(view, x, y, 0, C.BOARD_INTRO_ROW_MS);
        if (k <= 0) continue;
        ctx.globalAlpha = Math.min(1, k * 2);
        drawFloorTile(p, x, y, now, introScale(k));
      }
    }
    ctx.globalAlpha = 1;
    drawGatePassRings(now);
    drawGoalGlow(p, view);
    if (view.hoverCell) drawHover(view.hoverCell, view.die);
    if (view.trail) drawTrail(view.trail);
    if (view.solution) drawSolutionPath(p.start, view.solution, now);
    drawDieShadow(dv);

    // 奥の行から順に、同じ行は西（左）から順に、高さのあるもの（壁・サイコロ・お届け目）を描く。
    // カメラは南東の上にあるので、東・南にあるものほど手前になる。
    // （門は床マスとして drawFloorTile で描くので、ここには入らない）
    var dieDrawn = false;
    for (y = 0; y < p.H; y++) {
      for (x = 0; x < p.W; x++) {
        var isWall = Board.cellAt(p, x, y) === Board.CELL.WALL;
        var dieHere = !dieDrawn && dv.row === y && dv.col === x;
        if (!isWall && !dieHere) continue;
        var ko = isWall ? introT(view, x, y, FX.INTRO_OBJ_DELAY_MS, FX.INTRO_OBJ_MS) : 0;
        if (ko > 0) {
          ctx.globalAlpha = Math.min(1, ko * 3);
          drawWall(x, y, introDrop(ko), now);
          // お届け先の真南の壁は、マットを隠してしまうので、壁ごしにマットを透かして見せる
          if (x === p.goal.x && y === p.goal.y + 1) drawGoalThroughWall(p);
          ctx.globalAlpha = 1;
        }
        if (dieHere) { drawDie(dv); dieDrawn = true; }
      }
      ctx.globalAlpha = 1;
      if (!dieDrawn && dv.row === y) { drawDie(dv); dieDrawn = true; } // 念のため（列が盤の外のとき）
      if (p.goal.y === y) {
        var kg = introT(view, p.goal.x, p.goal.y, FX.INTRO_OBJ_DELAY_MS, FX.INTRO_OBJ_MS);
        // クリアしたら（ジャンプが始まったら）吹き出しはすぐ消す。ジャンプ中のサイコロの上の面に重ねない
        var goalFade = view.goalGlowStart ? 1 - clamp01((now - view.goalGlowStart) / FX.GOAL_ICON_FADE_MS) : 1;
        if (kg > 0 && goalFade > 0) drawGoalIcon(p, now, dv, Math.min(1, kg * 3) * goalFade, introDrop(kg));
      }
    }
    if (!dieDrawn) drawDie(dv);
    if (view.guide) drawGuide(p, view.die);
    drawParticles(now);
    if (view.stamp) drawStamp(view.stamp, now);
    drawOverlay(view);
  }

  // タイトル画面: カードの下の空きに小さな道を置き、サイコロ小包が左右に転がり続ける。
  // view.titleArea（main.js がカードの位置から計算）に収まらないほど狭ければ描かない（カードと重ねない）
  var TITLE_STRIP = { W: 6, H: 1 };
  function drawTitleScene(view) {
    var area = view.titleArea;
    var top = area ? area.top : screen.cssH * 0.68, bottom = area ? area.bottom : screen.cssH - 8;
    var avail = bottom - top;
    var T = Math.min(64, screen.cssW / 8, avail / 1.9);
    if (T < 20) return;
    var save = { T: layout.T, ox: layout.ox, oy: layout.oy };
    layout.T = T;
    layout.ox = screen.cssW / 2 - 3 * T;
    layout.oy = top + (avail - 1.6 * T) / 2 + 0.65 * T;
    ctx.setTransform(screen.dpr, 0, 0, screen.dpr, 0, 0);
    drawBoardBase(TITLE_STRIP, 1);
    for (var x = 0; x < TITLE_STRIP.W; x++) {
      tileRect(x, 0, rect);
      ctx.fillStyle = x % 2 ? PALETTE.floorB : PALETTE.floorA;
      ctx.fillRect(rect.x, rect.y, rect.w + 0.5, rect.h + 0.5);
    }
    var dv = computeDieView(view.titleDie, view.now, null);
    drawDieShadow(dv);
    drawDie(dv);
    drawParticles(view.now);
    layout.T = save.T; layout.ox = save.ox; layout.oy = save.oy;
  }

  DD.Render = {
    PALETTE: PALETTE,
    FX: FX,
    init: init,
    resize: resize,
    layoutBoard: layoutBoard,
    setHudInsets: setHudInsets,
    screenToCell: screenToCell,
    hitsDie: hitsDie,
    cancelScheduled: cancelScheduled,
    drawFrame: drawFrame,
    spawnDust: spawnDust,
    spawnSplash: spawnSplash,
    spawnDroplets: spawnDroplets,
    spawnBubbles: spawnBubbles,
    spawnImpact: spawnImpact,
    spawnLeaves: spawnLeaves,
    spawnSparkles: spawnSparkles,
    celebrate: celebrate,
    screenConfetti: screenConfetti,
    clearParticles: clearParticles,
    cellFx: cellFx,
    wallStyleAt: wallStyleAt,
    shake: shake,
    kick: kick,
    noteLanding: noteLanding,
    dieNope: dieNope,
    isReducedMotion: function () { return reducedMotion; },
    getLayout: function () { return layout; },
    getScreen: function () { return screen; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
