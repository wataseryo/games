/*
 * codes.js — 部屋コード・結果コードの作成と読み取り（design.md 5.3.2, 5.3.6）
 * すべて純粋関数（乱数は呼び出し側が渡す）。
 */
(function (root) {
  'use strict';
  var DD = root.DiceDelivery = root.DiceDelivery || {};
  var C = DD.C;
  var hash32 = DD.Rng.hash32;
  var ALPHA = C.ROOM_CODE_ALPHABET;
  var ROOM_LEN = C.ROOM_CODE_RANDOM_LEN + 1;
  var PREFIX_LEN = C.RESULT_CODE_PREFIX.length;
  var RESULT_LEN = PREFIX_LEN + ROOM_LEN + C.RESULT_PAYLOAD_CHARS + C.RESULT_CHECK_CHARS; // 35

  var ERR = {
    ROOM: '部屋コードが正しくありません',
    RESULT: '結果コードが正しくありません。途中で切れていないか確認してください',
    NEWER: '新しい版の結果コードです。ゲームを更新してください',
    OLDER: '古い版の結果コードのため読めません',
    NOT_FOUND: '結果コードが見つかりません（DD1 から始まる文字を貼ってください）'
  };

  // 区切りとして読み飛ばす文字（空白・各種ハイフン・長音）
  var SEP_CHARS = '\\s\\-ー‐-―−';
  var SEP_RE = new RegExp('[' + SEP_CHARS + ']', 'g');

  // 全角→半角（NFKC）。normalize が無い古い環境ではそのまま
  function nfkc(text) {
    var s = String(text || '');
    try { return s.normalize ? s.normalize('NFKC') : s; } catch (e) { return s; }
  }

  // 全角を半角にし、空白・ハイフンを除き大文字に。O→0, I→1, L→1
  function normalizeCode(text) {
    return nfkc(text).toUpperCase().replace(SEP_RE, '')
      .replace(/O/g, '0').replace(/[IL]/g, '1');
  }

  function isAlphabetString(s) {
    for (var i = 0; i < s.length; i++) if (ALPHA.indexOf(s.charAt(i)) < 0) return false;
    return true;
  }

  function roomCheckChar(first5) {
    return ALPHA.charAt(hash32('DDROOM' + first5) % 32);
  }

  // randomValues: 0〜31 の整数5つ（呼び出し側が crypto などで作る）
  function createRoomCode(randomValues) {
    var s = '';
    for (var i = 0; i < C.ROOM_CODE_RANDOM_LEN; i++) s += ALPHA.charAt(randomValues[i] & 31);
    return s + roomCheckChar(s);
  }

  // 正規化済みの6文字が正しいか
  function isValidRoomCode(code) {
    if (typeof code !== 'string' || code.length !== ROOM_LEN || !isAlphabetString(code)) return false;
    return roomCheckChar(code.slice(0, ROOM_LEN - 1)) === code.charAt(ROOM_LEN - 1);
  }

  /*
   * 文の中から部屋コードの候補（正規化済み6文字）を、もっともらしい順に集める。
   * 例:「ころころダイス便で勝負！ 部屋コード K7Q-M2P」→ ['K7QM2P']
   * 英数字のかたまり（空白・ハイフンで区切られたもの）を、隣どうしつないでちょうど6文字になる組を候補にする。
   * 6文字より長いかたまりの切り出しはしない（「K7QM2PA」のような打ち間違いを、別の部屋として通さないため）
   */
  function roomCodeCandidates(text) {
    var src = nfkc(text).toUpperCase();
    var groups = src.match(new RegExp('[0-9A-Z]+(?:[' + SEP_CHARS + ']+[0-9A-Z]+)*', 'g')) || [];
    var out = [];
    groups.forEach(function (g) {
      var tokens = g.split(new RegExp('[' + SEP_CHARS + ']+')).map(normalizeCode).filter(Boolean);
      for (var i = 0; i < tokens.length; i++) {
        var joined = '';
        for (var j = i; j < tokens.length && joined.length < ROOM_LEN; j++) {
          joined += tokens[j];
          if (joined.length === ROOM_LEN) out.push(joined);
        }
      }
    });
    return out;
  }

  // 入力文字列 → { ok, code } または { ok:false, message }
  // 6文字だけの入力はそのまま、招待文などはその中からチェック文字が合うものを探す
  function parseRoomCode(text) {
    var whole = normalizeCode(text);
    if (isValidRoomCode(whole)) return { ok: true, code: whole };
    var cands = roomCodeCandidates(text);
    for (var i = 0; i < cands.length; i++) {
      if (isValidRoomCode(cands[i])) return { ok: true, code: cands[i] };
    }
    return { ok: false, message: ERR.ROOM };
  }

  function formatRoomCode(code) {
    return code.slice(0, 3) + '-' + code.slice(3);
  }

  // ---- ビット列 ----
  function pushBits(bits, value, n) {
    for (var i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  function readBits(bits, pos, n) {
    var v = 0;
    for (var i = 0; i < n; i++) v = v * 2 + bits[pos + i];
    return v;
  }
  function clampInt(v, lo, hi) {
    v = Math.round(Number(v) || 0);
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function resultCheckChars(roomCode, payload) {
    var v = hash32(C.RESULT_CODE_PREFIX + roomCode + payload + C.CHECK_SALT) & 0x7fff;
    return ALPHA.charAt((v >>> 10) & 31) + ALPHA.charAt((v >>> 5) & 31) + ALPHA.charAt(v & 31);
  }

  /*
   * RoomResult = { roomCode, attemptNo, problems: [{ timeDs, moves, skipped }] x5 }
   * → 表示用のハイフン入り文字列
   */
  function encodeResult(result) {
    var bits = [];
    pushBits(bits, C.RESULT_FORMAT_VERSION, C.RESULT_VERSION_BITS);
    pushBits(bits, clampInt(result.attemptNo, 1, 15), C.RESULT_ATTEMPT_BITS);
    for (var i = 0; i < C.ROOM_PROBLEM_COUNT; i++) {
      var p = result.problems[i];
      pushBits(bits, clampInt(p.timeDs, 0, (1 << C.RESULT_TIME_BITS) - 1), C.RESULT_TIME_BITS);
      pushBits(bits, clampInt(p.moves, 0, (1 << C.RESULT_MOVES_BITS) - 1), C.RESULT_MOVES_BITS);
      pushBits(bits, p.skipped ? 1 : 0, 1);
    }
    while (bits.length < C.RESULT_PAYLOAD_CHARS * 5) bits.push(0);
    var payload = '';
    for (var c = 0; c < C.RESULT_PAYLOAD_CHARS; c++) payload += ALPHA.charAt(readBits(bits, c * 5, 5));
    var check = resultCheckChars(result.roomCode, payload);
    return [C.RESULT_CODE_PREFIX, result.roomCode, payload.slice(0, 5), payload.slice(5, 10),
      payload.slice(10, 15), payload.slice(15), check].join('-');
  }

  /*
   * 貼られた文章の中から「DD+数字」で始まる結果コードらしき部分を、すべて探す。
   * 部屋コード自体が DD3… のように始まることもあるので、DD+数字 が現れる位置ごとに候補を作る
   * （「部屋 DD3-XYZ ／ 結果コード: DD1-DD3XYZ-…」でも、後ろの本物を読めるように）
   */
  function resultCodeCandidates(text) {
    var src = nfkc(text).toUpperCase();
    var re = new RegExp('DD\\d[' + SEP_CHARS + '0-9A-Z]*', 'g');
    var out = [], m;
    for (var i = src.indexOf('DD'); i >= 0; i = src.indexOf('DD', i + 1)) {
      re.lastIndex = i;
      m = re.exec(src);
      if (m && m.index === i) out.push(m[0]);
    }
    return out;
  }
  function extractResultCode(text) {
    var c = resultCodeCandidates(text);
    return c.length ? c[0] : null;
  }

  /*
   * 文字列 → { ok:true, result } / { ok:false, kind, message }
   * 候補を順に試し、最初に読めたものを返す。どれも読めなければ、いちばん参考になる誤り
   * （今の版の形をしたものの誤り ＞ 版違い）を返す。
   * 最短手数との照合（ありえない手数の検出）は validateAgainstSet で別に行う。
   */
  function decodeResult(text) {
    var cands = resultCodeCandidates(text);
    if (!cands.length) return { ok: false, kind: 'notfound', message: ERR.NOT_FOUND };
    var firstErr = null, sameVersionErr = null;
    for (var i = 0; i < cands.length; i++) {
      var d = decodeOne(cands[i]);
      if (d.ok) return d;
      if (!firstErr) firstErr = d;
      if (!sameVersionErr && d.kind !== 'version') sameVersionErr = d;
    }
    return sameVersionErr || firstErr;
  }

  function decodeOne(raw) {
    var norm = normalizeCode(raw);
    var prefix = norm.slice(0, PREFIX_LEN);
    if (prefix !== C.RESULT_CODE_PREFIX) {
      var ver = parseInt(prefix.charAt(2), 10);
      var mine = parseInt(C.RESULT_CODE_PREFIX.charAt(2), 10);
      return ver > mine ? { ok: false, kind: 'version', message: ERR.NEWER }
        : { ok: false, kind: 'version', message: ERR.OLDER };
    }
    if (norm.length < RESULT_LEN) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    norm = norm.slice(0, RESULT_LEN);
    var room = norm.slice(PREFIX_LEN, PREFIX_LEN + ROOM_LEN);
    var payload = norm.slice(PREFIX_LEN + ROOM_LEN, PREFIX_LEN + ROOM_LEN + C.RESULT_PAYLOAD_CHARS);
    var check = norm.slice(RESULT_LEN - C.RESULT_CHECK_CHARS);
    if (!isValidRoomCode(room) || !isAlphabetString(payload) || !isAlphabetString(check)) {
      return { ok: false, kind: 'invalid', message: ERR.RESULT };
    }
    if (resultCheckChars(room, payload) !== check) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    var bits = [];
    for (var i = 0; i < payload.length; i++) pushBits(bits, ALPHA.indexOf(payload.charAt(i)), 5);
    var pos = 0;
    var version = readBits(bits, pos, C.RESULT_VERSION_BITS); pos += C.RESULT_VERSION_BITS;
    if (version > C.RESULT_FORMAT_VERSION) return { ok: false, kind: 'version', message: ERR.NEWER };
    if (version !== C.RESULT_FORMAT_VERSION) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    var attemptNo = readBits(bits, pos, C.RESULT_ATTEMPT_BITS); pos += C.RESULT_ATTEMPT_BITS;
    if (attemptNo < 1) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    var problems = [];
    for (var k = 0; k < C.ROOM_PROBLEM_COUNT; k++) {
      var timeDs = readBits(bits, pos, C.RESULT_TIME_BITS); pos += C.RESULT_TIME_BITS;
      var moves = readBits(bits, pos, C.RESULT_MOVES_BITS); pos += C.RESULT_MOVES_BITS;
      var skipped = bits[pos] === 1; pos += 1;
      problems.push({ timeDs: timeDs, moves: moves, skipped: skipped });
    }
    for (; pos < bits.length; pos++) {
      if (bits[pos] !== 0) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    }
    return { ok: true, result: { roomCode: room, attemptNo: attemptNo, problems: problems } };
  }

  // 生成し直した問題セットと照らして、ありえない手数（最短未満）を弾く
  function validateAgainstSet(result, roomSet) {
    for (var i = 0; i < result.problems.length; i++) {
      var p = result.problems[i];
      if (!p.skipped && p.moves < roomSet[i].opt) return { ok: false, kind: 'invalid', message: ERR.RESULT };
    }
    return { ok: true };
  }

  DD.Codes = {
    ERR: ERR,
    RESULT_LEN: RESULT_LEN,
    normalizeCode: normalizeCode,
    createRoomCode: createRoomCode,
    isValidRoomCode: isValidRoomCode,
    parseRoomCode: parseRoomCode,
    formatRoomCode: formatRoomCode,
    encodeResult: encodeResult,
    decodeResult: decodeResult,
    extractResultCode: extractResultCode,
    roomCodeCandidates: roomCodeCandidates,
    resultCodeCandidates: resultCodeCandidates,
    validateAgainstSet: validateAgainstSet
  };
})(typeof window !== 'undefined' ? window : globalThis);
