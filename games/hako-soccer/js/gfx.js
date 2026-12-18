/* ハコサッカー：3D の絵（WebGL2、外部の部品なし）。夕焼けの雲の上に浮かぶガラスの箱。 */
(function () {
  'use strict';
  var HS = globalThis.HS, V = HS.V, P = HS.Sim.P;
  var gl, main, sky, part, post, M = {}, fbo = {}, W = 1, H = 1, inst, instN = 0, partVao, quadVao;
  var TEAM = [[1.0, .62, .05], [.46, .20, 1.0]];      // 黄チーム、紫チーム
  var MAXP = 1400;

  // --- 空（背景にも、車の映りこみにも使う） ---
  var SKY = `
const vec3 SUN=normalize(vec3(.80,.30,.28));
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
uniform float uNight;vec3 sky0(vec3 d){float y=d.y,s=max(dot(d,SUN),0.);
 vec3 c=mix(vec3(1.0,.60,.42),vec3(.34,.40,.78),smoothstep(-.02,.38,y));c=mix(c,vec3(.07,.12,.40),smoothstep(.25,1.,y));
 c=mix(c,vec3(.50,.34,.55),smoothstep(0.,-.5,y));
 c+=vec3(1.,.55,.25)*pow(s,6.)*.45+vec3(1.,.85,.6)*pow(s,60.)*.8;
 return mix(c,mix(vec3(.16,.16,.42),vec3(.015,.02,.10),smoothstep(-.1,.5,y))+vec3(.5,.6,.9)*pow(s,40.)*.7,uNight);}`;

  var VS = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec4 c;
uniform mat4 uVP,uM;out vec3 vP,vN,vL;out vec4 vC;
void main(){vec4 q=uM*vec4(p,1.);vP=q.xyz;vL=p;vN=mat3(uM)*n;vC=c;gl_Position=uVP*q;}`;
  // 材質 … 0 そのまま 1 芝 2 パネル 3 ガラス 4 ネット 5 光る 6 車の塗装 7 車の窓 8 タイヤ 9 ボール 10 ブースト床 11 気球
  var FS = `#version 300 es
precision highp float;in vec3 vP,vN,vL;in vec4 vC;out vec4 o;
uniform vec3 uEye,uTint,uBall,uT0,uT1;uniform float uT,uGlow,uFlash,uBR,uIce,uHop;uniform int uNC;uniform vec3 uCP[4],uCR[4],uCU[4],uCF[4];` + SKY + `
float shadow(vec3 p){
 float s=1.;vec3 L=normalize(vec3(.42,.86,.22));
 vec3 b=uBall-p;float k=dot(b,L);if(k>0.){float d=length(b-L*k);s*=mix(1.,smoothstep(.78,1.18,d/uBR),.75);}
 for(int i=0;i<uNC;i++){vec3 q=p-uCP[i];float ld=dot(L,uCU[i]);float t=-dot(q,uCU[i])/(abs(ld)<.15?.15*sign(ld+.001):ld);if(t<-.2)continue;
  vec3 h=q+L*t;vec2 e=abs(vec2(dot(h,uCR[i]),dot(h,uCF[i])))-vec2(.62,1.02);float d=length(max(e,0.));s*=mix(1.,smoothstep(0.,.42+t*.04,d),.68);}
 return s;}
float line(float d,float w){float a=fwidth(d)+.001;return 1.-smoothstep(w-a,w+a,abs(d));}
void main(){
 vec3 N=normalize(vN),a=vC.rgb,E=normalize(uEye-vP),P=vP,L=normalize(vec3(.42,.86,.22)),add=vec3(0.);int m=int(vC.a+.5);float al=1.,ed=length(uEye-P),spec=0.,refl=0.;
 vec3 team=P.z<0.?uT0:uT1;if(dot(N,E)<0.)N=-N;
 if(m==1){
  float st=step(.5,fract(P.z/8.+.25)),g=ns(P.xz*9.)*.5+ns(P.xz*31.)*.5;g=mix(g,.5,smoothstep(15.,60.,ed));
  a=mix(vec3(.10,.34,.20),vec3(.13,.42,.24),st)*(.72+.56*g);
  a=mix(a,team*.45,.26*smoothstep(6.,44.,abs(P.z)));
  float r=length(P.xz),ln=max(line(P.z,.13),line(r-8.5,.13));ln=max(ln,1.-smoothstep(.5,.56,r));
  vec2 bx=abs(P.xz)-vec2(13.,0.);float gx=abs(P.x),gz=abs(P.z);
  if(gx<13.13)ln=max(ln,line(gz-29.,.13));if(gz>28.87&&gz<37.)ln=max(ln,line(gx-13.,.13));
  if(gx<7.5)ln=max(ln,line(gz-42.,.16));
  if(uIce>0.){a=mix(a,mix(vec3(.20,.40,.60),vec3(.44,.60,.74),g*.6+.2*st),uIce*.88);refl=.12*uIce;spec=.35*uIce;}
  a=mix(a,mix(vec3(.92,.97,.90),vec3(.05,.12,.42),uIce),ln*.85);
  if(gz>42.)a=mix(a,team*.5,.6);
  // ボールの真下の輪：落ちてくる場所が分かる
  float bh=uBall.y-uBR,br=length(P.xz-uBall.xz),sz=uBR+bh*.07;if(bh>.5)add+=vec3(1.,.95,.75)*line(br-sz,.10+bh*.006)*min(1.,bh*.4)*.9;
 }else if(m==2){
  float q=abs(N.x)>abs(N.z)?P.z:P.x,e=line(fract(q/3.)-.5,.012)+line(P.y-1.6,.03);
  a=mix(vec3(.16,.18,.26),vec3(.30,.32,.42),smoothstep(0.,5.,P.y));a=mix(a,a*.45,clamp(e,0.,1.)*.8);
  float ch=step(.5,fract((q+P.y*1.4)/3.));float bn=smoothstep(2.6,2.75,P.y)*(1.-smoothstep(3.5,3.65,P.y));a=mix(a,team*(ch>.5?.9:.35),bn);add+=team*bn*ch*.35;spec=.4;refl=.10;
 }else if(m==3){
  vec2 uv=abs(N.y)>.6?P.xz:(abs(N.x)>abs(N.z)?P.zy:P.xy);vec2 g=abs(fract(uv/vec2(6.,5.)+vec2(.5,0.))-.5);
  float e=max(1.-smoothstep(.0,.02,.5-g.x),1.-smoothstep(0.,.02,.5-g.y));float f=pow(1.-max(dot(N,E),0.),3.);
  float near=exp(-pow(length(P-uBall)/4.,2.));
  a=mix(sky0(reflect(-E,N))*.8,team,.25);al=.07+.34*f;add+=team*e*.16+team*near*.35+vec3(1.,.25,.6)*uHop*(e*.5+.05);al=max(al,e*.35);
  float sh=fract((P.x+P.z+P.y)*.045);add+=vec3(.05)*step(.46,sh)*step(sh,.54);
 }else if(m==4){
  vec2 uv=abs(N.y)>.6?P.xz:(abs(N.x)>abs(N.z)?P.zy:P.xy);vec2 c=abs(fract(mat2(.7071,.7071,-.7071,.7071)*uv*1.1)-.5);float e=1.-smoothstep(.02,.06,min(c.x,c.y)*1.);
  a=team;add+=team*e*.55+team*uFlash*.6;al=.16+e*.5;
 }else if(m==5){add=a*1.25;a=vec3(0.);if(vC.r>1.5){add=team*1.35*(1.+uFlash);}if(vC.g>1.5)add=uTint*1.3;
 }else if(m==6){a=uTint*uTint*.95;float s=abs(vL.x);if(N.y>-1.&&s<.30&&s>.13)a=vec3(.95);spec=1.;refl=.16;
 }else if(m==7){a=vec3(.02,.03,.06);spec=1.2;refl=.75;
 }else if(m==8){a=vec3(.035);spec=.15;
 }else if(m==9){
  vec3 b=normalize(vL),q=abs(b);float bd=min(min(abs(b.x),abs(b.y)),abs(b.z));float w=fwidth(bd)+.002;
  a=mix(vec3(.16,.19,.30),vec3(.93,.94,.97),smoothstep(.05-w,.05+w,bd));
  float tr=max(q.x,max(q.y,q.z)),w2=fwidth(tr)+.002;a=mix(a,vec3(.16,.19,.30),smoothstep(.955-w2,.955+w2,tr));
  float o8=dot(q,vec3(.57735)),w3=fwidth(o8)+.002;a=mix(a,vec3(1.,.36,.24),smoothstep(.965-w3,.965+w3,o8));
  add+=vec3(.6,.85,1.)*(1.-smoothstep(.0,.02+w,bd))*.5;spec=.6;refl=.14;
 }else if(m==10){float r=length(vL.xz);a=vec3(.12);add+=vec3(1.,.72,.15)*uGlow*(.35+.65*step(.5,fract(r*2.2-uT*1.3)))*step(r,1.6);
 }else if(m==11){float s=step(.5,fract(atan(vL.z,vL.x)/6.2832*8.));a=mix(vec3(.97,.93,.86),uTint,s);}
 float sh=(m==3||m==4||m==5)?1.:shadow(P+N*.02);
 vec3 hemi=mix(vec3(.30,.22,.30),vec3(.50,.55,.85),N.y*.5+.5);
 float nl=max(dot(N,L),0.);vec3 c=a*(hemi*.85+vec3(1.35,1.05,.80)*nl*sh);
 if(m==1||m==2){c*=.82+.18*smoothstep(0.,3.,min(30.-abs(P.x),99.));}
 c*=1.-uNight*.38;
 if(spec>0.){vec3 hv=normalize(L+E);c+=vec3(1.,.85,.65)*pow(max(dot(N,hv),0.),70.)*spec*sh;}
 if(refl>0.){float f=refl+(1.-refl)*pow(1.-max(dot(N,E),0.),4.)*.6;vec3 R=reflect(-E,N);vec3 en=sky0(R);if(R.y<0.&&P.y<14.)en=mix(en,vec3(.10,.30,.18),smoothstep(0.,-.25,R.y));c=mix(c,en,f*(m==2?.5:1.));}
 if(m==3||m==4)c=a;
 c+=add;if(m!=5)c=mix(c,vec3(.75,.55,.60),1.-exp(-ed*(m==11?.0016:.0022)));
 c*=.92;c=c*(1.+c*.10)/(1.+c*.36);c=pow(c,vec3(1./1.72));o=vec4(c,al);
}`;
  var SVS = `#version 300 es
layout(location=0)in vec2 p;out vec2 v;void main(){v=p;gl_Position=vec4(p,.99999,1.);}`;
  var SFS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec3 uR,uU,uF;uniform vec2 uK;uniform float uT;` + SKY + `
void main(){vec3 d=normalize(uF+uR*v.x*uK.x+uU*v.y*uK.y);vec3 c=sky0(d);
 float s=max(dot(d,SUN),0.);c+=mix(vec3(1.,.9,.7),vec3(.9,.95,1.),uNight)*smoothstep(.9975,.9985,s)*1.4;
 if(d.y>.02){vec2 p=d.xz/(d.y+.12);float n=fbm(p*1.4+uT*.006);c=mix(c,vec3(1.,.72,.62)+pow(s,4.)*.4,smoothstep(.52,.85,n)*.55*(1.-uNight)*smoothstep(.02,.2,d.y));
  float st=h2(floor(d.xz/(d.y+.3)*90.));c+=step(.9965-uNight*.006,st)*smoothstep(.45-uNight*.45,.9-uNight*.6,d.y)*.7;}
 else{vec2 p=d.xz/(-d.y+.03)*1.1;float n=fbm(p+uT*.02),n2=fbm(p+vec2(.18,.07)+uT*.02);
  vec3 cl=mix(vec3(.42,.30,.52),vec3(1.,.76,.64),smoothstep(.25,.75,n));cl+=vec3(1.,.5,.25)*clamp((n-n2)*3.,0.,.6);cl+=vec3(1.,.5,.2)*pow(s,4.)*.5;cl=mix(cl,dot(cl,vec3(.33))*vec3(.28,.30,.55),uNight);
  c=mix(c,cl,smoothstep(-.005,-.10,d.y));}
 c*=.92;c=c*(1.+c*.10)/(1.+c*.36);o=vec4(pow(c,vec3(1./1.72)),1.);}`;
  var PVS = `#version 300 es
layout(location=0)in vec2 q;layout(location=1)in vec4 a;layout(location=2)in vec4 c;uniform mat4 uVP;uniform vec3 uR,uU;out vec2 v;out vec4 k;
void main(){v=q;k=c;gl_Position=uVP*vec4(a.xyz+(uR*q.x+uU*q.y)*a.w,1.);}`;
  var PFS = `#version 300 es
precision mediump float;in vec2 v;in vec4 k;out vec4 o;void main(){float r=dot(v,v);if(r>1.)discard;float g=(1.-r);o=vec4(k.rgb*k.a*g*g,0.);}`;
  var BFS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uA,uB;uniform vec2 uD;uniform int uMode;
void main(){vec2 p=v*.5+.5;
 if(uMode==0){vec3 c=(texture(uA,p+uD).rgb+texture(uA,p-uD).rgb+texture(uA,p+vec2(uD.x,-uD.y)).rgb+texture(uA,p+vec2(-uD.x,uD.y)).rgb)*.25;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.80,1.05,l),1.);}
 else if(uMode==1){vec3 c=texture(uA,p).rgb*.227;float w[4]=float[4](.194,.121,.054,.016);for(int i=0;i<4;i++){vec2 d=uD*float(i+1);c+=(texture(uA,p+d).rgb+texture(uA,p-d).rgb)*w[i];}o=vec4(c,1.);}
 else{vec3 c=texture(uA,p).rgb+texture(uB,p).rgb*.75;c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.22);o=vec4(c,1.);}}`;

  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (a) {
      var s = gl.createShader(a[0]); gl.shaderSource(s, a[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }

  // --- 形づくり ---
  function B() { this.v = []; }
  // fn(u,v) の面を格子で張る。face: 法線の向きを決める関数
  B.prototype.grid = function (fn, nu, nv, col, m, face) {
    var pt = [], nm = [], i, j, self = this, e = 1e-3;
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
      var u = i / nu, v = j / nv, p = fn(u, v), a = V.sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), b = V.sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
      var n = V.norm(V.cross(a, b)); if (face && V.dot(n, face(p)) < 0) n = V.mul(n, -1); pt.push(p); nm.push(n);
    }
    function put(k) { self.v.push(pt[k][0], pt[k][1], pt[k][2], nm[k][0], nm[k][1], nm[k][2], col[0], col[1], col[2], m || 0); }
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) { var k = j * (nu + 1) + i; [k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1].forEach(put); }
    return this;
  };
  B.prototype.rect = function (o, a, b, col, m, n) { return this.grid(function (u, v) { return V.add(V.add(o, a, u), b, v); }, 1, 1, col, m, function () { return n; }); };
  // 角の丸い箱。bend で自由にゆがめられる
  B.prototype.rbox = function (c, h, r, col, m, bend, seg) {
    var self = this;
    function w(t) { t = t * 2 - 1; var s = t < 0 ? -1 : 1, k = 1 - Math.abs(t); return s * (1 - Math.pow(k, 1.7)); }
    [0, 1, 2].forEach(function (ax) {
      [1, -1].forEach(function (s) {
        self.grid(function (u, v) {
          var p = [0, 0, 0], q = [0, 0, 0], i; p[ax] = s * h[ax]; p[(ax + 1) % 3] = w(u) * h[(ax + 1) % 3]; p[(ax + 2) % 3] = w(v) * h[(ax + 2) % 3];
          for (i = 0; i < 3; i++) q[i] = V.clamp(p[i], -(h[i] - r), h[i] - r);
          p = V.add(q, V.norm(V.sub(p, q)), r); if (bend) p = bend(p); return V.add(p, c);
        }, seg || 10, seg || 10, col, m, function (p) { return V.sub(p, c); });
      });
    });
    return this;
  };
  // 横向きの筒（軸は x か z）
  B.prototype.tube = function (c, ax, r, l, col, m, r2) {
    var self = this; if (r2 === undefined) r2 = r;
    function at(t, k, R) { var a = t * Math.PI * 2; return ax === 'x' ? [c[0] + k * l, c[1] + Math.cos(a) * R, c[2] + Math.sin(a) * R] : [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2] + k * l]; }
    this.grid(function (u, v) { return at(u, v * 2 - 1, r + (r2 - r) * v); }, 18, 1, col, m, function (p) { var d = V.sub(p, c); d[ax === 'x' ? 0 : 2] = 0; return d; });
    [-1, 1].forEach(function (s) { self.grid(function (u, v) { return at(u, s, (s < 0 ? r : r2) * (v + .001)); }, 18, 1, col, m, function () { return ax === 'x' ? [s, 0, 0] : [0, 0, s]; }); });
    return this;
  };
  B.prototype.ball = function (c, r, col, m, n) {
    return this.grid(function (u, v) { var a = u * Math.PI * 2, t = .001 + v * (Math.PI - .002); return [c[0] + Math.sin(t) * Math.cos(a) * r, c[1] + Math.cos(t) * r, c[2] + Math.sin(t) * Math.sin(a) * r]; }, n || 36, (n || 36) / 2, col, m, function (p) { return V.sub(p, c); });
  };
  B.prototype.make = function () {
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 40, a[2]); });
    return { vao: vao, n: this.v.length / 10 };
  };

  function arena() {
    var o = new B(), g = new B(), w = [1, 1, 1], ix = P.HX - P.R, iz = P.HZ - P.R, R = P.R, T = P.H, GW = P.GW, GH = P.GH, GD = P.GD, Q = Math.PI / 2;
    function inward(p) { return V.sub([0, T / 2, 0], p); }
    o.rect([-ix, 0, -iz], [2 * ix, 0, 0], [0, 0, 2 * iz], w, 1, [0, 1, 0]);
    g.rect([-ix, T, -iz], [2 * ix, 0, 0], [0, 0, 2 * iz], w, 3, [0, -1, 0]);
    [1, -1].forEach(function (s) {
      // 長い壁
      o.grid(function (u, v) { return [s * (ix + R * Math.sin(v * Q)), R - R * Math.cos(v * Q), -iz + 2 * iz * u]; }, 1, 14, w, 2, inward);
      g.grid(function (u, v) { return [s * (ix + R * Math.sin(v * Q)), T - R + R * Math.cos(v * Q), -iz + 2 * iz * u]; }, 1, 10, w, 3, inward);
      g.rect([s * P.HX, R, -iz], [0, T - 2 * R, 0], [0, 0, 2 * iz], w, 3, [-s, 0, 0]);
      // ゴールのある壁（ゴールの口だけ開ける）
      [1, -1].forEach(function (t) {
        o.grid(function (u, v) { return [t * (GW + (ix - GW) * u), R - R * Math.cos(v * Q), s * (iz + R * Math.sin(v * Q))]; }, 1, 14, w, 2, inward);
        g.rect([t * GW, R, s * P.HZ], [t * (ix - GW), 0, 0], [0, T - 2 * R, 0], w, 3, [0, 0, -s]);
        o.grid(function (u, v) { var a = u * Q; return [t * GW, (R - R * Math.cos(a)) * v, s * (iz + R * Math.sin(a))]; }, 14, 1, [.2, .2, .3], 0, function () { return [-t, 0, 0]; });
        // かど
        g.grid(function (u, v) { return [t * (ix + R * Math.cos(u * Q)), R + (T - 2 * R) * v, s * (iz + R * Math.sin(u * Q))]; }, 10, 1, w, 3, inward);
        o.grid(function (u, v) { var c = Math.sin(v * Q); return [t * (ix + R * Math.cos(u * Q) * c), R - R * Math.cos(v * Q), s * (iz + R * Math.sin(u * Q) * c)]; }, 12, 12, w, 2, inward);
        g.grid(function (u, v) { var c = Math.sin(v * Q); return [t * (ix + R * Math.cos(u * Q) * c), T - R + R * Math.cos(v * Q), s * (iz + R * Math.sin(u * Q) * c)]; }, 10, 10, w, 3, inward);
        g.rect([t * GW, 0, s * P.HZ], [0, GH, 0], [0, 0, s * GD], w, 4, [-t, 0, 0]);
        o.rbox([t * (GW + .1), GH / 2, s * P.HZ], [.2, GH / 2 + .2, .2], .1, [2, 0, 0], 5, null, 2);
        // 箱の柱
        o.tube([t * (P.HX + .2), T / 2, 0], 'z', .22, iz, [.35, .36, .48], 0);
        o.rbox([t * (P.HX - .7), T / 2, s * (P.HZ - .7)], [.35, T / 2, .35], .1, [.35, .36, .48], 0, null, 2);
      });
      g.rect([-GW, GH, s * P.HZ], [2 * GW, 0, 0], [0, T - R - GH, 0], w, 3, [0, 0, -s]);
      g.grid(function (u, v) { return [-ix + 2 * ix * u, T - R + R * Math.cos(v * Q), s * (iz + R * Math.sin(v * Q))]; }, 1, 10, w, 3, inward);
      o.rect([-GW, 0, s * iz], [2 * GW, 0, 0], [0, 0, s * (R + GD)], w, 1, [0, 1, 0]);
      g.rect([-GW, GH, s * P.HZ], [2 * GW, 0, 0], [0, 0, s * GD], w, 4, [0, -1, 0]);
      g.rect([-GW, 0, s * (P.HZ + GD)], [2 * GW, 0, 0], [0, GH, 0], w, 4, [0, 0, -s]);
      o.rbox([0, GH + .1, s * P.HZ], [GW + .3, .2, .2], .1, [2, 0, 0], 5, null, 2);
      o.rbox([0, T + .2, s * iz], [ix, .22, .22], .1, [.35, .36, .48], 0, null, 2);
      o.tube([s * ix, T + .2, 0], 'z', .22, iz, [.35, .36, .48], 0);
    });
    o.rbox([0, -1.3, 0], [P.HX + 1.2, 1.2, P.HZ + P.GD + 1.2], .8, [.20, .18, .30], 0, null, 4);
    M.arena = o.make(); M.glass = g.make();
  }
  function car() {
    var b = new B(), dark = [.05, .05, .08], gray = [.5, .52, .6];
    // ずんぐりした車体。鼻先を低く細く
    b.rbox([0, .02, 0], [.70, .27, 1.22], .16, [1, 1, 1], 6, function (p) { var k = V.clamp(-p[2] / 1.22, 0, 1); return [p[0] * (1 - .14 * k * k), p[1] > 0 ? p[1] * (1 - .42 * k * k) : p[1], p[2]]; }, 14);
    [[1, -.78], [-1, -.78], [1, .78], [-1, .78]].forEach(function (q) { b.rbox([q[0] * .70, .02, q[1]], [.20, .24, .46], .15, [1, 1, 1], 6, function (p) { return [p[0], p[1], p[2] * (p[1] > 0 ? .86 : 1)]; }, 8); });
    b.rbox([0, .36, .16], [.56, .25, .66], .14, dark, 7, function (p) { var k = (p[1] + .25) / .5; return [p[0] * (1 - .20 * k), p[1], p[2] * (1 - .28 * k) + .08 * k]; }, 10);
    b.rbox([0, .60, .24], [.42, .045, .40], .04, [1, 1, 1], 6, null, 5);
    b.rbox([0, .62, 1.10], [.80, .04, .17], .035, [1, 1, 1], 6, null, 5).rbox([.5, .44, 1.08], [.04, .18, .09], .03, dark, 0, null, 2).rbox([-.5, .44, 1.08], [.04, .18, .09], .03, dark, 0, null, 2);
    b.rbox([.42, .02, -1.16], [.15, .065, .06], .05, [1.2, 1.15, .95], 5, null, 4).rbox([-.42, .02, -1.16], [.15, .065, .06], .05, [1.2, 1.15, .95], 5, null, 4);
    b.rbox([0, -.15, -1.17], [.50, .07, .08], .05, dark, 0, null, 3).rbox([0, -.17, 1.18], [.60, .08, .08], .05, dark, 0, null, 3);
    b.rbox([.48, .10, 1.20], [.14, .05, .04], .03, [1.3, .08, .06], 5, null, 3).rbox([-.48, .10, 1.20], [.14, .05, .04], .03, [1.3, .08, .06], 5, null, 3);
    b.tube([0, .02, 1.26], 'z', .17, .12, gray, 0, .22).tube([0, .02, 1.385], 'z', .15, .005, [1.2, .5, .1], 5);
    b.rbox([0, .70, .2], [.06, .05, .06], .04, [0, 2, 0], 5, null, 3);
    M.car = b.make();
    b = new B(); b.tube([0, 0, 0], 'x', .34, .13, [.04, .04, .05], 8).tube([0, 0, 0], 'x', .22, .137, [.75, .77, .84], 0).tube([0, 0, 0], 'x', .07, .15, [0, 2, 0], 5);
    for (var i = 0; i < 5; i++) { var a = i / 5 * 6.2832; b.tube([0, Math.cos(a) * .14, Math.sin(a) * .14], 'x', .045, .141, [.1, .1, .13], 0); }
    M.wheel = b.make();
    M.ball = new B().ball([0, 0, 0], P.BR, [1, 1, 1], 9, 48).make();
    M.padB = new B().grid(function (u, v) { var t = u * 6.2832; return [Math.cos(t) * 1.9 * v, .03, Math.sin(t) * 1.9 * v]; }, 28, 1, [.1, .1, .1], 10, function () { return [0, 1, 0]; }).make();
    M.padS = new B().grid(function (u, v) { var t = u * 6.2832; return [Math.cos(t) * .9 * v, .03, Math.sin(t) * .9 * v]; }, 20, 1, [.1, .1, .1], 10, function () { return [0, 1, 0]; }).make();
    M.orb = new B().ball([0, 0, 0], .42, [1.2, .85, .25], 5, 12).make();
    M.balloon = new B().grid(function (u, v) { var t = v * Math.PI, a = u * 6.2832, r = Math.sin(t) * (v > .5 ? 1 - (v - .5) * .55 : 1) * 6 + .02; return [Math.cos(a) * r, Math.cos(t) * 7, Math.sin(a) * r]; }, 32, 18, [1, 1, 1], 11, function (p) { return p; }).rbox([0, -10, 0], [1.1, .9, 1.1], .2, [.45, .28, .16], 0, null, 3).make();
  }

  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    main = program(VS, FS); sky = program(SVS, SFS); part = program(PVS, PFS); post = program(SVS, BFS);
    arena(); car();
    var qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    partVao = gl.createVertexArray(); gl.bindVertexArray(partVao); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, MAXP * 32, gl.DYNAMIC_DRAW);
    [[1, 0], [2, 16]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], 4, gl.FLOAT, false, 32, a[1]); gl.vertexAttribDivisor(a[0], 1); });
    gl.enable(gl.DEPTH_TEST); return true;
  }
  function tex(w, h) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (a) { gl.texParameteri(gl.TEXTURE_2D, a[0], a[1]); });
    var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t: t, f: f, w: w, h: h };
  }
  function resize(w, h) {
    W = gl.canvas.width = Math.max(2, w); H = gl.canvas.height = Math.max(2, h);
    ['a', 'b1', 'b2'].forEach(function (k) { if (fbo[k]) { gl.deleteTexture(fbo[k].t); gl.deleteFramebuffer(fbo[k].f); } });
    if (fbo.ms) { gl.deleteFramebuffer(fbo.ms); gl.deleteRenderbuffer(fbo.c); gl.deleteRenderbuffer(fbo.d); }
    fbo.a = tex(W, H); var q = [Math.max(1, W >> 2), Math.max(1, H >> 2)]; fbo.b1 = tex(q[0], q[1]); fbo.b2 = tex(q[0], q[1]);
    var n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    fbo.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.ms);
    fbo.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fbo.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, fbo.c);
    fbo.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fbo.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fbo.d);
  }

  function mul4(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) for (var k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
  // cam: { e:目の位置, f:見る向き, fov:たて画角 }
  function camera(cam, asp) {
    var f = V.norm(cam.f), r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f), t = Math.tan(cam.fov / 2), n = .15, F = 600, e = cam.e;
    var Pm = [1 / (t * asp), 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, (F + n) / (n - F), -1, 0, 0, 2 * F * n / (n - F), 0];
    return { vp: mul4(Pm, [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, e), -V.dot(u, e), V.dot(f, e), 1]), r: r, u: u, f: f, k: [t * asp, t], e: e };
  }
  function project(c, p) { var m = c.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return { x: (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / Math.abs(w), y: (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / Math.abs(w), front: w > 0 }; }
  function mat(p, r, u, f, s) { s = s || 1; return [r[0] * s, r[1] * s, r[2] * s, 0, u[0] * s, u[1] * s, u[2] * s, 0, -f[0] * s, -f[1] * s, -f[2] * s, 0, p[0], p[1], p[2], 1]; }
  function put(m, model) { gl.uniformMatrix4fv(main.u.uM, false, model); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
  var I = mat([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  var BALLOONS = [[95, 6, -40, 0], [-110, 22, 30, 1], [70, 30, 95, 1], [-80, -4, -90, 0], [130, 34, 45, 2], [-50, 38, 130, 2]];

  // scene: { ball, cars, pads, t, flash }、views: [{cam, rect}]、parts: Float32Array
  function draw(sc, views, parts, n) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.ms); gl.disable(gl.SCISSOR_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, parts, 0, n * 8); }
    var cp = [], cr = [], cu = [], cf = []; sc.cars.forEach(function (c) { c.r = V.cross(c.f, c.u); cp.push.apply(cp, c.p); cr.push.apply(cr, c.r); cu.push.apply(cu, c.u); cf.push.apply(cf, c.f); });
    while (cp.length < 12) { cp.push(0, -99, 0); cr.push(1, 0, 0); cu.push(0, 1, 0); cf.push(0, 0, 1); }
    views.forEach(function (vw) {
      var r = vw.rect, c = vw.c = camera(vw.cam, r[2] / r[3]), u = main.u;
      gl.viewport(r[0], r[1], r[2], r[3]); gl.scissor(r[0], r[1], r[2], r[3]);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.useProgram(main.p);
      gl.uniformMatrix4fv(u.uVP, false, c.vp); gl.uniform3fv(u.uEye, c.e); gl.uniform1f(u.uT, sc.t % 1000); gl.uniform1f(u.uFlash, sc.flash || 0); var L = sc.look || {}; gl.uniform1f(u.uBR, sc.ball.r); gl.uniform1f(u.uIce, L.ice || 0); gl.uniform1f(u.uHop, L.bounce || 0); gl.uniform1f(u.uNight, L.moon || 0);
      gl.uniform3fv(u.uT0, TEAM[0]); gl.uniform3fv(u.uT1, TEAM[1]); gl.uniform3fv(u.uBall, sc.hideBall ? [0, -99, 0] : sc.ball.p); gl.uniform1i(u.uNC, sc.cars.length);
      gl.uniform3fv(u.uCP, cp); gl.uniform3fv(u.uCR, cr); gl.uniform3fv(u.uCU, cu); gl.uniform3fv(u.uCF, cf);
      sc.cars.forEach(function (k) {
        gl.uniform3fv(u.uTint, k.tint || TEAM[k.team]); put(M.car, mat(k.p, k.r, k.u, k.f));
        [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (q) {
          var st = q[1] > 0 ? (k.steer || 0) * .45 : 0, f = V.add(V.mul(k.f, Math.cos(st)), k.r, Math.sin(st)), rr = V.cross(f, k.u), a = k.roll || 0;
          var f2 = V.add(V.mul(f, Math.cos(a)), k.u, -Math.sin(a)), u2 = V.cross(rr, f2);
          put(M.wheel, mat(V.add(V.add(V.add(k.p, k.r, q[0] * .76), k.f, q[1] * .78), k.u, -.11), rr, u2, f2));
        });
      });
      if (!sc.hideBall) put(M.ball, mat(sc.ball.p, V.cross(sc.ball.f, sc.ball.u), sc.ball.u, sc.ball.f, sc.ball.r / P.BR));
      sc.pads.forEach(function (p) {
        gl.uniform1f(u.uGlow, p.cd > 0 ? .06 : 1); put(p.big ? M.padB : M.padS, mat([p.x, 0, p.z], [1, 0, 0], [0, 1, 0], [0, 0, -1]));
        if (p.cd <= 0 && p.big) put(M.orb, mat([p.x, 1.3 + Math.sin(sc.t * 2 + p.x) * .15, p.z], [1, 0, 0], [0, 1, 0], [0, 0, -1], 1.2));
      });
      put(M.arena, I);
      BALLOONS.forEach(function (b, i) { gl.uniform3fv(u.uTint, b[3] === 2 ? [.95, .30, .28] : TEAM[b[3]]); put(M.balloon, mat([b[0], b[1] + Math.sin(sc.t * .3 + i * 2) * 2, b[2]], [1, 0, 0], [0, 1, 0], [0, 0, -1])); });
      gl.useProgram(sky.p); gl.uniform1f(sky.u.uNight, (sc.look || {}).moon || 0); gl.uniform3fv(sky.u.uR, c.r); gl.uniform3fv(sky.u.uU, c.u); gl.uniform3fv(sky.u.uF, c.f); gl.uniform2fv(sky.u.uK, c.k); gl.uniform1f(sky.u.uT, sc.t % 1000);
      gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.useProgram(main.p); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); put(M.glass, I);
      if (n) { gl.useProgram(part.p); gl.blendFunc(gl.ONE, gl.ONE); gl.uniformMatrix4fv(part.u.uVP, false, c.vp); gl.uniform3fv(part.u.uR, c.r); gl.uniform3fv(part.u.uU, c.u); gl.bindVertexArray(partVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    });
    // 仕上げ：明るいところをにじませる
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo.a.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.useProgram(post.p); gl.bindVertexArray(quadVao); gl.uniform1i(post.u.uA, 0); gl.uniform1i(post.u.uB, 1);
    function pass(src, dst, mode, dx, dy) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(post.u.uMode, mode); gl.uniform2f(post.u.uD, dx, dy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    var a = fbo.b1, b = fbo.b2; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    pass(fbo.a, a, 0, 1 / W, 1 / H); pass(a, b, 1, 1 / a.w, 0); pass(b, a, 1, 0, 1 / a.h); pass(a, b, 1, 2.2 / a.w, 0); pass(b, a, 1, 0, 2.2 / a.h);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a.t); pass(fbo.a, null, 2, 0, 0);
    gl.enable(gl.DEPTH_TEST);
  }
  HS.Gfx = { init: init, resize: resize, draw: draw, project: project, TEAM: TEAM, MAXP: MAXP };
})();
