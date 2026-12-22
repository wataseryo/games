// 街のきまり：地図の種類、建物のデータ、成長、お金、目標、保存（描画にはふれない）
'use strict';
(() => {
  const { clamp, smooth } = SC.U, W = 120, H = 92, GATE = 46, RAIL = 1, KEY = 'shiokaze-city-2-v1', ZR = 3;
  // ───── 地形。shoreD と riverD は「水ぎわまでの距離」（陸がプラス）
  const shoreD = (x, z) => H - 8 + 3 * Math.sin(x * .07) + 1.4 * Math.sin(x * .19 + 1) - z, riverX = z => W * .62 + 5 * Math.sin(z * .08 + .4) + 1.6 * Math.sin(z * .21);
  const riverD = (x, z) => Math.abs(x - riverX(z)) - 1.7;
  const kind = (x, z) => { const a = x + .5, b = z + .5, s = shoreD(a, b); if (s < 0) return 'sea'; if (riverD(a, b) < .85) return 'river'; if (z === RAIL || z === 0) return 'rail'; return s < 1.75 ? 'shore' : s < 5.2 ? 'sand' : 'grass'; };
  const K = []; for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) K.push(kind(x, z));
  const inMap = (x, z) => x >= 0 && z >= 0 && x < W && z < H, at = (x, z) => z * W + x;

  const T = {
    road: { n: '道路', cat: 'move', cost: 10, d: 'ドラッグで引く。川の上は橋になる' },
    avenue: { n: '大通り', cat: 'move', cost: 35, d: 'ドラッグで引く。ふつうの道路の2.5倍の車が通れる。道路の上に引くと広げられる' },
    rail: { n: '線路', cat: 'move', cost: 40, d: 'ドラッグで引く。道路と交わる所は踏切になる' },
    station: { n: '駅', cat: 'move', w: 4, d: 2, cost: 2000, r: 12, gives: 'transit', use: [6], txt: '線路のすぐとなりに建てる。2つあれば電車の路線をつくれる' },
    bus: { n: 'バス停', cat: 'move', w: 1, d: 1, cost: 200, r: 6, gives: 'transit', use: [0], txt: '2つ以上を路線でつなぐと、バスが走る' },
    house: { n: '家', cat: 'zone', zone: 1, w: 2, d: 2, cost: 120, lv: 5, cap: [8, 36, 110, 260, 560], up: [0, 240, 1200, 5000, 18000], use: [1, 3, 8, 18, 36], txt: '人が住む。近くに店や公園があるとビルに育つ', v: 6 },
    shop: { n: 'お店', cat: 'zone', zone: 2, w: 2, d: 2, cost: 200, lv: 3, jobs: [8, 30, 90], up: [0, 400, 2400], use: [2, 6, 14], r: 6, gives: 'shop', txt: '近くの家がよろこぶ。働く場所にもなる', v: 4, near: [0, 60, 500] },
    factory: { n: '工場', cat: 'zone', zone: 4, w: 3, d: 2, cost: 500, jobs: [40], use: [8], r: 5, bad: 1, txt: '働く場所がたくさん。でも近くの家はいやがる' },
    office: { n: '会社', cat: 'zone', zone: 3, w: 2, d: 2, cost: 800, lv: 4, jobs: [40, 140, 360, 800], up: [0, 2400, 9000, 30000], use: [4, 12, 28, 55], txt: '働く場所。駅の近くだと高いビルに育つ', v: 3 },
    wind: { n: '風車', cat: 'infra', free: 1, w: 1, d: 1, cost: 300, power: 40, txt: '電気を40つくる' },
    water: { n: '給水塔', cat: 'infra', free: 1, w: 1, d: 1, cost: 350, water: 50, txt: '水を50くばる' },
    solar: { n: '太陽光発電', cat: 'infra', free: 1, w: 2, d: 2, cost: 1200, power: 160, txt: '電気を160つくる' },
    plant: { n: '浄水場', cat: 'infra', free: 1, w: 3, d: 2, cost: 3000, water: 480, txt: '水を480くばる' },
    windsea: { n: '海の風車', cat: 'infra', w: 1, d: 1, cost: 3600, power: 480, on: 'sea', free: 1, txt: '海に建てる。電気を480つくる' },
    park: { n: '小さな公園', cat: 'life', w: 1, d: 1, cost: 150, r: 4, gives: 'park', use: [0], txt: 'すぐ近くの家がよろこぶ' },
    parkL: { n: 'ふん水公園', cat: 'life', w: 2, d: 2, cost: 700, r: 8, gives: 'park', use: [1], txt: '広いはんいの家がよろこぶ' },
    school: { n: '学校', cat: 'life', w: 3, d: 3, cost: 1200, r: 10, gives: 'school', use: [4], txt: 'マンションに育つのに必要' },
    hospital: { n: '病院', cat: 'life', w: 3, d: 2, cost: 2600, r: 11, gives: 'hospital', use: [8], txt: '高いマンションに育つのに必要' },
    koban: { n: '交番', cat: 'life', w: 1, d: 1, cost: 400, r: 7, gives: 'safe', use: [1], txt: '近くの家が安心してくらせる' },
    fire: { n: '消防署', cat: 'life', w: 3, d: 2, cost: 4500, r: 14, gives: 'safe', use: [5], txt: '広いはんいの家が安心してくらせる' },
    library: { n: '図書館', cat: 'life', w: 2, d: 2, cost: 2800, r: 10, gives: 'culture', use: [4], txt: '街の文化が育つ' },
    shrine: { n: '神社', cat: 'life', w: 2, d: 2, cost: 5200, r: 14, gives: 'culture', use: [0], txt: '古くからの森と鳥居。広いはんいにとどく' },
    beach: { n: '海の家', cat: 'sight', w: 2, d: 2, cost: 1500, r: 9, gives: 'sight', one: 1, inc: 4, use: [2], on: 'beach', rot0: 1, txt: '砂浜に建てる' },
    light: { n: '灯台', cat: 'sight', w: 1, d: 1, cost: 1200, r: 8, gives: 'sight', one: 1, inc: 3, use: [1], on: 'beach', free: 1, txt: '波うちぎわに建てる。夜は海をてらす' },
    wheel: { n: '観覧車', cat: 'sight', w: 3, d: 3, cost: 7000, r: 11, gives: 'sight', one: 1, inc: 9, use: [10], txt: '夜になると光る' },
    onsen: { n: '温泉旅館', cat: 'sight', w: 3, d: 3, cost: 13000, r: 11, gives: 'sight', one: 1, inc: 13, use: [8], txt: '三階建ての木の宿' },
    marina: { n: 'ヨットの港', cat: 'sight', w: 4, d: 3, cost: 22000, r: 11, gives: 'sight', one: 1, inc: 18, use: [6], on: 'coast', rot0: 1, txt: '海ぎわに建てる。船がふえる' },
    port: { n: 'しおかぜ港', cat: 'sight', w: 5, d: 4, cost: 40000, lv: 3, up: [0, 90000, 220000], city: [0, 4000, 10000], jobs: [60, 220, 600], use: [10, 24, 48], r: 16, gives: 'sight', one: 1, inc: [20, 60, 150], on: 'coast', rot0: 1, big: 1, txt: '大型プロジェクト。桟橋からはじめて、フェリー、大きな客船の港へと3段階で育てる' },
    aqua: { n: '水族館', cat: 'sight', w: 3, d: 3, cost: 34000, r: 12, gives: 'sight', one: 1, inc: 24, use: [16], txt: '大きなガラスの屋根' },
    stadium: { n: 'スタジアム', cat: 'sight', w: 4, d: 4, cost: 75000, r: 14, gives: 'sight', one: 1, inc: 42, use: [24], txt: '夜は照明がつく' },
    tower: { n: 'しおかぜタワー', cat: 'sight', w: 3, d: 3, cost: 180000, r: 18, gives: 'sight', one: 1, inc: 80, use: [30], txt: 'ねじれた白い塔。街のしるし' }
  };
  // 区画：1 住宅 2 商業 3 オフィス 4 工業
  const ZONE = [null, { k: 'house', t: 'r', n: '住宅', c: '#5fc46a' }, { k: 'shop', t: 'c', n: '商業', c: '#4a9be8' }, { k: 'office', t: 'o', n: 'オフィス', c: '#9a7ce8' }, { k: 'factory', t: 'i', n: '工業', c: '#e8b23a' }], ZK = {}; ZONE.forEach((z, i) => z && (ZK[z.k] = i));
  // 維持費（1秒あたり）。道路と線路と区画の建物はなし
  Object.values(T).forEach(t => { if (!t.zone && t.w) t.keep = Math.round(t.cost * .0025 * 10) / 10; });
  const NEED = { road: '道路', power: '電気', water: '水', shop: 'お店', park: '公園', school: '学校', hospital: '病院', transit: '駅かバス', sight: '名所', safe: '交番か消防署', culture: '図書館か神社', clean: '工場から離れた場所', people: '近くの住民', city: '街の住民' };
  const REQ = { house: [[], ['shop'], ['shop', 'park', 'school'], ['shop', 'park', 'school', 'hospital', 'transit'], ['shop', 'park', 'school', 'hospital', 'transit', 'sight', 'clean']], office: [[], ['transit'], ['transit', 'park'], ['transit', 'park', 'sight']], shop: [[], ['people'], ['people']], port: [[], ['transit', 'city'], ['transit', 'hospital', 'city']] };
  const LVN = { house: ['一軒家', '小さなマンション', 'マンション', '高層マンション', '超高層マンション'], shop: ['商店', '商業ビル', 'デパート'], office: ['小さな会社', 'オフィスビル', '高層ビル', '超高層ビル'], port: ['桟橋の港', 'フェリーの港', '客船の港'] };
  // 街のレベル。経験値 = いちばん多かったときの住民数 + 目標・はじめての建物・大きくした分・住みやすさのボーナス
  const XP = [0, 60, 160, 300, 500, 780, 1150, 1650, 2350, 3300, 4600, 6300, 8500, 11300, 14800, 19000, 24000, 30000];
  // レベルごとに開くもの。数字つきは「その大きさまで育てられる」
  const OPEN = [['road', 'house', 'wind', 'water', 'shop'], ['park'], ['factory', 'koban'], ['bus', 'school', 'house3', 'avenue'], ['station', 'parkL'], ['office', 'beach'], ['rail', 'solar'], ['hospital', 'house4'], ['plant', 'shop3'], ['light', 'library'], ['wheel', 'office3'], ['fire', 'shrine'], ['windsea', 'house5'], ['onsen'], ['marina', 'office4'], ['aqua', 'port'], ['stadium'], ['tower']], LEVEL = {};
  OPEN.forEach((l, i) => l.forEach(k => LEVEL[k] = i + 1));
  const RANK = [[1, '小さな入り江'], [3, '港の村'], [5, '港町'], [8, '海辺の市'], [11, '大きな港の市'], [14, '湾岸の都'], [18, 'しおかぜ大都市']], rankOf = lv => RANK.filter(r => lv >= r[0]).pop()[1], prize = lv => 40 * lv * lv;
  // 住みやすさの項目。まだ建てられないものは数えない（レベルが上がると住民の望みもふえる）
  const LIFE = [['shop', '買いもの', 14], ['park', 'みどり', 12], ['school', '学び', 12], ['hospital', '医療', 12], ['transit', '交通', 12], ['safe', '安心', 10], ['culture', '文化', 8], ['sight', '楽しみ', 8]], SRC = { shop: ['shop'], park: ['park', 'parkL'], school: ['school'], hospital: ['hospital'], transit: ['bus', 'station'], safe: ['koban', 'fire'], culture: ['library', 'shrine'], sight: ['beach', 'light', 'wheel', 'onsen', 'marina', 'aqua', 'stadium', 'tower'] };
  const S = {}; let grid, road, rail, cover, zone, flow, toJob, toGate;
  const CAP = [0, 70, 175]; // 道路1マスが楽に流せる量（ふつう・大通り）

  const reset = () => { Object.assign(S, { money: 3000, b: [], lines: [], nid: 1, tod: 9, day: 1, goal: 0, lv: 1, xp: 0, peak: 0, built: {}, life: {}, pop: 0, jobs: 0, power: 0, powerUse: 0, water: 0, waterUse: 0, happy: 60, inc: 0, seen: {}, t: 0, tax: { r: 9, c: 9, o: 9, i: 9 }, dem: { r: 40, c: 30, o: 0, i: 30 }, bud: {} }); S.money = 6000; grid = new Int32Array(W * H); zone = new Uint8Array(W * H); flow = new Float32Array(W * H); toJob = new Int32Array(W * H).fill(-1); toGate = new Int32Array(W * H).fill(-1); S.traffic = 100; S.trips = []; road = new Uint8Array(W * H); rail = new Uint8Array(W * H); for (let x = 0; x < 5; x++) road[at(x, GATE)] = 1; S.ev = []; recalc(); };
  const get = (x, z) => inMap(x, z) && grid[at(x, z)] ? S.b.find(b => b.id === grid[at(x, z)]) : null;
  const isRoad = (x, z) => inMap(x, z) ? !!road[at(x, z)] : z === GATE && x < 0 && x > -12;
  const size = (k, rot) => { const t = T[k]; return rot & 1 ? [t.d, t.w] : [t.w, t.d]; };
  const FRONT = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const cells = (k, x, z, rot) => { const [w, d] = size(k, rot), r = []; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) r.push([x + i, z + j]); return r; };
  const edges = (k, x, z, rot) => { const [w, d] = size(k, rot), r = []; for (let i = 0; i < w; i++) r.push([x + i, z + d, 0], [x + i, z - 1, 2]); for (let j = 0; j < d; j++) r.push([x + w, z + j, 1], [x - 1, z + j, 3]); return r; };
  const touches = (k, x, z, rot, net) => edges(k, x, z, rot).some(([a, b]) => net ? net[at(a, b)] && inMap(a, b) : isRoad(a, b));
  const isRail = (x, z) => z === RAIL || (inMap(x, z) && !!rail[at(x, z)]);
  // 駅は背中が線路、ほかは正面が道路に向くのが「ぴったり」
  const fit = (k, x, z, r) => { const e = edges(k, x, z, r); return k === 'station' ? e.filter(q => q[2] === (r + 2) % 4).every(([a, b]) => inMap(a, b) && isRail(a, b)) : e.some(([a, b, s]) => s === r && isRoad(a, b)); };
  // ───── 路線。type は bus（道路）か train（線路）
  const LINE = { bus: { cost: 300, seats: 120, max: 6, n: 'バス', keep: .6 }, train: { cost: 1500, seats: 700, max: 5, n: '電車', keep: 3 } }, LCOL = ['#e8472a', '#1f9d63', '#f2a51c', '#7a4fc0', '#1b8fc4', '#d8438f', '#6b7f1e', '#8a5a34'];
  const canStop = (b, type) => b && (type === 'bus' ? b.k === 'bus' || b.k === 'station' : b.k === 'station');
  const stopTiles = (b, type) => edges(b.k, b.x, b.z, b.rot).filter(([x, z, s]) => type === 'bus' ? inMap(x, z) && isRoad(x, z) : s === (b.rot + 2) % 4 && isRail(x, z)).map(([x, z]) => [x, z]);
  function way(from, to, type) { const ok = type === 'bus' ? isRoad : isRail, goal = new Set(to.map(([x, z]) => at(x, z))), prev = new Map(), q = []; from.forEach(([x, z]) => { prev.set(at(x, z), -1); q.push([x, z]); }); for (let h = 0; h < q.length; h++) { const [x, z] = q[h]; if (goal.has(at(x, z))) { const r = []; let c = at(x, z); while (c >= 0) { r.push([c % W, c / W | 0]); c = prev.get(c); } return r.reverse(); } for (const [a, b] of FRONT) { const i = x + a, j = z + b; if (inMap(i, j) && ok(i, j) && !prev.has(at(i, j))) { prev.set(at(i, j), at(x, z)); q.push([i, j]); } } } return null; }
  function trace(type, ids) { const bs = ids.map(i => S.b.find(b => b.id === i)).filter(Boolean); if (bs.length < 2) return null; const mids = b => { const t = stopTiles(b, type); return type === 'train' && t.length > 2 ? t.slice(1, 3) : t; }; let path = null; const idx = []; for (let i = 0; i + 1 < bs.length; i++) { const w = way(path ? [path[path.length - 1]] : mids(bs[0]), mids(bs[i + 1]), type); if (!w) return null; if (!path) { path = w; idx.push(0); } else path = path.concat(w.slice(1)); idx.push(path.length - 1); }
    if (type === 'bus') { const w = way([path[path.length - 1]], [path[0]], type); if (!w) return null; path = path.concat(w.slice(1, -1)); } return { path, idx }; }
  function lines() { S.lines = S.lines.filter(l => { l.stops = l.stops.filter(i => S.b.some(b => b.id === i)); return new Set(l.stops).size > 1; }); const on = new Set(); for (const l of S.lines) { const t = trace(l.type, l.stops); l.ok = !!t; l.path = t ? t.path : []; l.idx = t ? t.idx : []; l.ver = (l.ver || 0) + 1; if (t) l.stops.forEach(i => on.add(i)); } for (const b of S.b) if (b.k === 'bus' || b.k === 'station') b.served = on.has(b.id) || (b.k === 'station' && b.rot === 0 && b.z === RAIL + 1); }
  function addLine(type, stops) { const t = trace(type, stops); if (!t || S.money < LINE[type].cost) return null; S.money -= LINE[type].cost; const used = S.lines.map(l => l.c), l = { id: S.nid++, type, stops: stops.slice(), n: 1, c: LCOL.find(c => !used.includes(c)) || LCOL[S.nid % 8], name: '' }; let k = 1; while (S.lines.some(o => o.name === LINE[type].n + k + '号線')) k++; l.name = LINE[type].n + k + '号線'; S.lines.push(l); recalc(); return l; }
  const lineCars = (l, v) => { const n = l.n + v; if (n < 1 || n > LINE[l.type].max) return false; if (v > 0) { if (S.money < LINE[l.type].cost) return false; S.money -= LINE[l.type].cost; } else S.money += LINE[l.type].cost / 2; l.n = n; return true; };
  const dropLine = l => { S.money += l.n * LINE[l.type].cost / 2; S.lines.splice(S.lines.indexOf(l), 1); recalc(); };
  // 乗る人：停留所のまわりの住民と、働く場所・お店・名所の分。車両の席が足りないと乗りきれない
  function ride(l) { if (!l.ok) return l.riders = l.want = 0; const seen = new Set(); let w = 0; for (const b of S.b) { if (seen.has(b.id)) continue; if (b.k !== 'house' && !T[b.k].jobs && !T[b.k].inc) continue; for (const i of new Set(l.stops)) { const s = S.b.find(o => o.id === i); if (s && dist(s, b) <= T[s.k].r + .5) { seen.add(b.id); w += b.k === 'house' ? b.pop * .3 : (T[b.k].jobs ? T[b.k].jobs[b.lv - 1] * .25 : 0) + incOf(b) * 4; break; } } } l.want = w; return l.riders = Math.min(w, l.n * LINE[l.type].seats); }
  // 道路に向いた向きをえらぶ
  const autoRot = (k, x, z) => { const t = T[k]; if (t.rot0) return 0; for (const r of [0, 1, 3, 2]) if (fit(k, x, z, r)) return r; return 0; };
  const unlocked = k => S.lv >= LEVEL[k] || !!S.seen[k], wants = k => SRC[k].some(unlocked), gain = n => { S.xp += n; return n; };
  const crossing = (x, z) => { const a = isRoad(x - 1, z) || isRoad(x + 1, z), b = isRoad(x, z - 1) || isRoad(x, z + 1); return K[at(x, z)] === 'river' ? '橋の上には引けません' : a && b ? '交差点には引けません' : ''; };
  // 区画を塗る。道路から ZR マス以内の、建てられる地面だけ
  const nearRoad = (x, z) => { for (let j = -ZR; j <= ZR; j++) for (let i = -ZR; i <= ZR; i++) if (Math.abs(i) + Math.abs(j) <= ZR + 1 && isRoad(x + i, z + j) && inMap(x + i, z + j)) return true; return false; };
  const zoneOk = (x, z) => inMap(x, z) && !road[at(x, z)] && !rail[at(x, z)] && (K[at(x, z)] === 'grass' || K[at(x, z)] === 'sand') && nearRoad(x, z);
  function setZone(t, x0, z0, x1, z1) { let n = 0; for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) { if (!inMap(x, z)) continue; if (!t) { if (zone[at(x, z)]) { zone[at(x, z)] = 0; n++; } } else if (zone[at(x, z)] !== t && zoneOk(x, z)) { zone[at(x, z)] = t; n++; } } if (n) S.dirty = true; return n; }
  // 需要（−100〜100）。仕事と人のつりあい、住みやすさ、税率で決まる
  function demand() { const pop = S.pop, wk = pop * .5, j = { shop: 0, office: 0, factory: 0 }; let cap = 0; for (const b of S.b) { const t = T[b.k]; if (b.k === 'house') cap += t.cap[b.lv - 1]; else if (j[b.k] !== undefined && b.on) j[b.k] += t.jobs[b.lv - 1]; } const all = j.shop + j.office + j.factory, f = (a, b) => clamp(a / Math.max(b, 1), -1, 1), tx = k => (S.tax[k] - 9) * 7, vac = cap > 40 ? clamp(1 - pop / cap, 0, 1) : 0;
    S.dem = { r: clamp(40 + 60 * f(all - wk, Math.max(40, wk)) + (S.happy - 60) * .6 - vac * 90 - tx('r'), -100, 100), c: clamp(30 + 70 * f(pop * .15 - j.shop, Math.max(30, pop * .15)) - tx('c'), -100, 100), o: clamp(20 + 80 * f(pop * .2 - j.office, Math.max(60, pop * .2)) - tx('o'), -100, 100), i: clamp(30 + 70 * f(pop * .15 - j.factory, Math.max(30, pop * .15)) - tx('i'), -100, 100) }; S.jobsK = j; }
  // 需要があれば、塗った区画に建物がひとりでに建つ
  function grow() { for (let zi = 1; zi < 5; zi++) { const Z = ZONE[zi], k = Z.k, d = S.dem[Z.t]; if (d <= 0 || !unlocked(k) || Math.random() * 100 > d * .7) continue; const list = []; for (let i = 0; i < zone.length; i++) if (zone[i] === zi && !grid[i]) list.push(i); if (!list.length) continue;
      for (let a = 0; a < 30; a++) { const i = list[Math.random() * list.length | 0], x0 = i % W, z0 = i / W | 0; let done = false; for (const [dx, dz] of [[0, 0], [-1, 0], [0, -1], [-1, -1], [-2, 0], [-2, -1]]) { const x = x0 + dx, z = z0 + dz; for (const r of [0, 1, 2, 3]) { if (!fit(k, x, z, r) || why(k, x, z, r)) continue; if (!cells(k, x, z, r).every(([p, q]) => zone[at(p, q)] === zi)) continue; const t = T[k], b = { id: S.nid++, k, x, z, rot: r, lv: 1, v: (x * 7 + z * 13 + S.nid) % (t.v || 1), pop: 0, build: 3, full: 3 }; S.b.push(b); cells(k, x, z, r).forEach(([p, q]) => grid[at(p, q)] = b.id); if (!S.built[k]) { S.built[k] = 1; gain(10); } gain(1); recalc(); done = true; break; } if (done) break; } if (done) break; } } }
  // 条件がそろった区画の建物は、ひとりでに大きくなる
  function rise() { let n = 0; for (const b of S.b) { const t = T[b.k]; if (!t.zone || n > 2 || !canUp(b) || S.dem[ZONE[t.zone].t] < -30) continue; b.lv++; gain(2 + b.lv * 3); b.build = b.full = 3 + b.lv * 1.3; n++; } if (n) recalc(); }
  // ───── 交通。道路の上で「いちばん近い職場」と「街の入口」へ向かう道すじを作り、通う人の数を道路ごとに足す
  function flowField(seeds, out) { out.fill(-1); const q = []; for (const i of seeds) if (out[i] === -1) { out[i] = i; q.push(i); } for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, z = i / W | 0; for (const [a, b] of FRONT) { const p = x + a, r = z + b; if (!inMap(p, r)) continue; const j = at(p, r); if (road[j] && out[j] === -1) { out[j] = i; q.push(j); } } } }
  const roadOf = b => { for (const [x, z] of edges(b.k, b.x, b.z, b.rot)) if (inMap(x, z) && road[at(x, z)]) return at(x, z); return -1; };
  function traffic() { flow.fill(0); const jobs = [], seeds = []; let jobN = 0; for (const b of S.b) { const t = T[b.k]; if (t.jobs && b.on && !(b.build > 0 && b.lv === 1)) { const r = roadOf(b); if (r >= 0) { seeds.push(r); jobs.push([r, t.jobs[b.lv - 1]]); jobN += t.jobs[b.lv - 1]; } } }
    flowField(seeds, toJob); flowField([at(0, GATE)], toGate); const trips = [];
    const walk = (i, f, w) => { let n = 0; while (i >= 0 && n++ < 400) { flow[i] += w; const j = f[i]; if (j === i) break; i = j; } };
    let local = 0; for (const b of S.b) { if (b.k !== 'house' || b.pop < 1) continue; const r = roadOf(b); if (r < 0) continue; const car = b.has && b.has.transit ? .6 : 1, w = b.pop * .5 * car; b.road = r; if (toJob[r] >= 0 && jobN) { walk(r, toJob, w); trips.push([r, w, 0]); local += b.pop * .5; } else if (toGate[r] >= 0) { walk(r, toGate, w); trips.push([r, w, 1]); } }
    const outside = Math.max(0, jobN - local); if (outside > 0) for (const [r, n] of jobs) if (toGate[r] >= 0) { const w = outside * n / jobN; walk(r, toGate, w); trips.push([r, w, 1]); }
    let sum = 0, bad = 0; for (let i = 0; i < flow.length; i++) if (road[i] && flow[i] > 0) { const c = flow[i] / CAP[road[i]]; sum += flow[i]; bad += flow[i] * clamp(c - 1, 0, 2); }
    S.trips = trips; S.traffic = sum ? Math.round(clamp(100 - bad / sum * 70, 0, 100)) : 100;
    for (const b of S.b) if (b.k === 'house') { let worst = 0; const r = b.road, f = toJob[r] >= 0 && jobN ? toJob : toGate; if (r >= 0 && r !== undefined && f[r] >= 0) { let i = r, n = 0; while (n++ < 400) { if (road[i]) worst = Math.max(worst, flow[i] / CAP[road[i]]); const j = f[i]; if (j === i) break; i = j; } } b.jam = worst; } }
  const jamOf = i => road[i] ? flow[i] / CAP[road[i]] : 0;
  // 置けない理由（置けるなら空の文字）
  function why(k, x, z, rot = 0) { if (k === 'avenue') return !inMap(x, z) ? '地図の外です' : road[at(x, z)] ? '' : why('road', x, z); const t = T[k], cs = k === 'road' || k === 'rail' ? [[x, z]] : cells(k, x, z, rot);
    for (const [a, b] of cs) { if (!inMap(a, b)) return '地図の外です'; if (grid[at(a, b)]) return 'もう建物があります'; if (k === 'rail' && rail[at(a, b)]) return ''; if (k === 'rail' && road[at(a, b)]) return crossing(a, b); if (road[at(a, b)]) return k === 'road' ? '' : '道路の上には建てられません'; if (rail[at(a, b)] && k !== 'road') return '線路の上には建てられません'; }
    const ks = cs.map(([a, b]) => K[at(a, b)]);
    if (k === 'rail') return ks[0] === 'sea' || ks[0] === 'shore' ? 'ここには引けません' : '';
    if (k === 'road') return ks[0] === 'sea' || ks[0] === 'shore' || ks[0] === 'rail' ? 'ここには引けません' : '';
    if (t.one && S.b.some(b => b.k === k)) return 'この街にはもうあります';
    if (t.on === 'sea') return ks.every(v => v === 'sea') ? '' : '海の上に建てます';
    if (t.on === 'beach') { if (!ks.every(v => v === 'sand' || v === 'shore')) return '砂浜に建てます'; }
    else if (t.on === 'coast') { const [w, d] = size(k, rot); if (!ks.slice(0, w).every(v => v === 'sand' || v === 'shore') || !ks.slice(w * (d - 1)).every(v => v === 'sea')) return '砂浜と海のさかい目に建てます'; }
    else if (ks.some(v => v === 'sea' || v === 'shore' || v === 'river')) return '水の上には建てられません';
    else if (ks.some(v => v === 'rail')) return '線路の上には建てられません';
    if (k === 'station' && !fit(k, x, z, rot)) return '駅の背中を線路にぴったりつけます';
    return ''; }
  const roadNear = (k, x, z, rot) => T[k].free || touches(k, x, z, rot);
  const mid = b => { const [w, d] = size(b.k, b.rot); return [b.x + w / 2, b.z + d / 2]; };
  const dist = (a, b) => { const p = mid(a), q = mid(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  const inReach = (src, b) => dist(src, b) <= T[src.k].r + .5;
  function place(k, x, z, rot) { const t = T[k]; if (t.zone) return null; if (why(k, x, z, rot) || S.money < t.cost) return null; S.money -= t.cost; if (!S.built[k]) { S.built[k] = 1; gain(5 + Math.round(t.cost / 40)); }
    if (k === 'road') { road[at(x, z)] = 1; recalc(); return true; }
    const b = { id: S.nid++, k, x, z, rot, lv: 1, v: (x * 7 + z * 13 + S.nid) % (t.v || 1), pop: 0, build: t.cat === 'infra' || t.w < 2 ? 1.2 : 3, full: t.cat === 'infra' || t.w < 2 ? 1.2 : 3 };
    S.b.push(b); cells(k, x, z, rot).forEach(([a, c]) => grid[at(a, c)] = b.id); recalc(); return b; }
  const layRoads = list => { let n = 0; for (const [x, z] of list) if (!road[at(x, z)] && !why('road', x, z) && S.money >= T.road.cost) { S.money -= T.road.cost; road[at(x, z)] = 1; n++; } if (n) recalc(); return n; };
  const layAve = list => { let n = 0; for (const [x, z] of list) { const v = road[at(x, z)]; if (v === 2 || (!v && why('road', x, z))) continue; const c = v ? T.avenue.cost - T.road.cost : T.avenue.cost; if (S.money < c) break; S.money -= c; road[at(x, z)] = 2; n++; } if (n) recalc(); return n; };
  const layRails = list => { let n = 0; for (const [x, z] of list) if (z !== RAIL && !rail[at(x, z)] && !why('rail', x, z) && S.money >= T.rail.cost) { S.money -= T.rail.cost; rail[at(x, z)] = 1; n++; } if (n) recalc(); return n; };
  function remove(x, z) { if (!inMap(x, z)) return 0; const b = get(x, z); if (b) { const back = Math.round(T[b.k].cost * .6); S.money += back; S.b.splice(S.b.indexOf(b), 1); cells(b.k, b.x, b.z, b.rot).forEach(([a, c]) => grid[at(a, c)] = 0); recalc(); return { b, back }; }
    if (rail[at(x, z)]) { rail[at(x, z)] = 0; S.money += T.rail.cost; recalc(); return { back: T.rail.cost }; }
    if (road[at(x, z)] && !(z === GATE && x < 3)) { const back = road[at(x, z)] === 2 ? T.avenue.cost : T.road.cost; road[at(x, z)] = 0; S.money += back; recalc(); return { back }; } return 0; }

  // 道路のつながり・まわりの施設・電気と水を計算しなおす
  function recalc() { const net = new Uint8Array(W * H), q = [[0, GATE]]; if (road[at(0, GATE)]) net[at(0, GATE)] = 1; while (q.length) { const [x, z] = q.pop(); for (const [a, b] of FRONT) { const i = x + a, j = z + b; if (inMap(i, j) && road[at(i, j)] && !net[at(i, j)]) { net[at(i, j)] = 1; q.push([i, j]); } } }
    lines(); let pw = 0, pu = 0, wt = 0, wu = 0; const src = [];
    for (const b of S.b) { const t = T[b.k]; b.on = !!t.free || touches(b.k, b.x, b.z, b.rot, net); if (b.build > 0 && b.lv === 1) continue; if (b.on || t.cat === 'infra') { pw += t.power || 0; wt += t.water || 0; } const u = t.use ? t.use[b.lv - 1] || t.use[0] : 0; pu += u; wu += u; if (b.on && (t.gives || t.bad) && (t.gives !== 'transit' || b.served)) src.push(b); }
    S.power = pw; S.powerUse = pu; S.water = wt; S.waterUse = wu; cover = src;
    for (const b of S.b) if (REQ[b.k] || b.k === 'house') { const h = b.has = { clean: 1 }; for (const s of src) if (s !== b && inReach(s, b)) { if (T[s.k].bad) h.clean = 0; else h[T[s.k].gives] = 1; } } S.dirty = true; }
  const nearPop = b => { let n = 0; for (const o of S.b) if (o.k === 'house' && dist(o, b) <= 8) n += o.pop; return n; };
  // つぎの大きさに足りないもの
  function lacks(b) { const t = T[b.k]; if (!t.lv || b.lv >= t.lv) return null; const o = []; if (!b.on) o.push('road'); if (S.powerUse > S.power) o.push('power'); if (S.waterUse > S.water) o.push('water');
    if (S.lv < (LEVEL[b.k + (b.lv + 1)] || 0)) o.push('level');
    for (const r of REQ[b.k][b.lv]) if (r === 'people' ? nearPop(b) < t.near[b.lv] : r === 'city' ? S.pop < t.city[b.lv] : !b.has[r]) o.push(r); return o; }
  const canUp = b => { const t = T[b.k]; if (!t.lv || b.lv >= t.lv || b.build > 0) return false; if (b.k === 'house' && b.pop < t.cap[b.lv - 1] * .85) return false; return !lacks(b).length; };
  const upCost = b => (T[b.k].up || [])[b.lv] || 0;
  function upgrade(b) { if (!canUp(b) || S.money < upCost(b)) return false; S.money -= upCost(b); b.lv++; gain(Math.round(upCost(b) ? 2 + T[b.k].up[b.lv - 1] / 60 : 2)); b.build = b.full = 3 + b.lv * 1.3; recalc(); return true; }
  // 家ごとの住みやすさ（0〜100）：40 + 近くにそろっている割合 × 60 − 困りごと
  const jobsOk = () => S.pop > 60 ? clamp(S.jobs / (S.pop * .5), 0, 1) : 1, rate = (a, b) => a <= b ? 1 : b / a;
  const houseHappy = b => { if (!b.on) return 0; const h = b.has || {}; let a = 0, w = 0; for (const [k, , n] of LIFE) if (h[k] || wants(k)) { w += n; if (h[k]) a += n; } return clamp(40 + 60 * (w ? a / w : 1) - (h.clean ? 0 : 20) - (S.powerUse > S.power ? 20 : 0) - (S.waterUse > S.water ? 20 : 0) - 20 * (1 - jobsOk()) - Math.max(0, S.tax.r - 9) * 2.5 + Math.max(0, 9 - S.tax.r) - clamp(((b.jam || 0) - 1.1) * 18, 0, 22), 0, 100); };
  // 街ぜんたいの項目ごとの点（住民のうち何％にとどいているか）
  function survey() { const hs = S.b.filter(b => b.k === 'house' && b.pop > 0), all = hs.reduce((s, b) => s + b.pop, 0) || 1, part = f => hs.length ? Math.round(hs.reduce((s, b) => s + (f(b) ? b.pop : 0), 0) / all * 100) : 0, o = {}; for (const [k] of LIFE) if (wants(k)) o[k] = part(b => b.has && b.has[k]); o.clean = part(b => b.has && b.has.clean); o.work = Math.round(jobsOk() * 100); o.power = Math.round(rate(S.powerUse, S.power) * 100); o.water = Math.round(rate(S.waterUse, S.water) * 100); S.life = o; }
  function tick(dt) { S.t += dt; const night = S.tod > 19.5 || S.tod < 5; S.tod += dt * (night ? .16 : .085); if (S.tod >= 24) { S.tod -= 24; S.day++; if (S.pop > 20) { const x = gain(Math.round(S.pop * .12 * S.happy / 100)); S.ev.push({ t: 'day', x, h: Math.round(S.happy) }); } }
    let pop = 0, jobs = 0, hs = 0, sight = 0, done = 0; const ok = S.powerUse <= S.power && S.waterUse <= S.water;
    for (const b of S.b) { const t = T[b.k]; if (b.build > 0) { b.build -= dt; if (b.build <= 0) { b.build = 0; done = 1; S.ev.push({ t: 'done', b }); } else if (b.lv === 1) continue; }
      if (b.k === 'house') { const h = b.happy = houseHappy(b), goal = !b.on ? 0 : t.cap[b.lv - 1] * clamp(h / 40, .4, 1) * (ok ? 1 : .85); if (b.wait > 0) { b.wait -= dt; if (b.wait <= 0) S.ev.push({ t: 'in', b }); continue; } b.pop += (goal - b.pop) * Math.min(1, dt * .22); if (Math.abs(goal - b.pop) < .4) b.pop = goal; pop += b.pop; hs += h * b.pop; } else if (t.jobs && b.on) jobs += t.jobs[b.lv - 1]; if (t.inc && b.on) sight += incOf(b); }
    if (done) { recalc(); for (const b of S.b) if (b.k === 'house' && b.lv === 1 && !b.pop && b.wait === undefined && !b.build && b.on) { const w = way([[0, GATE]], stopTiles(b, 'bus'), 'bus'); b.move = w; b.wait = w ? Math.max(1, w.length / 3.2) : 0.1; b.full = b.wait; } } S.pop = pop; S.jobs = jobs; S.happy = pop ? hs / pop : 60; if ((S.lt = (S.lt || 0) - dt) <= 0) { S.lt = 1; survey(); S.fare = S.lines.reduce((s, l) => s + ride(l) * .12, 0); } if ((S.gt = (S.gt || 0) - dt) <= 0) { S.gt = .4; demand(); grow(); } if ((S.tt = (S.tt || 0) - dt) <= 0) { S.tt = 2; traffic(); } if ((S.ut = (S.ut || 0) - dt) <= 0) { S.ut = 1.5; rise(); }
    const jk = S.jobsK || { shop: 0, office: 0, factory: 0 }, fill = Math.min(1, pop * .5 / Math.max(1, jobs)), tx = S.tax; let keep = 0; for (const b of S.b) if (T[b.k].keep && !(b.build > 0 && b.lv === 1)) keep += T[b.k].keep; for (const l of S.lines) keep += l.n * LINE[l.type].keep;
    const B = S.bud = { r: pop * tx.r / 100 * .75 * (.6 + S.happy / 250), c: jk.shop * fill * tx.c / 100 * .9 * (.7 + S.traffic * .003), o: jk.office * fill * tx.o / 100 * 1.15 * (.7 + S.traffic * .003), i: jk.factory * fill * tx.i / 100 * .8 * (.7 + S.traffic * .003), sight: sight * 3, fare: S.fare || 0, keep };
    S.inc = B.r + B.c + B.o + B.i + B.sight + B.fare + 1.2 - keep; S.money += S.inc * dt;
    if (pop > S.peak) { gain(pop - S.peak); S.peak = pop; }
    while (S.lv < XP.length && S.xp >= XP[S.lv]) { const o = rankOf(S.lv); S.lv++; const g = prize(S.lv), n = rankOf(S.lv); S.money += g; S.ev.push({ t: 'rank', lv: S.lv, n: n === o ? '' : n, g, un: OPEN[S.lv - 1] }); }
    const g = GOAL[S.goal]; if (g && g.f()) { S.money += g.g; gain(goalXp(g)); S.ev.push({ t: 'goal', g, x: goalXp(g) }); S.goal++; } }
  const incOf = b => { const t = T[b.k]; return Array.isArray(t.inc) ? t.inc[b.lv - 1] : t.inc || 0; };
  const zoned = t => { let n = 0; for (const v of zone) if (v === t) n++; return n; };
  const goalXp = g => Math.round(g.g / 30);
  const cnt = (k, lv = 1) => S.b.filter(b => b.k === k && b.lv >= lv && !(b.build > 0 && b.lv === 1)).length, roads = () => { let n = 0; for (const r of road) n += r; return n; };
  const GOAL = [
    { n: '道路を6マスのばす', g: 200, k: 'road', f: () => roads() >= 11 }, { n: '道路ぞいに住宅の区画を塗る', g: 300, f: () => zoned(1) >= 8 }, { n: '住宅の区画に家が3軒建つ', g: 300, f: () => cnt('house') >= 3 }, { n: '風車を建てて電気をつくる', g: 300, k: 'wind', f: () => cnt('wind') >= 1 }, { n: '給水塔を建てる', g: 300, k: 'water', f: () => cnt('water') >= 1 },
    { n: '商業の区画を塗って、お店を建たせる', g: 300, f: () => cnt('shop') >= 1 }, { n: '家がひとりでに大きく育つ', g: 400, f: () => cnt('house', 2) >= 1 }, { n: '予算の画面で税率を変えてみる', g: 300, f: () => Object.values(S.tax).some(v => v !== 9) }, { n: '小さな公園をつくる', g: 300, k: 'park', f: () => cnt('park') >= 1 }, { n: '住民を100人にする', g: 500, f: () => S.pop >= 100 }, { n: '工業の区画で働く場所をふやす', g: 500, f: () => cnt('factory') >= 1 }, { n: '収支を黒字にする', g: 600, f: () => S.inc > 20 },
    { n: '学校を建てる', g: 600, k: 'school', f: () => cnt('school') >= 1 }, { n: '交番を建てて、街を安心にする', g: 600, k: 'koban', f: () => cnt('koban') >= 1 }, { n: '家をマンションまで育てる', g: 900, f: () => cnt('house', 3) >= 1 }, { n: 'バス停を2つ建てて、バスの路線をつくる', g: 900, k: 'bus', f: () => S.lines.some(l => l.ok && l.type === 'bus') }, { n: '大通りを10マス引く', g: 1000, k: 'avenue', f: () => { let n = 0; for (const v of road) n += v === 2; return n >= 10; } }, { n: '線路ぞいに駅を建てる', g: 1200, k: 'station', f: () => cnt('station') >= 1 }, { n: '海の家を建てる', g: 1200, k: 'beach', f: () => cnt('beach') >= 1 }, { n: '住民200人以上で、住みやすさを70にする', g: 1500, life: 1, f: () => S.pop >= 200 && S.happy >= 70 }, { n: '病院を建てる', g: 1500, k: 'hospital', f: () => cnt('hospital') >= 1 },
    { n: '高層マンションを建てる', g: 2500, f: () => cnt('house', 4) >= 1 }, { n: '線路を引いて、駅を2つつなぐ電車を走らせる', g: 3000, k: 'rail', f: () => S.lines.some(l => l.ok && l.type === 'train') }, { n: 'オフィスビルを3つにする', g: 3000, k: 'office', f: () => cnt('office', 2) >= 3 }, { n: '図書館を建てる', g: 2500, k: 'library', f: () => cnt('library') >= 1 }, { n: '観覧車をまわす', g: 3000, k: 'wheel', f: () => cnt('wheel') >= 1 }, { n: '超高層マンションを建てる', g: 6000, f: () => cnt('house', 5) >= 1 }, { n: '超高層ビルを建てる', g: 9000, f: () => cnt('office', 4) >= 1 },
    { n: '住民3,000人以上で、道の空き具合を80にする', g: 6000, f: () => S.pop >= 3000 && S.traffic >= 80 }, { n: '住民5,000人以上で、住みやすさを90にする', g: 12000, life: 1, f: () => S.pop >= 5000 && S.happy >= 90 }, { n: 'スタジアムを建てる', g: 12000, k: 'stadium', f: () => cnt('stadium') >= 1 }, { n: 'しおかぜタワーを建てる', g: 30000, k: 'tower', f: () => cnt('tower') >= 1 }, { n: '大型プロジェクト：海ぎわに、しおかぜ港をつくる', g: 20000, k: 'port', f: () => cnt('port') >= 1 }, { n: 'しおかぜ港をフェリーの港に育てる', g: 40000, f: () => cnt('port', 2) >= 1 }, { n: 'しおかぜ港を客船の港に育てる', g: 80000, f: () => cnt('port', 3) >= 1 }, { n: '住民を30,000人にする', g: 50000, f: () => S.pop >= 30000 }];
  const save = () => { try { const r = [], av = []; road.forEach((v, i) => { if (v) r.push(i); if (v === 2) av.push(i); }); localStorage.setItem(KEY, JSON.stringify({ v: 1, money: S.money, av, tax: S.tax, zn: [...zone.keys()].filter(i => zone[i]).map(i => [i, zone[i]]), nid: S.nid, tod: S.tod, day: S.day, goal: S.goal, lv: S.lv, xp: Math.round(S.xp), peak: Math.round(S.peak), built: S.built, seen: S.seen, pop: S.pop, r, rl: [...rail.keys()].filter(i => rail[i]), ln: S.lines.map(l => ({ id: l.id, type: l.type, stops: l.stops, n: l.n, c: l.c, name: l.name })), b: S.b.map(b => [b.id, b.k, b.x, b.z, b.rot, b.lv, b.v, Math.round(b.pop * 10) / 10]) })); return true; } catch (e) { return false; } };
  const has = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (!o || o.v !== 1) return false; reset(); ['money', 'nid', 'tod', 'day', 'goal', 'seen', 'pop'].forEach(k => S[k] = o[k]); if (o.xp === undefined) { S.peak = o.pop; S.xp = o.pop + GOAL.slice(0, o.goal).reduce((s, g) => s + goalXp(g), 0); o.b.forEach(b => S.built[b[1]] = 1); while (S.lv < XP.length && S.xp >= XP[S.lv]) S.lv++; } else ['xp', 'peak', 'lv', 'built'].forEach(k => S[k] = o[k]); road.fill(0); o.r.forEach(i => road[i] = 1); (o.rl || []).forEach(i => rail[i] = 1); if (o.tax) S.tax = o.tax; (o.av || []).forEach(i => road[i] = 2); (o.zn || []).forEach(([i, v]) => zone[i] = v); S.lines = o.ln || [];
      S.b = o.b.filter(a => T[a[1]]).map(([id, k, x, z, rot, lv, v, pop]) => ({ id, k, x, z, rot, lv, v, pop, build: 0, wait: 0 })); S.b.forEach(b => cells(b.k, b.x, b.z, b.rot).forEach(([a, c]) => grid[at(a, c)] = b.id)); recalc(); return true; } catch (e) { reset(); return false; } }
  // 置いたときに新しくよろこぶ家を数える
  function effect(k, x, z, rot) { const t = T[k]; if (!t.r) return null; const f = { k, x, z, rot }, on = [], old = []; for (const b of S.b) if (b.k === 'house' && inReach(f, b)) (t.bad ? b.has.clean : !b.has[t.gives]) ? on.push(b) : old.push(b); return { on, old }; }
  SC.Sim = { CAP, jamOf, traffic, layAve, get flow() { return flow; }, get toJob() { return toJob; }, get toGate() { return toGate; }, ZONE, ZK, setZone, zoneOk, demand, zoned, get zone() { return zone; }, get grid() { return grid; }, incOf, ride, W, H, GATE, RAIL, K, T, S, NEED, REQ, LVN, GOAL, XP, OPEN, LEVEL, LIFE, SRC, rankOf, prize, wants, survey, shoreD, riverD, riverX, inMap, at, reset, get, isRoad, size, cells, edges, autoRot, unlocked, why, roadNear, mid, place, layRoads, layRails, isRail, fit, LINE, canStop, trace, addLine, lineCars, dropLine, way, remove, recalc, lacks, canUp, upCost, upgrade, tick, nearPop, effect, save, load, has, houseHappy, get road() { return road; }, get rail() { return rail; } };
  reset();
})();
