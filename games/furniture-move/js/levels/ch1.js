/*
 * 第1章 町の一軒家（依頼人：まつ子さん）…試作 L1〜L6 と L9
 */
(function () {
  'use strict';
  var K = FM.LevelKit, PI = K.PI, walls = K.walls, wp = K.wp;

  FM.LEVELS.push(
  {
      id: '1-1', chapter: 1, name: 'はじめての搬入', item: 'sofa', timeLimit: 17, star3Time: 11, basePay: 10000,
      hint: 'ふたりで同じ方向へ動くと まっすぐ進むよ',
      start: { x: 170, y: 270, a: PI },
      goal: { x: 790, y: 100, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 364, h: 508 }, { kind: 'truck', x: 40, y: 170, w: 270, h: 200 }],
      walls: walls([
        { x: 380, y: 16, w: 16, h: 204 },
        { x: 380, y: 320, w: 16, h: 204 },
        { x: 560, y: 130, w: 110, h: 70, kind: 'furniture', label: 'テーブル' },
        { x: 720, y: 250, w: 50, h: 50, kind: 'furniture', label: 'いす' },
        { x: 700, y: 400, w: 150, h: 70, kind: 'furniture', label: 'たな' }
      ]),
      props: [{ type: 'pot', x: 410, y: 232 }, { type: 'vase', x: 700, y: 24 }],
      solution: [
        wp(170, 270, 1), wp(394, 274, 1), wp(484, 274, 1), wp(718, 220, 0.944), wp(736, 220, 1), wp(790, 100, 1)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-2', chapter: 1, name: 'せまい玄関', item: 'sofa', timeLimit: 22, star3Time: 14, basePay: 12000,
      hint: '逆向きに動くと その場で回るよ',
      start: { x: 150, y: 300, a: PI / 2 },
      goal: { x: 790, y: 100, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 284, h: 508 }, { kind: 'truck', x: 40, y: 190, w: 230, h: 250 },
        { kind: 'genkan', x: 316, y: 384, w: 140, h: 140 }],
      walls: walls([
        { x: 300, y: 16, w: 16, h: 374 },
        { x: 300, y: 462, w: 16, h: 62 },
        { x: 400, y: 200, w: 544, h: 168 },
        { x: 400, y: 368, w: 56, h: 16 },
        { x: 456, y: 368, w: 54, h: 156, kind: 'furniture', label: '靴箱' },
        { x: 510, y: 368, w: 434, h: 156 },
        { x: 560, y: 16, w: 80, h: 110, kind: 'furniture', label: 'こたつ' }
      ]),
      props: [{ type: 'vase', x: 464, y: 440 }, { type: 'pot', x: 900, y: 188 }],
      solution: [
        wp(150, 300, 0.5), wp(252, 432, 0.889), wp(280, 432, 0.889), wp(328, 412, 0.833), wp(348, 388, 0.694),
        wp(352, 356, 0.583), wp(360, 232, 0.611), wp(372, 196, 0.694), wp(388, 176, 0.972), wp(696, 152, 1), wp(790, 100, 1)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-3', chapter: 1, name: '廊下の角', item: 'shelf', timeLimit: 27, star3Time: 17, basePay: 15000,
      hint: '長い荷物は ふたりで逆に動くと 角を回れるよ',
      start: { x: 140, y: 390, a: PI },
      goal: { x: 880, y: 240, a: PI / 2 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 244, h: 508 }, { kind: 'truck', x: 24, y: 260, w: 232, h: 200 },
        { kind: 'genkan', x: 276, y: 330, w: 324, h: 194 }],
      walls: walls([
        { x: 260, y: 16, w: 16, h: 314 },
        { x: 260, y: 450, w: 16, h: 74 },
        { x: 276, y: 16, w: 144, h: 314 },
        { x: 516, y: 112, w: 204, h: 218 },
        { x: 600, y: 330, w: 120, h: 194 },
        { x: 800, y: 400, w: 120, h: 80, kind: 'furniture', label: '机' }
      ]),
      props: [{ type: 'frame', x: 420, y: 64, face: 'right' }, { type: 'pot', x: 588, y: 343 }],
      solution: [
        wp(140, 390, 1), wp(456, 424, 1.333), wp(460, 424, 1.389), wp(460, 408, 1.5), wp(468, 244, 1.5), wp(468, 240, 1.5),
        wp(488, 138, 1.639), wp(494, 114, 1.722), wp(514, 94, 1.847), wp(638, 64, 2), wp(724, 92, 2.222), wp(880, 240, 2.5)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-4', chapter: 1, name: 'せーの！', item: 'fridge', timeLimit: 48, star3Time: 33, basePay: 18000, lift: true,
      hint: '段差は ふたり同時に「よいしょ」で越えよう',
      start: { x: 120, y: 340, a: PI },
      goal: { x: 900, y: 120, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 24, y: 230, w: 200, h: 220 },
        { kind: 'tile', x: 720, y: 16, w: 224, h: 508 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 274 },
        { x: 240, y: 390, w: 16, h: 134 },
        { x: 256, y: 16, w: 464, h: 264 },
        { x: 256, y: 400, w: 464, h: 124 },
        { x: 720, y: 16, w: 224, h: 50, kind: 'furniture', label: '流し台' },
        { x: 800, y: 420, w: 100, h: 60, kind: 'furniture', label: 'テーブル' }
      ]),
      lows: [
        { x: 290, y: 280, w: 16, h: 120, kind: 'step' },
        { x: 560, y: 280, w: 44, h: 60, kind: 'box' },
        { x: 560, y: 340, w: 44, h: 60, kind: 'box' }
      ],
      cat: { spots: [{ x: 790, y: 340 }, { x: 900, y: 490 }, { x: 900, y: 290 }, { x: 750, y: 480 }] },
      solution: [
        wp(120, 340, 1, { lift: true }), wp(345, 329, 1, { wait: 2.5, lift: true }), wp(520, 321, 1, { wait: 2.5, lift: true }),
        wp(705, 312, 1, { wait: 2.5, lift: true }), wp(754, 310, 1, { lift: true }), wp(800, 240, 1, { wait: 2.5, lift: true }), wp(900, 120, 1)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-5', chapter: 1, name: 'ゆらゆら水槽', item: 'tank', timeLimit: 28, star3Time: 20, basePay: 20000, lift: true,
      hint: '急に動かすと 水がこぼれるよ。段差は「よいしょ」',
      start: { x: 120, y: 438, a: PI },
      goal: { x: 850, y: 280, a: PI / 2 },
      zones: [{ kind: 'outside', x: 16, y: 16, w: 224, h: 508 }, { kind: 'truck', x: 24, y: 330, w: 210, h: 190 }],
      walls: walls([
        { x: 240, y: 16, w: 16, h: 380 },
        { x: 240, y: 480, w: 16, h: 44 },
        { x: 256, y: 16, w: 180, h: 380 },
        { x: 436, y: 16, w: 264, h: 60 },
        { x: 520, y: 160, w: 180, h: 364 },
        { x: 256, y: 480, w: 264, h: 44 },
        { x: 760, y: 440, w: 100, h: 60, kind: 'furniture', label: 'テーブル' }
      ]),
      lows: [{ x: 296, y: 396, w: 16, h: 84, kind: 'step' }],
      props: [{ type: 'pot', x: 448, y: 300 }, { type: 'pot', x: 340, y: 468 }, { type: 'pot', x: 620, y: 148 }],
      solution: [
        wp(120, 438, 1), wp(230, 430, 1, { lift: true }), wp(320, 424, 1, { lift: true }), wp(380, 424, 0.983), wp(420, 424, 0.972),
        wp(440, 424, 0.833), wp(468, 400, 0.722), wp(492, 316, 0.5), wp(492, 172, 0.528), wp(496, 144, 0.75), wp(532, 124, 0.833),
        wp(604, 104, 1), wp(672, 108, 1.028), wp(716, 136, 1.361), wp(850, 280, 1.5)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-6', chapter: 1, name: '曲がり階段', item: 'sofa', timeLimit: 58, star3Time: 40, basePay: 22000, lift: true,
      hint: '猫は持ち上げて越えよう。階段の途中では下ろさないで！',
      start: { x: 108, y: 420, a: PI / 2 },
      goal: { x: 150, y: 70, a: 0 },
      zones: [{ kind: 'outside', x: 16, y: 316, w: 184, h: 208 }, { kind: 'truck', x: 24, y: 330, w: 170, h: 186 },
        { kind: 'tatami', x: 16, y: 16, w: 504, h: 284 }, { kind: 'landing', x: 768, y: 88, w: 112, h: 112 }],
      walls: walls([
        { x: 16, y: 300, w: 200, h: 16 },
        { x: 200, y: 316, w: 16, h: 94 },
        { x: 200, y: 510, w: 16, h: 14 },
        { x: 216, y: 300, w: 304, h: 100 },
        { x: 520, y: 176, w: 248, h: 224 },
        { x: 520, y: 16, w: 248, h: 72 },
        { x: 768, y: 16, w: 112, h: 72 },
        { x: 880, y: 16, w: 64, h: 184 },
        { x: 856, y: 200, w: 88, h: 200 },
        { x: 40, y: 190, w: 110, h: 100, kind: 'furniture', label: 'ベッド' },
        { x: 330, y: 16, w: 70, h: 40, kind: 'furniture', label: 'たんす' }
      ]),
      stairs: [
        { x: 768, y: 200, w: 88, h: 200, down: { x: 0, y: 1 } },
        { x: 520, y: 88, w: 248, h: 88, down: { x: 1, y: 0 } }
      ],
      cat: { spots: [{ x: 520, y: 470 }, { x: 360, y: 480 }, { x: 680, y: 470 }] },
      props: [{ type: 'vase', x: 470, y: 290 }],
      solution: [
        wp(108, 420, 0.5), wp(164, 464, 0.778), wp(228, 460, 0.806), wp(264, 456, 0.806), wp(400, 456, 0.798, { lift: true }),
        wp(650, 456, 0.783, { wait: 3 }), wp(744, 456, 0.778, { lift: true }), wp(792, 412, 0.75, { lift: true }), wp(800, 392, 0.667, { lift: true }),
        wp(800, 364, 0.556, { lift: true }), wp(800, 204, 0.444, { lift: true }), wp(800, 176, 0.278, { wait: 4 }), wp(796, 152, 0.028),
        wp(770, 149, 0.027, { lift: true }), wp(480, 112, 0.014), wp(150, 70, 0)
      ]
    },
  // ---------------------------------------------------------------
  {
      id: '1-EX', chapter: 1, name: '上級：二階の水槽', item: 'tank', basePay: 45000, lift: true, advanced: true,
      hint: '段差・猫・階段・植木鉢。ぜんぶ乗りこえて二階へ',
      start: { x: 98, y: 474, a: PI },
      goal: { x: 100, y: 200, a: PI / 2 },
      zones: [{ kind: 'outside', x: 16, y: 316, w: 164, h: 208 }, { kind: 'truck', x: 22, y: 400, w: 156, h: 120 },
        { kind: 'tatami', x: 16, y: 16, w: 184, h: 284 }, { kind: 'landing', x: 700, y: 84, w: 100, h: 100 }],
      walls: walls([
        { x: 16, y: 300, w: 180, h: 16 },
        { x: 180, y: 316, w: 16, h: 108 },
        { x: 200, y: 16, w: 500, h: 84 },
        { x: 196, y: 184, w: 504, h: 240 },
        { x: 700, y: 16, w: 244, h: 68 },
        { x: 800, y: 84, w: 144, h: 100 },
        { x: 788, y: 184, w: 156, h: 340 },
        { x: 30, y: 30, w: 60, h: 60, kind: 'furniture', label: 'たんす' }
      ]),
      lows: [{ x: 230, y: 424, w: 16, h: 100, kind: 'step' }],
      stairs: [{ x: 700, y: 184, w: 88, h: 240, down: { x: 0, y: 1 } }],
      cat: { spots: [{ x: 470, y: 480 }, { x: 610, y: 470 }, { x: 350, y: 485 }] },
      props: [{ type: 'pot', x: 400, y: 112 }, { type: 'pot', x: 560, y: 172 }, { type: 'vase', x: 212, y: 112 }]
    }
  );
})();
