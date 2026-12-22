// しおかぜシティ2：日本の街らしい建物（下書きは Gemini、形の作り込みと確認は Claude）
'use strict';
SC.Models2 = () => {
  const { def, plot, tree, hedge, car, door, bal, C, M, T, W, GL, RB, LAWN, carCols } = SC.MH;
  const KAWARA = 0x3d4248, SHIRO = 0xeeebe2;
  // ブロック塀
  const wall = (m, x0, z0, x1, z1, h = .1) => m.box((x0 + x1) / 2, .03, (z0 + z1) / 2, Math.abs(x1 - x0) || .05, h, Math.abs(z1 - z0) || .05, 0xb8b2a6);
  // 光る看板（板＋光る面）
  const board = (m, x, y, z, w, h, c, d = .04) => { m.box(x, y, z, w, h, d, 0x2b2d30); m.box(x, y + h * .12, z + .006, w * .9, h * .76, d, c, { mat: M.lamp }); };
  // 日よけ（しま模様）
  const awning = (m, x, y, z, w, c) => { const n = Math.max(2, Math.round(w / .14)); for (let i = 0; i < n; i++) m.box(x - w / 2 + (i + .5) * w / n, y, z, w / n, .03, .2, i & 1 ? 0xf2eee2 : c); };

  // 和風の2階建て：寄棟の瓦屋根、白い壁、ブロック塀と植木
  def('house1d', m => { plot(m, 2, 2, 0x8f8a7c, M.pave); m.box(-.15, .03, -.2, 1.05, .27, .95, SHIRO, { mat: M.win, cw: .3, fh: .27 }); m.box(-.15, .3, -.2, 1.1, .03, 1, 0x4a4f55); m.box(-.2, .33, -.25, .85, .25, .8, SHIRO, { mat: M.win, cw: .28, fh: .25 }); m.hip(-.2, .58, -.25, .85, .22, .8, KAWARA, M.tile + T); door(m, -.15, .28);
    wall(m, -.95, .9, .25, .9); wall(m, .55, .9, .95, .9); wall(m, -.95, -.95, -.95, .9); m.box(.4, .036, .55, .3, .006, .7, 0xa9a39a); tree(m, .65, -.55, 1.1, 0x2f5a2a); tree(m, -.75, .55, .7); m.blob(.7, .1, .2, .1, 0x3a6a2e); });
  // 新しめの2階建て：片流れ屋根、カーポート
  def('house1e', m => { plot(m, 2, 2, C.lawn, M.grass); m.box(-.3, .03, -.15, .95, .55, .9, 0xdccfb8, { mat: M.win, cw: .3, fh: .27 }); m.extrude([[-.8, -.65], [.2, -.65], [.2, .33], [-.8, .33]], .58, .06, 0x55595e); m.box(-.3, .58, .3, .97, .1, .04, 0x55595e); door(m, -.5, .31); m.box(-.05, .3, .31, .3, .2, .02, 0x9fc4d6, { mat: M.glass });
    m.box(.55, .036, .3, .62, .006, 1.1, 0xa9a39a); [[.28, -.1], [.82, -.1], [.28, .75], [.82, .75]].forEach(([x, z]) => m.box(x, .03, z, .03, .32, .03, 0xd8d8d8)); m.box(.55, .35, .32, .66, .03, 1, 0xcfd3d6); car(m, .55, .04, .3, 0, carCols[m.r() * carCols.length | 0]); hedge(m, -.3, .82, .9, .07); });
  // 古い木造の平屋：板の壁、切妻の瓦屋根、縁側と松
  def('house1f', m => { plot(m, 2, 2, 0xb9ad94, M.pave); m.box(-.1, .03, -.25, 1.3, .32, .85, 0x7a5638, { mat: M.win + T, cw: .35, fh: .32 }); m.gable(-.1, .35, -.25, 1.3, .3, .85, KAWARA, 0x7a5638, M.tile); m.box(-.1, .03, .25, 1.2, .07, .2, 0x9b7a52); [-.6, -.2, .2].forEach(x => m.beam([x, .03, .33], [x, .3, .33], .015, 0x5a3e26));
    const pine = (x, z) => { m.cyl(x, .03, z, .03, .02, .35, 5, 0x5a4030); [[0, .38, .17], [.1, .3, .12], [-.1, .28, .11]].forEach(([dx, y, r]) => m.blob(x + dx, y, z, r, 0x2a4a26)); }; pine(.7, .55); pine(-.75, .65); hedge(m, 0, .9, 1.8, .07); });
  // 2階建てのアパート：外の鉄の階段と廊下、ドアが4つ
  def('house2d', m => { plot(m, 2, 2, 0x9a958a, M.pave); m.box(0, .03, -.25, 1.5, .56, .8, 0xe9e6dd, { mat: M.win, cw: .37, fh: .28 }); m.box(0, .59, -.25, 1.56, .05, .86, 0x6d7278); m.box(0, .3, .2, 1.5, .025, .16, 0x8d969c); m.box(0, .3, .28, 1.5, .1, .012, 0xc9ced2);
    for (let i = 0; i < 4; i++) [.03, .31].forEach(y => { m.box(-.56 + i * .37, y, .155, .13, .22, .012, 0x4e6a80); }); for (let i = 0; i < 6; i++) m.box(.86, .03 + i * .05, .35 - i * .075, .14, .02, .07, 0x8d969c); m.beam([.93, .03, .4], [.93, .33, -.05], .012, 0x8d969c); m.box(.7, .036, .65, .5, .006, .5, 0xa9a39a); car(m, .7, .04, .65, Math.PI / 2, carCols[m.r() * carCols.length | 0]); tree(m, -.8, .7, .8); });
  // 3階建ての小さなマンション：レンガ色、ベランダ、1階が駐車場
  def('house2e', m => { plot(m, 2, 2, 0x8c8d8a, M.pave); [-.55, 0, .55].forEach(x => m.box(x, .03, .45, .07, .27, .07, 0x9c4a34)); m.box(0, .03, -.3, 1.45, .27, .7, 0x9c4a34, { mat: M.shop, cw: .36, fh: .27 }); m.box(0, .3, -.05, 1.45, .56, 1.2, 0xa85a40, { mat: M.win, cw: .36, fh: .28, top: C.roofG }); bal(m, 0, .3, .58, 1.4, 2, .28, 0xe2ded6); [-.4, .4].forEach(x => car(m, x, .04, .25, 0, carCols[m.r() * carCols.length | 0])); });
  // 7階建てのマンション：白い壁にベランダの列、屋上に給水タンク
  def('house3d', m => { plot(m, 2, 2, 0x8c8d8a, M.pave); m.box(0, .03, -.1, 1.5, 1.96, 1.15, 0xf1efe9, { mat: M.win, cw: .3, fh: .28, top: C.roofG }); bal(m, 0, .03, .5, 1.48, 7, .28, 0xdcd8cf); m.box(-.6, .03, -.1, .2, 1.96, 1.2, 0xc7c2b8, { mat: M.win + T, cw: .2, fh: .28 });
    m.cyl(.35, 1.99, -.3, .14, .14, .2, 10, 0xcfd3d6); [[.27, -.38], [.43, -.22]].forEach(([x, z]) => m.box(x, 1.99, z, .03, .05, .03, 0x8d969c)); m.box(-.3, 1.99, -.3, .3, .12, .25, 0xb8b4aa); m.box(0, .03, .6, .4, .02, .3, 0xa9a39a); m.box(0, .3, .62, .5, .03, .25, 0xdedad0); tree(m, -.75, .75, .8); tree(m, .75, .75, .8); });
  // 商店街：店が2軒、日よけ、2階は住まい、光る看板
  def('shop1c', m => { plot(m, 2, 2, 0xa7a196, M.pave); [[-.45, 0xe4d6bf, 0xc8402f, 0xffb347], [.45, 0xd5dbd6, 0x2f7d6a, 0x7ee0c8]].forEach(([x, wl, aw, nc]) => { m.box(x, .03, -.15, .86, .3, 1.1, wl, { mat: M.shop, cw: .28, fh: .3 }); m.box(x, .33, -.15, .86, .32, 1.1, wl, { mat: M.win, cw: .28, fh: .3 }); m.gable(x, .65, -.15, .86, .18, 1.1, 0x6a6f74, wl, M.tile + T); awning(m, x, .3, .5, .8, aw); board(m, x, .38, .41, .6, .14, nc); });
    m.box(-.85, .03, .82, .08, .3, .08, 0x9aa0a6); m.box(.2, .03, .8, .3, .1, .14, 0x5c7a96); });
  // 24時間の小さなお店：ガラスの正面、光る帯、駐車場
  def('shop1d', m => { plot(m, 2, 2, 0x707274, M.pave); m.box(0, .03, -.4, 1.6, .34, .9, 0xf2f2ee, { mat: M.shop, cw: .4, fh: .34 }); m.box(0, .26, .055, 1.62, .1, .02, 0x3a8fd6, { mat: M.lamp }); m.box(0, .3, .06, 1.62, .03, .02, 0x4fbf6a, { mat: M.lamp }); m.box(0, .37, -.4, 1.62, .04, .92, 0xdad9d4);
    for (let i = 0; i < 4; i++) m.box(-.6 + i * .4, .036, .55, .02, .004, .5, 0xf0eee0); car(m, -.4, .04, .55, 0, carCols[m.r() * carCols.length | 0]); m.box(.75, .03, .75, .05, .55, .05, 0x8d969c); board(m, .75, .5, .78, .2, .26, 0x3a8fd6); });
  // 雑居ビル：縦長の光る看板、各階の窓
  def('shop2c', m => { plot(m, 2, 2, 0x8c8d8a, M.pave); m.box(-.1, .03, -.15, 1.3, .3, 1.2, 0xc9c4ba, { mat: M.shop, cw: .3, fh: .3 }); m.box(-.1, .33, -.15, 1.3, 1.05, 1.2, 0xd6cdbf, { mat: M.win, cw: .26, fh: .26, top: C.roofG }); m.box(-.1, 1.38, -.15, 1.32, .05, 1.22, 0xa69e90);
    const cols = [0xff4f6d, 0xffc845, 0x48d1ff, 0x9dff6a]; for (let i = 0; i < 4; i++) board(m, .6, .4 + i * .24, .46, .16, .2, cols[i], .06); m.box(.6, .3, .47, .04, 1.05, .04, 0x2b2d30); awning(m, -.25, .3, .5, .9, 0x2d5fa8); m.box(.82, .03, .7, .14, .2, .14, 0xe6e2d8); });
  // 2階建ての飲食店：のれん、ちょうちん、瓦のひさし
  def('shop2d', m => { plot(m, 2, 2, 0x9a9488, M.pave); m.box(0, .03, -.15, 1.4, .3, 1.1, 0x5b3e2a, { mat: M.shop, cw: .35, fh: .3 }); m.box(0, .33, -.15, 1.4, .3, 1.1, 0xe2d8c4, { mat: M.win + T, cw: .35, fh: .3 }); m.gable(0, .63, -.15, 1.46, .22, 1.16, KAWARA, 0xe2d8c4, M.tile); m.extrude([[-.72, .4], [.72, .4], [.72, .55], [-.72, .55]], .3, .03, KAWARA);
    [-.2, 0, .2].forEach(x => m.box(x, .17, .41, .18, .12, .01, 0x23324f)); [-.55, .55].forEach(x => { m.beam([x, .3, .5], [x, .26, .5], .004, 0x222222); m.blob(x, .21, .5, .05, 0xe0402e, { mat: M.lamp }); }); board(m, 0, .42, .42, .5, .12, 0xffe2a0); hedge(m, -.7, .82, .4, .07); });
  // 駅前のデパート：ガラスの1階、窓の帯、屋上の看板の枠
  def('shop3c', m => { plot(m, 2, 2, 0x9a9488, M.pave); m.box(0, .03, -.1, 1.8, .34, 1.6, 0xd8dde0, GL); m.box(0, .37, -.1, 1.8, 2.3, 1.6, 0xe7e1d6, { mat: M.ribbon, cw: .3, fh: .29, top: C.roofG }); m.box(0, .34, .72, 1.84, .05, .2, 0x8d969c); [-.6, 0, .6].forEach(x => board(m, x, .45, .71, .4, .14, [0xff8fb1, 0xfff2a8, 0x9fe1ff][(x + .6) / .6 | 0]));
    m.beam([-.6, 2.67, .2], [-.6, 3.05, .2], .02, 0x8d969c); m.beam([.6, 2.67, .2], [.6, 3.05, .2], .02, 0x8d969c); board(m, 0, 2.85, .22, 1.3, .3, 0xffd75a, .06); m.box(.5, 2.67, -.5, .5, .3, .5, 0xb8b4aa); });
  // ガラスのオフィスビル：入口のひさし
  def('office2c', m => { plot(m, 2, 2, 0x9a9488, M.pave); m.box(0, .03, -.1, 1.4, .3, 1.3, 0x6f7a84, { mat: M.shop, cw: .35, fh: .3 }); m.box(0, .33, -.1, 1.4, 1.9, 1.3, 0x8fb6cc, { mat: M.glass, cw: .25, fh: .27, top: C.roofG }); [-.7, .7].forEach(x => m.box(x, .03, .55, .06, 2.2, .06, 0x5a6570)); m.box(0, .32, .65, .7, .04, .35, 0xdedad0); [-.3, .3].forEach(x => m.box(x, .03, .78, .03, .29, .03, 0x8d969c));
    m.box(0, 2.23, -.1, .9, .15, .8, 0x6d7278); tree(m, -.75, .75, .7); tree(m, .75, .75, .7); });
};
