/* こもれび村：いちば（物の売り買いと、星カブの相場）。画面には触らない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, D = KM.D, L = KM.Life, I = KM.Items;
  // 売る時のねだん。はじめの材料は安く、手間のかかる物ほど高い
  var PRICE = { wood: 2, stone: 2, straw: 1, clay: 2, sand: 1, iron: 8, coal: 5, gold: 30, crystal: 40, star: 110, ingot: 36, goldbar: 130, glass: 12, cloth: 16, rainbow: 140, meat: 12, leather: 14, wool: 24, egg: 14, milk: 26, thread: 8, shade: 18, mushroom: 8, apple: 5, carrot: 10, tomato: 11, wheat: 7, pumpkin: 22, fish: 15, bread: 22, stew: 32, coconut: 9, prickly: 8, amber: 45 };
  var ITEM = { grill: 34, roast: 34, msoup: 40, pie: 60, cake: 160, hamburg: 130 };            // 料理も売れる
  var SHOP = ['iron', 'coal', 'glass', 'cloth', 'leather', 'ingot', 'gold', 'coconut', 'crystal', 'apple', 'carrot', 'wheat', 'mushroom', 'milk', 'egg', 'wool', 'star'], MARKUP = 3;
  // 星カブ：季節の1日目（朝6時〜夕方6時）に買い、4日目の終わりまでに売る。ねだんは 6時・12時・18時に変わる
  var SLOTS = 12, HOURS = [6, 12, 18];
  function S() { return L.S; }
  function slotNow() { var d = L.day() % D.SEASON_DAYS, h = L.hour(); return d * 3 + (h >= 18 ? 2 : h >= 12 ? 1 : h >= 6 ? 0 : -1); }
  function seasonNo() { return Math.floor(L.day() / D.SEASON_DAYS); }
  function make(sn) {
    var base = 90 + Math.floor(Math.random() * 21), r = Math.random(), pat = r < .28 ? 'wave' : r < .46 ? 'fall' : r < .78 ? 'up' : 'big', k = [1], peak = 4 + Math.floor(Math.random() * 5), v = .95;
    for (var i = 1; i < SLOTS; i++) {
      var n = (Math.random() - .5) * .12; if (pat === 'wave') v = .75 + Math.random() * .6; else if (pat === 'fall') v = Math.max(.35, v - .05 - Math.random() * .03);
      else { var top = pat === 'big' ? [1.5, 2.5, 4.2, 2.2, 1.4] : [1.1, 1.4, 1.9, 1.5, 1.1], j = i - peak + 2; v = j >= 0 && j < 5 ? top[j] : j < 0 ? Math.max(.5, .92 - i * .06) : .6; } k.push(Math.max(.25, v + n));
    }
    var lie = Math.random() < .25, hint = lie ? U.pick(['wave', 'fall', 'up', 'big']) : pat; return { sn: sn, base: base, p: k.map(function (q) { return Math.round(base * q); }), n: S().kabu ? S().kabu.n : 0, paid: S().kabu ? S().kabu.paid : 0, hint: hint };
  }
  function kabu() { if (!S().kabu || S().kabu.sn !== seasonNo()) roll(); return S().kabu; }
  function roll() { var o = S().kabu, n = o ? o.n : 0; S().kabu = make(seasonNo()); if (n) { S().kabu.n = 0; S().kabu.paid = 0; L.emit('toast', { icon: '🥀', text: '売らずに持っていた 星カブ' + n + 'こが しおれてしまった…' }); } }
  function priceNow() { var k = kabu(), s = slotNow(); return k.p[Math.max(0, s)]; }
  function canBuy() { return L.day() % D.SEASON_DAYS === 0 && L.hour() >= 6 && L.hour() < 18; }
  function canSell() { return !canBuy() && !(L.day() % D.SEASON_DAYS === 0 && L.hour() < 6); }
  function buyKabu(n) { var c = priceNow() * n; if (!canBuy()) return 'time'; if ((S().inv.coin || 0) < c) return 'lack'; S().inv.coin -= c; var k = kabu(); k.paid = (k.paid * k.n + c) / (k.n + n); k.n += n; return 'ok'; }
  function sellKabu(n) { var k = kabu(); n = Math.min(n, k.n); if (!canSell() || n <= 0) return 0; var c = priceNow() * n, win = c - Math.round(k.paid * n); k.n -= n; if (!k.n) k.paid = 0; L.gain('coin', c); S().win = (S().win || 0) + win; return c; }

  // ---------- ふつうの売り買い ----------
  function hot() { var ks = Object.keys(PRICE).filter(function (k) { return PRICE[k] < 60 && k !== 'wood' && k !== 'sand'; }), d = L.day(); return ks[Math.floor(U.hash(d, 7, S().seed || 1) * ks.length) % ks.length]; }      // 今日の高ねの品（2倍）
  function sellPrice(k) { var p = PRICE[k] || ITEM[k] || 0; return k === hot() ? p * 2 : p; }
  function sell(k, n) { var p = sellPrice(k); if (!p) return 0; if (PRICE[k]) { n = Math.min(n, Math.floor(S().inv[k] || 0)); if (n <= 0) return 0; S().inv[k] -= n; } else { n = Math.min(n, I.count(k)); if (n <= 0 || !I.take(k, n)) return 0; } L.gain('coin', p * n); return p * n; }
  function goods() { var d = L.day(), r = U.rng(d * 31 + (S().seed || 1) + 5), c = SHOP.slice(), o = []; while (o.length < 5) o.push(c.splice(Math.floor(r() * c.length), 1)[0]); return o.map(function (k) { return { k: k, p: PRICE[k] * MARKUP, left: Math.max(0, (PRICE[k] > 60 ? 1 : PRICE[k] > 25 ? 3 : 10) - (S().bought && S().bought.d === d && S().bought[k] || 0)) }; }); }
  function buy(k) { var g = goods().filter(function (q) { return q.k === k; })[0]; if (!g || g.left <= 0) return 'out'; if ((S().inv.coin || 0) < g.p) return 'lack'; S().inv.coin -= g.p; var d = L.day(); if (!S().bought || S().bought.d !== d) S().bought = { d: d }; S().bought[k] = (S().bought[k] || 0) + 1; L.gain(k, 1); return 'ok'; }
  // 建てる時：足りない材料を コインでおぎなう。戻り値 0 足りている / コインの数 / -1 買えない物がある
  var NOBUY = { star: 1, rainbow: 1, shade: 1, coin: 1, goldbar: 1 }, COVER = 2;
  function cover(cost) { var c = 0; for (var k in cost) { var n = cost[k] - (S().inv[k] || 0); if (n <= 1e-6) continue; if (NOBUY[k] || k !== 'dirt' && !PRICE[k]) return -1; c += n * (PRICE[k] || 1) * COVER; } return Math.ceil(c); }
  function afford(cost) { if (S().free || L.can(cost)) return true; var c = S().noCover ? -1 : cover(cost); return c >= 0 && (S().inv.coin || 0) >= c; }
  function payFor(cost) { if (S().free) return {}; if (L.can(cost)) { L.pay(cost); return Object.assign({}, cost); } if (!afford(cost)) return null; var c = cover(cost), o = { coin: c }; for (var k in cost) { var n = Math.min(cost[k], S().inv[k] || 0); S().inv[k] = (S().inv[k] || 0) - n; if (n) o[k] = n; } S().inv.coin -= c; return o; }
  L.hooks.push(function (h) {
    if (HOURS.indexOf(h) < 0) return; var k = kabu(); if (!S().known.market && !(L.stat() && L.stat().types.market)) return; S().known.market = 1; if (h === 6 && L.day() % D.SEASON_DAYS === 0) L.emit('toast', { icon: '🪙', text: '今日は星カブを買える日。1こ ' + k.p[0] + 'コイン（夕方6時まで）' }); else if (k.n) { var p = priceNow(); L.emit('toast', { icon: '🪙', text: '星カブ いま1こ ' + p + 'コイン（買った時 ' + Math.round(k.paid) + '）' }); }
  });
  var HINT = { wave: '「今回の星カブは、上がったり下がったり 落ちつかないらしいよ」', fall: '「うーん…今回は あまり上がらないって うわさだね。早めに売るといいかも」', up: '「そこそこ上がりそうって、船乗りさんが言ってたよ」', big: '「ないしょだけど…今回は すごく上がるかもしれないんだって！」' };
  KM.Trade = { cover: cover, afford: afford, payFor: payFor, PRICE: PRICE, ITEM: ITEM, SLOTS: SLOTS, kabu: kabu, slotNow: slotNow, priceNow: priceNow, canBuy: canBuy, canSell: canSell, buyKabu: buyKabu, sellKabu: sellKabu, hot: hot, sellPrice: sellPrice, sell: sell, goods: goods, buy: buy, HINT: HINT, make: make };
})();
