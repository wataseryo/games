/* ゲームポータル 一覧描画
 *
 * 設計: 表示されるゲームの文言（タイトル・説明・人数など）は
 *       すべて games.json から来る。このファイルにゲーム固有の
 *       文字列を書かないこと。ゲームを増やすときに触るのは
 *       games.json だけで済む状態を保つ。
 *
 *       配色・絵文字は id（またはタイトル）のハッシュから機械的に決めている。
 *       どのゲームにも当てはまる汎用の飾りなので、ゲーム固有の情報ではない。
 */
(function () {
  'use strict';

  var DEFINITION_FILE = 'games.json';

  /* 新着バッジを出す日数（released から何日間を「新着」とみなすか） */
  var NEW_DAYS = 45;

  /* サムネイル代わりの汎用絵文字。id のハッシュで機械的に選ぶ。 */
  var ART_EMOJI = ['🎮', '🕹️', '🚀', '🎯', '👾', '🎲', '🏆', '⚡', '🧩', '🌈', '🔥', '💎'];

  /* カードの色。何枚並んでもうるさくならないよう、相性のよい8色だけを巡回させる。 */
  var HUES = [348, 18, 42, 96, 152, 190, 224, 272];

  var listEl = document.getElementById('game-list');
  var statusEl = document.getElementById('status');
  var countEl = document.getElementById('count');

  function setStatus(message, isError) {
    if (!message) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      return;
    }
    statusEl.hidden = false;
    statusEl.textContent = message;
    statusEl.classList.toggle('is-error', !!isError);
  }

  /* id から安定したハッシュを作る（サムネイル無しでもカードが寂しくならないように） */
  function hashOf(id) {
    var h = 0;
    for (var i = 0; i < id.length; i++) {
      h = (h * 31 + id.charCodeAt(i)) % 100003;
    }
    return h;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function chip(text, extraClass, icon) {
    var li = el('li', 'chip' + (extraClass ? ' ' + extraClass : ''));
    if (icon) {
      var ic = el('span', 'chip-icon', icon);
      ic.setAttribute('aria-hidden', 'true');
      li.appendChild(ic);
    }
    li.appendChild(document.createTextNode(text));
    return li;
  }

  /* released が最近なら true。日付が無い／読めないときは false。 */
  function isNew(released) {
    if (!released) return false;
    var t = Date.parse(released);
    if (isNaN(t)) return false;
    var days = (Date.now() - t) / 86400000;
    return days >= 0 && days <= NEW_DAYS;
  }

  /* 候補リストから1つ選ぶ。ハッシュで決めるが、すでに使った番号は避ける
     （同じ色・同じ絵文字が並ぶと一覧のリズムが崩れるため）。 */
  function pickIndex(hash, length, used) {
    var i = hash % length;
    for (var n = 0; n < length && used.indexOf(i) !== -1; n++) {
      i = (i + 1) % length;
    }
    return i;
  }

  function buildCard(game, index, usedHues, usedEmoji) {
    var hash = hashOf(game.id || game.title);

    /* 色と絵文字は id から決まるので、並び順が変わっても各ゲームの印象は保たれる。 */
    var hueIndex = pickIndex(hash, HUES.length, usedHues);
    var emojiIndex = pickIndex(hash, ART_EMOJI.length, usedEmoji);

    var item = el('li', 'game-item');
    item.dataset.hueIndex = hueIndex;
    item.dataset.emojiIndex = emojiIndex;
    item.style.setProperty('--hue', HUES[hueIndex]);
    item.style.setProperty('--i', Math.min(index, 11));

    var card = el('a', 'game-card');
    card.href = game.play;
    card.setAttribute('data-game-id', game.id || '');
    card.setAttribute('data-type', game.type || '');
    if (game.type === 'external') {
      card.rel = 'noopener';
    }

    /* --- サムネイル代わりの絵文字パネル --- */
    var art = el('div', 'game-art');
    art.setAttribute('aria-hidden', 'true');
    art.appendChild(el('span', 'game-art-emoji', ART_EMOJI[emojiIndex]));
    card.appendChild(art);

    /* --- 本文 --- */
    var body = el('div', 'game-body');

    var badges = el('ul', 'game-badges');
    if (isNew(game.released)) badges.appendChild(chip('NEW', 'badge-new', '✨'));
    if (game.online) badges.appendChild(chip('オンライン対応', 'badge-online', '🌐'));
    if (badges.childNodes.length) body.appendChild(badges);

    body.appendChild(el('h2', 'game-title', game.title));

    if (game.description) {
      body.appendChild(el('p', 'game-desc', game.description));
    }

    var meta = el('ul', 'game-meta');
    if (game.players) meta.appendChild(chip(game.players, null, '👥'));
    if (!game.online) meta.appendChild(chip('ローカル専用', null, '🏠'));
    if (game.mobile) meta.appendChild(chip(game.mobile, null, '📱'));
    if (game.playtime) meta.appendChild(chip(game.playtime, null, '⏱️'));
    if (game.type === 'external') meta.appendChild(chip('別サイトで公開', null, '🔗'));
    if (meta.childNodes.length) body.appendChild(meta);

    if (Array.isArray(game.tags) && game.tags.length) {
      var tags = el('ul', 'game-tags');
      game.tags.forEach(function (tag) {
        if (tag) tags.appendChild(el('li', 'tag', '#' + tag));
      });
      if (tags.childNodes.length) body.appendChild(tags);
    }

    if (game.controls) {
      var controls = el('p', 'game-controls');
      var ctrlIcon = el('span', 'game-controls-icon', '🎮');
      ctrlIcon.setAttribute('aria-hidden', 'true');
      controls.appendChild(ctrlIcon);
      controls.appendChild(document.createTextNode(game.controls));
      body.appendChild(controls);
    }

    var cta = el('span', 'game-cta');
    cta.appendChild(document.createTextNode('あそぶ'));
    var arrow = el('span', 'arrow', '▶');
    arrow.setAttribute('aria-hidden', 'true');
    cta.appendChild(arrow);
    body.appendChild(cta);

    card.appendChild(body);
    item.appendChild(card);
    return item;
  }

  function setCount(n) {
    if (!countEl) return;
    if (!n) {
      countEl.hidden = true;
      return;
    }
    countEl.hidden = false;
    countEl.textContent = 'ぜんぶで ' + n + ' 本';
  }

  function render(games) {
    listEl.textContent = '';

    var shown = 0;
    var skipped = 0;
    var usedHues = [];
    var usedEmoji = [];

    games.forEach(function (game, index) {
      if (!game || !game.title || !game.play) {
        skipped++;
        console.warn('[portal] 必須項目(title / play)が無いエントリをスキップしました: index ' + index, game);
        return;
      }
      var card = buildCard(game, shown, usedHues, usedEmoji);
      usedHues.push(Number(card.dataset.hueIndex));
      usedEmoji.push(Number(card.dataset.emojiIndex));
      /* 一巡したら候補を解放する（直前の1つだけは残して連続を避ける） */
      if (usedHues.length >= HUES.length) usedHues = usedHues.slice(-1);
      if (usedEmoji.length >= ART_EMOJI.length) usedEmoji = usedEmoji.slice(-1);
      listEl.appendChild(card);
      shown++;
    });

    setCount(shown);

    if (shown === 0) {
      setStatus('掲載中のゲームがありません。' + DEFINITION_FILE + ' にエントリを追加してください。', true);
      return;
    }
    if (skipped > 0) {
      setStatus(DEFINITION_FILE + ' に必須項目(title / play)が欠けたエントリが ' + skipped + ' 件あり、表示していません。', true);
      return;
    }
    setStatus(null);
  }

  fetch(DEFINITION_FILE, { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) {
        throw new Error(DEFINITION_FILE + ' の取得に失敗しました (HTTP ' + res.status + ')');
      }
      return res.json();
    })
    .then(function (data) {
      var games = Array.isArray(data) ? data : (data && Array.isArray(data.games) ? data.games : null);
      if (!games) {
        throw new Error(DEFINITION_FILE + ' の中身が配列ではありません');
      }
      render(games);
    })
    .catch(function (err) {
      console.error('[portal]', err);
      var hint = location.protocol === 'file:'
        ? 'ファイルを直接開くと読み込めません。ローカルで確認する場合は `python3 -m http.server` などでサーバー経由で開いてください。'
        : DEFINITION_FILE + ' の内容（JSONの書式）を確認してください。';
      setStatus('ゲーム一覧を読み込めませんでした: ' + err.message + ' / ' + hint, true);
    });
})();
