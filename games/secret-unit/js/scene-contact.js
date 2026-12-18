/*
 * scene-contact.js — ③接触（手がかりにすべて合う連絡員を1人選ぶ）。掟その三「顔を知る者は少なく」
 * 人を選ぶ部品（PersonPick）は④見破りでも使う。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;
  var KEY_MEMO = { q: 0, w: 1, e: 2, r: 3 };

  // ---------------------------------------------------------------
  // 人を選ぶ部品（③④共通）: 人をタップ → ボタン（または同じ人をもう一度）で決定。
  // 選んだ直後（PICK_AGAIN_GUARD_SEC）の二度押しは、うっかりとみなして無視する
  //   cfg = { count(), target(), confirm(), buttonLabel(sel) }
  // ---------------------------------------------------------------
  var PersonPick = {
    reset: function (n) {
      var ph = G.ph;
      ph.sel = -1; ph.wrong = []; ph.done = false; ph.success = false; ph.revealTarget = false;
      ph.dimmed = []; for (var i = 0; i < n; i++) ph.dimmed.push(false);
    },
    selectable: function (i, n) { return i >= 0 && i < n && G.ph.wrong.indexOf(i) < 0; },
    select: function (i, n, cfg) {
      var ph = G.ph;
      if (ph.done || A.isBusy() || !PersonPick.selectable(i, n)) return;
      if (i === ph.sel) { if (!A.justPicked()) cfg.confirm(); return; }
      ph.sel = i;
      ph.selAt = G.clock;
      A.sfx('select');
      PersonPick.updateButton(cfg);
    },
    move: function (dir, n, cfg) {
      var i = G.ph.sel;
      if (G.ph.done) return;
      if (i < 0) i = dir > 0 ? -1 : n;
      for (var step = 0; step < n; step++) {
        i += dir;
        if (i < 0 || i >= n) return;
        if (PersonPick.selectable(i, n)) { G.ph.sel = i; A.sfx('select'); PersonPick.updateButton(cfg); return; }
      }
    },
    updateButton: function (cfg) {
      var b = A.el.panel.querySelector('.pick-btn');
      if (!b) return;
      var ok = G.ph.sel >= 0 && !G.ph.done;
      b.disabled = !ok;
      A.pickButtonText(b, ok ? cfg.buttonLabel(G.ph.sel) : '', G.ph.done ? '…' : '人をタップして選ぶ');
    },
    // 人違い（その人は灰色になり続行）。身元がばれたら正解を見せて GAMEOVER
    wrong: function (cfg) {
      var ph = G.ph;
      ph.wrong.push(ph.sel);
      G.res.final.wrongs.push(ph.sel);
      ph.sel = -1;
      A.addMiss();
      A.finalWrongPenalty();
      PersonPick.updateButton(cfg);
      if (A.busted()) { ph.done = true; ph.revealTarget = true; A.schedule(C.FEEDBACK_LONG_SEC, function () { A.setState('GAMEOVER'); }); }
    },
    success: function (base, cfg) {
      var ph = G.ph;
      ph.done = true; ph.success = true;
      var left = Math.max(0, ph.left);
      A.addScore(base + Math.floor(left) * C.SCORE_PER_SEC_LEFT);
      G.res.final.result = 'ok';
      G.res.final.left = left;
      PersonPick.updateButton(cfg);
      A.schedule(C.FINAL_SUCCESS_SEC, A.finishMission);
    },
    timeout: function (cfg) {
      var ph = G.ph;
      ph.done = true; ph.revealTarget = true;
      G.res.final.result = 'timeout';
      A.addMiss();
      A.sfx('timeout');
      PersonPick.updateButton(cfg);
      A.schedule(C.FEEDBACK_LONG_SEC + 0.4, function () { A.continueOr(A.finishMission); });
    }
  };
  A.PersonPick = PersonPick;

  // 選んだ直後か（⑤でも使う）
  A.justPicked = function () { return G.clock - G.ph.selAt < C.PICK_AGAIN_GUARD_SEC; };
  // 決定ボタンの文字。label があれば「もう一度タップで決定」を添える（⑤でも使う）
  A.pickButtonText = function (b, label, idle) {
    b.innerHTML = label ? esc(label) + '<small>同じ人をもう一度タップでも決定</small>' : esc(idle);
  };

  // ---------------------------------------------------------------
  // ③接触
  // ---------------------------------------------------------------
  var CONTACT = {
    confirm: confirmContact,
    buttonLabel: function (sel) { return (sel + 1) + '番の人に接触'; }
  };

  S.CONTACT = {
    enter: function () {
      var ct = G.m.contact, ph = G.ph;
      PersonPick.reset(ct.lineup.length);
      ph.left = ct.timeSec;
      ph.toggled = ct.clues.map(function () { return false; });
      var assist = G.m.cfg.memoAssist;
      var keyFrom = ct.keyFrom || 'cipher';
      var rows = ct.clues.map(function (c, k) {
        var badge = ct.keyClueIds.indexOf(c.id) >= 0 ? '<em>' + NN.Mission.KEY_SOURCE_LABEL[keyFrom] + '</em>' : '';
        var keyHint = assist ? '<small>' + 'QWER'.charAt(k) + '</small>' : '<small>・</small>';
        return '<button class="memo-row' + (assist ? '' : ' fixed') + (badge ? ' key' : '') + '" data-act="memo" data-arg="' + k + '">' + keyHint + esc(c.text) + badge + '</button>';
      }).join('');
      A.setPanel(
        '<div class="stage-note small"><b>③接触</b><span>連絡員の顔はだれも知らない。手がかりに<b>すべて</b>合う1人を選ぼう。' +
          (assist ? '手がかりをタップすると合わない人が薄くなる。' : '') + '</span></div>' +
        '<div class="memo">' + rows + '</div>' +
        '<button class="btn big primary pick-btn" data-act="pickConfirm" disabled>人をタップして選ぶ</button>');
    },
    update: function (dt) {
      var ph = G.ph;
      if (ph.done) return;
      ph.left -= dt;
      A.setTimerBar(ph.left, G.m.contact.timeSec);
      if (ph.left <= -C.TIMEOUT_GRACE_SEC) PersonPick.timeout(CONTACT);
    },
    key: function (k) {
      var n = G.m.contact.lineup.length;
      if (k in KEY_MEMO) toggleMemo(KEY_MEMO[k]);
      else if (k === 'ArrowLeft') PersonPick.move(-1, n, CONTACT);
      else if (k === 'ArrowRight') PersonPick.move(1, n, CONTACT);
      else if (k === 'Enter' || k === ' ') confirmContact();
    },
    pointer: function (cssX, cssY) {
      var i = NN.Render.personIndexAt(cssX, cssY);
      if (i >= 0) PersonPick.select(i, G.m.contact.lineup.length, CONTACT);
    }
  };

  function toggleMemo(k) {
    var ct = G.m.contact, ph = G.ph;
    if (!G.m.cfg.memoAssist || k >= ct.clues.length || ph.done) return;
    ph.toggled[k] = !ph.toggled[k];
    var rows = A.el.panel.querySelectorAll('.memo-row');
    rows[k].classList.toggle('on', ph.toggled[k]);
    for (var i = 0; i < ct.lineup.length; i++) {
      var dim = false;
      for (var c = 0; c < ct.clues.length; c++) if (ph.toggled[c] && !ct.clues[c].test(i, ct.lineup)) dim = true;
      ph.dimmed[i] = dim;
    }
    A.sfx('paper');
  }

  function confirmContact() {
    var ph = G.ph, ct = G.m.contact;
    if (ph.done || A.isBusy() || ph.sel < 0) return;
    if (ph.sel === ct.target) { A.sfx('chime'); PersonPick.success(C.SCORE_CONTACT, CONTACT); return; }
    A.sfx('wrong');
    PersonPick.wrong(CONTACT);
  }

  ACT.memo = function (a) { toggleMemo(+a); };
  S.CONTACT.confirm = confirmContact;
})(window);
