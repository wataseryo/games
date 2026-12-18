/*
 * sim.js — ルールの心臓部。1秒60回の固定刻みで、入力だけで進む（決定的）。
 *
 *   createMatch({ mode, seed, stage, guard }) → state（stage・guard は協力だけ）
 *   step(state, inputs, events)       … 1 tick 進める。inputs は人ごとの 0（なし）か 1〜4（列）
 *   preview(state, person, lane)      … 今の玉を入れたら何が起きるか（予告・CPU 用。state は変えない）
 *   cloneState / copyStateInto / serialize / hashState … 複製と照合（あとでオンラインで使う）
 *
 * 守ること（あとでオンラインを足すため）:
 *   - Math.random・Date・DOM・三角関数を使わない
 *   - state は数値と配列（と数値だけのオブジェクト）。丸ごと複製できる
 *   - events は描画と音のための知らせ。sim はそこから何も読まない
 *
 * 「町」＝空・筒・お客さん（対戦2つ、協力1つ）。「人」＝玉の順番・待ち時間・属する町。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, STAGES = TH.STAGES, G = TH.GIMMICK;
  const PERSONS = 2;

  // ---------- 乱数（xorshift32）。状態は数値1つの配列で持ち、系統ごとに分ける ----------
  function makeRng(seed, stream) {
    // 近い種でも似た並びにならないよう、かき混ぜてから使う
    let x = (seed ^ Math.imul(stream + 1, 0x9E3779B9)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
    return [x || 1];
  }
  function randInt(rng, n) {
    let x = rng[0];
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rng[0] = x;
    return x % n;
  }
  function shuffle(rng, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(rng, i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // ---------- 試合の作成 ----------
  function createMatch(config) {
    const coop = config.mode === C.MODE_COOP;
    const seed = config.seed >>> 0;
    const s = {
      mode: coop ? C.MODE_COOP : C.MODE_VERSUS,
      tick: 0,
      result: C.PLAYING,
      towns: [],
      persons: [],
      flying: [],                          // 町から町（協力では親玉）へ飛んでいる雲
      ballRng: [], balls: [],              // 玉の順番（対戦は共通1本、協力は人ごとに1本）
      cloudRng: makeRng(seed, 0),
      laneBag: [],
      nextCloud: C.FIRST_CLOUD,
      nextId: 1,
      bossHp: 0,
      nextAngry: 0                         // 0＝まだ怒っていない
    };
    if (coop) setupBoss(s, config, seed);  // 協力だけの項目（対戦の state の形は試作のまま）
    const towns = coop ? 1 : 2;
    for (let t = 0; t < towns; t++) s.towns.push(makeTown(coop));
    for (let q = 0; q < (coop ? PERSONS : 1); q++) {
      s.ballRng.push(makeRng(seed, 1 + q));
      s.balls.push([]);
    }
    for (let p = 0; p < PERSONS; p++) {
      s.persons.push({ town: coop ? 0 : p, queue: coop ? p : 0, pos: 0, reload: 0, latch: 0 });
      ensureBalls(s, p);
    }
    return s;
  }

  function makeTown(coop) {
    const tubes = [];
    for (let i = 0; i < C.LANES; i++) tubes.push(coop ? { color: 0, level: 0, by: -1, at: -999 } : { color: 0, level: 0, by: -1 });  // by・at＝最後に入れた人と tick
    return { lives: C.LIVES, tubes: tubes, clouds: [], sent: 0, rally: 0, bestShot: 0 };
  }

  // 手元の3つ先まで玉を用意する（自分が何番目かだけを人が持つ）
  function ensureBalls(s, p) {
    const q = s.persons[p].queue;
    while (s.balls[q].length < s.persons[p].pos + 3) {
      const bag = [];
      for (let c = 1; c <= C.COLORS; c++) for (let k = 0; k < C.BAG_EACH; k++) bag.push(c);
      shuffle(s.ballRng[q], bag);
      for (let i = 0; i < bag.length; i++) s.balls[q].push(bag[i]);
    }
  }
  // ahead 0＝今の玉、1＝次、2＝その次
  function ballOf(s, p, ahead) {
    const pr = s.persons[p];
    return s.balls[pr.queue][pr.pos + ahead];
  }

  // ---------- 協力の親玉 ----------
  function stageOf(s) { return STAGES[s.stage]; }
  function setupBoss(s, config, seed) {
    s.stage = Math.max(0, Math.min(STAGES.length - 1, config.stage | 0));
    s.guard = config.guard === undefined ? C.GUARD_LOCAL : config.guard;
    s.bossRng = makeRng(seed, 3);          // 雲・玉の乱数には触らない
    s.bossMax = s.bossHp = stageOf(s).hp;
    s.boss = {
      gimmick: G.NONE, phase: 0, startAt: 0,        // phase・startAt＝総大将の姿と、次の仕掛けが始まる tick
      at: 0,                                        // 次に動く・着替える・雷が落ちる tick
      lane: -1, nextLane: -1, color: 0, nextColor: 0,
      strikeLane: -1,                               // 雷にねらわれた筒
      lamp0: 0, lamp1: 0, openUntil: 0              // 提灯が消える tick、傘が閉じている終わりの tick
    };
    const g = stageOf(s).gimmick;
    startGimmick(s, g === G.GENERAL ? TH.PHASE_GIMMICKS[0] : g);
  }
  function startGimmick(s, g) {
    const b = s.boss, R = stageOf(s).rule;
    b.gimmick = g; b.startAt = 0;
    if (g === G.LANE) { b.lane = randInt(s.bossRng, C.LANES); b.at = s.tick + R.LANE_EVERY; }
    else if (g === G.COLOR) { b.color = 1 + randInt(s.bossRng, C.COLORS); b.at = s.tick + R.COLOR_EVERY; }
    else if (g === G.STRIKE) b.at = s.tick + R.STRIKE_FIRST;
  }
  function stopGimmick(s) {
    const b = s.boss;
    b.gimmick = G.NONE; b.at = 0; b.lane = b.nextLane = b.strikeLane = -1; b.color = b.nextColor = 0;
    b.lamp0 = b.lamp1 = b.openUntil = 0;
  }
  // ②' 仕掛けを進める
  function stepBoss(s, events) {
    const b = s.boss, R = stageOf(s).rule;
    if (s.bossHp <= 0) return;
    if (stageOf(s).gimmick === G.GENERAL) stepPhase(s, R, events);
    if (b.gimmick === G.LANE) stepLane(s, b, R, events);
    else if (b.gimmick === G.COLOR) stepColor(s, b, R, events);
    else if (b.gimmick === G.STRIKE) stepStrike(s, b, R, events);
    else if (b.gimmick === G.UMBRELLA) stepUmbrella(s, b, events);
  }
  function stepPhase(s, R, events) {
    const b = s.boss, now = s.bossHp * 3 > s.bossMax * 2 ? 0 : s.bossHp * 3 > s.bossMax ? 1 : 2;
    if (now > b.phase) {                             // 回復しても前の姿には戻らない
      b.phase = now;
      stopGimmick(s);
      b.startAt = s.tick + R.PHASE_REST;
      events.push({ type: 'bossPhase', n: now });
    }
    if (b.startAt && s.tick >= b.startAt) startGimmick(s, TH.PHASE_GIMMICKS[b.phase]);
  }
  // 直前と同じものを選ばない（from から n 個の中で）
  function pickOther(rng, n, prev) { return (prev + 1 + randInt(rng, n - 1)) % n; }
  function stepLane(s, b, R, events) {
    if (b.nextLane < 0 && s.tick >= b.at - R.LANE_WARN) b.nextLane = pickOther(s.bossRng, C.LANES, b.lane);
    if (s.tick < b.at) return;
    b.lane = b.nextLane; b.nextLane = -1; b.at = s.tick + R.LANE_EVERY;
    events.push({ type: 'bossMove', lane: b.lane });
  }
  function stepColor(s, b, R, events) {
    if (!b.nextColor && s.tick >= b.at - R.COLOR_WARN) b.nextColor = 1 + pickOther(s.bossRng, C.COLORS, b.color - 1);
    if (s.tick < b.at) return;
    b.color = b.nextColor; b.nextColor = 0; b.at = s.tick + R.COLOR_EVERY;
    events.push({ type: 'bossDress', color: b.color });
  }
  function stepStrike(s, b, R, events) {
    if (s.tick === b.at - R.STRIKE_WARN) {
      b.strikeLane = strikeTarget(s);
      if (b.strikeLane >= 0) events.push({ type: 'strikeWarn', lane: b.strikeLane });
    }
    if (s.tick < b.at) return;
    b.at = s.tick + R.STRIKE_EVERY;
    if (b.strikeLane < 0) return;
    const tube = s.towns[0].tubes[b.strikeLane], hit = tube.level >= 2 ? 1 : 0;
    events.push({ type: 'strike', lane: b.strikeLane, hit: hit });
    b.strikeLane = -1;
    if (!hit) return;
    tube.color = 0; tube.level = 0; tube.by = -1;
    s.bossHp = Math.min(s.bossMax, s.bossHp + R.STRIKE_HEAL);
  }
  // 2段階以上で、いちばん育った筒（同じなら乱数）。なければ -1
  function strikeTarget(s) {
    const tubes = s.towns[0].tubes;
    let best = -1, ties = 1;
    for (let l = 0; l < C.LANES; l++) {
      if (tubes[l].level < 2) continue;
      if (best < 0 || tubes[l].level > tubes[best].level) { best = l; ties = 1; }
      else if (tubes[l].level === tubes[best].level && randInt(s.bossRng, ++ties) === 0) best = l;
    }
    return best;
  }
  function stepUmbrella(s, b, events) {
    if (b.lamp0 && s.tick >= b.lamp0) b.lamp0 = 0;
    if (b.lamp1 && s.tick >= b.lamp1) b.lamp1 = 0;
    if (b.openUntil && s.tick >= b.openUntil) { b.openUntil = 0; events.push({ type: 'shieldClose' }); }
  }
  // 大玉を打ったら提灯がともる。2人ぶんともれば傘が閉じる（＝攻撃が効く）
  function lightLamp(s, p, events) {
    const b = s.boss, R = stageOf(s).rule;
    if (b.gimmick !== G.UMBRELLA || b.openUntil) return;
    if (p) b.lamp1 = s.tick + R.LAMP; else b.lamp0 = s.tick + R.LAMP;
    events.push({ type: 'lamp', person: p });
    if (!b.lamp0 || !b.lamp1) return;
    b.lamp0 = b.lamp1 = 0;
    b.openUntil = s.tick + R.OPEN;
    events.push({ type: 'shieldOpen' });
  }
  function shielded(s) { return s.boss.gimmick === G.UMBRELLA && !s.boss.openUntil; }
  // 打った瞬間の、親玉への効き目（1か2）
  function shotMul(s, lane, color) {
    const b = s.boss;
    return (b.gimmick === G.LANE && b.lane === lane) || (b.gimmick === G.COLOR && b.color === color) ? stageOf(s).rule.MUL : 1;
  }

  // ---------- 難易度 ----------
  // 表を引くときの時刻。協力は面ごとに「時間の先取り」をする（対戦は必ずそのまま）
  function clockOf(s) { return s.mode === C.MODE_COOP ? s.tick + stageOf(s).lead : s.tick; }
  function waveAt(tick) {
    let w = C.WAVES[0];
    for (let i = 1; i < C.WAVES.length; i++) if (tick >= C.WAVES[i].from) w = C.WAVES[i];
    return w;
  }
  function intervalAt(tick) {
    const base = waveAt(tick).interval;
    if (tick < C.STORM_FROM) return base;
    return Math.max(C.STORM_MIN, base - C.STORM_CUT * Math.floor((tick - C.STORM_FROM) / C.STORM_STEP));
  }
  function rollHp(s) {
    const table = waveAt(clockOf(s)).hp;
    let r = randInt(s.cloudRng, 100);
    for (let i = 0; i < table.length; i++) {
      if (r < table[i][1]) return table[i][0];
      r -= table[i][1];
    }
    return table[table.length - 1][0];
  }

  // ---------- 雲 ----------
  function addCloud(s, town, lane, hp, hops) {
    const cloud = {
      id: s.nextId++, lane: lane, hp: hp, hp0: hp,   // hp0＝現れたときの厚さ
      y: 0, vy: C.LANE_LENGTH / waveAt(clockOf(s)).fall,
      hops: hops, warned: 0, black: 0                          // hops＝町を渡った回数
    };
    s.towns[town].clouds.push(cloud);
    return cloud;
  }

  // ① 飛んでいた雲が届く
  function landFlying(s, events) {
    const rest = [];
    for (let i = 0; i < s.flying.length; i++) {
      const f = s.flying[i];
      if (f.arrive > s.tick) { rest.push(f); continue; }
      if (s.mode === C.MODE_COOP) {
        const blocked = shielded(s), mul = f.mul || 1, damage = blocked ? 0 : f.hp * mul;
        s.bossHp = Math.max(0, s.bossHp - damage);
        events.push({ type: 'bossHit', damage: damage, mul: mul, blocked: blocked ? 1 : 0, lane: f.lane });
        if (!s.nextAngry && s.bossHp * 2 <= s.bossMax && s.bossHp > 0) {
          s.nextAngry = s.tick + C.ANGRY_FIRST;
          events.push({ type: 'bossAngry' });
        }
      } else {
        const c = addCloud(s, f.to, f.lane, f.hp, f.hops);
        events.push({ type: 'arrive', town: f.to, lane: f.lane, id: c.id, hops: f.hops });
      }
    }
    s.flying = rest;
  }

  // ② 自然の雲（2つの町に同じ雲）と、親玉の黒い雲
  function spawnClouds(s, events) {
    if (s.tick >= s.nextCloud) {
      if (s.laneBag.length === 0) s.laneBag = shuffle(s.cloudRng, [0, 1, 2, 3]);
      const lane = s.laneBag.shift();
      let hp = rollHp(s);
      if (s.mode === C.MODE_COOP) {
        hp = Math.floor((hp * stageOf(s).hpNum * 2 + C.COOP_HP_DEN) / (C.COOP_HP_DEN * 2));  // 四捨五入
        hp = Math.min(C.COOP_HP_MAX, Math.max(1, hp));
      }
      for (let t = 0; t < s.towns.length; t++) addCloud(s, t, lane, hp, 0);
      s.nextCloud = s.tick + intervalAt(clockOf(s));
    }
    if (s.nextAngry && s.tick >= s.nextAngry && s.bossHp > 0) {
      const lane = randInt(s.cloudRng, C.LANES);
      addCloud(s, 0, lane, C.ANGRY_HP, 0).black = 1;
      events.push({ type: 'blackCloud', lane: lane });
      s.nextAngry = s.tick + stageOf(s).black;
    }
  }

  // ⑤⑥ 雲を下ろし、着いたら雨
  function moveClouds(s, events) {
    for (let t = 0; t < s.towns.length; t++) {
      const town = s.towns[t], rest = [];
      for (let i = 0; i < town.clouds.length; i++) {
        const c = town.clouds[i];
        c.y += c.vy;
        if (c.y >= C.LANE_LENGTH) {
          town.lives = Math.max(0, town.lives - 1);
          events.push({ type: 'rain', town: t, lane: c.lane, lives: town.lives });
          continue;
        }
        if (!c.warned && c.y >= C.DANGER_Y) {
          c.warned = 1;
          events.push({ type: 'danger', town: t, lane: c.lane });
        }
        rest.push(c);
      }
      town.clouds = rest;
    }
  }

  // ---------- 玉を入れる・打ち上げる ----------
  // ある列に威力 power で撃つと、どの雲がどうなるか（state は変えない）
  function planShot(town, lane, power) {
    const order = town.clouds.filter(function (c) { return c.lane === lane; });
    order.sort(function (a, b) { return b.y - a.y || a.id - b.id; });   // 下から。同じ高さなら先に出たほう
    const hits = [];
    for (let i = 0; i < order.length && power > 0; i++) {
      const c = order[i];
      const dmg = Math.min(power, c.hp);
      power -= dmg;
      hits.push({ id: c.id, dmg: dmg, killed: dmg === c.hp ? 1 : 0, hp0: c.hp0, y: c.y });
    }
    return { hits: hits, waste: power };
  }

  function preview(s, p, lane) {
    const town = s.towns[s.persons[p].town];
    const tube = town.tubes[lane];
    const color = ballOf(s, p, 0);
    if (tube.level === 0) return { kind: 'new', color: color, level: 1, send: 0, hits: [], waste: 0 };
    if (tube.color === color && tube.level < C.MAX_LEVEL) {
      return { kind: 'grow', color: color, level: tube.level + 1, send: 0, hits: [], waste: 0 };
    }
    const shot = planShot(town, lane, C.POWER[tube.level]);
    return {
      kind: 'fire', color: tube.color, level: tube.level,
      send: tube.level >= C.SEND_LEVEL ? 1 : 0, hits: shot.hits, waste: shot.waste
    };
  }

  function putBall(s, p, lane, events) {
    const pr = s.persons[p], townNo = pr.town, town = s.towns[townNo], tube = town.tubes[lane];
    const color = ballOf(s, p, 0);
    const plan = preview(s, p, lane);
    if (plan.kind === 'fire') {
      fire(s, p, lane, plan, events);
      if (s.mode === C.MODE_COOP && plan.level >= C.SEND_LEVEL) lightLamp(s, p, events);
      tube.color = color; tube.level = 1;
    } else {
      tube.color = color; tube.level = plan.level;
    }
    tube.by = p;
    if (s.mode === C.MODE_COOP) tube.at = s.tick;
    pr.pos++;
    pr.reload = C.RELOAD;
    pr.latch = 0;
    ensureBalls(s, p);
    events.push({ type: 'put', person: p, town: townNo, lane: lane, color: color, level: tube.level });
  }

  function fire(s, p, lane, plan, events) {
    const townNo = s.persons[p].town, town = s.towns[townNo], tube = town.tubes[lane];
    let total = 0;
    for (let i = 0; i < plan.hits.length; i++) {
      const h = plan.hits[i];
      const at = town.clouds.findIndex(function (c) { return c.id === h.id; });
      const c = town.clouds[at];
      c.hp -= h.dmg;
      total += h.dmg;
      if (!h.killed) continue;
      town.clouds.splice(at, 1);
      if (plan.send) sendCloud(s, townNo, lane, c, plan.color);
    }
    town.bestShot = Math.max(town.bestShot, total);
    const oops = s.mode === C.MODE_COOP && plan.level < C.SEND_LEVEL && tube.by >= 0 && tube.by !== p ? 1 : 0;
    events.push({
      type: 'fire', person: p, town: townNo, lane: lane, color: plan.color, level: plan.level,
      send: plan.send, hits: plan.hits, oops: oops
    });
  }

  function sendCloud(s, townNo, lane, cloud, color) {
    const coop = s.mode === C.MODE_COOP;
    const town = s.towns[townNo];
    const hops = cloud.hops + 1;
    town.sent++;
    town.rally = Math.max(town.rally, hops);
    const f = {
      from: townNo, to: coop ? 0 : 1 - townNo, lane: lane, y: cloud.y,
      hp: coop ? cloud.hp0 : Math.min(C.HP_MAX, cloud.hp0 + C.SEND_ADD),
      hops: hops, start: s.tick, arrive: s.tick + C.SEND_TICKS
    };
    if (coop) f.mul = shotMul(s, lane, color);
    s.flying.push(f);
  }

  // ③④ 入力
  function applyInput(s, p, input, events) {
    const pr = s.persons[p];
    if (pr.reload > 0) pr.reload--;
    const want = input >= 1 && input <= C.LANES ? input : 0;
    if (pr.reload > 0) {
      if (want && pr.reload <= C.LATCH) pr.latch = want;   // 先行入力（最後の1つだけ）
      return;
    }
    const lane = want || pr.latch;
    if (!lane) return;
    if (s.mode === C.MODE_COOP && guarded(s, p, lane - 1)) {   // 相棒が入れたばかり → 跳ね返る（玉も待ち時間も減らない）
      pr.latch = 0;
      events.push({ type: 'bump', person: p, town: pr.town, lane: lane - 1 });
      return;
    }
    putBall(s, p, lane - 1, events);
  }
  // 筒のゆずり合い（協力だけ）：もう1人が guard tick 以内に入れた筒には入れられない
  function guarded(s, p, lane) {
    const tube = s.towns[s.persons[p].town].tubes[lane];
    return tube.by >= 0 && tube.by !== p && s.tick - tube.at < s.guard;
  }

  // ⑦ 勝敗
  function judge(s, events) {
    if (s.mode === C.MODE_COOP) {
      if (s.bossHp <= 0) s.result = C.COOP_WIN;            // 同時なら勝ち
      else if (s.towns[0].lives <= 0) s.result = C.COOP_LOSE;
    } else {
      const a = s.towns[0].lives <= 0, b = s.towns[1].lives <= 0;
      if (a && b) s.result = C.DRAW;
      else if (b) s.result = C.WIN_P1;
      else if (a) s.result = C.WIN_P2;
    }
    if (s.result !== C.PLAYING) events.push({ type: 'over', result: s.result });
  }

  function step(s, inputs, events) {
    events = events || [];
    if (s.result !== C.PLAYING) return;
    s.tick++;
    landFlying(s, events);
    spawnClouds(s, events);
    const coop = s.mode === C.MODE_COOP;
    if (coop) stepBoss(s, events);
    const first = coop ? s.tick % 2 : 0;           // 協力は1tickごとに、先に処理する人を入れ替える
    for (let i = 0; i < PERSONS; i++) { const p = i ^ first; applyInput(s, p, inputs[p] | 0, events); }
    moveClouds(s, events);
    judge(s, events);
  }

  function serialize(s) { return JSON.stringify(s); }
  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }
  function copyStateInto(dst, src) {               // dst の中身を src と同じにする
    Object.keys(dst).forEach(function (k) { delete dst[k]; });
    return Object.assign(dst, cloneState(src));
  }
  function hashState(s) {                          // FNV-1a（32bit）
    const str = serialize(s);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  // ---------- 通信で届いた state の検査（形・型・範囲。1つでも違えば null）----------
  function int(lo, hi) { return function (v) { return Number.isInteger(v) && v >= lo && v <= hi; }; }
  function num(lo, hi) { return function (v) { return typeof v === 'number' && v >= lo && v <= hi; }; }
  function list(f, min, max) { return function (v) { return Array.isArray(v) && v.length >= min && v.length <= max && v.every(f); }; }
  function shape(q) {
    const keys = Object.keys(q);
    return function (v) {
      return v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length &&
        keys.every(function (k) { return Object.prototype.hasOwnProperty.call(v, k) && q[k](v[k]); });
    };
  }
  const BIG = 1e7, U32 = 4294967295, TICK_T = int(0, BIG), LANE_T = int(0, C.LANES - 1), MAYBE_LANE = int(-1, C.LANES - 1), COLOR_T = int(0, C.COLORS), HP_T = int(0, 99);
  const RNG_T = list(int(1, U32), 1, 1), CLOUDS_MAX = 64, BALLS_MAX = 5000;
  function checkerOf(coop) {
    const tube = { color: COLOR_T, level: int(0, C.MAX_LEVEL), by: int(-1, 1) };
    if (coop) tube.at = int(-999, BIG);
    const cloud = shape({ id: int(1, BIG), lane: LANE_T, hp: HP_T, hp0: HP_T, y: num(0, C.LANE_LENGTH * 2), vy: num(0, C.LANE_LENGTH), hops: int(0, 9999), warned: int(0, 1), black: int(0, 1) });
    const fly = { from: int(0, 1), to: int(0, coop ? 0 : 1), lane: LANE_T, y: num(0, C.LANE_LENGTH * 2), hp: HP_T, hops: int(0, 9999), start: TICK_T, arrive: TICK_T };
    if (coop) fly.mul = int(1, 9);
    const q = {
      mode: int(coop ? C.MODE_COOP : C.MODE_VERSUS, coop ? C.MODE_COOP : C.MODE_VERSUS), tick: TICK_T, result: int(0, 3),
      towns: list(shape({ lives: int(0, C.LIVES), tubes: list(shape(tube), C.LANES, C.LANES), clouds: list(cloud, 0, CLOUDS_MAX), sent: int(0, 99999), rally: int(0, 9999), bestShot: int(0, 99) }), coop ? 1 : 2, coop ? 1 : 2),
      persons: list(shape({ town: int(0, coop ? 0 : 1), queue: int(0, coop ? 1 : 0), pos: int(0, BALLS_MAX), reload: int(0, C.RELOAD), latch: int(0, C.LANES) }), PERSONS, PERSONS),
      flying: list(shape(fly), 0, CLOUDS_MAX),
      ballRng: list(RNG_T, coop ? 2 : 1, coop ? 2 : 1), balls: list(list(int(1, C.COLORS), 3, BALLS_MAX), coop ? 2 : 1, coop ? 2 : 1),
      cloudRng: RNG_T, laneBag: list(LANE_T, 0, C.LANES), nextCloud: TICK_T, nextId: int(1, BIG), bossHp: int(0, 9999), nextAngry: TICK_T
    };
    if (coop) Object.assign(q, {
      stage: int(0, STAGES.length - 1), guard: int(0, 120), bossRng: RNG_T, bossMax: int(1, 9999),
      boss: shape({ gimmick: int(0, 9), phase: int(0, 2), startAt: TICK_T, at: TICK_T, lane: MAYBE_LANE, nextLane: MAYBE_LANE, color: COLOR_T, nextColor: COLOR_T, strikeLane: MAYBE_LANE, lamp0: TICK_T, lamp1: TICK_T, openUntil: TICK_T })
    });
    return shape(q);
  }
  const checkers = {};
  function deserializeState(v, mode) {
    const ok = checkers[mode] || (checkers[mode] = checkerOf(mode === C.MODE_COOP));
    if (!ok(v)) return null;
    // 手元の玉が必ずあること（無いと先の計算が壊れる）
    if (!v.persons.every(function (p) { return v.balls[p.queue].length >= p.pos + 3; })) return null;
    return cloneState(v);
  }

  // ルールの指紋：決まった入力を流した結果の hash。対戦と協力の全部の面をまとめる（版の違いを見つける）
  const FP_TICKS = 600, FP_SEED = 20261211;
  function fingerprint() {
    let h = 0x811c9dc5;
    for (let g = -1; g < STAGES.length; g++) {
      const s = createMatch({ mode: g < 0 ? C.MODE_VERSUS : C.MODE_COOP, seed: FP_SEED, stage: Math.max(0, g), guard: C.GUARD_ONLINE }), rng = makeRng(FP_SEED, 900 + g), inp = [0, 0];
      for (let i = 0; i < FP_TICKS && !s.result; i++) {
        for (let p = 0; p < PERSONS; p++) inp[p] = randInt(rng, 30) === 0 ? 1 + randInt(rng, C.LANES) : 0;
        step(s, inp, []);
      }
      h = Math.imul(h ^ hashState(s), 0x01000193) >>> 0;
    }
    const table = JSON.stringify([STAGES, C]);      // 600 tick では出てこない数値の違いも見つける
    for (let i = 0; i < table.length; i++) { h ^= table.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  TH.Sim = {
    deserializeState: deserializeState, fingerprint: fingerprint,
    createMatch: createMatch, step: step, preview: preview, ballOf: ballOf,
    waveAt: waveAt, intervalAt: intervalAt, planShot: planShot,
    makeRng: makeRng, randInt: randInt, addCloud: addCloud,
    stageOf: stageOf, shotMul: shotMul, shielded: shielded, guarded: guarded,
    cloneState: cloneState, copyStateInto: copyStateInto, serialize: serialize, hashState: hashState
  };
})(typeof window !== 'undefined' ? window : globalThis);
