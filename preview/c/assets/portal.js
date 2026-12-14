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

  /* 8bitらしく色数を絞ったパレット。並び順で循環させるので、
     カードが増えても隣同士が同じ色にならない。 */
  var HUES = [352, 28, 48, 96, 142, 188, 218, 272];

  /* 1カードに出すタグの最大数（多すぎるとタイルの高さが揃わない） */
  var MAX_TAGS = 4;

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

  function setCount(shown) {
    if (!countEl) return;
    countEl.textContent = shown > 0
      ? shown + (shown === 1 ? ' STAGE' : ' STAGES')
      : '';
  }

  /* 2桁のステージ番号（01, 02, ... ） */
  function stageNo(index) {
    var n = index + 1;
    return n < 10 ? '0' + n : String(n);
  }

  /* タイトルの1文字目をドット絵タイルの絵柄として使う */
  function glyphOf(title) {
    var chars = Array.from ? Array.from(String(title)) : String(title).split('');
    return chars.length ? chars[0] : '?';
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

  function buildArt(game, index) {
    var art = el('div', 'card-art');
    art.setAttribute('aria-hidden', 'true');
    art.appendChild(el('span', 'card-glyph', glyphOf(game.title)));
    art.appendChild(el('span', 'card-stage', 'STAGE ' + stageNo(index)));
    if (game.type === 'external') {
      art.appendChild(el('span', 'card-ext', 'EXT'));
    }
    if (game.released) {
      art.appendChild(el('span', 'card-date', String(game.released)));
    }
    return art;
  }

  function buildBody(game) {
    var body = el('div', 'card-body');

    body.appendChild(el('h3', 'game-title', game.title));

    if (game.description) {
      body.appendChild(el('p', 'game-desc', game.description));
    }

    var meta = el('ul', 'game-meta');
    if (game.players) meta.appendChild(chip(game.players));
    meta.appendChild(game.online
      ? chip('オンライン対応', 'chip-online')
      : chip('ローカル専用', 'chip-local'));
    if (game.mobile) meta.appendChild(chip(game.mobile));
    if (game.playtime) meta.appendChild(chip(game.playtime));
    body.appendChild(meta);

    if (game.controls) {
      var spec = el('p', 'game-spec');
      spec.appendChild(el('span', 'spec-label', 'CONTROL'));
      spec.appendChild(el('span', 'spec-value', game.controls));
      spec.title = game.controls;
      body.appendChild(spec);
    }

    if (Array.isArray(game.tags) && game.tags.length) {
      var tags = el('ul', 'game-tags');
      game.tags.slice(0, MAX_TAGS).forEach(function (tag) {
        tags.appendChild(el('li', null, '#' + tag));
      });
      body.appendChild(tags);
    }

    return body;
  }

  function buildFoot() {
    var foot = el('div', 'card-foot');
    var cta = el('p', 'game-cta');
    var arrow = el('span', 'arrow', '▶');
    arrow.setAttribute('aria-hidden', 'true');
    cta.appendChild(arrow);
    cta.appendChild(document.createTextNode('PLAY'));
    foot.appendChild(cta);
    return foot;
  }

  function buildCard(game, index) {
    var item = document.createElement('li');

    var card = document.createElement('a');
    card.className = 'game-card';
    card.href = game.play;
    card.style.setProperty('--hue', HUES[index % HUES.length]);
    card.setAttribute('data-game-id', game.id || '');
    card.setAttribute('data-type', game.type || '');
    if (game.type === 'external') {
      card.rel = 'noopener';
    }

    card.appendChild(buildArt(game, index));
    card.appendChild(buildBody(game));
    card.appendChild(buildFoot());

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
      listEl.appendChild(buildCard(game, shown));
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
