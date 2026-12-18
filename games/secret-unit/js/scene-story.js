/*
 * scene-story.js — 物語の差しこみ画面: 指令・掟カード・暗室の会話・階級が上がった・章の終わり
 * どの文章もタップで飛ばせる（資料室で読み返せる）。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, Story = NN.Story, Progress = NN.Progress;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;

  // ---- 演出の間合い（style.css のアニメーションと合わせる） ----
  var RANK_STAMP_HIT_SEC = 0.55;      // 名札の朱印が紙に当たる（.nametag-rank.new: 遅れ0.2秒＋0.35秒）
  var COVER_STAMP_HIT_SEC = 0.62;     // 章の判子が表紙に当たる（.cover .cover-stamp: 遅れ0.35秒＋0.3秒）
  // 終章: 四十年分の店先写真が一枚ずつ並ぶ（店の名前・並ぶ間隔）
  var FINALE_SHOPS = ['やおや', '松の湯', 'ほんや', 'ともしび', 'とうふ', '時計店', 'さかなや', 'まるいち写真館'];
  var FINALE_STEP_SEC = 0.35;
  // ②暗号の届き方（物語の章ごと。章の番号 0 始まり）。物語以外は商店街放送
  var CIPHER_VIA_BY_CHAPTER = ['broadcast', 'photoBack', 'board', 'tofu', 'broadcast', 'photoBack'];
  A.cipherVia = function () {
    var run = G.run;
    if (!run || run.mode !== 'story') return 'broadcast';
    return CIPHER_VIA_BY_CHAPTER[run.chapter] || 'broadcast';
  };

  // ---------------------------------------------------------------
  // 指令（暗室の赤いランプ・タイプライター）
  // ---------------------------------------------------------------
  S.BRIEFING = {
    enter: function () {
      var run = G.run, def = A.storyMission();
      var who = run.mode === 'rival' ? '班員' + (run.cur + 1) : A.codename();
      var body = def ? def.briefing : G.m.briefing;
      G.ph.text = who + 'へ。' + body;
      // 物語以外の指令には、ときどきつばめの追伸（見た目だけなので Math.random でよい）
      G.ph.ps = !def && Math.random() < C.POSTSCRIPT_RATE ? C.POSTSCRIPTS[Math.floor(Math.random() * C.POSTSCRIPTS.length)] : '';
      G.ph.shown = 0;
      var typeName = C.MISSION_TYPES[G.m.type].name;
      A.setPanel(
        '<button class="briefing" data-act="skip">' +
          '<span class="lamp"></span>' +
          '<span class="brief-head">指令　' + esc(A.missionLabel()) + '　' + typeName + '　No.' + A.fmt(G.m.no) + '</span>' +
          '<span class="brief-paper"><span class="brief-text" id="briefText"></span>' +
            '<span class="brief-ps" id="briefPs"></span>' +
            (def ? '<span class="seal-mi" id="briefSeal">み</span>' : '') + '</span>' +
          '<span class="brief-steps">' + G.m.steps.map(function (s) { return C.STEP_MARKS[s] + C.STEP_NAMES[s]; }).join(' → ') + '</span>' +
          '<span class="brief-tap">タップで進む</span>' +
        '</button>');
    },
    update: function () {
      var ph = G.ph;
      var n = Math.min(ph.text.length, Math.floor(G.stateTime / C.TYPEWRITER_CHAR_SEC));
      if (n > ph.shown) {
        ph.shown = n;
        A.$('briefText').textContent = ph.text.slice(0, n);
        if (n % 2 === 0) A.sfx('type');
        if (n === ph.text.length) typingDone();
      }
      var doneAt = ph.text.length * C.TYPEWRITER_CHAR_SEC + C.BRIEFING_HOLD_SEC + (ph.ps ? 0.8 : 0);
      if (G.stateTime >= doneAt) A.nextStep();
    },
    key: function (k) { if (k === 'Enter' || k === ' ') ACT.skip(); }
  };

  function typingDone() {
    var ps = A.$('briefPs'), seal = A.$('briefSeal');
    if (ps && G.ph.ps) ps.textContent = G.ph.ps;
    if (seal) { seal.classList.add('on'); A.sfx('stamp'); }
  }

  ACT.skip = function () {
    var ph = G.ph;
    if (ph.shown < ph.text.length) {
      G.stateTime = ph.text.length * C.TYPEWRITER_CHAR_SEC;
      ph.shown = ph.text.length;
      A.$('briefText').textContent = ph.text;
      typingDone();
      return;
    }
    A.nextStep();
  };

  // ---------------------------------------------------------------
  // 掟カード（段を初めて遊ぶとき。2回目以降は出さない）
  // ---------------------------------------------------------------
  S.RULE_CARD = {
    enter: function () {
      var i = G.ruleToShow, rule = Story.RULES[i];
      A.setPanel(
        '<button class="rule-wrap" data-act="ruleClose">' +
          '<span class="rule-card">' +
            '<span class="rule-name">' + esc(rule.name) + '</span>' +
            '<span class="rule-title">' + esc(rule.title) + '</span>' +
            '<span class="rule-text">' + esc(rule.text) + '</span>' +
          '</span>' +
          '<span class="brief-tap">タップで閉じる（資料室の「掟」でいつでも読める）</span>' +
        '</button>');
      A.sfx('brush');
    },
    key: function (k) { if (k === 'Enter' || k === ' ') ACT.ruleClose(); }
  };
  ACT.ruleClose = function () {
    A.save.rulesSeen[G.ruleToShow] = true;
    A.writeSave();
    A.proceed();
  };

  // ---------------------------------------------------------------
  // 任務のあとの会話（場所は任務ごと。最大5吹き出し、終章のみ多い）
  // ---------------------------------------------------------------
  S.TALK = {
    enter: function () {
      G.ph.i = 0;
      A.setPanel(
        '<div class="talk" data-act="talkNext">' +
          '<button class="skip-btn" data-act="talkSkip">とばす</button>' +
          '<div class="talk-head"><span class="lamp small"></span>' + esc(G.talkPlace || '暗室') + '</div>' +
          '<div class="talk-lines" id="talkLines"></div>' +
          '<p class="brief-tap">タップで送る</p>' +
        '</div>');
      showTalkLine();
    },
    key: function (k) { if (k === 'Enter' || k === ' ') ACT.talkNext(); else if (k === 'Escape') ACT.talkSkip(); }
  };

  function showTalkLine() {
    var l = G.talkLines[G.ph.i];
    var text = Story.fill(l.text, A.codename());
    var html = l.who === 'ナレ'
      ? '<div class="bubble narr">' + esc(text) + '</div>'
      : '<div class="bubble">' + A.faceIcon(l.who) + '<b>' + esc(l.who) + '</b><span class="bubble-text">' + esc(text) + '</span></div>';
    A.$('talkLines').insertAdjacentHTML('beforeend', html);
    if (l.who === 'ナレ') A.sfx('musicBox'); else A.sfx('type');
  }
  ACT.talkNext = function () {
    if (A.isBusy()) return;
    G.ph.i++;
    if (G.ph.i < G.talkLines.length) showTalkLine();
    else A.proceed();
  };
  ACT.talkSkip = function () { A.proceed(); };

  // ---------------------------------------------------------------
  // 階級が上がった
  // ---------------------------------------------------------------
  S.RANK_UP = {
    enter: function () {
      var r = G.pendingRank;
      G.pendingRank = -1;
      var doc = Story.ARCHIVES.filter(function (d) { return d.rank === r; })[0];
      var prev = r > 0 ? '<span class="nametag-old">' + esc(C.RANK_NAMES[r - 1]) + '</span>' : '';
      A.setPanel(
        '<div class="sheet rank-up">' +
          '<h2>階級が上がった</h2>' +
          '<div class="nametag">' + prev + '<span class="nametag-rank new">' + esc(C.RANK_NAMES[r]) + '</span><span class="nametag-name">' + esc(A.codename()) + '</span></div>' +
          (doc ? '<p>機密資料「' + esc(doc.title) + '」が読めるようになった。</p>' +
            '<div class="develop-in">' + A.docCard(doc.title, doc.text, false, '', doc.title.charAt(0), doc.title) + '</div>' : '') +
          '<button class="btn big primary" data-act="proceed">つづける</button>' +
        '</div>');
      A.sfx('rankUp');
      // 名札に朱印が押される瞬間（style.css .nametag-rank.new の 0.2秒後＋0.35秒）に「ドン」
      A.schedule(RANK_STAMP_HIT_SEC, function () { A.sfx('stamp'); });
    },
    key: function (k) { if (k === 'Enter' || k === ' ') A.proceed(); }
  };
  ACT.proceed = function () { A.proceed(); };

  // ---------------------------------------------------------------
  // 章の終わり（判子と機密ファイル）
  // ---------------------------------------------------------------
  S.CHAPTER_END = {
    enter: function () {
      var cr = G.chapterResult, ch = Story.CHAPTERS[cr.chapter];
      var next = Story.CHAPTERS[cr.chapter + 1];
      var stamp = cr.stamp !== 'C' ? '<span class="cover-stamp stamp-' + cr.stamp + '">' + cr.stamp + '</span>' : '<span class="cover-nostamp">判子なし</span>';
      var notes = '';
      if (cr.firstClear && cr.chapter === 0) notes += '<p class="unlock-note">「今日の任務」が解禁された。</p>';
      if (cr.improved && !cr.firstClear) notes += '<p class="unlock-note">章の判子が良くなった。</p>';
      var pic = NN.DOC_PICTURES && NN.DOC_PICTURES[ch.file.title]
        ? '<canvas class="secret-photo" data-pic="' + NN.DOC_PICTURES[ch.file.title] + '"></canvas>' : '';
      // 終章: 四十年分の店先写真が一枚ずつ並び、商店街が昼の色に戻る
      var finale = '';
      if (!next) {
        finale = '<div class="finale"><p class="finale-head">元日の店先写真</p><div class="finale-shots">' +
          FINALE_SHOPS.map(function (name, i) {
            return '<canvas class="shot" data-pic="shopfront" data-label="' + esc(name) + '" data-i="' + i + '" style="animation-delay:' + (0.4 + i * FINALE_STEP_SEC).toFixed(2) + 's"></canvas>';
          }).join('') + '</div></div>';
      }
      A.setPanel(
        '<div class="sheet chapter-end' + (next ? '' : ' last') + '">' + finale +
          '<div class="cover"><span class="file-no">' + ch.no + '</span><span class="file-title">' + esc(ch.title) + '</span>' + stamp + '</div>' +
          '<div class="report develop secret">' +
            '<div class="report-head"><span>機密ファイル' + (cr.chapter + 1) + '</span><span>「' + esc(ch.file.title) + '」</span></div>' +
            pic + '<p class="secret-text">' + esc(ch.file.text) + '</p>' +
          '</div>' + notes +
          (next ? '<button class="btn big primary" data-act="nextChapter">次のファイルへ：' + next.no + '「' + esc(next.title) + '」</button>'
            : '<p class="unlock-note">全ファイル完了。名無し班の任務は、今日も町のどこかで続いている。</p>') +
          '<button class="btn" data-act="toShelf">ファイルの棚へ</button>' +
        '</div>');
      if (cr.stamp !== 'C') A.schedule(COVER_STAMP_HIT_SEC, function () { A.sfx('stamp'); A.sfx('paper'); });
      else A.sfx('develop');
      if (!next) {
        A.sfx('musicBox');
        G.ph.finaleShots = 0;   // 写真が並ぶたびに小さなシャッター音（update）
      }
    },
    update: function () {
      var ph = G.ph;
      if (ph.finaleShots === undefined || ph.finaleShots >= FINALE_SHOPS.length) return;
      if (G.stateTime >= 0.4 + ph.finaleShots * FINALE_STEP_SEC + 0.2) { ph.finaleShots++; A.sfx('focus'); }
    },
    key: function (k) { if (k === 'Enter' || k === ' ') { if (Story.CHAPTERS[G.chapterResult.chapter + 1]) ACT.nextChapter(); else ACT.toShelf(); } }
  };
  ACT.nextChapter = function () {
    var ci = G.chapterResult.chapter + 1;
    A.withRankUp(function () { A.startStory(ci); });
  };
  ACT.toShelf = function () { A.withRankUp(function () { A.setState('FILE_SELECT'); }); };

  // ---------------------------------------------------------------
  // 今日の任務の結果
  // ---------------------------------------------------------------
  S.DAILY_RESULT = {
    enter: function () {
      var run = G.run, save = A.save;
      G.m = null;
      if (run.mode === 'daily' && !run.practice) {
        Progress.recordDaily(save, run.date, { score: run.score, marks: run.marks, rank: Progress.chapterStamp(run.ranks) });
        A.writeSave();
      }
      // 練習の結果か、本番の結果（「済」から見返すときも同じ）
      var res = run.practice ? { date: run.date, score: run.score, marks: run.marks, rank: Progress.chapterStamp(run.ranks) } : save.daily;
      var marks = res.marks || [], rank = res.rank, score = res.score;
      var streak = Progress.streakShown(save, res.date);
      G.ph.text = NN.Share.dailyText(res.date, marks, score, rank, streak, A.rankName(), run.practice);
      var rows = marks.map(function (m, i) { return '<li><b>' + ['一', '二', '三'][i] + '</b> ' + m.join('') + '</li>'; }).join('');
      A.setPanel(
        '<div class="sheet daily-result">' +
          '<h2>今日の任務 ' + (run.practice ? '（練習）' : '') + '</h2>' +
          '<ul class="marks">' + rows + '</ul>' +
          '<p class="go-stats">合計 <b>' + NN.Share.withComma(score) + '</b> 点　評価 <b>' + rank + '</b></p>' +
          '<p>連続出勤 <b>' + streak + '</b> 日' + (run.practice ? '（練習は記録しない）' : '') + '</p>' +
          '<p class="legend">◎ ノーミス　○ ミスありで成功　× 失敗</p>' +
          '<button class="btn big primary" data-act="copyDaily">結果をコピー</button>' +
          '<p class="copy-msg" id="copyMsg"></p>' +
          '<textarea id="copyArea" class="copy-area hidden" readonly></textarea>' +
          '<button class="btn" data-act="dailyPractice">練習でもう一度</button>' +
          (run.practice ? '<button class="btn" data-act="dailyView">本番の結果を見る</button>' : '') +
          '<button class="btn" data-act="toTitle">タイトルへ</button>' +
        '</div>');
      A.schedule(0.3, function () { A.sfx('stamp'); });
    },
    key: function (k) { if (k === 'Escape') ACT.toTitle(); }
  };
  ACT.dailyPractice = function () { A.startDaily(); };   // 本番が済んでいるので練習になる
  ACT.dailyView = function () { G.run = { mode: 'dailyView' }; A.setState('DAILY_RESULT'); };
  ACT.copyDaily = function () {
    var text = G.ph.text;
    NN.Share.copy(text, function (ok) {
      var msg = A.$('copyMsg');
      if (ok) { if (msg) msg.textContent = 'コピーしました'; return; }
      // どちらも使えないとき: 文面を選択状態で見せる
      var area = A.$('copyArea');
      if (area) {
        area.value = text; area.classList.remove('hidden');
        try { area.focus(); area.select(); } catch (e) { /* 無視 */ }
      }
      if (msg) msg.textContent = '長押しでコピーしてください';
    });
  };
})(window);
