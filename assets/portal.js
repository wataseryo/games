/* ゲームポータル 一覧描画
 *
 * 設計: 表示されるゲームの文言（タイトル・説明・人数など）は
 *       すべて games.json から来る。このファイルにゲーム固有の
 *       文字列を書かないこと。ゲームを増やすときに触るのは
 *       games.json だけで済む状態を保つ。
 */
(function () {
  'use strict';

  var DEFINITION_FILE = 'games.json';

  /* ネオン管の色。id から安定して1つ選ぶので、
     カードが何枚並んでも色の並びは毎回同じになる。 */
  var NEON_HUES = [188, 316, 52, 266, 146, 212];

  var listEl = document.getElementById('game-list');
  var statusEl = document.getElementById('status');
  var countEl = document.getElementById('game-count');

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

  function setCount(n) {
    if (!countEl) return;
    countEl.textContent = n + (n === 1 ? ' TITLE' : ' TITLES');
  }

  /* id から安定した色相を1つ選ぶ。ただし直前3枚と同じ色になった場合だけ
     次の色にずらす（3列グリッドで隣・真上と同色が並ばないようにするため）。 */
  function pickHue(id, recent) {
    var h = 0;
    for (var i = 0; i < id.length; i++) {
      h = (h * 31 + id.charCodeAt(i)) % 4096;
    }
    var start = h % NEON_HUES.length;
    for (var k = 0; k < NEON_HUES.length; k++) {
      var hue = NEON_HUES[(start + k) % NEON_HUES.length];
      if (recent.indexOf(hue) === -1) return hue;
    }
    return NEON_HUES[start];
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function chip(text, extraClass) {
    return el('li', 'chip' + (extraClass ? ' ' + extraClass : ''), text);
  }

  function specRow(dl, label, value) {
    if (!value) return;
    dl.appendChild(el('dt', null, label));
    dl.appendChild(el('dd', null, value));
  }

  function buildBadge(index) {
    var badge = el('span', 'card-badge');
    badge.setAttribute('aria-hidden', 'true');
    badge.appendChild(el('span', 'card-hash', '#'));
    badge.appendChild(el('span', 'card-num', pad2(index + 1)));
    return badge;
  }

  function buildCard(game, index, hue) {
    var item = el('li', 'game-item');
    item.style.setProperty('--delay', Math.min(index, 11) * 0.05 + 's');

    var card = el('a', 'game-card');
    card.href = game.play;
    card.style.setProperty('--hue', hue);
    card.setAttribute('data-game-id', game.id || '');
    card.setAttribute('data-type', game.type || '');
    if (game.type === 'external') {
      card.rel = 'noopener';
    }

    card.appendChild(buildBadge(index));
    card.appendChild(el('h2', 'game-title', game.title));

    var body = el('div', 'card-body');

    if (game.description) {
      body.appendChild(el('p', 'game-desc', game.description));
    }

    var meta = el('ul', 'game-meta');
    if (game.players) meta.appendChild(chip(game.players));
    meta.appendChild(game.online
      ? chip('オンライン対応', 'chip-online')
      : chip('ローカル専用', 'chip-local'));
    if (game.mobile) meta.appendChild(chip(game.mobile, 'chip-mobile'));
    if (Array.isArray(game.tags)) {
      game.tags.forEach(function (tag) {
        if (tag) meta.appendChild(chip(String(tag), 'chip-tag'));
      });
    }
    body.appendChild(meta);

    var specs = el('dl', 'game-specs');
    specRow(specs, '操作', game.controls);
    specRow(specs, 'プレイ時間', game.playtime);
    specRow(specs, '公開日', game.released);
    if (specs.childNodes.length) body.appendChild(specs);

    card.appendChild(body);

    var cta = el('span', 'game-cta');
    cta.appendChild(document.createTextNode('あそぶ'));
    var arrow = el('span', 'arrow', '▶');
    arrow.setAttribute('aria-hidden', 'true');
    cta.appendChild(arrow);
    card.appendChild(cta);

    item.appendChild(card);
    return item;
  }

  function render(games) {
    listEl.textContent = '';

    var shown = 0;
    var skipped = 0;
    var recentHues = [];

    games.forEach(function (game, index) {
      if (!game || !game.title || !game.play) {
        skipped++;
        console.warn('[portal] 必須項目(title / play)が無いエントリをスキップしました: index ' + index, game);
        return;
      }
      var hue = pickHue(game.id || game.title, recentHues);
      recentHues.push(hue);
      if (recentHues.length > 3) recentHues.shift();

      listEl.appendChild(buildCard(game, shown, hue));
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
      if (countEl) countEl.textContent = 'ERROR';
      var hint = location.protocol === 'file:'
        ? 'ファイルを直接開くと読み込めません。ローカルで確認する場合は `python3 -m http.server` などでサーバー経由で開いてください。'
        : DEFINITION_FILE + ' の内容（JSONの書式）を確認してください。';
      setStatus('ゲーム一覧を読み込めませんでした: ' + err.message + ' / ' + hint, true);
    });
})();
