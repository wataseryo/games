/*
 * vsmode.js — 対戦コードの画面と進行（design.md 5.3）
 * 勝敗の計算・結果コードは versus.js / codes.js の純粋関数を使い、ここは画面と保存だけを受け持つ。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery;
  var C = DD.C, G = DD.Generator, Game = DD.Game, UI = DD.UI, Codes = DD.Codes, V = DD.Versus;
  var Storage = DD.Storage, Audio = DD.Audio;
  var esc = UI.esc;
  var app = DD.app;

  var run = null;            // 挑戦中・直後のデータ
  var setCache = {};         // 部屋コード → 5問（生成は純粋関数なので何度作っても同じ）
  var compareState = { code: '', which: 'first', pending: null };

  function roomSet(code) {
    if (!setCache[code]) setCache[code] = G.generateRoomSet(code);
    return setCache[code];
  }
  function loadRooms() { return DD.save.rooms(); }
  function saveRooms(r) { Storage.save('rooms', r); }

  function randomRoomValues() {
    var vals = [];
    try {
      var buf = new Uint32Array(C.ROOM_CODE_RANDOM_LEN);
      root.crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length; i++) vals.push(buf[i] & 31);
    } catch (e) {
      for (var k = 0; k < C.ROOM_CODE_RANDOM_LEN; k++) vals.push(Math.floor(Math.random() * 32));
    }
    return vals;
  }

  function sec(ds) { return V.formatSec(ds); }
  function setScreenName(name) { clearReveal(); app.screen = name; app.mode = null; app.game = null; app.paused = false; UI.setHud(''); }

  // ================================================================
  // 表の行を1つずつ開く演出（音）と、最後の判子。表をタップすると飛ばせる
  // ================================================================
  var VERDICT_EXTRA_MS = 180;   // 最後の行が開いてから判子が押されるまで
  var WIN_CONFETTI = 40;        // 「勝ち！」で画面の上から降る紙吹雪の数
  var reveal = { timers: [], onVerdict: null };

  function clearReveal() {
    reveal.timers.forEach(clearTimeout);
    reveal.timers = [];
    reveal.onVerdict = null;
  }
  function scheduleReveal(rowCount, onVerdict) {
    clearReveal();
    var screenName = app.screen;
    var guard = function (fn) { return function () { if (app.screen === screenName) fn(); }; };
    for (var i = 0; i < rowCount; i++) {
      reveal.timers.push(setTimeout(guard((function (k) { return function () { Audio.play('reveal', k); }; })(i)), i * C.COMPARE_ROW_REVEAL_MS + 60));
    }
    if (onVerdict) {
      reveal.onVerdict = onVerdict;
      reveal.timers.push(setTimeout(guard(function () { var f = reveal.onVerdict; reveal.onVerdict = null; if (f) f(); }),
        rowCount * C.COMPARE_ROW_REVEAL_MS + VERDICT_EXTRA_MS));
    }
  }
  // タップで飛ばしたとき: 残りの行の音は鳴らさず、判子だけすぐ押す
  function skipReveal() {
    var f = reveal.onVerdict;
    clearReveal();
    if (f) f();
  }
  function verdictDelayMs(rowCount) { return rowCount * C.COMPARE_ROW_REVEAL_MS + VERDICT_EXTRA_MS; }

  // 部屋コードを伝票の番号欄のように1文字ずつ枠に入れる
  function codeBoxesHtml(code) {
    var f = Codes.formatRoomCode(code), html = '';
    for (var i = 0; i < f.length; i++) {
      var ch = f.charAt(i);
      html += ch === '-' ? '<span class="code-dash">-</span>' : '<span class="code-box">' + esc(ch) + '</span>';
    }
    return '<div class="room-code" aria-label="' + esc(f) + '">' + html + '</div>';
  }

  // ================================================================
  // 入口
  // ================================================================
  function showEntry(message) {
    setScreenName('vsEntry');
    var rooms = loadRooms();
    var recent = V.sortedRoomCodes(rooms).slice(0, C.ROOM_RECENT_SHOWN);
    var list = recent.map(function (code) {
      var r = rooms[code], done = r.attempts.filter(function (a) { return a.status === 'done'; }).length;
      return '<button type="button" data-action="vsOpenRoom" data-code="' + esc(code) + '">部屋 ' + esc(Codes.formatRoomCode(code)) +
        '<small>挑戦 ' + done + '回 ／ 友達 ' + r.rivals.length + '人</small></button>';
    }).join('');
    // zoomable: 文字の多いカードはピンチで拡大できる（盤面の無い画面だけ。main.js の gesturestart）
    UI.setScreen('<div class="card slip rise zoomable"><h2>対戦コード</h2>' +
      '<p class="sub">部屋コードを送り合うと、全員にまったく同じ5問が出ます</p>' +
      '<div class="btn-col"><button type="button" class="primary" data-action="vsCreate" data-autofocus>部屋を作る</button></div>' +
      '<p style="margin-top:16px">コードで入る</p>' +
      '<input type="text" id="vsCodeInput" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例: K7Q-M2P（招待文をそのまま貼ってもOK）">' +
      '<p class="error" id="vsErr">' + esc(message || '') + '</p>' +
      '<div class="btn-row"><button type="button" data-action="vsJoin">入る</button></div>' +
      (list ? '<p style="margin-top:12px">最近の部屋</p><div class="btn-col">' + list + '</div>' : '') +
      '<div class="btn-row"><button type="button" data-action="vsHelp">？ しくみ</button><button type="button" data-action="toTitle">タイトルへ</button></div></div>');
  }

  function joinFromInput() {
    var input = document.getElementById('vsCodeInput');
    var res = Codes.parseRoomCode(input ? input.value : '');
    if (!res.ok) { UI.setText(document.getElementById('vsErr'), res.message); return; }
    openRoom(res.code, false);
  }

  function showHelp() {
    setScreenName('vsHelp');
    UI.setScreen('<div class="card slip rise zoomable"><h2>対戦コードのしくみ</h2><div class="help">' +
      '<p>1. 「部屋を作る」で出た6文字の部屋コードを友達に送ります。</p>' +
      '<p>2. 同じ部屋コードなら、どの端末でもまったく同じ5問が出ます（通信はしません）。</p>' +
      '<p>3. 5問を解くと「結果コード」が出ます。送り合って「友達の結果を貼る」に貼ると勝敗が出ます。</p>' +
      '<p>記録 ＝ タイム ＋ 超過手数 × ' + C.ROOM_EXCESS_PENALTY_SEC + '秒（スキップは ' + C.ROOM_SKIP_TIME_SEC + '秒）。少ないほうが勝ち。</p>' +
      '<p>※ 結果コードのチェック文字は打ち間違いや途中切れを見つけるためのものです。ソースを読めば作れてしまうので、本格的な不正対策ではありません（友達どうしの遊び用）。</p>' +
      '<p>※ 2回目以降の挑戦は「練習」として表示されます（初回がいちばん公平なため）。</p>' +
      '</div><div class="btn-row"><button type="button" class="primary" data-action="vsEntry" data-autofocus>もどる</button></div></div>');
  }

  // ================================================================
  // 部屋の待機画面
  // ================================================================
  function openRoom(code, createdByMe) {
    var rooms = V.ensureRoom(loadRooms(), code, createdByMe, Date.now());
    saveRooms(rooms);
    roomSet(code); // 待機画面を開いた時点で5問を生成しておく
    showLobby(code);
  }

  function showLobby(code) {
    setScreenName('vsLobby');
    compareState.code = code;
    var rooms = loadRooms(), room = rooms[code] || { attempts: [], rivals: [] };
    var n = V.nextAttemptNo(rooms, code);
    var canCompare = !!room.first || room.attempts.some(function (a) { return a.status === 'done'; }) || room.rivals.length > 0;
    UI.setScreen('<div class="card slip rise"><p class="sub">部屋コード（伝票番号）</p>' +
      codeBoxesHtml(code) +
      '<p>全' + C.ROOM_PROBLEM_COUNT + '問 ／ あなたの挑戦 ' + n + '回目' + (n > 1 ? '<span class="tag">練習</span>' : '') + '</p>' +
      '<div class="btn-col">' +
      '<button type="button" class="primary" data-action="vsStart" data-autofocus>スタート</button>' +
      '<button type="button" data-action="vsCopyInvite">部屋コードを共有（コピー）</button>' +
      (canCompare ? '<button type="button" data-action="vsCompare">結果を比べる</button>' : '') +
      '<button type="button" data-action="vsEntry">もどる</button></div>' +
      '<p class="sub">ガイドは OFF。ポーズ中はタイマーが止まり、盤面は隠れます。</p></div>');
  }

  // ================================================================
  // 5問の連続プレイ
  // ================================================================
  function startRun(code) {
    var rooms = loadRooms();
    run = {
      code: code, set: roomSet(code), attemptNo: V.nextAttemptNo(rooms, code),
      index: 0, problems: [], trails: [], problemMs: 0, doneMs: 0, clearTimeDs: 0, clearMoves: 0, finished: false,
      // 1問の時間は「開始時刻からの実時間 − ポーズしていた時間」で数える（フレームの delta の上限で短くならないように）
      problemStart: 0, pausedMs: 0, pauseAt: 0
    };
    compareState.code = code;
    saveRooms(V.addAttempt(rooms, code, attemptRecord('started'), Date.now()));
    app.guideOn = false;
    var mode = makeMode();
    app.mode = mode;
    DD.Main.startCountdown(function () { startProblem(mode); });
  }

  function startProblem(mode) {
    run.problemMs = 0;
    run.pausedMs = 0; run.pauseAt = 0;
    DD.Main.startPuzzle(run.set[run.index], mode);
    run.problemStart = app.now;
  }

  // 今の問題の経過時間（ms）。ポーズ中はポーズした時刻で止まって見える
  function elapsedMs(now) {
    var end = run.pauseAt ? run.pauseAt : now;
    return Math.max(0, end - run.problemStart - run.pausedMs);
  }

  function makeMode() {
    var els = {};
    var mode = {
      name: 'vs', guideAllowed: false, hideOnPause: true,
      title: function () { return '対戦 ' + Codes.formatRoomCode(run.code); },
      hint: function () { return ''; },
      // 問題番号は題名の横、時間の2枚は幅を固定して中身を中央に（数字が増えても札の幅・盤面の位置が動かない）
      hudRow1Html: function () {
        return '<span class="hud-stat">問題 <b>' + (run.index + 1) + '</b>/' + C.ROOM_PROBLEM_COUNT + '</span>';
      },
      hudStatsHtml: function () {
        return '<span class="hud-stat hud-clock">この問 <b id="vsProb">0.0</b>秒</span><span class="hud-stat hud-clock">合計 <b id="vsTotal">0.0</b>秒</span>';
      },
      hudButtonsHtml: function () { return DD.Main.hudButton('skip', 'スキップ<small>' + C.ROOM_SKIP_TIME_SEC + '秒扱い</small>', ' id="hudSkip"'); },
      bindHud: function (r) { els.prob = r.querySelector('#vsProb'); els.total = r.querySelector('#vsTotal'); els.skip = r.querySelector('#hudSkip'); },
      updateHud: function () {
        UI.setText(els.prob, (Math.floor(run.problemMs / 100) / 10).toFixed(1));
        UI.setText(els.total, (Math.floor((run.doneMs + run.problemMs) / 100) / 10).toFixed(1));
      },
      update: function () {
        if (app.screen !== 'play' || app.paused || !app.game || app.game.cleared) return;
        run.problemMs = elapsedMs(app.now);
        if (run.problemMs >= C.ROOM_PROBLEM_TIME_CAP_SEC * 1000) { UI.toast('時間切れのためスキップ扱いになりました', 2000); finishProblem(true); }
      },
      // タイムは「クリアになる手の入力を受け付けた瞬間」で止める（design.md 13章）
      onClearInput: function (g, now) {
        run.problemMs = elapsedMs(now);
        run.clearTimeDs = Math.floor(run.problemMs / 100);
        run.clearMoves = Game.evalMoves(g);
      },
      onClearDone: function () { finishProblem(false); },
      skip: function () {
        if (!app.game || app.game.cleared) return; // クリアの手を入れた後は取り消さない
        if (!DD.Main.confirmTwice('vsSkip', els.skip, '本当に？<small>' + C.ROOM_SKIP_TIME_SEC + '秒扱い</small>')) return;
        run.problemMs = elapsedMs(app.now);
        finishProblem(true);
      },
      onPause: function (now) { if (!run.pauseAt) run.pauseAt = now; },
      onResume: function (now) {
        if (run.pauseAt) { run.pausedMs += Math.max(0, now - run.pauseAt); run.pauseAt = 0; }
      },
      onAbort: function () { abortRun(); }
    };
    return mode;
  }

  function finishProblem(skipped) {
    var g = app.game;
    var timeDs = skipped ? Math.floor(run.problemMs / 100) : run.clearTimeDs;
    run.problems.push({ timeDs: timeDs, moves: skipped ? Game.evalMoves(g) : run.clearMoves, skipped: skipped });
    run.trails.push(g.trail.slice());
    run.doneMs += skipped ? run.problemMs : run.clearTimeDs * 100;
    run.index++;
    if (run.index < C.ROOM_PROBLEM_COUNT) { startProblem(app.mode); return; }
    finishRun();
  }

  function attemptRecord(status) {
    return { at: Date.now(), status: status, problems: run.problems.slice(), resultCode: status === 'done' ? run.resultCode : '',
      attemptNo: run.attemptNo, roomCode: run.code };
  }

  function finishRun() {
    run.finished = true;
    run.result = { roomCode: run.code, attemptNo: run.attemptNo, problems: run.problems.slice() };
    run.resultCode = Codes.encodeResult(run.result);
    var prevRooms = loadRooms();
    run.prevBest = bestDoneScore(prevRooms[run.code]);
    // カウントダウン時に 'started' で保存した記録を 'done' に更新する
    saveRooms(V.addAttempt(prevRooms, run.code, attemptRecord('done'), Date.now()));
    showResult();
    UI.announce('対戦結果。記録 ' + sec(V.scoreResult(run.set, run.result).totalDs) + '秒');
  }

  function abortRun() {
    if (!run || run.finished) return;
    saveRooms(V.addAttempt(loadRooms(), run.code, attemptRecord('aborted'), Date.now()));
    run = null;
  }

  function bestDoneScore(room) {
    if (!room) return null;
    var set = roomSet(run.code);
    var best = null;
    room.attempts.concat(room.first ? [room.first] : []).forEach(function (a) {
      if (a.status !== 'done') return;
      var s = V.scoreResult(set, a);
      if (best === null || s.totalDs < best) best = s.totalDs;
    });
    return best;
  }

  // ================================================================
  // 対戦結果
  // ================================================================
  function showResult(quiet) {
    setScreenName('vsResult');
    compareState.code = run.code; // 「友達の結果を貼る」はこの部屋で開く
    DD.Main.lockConfirmInput();
    var s = V.scoreResult(run.set, run.result);
    var rows = s.problems.map(function (p, i) {
      return '<tr class="reveal" style="animation-delay:' + (i * C.COMPARE_ROW_REVEAL_MS) + 'ms"><td>' + (i + 1) + '</td>' +
        '<td>' + (p.skipped ? 'スキップ' : sec(p.timeDs) + '秒') + '</td>' +
        '<td>' + (p.skipped ? '—' : p.moves + '/' + p.opt) + '</td>' +
        '<td>' + (p.rank || '—') + '</td><td>' + sec(p.recordDs) + '</td></tr>';
    }).join('');
    var diff = run.prevBest !== null && run.prevBest !== undefined ? s.totalDs - run.prevBest : null;
    var replayBtns = run.set.map(function (p, i) {
      return '<button type="button" class="small" data-action="vsReplay" data-i="' + i + '">' + (i + 1) + '</button>';
    }).join('');
    UI.setScreen('<div class="card slip zoomable' + (quiet ? ' no-anim' : ' rise') + '"><h2>対戦結果' + (run.attemptNo > 1 ? '<span class="tag">練習</span>' : '') + '</h2>' +
      '<p class="sub">部屋 ' + esc(Codes.formatRoomCode(run.code)) + ' ／ 挑戦 ' + run.attemptNo + '回目</p>' +
      '<div class="rank-big total-pop" style="animation-delay:' + verdictDelayMs(s.problems.length) + 'ms">' + sec(s.totalDs) + '<small style="font-size:0.4em">秒</small></div>' +
      '<p class="sub">記録 ' + sec(s.totalDs) + '秒 ＝ タイム ' + sec(s.totalDs - s.totalExcess * C.ROOM_EXCESS_PENALTY_SEC * 10) +
      '秒 ＋ 超過 ' + s.totalExcess + '手 × ' + C.ROOM_EXCESS_PENALTY_SEC + '秒</p>' +
      (diff !== null ? '<p class="sub">自己ベストとの差 ' + (diff <= 0 ? '' : '+') + sec(diff) + '秒</p>' : '') +
      '<table class="vs-table" data-action="vsRevealSkip"><tr><th>問</th><th>タイム</th><th>手数/最短</th><th>ランク</th><th>記録</th></tr>' + rows + '</table>' +
      '<p style="margin-top:12px">結果コード</p><div class="result-code" id="vsCode">' + esc(run.resultCode) + '</div>' +
      '<div class="btn-col"><button type="button" class="primary" data-action="vsCopyResult" data-autofocus>結果をコピー</button>' +
      '<button type="button" data-action="vsCompare">友達の結果を貼る</button></div>' +
      '<p class="sub" style="margin-top:10px">最短手順を見る</p><div class="btn-row">' + replayBtns + '</div>' +
      '<div class="btn-row"><button type="button" data-action="vsRetry">もう1回（練習）</button>' +
      '<button type="button" data-action="toTitle">タイトルへ</button></div></div>');
    // 行が1つずつ開き、最後に合計タイムがポンと出る
    if (!quiet) scheduleReveal(s.problems.length, function () { Audio.play('stamp'); });
  }

  // ================================================================
  // 比較画面
  // ================================================================
  // quiet=true は同じ画面の描き直し（初回/自己ベストの切り替え・削除）。行の演出・判子・音・紙吹雪を繰り返さない
  function showCompare(code, message, quiet) {
    setScreenName('vsCompare');
    compareState.code = code;
    var set = roomSet(code);
    var rooms = loadRooms(), room = rooms[code] || { attempts: [], rivals: [] };
    var mine = V.pickMyAttempt(set, room, compareState.which);
    var entries = [], meta = [];
    if (mine) {
      entries.push({ label: 'あなた', result: mine });
      meta.push({ me: true, practice: mine.attemptNo > 1, attemptNo: mine.attemptNo });
    }
    var broken = 0;
    room.rivals.forEach(function (rv, idx) {
      var d = Codes.decodeResult(rv.resultCode);
      if (!d.ok || d.result.roomCode !== code || !Codes.validateAgainstSet(d.result, set).ok) { broken++; return; }
      entries.push({ label: rv.name, result: d.result });
      meta.push({ me: false, rivalIndex: idx, attemptNo: d.result.attemptNo });
    });
    var body = entries.length ? compareTableHtml(set, entries, meta, !!mine) : '<p class="sub">まだ比べる結果がありません</p>';
    var defaultName = 'ともだち' + (room.rivals.length + 1);
    UI.setScreen('<div class="card slip zoomable' + (quiet ? ' no-anim' : ' rise') + '"><h2>結果を比べる</h2>' +
      '<p class="sub">部屋 ' + esc(Codes.formatRoomCode(code)) + '</p>' +
      (mine ? '<div class="btn-row"><button type="button" class="small' + (compareState.which === 'first' ? ' on' : '') + '" data-action="vsWhich" data-w="first">自分: 初回</button>' +
        '<button type="button" class="small' + (compareState.which === 'best' ? ' on' : '') + '" data-action="vsWhich" data-w="best">自分: 自己ベスト</button></div>' : '') +
      body +
      (broken ? '<p class="error">読めない結果が ' + broken + '件ありました</p>' : '') +
      '<p style="margin-top:14px">友達の結果コードを貼る</p>' +
      '<textarea id="vsPaste" placeholder="DD1-…"></textarea>' +
      '<input type="text" id="vsName" maxlength="' + C.RIVAL_NAME_MAX_LEN + '" value="' + esc(defaultName) + '" placeholder="呼び名">' +
      '<p class="error" id="vsErr">' + esc(message || '') + '</p>' +
      '<div id="vsConfirm"></div>' +
      '<div class="btn-col"><button type="button" class="primary" data-action="vsAddRival">追加して比べる</button>' +
      '<button type="button" data-action="vsBackLobby">部屋にもどる</button>' +
      '<button type="button" data-action="toTitle">タイトルへ</button></div></div>');
    // 行を1つずつ開いてから、判子の「ポン」と勝敗の音（勝ちなら紙吹雪）
    var outcome = entries.length >= 2 && mine && lastComparison ? V.outcomeFor(lastComparison, 0) : null;
    if (entries.length && !quiet) {
      scheduleReveal(set.length + 1, outcome ? function () {
        Audio.play('stamp');
        Audio.play(outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : 'draw');
        if (outcome === 'win') DD.Render.screenConfetti(app.now, WIN_CONFETTI);
      } : null);
    }
  }

  var lastComparison = null;

  function cellText(p) {
    return p.skipped ? 'スキップ' : sec(p.timeDs) + '秒 ' + p.moves + '手 ' + p.rank;
  }

  function compareTableHtml(set, entries, meta, hasMe) {
    var cmp = V.compareResults(set, entries);
    lastComparison = cmp;
    // 3人以上は合計記録の順位で列を並べる（2人は「あなた」が左のまま）
    var cols = cmp.entries.length > 2 ? cmp.order.map(function (e) { return e.index; }) : cmp.entries.map(function (e, i) { return i; });
    var head = '<tr><th>問</th>' + cols.map(function (i) {
      var e = cmp.entries[i], m = meta[i];
      return '<th>' + esc(e.label) + (m.me && m.practice ? '<span class="tag">練習</span>' : '') +
        (!m.me ? '<br><small>挑戦 ' + m.attemptNo + '回目</small>' : '') + '</th>';
    }).join('') + '</tr>';
    var rows = '';
    for (var q = 0; q < set.length; q++) {
      rows += '<tr class="reveal" style="animation-delay:' + (q * C.COMPARE_ROW_REVEAL_MS) + 'ms"><td>' + (q + 1) + '</td>';
      for (var c = 0; c < cols.length; c++) {
        var k = cols[c];
        var win = cmp.winners[q].indexOf(k) >= 0 && cmp.entries.length > 1;
        rows += '<td' + (win ? ' class="win"' : '') + '>' + cellText(cmp.entries[k].problems[q]) + '</td>';
      }
      rows += '</tr>';
    }
    var delay = set.length * C.COMPARE_ROW_REVEAL_MS;
    rows += '<tr class="reveal" style="animation-delay:' + delay + 'ms"><th>記録</th>' + cols.map(function (i) {
      var e = cmp.entries[i];
      return '<th>' + sec(e.totalDs) + '秒<br><small>超過' + e.totalExcess + '手 / ' + e.place + '位</small></th>';
    }).join('') + '</tr>';
    rows += '<tr><td></td>' + cols.map(function (i) {
      return '<td>' + (meta[i].me ? '' : '<button type="button" class="small" data-action="vsRemoveRival" data-i="' + meta[i].rivalIndex + '">消す</button>') + '</td>';
    }).join('') + '</tr>';
    var verdict = '';
    var vStyle = ' style="animation-delay:' + verdictDelayMs(set.length + 1) + 'ms"';
    if (hasMe && cmp.entries.length === 2) {
      var out = V.outcomeFor(cmp, 0);
      verdict = '<div class="verdict' + (out === 'lose' ? ' lose' : out === 'draw' ? ' draw' : '') + '"' + vStyle + '>' +
        (out === 'win' ? '勝ち！' : out === 'lose' ? '負け…' : '引き分け') + '</div>';
    } else if (hasMe && cmp.entries.length > 2) {
      verdict = '<div class="verdict' + (cmp.entries[0].place === 1 ? '' : ' lose') + '"' + vStyle + '>' + cmp.entries[0].place + '位</div>';
    }
    return '<div style="overflow-x:auto"><table class="vs-table" id="vsTable" data-action="vsRevealSkip">' + head + rows + '</table></div>' + verdict;
  }

  // 貼られた結果コードを読み、名前を付けて保存する
  function addRivalFromInput() {
    var text = (document.getElementById('vsPaste') || {}).value || '';
    var name = ((document.getElementById('vsName') || {}).value || '').trim().slice(0, C.RIVAL_NAME_MAX_LEN) || 'ともだち';
    var errEl = document.getElementById('vsErr');
    var d = V.RoomTransport.receiveRivalResult(text);
    if (!d.ok) { UI.setText(errEl, d.message); return; }
    var code = d.result.roomCode;
    var check = Codes.validateAgainstSet(d.result, roomSet(code));
    if (!check.ok) { UI.setText(errEl, check.message); return; }
    if (V.isMyResult(loadRooms()[code], d.result)) {
      UI.setText(errEl, 'これはあなた自身の結果コードです。友達から届いたコードを貼ってください');
      return;
    }
    if (code !== compareState.code) {
      compareState.pending = { code: code, name: name, resultCode: d.code };
      document.getElementById('vsConfirm').innerHTML = '<p>部屋 ' + esc(Codes.formatRoomCode(code)) + ' の結果です。その部屋で開きますか？</p>' +
        '<div class="btn-row"><button type="button" data-action="vsConfirmOther" data-yes="1">はい</button>' +
        '<button type="button" data-action="vsConfirmOther" data-yes="0">いいえ</button></div>';
      return;
    }
    saveRivalAndShow(code, name, d.code);
  }

  function saveRivalAndShow(code, name, resultCode) {
    saveRooms(V.addRival(loadRooms(), code, name, resultCode, Date.now()));
    showCompare(code);
  }

  // ================================================================
  // ボタン
  // ================================================================
  var VS_ACTIONS = {
    vsEntry: function () { showEntry(); },
    vsHelp: showHelp,
    vsCreate: function () { openRoom(Codes.createRoomCode(randomRoomValues()), true); },
    vsJoin: joinFromInput,
    vsOpenRoom: function (el) { openRoom(el.getAttribute('data-code'), false); },
    vsStart: function () { startRun(compareState.code); },
    vsCopyInvite: function () { DD.copyWithFeedback(V.roomInviteText(compareState.code)); },
    // 待機画面からは表示中の部屋、結果画面からは今終えた部屋（showResult が compareState.code を合わせる）
    vsCompare: function () { showCompare(compareState.code); },
    vsBackLobby: function () { showLobby(compareState.code); },
    vsCopyResult: function () {
      if (!run || !run.finished) return;
      var shared = V.RoomTransport.shareMyResult(run.set, run.result);
      DD.copyWithFeedback(shared.text);
    },
    vsRetry: function () { if (run) startRun(run.code); },
    vsReplay: function (el) {
      if (!run || !run.finished) return;
      var i = Number(el.getAttribute('data-i'));
      var p = run.set[i];
      DD.Main.startReplay(p, run.trails[i] || [], function () { showResult(true); }, '第' + (i + 1) + '問の最短手順');
    },
    vsWhich: function (el) { compareState.which = el.getAttribute('data-w'); showCompare(compareState.code, '', true); },
    vsAddRival: addRivalFromInput,
    vsRemoveRival: function (el) {
      saveRooms(V.removeRival(loadRooms(), compareState.code, Number(el.getAttribute('data-i'))));
      showCompare(compareState.code, '', true);
    },
    vsConfirmOther: function (el) {
      var pend = compareState.pending;
      compareState.pending = null;
      if (el.getAttribute('data-yes') !== '1' || !pend) { document.getElementById('vsConfirm').innerHTML = ''; return; }
      saveRooms(V.ensureRoom(loadRooms(), pend.code, false, Date.now()));
      saveRivalAndShow(pend.code, pend.name, pend.resultCode);
    },
    vsRevealSkip: function (el) {
      var card = el.closest ? el.closest('.card') : null;
      (card || el).classList.add('no-anim');
      skipReveal();
    }
  };
  Object.keys(VS_ACTIONS).forEach(function (k) { DD.ACTIONS[k] = VS_ACTIONS[k]; });

  // 入力欄で Enter を押したら「入る」
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target) return;
    if (e.isComposing || e.keyCode === 229) return; // 日本語入力の変換を確定する Enter では入室しない
    if (e.target.id === 'vsCodeInput') { e.preventDefault(); joinFromInput(); }
  });

  // キー操作（入力欄にフォーカスがあるときは input.js がそもそも呼ばない）
  function onInput(action) {
    if (action !== 'pause') return false;
    switch (app.screen) {
      case 'vsEntry': DD.Main.showTitle(); return true;
      case 'vsHelp': showEntry(); return true;
      case 'vsLobby': showEntry(); return true;
      case 'vsCompare': showLobby(compareState.code); return true;
      case 'vsResult': showLobby(compareState.code); return true; // 結果は保存済み。部屋の待機画面から「結果を比べる」へ行ける
      default: return false;
    }
  }

  DD.VsUI = {
    onInput: onInput,
    showsBoard: function () { return false; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
