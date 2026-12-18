/*
 * scene-title.js — 表の顔の画面: タイトル・プロローグ・任務ファイル（章選び）・資料室・任務番号・班員対抗の準備
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, Story = NN.Story, Progress = NN.Progress;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;

  var STAMP_LABEL = { S: '金', A: '朱', B: '墨', C: '' };
  // プロローグの紙芝居の絵（render.js の PICTURES）。4枚目はコードネームを選んだあと
  var PROLOGUE_PICS = ['arcade', 'darkroom', 'master', 'nametag', 'nametag'];

  // 今日の任務の続き: 途中でやめた任務はやり直せないことを書いておく
  function dailyResumeNote(p) {
    var cut = p.started > p.done ? '途中でやめた任務は失敗あつかい' : 'やり直しはできません';
    return p.done + '任務ぶん報告ずみ・' + cut;
  }

  function escToTitle(k) { if (k === 'Escape') ACT.toTitle(); }

  // 全章で金の判子 → 写真館の看板が金箔に
  function allGold() {
    var chs = A.save.chapters;
    for (var i = 0; i < chs.length; i++) if (chs[i].stamp !== 'S') return false;
    return chs.length > 0;
  }

  // ---------------------------------------------------------------
  // タイトル
  // ---------------------------------------------------------------
  S.TITLE = {
    enter: function () {
      G.m = null; G.run = null;
      var save = A.save, today = A.today();
      var cont = Progress.continueChapter(save);
      var storyBtn;
      if (cont < 0) storyBtn = '<button class="btn big primary" data-act="fileSelect">任務ファイル（全章クリア）</button>';
      else {
        var ch = Story.CHAPTERS[cont];
        var lead = cont === 0 && !save.chapters[0].talkSeen[0] ? '任務ファイル' : 'つづきから';
        storyBtn = '<button class="btn huge primary" data-act="story" data-arg="' + cont + '">' + lead + ' ' + ch.label + (save.chapters[cont].resume ? ' その' + Progress.nextMissionNo(save, cont) : '') + '<small>「' + esc(ch.title) + '」</small></button>' +
          '<button class="btn" data-act="fileSelect">任務ファイルの棚（章を選ぶ）</button>';
      }
      var dailyBtn;
      if (!Progress.dailyUnlocked(save)) dailyBtn = '<button class="btn big" disabled>今日の任務<small>第1章クリアで解禁</small></button>';
      else if (Progress.dailyDone(save, today)) dailyBtn = '<button class="btn big done" data-act="dailyView">今日の任務 <span class="done-stamp">済</span><small>' + NN.Share.withComma(save.daily.score) + '点・評価' + save.daily.rank + '　結果を見る・練習する</small></button>';
      else if (Progress.dailyProgress(save, today)) dailyBtn = '<button class="btn big" data-act="daily">今日の任務の続き<small>' + dailyResumeNote(Progress.dailyProgress(save, today)) + '</small></button>';
      else dailyBtn = '<button class="btn big" data-act="daily">今日の任務<small>日付で決まる3任務・連続出勤 ' + Progress.streakShown(save, today) + '日</small></button>';
      var debug = G.debugStart ? '<p class="debug-note">デバッグ: 任務番号 ' + A.fmt(G.debugStart.seed) + '・任務' + G.debugStart.lv + ' から（連続任務）</p>' : '';
      A.setPanel(
        '<div class="title">' +
          '<div class="title-rank">' + esc(A.rankName()) + '・' + esc(A.codename()) + '</div>' +
          '<button class="sign' + (G.signFlipped ? ' flipped' : '') + (allGold() ? ' gold' : '') + '" id="sign" data-act="flip" aria-label="看板">' +
            '<span class="sign-face front"><small class="sign-est">創業四十年</small>まるいち写真館</span>' +
            '<span class="sign-face back"><i class="sign-lamp"></i>名無し班</span>' +
          '</button>' +
          (allGold() ? '<p class="gold-note">全ファイル金判子。看板が金箔になった。</p>' : '') +
          '<p class="title-sub">見張って、解いて、見破る。</p>' + debug +
          '<div class="menu">' + storyBtn + dailyBtn +
            '<button class="btn big" data-act="solo">連続任務</button>' +
            '<div class="row">' +
              '<button class="btn" data-act="rivalSetup">班員対抗</button>' +
              '<button class="btn" data-act="codeInput">任務番号</button>' +
              '<button class="btn" data-act="archive">資料室</button>' +
            '</div>' +
          '</div>' +
          '<p class="best">連続任務の自己ベスト: ' + save.best.missions + ' 任務 / ' + save.best.score + ' 点　S評価 ' + save.sCount + ' 回</p>' +
          (A.canSave ? '' : '<p class="no-save">この環境では記録を保存できません（閉じると消えます）。</p>') +
          '<p class="fiction">この物語はフィクションです。実在の人物・団体とは関係ありません。</p>' +
        '</div>');
    },
    key: function (k) {
      if (k !== 'Enter' && k !== ' ') return;
      var cont = Progress.continueChapter(A.save);
      if (cont >= 0) A.startStory(cont); else A.setState('FILE_SELECT');
    }
  };

  ACT.flip = function () {
    G.signFlipped = !G.signFlipped;
    A.negaFlip();
    var s = A.$('sign'); if (s) s.classList.toggle('flipped', G.signFlipped);
    A.sfx('shutter');
  };
  ACT.story = function (a) { A.startStory(+a); };
  ACT.storyFresh = function (a) { A.startStory(+a, true); };
  ACT.daily = function () { if (Progress.dailyUnlocked(A.save)) A.startDaily(); };
  ACT.solo = function () {
    if (G.debugStart) A.startSolo(G.debugStart.seed, G.debugStart.lv, 'solo');
    else A.startSolo(A.randomNo(), 1, 'solo');
  };
  ACT.fileSelect = function () { A.setState('FILE_SELECT'); };
  ACT.archive = function () { A.setState('ARCHIVE'); };
  ACT.rivalSetup = function () { A.setState('RIVAL_SETUP'); };
  ACT.codeInput = function () { A.setState('CODE_INPUT'); };
  ACT.toTitle = function () { A.setPaused(false); A.setState('TITLE'); };

  // ---------------------------------------------------------------
  // プロローグ（初回のみ。紙芝居4枚、4枚目の前にコードネームを選ぶ）
  // ---------------------------------------------------------------
  S.PROLOGUE = {
    enter: function () {
      G.ph.page = G.prologuePage || 0;
      G.ph.pick = Math.max(0, C.CODENAMES.indexOf(A.save.codename || ''));
      showProloguePage();
    },
    key: function (k) {
      if (G.ph.page === 3) {
        if (k === 'ArrowLeft') pickCodename((G.ph.pick + C.CODENAMES.length - 1) % C.CODENAMES.length);
        else if (k === 'ArrowRight') pickCodename((G.ph.pick + 1) % C.CODENAMES.length);
        else if (k === 'Enter' || k === ' ') ACT.codenameOk();
        return;
      }
      if (k === 'Enter' || k === ' ') ACT.prologueNext();
    }
  };

  function showProloguePage() {
    var page = G.ph.page, P = Story.PROLOGUE;
    if (page === 3) {
      var chips = C.CODENAMES.map(function (n, i) {
        return '<button class="chip big-chip' + (i === G.ph.pick ? ' on' : '') + '" data-act="codenamePick" data-arg="' + i + '">' + n + '</button>';
      }).join('');
      A.setPanel(
        '<div class="kami">' +
          '<p class="kami-text">' + A.faceIcon('館主') + '<b>館主</b>「名前を一つ、置いていってもらう。」</p>' +
          '<p class="kami-note">コードネームを選んでください（班員は鳥の名で呼び合う）</p>' +
          '<div class="row wrap">' + chips + '</div>' +
          '<button class="btn big primary" data-act="codenameOk">この名にする</button>' +
        '</div>');
      return;
    }
    var line = page < 3 ? P[page] : P[3];
    var text = Story.fill(line.text, A.codename());
    A.setPanel(
      '<div class="kami" data-act="prologueNext">' +
        '<button class="skip-btn" data-act="prologueSkip">とばす</button>' +
        '<canvas class="kami-pic" data-pic="' + PROLOGUE_PICS[Math.min(page, 4)] + '"></canvas>' +
        '<p class="kami-text">' + (line.who !== 'ナレ' ? A.faceIcon(line.who) + '<b>' + esc(line.who) + '</b>「' + esc(text) + '」' : esc(text)) + '</p>' +
        '<p class="kami-note">' + (page + 1 > 3 ? 4 : page + 1) + ' / 4　タップで進む</p>' +
      '</div>');
  }

  function pickCodename(i) {
    G.ph.pick = i;
    var chips = A.el.panel.querySelectorAll('[data-act="codenamePick"]');
    for (var k = 0; k < chips.length; k++) chips[k].classList.toggle('on', k === i);
    A.sfx('tap');
  }

  ACT.prologueNext = function () {
    if (G.ph.page < 3) { G.ph.page++; if (G.ph.page === 2) A.sfx('shutter'); showProloguePage(); return; }
    if (G.ph.page === 4) finishPrologue();
  };
  ACT.prologueSkip = function () {
    if (G.ph.page < 3) { G.ph.page = 3; showProloguePage(); } else finishPrologue();
  };
  ACT.codenamePick = function (a) { pickCodename(+a); };
  ACT.codenameOk = function () {
    A.save.codename = C.CODENAMES[G.ph.pick];
    A.writeSave();
    G.ph.page = 4;
    A.sfx('stamp');
    showProloguePage();
  };
  function finishPrologue() {
    A.save.prologueSeen = true;
    A.writeSave();
    A.showRuleOnce(0, function () { A.setState('TITLE'); });
  }

  // ---------------------------------------------------------------
  // 任務ファイル（章選び）
  // ---------------------------------------------------------------
  S.FILE_SELECT = {
    enter: function () {
      var files = Story.CHAPTERS.map(function (ch, i) {
        var st = A.save.chapters[i];
        if (!st.unlocked) {
          return '<button class="file locked" disabled><span class="file-no">' + ch.no + '</span><span class="file-title">？？？</span><span class="seal">機密</span></button>';
        }
        var stamp = st.stamp && STAMP_LABEL[st.stamp] ? '<span class="file-stamp stamp-' + st.stamp + '">' + st.stamp + '</span>' : '';
        return '<button class="file" data-act="story" data-arg="' + i + '"><span class="file-no">' + ch.no + '</span>' +
          '<span class="file-title">' + esc(ch.title) + '</span><span class="file-sub">' + ch.label + '・' + ch.missions.length + '任務' +
          (st.cleared ? '・済' : '') + (st.resume ? '・その' + Progress.nextMissionNo(A.save, i) + 'から' : '') + '</span>' + stamp + '</button>';
      }).join('');
      // 途中まで進んだ章は「最初から」も選べる
      var fresh = Story.CHAPTERS.map(function (ch, i) {
        return A.save.chapters[i].resume ? '<button class="btn" data-act="storyFresh" data-arg="' + i + '">' + ch.label + 'を最初から</button>' : '';
      }).join('');
      A.setPanel(
        '<div class="sheet">' +
          '<h2>任務ファイル</h2>' +
          '<p>章の判子は、章の任務のいちばん低い評価（S＝金・A＝朱・B＝墨）。何度でも遊び直せます。</p>' +
          '<div class="shelf">' + files + '</div>' +
          fresh +
          '<button class="btn" data-act="toTitle">もどる</button>' +
        '</div>');
    },
    key: function (k) { if (k === 'Escape') A.setState('TITLE'); }
  };

  // ---------------------------------------------------------------
  // 資料室（機密ファイル・機密資料・掟・会話記録・コードネーム）
  // ---------------------------------------------------------------
  var ARCHIVE_TABS = [['files', '機密ファイル'], ['docs', '機密資料'], ['rules', '掟'], ['talks', '会話記録'], ['name', '名札']];

  S.ARCHIVE = {
    enter: function () { G.ph.tab = G.archiveTab || 'files'; showArchive(); },
    key: escToTitle
  };

  function showArchive() {
    var tab = G.ph.tab;
    var tabs = ARCHIVE_TABS.map(function (t) {
      return '<button class="chip' + (t[0] === tab ? ' on' : '') + '" data-act="archiveTab" data-arg="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    A.setPanel(
      '<div class="sheet archive">' +
        '<h2>資料室</h2>' +
        '<div class="row wrap tabs">' + tabs + '</div>' +
        '<div class="archive-list">' + archiveBody(tab) + '</div>' +
        '<button class="btn" data-act="toTitle">もどる</button>' +
      '</div>');
  }

  // 資料の1枚。key が写真の絵（NN.DOC_PICTURES）にあれば Canvas の写真、なければ1文字
  function docCard(title, text, locked, lockText, mark, key) {
    if (locked) return '<div class="doc locked"><div class="doc-photo">？</div><div class="doc-body"><b>■■■■■</b><p>' + esc(lockText) + '</p></div></div>';
    var pic = key && NN.DOC_PICTURES && NN.DOC_PICTURES[key]
      ? '<canvas class="doc-photo" data-pic="' + NN.DOC_PICTURES[key] + '"></canvas>'
      : '<div class="doc-photo">' + esc(mark) + '</div>';
    return '<div class="doc">' + pic + '<div class="doc-body"><b>' + esc(title) + '</b><p>' + esc(text) + '</p></div></div>';
  }
  A.docCard = docCard;

  function archiveBody(tab) {
    var save = A.save;
    if (tab === 'files') {
      return Story.CHAPTERS.map(function (ch, i) {
        return docCard('機密ファイル' + (i + 1) + '「' + ch.file.title + '」', ch.file.text, !save.chapters[i].cleared, ch.label + 'をクリアで解禁', ch.file.title.charAt(0), ch.file.title);
      }).join('');
    }
    if (tab === 'docs') {
      var r = Progress.rankIndex(save);
      return Story.ARCHIVES.map(function (d) {
        return docCard(C.RANK_NAMES[d.rank] + '「' + d.title + '」', d.text, r < d.rank, '階級「' + C.RANK_NAMES[d.rank] + '」で解禁', d.title.charAt(0), d.title);
      }).join('');
    }
    if (tab === 'rules') {
      return Story.RULES.map(function (rule, i) {
        return docCard(rule.name + '「' + rule.title + '」', rule.text, !save.rulesSeen[i], 'まだ教わっていない掟', '掟');
      }).join('');
    }
    if (tab === 'talks') {
      var out = '';
      Story.CHAPTERS.forEach(function (ch, i) {
        var lines = [];
        ch.missions.forEach(function (m, k) {
          if (!save.chapters[i].talkSeen[k]) return;
          lines.push('<li class="talk-place">' + esc(m.place) + '</li>');
          m.talk.forEach(function (l) { lines.push('<li>' + A.faceIcon(l.who) + (l.who === 'ナレ' ? '' : '<b>' + esc(l.who) + '</b>') + esc(Story.fill(l.text, A.codename())) + '</li>'); });
        });
        if (lines.length) out += '<div class="talk-log"><h3>' + ch.label + '「' + esc(ch.title) + '」</h3><ul>' + lines.join('') + '</ul></div>';
      });
      return out || '<p class="empty">まだ会話の記録はない。</p>';
    }
    // 名札（コードネームを変える）
    var chips = C.CODENAMES.map(function (n) {
      return '<button class="chip big-chip' + (n === A.codename() ? ' on' : '') + '" data-act="codenameSet" data-arg="' + n + '">' + n + '</button>';
    }).join('');
    var ni = Progress.nextRankInfo(save);
    return '<div class="nametag"><span class="nametag-rank">' + esc(A.rankName()) + '</span><span class="nametag-name">' + esc(A.codename()) + '</span></div>' +
      '<p>功績 ' + NN.Share.withComma(save.merit) + ' 点' + (ni ? '　次の「' + ni.name + '」まで あと ' + NN.Share.withComma(ni.need) + ' 点' +
        (ni.lockedBy >= 0 ? '（' + Story.CHAPTERS[ni.lockedBy].label + 'クリアも必要）' : '') : '') + '</p>' +
      '<p>コードネームを変える</p><div class="row wrap">' + chips + '</div>';
  }

  ACT.archiveTab = function (a) { G.ph.tab = a; G.archiveTab = a; showArchive(); };
  ACT.codenameSet = function (a) { if (C.CODENAMES.indexOf(a) >= 0) { A.save.codename = a; A.writeSave(); showArchive(); } };

  // ---------------------------------------------------------------
  // 任務番号の入力
  // ---------------------------------------------------------------
  S.CODE_INPUT = {
    enter: function () {
      A.setPanel(
        '<div class="sheet">' +
          '<h2>任務番号で遊ぶ</h2>' +
          '<p>4桁の任務番号を入れると、その番号の任務を続けて遊べます（連続任務と同じルール・同じ並び）。<br>友達と同じ番号を入れれば、同じ問題で勝負できます。</p>' +
          '<input id="codeField" class="code-field" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="0000">' +
          '<p class="error" id="codeError"></p>' +
          '<button class="btn big primary" data-act="codeStart">この番号で開始</button>' +
          '<button class="btn" data-act="toTitle">もどる</button>' +
        '</div>');
      var f = A.$('codeField');
      f.addEventListener('input', function () { f.value = f.value.replace(/[^0-9]/g, '').slice(0, 4); });
      root.setTimeout(function () { try { f.focus(); } catch (e) { /* 無視 */ } }, 50);
    },
    key: function (k) { if (k === 'Enter') ACT.codeStart(); else escToTitle(k); }
  };

  function readNoField(id) {
    var v = (A.$(id) && A.$(id).value || '').replace(/[^0-9]/g, '');
    if (!v.length) return -1;
    return parseInt(v, 10) % 10000;
  }
  ACT.codeStart = function () {
    var no = readNoField('codeField');
    if (no < 0) { A.$('codeError').textContent = '数字を入れてください'; return; }
    A.startSolo(no, 1, 'code');
  };

  // ---------------------------------------------------------------
  // 班員対抗
  // ---------------------------------------------------------------
  S.RIVAL_SETUP = {
    enter: function () {
      G.ph.players = G.ph.players || C.RIVAL_MIN_PLAYERS;
      var btns = '';
      for (var p = C.RIVAL_MIN_PLAYERS; p <= C.RIVAL_MAX_PLAYERS; p++) {
        btns += '<button class="chip big-chip' + (p === G.ph.players ? ' on' : '') + '" data-act="players" data-arg="' + p + '">' + p + '人</button>';
      }
      A.setPanel(
        '<div class="sheet">' +
          '<h2>班員対抗</h2>' +
          '<p>1台の端末を順番に回して、全員が同じ' + C.RIVAL_MISSIONS + '任務を遊びます。<br>合計点がいちばん高い人が「班長」。身元はばれませんが、人違いは −' + C.RIVAL_WRONG_CONTACT_PENALTY + '点。</p>' +
          '<div class="row">' + btns + '</div>' +
          '<label class="field-label">任務番号（変えてもよい）</label>' +
          '<input id="rivalNo" class="code-field" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="' + A.fmt(A.randomNo()) + '">' +
          '<button class="btn big primary" data-act="rivalStart">開始</button>' +
          '<button class="btn" data-act="toTitle">もどる</button>' +
        '</div>');
    },
    key: function (k) { if (k === 'Enter') ACT.rivalStart(); else escToTitle(k); }
  };
  ACT.players = function (a) {
    G.ph.players = +a;
    var chips = A.el.panel.querySelectorAll('[data-act="players"]');
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('on', chips[i].getAttribute('data-arg') === a);
  };
  ACT.rivalStart = function () {
    var no = readNoField('rivalNo');
    A.startRival(G.ph.players || C.RIVAL_MIN_PLAYERS, no < 0 ? A.randomNo() : no);
  };

  S.HANDOFF = {
    enter: function () {
      var rv = G.run;
      A.setPanel(
        '<button class="handoff" data-act="handoffGo">' +
          '<span class="handoff-big">班員' + (rv.cur + 1) + 'の番です</span>' +
          '<span>端末を渡してください</span>' +
          '<span class="handoff-small">任務番号 ' + A.fmt(rv.no) + '・全' + C.RIVAL_MISSIONS + '任務</span>' +
          '<span class="btn big primary as-label">タップで開始</span>' +
        '</button>');
    },
    key: function (k) { if (k === 'Enter' || k === ' ') ACT.handoffGo(); else escToTitle(k); }
  };
  ACT.handoffGo = function () { A.negaFlip(); A.beginMission(); };

  S.RIVAL_RESULT = {
    enter: function () {
      G.m = null;
      var rv = G.run;
      var order = rv.scores.map(function (s, i) { return { i: i, s: s }; }).sort(function (a, b) { return b.s - a.s; });
      var top = order[0].s;
      var rows = order.map(function (o, k) {
        var rank = 1 + order.filter(function (x) { return x.s > o.s; }).length;
        var chief = o.s === top ? '<span class="chief" style="animation-delay:' + (0.3 + k * 0.1) + 's">班長</span>' : '';
        return '<li><span class="rr-rank">' + rank + '位</span><span class="rr-name">班員' + (o.i + 1) + '</span><b>' + o.s + '点</b>' + chief + '</li>';
      }).join('');
      A.setPanel(
        '<div class="sheet">' +
          '<h2>班員対抗の結果</h2><p>任務番号 ' + A.fmt(rv.no) + '</p>' +
          '<ol class="rival-rank">' + rows + '</ol>' +
          '<button class="btn big primary" data-act="rivalAgain">もう1回（新しい任務番号）</button>' +
          '<button class="btn" data-act="toTitle">タイトルへ</button>' +
        '</div>');
      A.schedule(0.3, function () { A.sfx('stamp'); });
    },
    key: function (k) { if (k === 'Enter') ACT.rivalAgain(); }
  };
  ACT.rivalAgain = function () { A.startRival(G.run.players, A.randomNo()); };
})(window);
