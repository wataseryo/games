/*
 * ゲームごとの「ここまで遊んでから撮る」手順。
 *
 * thumbs.mjs は開いて待つだけなので、タイトル画面しか撮れない。こちらは
 * 実際にボタンを押してゲームを始め、少し遊んだ場面を1枚だけ撮る。
 *
 * 書ける手順:
 *   { text: '文字' }          その文字を含むボタンを押す（nth: 2つ目以降、force: 重なりを無視）
 *   { click: 'CSSセレクタ' }  要素を押す（nth も使える）
 *   { at: [x, y] }            その座標を押す（canvas に描かれたボタン用。ビューポート基準）
 *   { key: 'KeyW' }           キーを1回（times: 連打、gap: 連打の間隔ms）
 *   { hold: 'KeyW', ms: 800 } キーを押しっぱなし
 *   { move: [x, y] }          マウスを動かす（一人称視点で見まわす）
 *   { wait: 1200 } / 1200     待つ(ms)
 *   { shot: '名前' }          その場を撮る
 *   { dump: true }            いま押せるボタンの一覧と座標を出す（手順を作るときの調査用）
 *
 * viewport: [幅, 高さ] を書くと、その大きさの画面で動かして 1280x720 に引き伸ばす。
 * 縦長・盤面中心のゲームは、せまい画面のほうが中身が大きく写る。
 *
 * 待ち時間が長いのは、ヘッドレスのブラウザでは 3D の描画がゆっくりで、
 * カウントダウンや演出が実時間どおりには進まないため。
 *
 * そのため 3D の2本（hako-soccer / ushimitsu-unso）は、撮れる場面が走るたびに
 * 変わります。壁を向いていたり まっ暗だったりしたら、撮り直してください。
 */
