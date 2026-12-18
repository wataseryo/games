// はじけ鳳仙花 — 遊び方（初回3ステップ）の固定盤面。DOM に依存しない。
// 盤は boardFromRows の書式（'.'=空、R/Y/B/P=ふつう、小文字=熟れた実、#=殻）。房は 上→中→下 の3文字。
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const L = isNode ? require('./logic.js') : root.HHLogic;
  const G = isNode ? require('./game.js') : root.HHGame;

  const STEPS = [
    {
      title: '同じ色3つ＋光る実で、ぽん！',
      lines: ['光る実のある房を、赤2つの横へ。', '←→/ドラッグで動かし、Space/下へはらうで置く'],
      board: ['....RR'],
      piece: 'YBr',
      needChain: 1,
      solution: { move: 1, swaps: 0 },          // テスト用の正解手順
      praise: 'ぽん！ 3つ以上＋光る実で はじける'
    },
    {
      title: '光る実がないと、つながっても消えない',
      lines: ['青が5つあっても、光る実がないと消えない。', '↑/タップで色を入れ替え、光る青を下にして置こう'],
      board: ['BBBBB.'],
      piece: 'bRY',
      needChain: 1,
      solution: { move: 0, swaps: 2 },
      praise: '光る実が「点火」の合図！'
    },
    {
      title: '上に仕込むと、れんさ！',
      lines: ['赤をはじくと、上の光る青が落ちて青に触れる。', '1つ左に動かして置いてみよう'],
      board: ['..b...', '.RRBB.'],
      piece: 'YPr',
      needChain: 2,
      solution: { move: -1, swaps: 0 },
      arrow: { from: [2, 1], to: [3, 0] },      // 仕込んだ光る実 → 次に点火する所（x, 下からの段）
      praise: '仕込んだ光る実が落ちて、次に点火した！'
    }
  ];

  const CHAR_COLORS = 'RYBP';
  function pieceFromChars(chars) {
    return L.makePiece(chars.split('').map(ch => {
      const up = ch.toUpperCase();
      return L.makeFruit(CHAR_COLORS.indexOf(up), ch !== up, false);
    }));
  }

  // そのステップ用のゲームを作る（落下なし・房1つ）
  function createStepGame(index) {
    const st = STEPS[index];
    return G.createGame({ mode: 'tutorial', seed: 1, board: L.boardFromRows(st.board), pieces: [pieceFromChars(st.piece)] });
  }

  function isStepCleared(index, game) { return game.maxChain >= STEPS[index].needChain; }

  // 盤の「下からの段」→ 盤の行番号
  function rowFromBottom(n) { return L.ROWS - 1 - n; }

  const api = { STEPS, createStepGame, isStepCleared, rowFromBottom, pieceFromChars };
  if (isNode) module.exports = api;
  else root.HHHowTo = api;
})(typeof window !== 'undefined' ? window : this);
