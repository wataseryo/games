/* こもれび村：商人たち（旅の商人・船乗り・砂漠・雪の里）と、村の工事。画面には触らない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, D = KM.D, OB = D.OBJS, W = KM.World, L = KM.Life, I = KM.Items, T = KM.Trade;
  var FARE = 80, INVITE = 300, ORDER_RATE = 2.5, PARTY = 400;
  // tabs: order 今日の注文 / bp 設計図 / goods 品物 / sell 売る / go 送ってもらう
  var NPC = [
    { key: 'komari', name: 'コマリ', title: '旅の商人', sp: 'squirrel', a: '#c98a52', b: '#e8a33d', pers: 'genki', open: 9, shut: 18, cart: true, tabs: ['order', 'goods', 'bp', 'sell'], say: ['いらっしゃい！ 遠くの町の品だよ。見ていって！', '「移住の招待状」があれば、住みたい人を 呼んであげるよ', '今日の注文、とどけてくれたら はずむよ！'], want: ['apple', 'fish', 'mushroom', 'carrot', 'bread', 'tomato', 'egg', 'cloth', 'glass', 'coal'] },
    { key: 'ganji', name: 'ガンジ', title: '船乗り', sp: 'bear', a: '#8a6a52', b: '#3f6f9c', pers: 'non', tabs: ['go'], say: ['おう！ 砂漠でも 雪の里でも、ひとっとびさ', 'はじめての旅は タダにしてやるよ', '帰りは 向こうの商人に たのみな。村までは タダだ'] },
    { key: 'saji', name: 'サジ', title: '砂漠の らくだ商', sp: 'cat', a: '#e2bd82', b: '#c8553d', pers: 'sumashi', tabs: ['order', 'bp', 'sell', 'go'], bonus: 'amber', say: ['ようこそ、かげろうの市へ。水は のんだ？', '赤い岩山の 光る岩には「こはく」が ねむっているよ', '砂漠の遺跡には 古い宝箱があるんだって。季節がかわると また見つかるよ'], want: ['fish', 'apple', 'glass', 'milk', 'bread', 'ingot', 'wool', 'pumpkin', 'cloth'] },
    { key: 'yuki', name: 'ユキ', title: '雪の里の 雪屋', sp: 'penguin', a: '#6f93b8', b: '#f6f2ea', pers: 'tereya', tabs: ['order', 'bp', 'sell', 'go'], bonus: 'crystal', say: ['さ、さむくない…？ ゆっくり していってね', '山の上に 水晶が いっぱいあるの…きれいだよ', 'あったかい物を とどけてくれたら うれしいな…'], want: ['wool', 'coal', 'cloth', 'stew', 'milk', 'coconut', 'bread', 'amber', 'pumpkin'] }
  ];
  // --- 村の工事：コインを1回はらうと ずっと効く ---
  var PROJ = [
    { key: 'boat', name: '大きな渡し船', icon: '⛵', cost: 600, lv: 1, text: '新しい住民の船が 早く来る。1回に来る人も 1人ふえる' },
    { key: 'water', name: '用水路', icon: '💧', cost: 900, lv: 2, text: '村の畑が 1.5倍はやく そだつ' },
    { key: 'bag', name: '職人のリュック', icon: '🎒', cost: 1000, lv: 2, text: 'バッグのマスが 28こに なる' },
    { key: 'warp', name: 'ワープの石', icon: '🌀', cost: 1200, lv: 2, text: '地図（M キー）で えらんだ所へ いつでも タダで行ける' },
    { key: 'tools', name: 'みんなの道具箱', icon: '🧰', cost: 1400, lv: 3, text: '住民の仕事で できる物が 1.4倍' },
    { key: 'heart', name: '元気の泉', icon: '❤️', cost: 1600, lv: 3, text: 'ハートの入れ物が 1つふえる' },
    { key: 'guard', name: '夜まわり隊', icon: '🏮', cost: 1800, lv: 4, text: '村のまわりに「かげ」が 出なくなる' },
    { key: 'star', name: '星よび台', icon: '🌠', cost: 2500, lv: 5, text: 'おまつり以外の夜は かならず 流れ星が落ちる' }
  ];
  var RAREGOODS = ['star', 'crystal', 'gold', 'shade', 'wool', 'rainbow', 'amber', 'goldbar', 'leather'], t = 0, tPos = 0, pos = {};
  function S() { return L.S; } function coin() { return S().inv.coin || 0; } function get(k) { return NPC.find(function (n) { return n.key === k; }); }

  // ---------- 立つ場所 ----------
  function clear(x, z, y0) { var y = W.ground(x, z); return Math.abs(y - y0) < 3 && W.stand(x, y, z) && y > W.SEA && !W.objAt(x, y, z) && !W.roomAt(x, y, z) ? y : 0; }
  function around(cx, cz, y0, cart) { for (var r = 0; r < 12; r++) for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; var x = cx + i, z = cz + j, y = clear(x, z, y0); if (!y) continue; if (cart && (clear(x + 1, z, y0) !== y || clear(x + 2, z, y0) !== y || clear(x, z + 1, y0) !== y)) continue; return [x + .5, y, z + .5]; } return null; }
  function scan() {
    var p = W.pier, sh = Math.floor(p[2] - 8.5), k = pos.komari; if (!k || clear(Math.floor(k[0]), Math.floor(k[2]), k[1]) !== k[1] || clear(Math.floor(k[0]) + 1, Math.floor(k[2]), k[1]) !== k[1]) pos.komari = around(Math.floor(p[0]) + 4, sh - 6, W.SEA + 2, true); var s = W.snap(p[0] - 1, p[1], p[2] - 5.5) || W.snap(p[0], p[1], p[2] - 5.5); pos.ganji = s ? [s[0] + .5, s[1], s[2] + .5] : p.slice();
    [['saji', W.bazaar], ['yuki', W.snowv]].forEach(function (q) { if (!q[1]) return; var a = W.snap(q[1][0], q[1][1], q[1][2]); pos[q[0]] = a ? [a[0] + .5, a[1], a[2] + .5] : q[1]; });
  }
  function here(n) { if (n.open !== undefined) { var h = L.hour(); if (h < n.open || h >= n.shut) return false; } return !!pos[n.key]; }
  function step(dt) { t += dt; tPos -= dt; if (tPos < 0) { tPos = 2; scan(); } }
  function reset() { pos = {}; tPos = 0; scan(); }
  function near(p, r) { var b = null, bd = r; NPC.forEach(function (n) { if (!here(n)) return; var q = pos[n.key], d = Math.hypot(q[0] - p[0], q[2] - p[2]); if (d < bd && Math.abs(q[1] - p[1]) < 2) { bd = d; b = n; } }); return b; }
  function collect(whos, props, me, time) {
    NPC.forEach(function (n, i) {
      if (!here(n)) return; var p = pos[n.key], d = Math.hypot(p[0] - me[0], p[2] - me[2]); if (d > 60) return; n.col = n.col || [KM.Models.hex(n.a), KM.Models.hex(n.b)]; var want = d < 6 ? Math.atan2(me[0] - p[0], me[2] - p[2]) : 0; n.yaw = (n.yaw || 0) + U.angle(n.yaw || 0, want) * .12; var lt = W.lightAt(p[0], p[1] + 1, p[2]);
      whos.push({ sp: n.sp, p: p, yaw: n.yaw, a: n.col[0], b: n.col[1], lt: [lt[0] / 15, lt[1] / 15], move: 0, walk: 0, t: time, sd: i * 2.1, blink: (time + i) % 4.3 < .13, look: d < 6 ? 0 : Math.sin(time * .6 + i) * .5, arm: d < 9 && d > 2.5 && Math.sin(time * .9 + i) > .2 ? [2.5 + Math.sin(time * 9) * .25, .5] : [.35, .22], talk: n.saying > L.t });
      if (n.cart) props.push({ key: 'cart', m: U.M.trs([p[0] + 1.35, p[1], p[2] - .1], 0), a: [1, 1, 1], lt: [lt[0] / 15, lt[1] / 15] });
    });
  }

  // ---------- 売り買い ----------
  function plans(k) { return D.OLIST.filter(function (o) { return o.bp && o.by === k; }); }
  function buyPlan(k) { var o = OB[k]; if (S().bp[k]) return 'have'; if (coin() < o.bp) return 'lack'; S().inv.coin -= o.bp; S().bp[k] = 1; return 'ok'; }
  function rare() { var r = U.rng(L.day() * 57 + (S().seed || 1) + 3), c = RAREGOODS.slice(), o = []; while (o.length < 3) o.push(c.splice(Math.floor(r() * c.length), 1)[0]); return o.map(function (k) { return { k: k, p: T.PRICE[k] * 3, left: S().rareD === L.day() && (S().rareB || {})[k] ? 0 : 1 }; }); }
  function buyRare(k) { var g = rare().find(function (q) { return q.k === k; }); if (!g || !g.left) return 'out'; if (coin() < g.p) return 'lack'; if (S().rareD !== L.day()) { S().rareD = L.day(); S().rareB = {}; } S().rareB[k] = 1; S().inv.coin -= g.p; L.gain(k, 1); return 'ok'; }
  // 移住の招待状：ベッドがあいていれば つぎの船が すぐ来る
  function invite() { if (L.freeBeds < 1) return 'bed'; if (S().inviteD === L.day()) return 'out'; if (coin() < INVITE) return 'lack'; S().inv.coin -= INVITE; S().inviteD = L.day(); S().queue = Math.min(L.freeBeds, (S().queue || 0) + 2); return 'ok'; }
  // 今日の注文：町より ずっと高く買ってくれる。1日1回
  function order(n) {
    var o = S().order[n.key]; if (o && o.d === L.day()) return o; var c = n.want.filter(function (k) { return S().got[k]; }); if (c.length < 2) c = c.concat(['apple', 'fish', 'mushroom']); var k = U.pick(c), p = T.PRICE[k], q = U.clamp(Math.round(70 / p), 2, 8); return S().order[n.key] = { d: L.day(), k: k, n: q, r: Math.round((p * q * ORDER_RATE + 50) / 10) * 10, done: 0 };
  }
  function deliver(n) { var o = order(n); if (o.done) return 'done'; if ((S().inv[o.k] || 0) < o.n) return 'lack'; S().inv[o.k] -= o.n; o.done = 1; S().orders = (S().orders || 0) + 1; L.gain('coin', o.r); if (n.bonus) L.gain(n.bonus, 1); L.hearts(5); return 'ok'; }
  function fare(n, to) { return to === 'village' || !S().known.ride1 ? 0 : FARE; }
  function places() { return [{ key: 'village', name: 'こもれび村', icon: '🏡', p: pos.ganji }, { key: 'desert', name: 'かげろう砂漠', icon: '🌵', p: pos.saji }, { key: 'snow', name: '雪の里', icon: '⛄', p: pos.yuki }]; }
  function dest(k) { var q = places().find(function (a) { return a.key === k; }).p, s = W.snap(q[0] + (k === 'village' ? 1 : 0), q[1], q[2] + (k === 'village' ? 0 : 3)) || W.snap(q[0], q[1], q[2]); return s ? [s[0] + .5, s[1] + .001, s[2] + .5] : q; }
  function payFare(n, to) { var f = fare(n, to); if (coin() < f) return false; if (f) S().inv.coin -= f; if (to !== 'village') S().known.ride1 = 1; return true; }

  // ---------- 村の工事 ----------
  function proj(k) { var q = PROJ.find(function (p) { return p.key === k; }); if (S().proj[k]) return 'have'; if (S().level < q.lv && !S().free) return 'lv'; if (coin() < q.cost) return 'lack'; S().inv.coin -= q.cost; S().proj[k] = 1; if (k === 'bag') S().bagN = Math.max(S().bagN, 28); if (k === 'heart') S().hpMax = Math.min(20, S().hpMax + 2); L.hearts(12); return 'ok'; }
  function party() { if (S().partyD === L.day()) return 'out'; if (coin() < PARTY) return 'lack'; S().inv.coin -= PARTY; S().partyD = L.day(); L.hearts(15 + L.folk.length); L.folk.forEach(function (f) { f.joy = 4; f.friend = Math.min(100, f.friend + 3); }); return 'ok'; }
  L.hooks.push(function (h) { if (h === 9 && L.folk.length && pos.komari) L.emit('toast', { icon: '🛍️', text: 'さん橋の近くに 旅の商人コマリが 店を出しているよ（夕方6時まで）' }); if (h === 6 && L.day() % D.SEASON_DAYS === 0 && W.refillTreasure() && S().known.chest) L.emit('toast', { icon: '🗝️', text: '砂漠と雪の里の遺跡に、また宝箱が あるらしい…' }); });
  KM.Shops = { NPC: NPC, PROJ: PROJ, FARE: FARE, INVITE: INVITE, PARTY: PARTY, get: get, step: step, reset: reset, near: near, here: here, collect: collect, plans: plans, buyPlan: buyPlan, rare: rare, buyRare: buyRare, invite: invite, order: order, deliver: deliver, fare: fare, places: places, dest: dest, payFare: payFare, proj: proj, party: party, pos: function (k) { return pos[k]; } };
})();
