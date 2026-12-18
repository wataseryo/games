/*
 * versus.js — 対戦コードの勝敗計算・部屋の記録・差し替え口 RoomTransport（design.md 5.3, 13章）
 * compareResults と部屋記録の操作は純粋関数（画面や localStorage に触らない）。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var Codes = DD.Codes;
  var Rules = DD.Rules;

  var SKIP_DS = C.ROOM_SKIP_TIME_SEC * 10;
  var EXCESS_DS = C.ROOM_EXCESS_PENALTY_SEC * 10;

  function formatSec(ds) { return (ds / 10).toFixed(1); }

  // 1つの結果を、問題セットと照らして内訳付きにする（時間はすべて 0.1 秒単位の整数）
  function scoreResult(roomSet, result) {
    var problems = [];
    var totalDs = 0, totalExcess = 0, timeDs = 0, sCount = 0;
    for (var i = 0; i < roomSet.length; i++) {
      var p = result.problems[i];
      var opt = roomSet[i].opt;
      var row = { timeDs: p.timeDs, moves: p.moves, skipped: !!p.skipped, opt: opt, excess: 0, recordDs: 0, rank: '' };
      if (row.skipped) {
        row.recordDs = SKIP_DS;
      } else {
        row.excess = Math.max(0, p.moves - opt);
        row.recordDs = p.timeDs + row.excess * EXCESS_DS;
        row.rank = Rules.rankFor(p.moves, opt);
        if (row.rank === 'S') sCount++;
        timeDs += p.timeDs;
      }
      totalDs += row.recordDs;
      totalExcess += row.excess;
      problems.push(row);
    }
    return { problems: problems, totalDs: totalDs, totalExcess: totalExcess, timeDs: timeDs, sCount: sCount };
  }

  function compareScores(a, b) {
    if (a.totalDs !== b.totalDs) return a.totalDs - b.totalDs;
    return a.totalExcess - b.totalExcess;
  }

  /*
   * entries: [{ label, result }] → 順位と内訳
   * place は 1 始まり。合計記録・超過手数が同じなら同じ順位（引き分け）。
   * winners[i]: 第 i 問で記録タイムが最小だった参加者の番号の配列
   */
  function compareResults(roomSet, entries) {
    var scored = entries.map(function (e, idx) {
      var s = scoreResult(roomSet, e.result);
      s.index = idx;
      s.label = e.label;
      s.result = e.result;
      return s;
    });
    var order = scored.slice().sort(function (a, b) { return compareScores(a, b) || a.index - b.index; });
    for (var i = 0; i < order.length; i++) {
      order[i].place = (i > 0 && compareScores(order[i - 1], order[i]) === 0) ? order[i - 1].place : i + 1;
    }
    var winners = [];
    for (var q = 0; q < roomSet.length; q++) {
      var best = Infinity, ids = [];
      for (var k = 0; k < scored.length; k++) {
        var r = scored[k].problems[q].recordDs;
        if (r < best) { best = r; ids = [k]; } else if (r === best) ids.push(k);
      }
      winners.push(ids);
    }
    return { entries: scored, order: order, winners: winners };
  }

  // 2人比較の判定（自分=0番から見て）: 'win' | 'lose' | 'draw'
  function outcomeFor(comparison, index) {
    var me = comparison.entries[index];
    var tiedFirst = comparison.entries.filter(function (e) { return e.place === 1; }).length;
    if (me.place === 1) return tiedFirst > 1 ? 'draw' : 'win';
    return 'lose';
  }

  // ---- 部屋の記録（rooms オブジェクトを受け取り、更新した新しいオブジェクトを返す） ----
  function cloneRooms(rooms) { return JSON.parse(JSON.stringify(rooms || {})); }

  /*
   * 部屋 = { createdByMe, lastPlayedAt, attempts[], rivals[], attemptCount, first }
   *   attempts     … 直近 ROOM_ATTEMPTS_MAX 件の挑戦（status: 'started' | 'done' | 'aborted'）
   *   attemptCount … これまでに始めた挑戦の数（attempts を間引いても番号が戻らないように）
   *   first        … 最初に最後まで終えた挑戦（間引きで消えないよう別に持つ）
   */
  function ensureRoom(rooms, code, createdByMe, now) {
    var r = cloneRooms(rooms);
    if (!r[code]) r[code] = { createdByMe: !!createdByMe, lastPlayedAt: now, attempts: [], rivals: [], attemptCount: 0, first: null };
    r[code].lastPlayedAt = now;
    return trimRooms(r);
  }

  // 古い部屋から消して ROOM_HISTORY_MAX 件に収める（並びは lastPlayedAt、同点は部屋コード順）
  function trimRooms(rooms) {
    var codes = sortedRoomCodes(rooms);
    for (var i = C.ROOM_HISTORY_MAX; i < codes.length; i++) delete rooms[codes[i]];
    return rooms;
  }

  function sortedRoomCodes(rooms) {
    return Object.keys(rooms || {}).sort(function (a, b) {
      var d = (rooms[b].lastPlayedAt || 0) - (rooms[a].lastPlayedAt || 0);
      return d || (a < b ? -1 : a > b ? 1 : 0);
    });
  }

  function nextAttemptNo(rooms, code) {
    var room = rooms && rooms[code];
    if (!room) return 1;
    var n = Math.max(room.attemptCount || 0, room.attempts.length);
    room.attempts.forEach(function (a) { if (a.attemptNo > n) n = a.attemptNo; });
    return n + 1;
  }

  /*
   * 挑戦の記録を足す。同じ attemptNo の記録があれば置き換える
   * （カウントダウン開始時に 'started' で保存し、終わったら 'done' / 'aborted' に更新する）
   */
  function addAttempt(rooms, code, attempt, now) {
    var r = ensureRoom(rooms, code, false, now);
    var room = r[code], list = room.attempts, replaced = false;
    for (var i = 0; i < list.length; i++) {
      if (attempt.attemptNo && list[i].attemptNo === attempt.attemptNo) { list[i] = attempt; replaced = true; break; }
    }
    if (!replaced) list.push(attempt);
    while (list.length > C.ROOM_ATTEMPTS_MAX) list.shift();
    room.attemptCount = Math.max(room.attemptCount || 0, attempt.attemptNo || 0, list.length);
    if (attempt.status === 'done' && !room.first) room.first = JSON.parse(JSON.stringify(attempt));
    return r;
  }

  // 同じ結果コードがすでにあれば名前だけ更新。上限を超えたら古いものから消す
  function addRival(rooms, code, name, resultCode, now) {
    var r = ensureRoom(rooms, code, false, now);
    var list = r[code].rivals;
    var key = Codes.normalizeCode(resultCode);
    for (var i = 0; i < list.length; i++) {
      if (Codes.normalizeCode(list[i].resultCode) === key) { list[i].name = name; return r; }
    }
    list.push({ name: name, resultCode: resultCode, addedAt: now });
    while (list.length > C.ROOM_MAX_RIVALS) list.shift();
    return r;
  }

  function removeRival(rooms, code, index) {
    var r = cloneRooms(rooms);
    if (r[code]) r[code].rivals.splice(index, 1);
    return r;
  }

  // 自分の完了した挑戦のうち、初回（first）または自己ベスト（best）
  function pickMyAttempt(roomSet, room, which) {
    var done = (room && room.attempts || []).filter(function (a) { return a.status === 'done'; });
    var first = room && room.first && room.first.status === 'done' ? room.first : done[0];
    if (!first) return null;
    if (which !== 'best') return first;
    if (done.indexOf(first) < 0 && !done.some(function (a) { return a.attemptNo === first.attemptNo; })) done.unshift(first);
    var best = done[0], bestScore = scoreResult(roomSet, attemptToResult(best));
    for (var i = 1; i < done.length; i++) {
      var s = scoreResult(roomSet, attemptToResult(done[i]));
      if (compareScores(s, bestScore) < 0) { best = done[i]; bestScore = s; }
    }
    return best;
  }

  function attemptToResult(attempt) {
    return { roomCode: attempt.roomCode, attemptNo: attempt.attemptNo, problems: attempt.problems };
  }

  // 貼られた結果が、自分のこの部屋での挑戦と同じものか（自分の結果コードを友達として登録しないように）
  function isMyResult(room, result) {
    if (!room || !result) return false;
    var key = Codes.encodeResult(result);
    var mine = (room.attempts || []).concat(room.first ? [room.first] : []);
    return mine.some(function (a) {
      if (a.status !== 'done' || !a.problems || a.problems.length !== C.ROOM_PROBLEM_COUNT) return false;
      return Codes.encodeResult({ roomCode: result.roomCode, attemptNo: a.attemptNo, problems: a.problems }) === key;
    });
  }

  // ---- 共有テキスト ----
  function shareText(roomSet, result, code) {
    var s = scoreResult(roomSet, result);
    return 'ころころダイス便 対戦コード\n' +
      '部屋 ' + Codes.formatRoomCode(result.roomCode) + ' ／ 記録 ' + formatSec(s.totalDs) + '秒（超過' + s.totalExcess + '手）／ S×' + s.sCount + '\n' +
      '結果コード: ' + code;
  }

  function roomInviteText(code) {
    return 'ころころダイス便で勝負！ 部屋コード ' + Codes.formatRoomCode(code);
  }

  /*
   * RoomTransport — 相手の結果を手に入れる差し替え口。
   * 初版は「コピーと貼り付け」。通信版にするときはここだけ差し替える（要ユーザー確認）。
   */
  var CopyPasteTransport = {
    name: 'copy-paste',
    shareMyResult: function (roomSet, result) {
      var code = Codes.encodeResult(result);
      return { code: code, text: shareText(roomSet, result, code) };
    },
    // text → { ok, result, code } / { ok:false, message, kind }
    receiveRivalResult: function (text) {
      var d = Codes.decodeResult(text);
      if (!d.ok) return d;
      d.code = Codes.encodeResult(d.result);
      return d;
    }
  };

  DD.Versus = {
    formatSec: formatSec,
    scoreResult: scoreResult,
    compareResults: compareResults,
    outcomeFor: outcomeFor,
    ensureRoom: ensureRoom,
    sortedRoomCodes: sortedRoomCodes,
    nextAttemptNo: nextAttemptNo,
    addAttempt: addAttempt,
    addRival: addRival,
    removeRival: removeRival,
    pickMyAttempt: pickMyAttempt,
    isMyResult: isMyResult,
    shareText: shareText,
    roomInviteText: roomInviteText,
    RoomTransport: CopyPasteTransport
  };
})(typeof window !== 'undefined' ? window : globalThis);