export const SCENARIOS = {
  /* 別班3D: 最初の作戦に出撃して、夜の拠点に立つ場面。3Dの読み込みが重いので待ちを長めに取る */
  'betsuhan3d': { boot: 6000, steps: [
    { text: '出撃する', wait: 20000 },
    { wait: 10000 },
    { shot: 'play' },
  ]},

  /* いろかど: 席の設定で自分の席も CPU にして自動で打たせ、盤に角つなぎが育ったところ */
  'iro-kado': { boot: 2500, viewport: [1000, 700], steps: [
    { click: '#btn-start', wait: 1200 },
    { click: '#player-rows [data-role="type"] button[data-v="cpu"]', nth: 0, wait: 800 },
    { click: '#btn-setup-go', wait: 2500 },
    { text: 'わかった', wait: 1500 },      /* 初回だけ出る「あそびかた」を閉じる */
    { wait: 18000 },
    { shot: 'play' },
  ]},

  /* ころころダイス便: ステージ1を開いて1手転がす */
  'dice-delivery': { boot: 3000, viewport: [860, 484], steps: [
    { text: 'ステージ', wait: 1500 },
    { at: [279, 159], wait: 2500 },        /* ステージ1 */
    { key: 'ArrowRight' }, { wait: 1200 },
    { shot: 'play' },
  ]},

  /* ハコサッカー: 開始のカウントダウンが終わるのを待ち、ボールへ走り寄る */
  'hako-soccer': { boot: 3000, steps: [
    { text: 'ひとりで', wait: 20000 },
    { hold: 'KeyW', ms: 3000 }, { hold: 'KeyW', ms: 3000 },
    { hold: 'KeyW', ms: 3000 }, { hold: 'KeyW', ms: 3000 },
    { shot: 'play' },
  ]},

  /* まんまえバレー: 「ひとりで ふつう」。手前の自分の手とコートが入る */
  'manmae-volley': { boot: 3000, steps: [
    { click: 'button.big', nth: 1, force: true, wait: 4000 },
    { shot: 'play' },
  ]},

  /* 三本でかえせ！: ラリーが始まったところ */
  'sanbon-volley': { boot: 3000, steps: [
    { text: 'ひとりで', wait: 2500 }, { wait: 2000 },
    { shot: 'play' },
  ]},

  /* ぶつかりコマ相撲: ひとりで → 強さ → コマを決めて、取組の最中 */
  'koma-sumo': { boot: 3000, steps: [
    { text: 'ひとりで', wait: 2500 }, { text: 'ふつう', wait: 2500 },
    { text: '決定', wait: 6000 }, { wait: 2500 },
    { key: 'Space' }, { wait: 1200 }, { wait: 2500 },
    { shot: 'play' },
  ]},

  /* 井の中かえる: CPUと協力。ロープでつながった2匹が井戸にいる場面 */
  'kaeru-ido': { boot: 3000, steps: [
    { text: '協力', nth: 1, wait: 3000 },
    { shot: 'play' },
  ]},

  /* はじけ鳳仙花: Enterで「とことん」、Pで初回の遊び方を終わらせ、何房か置いて盤を埋める */
  'hajike-hosenka': { boot: 3500, steps: [
    { key: 'Enter', wait: 2500 },
    { key: 'KeyP', wait: 2500 },
    { key: 'ArrowLeft', times: 2 }, { key: 'Space' }, { wait: 700 },
    { key: 'ArrowRight', times: 3 }, { key: 'Space' }, { wait: 700 },
    { key: 'ArrowRight' }, { key: 'Space' }, { wait: 700 },
    { key: 'ArrowLeft', times: 4 }, { key: 'Space' }, { wait: 900 },
    { key: 'ArrowRight', times: 2 }, { key: 'Space' }, { wait: 800 },
    { key: 'ArrowLeft', times: 2 }, { key: 'Space' }, { wait: 800 },
    { key: 'ArrowRight', times: 4 }, { key: 'Space' }, { wait: 800 },
    { key: 'ArrowLeft' }, { key: 'Space' }, { wait: 1500 },
    { shot: 'play' },
  ]},

  /* すべって湯ぶね: ステージ1-1で、アヒルを1つ滑らせたところ */
  'slide-bath': { boot: 3000, viewport: [860, 484], steps: [
    { text: 'はじめる', wait: 2500 },
    { key: 'ArrowRight' }, { wait: 1200 },
    { shot: 'play' },
  ]},

  /* となり町の花火大会: ひとりで → 花火めぐり → 1つめの町。筒に玉を込めて打ち上げる */
  'tonari-hanabi': { boot: 3500, steps: [
    { at: [340, 455], wait: 2500 },        /* ひとりで */
    { at: [640, 207], wait: 3000 },        /* 花火めぐり */
    { at: [194, 296], wait: 6000 },        /* 1 朝市の町 */
    { key: 'KeyA', gap: 400, times: 3 }, { key: 'KeyS', gap: 400, times: 3 },
    { key: 'KeyD', gap: 400, times: 3 }, { key: 'KeyF', gap: 400, times: 3 },
    { key: 'KeyA', gap: 400, times: 4 }, { key: 'KeyS', gap: 400, times: 4 },
    { key: 'KeyD', gap: 400, times: 4 }, { key: 'KeyF', gap: 400, times: 4 },
    { key: 'KeyA', gap: 350, times: 6 }, { key: 'KeyS', gap: 350, times: 6 },
    { key: 'KeyD', gap: 350, times: 6 }, { wait: 800 },
    { shot: 'play' },
  ]},

  /* 丑三つ運送: 物語を飛ばして屋敷へ。まっ暗なので、明るい障子の部屋まで歩く */
  'ushimitsu-unso': { boot: 3000, steps: [
    { text: '屋敷に入る', wait: 4000 }, { text: 'とばす', wait: 5000 },
    { text: 'はじめる', wait: 7000 },
    { hold: 'KeyW', ms: 3000 },
    { move: [900, 360], steps: 20 }, { hold: 'KeyW', ms: 3000 },
    { move: [380, 360], steps: 20 }, { hold: 'KeyW', ms: 3000 },
    { move: [900, 360], steps: 20 }, { hold: 'KeyW', ms: 3000 },
    { hold: 'KeyW', ms: 3000 },
    { move: [380, 360], steps: 20 }, { hold: 'KeyW', ms: 3000 },
    { shot: 'play' },
  ]},

  /* 名無し班の任務ファイル: 縦長の画面なので、せまいビューポートで撮って引き伸ばす。
     導入を飛ばし、第1章の任務を開いて「張り込み」の場面 */
  'secret-unit': { boot: 3000, viewport: [640, 360], steps: [
    { text: 'とばす', wait: 2500 }, { text: 'この名にする', wait: 3000 },
    { at: [400, 310] }, { wait: 1200 }, { at: [400, 310] }, { wait: 1200 },
    { at: [400, 310] }, { wait: 1200 }, { at: [400, 310] }, { wait: 2500 },
    { text: '赤いランプ', wait: 4000 },
    { at: [400, 310] }, { wait: 2500 },
    { shot: 'play' },
  ]},

  /* みずみち: ステージ選びから1面へ。盤面が主役なので、せまい画面で大きく写す。
     ステージ2以降は前の面をクリアするまで押せないので、必ず1面を開く */
  'mizumichi': { boot: 2500, viewport: [900, 506], steps: [
    { click: '#stages button', nth: 0, wait: 3000 },
    { shot: 'play' },
  ]},

  /* 影あわせ: ステージ1を開いたあと、左の板をクリックして積み木を9個積む。
     0個のままだと影が出ず、ただの空の盤面になってしまう。
     座標は 1280x720 の絵から採って viewport(900x506) に直した値 */
  'kage-awase': { boot: 2500, viewport: [900, 506], steps: [
    { click: '#stages button', nth: 0, wait: 3000 },
    { at: [117, 184] }, { at: [117, 184] }, { at: [117, 184] },
    { at: [205, 184] }, { at: [205, 184] },
    { at: [205, 273] },
    { at: [117, 363] }, { at: [117, 363] },
    { at: [295, 363] },
    { wait: 1800 },
    { shot: 'play' },
  ]},

  /* 一筆の郵便屋さん: ステージ1の町。マス目と郵便局・家・木が写る */
  'hitofude-yubin': { boot: 2500, viewport: [900, 506], steps: [
    { click: '#stages button', nth: 0, wait: 3000 },
    { shot: 'play' },
  ]},

  /* Reasoning Gym: ホームは設定一覧のように見えるので、図形の問題を開く。
     「図形の行列」は分野別練習とミニテストの両方に出るので、先に出てくる練習のほう */
  'reasoning-gym': { boot: 2000, viewport: [900, 506], steps: [
    { text: '図形の行列', nth: 0, wait: 3500 },
    { shot: 'play' },
  ]},

  /* いちから地元: 地元を入れる画面ではなく、同梱の鎌倉の地図を開く。
     何も建っていない野原だと寂しいので、鎌倉駅を建ててから少し寄る。
     地形の生成が重いので長めに待つ（ヘッドレスは描画が遅い） */
  'kamakura-machi': { boot: 3000, steps: [
    { text: '鎌倉', nth: 0, wait: 30000 },
    { wait: 10000 },
    { at: [1140, 383] }, { wait: 3500 },   /* 鎌倉駅を建てる */
    { at: [1199, 662] }, { wait: 2500 },   /* すこし寄る */
    { shot: 'play' },
  ]},

  /* ふたりで搬入！えっさほいさ運送: タイトルのメニューしか写らないので、
     ひとりで → 1-1 と進み、章のはじめの紙芝居を Space で飛ばして
     荷物を運んでいる場面を撮る */
  'furniture-move': { boot: 2500, steps: [
    { text: 'ひとりで', nth: 0, wait: 2500 },
    { click: 'button.card:not(.locked)', nth: 0, wait: 4000 },
    { key: 'Space' }, { wait: 1200 },
    { key: 'Space' }, { wait: 1500 },
    { key: 'Space' }, { wait: 1500 },
    { hold: 'KeyD', ms: 1500 },
    { hold: 'KeyD', ms: 1500 },
    { hold: 'KeyW', ms: 900 },
    { wait: 800 },
    { shot: 'play' },
  ]},

  /* ちょうちんラリー: 遊び方の説明パネルしか写らないので、ひとりで走って
     スタートの演習表示が消えたあとのレース中を撮る。
     ヘッドレスは3Dの描画が遅く、カウントダウンも実時間どおりには進まない */
  'chochin-rally': { boot: 3000, steps: [
    { click: '#go', wait: 20000 },
    { wait: 15000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { hold: 'ArrowUp', ms: 3000 },
    { shot: 'play' },
  ]},
};
