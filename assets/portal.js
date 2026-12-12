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

  var listEl = document.getElementById('game-list');
  var statusEl = document.getElementById('status');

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

  /* id から安定した色相を作る（サムネイル無しでもカードが寂しくならないように） */
  function hueOf(id) {
    var h = 0;
    for (var i = 0; i < id.length; i++) {
      h = (h * 31 + id.charCodeAt(i)) % 360;
    }
    return h;
  }

  function chip(text, extraClass) {
    var li = document.createElement('li');
    li.className = 'chip' + (extraClass ? ' ' + extraClass : '');
    li.textContent = text;
    return li;
  }

  function buildCard(game) {
    var item = document.createElement('li');

    var card = document.createElement('a');
    card.className = 'game-card';
    card.href = game.play;
    card.style.setProperty('--hue', hueOf(game.id || game.title));
    card.setAttribute('data-game-id', game.id || '');
    card.setAttribute('data-type', game.type || '');
    if (game.type === 'external') {
      card.rel = 'noopener';
    }

    var title = document.createElement('h2');
    title.className = 'game-title';
    title.textContent = game.title;
    card.appendChild(title);

    if (game.description) {
      var desc = document.createElement('p');
      desc.className = 'game-desc';
      desc.textContent = game.description;
      card.appendChild(desc);
    }

    var meta = document.createElement('ul');
    meta.className = 'game-meta';
    if (game.players) meta.appendChild(chip(game.players));
    meta.appendChild(game.online
      ? chip('オンライン対応', 'chip-online')
      : chip('ローカル専用', 'chip-local'));
    if (game.mobile) meta.appendChild(chip(game.mobile));
    card.appendChild(meta);

    var cta = document.createElement('p');
    cta.className = 'game-cta';
    cta.appendChild(document.createTextNode('あそぶ'));
    var arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    cta.appendChild(arrow);
    card.appendChild(cta);

    item.appendChild(card);
    return item;
  }

  function render(games) {
    listEl.textContent = '';

    var shown = 0;
    var skipped = 0;

    games.forEach(function (game, index) {
      if (!game || !game.title || !game.play) {
        skipped++;
        console.warn('[portal] 必須項目(title / play)が無いエントリをスキップしました: index ' + index, game);
        return;
      }
      listEl.appendChild(buildCard(game));
      shown++;
    });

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
