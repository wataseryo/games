/*
 * scene-disguise.js — ④見破り（着がえた白紙の者を、写真と見比べて見つける）。掟その四「変わらないものを見よ」
 * 写真が伏せられる段では、伏せた写真をタップ（PC は Shift）すると2秒間だけ表に返せる（1回。時間は止まらない）。
 * 段5以上では、決め手のメモは写真が伏せられてから見せる（先に両方を見比べられないように）。
 */
(function (root) {
  'use strict';
  var NN = root.NN;
  var C = NN.C, A = NN.App, G = A.G, R = NN.Render;
  var S = A.SCREENS, esc = A.esc;
  var PersonPick = A.PersonPick;

  var DISGUISE = {
    confirm: confirmDisguise,
    buttonLabel: function (sel) { return (sel + 1) + '番の人だ'; }
  };

  S.DISGUISE = {
    enter: function () {
      var dg = G.m.disguise, ph = G.ph;
      PersonPick.reset(dg.lineup.length);
      ph.left = dg.timeSec;
      ph.peeksLeft = dg.photoHideSec ? C.DISGUISE_PEEK_COUNT : 0;
      ph.peekLeft = 0;
      ph.photoHidden = false;
      ph.memoShown = !(dg.photoHideSec && G.m.stage >= C.DISGUISE_LATE_MEMO_STAGE);
      var hideNote = dg.photoHideSec ? '写真は ' + dg.photoHideSec + ' 秒で伏せられる（伏せた写真をタップか Shift で、1回だけ見返せる）。' : '';
      A.setPanel(
        '<div class="stage-note small"><b>④見破り</b><span>写真の人物は着がえている。<b>背丈</b>と<b>変えないもの</b>が写真と同じ人を選ぼう。' + hideNote + '</span></div>' +
        '<div class="memo">' +
          '<div class="memo-row fixed rule"><small>・</small>背丈は変えられない（帽子は数えない）<em>掟その四</em></div>' +
          '<div id="keyMemos">' + keyMemoRows(ph.memoShown) + '</div>' +
        '</div>' +
        '<button class="btn big primary pick-btn" data-act="pickConfirm" disabled>人をタップして選ぶ</button>');
      A.sfx('develop');   // 写真が現像液から浮かぶ（render-disguise.js の DEVELOP_SEC）
    },
    update: function (dt) {
      var ph = G.ph, dg = G.m.disguise;
      if (ph.peekLeft > 0) ph.peekLeft = Math.max(0, ph.peekLeft - dt);
      ph.photoHidden = !!dg.photoHideSec && G.stateTime >= dg.photoHideSec && ph.peekLeft <= 0 && !ph.done;
      if (!ph.memoShown && (ph.photoHidden || ph.done)) showKeyMemos();
      if (ph.done) return;
      ph.left -= dt;
      A.setTimerBar(ph.left, dg.timeSec);
      if (ph.left <= -C.TIMEOUT_GRACE_SEC) PersonPick.timeout(DISGUISE);
    },
    key: function (k) {
      var n = G.m.disguise.lineup.length;
      if (k === 'ArrowLeft') PersonPick.move(-1, n, DISGUISE);
      else if (k === 'ArrowRight') PersonPick.move(1, n, DISGUISE);
      else if (k === 'Enter' || k === ' ') confirmDisguise();
      else if (k === 'Shift') startPeek();
    },
    pointer: function (cssX, cssY) {
      if (R.disguisePhotoHit && R.disguisePhotoHit(cssX, cssY)) { startPeek(); return; }
      var i = R.personIndexAt(cssX, cssY);
      if (i >= 0) PersonPick.select(i, G.m.disguise.lineup.length, DISGUISE);
    },
    confirm: confirmDisguise
  };

  // 決め手のメモ（まだ見せないときは、その行の場所だけ取っておく）
  function keyMemoRows(shown) {
    return G.m.keyClues.map(function (k) {
      var p = k.text.split('：');
      return '<div class="memo-row fixed key' + (shown ? '' : ' later') + '"><small>・</small>' + (shown ? esc(p[1]) : '決め手は、写真が伏せられてから') + '<em>' + esc(p[0]) + '</em></div>';
    }).join('');
  }
  function showKeyMemos() {
    G.ph.memoShown = true;
    A.$('keyMemos').innerHTML = keyMemoRows(true);
    A.sfx('paper');
  }

  // 伏せた写真を見返す（伏せたあと・残り回数があるとき）
  function startPeek() {
    var ph = G.ph;
    if (!ph.photoHidden || ph.peeksLeft <= 0 || ph.done) return;
    ph.peeksLeft--;
    ph.peekLeft = C.DISGUISE_PEEK_SEC;
    ph.photoHidden = false;
    A.sfx('peek');
  }

  function confirmDisguise() {
    var ph = G.ph, dg = G.m.disguise;
    if (ph.done || A.isBusy() || ph.sel < 0) return;
    if (ph.sel === dg.target) {
      A.sfx('focusDone');   // チチチッ → カシャ（ピントが合う絵と同じ間合い）
      PersonPick.success(C.SCORE_DISGUISE, DISGUISE);
      return;
    }
    A.sfx(dg.decoys.indexOf(ph.sel) >= 0 ? 'decoy' : 'wrong');
    PersonPick.wrong(DISGUISE);
  }
})(window);
