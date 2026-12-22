// Reasoning Gym の画面と進み方：ホーム、練習、ミニテスト、模擬テスト、復習、結果、設定、書き出し
'use strict';
(function (RG) {
  const KEY = 'reasoning-gym-v1';
  const LETTERS = 'ABCDE';
  const WINDOW = 5;             // 難易度を見直す直近の問題数
  const UP = 0.8, DOWN = 0.4;   // 正答率がこれ以上で上げ、これ以下で下げる
  const XP_PER_LEVEL = 100;     // レベル L→L+1 に必要な経験値は L×100
  const TEST_MARK_MS = 450;     // テスト中の○×表示の時間

  // ---- 言葉（画面の言語を切りかえ） ----
  const TX = {
    ja: {
      sub: '図形・ことば・数の推論テストに慣れるための練習', level: 'レベル', streak: '連続正解', best: 'さいこう', today: '今日', goal: '目標',
      practice: '分野別練習', practiceSub: '時間制限なし・解説つき', test: 'ミニテスト', testSub: (n, m) => `${n}問・${m}分`, mock: '模擬テスト', mockSub: (n, m) => `全分野ミックス ${n}問・${m}分`,
      review: '復習', reviewSub: n => `間違えた問題 ${n}問`, start: 'はじめる', badges: 'バッジ', settings: '設定', home: 'ホーム', quit: 'やめる',
      next: '次の問題', finish: '結果を見る', correct: '正解！', wrong: '残念…', answerIs: '正解は', acc: '正答率', avg: '平均時間', count: '問題数',
      results: '結果', weak: 'おすすめ練習', weakText: t => `「${t}」の正答率がいちばん低いので、練習してみよう。`, noData: 'まだデータが少ないので、いろいろな分野を解いてみよう。',
      wrongList: '間違えた問題', again: 'もう一度', timeUp: '時間切れ！', lv: 'Lv', exportJson: 'JSONで書き出す', exportCsv: 'CSVで書き出す', reset: 'データを消す',
      resetAsk: '記録をすべて消します。よろしいですか？', lang: '画面の言語', jaHelp: '日本語の解説を表示', dailyGoal: '1日の目標（問）', testN: 'ミニテストの問題数',
      testMin: t => `ミニテストの時間（分）：${t}`, mockN: '模擬テスト：1分野の問題数', mockMin: '模擬テストの時間（分）', back: 'もどる', newBadge: 'バッジ獲得：',
      levelUp: t => `${t} の難しさが1段上がりました`, levelDown: t => `${t} の難しさを1段下げました`, reviewEmpty: '復習する問題はありません。', overall: '分野ごとの成績（直近30問）',
      dataNote: '記録はこの端末のブラウザに保存されます。講師に見せるときは書き出してください。', sec: '秒', q: '問',
    },
    en: {
      sub: 'Practice for figure, word and number reasoning tests', level: 'Level', streak: 'Streak', best: 'best', today: 'Today', goal: 'goal',
      practice: 'Practice', practiceSub: 'No time limit, with explanations', test: 'Mini test', testSub: (n, m) => `${n} questions, ${m} min`, mock: 'Mock test', mockSub: (n, m) => `All areas mixed, ${n} questions, ${m} min`,
      review: 'Review', reviewSub: n => `${n} questions you missed`, start: 'Start', badges: 'Badges', settings: 'Settings', home: 'Home', quit: 'Quit',
      next: 'Next', finish: 'See results', correct: 'Correct!', wrong: 'Not quite.', answerIs: 'The answer is', acc: 'Correct', avg: 'Avg. time', count: 'Questions',
      results: 'Results', weak: 'Try this next', weakText: t => `Your lowest score is in "${t}". Practice it next.`, noData: 'Not enough data yet. Try every area.',
      wrongList: 'Questions you missed', again: 'Try again', timeUp: "Time's up!", lv: 'Lv', exportJson: 'Export JSON', exportCsv: 'Export CSV', reset: 'Delete data',
      resetAsk: 'Delete all records?', lang: 'Language', jaHelp: 'Show Japanese explanations', dailyGoal: 'Daily goal (questions)', testN: 'Mini test questions',
      testMin: t => `Mini test time (min): ${t}`, mockN: 'Mock test: questions per area', mockMin: 'Mock test time (min)', back: 'Back', newBadge: 'New badge: ',
      levelUp: t => `${t} is now one step harder`, levelDown: t => `${t} is now one step easier`, reviewEmpty: 'Nothing to review.', overall: 'By area (last 30)',
      dataNote: 'Records are saved in this browser. Export them to share with your teacher.', sec: 's', q: 'Q',
    },
  };
  const BADGES = [
    { id: 'first', ja: 'はじめての正解', en: 'First correct', test: P => P.attempts.some(a => a.correct) },
    { id: 's5', ja: '5問連続', en: '5 in a row', test: P => P.bestStreak >= 5 },
    { id: 's10', ja: '10問連続', en: '10 in a row', test: P => P.bestStreak >= 10 },
    { id: 's20', ja: '20問連続', en: '20 in a row', test: P => P.bestStreak >= 20 },
    { id: 'goal', ja: '1日の目標達成', en: 'Daily goal', test: P => P.goalDays >= 1 },
    { id: 'goal7', ja: '目標達成7日', en: 'Goal on 7 days', test: P => P.goalDays >= 7 },
    { id: 'q100', ja: '100問', en: '100 questions', test: P => P.attempts.length >= 100 },
    { id: 'all', ja: '全分野で正解', en: 'Every area', test: P => RG.ORDER.every(t => P.attempts.some(a => a.type === t && a.correct)) },
    { id: 'hard', ja: 'むずかしい問題を10問', en: '10 hard ones', test: P => P.attempts.filter(a => a.level === 3 && a.correct).length >= 10 },
    { id: 'mock', ja: '模擬テスト完走', en: 'Finished a mock test', test: P => P.mocks >= 1 },
  ];

  // 画面に並べる順（言葉 → 数 → 図形）
  const ORDER_WANT = ['verbalClass', 'verbalAnalogy', 'numAnalogy', 'numSeries', 'figureMatrix', 'figureClass', 'figureAnalysis', 'figureRecog'];
  RG.ORDER.sort((a, b) => ORDER_WANT.indexOf(a) - ORDER_WANT.indexOf(b));

  // ---- 保存 ----
  const fresh = () => ({
    v: 1, xp: 0, streak: 0, bestStreak: 0, goalDays: 0, mocks: 0, badges: {}, today: { date: '', n: 0 }, lv: {}, recent: {}, wrong: [], attempts: [],
    // テストの時間は、1問あたり25〜30秒になるように決めている
    settings: { v: 2, lang: 'ja', jaHelp: true, goal: 20, testN: 18, testMin: { verbalClass: 8, verbalAnalogy: 8, numAnalogy: 9, numSeries: 9, figureMatrix: 9, figureClass: 8, figureAnalysis: 9, figureRecog: 9 }, mockN: 4, mockMin: 16 },
  });
  let P;
  try { P = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); P.settings = Object.assign(fresh().settings, P.settings); P.settings.testMin = Object.assign(fresh().settings.testMin, P.settings.testMin);
    // 古い設定（時間に余裕がありすぎた）は新しい初期値にそろえる
    if (P.settings.v !== 2) { const f = fresh().settings; Object.assign(P.settings, { v: 2, testN: f.testN, testMin: f.testMin, mockN: f.mockN, mockMin: f.mockMin }); P.lv = {}; P.recent = {}; } } catch (e) { P = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { toast('保存できませんでした（容量がいっぱいかもしれません）'); } };

  const T = () => TX[P.settings.lang] || TX.ja;
  const nameOf = t => RG.types[t].name[P.settings.lang] || RG.types[t].name.en;
  const lvOf = t => P.lv[t] || 1;
  const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const todayN = () => (P.today.date === dayKey() ? P.today.n : 0);
  const levelInfo = () => { let L = 1, x = P.xp; while (x >= L * XP_PER_LEVEL) { x -= L * XP_PER_LEVEL; L++; } return { L, x, need: L * XP_PER_LEVEL }; };
  const esc = RG.esc;
  const $ = s => document.querySelector(s);
  const app = $('#app');

  let toastT = 0;
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200); }

  // ---- ホーム ----
  function statsOf(type, last = 30) {
    const a = P.attempts.filter(x => x.type === type).slice(-last);
    if (!a.length) return null;
    return { n: a.length, acc: a.filter(x => x.correct).length / a.length, ms: a.reduce((s, x) => s + x.ms, 0) / a.length };
  }
  function weakest() {
    const s = RG.ORDER.map(t => [t, statsOf(t)]).filter(([, v]) => v && v.n >= 5);
    if (s.length < 2) return null;
    return s.sort((a, b) => a[1].acc - b[1].acc)[0][0];
  }

  function home() {
    stopTimer();
    const t = T(), li = levelInfo(), S = P.settings, tn = todayN();
    const tile = (cls, title, sub, act, extra = '') => `<button class="tile ${cls}" data-act="${act}"><b>${title}</b><span class="sub">${sub}</span>${extra}</button>`;
    const lvDots = k => `<span class="dots">${'●'.repeat(lvOf(k))}${'○'.repeat(3 - lvOf(k))}</span>`;
    const w = weakest();
    app.innerHTML = `
      <div class="row" style="justify-content:space-between"><div><h1>Reasoning Gym</h1><div class="sub">${t.sub}</div></div>
        <button data-act="settings">⚙ ${t.settings}</button></div>
      <div class="card" style="margin-top:14px"><div class="stats">
        <div class="stat">${t.level}<b>${li.L}</b><div class="bar"><i style="width:${li.x / li.need * 100}%"></i></div></div>
        <div class="stat">${t.streak}<b>${P.streak}</b>${t.best} ${P.bestStreak}</div>
        <div class="stat">${t.today}<b>${tn} / ${S.goal}</b><div class="bar"><i style="width:${Math.min(1, tn / S.goal) * 100}%"></i></div></div>
      </div></div>
      ${w ? `<div class="card" style="margin-top:12px"><b>${t.weak}</b>：${t.weakText(nameOf(w))} <button class="main" data-act="practice:${w}" style="margin-left:8px">${t.start}</button></div>` : ''}
      <h2>${t.practice} <span class="sub">${t.practiceSub}</span></h2>
      <div class="grid3">${RG.ORDER.map(k => { const s = statsOf(k); return tile('', nameOf(k), s ? `${t.acc} ${Math.round(s.acc * 100)}%・${t.avg} ${(s.ms / 1000).toFixed(1)}${t.sec}` : '—', 'practice:' + k, lvDots(k)); }).join('')}</div>
      <h2>${t.test}</h2>
      <div class="grid3">${RG.ORDER.map(k => tile('', nameOf(k), t.testSub(S.testN, S.testMin[k] || 10), 'test:' + k)).join('')}</div>
      <h2>${t.mock} / ${t.review}</h2>
      <div class="grid3">${tile('', t.mock, t.mockSub(S.mockN * RG.ORDER.length, S.mockMin), 'mock')}${tile('', t.review, t.reviewSub(P.wrong.length), 'review')}</div>
      <h2>${t.badges}</h2>
      <div class="badges">${BADGES.map(b => `<span class="badge ${P.badges[b.id] ? 'on' : ''}">${P.badges[b.id] ? '★ ' : ''}${b[P.settings.lang] || b.en}</span>`).join('')}</div>`;
  }

  // ---- セッション（練習・テスト・模擬・復習） ----
  let S = null, timerId = 0;
  function stopTimer() { clearInterval(timerId); timerId = 0; }

  function begin(mode, type) {
    const st = P.settings;
    S = { mode, type, i: 0, res: [], q: null, answered: false, end: 0, queue: [] };
    if (mode === 'test') { S.total = st.testN; S.end = Date.now() + (st.testMin[type] || 10) * 60000; }
    if (mode === 'mock') {
      S.queue = RG.ORDER.flatMap(k => Array(st.mockN).fill(k));
      // 同じ分野が続きすぎないよう、ばらして並べる
      const r = RG.rng(RG.newSeed()); S.queue = r.shuffle(S.queue); S.total = S.queue.length; S.end = Date.now() + st.mockMin * 60000;
    }
    if (mode === 'review') { if (!P.wrong.length) { toast(T().reviewEmpty); return; } S.queue = P.wrong.slice(); S.total = S.queue.length; }
    if (S.end) { stopTimer(); timerId = setInterval(tick, 250); }
    nextQ();
  }

  function nextQ() {
    if (S.total && S.i >= S.total) return finish();
    let q;
    if (S.mode === 'review') q = RG.fromId(S.queue[S.i]);
    else { const type = S.mode === 'mock' ? S.queue[S.i] : S.type; q = RG.make(type, lvOf(type), RG.newSeed()); }
    S.q = q; S.answered = false; S.t0 = Date.now();
    renderQ();
  }

  function tick() {
    if (!S || !S.end) return;
    const left = Math.max(0, S.end - Date.now()), el = $('#timer');
    if (el) { el.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`; el.classList.toggle('low', left < 60000); }
    if (left <= 0) { stopTimer(); toast(T().timeUp); finish(); }
  }

  function stemHtml(q) {
    const def = RG.types[q.type];
    if (def.stemHtml) return def.stemHtml(q);
    if (q.stem.kind === 'none') return '';
    if (q.stem.kind === 'series') return `<div class="series">${esc(q.stem.text)}</div>`;
    if (q.stem.kind === 'pairs') return `<div class="pairs"><span>${esc(q.stem.a)} → ${esc(q.stem.b)}</span><span>${esc(q.stem.c)} → <span class="q">?</span></span></div>`;
    return RG.matrixSvg(q, q.data.n === 2 ? 110 : 96);
  }
  const optHtml = (q, i) => (RG.types[q.type].optHtml ? RG.types[q.type].optHtml(q, i) : q.type === 'figureMatrix' ? RG.cellSvg(q.data.opts[i], 84) : esc(q.options[i]));
  const isFig = q => q.type === 'figureMatrix' || RG.types[q.type].figOpts;

  function renderQ() {
    const t = T(), q = S.q, st = P.settings, modeName = { practice: t.practice, test: t.test, mock: t.mock, review: t.review }[S.mode];
    const prog = S.total ? `${Math.min(S.i + 1, S.total)} / ${S.total}` : `${S.res.length + 1}`;
    app.innerHTML = `
      <div class="qhead"><div class="left"><span class="pill">${modeName}</span><b>${nameOf(q.type)}</b><span class="dots" title="${t.lv}${q.level}">${'●'.repeat(q.level)}${'○'.repeat(3 - q.level)}</span><span class="sub">${t.q} ${prog}</span></div>
        <div class="row">${S.end ? '<span class="timer" id="timer"></span>' : ''}<button data-act="${S.mode === 'practice' && S.res.length ? 'finish' : 'quit'}">${S.mode === 'practice' && S.res.length ? t.finish : t.quit}</button></div></div>
      <div class="card">
        <div class="prompt">${esc(q.prompt.en)}</div>${st.jaHelp || st.lang === 'ja' ? `<div class="prompt-ja">${esc(q.prompt.ja)}</div>` : ''}
        <div class="stem ${q.stem.kind === 'none' ? 'none' : ''}">${stemHtml(q)}</div>
        <div class="opts ${isFig(q) ? 'fig' : ''}">${q.options.map((_, i) => `<button class="opt" data-act="pick:${i}"><span class="k">${LETTERS[i]}</span>${optHtml(q, i)}</button>`).join('')}</div>
        <div class="fb" id="fb"></div>
      </div>`;
    tick();
  }

  // 答えたとき：記録、経験値、連続正解、難易度の見直し、バッジ
  function pick(k) {
    if (!S || S.answered) return;
    S.answered = true;
    const q = S.q, ms = Date.now() - S.t0, correct = k === q.answer, t = T();
    const rec = { qid: q.id, type: q.type, level: q.level, mode: S.mode, choice: LETTERS[k], answer: LETTERS[q.answer], correct, ms, at: new Date().toISOString() };
    P.attempts.push(rec); S.res.push(rec);
    if (P.today.date !== dayKey()) P.today = { date: dayKey(), n: 0 };
    P.today.n++;
    if (P.today.n === P.settings.goal) { P.goalDays++; toast('🎯 ' + t.goal + ' ✔'); }
    if (correct) { P.streak++; P.bestStreak = Math.max(P.bestStreak, P.streak); P.xp += 5 + 5 * q.level; }
    else P.streak = 0;
    // 間違えた問題は復習に入れる。復習で正解したら外す
    if (!correct && !P.wrong.includes(q.id)) P.wrong.push(q.id);
    if (correct && S.mode === 'review') P.wrong = P.wrong.filter(id => id !== q.id);
    adapt(q.type, correct);
    for (const b of BADGES) if (!P.badges[b.id] && b.test(P)) { P.badges[b.id] = rec.at; toast(t.newBadge + (b[P.settings.lang] || b.en)); }
    save();

    document.querySelectorAll('.opt').forEach((el, i) => { el.disabled = true; if (i === q.answer) el.classList.add('good'); else if (i === k) el.classList.add('bad'); });
    const last = S.total && S.i + 1 >= S.total;
    if (S.mode === 'test' || S.mode === 'mock') {   // テスト中は解説を出さず、すぐ次へ
      S.i++;
      setTimeout(() => { if (S && S.answered) nextQ(); }, TEST_MARK_MS);
      return;
    }
    S.i++;
    const st = P.settings;
    $('#fb').innerHTML = `<div class="verdict ${correct ? 'good' : 'bad'}">${correct ? t.correct : `${t.wrong} ${t.answerIs} ${LETTERS[q.answer]}`}</div>
      <p>${esc(q.explain.en)}</p>${st.jaHelp ? `<p class="ja">${esc(q.explain.ja)}</p>` : ''}${RG.types[q.type].explainHtml ? RG.types[q.type].explainHtml(q) : ''}
      <div class="row" style="margin-top:10px"><button class="main" data-act="${last ? 'finish' : 'next'}">${last ? t.finish : t.next}</button>${S.mode === 'practice' ? `<button data-act="finish">${t.finish}</button>` : ''}</div>`;
    $('#fb [data-act]').focus();
  }

  function adapt(type, correct) {
    const r = P.recent[type] = (P.recent[type] || []).concat(correct ? 1 : 0).slice(-WINDOW);
    if (r.length < WINDOW) return;
    const acc = r.reduce((a, b) => a + b, 0) / WINDOW, lv = lvOf(type);
    if (acc >= UP && lv < 3) { P.lv[type] = lv + 1; P.recent[type] = []; toast(T().levelUp(nameOf(type))); }
    else if (acc <= DOWN && lv > 1) { P.lv[type] = lv - 1; P.recent[type] = []; toast(T().levelDown(nameOf(type))); }
  }

  // ---- 結果 ----
  function finish() {
    stopTimer();
    if (!S) return home();
    const t = T(), res = S.res;
    if (S.mode === 'mock' && res.length >= S.total) { P.mocks++; for (const b of BADGES) if (!P.badges[b.id] && b.test(P)) P.badges[b.id] = new Date().toISOString(); save(); }
    const rows = RG.ORDER.map(k => { const a = res.filter(r => r.type === k); if (!a.length) return ''; const c = a.filter(r => r.correct).length;
      return `<tr><td>${nameOf(k)}</td><td>${c} / ${a.length}（${Math.round(c / a.length * 100)}%）</td><td>${(a.reduce((s, r) => s + r.ms, 0) / a.length / 1000).toFixed(1)}${t.sec}</td></tr>`; }).join('');
    const missed = res.filter(r => !r.correct);
    const w = weakest();
    const mode = S.mode, type = S.type;
    app.innerHTML = `
      <div class="row" style="justify-content:space-between"><h1>${t.results}</h1><button data-act="home">${t.home}</button></div>
      <div class="card"><table><tr><th></th><th>${t.acc}</th><th>${t.avg}</th></tr>${rows || `<tr><td colspan="3">—</td></tr>`}</table>
        ${S.total && res.length < S.total ? `<p class="sub">${res.length} / ${S.total} ${t.q}</p>` : ''}</div>
      <div class="card" style="margin-top:12px"><b>${t.weak}</b><p>${w ? t.weakText(nameOf(w)) : t.noData}</p>${w ? `<button class="main" data-act="practice:${w}">${t.start}</button>` : ''}</div>
      ${missed.length ? `<h2>${t.wrongList}（${missed.length}）</h2><div class="card">${missed.map(r => { const q = RG.fromId(r.qid);
        return `<details><summary>${nameOf(q.type)}：${RG.types[q.type].summary ? esc(RG.types[q.type].summary(q)) : q.stem.text ? esc(q.stem.text) : q.stem.a ? `${esc(q.stem.a)} → ${esc(q.stem.b)}, ${esc(q.stem.c)} → ?` : '🔳'}（${r.choice} → ${r.answer}）</summary>
          ${q.type === 'figureMatrix' ? `<div class="row" style="margin:8px 0">${RG.matrixSvg(q, 60)}<span>→</span>${RG.cellSvg(q.data.opts[q.answer], 60)}</div>` : isFig(q) ? `<div class="row" style="margin:8px 0">${RG.types[q.type].stemHtml ? RG.types[q.type].stemHtml(q, 70) : ''}<span>→</span>${RG.types[q.type].explainHtml ? RG.types[q.type].explainHtml(q) : optHtml(q, q.answer)}</div>` : ''}
          <p>${esc(q.explain.en)}</p>${P.settings.jaHelp ? `<p class="sub">${esc(q.explain.ja)}</p>` : ''}</details>`; }).join('')}</div>` : ''}
      <div class="row" style="margin-top:16px"><button class="main" data-act="${mode === 'review' ? 'review' : mode === 'mock' ? 'mock' : mode + ':' + type}">${t.again}</button></div>`;
    S = null;
  }

  // ---- 設定・書き出し ----
  function download(name, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const csvCell = v => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function toCsv() {
    const cols = ['at', 'qid', 'type', 'level', 'mode', 'choice', 'answer', 'correct', 'ms'];
    return '\uFEFF' + [cols.join(','), ...P.attempts.map(a => cols.map(c => csvCell(a[c])).join(','))].join('\r\n');
  }
  function toJson() {
    const { attempts, ...profile } = P;
    const summary = Object.fromEntries(RG.ORDER.map(k => [k, statsOf(k, 1e9)]));
    return JSON.stringify({ app: 'reasoning-gym', exportedAt: new Date().toISOString(), profile, summary, attempts }, null, 2);
  }

  function settings() {
    const t = T(), S2 = P.settings;
    const num = (key, val, min, max, sub = '') => `<label class="set"><span>${key}</span><input type="number" min="${min}" max="${max}" value="${val}" data-set="${sub}"></label>`;
    app.innerHTML = `
      <div class="row" style="justify-content:space-between"><h1>${t.settings}</h1><button data-act="home">${t.back}</button></div>
      <div class="card">
        <label class="set"><span>${t.lang}</span><select data-set="lang"><option value="ja" ${S2.lang === 'ja' ? 'selected' : ''}>日本語</option><option value="en" ${S2.lang === 'en' ? 'selected' : ''}>English</option></select></label>
        <label class="set"><span>${t.jaHelp}</span><input type="checkbox" data-set="jaHelp" ${S2.jaHelp ? 'checked' : ''}></label>
        ${num(t.dailyGoal, S2.goal, 1, 500, 'goal')}
        ${num(t.testN, S2.testN, 3, 60, 'testN')}
        ${RG.ORDER.map(k => num(t.testMin(nameOf(k)), S2.testMin[k] || 10, 1, 60, 'testMin.' + k)).join('')}
        ${num(t.mockN, S2.mockN, 1, 30, 'mockN')}
        ${num(t.mockMin, S2.mockMin, 1, 120, 'mockMin')}
      </div>
      <h2>${t.exportJson} / ${t.exportCsv}</h2>
      <div class="card"><p class="sub">${t.dataNote}</p><div class="row"><button data-act="json">${t.exportJson}</button><button data-act="csv">${t.exportCsv}</button><button data-act="reset" style="margin-left:auto;color:var(--bad)">${t.reset}</button></div></div>`;
    app.querySelectorAll('[data-set]').forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.set;
      if (k === 'lang') S2.lang = el.value;
      else if (k === 'jaHelp') S2.jaHelp = el.checked;
      else { const v = Math.max(+el.min, Math.min(+el.max, Math.round(+el.value) || +el.min)); if (k.startsWith('testMin.')) S2.testMin[k.slice(8)] = v; else S2[k] = v; }
      save(); if (k === 'lang') settings();
    }));
  }

  // ---- 操作（クリック・タッチ・キーボード） ----
  app.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const [act, arg] = b.dataset.act.split(':');
    if (act === 'practice' || act === 'test') begin(act, arg);
    else if (act === 'mock' || act === 'review') begin(act);
    else if (act === 'pick') pick(+arg);
    else if (act === 'next') nextQ();
    else if (act === 'finish') finish();
    else if (act === 'quit') { if (S && S.res.length) finish(); else { S = null; home(); } }
    else if (act === 'home') home();
    else if (act === 'settings') settings();
    else if (act === 'json') download(`reasoning-gym-${dayKey()}.json`, toJson(), 'application/json');
    else if (act === 'csv') download(`reasoning-gym-${dayKey()}.csv`, toCsv(), 'text/csv');
    else if (act === 'reset') { if (confirm(T().resetAsk)) { const keep = P.settings; P = fresh(); P.settings = keep; save(); home(); } }
  });
  addEventListener('keydown', e => {
    if (!S || !S.q || e.target.tagName === 'INPUT') return;
    const k = e.key.toUpperCase(), i = '12345'.indexOf(k) >= 0 ? '12345'.indexOf(k) : LETTERS.indexOf(k);
    if (!S.answered && i >= 0 && k.length === 1) pick(i);
    else if (S.answered && e.key === 'Enter') { const b = $('#fb [data-act]'); if (b) { e.preventDefault(); b.click(); } }
  });

  RG.app = { home, begin, get P() { return P; }, get S() { return S; }, toCsv, toJson, pick };
  home();
})(window.RG);
