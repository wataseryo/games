/*
 * 現場の前に出す「新しいルール」の説明（絵が動く1枚の札）
 * RULES に 現場ID → 説明 を書く。絵は ART の同じ名前の関数（横640×縦220、t は 0〜1 のくり返し）。
 * どれを見たかは Storage.data.seenRules。出す・閉じるは main.js。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var W = 640, H = 220, LOOP = 4.5;      // 絵の大きさと、1回りの秒数
  var ctx = null;                        // 描いている間だけ入る
  var itemCache = {}, darkCanvas = null;

  // ---------------------------------------------------------------
  // 説明の文。key は操作の欄に出すもの（keyLine）
  // ---------------------------------------------------------------
  var RULES = {
    '1-1': { art: 'carry', title: 'ふたりで運ぼう', key: 'move', lines: ['ふたりで <b>同じ方向</b>へ動くと、荷物がまっすぐ進む', '光っている <b>置き場</b>まで運ぼう'] },
    '1-2': { art: 'turn', title: '荷物を回そう', lines: ['ふたりで <b>逆の方向</b>へ動くと、その場で回る', 'せまい玄関は 荷物の<b>向きを変えて</b>通ろう'] },
    '1-3': { art: 'corner', title: '長い荷物で角を曲がる', lines: ['角では ふたりが<b>別々の方向</b>へ動いて 荷物を回そう', 'ぶつけると 修理代がかかるよ'] },
    '1-4': { art: 'lift', title: '「よいしょ」で飛び越える', key: 'lift', lines: ['<b>ふたり同時に</b> ポンと押すと 持ち上がる。もう1回で下ろす', '段差・ダンボール・猫は 持ち上げたまま越えよう（長くは持てない）'] },
    '1-5': { art: 'water', title: '水槽は そーっと', lines: ['急に動いたり ぶつけたりすると <b>水がこぼれる</b>', 'ゆっくり動けば だいじょうぶ'] },
    '1-6': { art: 'stairs', title: '階段', key: 'lift', lines: ['階段は <b>持ち上げたまま</b> 上ろう', '途中で下ろすと ずり落ちる。休むのは <b>踊り場</b>で'] },
    '2-1': { art: 'piano', title: '止まらないピアノ', lines: ['キャスターつき。動き出すと <b>すぐには止まらない</b>', '早めに <b>反対向き</b>へ引いて ブレーキ'] },
    '2-2': { art: 'door', title: '閉まるドア', key: 'letGo', lines: ['人がさわると開いて、離れると <b>すぐ閉まる</b>', '荷物から手を離して 開けに行くこともできる'] },
    '2-3': { art: 'kotatsu', title: 'すべるこたつ', lines: ['急に止まると <b>天板</b>が すべって落ちる', 'ゆっくり動いて ゆっくり止まろう'] },
    '2-4': { art: 'safe', title: '重たい金庫', key: 'lift', lines: ['とても重いので <b>少しの間しか</b> 持ち上げられない', '「よいしょ → 下ろして休む」を くり返そう'] },
    '2-5': { art: 'multi', title: '大仕事', lines: ['荷物は <b>2つ</b>。1つ置くと 次の荷物が来る', '制限時間は 2つ合わせて'] },
    '3-1': { art: 'elevator', title: 'エレベーター', lines: ['荷物もふたりも <b>全部入る</b>と、ドアが閉まって上がる', 'はみ出していると 閉まらないよ'] },
    '3-2': { art: 'walker', title: 'ご近所さん', lines: ['廊下を 人が歩いてくる。<b>ぶつけると修理代</b>', '広い所で よけて待とう'] },
    '3-3': { art: 'hoist', title: 'ベランダへ吊り上げ', key: 'hoist', lines: ['ふたりで ロープを使って 上げる（横から見た図）', 'ベランダの高さまで上げたら <b>引き込む</b>'] },
    '3-4': { art: 'chair', title: '暴れるマッサージチェア', lines: ['勝手にぶるぶる動く。<b>赤く光ったら</b> 大暴れの合図', '壁から離れて ふんばろう'] },
    '3-EX': { art: 'wind', title: '横風', key: 'hoist', lines: ['風で荷物が <b>横に流される</b>', '風が弱まるのを待って 巻き上げよう'] },
    '4-1': { art: 'dark', title: '停電', lines: ['見えるのは <b>自分の向いた方</b>だけ', '前とうしろで 手分けして照らそう'] },
    '4-2': { art: 'shoji', title: '障子', lines: ['ぶつけて破ると <b>近道</b>になる', 'でも 1枚 <b>2,000円</b>。時間とお金、どっち？'] },
    '4-3': { art: 'mirror', title: '割れる姿見', lines: ['ぶつけるたびに ヒビが入る', '<b>4回目で割れる</b>。高いよ！'] },
    '5-1': { art: 'truck', title: '今度は運び出し', key: 'lift', lines: ['家から出して <b>トラックの荷台</b>へ', '階段は <b>下りも</b> 持ち上げたまま'] },
    '5-2': { art: 'lower', title: 'ベランダから下ろす', key: 'hoist', lines: ['吊り上げの逆。地面まで 下ろそう', '最後は <b>そーっと</b>。ドスンと落とすと壊れる'] },
    '5-4': { art: 'slope', title: '坂道', lines: ['坂では 荷物が <b>勝手にすべる</b>', '手を止めないで 支えつづけよう'] },
    '5-5': { art: 'stack', title: 'トラックに積みこむ', lines: ['荷物は <b>3つ</b>', '<b>奥から順番に</b> 積もう'] }
  };

  // 操作の言い方（遊び方ごと）
  function keyLine(name, level, mode, touch) {
    var solo = mode === 'solo';
    if (name === 'move') {
      if (touch) return solo ? '画面をさわった所が スティック' : '画面の左がわ＝前田、右がわ＝後藤。さわった所がスティック';
      return solo ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> か 矢印キー' : '前田 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>　後藤 矢印キー';
    }
    if (name === 'lift') {
      if (touch) return '<b>「よいしょ」ボタン</b>' + (solo ? '（ムラタくんも合わせる）' : 'を ふたりとも押す');
      return solo ? '<kbd>Space</kbd>（ムラタくんも合わせる）' : '前田 <kbd>Space</kbd>　後藤 <kbd>Enter</kbd>';
    }
    if (name === 'letGo') {
      if (touch) return '「手」ボタン長押しで 手を離す';
      return '手を離す：' + (solo ? '<kbd>Q</kbd> 長押し' : '前田 <kbd>Q</kbd> 長押し　後藤 <kbd>.</kbd> 長押し');
    }
    // 吊り上げ・吊り下ろし
    var s = touch ? '前田：上下で巻く' : '前田 <kbd>W</kbd><kbd>S</kbd> 巻く';
    if (!solo) s += touch ? '　後藤：左右でロープを引く' : '　後藤 <kbd>←</kbd><kbd>→</kbd> ロープを引く';
    if (!level.hoist.down) s += touch ? '　「よいしょ」で引き込む' : '　<kbd>Space</kbd> 引き込む';
    return s;
  }
  function info(level, mode, touch) {
    var r = RULES[level.id];
    if (!r) return null;
    return { id: level.id, art: r.art, title: r.title, lines: r.lines, key: r.key ? keyLine(r.key, level, mode, touch) : '' };
  }

  // ---------------------------------------------------------------
  // 絵の部品
  // ---------------------------------------------------------------
  var GOOD = '#1f8f4d', BAD = '#d02a1e', CALL = '#c06a00';
  function col() { return FM.Render.COLOR; }
  function item(kind) {
    if (itemCache[kind]) return itemCache[kind];
    var lv = FM.LEVELS.filter(function (l) { return l.items[0] === kind; })[0];
    return (itemCache[kind] = FM.Physics.createWorld(lv, { mode: 'duo', seed: 1 }).item);
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function seg(t, a, b) { var k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); }   // a〜b の間に 0→1
  function line(x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  function bg(c) {
    ctx.fillStyle = c || '#e8d3a8'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(120,80,30,0.14)'; ctx.lineWidth = 2;
    for (var y = 20; y < H; y += 40) line(0, y, W, y);
  }
  function box(x, y, w, h, fill, edge) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); ctx.strokeStyle = edge || '#2b1d14'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h); }
  function wall(x, y, w, h) { box(x, y, w, h, '#5b4636'); }
  function step(x, w) { ctx.fillStyle = col().step; ctx.fillRect(x, 0, w, H); ctx.fillStyle = '#ffcf3a'; ctx.fillRect(x, 0, 4, H); ctx.fillRect(x + w - 4, 0, 4, H); }
  function word(s, x, y, size, color) {
    ctx.font = 'bold ' + size + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#fffdf6'; ctx.strokeText(s, x, y);
    ctx.fillStyle = color || '#2b2118'; ctx.fillText(s, x, y);
  }
  function arrow(x, y, dx, dy, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(dy, dx));
    ctx.beginPath(); ctx.moveTo(-16, -5); ctx.lineTo(4, -5); ctx.lineTo(4, -13); ctx.lineTo(20, 0); ctx.lineTo(4, 13); ctx.lineTo(4, 5); ctx.lineTo(-16, 5); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  // ふたりが同じ向きに押している矢印
  function arrows(p, dx) { arrow(p.ax, p.ay - 36, dx, 0, col().p1); arrow(p.bx, p.by - 36, dx, 0, col().p2); }
  function goal(x, y, w, h) {
    ctx.fillStyle = 'rgba(255,207,58,0.35)'; ctx.fillRect(x, y, w, h);
    ctx.setLineDash([10, 7]); ctx.strokeStyle = '#e09a00'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
  }
  function person(x, y, color, face) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(x + 2, y + 4, 15, 0, 7); ctx.fill();
    ctx.fillStyle = color; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = face || '#fff'; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill();
  }
  function thing(kind, x, y, a, up, s) {
    if (up) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x, y + 16 * up, 58 * s, 24 * s, a, 0, 7); ctx.fill(); }
    var big = s * (1 + 0.14 * up);
    ctx.save(); ctx.translate(x, y - 12 * up); ctx.rotate(a); ctx.scale(big, big);
    FM.RenderItems.draw(ctx, item(kind), 0, null); ctx.restore();
  }
  // ふたりで運ぶ荷物。up = 持ち上げ具合 0〜1
  function pair(kind, x, y, a, up, s) {
    s = s || 1;
    var r = FM.ITEMS[kind].length / 2 * s + 15, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
    person(x - cx, y - cy, col().p1); person(x + cx, y + cy, col().p2);
    thing(kind, x, y, a, up || 0, s);
    return { ax: x - cx, ay: y - cy, bx: x + cx, by: y + cy };
  }
  function push(x, y, on) {      // 「よいしょ」を押している印
    if (on) y += 3;
    ctx.fillStyle = on ? '#e0531f' : '#b9a78c'; FM.RenderItems.roundRect(ctx, x - 38, y - 13, 76, 26, 13); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('よいしょ', x, y);
  }
  function pushBoth(p, y, on) { push(p.ax - 6, y, on); push(p.bx + 6, y, on); }
  function boom(x, y, s) {
    ctx.fillStyle = '#ffcf3a'; ctx.strokeStyle = BAD; ctx.lineWidth = 3; ctx.beginPath();
    for (var i = 0; i < 16; i++) { var r = i % 2 ? 14 : 28, a = i * Math.PI / 8; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    word(s, x, y - 44, 22, BAD);
  }
  // 前半 ×・後半 ○ の比べ方。f(good, k)：k は 0〜1
  function compare(t, f) {
    var good = t >= 0.5;
    f(good, good ? (t - 0.5) * 2 : t * 2);
    word(good ? '○' : '×', 40, 40, 44, good ? GOOD : BAD);
  }
  function stairs(x, w) { ctx.fillStyle = '#c99a5b'; ctx.fillRect(x, 50, w, 130); ctx.strokeStyle = '#8a6030'; ctx.lineWidth = 3; for (var k = x; k <= x + w; k += 16) line(k, 50, k, 180); }
  function house(x) {            // 横から見た家とベランダ
    ctx.fillStyle = '#cfe6f4'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#7fae62'; ctx.fillRect(0, 196, W, 24);
    ctx.fillStyle = '#d9c4a0'; ctx.fillRect(x, 0, W - x, 196);
    ctx.fillStyle = '#7cc0e4'; ctx.fillRect(x + 30, 30, 110, 62);
    ctx.fillStyle = '#6d4f37'; ctx.fillRect(x - 46, 92, W - x + 46, 10);
  }
  function hung(kind, x, y, a) { ctx.strokeStyle = '#7a5a32'; ctx.lineWidth = 4; line(x - 30, 0, x - 30, y); line(x + 30, 0, x + 30, y); thing(kind, x, y, a || 0, 0, 0.8); }
  function truck(x) {
    box(x + 190, 60, 60, 110, '#3f74b5'); box(x + 205, 75, 18, 80, '#bfe3f5');
    ctx.fillStyle = '#d8d2c4'; ctx.fillRect(x, 50, 190, 130);
    ctx.strokeStyle = '#4a4036'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, 50); ctx.lineTo(x + 190, 50); ctx.lineTo(x + 190, 180); ctx.lineTo(x, 180); ctx.stroke();
  }

  // ---------------------------------------------------------------
  // 絵
  // ---------------------------------------------------------------
  var ART = {
    carry: function (t) {
      bg(); goal(455, 68, 150, 84);
      var p = pair('sofa', lerp(110, 530, seg(t, 0.08, 0.75)), 110, 0);
      if (t < 0.75) arrows(p, 1); else word('ピタッ！', 530, 40, 26, CALL);
    },
    turn: function (t) {
      bg(); wall(400, 0, 24, 62); wall(400, 158, 24, 62);
      var a = -Math.PI / 2 * (1 - seg(t, 0.1, 0.5)), p = pair('sofa', lerp(190, 530, seg(t, 0.55, 0.95)), 110, a);
      if (t < 0.5) { arrow(p.ax - 36, p.ay, Math.sin(a), -Math.cos(a), col().p1); arrow(p.bx + 36, p.by, -Math.sin(a), Math.cos(a), col().p2); }
    },
    corner: function (t) {
      bg(); wall(0, 112, 300, 108); wall(420, 0, 220, 220);
      var k = seg(t, 0.1, 0.45), m = seg(t, 0.4, 0.75), n = seg(t, 0.72, 0.95);
      pair('shelf', lerp(150, 330, k) + 28 * m, lerp(56, 62, k) + 26 * m + 60 * n, m * Math.PI / 2, 0, 0.5);
    },
    lift: function (t) {
      bg(); step(300, 40); word('段差', 320, 198, 18);
      var on = t > 0.3 && t < 0.78, up = seg(t, 0.3, 0.38) - seg(t, 0.78, 0.84);
      var x = lerp(120, 205, seg(t, 0, 0.25)) + 260 * seg(t, 0.4, 0.75);
      pushBoth(pair('fridge', x, 115, 0, up), 46, on);
      if (t > 0.3 && t < 0.44) word('せーの！', x, 186, 24, '#e0531f');
    },
    water: function (t) {
      bg(); compare(t, function (good, k) {
        var x = good ? lerp(140, 480, seg(k, 0, 1)) : 140 + 340 * Math.min(1, k / 0.55), q = k - 0.55;
        pair('tank', x, 115, 0);
        if (!good && q > 0) {
          ctx.fillStyle = '#4fa8e0';
          for (var i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(x + 45 + q * (90 + (i * 53) % 120), 115 + (i - 6) * q * 34, 4 + i % 3 * 2, 0, 7); ctx.fill(); }
          word('バシャッ', x, 40, 26, '#2a78b5');
        }
        word(good ? 'ゆっくり' : '急に止まる', 320, 198, 20);
      });
    },
    stairs: function (t) {
      bg(); stairs(140, 100); stairs(400, 100); word('踊り場', 320, 198, 18);
      var up = seg(t, 0.1, 0.16) - seg(t, 0.4, 0.45) + seg(t, 0.55, 0.6) - seg(t, 0.9, 0.95);
      var x = lerp(70, 320, seg(t, 0.16, 0.42)) + 250 * seg(t, 0.6, 0.9);
      pushBoth(pair('fridge', x, 115, 0, up), 30, up > 0.5);
      if (t > 0.44 && t < 0.56) word('ひと休み', x, 170, 20, GOOD);
    },
    piano: function (t) {
      bg(); wall(560, 0, 80, H); compare(t, function (good, k) {
        var x = good ? lerp(150, 400, seg(k, 0, 0.9)) : Math.min(466, 150 + k * 420), p = pair('piano', x, 115, 0);
        if (good && k > 0.4 && k < 0.9) { arrows(p, -1); word('ブレーキ！', x, 190, 22, GOOD); } else if (k < 0.75) arrows(p, 1);
        if (!good && x >= 466) boom(545, 115, 'ドン！');
      });
    },
    door: function (t) {
      bg(); wall(310, 0, 20, 62); wall(310, 158, 20, 62);
      var open = seg(t, 0.28, 0.36) - seg(t, 0.82, 0.88);
      ctx.save(); ctx.translate(320, 62); ctx.rotate(-open * 1.45); box(-6, 0, 12, 96, '#a8662c', '#4a2a10'); ctx.restore();
      pair('sofa', lerp(110, 238, seg(t, 0, 0.28)) + 270 * seg(t, 0.42, 0.78), 115, 0, 0, 0.8);
      if (t > 0.27 && t < 0.45) word('さわると開く', 320, 196, 20, GOOD);
      if (t > 0.84) word('バタン！', 320, 30, 24, BAD);
    },
    kotatsu: function (t) {
      bg(); compare(t, function (good, k) {
        var x = good ? lerp(140, 470, seg(k, 0, 1)) : 140 + 330 * Math.min(1, k / 0.5), d = Math.min(1, (k - 0.5) * 4);
        pair('kotatsu', x, 115, 0);
        if (!good && d > 0) {
          ctx.save(); ctx.translate(x + 110 * d, 115); ctx.rotate(d * 0.5); box(-36, -36, 72, 72, '#b07a44', '#4a2a10'); ctx.restore();
          word('ガタン！', x + 100, 46, 24, BAD);
        }
        word(good ? 'ゆっくり' : '急に止まる', 320, 198, 20);
      });
    },
    safe: function (t) {
      bg(); step(230, 26); step(410, 26);
      var h = (t * 2) % 1, x = lerp(150, 325, (t < 0.5 ? 0 : 1) + seg(h, 0.2, 0.62));
      var g = h < 0.15 ? 1 : h < 0.65 ? 1 - (h - 0.15) * 1.8 : 0.1 + (h - 0.65) * 2.5;
      pair('safe', x, 120, 0, seg(h, 0.12, 0.2) - seg(h, 0.63, 0.7), 0.85);
      ctx.fillStyle = '#4a4036'; ctx.fillRect(x - 62, 30, 124, 18);
      ctx.fillStyle = g < 0.35 ? '#e0331f' : '#39b56a'; ctx.fillRect(x - 59, 33, 118 * Math.max(0, Math.min(1, g)), 12);
      if (h > 0.68) word('下ろして休む', x, 190, 20, GOOD);
    },
    multi: function (t) {
      bg(); goal(400, 14, 210, 90); goal(400, 116, 210, 90);
      if (t < 0.45) pair('shelf', lerp(130, 505, seg(t, 0.05, 0.4)), lerp(110, 59, seg(t, 0.05, 0.4)), 0, 0, 0.6);
      else { thing('shelf', 505, 59, 0, 0, 0.6); pair('kotatsu', lerp(130, 505, seg(t, 0.55, 0.92)), lerp(110, 161, seg(t, 0.55, 0.92)), 0, 0, 0.8); }
      word(t < 0.45 ? '1つめ' : '次は これ！', 130, 190, 22, CALL);
    },
    elevator: function (t) {
      bg(); wall(380, 20, 220, 14); wall(380, 186, 220, 14); wall(590, 20, 14, 180); ctx.fillStyle = '#b9c3c9'; ctx.fillRect(380, 34, 210, 152);
      pair('sofa', lerp(120, 487, seg(t, 0.05, 0.5)), 115, 0, 0, 0.85);
      var d = seg(t, 0.55, 0.68) * 76; box(374, 34, 12, d, '#7d8c96'); box(374, 186 - d, 12, d, '#7d8c96');
      if (t > 0.72) word('チーン！ 5階', 486, 66, 24, CALL);
    },
    walker: function (t) {
      bg(); wall(0, 0, W, 34); wall(0, 170, 190, 50); wall(430, 170, 210, 50); compare(t, function (good, k) {
        var hit = !good && k > 0.45, wx = hit ? 372 : 610 - 560 * k, wy = good ? 64 : 105;
        pair('fridge', good ? 305 : lerp(140, 280, Math.min(1, k / 0.45)), good ? lerp(105, 176, seg(k, 0, 0.2)) : 105, 0, 0, 0.8);
        person(wx, wy, '#b35a9a', '#f2d0a8');
        if (hit) boom(352, 105, 'わっ！'); else word('♪', wx + 24, wy, 18, '#b35a9a');
      });
    },
    hoist: function (t) {
      house(430);
      var pull = seg(t, 0.66, 0.88), x = 310 + 190 * pull, y = lerp(174, 66, seg(t, 0.08, 0.55));
      hung('sofa', x, y);
      if (t < 0.55) arrow(x - 90, y - 10, 0, -1, col().p1); else if (t < 0.9) arrow(x - 80, y, 1, 0, col().p2);
      word(t < 0.6 ? '巻き上げる' : '引き込む！', 110, 60, 24, CALL);
    },
    wind: function (t) {
      house(500);
      var g = Math.max(0, Math.sin(t * Math.PI * 2)), i;
      hung('tank', 290 + g * 70, lerp(130, 80, seg(t, 0.52, 0.95)), g * 0.15);
      ctx.strokeStyle = 'rgba(90,130,170,' + (0.15 + g * 0.8) + ')'; ctx.lineWidth = 5;
      for (i = 0; i < 4; i++) line(40 + i * 25, 40 + i * 30, 110 + i * 25 + g * 50, 40 + i * 30);
      word(g > 0.3 ? '待つ' : '今だ、巻け！', 110, 180, 24, g > 0.3 ? BAD : GOOD);
    },
    lower: function (t) {
      house(430);
      var y = lerp(50, 140, seg(t, 0.08, 0.5)) + 34 * seg(t, 0.5, 0.95);
      hung('tank', 310, y); arrow(220, y, 0, 1, col().p1);
      word(t > 0.5 ? 'そーっと…' : '下ろす', 110, 60, 24, CALL);
    },
    chair: function (t) {
      bg();
      var warn = t > 0.35 && t < 0.5, wild = t >= 0.5 && t < 0.8, n = wild ? 14 : 3, x = 320 + Math.sin(t * 190) * n, y = 120 + Math.cos(t * 230) * n;
      pair('chair', x, y, 0);
      if (warn || wild) { ctx.fillStyle = 'rgba(230,30,20,0.4)'; ctx.beginPath(); ctx.arc(x, y, 62, 0, 7); ctx.fill(); }
      if (warn) word('赤い！ ふんばれ', 320, 30, 24, BAD); else if (wild) word('ガガガガ！', 320, 30, 28, BAD);
    },
    dark: function (t) {
      bg(); wall(500, 0, 26, 80); thing('kotatsu', 110, 70, 0.3, 0, 0.5);
      var p = pair('sofa', lerp(270, 350, seg(t, 0, 1)), 120, 0), sw = Math.sin(t * Math.PI * 2) * 0.35, d;
      if (!darkCanvas) { darkCanvas = document.createElement('canvas'); darkCanvas.width = W; darkCanvas.height = H; }
      d = darkCanvas.getContext('2d');
      d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, W, H); d.fillStyle = 'rgba(10,10,30,0.88)'; d.fillRect(0, 0, W, H);
      d.globalCompositeOperation = 'destination-out';
      [[p.ax, p.ay, Math.PI + sw], [p.bx, p.by, sw]].forEach(function (q) {
        d.beginPath(); d.moveTo(q[0], q[1]); d.arc(q[0], q[1], 190, q[2] - 0.42, q[2] + 0.42); d.closePath(); d.fill();
        d.beginPath(); d.arc(q[0], q[1], 34, 0, 7); d.fill();
      });
      ctx.drawImage(darkCanvas, 0, 0);
    },
    shoji: function (t) {
      bg(); wall(320, 0, 18, 45); wall(320, 175, 18, 45);
      var x = lerp(110, 530, seg(t, 0.05, 0.9)), broken = x > 225, i;
      if (!broken) box(322, 45, 14, 130, '#fffaf0', '#8a5a2c');
      else { ctx.fillStyle = '#fffaf0'; for (i = 0; i < 10; i++) ctx.fillRect(330 + ((i * 37) % 70), 50 + i * 13, 10, 7); }
      pair('shelf', x, 110, 0, 0, 0.6);
      if (broken && t < 0.8) word('バリッ！ 2,000円', 330, 24, 22, BAD);
    },
    mirror: function (t) {
      bg(); wall(540, 0, 100, H);
      var n = Math.floor(t * 4), h = (t * 4) % 1, hit = h > 0.5, x = 400 + 55 * (1 - Math.abs(h * 2 - 1)), y = 115;
      pair('mirror', x, y, 0);
      ctx.strokeStyle = '#1d3540'; ctx.lineWidth = 2.5;
      for (var i = 0; i < n + (hit ? 1 : 0); i++) { var q = x - 45 + i * 24; ctx.beginPath(); ctx.moveTo(q, y - 10); ctx.lineTo(q + 9, y - 2); ctx.lineTo(q + 2, y + 3); ctx.lineTo(q + 13, y + 10); ctx.stroke(); }
      if (hit) { if (n === 3) boom(450, y, 'パリーン！'); else word('ピシッ！ ' + (n + 1) + '回目', 420, 50, 24, BAD); }
    },
    truck: function (t) {
      bg('#b9c9a8'); wall(0, 0, 120, 50); wall(0, 180, 120, 40); truck(370);
      pair('sofa', lerp(90, 465, seg(t, 0.08, 0.85)), 115, 0);
      if (t < 0.6) arrow(300, 30, 1, 0, '#e0531f');
    },
    slope: function (t) {
      bg(); ctx.fillStyle = '#b9aa8a'; ctx.fillRect(130, 0, 420, H); ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 4;
      for (var x = 150; x < 540; x += 46) { ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x + 16, 110); ctx.lineTo(x, 200); ctx.stroke(); }
      compare(t, function (good, k) {
        var px = good ? lerp(240, 340, k) : 240 + 210 * k * k, p = pair('piano', px, 118, 0);
        if (good) { arrows(p, -1); word('支える', px, 194, 22, GOOD); } else if (k > 0.3) word('ズルズル…', px, 40, 24, BAD);
      });
    },
    stack: function (t) {
      bg('#b9c9a8'); truck(350);
      var n = Math.floor(t * 3.4), h = (t * 3.4) % 1;
      [['sofa', 505], ['fridge', 450], ['piano', 395]].forEach(function (l, i) {
        if (i < n) thing(l[0], l[1], 115, Math.PI / 2, 0, 0.75); else if (i === n) pair(l[0], lerp(80, l[1] - 60, seg(h, 0, 0.9)), 115, 0, 0, 0.5);
      });
      word('奥から！', 180, 34, 24, CALL);
    }
  };

  // 札の絵を動かしはじめる。画面から消えたら自分で止まる
  function start(canvas) {
    if (!canvas) return;
    var t0 = 0;
    function frame(ts) {
      if (!canvas.isConnected) return;
      if (!t0) t0 = ts;
      paint(canvas, ((ts - t0) / 1000 / LOOP) % 1);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function paint(canvas, t) {
    ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ART[canvas.getAttribute('data-rule')](t);
  }

  FM.Rules = { RULES: RULES, ART: ART, info: info, start: start, paint: paint };
})();
