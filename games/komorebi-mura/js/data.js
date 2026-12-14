/* こもれび村：データ（材料・ブロック・家具・設計図・住民・セリフ・レベル）。数字の調整はだいたいここ。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U;

  var MATS = {
    wood: ['木材', '木を切る'], stone: ['石', '岩をたたく・石の地面をほる'], straw: ['わら', '長い草をかる'], clay: ['ねんど', '川や池のそばの茶色い地面をほる'], sand: ['砂', '砂はまをほる'], iron: ['鉄', '山のキラキラした岩をたたく'], coal: ['炭', '黒い岩をたたくか、窯で木材をやく'], gold: ['金', '山の金色の岩を 鉄のツルハシでたたく'], crystal: ['水晶', '高い山の水晶を 鉄のツルハシでたたく'], star: ['星のかけら', '夜に落ちる流れ星をさがす'],
    ingot: ['鉄のインゴット', '窯で 鉄と炭をやく'], goldbar: ['金の延べ棒', '窯で 金と炭をやく'], glass: ['ガラス', '窯で 砂と炭をやく'], cloth: ['布', '作業台で わらか糸をおる'], rainbow: ['にじのかけら', '作業台の「くみあわせ」で見つける'], meat: ['生肉', '草原や森の動物を 狩る'], leather: ['かわ', '牛・しか・いのしし などを狩る'], wool: ['毛糸玉', 'アルパカと なかよくなる'], egg: ['たまご', 'にわとりと なかよくなる'], milk: ['ミルク', '牛と なかよくなる'], coin: ['コイン', '商人や いちばに 物を売る'], thread: ['糸', '夜の「かげ」を たおす'], shade: ['かげのしずく', '夜の「かげ」を たおす'], dirt: ['土', '地面をほる'],
    mushroom: ['キノコ', '森の木のそばをさがす'], apple: ['りんご', 'りんごの木'], carrot: ['にんじん', '畑'], tomato: ['トマト', '畑'], wheat: ['小麦', '畑'], pumpkin: ['かぼちゃ', '畑'], coconut: ['ココナッツ', 'ヤシの木'], prickly: ['サボテンの実', '砂漠のサボテン'], amber: ['こはく', '砂漠の赤い岩山で 光る岩をたたく'], fish: ['魚', '水べで釣り'], bread: ['パン', 'パン屋さんが小麦で作る'], stew: ['シチュー', 'しょくどうで作る']
  };
  var FOODS = { prickly: 1, coconut: 2, egg: 2, milk: 2, mushroom: 1, apple: 1, carrot: 1, tomato: 1, pumpkin: 2, fish: 2, bread: 3, stew: 4 };   // 満足度

  // --- ブロック --- cost は 1 個あたり。lv は使えるようになる村レベル
  var BLOCKS = [], BID = {};
  function blk(id, key, name, tiles, o) { var b = Object.assign({ id: id, key: key, name: name, tiles: tiles, solid: true, opaque: true, cost: null, lv: 1, kind: 'block' }, o || {}); BLOCKS[id] = b; BID[key] = id; }
  blk(0, 'air', '', null, { solid: false, opaque: false });
  blk(1, 'grass', '草の地面', ['grassTop', 'grassSide', 'dirt'], { nat: true, drop: ['dirt', 1], cost: { dirt: 1 }, cat: '道と地面' });
  blk(2, 'dirt', '土', ['dirt'], { nat: true, drop: ['dirt', 1], cost: { dirt: 1 }, cat: '道と地面' });
  blk(3, 'stone', '岩', ['stone'], { nat: true, drop: ['stone', 1], cost: { stone: 1 }, cat: 'かべ', hard: 2 });
  blk(4, 'sand', '砂', ['sand'], { nat: true, drop: ['sand', 1], cost: { sand: 1 }, cat: '道と地面' });
  blk(5, 'clay', 'ねんど', ['clay'], { nat: true, drop: ['clay', 2] });
  blk(6, 'ore', '鉄の岩', ['ore', 'ore', 'ore'], { nat: true, drop: ['iron', 2], hard: 3 });
  blk(7, 'bed', '底の岩', ['bedrock'], { nat: true, fixed: true });
  blk(9, 'water', '水', null, { solid: false, opaque: false, water: true, fixed: true });
  blk(10, 'plank', '木の板', ['plank'], { cost: { wood: .25 }, cat: 'かべ' });
  blk(11, 'log', '丸太', ['logTop', 'logSide', 'logTop'], { cost: { wood: .5 }, cat: 'かべ' });
  blk(12, 'plaster', '白いかべ', ['plaster'], { cost: { clay: .25 }, cat: 'かべ', lv: 2 });
  blk(13, 'stonebrick', '石レンガ', ['stoneBrick'], { cost: { stone: .5 }, cat: 'かべ' });
  blk(14, 'brick', '赤レンガ', ['redBrick'], { cost: { clay: .5 }, cat: 'かべ', lv: 3 });
  blk(15, 'plasterY', 'たまご色のかべ', ['plasterY'], { cost: { clay: .25 }, cat: 'かべ', lv: 3 });
  blk(16, 'plasterB', '空色のかべ', ['plasterB'], { cost: { clay: .25 }, cat: 'かべ', lv: 4 });
  blk(17, 'plasterP', 'さくら色のかべ', ['plasterP'], { cost: { clay: .25 }, cat: 'かべ', lv: 5 });
  blk(18, 'plasterG', '若葉色のかべ', ['plasterG'], { cost: { clay: .25 }, cat: 'かべ', lv: 6 });
  blk(19, 'cobble', '石だたみ', ['cobble', 'stone', 'stone'], { cost: { stone: .25 }, cat: '道と地面', path: true });
  blk(20, 'path', '土の道', ['dirtPath', 'dirt', 'dirt'], { cost: { dirt: .25 }, cat: '道と地面', path: true });
  blk(21, 'floor', 'こい木のゆか', ['plankDark'], { cost: { wood: .25 }, cat: '道と地面' });
  blk(22, 'tile', '白いタイル', ['tile'], { cost: { clay: .25 }, cat: '道と地面', lv: 4 });
  blk(23, 'checker', 'いちまつのゆか', ['checker'], { cost: { clay: .25 }, cat: '道と地面', lv: 5 });
  blk(24, 'hedge', '生けがき', ['hedge'], { cost: { straw: .5 }, cat: 'にわ', lv: 2 });
  blk(25, 'farmland', '畑の土', ['farmland', 'dirt', 'dirt'], { cost: { dirt: .5 }, cat: 'にわ', farm: true });
  blk(26, 'moss', 'こけ石', ['moss'], { cost: { stone: .5 }, cat: 'かべ', lv: 6 });
  blk(27, 'brickpath', 'レンガの道', ['brickPath', 'redBrick', 'redBrick'], { cost: { clay: .25 }, cat: '道と地面', lv: 4, path: true });
  blk(28, 'thatch', 'わらのかたまり', ['thatch'], { cost: { straw: .5 }, cat: 'やね' });
  blk(29, 'shingle', '赤い屋根のかたまり', ['roofR'], { cost: { clay: .25 }, cat: 'やね', lv: 2 });
  blk(30, 'glow', '光る石', ['glow'], { cost: { iron: 1, stone: 1 }, cat: 'あかり', lv: 7, light: 14 });
  blk(31, 'rainbow', 'にじのブロック', ['rainbow'], { cost: { rainbow: 1 }, cat: 'あかり', lv: 1, light: 13 });
  blk(32, 'snow', '雪の地面', ['snowTop', 'snowSide', 'dirt'], { nat: true, drop: ['dirt', 1], cost: { dirt: 1 }, cat: '道と地面' });
  blk(33, 'redrock', '赤い岩', ['redrock'], { nat: true, drop: ['stone', 1], cost: { stone: 1 }, cat: 'かべ', hard: 2 });
  blk(34, 'sandbrick', '砂岩レンガ', ['sandBrick'], { cost: { sand: .5 }, cat: 'かべ' });
  // ななめの屋根：向きごとに4つの番号。のぼる向き 0:+x 1:-x 2:+z 3:-z
  [['slopeT', 'わらの屋根', 'thatch', { straw: .25 }, 1], ['slopeR', '赤い屋根', 'roofR', { clay: .25 }, 2], ['slopeB', '青い屋根', 'roofB', { clay: .25 }, 3], ['slopeG', '緑の屋根', 'roofG', { clay: .25 }, 5], ['slopeD', '板の屋根', 'plankDark', { wood: .25 }, 1], ['slopeS', '石の屋根', 'stoneBrick', { stone: .5 }, 4]].forEach(function (a, i) {
    for (var r = 0; r < 4; r++) blk(64 + i * 4 + r, a[0] + (r || ''), a[1], [a[2]], { opaque: false, slope: true, dir: r, base: 64 + i * 4, cost: a[3], cat: 'やね', lv: a[4], hidden: r > 0 });
  });

  // --- 家具・しぜんの物 --- w,d,h は占めるマス。wall: 部屋のかべになる。light: 明るさ
  var OBJS = {}, OLIST = [];
  function obj(key, name, size, cost, cat, lv, o) { var d = Object.assign({ key: key, name: name, w: size[0], d: size[1], h: size[2], cost: cost, cat: cat, lv: lv, solid: true, kind: 'obj', deco: 1 }, o || {}); OBJS[key] = d; OLIST.push(d); }
  // しぜん
  ['tree', 'tree2', 'pine', 'sakura', 'appletree'].forEach(function (k, i) { obj(k, ['広葉樹', 'まるい木', '松の木', 'さくらの木', 'りんごの木'][i], [1, 1, 2], null, null, 1, { nat: true, tree: true, hits: 3, drop: { wood: 8 }, deco: 1.5 }); });
  obj('palm', 'ヤシの木', [1, 1, 2], null, null, 1, { nat: true, tree: true, hits: 3, drop: { wood: 6 }, deco: 1.5, fruit: ['coconut', 2] }); obj('snowpine', '雪の松', [1, 1, 2], null, null, 1, { nat: true, tree: true, hits: 3, drop: { wood: 8 }, deco: 1.5 });
  obj('cactus', 'サボテン', [1, 1, 2], null, null, 1, { nat: true, hits: 2, drop: { prickly: 2 }, deco: .5 }); obj('amberrock', 'こはくの岩', [1, 1, 1], null, null, 1, { nat: true, hits: 4, drop: { amber: 1, stone: 2 }, deco: .5 });
  obj('treasure', '古い宝箱', [1, 1, 1], null, null, 1, { nat: true, hits: 1, loot: true, drop: {}, light: 6, gc: [1, .85, .4], deco: 0 }); obj('tent', '市のテント', [3, 3, 3], null, null, 1, { nat: true, deco: 0 }); obj('tentB', '市のテント', [3, 3, 3], null, null, 1, { nat: true, deco: 0 }); obj('igloo', 'かまくら', [3, 3, 2], null, null, 1, { nat: true, deco: 0, light: 8 });
  obj('snowman', 'ゆきだるま', [1, 1, 1], { dirt: 4, wood: 1, coal: 1 }, 'にわ', 1, { bp: 160, by: 'yuki', deco: 4, fun: true, text: '雪の里の設計図' });
  obj('stump', '切りかぶ', [1, 1, 1], null, null, 1, { nat: true, hits: 2, drop: { wood: 2 }, deco: 0 });
  obj('rock', '岩', [1, 1, 1], null, null, 1, { nat: true, hits: 3, drop: { stone: 6 }, deco: .3 });
  obj('orerock', 'キラキラ岩', [1, 1, 1], null, null, 1, { nat: true, hits: 4, drop: { iron: 3, stone: 2 }, deco: .3 });
  obj('coalrock', '黒い岩', [1, 1, 1], null, null, 1, { nat: true, hits: 3, drop: { coal: 3, stone: 2 }, deco: .2 });
  obj('goldrock', '金の岩', [1, 1, 1], null, null, 1, { nat: true, hits: 6, drop: { gold: 2, stone: 2 }, deco: .5, need: 'pickIron' });
  obj('crystalrock', '水晶', [1, 1, 1], null, null, 1, { nat: true, hits: 6, drop: { crystal: 2 }, deco: 2, need: 'pickIron', light: 7, gc: [.45, .8, 1] });
  obj('mushroom', 'キノコ', [1, 1, 1], null, null, 1, { nat: true, solid: false, hits: 1, drop: { mushroom: 2 }, deco: .2 });
  obj('starfall', '流れ星', [1, 1, 1], null, null, 1, { nat: true, hits: 2, drop: { star: 2 }, deco: 1, light: 13, gc: [1, .9, .5] });
  obj('tallgrass', '長い草', [1, 1, 1], null, null, 1, { nat: true, solid: false, hits: 1, drop: { straw: 3 }, deco: .2 });
  // 家のもの
  obj('door', '木のドア', [1, 1, 2], { wood: 2 }, '家のもの', 1, { solid: false, wall: true, door: true });
  obj('doorR', '赤いドア', [1, 1, 2], { wood: 2, clay: 1 }, '家のもの', 3, { solid: false, wall: true, door: true });
  obj('doorB', '青いドア', [1, 1, 2], { wood: 2, clay: 1 }, '家のもの', 4, { solid: false, wall: true, door: true });
  obj('window', 'まど', [1, 1, 1], { wood: 1, sand: 1 }, '家のもの', 1, { wall: true, window: true });
  obj('windowBox', '花のまど', [1, 1, 1], { wood: 1, glass: 1, straw: 1 }, '家のもの', 4, { wall: true, window: true, deco: 2 });
  obj('mybed', 'わたしのベッド', [1, 2, 1], { wood: 4, straw: 4 }, '家のもの', 1, { own: true, deco: 2, text: 'あなた用。家の中に置くと 夜にねむれる' });
  obj('bed', 'ベッド', [1, 2, 1], { wood: 3, straw: 3 }, '家のもの', 1, { bed: true });
  obj('bedB', 'ふかふかベッド', [1, 2, 1], { wood: 4, straw: 5 }, '家のもの', 5, { bed: true, deco: 3 });
  obj('table', 'テーブル', [1, 1, 1], { wood: 2 }, '家のもの', 1);
  obj('longtable', '長いテーブル', [2, 1, 1], { wood: 4 }, '家のもの', 3);
  obj('chair', 'いす', [1, 1, 1], { wood: 1 }, '家のもの', 1, { seat: .5 });
  obj('sofa', 'ソファ', [2, 1, 1], { wood: 3, straw: 4 }, '家のもの', 4, { seat: .45, deco: 2 });
  obj('chest', 'たからばこ', [1, 1, 1], { wood: 3 }, '家のもの', 1, { store: true, text: 'バッグに入らない物を しまえる' });
  obj('bookshelf', '本だな', [1, 1, 2], { wood: 5 }, '家のもの', 2, { deco: 2 });
  obj('rug', 'まるいじゅうたん', [2, 2, 1], { straw: 4 }, '家のもの', 2, { solid: false, deco: 2, flat: true });
  obj('rugB', '星のじゅうたん', [2, 2, 1], { straw: 5 }, '家のもの', 6, { solid: false, deco: 3, flat: true });
  obj('plant', 'はちうえ', [1, 1, 1], { clay: 1, straw: 1 }, '家のもの', 2, { deco: 2 });
  obj('clock', '柱時計', [1, 1, 2], { wood: 4, ingot: 1, glass: 1 }, '家のもの', 5, { deco: 3 });
  obj('piano', 'ピアノ', [2, 1, 1], { wood: 12, ingot: 2, cloth: 2 }, '家のもの', 8, { deco: 5 });
  // しごと・お店
  obj('workbench', '作業台', [2, 1, 1], { wood: 5, stone: 2 }, 'しごと', 1, { station: true, craft: 'workbench', text: '剣・矢・バッグなどを作れる' });
  obj('stove', 'かまど', [1, 1, 1], { stone: 8 }, 'しごと', 2, { light: 10, station: true, fire: true, craft: 'stove', text: '料理ができる。食べると元気に' });
  obj('counter', 'カウンター', [1, 1, 1], { wood: 3 }, 'しごと', 3);
  obj('shelf', '商品だな', [1, 1, 2], { wood: 5 }, 'しごと', 4, { deco: 2 });
  obj('bath', 'ひのきぶろ', [2, 2, 1], { wood: 8, stone: 4 }, 'しごと', 5, { deco: 3, station: true });
  obj('easel', 'イーゼル', [1, 1, 2], { wood: 3 }, 'しごと', 7, { deco: 3, station: true });
  obj('lumber', '木こり場', [2, 1, 1], { wood: 6, stone: 2 }, 'しごと', 2, { job: 'lumber', station: true });
  obj('quarry', '石切り場', [2, 1, 1], { wood: 6, stone: 6 }, 'しごと', 3, { job: 'quarry', station: true });
  obj('fishing', '釣り台', [1, 1, 1], { wood: 5 }, 'しごと', 2, { job: 'fishing', station: true });
  obj('kiln', 'ねんど窯', [2, 2, 2], { stone: 12, clay: 4 }, 'しごと', 2, { job: 'kiln', station: true, light: 9, fire: true, craft: 'kiln', text: '炭・ガラス・インゴットを焼ける' });
  obj('forge', 'かじ場', [2, 1, 1], { stone: 14, ingot: 2 }, 'しごと', 3, { job: 'forge', station: true, light: 11, fire: true, craft: 'forge', text: '鉄の剣やツルハシを打てる' });
  // にわ・広場
  obj('flowerR', '赤い花', [1, 1, 1], { straw: .5 }, 'にわ', 1, { solid: false, flower: true, deco: 1.2 });
  obj('flowerY', '黄色い花', [1, 1, 1], { straw: .5 }, 'にわ', 1, { solid: false, flower: true, deco: 1.2 });
  obj('flowerW', '白い花', [1, 1, 1], { straw: .5 }, 'にわ', 1, { solid: false, flower: true, deco: 1.2 });
  obj('flowerB', '青い花', [1, 1, 1], { straw: .5 }, 'にわ', 3, { solid: false, flower: true, deco: 1.4 });
  obj('sunflower', 'ひまわり', [1, 1, 2], { straw: 1 }, 'にわ', 4, { solid: false, flower: true, deco: 2 });
  obj('sapling', '木のなえ', [1, 1, 1], { wood: 1 }, 'にわ', 1, { solid: false, grow: ['tree', 'tree2'], deco: .5 });
  obj('saplingS', 'さくらのなえ', [1, 1, 1], { wood: 2, straw: 2 }, 'にわ', 3, { solid: false, grow: ['sakura'], deco: .5 });
  obj('saplingA', 'りんごのなえ', [1, 1, 1], { wood: 1, apple: 2 }, 'にわ', 2, { solid: false, grow: ['appletree'], deco: .5 });
  obj('fence', '木のさく', [1, 1, 1], { wood: .5 }, 'にわ', 1, { fence: true, deco: .6 });
  obj('gate', '花のアーチ', [1, 1, 2], { wood: 2, straw: 3 }, 'にわ', 4, { solid: false, deco: 3 });
  obj('bench', 'ベンチ', [2, 1, 1], { wood: 2 }, 'にわ', 1, { seat: .48, fun: true });
  obj('well', '井戸', [2, 2, 2], { stone: 12, wood: 4 }, 'にわ', 2, { fun: true, deco: 3 });
  obj('campfire', 'たき火', [1, 1, 1], { wood: 3, stone: 2 }, 'あかり', 1, { light: 13, fire: true, fun: true, deco: 2, craft: 'campfire', text: '肉や魚を焼ける。みんなも集まる' });
  obj('torch', 'たいまつ', [1, 1, 1], { wood: 1, straw: .5 }, 'あかり', 1, { solid: false, light: 12, lamp: true, deco: .5, text: '明るい所に「かげ」は来ない' });
  obj('lantern', 'がいとう', [1, 1, 2], { wood: 1, iron: .5 }, 'あかり', 2, { light: 13, lamp: true, deco: 1.5 });
  obj('lamp', 'テーブルランプ', [1, 1, 1], { wood: 1, sand: 1 }, 'あかり', 1, { light: 12, lamp: true });
  obj('stonelamp', '石どうろう', [1, 1, 1], { stone: 4 }, 'あかり', 3, { light: 11, lamp: true, deco: 2 });
  obj('crystallamp', '水晶ランプ', [1, 1, 1], { crystal: 1, stone: 2 }, 'あかり', 5, { light: 15, lamp: true, deco: 5, gc: [.5, .85, 1] });
  obj('market', 'いちば', [2, 1, 2], { wood: 8, straw: 6 }, 'しごと', 1, { deco: 3, fun: true, craft: 'market', text: '物を売って コインに。星カブの相場も' });
  obj('kabustatue', '金のカブ像', [1, 1, 2], { coin: 3000 }, 'にわ', 1, { deco: 14, text: 'コインで買える かざり' });
  obj('telescope', '天体ぼうえんきょう', [1, 1, 2], { coin: 1200, glass: 2 }, 'にわ', 1, { fun: true, deco: 7, text: 'コインで買える かざり' });
  obj('aquarium', '大きな水そう', [2, 1, 2], { coin: 1800, glass: 6 }, '家のもの', 1, { deco: 10, light: 8, gc: [.4, .8, 1], text: 'コインで買える かざり' });
  obj('rainbowarch', 'にじのアーチ', [3, 1, 3], { rainbow: 4 }, 'にわ', 1, { solid: false, light: 13, gc: [1, .8, 1], deco: 16, text: 'にじのかけらで作る ひみつのかざり' });
  obj('guardtower', '見はり台', [2, 2, 4], { wood: 16, stone: 12, ingot: 1 }, 'しごと', 4, { light: 12, tower: true, deco: 5, text: '夜、近くの「かげ」を 光の玉でおいはらう' });
  obj('starstatue', '星の守り像', [1, 1, 2], { stone: 12, star: 3, goldbar: 1 }, 'にわ', 7, { light: 13, ward: 16, deco: 14, gc: [1, .9, .5], text: 'まわり16マスに「かげ」が近づけない' });
  // 商人から「設計図」を買うと作れる（bp: 設計図のねだん、by: 売っている人）
  obj('chochin', '赤ちょうちん', [1, 1, 2], { wood: 2, straw: 2 }, 'あかり', 1, { bp: 120, by: 'komari', light: 13, lamp: true, deco: 4, gc: [1, .6, .4], text: 'コマリの設計図' });
  obj('globe', '地球ぎ', [1, 1, 1], { wood: 4, glass: 1 }, '家のもの', 1, { bp: 280, by: 'komari', deco: 5, text: 'コマリの設計図' });
  obj('gramophone', 'ちくおんき', [1, 1, 1], { wood: 6, ingot: 1 }, '家のもの', 1, { bp: 600, by: 'komari', deco: 7, fun: true, text: 'コマリの設計図' });
  obj('cactuspot', 'サボテンのはち', [1, 1, 1], { prickly: 1, clay: 2 }, '家のもの', 1, { bp: 140, by: 'saji', deco: 4, text: '砂漠の設計図' });
  obj('saplingP', 'ヤシのなえ', [1, 1, 1], { coconut: 1 }, 'にわ', 1, { bp: 100, by: 'saji', solid: false, grow: ['palm'], deco: .5, text: '砂漠の設計図' });
  obj('hammock', 'ハンモック', [2, 1, 1], { wood: 5, cloth: 2 }, 'にわ', 1, { bp: 350, by: 'saji', seat: .48, fun: true, deco: 5, text: '砂漠の設計図' });
  obj('goldlamp', '金のランプ', [1, 1, 1], { goldbar: 1, amber: 2 }, 'あかり', 1, { bp: 500, by: 'saji', light: 15, lamp: true, deco: 9, gc: [1, .75, .35], text: '砂漠の設計図' });
  obj('pyramid', '小さなピラミッド', [3, 3, 3], { sand: 60, stone: 20, amber: 3 }, 'にわ', 1, { bp: 1500, by: 'saji', fun: true, deco: 20, light: 8, gc: [1, .85, .4], text: '砂漠の設計図' });
  obj('saplingN', '雪の松のなえ', [1, 1, 1], { wood: 2 }, 'にわ', 1, { bp: 100, by: 'yuki', solid: false, grow: ['snowpine'], deco: .5, text: '雪の里の設計図' });
  obj('sled', 'おくりもののそり', [1, 2, 1], { wood: 6, cloth: 1 }, 'にわ', 1, { bp: 260, by: 'yuki', deco: 5, text: '雪の里の設計図' });
  obj('icelamp', '氷のランプ', [1, 1, 1], { crystal: 1, glass: 2 }, 'あかり', 1, { bp: 420, by: 'yuki', light: 15, lamp: true, deco: 8, gc: [.5, .85, 1], text: '雪の里の設計図' });
  obj('kamakura', 'かまくら', [3, 3, 2], { dirt: 30, stone: 10, crystal: 1 }, 'にわ', 1, { bp: 1300, by: 'yuki', fun: true, light: 10, deco: 16, text: '雪の里の設計図' });
  obj('fountain', 'ふん水', [3, 3, 2], { stone: 30, ingot: 2 }, 'にわ', 5, { fun: true, deco: 10 });
  obj('swing', 'ブランコ', [3, 1, 2], { wood: 10, iron: 2 }, 'にわ', 4, { fun: true, deco: 4 });
  obj('slide', 'すべり台', [3, 1, 2], { wood: 8, ingot: 2 }, 'にわ', 6, { fun: true, deco: 4 });
  obj('parasol', 'パラソル席', [2, 2, 2], { wood: 5, straw: 5 }, 'にわ', 5, { fun: true, deco: 4 });
  obj('statue', 'こもれびの像', [1, 1, 2], { stone: 20, goldbar: 1 }, 'にわ', 7, { deco: 8 });
  obj('windmill', '風車', [3, 3, 5], { wood: 40, stone: 30, ingot: 3, cloth: 4 }, 'しごと', 6, { deco: 10, job: 'mill', station: true });
  obj('clocktower', '時計とう', [3, 3, 7], { stone: 60, wood: 30, ingot: 6, goldbar: 2, glass: 6 }, 'にわ', 9, { deco: 25, fun: true });
  obj('balloon', '気球のりば', [3, 3, 6], { wood: 30, cloth: 14, ingot: 4 }, 'にわ', 10, { deco: 18, fun: true });
  obj('mailbox', 'ポスト', [1, 1, 1], { wood: 2 }, 'にわ', 1, { deco: 1 });
  obj('scarecrow', 'かかし', [1, 1, 2], { wood: 2, straw: 3 }, 'にわ', 2, { deco: 2 });
  obj('sign', '立て札', [1, 1, 1], { wood: 1 }, 'にわ', 1);
  // 畑のもの（畑の土の上だけ）
  [['cropCarrot', 'にんじんの種', 'carrot', 1], ['cropTomato', 'トマトの種', 'tomato', 2], ['cropWheat', '小麦の種', 'wheat', 2], ['cropPumpkin', 'かぼちゃの種', 'pumpkin', 4]].forEach(function (a) { obj(a[0], a[1], [1, 1, 1], { straw: .5 }, 'にわ', a[3], { solid: false, crop: a[2], soil: true, deco: .6 }); });

  // --- 部屋の種類（かべとドアで囲って、中に置いたもので決まる） ---
  var ROOMS = [
    { key: 'bakery', name: 'パン屋さん', need: { stove: 1, counter: 1, shelf: 1 }, job: 'bakery', workers: 2, fun: true },
    { key: 'diner', name: 'しょくどう', need: { stove: 1, counter: 1, table: 2, chair: 2 }, job: 'diner', workers: 2, fun: true },
    { key: 'shop', name: 'ざっか屋さん', need: { counter: 1, shelf: 2 }, job: 'shop', workers: 1, fun: true },
    { key: 'bathhouse', name: 'おふろ屋さん', need: { bath: 1, counter: 1 }, job: 'bathhouse', workers: 1, fun: true },
    { key: 'library', name: 'としょかん', need: { bookshelf: 4, chair: 2 }, job: 'library', workers: 1, fun: true },
    { key: 'studio', name: 'アトリエ', need: { easel: 2 }, job: 'studio', workers: 2, fun: true },
    { key: 'hall', name: 'おんがくホール', need: { piano: 1, chair: 4 }, job: 'hall', workers: 1, fun: true },
    { key: 'workshop', name: 'こうぼう', need: { workbench: 1 }, job: 'workshop', workers: 2 }
  ];
  // --- 仕事：1時間ごとに out が増える（use があれば材料を使う） ---
  var JOBS = {
    farm: { name: '畑のしごと', anim: 'hoe' }, lumber: { name: '木こり', out: { wood: 1.6 }, anim: 'chop' }, quarry: { name: '石切り', out: { stone: 1.3 }, anim: 'chop' }, fishing: { name: '漁師', out: { fish: .35 }, anim: 'fish' },
    kiln: { name: 'ねんど職人', out: { clay: 1.1, sand: .4 }, anim: 'craft' }, forge: { name: 'かじ屋', out: { iron: .5 }, anim: 'chop' }, mill: { name: '粉ひき', out: { wheat: .6 }, anim: 'craft' },
    bakery: { name: 'パン屋', use: { wheat: 1 }, out: { bread: 1 }, anim: 'craft' }, diner: { name: 'コック', use: { '*veg': 1, fish: .5 }, out: { stew: 1 }, anim: 'craft' }, shop: { name: '店員', hearts: 1.2, anim: 'wave' },
    bathhouse: { name: 'ばんとうさん', hearts: 1.2, anim: 'wave' }, library: { name: 'ししょ', hearts: 1.0, anim: 'read' }, studio: { name: '絵かき', hearts: 1.4, anim: 'craft' }, hall: { name: 'ピアニスト', hearts: 1.8, anim: 'craft' }, workshop: { name: '大工', out: { wood: .7, straw: .8 }, anim: 'chop' }
  };

  // --- 設計図：一発で建つ。中身はブロックと家具のならび [x,y,z,ブロック名 or 'o:家具:向き'] ---
  // 家の向き：正面（ドア）が +z
  function house(o) {
    var L = [], W = o.w, D = o.d, H = o.h || 3, x, y, z, wall = o.wall, post = o.post || 'log', skip = {};
    function put(x, y, z, b) { L.push([x, y, z, b]); }
    var dx = o.door === undefined ? W >> 1 : o.door; skip[dx + ',0,' + (D - 1)] = skip[dx + ',1,' + (D - 1)] = 1; put(dx, 0, D - 1, 'o:' + (o.doorKey || 'door') + ':0');
    (o.windows || []).forEach(function (w) { skip[w[0] + ',' + (w[3] || 1) + ',' + w[1]] = 1; put(w[0], w[3] || 1, w[1], 'o:' + (o.winKey || 'window') + ':' + (w[2] || 0)); });
    for (x = 0; x < W; x++) for (z = 0; z < D; z++) {
      put(x, -1, z, x === 0 || z === 0 || x === W - 1 || z === D - 1 ? (o.base || 'stonebrick') : (o.floor || 'plank'));
      if (x && z && x < W - 1 && z < D - 1) continue;
      var corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1);
      for (y = 0; y < H; y++) if (!skip[x + ',' + y + ',' + z]) put(x, y, z, corner ? post : wall);
    }
    // 切妻の屋根（むねは x 方向にのびる）
    var half = (D + 1) / 2, r = o.roof;
    for (y = 0; y <= half; y++) {
      var a = -1 + y, b = D - y; if (a > b) break;
      for (x = -1; x <= W; x++) { if (a === b) put(x, H + y - 1, a, o.ridge || 'plank'); else { put(x, H + y - 1 + 0, a, r + '2'); put(x, H + y - 1 + 0, b, r + '3'); } }
      for (z = a + 1; z < b; z++) if (y > 0 || false) { put(0, H + y - 1, z, wall); put(W - 1, H + y - 1, z, wall); }
    }
    (o.in || []).forEach(function (f) { put(f[1], f[3] || 0, f[2], 'o:' + f[0] + ':' + (f[4] || 0)); });
    (o.out || []).forEach(function (f) { put(f[1], f[3] || 0, f[2], f[0].indexOf(':') > 0 || OBJS[f[0]] ? 'o:' + f[0] + (f[0].indexOf(':') > 0 ? '' : ':' + (f[4] || 0)) : f[0]); });
    return L;
  }
  function flat(rows, map) { var L = []; rows.forEach(function (r, z) { for (var x = 0; x < r.length; x++) { (map[r[x]] || []).forEach(function (b) { L.push([x, b[0], z, b[1]]); }); } }); return L; }
  var G = [[-1, 'grass']], PA = [[-1, 'cobble']], FA = [[-1, 'farmland']];
  var PRINTS = [
    { key: 'hut', name: 'わらの小屋', lv: 1, cat: '家', text: '1人ぐらし。はじめての家に', list: house({ w: 5, d: 5, wall: 'plank', roof: 'slopeT', ridge: 'thatch', base: 'plank', windows: [[0, 2, 1], [4, 2, 1]], in: [['bed', 1, 1], ['lamp', 3, 1], ['chair', 3, 2, 0, 3]] }) },
    { key: 'myhut', name: 'わたしの小屋', lv: 1, cat: '家', text: 'あなたの家。ベッドと作業台つき。夜も安心', list: house({ w: 6, d: 5, door: 3, wall: 'plank', post: 'log', roof: 'slopeD', base: 'plank', windows: [[0, 2, 1], [5, 2, 1]], in: [['mybed', 1, 1], ['workbench', 3, 1], ['chest', 4, 3], ['lamp', 1, 3]], out: [['torch', 2, 5], ['torch', 4, 5]] }) },
    { key: 'cabin', name: '丸太のロッジ', lv: 2, cat: '家', text: '2人ぐらし。木のにおい', list: house({ w: 7, d: 5, wall: 'log', roof: 'slopeD', windows: [[1, 4, 0], [5, 4, 0], [0, 2, 1], [6, 2, 1]], in: [['bed', 1, 1], ['bed', 5, 1], ['lamp', 3, 1], ['rug', 3, 2], ['chest', 2, 1]] }) },
    { key: 'cottage', name: '赤い屋根の家', lv: 3, cat: '家', text: '2人ぐらし。白いかべと花のまど', list: house({ w: 7, d: 6, wall: 'plaster', roof: 'slopeR', ridge: 'shingle', doorKey: 'doorR', windows: [[1, 5, 0], [5, 5, 0], [0, 2, 1], [6, 2, 1], [0, 3, 1], [6, 3, 1]], in: [['bed', 1, 1], ['bed', 5, 1], ['lamp', 2, 1], ['table', 3, 1], ['chair', 4, 1, 0, 3], ['rug', 3, 3], ['plant', 1, 4], ['bookshelf', 5, 4, 0, 2]], out: [['flowerR', 1, 6], ['flowerY', 2, 6], ['flowerW', 4, 6], ['flowerR', 5, 6]] }) },
    { key: 'brickhouse', name: 'レンガの家', lv: 4, cat: '家', text: '3人ぐらし。あたたかい大きな家', list: house({ w: 9, d: 7, wall: 'brick', roof: 'slopeB', ridge: 'stonebrick', doorKey: 'doorB', floor: 'floor', windows: [[1, 6, 0], [2, 6, 0], [6, 6, 0], [7, 6, 0], [0, 2, 1], [0, 4, 1], [8, 2, 1], [8, 4, 1], [4, 0, 0]], in: [['bed', 1, 1], ['bed', 3, 1], ['bed', 7, 1], ['lamp', 2, 1], ['lamp', 6, 1], ['longtable', 4, 3], ['chair', 4, 4, 0, 2], ['chair', 5, 4, 0, 2], ['bookshelf', 5, 1], ['plant', 7, 5], ['chest', 1, 5]] }) },
    { key: 'sakurahouse', name: 'さくら色の家', lv: 6, cat: '家', text: '4人ぐらし。みんなのあこがれ', list: house({ w: 11, d: 7, h: 4, wall: 'plasterP', roof: 'slopeG', ridge: 'plank', post: 'plank', doorKey: 'door', winKey: 'windowBox', floor: 'floor', windows: [[2, 6, 0], [3, 6, 0], [7, 6, 0], [8, 6, 0], [0, 2, 1], [0, 4, 1], [10, 2, 1], [10, 4, 1], [3, 0, 2], [7, 0, 2]], in: [['bedB', 1, 1], ['bedB', 3, 1], ['bedB', 7, 1], ['bedB', 9, 1], ['lamp', 2, 1], ['lamp', 8, 1], ['clock', 5, 1], ['rugB', 5, 3], ['sofa', 1, 5, 0, 2], ['plant', 9, 5], ['bookshelf', 8, 5, 0, 2]], out: [['flowerW', 1, 7], ['flowerB', 2, 7], ['flowerW', 3, 7], ['flowerW', 7, 7], ['flowerB', 8, 7], ['flowerW', 9, 7]] }) },
    { key: 'farmset', name: '畑セット', lv: 1, cat: 'しごと', text: 'にんじん畑。住民が世話をする', list: flat(['ffffff', 'ccpccp', 'ccpccp', 'ccpccp', 'ffggff'], { f: G.concat([[0, 'o:fence:0']]), g: PA, p: [[-1, 'path']], c: FA.concat([[0, 'o:cropCarrot:0']]) }) },
    { key: 'farmbig', name: 'にぎやか畑', lv: 4, cat: 'しごと', text: '小麦・トマト・かぼちゃ', list: flat(['ffffffffff', 'wwwpttpkks', 'wwwpttpkkp', 'wwwpttpkkp', 'wwwpttpkkp', 'ffffggffff'], { f: G.concat([[0, 'o:fence:0']]), g: PA, p: [[-1, 'path']], s: [[-1, 'path'], [0, 'o:scarecrow:0']], w: FA.concat([[0, 'o:cropWheat:0']]), t: FA.concat([[0, 'o:cropTomato:0']]), k: FA.concat([[0, 'o:cropPumpkin:0']]) }) },
    { key: 'bakery', name: 'パン屋さん', lv: 4, cat: 'お店', text: '小麦からパンを焼く。2人が働く', list: house({ w: 7, d: 6, wall: 'plasterY', roof: 'slopeR', ridge: 'shingle', doorKey: 'doorR', floor: 'tile', windows: [[1, 5, 0], [2, 5, 0], [4, 5, 0], [5, 5, 0], [0, 3, 1], [6, 3, 1]], in: [['stove', 1, 1], ['stove', 2, 1], ['counter', 1, 3], ['counter', 2, 3], ['shelf', 5, 1], ['shelf', 4, 1], ['lamp', 5, 4]], out: [['sign', 5, 6], ['lantern', 1, 6]] }) },
    { key: 'shop', name: 'ざっか屋さん', lv: 5, cat: 'お店', text: 'みんなが集まるかわいいお店', list: house({ w: 7, d: 6, wall: 'plasterB', roof: 'slopeB', ridge: 'plank', doorKey: 'doorB', windows: [[1, 5, 0], [2, 5, 0], [4, 5, 0], [5, 5, 0], [0, 2, 1], [6, 2, 1]], in: [['counter', 3, 1], ['counter', 4, 1], ['shelf', 1, 1], ['shelf', 1, 2, 0, 1], ['shelf', 5, 2, 0, 3], ['rug', 3, 3], ['lamp', 5, 4], ['plant', 1, 4]], out: [['sign', 5, 6], ['lantern', 1, 6]] }) },
    { key: 'diner', name: 'しょくどう', lv: 5, cat: 'お店', text: '野菜と魚でシチューを作る', list: house({ w: 9, d: 7, wall: 'brick', roof: 'slopeD', floor: 'checker', windows: [[1, 6, 0], [2, 6, 0], [6, 6, 0], [7, 6, 0], [0, 3, 1], [8, 3, 1]], in: [['stove', 1, 1], ['stove', 2, 1], ['counter', 1, 3], ['counter', 2, 3], ['table', 5, 2], ['chair', 4, 2, 0, 1], ['chair', 6, 2, 0, 3], ['table', 5, 4], ['chair', 4, 4, 0, 1], ['chair', 6, 4, 0, 3], ['lamp', 7, 1], ['plant', 7, 5]], out: [['sign', 6, 7], ['lantern', 2, 7]] }) },
    { key: 'bathhouse', name: 'おふろ屋さん', lv: 6, cat: 'お店', text: 'ひのきのおふろでぽかぽか', list: house({ w: 9, d: 7, wall: 'plank', roof: 'slopeB', ridge: 'stonebrick', post: 'log', floor: 'tile', windows: [[1, 6, 0], [7, 6, 0], [0, 3, 1], [8, 3, 1]], in: [['bath', 1, 1], ['bath', 5, 1], ['counter', 6, 4], ['lamp', 4, 1], ['bench', 1, 5, 0, 2], ['plant', 7, 5]], out: [['stonelamp', 2, 7], ['stonelamp', 6, 7]] }) },
    { key: 'library', name: 'としょかん', lv: 7, cat: 'お店', text: 'しずかに本が読める', list: house({ w: 9, d: 7, h: 4, wall: 'stonebrick', roof: 'slopeG', ridge: 'stonebrick', floor: 'floor', windows: [[1, 6, 0], [7, 6, 0], [0, 3, 1], [8, 3, 1], [1, 6, 0, 2], [7, 6, 0, 2]], in: [['bookshelf', 1, 1], ['bookshelf', 2, 1], ['bookshelf', 3, 1], ['bookshelf', 5, 1], ['bookshelf', 6, 1], ['bookshelf', 7, 1], ['longtable', 4, 3], ['chair', 4, 4, 0, 2], ['chair', 5, 4, 0, 2], ['lamp', 4, 1], ['lamp', 1, 5], ['plant', 7, 5]], out: [['lantern', 2, 7], ['lantern', 6, 7]] }) },
    { key: 'park', name: 'ひだまり公園', lv: 2, cat: '広場', text: 'ベンチと花の小さな公園', list: flat(['hhhhhhh', 'hrybbwh', 'hgccglh', 'hgcccch', 'hwygryh', 'hhhcchh'], { h: G.concat([[0, 'hedge']]), g: G, c: PA, r: G.concat([[0, 'o:flowerR:0']]), y: G.concat([[0, 'o:flowerY:0']]), w: G.concat([[0, 'o:flowerW:0']]), l: G.concat([[0, 'o:stonelamp:0']]), b: G }).concat([[3, 0, 1, 'o:bench:0']]) },
    { key: 'plaza', name: 'ふん水広場', lv: 6, cat: '広場', text: '村のシンボルに', list: flat(['lpppppppl', 'prpppppyp', 'ppppppppp', 'pppqqqppp', 'pppqqqppp', 'pppqqqppp', 'ppppppppp', 'pypppppRp', 'lpppppppl'], { p: [[-1, 'brickpath']], q: [[-1, 'brickpath']], l: [[-1, 'brickpath'], [0, 'o:lantern:0']], r: G.concat([[0, 'o:sunflower:0']]), y: G.concat([[0, 'o:flowerY:0']]), R: G.concat([[0, 'o:flowerR:0']]) }).concat([[3, 0, 3, 'o:fountain:0'], [4, 0, 1, 'o:bench:0'], [4, 0, 7, 'o:bench:2']]) },
    { key: 'bridge', name: '木の橋', lv: 2, cat: '広場', text: '川にかける。向きは R キー', keep: true, list: flat(['ppppppp', 'ppppppp'], { p: [[-1, 'plank']] }).concat([[0, 0, 0, 'o:lantern:0'], [6, 0, 0, 'o:lantern:0']]) }
  ];
  PRINTS.forEach(function (p) {
    p.kind = 'print'; var c = {}, mx = 0, mz = 0, x0 = 0, z0 = 0;
    p.list.forEach(function (l) {
      var d = l[3].slice(0, 2) === 'o:' ? OBJS[l[3].split(':')[1]] : BLOCKS[BID[l[3]]]; if (!d) throw new Error('設計図 ' + p.key + ' に知らない物: ' + l[3]);
      if (l[3] !== 'grass') for (var k in d.cost) c[k] = (c[k] || 0) + d.cost[k];
      mx = Math.max(mx, l[0]); mz = Math.max(mz, l[2]); x0 = Math.min(x0, l[0]); z0 = Math.min(z0, l[2]);
    });
    for (var k in c) c[k] = Math.ceil(c[k] * .8); p.cost = c; p.w = mx + 1; p.d = mz + 1; p.x0 = x0; p.z0 = z0;      // 設計図は材料が少しお得
  });

  // --- 村レベル：ここまでのハートの合計 ---
  var LEVELS = [0, 0, 18, 60, 130, 240, 400, 620, 920, 1320, 1850, 2600];
  var RANK = ['', 'ひみつの島', 'ちいさなキャンプ', 'かけだしの村', 'こもれび村', 'にぎやか村', 'すてきな村', 'おおきな村', '花の町', '夢の町', '星空の町', 'でんせつの町'];

  // --- 住民 ---
  var SPECIES = ['bear', 'cat', 'rabbit', 'fox', 'penguin', 'frog', 'sheep', 'pig', 'dog', 'tanuki', 'squirrel', 'hedgehog'];
  var SPNAME = { bear: 'くま', cat: 'ねこ', rabbit: 'うさぎ', fox: 'きつね', penguin: 'ペンギン', frog: 'かえる', sheep: 'ひつじ', pig: 'ぶた', dog: 'いぬ', tanuki: 'たぬき', squirrel: 'りす', hedgehog: 'はりねずみ' };
  // 名前, 種族, 性格, 体の色, 服の色, 好きな物
  var FOLK = [
    ['もなか', 'bear', 'non', '#b98355', '#f2c14e', 'table'], ['ラテ', 'cat', 'sumashi', '#e9d8c0', '#d86a6a', 'sofa'], ['しろたま', 'rabbit', 'genki', '#f4efe8', '#6aa7d8', 'flowerR'], ['こはく', 'fox', 'shikkari', '#e08a3c', '#3f7d6a', 'bookshelf'],
    ['ペタ', 'penguin', 'tereya', '#3f5673', '#f08fa0', 'chair'], ['けろすけ', 'frog', 'genki', '#7fc05a', '#f2d44e', 'plant'], ['もふり', 'sheep', 'non', '#f7f1e6', '#b48ad8', 'rug'], ['ころん', 'pig', 'genki', '#f3b3b0', '#5a9c8c', 'lamp'],
    ['まめきち', 'dog', 'shikkari', '#c99a62', '#d85a4a', 'chest'], ['ぽんぞう', 'tanuki', 'monoshiri', '#8a6b4f', '#4e8f5a', 'bookshelf'], ['どんぐ', 'squirrel', 'tereya', '#b5652f', '#e8c04a', 'plant'], ['はりお', 'hedgehog', 'monoshiri', '#8f7a66', '#d87a3a', 'clock'],
    ['あずき', 'bear', 'sumashi', '#6b4636', '#e79ab0', 'sofa'], ['とらお', 'cat', 'genki', '#e3a04a', '#4a7ac0', 'chest'], ['さくらもち', 'rabbit', 'tereya', '#f3c3cb', '#7fae5a', 'flowerW'], ['ゆきの', 'fox', 'sumashi', '#eef1f4', '#5a6ab8', 'lamp'],
    ['コタ', 'penguin', 'shikkari', '#2f3e52', '#e8b23a', 'table'], ['あまね', 'frog', 'non', '#5fb3a3', '#e58a6a', 'plant'], ['くるみ', 'sheep', 'shikkari', '#d9c3a3', '#c85a5a', 'bookshelf'], ['ももた', 'pig', 'non', '#eec0a8', '#6a8fd0', 'rug'],
    ['ブチ', 'dog', 'genki', '#f0ebe2', '#3f9c7a', 'chair'], ['やまと', 'tanuki', 'non', '#a3835e', '#c8503f', 'lamp'], ['チップ', 'squirrel', 'genki', '#8f4f2a', '#5ab0c8', 'table'], ['いが', 'hedgehog', 'tereya', '#6f6258', '#f0a0b8', 'plant'],
    ['はちみつ', 'bear', 'genki', '#d9a441', '#5a7fb0', 'chest'], ['すみれ', 'cat', 'monoshiri', '#8d86a8', '#e8d25a', 'bookshelf'], ['きなこ', 'rabbit', 'shikkari', '#d8b47a', '#b8506a', 'clock'], ['いなり', 'fox', 'genki', '#f0c070', '#c0392b', 'lamp'],
    ['なぎ', 'penguin', 'non', '#5b86a8', '#f5f0e0', 'sofa'], ['アマガ', 'frog', 'monoshiri', '#a3c94a', '#7a5ab0', 'plant'], ['くろべえ', 'sheep', 'monoshiri', '#4a4650', '#e0c060', 'bookshelf'], ['つばき', 'pig', 'sumashi', '#e89aa5', '#3a3f5c', 'flowerR'],
    ['ごんた', 'dog', 'non', '#7a5a3f', '#e0a83a', 'rug'], ['こまち', 'tanuki', 'tereya', '#bfa07a', '#6a9fb8', 'flowerY'], ['モカ', 'squirrel', 'sumashi', '#6f4a35', '#e07a9a', 'sofa'], ['くりむ', 'hedgehog', 'genki', '#cdb79a', '#5a9a5a', 'lamp'],
    ['おもち', 'bear', 'tereya', '#f0eadf', '#f09a5a', 'bed'], ['よるの', 'cat', 'non', '#34323c', '#8fd0c0', 'lamp'], ['こむぎ', 'dog', 'tereya', '#e5c48a', '#7a6ac0', 'table'], ['しずく', 'rabbit', 'monoshiri', '#a9bccb', '#f0d060', 'bookshelf']
  ];
  var PERS = { genki: 'げんき', non: 'のんびり', shikkari: 'しっかり', tereya: 'てれや', monoshiri: 'ものしり', sumashi: 'おすまし' };
  var TALK = {
    genki: ['やっほー！今日もいい天気だね！…あれ、雨でも元気だよ！', 'かけっこしよ！あの木まで！…よーい…やっぱりおなかすいた！', '村がどんどん大きくなってるね！わくわくが止まらないよ！', '朝いちばんに起きて、朝日にあいさつしてるんだ！', 'ねえねえ、あなたの走り方ってかっこいいよね！'],
    non: ['ふわぁ…ひなたぼっこしてたら、もうこんな時間だぁ…', 'いそがなくていいよぉ。村は にげないからねぇ', '雲がねぇ、パンに見えるんだぁ…おなかすいたなぁ…', 'きのうの夜はねぇ、星をかぞえて…3つでねちゃった', 'ここの風、いいにおいがするねぇ'],
    shikkari: ['おはようございます。今日の予定はもう決めてありますよ', '道がきれいだと、心もまっすぐになりますね', 'ちゃんと食べていますか？むりは いけませんよ', '村のあかりが増えると、夜も安心ですね', '手伝えることがあれば、なんでも言ってくださいね'],
    tereya: ['あ…あの…こ、こんにちは…', 'べ、べつに待ってたわけじゃ…えへへ', '花のお世話をしてると、落ち着くの…', 'この村に来て…よかったなって…思ってます…', 'も、もしよかったら…また話しかけて…'],
    monoshiri: ['知っているかい？木は切りかぶから また育つのだよ', 'この島の地そうは じつに面白い。山には鉄がねむっている', '魚は 朝と夕方に よく釣れる。実験ずみさ', '部屋は かべとドアで囲ってはじめて「部屋」になる。深いだろう？', '本は心の栄養。としょかんがあれば最高なのだが'],
    sumashi: ['あら、ごきげんよう。今日のわたくし、すてきでしょ？', 'お花のある村って、品があると思うの', 'ふふ、あなたのセンス、きらいじゃないわ', '夕ぐれの光がいちばん わたくしに似合うの', 'お茶の時間には、すてきな椅子がほしいわね']
  };
  var SAY = {
    night: ['もう夜だね。あかりがあると ほっとするな', '星がきれい…ねむるのがもったいないね', '「かげ」は明るい所が にがてなんだって。村に明かりがあると安心だね', '夜の外はあぶないよ。家のベッドで ねるのが いちばん！', '流れ星が落ちた所には、星のかけらが あるらしいよ', '作業台で 材料をまぜると、ひみつの物ができることがあるんだって'], rain: ['雨だね。畑がよろこんでるよ', 'かさ、わすれちゃった！'], snow: ['雪だ！まっしろだね', 'さむい日は あったかいシチューが食べたいな'],
    hungry: ['おなかすいたな…。食べものが少ないみたい。畑か釣りで ふやせるかな？'], nojob: ['仕事がほしいなあ。木こり場や畑があれば手伝えるよ！'], first: ['はじめまして！{me}だよ。船から見えたこの村が とってもすてきで…今日からよろしくね！'],
    home: ['いまの家、とっても気に入ってるよ。ありがとう！'], crowd: ['村がにぎやかになったね。もう{n}人もいるんだって！'], spring: ['春の風って、なんだかくすぐったいね'], summer: ['夏だ！海がキラキラしてる！'], autumn: ['葉っぱが赤くなってきたね。かぼちゃの季節だ'], winter: ['冬は みんなで たき火をかこむのが好き']
  };

  // --- お願い --- check は life.js で
  var WISHES = [
    { k: 'home', item: 'fav', text: 'わたしの家に {item} がほしいな', min: 1, hearts: 8 }, { k: 'homeN', n: 6, text: '家具が6こ以上ある家にすんでみたい！', min: 2, hearts: 10 },
    { k: 'town', item: 'bench', n: 1, text: '外で休めるベンチがほしいな', min: 1, hearts: 8 }, { k: 'town', item: 'campfire', n: 1, text: 'みんなで たき火をかこみたい！', min: 1, hearts: 8 }, { k: 'flowers', n: 8, text: '村に花を8つ植えてほしいな', min: 1, hearts: 8 }, { k: 'flowers', n: 25, text: '村を花でいっぱいにしたい！（25こ）', min: 4, hearts: 18 },
    { k: 'paths', n: 25, text: '歩きやすい道がほしいな（道25マス）', min: 2, hearts: 10 }, { k: 'paths', n: 90, text: 'りっぱな道を見てみたい（道90マス）', min: 5, hearts: 20 }, { k: 'town', item: 'lantern', n: 4, text: '夜道がこわいの。がいとうを4つおねがい', min: 2, hearts: 12 }, { k: 'town', item: 'well', n: 1, text: '村に井戸があると便利だよね', min: 2, hearts: 12 },
    { k: 'bring', item: 'fish', n: 3, text: '魚が食べたい！3びき おねがい', min: 1, hearts: 9 }, { k: 'bring', item: 'apple', n: 4, text: 'りんごを4つ とってきてくれない？', min: 1, hearts: 8 }, { k: 'bring', item: 'carrot', n: 5, text: 'にんじんを5本ほしいの', min: 2, hearts: 9 }, { k: 'bring', item: 'pumpkin', n: 2, text: 'かぼちゃが2つほしいな', min: 4, hearts: 12 }, { k: 'bring', item: 'bread', n: 3, text: '焼きたてパンを3つ食べたい！', min: 4, hearts: 14 },
    { k: 'room', item: 'bakery', text: 'パン屋さんのある村って すてきじゃない？', min: 4, hearts: 22 }, { k: 'room', item: 'shop', text: 'かわいいざっか屋さんに通いたい！', min: 5, hearts: 22 }, { k: 'room', item: 'diner', text: 'しょくどうで みんなとごはんしたい', min: 5, hearts: 24 }, { k: 'room', item: 'bathhouse', text: '大きいおふろに入りたいなぁ', min: 6, hearts: 26 }, { k: 'room', item: 'library', text: 'しずかなとしょかんが あればなあ', min: 7, hearts: 28 }, { k: 'room', item: 'hall', text: 'ピアノの音が聞こえる村にしたい', min: 8, hearts: 34 },
    { k: 'town', item: 'swing', n: 1, text: 'ブランコに乗りたい！', min: 4, hearts: 14 }, { k: 'town', item: 'fountain', n: 1, text: 'ふん水のまわりで待ち合わせしたいな', min: 5, hearts: 24 }, { k: 'town', item: 'sakura', n: 5, text: 'さくらの木を5本 見てみたい', min: 3, hearts: 16 }, { k: 'town', item: 'clocktower', n: 1, text: '時計とうの かねの音が聞きたい', min: 9, hearts: 40 }, { k: 'pop', n: 10, text: '10人でくらす にぎやかな村に 住みたいな！', min: 4, hearts: 16 }, { k: 'pop', n: 20, text: '20人の村になったら おまつりしよう', min: 5, hearts: 30 },
    { k: 'bring', item: 'mushroom', n: 4, text: '森のキノコを4つ 食べてみたいな', min: 1, hearts: 9 }, { k: 'bring', item: 'cloth', n: 2, text: '服をぬいたいの。布を2まい おねがい', min: 2, hearts: 13 }, { k: 'bring', item: 'glass', n: 3, text: 'ガラスのかざりを作りたい！ガラス3まい ほしいな', min: 3, hearts: 14 }, { k: 'town', item: 'torch', n: 8, text: '夜の「かげ」がこわいの…。たいまつを8本たてて！', min: 1, hearts: 12 }, { k: 'town', item: 'guardtower', n: 1, text: '村を守る見はり台が ほしいな', min: 4, hearts: 22 }, { k: 'bring', item: 'star', n: 1, text: '一度でいいから 星のかけらを さわってみたい…', min: 4, hearts: 24 },
    { k: 'pop', n: 5, text: '村に住む人が 5人になったら 楽しそう！', min: 2, hearts: 14 }, { k: 'bring', item: 'coconut', n: 2, text: '砂漠のヤシの「ココナッツ」を 2つ のんでみたい！', min: 3, hearts: 14 }, { k: 'bring', item: 'amber', n: 1, text: '赤い岩山でとれる「こはく」って ほんとに光るの？ 1つ見せて！', min: 4, hearts: 18 }, { k: 'town', item: 'snowman', n: 1, text: '雪の里で見た「ゆきだるま」を 村にも かざりたい', min: 5, hearts: 20 }
  ];

  // --- 魚 --- 時間帯 any/day/night/twi、場所 sea/river/oasis/snow、重み
  var FISH = [['こもれびメダカ', 'river', 'any', 30, 3, 5], ['しまアジ', 'sea', 'any', 30, 20, 45], ['石ころハゼ', 'river', 'any', 22, 8, 16], ['にじいろマス', 'river', 'twi', 14, 28, 60], ['月よみナマズ', 'river', 'night', 12, 40, 90], ['ひだまりダイ', 'sea', 'day', 16, 30, 70], ['ランタンイカ', 'sea', 'night', 14, 18, 40], ['ゆうやけサバ', 'sea', 'twi', 14, 25, 50], ['長ぐつ', 'river', 'any', 5, 24, 28], ['ほしくずクラゲ', 'sea', 'night', 6, 10, 30], ['きんのコイ', 'river', 'any', 2, 60, 110], ['ぬしマグロ', 'sea', 'any', 2, 150, 290], ['すなもぐりハゼ', 'oasis', 'any', 30, 9, 18], ['オアシスの金太郎', 'oasis', 'twi', 14, 22, 44], ['みかづきナマズ', 'oasis', 'night', 12, 45, 95], ['こおりワカサギ', 'snow', 'any', 30, 8, 15], ['ゆきんこダラ', 'snow', 'day', 14, 40, 80], ['オーロラサーモン', 'snow', 'night', 10, 60, 105]];

  KM.D = { MATS: MATS, FOODS: FOODS, BLOCKS: BLOCKS, BID: BID, OBJS: OBJS, OLIST: OLIST, ROOMS: ROOMS, JOBS: JOBS, PRINTS: PRINTS, LEVELS: LEVELS, RANK: RANK, SPECIES: SPECIES, SPNAME: SPNAME, FOLK: FOLK, PERS: PERS, TALK: TALK, SAY: SAY, WISHES: WISHES, FISH: FISH,
    CATS: ['道具', '家', 'お店', '広場', 'かべ', 'やね', '道と地面', '家のもの', 'あかり', 'にわ', 'しごと'], DAY: 720, SEASON_DAYS: 4, SEASONS: ['spring', 'summer', 'autumn', 'winter'], SEASON_NAME: ['春', '夏', '秋', '冬'] };
})();
