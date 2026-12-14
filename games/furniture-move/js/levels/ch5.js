/*
 * 第5章 まつ子さんの引越し（依頼人：まつ子さん。家からトラックへの搬出）
 * 経路（solution）と時間は js/levels/solutions.js（自動生成）。間取りを変えたら tests/tools/gen-solutions.js を実行する
 */
(function () {
  'use strict';
  var K = FM.LevelKit, PI = K.PI, walls = K.walls;

  FM.LEVELS.push(
    {
      id: '5-1', chapter: 5, name: '思い出のソファ', item: 'sofa', basePay: 50000, lift: true,
      hint: 'こんどは家から運び出す。階段は下りも持ち上げて',
      start: { x: 150, y: 110, a: 0 }, goal: { x: 830, y: 295, a: 0 },
      zones: [{ kind: 'tatami', x: 16, y: 16, w: 284, h: 204 }, { kind: 'outside', x: 656, y: 16, w: 288, h: 508 }, { kind: 'truck', x: 740, y: 190, w: 200, h: 210 }],
      doors: [{ x: 640, y: 255, w: 16, h: 80, hinge: 'top' }],
      stairs: [{ x: 300, y: 65, w: 130, h: 90, down: { x: 1, y: 0 } }],
      cat: { spots: [{ x: 560, y: 190 }, { x: 120, y: 460 }, { x: 350, y: 480 }] },
      walls: walls([
        { x: 300, y: 16, w: 136, h: 49 }, { x: 300, y: 155, w: 136, h: 81 }, { x: 16, y: 220, w: 284, h: 16 },
        { x: 640, y: 16, w: 16, h: 239 }, { x: 640, y: 335, w: 16, h: 189 },
        { x: 440, y: 400, w: 120, h: 60, kind: 'furniture', label: 'ちゃぶ台' }
      ]),
      props: [{ type: 'vase', x: 620, y: 36 }, { type: 'pot', x: 676, y: 240 }]
    },
    // ---------------------------------------------------------------
    {
      id: '5-2', chapter: 5, name: '金魚もいっしょに', item: 'tank', basePay: 55000,
      hint: 'ベランダから下ろす。地面には そーっと！',
      start: { x: 420, y: 150, a: PI / 2 }, goal: { x: 520, y: 450, a: PI / 2 },
      hoist: {
        pulley: { x: 420, y: 24 }, groundY: 500, pullY: 200, pullX: [0, 0], p1: { x: 300, y: 146 }, p2Range: [330, 900], p2Start: 430, ropeMax: 480, down: true,
        guidePath: [[500, 520], [440, 520], [290, 515], [215, 425], [190, 420]]
      },
      walls: walls([
        { x: 16, y: 500, w: 928, h: 24, kind: 'ground' }, { x: 16, y: 16, w: 254, h: 484 },
        { x: 270, y: 168, w: 60, h: 30, kind: 'balcony' }, { x: 270, y: 300, w: 60, h: 30, kind: 'balcony' },
        { x: 330, y: 330, w: 130, h: 14, kind: 'pole' }, { x: 270, y: 220, w: 16, h: 60, kind: 'window' }, { x: 270, y: 370, w: 16, h: 70, kind: 'window' }
      ]),
      props: [{ type: 'pot', x: 312, y: 288 }]
    },
    // ---------------------------------------------------------------
    {
      id: '5-3', chapter: 5, name: '嫁入り道具', item: 'mirror', basePay: 60000, dark: true,
      hint: '納戸は停電中。障子と花瓶に気をつけて',
      start: { x: 105, y: 440, a: PI / 2 }, goal: { x: 830, y: 290, a: PI / 2 },
      zones: [{ kind: 'tatami', x: 16, y: 16, w: 544, h: 198 }, { kind: 'outside', x: 576, y: 16, w: 368, h: 508 }, { kind: 'truck', x: 740, y: 190, w: 200, h: 210 }],
      walls: walls([
        { x: 16, y: 340, w: 44, h: 16 }, { x: 150, y: 340, w: 410, h: 184 },
        { x: 16, y: 214, w: 414, h: 16 }, { x: 530, y: 214, w: 30, h: 16 },
        { x: 560, y: 16, w: 16, h: 44 }, { x: 560, y: 150, w: 16, h: 85 }, { x: 560, y: 235, w: 16, h: 100, kind: 'shoji' }, { x: 560, y: 335, w: 16, h: 189 }
      ]),
      props: [{ type: 'vase', x: 415, y: 200 }, { type: 'vase', x: 590, y: 170 }, { type: 'vase', x: 34, y: 246 }, { type: 'vase', x: 540, y: 320 }, { type: 'pot', x: 720, y: 60 }]
    },
    // ---------------------------------------------------------------
    {
      id: '5-4', chapter: 5, name: 'ピアノは最後に', item: 'piano', basePay: 62000,
      hint: '坂道では手を止めると すべり出すよ',
      start: { x: 125, y: 110, a: PI / 2 }, goal: { x: 850, y: 120, a: PI / 2 },
      zones: [{ kind: 'tatami', x: 16, y: 16, w: 224, h: 508 }, { kind: 'outside', x: 256, y: 16, w: 688, h: 508 }, { kind: 'truck', x: 760, y: 30, w: 180, h: 190 }],
      stairs: [{ x: 280, y: 222, w: 360, h: 98, down: { x: 1, y: 0 }, slope: true }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 206 }, { x: 240, y: 320, w: 16, h: 204 },
        { x: 256, y: 16, w: 404, h: 206 }, { x: 256, y: 320, w: 404, h: 204 },
        { x: 430, y: 222, w: 18, h: 16, kind: 'furniture' }, { x: 550, y: 304, w: 18, h: 16, kind: 'furniture' },
        { x: 720, y: 400, w: 120, h: 60, kind: 'furniture', label: '植えこみ' }
      ]),
      props: [{ type: 'vase', x: 226, y: 200 }, { type: 'pot', x: 676, y: 205 }]
    },
    // ---------------------------------------------------------------
    {
      id: '5-5', chapter: 5, name: '最後の大仕事', items: ['sofa', 'fridge', 'piano'], basePay: 75000, lift: true,
      hint: 'トラックに3つ積みこもう。奥から順番に！',
      starts: [{ x: 130, y: 110, a: 0 }, { x: 250, y: 270, a: 0 }, { x: 140, y: 430, a: 0 }],
      goals: [{ x: 900, y: 275, a: PI / 2 }, { x: 800, y: 200, a: 0 }, { x: 775, y: 345, a: 0 }],
      zones: [{ kind: 'tatami', x: 16, y: 16, w: 384, h: 508 }, { kind: 'outside', x: 416, y: 16, w: 528, h: 508 }, { kind: 'truck', x: 660, y: 150, w: 284, h: 250 }],
      doors: [{ x: 400, y: 220, w: 16, h: 100, hinge: 'top' }],
      walls: walls([
        { x: 400, y: 16, w: 16, h: 204 }, { x: 400, y: 320, w: 16, h: 204 },
        { x: 660, y: 134, w: 284, h: 16 }, { x: 660, y: 400, w: 284, h: 16 },
        { x: 280, y: 400, w: 70, h: 60, kind: 'furniture', label: '段ボール' }
      ]),
      props: [{ type: 'vase', x: 384, y: 190 }, { type: 'pot', x: 440, y: 350 }]
    },
    // ---------------------------------------------------------------
    {
      id: '5-EX', chapter: 5, name: '上級：千秋楽', items: ['lsofa', 'safe', 'tank'], basePay: 80000, lift: true, dark: true, advanced: true, autoSpeed: 0.9,
      hint: '停電・ドア・段差・住人・猫。これで最後だ！',
      starts: [{ x: 150, y: 130, a: 0 }, { x: 320, y: 270, a: 0 }, { x: 150, y: 420, a: 0 }],
      goals: [{ x: 860, y: 110, a: 0 }, { x: 720, y: 270, a: 0 }, { x: 880, y: 430, a: 0 }],
      zones: [{ kind: 'tatami', x: 16, y: 16, w: 384, h: 508 }, { kind: 'outside', x: 416, y: 16, w: 528, h: 508 }, { kind: 'truck', x: 660, y: 24, w: 280, h: 496 }],
      doors: [{ x: 400, y: 205, w: 16, h: 130, hinge: 'bottom' }],
      lows: [{ x: 470, y: 16, w: 10, h: 508, kind: 'step' }],
      walkers: [{ path: [[640, 40], [640, 490]], speed: 70, pause: 1.0 }],
      cats: [{ spots: [{ x: 740, y: 490 }, { x: 60, y: 60 }, { x: 340, y: 480 }] }],
      walls: walls([
        { x: 400, y: 16, w: 16, h: 189 }, { x: 400, y: 335, w: 16, h: 189 }, { x: 660, y: 334, w: 60, h: 16, kind: 'furniture' }
      ]),
      props: [{ type: 'vase', x: 380, y: 180 }, { type: 'vase', x: 930, y: 250 }]
    }
  );
})();
