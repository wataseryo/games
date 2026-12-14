/*
 * ひとりで用の CPU 相方「新人バイト・ムラタくん」（design.md 5.3）
 * 頼りないが段取りは知っている後輩。
 * 1. プレイヤーの意思が最優先：いまの入力と動きから「プレイヤーの手の速さ」を読み、それに合う速さで自分の端を動かす。
 *    自分で決めるのは荷物の回し方（角速度）だけ。プレイヤーの手を支点に考えるので、引っぱり合いにならない。
 *    - 段取り（現場の solution）は、プレイヤーの動きと合っているときだけ弱く使う（信頼度 trust 0〜1）。
 *      別の道・逆向き・逆戻りをしはじめたら、すぐ手を引いて素直についていく。
 *    - このまま行くと荷物が壁や花瓶に当たりそうなときだけ、当たりにくい方へ回す。
 *    - 置き場のそばでは、近いほうの向きに荷物をそろえる。
 * 2. せーのの声掛け：持ち上げ区間の手前で「せーの、いきます？」→ 0.6 秒後に押す。
 *    プレイヤーが先に押したら 0.15 秒遅れて（声を掛けている間ならすぐ）ついていく。ゲージが減ると「そろそろ下ろしましょう！」
 * 3. 役割の違う現場：吊り上げでは地上の誘導係（揺れを止める PD 制御、hoist.js）。
 *    プレイヤーが手を離したら（ドアを開けに行ったなど）止まって待つ。
 * 4. わざとのミスは入れない。
 * DOM に触らないので Node のテストからも使う。セリフは c.say に置く（main.js が吹き出しにする）。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P, Ph = FM.Physics;

  // --- ついていき方 ---
  var HAND_GAIN = 4;         // 自分の取っ手とのずれを戻す強さ（離れすぎる前に追いつく）
  var SLIDE_FOLLOW = 10;     // 待っている間、手がこれより離れたら追う（px）
  var HELP_GAIN = 2;         // プレイヤーの腕が伸びているとき、荷物をそちらへ寄せる強さ
  var INPUT_SHARE = 0.6;     // プレイヤーの速さの読み：実際の速さに、押している向きをこの割合で混ぜる
  var TURN_MAX = 2.2;        // 荷物を回す速さの上限（rad/秒）
  // --- 段取り（経路）の使い方 ---
  var SAMPLE = 6;            // 経路を刻む間隔（px）
  var SEARCH_SPAN = 8;       // 近い点を探す範囲（前回から前後の点の数。飛びつかない）
  var RELOCATE_TIME = 0.3;   // 経路から外れているとき、全体から探し直す間隔（秒）
  var POSE_WEIGHT = 0.3;     // 近さの計算での、荷物の姿勢のずれの重み
  var TRUST_DIST = 60, TRUST_ANGLE = 1.4;    // 手と向きのずれがこれ以内なら、同じ道にいるとみなす
  var LOOK_AHEAD = 60, LOOK_AHEAD_BENT = 120;                       // 段取りの何 px 先の向きを目ざすか
  var TRUST_UP = 2, TRUST_DOWN = 8;          // 信頼度の増え方・減り方（1秒あたり）
  var AGREE = 0.4, DISAGREE = -0.2;          // 押している向きと経路の向きの一致（cos）：これ以上で信頼、これ以下で疑う
  var POSE_TURN_GAIN = 4, POSE_TURN_STILL = 0.7;   // 段取りの向きへ回す強さ／プレイヤーが止まっているときの上限（rad/秒）
  var STUCK_SPEED = 25, HELP_AFTER = 0.35;   // 押しても進まない（px/秒以下）・止まっているのがこの秒数続いたら、段取りの向きへ回って助ける
  var LATE_ANGLE = 0.35, LATE_SHARE = 0.2;   // 曲がり角でこれだけ回し遅れたら（rad）、回るほうを優先する。ついていく割合の下限
  var HELP_DIST = 60, HELP_ANGLE = 1.6, HELP_ANGLE_BENT = 2.4;      // ただし、手と向きのずれがこれ以内のときだけ（別の道では口を出さない）
  var HELP_TURN = 0.5;                       // 助けるときの回す速さの上限（ゆっくりなら壁に触れてもキズにならないので、壁よけより優先する）
  // --- 逆向きではまったとき ---
  var BACK_ANGLE = 0.4, BACK_AFTER = 0.8;    // 段取りとこれ以上向きが違うまま（rad）、この秒数動けないでいたら、引き出しにかかる
  var BACK_TIME = 3, BACK_LEN = 130;         // 引き出しを続ける秒数、来た道をどこまで戻るか（px）
  var BACK_PULL = 0.55, BACK_TURN = 0.5, BACK_STRETCH = 36, BACK_YIELD = 0.4;   // 引く強さ、回す速さ、プレイヤーの手がこれより離れたら待つ（px）
  var BACK_SHAKE = 0.2, BACK_SHAKE_RATE = 5; // 引く強さをゆらして、ゆさぶりながら外す
  var BENT = 5;                              // 取っ手の並びが中心からこれ以上それていたら、曲がった荷物とみなす（px の目安）
  // --- 壁よけ ---
  var LOOK_TIMES = [0.12, 0.28];             // 何秒先まで見るか
  var KEEP_TIME = 0.08, KEEP_SHARE = 1;      // 自分の側の角がこの秒数で壁に届くなら、壁へ向かう動きをこの割合だけ抜く
  var SAFE_GAP = 8;                          // これより壁に近づきそうなら、よける（px）
  var PROP_MARGIN = 6;                       // 花瓶・植木鉢は、壁よりこれだけ余分に離す（px）
  var AVOID_TURNS = [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9];   // 試す回し方（rad/秒）
  var AVOID_COST = 0.35;                     // 大きく回すほど損（1 rad/秒 あたり、壁への近さ何 px ぶんか）
  var AVOID_TRUST_COST = 2, AVOID_TRUST_COST_BENT = 6;                  // 段取りどおりのときは、壁ぎわでもあまり向きを変えない（段取りは通れると分かっている）
  // --- 置き場 ---
  var GOAL_RANGE = 70, GOAL_TURN_GAIN = 3, GOAL_TURN_MAX = 0.9;
  var GOAL_FLIP_TURN = 1.2;                  // 前後が逆のまま置き場に来たとき、回れ右する速さ

  function create(level) {
    return {
      level: level || null, itemIndex: -1, path: null, pts: null, at: 0, trust: 0, lostT: 0, stuckT: 0, backT: 0, pushT: 0,
      liftOn: false, liftTimer: 0, partnerLift: false,
      flip: 0, help: false, late: false, callT: -1, callCd: 0, selfPress: false, pressT: 0, gaugeWarned: false,
      waitSaid: false, nav: FM.Nav ? FM.Nav.create() : null,
      say: null, sayId: 0
    };
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  var hw = { x: 0, y: 0 }, tg = { x: 0, y: 0 }, hit = { nx: 0, ny: 0, pen: 0, qx: 0, qy: 0 };

  // L字のように曲がった荷物か（取っ手と中心が一直線に並ばない）。角で引っかかりやすく、向きを間違えると通れない
  function bent(it) {
    var h = it.shape.handles;
    return Math.abs(h[0].x * h[1].y - h[0].y * h[1].x) > BENT * it.shape.halfLen;
  }
  function speak(c, text) { c.say = text; c.sayId++; }

  // idx: CPU が担当する作業員の番号。partnerInput: 相方（人間）のその瞬間の入力。out に {x,y,lift} を書く
  function think(c, world, idx, partnerInput, dt, out) {
    if (world.hoist) { FM.Hoist.guideControl(world, idx, dt, out); return out; }
    if (c.level && c.itemIndex !== world.itemIndex) setupPath(c, world, idx);
    var it = world.item, me = world.players[idx], partner = world.players[1 - idx];
    Ph.handleWorld(it, idx, hw);
    var dx = hw.x - me.x, dy = hw.y - me.y, d = Math.sqrt(dx * dx + dy * dy);
    var max = P.PLAYER_SPEED * (me.holding ? it.def.carrySpeed * (it.lifted ? P.LIFT_SPEED_MULT : 1) : 1);
    if (c.callCd > 0) c.callCd -= dt;

    if (!me.holding) {
      // 手が離れていたら取っ手へ歩いて持ち直す（壁はよける）
      out.lift = false; c.liftOn = false; c.selfPress = false; c.callT = -1;
      if (c.nav) FM.Nav.steer(c.nav, world, idx, hw.x, hw.y, dt, out);
      else if (d > 1) { out.x = dx / d; out.y = dy / d; }
      return out;
    }
    if (!partner.holding) {
      // 相方が手を離した：1人で引きずらないよう、止まって待つ（荷物が滑っていくときは、手が抜けないようついていく）
      if (!c.waitSaid) { c.waitSaid = true; speak(c, '待ってまーす'); }
      out.x = out.y = 0;
      if (d > SLIDE_FOLLOW) { out.x = dx / d; out.y = dy / d; }
      out.lift = false; c.liftOn = false; c.selfPress = false; c.callT = -1;
      return out;
    }
    c.waitSaid = false;
    var moving = partnerInput && (Math.abs(partnerInput.x) > 0.1 || Math.abs(partnerInput.y) > 0.1);
    var turn = planTurn(c, world, idx, partner, partnerInput, moving, max, dt);
    // プレイヤーの手の速さ＋荷物の回転で動く「自分の取っ手」に、ぴったり付いていく
    var rx = -turn * lead.ry, ry = turn * lead.rx, share = c.late ? leadShare(rx, ry, max) : 1;
    var vx = lead.x * share + rx + dx * HAND_GAIN;
    var vy = lead.y * share + ry + dy * HAND_GAIN;
    if (c.pts && backOut(c, world, partner, moving, dt)) {
      // 逆向きではまった：来た道へ荷物を引き出しながら、正しい向きへ回る
      var b = c.pts[Math.max(0, c.at - Math.round(BACK_LEN / SAMPLE))], bx = b.x - it.x, by = b.y - it.y, bl = Math.sqrt(bx * bx + by * by) || 1;
      var pull = partner.stretch < BACK_STRETCH ? max * (BACK_PULL + BACK_SHAKE * Math.sin(world.time * BACK_SHAKE_RATE)) : 0;
      turn = clamp(Ph.wrapAngle(c.pts[c.at].a - it.a) * POSE_TURN_GAIN, -BACK_TURN, BACK_TURN);
      vx = bx / bl * pull - turn * lead.ry + dx * HAND_GAIN; vy = by / bl * pull + turn * lead.rx + dy * HAND_GAIN;
    }
    if (c.help) { away.x = vx; away.y = vy; }
    else keepOff(world, idx, vx, vy);
    var mx = away.x / max, my = away.y / max;
    // 進む先が壁なら、壁に向かう成分を消す
    var len = Math.sqrt(mx * mx + my * my);
    if (len > 1) { mx /= len; my /= len; len = 1; }
    if (len > 0.01) {
      var px = me.x + mx / len * (P.PLAYER_RADIUS + 8), py = me.y + my / len * (P.PLAYER_RADIUS + 8);
      for (var k = 0; k < world.walls.length; k++) {
        if (world.walls[k].kind === 'door') continue;
        if (!Ph.circleRect(px, py, 2, world.walls[k], hit)) continue;
        var vn = mx * hit.nx + my * hit.ny;
        if (vn < 0) { mx -= vn * hit.nx; my -= vn * hit.ny; }
      }
    }
    out.x = mx; out.y = my;
    out.lift = liftDecision(c, world, partnerInput, dt);
    return out;
  }

  // ---------------------------------------------------------------
  // 荷物の回し方を決める（rad/秒）
  // ---------------------------------------------------------------
  // 曲がり角で回し遅れているとき：足の速さには限りがあるので、回るほうを先にして、余った速さでついていく（付いていく割合を返す）
  function leadShare(rx, ry, max) {
    for (var k = 1; k > LATE_SHARE; k -= 0.1) {
      var x = lead.x * k + rx, y = lead.y * k + ry;
      if (x * x + y * y <= max * max) return k;
    }
    return LATE_SHARE;
  }
  var lead = { x: 0, y: 0, rx: 0, ry: 0 };   // プレイヤーの手の速さ（読み）／プレイヤーの手から自分の手への向き
  var ha = { x: 0, y: 0 };
  function planTurn(c, world, idx, partner, inp, moving, max, dt) {
    var it = world.item, ux = moving ? inp.x : 0, uy = moving ? inp.y : 0;
    Ph.handleWorld(it, 1 - idx, ha);
    lead.x = partner.vx + (ux * max - partner.vx) * INPUT_SHARE;
    lead.y = partner.vy + (uy * max - partner.vy) * INPUT_SHARE;
    lead.x += (partner.x - ha.x) * HELP_GAIN; lead.y += (partner.y - ha.y) * HELP_GAIN;
    lead.rx = hw.x - ha.x; lead.ry = hw.y - ha.y;
    var turn = followTurn(), help = false;
    c.help = c.late = false;
    if (c.pts) {
      updateTrust(c, world, idx, moving, ux, uy, dt);
      help = helping(c, it, partner, moving, dt);
      c.help = help && bent(it);
      var use = help ? 1 : c.trust;
      if (use > 0) {
        var cap = c.help ? HELP_TURN : (moving ? TURN_MAX : POSE_TURN_STILL);
        var ahead = c.pts[moving && !help ? lookIndex(c, world, Math.min(1, Math.hypot(ux, uy))) : c.at];
        c.late = bent(it) && moving && !help && c.trust > 0.5 && Ph.angleDiff(it.a, c.pts[c.at].a, false) > LATE_ANGLE;
        turn += (clamp(Ph.wrapAngle(ahead.a - it.a) * POSE_TURN_GAIN, -cap, cap) - turn) * use;
      }
    }
    if (c.trust < 1 && !help) turn += goalTurn(c, world) * (1 - c.trust);
    turn = clamp(turn, -TURN_MAX, TURN_MAX);
    return c.help ? turn : avoidWalls(world, idx, turn, AVOID_COST + (!bent(it) ? AVOID_TRUST_COST : AVOID_TRUST_COST_BENT) * c.trust);
  }
  // 素直についていく：引っぱられたら後ろに付き、押されたら向きを変えずにそのまま下がる
  function followTurn() {
    var L2 = lead.rx * lead.rx + lead.ry * lead.ry, sp = Math.sqrt(lead.x * lead.x + lead.y * lead.y);
    if (sp < 1 || L2 < 1) return 0;
    var along = (lead.x * lead.rx + lead.y * lead.ry) / (sp * Math.sqrt(L2));      // 1＝こちらへ押してくる、-1＝引っぱっていく
    var side = (lead.y * lead.rx - lead.x * lead.ry) / L2;                         // 自分が動かなければ回る速さ
    return -side * clamp(0.4 - 0.5 * along, 0, 0.9);
  }
  // プレイヤーが詰まった・止まったか：そのときだけ、段取りの向きへ荷物を回して助ける
  function helping(c, it, hand, moving, dt) {
    var still = !moving || hand.vx * hand.vx + hand.vy * hand.vy < STUCK_SPEED * STUCK_SPEED;
    c.stuckT = still ? c.stuckT + dt : 0;
    var o = c.pts[c.at];
    return c.stuckT > HELP_AFTER && Math.hypot(hand.x - o.px, hand.y - o.py) < HELP_DIST && Ph.angleDiff(it.a, o.a, false) < (!bent(it) ? HELP_ANGLE : HELP_ANGLE_BENT);
  }
  // 逆向きではまって動けないか（曲がった荷物だけ。まっすぐな荷物は逆向きでも通れる）
  function backOut(c, world, hand, moving, dt) {
    var it = world.item, o = c.pts[c.at], off = Ph.angleDiff(it.a, o.a, false);
    if (!bent(it) || off < BACK_ANGLE || Math.hypot(it.x - o.x, it.y - o.y) > BACK_LEN) { c.backT = 0; return false; }
    c.pushT = moving ? c.pushT + dt : 0;
    if (c.pushT > BACK_YIELD) c.backT = 0;                  // プレイヤーがはっきり動こうとしている：すぐ譲る
    if (c.backT > 0) { c.backT -= dt; return true; }
    if (c.stuckT < BACK_AFTER || c.pushT > BACK_YIELD) return false;
    c.backT = BACK_TIME;
    return true;
  }
  // 置き場のそば：近いほうの向きにそろえる
  function goalTurn(c, world) {
    var it = world.item, g = world.goal, dx = it.x - g.x, dy = it.y - g.y;
    if (dx * dx + dy * dy > GOAL_RANGE * GOAL_RANGE) return 0;
    var d = Ph.wrapAngle(g.a - it.a);
    if (it.def.symmetric && Math.abs(d) > Math.PI / 2) d = Ph.wrapAngle(d + Math.PI);
    if (!it.def.symmetric && Math.abs(d) > 1) return flipTurn(c, d);
    c.flip = 0;
    return clamp(d * GOAL_TURN_GAIN, -GOAL_TURN_MAX, GOAL_TURN_MAX);
  }

  // 前後が逆：回りはじめた向きのまま、回れ右する
  function flipTurn(c, d) {
    if (!c.flip) c.flip = d > 0 ? 1 : -1;
    return c.flip * GOAL_FLIP_TURN;
  }

  // --- 壁よけ：このまま動くと荷物が当たりそうなら、当たりにくい回し方をさがす ---
  function avoidWalls(world, idx, turn, costPer) {
    var best = turn, bestCost = danger(world, idx, turn);
    if (bestCost <= 0) return turn;
    for (var i = 0; i < AVOID_TURNS.length; i++) {
      var w = clamp(turn + AVOID_TURNS[i], -TURN_MAX, TURN_MAX);
      var cost = danger(world, idx, w) + Math.abs(AVOID_TURNS[i]) * costPer;
      if (cost < bestCost) { bestCost = cost; best = w; }
    }
    return best;
  }
  // 自分の側の荷物の角が壁に当たりそうなら、自分の手の速さから壁に向かう分を抜く
  var away = { x: 0, y: 0 };
  function keepOff(world, idx, vx, vy) {
    away.x = vx; away.y = vy;
    var it = world.item, own = it.shape.handles[idx], cs = Math.cos(it.a), sn = Math.sin(it.a), walls = world.itemWalls;
    for (var i = 0; i < it.shape.circles.length; i++) {
      var q = it.shape.circles[i];
      if (q.x * own.x + q.y * own.y <= 0) continue;         // 自分の側だけ
      var cx = it.x + q.x * cs - q.y * sn + away.x * KEEP_TIME, cy = it.y + q.x * sn + q.y * cs + away.y * KEEP_TIME;
      for (var k = 0; k < walls.length; k++) {
        var w = walls[k];
        if (w.kind === 'door' || !Ph.circleRect(cx, cy, q.r, w, hit)) continue;
        var vn = away.x * hit.nx + away.y * hit.ny;
        if (vn < 0) { away.x -= vn * hit.nx * KEEP_SHARE; away.y -= vn * hit.ny * KEEP_SHARE; }
      }
      for (k = 0; k < world.props.length; k++) {             // 花瓶・植木鉢
        var p = world.props[k], dx = cx - p.x, dy = cy - p.y, d = Math.sqrt(dx * dx + dy * dy);
        if (p.state > 0 || p.type === 'frame' || d < 0.1 || d > q.r + p.r + PROP_MARGIN) continue;
        vn = (away.x * dx + away.y * dy) / d;
        if (vn < 0) { away.x -= vn * dx / d * KEEP_SHARE; away.y -= vn * dy / d * KEEP_SHARE; }
      }
    }
  }
  // 少し先の姿勢（プレイヤーの手を支点に回す）で、壁に SAFE_GAP よりどれだけ近いか（px）
  function danger(world, idx, turn) {
    var it = world.item, h = it.shape.handles[1 - idx], worst = 0;
    for (var i = 0; i < LOOK_TIMES.length; i++) {
      var t = LOOK_TIMES[i], a = it.a + turn * t, cs = Math.cos(a), sn = Math.sin(a);
      var x = ha.x + lead.x * t - (h.x * cs - h.y * sn), y = ha.y + lead.y * t - (h.x * sn + h.y * cs);
      worst = Math.max(worst, SAFE_GAP - poseGap(world, it.shape.circles, x, y, cs, sn));
    }
    return worst;
  }
  function poseGap(world, circles, x, y, cs, sn) {
    var gap = SAFE_GAP, walls = world.itemWalls;
    for (var i = 0; i < circles.length; i++) {
      var q = circles[i], cx = x + q.x * cs - q.y * sn, cy = y + q.x * sn + q.y * cs, reach = q.r + gap, d;
      for (var k = 0; k < walls.length; k++) {
        var w = walls[k];
        if (w.kind === 'door' || cx < w.x - reach || cx > w.x + w.w + reach || cy < w.y - reach || cy > w.y + w.h + reach) continue;
        var dx = cx < w.x ? w.x - cx : (cx > w.x + w.w ? cx - w.x - w.w : 0), dy = cy < w.y ? w.y - cy : (cy > w.y + w.h ? cy - w.y - w.h : 0);
        d = dx || dy ? Math.sqrt(dx * dx + dy * dy) : -Math.min(cx - w.x, w.x + w.w - cx, cy - w.y, w.y + w.h - cy);
        if (d - q.r < gap) { gap = d - q.r; reach = q.r + gap; }
      }
      for (k = 0; k < world.props.length; k++) {           // 花瓶・植木鉢
        var p = world.props[k];
        if (p.state > 0 || p.type === 'frame') continue;
        d = Math.sqrt((cx - p.x) * (cx - p.x) + (cy - p.y) * (cy - p.y)) - p.r - PROP_MARGIN;
        if (d - q.r < gap) { gap = d - q.r; reach = q.r + gap; }
      }
    }
    return gap;
  }

  // ---------------------------------------------------------------
  // 段取り（経路）
  // ---------------------------------------------------------------
  // プレイヤーが段取りどおりに動いているか（trust 0〜1）。合っていれば少しずつ上がり、逆らわれたらすぐ下がる
  function updateTrust(c, world, idx, moving, ux, uy, dt) {
    var it = world.item, hand = world.players[1 - idx];
    if (c.trust > 0) search(c, world, idx, Math.max(0, c.at - SEARCH_SPAN), Math.min(c.pts.length - 1, c.at + SEARCH_SPAN));
    else {
      c.lostT -= dt;
      if (c.lostT <= 0) { c.lostT = RELOCATE_TIME; search(c, world, idx, 0, c.pts.length - 1); }
    }
    var o = c.pts[c.at];
    var same = Math.hypot(hand.x - o.px, hand.y - o.py) < TRUST_DIST && Ph.angleDiff(it.a, o.a, false) < TRUST_ANGLE;
    if (!same) { c.trust = Math.max(0, c.trust - TRUST_DOWN * dt); return; }
    if (!moving) return;
    var p = c.pts[Math.max(0, c.at - 2)], q = c.pts[Math.min(c.pts.length - 1, c.at + 3)];
    var tx = q.px - p.px, ty = q.py - p.py, len = Math.sqrt(tx * tx + ty * ty) * Math.sqrt(ux * ux + uy * uy);
    if (len < 4) return;                                   // 手の動かない回転の所では判断しない
    var agree = (tx * ux + ty * uy) / len;
    if (agree > AGREE) c.trust = Math.min(1, c.trust + TRUST_UP * dt);
    else if (agree < DISAGREE) c.trust = Math.max(0, c.trust - TRUST_DOWN * dt);
  }

  // 経路を SAMPLE px ごとの点に刻む（px,py＝プレイヤーの手、ox,oy＝自分の手）
  function setupPath(c, world, idx) {
    c.itemIndex = world.itemIndex;
    c.path = Ph.levelSolutions(c.level)[world.itemIndex] || null;
    c.pts = null; c.at = 0; c.trust = 0.5; c.lostT = 0; c.gaugeWarned = false;
    if (!c.path) return;
    var shape = world.item.shape, pts = [];
    for (var i = 0; i < c.path.length - 1; i++) {
      var p = c.path[i], q = c.path[i + 1];
      var n = Math.max(1, Math.ceil(FM.Autopilot.segCost(p, q, shape.halfLen) / SAMPLE));
      var last = i === c.path.length - 2 ? n : n - 1;
      for (var k = 0; k <= last; k++) {
        var t = k / n, o = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, a: p.a + (q.a - p.a) * t, shape: shape, seg: i };
        Ph.handleWorld(o, 1 - idx, tg); o.px = tg.x; o.py = tg.y;
        Ph.handleWorld(o, idx, tg); o.ox = tg.x; o.oy = tg.y;
        pts.push(o);
      }
    }
    c.pts = pts;
  }
  // プレイヤーの手にいちばん近い経路上の点を c.at に
  function search(c, world, idx, from, to) {
    var it = world.item, hand = world.players[1 - idx], R = it.shape.halfLen, best = 1e9;
    for (var i = from; i <= to; i++) {
      var o = c.pts[i];
      var dh = Math.hypot(hand.x - o.px, hand.y - o.py);
      if (dh >= best) continue;
      var dd = dh + POSE_WEIGHT * (Math.hypot(it.x - o.x, it.y - o.y) + Ph.angleDiff(it.a, o.a, false) * R);
      if (dd < best) { best = dd; c.at = i; }
    }
  }
  // 引っぱる先の点。持ち上げ・エレベーター・ドア待ちの手前では止まる
  function lookIndex(c, world, push) {
    var n = Math.round((!bent(world.item) ? LOOK_AHEAD : LOOK_AHEAD_BENT) * push / SAMPLE), j = c.at;
    if (c.path[c.pts[j].seg].lift && !world.item.lifted) return j;
    while (n-- > 0 && j < c.pts.length - 1) {
      var seg = c.pts[j + 1].seg, w = c.path[seg];
      if (seg !== c.pts[j].seg) {
        if (w.lift && !world.item.lifted) break;
        if (w.ride && world.elev && world.elev.rides === 0) break;
        if (w.door !== undefined && world.doors[w.door].o < 1) break;
      }
      j++;
    }
    return j;
  }
  // 経路で、いまの位置から CPU_LOOKAHEAD 先までに持ち上げ区間があるか
  function liftAhead(c) {
    if (!c.pts) return false;
    var n = Math.round(P.CPU_LOOKAHEAD / SAMPLE);
    for (var j = c.at; j <= c.at + n && j < c.pts.length; j++) if (c.path[c.pts[j].seg].lift) return true;
    return false;
  }

  // ---------------------------------------------------------------
  // 持ち上げ：相方が押したら少し遅れて押す。持ち上げ区間の手前では自分から声を掛ける
  // ---------------------------------------------------------------
  function liftDecision(c, world, partnerInput, dt) {
    var it = world.item;
    if (!world.liftEnabled) return false;
    var want = !!(partnerInput && partnerInput.lift);
    if (want !== c.partnerLift) { c.partnerLift = want; c.liftTimer = 0; }
    c.liftTimer += dt;
    if (want) {
      if (!c.liftOn && (c.callT >= 0 || c.liftTimer >= P.CPU_LIFT_DELAY)) c.liftOn = true;   // 声を掛けている間なら、すぐ合わせる
      c.selfPress = false; c.callT = -1;
    } else if (c.liftOn && !c.selfPress && c.liftTimer >= P.CPU_RELEASE_DELAY) {
      c.liftOn = false;
    }
    // 自分から「せーの、いきます？」
    if (!want && !c.liftOn && c.callT < 0 && c.callCd <= 0 && !it.lifted && !it.liftBlocked && liftAhead(c)) {
      c.callT = 0;
      speak(c, 'せーの、いきます？');
    }
    if (c.callT >= 0 && !c.liftOn) {
      c.callT += dt;
      if (c.callT >= P.CPU_LIFT_CALL) { c.liftOn = true; c.selfPress = true; c.pressT = 0; c.callT = -1; }
    }
    // 押したのに相方が来ない → 片持ちになる前に離す
    if (c.selfPress && c.liftOn && !it.lifted) {
      c.pressT += dt;
      if (c.pressT >= P.CPU_LIFT_GIVEUP) { c.liftOn = false; c.selfPress = false; c.callCd = P.CPU_LIFT_RECALL; }
    }
    if (it.lifted && !c.gaugeWarned && it.liftGauge < it.def.liftTime * P.CPU_GAUGE_WARN) {
      c.gaugeWarned = true; speak(c, 'そろそろ下ろしましょう！');
    }
    if (!it.lifted) c.gaugeWarned = false;
    return c.liftOn;
  }

  FM.Cpu = { create: create, think: think };
})();
