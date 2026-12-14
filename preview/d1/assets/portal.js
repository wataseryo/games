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
 *   2) 無ければ assets/thumbs/<id>.png
 *   3) それも無ければ id から決まる色のグラデーション + タイトル頭文字
 */
(function () {
  'use strict';

  var DEFINITION_FILE = 'games.json';
  var THUMB_DIR = 'assets/thumbs/';
  var THUMB_EXT = '.png';
  var ROW_LIMIT = 14;          /* 横スクロール行に並べる最大枚数 */
  var NEW_DAYS = 14;           /* 「NEW」を付ける公開日の新しさ（日） */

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
    tags: [],       /* [{name, count, hue}] */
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
    var t = Date.parse(dateText);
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
    s.setAttribute('stroke-width', String((extra && extra.stroke) || 2.2));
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

  /* ------------------------------------------ カテゴリのピクトグラム
   *
   * カテゴリ（= games.json の tags）は自動生成なので、未知のタグが来ても
   * 破綻しないように「キーワード → 線画アイコン」の対応表で引く。
   * どれにも当てはまらないタグは GLYPH.generic（幾何学的な汎用グリフ）に
   * 落とす。頭文字を絵の代わりに使わない。
   *
   * ここに並ぶのはカテゴリ語の辞書であって、ゲーム固有の文言ではない。
   */

  /* 円は path で書く（svg() が path しか作らないため） */
  function ring(cx, cy, r) {
    return 'M' + (cx - r) + ' ' + cy +
      'a' + r + ' ' + r + ' 0 1 0 ' + (r * 2) + ' 0' +
      'a' + r + ' ' + r + ' 0 1 0 ' + (-r * 2) + ' 0';
  }

  var GLYPH = {
    /* 「すべて」 */
    all:     ['M4.4 4.4h6v6h-6z', 'M13.6 4.4h6v6h-6z', 'M4.4 13.6h6v6h-6z', 'M13.6 13.6h6v6h-6z'],
    /* 対応表に無いタグ用（幾何学的な汎用グリフ） */
    generic: ['M12 3.2 20.8 12 12 20.8 3.2 12Z', 'M12 8.6 15.4 12 12 15.4 8.6 12Z'],

    solo:    [ring(12, 8.2, 3.4), 'M5.2 20.4a6.8 6.8 0 0 1 13.6 0'],
    people:  [ring(9, 8.4, 3.1), 'M3.4 20.1a5.6 5.6 0 0 1 11.2 0',
              'M16.3 5.9a3.1 3.1 0 0 1 0 5', 'M17.4 13.6a5.6 5.6 0 0 1 3.2 5'],
    cube:    ['M12 3.2 20.5 8v8L12 20.8 3.5 16V8Z', 'M3.5 8 12 12.8 20.5 8', 'M12 12.8v8'],
    layers:  ['M12 4.4 20.9 9.6 12 14.8 3.1 9.6Z', 'M5.4 13.2 3.1 14.6 12 19.8l8.9-5.2-2.3-1.4'],
    globe:   [ring(12, 12, 8.5), 'M3.5 12h17', 'M12 3.5a4.6 8.5 0 0 1 0 17a4.6 8.5 0 0 1 0-17'],
    target:  [ring(12, 12, 7.4), ring(12, 12, 1.6),
              'M12 2.4v2.6M12 19v2.6M2.4 12h2.6M19 12h2.6'],
    versus:  ['M4.4 5.4 9.8 12l-5.4 6.6Z', 'M19.6 5.4 14.2 12l5.4 6.6Z'],
    bolt:    ['M13.6 2.6 5.4 13.6h5.4l-.4 7.8 8.2-11h-5.4Z'],
    flag:    ['M6 21V3.6', 'M6 5.2h11.6l-2.4 3.9 2.4 3.9H6Z'],
    puzzle:  ['M4.6 19.4V5.6a1 1 0 0 1 1-1h4.3a2.1 2.1 0 1 1 4.2 0h4.3a1 1 0 0 1 1 1v4.3a2.1 2.1 0 1 1 0 4.2v4.3a1 1 0 0 1-1 1H5.6a1 1 0 0 1-1-1Z'],
    door:    ['M14.6 4.4h3.6a1.6 1.6 0 0 1 1.6 1.6v12a1.6 1.6 0 0 1-1.6 1.6h-3.6',
              'M4 12h8.6', 'm9.2 8.4 3.4 3.6-3.4 3.6'],
    compass: [ring(12, 12, 8.5), 'm15.4 8.6-2.1 5.4-5.4 2.1 2.1-5.4z'],
    ghost:   ['M5.6 20.6V10.4a6.4 6.4 0 0 1 12.8 0v10.2l-2.1-1.7-2.2 1.7-2.1-1.7-2.2 1.7-2.1-1.7Z',
              'M9.9 10.9v1.8', 'M14.1 10.9v1.8'],
    note:    ['M9.2 18.2V5.4l9-1.8v12.6', 'M9.2 9.6l9-1.8', ring(7, 18.2, 2.2), ring(16, 16.4, 2.2)],
    timer:   ['M9.6 2.8h4.8', 'M12 2.8v2.6', ring(12, 13.6, 7.4), 'M12 10v3.6h3'],
    chart:   ['M4.4 20h15.2', 'M8 20v-4.4', 'M12.4 20v-8.2', 'M16.8 20v-12'],
    sprout:  ['M12 20.6v-7.8',
              'M12 12.8c0-3.5 2.2-5.9 5.9-5.9 0 3.5-2.2 5.9-5.9 5.9Z',
              'M12 16.4c0-2.9-1.9-5.1-5.1-5.1 0 2.9 1.9 5.1 5.1 5.1Z'],
    star:    ['m12 3.4 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.4l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
    bubble:  ['M19.8 4.8H4.2A1.8 1.8 0 0 0 2.4 6.6v8.4a1.8 1.8 0 0 0 1.8 1.8h2.4v3.6l4.2-3.6h9a1.8 1.8 0 0 0 1.8-1.8V6.6a1.8 1.8 0 0 0-1.8-1.8Z'],
    heart:   ['M12 20.4 4.4 12.8a4.7 4.7 0 0 1 7.6-5.4 4.7 4.7 0 0 1 7.6 5.4Z'],
    leaf:    ['M20.2 4.2c-9.8.5-15.6 5.4-15.6 13.2v2.4h2.4c7.8 0 12.7-5.8 13.2-15.6Z',
              'M5.8 18.8 13.2 11.4'],
    sparkle: ['m12 3 1.9 5.2 5.2 1.9-5.2 1.9-1.9 5.2-1.9-5.2-5.2-1.9 5.2-1.9z',
              'm18.6 15.2.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z']
  };

  /* 上から順に試し、最初に当たったものを使う（細かい語ほど上に置く） */
  var GLYPH_RULES = [
    [/1人|ひとり|一人|ソロ|solo|single/,                              GLYPH.solo],
    [/3d|立体/,                                                       GLYPH.cube],
    [/2d|ドット|ピクセル|pixel|レトロ/,                                GLYPH.layers],
    [/オンライン|online|通信|ネット|net|リモート/,                      GLYPH.globe],
    [/協力|きょうりょく|coop|co-op|仲間|ふたり|二人|2人|3人|4人|人数|みんな/, GLYPH.people],
    [/パーティー|party|わいわい|宴|祭/,                                GLYPH.sparkle],
    [/対戦|バトル|battle|vs|格闘|勝負|たたか/,                         GLYPH.versus],
    [/アクション|action|爽快|アクロバ/,                                GLYPH.bolt],
    [/シューティング|shoot|射|撃|狙|fps|stg|ガン/,                     GLYPH.target],
    [/レース|race|racing|カート|ドライブ|drive|走/,                    GLYPH.flag],
    [/パズル|puzzle|なぞ|謎|思考/,                                     GLYPH.puzzle],
    [/脱出|escape|出口|密室/,                                          GLYPH.door],
    [/探索|探検|探求|たんけん|さがし|冒険|発見|explore|adventure/,      GLYPH.compass],
    [/ホラー|horror|おばけ|お化け|幽霊|怖|恐/,                         GLYPH.ghost],
    [/音|リズム|rhythm|music|サウンド|ミュージック/,                    GLYPH.note],
    [/タイム|time|秒|速|スピード|speed|急/,                            GLYPH.timer],
    [/記録|スコア|score|ランキング|rank|更新|ハイ/,                    GLYPH.chart],
    [/箱庭|庭|育成|栽培|農|garden|sim/,                                GLYPH.sprout],
    [/収集|集め|あつめ|コレク|collect|アイテム/,                        GLYPH.star],
    [/ことば|言葉|word|文字|しりとり|タイピング|クイズ|quiz|トーク/,     GLYPH.bubble],
    [/かわいい|可愛|cute|キュート|ねこ|猫|どうぶつ|動物|animal/,        GLYPH.heart],
    [/まったり|のんびり|ゆる|カジュアル|casual|リラックス|癒|ひまつぶし/, GLYPH.leaf]
  ];

  function glyphFor(name) {
    var key = norm(name);
    for (var i = 0; i < GLYPH_RULES.length; i++) {
      if (GLYPH_RULES[i][0].test(key)) return GLYPH_RULES[i][1];
    }
    return GLYPH.generic;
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
          map[tag] = { name: tag, count: 0, hue: hashHue(tag), order: order.length };
          order.push(tag);
        }
        map[tag].count++;
      });
    });
    return order.map(function (t) { return map[t]; }).sort(function (a, b) {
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

    var newest = list.slice().sort(function (a, b) {
      return (b.released || '').localeCompare(a.released || '');
    }).slice(0, ROW_LIMIT);
    if (newest.length) defs.push({ key: 'new', title: '新着', items: newest, kind: 'row' });

    var multi = list.filter(function (g) { return g.seats >= 2; }).slice(0, ROW_LIMIT);
    if (multi.length) defs.push({ key: 'multi', title: 'ふたり以上で遊べる', items: multi, kind: 'row' });

    var online = list.filter(function (g) { return g.online; }).slice(0, ROW_LIMIT);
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

  function buildRail() {
    el.rail.textContent = '';

    function addCat(name, label, paths) {
      var btn = node('button', 'cat');
      btn.type = 'button';
      btn.title = label;              /* 細い列でラベルが省略されても読めるように */
      btn.setAttribute('data-tag', name || '');
      btn.setAttribute('aria-pressed', 'false');
      var glyph = node('span', 'cat-glyph');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.appendChild(svg(paths, { size: 20, stroke: 1.8 }));
      btn.appendChild(glyph);
      btn.appendChild(node('span', 'cat-label', label));
      btn.addEventListener('click', function () {
        state.tag = name || null;
        update();
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
      el.rail.appendChild(btn);
    }

    addCat(null, 'すべて', GLYPH.all);
    state.tags.forEach(function (tag) {
      addCat(tag.name, tag.name, glyphFor(tag.name));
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
    specRow(dl, 'つなぎ方', game.online ? 'はなれていても遊べる' : '同じ画面で遊ぶ');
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

    state.games = games;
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
})();
