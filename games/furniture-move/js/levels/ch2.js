/*
 * 第2章 坂の下のアパート（依頼人：大家のヨネダさん）
 * 経路（solution）と時間は js/levels/solutions.js（自動生成）。間取りを変えたら tests/tools/gen-solutions.js を実行する
 */
(function () {
  'use strict';
  var K = FM.LevelKit, PI = K.PI, walls = K.walls;

  FM.LEVELS.push(
    {
      id: '2-1', chapter: 2, name: '止まらないピアノ', item: 'piano', basePay: 30000,
      hint: 'ピアノは止まらない。反対側から引いて止めよう',
      start: { x: 130, y: 385, a: PI },
      goal: { x: 859, y: 120, a: PI / 2 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 24, y: 240, w: 210, h: 210 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 329 },
        { x: 240, y: 425, w: 16, h: 99 },
        { x: 256, y: 16, w: 510, h: 314 },
        { x: 520, y: 330, w: 70, h: 104, kind: 'furniture', label: 'テーブル' }
      ]),
      props: [
        { type: 'vase', x: 582, y: 425 }, { type: 'vase', x: 779, y: 200 }, { type: 'vase', x: 932, y: 300 },
        { type: 'frame', x: 400, y: 330, face: 'down' }, { type: 'frame', x: 766, y: 250, face: 'right' }
      ]
    },
    // ---------------------------------------------------------------
    {
      id: '2-2', chapter: 2, name: 'バタンとドア', item: 'sofa', basePay: 26000,
      hint: '作業員がさわるとドアが開く。離れるとすぐ閉まるよ',
      start: { x: 130, y: 270, a: PI }, goal: { x: 840, y: 100, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 170, w: 200, h: 200 }, { kind: 'tatami', x: 496, y: 16, w: 448, h: 508 }],
      doors: [{ x: 240, y: 232, w: 16, h: 76, hinge: 'top' }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 216 }, { x: 240, y: 308, w: 16, h: 216 },
        { x: 480, y: 16, w: 16, h: 374 }, { x: 480, y: 470, w: 16, h: 54 },
        { x: 620, y: 200, w: 110, h: 120, kind: 'furniture', label: 'テーブル' }
      ]),
      props: [{ type: 'vase', x: 508, y: 380 }, { type: 'pot', x: 900, y: 200 }]
    },
    // ---------------------------------------------------------------
    {
      id: '2-3', chapter: 2, name: 'すべるこたつ', item: 'kotatsu', basePay: 28000,
      hint: '急に止まると 天板がすべって落ちるよ',
      start: { x: 130, y: 148, a: 0 }, goal: { x: 830, y: 120, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 60, w: 200, h: 180 }, { kind: 'tatami', x: 616, y: 16, w: 328, h: 508 }],
      doors: [{ x: 240, y: 98, w: 16, h: 100, hinge: 'top' }, { x: 600, y: 340, w: 16, h: 100, hinge: 'bottom' }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 82 }, { x: 240, y: 198, w: 16, h: 326 },
        { x: 600, y: 16, w: 16, h: 324 }, { x: 600, y: 440, w: 16, h: 84 },
        { x: 400, y: 190, w: 80, h: 90, kind: 'furniture', label: 'たんす' }
      ]),
      props: [{ type: 'pot', x: 640, y: 480 }, { type: 'frame', x: 600, y: 280, face: 'left' }]
    },
    // ---------------------------------------------------------------
    {
      id: '2-4', chapter: 2, name: '重たい金庫', item: 'safe', basePay: 32000, lift: true, autoSpeed: 0.95,
      hint: '「せーの・よいしょ・下ろす」を小刻みに。段差は3つ！',
      start: { x: 140, y: 270, a: 0 }, goal: { x: 690, y: 190, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 180, w: 200, h: 180 }, { kind: 'tile', x: 616, y: 16, w: 328, h: 508 }],
      walls: walls([{ x: 240, y: 16, w: 376, h: 194 }, { x: 240, y: 330, w: 376, h: 194 }, { x: 800, y: 330, w: 100, h: 70, kind: 'furniture', label: '机' }]),
      lows: [{ x: 280, y: 210, w: 16, h: 120, kind: 'step' }, { x: 420, y: 210, w: 16, h: 120, kind: 'step' }, { x: 560, y: 210, w: 16, h: 120, kind: 'step' }]
    },
    // ---------------------------------------------------------------
    {
      id: '2-5', chapter: 2, name: '大仕事：ふた部屋ぶん', items: ['shelf', 'kotatsu'], basePay: 38000,
      hint: '荷物は2つ。せまい勝手口は ななめに入れよう',
      starts: [{ x: 134, y: 430, a: 0 }, { x: 150, y: 430, a: 0 }],
      goals: [{ x: 570, y: 190, a: PI / 2 }, { x: 800, y: 130, a: 0 }],
      zones: [{ kind: 'outside', x: 16, y: 16, w: 244, h: 508 }, { kind: 'truck', x: 22, y: 340, w: 234, h: 180 }, { kind: 'genkan', x: 276, y: 190, w: 124, h: 334 }],
      walls: walls([
        { x: 260, y: 16, w: 16, h: 364 }, { x: 260, y: 480, w: 16, h: 44 }, { x: 400, y: 190, w: 16, h: 334 },
        { x: 700, y: 400, w: 140, h: 70, kind: 'furniture', label: 'ソファ' }
      ]),
      props: [{ type: 'pot', x: 296, y: 506 }, { type: 'vase', x: 930, y: 40 }]
    },
    // ---------------------------------------------------------------
    {
      id: '2-EX', chapter: 2, name: '上級：夜の金庫番', items: ['piano', 'safe'], basePay: 48000, lift: true, advanced: true, autoSpeed: 0.9,
      hint: 'ピアノのあとに金庫。どちらも階段あり！',
      starts: [{ x: 130, y: 390, a: PI }, { x: 190, y: 390, a: 0 }],
      goals: [{ x: 860, y: 130, a: PI / 2 }, { x: 680, y: 430, a: 0 }],
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 24, y: 310, w: 206, h: 160 }, { kind: 'tatami', x: 560, y: 16, w: 384, h: 508 }],
      doors: [{ x: 240, y: 340, w: 16, h: 100, hinge: 'top' }],
      stairs: [{ x: 440, y: 320, w: 56, h: 140, down: { x: -1, y: 0 } }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 324 }, { x: 240, y: 440, w: 16, h: 84 },
        { x: 256, y: 16, w: 304, h: 304 }, { x: 256, y: 460, w: 304, h: 64 }
      ]),
      props: [{ type: 'vase', x: 590, y: 36 }, { type: 'vase', x: 930, y: 260 }]
    }
  );
})();
