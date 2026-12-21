// はじまりと毎フレームの流れ
'use strict';
(() => {
  const $ = s => document.querySelector(s), cv = $('#view'), R = SC.Rule, St = SC.Stage; if (!SC.Gfx.init(cv)) { document.body.textContent = 'このブラウザでは3Dを表示できません。Chrome か Edge の新しい版で開いてください。'; return; }
  SC.Models.build(); SC.Resort.build(); SC.UI.init(cv); St.init();
  // タイトルの後ろは、育ちきった島
  R.S.rank = 5; ['ryokan', 'kingyo', 'hanabi', 'wheel', 'torii', 'hotel', 'yatai', 'ashiyu', 'ryokan', 'tower', 'yatai', 'torii', 'hotel', 'ashiyu', 'yatai', 'ryokan', 'stage', 'cottage', 'ship'].forEach((k, i) => R.S.b[i] = { k, lv: 1 + i % 3, got: 0, at: 0 }); Object.assign(St.cam, { d: 33, td: 33, yaw: .3, tyaw: .3, z: 5, tz: 5 }); St.tod = 18.4;
  let last = performance.now(), auto = 0, slow = 0; const DAY = [17.2, 23.6];
  function step(dt) { if (SC.UI.title) St.cam.tyaw = Math.sin(St.t * .05) * .4; St.tod += dt * .022; if (St.tod > DAY[1]) St.tod = DAY[0]; const g = !$('#game').hidden; St.skip = (St.skip || 0) + 1; if (!g || St.skip % 6 === 0) St.frame(g ? dt * 6 : dt, cv); SC.UI.update(dt); if ((auto += dt) > 8) { auto = 0; if (!SC.UI.title && !SC.Tables.busy) R.save(); } }
  SC.step = step; function frame(now) { requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; step(Math.max(0, Math.min(.05, raw))); if (raw < .5 && raw > .03) { if (++slow > 240) SC.low = true; } else slow = Math.max(0, slow - 2); } addEventListener('beforeunload', () => { if (!SC.UI.title) R.save(); }); requestAnimationFrame(frame);
})();
