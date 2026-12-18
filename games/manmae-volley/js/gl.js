/*
 * gl.js — 描画の土台（素の WebGL2。外部ライブラリなし）
 *
 * 人・腕・支柱・観客はすべて「太さの変わる丸棒（カプセル）」で作り、1回の命令でまとめて描く（インスタンス描画）。
 *   Batch.add(A, 太さA, B, 太さB, 横の向き, ひらたさ, 色, 特別)
 * 床は、上下さかさまの世界を先に描いてから半透明の床をかぶせ、つやのある体育館の床にする。
 */
(function (root) {
  'use strict';
  var MV = root.ManmaeVolley;
  var gl, canvas, P = {}, mesh = {}, tex = {}, room = null, instBuf;
  var STRIDE = 16, MAX_SHADOW = 10;
  var lost = false;

  // ---- カプセルの束 ----
  function Batch(cap) { this.data = new Float32Array(cap * STRIDE); this.n = 0; this.cap = cap; }
  Batch.prototype.clear = function () { this.n = 0; };
  /** col = [r,g,b]、style: 0＝ふつう / 1＝暗転の影響を受けない（主役） / 2〜3＝光る（輪郭なし。小数部は濃さ） */
  Batch.prototype.add = function (a, ra, b, rb, side, flat, col, style) {
    if (this.n >= this.cap) return;
    var d = this.data, i = this.n++ * STRIDE;
    d[i] = a[0]; d[i + 1] = a[1]; d[i + 2] = a[2]; d[i + 3] = ra;
    d[i + 4] = b[0]; d[i + 5] = b[1]; d[i + 6] = b[2]; d[i + 7] = rb;
    d[i + 8] = side[0]; d[i + 9] = side[1]; d[i + 10] = side[2]; d[i + 11] = flat;
    d[i + 12] = col[0]; d[i + 13] = col[1]; d[i + 14] = col[2]; d[i + 15] = style || 0;
  };

  // ---- シェーダー ----
  // 仕上げ：遠いほど壁の色へ寄せ、滞空中は色を抜いて暗くする（hero は除く）
  var GRADE = 'uniform float uSat,uDim;' +
    'vec3 grade(vec3 c,float d,float hero){c=mix(c,vec3(.86,.81,.70),clamp((d-5.)*.016,0.,.28));' +
    'float g=dot(c,vec3(.3,.59,.11));vec3 k=mix(vec3(g)*vec3(.92,.96,1.08),c,uSat)*uDim;return mix(k,c,hero);}';
  var HEAD = '#version 300 es\nprecision highp float;\n';

  var CAP_V = HEAD + 'layout(location=0) in vec4 p;layout(location=1) in vec4 A;layout(location=2) in vec4 B;layout(location=3) in vec4 S;layout(location=4) in vec4 K;' +
    'uniform mat4 uVP;uniform float uMir,uOut;out vec3 vN,vW;flat out vec4 vK;out float vD;' +
    'void main(){vec3 d=B.xyz-A.xyz;float L=length(d);vec3 ax=L>1e-4?d/L:vec3(0.,1.,0.);' +
    'vec3 u=S.xyz-ax*dot(S.xyz,ax);if(dot(u,u)<1e-5)u=abs(ax.y)<.9?cross(ax,vec3(0.,1.,0.)):cross(ax,vec3(1.,0.,0.));u=normalize(u);vec3 v=cross(ax,u);' +
    'float r=mix(A.w,B.w,p.w);vec3 w=mix(A.xyz,B.xyz,p.w)+r*(u*p.x+v*p.z*S.w+ax*p.y);' +
    'vec3 n=normalize(u*p.x+v*p.z/max(S.w,.15)+ax*p.y);' +
    'if(uOut>0.){vec4 c=uVP*vec4(w,1.);w+=n*min(uOut*max(c.w,.25),.02);}' +
    'w.y*=uMir;n.y*=uMir;vN=n;vW=w;vK=K;gl_Position=uVP*vec4(w,1.);vD=gl_Position.w;if(uOut>0.&&K.w>=1.5)gl_Position=vec4(3.,3.,3.,1.);}';
  var CAP_F = HEAD + 'in vec3 vN,vW;flat in vec4 vK;in float vD;uniform vec3 uEye;uniform float uOut,uMir;out vec4 o;' + GRADE +
    'void main(){float hero=vK.w>=.5&&vK.w<1.5?1.:0.;vec3 c=vK.rgb;' +
    'if(uOut>0.){o=vec4(grade(c*vec3(.22,.17,.2),vD,hero),1.);return;}' +
    'if(vK.w>=1.99){o=vec4(c,clamp(vK.w-2.,0.,1.));return;}' +
    'vec3 N=normalize(vN);N.y*=uMir;vec3 V=normalize(uEye-vW);float l=dot(N,normalize(vec3(-.45,.85,-.5)))*.5+.5;' +
    'float s=smoothstep(.40,.52,l);vec3 k=mix(c*vec3(.60,.54,.66),c,s);k+=c*.16*smoothstep(.80,.92,l);' +
    'float rim=pow(1.-clamp(dot(N,V),0.,1.),3.)*(.3+.7*clamp(N.y*.5+.5,0.,1.));k+=vec3(1.,.95,.85)*rim*.22;' +
    'o=vec4(grade(k,vD,hero),1.);}';

  // 部屋（絵を貼った四角）
  var TEX_V = HEAD + 'layout(location=0) in vec3 p;layout(location=1) in vec2 t;uniform mat4 uVP;uniform float uMir;out vec2 vT;out float vD;' +
    'void main(){vT=t;gl_Position=uVP*vec4(p.x,p.y*uMir,p.z,1.);vD=gl_Position.w;}';
  var TEX_F = HEAD + 'in vec2 vT;in float vD;uniform sampler2D uT;out vec4 o;' + GRADE +
    'void main(){o=vec4(grade(texture(uT,vT).rgb,vD*.7,0.),1.);}';

  // 床
  var FLOOR_V = HEAD + 'layout(location=0) in vec3 p;layout(location=1) in vec2 t;uniform mat4 uVP;out vec3 vW;out float vD;' +
    'void main(){vW=p;gl_Position=uVP*vec4(p,1.);vD=gl_Position.w;}';
  var FLOOR_F = HEAD + 'in vec3 vW;in float vD;uniform vec3 uEye;uniform vec4 uSh[' + MAX_SHADOW + '];out vec4 o;' + GRADE +
    'float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}' +
    'float ln(float d,float w){float a=fwidth(d);return 1.-smoothstep(w-a,w+a,abs(d));}' +
    'void main(){vec2 q=vW.xz;float id=floor(q.x/.11);float seg=floor(q.y/1.6+h(vec2(id,3.))*7.);float fa=fwidth(q.x/.11);' +
    'float tone=(h(vec2(id,seg))-.5)*.13*(1.-smoothstep(.3,1.2,fa));' +
    'float gap=(1.-smoothstep(.0,.06+fa,abs(fract(q.x/.11+.5)-.5)))*.10*(1.-smoothstep(.15,.6,fa));' +
    'vec2 a=abs(q);float inC=step(a.x,3.)*step(a.y,6.);vec3 c=mix(vec3(.62,.40,.22),vec3(.86,.62,.36),inC);c*=1.+tone-gap;' +
    'float L=0.;L=max(L,ln(a.x-3.,.028)*step(a.y,6.03));L=max(L,ln(a.y-6.,.028)*step(a.x,3.03));L=max(L,ln(q.y,.028)*step(a.x,3.));L=max(L,ln(a.y-2.,.028)*step(a.x,3.));' +
    'c=mix(c,vec3(.98,.97,.93),L*.95);' +
    'vec3 V=normalize(uEye-vW);float fr=pow(1.-clamp(V.y,0.,1.),3.);float refl=.09+.28*fr;' +
    'float sh=0.;for(int i=0;i<' + MAX_SHADOW + ';i++){vec2 e=(q-uSh[i].xy)/max(uSh[i].z,.01);sh=max(sh,uSh[i].w*(1.-smoothstep(.35,1.,length(e))));}' +
    'c*=1.-sh;refl*=1.-sh*.6;o=vec4(grade(c,vD,0.),1.-refl*(uDim*.6+.4));}';

  // ネット
  var NET_F = HEAD + 'in vec3 vW;in float vD;uniform vec3 uEye;uniform float uNear;out vec4 o;' + GRADE +
    'void main(){vec2 q=vec2(vW.x,vW.y);vec2 g=q/.10;vec2 f=abs(fract(g)-.5);vec2 w=fwidth(g);vec2 e=smoothstep(vec2(.5)-w*1.1-.05,vec2(.5)-.03,f);' +
    'float m=max(e.x,e.y);float far=smoothstep(.25,.9,max(w.x,w.y));float al=mix(m*.75,.24,far);vec3 c=vec3(.10,.11,.14);' +
    'if(q.y>2.22){c=vec3(.97,.96,.92)-.12*smoothstep(2.24,2.22,q.y);al=1.;}' +
    'if(q.y<1.35){c=vec3(.93,.92,.88);al=max(al,.9);}' +
    'o=vec4(grade(c,vD,0.),al*mix(1.,.55,uNear*(1.-step(2.22,q.y))));}';

  // ボール
  var BALL_V = HEAD + 'layout(location=0) in vec4 p;uniform mat4 uVP;uniform vec4 uB;uniform vec3 uR0,uR1,uR2;uniform float uMir,uOut;out vec3 vN,vO;out float vD;' +
    'void main(){vec3 n=vec3(p.xy,-p.z);vO=vec3(dot(uR0,n),dot(uR1,n),dot(uR2,n));vec4 c=uVP*vec4(uB.xyz,1.);vec3 w=uB.xyz+n*(uB.w+uOut*min(c.w,8.));w.y*=uMir;vN=n;gl_Position=uVP*vec4(w,1.);vD=gl_Position.w;}';
  var BALL_F = HEAD + 'in vec3 vN,vO;in float vD;uniform float uOut,uAlpha;out vec4 o;' + GRADE +
    'void main(){if(uOut>0.){o=vec4(.10,.09,.14,uAlpha);return;}vec3 n=normalize(vO);' +
    // ゆるくねじれた6枚の帯（黄・青・白）
    'float a=atan(n.z,n.x)/6.28318+.5+.16*sin(n.y*2.6)+.05*n.y;float b=fract(a)*6.;float i=floor(b);float t=abs(fract(b)-.5);' +
    'float m=mod(i,3.);vec3 c=m<.5?vec3(1.,.80,.16):m<1.5?vec3(.17,.36,.80):vec3(.98,.98,.95);' +
    'float aa=fwidth(b)*.7;float seam=aa<.5?smoothstep(.5-.02-aa,.5-.005,t):0.;float pole=1.-smoothstep(.90,.93,abs(n.y));c=mix(c,c*.45,seam*pole*.8);c=mix(vec3(1.,.82,.2),c,pole);' +
    'float l=dot(normalize(vN),normalize(vec3(-.45,.85,-.5)))*.5+.5;c*=mix(vec3(.58,.54,.66),vec3(1.),smoothstep(.3,.62,l));c+=.22*smoothstep(.90,.97,l);' +
    'o=vec4(grade(c,vD*.5,1.),uAlpha);}';

  // 画面ぜんたい（端の暗がり・白い光）
  var FULL_V = HEAD + 'layout(location=0) in vec2 p;out vec2 vP;void main(){vP=p;gl_Position=vec4(p,0.,1.);}';
  var FULL_F = HEAD + 'in vec2 vP;uniform float uVig,uFlash;out vec4 o;void main(){float d=length(vP*vec2(.85,.9));float v=smoothstep(.45,1.35,d)*uVig;o=mix(vec4(.03,.03,.09,v),vec4(1.),uFlash);}';

  function shader(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    return s;
  }
  function program(v, f) {
    var p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }

  // ---- 形 ----
  /** 上下に割れる球。w = 0 は A 側、1 は B 側（間がのびてカプセルになる） */
  function capsuleMesh(seg, rings) {
    var v = [], ix = [], r, s, rows = [];
    for (r = 0; r <= rings; r++) { rows.push([-Math.PI / 2 + Math.PI / 2 * r / rings, 0]); }
    for (r = 0; r <= rings; r++) { rows.push([Math.PI / 2 * r / rings, 1]); }
    rows.forEach(function (o) {
      for (s = 0; s <= seg; s++) { var t = s / seg * Math.PI * 2, c = Math.cos(o[0]); v.push(Math.cos(t) * c, Math.sin(o[0]), Math.sin(t) * c, o[1]); }
    });
    for (r = 0; r < rows.length - 1; r++) for (s = 0; s < seg; s++) { var a = r * (seg + 1) + s, b = a + seg + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    var m = { vao: gl.createVertexArray(), n: ix.length };
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    for (var i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
    return m;
  }
  /** 四角の集まり。q = [[p0,p1,p2,p3] ...]（左上・右上・右下・左下） */
  function quadMesh(quads, texIds) {
    var v = [];
    quads.forEach(function (q) { var uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; [0, 1, 2, 0, 2, 3].forEach(function (i) { v.push(q[i][0], q[i][1], q[i][2], uv[i][0], uv[i][1]); }); });
    var m = { vao: gl.createVertexArray(), tex: texIds };
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    return m;
  }
  function texture(cv) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function build() {
    P.cap = program(CAP_V, CAP_F); P.tex = program(TEX_V, TEX_F); P.floor = program(FLOOR_V, FLOOR_F);
    P.net = program(FLOOR_V, NET_F); P.ball = program(BALL_V, BALL_F); P.full = program(FULL_V, FULL_F);
    instBuf = gl.createBuffer();
    mesh.cap = capsuleMesh(10, 4); mesh.fine = capsuleMesh(20, 8);
    var R = MV.Room.build();   // { quads, pics }
    tex = R.pics.map(texture);
    room = quadMesh(R.quads, R.texOf);
    mesh.floor = quadMesh([[[-9, 0, 13], [9, 0, 13], [9, 0, -13], [-9, 0, -13]]]);
    mesh.net = quadMesh([[[-3.4, 2.3, 0], [3.4, 2.3, 0], [3.4, 1.3, 0], [-3.4, 1.3, 0]]]);
    mesh.full = gl.createVertexArray(); gl.bindVertexArray(mesh.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** WebGL2 が使えなければ false */
  function init(cv) {
    canvas = cv;
    gl = cv.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!gl) return false;
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
    cv.addEventListener('webglcontextrestored', function () { build(); lost = false; });
    build();
    return true;
  }

  // ---- 1画面ぶんを描く ----
  function use(p, v) {
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, v.vp);
    if (p.u.uEye) gl.uniform3f(p.u.uEye, v.cam.x, v.cam.y, v.cam.z);
    if (p.u.uSat) gl.uniform1f(p.u.uSat, v.sat);
    if (p.u.uDim) gl.uniform1f(p.u.uDim, v.dim);
    if (p.u.uMir) gl.uniform1f(p.u.uMir, 1);
    if (p.u.uOut) gl.uniform1f(p.u.uOut, 0);
  }
  function upload(batch) { gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.n * STRIDE), gl.DYNAMIC_DRAW); }
  function drawCaps(v, m, n, mir, out) {
    if (!n) return;
    use(P.cap, v); gl.uniform1f(P.cap.u.uMir, mir); gl.uniform1f(P.cap.u.uOut, out);
    gl.bindVertexArray(m.vao);
    if (out > 0) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); }
    gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n);
    gl.disable(gl.CULL_FACE);
  }
  function drawRoom(v, mir) {
    use(P.tex, v); gl.uniform1f(P.tex.u.uMir, mir);
    gl.bindVertexArray(room.vao);
    for (var i = 0; i < room.tex.length; i++) { gl.bindTexture(gl.TEXTURE_2D, tex[room.tex[i]]); gl.drawArrays(gl.TRIANGLES, i * 6, 6); }
  }
  /** ghost: 裏の面を描かない（透かして重ねるとき） */
  function drawBall(v, b, mir, out, alpha, ghost) {
    use(P.ball, v); var u = P.ball.u, r = b.rot;
    gl.uniform1f(u.uMir, mir); gl.uniform1f(u.uOut, out); gl.uniform1f(u.uAlpha, alpha);
    gl.uniform4f(u.uB, b.x, b.y, b.z, b.r);
    gl.uniform3f(u.uR0, r[0], r[1], r[2]); gl.uniform3f(u.uR1, r[3], r[4], r[5]); gl.uniform3f(u.uR2, r[6], r[7], r[8]);
    gl.bindVertexArray(mesh.fine.vao);
    if (out > 0 || ghost) { gl.enable(gl.CULL_FACE); gl.cullFace(ghost ? gl.BACK : gl.FRONT); }
    gl.drawElements(gl.TRIANGLES, mesh.fine.n, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);
  }

  /**
   * v = { x, y, w, h（描画先の px。y は下から）, cam, vp, sat, dim, vig, flash, world, near, fx（Batch）, ball, shadows }
   */
  function drawView(v) {
    if (lost) return;
    var OUT = 1.7 / v.cam.f, b = v.ball;
    MV.Camera.matrix(v.cam, v.w / v.h, v.vp);
    gl.enable(gl.SCISSOR_TEST); gl.viewport(v.x, v.y, v.w, v.h); gl.scissor(v.x, v.y, v.w, v.h);
    gl.clearColor(0.2, 0.2, 0.22, 1); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 床に映る、さかさまの世界
    upload(v.world);
    drawRoom(v, -1); drawCaps(v, mesh.cap, v.world.n, -1, 0);
    if (b.show) drawBall(v, b, -1, 0, 1);
    // 床
    gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    use(P.floor, v); gl.uniform4fv(P.floor.u.uSh, v.shadows); gl.bindVertexArray(mesh.floor.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    // 本物の世界
    drawRoom(v, 1);
    drawCaps(v, mesh.cap, v.world.n, 1, OUT); drawCaps(v, mesh.cap, v.world.n, 1, 0);
    if (v.heroes.n) { upload(v.heroes); drawCaps(v, mesh.fine, v.heroes.n, 1, OUT); drawCaps(v, mesh.fine, v.heroes.n, 1, 0); }
    if (b.show) { drawBall(v, b, 1, OUT * 1.3, 1); drawBall(v, b, 1, 0, 1); }
    // ネット（半透明）
    gl.enable(gl.BLEND); gl.depthMask(false);
    use(P.net, v); gl.uniform1f(P.net.u.uNear, Math.abs(v.cam.z) < 1.5 ? 1 : 0); gl.bindVertexArray(mesh.net.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    // 光の尾など
    if (v.fx.n) { upload(v.fx); drawCaps(v, mesh.cap, v.fx.n, 1, 0); }
    // 人に隠れたボールを、うっすら透かして見せる
    if (b.show && b.ghost) { gl.depthFunc(gl.GREATER); drawBall(v, b, 1, 0, 0.45, true); gl.depthFunc(gl.LEQUAL); }
    gl.disable(gl.BLEND); gl.depthMask(true);
    // 自分の腕
    if (v.near.n) { upload(v.near); drawCaps(v, mesh.fine, v.near.n, 1, OUT * 1.2); drawCaps(v, mesh.fine, v.near.n, 1, 0); }
    if (v.vig > 0.01 || v.flash > 0.01) {
      gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(P.full.p); gl.uniform1f(P.full.u.uVig, v.vig); gl.uniform1f(P.full.u.uFlash, v.flash);
      gl.bindVertexArray(mesh.full); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
    }
  }
  function resize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }

  MV.GL = { init: init, drawView: drawView, resize: resize, Batch: Batch, MAX_SHADOW: MAX_SHADOW };
})(window);
