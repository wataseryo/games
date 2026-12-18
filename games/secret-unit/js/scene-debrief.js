/*
 * scene-debrief.js — 報告書（任務の終わり）と身元発覚（ゲームオーバー）
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, Progress = NN.Progress, Story = NN.Story;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;
  var REPORT_STAMP_HIT_SEC = 0.68;   // 報告書の評価の判子が当たる時刻（style.css の rankStamp と合わせる）

  // ---------------------------------------------------------------
  // 報告書
  // ---------------------------------------------------------------
  S.DEBRIEF = {
    enter: function () {
      var res = G.res, m = G.m, run = G.run;
      var rows = m.steps.map(function (step) { return STEP_ROWS[step](res); }).join('');
      A.setPanel(
        '<div class="report develop">' +
          '<div class="report-head"><span>任務報告書</span><span>' + esc(A.missionLabel()) + '・No.' + A.fmt(m.no) + '</span></div>' +
          '<div class="report-place">' + esc(C.MISSION_TYPES[m.type].name) + '：' + esc(A.storyMission() ? A.storyMission().briefing : m.briefing) + '</div>' +
          '<ul class="report-rows">' + rows + '</ul>' +
          (res.perfect ? '<p class="perfect">完璧な任務 +' + C.SCORE_PERFECT_MISSION + (A.canBust() ? '（怪しまれ度 -1）' : '') + '</p>' : '') +
          '<p class="report-score">この任務 <b>' + res.points + '</b> 点　合計 <b>' + A.totalScore() + '</b> 点</p>' +
          '<div class="rank-stamp rank-' + res.rank + '">' + res.rank + '</div>' +
        '</div>' + meritBar() +
        '<button class="btn big primary" data-act="next">' + nextLabel() + '</button>' +
        (run.mode === 'solo' || run.mode === 'code' ? '<button class="btn" data-act="retire">ここで切り上げる</button>' : ''));
      A.sfx('develop');
      // 評価の判子が紙に当たる瞬間（style.css .rank-stamp: 遅れ0.4秒＋0.3秒）に「ドン」。S は金の音を足す
      A.schedule(REPORT_STAMP_HIT_SEC, function () { A.sfx('stamp'); if (res.rank === 'S') A.sfx('rankUp'); });
    },
    key: function (k) { if (k === 'Enter' || k === ' ') A.nextAfterDebrief(); }
  };
  ACT.next = function () { A.nextAfterDebrief(); };
  ACT.retire = function () { A.withRankUp(function () { G.run.retired = true; A.setState('GAMEOVER'); }); };

  function nextLabel() {
    var run = G.run;
    if (run.mode === 'story') return '暗室へもどる';
    if (run.mode === 'daily') return run.index < C.DAILY_MISSIONS ? '次の任務へ' : '今日の結果へ';
    if (run.mode === 'rival') {
      if (run.step < C.RIVAL_MISSIONS - 1) return '次の任務へ';
      return run.cur + 1 < run.players ? '次の班員へ' : '結果発表へ';
    }
    return '次の任務へ';
  }

  // 次の階級までの細いバー（班員対抗では出さない）
  function meritBar() {
    if (G.run.mode === 'rival') return '';
    var ni = Progress.nextRankInfo(A.save);
    if (!ni) return '<p class="merit-note">階級：' + esc(A.rankName()) + '（最上位）</p>';
    var lock = ni.lockedBy >= 0 && ni.need === 0 ? '（' + Story.CHAPTERS[ni.lockedBy].label + 'クリアで昇格）' : '';
    return '<div class="merit"><div class="merit-label">' + esc(A.rankName()) + ' → ' + esc(ni.name) + '　あと ' + NN.Share.withComma(ni.need) + ' 点' + lock + '</div>' +
      '<div class="merit-bar"><i style="width:' + Math.round(ni.ratio * 100) + '%"></i></div></div>';
  }

  function okMark(ok) { return ok ? '<i class="ok">○</i>' : '<i class="ng">×</i>'; }

  var STEP_ROWS = {
    stakeout: function (res) {
      return res.stakeout.map(function (s) {
        return '<li>' + okMark(s.ok) + '①' + esc(s.text) + (s.ok ? '' : '<span class="fix">正解: ' + esc(s.answer) + '</span>') + '</li>';
      }).join('');
    },
    cipher: function (res) {
      var cp = G.m.cipher, r = res.cipher ? res.cipher.result : 'none';
      var label = { first: '一発で解読', second: '2回目で解読', fail: '読み違え（暗室が再送）', timeout: '時間切れ（暗室が再送）', none: '—' }[r];
      var cipherText = cp.tokens.map(function (t) { return t.text + (t.loose ? t.mark : ''); }).join('');
      return '<li>' + okMark(r === 'first') + '②' + label +
        '<span class="fix">' + esc(cipherText) + ' を ' + esc(cp.keyLabel) + ' →「' + esc(cp.answer) + '」</span></li>';
    },
    interview: function (res) {
      var iv = G.m.interview, r = res.interview ? res.interview.result : 'none';
      var label = { first: 'にせ者を一発で見破った', second: '2回目で見破った', fail: '見破れず（常連さんの耳打ち）', timeout: '時間切れ（常連さんの耳打ち）', none: '—' }[r];
      var html = '<li>' + okMark(r === 'first') + '⑤' + label + '</li>';
      if (r !== 'first') {
        var partner = NN.GenInterview.liarConflictPartner(iv);
        html += '<li class="sub">にせ者は ' + C.INTERVIEW_WITNESS_NAMES[iv.liar] + '：「' + esc(iv.statements[iv.liar].text) + '」は' +
          (partner ? '「' + esc(partner.text) + '」とぶつかっていた' : 'ほかの話とぶつかっていた') + '</li>';
      }
      return html;
    },
    contact: function (res) {
      var ct = G.m.contact, r = res.final;
      var label = r.result === 'ok' ? '接触成功（残り' + Math.floor(r.left) + '秒）' : (r.result === 'timeout' ? '時間切れ（未完了）' : '未完了');
      var html = '<li>' + okMark(r.result === 'ok' && !r.wrongs.length) + '③' + label + '</li>';
      r.wrongs.forEach(function (i) {
        var c = NN.GenContact.firstFailedClue(ct, i);
        html += '<li class="sub">' + (i + 1) + '番の人は「' + esc(c ? c.text : '?') + '」に合わなかった</li>';
      });
      if (r.result !== 'ok') html += '<li class="sub">連絡員は左から ' + (ct.target + 1) + ' 番目の人</li>';
      return html;
    },
    disguise: function (res) {
      var dg = G.m.disguise, r = res.final;
      var label = r.result === 'ok' ? '見破った（残り' + Math.floor(r.left) + '秒）' : (r.result === 'timeout' ? '時間切れ（未完了）' : '未完了');
      var html = '<li>' + okMark(r.result === 'ok' && !r.wrongs.length) + '④' + label + '</li>';
      r.wrongs.forEach(function (i) {
        var name = NN.GenDisguise.mismatchName(dg, i);
        html += '<li class="sub">' + (i + 1) + '番の人は ' + esc(name || '?') + ' が写真とちがった' + (dg.decoys.indexOf(i) >= 0 ? '（おとり）' : '') + '</li>';
      });
      if (r.result !== 'ok') html += '<li class="sub">本人は左から ' + (dg.target + 1) + ' 番目の人</li>';
      return html;
    }
  };

  // ---------------------------------------------------------------
  // 身元発覚（連続任務・任務番号では「ここで切り上げる」もここへ来る: run.retired）
  // ---------------------------------------------------------------
  S.GAMEOVER = {
    enter: function () {
      var run = G.run;
      A.sfx(run.retired ? 'stamp' : 'shutterDown');
      if (run.mode === 'story') { Progress.recordBust(A.save, run.chapter); A.writeSave(); storyGameOver(); return; }
      var save = A.save;
      A.noteBest();
      A.writeSave();
      // 「あと○点」は、始めたときの自己ベストと比べる（途中の任務でも自己ベストは保存している）
      var prevBestScore = run.bestAtStart.score, prevBestMissions = run.bestAtStart.missions;
      var newBest = run.score > prevBestScore || run.done > prevBestMissions;
      var near = '';
      if (newBest) near = '<p class="newbest">自己ベスト更新！</p>';
      else if (prevBestScore - run.score > 0) near = '<p class="near">あと <b>' + (prevBestScore - run.score) + '</b> 点で自己ベスト' +
        (prevBestMissions - run.done === 1 ? '（あと1任務で任務数も並ぶ）' : '') + '</p>';
      A.setPanel(
        '<div class="gameover">' +
          (run.retired ? '<p class="go-title calm">本日の任務は、ここまで</p>'
            : '<div class="shutter"><div class="closed-sign">本日は閉店しました</div></div><p class="go-title">身元がばれた…</p>') +
          '<p class="go-stats">こなした任務 <b>' + run.done + '</b>　合計 <b>' + run.score + '</b> 点</p>' + near +
          '<p class="go-best">自己ベスト: ' + save.best.missions + ' 任務 / ' + save.best.score + ' 点</p>' +
          '<p class="go-no">この作戦の任務番号 <b>' + A.fmt(run.startNo) + '</b>（タイトルの「任務番号」に入れると、同じ任務に挑戦できる）</p>' +
          '<button class="btn huge primary" data-act="retry">もう1回</button>' +
          '<button class="btn" data-act="toTitle">タイトルへ</button>' +
        '</div>');
    },
    key: function (k) {
      if (k !== 'r' && k !== 'Enter' && k !== ' ') return;
      if (G.run.mode === 'story') ACT.storyRetry(); else ACT.retry();
    }
  };

  function storyGameOver() {
    A.setPanel(
      '<div class="gameover">' +
        '<div class="shutter"><div class="closed-sign">本日は閉店しました</div></div>' +
        '<p class="go-title">身元がばれた…</p>' +
        '<p class="go-stats">' + esc(A.missionLabel()) + ' を最初からやり直します（怪しまれ度 ' + C.STORY_RETRY_SUSPICION + '）。</p>' +
        '<button class="btn huge primary" data-act="storyRetry">身を隠して出直す</button>' +
        '<button class="btn" data-act="toShelfNow">ファイルの棚へ</button>' +
      '</div>');
  }

  ACT.retry = function () { A.withRankUp(function () { A.startSolo(G.run.mode === 'code' ? G.run.startNo : A.randomNo(), 1, G.run.mode); }); };
  ACT.storyRetry = function () { A.retryStoryMission(); };
  ACT.toShelfNow = function () { A.setState('FILE_SELECT'); };
})(window);
