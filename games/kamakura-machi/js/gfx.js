// 描画（WebGL2）。影、昼夜、窓明かり、水、地面のしるし
'use strict';
(() => {
  const { persp, ortho, look, mul, norm, clamp, lerp, smooth } = SC.U, SHADOW = 2048;
  let gl, cv, pMain, pShadow, pWater, pDecal, shTex, shFbo, hTex, quadVao, decalVao, decalBuf; const models = {};
  const LIGHT = `
uniform vec3 uSun,uSunC,uSkyC,uGndC,uEye,uFog; uniform float uNight,uT,uHz; uniform highp sampler2DShadow uSh; uniform mat4 uShM;
float hs(vec2 p){p=fract(p*vec2(.1031,.11369)+.17);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*43.7);}
uniform sampler2D uNz;float ns(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNz,(i+f+.5)/256.,0.).r;}
float shade(vec3 w,vec3 n){vec4 s=uShM*vec4(w+n*.05,1);vec3 q=s.xyz*.5+.5;if(q.x<.01||q.y<.01||q.x>.99||q.y>.99||q.z>1.)return 1.;q.z-=.0007;float o=0.;
 for(int i=0;i<4;i++){vec2 d=vec2(float(i&1)-.5,float(i>>1)-.5)*1.4/${SHADOW}.;o+=texture(uSh,vec3(q.xy+d,q.z));}return o*.25;}
vec3 sky(vec3 r){float h=clamp(r.y,0.,1.);return mix(uFog,uSkyC*.9,pow(h,.55));}
vec3 tone(vec3 c){c*=.7;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));float l=dot(c,vec3(.3,.59,.11));return clamp(mix(vec3(l),c,.93),0.,1.);}
vec3 fogIt(vec3 c,vec3 w){float d=length(w-uEye);return mix(c,uFog,(1.-exp(-d*d/uHz))*.94);}`;
  const VS = sh => `#version 300 es
layout(location=0)in vec3 P;layout(location=1)in vec3 N;layout(location=2)in vec3 C;layout(location=3)in float M;layout(location=4)in vec2 U;
layout(location=5)in vec4 iA;layout(location=6)in vec4 iB;layout(location=7)in vec4 iC;layout(location=8)in float aG;layout(location=9)in float aS;uniform mat4 uVP;uniform float uT,uS;
out vec3 vW,vN,vC;out vec2 vU;flat out float vM,vS,vCut,vY;
void main(){vec3 p=P*iB.xyz*uS;float c=cos(iA.w),s=sin(iA.w);p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);
 if(M>4.9&&M<5.9){float k=p.y*.02;p.x+=sin(uT*1.3+iA.x*.7+iA.z+P.y)*k;p.z+=cos(uT*1.1+iA.x+P.x*2.)*k;}
 vW=p+iA.xyz;vN=normalize(vec3(N.x*c+N.z*s,N.y,-N.x*s+N.z*c));vC=fract(M)>.25?C*iC.rgb:C;vM=floor(M);vU=U;vS=iB.w+aS;vY=iA.y+aG*.01;vCut=iC.w;gl_Position=uVP*vec4(vW,1);}`;
  const FS = `#version 300 es
precision highp float;in vec3 vW,vN,vC;in vec2 vU;flat in float vM,vS,vCut,vY;out vec4 O;uniform float uGhost;${LIGHT}
void main(){if(vW.y>vCut)discard;vec3 n=normalize(vN),c=pow(vC,vec3(2.2)),V=normalize(uEye-vW),em=vec3(0);float sp=0.;int m=int(vM+.1);
 float dist=length(uEye-vW);
 if(m==10){vec2 g=abs(fract(vU*2.)-.5);if(max(g.x,g.y)<.4&&hs(floor(vU*2.)+vS)>.55)discard;}
 if(m==1||m==2||m==3||m==6){vec2 id=floor(vU),f=fract(vU),fw=fwidth(vU);float aa=clamp(1.2-max(fw.x,fw.y)*1.1,0.,1.);
  vec2 a=m==1?vec2(.2,.24):m==2?vec2(.045,.08):m==3?vec2(0.,.3):vec2(.05,.1);vec2 b=m==1?vec2(.8,.8):m==2?vec2(.955,.94):m==3?vec2(1.,.86):vec2(.95,.82);
  vec2 q=smoothstep(a-fw,a+fw,f)*(1.-smoothstep(b-fw,b+fw,f));float w=m==3?q.y:q.x*q.y;float avg=(b.x-a.x)*(b.y-a.y);w=mix(avg,w,aa);
  float up=step(abs(n.y),.5),al=dot(vW.xz,vec2(-n.z,n.x));float r=hs(id+vS*17.+floor(n.xz*3.)*7.);float lit=step(m==2?.66:m==3?.5:.52,mix(r,hs(vec2(id.y,vS*31.)),m==1?.0:.45))*uNight;if(m==6)lit=uNight;lit=mix(.5*uNight,lit,aa);
  vec3 R=reflect(-V,n);R=normalize(R+vec3(r-.5,r*.6-.3,.5-r)*.035);float fr=.12+.88*pow(1.-max(dot(n,V),0.),4.);
  vec3 base=m==2?c*.55:vec3(.035,.06,.09);vec3 refl=sky(vec3(R.x,abs(R.y)*.8+.1,R.z));float bl=smoothstep(.42,.5,ns(vec2(dot(R.xz,vec2(6.,4.))+vW.x*.5-vW.z*.5,2.))*1.15-(vW.y-vY)*.075+.12);refl*=mix(1.15,.38,bl)*(.8+.4*r);
  vec3 gc=base*(uSkyC*.8+uSunC*.1)+refl*(m==2?fr*.8+.2:fr*.55+.1);
  vec3 warm=mix(vec3(1.,.66,.3),vec3(.85,.92,1.),step(.82,hs(id.yx+vS)));if(m==2)warm=mix(warm,vec3(.8,.9,1.),.5);
  // 窓の中のうす明かり。上ほど明るく、下は家具の影
  warm*=mix(.55,1.,f.y)*(.6+.6*hs(id+3.));
  vec3 wall=m==2?mix(c*.35,vec3(.42),.1):c;
  // 壁：階のつぎ目、雨だれ、よごれ、窓わく
  if(m!=2){float st=ns(vec2(al*7.,vW.y*.6+vS*9.)),dt=ns(vec2(al*1.7,vW.y*1.3)+vS*30.);wall*=.78+.22*dt+.16*st;wall*=mix(1.,.74,smoothstep(.05,.0,f.y)*aa);if(m==1){wall*=mix(1.,1.18,step(a.y-.07,f.y)*step(f.y,a.y)*step(a.x-.04,f.x)*step(f.x,b.x+.04)*aa);if(vS>.55&&dist<26.){vec2 k=vec2(al*22.+step(.5,fract(vW.y*17.))*.5,vW.y*34.);vec2 j=abs(fract(k)-.5);wall*=mix(.8,1.04,step(max(j.x,j.y),.42))*(.92+.16*hs(floor(k)));}}}
  if(m==1){float fr2=(1.-smoothstep(.02,.02+fw.x,abs(f.x-.5)))*aa;gc=mix(gc,vec3(.35)*(uSkyC+uSunC*.25),fr2*w);float cu=step(.62,hs(id*1.7+vS*3.))*step(.5-.22*hs(id+9.),abs(f.x-.5)*1.6);gc=mix(gc,vec3(.4,.36,.28)*(uSkyC*.8+uSunC*.12),cu*aa*.8);}
  float rec=mix(1.,.42,smoothstep(b.y-.2,b.y-.02,f.y)*aa*(m==2?.35:1.));gc*=rec;
  sp=w*(m==2?1.:.5);c=mix(wall,vec3(0),w);em=w*(gc*(1.-lit*.8)+warm*lit*(m==2?.62:.95)*(.55+.6*hs(id+vS*5.)));
 }else if(m==4){em=c*(uNight*1.9);c*=1.-uNight*.5;}
 else if(m==5){float e=ns(vec2(vW.x*23.+vW.y*19.,vW.z*23.-vW.y*13.)),k=ns(vW.xz*9.+vW.y*7.);if(dist<70.&&abs(dot(n,V))<.5*smoothstep(.35,.8,e))discard;n=normalize(n+(vec3(e,ns(vW.zy*19.),ns(vW.xy*21.))-.5)*1.1);c*=.42+.75*k+.35*(e-.5);c+=vec3(.03,.035,0.)*max(n.y,0.);}
 else if(m==11){vec3 t=normalize(cross(n,vec3(0,1,0))+vec3(.0001));float u_=dot(vW,t)*15.,v_=vW.y*30.;vec2 fw=fwidth(vec2(u_,v_));float aa=clamp(1.3-max(fw.x,fw.y)*1.4,0.,1.);float row=fract(v_),col_=abs(fract(u_)-.5);c*=mix(.85,(.6+.5*smoothstep(0.,.5,row))*(.8+.3*smoothstep(.05,.3,col_)),aa)*(.85+.3*hs(floor(vec2(u_,v_))*aa));}
 else if(m==0){float q=ns(vW.xz*3.+vW.y*2.),q2=ns(vW.xz*17.+vW.y*9.);c*=.84+.18*q+.1*q2;if(n.y>.9&&vW.y-vY>.2){vec2 j=abs(fract(vW.xz*2.5)-.5);c*=(.8+.3*ns(vW.xz*1.6+vS*20.))*mix(1.,.86,step(.475,max(j.x,j.y)));}}
 else if(m==7){float k=ns(vW.xz*9.+uT*.8)+ns(vW.zx*13.-uT);c*=.75+.3*k;sp=.6;}
 else if(m==8){float a=ns(vW.xz*.35),b=ns(vW.xz*2.3+9.),d=ns(vW.xz*14.);float nr=clamp(1.-dist/55.,0.,1.),bl=ns(vW.xz*vec2(38.,31.))*ns(vW.zx*27.);c*=.55+.35*a+.28*b+mix(.12,.28*d+.5*bl-.06,nr);c=mix(c,c*vec3(1.5,1.18,.75),smoothstep(.5,.85,ns(vW.xz*.6+31.))*.55);}
 else if(m==12){float a=ns(vW.xz*.9),b=ns(vW.xz*4.);c*=.6+.5*a+.3*b;}
 else if(m==9){float g1=ns(vW.xz*55.),g2=ns(vW.xz*1.7),g3=ns(vW.xz*7.);c*=.72+.2*g1+.16*g2+.12*g3;c*=1.-.28*smoothstep(.72,.8,ns(vW.xz*2.6+14.));}
 float sh=shade(vW,n),nl=max(dot(n,uSun),0.);if(m==5)nl=nl*.75+.2;
 float ao=mix(.6,1.,smoothstep(-.05,.75,vW.y-vY));if(n.y>.8)ao=mix(ao,1.,.75);
 float cl=.86+.14*smoothstep(.3,.6,ns(vW.xz*.045+uT*.012));
 vec3 L=uSunC*nl*sh*cl+mix(uGndC,uSkyC,n.y*.5+.5)*ao;
 vec3 o=c*L+em*(.65+.35*ao);vec3 H=normalize(uSun+V);o+=uSunC*sh*sp*(pow(max(dot(n,H),0.),90.)*1.3);
 // 夜は通りの明かりが壁の下をうっすら照らす
 o+=c*vec3(1.,.6,.28)*uNight*.28*exp(-max(vW.y-vY,0.)*3.)*step(m==8||m==12?1.:0.,.5);
 o=fogIt(o,vW);O=vec4(tone(o),1);if(uGhost>0.){O.rgb=mix(O.rgb,uGhost>1.5?vec3(.95,.2,.15):vec3(.35,.8,1.),.35);O.a=.72;}}`;
  const FSH = `#version 300 es
precision highp float;in vec3 vW;in vec2 vU;flat in float vM,vS,vCut;void main(){if(vW.y>vCut)discard;if(int(vM+.1)==10&&fract(vU.x*4.)<.5)discard;}`;
  const WVS = `#version 300 es
layout(location=0)in vec2 P;uniform mat4 uVP;out vec3 vW;void main(){vW=vec3(P.x*2400.-1200.,-.03,P.y*2400.-1200.);gl_Position=uVP*vec4(vW,1);}`;
  const WFS = `#version 300 es
precision highp float;in vec3 vW;out vec4 O;uniform sampler2D uH;uniform vec4 uHB;${LIGHT}
void main(){vec2 huv=(vW.xz-uHB.xy)/uHB.zw;float h=texture(uH,clamp(huv,.002,.998)).r*3.-2.;if(huv.y>1.)h=-2.;float d=clamp(-.03-h,0.,2.);vec2 p=vW.xz;float dist=length(uEye-vW);
 float fl=1./(1.+dist*.02);vec2 g=vec2(0);float A=.5,F=1.6;for(int i=0;i<3;i++){float e=.08;vec2 q=p*F+vec2(uT*.35,-uT*.28)*(1.+float(i)*.5);float a=ns(q);g+=A*vec2(ns(q+vec2(e,0))-a,ns(q+vec2(0,e))-a)/e;A*=.55;F*=2.1;}
 vec3 n=normalize(vec3(-g.x*.24*fl,1.,-g.y*.24*fl)),V=normalize(uEye-vW);
 vec3 sh=vec3(.07,.34,.34),md=vec3(.012,.15,.24),dp=vec3(.005,.06,.135);vec3 c=mix(sh,md,smoothstep(0.,.75,d));c=mix(c,dp,smoothstep(.7,1.75,d));c*=.85+.3*ns(p*.11+uT*.02);
 float s=shade(vW,vec3(0,1,0));vec3 o=c*(uSunC*max(uSun.y,0.)*(.45+.55*s)+uSkyC*.85);float fr=.03+.75*pow(1.-max(dot(n,V),0.),4.);o=mix(o,sky(reflect(-V,n)),fr);
 vec3 H=normalize(uSun+V);o+=uSunC*s*pow(max(dot(n,H),0.),260.)*1.6;
 float wv=sin(d*26.-uT*1.1+ns(p*1.3)*5.);float fo=smoothstep(.2,.0,d)*(.35+.65*smoothstep(.2,.9,wv))*smoothstep(.25,.6,ns(p*3.+uT*.2)+.2);o=mix(o,(uSunC*.5+uSkyC)*.75,fo*.8);
 O=vec4(tone(fogIt(o,vW)),smoothstep(0.,.09,d)*.97);}`;
  const DVS = `#version 300 es
layout(location=0)in vec2 P;layout(location=1)in vec4 A;layout(location=2)in vec4 B;layout(location=3)in vec4 C;uniform mat4 uVP;uniform vec3 uR,uU;out vec2 vP;out vec4 vC;flat out float vK;flat out vec2 vZ;
void main(){vP=P*2.-1.;vC=C;vK=B.z;vZ=B.xy;vec3 w;if(B.z>2.5&&B.z<4.5)w=A.xyz+uR*vP.x*B.x+uU*vP.y*B.y;else{float c=cos(A.w),s=sin(A.w);vec2 q=vP*B.xy;w=A.xyz+vec3(q.x*c+q.y*s,0,-q.x*s+q.y*c);}gl_Position=uVP*vec4(w,1);}`;
  // B.z の種類 0:四角のしるし 1:明かりの円 2:範囲の輪 3:けむり 4:光の玉
  const DFS = `#version 300 es
precision highp float;in vec2 vP;in vec4 vC;flat in float vK;flat in vec2 vZ;out vec4 O;void main(){float r=length(vP),a;if(vK<.5){vec2 e=(1.-abs(vP))*vZ;a=min(e.x,e.y)<.07?1.:.42;}else if(vK<1.5)a=pow(max(1.-r,0.),1.7);else if(vK<2.5){float e=(1.-r)*vZ.x;a=e<0.?0.:e<.1?1.:.1;}else if(vK<3.5)a=smoothstep(1.,.2,r)*.8;else a=pow(max(1.-r,0.),2.);
 if(a<.004)discard;O=vec4(vC.rgb,vC.a*a);}`;
  function prog(v, f) { const p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u }; }
  function model(key, mesh) { const old = models[key], d = mesh.data ? mesh.data() : mesh; let m = old;
    if (!m) { m = models[key] = { vao: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer(), inst: [], n: 0, dirty: true }; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 1, 36], [4, 2, 40]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 48, o); });
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ib); [5, 6, 7].forEach((l, i) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(l, 1); }); gl.bindVertexArray(null); }
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); m.src = d; m.count = d.length / 12; let h = 0; for (let i = 1; i < d.length; i += 12) if (d[i] > h) h = d[i]; m.h = h; { let r = 0; for (let i = 0; i < d.length; i += 12) r = Math.max(r, d[i] * d[i] + d[i + 1] * d[i + 1] + d[i + 2] * d[i + 2]); m.rad = Math.sqrt(r); } return m; }
  const one = (key, mesh) => { const m = model(key, mesh); m.inst = []; put(key, 0, 0, 0, 0); return m; };
  function put(key, x, y, z, rot = 0, s = 1, seed = 0, tint = [1, 1, 1], cut = 999) { const m = models[key]; if (!m) throw Error('形がない: ' + key); const t = s.length ? s : [s, s, s]; m.inst.push(x, y, z, rot, t[0], t[1], t[2], seed, tint[0], tint[1], tint[2], cut); m.dirty = true; }
  const clear = f => { for (const k in models) if (f(k)) { models[k].inst.length = 0; models[k].dirty = true; } };


  // ───── 地図のかたまり（1点28バイト）。画面の外は描かない
  const chunks = [], trees = []; let planes;
  function chunk(buf, idx, c, r, o = {}) { const vao = gl.createVertexArray(), vb = gl.createBuffer(), eb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    [[0, 3, gl.FLOAT, 0, 0], [1, 3, gl.BYTE, 1, 12], [2, 3, gl.UNSIGNED_BYTE, 1, 16], [9, 1, gl.UNSIGNED_BYTE, 1, 19], [3, 1, gl.UNSIGNED_BYTE, 0, 20], [4, 2, gl.UNSIGNED_BYTE, 0, 21], [8, 1, gl.SHORT, 0, 24]].forEach(([l, n, t, z, p]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, !!z, 28, p); }); gl.bindVertexArray(null); const k = { vao, eb, full: eb, n: idx.length, c, r, ...o, show(a) { if (k.eb === eb) k.eb = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, k.eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); k.n = a.length; } }; if (o.dyn) k.n = 0; chunks.push(k); return k; }
  const rise = []; // 建設中：{k, f, n, lo, t}。屋根ごと、低い形から伸ばして描く
  // 木のかたまり：形は共通で、置き場所だけ別に持つ。遠いときは数をへらして大きく描く
  function grove(key, inst, c, r) { const m = models[key], vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 1, 36], [4, 2, 40]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 48, o); }); const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(inst), gl.STATIC_DRAW); [5, 6, 7].forEach((l, i) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(l, 1); }); gl.bindVertexArray(null); trees.push({ vao, n: inst.length / 12, v: m.count, c, r }); }
  const setPlanes = m => { planes = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([i, s]) => { const p = [0, 1, 2, 3].map(k => m[k * 4 + 3] + s * m[k * 4 + i]), l = Math.hypot(p[0], p[1], p[2]); return p.map(v => v / l); }); }, seen = (c, r) => planes.every(p => p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] > -r);
  function drawMap(u, eye, shadow, tgt, R) { if (!planes) return; gl.vertexAttrib4f(5, 0, 0, 0, 0); gl.vertexAttrib4f(6, 1, 1, 1, 0); gl.vertexAttrib4f(7, 1, 1, 1, 999); gl.uniform1f(u.uS, 1); let tri = 0; const far = (c, r) => Math.hypot(c[0] - tgt[0], c[2] - tgt[2]) > R * 1.3 + r;
    for (const k of chunks) { if (!k.n) continue; if (shadow ? k.flat || far(k.c, k.r) : !seen(k.c, k.r)) continue; if (k.max && Math.hypot(k.c[0] - eye[0], k.c[1] - eye[1], k.c[2] - eye[2]) > k.max + k.r) continue; gl.bindVertexArray(k.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, k.eb); gl.drawElements(gl.TRIANGLES, k.n, gl.UNSIGNED_INT, 0); tri += k.n / 3; }
    for (const q of rise) { const s = Math.min(1, Math.max(.04, q.t * (2 - q.t))); gl.vertexAttrib4f(5, 0, q.lo * (1 - s), 0, 0); gl.vertexAttrib4f(6, 1, s, 1, 0); gl.bindVertexArray(q.k.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, q.k.full); gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_INT, q.f * 4); } gl.vertexAttrib4f(5, 0, 0, 0, 0); gl.vertexAttrib4f(6, 1, 1, 1, 0);
    for (const k of trees) { if (shadow ? far(k.c, k.r) : !seen(k.c, k.r)) continue; const d = Math.hypot(k.c[0] - eye[0], k.c[1] - eye[1], k.c[2] - eye[2]), L = d < 55 ? 1 : d < 130 ? .6 : d < 260 ? .33 : d < 480 ? .14 : 0, n = Math.ceil(k.n * L * (SC.low ? .5 : 1)); if (!L || (shadow && d > 200)) continue; gl.uniform1f(u.uS, L === 1 ? 1 : L === .6 ? 1.25 : L === .33 ? 1.6 : 2.3); gl.bindVertexArray(k.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, k.v, n); tri += n * k.v / 3; } gl.uniform1f(u.uS, 1); if (!shadow) env.tri = tri; }
  // 空
  const SFS = `#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform vec3 uF,uR,uU;${LIGHT}
void main(){vec2 q=v*2.-1.;vec3 r=normalize(uF+uR*q.x+uU*q.y);vec3 c=sky(r);c=mix(c,uSkyC*vec3(1.1,1.35,1.75),smoothstep(.02,.5,r.y)*.8*(1.-uNight));float s=max(dot(r,uSun),0.);c+=uSunC*(pow(s,900.)*3.+pow(s,12.)*.1)*(1.-uNight);if(r.y>.02){vec2 p=r.xz/(r.y+.12)*1.4+uT*.004;float n=ns(p)*.5+ns(p*2.3)*.28+ns(p*5.1)*.15+ns(p*11.)*.07;c=mix(c,uSunC*.42+uSkyC*.75,smoothstep(.5,.78,n)*smoothstep(.02,.25,r.y)*.75);if(uNight>.5){vec2 t=r.xz/(r.y+.4)*90.;c+=step(.997,hs(floor(t)))*vec3(.7)*(uNight-.5)*smoothstep(.1,.5,r.y);}}O=vec4(tone(c),1);}`;
  function drawAll(skip) { for (const k in models) { const m = models[k]; if (m.dirty) { gl.bindBuffer(gl.ARRAY_BUFFER, m.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.inst), gl.DYNAMIC_DRAW); m.n = m.inst.length / 12; m.dirty = false; } if (!m.n || (skip && skip(k))) continue; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, m.n); } }
  function init(canvas) { cv = canvas; gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return false;
    pMain = prog(VS(), FS); pShadow = prog(VS(), FSH); pWater = prog(WVS, WFS); pDecal = prog(DVS, DFS); pSky = prog(QVS, SFS); pAO = prog(QVS, AFS); pBl = prog(QVS, BFS); pFin = prog(QVS, CFS);
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(a => gl.texParameteri(gl.TEXTURE_2D, ...a));
    shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    { const a = new Uint8Array(65536); for (let i = 0; i < 65536; i++) a[i] = SC.U.hash(i & 255, i >> 8) * 255; const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, a); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0); }
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const q = () => { gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); };
    quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao); q(); decalVao = gl.createVertexArray(); gl.bindVertexArray(decalVao); q(); decalBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, decalBuf);
    [1, 2, 3].forEach((l, i) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(l, 1); }); gl.bindVertexArray(null); return true; }
  // 画面全体の仕上げ：すき間の影（AO）、光のにじみ、色の調整
  const QVS = `#version 300 es
layout(location=0)in vec2 P;out vec2 v;void main(){v=P;gl_Position=vec4(P*2.-1.,0,1);}`;
  const AFS = `#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform highp sampler2D uD;uniform vec4 uP;uniform vec2 uS;
vec3 at(vec2 u){float d=texture(uD,u).r*2.-1.;float z=2.*uP.x*uP.y/(uP.y+uP.x-d*(uP.y-uP.x));return vec3((u*2.-1.)*uP.zw*z,-z);}
void main(){vec3 p=at(v);if(-p.z>uP.y*.8){O=vec4(1);return;}vec2 e=1./uS;vec3 a=at(v+vec2(e.x,0))-p,b=p-at(v-vec2(e.x,0)),c=at(v+vec2(0,e.y))-p,d=p-at(v-vec2(0,e.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
 float r=1.15,pr=r/(-p.z*uP.w*2.),rn=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283,o=0.;pr=min(pr,.12);
 for(int i=0;i<10;i++){float k=(float(i)+.6)/10.,t=rn+float(i)*2.4;vec2 u=v+vec2(cos(t)*uS.y/uS.x,sin(t))*pr*k;vec3 q=at(u)-p;float l=dot(q,q);o+=max(dot(q,n)-.012+p.z*.0006,0.)/(l+.03)*smoothstep(r*r*2.,0.,l);}
 O=vec4(clamp(1.-o*.235,0.,1.));}`;
  const BFS = `#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC;uniform vec2 uS;uniform float uB,uM;void main(){vec3 s=vec3(0);float w=0.;if(uM<.5){for(int i=0;i<4;i++)for(int j=0;j<4;j++)s+=texture(uC,v+(vec2(i,j)-1.5)/uS).rgb;O=vec4(s/16.,1);return;}for(int i=-5;i<=5;i++){float g=exp(-float(i*i)/11.);vec3 c=texture(uC,v+(uM<1.5?vec2(i,0):vec2(0,i))*1.4/uS).rgb;s+=(uM<1.5?max(c-uB,0.)*1.6:c)*g;w+=g;}O=vec4(s/w,1);}`;
  const CFS = `#version 300 es
precision highp float;in vec2 v;out vec4 O;uniform sampler2D uC,uA,uG;uniform float uN,uW;void main(){vec3 c=texture(uC,v).rgb;float a=texture(uA,v).r;c*=mix(vec3(.16,.2,.3),vec3(1),mix(1.,a,uW));vec3 g=texture(uG,v).rgb;c+=g*mix(.16,.75,uN);
 float l=dot(c,vec3(.3,.59,.11));c=mix(c,c*c*(3.-2.*c),.28);c*=mix(vec3(.97,1.,1.06),vec3(1.05,1.01,.94),smoothstep(.1,.75,l));vec2 q=v-.5;c*=1.-dot(q,q)*.42;O=vec4(c,1);}`;
  let post = null, pAO, pBl, pFin, pSky;
  function targets(w, h) { if (post && post.w === w && post.h === h) return post; if (post) { post.tex.forEach(t => gl.deleteTexture(t)); post.fb.forEach(f => gl.deleteFramebuffer(f)); post.rb.forEach(r => gl.deleteRenderbuffer(r)); } const o = post = { w, h, tex: [], fb: [], rb: [] };
    const tex = (f, a, b, lin) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, a, b); const q = lin ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, q); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, q); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); o.tex.push(t); return t; }, fbo = () => { const f = gl.createFramebuffer(); o.fb.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f); return f; }, with_ = (t, d) => { const f = fbo(); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (d) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); return f; };
    o.ms = fbo(); [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([f, a]) => { const r = gl.createRenderbuffer(); o.rb.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r); });
    o.c = tex(gl.RGBA8, w, h, 1); o.d = tex(gl.DEPTH_COMPONENT24, w, h); o.rs = with_(o.c, o.d); const a = w >> 1, b = h >> 1, p = w >> 2, q = h >> 2; o.half = [a, b]; o.q = [p, q]; o.a = tex(gl.RGBA8, a, b, 1); o.af = with_(o.a); o.a2 = tex(gl.RGBA8, a, b, 1); o.a2f = with_(o.a2); o.g = tex(gl.RGBA8, p, q, 1); o.gf = with_(o.g); o.g2 = tex(gl.RGBA8, p, q, 1); o.g2f = with_(o.g2); return o; }
  function finish(cam, n, f) { const o = post, W = o.w, H = o.h; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, o.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, o.rs); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(quadVao);
    const t = Math.tan(cam.fov / 2), run = (P, fb, w, h, tx, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.useProgram(P.p); tx.forEach(([u, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(P.u[u], i); }); set(P.u); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    if (!SC.low) { run(pAO, o.af, ...o.half, [['uD', o.d]], u => { gl.uniform4f(u.uP, n, f, t * W / H, t); gl.uniform2f(u.uS, ...o.half); }); run(pBl, o.a2f, ...o.half, [['uC', o.a]], u => { gl.uniform2f(u.uS, ...o.half); gl.uniform1f(u.uM, 0); }); }
    run(pBl, o.gf, ...o.q, [['uC', o.c]], u => { gl.uniform2f(u.uS, ...o.q); gl.uniform1f(u.uM, 1); gl.uniform1f(u.uB, lerp(.82, .5, env.night)); }); run(pBl, o.g2f, ...o.q, [['uC', o.g]], u => { gl.uniform2f(u.uS, ...o.q); gl.uniform1f(u.uM, 2); });
    run(pFin, null, W, H, [['uC', o.c], ['uA', o.a2], ['uG', o.g2]], u => { gl.uniform1f(u.uN, env.night); gl.uniform1f(u.uW, SC.low ? 0 : .95 - env.night * .3); }); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.enable(gl.DEPTH_TEST); }
  function heights(fn, x0, z0, w, d, n) { const a = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = clamp((fn(x0 + (i + .5) / n * w, z0 + (j + .5) / n * d) + 2) / 3 * 255, 0, 255);
    hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, a);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(b => gl.texParameteri(gl.TEXTURE_2D, ...b)); env.hb = [x0, z0, w, d]; }
  const env = { hb: [0, 0, 1, 1], t: 0, hz: 260000 };
  // 時刻 0〜24 から光を決める
  function light(tod) { const day = smooth(5, 7.2, tod) * (1 - smooth(17.2, 19.3, tod)), dusk = Math.max(0, 1 - Math.abs(tod - 17.7) / 1.9) + Math.max(0, 1 - Math.abs(tod - 6.2) / 1.6), k = Math.min(1, dusk), mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
    const a = day > .04 ? lerp(-1.15, 1.15, clamp((tod - 5) / 14, 0, 1)) : .5; env.sun = norm([-Math.sin(a) * .95 - .12, .4 + Math.cos(a) * .5, .66]);
    env.sunC = mix3(mix3([.16, .23, .46], [3.5, 2.95, 2.2], day), [2.5, 1.35, .62], k * .75 * Math.max(day, .35)); env.skyC = mix3(mix3([.055, .085, .2], [.36, .5, .78], day), [.52, .46, .66], k * .55); env.gndC = mix3([.03, .035, .07], [.26, .27, .2], day);
    env.fog = mix3(mix3([.02, .035, .09], [.42, .56, .74], day), [.85, .5, .35], k * .65); env.night = 1 - smooth(5.4, 6.8, tod) * (1 - smooth(17.3, 18.8, tod)); }
  function setU(P, vp) { const u = P.u; gl.useProgram(P.p); gl.uniformMatrix4fv(u.uVP, false, vp); if (u.uSun) { gl.uniform3fv(u.uSun, env.sun); gl.uniform3fv(u.uSunC, env.sunC); gl.uniform3fv(u.uSkyC, env.skyC); gl.uniform3fv(u.uGndC, env.gndC); gl.uniform3fv(u.uEye, env.eye); gl.uniform3fv(u.uFog, env.fog); gl.uniform1f(u.uNight, env.night); gl.uniformMatrix4fv(u.uShM, false, env.shM); gl.uniform1i(u.uSh, 0); if (u.uNz) gl.uniform1i(u.uNz, 5); } if (u.uT) gl.uniform1f(u.uT, env.t); if (u.uGhost) gl.uniform1f(u.uGhost, 0); if (u.uHz) gl.uniform1f(u.uHz, env.hz); if (u.uS) gl.uniform1f(u.uS, 1); }
  function resize() { let r = Math.min(devicePixelRatio || 1, SC.low ? 1 : 1.75); const px = cv.clientWidth * cv.clientHeight; r = Math.min(r, Math.sqrt((SC.low ? 1.1e6 : 1.9e6) / Math.max(1, px))); const w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }
  const isGhost = k => k.startsWith('ghost'), isOver = k => isGhost(k) || k.startsWith('thumb');
  // cam: {eye,target,fov,dist}。decals: 12個ずつの数の列、glow: 足し算で光らせる分
  function frame(cam, t, tod, decals, glow, ghostBad, only) { env.t = t; light(tod); env.eye = cam.eye; const W = only ? only.w : cv.width, H = only ? only.h : cv.height;
    const R = only ? 4 : clamp(cam.dist * .95, 9, 120), st = R * 2 / SHADOW, c = cam.target, f = [Math.round(c[0] / st / 8) * st * 8, c[1], Math.round(c[2] / st / 8) * st * 8];
    const fresh = only || !env.shM || env.odd || Math.abs(R - env.shR) > R * .1; env.odd = !fresh || only; if (fresh) { env.shR = only ? -99 : R; env.shM = mul(ortho(R, 1, 400), look([f[0] + env.sun[0] * 200, f[1] + env.sun[1] * 200, f[2] + env.sun[2] * 200], f)); } const vp = mul(persp(cam.fov, W / H, only ? .5 : cam.near, cam.far), look(cam.eye, cam.target)); env.vp = vp; setPlanes(vp);
    const skip = only ? k => !only.keys.includes(k) : isOver;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
    if (fresh) { gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); gl.disable(gl.CULL_FACE); setU(pShadow, env.shM); drawAll(k => skip(k) || k === 'land' || k === 'man'); if (!only) drawMap(pShadow.u, cam.eye, true, f, R); gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, only ? null : targets(W, H).ms); gl.activeTexture(gl.TEXTURE0); gl.viewport(0, only ? cv.height - H : 0, W, H); const g = only ? only.bg : env.fog.map(v => Math.pow(v * .95, 1 / 2.2)); gl.clearColor(g[0], g[1], g[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!only) { const z = norm(SC.U.sub(cam.target, cam.eye)), x = norm(SC.U.cross(z, [0, 1, 0])), y = SC.U.cross(x, z), t = Math.tan(cam.fov / 2); gl.disable(gl.DEPTH_TEST); setU(pSky, vp); gl.uniform3fv(pSky.u.uF, z); gl.uniform3fv(pSky.u.uR, x.map(v => v * t * W / H)); gl.uniform3fv(pSky.u.uU, y.map(v => v * t)); gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.enable(gl.DEPTH_TEST); }
    gl.bindTexture(gl.TEXTURE_2D, shTex); setU(pMain, vp); drawAll(skip); if (only) return; drawMap(pMain.u, cam.eye, false, f, R);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); setU(pWater, vp); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.uniform1i(pWater.u.uH, 1); gl.uniform4fv(pWater.u.uHB, env.hb); gl.disable(gl.CULL_FACE); gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.activeTexture(gl.TEXTURE0);
    const v = look(cam.eye, cam.target); gl.useProgram(pDecal.p); gl.uniformMatrix4fv(pDecal.u.uVP, false, vp); gl.uniform3f(pDecal.u.uR, v[0], v[4], v[8]); gl.uniform3f(pDecal.u.uU, v[1], v[5], v[9]); gl.depthMask(false);
    const dr = a => { if (!a.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, decalBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW); gl.bindVertexArray(decalVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, a.length / 12); };
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); dr(decals); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); dr(glow); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); setU(pMain, vp); gl.uniform1f(pMain.u.uGhost, ghostBad ? 2 : 1); drawAll(k => !isGhost(k)); gl.disable(gl.BLEND); finish(cam, cam.near, cam.far); }
  function project(x, y, z) { const m = env.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5, .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5, w]; }
  SC.Gfx = { rise, chunk, grove, init, model, one, put, clear, heights, frame, project, resize, models, env, get gl() { return gl; } };
})();
