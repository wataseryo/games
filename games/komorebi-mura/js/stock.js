/* こもれび村：村の株（いちばで 4つの会社を応援する）。画面には触らない。
   ねだんは 6時・12時・18時に動く。朝のニュースは その日のねだんに効くが、たまに はずれる。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, D = KM.D, L = KM.Life;
  var CAP = 50, FEE = .03, KEEP = 16, PULL = .10, NEWS = .065, NEWS_DAY = .75, NEWS_TRUE = .8;      // 持てる数 / 売る時の手数料 / 覚える数 / 本来のねだんへもどる力 / ニュースの強さ・出る割合・当たる割合
  function workers(k) { return L.folk.filter(function (r) { return r.slot && r.slot.k === k; }).length; }
  // base: はじめのねだん、vol: ゆれの大きさ、div: 季節の分け前、grow: 村のようすで どれだけ ねうちが上がるか
  var LIST = [
    { key: 'pan', name: 'こもれびパン', icon: '🍞', base: 50, vol: .025, div: .06, risk: 1, note: '村のパン屋さんで 働く住民がいると 上がりやすい', grow: function () { return Math.min(.6, workers('bakery') * .2); }, up: ['新しい くるみパンに 行列！', '小麦が たくさん とれたらしい'], down: ['かまどが こわれて おやすみ中', 'パンを こがしてしまったらしい'] },
    { key: 'daiku', name: 'まるた工務店', icon: '🪵', base: 90, vol: .04, div: .04, risk: 2, note: '村の住民が ふえると 上がりやすい', grow: function () { return Math.min(.8, L.folk.length * .06); }, up: ['となり町から 家の注文が どっさり', 'じょうぶな丸太小屋が 大人気'], down: ['雨つづきで 工事が おくれている', '木材が たりなくて 困っているらしい'] },
    { key: 'fune', name: 'ガンジ海運', icon: '⛵', base: 130, vol: .055, div: .03, risk: 2, note: '商人の「今日の注文」を とどけると 上がりやすい', grow: function () { return Math.min(.7, (L.S.orders || 0) * .03); }, up: ['新しい航路が 見つかった！', 'おみやげを 山ほど積んで 帰ってきた'], down: ['海が あれて 船が出せない', '船の修理に お金が かかるらしい'] },
    { key: 'hoshi', name: '星ふり鉱山', icon: '💎', base: 200, vol: .10, div: 0, risk: 3, note: '大きく上がることも、大きく下がることもある', grow: function () { return 0; }, up: ['とても大きな水晶が 見つかったかも！？', '星のかけらの すじを 発見したらしい'], down: ['ほっても ほっても 石ばかり…', '坑道に 水が たまってしまった'] }
  ];
  function get(k) { return LIST.find(function (c) { return c.key === k; }); }
  function tickNow() { var h = L.hour(); return L.day() * 3 + (h >= 18 ? 2 : h >= 12 ? 1 : h >= 6 ? 0 : -1); }
  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / .5; }      // 平均0・ばらつき1くらい
  function fresh() { var s = { t: tickNow(), c: {}, news: null, got: 0 }; LIST.forEach(function (c) { s.c[c.key] = { p: c.base, h: [c.base], n: 0, paid: 0 }; }); for (var i = 0; i < 8; i++) LIST.forEach(function (c) { move(s, c, 0); }); return s; }
  function move(s, c, push) { var q = s.c[c.key], aim = c.base * (1 + c.grow()), r = Math.log(aim / q.p) * PULL + gauss() * c.vol + push; q.p = U.clamp(Math.round(q.p * Math.exp(r)), Math.ceil(c.base * .2), c.base * 6); q.h.push(q.p); if (q.h.length > KEEP) q.h.shift(); }
  function morning(s, day) {
    s.news = null; if (Math.random() < NEWS_DAY) { var c = U.pick(LIST), up = Math.random() < .5; s.news = { d: day, k: c.key, up: up, txt: U.pick(up ? c.up : c.down), hit: Math.random() < NEWS_TRUE }; }
    if (day % D.SEASON_DAYS !== 0) return; var sum = 0; LIST.forEach(function (c) { var q = s.c[c.key]; if (!c.div) return; sum += Math.round(q.p * c.div * q.n); q.p = Math.max(1, Math.round(q.p * (1 - c.div))); });      // 分け前の分だけ ねだんは下がる（直前に買って もらい逃げできない）
    if (sum) { s.got += sum; L.gain('coin', sum); L.emit('toast', { icon: '🎁', text: '応援している会社から 分け前が とどいた！ +' + sum + 'コイン' }); }
  }
  // たまった分だけ ねだんを動かす（ねて朝になった時も まとめて進む）
  function sync() {
    var S = L.S, s = S.stock || (S.stock = fresh()), now = tickNow(); if (now - s.t > 60) s.t = now - 60;
    while (s.t < now) { s.t++; var day = Math.floor(s.t / 3), part = s.t - day * 3; if (part === 0) morning(s, day); LIST.forEach(function (c) { var w = s.news, f = w && part > 0 && w.k === c.key ? (w.up === w.hit ? 1 : -1) * NEWS * (.6 + c.risk * .3) : 0; move(s, c, f); }); } return s;
  }
  function buy(k, n) { var s = sync(), q = s.c[k], S = L.S; n = Math.min(n, CAP - q.n); if (n <= 0) return 'cap'; var c = q.p * n; if ((S.inv.coin || 0) < c) return 'lack'; S.inv.coin -= c; q.paid = (q.paid * q.n + c) / (q.n + n); q.n += n; return 'ok'; }
  function value(q, n) { return Math.floor(q.p * n * (1 - FEE)); }
  function sell(k, n) { var q = sync().c[k]; n = Math.min(n, q.n); if (n <= 0) return null; var c = value(q, n), win = c - Math.round(q.paid * n); q.n -= n; if (!q.n) q.paid = 0; L.gain('coin', c); L.S.win = (L.S.win || 0) + win; return { coin: c, win: win }; }
  function total() { var s = sync(), o = { now: 0, paid: 0, n: 0 }; LIST.forEach(function (c) { var q = s.c[c.key]; o.n += q.n; o.now += value(q, q.n); o.paid += Math.round(q.paid * q.n); }); return o; }
  L.hooks.push(function (h) { if (h !== 6 && h !== 12 && h !== 18 || !L.S.stock && !L.S.known.market) return; var s = sync(), w = s.news; if (h === 6 && w && w.d === L.day() && s.c[w.k].n) L.emit('toast', { icon: '📰', text: '応援中の「' + get(w.k).name + '」のニュース：' + w.txt }); });
  KM.Stock = { LIST: LIST, CAP: CAP, FEE: FEE, get: get, sync: sync, buy: buy, sell: sell, total: total, value: value };
})();
