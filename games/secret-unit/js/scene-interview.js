/*
 * scene-interview.js — ⑤聞き込み（常連さんの中のにせ者を、話の食いちがいから見つける）。掟その五「話より、食いちがいを聞け」
 * 吹き出しをタップすると、その証言どおりに地図へ顔コマが置かれる（もう一度で外す）。
 * ぶつかる証言どうしは赤く震える（補助がある任務のみ）。証言が全部出てから時間が減り始める。
 * 正解・失敗どちらでも、最後に「本物の常連さんたちの話」として最終段の決め手を1行渡す。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;
  var KEY_PLACE = { q: 0, w: 1, e: 2, r: 3 };
  var KEY_PICK = { '1': 0, '2': 1, '3': 2, '4': 3 };

  S.INTERVIEW = {
    enter: function () {
      var iv = G.m.interview, ph = G.ph, W = iv.witnessCount;
      A.setTimerBar(iv.timeSec, iv.timeSec);
      ph.left = iv.timeSec; ph.started = false; ph.revealed = 0;
      ph.placed = []; ph.wrong = []; ph.sel = -1; ph.tries = 0; ph.done = false; ph.success = false; ph.revealLiar = false;
      for (var w = 0; w < W; w++) ph.placed.push(false);
      ph.clash = [];
      var rows = iv.statements.map(function (st, k) {
        var name = C.INTERVIEW_WITNESS_NAMES[k];
        return '<div class="wit" id="wit' + k + '">' +
          '<button class="wit-face" data-act="witSel" data-arg="' + k + '"><span>' + name.charAt(0) + '</span><small>' + name + '</small></button>' +
          '<button class="wit-say hidden" data-act="witPlace" data-arg="' + k + '"><small>' + 'QWER'.charAt(k) + '</small>「' + esc(st.text) + '」</button>' +
        '</div>';
      }).join('');
      var photos = iv.photos.map(function (p, k) {
        return '<div class="wit photo" id="photo' + k + '"><span class="wit-face cam"><span>写</span><small>記録写真</small></span>' +
          '<span class="wit-say fixed">' + esc(p.text) + '</span></div>';
      }).join('');
      var assistNote = iv.assist ? '吹き出しをタップすると地図にコマが置かれ、ぶつかる話は赤く震える。' : '吹き出しをタップすると地図にコマが置かれる（今回は赤く光らない）。';
      A.setPanel(
        '<div class="stage-note small"><b>⑤聞き込み</b><span>' + esc(NN.GenInterview.topicOf(iv).question) + '。<b>うそをつくにせ者は1人</b>。' + assistNote + '</span></div>' +
        '<div class="wits">' + rows + photos + '</div>' +
        (iv.tutorial ? '<p class="hint tutorial hidden" id="ivTutorial">赤く震える話を見よう。ぶつかる話に<b>いつもいる1人</b>が、にせ者。</p>' : '') +
        '<button class="btn big primary pick-btn" data-act="pickConfirm" disabled>にせ者の顔をタップして選ぶ</button>');
    },
    update: function (dt) {
      var ph = G.ph, iv = G.m.interview;
      revealStatements();
      if (ph.done || !ph.started) return;
      ph.left -= dt;
      A.setTimerBar(ph.left, iv.timeSec);
      if (ph.left <= -C.TIMEOUT_GRACE_SEC) interviewTimeout();
    },
    key: function (k) {
      var W = G.m.interview.witnessCount;
      if (k in KEY_PLACE) togglePlace(KEY_PLACE[k]);
      else if (k in KEY_PICK) selectWitness(KEY_PICK[k]);
      else if (k === 'ArrowLeft') moveWitness(-1, W);
      else if (k === 'ArrowRight') moveWitness(1, W);
      else if (k === 'Enter' || k === ' ') confirmInterview();
    },
    confirm: confirmInterview
  };

  // 証言が1つずつ出る。全部出たら時間が減り始める（チュートリアルは全部のコマを置いて見せる）
  function revealStatements() {
    var ph = G.ph, iv = G.m.interview, W = iv.witnessCount;
    var n = Math.min(W, Math.floor(G.stateTime / C.INTERVIEW_STATEMENT_SEC) + 1);
    for (var k = ph.revealed; k < n; k++) {
      var b = A.el.panel.querySelector('#wit' + k + ' .wit-say');
      if (b) b.classList.remove('hidden');
    }
    ph.revealed = n;
    if (!ph.started && n >= W) {
      ph.started = true;
      if (iv.tutorial) {
        for (var w = 0; w < W; w++) ph.placed[w] = true;
        var tip = A.$('ivTutorial'); if (tip) tip.classList.remove('hidden');
        refreshPlaced();
      }
    }
  }

  function togglePlace(w) {
    var ph = G.ph;
    if (w >= G.m.interview.witnessCount || w >= ph.revealed || ph.done) return;
    ph.placed[w] = !ph.placed[w];
    A.sfx('paper');
    refreshPlaced();
  }

  // コマの置き方が変わった: 食いちがいを数え直して、吹き出しの見た目をそろえる
  function refreshPlaced() {
    var ph = G.ph, iv = G.m.interview, W = iv.witnessCount;
    var before = ph.clash.filter(Boolean).length;
    var total = W + iv.photos.length;
    ph.clash = [];
    for (var k = 0; k < total; k++) ph.clash.push(false);
    if (iv.assist) {
      iv.conflicts.forEach(function (pr) {
        var vis = function (i) { return i >= W || ph.placed[i]; };
        if (vis(pr[0]) && vis(pr[1])) { ph.clash[pr[0]] = true; ph.clash[pr[1]] = true; }
      });
    }
    for (var w = 0; w < W; w++) {
      var row = A.$('wit' + w);
      if (!row) continue;
      row.querySelector('.wit-say').classList.toggle('on', ph.placed[w]);
      row.classList.toggle('clash', ph.clash[w]);
    }
    for (var p = 0; p < iv.photos.length; p++) {
      var prow = A.$('photo' + p);
      if (prow) prow.classList.toggle('clash', ph.clash[W + p]);
    }
    if (ph.clash.filter(Boolean).length > before) A.sfx('clash');
  }

  function selectWitness(w) {
    var ph = G.ph;
    if (ph.done || A.isBusy() || w < 0 || w >= G.m.interview.witnessCount || ph.wrong.indexOf(w) >= 0) return;
    if (w === ph.sel) { if (!A.justPicked()) confirmInterview(); return; }
    ph.sel = w;
    ph.selAt = G.clock;
    A.sfx('select');
    updateSelection();
  }
  function moveWitness(dir, W) {
    var i = G.ph.sel < 0 ? (dir > 0 ? -1 : W) : G.ph.sel;
    for (var step = 0; step < W; step++) {
      i += dir;
      if (i < 0 || i >= W) return;
      if (G.ph.wrong.indexOf(i) < 0) { G.ph.sel = i; A.sfx('select'); updateSelection(); return; }
    }
  }

  function updateSelection() {
    var ph = G.ph, W = G.m.interview.witnessCount;
    for (var w = 0; w < W; w++) {
      var row = A.$('wit' + w);
      if (row) row.classList.toggle('sel', w === ph.sel && !ph.done);
    }
    var b = A.el.panel.querySelector('.pick-btn');
    if (!b) return;
    var ok = ph.sel >= 0 && !ph.done;
    b.disabled = !ok;
    A.pickButtonText(b, ok ? C.INTERVIEW_WITNESS_NAMES[ph.sel] + 'が、にせ者だ' : '', ph.done ? '…' : 'にせ者の顔をタップして選ぶ');
  }

  function confirmInterview() {
    var ph = G.ph, iv = G.m.interview;
    if (ph.done || A.isBusy() || ph.sel < 0) return;
    var row = A.$('wit' + ph.sel);
    if (ph.sel === iv.liar) {
      ph.done = true; ph.success = true;
      var first = ph.tries === 0;
      A.addScore(first ? C.SCORE_INTERVIEW_FIRST + Math.floor(Math.max(0, ph.left)) * C.SCORE_PER_SEC_LEFT : C.SCORE_INTERVIEW_SECOND);
      G.res.interview = { result: first ? 'first' : 'second' };
      if (row) row.classList.add('blank');   // 顔カードが真っ白な紙に（「白紙」の正体）
      A.sfx('blankPaper');
      updateSelection();
      showKey('本物の常連さんたちの話：');
      A.schedule(C.FEEDBACK_LONG_SEC + 0.4, A.stepDone);
      return;
    }
    // 人違い: その人は灰色になり、もう一度（身元発覚のあるモードでは2回目でにせ者を明かす）
    ph.tries++;
    ph.wrong.push(ph.sel);
    if (row) row.classList.add('wrong');
    ph.sel = -1;
    A.addMiss();
    A.sfx('wrong');
    updateSelection();
    if (A.busted() || (!A.rivalRules() && ph.tries >= 2)) revealLiar('fail');
  }

  function interviewTimeout() {
    if (G.ph.done) return;
    A.addMiss();
    A.sfx('timeout');
    revealLiar('timeout');
  }

  // にせ者を明かす。決め手は「常連さんの耳打ち」で必ず渡す
  function revealLiar(result) {
    var ph = G.ph, iv = G.m.interview;
    ph.done = true; ph.revealLiar = true;
    G.res.interview = { result: result };
    var row = A.$('wit' + iv.liar);
    if (row) row.classList.add('liar');
    updateSelection();
    showKey('常連さんの耳打ち：');
    A.schedule(C.FEEDBACK_LONG_SEC + 0.8, A.stepDone);
  }

  function showKey(lead) {
    var btn = A.el.panel.querySelector('.pick-btn');
    if (!btn) return;
    btn.insertAdjacentHTML('beforebegin', A.keyNotice('interview', lead));
    A.el.panel.scrollTop = A.el.panel.scrollHeight;   // 背の低い画面でも、決め手が見えるように
  }

  ACT.witSel = function (a) { selectWitness(+a); };
  ACT.witPlace = function (a) { togglePlace(+a); };
})(window);
