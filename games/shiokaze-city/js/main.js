// はじまり：準備、タイトルの街、毎フレームの流れ
'use strict';
(() => {
  const $ = s => document.querySelector(s), cv = $('#view'), G = SC.Gfx, Q = SC.Sim, W = SC.World, P = SC.Play;
  if (!G.init(cv)) { document.body.textContent = 'このブラウザでは3Dを表示できません。Chrome か Edge の新しい版で開いてください。'; return; }
  SC.Models.build(); SC.UI.init(cv); W.init(); P.init(cv, $('#over')); demo(); W.sync(true);
  // タイトルの後ろに見せる街
  function demo() { const S = Q.S; S.money = 1e9; const r = (a, b, c, d) => { const l = []; for (let x = Math.min(a, c); x <= Math.max(a, c); x++) for (let z = Math.min(b, d); z <= Math.max(b, d); z++) l.push([x, z]); Q.layRoads(l); }, hs = SC.U.hash;
    for (const z of [6, 11, 16, 22, 27, 32]) r(0, z, 57, z); for (const x of [4, 11, 18, 25, 32, 42, 49, 56]) r(x, 6, x, x === 42 ? 34 : 32); const put = (k, x, z, rot, lv = 1) => { const t = Q.T[k], b = Q.place(k, x, z, rot === undefined ? Q.autoRot(k, x, z) : rot); if (b) { b.lv = Math.min(lv, t.lv || 1); b.build = 0; b.pop = k === 'house' ? t.cap[b.lv - 1] : 0; } return b; };
    put('station', 26, 2, 0); put('station', 5, 2, 0); put('tower', 29, 23, 0); put('wheel', 43, 28, 0); put('stadium', 5, 28, 0); put('aqua', 19, 28, 0); put('onsen', 50, 23, 0); put('beach', 28, 35, 0); put('school', 12, 12); put('shrine', 5, 12); put('library', 19, 12); put('fire', 33, 12); put('koban', 24, 21); put('hospital', 43, 12); put('parkL', 26, 28); put('parkL', 22, 23); put('parkL', 43, 17); for (let z = 38; z < 42; z++) for (let x = 8; x < 20; x++) if (put('marina', x, z, 0)) break; for (let x = 50; x < 58; x++) if (put('light', x, 35, 0)) break; for (let i = 0; i < 6; i++) put('windsea', 24 + i * 5, 43 + i % 2, 0);
    for (let z = 2; z < 34; z++) for (let x = 0; x < 58; x++) { const d = Math.hypot(x - 28, (z - 15) * 1.2), h = hs(x, z); if (!Q.edges('house', x, z, 0).some(([a, b]) => Q.isRoad(a, b))) continue; if (h < .06) put('park', x, z); else put(h < .3 ? 'office' : h < .45 ? 'shop' : 'house', x, z, undefined, Math.max(1, Math.round(5.4 - d / 6.5 + (hs(z, x) - .5) * 2.2))); }
    const bs = [[10, 10], [10, 26], [24, 26], [24, 12]].map(([x, z]) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const b = Q.get(x - i, z - j); if (b && b.k === 'park') Q.remove(x - i, z - j); const n = put('bus', x - i, z - j); if (n) return n.id; } }).filter(Boolean); if (bs.length > 1) { const l = Q.addLine('bus', bs); if (l) l.n = 3; } Q.addLine('train', S.b.filter(b => b.k === 'station').map(b => b.id)); Object.assign(S, { xp: 0, built: {}, tod: 16.2, ev: [], pop: 900 }); S.seen = {}; }
  const c = P.cam; Object.assign(c, { x: 31, z: 26, tx: 31, tz: 26, d: 33, td: 33, yaw: .35, tyaw: .35, tilt: -.28, ttilt: -.28 });
  let last = performance.now(), t = 0, auto = 0, slow = 0;
  function frame(now) { requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = Math.max(0, Math.min(.05, raw)); t += dt; step(dt);
    if (raw < .5 && raw > .03) { if (++slow > 240) SC.low = true; } else slow = Math.max(0, slow - 2); }
  function step(dt) { const U = SC.UI, sp = U.speed, S = Q.S; if (U.playing) { for (let i = 0; i < sp; i++) Q.tick(dt); if ((auto += dt) > 8) { auto = 0; if (S.b.length) Q.save(); } } else { c.tyaw += dt * .012; S.tod = (S.tod + dt * .12) % 24; }
    P.camera(dt); W.sync(); const dec = [], glow = [], nt = G.env.night || 0; P.marks(dec); W.move(dt * (U.playing ? Math.min(2, sp) : 1), t, dec, glow, nt); P.effects(dt, dec, glow); G.resize(); G.frame(c, t, S.tod, dec, glow, P.bad); P.overlay(dt); U.update(dt); if (W.V.arrive) { const st = W.V.arrive; W.V.arrive = null; if (Math.hypot(c.x - st.x, c.z - 2) < 24) SC.Audio.play('train'); }
    SC.Audio.ambient(SC.U.smooth(16, 0, Math.max(0, Q.shoreD(c.x, c.z))) * SC.U.clamp(26 / c.d, .3, 1), Math.min(1, S.pop / 4000)); }
  SC.step = step; addEventListener('beforeunload', () => { if (SC.UI.playing && Q.S.b.length) Q.save(); }); requestAnimationFrame(frame);
})();
