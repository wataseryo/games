// はじけ鳳仙花 — 演出（種の粒、殻の破片、文字、吸い込まれる点数、画面ゆれ、背景の花）。
// 粒と文字は最初に確保した入れ物を使い回し、毎フレームのオブジェクト生成を避ける。
(function (root) {
  'use strict';

  const MAX_PARTICLES = 400;      // 低性能スマホ対策の上限（変えない）
  const MAX_TEXTS = 12;
  const GRAVITY = 900;            // 種の粒の重力（論理px/秒²）
  const SEEDS_PER_FRUIT = 7;
  const SEED_BOUNCE = 0.35;       // 地面で跳ねたときの速さの残り
  const SHAKE_DECAY = 10;         // 画面ゆれの減り方
  const SHAKE_MAX = 10;
  const FLY_TIME = 0.7;           // 点数がスコア欄へ吸い込まれる秒数
  const BLOOM_CLOSE_SPEED = 0.6;  // 背景の花が閉じる速さ（輪/秒）
  const BLOOM_OPEN_SPEED = 4;
  // --- 手触り（見た目だけ。判定には一切関係しない）---
  const CROWD_FULL = 10;          // 同時にはじける実がこれを超えたら1個あたりの粒を減らす（上限400を守る）
  const HUSKS_PER_FRUIT = 2;      // 実の殻のかけら
  const WOBBLE_SEC = 0.12;        // 種が当たった実の揺れ
  const WOBBLE_PX = 2.6;
  const SEED_TRAVEL_SPEED = 260;  // 種がとなりの実に届くまでの見かけの速さ（px/秒）→ 揺れの遅れ
  const SQUASH_SEC = 0.2;         // 着地した実のたわみ
  const PIECE_SLIDE_SPEED = 26;   // 左右移動のすべり（大きいほど速く追いつく）
  const BUMP_DECAY = 6;           // 入れ替え・スコア・連鎖文字の弾みの減り方
  const PETAL_GRAVITY = 70;       // まっさらの花びら（ゆっくり落ちる）
  const PETAL_SWAY = 40;
  const DUST_COLOR = 'rgba(190,160,120,0.8)';

  // 種の粒の見た目（花暦で解放）
  const SEED_STYLES = {
    seed:  { color: '#3b2a1a', petal: false },
    petal: { color: '#ff9ec4', petal: true },
    gold:  { color: '#ffd84a', petal: false }
  };

  const KIND_SPARK = 0, KIND_SEED = 1, KIND_SHARD = 2, KIND_PETAL = 3, KIND_DUST = 4;
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({ on: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, life: 0, max: 1, size: 2, color: '#fff', ground: 0, bounced: false, phase: 0 });
  }
  let spawnCursor = 0;            // 空きを探し始める位置（毎回 0 から探さない）

  // 盤のマスごとの「揺れ」「たわみ」の残り秒（見た目だけ）
  const LG = root.HHLogic;
  const CELL_COUNT = LG.COLS * LG.ROWS;
  const wobbleT = new Float32Array(CELL_COUNT);  // > WOBBLE_SEC の間は種が届くのを待っている
  const wobbleDir = new Int8Array(CELL_COUNT);
  const squashT = new Float32Array(CELL_COUNT);
  let pieceSlide = 0;             // 落ちている房の横すべり（px、0 に近づく）
  // じっくり系で置いた房が着地点へ落ちる見た目（列 dropX の 段 dropY0〜dropY1 の実を、残り段数ぶん上に描く）
  let dropX = -1, dropY0 = 0, dropY1 = -1, dropRows = 0, dropT = 0, dropDur = 1;
  let swapBump = 0, scoreBump = 0, chainPunch = 0;
  // 文字: mode 'float' = その場で浮く / 'fly' = スコア欄へ吸い込まれる / 'center' = 中央に大きく
  const texts = [];
  for (let i = 0; i < MAX_TEXTS; i++) {
    texts.push({ on: false, mode: 'float', x: 0, y: 0, tx: 0, ty: 0, t: 0, max: 1, text: '', color: '#fff', size: 20, font: '' });
  }
  let shake = 0;
  let flash = 0;                  // 盤全体の白いひかり（連鎖時）
  let edge = 0;                   // 画面のふちの光（4連鎖以上）
  let frameGlow = 0;              // 盤の枠の光（難しさが上がった時）
  let goldGlow = 0;               // まっさらの金色
  let bloomTarget = 0, bloom = 0; // 背景の鳳仙花（咲いている輪の数）
  let seedStyle = SEED_STYLES.seed;

  function spawnParticle(kind, x, y, vx, vy, life, size, color, ground) {
    for (let n = 0; n < MAX_PARTICLES; n++) {
      const i = (spawnCursor + n) % MAX_PARTICLES;
      const p = particles[i];
      if (p.on) continue;
      spawnCursor = (i + 1) % MAX_PARTICLES;
      p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.rot = Math.random() * Math.PI; p.vr = (Math.random() * 2 - 1) * 12;
      p.life = life; p.max = life; p.size = size; p.color = color;
      p.ground = ground || 1e9; p.bounced = false; p.phase = Math.random() * 6.28;
      return p;
    }
    return null; // 上限に達したら出さない
  }

  // 実がはじけたときの種と火花と殻のかけら。ground = 種が跳ねる地面の y
  // crowd = 同時にはじけている実の数（多いときは1個あたりを減らして上限を守る）
  function burst(x, y, color, power, ground, crowd) {
    const thin = crowd > CROWD_FULL ? CROWD_FULL / crowd : 1;
    const n = Math.max(4, Math.round((SEEDS_PER_FRUIT + Math.min(6, power)) * thin));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * (160 + power * 30);
      const isSeed = i % 2 === 0;
      spawnParticle(isSeed ? KIND_SEED : KIND_SPARK, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 140,
        0.55 + Math.random() * 0.35, isSeed ? 2.6 : 2 + Math.random() * 2, isSeed ? seedStyle.color : color, ground);
    }
    const husks = thin < 1 ? 1 : HUSKS_PER_FRUIT;
    for (let i = 0; i < husks; i++) { // 殻が左右に割れて飛ぶ
      const side = i === 0 ? -1 : 1;
      spawnParticle(KIND_SHARD, x + side * 4, y, side * (70 + Math.random() * 60), -180 - Math.random() * 80,
        0.45 + Math.random() * 0.15, 5, color, 0);
    }
  }

  // ゲームオーバーのしおれた実が小さくはじける（粒は少なめ）
  function wiltPop(x, y, color) {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (Math.random() * 2 - 1) * 1.3;
      const sp = 60 + Math.random() * 90;
      spawnParticle(i === 0 ? KIND_SHARD : KIND_SPARK, x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.5 + Math.random() * 0.3, i === 0 ? 4 : 2.5, color, 0);
    }
  }

  // 着地の土ぼこり
  function dust(x, y) {
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      const p = spawnParticle(KIND_DUST, x + side * 8, y, side * (30 + Math.random() * 40), -20 - Math.random() * 30, 0.3, 2 + Math.random() * 1.5, DUST_COLOR, 0);
      if (p) p.vr = 0;
    }
  }

  // まっさら: 空の段から花びらが降る（x0〜x1 の幅に）
  function petalRain(x0, x1, y, count, color) {
    for (let i = 0; i < count; i++) {
      spawnParticle(KIND_PETAL, x0 + Math.random() * (x1 - x0), y - Math.random() * 60, (Math.random() * 2 - 1) * 20, 20 + Math.random() * 40,
        1.8 + Math.random() * 1.2, 3 + Math.random() * 2, color, 0);
    }
  }

  // はじけた実のまわりの実を、種が届いた頃に小さく揺らす
  function wobbleCell(key, dist, dir) {
    if (key < 0 || key >= CELL_COUNT) return;
    const t = WOBBLE_SEC + dist / SEED_TRAVEL_SPEED;
    const cur = wobbleT[key];
    if (cur > 0 && cur <= WOBBLE_SEC) return;   // 揺れている最中は重ねない
    if (cur > WOBBLE_SEC && cur <= t) return;   // もっと早く届く種がすでに決まっている
    wobbleT[key] = t;
    wobbleDir[key] = dir;
  }
  // 着地した実のたわみ
  function squashCell(key) { if (key >= 0 && key < CELL_COUNT) squashT[key] = SQUASH_SEC; }
  // 置いた房（列 x、上端の段 top から len 個）が rows 段上から dur 秒で落ちてくる
  function dropTween(x, top, len, rows, dur) {
    dropX = x; dropY0 = top; dropY1 = top + len - 1; dropRows = rows; dropDur = dur; dropT = dur;
  }
  // そのマスの実を何段ぶん上に描くか（落ちてくる途中なら > 0）。だんだん速く落ちる
  function dropOffset(x, y) {
    if (dropT <= 0 || x !== dropX || y < dropY0 || y > dropY1) return 0;
    const k = 1 - dropT / dropDur;
    return dropRows * (1 - k * k);
  }
  // 左右に動いた房が前の位置からすべって追いつく。壁なら小さく押し返す
  function slidePiece(px) { pieceSlide = px; }

  // 殻が2〜3片に割れて飛ぶ
  function shards(x, y, color) {
    const n = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.9;
      spawnParticle(KIND_SHARD, x, y, Math.cos(a) * 140, Math.sin(a) * 160, 0.5, 6, color, 0);
    }
  }

  // 盤の上空に種を花火のように上げる（5連鎖以上）
  function fireworks(x, y, color) {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 120;
      spawnParticle(KIND_SPARK, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 260, 0.9 + Math.random() * 0.4, 2.5, color, 0);
    }
  }

  function takeText() {
    for (let i = 0; i < MAX_TEXTS; i++) if (!texts[i].on) return texts[i];
    return texts[0];
  }

  function popText(x, y, text, color, size, dur, font) {
    const s = takeText();
    s.on = true; s.mode = 'float'; s.x = x; s.y = y; s.t = 0; s.max = dur || 0.9;
    s.text = text; s.color = color; s.size = size; s.font = font || '';
    return s;
  }

  // 点数がその場から上に浮き、(tx, ty) のスコア欄へ吸い込まれる
  function flyText(x, y, tx, ty, text, color, size) {
    const s = takeText();
    s.on = true; s.mode = 'fly'; s.x = x; s.y = y; s.tx = tx; s.ty = ty; s.t = 0; s.max = FLY_TIME;
    s.text = text; s.color = color; s.size = size; s.font = '';
  }

  function centerText(x, y, text, color, size, dur, font) {
    popText(x, y, text, color, size, dur, font).mode = 'center';
  }

  function addShake(amount) { shake = Math.min(SHAKE_MAX, Math.max(shake, amount)); }
  function addFlash(amount) { flash = Math.max(flash, amount); }
  function addEdge(amount) { edge = Math.max(edge, amount); }
  function addFrameGlow() { frameGlow = 1; }
  function addGoldGlow() { goldGlow = 1.6; }
  function setBloom(n) { bloomTarget = Math.max(bloomTarget, n); }
  function closeBloom() { bloomTarget = 0; }
  function setSeedStyle(name) { seedStyle = SEED_STYLES[name] || SEED_STYLES.seed; }
  function bumpSwap() { swapBump = 1; }
  function bumpScore(amount) { scoreBump = Math.min(1, Math.max(scoreBump, amount)); }
  function punchChain() { chainPunch = 1; }

  function updateParticle(p, dt) {
    p.life -= dt;
    if (p.life <= 0) { p.on = false; return; }
    if (p.kind === KIND_PETAL) { // ひらひら: 重力は弱く、左右にゆれる
      p.phase += dt * 3;
      p.vy = Math.min(p.vy + PETAL_GRAVITY * dt, 90);
      p.x += (p.vx + Math.sin(p.phase) * PETAL_SWAY) * dt;
      p.y += p.vy * dt;
      p.rot += Math.cos(p.phase) * 3 * dt;
      return;
    }
    if (p.kind === KIND_DUST) { p.vx *= 1 - 4 * dt; p.vy *= 1 - 4 * dt; p.x += p.vx * dt; p.y += p.vy * dt; return; }
    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (p.kind === KIND_SEED && p.y > p.ground && p.vy > 0) {
      if (p.bounced) { p.on = false; return; }   // 1回だけ跳ねて消える
      p.bounced = true;
      p.y = p.ground;
      p.vy = -p.vy * SEED_BOUNCE;
      p.vx *= 0.6;
      p.life = Math.min(p.life, 0.35);
    }
  }

  function update(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) if (particles[i].on) updateParticle(particles[i], dt);
    for (let i = 0; i < MAX_TEXTS; i++) {
      const t = texts[i];
      if (!t.on) continue;
      t.t += dt;
      if (t.t >= t.max) t.on = false;
    }
    shake = Math.max(0, shake - shake * SHAKE_DECAY * dt - dt);
    flash = Math.max(0, flash - dt * 3);
    edge = Math.max(0, edge - dt * 1.5);
    frameGlow = Math.max(0, frameGlow - dt * 1.5);
    goldGlow = Math.max(0, goldGlow - dt * 0.8);
    if (bloom < bloomTarget) bloom = Math.min(bloomTarget, bloom + BLOOM_OPEN_SPEED * dt);
    else bloom = Math.max(bloomTarget, bloom - BLOOM_CLOSE_SPEED * dt);
    for (let i = 0; i < CELL_COUNT; i++) {
      if (wobbleT[i] > 0) wobbleT[i] = Math.max(0, wobbleT[i] - dt);
      if (squashT[i] > 0) squashT[i] = Math.max(0, squashT[i] - dt);
    }
    if (dropT > 0) dropT = Math.max(0, dropT - dt);
    pieceSlide *= Math.max(0, 1 - PIECE_SLIDE_SPEED * dt);
    if (Math.abs(pieceSlide) < 0.2) pieceSlide = 0;
    swapBump = Math.max(0, swapBump - BUMP_DECAY * dt);
    scoreBump = Math.max(0, scoreBump - BUMP_DECAY * 0.7 * dt);
    chainPunch = Math.max(0, chainPunch - BUMP_DECAY * dt);
  }

  // 種が当たった実の横ずれ（px）。待っている間・終わった後は 0
  function wobbleOffset(key) {
    const t = wobbleT[key];
    if (t <= 0 || t > WOBBLE_SEC) return 0;
    const k = 1 - t / WOBBLE_SEC;
    return wobbleDir[key] * WOBBLE_PX * Math.sin(k * Math.PI * 3) * (1 - k);
  }
  // 着地のたわみ量（-1..1。正でつぶれる、負で縦にのびる）
  function squashAmount(key) {
    const t = squashT[key];
    if (t <= 0) return 0;
    const k = 1 - t / SQUASH_SEC;
    return Math.sin(k * Math.PI * 2) * (1 - k);
  }

  function clear() {
    for (const p of particles) p.on = false;
    for (const t of texts) t.on = false;
    shake = 0; flash = 0; edge = 0; frameGlow = 0; goldGlow = 0; bloom = 0; bloomTarget = 0;
    wobbleT.fill(0); squashT.fill(0);
    pieceSlide = 0; swapBump = 0; scoreBump = 0; chainPunch = 0;
    dropT = 0;
  }

  root.HHFx = {
    burst, shards, fireworks, popText, flyText, centerText, wiltPop, dust, petalRain,
    wobbleCell, squashCell, slidePiece, dropTween, dropOffset, bumpSwap, bumpScore, punchChain,
    addShake, addFlash, addEdge, addFrameGlow, addGoldGlow, setBloom, closeBloom, setSeedStyle,
    update, clear, wobbleOffset, squashAmount,
    particles, texts, KIND_SPARK, KIND_SEED, KIND_SHARD, KIND_PETAL, KIND_DUST,
    pieceSlide() { return pieceSlide; },
    swapBump() { return swapBump; },
    scoreBump() { return scoreBump; },
    chainPunch() { return chainPunch; },
    isPetal() { return seedStyle.petal; },
    shakeOffset() { return shake > 0 ? (Math.random() * 2 - 1) * shake : 0; },
    flashAlpha() { return flash; },
    edgeAlpha() { return Math.min(1, edge); },
    frameGlow() { return frameGlow; },
    goldGlow() { return Math.min(1, goldGlow); },
    bloom() { return bloom; }
  };
})(window);
