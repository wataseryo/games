/*
 * towns.js — 花火めぐりの8町。名前・せりふ・打ち方の癖（style）・色。強さの調整はここだけで行う。
 * style の意味は cpu.js の createStyle を参照。roof/wall/land/sky は彩度を抑えた町の色（scenery.js が使う）。
 */
(function (root) {
  'use strict';
  const TH = root.TH = root.TH || {};

  TH.TOWNS = [
    {
      id: 'market', name: '朝市の町', master: 'おハナ', habit: 'せっかちに、小玉をどんどん',
      before: '早いのが いちばん！', after: 'あれ、もう終わり？', rumor: '大玉を送ると あわてるらしい',
      pattern: 'さかな', color: '#d9906a', roof: '#8a5f52', wall: '#4a3a44', land: '#33303f', shape: 'stall',
      style: { interval: 95, noise: 25, depth: 1, w: { TUBE: [0, 0.2, 0.5, 0.8, 1], SEND: 0, SEND_HP: 0 } }
    },
    {
      id: 'slope', name: '坂の町', master: 'ゴロウ', habit: '1番・2番の筒ばかり',
      before: '玉が こっちに転がるんだ', after: '右が がら空きだった…', rumor: '3番・4番が お留守らしい',
      pattern: 'ころころ玉', color: '#b7a06a', roof: '#7a6a50', wall: '#453f3c', land: '#37342f', shape: 'slope',
      style: { interval: 107, noise: 20, depth: 1, laneTube: [1.8, 1.4, 0.5, 0.3], laneThreat: [1.3, 1.2, 0.7, 0.6] }
    },
    {
      id: 'temple', name: '山寺の町', master: 'ドウカン和尚', habit: '静かに待って、特大玉をドカン',
      before: '待てば、でかくなる', after: '待ちすぎたわい', rumor: '黙っている間に 攻めるといい',
      pattern: '鐘', color: '#8fb08a', roof: '#4f6656', wall: '#343f3c', land: '#28332f', shape: 'temple',
      style: { interval: 90, noise: 8, depth: 3, w: { TUBE: [0, 0.2, 1, 5, 20], SEND: 4 } }
    },
    {
      id: 'mirror', name: '水鏡の町', master: 'ミナとモナ', habit: 'まねっこ。同じ筒に入れてくる',
      before: 'まね、しちゃうね', after: 'まねできなかった…', rumor: 'よく見て。同じ筒に入れてくる',
      pattern: '二重の輪', color: '#86b6c4', roof: '#4b6a7c', wall: '#34465a', land: '#233a4e', shape: 'mirror',
      style: { interval: 76, noise: 10, depth: 3, copy: { delay: 36, noise: 0, pinchY: 700, self: 60 } }
    },
    {
      id: 'drum', name: '太鼓の町', master: 'ドンゾウ', habit: 'ためて、太鼓の合図で一気に',
      before: 'ドン！で いくぞ', after: 'ばちが折れた！', rumor: '太鼓が鳴る前に 空を片づけて',
      pattern: 'うずまき', color: '#c98a78', roof: '#7d4b48', wall: '#443238', land: '#382b33', shape: 'drum',
      style: {
        noise: 6, depth: 2,
        phases: { cycle: 720, list: [
          { from: 0, mood: 'calm', interval: 90, holdBig: 16 },
          { from: 480, mood: 'soon', interval: 90, holdBig: 16 },
          { from: 540, mood: 'rush', interval: 44, w: { SEND: 6 } }
        ] }
      }
    },
    {
      id: 'light', name: '灯台の町', master: 'ヨイチ', habit: 'はじめは寝ぼけ、夜ふけに猛烈',
      before: 'ふぁ…始まってた？', after: 'もう寝る…', rumor: '目がさめる前に 決めよう',
      pattern: '星', color: '#a8a0cc', roof: '#56567c', wall: '#363a58', land: '#262c48', shape: 'lighthouse',
      style: {
        phases: { list: [
          { from: 0, mood: 'sleep', interval: 100, noise: 30, depth: 1 },
          { from: 2100, mood: 'drowsy', interval: 72, noise: 8, depth: 2 },
          { from: 3900, mood: 'awake', interval: 48, noise: 0, depth: 3 }
        ] }
      }
    },
    {
      id: 'wind', name: '風見の町', master: 'ナギ', habit: '送られた雲を、ねらって打ち返す',
      before: '来た雲は ぜんぶ返すね', after: 'いい風だった', rumor: '相手に大玉がない時に 送ろう',
      pattern: '風車', color: '#8fc0a8', roof: '#4c7268', wall: '#34484c', land: '#27403f', shape: 'windmill',
      style: { interval: 76, noise: 0, depth: 3, hopBoost: 1.8 }
    },
    {
      id: 'capital', name: '千輪の都', master: 'おセン', habit: '正確。こちらの速さに ついてくる',
      before: 'あなたの花火、見せて', after: '見事だったよ', rumor: '打つ前に 次の玉も見て',
      pattern: '千輪', color: '#d8b878', roof: '#7a5a6c', wall: '#463850', land: '#382f48', shape: 'capital',
      style: { interval: 64, noise: 0, depth: 3, w: { SEND: 3.4 }, pace: { mul: 1.2, add: -12, min: 46, max: 72 } }
    }
  ];
  // 勝ち抜き以外で使う町（自分の町・ふたりで対戦の右の町）
  TH.HOME_TOWN = { id: 'river', name: '川辺の町', master: 'あなた', color: '#ff8a5c', roof: '#8c5448', wall: '#4a3040', land: '#33243c', shape: 'river', pattern: 'まる' };
  TH.HILL_TOWN = { id: 'hill', name: '丘の町', master: 'あいて', color: '#7aa2ff', roof: '#4c5f94', wall: '#2c3660', land: '#1f2850', shape: 'hill', pattern: 'まる' };
  TH.TOUR_LOSE_LINE = 'また おいで';
})(typeof window !== 'undefined' ? window : globalThis);
