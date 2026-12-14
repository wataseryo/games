/*
 * 請求書の計算（design.md 3.2・3.3・8章）
 * world の記録から、明細・手取り・星・称号・責任の内訳・「あと〜」を作る。DOM に触らない。
 */
(function () {
  'use strict';
  var FM = globalThis.FM = globalThis.FM || {};
  var P = FM.P;

  // 明細の並び順と書き方
  var LINE_DEFS = [
    { key: 'smallHit', label: '壁の小キズ', unit: '回' },
    { key: 'bigHit', label: '壁の大キズ', unit: '回' },
    { key: 'doorHit', label: 'ドアにバタン', unit: '回' },
    { key: 'stair', label: '階段の段キズ', unit: '回' },
    { key: 'drag', label: '床の引きずり跡', unit: 'px' },
    { key: 'drop', label: '落下', unit: '回' },
    { key: 'vase', label: '花瓶', unit: '個' },
    { key: 'pot', label: '植木鉢', unit: '個' },
    { key: 'frame', label: '額縁', unit: '枚' },
    { key: 'shoji', label: '障子の破れ', unit: '枚' },
    { key: 'window', label: '窓ガラス', unit: '枚' },
    { key: 'pole', label: '物干し竿', unit: '本' },
    { key: 'mirrorCrack', label: '姿見のヒビ', unit: '段' },
    { key: 'mirrorBreak', label: '姿見（割れ）', unit: '枚' },
    { key: 'kotatsuTop', label: 'こたつの天板', unit: '回' },
    { key: 'mikan', label: 'みかん', unit: '個' },
    { key: 'cushion', label: 'クッション', unit: '個' },
    { key: 'food', label: '冷蔵庫の中身', unit: '個' },
    { key: 'water', label: 'こぼれた水', unit: '%' },
    { key: 'fish', label: '金魚', unit: '匹' },
    { key: 'cat', label: '猫のびっくり代', unit: '回' },
    { key: 'walker', label: 'ご近所のびっくり代', unit: '回' }
  ];

  // 称号帳（8.5）。全 24 種。hint は取ったことがないときに出す1行
  var TITLES = [
    { name: '神業コンビ', hint: '修理代0で★3' },
    { name: 'ピッタリ夫婦', hint: '「ピッタリ！」を3回以上' },
    { name: '無言の連携', hint: '「ピッタリ！」を5回以上' },
    { name: '赤字運送', hint: '手取りがマイナス' },
    { name: '赤字の帝王', hint: '手取り −¥30,000 以下' },
    { name: '壁ドン職人', hint: '壁に15回以上ぶつける' },
    { name: '金魚すくい屋', hint: '金魚を3匹とも逃がす' },
    { name: 'ピアノ演奏会', hint: 'ピアノを10回以上鳴らす' },
    { name: '尻もち名人', hint: 'すっぽ抜け4回以上' },
    { name: '尻もち夫婦', hint: 'ふたりとも尻もち' },
    { name: '猫に好かれない', hint: '猫を3回起こす' },
    { name: 'ドア番', hint: '手ぶらでドアを3回以上開ける' },
    { name: '障子破り', hint: '障子を全部破る' },
    { name: '夜目がきく', hint: '停電の現場で修理代0' },
    { name: '天板キャッチ', hint: 'こたつの天板を落とさない' },
    { name: '金庫番', hint: '金庫を一度も落とさない' },
    { name: 'ご近所迷惑', hint: '住人を3回驚かせる' },
    { name: '窓ガラス職人', hint: '吊り上げで窓を割る' },
    { name: '鏡よ鏡', hint: '姿見を割る' },
    { name: 'ギリギリ設置', hint: '残り1秒以内に設置' },
    { name: '自動ドア', hint: 'エレベーターに3回はさまる' },
    { name: 'ほぼ新品', hint: '修理代0なのに★2以下（遅すぎた）' },
    { name: '新人教育', hint: 'ひとりで★3' },
    { name: 'ふつうの引越し屋', hint: 'ふつうに運ぶ' }
  ];
  // エンディング後の特別称号（5-EX を★1。称号帳の24種とは別枠）
  var SPECIAL_TITLE = 'えっさほいさ運送 社長';

  // 毎回1つ。めずらしい・笑えるものを先に見る
  function chooseTitle(w, inv) {
    var s = w.stats, lv = w.level;
    var kinds = w.kinds || [w.item.kind];
    var has = function (k) { return kinds.indexOf(k) >= 0; };
    var shojiTotal = w.shoji ? w.shoji.length : 0;
    if (inv.total <= -30000) return '赤字の帝王';
    if (s.chords >= 10) return 'ピアノ演奏会';     // 10回も当てると赤字・壁ドンにもなるので先に見る
    if (inv.repairs === 0 && inv.stars === 3) return w.mode === 'solo' ? '新人教育' : '神業コンビ';
    if (w.mode === 'solo' && inv.stars === 3) return '新人教育';
    if (s.mirrorBroken) return '鏡よ鏡';
    if (s.windows > 0) return '窓ガラス職人';
    if (s.elevJams >= 3) return '自動ドア';
    if (shojiTotal > 0 && s.shojiBroken >= shojiTotal) return '障子破り';
    if (s.stunned[0] && s.stunned[1]) return '尻もち夫婦';
    if (s.walkerScares >= 3) return 'ご近所迷惑';
    if (inv.total < 0) return '赤字運送';
    if (s.perfects >= 5) return '無言の連携';
    if (s.perfects >= 3) return 'ピッタリ夫婦';
    if (w.timeLeft <= 1) return 'ギリギリ設置';
    if (lv.dark && inv.repairs === 0) return '夜目がきく';
    if (inv.repairs === 0 && inv.stars <= 2) return 'ほぼ新品';
    if (s.smallHits + s.bigHits >= 15) return '壁ドン職人';
    if (has('tank') && s.fishLost >= 3) return '金魚すくい屋';
    if (s.gripBreaks >= 4) return '尻もち名人';
    if (s.catWakes >= 3) return '猫に好かれない';
    if (s.doorOpens >= 3) return 'ドア番';
    if (has('kotatsu') && !s.topFallen) return '天板キャッチ';
    if (has('safe') && s.safeDrops === 0) return '金庫番';
    return 'ふつうの引越し屋';
  }

  function repairRatio(lv) { return lv.advanced ? P.STAR3_REPAIR_RATIO_EX : P.STAR3_REPAIR_RATIO; }
  function repairLimitFor(lv) {
    var limit = Math.floor(lv.basePay * repairRatio(lv));
    return lv.advanced ? Math.max(P.STAR3_REPAIR_MIN_EX, limit) : limit;
  }

  function computeInvoice(w) {
    var lv = w.level, cleared = w.state === 'clear';
    var lines = [];
    var repairs = 0;
    for (var i = 0; i < LINE_DEFS.length; i++) {
      var d = LINE_DEFS[i], l = w.bill.lines[d.key];
      if (!l || l.amount < 1) continue;
      var amount = Math.round(l.amount);
      repairs += amount;
      var ev = FM.Replay ? FM.Replay.evidenceFor(w.bill, d.key) : null;
      lines.push({ key: d.key, label: d.label, qty: Math.round(l.count), unit: d.unit, amount: amount, evidence: ev });
    }
    var bonus = cleared ? Math.floor(w.timeLeft) * P.TIME_BONUS_PER_SEC : 0;
    var total = lv.basePay + bonus - repairs;
    var time = w.timeLimit - w.timeLeft;
    var star3Time = star3TimeFor(w);
    var repairLimit = repairLimitFor(lv);
    var stars = 0;
    if (cleared) {
      stars = 1;
      if (total >= lv.basePay * P.STAR2_RATIO) {
        stars = 2;
        if (time <= star3Time && repairs <= repairLimit) stars = 3;
      }
    }
    var inv = {
      cleared: cleared, basePay: lv.basePay, timeBonus: bonus, lines: lines, repairs: repairs,
      total: total, stars: stars, time: time, star3Time: star3Time, repairLimit: repairLimit,
      blame: [Math.round(w.bill.blame[0]), Math.round(w.bill.blame[1])]
    };
    inv.title = cleared ? chooseTitle(w, inv) : null;
    inv.nextHint = nextStarHint(inv, lv.basePay);
    return inv;
  }

  // ★3 の時間（ひとりで・ひとり二役は制限時間と同じ倍率でゆるめる）
  function star3TimeFor(w) {
    var t = w.level.star3Time || Infinity;
    return t * (w.timeLimit / w.level.timeLimit / P.TIME_EASE);
  }

  // 「★2 まで あと ¥1,800（壁キズ2回ぶん）」／「★3 まで：あと 4秒速く・修理代 ¥1,500 以下に」
  function nextStarHint(inv, basePay) {
    if (!inv.cleared || inv.stars >= 3) return null;
    if (inv.stars === 1) {
      var need = Math.ceil(basePay * P.STAR2_RATIO - inv.total);
      var hits = Math.max(1, Math.ceil(need / P.COST.smallHit));
      return { star: 2, need: need, hits: hits, text: '★2 まで あと ' + yen(need) + '（壁キズ' + hits + '回ぶん）' };
    }
    var parts = [];
    var slow = Math.ceil(inv.time - inv.star3Time);
    if (slow > 0) parts.push('あと ' + slow + '秒速く');
    if (inv.repairs > inv.repairLimit) parts.push('修理代を ' + yen(inv.repairLimit) + ' 以下に（いま ' + yen(inv.repairs) + '）');
    return { star: 3, slow: Math.max(0, slow), text: '★3 まで：' + parts.join('、') };
  }

  // 自己ベストとの比較（8.3・8.4）。rec は storage の記録（なければ null）
  function compareBest(inv, rec) {
    var res = { pay: false, time: false, repair: false, stars: false, any: false, payGap: null };
    if (!inv.cleared) return res;
    // 前の値がない項目は「更新」とは言わない（手取りだけは、はじめての記録を自己ベストとする）
    var has = function (k) { return !!rec && typeof rec[k] === 'number'; };
    res.pay = !has('bestPay') || inv.total > rec.bestPay;
    res.time = has('bestTime') && inv.time < rec.bestTime - 1e-6;
    res.repair = has('minRepair') && inv.repairs < rec.minRepair;
    res.stars = has('stars') && inv.stars > rec.stars;
    res.any = res.pay || res.time || res.repair || res.stars;
    if (!res.pay) res.payGap = rec.bestPay - inv.total;
    return res;
  }

  function yen(n) {
    var neg = n < 0;
    var s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−¥' : '¥') + s;
  }

  // 依頼人の顔（0 にっこり〜3 白目）：手取り/基本報酬の比
  function clientMood(w) {
    var r = (w.level.basePay - w.bill.repairs) / w.level.basePay;
    if (r >= 0.9) return 0;
    if (r >= 0.7) return 1;
    if (r >= 0.4) return 2;
    return 3;
  }

  FM.Billing = {
    computeInvoice: computeInvoice, yen: yen, clientMood: clientMood, compareBest: compareBest,
    repairLimitFor: repairLimitFor, star3TimeFor: star3TimeFor,
    LINE_DEFS: LINE_DEFS, TITLES: TITLES, SPECIAL_TITLE: SPECIAL_TITLE
  };
})();
