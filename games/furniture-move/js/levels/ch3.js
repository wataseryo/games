/*
 * 第3章 ひばりが丘団地（依頼人：ゲンさんとトミさん）
 * 経路（solution）と時間は js/levels/solutions.js（自動生成）。間取りを変えたら tests/tools/gen-solutions.js を実行する
 */
(function () {
  'use strict';
  var K = FM.LevelKit, PI = K.PI, walls = K.walls;

  FM.LEVELS.push(
    {
      id: '3-1', chapter: 3, name: '団地のエレベーター', item: 'lsofa', basePay: 40000,
      hint: '全員がエレベーターに入ると ドアが閉まるよ',
      start: { x: 96, y: 190, a: 0 },
      goal: { x: 850, y: 420, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 164, h: 508 }, { kind: 'truck', x: 20, y: 110, w: 158, h: 170 },
        { kind: 'tile', x: 316, y: 368, w: 140, h: 140 }, { kind: 'tile', x: 516, y: 368, w: 140, h: 140 },
        { kind: 'genkan', x: 492, y: 16, w: 208, h: 336 }],
      labels: [{ text: '1階', x: 330, y: 200 }, { text: '5階', x: 600, y: 200 }],
      elevator: { a: { x: 316, y: 368, w: 140, h: 140 }, b: { x: 516, y: 368, w: 140, h: 140 }, door: 'top' },
      walls: walls([
        { x: 180, y: 16, w: 16, h: 134 },
        { x: 180, y: 290, w: 16, h: 234 },
        { x: 196, y: 352, w: 104, h: 172 },
        // 1階のエレベーター（ドアは上、幅110）
        { x: 300, y: 352, w: 24, h: 16 }, { x: 448, y: 352, w: 28, h: 16 },
        { x: 300, y: 368, w: 16, h: 156 }, { x: 456, y: 368, w: 20, h: 156 }, { x: 316, y: 508, w: 140, h: 16 },
        // 1階と5階の仕切り
        { x: 476, y: 16, w: 16, h: 508 },
        // 5階のエレベーター
        { x: 492, y: 352, w: 32, h: 16 }, { x: 648, y: 352, w: 28, h: 16 },
        { x: 492, y: 368, w: 24, h: 156 }, { x: 656, y: 368, w: 20, h: 156 }, { x: 516, y: 508, w: 140, h: 16 },
        { x: 676, y: 352, w: 24, h: 172 },
        // 部屋の玄関（幅124）
        { x: 700, y: 16, w: 16, h: 76 }, { x: 700, y: 216, w: 16, h: 308 },
        { x: 380, y: 16, w: 96, h: 40, kind: 'furniture', label: 'ポスト' },
        { x: 900, y: 16, w: 44, h: 90, kind: 'furniture', label: 'TV' }
      ]),
      props: [{ type: 'pot', x: 212, y: 330 }, { type: 'vase', x: 600, y: 28 }, { type: 'pot', x: 930, y: 220 }]
    },
    // ---------------------------------------------------------------
    {
      id: '3-2', chapter: 3, name: '廊下のご近所さん', item: 'fridge', basePay: 36000, lift: true,
      hint: '通る人にぶつけないように。すれちがえる所で待とう',
      start: { x: 170, y: 270, a: 0 }, goal: { x: 850, y: 90, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 50, y: 180, w: 184, h: 180 }, { kind: 'tile', x: 240, y: 200, w: 704, h: 140 }],
      walkers: [{ path: [[320, 318], [660, 318]], speed: 60, pause: 1.0, look: 0 }],
      walls: walls([
        { x: 240, y: 16, w: 400, h: 184 }, { x: 640, y: 184, w: 80, h: 16 }, { x: 830, y: 184, w: 114, h: 16 },
        { x: 240, y: 340, w: 704, h: 184 }, { x: 480, y: 200, w: 50, h: 42, kind: 'furniture', label: '室外機' }
      ]),
      props: [{ type: 'pot', x: 920, y: 325 }]
    },
    // ---------------------------------------------------------------
    {
      id: '3-3', chapter: 3, name: 'ベランダから吊り上げ', item: 'sofa', basePay: 38000,
      hint: '前田は W/S（上下）で巻く・持ち上げで引き込む。後藤は ←→ でロープを引く',
      start: { x: 520, y: 440, a: PI / 2 }, goal: { x: 520, y: 60, a: PI / 2 },
      hoist: {
        pulley: { x: 520, y: 24 }, groundY: 500, pullY: 168, pullX: [470, 560], p1: { x: 592, y: 146 }, p2Range: [40, 600], p2Start: 500, ropeMax: 460,
        guidePath: [[500, 440], [460, 415], [290, 415], [230, 515]]
      },
      walls: walls([
        { x: 16, y: 500, w: 928, h: 24, kind: 'ground' }, { x: 620, y: 16, w: 324, h: 484 },
        { x: 566, y: 168, w: 54, h: 30, kind: 'balcony' }, { x: 566, y: 268, w: 54, h: 30, kind: 'balcony' }, { x: 566, y: 378, w: 54, h: 30, kind: 'balcony' },
        { x: 496, y: 296, w: 70, h: 14, kind: 'pole' },
        { x: 604, y: 214, w: 16, h: 40, kind: 'window' }, { x: 604, y: 320, w: 16, h: 40, kind: 'window' }, { x: 604, y: 428, w: 16, h: 48, kind: 'window' }
      ]),
      props: [{ type: 'pot', x: 580, y: 366 }]
    },
    // ---------------------------------------------------------------
    {
      id: '3-4', chapter: 3, name: 'ぶるぶるチェア', item: 'chair', basePay: 42000,
      hint: 'チェアが赤く光ったら 大暴れの合図。ふんばって！',
      start: { x: 96, y: 420, a: PI / 2 }, goal: { x: 850, y: 110, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 164, h: 508 }, { kind: 'truck', x: 20, y: 330, w: 158, h: 180 },
        { kind: 'tile', x: 316, y: 368, w: 140, h: 140 }, { kind: 'tile', x: 516, y: 368, w: 140, h: 140 }, { kind: 'genkan', x: 492, y: 16, w: 208, h: 336 }],
      labels: [{ text: '1階', x: 330, y: 250 }, { text: '5階', x: 600, y: 200 }],
      elevator: { a: { x: 316, y: 368, w: 140, h: 140 }, b: { x: 516, y: 368, w: 140, h: 140 }, door: 'top' },
      walls: walls([
        { x: 180, y: 16, w: 16, h: 54 }, { x: 180, y: 180, w: 16, h: 344 },
        // 1階のエレベーター
        { x: 196, y: 352, w: 104, h: 172 }, { x: 300, y: 352, w: 24, h: 16 }, { x: 448, y: 352, w: 28, h: 16 },
        { x: 300, y: 368, w: 16, h: 156 }, { x: 456, y: 368, w: 20, h: 156 }, { x: 316, y: 508, w: 140, h: 16 },
        { x: 476, y: 16, w: 16, h: 508 },
        // 5階のエレベーター
        { x: 492, y: 352, w: 32, h: 16 }, { x: 648, y: 352, w: 28, h: 16 }, { x: 492, y: 368, w: 24, h: 156 },
        { x: 656, y: 368, w: 20, h: 156 }, { x: 516, y: 508, w: 140, h: 16 }, { x: 676, y: 352, w: 24, h: 172 },
        { x: 700, y: 16, w: 16, h: 204 }, { x: 700, y: 320, w: 16, h: 204 },
        { x: 780, y: 400, w: 110, h: 70, kind: 'furniture', label: 'テーブル' }
      ]),
      props: [{ type: 'pot', x: 212, y: 330 }, { type: 'vase', x: 512, y: 40 }, { type: 'pot', x: 735, y: 190 }]
    },
    // ---------------------------------------------------------------
    {
      id: '3-5', chapter: 3, name: '大仕事：五階のお宅', items: ['fridge', 'lsofa'], basePay: 48000, lift: true,
      hint: '冷蔵庫は1階の管理人室、L字ソファは5階へ',
      starts: [{ x: 110, y: 190, a: 0 }, { x: 96, y: 190, a: 0 }],
      goals: [{ x: 420, y: 70, a: 0 }, { x: 850, y: 420, a: 0 }],
      zones: [{ kind: 'outside', x: 16, y: 16, w: 164, h: 508 }, { kind: 'truck', x: 20, y: 100, w: 158, h: 180 },
        { kind: 'tile', x: 316, y: 368, w: 140, h: 140 }, { kind: 'tile', x: 516, y: 368, w: 140, h: 140 }, { kind: 'genkan', x: 492, y: 16, w: 208, h: 336 }],
      labels: [{ text: '1階', x: 330, y: 250 }, { text: '5階', x: 600, y: 200 }],
      elevator: { a: { x: 316, y: 368, w: 140, h: 140 }, b: { x: 516, y: 368, w: 140, h: 140 }, door: 'top', forItem: 1, wrongText: '冷蔵庫は1階だよ' },
      walkers: [{ path: [[250, 320], [250, 50]], speed: 60, pause: 1.5 }],
      walls: walls([
        { x: 180, y: 16, w: 16, h: 124 }, { x: 180, y: 280, w: 16, h: 244 },
        // 1階のエレベーター
        { x: 196, y: 352, w: 104, h: 172 }, { x: 300, y: 352, w: 24, h: 16 }, { x: 448, y: 352, w: 28, h: 16 },
        { x: 300, y: 368, w: 16, h: 156 }, { x: 456, y: 368, w: 20, h: 156 }, { x: 316, y: 508, w: 140, h: 16 },
        { x: 476, y: 16, w: 16, h: 508 },
        // 5階のエレベーター
        { x: 492, y: 352, w: 32, h: 16 }, { x: 648, y: 352, w: 28, h: 16 }, { x: 492, y: 368, w: 24, h: 156 },
        { x: 656, y: 368, w: 20, h: 156 }, { x: 516, y: 508, w: 140, h: 16 }, { x: 676, y: 352, w: 24, h: 172 },
        { x: 700, y: 16, w: 16, h: 76 }, { x: 700, y: 216, w: 16, h: 308 },
        { x: 900, y: 16, w: 44, h: 90, kind: 'furniture', label: 'TV' }
      ]),
      props: [{ type: 'pot', x: 930, y: 220 }]
    },
    // ---------------------------------------------------------------
    {
      id: '3-EX', chapter: 3, name: '上級：風の日の吊り上げ', item: 'tank', basePay: 50000, advanced: true,
      hint: '風が吹く！ 巻くのは風が弱まってから',
      start: { x: 500, y: 450, a: PI / 2 }, goal: { x: 500, y: 60, a: PI / 2 },
      hoist: {
        pulley: { x: 500, y: 24 }, groundY: 500, pullY: 158, pullX: [440, 550], p1: { x: 592, y: 136 }, p2Range: [40, 600], p2Start: 480, ropeMax: 480, wind: true,
        guidePath: [[500, 430], [460, 400], [225, 400], [185, 490]]
      },
      walls: walls([
        { x: 16, y: 500, w: 928, h: 24, kind: 'ground' }, { x: 620, y: 16, w: 324, h: 484 },
        { x: 560, y: 158, w: 60, h: 30, kind: 'balcony' }, { x: 560, y: 258, w: 60, h: 30, kind: 'balcony' }, { x: 560, y: 368, w: 60, h: 30, kind: 'balcony' },
        { x: 490, y: 340, w: 70, h: 14, kind: 'pole' }, { x: 490, y: 236, w: 70, h: 14, kind: 'pole' },
        { x: 604, y: 204, w: 16, h: 40, kind: 'window' }, { x: 604, y: 310, w: 16, h: 40, kind: 'window' }, { x: 604, y: 420, w: 16, h: 50, kind: 'window' }
      ]),
      props: [{ type: 'pot', x: 576, y: 246 }, { type: 'pot', x: 576, y: 356 }]
    }
  );
})();
