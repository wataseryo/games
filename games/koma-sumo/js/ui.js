/*
 * ui.js — HTML で重ねる画面（design.md 7章・12.7）
 * ここは「見た目の HTML を作る」だけ。ボタンを押したときの動きは main.js / online.js が data-action で受け取る。
 * 文字列に入れる値はすべて esc() を通す。
 */
(function (root) {
  'use strict';
  var KS = root.KomaSumo = root.KomaSumo || {};
  var C = KS.C, SD = KS.SaveData;

  var screenEl, toastEl, announceEl;
  var toastTimer = 0;

  function init() {
    screenEl = document.getElementById('screen');
    toastEl = document.getElementById('toast');
    announceEl = document.getElementById('announce');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function show(html, cls) {
    screenEl.className = 'screen' + (cls ? ' ' + cls : '');
    screenEl.innerHTML = html;
    screenEl.classList.remove('hidden');
    paintIcons();
  }
  function hide() { screenEl.className = 'screen hidden'; screenEl.innerHTML = ''; }
  function el() { return screenEl; }

  function toast(text, ms) {
    toastEl.textContent = text;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.add('hidden'); }, ms || 2200);
  }
  function announce(text) { announceEl.textContent = text; }

  // ---- コマの小さな絵（<canvas> を置いて、show の後で描く）----
  function icon(skinIdx, size, ring, spin) {
    return '<canvas class="koma-icon' + (spin ? ' spin' : '') + '" width="' + size * 2 + '" height="' + size * 2 +
      '" style="width:' + size + 'px;height:' + size + 'px" data-skin="' + skinIdx + '" data-ring="' + esc(ring || '') + '"></canvas>';
  }
  function randomIcon(size) {
    return '<span class="koma-random" style="width:' + size + 'px;height:' + size + 'px;line-height:' + size + 'px">？</span>';
  }
  var iconSpin = 0;
  function paintIcons(onlySpin) {
    var list = screenEl.querySelectorAll(onlySpin ? 'canvas.koma-icon.spin' : 'canvas.koma-icon');
    for (var i = 0; i < list.length; i++) {
      var c = list[i], sk = C.SKINS[+c.getAttribute('data-skin')] || C.SKINS[2];
      var c2d = c.getContext('2d');
      c2d.setTransform(1, 0, 0, 1, 0, 0);
      KS.Render.drawKomaIcon(c2d, sk, c.width, c.classList.contains('spin') ? iconSpin : 0.4, c.getAttribute('data-ring') || '');
    }
  }
  function tick(dtMs) {
    iconSpin += dtMs / 1000 * 4;
    if (!screenEl.classList.contains('hidden')) paintIcons(true);
  }

  function statBars(typeIdx) {
    var t = C.TYPES[typeIdx];
    var heavy = Math.round((t.mass - 0.9) / 0.25 * 5) + 1;
    var fast = Math.round((t.dashSpeed - 780) / 180 * 5) + 1;
    var rapid = Math.round((56 - t.cooldown) / 32 * 5) + 1;
    function bar(label, n) {
      var s = '';
      for (var i = 0; i < 5; i++) s += '<i class="' + (i < n ? 'on' : '') + '"></i>';
      return '<div class="stat"><span>' + label + '</span><span class="bar">' + s + '</span></div>';
    }
    return '<div class="stats">' + bar('重さ', clamp(heavy)) + bar('速さ', clamp(fast)) + bar('連発', clamp(rapid)) + '<div class="type-note">' + esc(t.note) + '</div></div>';
  }
  function clamp(n) { return Math.max(1, Math.min(5, n)); }

  // =====================================================================
  // タイトル
  // =====================================================================
  function title(m) {
    var onlineNote = '';
    var dis = '';
    if (m.online === 'failed') { dis = ' disabled-look'; onlineNote = '<div class="note">通信の準備ができませんでした（インターネット接続を確認してください）</div>'; }
    else if (m.online === 'unsupported') { dis = ' disabled-look'; onlineNote = '<div class="note">このブラウザではオンライン対戦が使えません</div>'; }
    return '<div class="title-wrap">' +
      '<div class="logo-row"><h1 class="logo"><span>ぶつかり</span><span>コマ相撲</span></h1><span class="seal" aria-hidden="true">卓上場所</span></div>' +
      '<div class="menu">' +
      '<button class="btn big menu-btn" data-action="solo">' + icon(2, 38, '', true) + '<span class="label">ひとりで<small>CPU と一番勝負</small></span></button>' +
      '<button class="btn big menu-btn" data-action="versus">' + icon(3, 38, '', true) + '<span class="label">ふたりで<small>同じ画面で対戦</small></span></button>' +
      '<button class="btn big menu-btn' + dis + '" data-action="online">' + icon(5, 38, '', true) + '<span class="label">オンライン<small>友達と部屋コードで</small></span></button>' + onlineNote +
      '<button class="btn big menu-btn" data-action="gauntlet">' + icon(0, 38, '', true) + '<span class="label">勝ち抜き<small>最高 ' + m.gauntletBest + '人抜き</small></span></button>' +
      '<div class="row small-row"><button class="btn small" data-action="records">記録・コマ図鑑</button>' +
      '<button class="btn small icon-btn" data-action="settings" aria-label="設定">⚙</button></div>' +
      '</div>' +
      '<div class="hint">押すと矢印の方へ突進！ 土俵から落ちたら負け</div>' +
      '</div>';
  }

  // =====================================================================
  // 難易度選択
  // =====================================================================
  function level(m) {
    var html = '<div class="card"><h2>あいての強さ</h2><div class="menu">';
    for (var i = 0; i < 3; i++) {
      var r = m.records.cpu[i];
      html += '<button class="btn big level-btn' + (i === m.last ? ' focus' : '') + '" data-action="level" data-level="' + i + '">' +
        icon(m.faces[i], 44) + '<span class="lv-name">' + esc(C.CPU_LEVEL_NAMES[i]) + '<small>（' + esc(C.CPU_LEVEL_NICK[i]) + '）</small></span>' +
        '<span class="lv-rec">' + r.wins + '勝 ' + r.losses + '敗</span></button>';
    }
    html += '</div><button class="btn" data-action="title">もどる</button></div>';
    return html;
  }

  // =====================================================================
  // 操作確認（ふたりで）
  // =====================================================================
  function check(m) {
    function half(p) {
      var keyTxt = m.touch ? 'ここをタップ' : ('<span class="key">' + (p === 0 ? 'A' : '→') + '</span> キーを押してね');
      return '<div class="half p' + (p + 1) + (m.ok[p] ? ' ok' : '') + '" data-half="' + p + '">' +
        '<div class="who" style="color:' + C.PLAYER_COLORS[p] + '">P' + (p + 1) + '</div>' +
        '<div class="check-koma' + (m.ok[p] ? ' dash' : '') + '">' + icon(m.skins[p], 64, C.PLAYER_COLORS[p]) + '</div>' +
        '<div class="check-msg">' + (m.ok[p] ? '<b class="okmark">OK！</b>' : keyTxt) + '</div>' +
        '<div class="sub">押すと矢印の方へ突進！</div></div>';
    }
    var head = m.touch ? '<div class="split-head">向かい合って持ってね</div>' : '';
    return '<div class="split">' + half(1) + head + half(0) + '</div>' +
      '<button class="btn small corner-back" data-action="title">もどる</button>';
  }

  // =====================================================================
  // コマ選び
  // model: { panels: [{ p, items:[skinIdx|-1], idx, decided, color, label, keyHelp, hold }], single, remote }
  // =====================================================================
  function select(m) {
    var html = m.single ? '<div class="select-single">' : '<div class="split">';
    if (m.remote) html += '<div class="remote-status">' + esc(m.remote) + '</div>';
    var order = m.single ? [0] : [1, 0];
    order.forEach(function (pi) {
      var pn = m.panels[pi];
      if (!pn) return;
      html += selectPanel(pn, m.single);
    });
    html += '</div><button class="btn small corner-back" data-action="selectBack">もどる</button>';
    return html;
  }
  function selectPanel(pn, single) {
    var cur = pn.items[pn.idx];
    var sk = cur >= 0 ? C.SKINS[cur] : null;
    var html = '<div class="half sel-panel p' + (pn.p + 1) + (pn.decided ? ' decided' : '') + '" data-half="' + pn.p + '">';
    if (!single) html += '<div class="who" style="color:' + pn.color + '">' + esc(pn.label) + '</div>';
    html += '<div class="sel-big">' + (sk ? icon(cur, 96, pn.color, true) : randomIcon(96)) + '</div>';
    html += '<div class="sel-name">' + (sk ? esc(sk.name) + '<small>（' + esc(C.TYPES[sk.type].name) + '）</small>' : 'おまかせ') + '</div>';
    html += sk ? statBars(sk.type) : '<div class="stats placeholder">どれかが選ばれます</div>';
    html += '<div class="sel-row">';
    for (var i = 0; i < pn.items.length; i++) {
      var it = pn.items[i];
      html += '<button class="sel-item' + (i === pn.idx ? ' on' : '') + '" data-action="pickItem" data-p="' + pn.p + '" data-i="' + i + '" aria-label="' +
        esc(it >= 0 ? C.SKINS[it].name : 'おまかせ') + '">' + (it >= 0 ? icon(it, 40) : randomIcon(40)) + '</button>';
    }
    html += '</div>';
    if (pn.decided) html += '<div class="decided-mark">決定！</div>';
    else html += '<button class="btn big decide-btn" data-action="decide" data-p="' + pn.p + '">決定<span class="hold-gauge" style="--hold:0"></span></button>';
    html += '<div class="sub key-help">' + esc(pn.keyHelp) + '</div>';
    html += '</div>';
    return html;
  }

  // =====================================================================
  // 勝ち抜き: 相手の紹介
  // =====================================================================
  function gauntletIntro(m) {
    return '<div class="card intro banzuke-card"><div class="intro-n">' + m.n + '人目</div><div class="vs">取組</div>' + icon(m.skin, 110, C.PLAYER_COLORS[1], true) +
      '<div class="intro-name">' + esc(m.name) + '</div><div class="sub">' + esc(C.TYPES[C.SKINS[m.skin].type].name) + 'タイプ ・ ' + esc(m.strength) + '</div>' +
      (m.n > 1 ? '<div class="sub">いま ' + (m.n - 1) + '人抜き（' + esc(SD.banzuke(m.n - 1)) + '）</div>' : '') + '</div>';
  }

  // =====================================================================
  // リザルト
  // m: { title, score, kimarite:[name], stats:[{label, dashes, hits, maxKnock, selfOuts, color}], extra:[文], buttons, split, ok:[b,b], waiting }
  // =====================================================================
  function result(m) {
    if (m.split) return resultSplit(m);
    // 中身はスクロールできる領域に、ボタン列は札の下に固定（背の低い画面でもボタンが必ず見える）
    var html = '<div class="card result">' + (m.happy ? confetti(16) : '') +
      '<div class="result-body scrollable">' + resultHead(m) + resultStats(m.stats) + resultExtra(m) + '</div>' +
      '<div class="menu result-actions">' + resultButtons(m) + '</div></div>';
    return html;
  }
  // CSS だけの紙吹雪（位置・色・速さを少しずつずらす。決まった並びなので毎回同じ見え方）
  var CONFETTI_COLORS = ['#e8553d', '#2f6fd6', '#f0c040', '#4c9a3a', '#f3a3bf', '#c8342a'];
  function confetti(n) {
    var html = '<div class="confetti" aria-hidden="true">';
    for (var i = 0; i < n; i++) {
      var x = (i * 37 + 11) % 100, d = ((i * 53) % 100) / 40, t = 2.2 + ((i * 29) % 10) / 10;
      html += '<i style="--x:' + x + '%;--d:-' + d.toFixed(2) + 's;--t:' + t.toFixed(1) + 's;--c:' + CONFETTI_COLORS[i % CONFETTI_COLORS.length] + '"></i>';
    }
    return html + '</div>';
  }
  function resultHead(m) {
    var html = '<div class="winner">' + (m.winnerSkin >= 0 ? icon(m.winnerSkin, 84, m.winnerColor, true) : '') + '</div>';
    html += '<h2 class="result-title">' + esc(m.title) + '</h2>';
    if (m.score) html += '<div class="score">' + esc(m.score) + '</div>';
    if (m.kimarite && m.kimarite.length) {
      html += '<ol class="kimarite-list">';
      m.kimarite.forEach(function (k) { html += '<li>' + esc(k) + '</li>'; });
      html += '</ol>';
    }
    return html;
  }
  function resultStats(stats) {
    if (!stats || !stats.length) return '';
    var html = '<div class="fun-stats">';
    stats.forEach(function (s) {
      html += '<div class="fun-col"><div class="who" style="color:' + s.color + '">' + esc(s.label) + '</div>' +
        '<div>突進 ' + s.dashes + '回</div><div>命中 ' + s.hits + '回</div><div>最大ふっとばし ' + s.maxKnock + 'u</div>' +
        '<div>勇み足 ' + s.selfOuts + '回</div></div>';
    });
    return html + '</div>';
  }
  function resultExtra(m) {
    var html = '';
    (m.extra || []).forEach(function (t) { html += '<div class="extra">' + esc(t) + '</div>'; });
    return html;
  }
  function resultButtons(m) {
    var html = '';
    (m.buttons || []).forEach(function (b) {
      html += '<button class="btn ' + (b.big ? 'big primary' : '') + '" data-action="' + b.action + '">' + esc(b.label) +
        (b.sub ? '<small>' + esc(b.sub) + '</small>' : '') + '</button>';
    });
    return html;
  }
  // ふたりで: 各自の半分に、各自の向きで
  function resultSplit(m) {
    function half(p) {
      var s = m.stats[p];
      var mine = m.winner === p;
      return '<div class="half p' + (p + 1) + (m.ok[p] ? ' ok' : '') + '" data-half="' + p + '">' +
        '<div class="who" style="color:' + s.color + '">' + esc(s.label) + (mine ? ' の優勝！' : '') + '</div>' +
        (mine ? icon(m.winnerSkin, 60, m.winnerColor, true) : '') +
        '<div class="score">' + esc(m.score) + '</div>' +
        '<div class="mini-stats">突進 ' + s.dashes + ' ・ 命中 ' + s.hits + ' ・ 最大 ' + s.maxKnock + 'u ・ 勇み足 ' + s.selfOuts + '</div>' +
        (m.extraBy && m.extraBy[p] ? '<div class="extra">' + esc(m.extraBy[p]) + '</div>' : '') +
        '<button class="btn big primary rematch-pad" data-action="rematchPad" data-p="' + p + '">' + (m.ok[p] ? 'OK！ あいてを待っています' : 'もう1回') +
        '<small>' + esc(m.keyHelp[p]) + '</small></button></div>';
    }
    var mid = '<div class="split-mid"><ol class="kimarite-list inline">' + (m.kimarite || []).map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ol>' +
      '<div class="row">' + resultButtons({ buttons: m.buttons }) + '</div></div>';
    return '<div class="split result-split">' + half(1) + mid + half(0) + '</div>';
  }

  // =====================================================================
  // 勝ち抜きの結果
  // =====================================================================
  function gauntletResult(m) {
    // 勝ち抜きの結果は必ず「負けて終わった」画面なので紙吹雪は出さない（新記録は NEW の札で祝う）
    var html = '<div class="card result">' + '<div class="result-body scrollable">' +
      '<div class="g-head"><div class="gauntlet-n">' + m.n + '<small>人抜き</small></div>' +
      '<div class="banzuke">' + esc(SD.banzuke(m.n)) + '</div></div>' +
      '<div class="best">最高記録 ' + m.best + '人抜き' + (m.isNew ? ' <b class="new">NEW</b>' : '') + '</div>';
    if (m.next) html += '<div class="extra">あと ' + m.next.need + '人で ' + esc(m.next.name) + '</div>';
    if (m.lastName) html += '<div class="extra">最後の相手: ' + esc(m.lastName) + '（' + esc(m.lastKimarite) + '）</div>';
    (m.unlocked || []).forEach(function (u) { html += '<div class="extra unlock">新しいコマ「' + esc(u) + '」が使えるようになった！</div>'; });
    html += '</div><div class="menu result-actions"><button class="btn big primary" data-action="gauntletAgain">もう1回<small>同じコマで1人目から</small></button>' +
      '<div class="row"><button class="btn" data-action="gauntletChange">コマを変える</button>' +
      '<button class="btn" data-action="title">タイトルへ</button></div></div></div>';
    return html;
  }

  // =====================================================================
  // ポーズ
  // =====================================================================
  function pause(m) {
    if (m.online) {
      return '<div class="card"><h2>部屋を出る？</h2><div class="sub">試合は止まりません</div><div class="menu">' +
        '<button class="btn big primary" data-action="resume">つづける</button>' +
        '<button class="btn" data-action="onlineLeave">部屋を出る</button></div></div>';
    }
    if (m.split) {
      // ふたりで（スマホ1台）: 上下それぞれ自分の向きで読める札を2枚（上の札は CSS で 180° 回す）
      var half = function (p) {
        return '<div class="half p' + (p + 1) + '"><h2 class="pause-h">ひと休み</h2><div class="menu pause-menu">' +
          '<button class="btn big primary" data-action="resume">つづける</button>' +
          '<div class="row"><button class="btn" data-action="restart">最初から</button>' +
          '<button class="btn" data-action="title">タイトルへ</button></div></div></div>';
      };
      return '<div class="split pause-split">' + half(1) + half(0) + '</div>';
    }
    return '<div class="card"><h2>ひと休み</h2><div class="menu">' +
      '<button class="btn big primary" data-action="resume">つづける</button>' +
      '<button class="btn" data-action="restart">最初から</button>' +
      '<button class="btn" data-action="title">タイトルへ</button></div></div>';
  }

  // =====================================================================
  // 記録・コマ図鑑
  // =====================================================================
  function records(m) {
    var r = m.records;
    var html = '<div class="card scrollable records"><h2>記録</h2><table class="rec">' +
      '<tr><th>勝ち抜き最高</th><td>' + r.gauntletBest + '人抜き（' + esc(SD.banzuke(r.gauntletBest)) + '）</td></tr>';
    for (var i = 0; i < 3; i++) {
      var c = r.cpu[i];
      html += '<tr><th>CPU ' + esc(C.CPU_LEVEL_NAMES[i]) + '</th><td>' + c.wins + '勝 ' + c.losses + '敗（最高 ' + c.bestStreak + '連勝）</td></tr>';
    }
    html += '<tr><th>ふたりで</th><td>' + r.versusMatches + '試合</td></tr>' +
      '<tr><th>オンライン</th><td>' + r.online.wins + '勝 ' + r.online.losses + '敗</td></tr>' +
      '<tr><th>勇み足</th><td>通算 ' + r.selfOuts + '回</td></tr></table>';
    html += '<h2>コマ図鑑</h2><div class="zukan">';
    C.SKINS.forEach(function (sk, idx) {
      var open = !sk.unlock || m.unlocks.indexOf(sk.id) >= 0;
      html += '<div class="zukan-item' + (open ? '' : ' locked') + '">' + (open ? icon(idx, 52) : '<span class="silhouette"></span>') +
        '<div class="zk-name">' + (open ? esc(sk.name) : '？？？') + '</div>' +
        '<div class="sub">' + (open ? esc(C.TYPES[sk.type].name) : esc(sk.unlock.text)) + '</div></div>';
    });
    html += '</div><button class="btn" data-action="title">もどる</button></div>';
    return html;
  }

  // =====================================================================
  // 設定
  // =====================================================================
  function settings(m) {
    var s = m.settings;
    function opt(key, values, labels) {
      var h = '<div class="opts">';
      values.forEach(function (v, i) {
        h += '<button class="opt' + (s[key] === v ? ' on' : '') + '" data-action="setOpt" data-key="' + key + '" data-val="' + i + '">' + esc(labels[i]) + '</button>';
      });
      return h + '</div>';
    }
    return '<div class="card scrollable settings"><h2>設定</h2>' +
      '<div class="set-row"><span>ふたりでの本数</span>' + opt('roundsVersus', [1, 2, 3, 5], ['1本', '2本', '3本', '5本']) + '</div>' +
      '<div class="set-row"><span>ひとりでの本数</span>' + opt('roundsCpu', [1, 2, 3], ['1本', '2本', '3本']) + '</div>' +
      '<div class="set-row"><span>狙い補正</span>' + opt('aimAssist', [true, false], ['ON', 'OFF']) + '</div>' +
      '<div class="set-row"><span>気合いボーナス</span>' + opt('comeback', [true, false], ['ON', 'OFF']) + '</div>' +
      '<div class="set-row"><span>タイプの性能差</span>' + opt('typeDiff', [true, false], ['ON', 'OFF']) + '</div>' +
      '<div class="set-row"><span>音量</span>' + opt('volume', [0, 1, 2], ['小', '中', '大']) + '</div>' +
      '<div class="set-row"><span>音</span>' + opt('muted', [false, true], ['鳴らす', 'ミュート']) + '</div>' +
      '<div class="set-row"><span>BGM（お囃子）</span>' + opt('bgm', [true, false], ['ON', 'OFF']) + '</div>' +
      '<div class="set-row"><span>画面の揺れ</span>' + opt('shake', ['normal', 'weak'], ['ふつう', '弱い']) + '</div>' +
      '<div class="sub">オンラインの試合は 3本先取・狙い補正 ON・気合い ON・性能差 ON に固定です</div>' +
      '<button class="btn" data-action="title">もどる</button></div>';
  }

  // =====================================================================
  // オンライン（番付表・取組の札の見た目は artist が仕上げる）
  // =====================================================================
  function onlineEntry() {
    return '<div class="card banzuke-card"><h2>オンライン</h2><div class="menu">' +
      '<button class="btn big primary" data-action="onHost">部屋を作る</button>' +
      '<button class="btn big" data-action="onJoinInput">コードで入る</button>' +
      '<button class="btn" data-action="title">もどる</button></div>' +
      '<div class="sub">友達とつながらないときは、別の Wi-Fi やモバイル回線で試してね</div></div>';
  }
  function onlineHost(m) {
    if (!m.code) {
      return '<div class="card banzuke-card"><h2>部屋を作っています</h2><div class="spinner"></div><div class="sub">' + esc(m.status || 'サーバーに接続中…') + '</div>' +
        '<button class="btn" data-action="onCancel">やめる</button></div>';
    }
    return '<div class="card banzuke-card"><h2>部屋コード</h2><div class="room-code" id="roomCode">' + esc(KS.Codes.formatRoomCode(m.code)) + '</div>' +
      '<button class="btn big primary" data-action="onCopy">コピー</button>' +
      '<div class="waiting">友達を待っています<span class="dots"></span></div>' +
      (m.status ? '<div class="sub warn">' + esc(m.status) + '</div>' : '') +
      '<div class="sub">コードを LINE などで送ってね</div>' +
      '<button class="btn" data-action="onCancel">やめる</button></div>';
  }
  function onlineJoin(m) {
    return '<div class="card banzuke-card"><h2>コードで入る</h2>' +
      '<input id="codeInput" class="code-input" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="16" placeholder="K7Q-M2P" value="' + esc(m.value || '') + '">' +
      '<div class="err" id="codeErr">' + esc(m.error || '') + '</div>' +
      '<button class="btn big primary" id="joinBtn" data-action="onJoin"' + (m.ready ? '' : ' disabled') + '>入る</button>' +
      '<button class="btn" data-action="online">もどる</button></div>';
  }
  function onlineBusy(m) {
    return '<div class="card banzuke-card"><h2>' + esc(m.title) + '</h2><div class="spinner"></div><div class="sub">' + esc(m.text || '') + '</div>' +
      '<button class="btn" data-action="onCancel">やめる</button></div>';
  }
  function onlineMessage(m) {
    var html = '<div class="card banzuke-card"><h2>' + esc(m.title) + '</h2><div class="msg">' + esc(m.text) + '</div><div class="menu">';
    (m.buttons || []).forEach(function (b) { html += '<button class="btn' + (b.big ? ' big primary' : '') + '" data-action="' + b.action + '">' + esc(b.label) + '</button>'; });
    return html + '</div></div>';
  }

  KS.UI = {
    init: init, esc: esc, show: show, hide: hide, el: el, toast: toast, announce: announce, tick: tick, icon: icon,
    title: title, level: level, check: check, select: select, gauntletIntro: gauntletIntro, result: result,
    gauntletResult: gauntletResult, pause: pause, records: records, settings: settings,
    onlineEntry: onlineEntry, onlineHost: onlineHost, onlineJoin: onlineJoin, onlineBusy: onlineBusy, onlineMessage: onlineMessage
  };
})(typeof window !== 'undefined' ? window : globalThis);
