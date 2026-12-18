/*
 * ui.js — タイトル・ポーズ・結果の画面（HTML）。ボタンは data-act で main.js に伝える
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley, C = MV.C;
  var el, handler;

  function init(fn) {
    el = document.getElementById('ui'); handler = fn;
    el.addEventListener('click', function (e) { var b = e.target.closest('button[data-act]'); if (b && !b.disabled) handler(b.dataset.act, b.dataset.arg); });
  }
  function hide() { el.innerHTML = ''; }
  function opts(label, act, names, cur) {
    return '<div class="opt"><span>' + label + '</span>' + names.map(function (n, i) { return '<button type="button" data-act="' + act + '" data-arg="' + i + '" class="' + (i === cur ? 'on' : '') + '">' + n + '</button>'; }).join('') + '</div>';
  }
  function btn(act, t, cls, extra) { return '<button type="button" class="big ' + (cls || '') + '" data-act="' + act + '" ' + (extra || '') + '>' + t + '</button>'; }
  function settings(o) { return '<div class="row">' + opts('音', 'mute', ['オン', 'オフ'], o.muted ? 1 : 0) + opts('ゆれ', 'calm', ['ふつう', 'ひかえめ'], o.calm ? 1 : 0) + (o.speed === undefined ? '' : opts('速さ', 'speed', C.SPEED_NAMES, o.speed)) + '</div>'; }

  function title(o) {
    var help = o.touch
      ? ['<b>受ける</b>指をすべらせて 手を輪へ。止めて待つと A', '<b>打つ</b>跳んだら すき間の向きへ はじく', '<b>止める</b>相手の番に「跳んで止める」']
      : ['<b>受ける</b>マウス＝自分の手。輪に入れて、止めて待つと A', '<b>打つ</b>跳んだら、手のすき間をクリック（右クリック＝フェイント）', '<b>止める</b>相手の番にクリックで跳ぶ。手を左右に'];
    el.innerHTML = '<div class="screen title"><h1>まんまえバレー</h1>' +
      '<div class="row">' + [0, 1, 2].map(function (i) { return btn('solo', 'ひとりで<small>' + C.CPU[i].name + '</small>', i === 1 ? '' : 'soft', 'data-arg="' + i + '"'); }).join('') + '</div>' +
      '<div class="row">' + btn('versus', 'ふたりで対戦', 'blue') + btn('coop', 'ふたりで協力', 'green') + '</div>' +
      '<div class="help">' + help.map(function (h) { return '<p>' + h + '</p>'; }).join('') + '</div>' + settings(o) +
      (o.touch ? '' : '<p class="keys">キーボードだけでも：WASD か 矢印＝手・ねらい　Space / Enter＝打つ・跳ぶ（下＋で フェイント）<br>ふたり：1P＝WASD＋Space　2P＝マウス または 矢印＋Enter　　Esc ポーズ　M 音</p>') +
      (o.record ? '<p class="keys">' + o.record + '</p>' : '') + '</div>';
  }
  function pause(o) { el.innerHTML = '<div class="screen"><h2>ひとやすみ</h2>' + btn('resume', 'つづける') + settings(o) + '<div class="row">' + btn('restart', 'はじめから', 'plain') + btn('title', 'タイトルへ', 'plain') + '</div></div>'; }
  function result(o) {
    el.innerHTML = '<div class="screen result"><h2 class="' + (o.win ? 'win' : '') + '">' + o.title + '</h2><div class="score">' + o.score + '</div><table><tr><td></td>' +
      o.names.map(function (n) { return '<th>' + n + '</th>'; }).join('') + '</tr>' + o.rows.map(function (r) { return '<tr><td>' + r[0] + '</td>' + r[1].map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>' +
      (o.note ? '<p class="keys">' + o.note + '</p>' : '') + '<div class="row">' + btn('restart', 'もう1回', '', 'disabled') + btn('title', 'タイトルへ', 'plain', 'disabled') + '</div></div>';
  }
  function message(t) { el.innerHTML = '<div class="screen"><h2>' + t + '</h2></div>'; }
  function enable() { [].forEach.call(el.querySelectorAll('button[disabled]'), function (b) { b.disabled = false; }); }

  MV.UI = { init: init, hide: hide, title: title, pause: pause, result: result, message: message, enable: enable };
})(window);
