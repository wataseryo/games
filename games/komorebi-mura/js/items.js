/* こもれび村：アイテム・バッグ・クラフト（作業台・窯・かまど・かじ場）。画面には触らない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, D = KM.D, OB = D.OBJS, W = KM.World, L = KM.Life, HOUR = D.DAY / 24;
  var STACK = 10, QUEUE = 6, BIGBAG = 20;
  // kind: sword 近くを切る / bow 矢をうつ / shield たて / tool 持っているだけで効く / food 食べる / use つかう / ammo 矢 / bag すぐ効く
  var ITEMS = {
    swordWood: { name: '木の剣', kind: 'sword', atk: 2, d: .42, text: 'こうげき 2' }, swordStone: { name: '石の剣', kind: 'sword', atk: 3, d: .42, text: 'こうげき 3' }, swordIron: { name: '鉄の剣', kind: 'sword', atk: 5, d: .36, text: 'こうげき 5。ふりが速い' }, swordStar: { name: '星の剣', kind: 'sword', atk: 8, d: .34, wave: true, text: 'こうげき 8。光の波が飛ぶ' },
    bow: { name: '弓', kind: 'bow', atk: 4, d: .55, text: 'こうげき 4。はなれた敵をうつ（矢がいる）' }, arrow: { name: '矢', kind: 'ammo', stack: 50, text: '弓でうつ' },
    shieldWood: { name: '木のたて', kind: 'shield', def: 1, text: 'うけるダメージ −1' }, shieldIron: { name: '鉄のたて', kind: 'shield', def: 2, text: 'うけるダメージ −2' },
    axeIron: { name: '鉄のオノ', kind: 'tool', text: 'バッグにあるだけで 木が2倍はやく切れる' }, pickIron: { name: '鉄のツルハシ', kind: 'tool', text: 'バッグにあるだけで 金と水晶がほれる。岩も2倍はやい' },
    grill: { name: '焼き魚', kind: 'food', heal: 4, em: '🍤', text: 'ハートが2つ もどる' }, msoup: { name: 'きのこスープ', kind: 'food', heal: 6, em: '🥣', text: 'ハートが3つ もどる' }, pie: { name: 'りんごパイ', kind: 'food', heal: 8, em: '🥧', swift: 60, text: 'ハートが4つ もどる。しばらく足が速い' },
    starsoup: { name: '星のスープ', kind: 'food', heal: 99, em: '🍵', up: 2, text: 'ハートの入れ物が ずっと1つふえる（さいだい10）' }, potion: { name: '回復薬', kind: 'food', heal: 12, em: '🧪', text: 'ハートが6つ もどる' },
    charm: { name: '帰りのおまもり', kind: 'use', em: '🧿', text: 'わたしのベッドの そばへ ひとっとび' }, cracker: { name: 'かげはらい花火', kind: 'use', em: '🎆', text: 'まわりの「かげ」を まとめて おどかす' },
    roast: { name: '焼き肉', kind: 'food', heal: 6, em: '🍖', text: 'ハートが3つ もどる' }, cake: { name: 'ふわふわケーキ', kind: 'food', heal: 14, em: '🍰', swift: 120, text: 'ハートが7つ もどる。長いあいだ足が速い' }, hamburg: { name: '特製ハンバーグ', kind: 'food', heal: 20, em: '🍔', text: 'ハートが ぜんぶもどるくらい おいしい' },
    goldapple: { name: '金のりんご', kind: 'food', heal: 99, em: '🍎', gold: true, up: 2, text: 'ハートの入れ物が ずっと1つふえる（さいだい10）' }, goldcarrot: { name: '金のにんじん', kind: 'pass', stack: 10, em: '🥕', gold: true, text: 'どんな動物でも 1回あげるだけで なつく' },
    saddle: { name: 'くら', kind: 'pass', text: 'バッグにあるだけで、なついた動物に乗れる' }, boots: { name: '風のくつ', kind: 'pass', em: '👟', text: 'バッグにあるだけで、足が速く 高くとべる' }, cape: { name: 'ふかふかマント', kind: 'pass', em: '🧥', text: 'バッグにあるだけで、うけるダメージ −1' }, moon: { name: '月のしずく', kind: 'pass', em: '🌙', text: 'バッグにあるだけで、ハートが早くもどる' },
    swordShade: { name: 'かげの剣', kind: 'sword', atk: 6, d: .32, drain: .5, text: 'こうげき 6。当てるたびに ハートが少しもどる' }, bowStar: { name: '星の弓', kind: 'bow', atk: 8, d: .5, light: true, text: 'こうげき 8。光の矢なので 矢がいらない' },
    bigbag: { name: '大きなバッグ', kind: 'bag', em: '🎒', text: 'バッグのマスが 12→20 にふえる' }
  };
  // at: 場所  out: 作る物（MATS か ITEMS）  t: かかる時間（ゲームの中の時間）
  var RECIPES = [
    { at: 'workbench', out: 'swordWood', n: 1, cost: { wood: 6 }, lv: 1 }, { at: 'workbench', out: 'swordStone', n: 1, cost: { wood: 3, stone: 10 }, lv: 1 }, { at: 'workbench', out: 'bow', n: 1, cost: { wood: 6, straw: 6 }, lv: 1 }, { at: 'workbench', out: 'arrow', n: 10, cost: { wood: 2, stone: 1 }, lv: 1 }, { at: 'workbench', out: 'shieldWood', n: 1, cost: { wood: 8 }, lv: 1 },
    { at: 'workbench', out: 'potion', n: 1, cost: { mushroom: 2, shade: 1 }, lv: 1 }, { at: 'workbench', out: 'cloth', n: 1, cost: { straw: 6 }, lv: 1 }, { at: 'workbench', id: 'cloth2', out: 'cloth', n: 1, cost: { thread: 2 }, lv: 1 }, { at: 'workbench', out: 'bigbag', n: 1, cost: { cloth: 5 }, lv: 1, once: true }, { at: 'workbench', out: 'cracker', n: 1, cost: { coal: 2, straw: 3 }, lv: 2 }, { at: 'workbench', out: 'charm', n: 1, cost: { cloth: 1, shade: 2 }, lv: 2 },
    { at: 'kiln', out: 'coal', n: 2, cost: { wood: 5 }, lv: 1, t: .6 }, { at: 'kiln', out: 'glass', n: 2, cost: { sand: 4, coal: 1 }, lv: 1, t: .8 }, { at: 'kiln', out: 'ingot', n: 1, cost: { iron: 3, coal: 1 }, lv: 1, t: 1 }, { at: 'kiln', out: 'goldbar', n: 1, cost: { gold: 3, coal: 1 }, lv: 1, t: 1.5 },
    { at: 'stove', out: 'grill', n: 1, cost: { fish: 1 }, lv: 1, t: .3 }, { at: 'stove', out: 'msoup', n: 1, cost: { mushroom: 3 }, lv: 1, t: .5 }, { at: 'stove', out: 'pie', n: 1, cost: { apple: 4, wheat: 2 }, lv: 1, t: .8 }, { at: 'stove', out: 'starsoup', n: 1, cost: { star: 2, mushroom: 4 }, lv: 1, t: 1.5 },
    { at: 'forge', out: 'pickIron', n: 1, cost: { ingot: 3, wood: 3 }, lv: 1, t: 1 }, { at: 'forge', out: 'axeIron', n: 1, cost: { ingot: 2, wood: 3 }, lv: 1, t: 1 }, { at: 'forge', out: 'swordIron', n: 1, cost: { ingot: 3, wood: 2 }, lv: 1, t: 1 }, { at: 'forge', out: 'shieldIron', n: 1, cost: { ingot: 3, cloth: 2 }, lv: 1, t: 1 }, { at: 'forge', out: 'swordStar', n: 1, cost: { goldbar: 1, ingot: 3, crystal: 4, star: 3 }, lv: 1, t: 2 }
  ];
  RECIPES.push({ at: 'workbench', out: 'saddle', n: 1, cost: { leather: 3, cloth: 1 }, lv: 1 });
  ['campfire', 'kiln', 'stove'].forEach(function (at) { RECIPES.push({ at: at, id: 'roast_' + at, out: 'roast', n: 1, cost: { meat: 1 }, lv: 1, t: .3 }); if (at !== 'stove') RECIPES.push({ at: at, id: 'grill_' + at, out: 'grill', n: 1, cost: { fish: 1 }, lv: 1, t: .3 }); });
  RECIPES.forEach(function (r) { r.id = r.id || r.out; });
  // ひみつの くみあわせ：作業台で 材料を3つまで まぜる。はずれても 材料はへらない
  var MIXES = [
    { of: ['star', 'thread', 'ingot'], out: 'bowStar', n: 1, hint: '落ちてきた光と、夜の糸と、窯で焼いた鉄' }, { of: ['shade', 'shade', 'crystal'], out: 'swordShade', n: 1, hint: '夜のしずくを2つ。すきとおった石が それをかためる' },
    { of: ['cloth', 'cloth', 'star'], out: 'boots', n: 1, hint: '布2まいに 流れ星のはやさを' }, { of: ['wool', 'wool', 'thread'], out: 'cape', n: 1, hint: 'もこもこを2つ、夜の糸でぬう' }, { of: ['star', 'crystal', 'shade'], out: 'moon', n: 1, hint: '星と、山の光と、夜のしずく' },
    { of: ['gold', 'gold', 'apple'], out: 'goldapple', n: 1, hint: '赤いくだものに きらきらを2回ぬる' }, { of: ['gold', 'carrot'], out: 'goldcarrot', n: 1, hint: '動物の大好きな野菜を 金色に' }, { of: ['egg', 'milk', 'wheat'], out: 'cake', n: 1, hint: 'にわとりと牛と畑の おくりもの' },
    { of: ['meat', 'mushroom', 'tomato'], out: 'hamburg', n: 1, hint: '森のお肉とキノコに、赤い野菜のソース' }, { of: ['mushroom', 'shade', 'apple'], out: 'potion', n: 3, hint: 'キノコと しずくに、あまい味をたすと…' }, { of: ['coal', 'straw', 'star'], out: 'cracker', n: 4, hint: '黒い石と わらと 星で、ドーン！' }, { of: ['crystal', 'star', 'glass'], out: 'rainbow', n: 2, hint: 'きらめく物を3しゅるい。7色の光になる' }
  ];
  var RID = {}; RECIPES.forEach(function (r) { RID[r.id] = r; });
  function S() { return L.S; }
  function stackOf(k) { var i = ITEMS[k]; return i.stack || (i.kind === 'food' || i.kind === 'use' ? STACK : 1); }

  // ---------- バッグ（S.bag = [[名前,数] か null]）。入らない分は倉庫 S.stash へ ----------
  function count(k) { return S().bag.reduce(function (a, s) { return a + (s && s[0] === k ? s[1] : 0); }, 0); }
  function put(k, n) { var b = S().bag, mx = stackOf(k), i; for (i = 0; i < S().bagN && n > 0; i++) if (b[i] && b[i][0] === k && b[i][1] < mx) { var a = Math.min(n, mx - b[i][1]); b[i][1] += a; n -= a; } for (i = 0; i < S().bagN && n > 0; i++) if (!b[i]) { a = Math.min(n, mx); b[i] = [k, a]; n -= a; } return n; }
  function give(k, n, quiet) {
    var it = ITEMS[k]; if (it.kind === 'bag') { S().bagN = Math.max(S().bagN, BIGBAG); S().made[k] = 1; L.emit('item', { k: k, n: 1 }); return; }
    var left = put(k, n); if (left) S().stash[k] = (S().stash[k] || 0) + left; S().made[k] = (S().made[k] || 0) + n; if (!quiet) L.emit('item', { k: k, n: n, over: left });
    var e = S().eq; if (left < n) { if ((it.kind === 'sword' || it.kind === 'bow' && !e.w) && (!e.w || ITEMS[e.w].kind === 'sword' && it.atk > ITEMS[e.w].atk)) e.w = k; if (it.kind === 'shield' && (!e.s || it.def > ITEMS[e.s].def)) e.s = k; }
  }
  function has(k) { return S() && S().bag.some(function (s) { return s && s[0] === k; }); }
  function take(k, n) { var b = S().bag; if (count(k) < n) return false; for (var i = b.length - 1; i >= 0 && n > 0; i--) if (b[i] && b[i][0] === k) { var a = Math.min(n, b[i][1]); b[i][1] -= a; n -= a; if (!b[i][1]) b[i] = null; } checkEq(); return true; }
  function checkEq() { var e = S().eq; if (e.w && !count(e.w)) e.w = null; if (e.s && !count(e.s)) e.s = null; }
  function toStash(i) { var s = S().bag[i]; if (!s) return; S().stash[s[0]] = (S().stash[s[0]] || 0) + s[1]; S().bag[i] = null; checkEq(); }
  function fromStash(k) { var n = Math.min(S().stash[k] || 0, stackOf(k)), left = put(k, n); S().stash[k] -= n - left; if (!S().stash[k]) delete S().stash[k]; return left < n; }
  function sort() { var all = {}, o = Object.keys(ITEMS); S().bag.forEach(function (s) { if (s) all[s[0]] = (all[s[0]] || 0) + s[1]; }); S().bag = []; o.forEach(function (k) { if (all[k]) put(k, all[k]); }); }
  // 使う：戻り値 'eq' 装備 / 'food' 食べた / キー名 = play 側で処理 / null
  function use(i) {
    var s = S().bag[i]; if (!s) return null; var it = ITEMS[s[0]], k = s[0], e = S().eq; if (it.kind === 'sword' || it.kind === 'bow') { e.w = e.w === k ? null : k; return 'eq'; } if (it.kind === 'shield') { e.s = e.s === k ? null : k; return 'eq'; }
    if (it.kind === 'food') return eat(k) ? 'food' : 'full'; if (it.kind === 'use') return k; return null;
  }
  function heal(n) { S().hp = Math.min(S().hpMax, S().hp + n); }
  function eat(k) { var it = ITEMS[k]; if (S().hp >= S().hpMax && !it.up && !it.swift) return false; if (!take(k, 1)) return false; if (it.up) S().hpMax = Math.min(20, S().hpMax + it.up); if (it.swift) S().swift = S().time + it.swift; heal(it.heal); L.emit('eat', { k: k }); return true; }
  function eatMat(k) { if ((S().inv[k] || 0) < 1) return 'none'; if (S().hp >= S().hpMax) return 'full'; S().inv[k]--; heal(D.FOODS[k] + 1); L.emit('eat', { k: k }); return 'food'; }
  // 数字の列から使う
  function useKey(k) { for (var i = 0; i < S().bag.length; i++) if (S().bag[i] && S().bag[i][0] === k) return use(i); return 'none'; }
  // X キー：バッグの料理→倉庫の食べもの の順に、ちょうどよい物を食べる
  function quick() {
    var lack = S().hpMax - S().hp; if (lack < .5) return 'full'; var c = []; S().bag.forEach(function (s) { if (s && ITEMS[s[0]].kind === 'food' && !ITEMS[s[0]].up) c.push(s[0]); }); c.sort(function (a, b) { var x = ITEMS[a].heal, y = ITEMS[b].heal, p = x >= lack, q = y >= lack; return p !== q ? (p ? -1 : 1) : p ? x - y : y - x; });
    if (c.length) { eat(c[0]); return ITEMS[c[0]].name; } var f = Object.keys(D.FOODS).filter(function (k) { return (S().inv[k] || 0) >= 1; }).sort(function (a, b) { return D.FOODS[b] - D.FOODS[a]; }); if (!f.length) return null;
    var k = lack <= 2 ? f[f.length - 1] : f[0]; S().inv[k]--; heal(D.FOODS[k] + 1); L.emit('eat', { k: k }); return D.MATS[k][0];
  }

  // ---------- クラフト ----------
  function list(at) { return RECIPES.filter(function (r) { return r.at === at && !(r.once && S().made[r.out]); }); }
  function jobs(o) { return S().crafts.filter(function (c) { return c.o === o.id; }); }
  function craft(id, o) {
    var r = RID[id]; if (!r || S().level < r.lv && !S().free) return 'lv'; if (r.t && jobs(o).length >= QUEUE) return 'queue'; if (!L.pay(r.cost)) return 'lack'; if (!r.t) { finish(r); return 'ok'; }
    var q = jobs(o), st = q.length ? Math.max(S().time, q[q.length - 1].end) : S().time; S().crafts.push({ o: o.id, r: id, st: st, end: st + r.t * HOUR }); return 'ok';
  }
  // 戻り値 { r:'ok'|'lack'|'no', m: 見つけた物, first }
  function mix(ks) {
    ks = ks.filter(Boolean); if (ks.length < 2) return { r: 'few' }; var need = {}; ks.forEach(function (k) { need[k] = (need[k] || 0) + 1; }); if (!L.can(need) && !S().free) return { r: 'lack' }; var key = ks.slice().sort().join(), m = MIXES.filter(function (q) { return q.of.slice().sort().join() === key; })[0];
    if (!m) { var near = MIXES.some(function (q) { if (S().found && S().found[q.out]) return false; var left = q.of.slice(), n = 0; ks.forEach(function (k) { var i = left.indexOf(k); if (i >= 0) { left.splice(i, 1); n++; } }); return n >= 2; }); return { r: 'no', near: near }; }
    L.pay(need); S().found = S().found || {}; var first = !S().found[m.out]; S().found[m.out] = 1; finish(m); if (first) L.hearts(6); return { r: 'ok', m: m, first: first };
  }
  function finish(r) { if (ITEMS[r.out]) give(r.out, r.n); else { L.gain(r.out, r.n); S().made[r.out] = (S().made[r.out] || 0) + r.n; L.emit('made', { k: r.out, n: r.n }); } }
  function step(dt) {
    var s = S(), c = s.crafts; for (var i = 0; i < c.length; i++) if (s.time >= c[i].end || !W.objs.get(c[i].o)) { var r = RID[c[i].r]; c.splice(i--, 1); if (r) finish(r); }
    if (s.hp < s.hpMax) s.hp = Math.min(s.hpMax, s.hp + (dt || 0) * (s.hp > 0 ? has('moon') ? .16 : .035 : 0));
  }
  KM.Items = { ITEMS: ITEMS, RECIPES: RECIPES, RID: RID, MIXES: MIXES, mix: mix, has: has, useKey: useKey, eatMat: eatMat, QUEUE: QUEUE, stackOf: stackOf, count: count, give: give, take: take, use: use, eat: eat, quick: quick, heal: heal, toStash: toStash, fromStash: fromStash, sort: sort, list: list, jobs: jobs, craft: craft, step: step };
})();
