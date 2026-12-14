/* こもれび村：村のくらし（時間・季節・住民・仕事・お願い・村レベル）。画面には触らない。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, V = U.V, D = KM.D, W = KM.World, B = D.BID, BL = D.BLOCKS, OB = D.OBJS;
  var S = null, ev = [], folk = [], L = { hooks: [] }, homes = [], slots = [], stat = null, tSlow = 0, tRoom = 0, pathBudget = 0, spots = [], rr = 0;
  var SPEED = 2.1, HOUR = D.DAY / 24, OUT = 3, WAKE = 6, SLEEP = 21.3;
  var YIELD = { carrot: 2, tomato: 3, wheat: 3, pumpkin: 2 }, CROP_H = 20;      // 畑：植えてから約20時間で実る
  function emit(t, o) { ev.push(Object.assign({ t: t }, o || {})); }
  function hour() { return (S.time / HOUR) % 24; } function day() { return Math.floor(S.time / D.DAY); } function season() { return Math.floor(day() / D.SEASON_DAYS) % 4; }
  function gain(k, n, p) { S.inv[k] = (S.inv[k] || 0) + n; S.got[k] = (S.got[k] || 0) + n; if (p) emit('gain', { k: k, n: n, p: p }); }
  function can(cost, n) { for (var k in cost) if ((S.inv[k] || 0) + 1e-6 < cost[k] * (n || 1)) return false; return true; }
  function pay(cost, n) { if (S.free) return true; if (!can(cost, n)) return false; for (var k in cost) S.inv[k] -= cost[k] * (n || 1); return true; }
  function refund(cost, n) { for (var k in cost) S.inv[k] = (S.inv[k] || 0) + cost[k] * (n || 1); }

  // ---------- ハートと村レベル ----------
  function hearts(n, p) { S.hearts += n; emit('hearts', { n: n, p: p }); while (S.level < 11 && S.hearts >= D.LEVELS[S.level + 1]) { S.level++; S.queue = Math.min(6, (S.queue || 0) + 2); var c = S.level * 60; gain('coin', c); emit('level', { lv: S.level, items: unlocks(S.level), coin: c, free: L.freeBeds }); } }
  // まだ使えない物か（bp は 商人から設計図を買うもの）
  function locked(d) { return !S.free && (d.bp ? !S.bp[d.key] : d.lv > S.level); }
  function unlocks(lv) { return D.PRINTS.filter(function (p) { return p.lv === lv; }).concat(D.OLIST.filter(function (o) { return o.cat && !o.bp && o.lv === lv; }), D.BLOCKS.filter(function (b) { return b && b.cat && b.lv === lv && !b.hidden; })); }

  // ---------- 村のようす ----------
  function survey() {
    var s = { deco: 0, fun: {}, flowers: 0, paths: 0, crops: 0, ripe: 0, types: {}, benches: [], funObjs: [], jobs: [] }, c = {};
    W.objs.forEach(function (o) { var d = OB[o.type]; s.types[o.type] = (s.types[o.type] || 0) + 1; if (d.crop) { s.crops++; if (o.g >= 3) s.ripe++; } if (d.job) s.jobs.push(o); if (d.fun) { s.fun[o.type] = 1; s.funObjs.push(o); } if (o.mine) { c[o.type] = (c[o.type] || 0) + 1; if (d.flower) s.flowers++; } });
    for (var k in c) s.deco += Math.pow(c[k], .85) * (OB[k].deco || 0); s.paths = S.paths; s.funN = Object.keys(s.fun).length; var rk = {}; W.rooms.forEach(function (r) { if (r.def && r.def.fun && r.roof > .5) { s.funN += 2; rk[r.kind] = 1; } }); s.rooms = rk; stat = s; return s;
  }
  function refreshRooms() {
    W.findRooms(); homes = W.rooms.filter(function (r) { return r.kind === 'home' && r.roof > .5; }); var beds = {}, used = {};
    homes.forEach(function (h) { h.beds.forEach(function (b) { beds[b.id] = h; }); });
    folk.forEach(function (r) { if (r.home && (!beds[r.home] || used[r.home])) r.home = 0; if (r.home) used[r.home] = 1; });
    var free = Object.keys(beds).filter(function (b) { return !used[b]; }).sort(function (a, b) { return beds[b].quality - beds[a].quality; });
    folk.forEach(function (r) { if (!r.home && free.length) { r.home = +free.shift(); r.act = null; } r.room = beds[r.home] || null; }); L.freeBeds = free.length; L.beds = Object.keys(beds).length;
    W.rooms.forEach(function (r) { if (!r.kind || r.roof <= .5) return; if (r.kind === 'mine') { if (!S.known.mine) { S.known.mine = 1; emit('room', { name: 'わたしの家', room: r, text: 'わたしの家ができた！ 夕方6時半から ベッドでねられるよ' }); } } else if (r.kind === 'home') { if (!S.known['h' + r.id]) { S.known['h' + r.id] = 1; emit('room', { name: '家', room: r, text: '家ができた！（' + r.beds.length + '人ぶん）' }); } } else if (!S.known['r' + r.kind + r.id]) { S.known['r' + r.kind + r.id] = 1; emit('room', { name: r.def.name, room: r, text: '「' + r.def.name + '」がオープン！' }); if (!S.known['k' + r.kind]) { S.known['k' + r.kind] = 1; hearts(10, mid(r)); } } });
    if (!S.known.roofTip && W.rooms.some(function (r) { return r.beds.length && r.roof <= .5; })) { S.known.roofTip = 1; emit('toast', { icon: '🏠', text: 'かべは ばっちり！ 屋根をつけると「家」になるよ' }); }
    assignJobs();
  }
  // 家のベッドとして数えられていないベッドと、そのわけ
  function badBeds() { var ok = {}, out = []; homes.forEach(function (h) { h.beds.forEach(function (b) { ok[b.id] = 1; }); }); W.objs.forEach(function (o) { if (!OB[o.type].bed || ok[o.id]) return; var r = W.rooms.filter(function (q) { return q.beds.indexOf(o) >= 0; })[0]; out.push({ o: o, why: !r ? 'かべとドアで 囲まれていない' : '屋根が たりない' }); }); return out; }
  function mid(r) { var c = r.cells[r.cells.length >> 1]; return [c[0] + .5, r.y + 1, c[1] + .5]; }
  function assignJobs() {
    var s = survey(); slots = []; var nf = Math.ceil(s.crops / 10); for (var i = 0; i < Math.min(nf, 8); i++) slots.push({ key: 'farm' + i, k: 'farm' });
    W.rooms.forEach(function (r) { if (r.def && r.roof > .5) for (var i = 0; i < r.def.workers; i++) slots.push({ key: r.kind + r.id + '_' + i, k: r.kind, room: r }); });
    s.jobs.forEach(function (o) { for (var i = 0; i < (OB[o.type].w > 1 && o.type !== 'forge' ? 2 : 1); i++) slots.push({ key: o.type + o.id + '_' + i, k: OB[o.type].job, obj: o }); });
    var by = {}; slots.forEach(function (q) { by[q.key] = q; }); var used = {};
    folk.forEach(function (r) { if (r.job && (!by[r.job] || used[r.job])) { r.job = null; if (r.act && r.act.k === 'work') r.act = null; } if (r.job) used[r.job] = 1; });
    var free = slots.filter(function (q) { return !used[q.key]; }); folk.forEach(function (r) { if (!r.job && free.length) { var q = free.shift(); r.job = q.key; emit('job', { r: r, k: q.k }); } r.slot = r.job ? by[r.job] : null; });
  }
  function foodStock() { var n = 0; for (var k in D.FOODS) n += Math.floor(S.inv[k] || 0); return n; }
  function comfort(r) {
    var pop = Math.max(1, folk.length), o = {}; o.home = r ? (r.room ? r.room.quality * .30 : 0) : 0; o.food = r ? (r.food ? 12 + r.food * 3.3 : 0) : 0; o.beauty = U.clamp(stat.deco / (14 + pop * 6), 0, 1) * 20; o.fun = U.clamp(stat.funN / (3 + pop * .45), 0, 1) * 15; o.friend = r ? r.friend / 10 : 0; o.total = Math.round(o.home + o.food + o.beauty + o.fun + o.friend); return o;
  }
  function town() {
    if (!stat) survey(); var t = { home: 0, food: 0, beauty: 0, fun: 0, friend: 0, total: 0 }; if (!folk.length) { var c = comfort(null); return { home: 0, food: 0, beauty: c.beauty, fun: c.fun, friend: 0, total: Math.round(c.beauty + c.fun) }; }
    folk.forEach(function (r) { var c = comfort(r); r.hap = c.total; for (var k in t) t[k] += c[k]; }); for (var k in t) t[k] /= folk.length; t.total = Math.round(t.total); return t;
  }

  // ---------- お願い ----------
  function wishText(w) { var q = D.WISHES[w.i]; return q.text.replace('{item}', w.item && OB[w.item] ? OB[w.item].name : ''); }
  function wishOk(r, w) {
    var q = D.WISHES[w.i]; if (q.k === 'home') return !!r.room && r.room.objs.some(function (o) { return o.type === w.item || (w.item === 'bed' && o.type === 'bedB' && 0); }) && (w.item !== 'bed' || r.room.quality >= 60);
    if (q.k === 'homeN') return !!r.room && r.room.objs.length >= q.n; if (q.k === 'town') return (stat.types[q.item] || 0) >= q.n; if (q.k === 'flowers') return stat.flowers >= q.n; if (q.k === 'paths') return S.paths >= q.n;
    if (q.k === 'room') return !!stat.rooms[q.item]; if (q.k === 'pop') return folk.length >= q.n; return false;
  }
  // かなえ方のヒント
  function wishHow(w) {
    var q = D.WISHES[w.i], d; if (q.k === 'pop') return '住民は「家の中のベッド」の数だけ 船で来るよ。家を建てて ベッドをふやそう（いま ベッド' + L.beds + '・あき' + L.freeBeds + '）'; if (q.k === 'bring') return '手に入れ方：' + D.MATS[q.item][1] + '。持って 話しかけてね'; if (q.k === 'home') { d = OB[w.item]; return 'この子の家の中に「' + d.name + '」を置こう（つくる→' + d.cat + '）'; } if (q.k === 'homeN') return 'この子の家の中に 家具を' + q.n + 'こ 置こう';
    if (q.k === 'town') { if (q.item === 'sakura') return '「つくる」→「にわ」の さくらのなえを 植えて そだてよう'; d = OB[q.item]; return '村に「' + d.name + '」を' + (q.n > 1 ? q.n + 'こ ' : '') + '置こう（つくる→' + d.cat + '）'; } if (q.k === 'flowers') return '「つくる」→「にわ」の花を 植えよう'; if (q.k === 'paths') return '「つくる」→「道と地面」で 道をしこう';
    if (q.k === 'room') { var p = D.PRINTS.filter(function (a) { return a.key === q.item; })[0]; if (p) return '「つくる」→「お店」の「' + p.name + '」を 建てよう'; d = D.ROOMS.filter(function (a) { return a.key === q.item; })[0]; return 'かべ・ドア・屋根のある部屋に ' + Object.keys(d.need).map(function (k) { return OB[k].name + d.need[k]; }).join('・') + 'を置こう'; } return '';
  }
  function wishProg(r, w) { var q = D.WISHES[w.i]; if (q.k === 'bring') return [Math.floor(S.inv[q.item] || 0), q.n]; if (q.k === 'flowers') return [stat.flowers, q.n]; if (q.k === 'paths') return [S.paths, q.n]; if (q.k === 'town') return [stat.types[q.item] || 0, q.n]; if (q.k === 'pop') return [folk.length, q.n]; if (q.k === 'homeN') return [r.room ? r.room.objs.length : 0, q.n]; return null; }
  function newWish(r) {
    var act = {}; folk.forEach(function (f) { if (f.wish) act[f.wish.i] = 1; }); var c = [];
    D.WISHES.forEach(function (q, i) { if (q.min > S.level || act[i] || S.done[i] || r.last === i) return; if (q.k === 'town' && OB[q.item].lv > S.level) return; if (q.item === 'sakura' && S.level < 3) return; var it = q.item === 'fav' ? r.fav : q.item; if (q.k === 'home' && (OB[it].lv > S.level || it === 'bed')) return; var w = { i: i, item: it }; if (wishOk(r, w)) { if (q.k !== 'home' && q.k !== 'homeN') S.done[i] = 1; return; } c.push(w); if (q.k === 'home' || q.k === 'room') c.push(w); });
    if (!c.length) { r.wait = S.time + D.DAY * .5; return; } r.wish = U.pick(c); emit('newwish', { r: r });
  }
  function grant(r) {
    var w = r.wish, q = D.WISHES[w.i]; r.wish = null; r.last = w.i; r.wait = S.time + D.DAY * U.lerp(.25, .6, Math.random()); r.friend = Math.min(100, r.friend + 18); if (q.k !== 'home' && q.k !== 'homeN' && q.k !== 'bring') S.done[w.i] = 1;
    S.wishes++; var g = U.pick(S.level < 3 ? [['wood', 12], ['straw', 10], ['stone', 10]] : [['wood', 20], ['clay', 14], ['iron', 5], ['stone', 18]]); gain(g[0], g[1]); emit('wish', { r: r, w: w, hearts: q.hearts, gift: g }); hearts(q.hearts, V.add(r.p, [0, 1.4, 0])); r.emo = { k: '♥', t: 4 }; r.joy = 3;
  }
  function give(r) { var q = r.wish && D.WISHES[r.wish.i]; if (!q || q.k !== 'bring' || (S.inv[q.item] || 0) < q.n) return false; S.inv[q.item] -= q.n; grant(r); return true; }

  // ---------- 住民 ----------
  function person(i, o) { var f = D.FOLK[i], M = KM.Models; return Object.assign({ i: i, name: f[0], sp: f[1], pers: f[2], fav: f[5], a: M ? M.hex(f[3]) : [1, 1, 1], b: M ? M.hex(f[4]) : [1, 1, 1], p: [0, 0, 0], yaw: 0, home: 0, job: null, friend: 10, food: 2, hap: 40, wish: null, wait: 0, day: 0, sd: i * 1.7, move: 0, walk: 0, path: null, act: null, goal: null, emo: null, lt: [1, 0], said: {} }, o || {}); }
  function nextFolk() { var have = {}, sp = {}; folk.forEach(function (r) { have[r.i] = 1; sp[r.sp] = (sp[r.sp] || 0) + 1; }); (S.boat.who || []).forEach(function (i) { have[i] = 1; sp[D.FOLK[i][1]] = (sp[D.FOLK[i][1]] || 0) + 1; }); var c = []; D.FOLK.forEach(function (f, i) { if (!have[i]) c.push([i, (sp[f[1]] || 0) + Math.random() * .9]); }); c.sort(function (a, b) { return a[1] - b[1]; }); return c.length ? c[0][0] : -1; }
  function fest() { var h = hour(); return (day() % D.SEASON_DAYS) === D.SEASON_DAYS - 1 && h >= 18 && h < 21.2 && folk.length >= 3; }
  function festPlace() { if (L.festC && L.festV === day()) return L.festC; var o = null;['fountain', 'campfire', 'clocktower', 'well', 'bench'].some(function (k) { W.objs.forEach(function (q) { if (!o && q.type === k) o = q; }); return o; }); var c = o ? W.center(o) : [W.START[0] + .5, W.ground(W.START[0], W.START[1]), W.START[1] + .5]; L.festC = c; L.festV = day(); return c; }
  function go(r, cell, act) {                              // cell まで歩いて act をする
    if (pathBudget <= 0) { r.act = { k: 'idle', until: L.t + .2 + Math.random() * .3 }; return; } pathBudget--; var p = W.path(r.p, cell, 4200);
    if (!p) { r.fail = (r.fail || 0) + 1; if (r.fail > 3) { var s = W.snap(cell[0], cell[1], cell[2]); if (s) { r.p = [s[0] + .5, s[1], s[2] + .5]; emit('puff', { p: r.p.slice() }); } r.fail = 0; r.act = act; begin(r); return; } r.act = { k: 'idle', until: L.t + 1 + Math.random() * 2 }; return; }
    r.fail = 0; r.path = p; r.pi = 1; r.goal = act; r.act = null;
  }
  function begin(r) { var a = r.act; if (!a) return; if (a.dur) a.until = L.t + a.dur; if (a.pos) r.p = a.pos.slice(); if (a.yaw !== undefined) r.yawT = a.yaw; if (a.k === 'sleep') r.emo = null; }
  function face(a, b) { return Math.atan2(b[0] - a[0], b[2] - a[2]); }
  function seatOf(o, k) { var c = W.center(o), d = OB[o.type], y = o.rot * Math.PI / 2, off = d.w > 1 ? (k ? .45 : -.45) : 0; return { pos: [c[0] + Math.cos(y) * off + Math.sin(y) * .08, o.y + (d.seat === .5 ? .42 : .40), c[2] - Math.sin(y) * off + Math.cos(y) * .08], yaw: y }; }
  function seatFree(o, k) { return !folk.some(function (f) { var a = f.act || f.goal; return a && a.seat === o.id + '_' + k; }); }
  function stationSpot(r, o) { var b = W.beside(o); if (!b.length) return null; var c = W.center(o), f = [Math.sin(o.rot * Math.PI / 2), Math.cos(o.rot * Math.PI / 2)], n = 0; folk.forEach(function (q) { if (q !== r && q.slot && q.slot.obj === o) n++; }); b.sort(function (p, q) { function s(a) { return -((a[0] + .5 - c[0]) * f[0] + (a[2] + .5 - c[2]) * f[1]) + Math.abs((a[0] + .5 - c[0]) * f[1]) * .1 + (folk.some(function (g) { return g !== r && Math.hypot(g.p[0] - a[0] - .5, g.p[2] - a[2] - .5) < .5; }) ? 5 : 0); } return s(p) - s(q); }); return b[0]; }
  var TOOL = { chop: 't_axe', hoe: 't_hoe', fish: 't_rod', read: 't_book', craft: null, wave: null };
  function work(r) {
    var q = r.slot, J = D.JOBS[q.k], o = q.obj, c, spot, tool = TOOL[J.anim], R = Math.random();
    if (q.k === 'quarry') tool = 't_pick'; if (q.k === 'forge' || q.k === 'workshop') tool = 't_hammer';
    if (q.k === 'farm') {
      var best = null, bs = 1e9; W.objs.forEach(function (k) { if (!OB[k.type].crop || (k.busy && k.busy > L.t)) return; var d = Math.hypot(k.x - r.p[0], k.z - r.p[2]) - (k.g >= 3 ? 40 : 0) + Math.random() * 6; if (d < bs) { bs = d; best = k; } });
      if (best) { best.busy = L.t + 25; spot = W.snap(best.x, best.y, best.z); if (spot) return go(r, spot, { k: 'work', anim: best.g >= 3 ? 'pick' : 'hoe', tool: best.g >= 3 ? null : 't_hoe', dur: best.g >= 3 ? 2.2 : 5, crop: best.id }); }
      return leisure(r);
    }
    if (q.room) { var list = q.room.objs.filter(function (k) { return OB[k.type].station || k.type === 'counter' || k.type === 'bookshelf' || k.type === 'easel' || k.type === 'piano'; }); o = U.pick(list.length ? list : q.room.objs); }
    if (q.k === 'lumber' && R < .55) { var trees = []; W.objs.forEach(function (k) { if (OB[k.type].tree && Math.hypot(k.x - q.obj.x, k.z - q.obj.z) < 16) trees.push(k); }); if (trees.length) o = U.pick(trees); }
    if (!o) return leisure(r); spot = stationSpot(r, o); if (!spot) return leisure(r); c = W.center(o);
    var p = [spot[0] + .5, spot[1], spot[2] + .5], yaw = face(p, c); if (q.k === 'fishing') { for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; for (var d = 1; d < 5; d++) { var x = Math.floor(p[0] + Math.sin(a) * d), z = Math.floor(p[2] + Math.cos(a) * d); if (W.waterAt(x, W.SEA - 1, z) && W.ground(x, z) < W.SEA) { yaw = a; i = 9; break; } } } }
    go(r, spot, { k: 'work', anim: J.anim, tool: tool, dur: 12 + R * 14, yaw: yaw, job: q.k });
  }
  function leisure(r) {
    var R = Math.random(), h = hour(), o, spot, c;
    if (fest()) { c = festPlace(); var n = folk.indexOf(r), a = n / folk.length * 6.283 + .3, rad = 3 + Math.min(4, folk.length * .16) + (n % 2) * .9; spot = W.snap(c[0] + Math.sin(a) * rad, c[1], c[2] + Math.cos(a) * rad); if (spot) return go(r, spot, { k: 'dance', dur: 20, yaw: face([spot[0] + .5, 0, spot[2] + .5], c) }); }
    if (R < .30 && folk.length > 1) { var f = U.pick(folk); if (f !== r && f.act && f.act.k !== 'sleep' && f.act.k !== 'sit' && !f.path && !f.talk && Math.hypot(f.p[0] - r.p[0], f.p[2] - r.p[2]) < 40) { var at = Math.random() * 6.28; spot = W.snap(f.p[0] + Math.sin(at) * 1.2, f.p[1], f.p[2] + Math.cos(at) * 1.2); if (spot && Math.hypot(spot[0] + .5 - f.p[0], spot[2] + .5 - f.p[2]) > .6) return go(r, spot, { k: 'chat', dur: 7 + Math.random() * 6, with: f.i }); } }
    if (R < .72 && spots.length) { o = U.pick(spots); if (W.objs.get(o.id) === o && Math.hypot(o.x - r.p[0], o.z - r.p[2]) < 70) { if (OB[o.type].seat) { var k = OB[o.type].w > 1 ? Math.random() * 2 | 0 : 0; if (seatFree(o, k)) { var st = seatOf(o, k), b = W.beside(o); if (b.length) return go(r, U.pick(b), { k: 'sit', dur: 14 + Math.random() * 18, pos: st.pos, yaw: st.yaw, seat: o.id + '_' + k, back: 1 }); } } else { spot = stationSpot(r, o) || null; var bs = W.beside(o); if (bs.length) { spot = U.pick(bs); c = W.center(o); return go(r, spot, { k: 'look', dur: 6 + Math.random() * 9, yaw: face([spot[0] + .5, 0, spot[2] + .5], c), joy: 1 }); } } } }
    if (R < .82 && r.room && r.room.cells.length) { c = U.pick(r.room.cells); return go(r, [c[0], r.room.y, c[1]], { k: 'look', dur: 6 + Math.random() * 8 }); }
    var base = r.room ? mid(r.room) : [W.START[0], 14, W.START[1]]; for (var i = 0; i < 5; i++) { var an = Math.random() * 6.28, d = 4 + Math.random() * 12, x = base[0] + Math.sin(an) * d, z = base[2] + Math.cos(an) * d, y = W.ground(x, z); if (y > W.SEA && Math.abs(y - r.p[1]) < 5 && !W.waterAt(x | 0, y, z | 0)) { spot = W.snap(x, y, z); if (spot) return go(r, spot, { k: 'look', dur: 3 + Math.random() * 6 }); } } r.act = { k: 'idle', until: L.t + 2 };
  }
  function shift(r) { var h = hour(), o = (r.i % 7) * .12; if (h >= SLEEP + o && !fest() || h < WAKE + o * 1.5) return 'night'; return h >= 9 && h < 16.5 && r.slot ? 'work' : 'free'; }
  function decide(r) {
    var s = shift(r); r.sh = s;
    if (s === 'night') {
      var bed = r.home && W.objs.get(r.home); if (bed) { var b = W.beside(bed), c = W.center(bed), y = bed.rot * Math.PI / 2; if (b.length) return go(r, b[0], { k: 'sleep', dur: 9999, pos: [c[0] + Math.sin(y) * .42, bed.y + .36, c[2] + Math.cos(y) * .42], yaw: y, back: 1 }); }
      var f = null; W.objs.forEach(function (q) { if (q.type === 'campfire') f = q; }); var sp = f && stationSpot(r, f) || W.snap(W.START[0] + (r.i % 5) - 2, 14, W.START[1] - 2 - (r.i % 3)); if (sp) return go(r, sp, { k: 'doze', dur: 60 }); r.act = { k: 'doze', until: L.t + 30 }; return;
    }
    if (s === 'work') return work(r); leisure(r);
  }
  function stepFolk(r, dt) {
    r.t = L.t; if (r.emo && (r.emo.t -= dt) <= 0) r.emo = null; if (r.joy > 0) r.joy -= dt; if (r.talk) { r.move = U.lerp(r.move, 0, Math.min(1, dt * 10)); r.yaw += U.angle(r.yaw, r.yawT || 0) * Math.min(1, dt * 8); return; }
    if (r.path) {
      var c = r.path[r.pi]; if (!c) { r.path = null; r.act = r.goal; r.goal = null; begin(r); return; }
      var tx = c[0] + .5, tz = c[2] + .5, dx = tx - r.p[0], dz = tz - r.p[2], d = Math.hypot(dx, dz), sp = SPEED * (r.sh === 'night' ? 1.15 : 1) * (S.rain > .4 ? 1.2 : 1), st = sp * dt; r.move = U.lerp(r.move, 1, Math.min(1, dt * 8)); r.walk += dt * sp * 4.6;
      if (d > .02) r.yaw += U.angle(r.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 9); if (d <= st) { r.p[0] = tx; r.p[2] = tz; r.pi++; var n = r.path[r.pi]; if (n && !W.stand(n[0], n[1], n[2])) { r.path = null; r.act = null; } } else { r.p[0] += dx / d * st; r.p[2] += dz / d * st; }
      var k = d < .75 ? 1 : 0, gy = k ? c[1] : r.path[r.pi - 1] ? r.path[Math.max(0, r.pi - 1)][1] : c[1]; r.p[1] += (gy - r.p[1]) * Math.min(1, dt * 16); if (r.path && shift(r) !== r.sh && (r.sh !== 'night')) { r.path = null; r.act = null; } return;
    }
    r.move = U.lerp(r.move, 0, Math.min(1, dt * 10)); var a = r.act;
    if (!a) { if (r.back) { var s = W.snap(r.back[0], r.back[1], r.back[2]); if (s) r.p = [s[0] + .5, s[1], s[2] + .5]; r.back = null; } if (pathBudget > 0) decide(r); return; }
    if (a.back && !r.back) { var bb = r.lastCell || null; r.back = bb || [r.p[0], r.p[1], r.p[2]]; }
    if (a.yaw !== undefined) r.yaw += U.angle(r.yaw, a.yaw) * Math.min(1, dt * 7);
    if (a.k === 'chat') { var f = folk.find(function (q) { return q.i === a.with; }); if (f) { r.yaw += U.angle(r.yaw, face(r.p, f.p)) * Math.min(1, dt * 6); if (!f.path && f.act && !f.talk && f.act.k !== 'sleep' && f.act.k !== 'sit') f.yaw += U.angle(f.yaw, face(f.p, r.p)) * Math.min(1, dt * 4); if (Math.random() < dt * .35) (Math.random() < .5 ? r : f).emo = { k: U.pick(['♪', '♥', '！', '…', '♪']), t: 1.8 }; } }
    if (a.joy && Math.random() < dt * .12) r.emo = { k: '♪', t: 1.6 };
    if (a.crop && L.t > a.until) { var cr = W.objs.get(a.crop); if (cr && OB[cr.type].crop) { if (cr.g >= 3) harvest(cr); else { cr.g = Math.min(3, cr.g + .35); touch(cr); } } }
    if (L.t > a.until || (a.k !== 'sleep' && a.k !== 'idle' && shift(r) !== r.sh) || (a.k === 'sleep' && (shift(r) !== 'night' || !W.objs.get(r.home))) || (fest() && a.k !== 'dance' && a.k !== 'idle')) r.act = null;
  }
  function touch(o) { if (KM.Gfx && KM.Gfx.refreshObj) KM.Gfx.refreshObj(o); }
  function harvest(o) { var k = OB[o.type].crop, n = YIELD[k]; o.g = 0; touch(o); gain(k, n, [o.x + .5, o.y + .8, o.z + .5]); S.harvest++; emit('harvest', { p: [o.x + .5, o.y + .4, o.z + .5] }); }

  // ---------- 1時間ごと ----------
  function onHour() {
    var h = Math.floor(hour() + .001), sea = season(), i; survey();
    // 仕事
    if (h >= 9 && h < 17) folk.forEach(function (r) { if (!r.slot) return; var J = D.JOBS[r.slot.k], e = (.6 + r.hap / 125) * OUT * (S.proj.tools ? 1.4 : 1), ok = true; if (J.use) { var u = {}; for (var k in J.use) { var kk = k; if (k === '*veg') kk = ['carrot', 'tomato', 'pumpkin'].sort(function (a, b) { return (S.inv[b] || 0) - (S.inv[a] || 0); })[0]; u[kk] = J.use[k]; } ok = can(u); if (ok) { for (k in u) S.inv[k] -= u[k]; e = 1.6; } else if (Math.random() < .3) r.emo = { k: '材料', t: 4 }; } if (ok && J.out) for (k in J.out) gain(k, J.out[k] * e, r.act && r.act.k === 'work' ? V.add(r.p, [0, 1.3, 0]) : null); if (J.hearts && folk.length > 1) { r.acc = (r.acc || 0) + J.hearts * .22; if (r.acc >= 1) { r.acc -= 1; hearts(1, V.add(r.p, [0, 1.3, 0])); } } });
    // ごはん
    if (h === 12 || h === 19) { var miss = 0; folk.forEach(function (r) { var b = null; for (var k in D.FOODS) if ((S.inv[k] || 0) >= 1 && (!b || D.FOODS[k] > D.FOODS[b] || (D.FOODS[k] === D.FOODS[b] && S.inv[k] > S.inv[b]))) b = k; if (b) { S.inv[b]--; r.food = D.FOODS[b]; } else { r.food = 0; miss++; r.emo = { k: 'ぐぅ', t: 6 }; } }); if (miss) emit('toast', { icon: '🍽', text: '食べものが ' + miss + '人ぶん足りないみたい…' }); }
    // 朝のハート
    if (h === 7 && folk.length) { town(); var sum = 0; folk.forEach(function (r) { var n = Math.max(1, Math.round(r.hap / 20)); sum += n; r.emo = { k: r.hap > 60 ? '♥' : '♪', t: 4 }; }); hearts(sum); emit('morning', { n: sum, food: foodStock(), day: day() + 1 }); folk.forEach(function (r) { r.gift = 0; }); }
    // 草木
    var rate = 3 / CROP_H * (sea === 3 ? .5 : sea === 1 ? 1.2 : 1) * (S.rain > .5 ? 1.5 : 1) * (S.proj.water ? 1.5 : 1), grow = [];
    W.objs.forEach(function (o) { var d = OB[o.type]; if (d.crop && (o.g || 0) < 3) { var a = Math.floor(o.g || 0); o.g = Math.min(3, (o.g || 0) + rate); if (Math.floor(o.g) !== a) touch(o); } else if (d.grow || o.type === 'stump') { o.g = (o.g || 0) + (o.type === 'stump' ? 1 / 40 : 1 / 26); if (o.g >= 1) grow.push(o); } if (o.ap && h === 6) { o.ap = 0; } });
    grow.forEach(function (o) { var k = o.type === 'stump' ? (o.was || 'tree') : U.pick(OB[o.type].grow), m = o.mine, x = o.x, y = o.y, z = o.z; W.remove(o); if (W.canPlace(k, x, y, z, 0)) W.add(k, x, y, z, 0, m ? { mine: 1 } : {}); });
    // しぜんの物が少しずつ もどる
    if (h % 3 === 0) for (i = 0; i < 160; i++) { var x = 4 + Math.random() * (W.W - 8) | 0, z = 4 + Math.random() * (W.W - 8) | 0, y = W.ground(x, z), g = W.get(x, y - 1, z), t = null, n = stat.types; if (g === B.grass) t = Math.random() < .75 ? ((n.tallgrass || 0) < 560 ? 'tallgrass' : null) : (n.rock || 0) < 170 ? 'rock' : null; else if (g === B.stone && y > W.SEA + 6) t = Math.random() < .5 ? ((n.orerock || 0) < 80 ? 'orerock' : null) : 'rock'; if (t && !mineNear(x, y, z, 4) && W.canPlace(t, x, y, z, 0)) { W.add(t, x, y, z, Math.random() * 4 | 0); if (i > 14) break; } }
    // めずらしい物も少しずつ もどる。流れ星は夜9時ごろ
    if (h % 6 === 0) seedRare(5); if (h === 21 && !fest() && (!S.got.star || S.proj.star || Math.random() < .6)) dropStar(); if (h === 12) W.objs.forEach(function (o) { if (o.type === 'starfall') W.remove(o); });
    L.hooks.forEach(function (f) { f(h); });
    if (h === 19 && S.nights < 3 && !fest()) emit('toast', { icon: '🌙', text: S.nights ? 'もうすぐ夜。明るい所か 家の中にいれば安全だよ' : 'もうすぐ夜…。暗い所には「かげ」が出るよ。家のベッドでねるか、剣を用意しよう' });
    // 天気
    if (h % 5 === 0) { var pr = [.24, .16, .22, .34][sea]; S.wet = day() > 0 && Math.random() < pr ? 1 : 0; if (S.wet && !S.saidRain) { S.saidRain = 1; emit('toast', { icon: '☔', text: '雨の日は 畑が早く育つよ' }); } }
    if (h === 6) { if (day() % D.SEASON_DAYS === 0 && day() > 0) emit('season', { s: sea }); if (day() % D.SEASON_DAYS === D.SEASON_DAYS - 1 && folk.length >= 3) emit('toast', { icon: '🏮', text: '今夜は おまつり！夕方6時から みんなが集まるよ' }); }
    if (h === 18 && fest()) { emit('fest', {}); hearts(10 + folk.length); folk.forEach(function (r) { r.act = null; r.path = null; }); S.fests++; }
  }
  var RARE = { coalrock: 64, goldrock: 26, crystalrock: 30, mushroom: 70, amberrock: 34, cactus: 46 };
  function seedRare(max) {                                 // max: 1種類につき何個まで足すか
    var c = {}, add = {}, n = 0; W.objs.forEach(function (o) { c[o.type] = (c[o.type] || 0) + 1; }); for (var i = 0; i < (max > 20 ? 120000 : 2000); i++) {
      var x = 4 + Math.random() * (W.W - 8) | 0, z = 4 + Math.random() * (W.W - 8) | 0, y = W.ground(x, z), g = W.get(x, y - 1, z), up = y - W.SEA, t = null, r = Math.random(); if (up < 1) continue;
      if (g === B.redrock) t = 'amberrock'; else if (g === B.sand) { if (W.biome(x, z) === 'desert') t = r < .85 ? 'cactus' : 'amberrock'; } else if (g === B.snow) { if (up > 4 && r < .4) t = 'crystalrock'; } else if (g === B.stone) t = up > 6 && r < .35 ? 'crystalrock' : up > 5 && r < .7 ? 'goldrock' : 'coalrock'; else if (g === B.grass) { if (up > 4 && r < .3) t = 'coalrock'; else if (r > .4 && treeNear(x, y, z)) t = 'mushroom'; } if (!t || (c[t] || 0) >= RARE[t] || (add[t] || 0) >= max || mineNear(x, y, z, 4) || !W.canPlace(t, x, y, z, 0)) continue;
      W.add(t, x, y, z, Math.random() * 4 | 0); c[t] = (c[t] || 0) + 1; add[t] = (add[t] || 0) + 1; n++;
    } return n;
  }
  function treeNear(x, y, z) { for (var i = -2; i <= 2; i++) for (var j = -2; j <= 2; j++) { var o = W.objAt(x + i, y, z + j); if (o && OB[o.type].tree) return true; } return false; }
  function dropStar() {
    var m = L.me || [W.START[0], 14, W.START[1]]; for (var i = 0; i < 80; i++) { var a = Math.random() * 6.283, r = 18 + Math.random() * 18, x = Math.floor(m[0] + Math.sin(a) * r), z = Math.floor(m[2] + Math.cos(a) * r); if (x < 6 || z < 6 || x > W.W - 7 || z > W.W - 7) continue; var y = W.ground(x, z), g = W.get(x, y - 1, z); if (y <= W.SEA || g !== B.grass && g !== B.sand && g !== B.snow && g !== B.stone || mineNear(x, y, z, 2) || !W.canPlace('starfall', x, y, z, 0, true)) continue; W.add('starfall', x, y, z, 0);
      emit('star', { p: [x + .5, y + .4, z + .5], dir: ['南', '南東', '東', '北東', '北', '北西', '西', '南西'][Math.round(((a + 6.283) % 6.283) / .7854) % 8] }); return; }
  }
  function mineNear(x, y, z, r) { for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) { var o = W.objAt(x + i, y, z + j); if (o && (o.mine || OB[o.type].crop)) return true; var b = BL[W.get(x + i, y - 1, z + j)]; if (!b.nat && b.id && !b.water) return true; if (W.get(x + i, y, z + j) && !BL[W.get(x + i, y, z + j)].nat) return true; } return false; }

  // ---------- 船 ----------
  function stepBoat(dt) {
    var b = S.boat; if (b.s === 'away') {
      if (L.freeBeds > 0 && folk.length < D.FOLK.length) { b.t += dt; L.boatIn = boatWait() - b.t; if (b.t > boatWait() && hour() > 6 && hour() < 21) { var n = Math.min(L.freeBeds, (folk.length < 2 ? 1 : 1 + Math.floor(S.level / 3) + (L.town.total > 65 ? 1 : 0)) + (S.proj.boat ? 1 : 0) + (folk.length ? S.queue || 0 : 0)); S.queue = Math.max(0, (S.queue || 0) - n); b.who = []; for (var i = 0; i < n; i++) { var k = nextFolk(); if (k >= 0) b.who.push(k); } b.s = 'in'; b.t = 0; emit('boat', { n: b.who.length }); } } else L.boatIn = null;
    } else if (b.s === 'in') { b.t += dt; if (b.t > 13) { b.s = 'dock'; b.t = 0; b.n = 0; } }
    else if (b.s === 'dock') { b.t += dt; if (b.n < b.who.length && b.t > 1.2 + b.n * 1.6) { var r = person(b.who[b.n], { p: [W.pier[0], W.pier[1], W.pier[2] - b.n * .2], yaw: Math.PI, day: day(), wait: S.time + 45 + Math.random() * 120, isNew: 1, food: 2 }); folk.push(r); b.n++; refreshRooms(); r.emo = { k: '！', t: 4 }; hearts(3, V.add(r.p, [0, 1.4, 0])); emit('arrive', { r: r }); } if (b.t > 6 + b.who.length * 1.6) { b.s = 'out'; b.t = 0; } }
    else if (b.s === 'out') { b.t += dt; if (b.t > 13) { b.s = 'away'; b.t = 0; b.who = []; } }
  }
  function boatWait() { return folk.length === 0 ? 6 : S.queue > 0 ? 14 : (folk.length < 3 ? 40 : U.lerp(200, 70, U.clamp((L.town.total - 25) / 60, 0, 1))) * (S.proj.boat ? .55 : 1); }
  function boatPos() { var b = S.boat, p = W.boat, k = b.s === 'dock' ? 0 : b.s === 'in' ? Math.pow(1 - b.t / 13, 1.5) : b.s === 'out' ? Math.pow(b.t / 13, 1.8) : 1; return b.s === 'away' ? null : { p: [p[0] + k * 14, p[1] + Math.sin(L.t * 1.3) * .05, p[2] + k * 62], yaw: Math.PI + (b.s === 'out' ? Math.PI * U.smooth(0, .25, b.t / 13) : 0) + k * .25, roll: Math.sin(L.t * 1.1) * .03, move: b.s !== 'dock' }; }

  // ---------- はじめの手引き ----------
  // id のある段は js/coach.js が キーの絵とやじるしで教える。tr は操作のれんしゅう（ハートのかわりにコイン）
  var GUIDE = [
    { id: 'right', tr: 1, n: 4, text: '右を 見てみよう', tip: '→ キーを おしたまま', f: function () { return [(S.tr || {}).right || 0, 10]; } },
    { id: 'left', tr: 1, n: 4, text: 'こんどは 左を 見てみよう', tip: '← キーを おしたまま', f: function () { return [(S.tr || {}).left || 0, 10]; } },
    { id: 'walk', tr: 1, n: 4, text: 'やじるしの所まで 歩いてみよう', tip: 'W A S D キー', f: function () { return [(S.tr || {}).walk || 0, 1]; } },
    { id: 'run', tr: 1, n: 4, text: '走ってみよう', tip: 'Shift を おしながら W', f: function () { return [(S.tr || {}).run || 0, 10]; } },
    { id: 'jump', tr: 1, n: 4, text: '3回 ジャンプしてみよう', tip: 'Space キー', f: function () { return [(S.tr || {}).jump || 0, 3]; } },
    { id: 'wood', text: '木を切って 木材を24あつめよう', tip: '木のそばで F キーをおす', tt: '木をタップ。はなれていても歩いて行くよ', f: function () { return [L.beds ? 24 : S.got.wood || 0, 24]; } }, { id: 'straw', text: '長い草をかって わらを12あつめよう', tip: '長い草のそばで F キー', tt: '長い草をタップ', f: function () { return [L.beds ? 12 : S.got.straw || 0, 12]; } },
    { id: 'dig', tr: 1, n: 4, text: '「シャベル」で 地面を 3回ほろう', tip: '2 で シャベルを持って F', f: function () { return [(S.tr || {}).dig || 0, 3]; } },
    { id: 'till', tr: 1, n: 4, text: '「くわ」で 草の地面を 3ますたがやそう', tip: '3 で くわを持って F', f: function () { return [(S.tr || {}).till || 0, 3]; } },
    { id: 'hut', text: '「わらの小屋」を建てよう', tip: 'B キーか「つくる」→「家」', tt: '「つくる」→「家」', f: function () { return [L.beds, 1]; } }, { id: 'boat', text: '船で来る住民を さん橋でむかえよう', tip: 'もうすぐ南の海から来るよ', f: function () { return [folk.length, 1]; } }, { id: 'talk', text: '住民に話しかけよう', tip: '近くで E キー', tt: 'その住民をタップ', f: function () { return [S.talks, 1]; } },
    { id: 'bag', tr: 1, n: 4, text: '「バッグ」を ひらいてみよう', tip: 'I キー。持ち物と 番号の中身を変えられる', f: function () { return [(S.tr || {}).bag || 0, 1]; } },
    { id: 'map', tr: 1, n: 4, text: '「地図」を ひらいてみよう', tip: 'M キー。砂漠や 雪の里も見られる', f: function () { return [(S.tr || {}).map || 0, 1]; } },
    { id: 'myhut', text: '夜の前に「わたしの小屋」を建てよう', tip: '「つくる」→「家」。夜の外には「かげ」が出る', n: 1, f: function () { return [stat.types.mybed || 0, 1]; } }, { id: 'sword', text: '作業台で「木の剣」を作ろう', tip: '作業台のそばで E キー', tt: '作業台をタップ', n: 1, f: function () { return [(S.made.swordWood || 0) + (S.made.swordStone || 0) + (S.made.swordIron || 0) + (S.made.bow || 0), 1]; } }, { id: 'sleep', text: '夜になったら 自分のベッドでねよう', tip: '夕方6時半から。たたかって 朝までねばってもいい', n: 1, f: function () { return [S.nights + (S.slept || 0), 1]; } },
    { text: '「畑セット」を建てて 食べものを作ろう', tip: '「つくる」→「しごと」', f: function () { return [stat.crops, 8]; } }, { id: 'seed', text: 'たがやした所に「たね」を 3つまこう', tip: '「つくる」→「にわ」の たね。くわ（3番）で たがやした所に F', n: 2, f: function () { return [S.sown || 0, 3]; } },
    { id: 'water', text: 'そだっている作物に 水をあげよう', tip: '手（1番）を持って 作物のそばで F', n: 4, f: function () { return [S.watered || 0, 1]; } }, { id: 'wish', text: '住民のお願いを1つ かなえよう', tip: '頭の上に「！」の住民に話しかける', f: function () { return [S.wishes, 1]; } }, { text: '家をふやして 住民を3人にしよう', tip: '住民は レベルではなく「家の中のベッド」の数だけ 船で来るよ', f: function () { return [folk.length, 3]; } },
    { text: '仕事場を1つ置こう', tip: '「しごと」の木こり場・釣り台など', f: function () { return [stat.jobs.length, 1]; } }, { id: 'beast', text: '動物と なかよくなろう', tip: '好きな食べ物を持って 動物のそばで E', n: 2, f: function () { return [S.tamed || 0, 1]; } }, { text: '「いちば」を置いて 物を売ってみよう', tip: '「しごと」にある。E で ひらく', n: 2, f: function () { return [S.got.coin || 0, 50]; } }, { id: 'komari', text: '旅の商人「コマリ」に 話しかけよう', tip: '昼（9〜18時）、さん橋の近くに お店を出している。E で話す', n: 3, f: function () { return [S.shopT || 0, 1]; } }, { id: 'fish', text: '釣りで1ぴき つりあげよう', tip: '道具の「つりざお」で水をクリック', f: function () { return [S.fishN, 1]; } }, { text: '窯で「鉄のインゴット」を焼こう', tip: '鉄3＋炭1。炭は黒い岩か、窯で木材をやく', n: 1, f: function () { return [S.made.ingot || 0, 1]; } }, { text: 'かじ場で「鉄のツルハシ」を作ろう', tip: '村レベル3で「かじ場」が建つ', n: 1, f: function () { return [S.made.pickIron || 0, 1]; } }, { text: '道を20マス しこう', tip: '「道と地面」。おしたまま動かすと続けて置ける', f: function () { return [S.paths, 20]; } }, { text: '花を10こ 植えよう', tip: '「にわ」', f: function () { return [stat.flowers, 10]; } },
    { text: 'くらを作って 動物に乗ろう', tip: '作業台：かわ3＋布1。馬・しか・アルパカ・いのしし', n: 2, f: function () { return [S.rode || 0, 1]; } }, { text: '住民を6人にしよう', tip: '家をふやして ベッドを6こに。「丸太のロッジ」なら 2人ずつ', f: function () { return [folk.length, 6]; } }, { text: '「村の工事」を1つ たのもう', tip: '村ノート（N）の「工事」。コインで 村がずっと便利になる', n: 3, f: function () { return [Object.keys(S.proj).length, 1]; } }, { id: 'desert', text: '東の「かげろう砂漠」へ 行ってみよう', tip: 'M で地図。歩いても行けるし、さん橋のガンジの船でも', n: 3, f: function () { return [S.known.desert || 0, 1]; } }, { text: 'パン屋さんを開こう', tip: '小麦があればパンが焼ける', f: function () { return [stat.rooms.bakery || 0, 1]; } }, { text: '流れ星をさがして「星のかけら」を手に入れよう', tip: '夜9時ごろ 落ちることがある。光っているよ', n: 1, f: function () { return [S.got.star || 0, 1]; } }, { id: 'snow', text: '北の「雪の里」へ 行ってみよう', tip: '砂漠の北の 細い道か、ガンジの船で。寒い海には めずらしい魚も', n: 3, f: function () { return [S.known.snow || 0, 1]; } }, { text: '住みやすさを60にしよう', tip: '村ノートで足りないものが分かる', f: function () { return [L.town.total, 60]; } }, { text: 'おまつりを楽しもう', tip: '季節の最後の日、夕方6時から', f: function () { return [S.fests, 1]; } }, { text: '「くみあわせ」で ひみつの物を1つ見つけよう', tip: '作業台の「くみあわせ」。ヒントが書いてあるよ', n: 2, f: function () { return [Object.keys(S.found || {}).length, 1]; } }, { text: '住民を12人にしよう', tip: '', f: function () { return [folk.length, 12]; } },
    { text: 'お店を3しゅるい ならべよう', tip: 'パン屋・ざっか屋・しょくどう・おふろ…', f: function () { return [Object.keys(stat.rooms).length, 3]; } }, { text: 'ふん水広場をつくろう', tip: '「広場」', f: function () { return [stat.types.fountain || 0, 1]; } }, { text: '満月の夜に出る「おおかげ」を たおそう', tip: '季節の2日目の夜。鉄の剣と料理を用意', n: 1, f: function () { return [S.boss || 0, 1]; } }, { text: '住民を20人にしよう', tip: '', f: function () { return [folk.length, 20]; } }, { text: '魚を8しゅるい 見つけよう', tip: '時間と場所で ちがう魚がつれる', f: function () { return [Object.keys(S.fish).length, 8]; } }, { text: '時計とうを建てよう', tip: '', f: function () { return [stat.types.clocktower || 0, 1]; } }, { text: '住民30人の「でんせつの町」へ', tip: '', f: function () { return [folk.length, 30]; } }
  ];
  function guide() { var g = GUIDE[S.extra && S.extra.length ? S.extra[0] : S.guide]; if (!g) return null; var q = g.f(); return { id: g.id, tr: g.tr, text: g.text, tip: g.tip, tt: g.tt, n: Math.min(Math.floor(q[0]), q[1]), of: q[1], i: S.guide }; }
  function stepGuide() { var g = guide(); if (g && g.n >= g.of) { if (S.extra && S.extra.length) S.extra.shift(); else S.guide++; var c = 0; if (g.tr) { if (!S.known['tr_' + g.id]) { S.known['tr_' + g.id] = 1; S.inv.coin = (S.inv.coin || 0) + TRCOIN; c = TRCOIN; } } else hearts(Math.min(20, 5 + GUIDE.slice(0, S.guide).filter(function (q) { return !q.tr; }).length)); emit('guide', { text: g.text, id: g.id, coin: c }); } }
  var TRCOIN = 10;
  function tr(id, n) { var g = guide(); if (!g || g.id !== id || !g.tr) return; S.tr = S.tr || {}; S.tr[id] = (S.tr[id] || 0) + n; if (S.tr[id] >= g.of) stepGuide(); }      // れんしゅうが すすんだ
  function skipTr() { var g = guide(); if (!g || !g.tr) return; if (S.extra && S.extra.length) S.extra.shift(); else S.guide++; }
  function practice() { S.tr = {}; var a = []; GUIDE.forEach(function (g, i) { if (g.tr && i < S.guide) a.push(i); }); S.extra = a.concat((S.extra || []).filter(function (i) { return a.indexOf(i) < 0; })); }      // はじめのれんしゅうを もう一度

  // ---------- まとめ ----------
  function step(dt) {
    L.t += dt; pathBudget = 2; var h0 = Math.floor(S.time / HOUR); S.time += dt; if (Math.floor(S.time / HOUR) !== h0) onHour();
    S.rain += (S.wet - S.rain) * Math.min(1, dt * .12); tRoom -= dt; if (W.roomsDirty && tRoom <= 0 && !L.building) { tRoom = .5; refreshRooms(); }
    tSlow -= dt; if (tSlow <= 0) { tSlow = 1; survey(); spots = stat.funObjs.filter(function (o) { return o.mine; }); L.town = town(); stepGuide(); if (!L.building) folk.forEach(function (r) { if (r.wish) { var q = D.WISHES[r.wish.i]; if (q.k !== 'bring' && wishOk(r, r.wish)) grant(r); } else if (S.time > r.wait && shift(r) !== 'night') { var n = 0; folk.forEach(function (f) { if (f.wish) n++; }); if (n < Math.max(2, folk.length * .5)) newWish(r); else r.wait = S.time + 40; } }); }
    stepBoat(dt); for (var i = 0; i < folk.length; i++) { var r = folk[(i + rr) % folk.length]; if (r.act && !r.act.back && !r.path) r.lastCell = [r.p[0], r.p[1], r.p[2]]; else if (r.path) r.lastCell = [r.p[0], r.p[1], r.p[2]]; stepFolk(r, dt); } rr++;
    if (Math.random() < dt * 4) folk.forEach(function (r) { var l = W.lightAt(r.p[0], r.p[1] + 1, r.p[2]); r.lt = [l[0] / 15, l[1] / 15]; });
  }
  function sleepTo(h) { var n = 0; while (Math.floor(hour()) !== h && n++ < 26) { S.time = (Math.floor(S.time / HOUR) + 1) * HOUR + .01; onHour(); } folk.forEach(function (r) { r.act = null; r.path = null; }); }
  function talk(r) {
    S.talks++; var a = [], h = hour(), g; if (r.isNew) { r.isNew = 0; r.friend += 5; return { lines: [D.SAY.first[0].replace('{me}', r.name)].concat(r.room ? ['これから家を見に行くんだ。楽しみ！'] : []) }; }
    if (r.wish) { var q = D.WISHES[r.wish.i], pr = wishProg(r, r.wish); return { lines: [{ genki: 'ねえねえ、聞いて！', non: 'あのねぇ…', shikkari: 'ひとつ お願いがあります。', tereya: 'あ、あの…もしよかったら…', monoshiri: 'ふむ、考えていたのだが…', sumashi: 'ちょっと よろしくて？' }[r.pers], wishText(r.wish) + (pr && q.k !== 'bring' ? '（いま ' + Math.min(pr[0], pr[1]) + '/' + pr[1] + '）' : '')].concat(q.k === 'bring' ? [] : ['💡 ' + wishHow(r.wish)]), give: q.k === 'bring' ? { item: q.item, n: q.n, ok: (S.inv[q.item] || 0) >= q.n } : null, wish: true }; }
    if (S.talkDay !== day()) { S.talkDay = day(); S.talked = {}; } if (!S.talked[r.i]) { S.talked[r.i] = 1; r.friend = Math.min(100, r.friend + 4); if (r.friend > 35 && Math.random() < .4) { g = U.pick([['wood', 8], ['stone', 6], ['straw', 8], ['clay', 5], ['iron', 2], ['apple', 3]]); gain(g[0], g[1]); } }
    if (!r.food) a = a.concat(D.SAY.hungry); if (!r.slot && S.level >= 2 && Math.random() < .4) a = a.concat(D.SAY.nojob); if (!a.length) { var p = D.TALK[r.pers].slice(); if (h > 19 || h < 5) p = p.concat(D.SAY.night); if (S.rain > .5) p = p.concat(season() === 3 ? D.SAY.snow : D.SAY.rain, season() === 3 ? D.SAY.snow : D.SAY.rain); if (r.room && r.room.quality > 60) p = p.concat(D.SAY.home); if (folk.length > 6) p.push(D.SAY.crowd[0].replace('{n}', folk.length)); p = p.concat(D.SAY[D.SEASONS[season()]]); var fresh = p.filter(function (x) { return !r.said[x]; }); if (!fresh.length) { r.said = {}; fresh = p; } var x = U.pick(fresh); r.said[x] = 1; a = [x]; }
    if (g) a.push('そうだ、これ あげる！「' + D.MATS[g[0]][0] + '」を' + g[1] + 'こ どうぞ！'); return { lines: a, gift: g };
  }
  function fresh(seed) { W.generate(seed); S = { v: 1, seed: seed, time: 8 * HOUR, hearts: 0, level: 1, v2: VER, inv: { wood: 5, straw: 4, sand: 4, dirt: 12, apple: 6 }, got: {}, known: {}, done: {}, fish: {}, fishN: 0, wishes: 0, talks: 0, harvest: 0, fests: 0, paths: 0, guide: 0, wet: 0, rain: 0, boat: { s: 'away', t: 0, who: [] }, player: null, talked: {}, hot: [] }; folk = []; seedRare(999); init(); }
  var DEF = { beasts: [], bar: null, hp: 10, hpMax: 10, bag: [], bagN: 12, stash: {}, eq: {}, crafts: [], made: {}, beat: 0, nights: 0, bp: {}, proj: {}, order: {}, queue: 0 };
  // 前の版のセーブ：新しい資源を足し、新しい手引きを先に見せる
  var VER = 4;
  function upgrade() {
    var v = S.v2 || 0; if (v >= VER) return; S.v2 = VER; var was = []; GUIDE.forEach(function (g, j) { if ((g.n || 0) <= v) was.push(j); }); var old = S.guide, i = old < was.length ? was[old] : GUIDE.length, ex = (S.extra || []).map(function (q) { return was[q]; }); if (old) GUIDE.forEach(function (g, j) { if ((g.n || 0) > v && j < i && !g.tr) ex.push(j); }); S.guide = i; S.extra = ex; seedRare(999); S.up = v < 3 ? 1 : 2;
  }
  function init() { for (var dk in DEF) if (S[dk] === undefined) S[dk] = typeof DEF[dk] === 'object' ? JSON.parse(JSON.stringify(DEF[dk])) : DEF[dk]; L.S = S; L.folk = folk; L.t = 0; L.freeBeds = 0; L.beds = 0; ev = []; stat = null; spots = []; L.building = 0; L.festV = -1; survey(); L.town = town(); refreshRooms(); ev = []; L.town = town(); }
  function save() { S.folk = folk.map(function (r) { return { i: r.i, p: (r.back || r.p).map(function (v) { return Math.round(v * 100) / 100; }), home: r.home, job: r.job, friend: r.friend, food: r.food, wish: r.wish, wait: r.wait, day: r.day, isNew: r.isNew, last: r.last, said: r.said }; }); return { s: S, w: W.save() }; }
  // 島が小さかったころのセーブ：地図が広がったぶん 場所をずらす
  function widen(s) { var o = W.OZ; function m(p) { if (p) p[2] += o; } m(s.player); (s.folk || []).forEach(function (f) { m(f.p); }); (s.beasts || []).forEach(function (b) { m(b.p); m(b.home); }); }
  function load(d) { var small = (d.w.v || 1) < 2; W.load(d.w, d.s.seed); S = d.s; if (small) { widen(S); S.grown = 1; } folk = (S.folk || []).map(function (f) { return person(f.i, f); }); if (S.boat.s !== 'away') S.boat = { s: 'away', t: 60, who: [] }; upgrade(); init(); }
  Object.assign(L, { fresh: fresh, load: load, save: save, step: step, hour: hour, day: day, season: season, gain: gain, can: can, pay: pay, refund: refund, hearts: hearts, unlocks: unlocks, town: null, comfort: comfort, foodStock: foodStock, wishText: wishText, wishHow: wishHow, locked: locked, badBeds: badBeds, boatWait: boatWait, wishProg: wishProg, give: give, talk: talk, harvest: harvest, guide: guide, tr: tr, skipTr: skipTr, practice: practice, boatPos: boatPos, sleepTo: sleepTo, seedRare: seedRare, dropStar: dropStar, GUIDE: GUIDE, fest: fest, festPlace: festPlace, shift: shift, face: face, emit: emit, touch: touch, slots: function () { return slots; }, homes: function () { return homes; }, stat: function () { return stat; }, events: function () { var e = ev; ev = []; return e; }, refreshRooms: refreshRooms, D: D });
  KM.Life = L;
})();
