// Verbal Analogies 用の単語の組（すべてオリジナルに選んだもの）
// 書き方：'英語:日本語>英語:日本語'。左から右への関係。
// 選ぶときの決まり：中3で読めるやさしい語。1つの語が同じ関係で2つの相手を持たないようにする
// （例：old は new とも young とも反対になるので使わない）。
'use strict';
(function (RG) {
  // 冠詞：数えない語・固有名詞は冠詞なし、母音で始まる語は an
  const NOART = new Set(['red', 'soccer', 'January', 'soap', 'glue']);
  const a = w => (NOART.has(w) ? w : (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w);
  const A = w => { const s = a(w); return s.charAt(0).toUpperCase() + s.slice(1); };
  RG.WORDS = {
    opposite: { lv: 1, en: (x, y) => `"${x}" is the opposite of "${y}".`, ja: (x, y, J) => `${x}（${J[x]}）の反対は ${y}（${J[y]}）。`,
      pairs: ['hot:熱い>cold:冷たい', 'fast:速い>slow:遅い', 'happy:うれしい>sad:悲しい', 'full:いっぱいの>empty:からの', 'wet:ぬれた>dry:かわいた',
        'early:早い>late:遅れた', 'rich:お金持ちの>poor:貧しい', 'strong:強い>weak:弱い', 'clean:きれいな>dirty:汚い', 'loud:うるさい>quiet:静かな',
        'thick:厚い>thin:薄い', 'push:押す>pull:引く', 'buy:買う>sell:売る', 'win:勝つ>lose:負ける', 'day:昼>night:夜',
        'question:質問>answer:答え', 'first:最初の>last:最後の', 'inside:内側>outside:外側', 'before:前に>after:後に', 'remember:覚えている>forget:忘れる',
        'safe:安全な>dangerous:危ない', 'cheap:安い>expensive:高い', 'true:本当の>false:うその', 'arrive:着く>leave:出発する', 'friend:友だち>enemy:敵',
        'top:いちばん上>bottom:いちばん下', 'borrow:借りる>lend:貸す', 'awake:起きている>asleep:眠っている'] },
    young: { lv: 1, en: (x, y) => `A young ${x} is called ${a(y)}.`, ja: (x, y, J) => `${x}（${J[x]}）の子どもは ${y}（${J[y]}）。`,
      pairs: ['dog:犬>puppy:子犬', 'cat:ねこ>kitten:子ねこ', 'cow:牛>calf:子牛', 'sheep:羊>lamb:子羊', 'bear:くま>cub:子ぐま',
        'duck:あひる>duckling:子あひる', 'hen:めんどり>chick:ひよこ', 'frog:かえる>tadpole:おたまじゃくし', 'horse:馬>foal:子馬'] },
    sound: { lv: 1, en: (x, y) => `The sound ${a(x)} makes is "${y}".`, ja: (x, y, J) => `${x}（${J[x]}）の鳴き声は ${y}（${J[y]}）。`,
      pairs: ['dog:犬>bark:ワンとほえる', 'cat:ねこ>meow:ニャーと鳴く', 'cow:牛>moo:モーと鳴く', 'lion:ライオン>roar:ほえる', 'duck:あひる>quack:ガーガー鳴く',
        'snake:へび>hiss:シューという', 'bee:はち>buzz:ブーンという', 'owl:ふくろう>hoot:ホーと鳴く', 'pig:ぶた>oink:ブーブー鳴く', 'horse:馬>neigh:ヒヒーンと鳴く'] },
    category: { lv: 1, en: (x, y) => `${A(x)} is a kind of ${y}.`, ja: (x, y, J) => `${x}（${J[x]}）は ${y}（${J[y]}）の仲間。`,
      pairs: ['apple:りんご>fruit:果物', 'carrot:にんじん>vegetable:野菜', 'rose:ばら>flower:花', 'eagle:わし>bird:鳥', 'shark:さめ>fish:魚',
        'oak:かしの木>tree:木', 'piano:ピアノ>instrument:楽器', 'soccer:サッカー>sport:スポーツ', 'red:赤>color:色', 'January:1月>month:月',
        'hammer:かなづち>tool:道具', 'chair:いす>furniture:家具', 'bus:バス>vehicle:乗り物'] },
    part: { lv: 2, en: (x, y) => `${A(x)} is part of ${a(y)}.`, ja: (x, y, J) => `${x}（${J[x]}）は ${y}（${J[y]}）の一部。`,
      pairs: ['finger:指>hand:手', 'toe:足の指>foot:足', 'page:ページ>book:本', 'petal:花びら>flower:花', 'wing:つばさ>bird:鳥',
        'fin:ひれ>fish:魚', 'branch:枝>tree:木', 'string:弦>guitar:ギター', 'lens:レンズ>camera:カメラ', 'blade:刃>knife:ナイフ',
        'pedal:ペダル>bicycle:自転車', 'room:部屋>house:家', 'key:キー>keyboard:キーボード'] },
    place: { lv: 2, en: (x, y) => `${A(x)} works in ${a(y)}.`, ja: (x, y, J) => `${x}（${J[x]}）が働く場所は ${y}（${J[y]}）。`,
      pairs: ['doctor:医者>hospital:病院', 'teacher:先生>school:学校', 'farmer:農家の人>farm:農場', 'librarian:図書館員>library:図書館', 'judge:裁判官>court:裁判所',
        'actor:俳優>theater:劇場', 'pilot:パイロット>cockpit:操縦席', 'scientist:科学者>laboratory:研究室', 'chef:料理人>kitchen:台所', 'mechanic:整備士>garage:修理工場',
        'firefighter:消防士>fire station:消防署', 'banker:銀行員>bank:銀行'] },
    user: { lv: 2, en: (x, y) => `${A(y)} uses ${a(x)}.`, ja: (x, y, J) => `${x}（${J[x]}）を使うのは ${y}（${J[y]}）。`,
      pairs: ['hammer:かなづち>carpenter:大工', 'camera:カメラ>photographer:写真家', 'needle:針>tailor:仕立て屋', 'microscope:けんび鏡>scientist:科学者',
        'whistle:笛>referee:審判', 'pen:ペン>writer:作家', 'wand:魔法のつえ>magician:手品師', 'net:あみ>fisherman:漁師', 'brush:筆>painter:画家'] },
    home: { lv: 2, en: (x, y) => `${A(x)} lives in ${a(y)}.`, ja: (x, y, J) => `${x}（${J[x]}）のすみかは ${y}（${J[y]}）。`,
      pairs: ['bird:鳥>nest:巣', 'bee:はち>hive:はちの巣', 'spider:くも>web:くもの巣', 'horse:馬>stable:馬小屋', 'dog:犬>kennel:犬小屋', 'lion:ライオン>den:ほら穴', 'fish:魚>pond:池'] },
    degree: { lv: 2, en: (x, y) => `"${y}" is a stronger way to say "${x}".`, ja: (x, y, J) => `${y}（${J[y]}）は ${x}（${J[x]}）を強めた言い方。`,
      pairs: ['warm:暖かい>hot:暑い', 'cool:涼しい>cold:寒い', 'small:小さい>tiny:ごく小さい', 'big:大きい>huge:巨大な', 'good:よい>excellent:すばらしい',
        'bad:悪い>terrible:ひどい', 'tired:疲れた>exhausted:へとへとの', 'hungry:おなかがすいた>starving:おなかがぺこぺこの', 'angry:怒った>furious:激怒した',
        'scared:こわい>terrified:おびえきった', 'like:好き>love:大好き', 'talk:話す>shout:さけぶ'] },
    action: { lv: 2, en: (x, y) => `You use ${a(x)} to ${y}.`, ja: (x, y, J) => `${x}（${J[x]}）は ${y}（${J[y]}）ために使う。`,
      pairs: ['knife:ナイフ>cut:切る', 'pen:ペン>write:書く', 'broom:ほうき>sweep:はく', 'needle:針>sew:ぬう', 'shovel:シャベル>dig:ほる',
        'ruler:定規>measure:測る', 'oven:オーブン>bake:焼く', 'soap:石けん>wash:洗う', 'glue:のり>stick:くっつける', 'ladder:はしご>climb:のぼる', 'bell:ベル>ring:鳴らす'] },
    opposite2: { lv: 3, en: (x, y) => `"${x}" is the opposite of "${y}".`, ja: (x, y, J) => `${x}（${J[x]}）の反対は ${y}（${J[y]}）。`,
      pairs: ['ancient:古代の>modern:現代の', 'generous:気前のよい>selfish:自分勝手な', 'permanent:永久の>temporary:一時的な', 'guilty:有罪の>innocent:無罪の', 'victory:勝利>defeat:敗北',
        'increase:増える>decrease:減る', 'maximum:最大>minimum:最小', 'import:輸入する>export:輸出する', 'ancestor:先祖>descendant:子孫', 'include:ふくむ>exclude:のぞく',
        'rough:ざらざらの>smooth:なめらかな', 'shallow:浅い>deep:深い', 'vertical:垂直の>horizontal:水平の', 'attack:攻める>defend:守る', 'majority:多数>minority:少数'] },
    synonym: { lv: 3, en: (x, y) => `"${x}" and "${y}" mean almost the same.`, ja: (x, y, J) => `${x}（${J[x]}）と ${y}（${J[y]}）はほぼ同じ意味。`,
      pairs: ['begin:始める>start:始める', 'finish:終える>end:終わる', 'shut:閉める>close:閉じる', 'purchase:購入する>buy:買う', 'gift:おくり物>present:プレゼント',
        'error:誤り>mistake:まちがい', 'brave:勇かんな>courageous:勇気のある', 'silent:無言の>quiet:静かな', 'center:中心>middle:まん中', 'sick:病気の>ill:病気の',
        'reply:返事をする>respond:応答する', 'rapid:急速な>quick:すばやい', 'enormous:ものすごく大きい>gigantic:巨大な'] },
    material: { lv: 3, en: (x, y) => `${A(x)} is made from ${y}.`, ja: (x, y, J) => `${x}（${J[x]}）は ${y}（${J[y]}）からできている。`,
      pairs: ['sweater:セーター>wool:羊毛', 'window:窓>glass:ガラス', 'tire:タイヤ>rubber:ゴム', 'candle:ろうそく>wax:ろう', 'bread:パン>flour:小麦粉',
        'cheese:チーズ>milk:牛乳', 'paper:紙>wood:木材', 'coin:硬貨>metal:金属'] },
  };
})(globalThis.RG);
