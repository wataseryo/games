/*
 * scene-cipher.js — ②暗号（商店街放送の特売にまぎれた暗号を五十音表で読む）。掟その二「一通で全部を伝えるな」
 * 解いた言葉が、最終段の決め手になる。失敗しても「暗室が再送」で決め手は必ず渡す。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, Kana = NN.Kana;
  var S = A.SCREENS, ACT = A.ACTIONS, esc = A.esc;
  var KEY_CHOICE = { '1': 0, '2': 1, '3': 2, '4': 3 };
  // かささぎの読み上げ（見た目だけ。答えには関係しない）
  var SALE_LINES = ['本日の特売、だいこん……', '本日の特売、キャベツ……', '本日の特売、おとうふ二丁……', '本日の特売、たまご……', '本日の特売、みかん……'];
  // 暗号の届き方（物語の章で変わる。A.cipherVia() が scene-story.js の表から選ぶ）。見た目と音だけで、問題には関係しない
  //   tag: 枠の左上の札 / lines: 前置きの1行 / sounds: [すぐ鳴らす音, 0.5秒後の音]
  var VIA = {
    broadcast: { tag: '放送', lines: SALE_LINES, sounds: ['chimeBroadcast', 'radio'] },
    photoBack: { tag: '写真の裏', lines: ['店先写真の裏に、鉛筆の走り書き……', '現像袋の写真の裏に、小さな字……'], sounds: ['peek', 'paper'] },
    board: { tag: '伝言板', lines: ['松の湯の伝言板に、チョークの伝言……', '駅の伝言板に、見覚えのある字……'], sounds: ['brush', 'tap'] },
    tofu: { tag: '値札', lines: ['豆腐屋の値札の裏に、墨の字……', '「木綿 一丁」の値札の裏に……'], sounds: ['paper', 'brush'] }
  };

  S.CIPHER = {
    enter: function () {
      var cp = G.m.cipher, ph = G.ph;
      ph.left = cp.timeSec; ph.tries = 0; ph.sel = -1; ph.done = false; ph.revealed = 0;
      A.setTimerBar(cp.timeSec, cp.timeSec);
      var viaName = A.cipherVia ? A.cipherVia() : 'broadcast', via = VIA[viaName] || VIA.broadcast;
      A.sfx(via.sounds[0]);
      A.schedule(0.5, function () { A.sfx(via.sounds[1]); });
      var tokens = cp.tokens.map(function (t, k) {
        var mark = t.loose ? '<sup>' + t.mark + '</sup>' : '';
        return '<button class="ctok hidden" data-act="tok" data-arg="' + k + '">' + esc(t.text) + mark + '</button>';
      }).join('');
      var hint = cp.firstCharHint
        ? '<p class="hint">見本: 1文字目「' + esc(cp.tokens[0].text) + '」を ' + esc(cp.keyLabel) + ' →「' + esc(cp.firstCharHint) + '」</p>' : '';
      var forWhat = G.m.disguise ? '（④見破りの「変えないもの」）' : '（連絡員の手がかり）';
      A.setPanel(
        '<div class="stage-note small"><b>②暗号</b><span>暗号の文字をタップすると表で光る。鍵の数だけずらして読もう' + forWhat + '。</span></div>' +
        '<div class="radio via-' + viaName + '"><div class="sale"><span class="speaker">' + esc(via.tag) + '</span>' + esc(via.lines[G.m.no % via.lines.length]) + '</div>' +
          '<div class="ctoks">' + tokens + '</div>' +
          '<div class="key">鍵 <b>' + esc(cp.keyLabel) + '</b></div></div>' + hint +
        kanaTableHtml() +
        '<p class="table-note">表は ↓ の順（あいうえお→かきくけこ…→ん→あ）。空きマスは数えない。濁点（゛）はそのまま付ける。</p>' +
        A.choiceButtons(cp.choices.map(function (w) { return { label: w }; }), 'cipher-choices'));
      A.applyDebugReveal();
    },
    update: function (dt) {
      var ph = G.ph;
      revealTokens();
      if (ph.done) return;
      ph.left -= dt;
      A.setTimerBar(ph.left, G.m.cipher.timeSec);
      if (ph.left <= -C.TIMEOUT_GRACE_SEC) cipherTimeout();
    },
    key: function (k) {
      if (k in KEY_CHOICE) answerCipher(KEY_CHOICE[k]);
      else if (k === 'ArrowLeft') selectToken(Math.max(0, G.ph.sel - 1));
      else if (k === 'ArrowRight') selectToken(Math.min(G.m.cipher.tokens.length - 1, G.ph.sel + 1));
    }
  };

  function kanaTableHtml() {
    var html = '<div class="kana-table">';
    for (var row = 0; row < 5; row++) {
      for (var col = 0; col < Kana.TABLE_COLUMNS.length; col++) {
        var ch = Kana.TABLE_COLUMNS[col][row];
        html += ch ? '<span class="kcell" data-ch="' + ch + '">' + ch + '</span>' : '<span class="kcell empty"></span>';
      }
    }
    return html + '</div>';
  }

  // 暗号文が1文字ずつ現れる（ノイズの中から）
  function revealTokens() {
    var toks = A.el.panel.querySelectorAll('.ctok');
    var n = Math.min(toks.length, Math.floor(G.stateTime / C.CIPHER_REVEAL_CHAR_SEC) + 1);
    for (var k = G.ph.revealed; k < n; k++) toks[k].classList.remove('hidden');
    G.ph.revealed = n;
  }

  function selectToken(k) {
    if (k < 0) k = 0;
    G.ph.sel = k;
    var base = G.m.cipher.tokens[k].base;
    var toks = A.el.panel.querySelectorAll('.ctok');
    for (var i = 0; i < toks.length; i++) toks[i].classList.toggle('sel', i === k);
    var cells = A.el.panel.querySelectorAll('.kcell');
    for (var c = 0; c < cells.length; c++) cells[c].classList.toggle('lit', cells[c].getAttribute('data-ch') === base);
    A.sfx('tap');
  }

  function answerCipher(i) {
    var ph = G.ph, cp = G.m.cipher;
    if (ph.done || A.isBusy() || i >= cp.choices.length) return;
    var buttons = A.el.panel.querySelectorAll('.card');
    if (buttons[i].disabled) return;
    if (i === cp.answerIndex) {
      ph.done = true;
      var first = ph.tries === 0;
      A.addScore(first ? C.SCORE_CIPHER_FIRST + Math.floor(Math.max(0, ph.left)) * C.SCORE_PER_SEC_LEFT : C.SCORE_CIPHER_SECOND);
      G.res.cipher = { result: first ? 'first' : 'second' };
      buttons[i].classList.add('right');
      A.stampOn(buttons[i], '済');
      A.sfx('correct');
      showKey('解読：');
      A.schedule(C.FEEDBACK_SEC + 0.4, A.stepDone);
      return;
    }
    // 誤答: 札が消えて、もう一度選べる（身元発覚のあるモードでは2回目の誤答で暗室が再送）
    ph.tries++;
    buttons[i].classList.add('wrong');
    buttons[i].disabled = true;
    A.addMiss();
    A.sfx('wrong');
    if (A.busted() || (!A.rivalRules() && ph.tries >= 2)) cipherResend('fail');
  }

  function cipherTimeout() {
    if (G.ph.done) return;
    A.addMiss();
    A.sfx('timeout');
    cipherResend('timeout');
  }

  // 「暗室が再送」: 正解を見せて次の段へ（決め手は必ず渡す）
  function cipherResend(result) {
    var ph = G.ph, cp = G.m.cipher;
    ph.done = true;
    G.res.cipher = { result: result };
    var buttons = A.el.panel.querySelectorAll('.card');
    buttons[cp.answerIndex].classList.add('right');
    var radio = A.el.panel.querySelector('.radio');
    if (radio) radio.insertAdjacentHTML('beforeend', '<div class="resend">暗室が再送: 「' + esc(cp.answer) + '」</div>');
    showKey('暗室が再送：');
    A.schedule(C.FEEDBACK_LONG_SEC + 0.6, A.stepDone);
  }

  function showKey(lead) {
    var radio = A.el.panel.querySelector('.radio');
    if (radio) radio.insertAdjacentHTML('afterend', A.keyNotice('cipher', lead));
  }

  S.CIPHER.answer = answerCipher;
  ACT.tok = function (a) { selectToken(+a); };
})(window);
