/* 丑三つ運送：3D の絵（WebGL2、部品なし）。明かりは懐中電灯と玄関のちょうちんだけ。 */
(function () {
  'use strict';
  var US = globalThis.US, Sim = US.Sim, CELL = Sim.CELL, TOP = 2.7;
  var gl, prog, U = {}, meshes = {};
  var VS = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec4 c;
uniform mat4 uVP;uniform vec4 uM;out vec3 vP,vN,vL;out vec4 vC;
void main(){float k=cos(uM.w),s=sin(uM.w);vec3 q=vec3(p.x*k+p.z*s,p.y,-p.x*s+p.z*k)+uM.xyz;vP=q;vL=p;
vN=vec3(n.x*k+n.z*s,n.y,-n.x*s+n.z*k);vC=c;gl_Position=uVP*vec4(q,1.);}`;
  // 材質 m … 0 そのまま 1 壁 2 板の間 3 畳 4 天井 6 木目 7 光る
  var FS = `#version 300 es
precision highp float;in vec3 vP,vN,vL;in vec4 vC;out vec4 o;
uniform vec3 uEye,uLP[2],uLD[2];uniform float uOn[2];uniform int uSelf;uniform float uT,uGlow,uDark;uniform sampler2D uG;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float wall(vec2 p){return texelFetch(uG,ivec2(p/2.),0).r;}
float shade(vec3 l,vec3 p){for(int i=1;i<18;i++)if(wall(mix(p.xz,l.xz,float(i)/18.))>.5)return 0.;return 1.;}
void main(){
 vec3 N=normalize(vN),a=vC.rgb,P=vP;int m=int(vC.a+.5);float g=ns(P.xz*5.+P.y*7.);
 if(m==1){
  float u=abs(N.x)>.5?P.z:P.x,e=abs(fract(u/2.+.5)-.5);
  float st=ns(vec2(u*1.3,P.y*.9))*.6+ns(vec2(u*6.,P.y*1.4))*.4;
  if(P.y<.85){a=vec3(.16,.095,.055)*(.7+.5*ns(vec2(u*14.,P.y*1.5)));a*=.6+.4*step(.05,fract(u*3.));}
  else a=vec3(.50,.45,.36)*(.45+.65*st);
  if(e<.04||abs(P.y-.87)<.05||P.y>2.55)a=vec3(.10,.06,.035)*(.8+.4*g);
 }else if(m==2){
  float b=floor(P.x/.28),w=ns(vec2(P.x*30.,P.z*1.6+b*9.));
  a=vec3(.27,.155,.08)*(.65+.5*w)*(.8+.3*h(vec2(b,floor(P.z/1.7+h(vec2(b,1.))))));a*=step(.035,fract(P.x/.28));
 }else if(m==3){
  a=vec3(.33,.34,.17)*(.75+.35*ns(P.xz*3.))*(.88+.1*sin(P.x*110.));
  vec2 e=abs(fract(P.xz/vec2(2.,1.))-.5);if(e.y>.465)a=vec3(.05,.07,.05);
 }else if(m==4){a=vec3(.13,.085,.055)*(.6+.5*ns(vec2(P.x*2.,P.z*18.)));a*=step(.06,fract(P.z/.5));}
 else if(m==6){a*=.75+.45*ns(vec2(vL.x*4.+vL.z*4.,vL.y*26.));}
 vec3 c=a*vec3(.010,.013,.022);
 float ed=length(uEye-P);c+=a*vec3(.20,.24,.36)*uDark/(1.+ed*ed*.55);
 for(int i=0;i<2;i++){
  if(uOn[i]<.01)continue;
  vec3 L=uLP[i]-P;float d=length(L);L/=d;float k=dot(-L,uLD[i]);
  float s=smoothstep(.83,.95,k)+.10*smoothstep(.5,.9,k),at=3.4/(1.+.10*d*d),nl=.22+.78*max(dot(N,L),0.);
  float sh=(i==uSelf)?1.:shade(uLP[i],P+N*.06);
  c+=a*vec3(1.,.90,.70)*s*at*nl*uOn[i]*sh;
 }
 vec3 lp=vec3(25.,2.1,31.6),L=lp-P;float d=length(L);
 if(d<11.){float f=.9+.1*sin(uT*9.)*sin(uT*5.3);c+=a*vec3(1.,.5,.2)*f*(.2+.8*max(dot(N,L/d),0.))*1.6/(1.+.35*d*d)*shade(lp,P+N*.06);}
 if(m==7)c=a;
 c+=a*uGlow*(.5+.5*sin(uT*3.));
 c*=exp(-ed*.055);c=c/(1.+c*.55);c=pow(c,vec3(1./2.1));
 c+=(h(gl_FragCoord.xy+fract(uT)*91.)-.5)*.022;o=vec4(c,1.);
}`;

  // --- 形づくり ---
  function B() { this.v = []; }
  B.prototype.tri = function (a, b, c, n, col, m) {
    var v = this.v;
    [a, b, c].forEach(function (p) { v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], m || 0); });
    return this;
  };
  B.prototype.quad = function (a, b, c, d, n, col, m) { return this.tri(a, b, c, n, col, m).tri(a, c, d, n, col, m); };
  B.prototype.box = function (x, y, z, w, h, d, col, m) {   // y は底
    var X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
    function p(i, j, k) { return [X[i], Y[j], Z[k]]; }
    return this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), [0, 0, 1], col, m).quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), [0, 0, -1], col, m)
      .quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), [1, 0, 0], col, m).quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), [-1, 0, 0], col, m)
      .quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), [0, 1, 0], col, m).quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), [0, -1, 0], col, m);
  };
  // 縦に並んだ輪（[高さ, 半径]）をつないだ回転体
  B.prototype.lathe = function (x, z, rings, col, m, sq) {
    var n = 14; sq = sq || 1;
    for (var r = 0; r < rings.length - 1; r++) for (var i = 0; i < n; i++) {
      var a = i / n * 6.2832, b = (i + 1) / n * 6.2832, A = rings[r], C = rings[r + 1], mid = (a + b) / 2;
      var ny = (A[1] - C[1]) / (Math.abs(C[0] - A[0]) + .001), l = Math.hypot(1, ny);
      var pt = function (R, t) { return [x + Math.cos(t) * R[1], R[0], z + Math.sin(t) * R[1] * sq]; };
      this.quad(pt(A, a), pt(A, b), pt(C, b), pt(C, a), [Math.cos(mid) / l, ny / l, Math.sin(mid) / l], col, m);
    }
    return this;
  };
  B.prototype.ball = function (x, y, z, rx, ry, rz, col, m) {
    var n = 12, k = 8;
    function f(i, j) { var t = j / k * Math.PI, a = i / n * 6.2832; return [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]; }
    function at(p) { return [x + p[0] * rx, y + p[1] * ry, z + p[2] * rz]; }
    for (var j = 0; j < k; j++) for (var i = 0; i < n; i++)
      this.quad(at(f(i, j)), at(f(i + 1, j)), at(f(i + 1, j + 1)), at(f(i, j + 1)), f(i + .5, j + .5), col, m);
    return this;
  };
  B.prototype.make = function () {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 40, a[2]); });
    return { vao: vao, n: this.v.length / 10 };
  };

  var WOOD = [.30, .17, .09], DARK = [.13, .075, .045], GOLD = [.75, .55, .16], SKIN = [.93, .88, .80], BLACK = [.015, .012, .012], RED = [.62, .06, .05], WHITE = [.85, .82, .75], BLUE = [.2, .35, .5], BONE = [.75, .73, .66], GRAY = [.42, .42, .40];
  function world() {
    var b = new B(), w1 = [1, 1, 1], i;
    function wall(x, z) { return Sim.cellAt(x, z) === '#'; }
    for (var z = 0; z < Sim.H; z++) for (var x = 0; x < Sim.W; x++) {
      var c = Sim.cellAt(x, z); if (c === '#') continue;
      var x0 = x * CELL, x1 = x0 + CELL, z0 = z * CELL, z1 = z0 + CELL, doma = c === 'g' && z > 14;
      b.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], doma ? [.2, .2, .22] : w1, c === 't' ? 3 : (doma ? 6 : 2));
      b.quad([x0, TOP, z0], [x1, TOP, z0], [x1, TOP, z1], [x0, TOP, z1], [0, -1, 0], w1, 4);
      if (wall(x - 1, z)) b.quad([x0, 0, z1], [x0, 0, z0], [x0, TOP, z0], [x0, TOP, z1], [1, 0, 0], w1, 1);
      if (wall(x + 1, z)) b.quad([x1, 0, z0], [x1, 0, z1], [x1, TOP, z1], [x1, TOP, z0], [-1, 0, 0], w1, 1);
      if (wall(x, z - 1)) b.quad([x0, 0, z0], [x1, 0, z0], [x1, TOP, z0], [x0, TOP, z0], [0, 0, 1], w1, 1);
      if (wall(x, z + 1)) b.quad([x1, 0, z1], [x0, 0, z1], [x0, TOP, z1], [x1, TOP, z1], [0, 0, -1], w1, 1);
      if (c === 'd') {                                   // 戸口のかもい
        if (wall(x - 1, z)) b.box(x0 + 1, 2.0, z0 + 1, 2, .7, .16, DARK, 6);
        else b.box(x0 + 1, 2.0, z0 + 1, .16, .7, 2, DARK, 6);
      }
    }
    Sim.PROPS.forEach(function (p) {
      if (p.k === 'byobu') {
        for (i = 0; i < 4; i++) b.box(p.x - p.w / 2 + (i + .5) * p.w / 4, 0, p.z + (i % 2 ? .06 : -.06), p.w / 4, p.h, .06, i % 2 ? [.5, .40, .16] : [.58, .47, .2], 6);
        b.box(p.x, p.h, p.z, p.w, .05, .24, DARK, 6);
      } else if (p.k === 'table') {
        b.box(p.x, p.h - .08, p.z, p.w, .08, p.d, WOOD, 6);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { b.box(p.x + q[0] * (p.w / 2 - .1), 0, p.z + q[1] * (p.d / 2 - .1), .1, p.h - .08, .1, DARK, 6); });
      } else if (p.k === 'closet') {
        b.box(p.x, 0, p.z, p.w, p.h, p.d, [.20, .12, .07], 6);
        for (i = -1; i <= 1; i += 2) {
          b.box(p.x + i * p.w / 4, .08, p.z + p.d / 2 + (i > 0 ? .02 : .04), p.w / 2 - .04, p.h - .2, .03, [.46, .36, .28], 0);
          b.box(p.x + i * .12, .95, p.z + p.d / 2 + .07, .05, .13, .02, BLACK);
        }
        b.ball(p.x, 1.6, p.z + p.d / 2 + .06, .12, .12, .01, [.5, .12, .1], 0);
      } else {
        b.box(p.x, 0, p.z, p.w, p.h, p.d, WOOD, 6);
        var s = p.x < 24 ? 1 : -1;
        for (i = 0; i < Math.floor(p.h / .38); i++) { b.box(p.x + s * p.w / 2, .06 + i * .38, p.z, .04, .33, p.d - .1, [.36, .21, .11], 6); b.box(p.x + s * (p.w / 2 + .03), .2 + i * .38, p.z, .03, .04, .22, BLACK); }
      }
    });
    // 玄関：ちょうちんと、トラックの荷台
    b.lathe(25, 31.6, [[1.75, .10], [1.82, .22], [2.0, .27], [2.2, .22], [2.28, .10]], [1.0, .5, .18], 7);
    b.box(25, 2.28, 31.6, .02, .42, .02, BLACK).box(25, 0, 33.7, 8, .12, .6, [.3, .3, .32], 6).box(25, 0, 33.97, 3.4, 2.4, .04, [.16, .24, .33]).box(25, 1.5, 33.94, 2.6, .5, .03, [.8, .75, .6]);
    return b.make();
  }
  function build() {
    var b, i, r = .2, y = .95;
    meshes.world = world();
    // 市松人形
    b = new B();
    b.lathe(0, 0, [[0, .24], [.25, .22], [.62, .15], [.75, .11]], RED).box(-.2, .34, -.02, .12, .34, .14, RED).box(.2, .34, -.02, .12, .34, .14, RED).lathe(0, 0, [[.40, .205], [.52, .18]], GOLD);
    b.ball(-.2, .34, -.05, .05, .05, .05, SKIN).ball(.2, .34, -.05, .05, .05, .05, SKIN);
    b.ball(0, y, 0, r, r * 1.08, r * .95, SKIN).ball(0, y + r * .16, r * .22, r * 1.14, r * 1.12, r, BLACK);
    b.box(-r * .98, y - r * .95, .02, r * .34, r * 1.6, r * 1.1, BLACK).box(r * .98, y - r * .95, .02, r * .34, r * 1.6, r * 1.1, BLACK).box(0, y + r * .34, -r * .78, r * 1.6, r * .36, r * .3, BLACK);
    b.ball(-r * .37, y, -r * .87, r * .19, r * .15, r * .08, BLACK).ball(r * .37, y, -r * .87, r * .19, r * .15, r * .08, BLACK).ball(0, y - r * .55, -r * .80, r * .13, r * .07, r * .06, RED);
    meshes.doll = b.make();
    // 家守さま：天井まで届く白い影
    b = new B();
    b.lathe(0, 0, [[0, .5], [.4, .42], [1.3, .34], [1.75, .4], [1.9, .2]], GRAY, 6, .8).ball(0, 2.1, -.08, .34, .42, .32, BONE);
    b.ball(-.13, 2.18, -.37, .085, .13, .05, BLACK).ball(.13, 2.18, -.37, .085, .13, .05, BLACK).ball(0, 1.9, -.36, .10, .16, .06, BLACK);
    b.box(-.45, .55, -.22, .13, 1.2, .13, GRAY).box(.45, .55, -.22, .13, 1.2, .13, GRAY);
    for (i = -1; i <= 1; i++) b.box(-.45 + i * .06, .25, -.24, .03, .34, .03, BONE).box(.45 + i * .06, .25, -.24, .03, .34, .03, BONE);
    meshes.oni = b.make();
    // お宝
    meshes.butsudan = new B().box(0, 0, 0, .95, .5, .6, DARK, 6).box(0, .5, 0, .85, .85, .5, [.09, .05, .03], 6).box(0, .55, -.26, .7, .7, .03, GOLD).box(0, .6, -.29, .34, .5, .03, BLACK).ball(0, .85, -.31, .09, .14, .03, GOLD).box(0, 1.35, 0, 1.05, .1, .68, DARK, 6).make();
    meshes.clock = new B().box(0, 0, 0, .55, 1.7, .36, WOOD, 6).box(0, 1.7, 0, .65, .1, .44, DARK, 6).ball(0, 1.35, -.19, .2, .2, .03, WHITE).box(0, 1.35, -.23, .02, .15, .01, BLACK).box(.04, 1.34, -.23, .1, .02, .01, BLACK).box(0, .3, -.185, .34, .65, .02, BLACK).ball(0, .5, -.21, .08, .08, .02, GOLD).make();
    meshes.vase = new B().lathe(0, 0, [[0, .10], [.08, .16], [.28, .24], [.42, .18], [.5, .09], [.58, .13]], [.16, .30, .52]).lathe(0, 0, [[.25, .237], [.3, .237]], WHITE).make();
    meshes.cat = new B().ball(0, .2, 0, .17, .2, .15, WHITE).ball(0, .46, 0, .14, .13, .13, WHITE).box(-.09, .55, 0, .06, .09, .04, RED).box(.09, .55, 0, .06, .09, .04, RED).ball(.17, .48, -.04, .05, .14, .05, WHITE)
      .ball(-.05, .48, -.12, .02, .03, .02, BLACK).ball(.05, .48, -.12, .02, .03, .02, BLACK).box(0, .36, -.1, .18, .04, .1, RED).ball(0, .2, -.15, .07, .09, .03, GOLD).make();
    meshes.scroll = new B().box(0, .02, 0, .7, .1, .1, [.62, .56, .42]).ball(-.38, .07, 0, .05, .06, .06, DARK).ball(.38, .07, 0, .05, .06, .06, DARK).box(0, .01, 0, .08, .13, .13, RED).make();
    // 相方
    meshes.man = new B().lathe(0, 0, [[.1, .22], [.8, .3], [1.25, .25], [1.4, .1]], BLUE).ball(0, 1.6, 0, .2, .22, .2, SKIN).ball(0, 1.68, .04, .22, .18, .21, BLACK).box(-.1, 0, 0, .13, .2, .2, BLACK).box(.1, 0, 0, .13, .2, .2, BLACK)
      .box(-.3, .7, -.1, .12, .5, .16, BLUE).box(.3, .7, -.1, .12, .5, .16, BLUE).ball(-.07, 1.6, -.18, .025, .035, .02, BLACK).ball(.07, 1.6, -.18, .025, .035, .02, BLACK).make();
  }

  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) return false;
    prog = gl.createProgram();
    [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(function (a) {
      var s = gl.createShader(a[0]); gl.shaderSource(s, a[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    });
    gl.linkProgram(prog); gl.useProgram(prog);
    'uVP uM uEye uLP uLD uOn uSelf uT uGlow uDark uG'.split(' ').forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    var g = new Uint8Array(Sim.W * Sim.H);
    for (var i = 0; i < g.length; i++) g[i] = Sim.cellAt(i % Sim.W, Math.floor(i / Sim.W)) === '#' ? 255 : 0;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, Sim.W, Sim.H, 0, gl.RED, gl.UNSIGNED_BYTE, g);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.enable(gl.DEPTH_TEST); build();
    return true;
  }
  function mul(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) for (var k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
  function viewProj(e, yaw, pitch, asp) {
    var f = 1 / Math.tan(asp < 1.1 ? .72 : .6), n = .06, F = 60, c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var P = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (F + n) / (n - F), -1, 0, 0, 2 * F * n / (n - F), 0];
    var R = [c, 0, -s], Up = [s * sp, cp, c * sp], Bk = [s * cp, -sp, c * cp];
    function d(v) { return -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]); }
    return mul(P, [R[0], Up[0], Bk[0], 0, R[1], Up[1], Bk[1], 0, R[2], Up[2], Bk[2], 0, d(R), d(Up), d(Bk), 1]);
  }
  function put(name, x, y, z, rot, glow) {
    var m = meshes[name]; if (!m) return;
    gl.uniform4f(U.uM, x, y, z, rot); gl.uniform1f(U.uGlow, glow || 0); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  function eye(p) { return p.hide >= 0 ? [p.x, 1.4, p.z + .45] : [p.x, 1.55 + Math.sin(p.walk * 5.2) * .035, p.z]; }

  // rects … 人ごとの画面 [x,y,w,h]（device px、左下から）
  function draw(s, rects, t) {
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
    var lp = [0, 0, 0, 0, 0, 0], ld = [0, 0, -1, 0, 0, -1], on = [0, 0];
    s.players.forEach(function (p, i) {
      var e = eye(p), c = Math.cos(p.pitch), j = i * 3;
      lp[j] = e[0]; lp[j + 1] = e[1] - .15; lp[j + 2] = e[2];
      ld[j] = -Math.sin(p.yaw) * c; ld[j + 1] = Math.sin(p.pitch); ld[j + 2] = -Math.cos(p.yaw) * c; on[i] = p.light;
    });
    gl.uniform3fv(U.uLP, lp); gl.uniform3fv(U.uLD, ld); gl.uniform1fv(U.uOn, on); gl.uniform1f(U.uT, t % 1000);
    s.players.forEach(function (p, i) {
      var r = rects[i], e = eye(p);
      gl.viewport(r[0], r[1], r[2], r[3]); gl.scissor(r[0], r[1], r[2], r[3]);
      gl.uniformMatrix4fv(U.uVP, false, viewProj(e, p.yaw, p.pitch, r[2] / r[3])); gl.uniform3fv(U.uEye, e); gl.uniform1i(U.uSelf, i);
      gl.uniform1f(U.uDark, p.light < .5 ? 1.5 : .35);     // 明かりがない間は、目が少し慣れる
      put('world', 0, 0, 0, 0);
      s.items.forEach(function (it) {
        var held = it.holders.length, mine = p.carry >= 0 && s.items[p.carry] === it;
        if (mine && !it.k.big) { put(it.k.k, p.x - Math.sin(p.yaw) * .62 + Math.cos(p.yaw) * .2, .68, p.z - Math.cos(p.yaw) * .62 - Math.sin(p.yaw) * .2, p.yaw + .4, .03); return; }
        put(it.k.k, it.x, it.done || !held ? 0 : (it.k.big ? (held > 1 ? .22 : .04) : .75), it.z, it.rot, it.done || held ? 0 : .05);
      });
      var d = s.doll, o = s.oni;
      if (d.gone <= 0) put('doll', d.x, d.moving ? Math.abs(Math.sin(t * 13)) * .04 : 0, d.z, d.yaw);
      if (o.on > 0) put('oni', o.x, 0, o.z, o.yaw + Math.sin(t * 5) * .08, .015);
      s.players.forEach(function (q, j) { if (j !== i && q.hide < 0) put('man', q.x, Math.abs(Math.sin(q.walk * 5)) * .03, q.z, q.yaw); });
    });
  }
  US.Gfx = { init: init, draw: draw, resize: function (w, h) { gl.canvas.width = w; gl.canvas.height = h; } };
})();
