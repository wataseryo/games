/*
 * ui.js — HTML の画面まわりの小さな道具（画面の差し替え、トースト、コピー、文字のエスケープ）
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;

  var screenEl, hudEl, toastEl, muteEl, announceEl;
  var manualCopyEl = null; // 手動コピーの枠（出ているときだけ）
  var toastTimer = 0;

  function init() {
    screenEl = document.getElementById('screen');
    hudEl = document.getElementById('hud');
    toastEl = document.getElementById('toast');
    muteEl = document.getElementById('muteBtn');
    announceEl = document.getElementById('announce');
  }

  // ユーザーが入力した文字（友達の呼び名など）は必ずこれを通してから HTML に入れる
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // opts.bottom = true でカードを画面の下に寄せる（盤面を見せたまま出すリザルト用）
  // opts.top = true で上に寄せる（タイトル: 下の空きでサイコロが転がる）
  // opts.overHud = true は HUD の上に出すカード（一時停止）。横持ちでは左右の HUD の列を避ける（style.css の .over-hud）
  function setScreen(html, opts) {
    closeManualCopy(); // 画面を移ったら、手動コピーの枠は消す
    screenEl.innerHTML = html || '';
    screenEl.classList.toggle('at-bottom', !!(opts && opts.bottom));
    screenEl.classList.toggle('at-top', !!(opts && opts.top));
    screenEl.classList.toggle('over-hud', !!(opts && opts.overHud));
    var auto = screenEl.querySelector('[data-autofocus]');
    if (auto) auto.focus({ preventScroll: true });
  }
  function screenRoot() { return screenEl; }

  function setHud(html) {
    hudEl.innerHTML = html || '';
    hudEl.classList.toggle('hidden', !html);
    hudEl.classList.remove('is-paused'); // 作り直した HUD は押せる状態から（一時停止は main.js が付け直す）
    // HUD が無い画面では、トーストの位置を既定（style.css）に戻す。ある画面では main.js の measureHud が入れる
    if (!html) document.documentElement.style.removeProperty('--hud-bottom-h');
  }
  function hudRoot() { return hudEl; }

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    restartAnim(toastEl, 'pop');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.add('hidden'); }, ms || C.TOAST_MS);
  }

  function setMuteIcon(muted) {
    muteEl.classList.toggle('is-muted', muted);
    muteEl.textContent = '♪';
    // ラベルは「ミュート」で固定し、オン・オフは aria-pressed で伝える
    muteEl.setAttribute('aria-label', 'ミュート');
    muteEl.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  // 要素のテキストを、変わったときだけ書き換える（毎フレームの無駄な DOM 更新を避ける）
  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  /*
   * コピー（design.md 5.3.7 の順番で試す）
   * 戻り値の Promise は 'ok' か 'manual'（手動でコピーしてもらう）で解決する
   */
  function copyText(text) {
    return new Promise(function (resolve) {
      var fallback = function () { resolve(execCopy(text) ? 'ok' : 'manual'); };
      try {
        if (root.navigator && navigator.clipboard && navigator.clipboard.writeText && root.isSecureContext) {
          navigator.clipboard.writeText(text).then(function () { resolve('ok'); }, fallback);
          return;
        }
      } catch (e) { /* 次の方法へ */ }
      fallback();
    });
  }

  function execCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    var ok = false;
    try {
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // 読み上げソフトに知らせる（画面には出さない）。同じ文でも読まれるよう一度空にする
  function announce(text) {
    if (!announceEl) return;
    announceEl.textContent = '';
    setTimeout(function () { announceEl.textContent = text; }, 30);
  }

  /*
   * 自動でコピーできなかったときの枠。選択した状態で見せる。
   * 1つだけ出す（重ねない）。閉じるボタン・Esc・画面の移動で消える
   */
  // 見た目は style.css の .manual-copy-*（伝票ふうのカード＋うしろを暗くする幕）
  function showManualCopy(text) {
    closeManualCopy();
    var wrap = document.createElement('div');
    wrap.className = 'manual-copy-backdrop';
    wrap.innerHTML = '<div class="card slip rise manual-copy-wrap" role="dialog" aria-modal="true" aria-labelledby="manualCopyTitle">' +
      '<h2 id="manualCopyTitle">手でコピーしてください</h2>' +
      '<p class="sub">自動でコピーできませんでした。下の枠を長押しして「コピー」を選んでください（パソコンは Ctrl+C）。</p>' +
      '<textarea class="manual-copy" readonly spellcheck="false"></textarea>' +
      '<div class="btn-row"><button type="button" class="primary" data-mc="select">全部えらぶ</button>' +
      '<button type="button" data-mc="close">閉じる</button></div></div>';
    var ta = wrap.querySelector('textarea');
    ta.value = text;
    var selectAll = function () { ta.focus({ preventScroll: true }); ta.select(); ta.setSelectionRange(0, ta.value.length); };
    wrap.querySelector('[data-mc="select"]').addEventListener('click', selectAll);
    wrap.querySelector('[data-mc="close"]').addEventListener('click', closeManualCopy);
    // 幕（カードの外）をタップしても閉じる
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeManualCopy(); });
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeManualCopy(); }
    });
    document.body.appendChild(wrap);
    manualCopyEl = wrap;
    selectAll();
  }
  function closeManualCopy() {
    if (!manualCopyEl) return false;
    if (manualCopyEl.parentNode) manualCopyEl.parentNode.removeChild(manualCopyEl);
    manualCopyEl = null;
    return true;
  }
  function hasManualCopy() { return !!manualCopyEl; }

  // CSS アニメーションをかけ直す（同じクラスを付け直しても再生されないため）
  function restartAnim(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ⚀〜⚅ の文字（互換のため残す。画面では faceHtml の絵を使う）
  function faceChar(n) { return String.fromCharCode(0x267f + n); }

  // サイコロの面の絵（HTML）。目の位置は render.js の PIPS と同じ並び（2・3 は左上→右下、6 は縦2列）
  var PIP_LAYOUT = {
    1: [[50, 50]],
    2: [[25, 25], [75, 75]],
    3: [[25, 25], [50, 50], [75, 75]],
    4: [[25, 25], [75, 25], [25, 75], [75, 75]],
    5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
    6: [[25, 25], [25, 50], [25, 75], [75, 25], [75, 50], [75, 75]]
  };
  function faceHtml(n, extraClass) {
    var pips = PIP_LAYOUT[n] || [];
    var html = '<span class="pipface' + (n === 1 ? ' one' : '') + (extraClass ? ' ' + extraClass : '') +
      '" role="img" aria-label="' + n + 'の目">';
    for (var i = 0; i < pips.length; i++) html += '<i style="left:' + pips[i][0] + '%;top:' + pips[i][1] + '%"></i>';
    return html + '</span>';
  }

  function formatClock(sec) {
    sec = Math.max(0, sec);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  DD.UI = {
    init: init, esc: esc, setScreen: setScreen, screenRoot: screenRoot, setHud: setHud, hudRoot: hudRoot,
    toast: toast, setMuteIcon: setMuteIcon, setText: setText, copyText: copyText,
    faceChar: faceChar, faceHtml: faceHtml, restartAnim: restartAnim, formatClock: formatClock,
    announce: announce, showManualCopy: showManualCopy, closeManualCopy: closeManualCopy, hasManualCopy: hasManualCopy
  };
})(typeof window !== 'undefined' ? window : globalThis);
