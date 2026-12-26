/* あそびば — ゲーム一覧の描画
 *
 * 設計のきまり:
 *   表示されるゲームの文言（タイトル・説明・人数・タグなど）は
 *   すべて games.json から来る。このファイルにゲーム固有の文字列を
 *   書かないこと。カテゴリも games.json の tags から自動生成するので、
 *   タグを足せば候補も勝手に増える。
 *
 * サムネイル:
 *   1) games[].thumb があればそれ
 *   2) 無ければ assets/thumbs/<id>.webp
 *   3) それも無ければ id から決まる色のグラデーション + タイトル頭文字
 */
(function () {
  'use strict';

  var DEFINITION_FILE = 'games.json';
  var THUMB_DIR = 'assets/thumbs/';
  var THUMB_EXT = '.webp';
  var ROW_LIMIT = 14;          /* 横スクロール行に並べる最大枚数 */
  var NEW_DAYS = 7;            /* 「NEW」を付ける公開日の新しさ（日）（長すぎると全部NEWになるので7日） */
  var NEW_LIMIT = 10;          /* 「新着」の棚に並べる最大枚数 */
  var LEAD_N = 3;              /* 棚の先頭何枚を、他の棚と重ならないようにするか */
  var MIN_TAG_GAMES = 2;       /* これより少ないゲームしかないタグはカテゴリに出さない（安全網） */

  /* タッチ端末（スマホ・タブレット）で開いているか。スマホで遊べるゲームを先に並べるのに使う */
  var PREFER_PHONE = !!(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches);

  var el = {
    status: document.getElementById('status'),
    shelves: document.getElementById('shelves'),
    rail: document.getElementById('cat-rail'),
    count: document.getElementById('game-count'),
    form: document.getElementById('search-form'),
    input: document.getElementById('search-input'),
    clear: document.getElementById('search-clear'),
    random: document.getElementById('btn-random'),
    sheet: document.getElementById('detail'),
    sheetHero: document.getElementById('sheet-hero'),
    sheetTitle: document.getElementById('sheet-title'),
    sheetDesc: document.getElementById('sheet-desc'),
    sheetTags: document.getElementById('sheet-tags'),
    sheetSpecs: document.getElementById('sheet-specs'),
    sheetPlay: document.getElementById('sheet-play'),
    sheetClose: document.getElementById('sheet-close')
  };

  var state = {
    games: [],      /* 正規化済みの全ゲーム */
    byId: {},
    tags: [],       /* [{name, count}] */
    tag: null,      /* 選択中のタグ（null = すべて） */
    q: '',          /* 検索語 */
    visible: []     /* いま表示されているゲーム */
  };

  var thumbState = {};  /* src -> 'ok' | 'bad'（404を何度も叩かないため） */

  /* ------------------------------------------------------- 小道具 */

  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function norm(value) {
    var s = String(value == null ? '' : value);
    if (s.normalize) s = s.normalize('NFKC');
    return s.toLowerCase();
  }

  /* FNV-1a。単純な加算ハッシュだと色が偏って似たタイルが並ぶので、
     よく散らばるものを使う。同じ id なら毎回同じ色になる。 */
  function hashHue(seed) {
    var s = String(seed || '');
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h % 360;
  }

  function firstChar(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return '?';
    return Array.from ? (Array.from(s)[0] || '?') : s.charAt(0);
  }

  function maxPlayers(text) {
    var s = norm(text);
    var found = s.match(/\d+/g);
    if (!found) return 1;
    var max = 1;
    for (var i = 0; i < found.length; i++) {
      var n = parseInt(found[i], 10);
      if (n > max) max = n;
    }
    return max;
  }

  function daysSince(dateText) {
    /* "YYYY-MM-DD" は Date.parse だと UTC 0時扱いになるので、端末の現地時刻の0時として読む */
    var t = /^\d{4}-\d{2}-\d{2}$/.test(String(dateText || ''))
      ? new Date(dateText + 'T00:00:00').getTime()
      : Date.parse(dateText);
    if (isNaN(t)) return Infinity;
    return (Date.now() - t) / 86400000;
  }

  function svg(paths, extra) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', (extra && extra.size) || 18);
    s.setAttribute('height', (extra && extra.size) || 18);
    s.setAttribute('fill', (extra && extra.fill) || 'none');
    s.setAttribute('stroke', (extra && extra.fill) ? 'none' : 'currentColor');
    s.setAttribute('stroke-width', String((extra && extra.width) || 2.2));
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    paths.forEach(function (d) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }

  /* games.json の mobile 欄が「PC…」「パソコン…」で始まるものはPC向けとみなす */
  function isPcOnly(text) { return /^(pc|パソコン)/.test(norm(text)); }

  /* タッチ端末では、スマホで遊べるゲームを先に（それぞれの中の順番は保つ） */
  function phoneFirst(arr) {
    if (!PREFER_PHONE) return arr;
    var phone = [], pc = [];
    arr.forEach(function (g) { (g.pcOnly ? pc : phone).push(g); });
    return phone.concat(pc);
  }

  /* ------------------------------------------------- データの正規化 */

  function normalizeGame(raw, index) {
    var id = String(raw.id || ('game-' + index));
    var tags = Array.isArray(raw.tags) ? raw.tags.filter(Boolean).map(String) : [];
    return {
      raw: raw,
      id: id,
      title: String(raw.title),
      description: raw.description ? String(raw.description) : '',
      type: raw.type ? String(raw.type) : '',
      play: String(raw.play),
      players: raw.players ? String(raw.players) : '',
      online: raw.online === true,
      controls: raw.controls ? String(raw.controls) : '',
      mobile: raw.mobile ? String(raw.mobile) : '',
      tags: tags,
      released: raw.released ? String(raw.released) : '',
      playtime: raw.playtime ? String(raw.playtime) : '',
      thumb: raw.thumb ? String(raw.thumb) : (raw.id ? THUMB_DIR + id + THUMB_EXT : ''),
      hue: hashHue(id),
      seats: maxPlayers(raw.players),
      pcOnly: isPcOnly(raw.mobile),
      isNew: daysSince(raw.released) <= NEW_DAYS,
      haystack: norm([raw.title, raw.description, tags.join(' '), raw.players, raw.playtime].join(' '))
    };
  }

  function collectTags(games) {
    var map = {};
    var order = [];
    games.forEach(function (game) {
      game.tags.forEach(function (tag) {
        if (!map[tag]) {
          /* カテゴリの色はタグごとに変えない（レールは2色のアクセントで統一する） */
          map[tag] = { name: tag, count: 0, order: order.length };
          order.push(tag);
        }
        map[tag].count++;
      });
    });
    return order.map(function (t) { return map[t]; }).filter(function (t) {
      return t.count >= MIN_TAG_GAMES;   /* 1本しかないカテゴリは出さない */
    }).sort(function (a, b) {
      return (b.count - a.count) || (a.order - b.order);
    });
  }

  /* ------------------------------------------------------ サムネイル */

  function buildShot(game, options) {
    var opts = options || {};
    var shot = node('span', 'shot');
    shot.style.setProperty('--h', game.hue);

    var fallback = node('span', 'shot-fallback');
    fallback.setAttribute('aria-hidden', 'true');
    fallback.appendChild(node('span', 'shot-initial', firstChar(game.title)));
    shot.appendChild(fallback);

    var src = game.thumb;
    if (src && thumbState[src] !== 'bad') {
      var img = node('img', 'shot-img');
      img.src = src;
      img.alt = '';
      img.loading = opts.eager ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.addEventListener('load', function () { thumbState[src] = 'ok'; });
      img.addEventListener('error', function () {
        thumbState[src] = 'bad';
        shot.classList.add('is-nothumb');
      });
      shot.appendChild(img);
    } else {
      shot.classList.add('is-nothumb');
    }

    if (!opts.plain) {
      var over = node('span', 'shot-over');
      over.setAttribute('aria-hidden', 'true');
      if (game.description) over.appendChild(node('p', 'shot-desc', game.description));
      var pill = node('span', 'play-pill');
      pill.appendChild(document.createTextNode('▶ あそぶ'));
      over.appendChild(pill);
      shot.appendChild(over);

      if (game.online) shot.appendChild(node('span', 'badge-online', 'ONLINE'));
      if (game.isNew) shot.appendChild(node('span', 'badge-new', 'NEW'));
      if (game.pcOnly) shot.appendChild(node('span', 'badge-pc', 'PC向け'));   /* スマホでは遊べない印 */
    }
    return shot;
  }

  /* ------------------------------------------------------- カード */

  function buildCard(game, index) {
    var card = node('li', 'card');
    card.style.setProperty('--delay', Math.min(index, 14) * 0.03 + 's');
    card.setAttribute('data-game-id', game.id);
    if (game.isNew) card.classList.add('has-new');

    var link = node('a', 'card-link');
    link.href = game.play;
    link.setAttribute('data-play', game.play);
    if (game.type === 'external') link.rel = 'noopener';

    link.appendChild(buildShot(game));
    link.appendChild(node('span', 'card-title', game.title));

    var subParts = [];
    if (game.players) subParts.push(game.players);
    if (game.playtime) subParts.push(game.playtime);
    link.appendChild(node('span', 'card-sub', subParts.join(' ・ ')));

    card.appendChild(link);

    var info = node('button', 'card-info');
    info.type = 'button';
    info.setAttribute('data-detail-id', game.id);
    info.setAttribute('aria-label', game.title + ' の詳細を見る');
    info.appendChild(svg(['M12 11v6', 'M12 7.6h.01', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'], { size: 15 }));
    card.appendChild(info);

    return card;
  }

  /* ------------------------------------------------------- 棚（行） */

  function buildShelf(def) {
    var shelf = node('section', 'shelf');
    shelf.setAttribute('data-shelf', def.key);

    var head = node('div', 'shelf-head');
    var h2 = node('h2', 'shelf-title', def.title);
    head.appendChild(h2);
    head.appendChild(node('span', 'shelf-count', String(def.items.length)));

    var list = node('ul', def.kind === 'row' ? 'row' : 'grid');
    def.items.forEach(function (game, i) {
      list.appendChild(buildCard(game, i));
    });

    if (def.kind === 'row') {
      var nav = node('div', 'shelf-nav');
      var prev = node('button', 'shelf-arrow');
      prev.type = 'button';
      prev.setAttribute('aria-label', def.title + ' を左へスクロール');
      prev.appendChild(svg(['m14.5 5-7 7 7 7'], { size: 16 }));
      var next = node('button', 'shelf-arrow');
      next.type = 'button';
      next.setAttribute('aria-label', def.title + ' を右へスクロール');
      next.appendChild(svg(['m9.5 5 7 7-7 7'], { size: 16 }));
      nav.appendChild(prev);
      nav.appendChild(next);
      head.appendChild(nav);

      wireRow(shelf, list, prev, next);
    }

    shelf.appendChild(head);
    shelf.appendChild(list);
    return shelf;
  }

  /* 「動きを減らす」設定のときは、JS側のスムーススクロールも止める */
  function scrollBehavior() {
    return (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      ? 'auto' : 'smooth';
  }

  function wireRow(shelf, list, prev, next) {
    function step() { return Math.max(160, Math.round(list.clientWidth * 0.8)); }
    prev.addEventListener('click', function () { list.scrollBy({ left: -step(), behavior: scrollBehavior() }); });
    next.addEventListener('click', function () { list.scrollBy({ left: step(), behavior: scrollBehavior() }); });

    function sync() {
      var overflow = list.scrollWidth - list.clientWidth;
      shelf.classList.toggle('has-overflow', overflow > 4);
      prev.disabled = list.scrollLeft <= 2;
      next.disabled = list.scrollLeft >= overflow - 2;
    }
    list.addEventListener('scroll', sync, { passive: true });
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(sync);
      ro.observe(list);
    } else {
      window.addEventListener('resize', sync);
    }
    requestAnimationFrame(sync);
  }

  /* --------------------------------------------------- 絞り込み処理 */

  function applyFilters() {
    var q = norm(state.q).replace(/\s+/g, '');
    return state.games.filter(function (game) {
      if (state.tag && game.tags.indexOf(state.tag) === -1) return false;
      if (q && game.haystack.replace(/\s+/g, '').indexOf(q) === -1) return false;
      return true;
    });
  }

  /* 棚の組み立て。games.json から機械的に導ける条件だけを使う。 */
  function shelvesFor(list, isDefaultView) {
    if (!isDefaultView) {
      var label = state.tag
        ? state.tag
        : '「' + state.q.trim() + '」の検索結果';
      return [{ key: 'result', title: label, items: list, kind: 'grid' }];
    }

    var defs = [];

    /* 棚ごとに先頭の数枚が同じゲームにならないよう、前の棚の先頭に出たものは後ろへ回す */
    var used = {};
    function lead(items) {
      var a = [], b = [];
      items.forEach(function (g) { (used[g.id] ? b : a).push(g); });
      var res = a.concat(b);
      res.slice(0, LEAD_N).forEach(function (g) { used[g.id] = true; });
      return res;
    }

    /* 公開日の新しい順（同じ日は一覧の順）→ タッチ端末ならスマホ向けを先に → 最大 NEW_LIMIT 枚 */
    var newest = lead(phoneFirst(list.slice().sort(function (a, b) {
      return (b.released || '').localeCompare(a.released || '');
    })).slice(0, NEW_LIMIT));
    if (newest.length) defs.push({ key: 'new', title: '新着', items: newest, kind: 'row' });

    var multi = lead(list.filter(function (g) { return g.seats >= 2; })).slice(0, ROW_LIMIT);
    if (multi.length) defs.push({ key: 'multi', title: 'ふたり以上で遊べる', items: multi, kind: 'row' });

    var online = lead(list.filter(function (g) { return g.online; })).slice(0, ROW_LIMIT);
    if (online.length) defs.push({ key: 'online', title: 'はなれていても遊べる', items: online, kind: 'row' });

    defs.push({ key: 'all', title: 'すべてのゲーム', items: list, kind: 'grid' });
    return defs;
  }

  function renderEmpty() {
    var box = node('div', 'empty');
    box.appendChild(node('p', 'empty-title', '見つかりませんでした'));
    box.appendChild(node('p', null, '検索語やカテゴリを変えてみてください。'));
    var reset = node('button', 'empty-reset', 'すべて表示');
    reset.type = 'button';
    reset.addEventListener('click', function () {
      state.q = '';
      state.tag = null;
      el.input.value = '';
      update();
    });
    box.appendChild(reset);
    el.shelves.appendChild(box);
  }

  function update() {
    var list = applyFilters();
    state.visible = list;

    var isDefaultView = !state.tag && !state.q.trim();
    el.shelves.textContent = '';
    el.clear.hidden = !state.q;

    if (!list.length) {
      renderEmpty();
    } else {
      shelvesFor(list, isDefaultView).forEach(function (def) {
        el.shelves.appendChild(buildShelf(def));
      });
    }

    Array.prototype.forEach.call(el.rail.querySelectorAll('.cat'), function (btn) {
      var active = (btn.getAttribute('data-tag') || '') === (state.tag || '');
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  /* ------------------------------------------------- カテゴリ（レール） */

  /* カテゴリの絵記号。
     カテゴリは games.json の tags から自動生成されるので、どんな語が来ても
     破綻しないよう「キーワードの正規表現 → 線画」の対応表で引く。
     どれにも当たらなければ GLYPH_OTHER（汎用の幾何グリフ）に落とす。
     ここに書いてよいのはカテゴリ（タグ）の一般名詞だけで、
     個々のゲームに固有の文言は書かない。 */

  var GLYPH_ALL = [
    'M4.4 4.4h5.8v5.8H4.4z', 'M13.8 4.4h5.8v5.8h-5.8z',
    'M4.4 13.8h5.8v5.8H4.4z', 'M13.8 13.8h5.8v5.8h-5.8z'
  ];

  /* 当てはまらないカテゴリ用の汎用グリフ（頭文字には戻さない） */
  var GLYPH_OTHER = [
    'M12 3 21 12l-9 9-9-9z',
    'M12 8.4 15.6 12 12 15.6 8.4 12z'
  ];

  /* 協力: 寄り添う2人（手前と奥） */
  var GLYPH_COOP = [
    'M9.2 11.4a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    'M3.6 19.6v-1a4.6 4.6 0 0 1 4.6-4.6h2a4.6 4.6 0 0 1 4.6 4.6v1',
    'M16.8 10.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8',
    'M16.1 14.1h.9a4 4 0 0 1 4 4v1'
  ];

  /* ◯人・マルチ: 同じ大きさの人が並ぶ */
  var GLYPH_PEOPLE = [
    'M7 10.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2',
    'M2.2 19.2v-1a4 4 0 0 1 4-4h1.6a4 4 0 0 1 4 4v1',
    'M17 10.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2',
    'M12.2 19.2v-1a4 4 0 0 1 4-4h1.6a4 4 0 0 1 4 4v1'
  ];

  var CAT_GLYPHS = [
    /* ひとり用は「◯人」より先に判定する */
    { re: /1人|１人|一人|ひとり|ソロ|solo/i, d: [
      'M12 11.6a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6',
      'M5.8 19.8v-1.2a5 5 0 0 1 5-5h2.4a5 5 0 0 1 5 5v1.2'
    ] },
    { re: /協力|きょうりょく|co-?op|coop/i, d: GLYPH_COOP },
    { re: /パーティ|わいわい|みんな|大人数|party/i, d: [
      'M3.9 20.3 9.1 8.9l6.1 6.1z',
      'M13.6 4.2v2.6', 'M19 5.3l-1.8 1.8', 'M20.4 10.8h-2.6', 'M19.6 15.6l-2.3-1.3'
    ] },
    { re: /\d人|人数|マルチ|multi/i, d: GLYPH_PEOPLE },
    { re: /レース|race|ドライブ|カート|車|運転/i, d: [
      'M2.9 16.3v-2.1a1.6 1.6 0 0 1 1.1-1.5l1.8-.6 2.3-3.5a2 2 0 0 1 1.7-.9h5.3a2 2 0 0 1 1.6.8l2.6 3.3 2.1.9a1.6 1.6 0 0 1 1 1.5v2.1',
      'M7.7 16.3h8.6',
      'M6.1 12.1h11.5',
      'M5.5 18.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4',
      'M18.5 18.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4'
    ] },
    { re: /パズル|謎|なぞ|puzzle/i, d: [
      'M5 5.4h4.6a2.4 2.4 0 0 1 4.8 0H19V10a2.4 2.4 0 0 1 0 4.8v4.6h-4.6a2.4 2.4 0 0 0-4.8 0H5z'
    ] },
    { re: /シューティング|シュート|射|銃|弾|shoot/i, d: [
      'M12 20.4a8.4 8.4 0 1 0 0-16.8 8.4 8.4 0 0 0 0 16.8',
      'M12 2.6v4.2', 'M12 17.2v4.2', 'M2.6 12h4.2', 'M17.2 12h4.2',
      'M12 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8'
    ] },
    { re: /オンライン|ネット|通信|online|世界/i, d: [
      'M12 20.6a8.6 8.6 0 1 0 0-17.2 8.6 8.6 0 0 0 0 17.2',
      'M3.4 12h17.2',
      'M12 3.4c2.6 2.6 3.9 5.5 3.9 8.6s-1.3 6-3.9 8.6',
      'M12 3.4c-2.6 2.6-3.9 5.5-3.9 8.6s1.3 6 3.9 8.6'
    ] },
    { re: /3d|三次元|立体/i, d: [
      'M12 3.2 20.2 7.9v8.2L12 20.8 3.8 16.1V7.9z',
      'M12 12 20.2 7.9', 'M12 12 3.8 7.9', 'M12 12v8.8'
    ] },
    { re: /2d|ドット|ピクセル|平面/i, d: [
      'M4.4 9.6h10v10h-10z',
      'M9.6 9.6V4.4h10v10h-5.2'
    ] },
    { re: /対戦|バトル|格闘|競|vs|versus/i, d: [
      'M19.6 4.4 8.6 15.4', 'M6.6 13.4l4 4', 'M8.6 15.4 5.4 18.6',
      'M4.4 4.4 15.4 15.4', 'M13.4 17.4l4-4', 'M15.4 15.4l3.2 3.2'
    ] },
    { re: /脱出|escape|出口|扉/i, d: [
      'M10.4 4.4H5.6a1.2 1.2 0 0 0-1.2 1.2v12.8a1.2 1.2 0 0 0 1.2 1.2h4.8',
      'M19.6 12h-8.4', 'M16.4 8.8 19.6 12l-3.2 3.2'
    ] },
    { re: /探索|探検|冒険|発見|探|explore|adventure/i, d: [
      'M12 20.6a8.6 8.6 0 1 0 0-17.2 8.6 8.6 0 0 0 0 17.2',
      'm15.4 8.6-2.1 4.7-4.7 2.1 2.1-4.7z'
    ] },
    { re: /アクション|action|爽快/i, d: [
      'M13.2 2.8 5.4 13.4h5.3l-.9 7.8 7.8-10.6h-5.3z'
    ] },
    { re: /ホラー|こわ|怖|おばけ|幽霊|horror|ghost/i, d: [
      'M5.6 20.4v-9.6a6.4 6.4 0 0 1 12.8 0v9.6l-2.1-1.7-2.1 1.7-2.2-1.7-2.1 1.7-2.2-1.7z',
      'M9.8 10.6h.01', 'M14.2 10.6h.01'
    ] },
    { re: /音|リズム|ミュージック|歌|music|rhythm/i, d: [
      'M9.4 17.8V6.2l9.2-2v11.6',
      'M9.4 9.6 18.6 7.6',
      'M6.8 20.4a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2',
      'M16 18.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2'
    ] },
    { re: /かわい|きゅん|ほっこり|cute/i, d: [
      'M12 20.4 4.8 13.2a4.4 4.4 0 0 1 6.2-6.2l1 1 1-1a4.4 4.4 0 0 1 6.2 6.2z'
    ] },
    { re: /まったり|のんびり|カジュアル|ほのぼの|癒|ゆる|relax/i, d: [
      'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z',
      'M2 21c0-3 1.9-5.4 3-7A10 10 0 0 1 8 10'
    ] },
    { re: /タイム|time|速|スピード|急/i, d: [
      'M12 21a7.8 7.8 0 1 0 0-15.6 7.8 7.8 0 0 0 0 15.6',
      'M12 9.4v3.8l2.6 1.5',
      'M9.6 2.6h4.8', 'M12 2.6v2.8', 'M18.6 6.4 20 5'
    ] },
    { re: /記録|スコア|ランキング|順位|高得点|record|score/i, d: [
      'M7.6 4.4h8.8v4.4a4.4 4.4 0 0 1-8.8 0z',
      'M7.6 6H5.2v1.2a3.2 3.2 0 0 0 3.2 3.2',
      'M16.4 6h2.4v1.2a3.2 3.2 0 0 1-3.2 3.2',
      'M12 13.2v3.4',
      'M9.4 19.8h5.2l-.6-3.2h-4z'
    ] },
    { re: /箱庭|育成|庭|栽培|農|植|緑|sim/i, d: [
      'M12 20.6v-7.4',
      'M12 13.2C12 9.4 9 6.4 5.2 6.4c0 3.8 3 6.8 6.8 6.8z',
      'M12 13.2c0-3.2 2.6-5.8 5.8-5.8 0 3.2-2.6 5.8-5.8 5.8z'
    ] },
    { re: /収集|コレク|集め|あつめ|collect/i, d: [
      'M12 20.6 3.4 9.9 7 4.6h10l3.6 5.3z',
      'M3.4 9.9h17.2',
      'M8.8 9.9 12 20.6l3.2-10.7',
      'M7 4.6l1.8 5.3', 'M17 4.6l-1.8 5.3'
    ] },
    { re: /ことば|言葉|単語|文字|しりとり|クイズ|word|quiz/i, d: [
      'M4.4 3.9h15.2a1.6 1.6 0 0 1 1.6 1.6v9a1.6 1.6 0 0 1-1.6 1.6H9.2l-4 3.2v-3.2h-.8a1.6 1.6 0 0 1-1.6-1.6v-9a1.6 1.6 0 0 1 1.6-1.6z',
      'M7 8.4h10', 'M7 11.8h6'
    ] },
    /* 「頭脳」「街づくり」「スポーツ」の絵記号（電球・家・ボール） */
    { re: /頭脳|頭を使|推理|思考|ロジック|brain|logic/i, d: ['M9.2 18h5.6','M10.2 21h3.6','M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2v.2h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z'] },
    { re: /街|町|まち|村|都市|建築|city|town|build/i, d: ['M3.6 11 12 4l8.4 7','M5.8 9.4v10.2h12.4V9.4','M10 19.6v-5h4v5'] },
    { re: /スポーツ|球|ボール|サッカー|sport|ball/i, d: ['M12 20.6a8.6 8.6 0 1 0 0-17.2 8.6 8.6 0 0 0 0 17.2','M12 8.2l3.4 2.5-1.3 4h-4.2l-1.3-4z','M12 3.4v4.8','M15.4 10.7l4.6-1.6','M14.1 14.7l2.8 3.9','M9.9 14.7l-2.8 3.9','M8.6 10.7 4 9.1'] }
  ];

  function catGlyph(name) {
    for (var i = 0; i < CAT_GLYPHS.length; i++) {
      if (CAT_GLYPHS[i].re.test(name)) return CAT_GLYPHS[i].d;
    }
    return GLYPH_OTHER;
  }

  function buildRail() {
    el.rail.textContent = '';

    function addCat(name, label, paths) {
      var btn = node('button', 'cat');
      btn.type = 'button';
      btn.setAttribute('data-tag', name || '');
      btn.setAttribute('aria-pressed', 'false');
      btn.title = label;   /* レールでは1行に切り詰めるので、全文はここで補う */
      var glyph = node('span', 'cat-glyph');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.appendChild(svg(paths, { size: 22, width: 1.7 }));
      btn.appendChild(glyph);
      btn.appendChild(node('span', 'cat-label', label));
      btn.addEventListener('click', function () {
        state.tag = name || null;
        update();
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
      el.rail.appendChild(btn);
    }

    addCat(null, 'すべて', GLYPH_ALL);
    state.tags.forEach(function (tag) {
      addCat(tag.name, tag.name, catGlyph(tag.name));
    });
  }

  /* ------------------------------------------------------ 詳細パネル */

  var lastFocus = null;

  function specRow(dl, label, value) {
    if (!value) return;
    dl.appendChild(node('dt', null, label));
    dl.appendChild(node('dd', null, value));
  }

  function openDetail(game) {
    lastFocus = document.activeElement;

    el.sheetHero.textContent = '';
    el.sheetHero.appendChild(buildShot(game, { plain: true, eager: true }));

    el.sheetTitle.textContent = game.title;
    el.sheetDesc.textContent = game.description;
    el.sheetDesc.hidden = !game.description;

    el.sheetTags.textContent = '';
    game.tags.forEach(function (tag) {
      var li = node('li');
      var btn = node('button', 'sheet-tag', tag);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        state.tag = tag;
        state.q = '';
        el.input.value = '';
        closeDetail();
        update();
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
      li.appendChild(btn);
      el.sheetTags.appendChild(li);
    });

    var dl = el.sheetSpecs;
    dl.textContent = '';
    specRow(dl, '人数', game.players);
    /* 「同じ画面で遊ぶ」は2人以上で遊べるときだけ出す（1人用のゲームには出さない） */
    specRow(dl, 'つなぎ方', game.online ? 'はなれていても遊べる' : (game.seats >= 2 ? '同じ画面で遊ぶ' : ''));
    specRow(dl, '操作', game.controls);
    specRow(dl, 'スマホ', game.mobile);
    specRow(dl, 'プレイ時間', game.playtime);
    specRow(dl, '公開日', game.released);

    el.sheetPlay.href = game.play;
    if (game.type === 'external') el.sheetPlay.rel = 'noopener';
    else el.sheetPlay.removeAttribute('rel');

    if (typeof el.sheet.showModal === 'function') el.sheet.showModal();
    else el.sheet.setAttribute('open', '');
  }

  function closeDetail() {
    if (typeof el.sheet.close === 'function' && el.sheet.open) el.sheet.close();
    else el.sheet.removeAttribute('open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  el.sheetClose.addEventListener('click', closeDetail);
  el.sheet.addEventListener('click', function (event) {
    if (event.target === el.sheet) closeDetail();
  });

  /* ------------------------------------------------------ イベント */

  el.shelves.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('[data-detail-id]') : null;
    if (!btn) return;
    event.preventDefault();
    var game = state.byId[btn.getAttribute('data-detail-id')];
    if (game) openDetail(game);
  });

  el.form.addEventListener('submit', function (event) { event.preventDefault(); });

  el.input.addEventListener('input', function () {
    state.q = el.input.value;
    update();
  });

  el.clear.addEventListener('click', function () {
    state.q = '';
    el.input.value = '';
    el.input.focus();
    update();
  });

  el.random.addEventListener('click', function () {
    var pool = state.visible.length ? state.visible : state.games;
    if (!pool.length) return;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    openDetail(pick);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === '/' && document.activeElement !== el.input) {
      event.preventDefault();
      el.input.focus();
      el.input.select();
    }
  });

  /* ------------------------------------------------------ 起動処理 */

  function setStatus(message, isError) {
    if (!message) {
      el.status.hidden = true;
      el.status.textContent = '';
      return;
    }
    el.status.hidden = false;
    el.status.textContent = message;
    el.status.classList.toggle('is-error', !!isError);
  }

  function boot(rawList) {
    var games = [];
    var skipped = 0;

    rawList.forEach(function (raw, index) {
      if (!raw || !raw.title || !raw.play) {
        skipped++;
        console.warn('[portal] 必須項目(title / play)が無いエントリをスキップしました: index ' + index, raw);
        return;
      }
      var game = normalizeGame(raw, index);
      games.push(game);
      state.byId[game.id] = game;
    });

    state.games = phoneFirst(games);   /* タッチ端末ではスマホで遊べるゲームを先に */
    state.tags = collectTags(games);

    el.count.textContent = games.length + ' タイトル';

    buildRail();
    update();

    if (!games.length) {
      setStatus(DEFINITION_FILE + ' に掲載中のゲームがありません。エントリを追加してください。', true);
    } else if (skipped > 0) {
      setStatus(DEFINITION_FILE + ' に必須項目(title / play)が欠けたエントリが ' + skipped + ' 件あり、表示していません。', true);
    } else {
      setStatus(null);
    }
  }

  /* ------------------------------------------ スマホで上のバーを自動で隠す */
  /* 下へスクロールしている間はロゴ・検索・カテゴリの2段バーを隠し、少し上へ戻したら出す。
     検索欄に入力中・詳細パネル表示中・バーの中にフォーカスがあるときは隠さない。 */
  function wireAutoHideBars() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(max-width: 899.98px)');
    var root = document.documentElement;
    var topbar = document.querySelector('.topbar');
    if (!topbar) return;
    var zone = 0, anchor = 0, shown = true, ticking = false;

    function measure() { zone = topbar.offsetHeight + el.rail.offsetHeight; }
    function setShown(v) {
      if (v === shown) return;
      shown = v;
      root.classList.toggle('is-bars-hidden', !v);
    }
    /* キーボード操作でのフォーカスかどうか。タップしたタブにフォーカスが残る端末(Android)で
       バーが隠れなくなるのを防ぐため、キーボードで入ったときだけ数える */
    function focusVisible(a) { try { return a.matches(':focus-visible'); } catch (e) { return true; } }
    function mustShow(y) {
      var a = document.activeElement;
      return !mq.matches || el.sheet.open || a === el.input ||
        !!(a && a.closest && a.closest('.topbar, .rail') && a !== el.input && focusVisible(a)) || y < zone;
    }
    function onFrame() {
      ticking = false;
      var y = Math.max(0, window.scrollY || window.pageYOffset || 0);
      /* iOSの下端のバウンド（はみ出しスクロール）を「上へ戻した」と誤認しないよう、最大位置で止める */
      y = Math.min(y, Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
      if (mustShow(y)) { setShown(true); anchor = y; return; }
      if (shown) {
        anchor = Math.min(anchor, y);
        if (y > anchor + 24) { setShown(false); anchor = y; }
      } else {
        anchor = Math.max(anchor, y);
        if (y < anchor - 12) { setShown(true); anchor = y; }
      }
    }

    measure();
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(onFrame); }
    }, { passive: true });
    window.addEventListener('resize', measure);
    document.addEventListener('focusin', function (event) {
      var t = event.target;
      if (t && t.closest && t.closest('.topbar, .rail')) { setShown(true); anchor = Math.max(0, window.scrollY || 0); }
    });
    var onMq = function () { measure(); if (!mq.matches) setShown(true); };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }

  fetch(DEFINITION_FILE, { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) throw new Error(DEFINITION_FILE + ' の取得に失敗しました (HTTP ' + res.status + ')');
      return res.json();
    })
    .then(function (data) {
      var list = Array.isArray(data) ? data : (data && Array.isArray(data.games) ? data.games : null);
      if (!list) throw new Error(DEFINITION_FILE + ' の中身が配列ではありません');
      boot(list);
    })
    .catch(function (err) {
      console.error('[portal]', err);
      el.count.textContent = 'ERROR';
      var hint = location.protocol === 'file:'
        ? 'ファイルを直接開くと読み込めません。`python3 -m http.server` などサーバー経由で開いてください。'
        : DEFINITION_FILE + ' の内容（JSONの書式）を確認してください。';
      setStatus('ゲーム一覧を読み込めませんでした: ' + err.message + ' / ' + hint, true);
    });

  wireAutoHideBars();
})();
