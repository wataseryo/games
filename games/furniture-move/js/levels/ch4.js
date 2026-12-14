/*
 * 第4章 丘の上のお屋敷（依頼人：鶴子さま）
 * 経路（solution）と時間は js/levels/solutions.js（自動生成）。間取りを変えたら tests/tools/gen-solutions.js を実行する
 */
(function () {
  'use strict';
  var K = FM.LevelKit, PI = K.PI, walls = K.walls;

  FM.LEVELS.push(
    {
      id: '4-1', chapter: 4, name: '停電の家', item: 'sofa', basePay: 45000, dark: true,
      hint: '停電だ！ 向いた方を照らそう。前と後ろで手分けして',
      start: { x: 130, y: 440, a: PI }, goal: { x: 820, y: 110, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 350, w: 200, h: 170 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 386 }, { x: 240, y: 478, w: 16, h: 46 },
        { x: 430, y: 16, w: 16, h: 44 }, { x: 430, y: 150, w: 16, h: 374 },
        { x: 640, y: 16, w: 16, h: 314 }, { x: 640, y: 420, w: 16, h: 104 },
        { x: 500, y: 190, w: 70, h: 60, kind: 'furniture', label: '火鉢' }
      ]),
      props: [{ type: 'vase', x: 620, y: 40 }, { type: 'pot', x: 670, y: 500 }, { type: 'vase', x: 930, y: 190 }]
    },
    // ---------------------------------------------------------------
    {
      id: '4-2', chapter: 4, name: '障子の廊下', item: 'shelf', basePay: 48000,
      hint: '障子は破ると近道。でも1枚 ¥2,000',
      start: { x: 130, y: 275, a: 0 }, goal: { x: 800, y: 275, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 20, y: 190, w: 215, h: 170 }, { kind: 'tatami', x: 440, y: 16, w: 504, h: 508 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 204 }, { x: 240, y: 330, w: 16, h: 194 },
        { x: 424, y: 16, w: 16, h: 24 }, { x: 424, y: 160, w: 16, h: 65 }, { x: 424, y: 225, w: 16, h: 100, kind: 'shoji' }, { x: 424, y: 325, w: 16, h: 199 },
        { x: 620, y: 16, w: 16, h: 209 }, { x: 620, y: 225, w: 16, h: 100, kind: 'shoji' }, { x: 620, y: 325, w: 16, h: 65 }, { x: 620, y: 500, w: 16, h: 24 }
      ]),
      props: [{ type: 'frame', x: 620, y: 120, face: 'left' }, { type: 'vase', x: 460, y: 500 }]
    },
    // ---------------------------------------------------------------
    {
      id: '4-3', chapter: 4, name: '姿見はそっと', item: 'mirror', basePay: 50000,
      hint: '姿見はぶつけるたびにヒビ。4回目で割れるよ',
      start: { x: 130, y: 290, a: 0 }, goal: { x: 890, y: 420, a: PI / 2 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 200, w: 200, h: 180 }, { kind: 'tatami', x: 626, y: 16, w: 318, h: 508 }],
      walls: walls([
        { x: 240, y: 16, w: 280, h: 240 }, { x: 240, y: 326, w: 386, h: 198 }, { x: 606, y: 140, w: 20, h: 186 }, { x: 520, y: 16, w: 106, h: 50 },
        { x: 720, y: 190, w: 90, h: 60, kind: 'furniture', label: '文机' }
      ]),
      props: [{ type: 'vase', x: 640, y: 166 }, { type: 'vase', x: 760, y: 265 }, { type: 'vase', x: 930, y: 330 }, { type: 'frame', x: 520, y: 180, face: 'right' }]
    },
    // ---------------------------------------------------------------
    {
      id: '4-4', chapter: 4, name: '猫屋敷', item: 'tank', basePay: 52000, lift: true,
      hint: '猫が3匹お昼寝中。よいしょで そーっと越えよう',
      start: { x: 130, y: 270, a: 0 }, goal: { x: 870, y: 440, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 180, w: 200, h: 180 }, { kind: 'tatami', x: 540, y: 16, w: 404, h: 508 }],
      lows: [{ x: 290, y: 210, w: 16, h: 120, kind: 'step' }],
      cats: [
        { spots: [{ x: 480, y: 310 }, { x: 600, y: 480 }, { x: 900, y: 60 }] },
        { spots: [{ x: 690, y: 190 }, { x: 600, y: 60 }, { x: 920, y: 150 }] },
        { spots: [{ x: 750, y: 480 }, { x: 570, y: 420 }, { x: 920, y: 300 }] }
      ],
      walls: walls([{ x: 240, y: 16, w: 300, h: 194 }, { x: 240, y: 330, w: 300, h: 194 }, { x: 620, y: 320, w: 70, h: 50, kind: 'furniture', label: 'ちゃぶ台' }]),
      props: [{ type: 'vase', x: 560, y: 190 }]
    },
    // ---------------------------------------------------------------
    {
      id: '4-5', chapter: 4, name: '大仕事：停電の大広間', items: ['mirror', 'piano'], basePay: 58000, dark: true,
      hint: '姿見のあとはピアノ。障子の向こうが大広間',
      starts: [{ x: 130, y: 380, a: 0 }, { x: 130, y: 380, a: PI }],
      goals: [{ x: 900, y: 200, a: PI / 2 }, { x: 800, y: 460, a: 0 }],
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 30, y: 290, w: 200, h: 180 }, { kind: 'tatami', x: 496, y: 16, w: 448, h: 508 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 314 }, { x: 240, y: 430, w: 16, h: 94 },
        { x: 480, y: 16, w: 16, h: 34 }, { x: 480, y: 155, w: 16, h: 175 }, { x: 480, y: 330, w: 16, h: 100, kind: 'shoji' }, { x: 480, y: 430, w: 16, h: 94 },
        { x: 640, y: 180, w: 80, h: 70, kind: 'furniture', label: '座卓' }
      ]),
      props: [{ type: 'vase', x: 510, y: 180 }, { type: 'vase', x: 930, y: 320 }]
    },
    // ---------------------------------------------------------------
    {
      id: '4-EX', chapter: 4, name: '上級：真っ暗な曲がり階段', item: 'fridge', basePay: 60000, lift: true, dark: true, advanced: true, autoSpeed: 0.85,
      hint: '真っ暗な階段を 冷蔵庫で。踊り場で休もう',
      start: { x: 120, y: 452, a: 0 }, goal: { x: 820, y: 400, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 184, h: 508 }, { kind: 'truck', x: 24, y: 370, w: 170, h: 150 }, { kind: 'landing', x: 460, y: 200, w: 100, h: 112 }, { kind: 'tatami', x: 648, y: 16, w: 296, h: 508 }],
      stairs: [{ x: 460, y: 320, w: 100, h: 76, down: { x: 0, y: 1 } }, { x: 568, y: 200, w: 72, h: 104, down: { x: -1, y: 0 } }],
      cats: [{ spots: [{ x: 330, y: 488 }, { x: 880, y: 100 }, { x: 700, y: 60 }] }],
      walls: walls([
        { x: 200, y: 16, w: 260, h: 384 }, { x: 200, y: 506, w: 360, h: 18 }, { x: 460, y: 16, w: 188, h: 184 }, { x: 560, y: 304, w: 88, h: 220 },
        { x: 760, y: 200, w: 80, h: 50, kind: 'furniture', label: '長持' }
      ]),
      props: [{ type: 'vase', x: 664, y: 320 }]
    }
  );
})();
