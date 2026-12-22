// Verbal Classification：5つの単語のうち、仲間はずれを選ぶ
// 仲間（カテゴリ）と、その上の大きな仲間（グループ）を持つ。1つの語は1つの仲間にだけ入れる。
// 検査：どの仲間・グループで分けても「4つと1つ」に分かれるのは正解の1通りだけであること。
'use strict';
(function (RG) {
  const CATS = {
    // グループ, 英語の名前, 日本語の名前, 語
    fruit: ['food', 'fruits', '果物', 'apple:りんご banana:バナナ grape:ぶどう peach:もも lemon:レモン cherry:さくらんぼ melon:メロン pear:なし strawberry:いちご'],
    vegetable: ['food', 'vegetables', '野菜', 'carrot:にんじん potato:じゃがいも onion:たまねぎ cabbage:キャベツ lettuce:レタス pumpkin:かぼちゃ cucumber:きゅうり spinach:ほうれんそう'],
    mammal: ['animal', 'mammals', 'ほ乳類', 'tiger:とら elephant:ぞう rabbit:うさぎ horse:馬 monkey:さる bear:くま zebra:しまうま giraffe:きりん'],
    bird: ['animal', 'birds', '鳥', 'eagle:わし owl:ふくろう parrot:おうむ penguin:ペンギン swan:白鳥 crow:からす sparrow:すずめ'],
    insect: ['animal', 'insects', '昆虫', 'ant:あり bee:はち butterfly:ちょう beetle:かぶとむし mosquito:か grasshopper:ばった'],
    fish: ['animal', 'fish', '魚', 'salmon:さけ tuna:まぐろ shark:さめ trout:ます cod:たら'],
    color: ['look', 'colors', '色', 'red:赤 blue:青 green:緑 yellow:黄色 purple:むらさき pink:ピンク brown:茶色 gray:灰色'],
    shape: ['look', 'shapes', '形', 'circle:円 square:正方形 triangle:三角形 rectangle:長方形 oval:だ円'],
    body: ['body', 'parts of the arm and leg', '手足の部分', 'knee:ひざ elbow:ひじ shoulder:かた ankle:足首 wrist:手首 heel:かかと'],
    face: ['body', 'parts of the face', '顔の部分', 'nose:鼻 mouth:口 ear:耳 eye:目 chin:あご cheek:ほお'],
    clothes: ['things', 'clothes', '服', 'shirt:シャツ jacket:上着 skirt:スカート sweater:セーター coat:コート scarf:マフラー'],
    furniture: ['home', 'furniture', '家具', 'sofa:ソファ desk:机 shelf:たな bed:ベッド wardrobe:洋服だんす stool:こしかけ'],
    kitchen: ['home', 'things for eating and cooking', '食器・台所の道具', 'spoon:スプーン fork:フォーク plate:皿 bowl:おわん cup:カップ pan:なべ kettle:やかん'],
    land: ['vehicle', 'vehicles on land', '陸の乗り物', 'bus:バス train:電車 truck:トラック taxi:タクシー bicycle:自転車'],
    sea: ['vehicle', 'vehicles on water', '水の上の乗り物', 'ship:船 boat:ボート ferry:フェリー canoe:カヌー yacht:ヨット'],
    air: ['vehicle', 'vehicles in the air', '空の乗り物', 'airplane:飛行機 helicopter:ヘリコプター rocket:ロケット jet:ジェット機'],
    instrument: ['hobby', 'musical instruments', '楽器', 'violin:バイオリン drum:たいこ flute:フルート trumpet:トランペット piano:ピアノ guitar:ギター'],
    sport: ['hobby', 'sports', 'スポーツ', 'tennis:テニス baseball:野球 swimming:水泳 skiing:スキー volleyball:バレーボール golf:ゴルフ'],
    weather: ['nature', 'kinds of weather', '天気', 'rain:雨 snow:雪 fog:きり thunder:かみなり hail:ひょう'],
    subject: ['school', 'school subjects', '教科', 'math:数学 science:理科 history:歴史 geography:地理 art:美術'],
    job: ['people', 'jobs', '仕事', 'doctor:医者 nurse:看護師 teacher:先生 farmer:農家の人 pilot:パイロット dentist:歯医者'],
    feeling: ['adjective', 'words for feelings', '気持ちを表す語', 'happy:うれしい sad:悲しい angry:怒った afraid:こわい proud:ほこらしい nervous:きんちょうした'],
    size: ['adjective', 'words for size', '大きさを表す語', 'huge:巨大な tiny:ごく小さい large:大きい little:小さい enormous:ものすごく大きい'],
    move: ['verb', 'ways of moving', '体の動きを表す語', 'run:走る jump:とぶ swim:泳ぐ climb:のぼる crawl:はう'],
    speak: ['verb', 'ways of speaking', '話し方を表す語', 'say:言う shout:さけぶ whisper:ささやく speak:話す'],
    cook: ['verb', 'ways of cooking', '料理のしかたを表す語', 'boil:ゆでる fry:あげる bake:焼く roast:あぶり焼きにする'],
    day: ['time', 'days of the week', '曜日', 'Monday:月曜日 Tuesday:火曜日 Thursday:木曜日 Friday:金曜日 Sunday:日曜日'],
    month: ['time', 'months', '月', 'April:4月 June:6月 August:8月 October:10月 December:12月'],
    metal: ['stuff', 'metals', '金属', 'gold:金 silver:銀 copper:銅 iron:鉄 aluminum:アルミニウム'],
    material: ['stuff', 'materials that are not metal', '金属ではない材料', 'cotton:綿 leather:革 plastic:プラスチック wool:羊毛 rubber:ゴム'],
    think: ['verb', 'ways of thinking', '考えることを表す語', 'believe:信じる wonder:不思議に思う imagine:想像する suppose:思う consider:よく考える'],
    trait: ['adjective', 'words for what a person is like', '性格を表す語', 'honest:正直な lazy:なまけ者の polite:礼儀正しい rude:失礼な cruel:残酷な'],
    unit: ['measure', 'units of measurement', '単位', 'meter:メートル gram:グラム liter:リットル centimeter:センチメートル kilogram:キログラム'],
    planet: ['space', 'planets', '惑星', 'Mars:火星 Venus:金星 Jupiter:木星 Saturn:土星 Mercury:水星'],
  };
  const LEVEL_CATS = { 1: ['fruit', 'vegetable', 'mammal', 'bird', 'insect', 'fish', 'body', 'face', 'furniture', 'kitchen', 'instrument', 'sport', 'day', 'month', 'weather', 'metal', 'subject', 'color', 'shape'],
    2: ['land', 'sea', 'air', 'feeling', 'size', 'move', 'speak', 'cook', 'insect', 'fish', 'bird', 'mammal', 'body', 'face', 'metal', 'material'],
    3: ['think', 'speak', 'move', 'cook', 'feeling', 'trait', 'size', 'metal', 'material', 'land', 'sea', 'air', 'body', 'face', 'unit', 'planet'] };

  const C = {}, J = {}, CAT_OF = {};
  for (const [k, [group, en, ja, words]] of Object.entries(CATS)) {
    const ws = words.split(' ').map(w => { const [e, j] = w.split(':'); J[e] = j; if (CAT_OF[e]) throw new Error('語が2つの仲間に入っている: ' + e); CAT_OF[e] = k; return e; });
    C[k] = { key: k, group, en, ja, words: ws };
  }
  const groupOf = w => C[CAT_OF[w]].group;

  // 4つと1つに分かれる分け方をすべて探す
  function splits(opts) {
    const out = [];
    const tryKey = (label, fn) => { const ins = opts.filter(fn); if (ins.length === 4) out.push([label, opts.findIndex(o => !fn(o))]); if (ins.length === 5) out.push([label + '(全部)', -1]); };
    for (const k of Object.keys(C)) tryKey('cat:' + k, w => CAT_OF[w] === k);
    for (const g of new Set(Object.values(C).map(c => c.group))) tryKey('group:' + g, w => groupOf(w) === g);
    return out;
  }

  function check(q) {
    const opts = q.options;
    if (new Set(opts).size !== 5) return { ok: false, why: '選択肢が重なっている' };
    if (opts.some(o => !CAT_OF[o])) return { ok: false, why: '知らない語' };
    const s = splits(opts), odd = s.filter(([l]) => l.startsWith('cat:')).map(x => x[1]);
    if (!odd.length) return { ok: false, why: '4つがそろう仲間がない' };
    const answers = new Set(s.filter(x => x[1] >= 0).map(x => x[1]));
    if (answers.size !== 1 || !answers.has(q.answer)) return { ok: false, why: '仲間はずれが1つに決まらない: ' + JSON.stringify(s) };
    return { ok: true };
  }

  function gen(seed, level) {
    const r = RG.rng(seed);
    for (let t = 0; t < RG.GIVE_UP; t++) {
      const main = C[r.pick(LEVEL_CATS[level])];
      if (main.words.length < 4) continue;
      // 1段目：ちがうグループから。2・3段目：同じグループのとなりの仲間から（まぎらわしい）
      // 1段目：たまに別のグループから。2・3段目：同じグループのとなりの仲間から（まぎらわしい）
      const sib = Object.values(C).filter(c => c.key !== main.key && c.group === main.group);
      const pool = level === 1 ? Object.values(C).filter(c => c.key !== main.key && (c.group === main.group || r.chance(.3))) : sib.length && !(level === 2 && r.chance(.15)) ? sib : Object.values(C).filter(c => c.key !== main.key);
      if (!pool.length) continue;
      const oddCat = r.pick(pool), odd = r.pick(oddCat.words), four = r.shuffle(main.words).slice(0, 4);
      const { options, answer } = RG.arrange(r, odd, four);
      const list = four.join(', ');
      const q = {
        id: RG.idOf('verbalClass', level, seed), type: 'verbalClass', level, seed, family: main.key + '/' + oddCat.key,
        prompt: { en: 'Four of these words go together. Which word does NOT belong?', ja: '4つの語は同じ仲間です。仲間はずれの語はどれ？' },
        stem: { kind: 'none' }, options, answer, data: {},
        explain: {
          en: `${list} are all ${main.en}. "${odd}" is not. It is one of the ${oddCat.en}.`,
          ja: `${four.map(w => `${w}（${J[w]}）`).join('、')} はどれも${main.ja}。${odd}（${J[odd]}）は${oddCat.ja}の仲間です。`,
        },
      };
      if (check(q).ok) return q;
    }
    throw new Error('verbalClass: 問題を作れなかった ' + seed);
  }

  RG.register({ key: 'verbalClass', area: 'verbal', name: { en: 'Verbal Classification', ja: '仲間はずれの単語' }, gen, check,
    summary: q => q.options.join(', '), _cats: C });
})(globalThis.RG);
