/*
 * ui.js — タイトル・ポーズ・結果の画面（HTML）。ボタンは data-act で main.js に伝える
 */
(function (root) {
  'use strict';
  var SV = root.SanbonVolley, C = SV.C;
  var el, hooks;

  function init(handler) {
    el = document.getElementById('ui'); hooks = handler;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]');
      if (b && !b.disabled) hooks(b.dataset.act, b.dataset.arg);
    });
  }
  function hide() { el.innerHTML = ''; }
  function opts(label, act, names, cur) {
    return '<div class="opt"><span>' + label + '</span>' + names.map(function (n, i) {
      return '<button type="button" data-act="' + act + '" data-arg="' + i + '" class="' + (i === cur ? 'on' : '') + '">' + n + '</button>';
    }).join('') + '</div>';
  }
  function btn(act, text, cls, extra) { return '<button type="button" class="big ' + (cls || '') + '" data-act="' + act + '" ' + (extra || '') + '>' + text + '</button>'; }

  // 3コマの説明（列＝ボタン。光った列のボタンを押す）
  function card(title, art) {
    return '<div class="card"><svg viewBox="0 0 230 74"><g stroke="#fff" stroke-opacity=".35" stroke-width="2" fill="none"><path d="M60 4V70M60 26H226M60 48H226M226 4V70M60 4H226M60 70H226M143 4V70"/></g>' +
      [0, 1, 2].map(function (i) { return '<rect x="4" y="' + (4 + i * 23) + '" width="46" height="20" rx="4" fill="#fff" fill-opacity=".2"/><text x="27" y="' + (19 + i * 23) + '" fill="#fff" font-size="13" text-anchor="middle">' + C.LANE_NAME[i] + '</text>'; }).join('') +
      art + '</svg><b>' + title + '</b></div>';
  }
  function hot(i) { return '<rect x="4" y="' + (4 + i * 23) + '" width="46" height="20" rx="4" fill="#ffd35c"/><text x="27" y="' + (19 + i * 23) + '" fill="#24445f" font-size="13" font-weight="700" text-anchor="middle">' + C.LANE_NAME[i] + '</text>'; }
  var CARDS = [
    card('来た列を、輪が重なる時に', hot(2) + '<path d="M210 15L100 59" stroke="#ffd35c" stroke-width="3" stroke-dasharray="6 5"/><circle cx="92" cy="59" r="9" fill="none" stroke="#6cf" stroke-width="3"/><circle cx="92" cy="59" r="5" fill="#fff"/>'),
    card('トスを上げる列をえらぶ', hot(0) + '<path d="M92 40Q118 -14 134 13" stroke="#ffd35c" stroke-width="3" stroke-dasharray="6 5" fill="none"/><circle cx="92" cy="40" r="5" fill="#fff"/><circle cx="134" cy="15" r="9" fill="none" stroke="#fd5" stroke-width="3"/>'),
    card('打ちこむ列を、ちょうどで', hot(1) + '<path d="M134 15L205 37" stroke="#ff6b5c" stroke-width="5"/><circle cx="134" cy="15" r="6" fill="#fff"/><path d="M212 37l-14 -9v16z" fill="#ff6b5c"/>')
  ].join('');

  function title(o) {
    el.innerHTML = '<div class="screen" style="gap:1.1em"><h1>三本でかえせ！</h1>' +
      '<div class="row">' + btn('versus', 'ふたりで対戦') + btn('coop', 'ふたりで協力', 'green') + btn('solo', 'ひとりで', 'blue') + '</div>' +
      '<div class="row">' + opts('CPUの強さ', 'level', [0, 1, 2].map(function (i) { return C.CPU[i].name; }), o.level) + opts('速さ', 'speed', C.SPEED_NAMES, o.speed) + '</div>' +
      '<div class="cards">' + CARDS + '</div>' +
      '<div class="row"><button type="button" class="small" data-act="practice">れんしゅう</button><button type="button" class="small" data-act="mute">音 ' + (o.muted ? 'オフ' : 'オン') + '</button>' +
      '<span class="sub">' + o.record + '</span></div>' +
      (o.touch ? '' : '<div class="sub" style="font-size:1.5em">左：W / S / X　右：↑ / ← → / ↓　（ひとりのときは どちらでも）　Esc ポーズ　M 音</div>') + '</div>';
  }
  function pause(o) {
    el.innerHTML = '<div class="screen"><h2>ひとやすみ</h2>' + btn('resume', 'つづける') +
      '<div class="row"><button type="button" class="small" data-act="restart">はじめから</button><button type="button" class="small" data-act="title">タイトルへ</button><button type="button" class="small" data-act="mute">音 ' + (o.muted ? 'オフ' : 'オン') + '</button></div></div>';
  }
  function result(o) {
    var head = '<tr><td></td>' + o.names.map(function (n) { return '<th>' + n + '</th>'; }).join('') + '</tr>';
    var rows = o.rows.map(function (r) { return '<tr><td>' + r[0] + '</td>' + r[1].map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; }).join('');
    el.innerHTML = '<div class="screen" style="gap:1.2em"><h2>' + o.title + '</h2><div class="sub" style="font-size:3em">' + o.score + '</div><table>' + head + rows + '</table>' +
      '<div class="sub">' + o.note + '</div><div class="row">' + btn('restart', 'もう1回', '', 'disabled') + btn('title', 'タイトルへ', 'plain', 'disabled') + '</div></div>';
  }
  function enableButtons() { var l = el.querySelectorAll('button[disabled]'); for (var i = 0; i < l.length; i++) l[i].disabled = false; }

  SV.UI = { init: init, hide: hide, title: title, pause: pause, result: result, enableButtons: enableButtons };
})(window);
