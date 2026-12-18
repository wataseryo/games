/*
 * cpu.js — CPU。人間と同じ入力（0〜4）だけを返す。sim の外側にあり、自分の乱数を使う。
 *
 * 考え方: 手元に見えている玉（今・次・その次）だけを使い、入れ方を数手先まで全部ためして、
 * いちばん良い形になる筒に入れる。何手先まで読むかと、でたらめの割合が強さの差になる。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};
  const C = TH.C, Sim = TH.Sim;

  // 形の良し悪しの重み
  const W = {
    THREAT_BASE: 0.5,               // 雲の厚さ1あたりの怖さ（上にあるとき）
    THREAT_LOW: 3.5,                // 下まで来たときに増える怖さ（進み具合の2乗に掛かる）
    RAIN: 30,                       // お客さん1組が帰る
    TUBE: [0, 0.3, 1.6, 4.5, 6.5],  // 育った花火の値打ち（段階ごと）
    TUBE_IDLE: 0.7,                 // 雲のない列の花火は少し割り引く
    SEND: 3, SEND_HP: 1.2           // 雲を送る／その厚さ1あたり
  };
  const TIE_EPS = 1e-9;
  const ONES = [1, 1, 1, 1];
  // 考え方の味付け。NEUTRAL なら試作とまったく同じ計算になる（1 を掛け、0 を引くだけ）
  const NEUTRAL = {
    w: W,
    laneTube: ONES, laneThreat: ONES,   // 列ごとの、花火の値打ち・雲の怖さの倍率
    hopBoost: 1,                        // 渡ってきた雲の怖さと、送り返す得点の倍率
    holdBig: 0,                         // 3段階以上を打つときに引く点（その列に危ない雲があれば引かない）
    colorTube: ONES,                    // 協力：色（添字＝色番号）ごとの、花火の値打ちの倍率
    laneSend: ONES, colorSend: ONES     // 協力：列・色（添字＝色番号）ごとの、雲を飛ばす得点の倍率
  };
  function tuneOf(style) {
    const t = Object.assign({}, NEUTRAL, style);
    t.w = Object.assign({}, W, style && style.w);
    return t;
  }

  // 自分の町だけを写した、先読み用の軽い模型
  function makeModel(s, p) {
    const town = s.towns[s.persons[p].town];
    return {
      tubes: town.tubes.map(function (t) { return { color: t.color, level: t.level }; }),
      clouds: town.clouds.map(copyCloud),
      gain: 0
    };
  }
  function copyCloud(c) { return { id: c.id, lane: c.lane, hp: c.hp, hp0: c.hp0, y: c.y, vy: c.vy, hops: c.hops }; }
  function copyModel(m) {
    return {
      tubes: m.tubes.map(function (t) { return { color: t.color, level: t.level }; }),
      clouds: m.clouds.map(copyCloud), gain: m.gain
    };
  }

  function place(m, lane, color, T) {
    const tube = m.tubes[lane];
    if (tube.level > 0 && (tube.color !== color || tube.level === C.MAX_LEVEL)) {
      const send = tube.level >= C.SEND_LEVEL;
      if (send && T.holdBig && !hasDanger(m, lane)) m.gain -= T.holdBig;
      const hits = Sim.planShot(m, lane, C.POWER[tube.level]).hits;
      for (let i = 0; i < hits.length; i++) {
        const at = m.clouds.findIndex(function (c) { return c.id === hits[i].id; });
        m.clouds[at].hp -= hits[i].dmg;
        if (!hits[i].killed) continue;
        if (send) m.gain += (T.w.SEND + T.w.SEND_HP * hits[i].hp0) * (m.clouds[at].hops > 0 ? T.hopBoost : 1) * T.laneSend[lane] * T.colorSend[tube.color];
        m.clouds.splice(at, 1);
      }
      tube.level = 0;
    }
    tube.color = color;
    tube.level++;
  }

  function hasDanger(m, lane) {
    return m.clouds.some(function (c) { return c.lane === lane && c.y >= C.DANGER_Y; });
  }

  function passTime(m, ticks, T) {
    for (let i = m.clouds.length - 1; i >= 0; i--) {
      const c = m.clouds[i];
      c.y += c.vy * ticks;
      if (c.y >= C.LANE_LENGTH) { m.gain -= T.w.RAIN; m.clouds.splice(i, 1); }
    }
  }

  function evaluate(m, T) {
    const w = T.w;
    let v = m.gain;
    const busy = [false, false, false, false];
    for (let i = 0; i < m.clouds.length; i++) {
      const c = m.clouds[i], low = c.y / C.LANE_LENGTH;
      v -= c.hp * (w.THREAT_BASE + w.THREAT_LOW * low * low) * T.laneThreat[c.lane] * (c.hops > 0 ? T.hopBoost : 1);
      busy[c.lane] = true;
    }
    for (let l = 0; l < C.LANES; l++) v += w.TUBE[m.tubes[l].level] * (busy[l] ? 1 : w.TUBE_IDLE) * T.laneTube[l] * T.colorTube[m.tubes[l].color];
    return v;
  }

  // depth 手先まで全部ためした時の、いちばん良い値
  function search(m, balls, at, depth, gap, T) {
    if (at >= depth) return evaluate(m, T);
    let best = -Infinity;
    for (let lane = 0; lane < C.LANES; lane++) {
      const n = copyModel(m);
      place(n, lane, balls[at], T);
      passTime(n, gap, T);
      const v = search(n, balls, at + 1, depth, gap, T);
      if (v > best) best = v;
    }
    return best;
  }

  // T＝味付け（省略すると試作のまま）、bonus(lane)＝最初の一手への加点（協力の合図用）
  function bestLane(s, p, rng, depth, gap, T, bonus) {
    T = T || NEUTRAL;
    const balls = [0, 1, 2].map(function (i) { return Sim.ballOf(s, p, i); });
    const base = makeModel(s, p);
    let best = 0, bestScore = -Infinity, ties = 1;
    for (let lane = 0; lane < C.LANES; lane++) {
      const m = copyModel(base);
      place(m, lane, balls[0], T);
      passTime(m, gap, T);
      const sc = search(m, balls, 1, depth, gap, T) + (bonus ? bonus(lane) : 0);
      if (sc > bestScore + TIE_EPS) { best = lane; bestScore = sc; ties = 1; }
      else if (sc > bestScore - TIE_EPS && Sim.randInt(rng, ++ties) === 0) best = lane;  // 同点は公平に
    }
    return best;
  }

  // 入力源を作る。poll(state) を毎 tick 呼ぶ
  function create(levelNo, person, seed) {
    const lv = C.CPU[levelNo];
    const rng = Sim.makeRng(seed >>> 0, 100 + person);
    let wait = lv.interval;
    return {
      poll: function (s) {
        if (--wait > 0) return 0;
        wait = lv.interval;
        if (Sim.randInt(rng, 100) < lv.noise) return 1 + Sim.randInt(rng, C.LANES);
        return 1 + bestLane(s, person, rng, lv.depth, lv.interval);
      }
    };
  }

  // ---------- 花火めぐりの花火師（癖は towns.js の style）----------
  const COPY_WAIT_SELF = 180;   // まねっこ：相手がこれだけ入れなければ、自力で打つ

  // 試合の時間に合った段取りを選ぶ。phases: { cycle?, list: [{ from, mood, ...上書き }] }
  function phaseAt(style, tick) {
    if (!style.phases) return style;
    const t = style.phases.cycle ? tick % style.phases.cycle : tick, list = style.phases.list;
    let now = list[0];
    for (let i = 1; i < list.length; i++) if (t >= list[i].from) now = list[i];
    return now;
  }
  // 相手の打つ速さに合わせる（千輪の都）。直近 PACE_KEEP 回の平均 × mul + add を、自分の間隔にする
  const PACE_KEEP = 8;
  function createPace(q, foe, first) {
    const gaps = [];
    let pos = 0, at = 0, interval = first;
    return function (s) {
      const now = s.persons[foe].pos;
      if (now > pos) {
        if (pos > 0) { gaps.push(s.tick - at); if (gaps.length > PACE_KEEP) gaps.shift(); }
        pos = now; at = s.tick;
        if (gaps.length) interval = Math.round(Math.max(q.min, Math.min(q.max, gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length * q.mul + q.add)));
      }
      return interval;
    };
  }
  function createStyle(style, person, seed) {
    if (style.copy) return createCopycat(style, person, seed);
    const rng = Sim.makeRng(seed >>> 0, 100 + person);
    const plans = new Map();                 // 段取り → 味付け
    function planOf(tick) {
      const ph = phaseAt(style, tick);
      if (!plans.has(ph)) { const lv = Object.assign({}, style, ph); plans.set(ph, { lv: lv, tune: tuneOf(lv) }); }
      return plans.get(ph);
    }
    const pace = style.pace ? createPace(style.pace, 1 - person, style.interval) : null;
    let wait = planOf(0).lv.interval;
    return {
      poll: function (s) {
        const now = planOf(s.tick), lv = now.lv, interval = pace ? pace(s) : lv.interval;
        wait = Math.min(wait, interval);     // 急に速くなったら、待ちも縮める
        if (--wait > 0) return 0;
        wait = interval;
        if (Sim.randInt(rng, 100) < lv.noise) return 1 + Sim.randInt(rng, C.LANES);
        return 1 + bestLane(s, person, rng, lv.depth, lv.interval, now.tune);
      },
      mood: function (s) { return phaseAt(style, s.tick).mood || 'calm'; }
    };
  }

  // まねっこ：相手の n 番目の玉の列を、自分の n 番目に使う（対戦では玉の順番が2人とも同じ）
  function createCopycat(style, person, seed) {
    const rng = Sim.makeRng(seed >>> 0, 100 + person), foe = 1 - person;
    const log = [];                          // 添字＝相手の玉の番号、中身＝{ lane, tick }
    let seen = null, seenPos = 0, foeTick = 0, wait = 0;
    const tune = tuneOf(style);
    function watch(s) {
      const tubes = s.towns[s.persons[foe].town].tubes, pos = s.persons[foe].pos;
      if (seen && pos > seenPos) {
        for (let l = 0; l < C.LANES; l++) if (tubes[l].color !== seen[l * 2] || tubes[l].level !== seen[l * 2 + 1]) log[seenPos] = { lane: l, tick: s.tick };
        seenPos = pos; foeTick = s.tick;
      }
      seen = [];
      for (let l = 0; l < C.LANES; l++) seen.push(tubes[l].color, tubes[l].level);
    }
    return {
      poll: function (s) {
        watch(s);
        if (wait > 0) wait--;
        const me = s.persons[person], memo = log[me.pos];
        if (me.reload > 1) return 0;
        if (memo) {                          // 追い越していたら memo は無いので、その番号は自然に飛ばされる
          if (s.tick - memo.tick < style.copy.delay) return 0;
          const own = Sim.randInt(rng, 100);
          if (own < style.copy.noise) return 1 + Sim.randInt(rng, C.LANES);
          const pinch = s.towns[s.persons[person].town].clouds.some(function (c) { return c.y >= style.copy.pinchY; });
          if (pinch && own < style.copy.noise + style.copy.self) return 1 + bestLane(s, person, rng, style.depth, style.interval, tune);
          return 1 + memo.lane;
        }
        if (wait > 0 || s.tick - foeTick < COPY_WAIT_SELF) return 0;
        wait = style.interval;
        if (Sim.randInt(rng, 100) < style.noise) return 1 + Sim.randInt(rng, C.LANES);
        return 1 + bestLane(s, person, rng, style.depth, style.interval, tune);
      },
      mood: function () { return 'calm'; },
      copied: function (n) { return log[n] ? log[n].lane : -1; }   // 確認用
    };
  }

  // ---------- 協力の相棒（仕掛けを知っている）----------
  const PARTNER = { interval: 62, noise: 5, depth: 3 };   // 相棒の腕前（ふつうとつよいの間）
  const COOP_STRIKE = 30, COOP_HOLD = 9, COOP_SYNC = 40, COOP_AIM = 1.35;
  // その面の仕掛けに合わせた最善手
  function coopLane(s, p, rng, depth, gap) {
    const b = s.boss, g = b.gimmick, G = TH.GIMMICK, tubes = s.towns[0].tubes;
    const style = {};
    let bonus = null;
    const fires = function (lane) { return Sim.preview(s, p, lane).kind === 'fire'; };
    const big = function (lane) { return tubes[lane].level >= C.SEND_LEVEL; };
    if (g === G.LANE || g === G.COLOR) {
      const mul = Sim.stageOf(s).rule.MUL, send = ONES.slice(), tube = ONES.slice(), at = g === G.LANE ? b.lane : b.color;
      send[at] = mul; tube[at] = COOP_AIM;
      if (g === G.LANE) { style.laneSend = send; style.laneTube = tube; } else { style.colorSend = send; style.colorTube = tube; }
    } else if (g === G.STRIKE && b.strikeLane >= 0 && tubes[b.strikeLane].level >= 2) {
      bonus = function (lane) { return lane === b.strikeLane && fires(lane) ? COOP_STRIKE : 0; };
    } else if (g === G.UMBRELLA && !b.openUntil) {
      const partnerLit = p ? b.lamp0 : b.lamp1;
      style.holdBig = COOP_HOLD;
      if (partnerLit) bonus = function (lane) { return big(lane) && fires(lane) ? COOP_SYNC : 0; };
      else if (p === 0) bonus = function (lane) { return big(lane) && fires(lane) && partnerCanFollow(s, lane) ? COOP_SYNC : 0; };
    }
    return bestLane(s, p, rng, depth, gap, tuneOf(style), bonus);
  }
  // 自分が lane を打ったあと、相棒が別の大玉を打てるか
  function partnerCanFollow(s, lane) {
    for (let l = 0; l < C.LANES; l++) {
      const pv = Sim.preview(s, 1, l);
      if (l !== lane && pv.kind === 'fire' && pv.level >= C.SEND_LEVEL) return true;
    }
    return false;
  }
  function createPartner(person, seed) {
    const lv = PARTNER, rng = Sim.makeRng(seed >>> 0, 100 + person);
    let wait = lv.interval;
    return {
      poll: function (s) {
        if (--wait > 0) return 0;
        wait = lv.interval;
        if (Sim.randInt(rng, 100) < lv.noise) return 1 + Sim.randInt(rng, C.LANES);
        return 1 + coopLane(s, person, rng, lv.depth, lv.interval);
      }
    };
  }

  TH.Cpu = { create: create, bestLane: bestLane, createStyle: createStyle, createPartner: createPartner, coopLane: coopLane };
})(typeof window !== 'undefined' ? window : globalThis);
