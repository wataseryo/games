/*
 * scene-stakeout.js — ①張り込み（見張り → 4択で報告）。掟その一「書くな、覚えろ」
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G;
  var S = A.SCREENS, esc = A.esc;
  var KEY_CHOICE = { '1': 0, '2': 1, '3': 2, '4': 3 };

  // ---- 見張り ----
  S.STAKEOUT_SHOW = {
    enter: function () {
      G.ph.left = G.m.stakeout.showSec;
      G.ph.beeped = false;
      A.setPanel('<div class="stage-note"><b>①張り込み</b><span>落ち合う場所を先に見ておく。写真は撮れない——目で覚えよう。服の色・持ち物・帽子・めがね・並び順。</span></div>');
    },
    update: function (dt) {
      G.ph.left -= dt;
      if (!G.ph.beeped && G.ph.left <= C.STAKEOUT_BEEP_SEC) { G.ph.beeped = true; A.sfx('beep'); }
      if (G.ph.left <= 0) A.setState('STAKEOUT_QUIZ');
    }
  };

  // ---- 報告（質問） ----
  S.STAKEOUT_QUIZ = {
    enter: function () { G.ph.q = 0; showQuestion(); },
    key: function (k) { if (k in KEY_CHOICE) answerStakeout(KEY_CHOICE[k]); }
  };

  function showQuestion() {
    var q = G.m.stakeout.questions[G.ph.q];
    G.ph.qStart = G.stateTime;
    G.ph.answered = false;
    G.ph.reveal = false;
    A.setPanel(
      '<div class="question"><span class="q-count">暗室への報告 ' + (G.ph.q + 1) + '/' + G.m.stakeout.questions.length + '</span>' + esc(q.text) + '</div>' +
      A.choiceButtons(q.choices));
    A.applyDebugReveal();
  }

  function answerStakeout(i) {
    var q = G.m.stakeout.questions[G.ph.q];
    if (G.ph.answered || A.isBusy() || i >= q.choices.length) return;
    G.ph.answered = true;
    G.ph.reveal = true;
    var ok = i === q.answerIndex;
    var buttons = A.el.panel.querySelectorAll('.card');
    buttons[q.answerIndex].classList.add('right');
    if (ok) {
      var fast = G.stateTime - G.ph.qStart <= C.STAKEOUT_FAST_SEC;
      A.addScore(C.SCORE_STAKEOUT_CORRECT + (fast ? C.SCORE_STAKEOUT_FAST : 0));
      A.stampOn(buttons[i], '済');
      A.sfx('correct');
    } else {
      buttons[i].classList.add('wrong');
      A.addMiss();
      A.sfx('wrong');
    }
    G.res.stakeout.push({ text: q.text, ok: ok, answer: q.choices[q.answerIndex].label });
    A.schedule(ok ? C.FEEDBACK_SEC : C.FEEDBACK_LONG_SEC, function () {
      A.continueOr(function () {
        G.ph.q++;
        if (G.ph.q < G.m.stakeout.questions.length) showQuestion();
        else A.nextStep();
      });
    });
  }

  S.STAKEOUT_QUIZ.answer = answerStakeout;
})(window);
