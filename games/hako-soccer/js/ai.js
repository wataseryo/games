/* ハコサッカー：コンピューターの運転。人と同じ「アクセル・ハンドル・ジャンプ・ブースト」だけを使う。 */
(function () {
  'use strict';
  var HS = globalThis.HS, V = HS.V, Sim = HS.Sim, P = Sim.P;
  var LEVELS = [
    { name: 'よわい', speed: .56, react: .45, err: 3.2, boost: 0, flip: false, air: false },
    { name: 'ふつう', speed: .82, react: .24, err: 2.2, boost: .3, flip: false, air: false },
    { name: 'つよい', speed: 1, react: .07, err: .35, boost: .6, flip: false, air: false, smart: true }
  ];

  // ボールのこの先 3 秒を読む
  function path(s) {
    if (s.path && s.clock - s.pathT < .12 && s.clock >= s.pathT) return s.path;
    var b = { p: s.ball.p.slice(), v: s.ball.v.slice(), r: s.ball.r, g: s.ball.g, e: s.ball.e }, a = [b.p.slice()];
    for (var i = 0; i < 90; i++) { Sim.stepBall(b, 1 / 30); a.push(b.p.slice()); }
    s.path = a; s.pathT = s.clock; return a;
  }

  function plan(s, c, L) {
    var dir = c.team ? -1 : 1, ball = path(s), me = c.p, sp = Math.max(9, P.MAX * L.speed * .9 + (L.boost > .9 && c.boost > 20 ? 5 : 0));
    var pick = ball[ball.length - 1], t = 3;
    for (var i = 0; i < ball.length; i += 2) {
      if (ball[i][1] > (L.smart ? 2.5 : 3.2) + s.ball.r - P.BR) continue;
      var d = Math.hypot(ball[i][0] - me[0], ball[i][2] - me[2]);
      if (d - 2.4 < sp * i / 30) { pick = ball[i]; t = i / 30; break; }
    }
    // 味方のほうがボールに近ければ、後ろで守る
    var far = s.cars.some(function (o) { return o !== c && o.team === c.team && V.len(V.sub(o.p, s.ball.p)) + 3 < V.len(V.sub(me, s.ball.p)); });
    var own = [0, 0, -dir * (P.HZ - 4)], danger = (s.ball.p[2] * dir) < -18;
    if (far && !danger) return { to: [pick[0] * .35, 0, pick[2] * .35 - dir * 20], hit: false, t: t };
    // つよい：相手が先に打ちそうなら、ゴールとボールの間に入って待つ
    var idle = s.clock - s.touchAt > 2;              // しばらく誰もさわっていない → ゆずらずに取りに行く
    if (L.smart && t > .5 && !idle) {
      var foe = 9; s.cars.forEach(function (o) { if (o.team !== c.team) foe = Math.min(foe, Math.hypot(o.p[0] - pick[0], o.p[2] - pick[2]) / 16); });
      if (foe < t - .45) return { to: [pick[0] * .3, 0, V.clamp((pick[2] + own[2] * 1.6) / 2.6, -P.HZ + 3, P.HZ - 3)], hit: false, t: t };
    }
    var e = c.ai.err, goal = [e * 1.2, 0, dir * (P.HZ + 3)];
    var aim = V.norm([goal[0] - pick[0], 0, goal[2] - pick[2]]);
    var ahead = (me[2] - pick[2]) * dir;
    if (ahead > (idle ? 1.5 : -1)) {                                     // ボールの前に出てしまった → 回りこんで自陣へもどる
      var side = me[0] > pick[0] ? 1 : -1; if (Math.abs(pick[0]) > 20) side = pick[0] > 0 ? -1 : 1;
      var mx = (pick[0] + own[0]) / 2;
      return { to: [V.clamp(mx + side * (ahead < 9 ? 5.5 : 2), -24, 24), 0, dir * Math.max(-P.HZ + 3, (pick[2] * dir) - 10)], hit: false, t: t };
    }
    var back = Math.min(1.9, Math.max(0, V.len(V.sub(pick, me)) * .25));
    // 打つ向きが、相手のゴールのほうを向いているか（1 = まっすぐ）
    var go = V.norm([pick[0] - me[0], 0, pick[2] - me[2]]), line = V.dot(go, aim);
    if (idle && go[2] * dir > -.35) { back = 0; line = 1; }
    else if (line < .75) back = Math.min(7, 2 + V.len(V.sub(pick, me)) * .4);      // ずれていたら、大きく後ろへ回りこむ
    return { to: [pick[0] - aim[0] * back + e * .3, pick[1], V.clamp(pick[2] - aim[2] * back, -P.HZ + 1, P.HZ - 1)], hit: true, t: t, line: line };
  }

  function drive(s, c, dt, lv) {
    var L = LEVELS[lv], a = c.ai || (c.ai = { t: 0, err: 0, seq: 0, stuck: 0 }), i = c.inp;
    a.t -= dt;
    if (a.t <= 0) { a.t = L.react * (.7 + Math.random() * .6); if (Math.random() < .25) a.err = (Math.random() * 2 - 1) * L.err; a.plan = plan(s, c, L); }
    if (!a.plan) return;
    var d = V.sub(a.plan.to, c.p), r = Sim.right(c), lf = V.dot(d, c.f), lr = V.dot(d, r), ang = Math.atan2(lr, lf), dist = Math.hypot(d[0], d[2]);
    var sp = V.len(c.v), bd = V.sub(s.ball.p, c.p), bl = V.len(bd), bang = Math.atan2(V.dot(bd, r), V.dot(bd, c.f));
    if (a.back > 0) { a.back -= dt; i.th = -1; i.st = -Math.sign(ang); i.boost = i.jump = false; i.pit = 0; return; }
    i.st = V.clamp(ang * 2.4, -1, 1); i.th = L.speed; i.pit = 0; i.jump = false;
    if (Math.abs(ang) > 1.2 && dist < 14 && sp > 8) i.th = -.3;
    if (!a.plan.hit && dist < 6) { i.th = sp > 6 ? -.5 : .4; i.st = V.clamp(bang * 2.4, -1, 1); }       // もどったらボールのほうへ向き直る
    if (s.phase === 'goal') { i.th = 0; i.boost = false; return; }
    i.boost = L.boost > 0 && c.on && Math.abs(ang) < .25 && dist > (L.boost > .9 ? 7 : 14) && c.boost > (1 - L.boost) * 60 && (!a.plan.hit || a.plan.line > .8) && sp < P.MAX_BOOST - 1;
    a.stuck = sp < 1.5 && c.on ? a.stuck + dt : 0; if (a.stuck > .9) { a.back = .7; a.stuck = 0; }
    // 打つとき：前転で強く、浮いていたらジャンプで
    if (a.seq > 0) {
      a.seq -= dt;
      if (a.seq > .22) i.jump = true; else if (a.seq > .12) i.jump = false; else if (a.seq > 0) { i.jump = true; if (a.mode === 'flip') { i.pit = Math.cos(bang); i.st = Math.sin(bang); } }
      return;
    }
    if (!c.on) { i.st = V.clamp(bang * 1.5, -1, 1); if (c.f[1] < -.2) i.pit = -.5; return; }
    if (a.plan.hit && a.plan.line > .6 && Math.abs(bang) < .3 && c.u[1] > .9 && bl < 3.5 + sp * .22) {
      var hy = s.ball.p[1];
      if (hy > 2.7 && hy < (L.air ? 5.6 : 3.9)) { a.seq = .42; a.mode = 'up'; }
      else if (L.flip && hy < 2.3 && sp > 8 && bl < 2.6 + sp * .2 && Math.random() < dt * (lv > 1 ? 14 : 4)) { a.seq = .30; a.mode = 'flip'; }
    }
  }
  HS.AI = { LEVELS: LEVELS, drive: drive };
})();
