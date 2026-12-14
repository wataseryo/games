/*
 * 画面の HTML を組み立てる（タイトル・現場一覧・称号帳・作業着・ペア・紙芝居・請求書）
 * ここは文字列を返すだけ。どの画面を出すか・ボタンを押したときの動きは main.js。
 * ボタンは data-action="名前" を付けると main.js の doAction に届く。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var MODE_NAME = { duo: 'ふたりで', solo: 'ひとりで', dual: 'ひとり二役' };

  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function yen(n) { return FM.Billing.yen(n); }
  function starText(n) { return '★★★'.slice(0, n) + '<span class="off">' + '★★★'.slice(n) + '</span>'; }
  function btn(action, label, cls, attrs) { return '<button type="button" class="btn ' + (cls || '') + '" data-action="' + action + '" ' + (attrs || '') + '>' + label + '</button>'; }
  function panel(inner, style) { return '<div class="panel"' + (style ? ' style="' + style + '"' : '') + '>' + inner + '</div>'; }

  // ---------------------------------------------------------------
  // タイトル
  // ---------------------------------------------------------------
  function title(o) {
    var pr = FM.Storage.currentPair(), stage = FM.Progress.companyStage();
    return panel(
      '<h1 class="logo">ふたりで搬入！<small>えっさほいさ運送</small></h1>' +
      '<p class="tag">ふたりで荷物の両端を持って、狭い家に運び込もう。息が合わないと…修理代だらけ！</p>' +
      btn('mode', 'ふたりで<small>同じ画面で2人。声を掛け合おう</small>', '', 'data-mode="duo"') +
      '<div class="btn-row">' +
      btn('mode', 'ひとりで<small>相方は新人バイトのムラタくん</small>', 'sub', 'data-mode="solo"') +
      (o.touch ? '' : btn('mode', 'ひとり二役<small>左手で前田、右手で後藤</small>', 'gray', 'data-mode="dual"')) + '</div>' +
      '<div class="btn-row small">' +
      btn('pairs', 'ペア：' + (pr ? esc(pr.a) + '＆' + esc(pr.b) : '前田＆後藤'), 'gray') +
      btn('titles', '称号帳 ' + FM.Storage.titleCount() + '/' + FM.Billing.TITLES.length, 'gray') +
      btn('colors', '作業着', 'gray') + btn('mute', '音：' + o.sound, 'gray') + '</div>' +
      '<p class="company">会社：' + FM.Progress.COMPANY[stage].name + '　累計 ' + yen(FM.Storage.data.totalPay) + '　★' + FM.Storage.allStars() +
      (FM.Storage.data.special ? '<br><b>' + FM.Billing.SPECIAL_TITLE + '</b>' : '') + '</p>' +
      '<div class="controls">' +
      '<div><b class="p1">前田（P1）</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移動 ／ <kbd>Space</kbd> よいしょ ／ <kbd>Q</kbd> 長押し 手を離す</div>' +
      '<div><b class="p2">後藤（P2）</b> <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> 移動 ／ <kbd>Enter</kbd> または <kbd>/</kbd> よいしょ ／ <kbd>.</kbd> 長押し 手を離す</div>' +
      '<div>スマホ：横向きで左右から持つ。触った所がスティック</div>' +
      '<div>「手を離す」はドアのある現場だけ。荷物をそっと置いてドアを開けに行ける</div></div>' +
      '<p class="note"><kbd>Esc</kbd>/<kbd>P</kbd> 一時停止　<kbd>R</kbd> 長押し やり直し　<kbd>M</kbd> 音（全部→BGMなし→全部オフ）' +
      (o.debug ? '<br>［デバッグ：<kbd>;</kbd>当たり <kbd>G</kbd>すきま <kbd>[</kbd><kbd>]</kbd>現場 <kbd>T</kbd>時間停止 <kbd>O</kbd>自動運転 <kbd>K</kbd>経路記録 <kbd>L</kbd>停電］' : '') + '</p>', 'max-width:640px');   // 左右に町並み（会社の成長）が見えるよう少し細く
  }

  // ---------------------------------------------------------------
  // 現場一覧：章のタブ＋現場カード。o = { mode, chapter, touch, debug }
  // ---------------------------------------------------------------
  function select(o) {
    var modes = ['duo', 'solo', 'dual'].filter(function (m) { return !(o.touch && m === 'dual'); });
    var html = '<div class="mode-tabs">' + modes.map(function (m) {
      return '<button type="button" data-action="mode-tab" data-mode="' + m + '" class="' + (m === o.mode ? 'on' : '') + '">' + MODE_NAME[m] + '</button>';
    }).join('') + '</div><div class="ch-tabs">' + FM.CHAPTERS.map(function (c) {
      var open = o.debug || FM.Progress.chapterOpen(c.no);
      return '<button type="button" ' + (open ? 'data-action="chapter" data-ch="' + c.no + '"' : 'disabled') + ' class="' + (c.no === o.chapter ? 'on' : '') + '">' + c.no + '章<small>' + (open ? '★' + FM.Progress.chapterStars(c.no) : '未開放') + '</small></button>';
    }).join('') + '</div>';
    var ch = FM.CHAPTERS[o.chapter - 1], lvs = FM.Progress.levelsOf(o.chapter);
    html += '<h2 class="ch-name">第' + ch.no + '章　' + ch.name + '<small>依頼人：' + FM.Story.CLIENTS[ch.client].name + '</small></h2><div class="cards">';
    lvs.forEach(function (lv) { html += card(lv, o); });
    html += '</div><div class="btn-row small">' +
      (FM.Storage.data.pairs.length ? btn('pair-rank', 'ペア記録を見る', 'gray') : '') +
      btn('mute', '音：' + o.sound, 'gray') + btn('title', 'タイトルへ', 'gray') + '</div>';
    return panel(html);
  }
  function card(lv, o) {
    if (!(o.debug || FM.Progress.isUnlocked(lv))) {
      return '<button class="card locked" type="button" disabled><span class="no">' + (lv.advanced ? '上級現場' : lv.id) + '</span><span class="nm">？</span><span class="it">' +
        (lv.advanced ? 'この章の★が ' + FM.P.UNLOCK_EX_STARS + ' 個で開く（いま ' + FM.Progress.chapterStars(lv.chapter) + '）' : '前の現場を終えると開く') + '</span></button>';
    }
    var r = FM.Storage.record(o.mode, lv.id);
    var tags = (lv.bigJob && !lv.advanced ? '大仕事　' : '') + (lv.dark ? '停電　' : '') + (lv.hoist ? '吊り　' : '');
    return '<button class="card' + (lv.advanced ? ' ex' : '') + '" type="button" data-action="level" data-index="' + FM.LEVELS.indexOf(lv) + '">' +
      '<span class="no">' + lv.id + '　' + tags + '</span><span class="nm">' + lv.name.replace(/^(上級|大仕事)：/, '') + '</span>' +
      '<span class="it">' + lv.items.map(function (k) { return FM.ITEMS[k].name; }).join(' → ') + '</span>' +
      '<span class="st">' + starText(r ? r.stars : 0) + '</span>' +
      '<span class="bp">' + (r && r.bestPay !== null ? '最高 ' + yen(r.bestPay) + '<br>最速 ' + (r.bestTime === null ? '-' : r.bestTime.toFixed(1) + '秒') + '　修理 ' + (r.minRepair === null || r.minRepair === undefined ? '-' : yen(r.minRepair)) : '基本報酬 ' + yen(lv.basePay) + '<br>★3は ' + Math.round(lv.star3Time) + '秒') + '</span></button>';
  }
  function pairRank(ch) {
    var html = '<h2 class="ch-name">第' + ch + '章　ペア記録</h2><table class="rank">';
    FM.Progress.levelsOf(ch).forEach(function (lv) {
      var list = FM.Storage.pairRanking(lv.id);
      html += '<tr><th>' + lv.id + ' ' + lv.name + '</th><td>' + (list.length ? list.map(function (p, i) {
        return (i + 1) + '位 ' + esc(p.a) + '＆' + esc(p.b) + '　' + yen(p.bestPay) + ' ★' + p.stars;
      }).join('<br>') : 'まだ記録なし') + '</td></tr>';
    });
    return panel(html + '</table>' + btn('select', 'もどる', 'gray'));
  }

  // ---------------------------------------------------------------
  // 称号帳・作業着・ペア
  // ---------------------------------------------------------------
  function titles() {
    var got = FM.Storage.data.titles;
    return panel('<h2 class="ch-name">称号帳　' + FM.Storage.titleCount() + ' / ' + FM.Billing.TITLES.length + '</h2><div class="titles">' +
      FM.Billing.TITLES.map(function (t) {
        var n = got[t.name];
        return '<div class="' + (n ? 'got' : '') + '"><b>' + (n ? t.name : '？？？') + '</b><small>' + t.hint + (n ? '　×' + n : '') + '</small></div>';
      }).join('') + '</div>' + btn('title', 'タイトルへ', 'gray'));
  }
  function colors() {
    var cur = FM.Storage.data.colors;
    function row(who) {
      return '<h3 class="who' + who + '">' + (who === 0 ? '前田' : '後藤') + '</h3><div class="colors">' + FM.Progress.COLORS.map(function (c, i) {
        var open = FM.Progress.colorOpen(i);
        return '<button type="button" ' + (open ? 'data-action="color" data-who="' + who + '" data-c="' + i + '"' : 'disabled') + ' class="' + (cur[who] === i ? 'on' : '') + '">' +
          '<span class="swatch" style="background:' + c.body + ';border-color:' + c.band + '"></span>' + (open ? c.name : FM.Progress.colorNeedText(i)) + '</button>';
      }).join('') + '</div>';
    }
    return panel('<h2 class="ch-name">作業着</h2>' + row(0) + row(1) + btn('title', 'タイトルへ', 'gray'));
  }
  function pairs(msg) {
    var d = FM.Storage.data;
    var html = '<h2 class="ch-name">ペアを選ぶ</h2><p class="tag">3〜4人なら2人ずつ交代で。現場ごとにペア別の記録が残ります（最大8組）</p><div class="pair-list">' +
      '<button type="button" data-action="pair-pick" data-i="-1" class="' + (d.pairIndex < 0 ? 'on' : '') + '">前田＆後藤（記録なし）</button>';
    d.pairs.forEach(function (p, i) {
      html += '<span><button type="button" data-action="pair-pick" data-i="' + i + '" class="' + (d.pairIndex === i ? 'on' : '') + '">' + esc(p.a) + '＆' + esc(p.b) + '</button>' +
        '<button type="button" class="del" data-action="pair-del" data-i="' + i + '" aria-label="このペアを消す">×</button></span>';
    });
    html += '</div>' + (d.pairs.length < 8 ? '<div class="pair-add"><input id="pairA" maxlength="8" placeholder="1人目の名前" aria-label="1人目の名前"> ＆ <input id="pairB" maxlength="8" placeholder="2人目の名前" aria-label="2人目の名前">' + btn('pair-add', '登録', 'sub') + '</div>' : '') +
      (msg ? '<p class="note">' + msg + '</p>' : '');
    return panel(html + btn('title', 'タイトルへ', 'gray'));
  }

  // ---------------------------------------------------------------
  // 紙芝居
  // ---------------------------------------------------------------
  function story(ch) {
    var p = FM.Story.PAPER[ch], head = ch === 'end' ? 'エンディング' : '第' + ch + '章　' + FM.CHAPTERS[ch - 1].name;
    var pic = function (k) { return '<canvas class="koma-art" width="320" height="150" data-art="koma:' + ch + ':' + k + '"></canvas>'; };   // 絵は render-scene.js の paintArt
    return '<div class="story" data-action="story-next"><h2>' + head + '</h2><div class="koma"><div>' + pic(0) + '<span>' + p[0] + '</span></div><div class="k2">' + pic(1) + '<span>' + p[1] + '</span></div></div><p>タップ / Space で進む</p></div>';
  }

  // ---------------------------------------------------------------
  // 一時停止・確認
  // ---------------------------------------------------------------
  // 新しいルールの札。r = Rules.info の値、fromPause = 一時停止から見ている
  function rule(r, fromPause) {
    return '<div class="story rule"><h2>' + (fromPause ? '' : '<span class="new">NEW</span>') + r.title + '</h2>' +
      '<canvas class="rule-art" width="1280" height="440" data-rule="' + r.art + '"></canvas>' +
      '<div class="rule-text">' + r.lines.map(function (l) { return '<div>' + l + '</div>'; }).join('') + '</div>' +
      (r.key ? '<div class="rule-key">' + r.key + '</div>' : '') +
      btn('rule-next', fromPause ? 'もどる' : 'はじめる！') + '</div>';
  }
  function pause(soundLabel, hasRule) {
    return panel('<h2 class="ch-name">一時停止</h2>' + btn('resume', 'つづける') + btn('confirm-restart', 'やり直す', 'sub') + (hasRule ? btn('rule', 'この現場のルール', 'gray') : '') + btn('select', '現場一覧へ', 'gray') + btn('mute', soundLabel, 'gray'), 'max-width:420px');
  }
  function confirmRestart() {
    return panel('<h2 class="ch-name">本当にやり直す？</h2><div class="btn-row">' + btn('restart', 'やり直す') + btn('resume', 'やめる', 'gray') + '</div>', 'max-width:420px');
  }
  // 証拠映像の上に重ねる帯
  function clip(isHighlight) {
    return '<div class="clip" data-action="clip-skip"><span>' + (isHighlight ? '本日のハイライト' : '証拠映像　×0.5') + '</span><small>タップ / Space で飛ばす</small></div>';
  }

  // ---------------------------------------------------------------
  // 請求書。o = { inv, level, world, mode, names, hasNext, cmp（自己ベスト比較）, special, sound(秒, 音名) }
  // ---------------------------------------------------------------
  // sum … 背の低い画面だけで出す、★と手取り（請求書の下に隠れるため）
  function sideButtons(o, sum) {
    return '<div class="side">' + (sum ? '<div class="sum">' + sum + '</div>' : '') + btn('restart', 'もう1回<small>Space / Enter / R</small>') +
      (o.hasNext ? btn('next', '次の現場へ<small>N</small>', 'sub') : '') + btn('select', '現場一覧<small>Esc</small>', 'gray') + '</div>';
  }
  function faceArt(c, mood) { return '<canvas class="face-art" width="112" height="112" data-art="face:' + c.id + ':' + mood + '"></canvas>'; }
  function evidenceAttr(l) { return l.evidence ? 'data-action="evidence" data-step="' + l.evidence.step + '" data-key="' + l.key + '"' : ''; }

  function resultFail(o) {
    var c = FM.Story.clientOf(o.level), inv = o.inv;
    var rows = inv.lines.map(function (l) {
      return '<tr class="minus' + (l.evidence ? ' ev' : '') + '" ' + evidenceAttr(l) + '><td>' + l.label + (l.evidence ? ' <span class="lens">証拠</span>' : '') + '</td><td class="amt">−' + yen(l.amount) + '</td></tr>';
    }).join('');
    return '<div class="invoice-wrap"><div class="invoice"><h2>作業中止のお知らせ</h2><div class="sub">現場' + o.level.id + '「' + o.level.name + '」</div>' +
      '<p class="fail-title">時間切れ…</p><p class="center">' + faceArt(c, 3) + '<br>' + c.name + '「' + pick(c.fail) + '」<br>' + (o.level.chapter === 5 ? '荷物は家に残ったまま、トラックは帰りました。' : 'トラックは荷物を積んだまま帰りました。') + '</p>' +
      (rows ? '<div class="sub">それまでに付けたキズ</div><table>' + rows + '</table>' : '') + '</div>' + sideButtons(o) + '</div>';
  }

  function result(o) {
    var inv = o.inv, lv = o.level, c = FM.Story.clientOf(lv), rows = [], delay = 0.5, STEP = 0.15, BIG = 5000;
    var mark = function (on) { return on ? '<em class="up">更新</em>' : ''; };
    function anim(d) { return 'style="animation-delay:' + d.toFixed(2) + 's"'; }
    function row(label, amount, cls, attrs) {
      var big = /bigline/.test(cls || '');
      rows.push('<tr class="row ' + (cls || '') + '" ' + anim(delay) + ' ' + (attrs || '') + '><td>' + label + '</td><td class="amt">' + amount + '<i class="hanko" style="animation-delay:' + (delay + 0.06).toFixed(2) + 's">' + (big ? '高' : '印') + '</i></td></tr>');
      o.sound(delay + 0.06, big ? 'stampBig' : 'stamp');
      delay += STEP;
    }
    row('基本報酬', yen(inv.basePay));
    row('早さボーナス（残り' + Math.floor(o.world.timeLeft) + '秒）', '+' + yen(inv.timeBonus));
    inv.lines.forEach(function (l) {
      var qty = l.unit === 'px' || l.unit === '%' ? l.qty + l.unit : '×' + l.qty;
      row(l.label + '　' + qty + (l.evidence ? ' <span class="lens">証拠</span>' : ''), '−' + yen(l.amount), 'minus' + (l.evidence ? ' ev' : '') + (l.amount >= BIG ? ' bigline' : ''), evidenceAttr(l));
    });
    delay += 0.15;
    row('手取り' + mark(o.cmp.pay), yen(inv.total), 'total' + (inv.total < 0 ? ' red' : ''));
    var sd = delay + 0.1, stars = '';
    for (var i = 0; i < 3; i++) {
      var on = i < inv.stars;
      stars += '<span class="row' + (on ? ' on' : '') + '" ' + anim(sd + i * 0.25) + '>★</span>';
      if (on) o.sound(sd + i * 0.25, 'star');
    }
    var td = sd + 0.9;
    o.sound(td, 'stamp');
    var b0 = inv.blame[0], b1 = inv.blame[1], bt = b0 + b1, n0 = esc(o.names[0]), n1 = esc(o.names[1]);
    var crown = ' <b class="mvp">えらい</b>';
    var blame = '<div class="blame row" ' + anim(td + 0.2) + '>責任の内訳' + (bt > 0
      ? '<div class="names"><span class="n0">' + n0 + ' ' + yen(b0) + (b0 < b1 ? crown : '') + '</span><span class="n1">' + n1 + ' ' + yen(b1) + (b1 < b0 ? crown : '') + '</span></div>' +
        '<div class="bar"><div class="b1" style="width:' + (b0 / bt * 100).toFixed(1) + '%"></div><div class="b2" style="width:' + (b1 / bt * 100).toFixed(1) + '%"></div></div>'
      : '<div class="names"><span>修理代なし！ふたりとも完璧</span></div>') + '</div>';
    var hints = [];
    if (inv.nextHint) hints.push(inv.nextHint.text);
    if (o.cmp.payGap !== null && o.cmp.payGap > 0) hints.push('手取りの自己ベストまで あと ' + yen(o.cmp.payGap));
    if (o.special) hints.push('特別称号「' + FM.Billing.SPECIAL_TITLE + '」をもらった！');
    var hint = hints.length ? '<div class="hint row" ' + anim(td + 0.35) + '>' + hints.join('<br>') + '</div>' : '';
    var akaji = '';
    if (inv.total < 0) { akaji = '<div class="stamp akaji" ' + anim(td + 0.5) + '>赤字</div>'; o.sound(td + 0.5, 'redStamp'); }
    var best = '';
    var ups = [];
    if (o.cmp.time) ups.push('最速'); if (o.cmp.repair) ups.push('最少修理代'); if (o.cmp.stars) ups.push('★');
    // 「自己ベスト！」は手取りの更新だけ。ほかの更新は小さい判子
    if (o.cmp.pay) best = '<div class="stamp best" ' + anim(td + 0.15) + '>自己ベスト！</div>';
    else if (ups.length) best = '<div class="stamp best small" ' + anim(td + 0.15) + '>' + ups[0] + '更新</div>';
    if (o.cmp.any) o.sound(td + 0.15, 'best');
    var mood = FM.Billing.clientMood(o.world);
    var sum = '<div class="stars">' + stars + '</div><div class="row' + (inv.total < 0 ? ' red' : '') + '" ' + anim(delay) + '>手取り ' + yen(inv.total) + '</div>';
    return '<div class="invoice-wrap"><div class="invoice"><h2>御請求書</h2>' +
      '<div class="sub">現場' + lv.id + '「' + lv.name + '」　' + c.sama + ' → えっさほいさ運送　' + inv.time.toFixed(1) + '秒' + (ups.length ? ' <em class="up">' + ups.join('・') + ' 更新</em>' : '') + '</div>' +
      '<table>' + rows.join('') + '</table><div class="stars">' + stars + '</div>' +
      '<div class="sub">★2：手取り ' + yen(Math.ceil(inv.basePay * FM.P.STAR2_RATIO)) + ' 以上　★3：' + (Math.round(inv.star3Time * 10) / 10) + '秒以内・修理代 ' + yen(inv.repairLimit) + ' 以下</div>' +
      '<div class="stamp-area"><div class="stamp title" ' + anim(td) + '>' + inv.title + '</div>' + best + '</div>' + blame + hint +
      '<div class="client-say row" ' + anim(td + 0.4) + '>' + faceArt(c, mood) + '<span>' + c.name + '<br><b>「' + c.result[mood].replace(/^「|」$/g, '') + '」</b></span></div>' + akaji +
      '</div>' + sideButtons(o, sum) + '</div>';
  }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  FM.Screens = {
    title: title, select: select, pairRank: pairRank, titles: titles, colors: colors, pairs: pairs, story: story,
    rule: rule, pause: pause, confirmRestart: confirmRestart, clip: clip, result: result, resultFail: resultFail, MODE_NAME: MODE_NAME
  };
})();
