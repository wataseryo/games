/* こもれび村：3D の絵（WebGL2、外部の部品なし）。影・水・空・四季・夜の明かり・光のにじみ。 */
(function () {
  'use strict';
  var KM = globalThis.KM, U = KM.U, V = U.V, M = U.M, D = KM.D, W = KM.World, MD = KM.Models, BL = D.BLOCKS, OB = D.OBJS, SEA = W.SEA;
  var gl, P = {}, tiles = {}, texArr, chunks = [], regions = {}, meshes = {}, chars = {}, fbo = {}, SW = 2, SH = 2, SMS = 2048, quad, ptVao, ptBuf, ghostCache = {}, aniso;
  var MAXP = 1600;

  // ---------- シェーダー ----------
  var HEAD = `#version 300 es
precision highp float;precision highp sampler2DArray;precision highp sampler2DShadow;
`;
  var COMMON = `
uniform vec3 uEye,uSun,uSunC,uAmbT,uAmbB,uFog,uPl;uniform mat4 uSMat;uniform sampler2DShadow uSM;uniform float uNight,uT,uFogD,uRain,uSoft;uniform vec4 uSeason,uCut,uCutB,uGhost;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
void cutaway(vec3 P){
 if(uCut.w>.5&&P.x>uCutB.x-.03&&P.z>uCutB.y-.03&&P.x<uCutB.z+.03&&P.z<uCutB.w+.03){float lim=uCut.y+2.75;vec2 c=uEye.xz-.5*(uCutB.xy+uCutB.zw);c/=max(length(c),.01);
  if(P.x<uCutB.x+1.||P.x>uCutB.z-1.||P.z<uCutB.y+1.||P.z>uCutB.w-1.)lim=uCut.y+1.9;else if((c.y>.38&&P.z>uCutB.w-2.02)||(c.y<-.38&&P.z<uCutB.y+2.02)||(c.x>.38&&P.x>uCutB.z-2.02)||(c.x<-.38&&P.x<uCutB.x+2.02))lim=uCut.y+.55;if(P.y>lim)discard;}
 else if(uPl.y>0.&&P.y>uPl.y+1.04){vec3 d=uPl+vec3(0,.7,0)-uEye;float L=length(d);d/=L;vec3 v=P-uEye;float t=dot(v,d);if(t<L-.9){float r=length(v-d*t),R=min(1.5,(L-t)*.55);if(r<R){vec2 g=mod(floor(gl_FragCoord.xy),2.);float th=(g.x+g.y*2.)*.25;if(r<R*(.72+th*.28))discard;}}}
}
float shade(vec3 P,vec3 N){vec4 q=uSMat*vec4(P+N*.055,1.);vec3 s=q.xyz*.5+.5;if(s.x<.01||s.y<.01||s.x>.99||s.y>.99||s.z>1.)return 1.;
 float a=h2(gl_FragCoord.xy)*6.283,r=uSoft,o=0.;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));s.z-=.0009;
 o+=texture(uSM,vec3(s.xy+R*vec2(.94,.0)*r,s.z));o+=texture(uSM,vec3(s.xy+R*vec2(-.4,.75)*r,s.z));o+=texture(uSM,vec3(s.xy+R*vec2(-.35,-.8)*r,s.z));o+=texture(uSM,vec3(s.xy+R*vec2(.28,.42)*r,s.z));o+=texture(uSM,vec3(s.xy+R*vec2(-.1,-.25)*r,s.z));return o*.2;}
vec3 light(vec3 a,vec3 N,float sky,float blk,float ao,vec3 P){
 float nl=max(dot(N,uSun),0.),sh=nl>0.?shade(P,N):0.;float cl=.78+.22*smoothstep(.35,.6,ns(P.xz*.035+uT*.02));sh*=mix(cl,.8,uRain)*smoothstep(.2,.75,sky);
 float sk=mix(.20,1.,sky*sky);vec3 am=mix(uAmbB,uAmbT,N.y*.5+.5)*sk*ao;float b=blk*blk;
 return a*(am+uSunC*nl*sh+vec3(1.,.60,.27)*b*(1.1+uNight*1.1)*(1.-.8*(1.-uNight)*smoothstep(.5,1.,sky))*(.55+.45*ao)+(1.-sky)*vec3(.09,.075,.06)*ao);}
vec3 snow(vec3 a,vec3 N,vec3 P,float sky){float k=smoothstep(.45,.8,N.y+(ns(P.xz*2.3)-.5)*.35)*smoothstep(.75,.97,sky)*uSeason.w;return mix(a,vec3(.66,.72,.82),k*.93);}
vec3 fin(vec3 c,vec3 P){float d=length(P-uEye);c=mix(c,uFog,1.-exp(-pow(d*uFogD,1.6)));c*=1.16;c=c*(1.+c*.045)/(1.+c*.60);return pow(max(c,0.),vec3(1./2.05));}
`;
  var NORMS = 'vec3[10](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1),vec3(-.7071,.7071,0),vec3(.7071,.7071,0),vec3(0,.7071,-.7071),vec3(0,.7071,.7071))';
  var TVS = HEAD + `layout(location=0)in vec3 p;layout(location=1)in vec4 a;layout(location=2)in vec4 l;uniform mat4 uVP;uniform vec3 uBend;uniform vec3 uOff;out vec3 vP;flat out vec3 vN;flat out float vTile;out vec3 vL;
const vec3 NM[10]=` + NORMS + `;void main(){vP=p+uOff;vN=NM[int(a.x+.5)];vTile=a.y;vL=vec3(l.x/60.,l.y/60.,a.z/3.);vec2 bd=vP.xz-uBend.xy;gl_Position=uVP*vec4(vP-vec3(0,dot(bd,bd)*uBend.z,0),1.);}`;
  var TFS = HEAD + COMMON + `in vec3 vP;flat in vec3 vN;flat in float vTile;in vec3 vL;uniform sampler2DArray uTex;uniform vec3 uHole;out vec4 o;
void main(){cutaway(vP);if(!gl_FrontFacing&&uGhost.a<=0.){o=vec4(fin(vec3(.20,.135,.09)*(uAmbT+uSunC*.25+vec3(.25,.16,.08)*uNight),vP),1.);return;}vec3 N=vN;vec2 uv=abs(N.x)>.9?vec2(vP.z,vP.y):abs(N.z)>.9?vec2(vP.x,vP.y):abs(N.y)>.9?vP.xz:(abs(N.x)>.1?vec2(vP.z,vP.y*1.4142):vec2(vP.x,vP.y*1.4142));
 int t=int(vTile+.5);vec4 tx=texture(uTex,vec3(uv,vTile));vec3 a=pow(tx.rgb,vec3(2.2));float ao=mix(.42,1.,vL.z);
 if(t<2){float n=ns(vP.xz*.09)*.6+ns(vP.xz*.31)*.4;vec3 g=mix(vec3(.80,1.02,.78),vec3(1.22,1.10,.78),n);g=g*(uSeason.x*vec3(1.06,1.06,.95)+uSeason.y*vec3(.93,1.02,.82)+uSeason.z*vec3(1.42,1.02,.62)+uSeason.w*vec3(.95,.95,.95));float k=t==0?1.:tx.a;a*=mix(vec3(1.),g,k);}
 if(uRain>0.&&N.y>.5)a*=1.-.22*uRain*smoothstep(.8,1.,vL.x);
 a=snow(a,N,vP,vL.x);vec3 c=light(a,N,vL.x,vL.y,ao,vP);if(t>=` + '__GLOW__' + `)c+=a*(.35+uNight*1.2);
 o=vec4(fin(c,vP),1.);if(uGhost.a>0.){o=vec4(mix(o.rgb,uGhost.rgb,.35),uGhost.a);}}`;
  // 物。INST: まとめて描く / それ以外は行列で1つずつ（住民など）
  function ovs(inst, depth) {
    return HEAD + (inst ? '' : '') + `layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec4 c;` + (inst ? `layout(location=3)in vec4 ia;layout(location=4)in vec4 ib;` : `uniform mat4 uM;uniform vec4 uLt;`) + `
uniform mat4 uVP;uniform vec3 uBend;uniform float uT,uWind;out vec3 vP,vN,vC;out vec4 vI;flat out int vM;
void main(){int m=int(c.a+.5);vec3 q=p,N=n;vec4 I;` + (inst ? `I=vec4(ib.y,ib.z,ib.w,0.);float k=cos(ia.w),s=sin(ia.w);q*=ib.x;q=vec3(q.x*k+q.z*s,q.y,-q.x*s+q.z*k)+ia.xyz;N=vec3(n.x*k+n.z*s,n.y,-n.x*s+n.z*k);` : `I=vec4(uLt.xy,uLt.z,1.);vec4 w=uM*vec4(p,1.);q=w.xyz;N=normalize(mat3(uM)*n);`) + `
 if(m==1||m==9||m==6){float w=sin(uT*1.3+q.x*.5+q.z*.4)*.035*uWind*max(p.y-.8,0.);q.x+=w;q.z+=w*.6;q.x+=sin(uT*3.1+p.y*5.+q.x*3.)*.010*uWind;}
 if(m==5){float w=(sin(uT*2.1+q.x*1.1+q.z*.7)*.07+sin(uT*4.3+q.x*2.)*.02)*uWind*p.y;q.x+=w;q.z+=w*.5;}
 if(m==4){float f=p.y>.0?1.:0.;q.y+=sin(uT*9.+q.x*7.)*.03*f*smoothstep(.1,.5,p.y);}
 vP=q;vN=N;vC=c.rgb;vI=I;vM=m;vec2 bd=q.xz-uBend.xy;gl_Position=uVP*vec4(q-vec3(0,dot(bd,bd)*uBend.z,0),1.);}`;
  }
  var OFS = HEAD + COMMON + `in vec3 vP,vN,vC;in vec4 vI;flat in int vM;uniform vec3 uTa,uTb;uniform float uSelf;out vec4 o;
void main(){if(uSelf<.5)cutaway(vP);vec3 N=normalize(vN),a=pow(vC,vec3(2.2)),E=normalize(uEye-vP);float sky=vI.x,blk=vI.y,sd=vI.z;vec3 add=vec3(0.);
 if(vM==1){vec3 au=mix(vec3(.78,.20,.06),vec3(.90,.52,.08),fract(sd*7.3));if(fract(sd*3.7)>.72)au=vec3(.62,.46,.07);float y=dot(a,vec3(.4));a=mix(a,au*(.45+y*1.7),uSeason.z*.92);a=mix(a,a*vec3(1.10,1.12,.9),uSeason.x);a*=.88+.24*sd;}
 if(vM==1||vM==9)a=mix(a,vec3(.50,.56,.52)*(.35+dot(a,vec3(1.3))),uSeason.w*.5);
 if(vM==9){a=mix(a,mix(vec3(.16,.42,.10),vec3(.36,.62,.16),smoothstep(.5,.9,a.g)),uSeason.y);a=mix(a,vec3(.66,.22,.10)*(.6+a.g*.6),uSeason.z*.9);a=mix(a,vec3(.62,.5,.5),uSeason.w*.6);}
 if(vM==8||vM==5&&false){}
 if(vM==7)a=pow(uTa,vec3(2.2))*vC.r;if(vM==8&&vI.w>.5)a=pow(uTb,vec3(2.2))*vC.r;
 if(vM==8&&vI.w<.5){float y=a.g*1.8;a*=uSeason.x*vec3(1.06,1.06,.95)+uSeason.y*vec3(.95,1.03,.85)+uSeason.z*vec3(1.6,1.0,.6)+uSeason.w*vec3(1.2,1.2,1.4);}
 if(vM==10){float g=ns(vec2(vP.x*3.+vP.z*3.,vP.y*26.))*.5+ns(vec2(vP.x*22.+vP.z*22.,vP.y*3.))*.5;a*=.82+.36*g;}
 if(vM==11){float w=ns(vP.xz*5.+uT*.8)*.6+ns(vP.xz*11.-uT)*.4;a=mix(a*.7,vec3(.9,.98,1.),smoothstep(.55,.8,w)*.6);}
 if(vM==3){float f=pow(1.-max(dot(N,E),0.),3.);a=mix(vec3(.20,.34,.42),uAmbT,.35+.5*f);add+=vec3(1.,.62,.26)*smoothstep(.25,.75,blk)*uNight*1.5;}
 if(vI.w<.5&&vM!=3)a=snow(a,N,vP,sky);
 bool leaf=vM==1||vM==9||vM==6;float ao=1.;if(leaf)N=normalize(N+vec3(0,.25,0));if(vM==5||vM==8&&vI.w<.5)N=vec3(0,1,0);
 vec3 c=light(a,N,sky,blk,ao,vP);
 if(leaf||vM==5){float b=pow(max(dot(-E,uSun),0.),3.);c+=a*uSunC*b*.35*sky;}
 if(vM==7&&vI.w>.5||vM==8&&vI.w>.5){float r=pow(1.-max(dot(N,E),0.),3.);c+=a*r*(uAmbT+uSunC*.3)*.55;}
 if(vM==2)c=mix(c,a*2.1,.25+.75*uNight);if(vM==4)c=a*(1.5+uNight*.9);c+=add;
 o=vec4(fin(c,vP),1.);if(uGhost.a>0.)o=vec4(mix(o.rgb,uGhost.rgb,.35),uGhost.a);}`;
  var DFS = HEAD + `out vec4 o;void main(){o=vec4(1.);}`;
  var WVS = HEAD + `layout(location=0)in vec4 p;uniform mat4 uVP;uniform vec3 uBend;uniform float uT;out vec3 vP;out float vS;void main(){vP=p.xyz;vP.y+=sin(uT*1.1+p.x*.6+p.z*.4)*.025;vS=p.w;vec2 bd=vP.xz-uBend.xy;gl_Position=uVP*vec4(vP-vec3(0,dot(bd,bd)*uBend.z,0),1.);}`;
  var WFS = HEAD + COMMON + `in vec3 vP;in float vS;uniform vec3 uTop,uHor;out vec4 o;
void main(){cutaway(vP);vec2 q=vP.xz;float t=uT;vec2 g=vec2(ns(q*.9+vec2(t*.35,t*.1))-ns(q*.9+vec2(t*.35+.25,t*.1)),ns(q*.9+vec2(t*.1,t*.3))-ns(q*.9+vec2(t*.1,t*.3+.25)))*1.1+vec2(ns(q*2.7-t*.5)-ns(q*2.7-t*.5+.2),ns(q*2.7+t*.4)-ns(q*2.7+t*.4+.2))*.7;
 vec3 N=normalize(vec3(g.x,1.,g.y)),E=normalize(uEye-vP),R=reflect(-E,N);float f=.03+.97*pow(1.-max(dot(N,E),0.),4.5);
 vec3 day=mix(vec3(.02,.22,.34),vec3(.12,.58,.60),smoothstep(.0,.55,vS));float sh=shade(vP,vec3(0,1,0));vec3 c=day*(uAmbT*1.0+uSunC*.42*(.45+.55*sh));
 vec3 sk=mix(uHor,uTop,pow(max(R.y,0.),.6));c=mix(c,sk,clamp(f,0.,1.)*.8);c+=uSunC*pow(max(dot(R,uSun),0.),220.)*2.5*sh;
 float ca=abs(ns(q*1.3+t*.25)-ns(q*1.3-t*.22+7.));c+=vec3(.5,.75,.7)*smoothstep(.06,.0,ca)*.10*(uAmbT+uSunC*.4);
 float fo=smoothstep(.62,.98,vS+sin(t*1.2+q.x*.7+q.y*.9)*.09+(ns(q*3.1+t*.2)-.5)*.35);c=mix(c,vec3(.92,.98,1.)*(uAmbT+uSunC*.6),fo*.75);
 float ice=uSeason.w*smoothstep(.45,.55,vS+ns(q*.8)*.3);c=mix(c,vec3(.75,.86,.94)*(uAmbT+uSunC*.5),ice*.5);
 o=vec4(fin(c,vP),mix(mix(.80,.96,f)+fo*.1,1.,smoothstep(76.,92.,max(abs(vP.x-96.),abs(vP.z-96.)))));}`;
  var SVS = HEAD + `layout(location=0)in vec2 p;out vec2 v;void main(){v=p;gl_Position=vec4(p,.99999,1.);}`;
  var SFS = HEAD + COMMON + `in vec2 v;uniform vec3 uR,uU,uF,uTop,uHor,uSunV;uniform vec2 uK;uniform float uDip;out vec4 o;
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
void main(){vec3 d=normalize(uF+uR*v.x*uK.x+uU*v.y*uK.y);float y=(d.y+uDip)/(1.+uDip);vec3 c=mix(uHor,uTop,pow(clamp(y*1.25,0.,1.),.62));if(y<0.)c=mix(uHor,uFog*.9,smoothstep(0.,-.15,y));
 float s=max(dot(d,uSunV),0.);c+=uSunC*(pow(s,8.)*.12+pow(s,90.)*.35);c+=mix(vec3(1.,.95,.8),vec3(.8,.88,1.),uNight)*smoothstep(.9988,.9993,s)*2.2*(1.-uRain);
 if(uNight>.05&&y>0.){vec2 q=d.xz/(y+.35)*70.;float h=h2(floor(q));vec2 f=fract(q)-.5;c+=step(.975,h)*smoothstep(.28,.0,length(f))*(.5+.5*sin(uT*2.+h*90.))*uNight*smoothstep(.02,.25,y)*1.3*(1.-uRain);}
 if(y>.01){vec2 p=d.xz/(y+.22)*1.15;float n=fb(p+uT*.008),n2=fb(p+uSunV.xz*.16+uT*.008),k=smoothstep(mix(.50,.22,uRain),mix(.74,.5,uRain),n)*smoothstep(.0,.16,y);vec3 cl=uAmbT*1.15+uSunC*(.55+clamp((n-n2)*3.,-.35,.5))*mix(1.,.35,uRain);c=mix(c,cl,k*.88);}
 c*=mix(1.8,1.16,max(uNight,uRain));c=c*(1.+c*.045)/(1.+c*.60);o=vec4(pow(max(c,0.),vec3(1./2.05)),1.);}`;
  var PVS = HEAD + `layout(location=0)in vec2 q;layout(location=1)in vec4 a;layout(location=2)in vec4 c;uniform mat4 uVP;uniform vec3 uR,uU,uBend;out vec2 v;out vec4 k;flat out int t;void main(){v=q;k=c;float s=a.w;t=int(floor(s/10.));s-=float(t)*10.;vec3 up=t==2?vec3(0,1,0)*6.:uU;vec2 bd=a.xz-uBend.xy;gl_Position=uVP*vec4(a.xyz-vec3(0,dot(bd,bd)*uBend.z,0)+(uR*q.x+up*q.y)*s,1.);}`;
  // 粒の種類 0:まるい光 1:やわらかい煙・しぶき 2:雨 3:ハート 4:花びら・葉
  var PFS = HEAD + `in vec2 v;in vec4 k;flat in int t;out vec4 o;void main(){float r=dot(v,v),a;if(t==3){vec2 p=v*1.15;p.y=p.y*1.05+.15-abs(p.x)*.55*(1.-abs(p.x)*.35);a=smoothstep(.62,.5,dot(p,p));}else if(t==2)a=smoothstep(1.,.2,abs(v.x))*.5;else if(t==4){vec2 p=vec2(v.x+v.y,v.x-v.y)*.8;a=smoothstep(.75,.6,p.x*p.x+p.y*p.y*3.);}else if(t==1)a=smoothstep(1.,.1,r);else{a=1.-r;a*=a;}
 a*=k.a;if(a<.01||r>1.&&t!=2)discard;o=vec4(k.rgb*a,t==0?0.:a);}`;
  var BFS = HEAD + `in vec2 v;out vec4 o;uniform sampler2D uA,uB;uniform vec2 uD;uniform int uMode;uniform float uBl,uVg;void main(){vec2 p=v*.5+.5;
 if(uMode==0){vec3 c=(texture(uA,p+uD).rgb+texture(uA,p-uD).rgb+texture(uA,p+vec2(uD.x,-uD.y)).rgb+texture(uA,p+vec2(-uD.x,uD.y)).rgb)*.25;float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(uBl,1.02,l),1.);}
 else if(uMode==1){vec3 c=texture(uA,p).rgb*.227;float w[4]=float[4](.194,.121,.054,.016);for(int i=0;i<4;i++){vec2 d=uD*float(i+1);c+=(texture(uA,p+d).rgb+texture(uA,p-d).rgb)*w[i];}o=vec4(c,1.);}
 else{vec3 c=texture(uA,p).rgb+texture(uB,p).rgb*.8;c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.13);c*=1.-uVg*dot(v,v)*.16;o=vec4(c,1.);}}`;

  function program(vs, fs) {
    var p = gl.createProgram();[[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (a) { var s = gl.createShader(a[0]); gl.shaderSource(s, a[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + a[1].split('\n').slice(0, 4).join('|').slice(0, 200)); gl.attachShader(p, s); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); } return { p: p, u: u };
  }

  // ---------- ブロックの絵（64×64 を計算で描く） ----------
  function paintTiles() {
    var S = 64, list = [], names = [];
    function pn(x, y, n, s) { var X = x / S * n, Y = y / S * n, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); function h(a, b) { return U.hash((a % n + n) % n, (b % n + n) % n, s); } return U.lerp(U.lerp(h(i, j), h(i + 1, j), f), U.lerp(h(i, j + 1), h(i + 1, j + 1), f), g); }
    function fb(x, y, n, s) { return pn(x, y, n, s) * .5 + pn(x, y, n * 2, s + 1) * .3 + pn(x, y, n * 4, s + 2) * .2; }
    function sh(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; } var H = MD.hex;
    function tile(n, f) { names.push(n); tiles[n] = list.length; var d = new Uint8Array(S * S * 4); for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var c = f(x, y), i = (y * S + x) * 4; d[i] = U.clamp(c[0] * 255, 0, 255); d[i + 1] = U.clamp(c[1] * 255, 0, 255); d[i + 2] = U.clamp(c[2] * 255, 0, 255); d[i + 3] = c[3] === undefined ? 255 : c[3] * 255; } list.push(d); }
    function edge(x, y, w, h, b) { var u = x % w, v = y % h; return Math.min(u, v, w - 1 - u, h - 1 - v) < b; }
    var G = H('#86b85a'), DI = H('#9a6f4b');
    tile('grassTop', function (x, y) { var k = .86 + fb(x, y, 8, 1) * .26; if (pn(x, y, 32, 5) > .8) k *= 1.07; return sh(G, k); });
    tile('grassSide', function (x, y) { var t = S - 1 - y, d = 13 + pn(x, 0, 16, 7) * 11; var dr = sh(DI, .8 + fb(x, y, 8, 3) * .4); if (t < d) return sh(G, t > d - 3 ? .74 : .84 + fb(x, y, 8, 1) * .24).concat(1); return dr.concat(0); });
    tile('dirt', function (x, y) { var k = .78 + fb(x, y, 8, 3) * .42; if (pn(x, y, 16, 4) > .84) k *= 1.16; return sh(DI, k); });
    tile('stone', function (x, y) { var k = .74 + fb(x, y, 4, 11) * .5, c = pn(x + pn(x, y, 4, 12) * 18, y, 4, 13); if (Math.abs(c - .5) < .022) k *= .78; return sh(H('#a5a5a0'), k); });
    tile('sand', function (x, y) { return sh(H('#eed9a6'), .91 + fb(x, y, 8, 15) * .15 + (pn(x, y, 32, 16) > .86 ? -.07 : 0)); });
    tile('clay', function (x, y) { return sh(H('#b98a6a'), .86 + pn(x, y, 4, 18) * .18 + Math.sin(y * .39 + pn(x, y, 4, 19) * 5) * .04); });
    tile('ore', function (x, y) { var k = .72 + fb(x, y, 4, 11) * .45; var s = pn(x, y, 8, 22); if (s > .70) return sh(H('#f0a878'), .9 + pn(x, y, 16, 23) * .35); return sh(H('#8f949c'), k); });
    tile('bedrock', function (x, y) { return sh(H('#5d5a60'), .6 + fb(x, y, 8, 25) * .7); });
    function planks(c) { return function (x, y) { var r = Math.floor(y / 16), o = (r % 2) * 32 + r * 11, e = y % 16, v = (x + o) % 64, k = .88 + U.hash(r, Math.floor((x + o) / 64), 31) * .14; k *= .92 + pn(x, y * 1, 4, 33 + r) * .10 + Math.sin(x * .18 + pn(x, y, 4, 34) * 9 + r * 2) * .025; if (e < 1 || v < 1) k *= .66; else if (e === 15 || e === 1) k *= 1.06; if ((v === 4 || v === 60) && (e === 4 || e === 11)) k *= .7; return sh(c, k); }; }
    tile('plank', planks(H('#d0a06a'))); tile('plankDark', planks(H('#96633f')));
    tile('logSide', function (x, y) { var e = (x + 0) % 32, r = e / 31 * 2 - 1, k = .62 + Math.sqrt(1 - r * r) * .46; k *= .88 + pn(x, y, 16, 37) * .12 + (pn(x * 1, y, 8, 38) > .74 ? -.12 : 0); return sh(H('#a1714a'), k); });
    tile('logTop', function (x, y) { var d = Math.hypot(x - 31.5, y - 31.5); if (d > 30) return sh(H('#7a5237'), .9); return sh(H('#d9ae78'), .92 + Math.sin(d * .95 + pn(x, y, 4, 40) * 2) * .09); });
    function plaster(c) { return function (x, y) { return sh(c, .945 + fb(x, y, 8, 42) * .09); }; }
    tile('plaster', plaster(H('#f7f0e2'))); tile('plasterY', plaster(H('#f6dd9c'))); tile('plasterB', plaster(H('#b4d6e6'))); tile('plasterP', plaster(H('#f5c6cd'))); tile('plasterG', plaster(H('#c0dba2')));
    function bricks(c, mort, w, h, va) { return function (x, y) { var r = Math.floor(y / h), o = (r % 2) * w / 2, b = Math.floor((x + o) / w) % (64 / w), u = (x + o) % w, v = y % h; if (u < 2 || v < 2) return sh(mort, .92 + pn(x, y, 16, 44) * .12); var k = 1 - va / 2 + U.hash(r, b, 45) * va + pn(x, y, 16, 46) * .1; if (v === h - 1 || u === 2) k *= 1.08; if (v === 2 || u === w - 1) k *= .88; return sh(c, k); }; }
    tile('stoneBrick', bricks(H('#aeb0ab'), H('#85867f'), 32, 16, .16)); tile('redBrick', bricks(H('#c5694e'), H('#e2cdb4'), 16, 8, .26));
    tile('thatch', function (x, y) { var k = .78 + pn(x, y, 32, 48) * .22 + pn(x, y * .3, 16, 49) * .2, r = y % 21; if (r < 3) k *= .70; return sh(H('#e0bd6c'), k); });
    function roof(c) { return function (x, y) { var r = Math.floor(y / 12.8), v = y - r * 12.8, u = (x + (r % 2) * 8) % 16, d = Math.abs(u - 8) / 8, b = Math.floor((x + (r % 2) * 8) / 16) % 4, k = .9 + U.hash(r, b, 51) * .16; if (v < 1.5 + d * d * 3.5) k *= .62; else if (v < 4 + d * 2) k *= 1.08; if (u < 1) k *= .78; return sh(c, k * (.95 + pn(x, y, 16, 52) * .08)); }; }
    tile('roofR', roof(H('#d96a50'))); tile('roofB', roof(H('#5f8fbf'))); tile('roofG', roof(H('#6ba576')));
    tile('cobble', function (x, y) { var best = 9, sec = 9, id = 0, X = x / 16, Y = y / 16; for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var a = Math.floor(X) + i, b = Math.floor(Y) + j, A = (a + 4) % 4, Bb = (b + 4) % 4, d = Math.hypot(a + .2 + U.hash(A, Bb, 55) * .6 - X, b + .2 + U.hash(A, Bb, 56) * .6 - Y); if (d < best) { sec = best; best = d; id = A + Bb * 4; } else if (d < sec) sec = d; } var g = sec - best; if (g < .09) return sh(H('#9c8c70'), .82 + pn(x, y, 16, 57) * .15); return sh(H('#c3beb2'), (.82 + U.hash(id, 1, 58) * .24) * (g < .18 ? .9 : 1) * (.95 + pn(x, y, 16, 59) * .1)); });
    tile('dirtPath', function (x, y) { var k = .9 + fb(x, y, 8, 61) * .2; if (pn(x, y, 16, 62) > .82) k *= 1.12; return sh(H('#cda878'), k); });
    tile('tile', function (x, y) { return edge(x, y, 32, 32, 1) ? H('#c5cfd0') : sh(H('#f2f5f2'), .97 + U.hash(x >> 5, y >> 5, 64) * .04); });
    tile('checker', function (x, y) { var k = ((x >> 5) + (y >> 5)) % 2; return edge(x, y, 32, 32, 1) ? H('#b6a78e') : sh(k ? H('#f4ead2') : H('#d9826a'), .96 + pn(x, y, 16, 65) * .06); });
    tile('hedge', function (x, y) { var k = .62 + pn(x, y, 16, 67) * .5 + pn(x, y, 32, 68) * .25; if (pn(x, y, 32, 69) > .93) return H('#fff3f5'); return sh(H('#5f9f48'), k); });
    tile('farmland', function (x, y) { return sh(H('#8a5b3c'), .70 + (Math.sin(x / 64 * Math.PI * 8) * .5 + .5) * .28 + fb(x, y, 8, 71) * .18); });
    tile('moss', function (x, y) { var c = bricks(H('#a3a79c'), H('#7d8076'), 32, 16, .16)(x, y); var m = fb(x, y, 4, 73); return m > .52 ? sh(H('#7fa65a'), .8 + pn(x, y, 16, 74) * .35) : c; });
    tile('brickPath', function (x, y) { var a = (x >> 4) + (y >> 4) & 1, u = a ? x % 16 : y % 16, v = a ? y % 8 : x % 8; if (v < 1 || u < 1) return H('#d8c3a2'); return sh(H('#cf8463'), .88 + U.hash(x >> (a ? 4 : 3), y >> (a ? 3 : 4), 76) * .2 + pn(x, y, 16, 77) * .06); });
    tile('snowTop', function (x, y) { var k = .93 + fb(x, y, 8, 81) * .12; return [.80 * k, .845 * k, .92 * k]; }); tile('snowSide', function (x, y) { var t = S - 1 - y, d = 15 + pn(x, 0, 12, 83) * 13; return t < d ? (t > d - 3 ? [.74, .80, .90] : [.89, .93, .99]) : sh(DI, .8 + fb(x, y, 8, 3) * .4); });
    tile('redrock', function (x, y) { var v = y + pn(x, y, 8, 85) * 7, l = .84 + pn(0, v, 9, 86) * .30; return sh(H('#c9744a'), l * (.93 + fb(x, y, 16, 87) * .16)); }); tile('sandBrick', bricks(H('#e6cd96'), H('#bfa069'), 32, 16, .12));
    tile('glow', function (x, y) { return edge(x, y, 64, 64, 4) ? H('#8a6a3a') : sh(H('#ffd97e'), .85 + fb(x, y, 4, 79) * .3); });
    var RB = ['#ff9a9e', '#ffc48a', '#fff0a0', '#b4ecb0', '#a4d8ff', '#cdb4ff'].map(H); tile('rainbow', function (x, y) { if (edge(x, y, 64, 64, 2)) return H('#fffaf2'); var v = y / 64 * 6 + Math.sin(x / 64 * Math.PI * 2) * .35; return sh(RB[((Math.floor(v) % 6) + 6) % 6], .94 + fb(x, y, 8, 80) * .12); });      // 光るタイル（glow と rainbow）は いちばん後ろに置く
    texArr = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArr); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, S, S, list.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    list.forEach(function (d, i) { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); }); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    BL.forEach(function (b) { if (!b.tiles) return; var t = b.tiles.map(function (n) { return tiles[n]; }); b.t = t.length === 1 ? [t[0], t[0], t[0]] : t; });
  }

  // ---------- ブロックを面にする ----------
  var DV = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  var FACE = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]];
  // 坂：のぼる向き +x,-x,+z,-z。[ななめの面4点, 三角2つ, 高い側の面]
  var SLOPE = [{ n: 6, q: [[0, 0, 1], [0, 0, 0], [1, 1, 0], [1, 1, 1]], t: [[[0, 0, 1], [1, 0, 1], [1, 1, 1], 4], [[1, 0, 0], [0, 0, 0], [1, 1, 0], 5]], b: 0 }, { n: 7, q: [[1, 0, 0], [1, 0, 1], [0, 1, 1], [0, 1, 0]], t: [[[0, 0, 1], [1, 0, 1], [0, 1, 1], 4], [[1, 0, 0], [0, 0, 0], [0, 1, 0], 5]], b: 1 }, { n: 8, q: [[0, 0, 0], [1, 0, 0], [1, 1, 1], [0, 1, 1]], t: [[[1, 0, 1], [1, 0, 0], [1, 1, 1], 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], 1]], b: 4 }, { n: 9, q: [[1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0]], t: [[[1, 0, 1], [1, 0, 0], [1, 1, 0], 0], [[0, 0, 0], [0, 0, 1], [0, 1, 0], 1]], b: 5 }];
  // a: { get, sky, lit } を持つ世界（本物の村でも、設計図の見本でもよい）
  function buildMesh(a, x0, x1, y1, z0, z1) {
    var pos = [], at = [], idx = [], n = 0, water = [], OP = W.OPAQ, x, y, z;
    function L(x, y, z) { return OP[a.get(x, y, z)] ? null : [a.sky(x, y, z), a.lit(x, y, z)]; }
    function vert(X, Y, Z, nrm, tile, ao, s, b) { pos.push(X, Y, Z); at.push(nrm, tile, ao, 0, s * 4, b * 4, 0, 0); }
    function quadIdx(flip) { if (flip) idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }
    for (y = 0; y < y1; y++) for (z = z0; z < z1; z++) for (x = x0; x < x1; x++) {
      var id = a.get(x, y, z); if (!id) continue;
      if (id === 9) { if (a.get(x, y + 1, z) === 0) { [[0, 1], [1, 1], [1, 0], [0, 0]].forEach(function (c) { var s = 0; for (var i = -1; i <= 0; i++) for (var j = -1; j <= 0; j++) { var gx = x + c[0] + i, gz = z + c[1] + j, q = a.get(gx, y, gz); if (q !== 9 && gx >= 0 && gz >= 0 && gx < W.W && gz < W.W) s += .25; } water.push(x + c[0], y + .86, z + c[1], s); }); } continue; }
      var bl = BL[id];
      if (bl.slope) {
        var S = SLOPE[bl.dir], l = [a.sky(x, y, z), a.lit(x, y, z)], up = L(x, y + 1, z) || l; l = [Math.max(l[0], up[0]), Math.max(l[1], up[1])];
        S.q.slice().reverse().forEach(function (c) { vert(x + c[0], y + c[1], z + c[2], S.n, bl.t[0], 3, l[0], l[1]); }); quadIdx();
        S.t.forEach(function (t) { var d = DV[t[3]], o = a.get(x + d[0], y + d[1], z + d[2]); if (OP[o] || (BL[o].slope && BL[o].dir === bl.dir)) return; [t[0], t[1], t[2], t[2]].forEach(function (c) { vert(x + c[0], y + c[1], z + c[2], t[3], bl.t[0], 2.6, l[0], l[1]); }); quadIdx(); });
        [S.b, 3].forEach(function (f) { var d = DV[f], q = L(x + d[0], y + d[1], z + d[2]); if (!q) return; FACE[f].forEach(function (c) { vert(x + c[0], y + c[1], z + c[2], f, bl.t[0], 2.4, q[0], q[1]); }); quadIdx(); }); continue;
      }
      for (var f = 0; f < 6; f++) {
        var d = DV[f], nx = x + d[0], ny = y + d[1], nz = z + d[2]; if (ny < 0) continue; var nid = a.get(nx, ny, nz); if (OP[nid]) continue;
        var sl = BL[nid].slope; if (sl && f < 2 + 4 && (f === 2 ? true : SLOPE[BL[nid].dir].b === (f ^ 1))) continue;
        var tile = bl.t[f === 2 ? 0 : f === 3 ? 2 : 1], aos = [], ax = f >> 1, u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2;
        if (id === 1 && f !== 2 && f !== 3 && OP[a.get(x, y + 1, z)]) tile = bl.t[2];
        for (var k = 0; k < 4; k++) {
          var c = FACE[f][k], o1 = [nx, ny, nz], o2 = [nx, ny, nz], o3; o1[u] += c[u] ? 1 : -1; o2[v] += c[v] ? 1 : -1; o3 = [o1[0], o1[1], o1[2]]; o3[v] = o2[v];
          var l0 = L(nx, ny, nz), l1 = L(o1[0], o1[1], o1[2]), l2 = L(o2[0], o2[1], o2[2]), l3 = (l1 || l2) ? L(o3[0], o3[1], o3[2]) : null, ao = (l1 ? 1 : 0) + (l2 ? 1 : 0) + (l3 ? 1 : 0); if (!l1 && !l2) ao = 0;
          var s = l0[0], b = l0[1], m = 1; if (l1) { s += l1[0]; b += l1[1]; m++; } if (l2) { s += l2[0]; b += l2[1]; m++; } if (l3) { s += l3[0]; b += l3[1]; m++; }
          aos.push(ao); vert(x + c[0], y + c[1], z + c[2], f, tile, ao, s / m, b / m);
        }
        quadIdx(aos[0] + aos[2] < aos[1] + aos[3]);
      }
    }
    return { pos: new Float32Array(pos), at: new Uint8Array(at), idx: n > 65000 ? new Uint32Array(idx) : new Uint16Array(idx), water: new Float32Array(water), n: idx.length };
  }
  function upload(m, o) {
    o = o || {}; if (!o.vao) { o.vao = gl.createVertexArray(); o.b = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()]; o.wv = gl.createVertexArray(); o.wb = [gl.createBuffer(), gl.createBuffer()]; }
    gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.b[0]); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, o.b[1]); gl.bufferData(gl.ARRAY_BUFFER, m.at, gl.STATIC_DRAW);[1, 2].forEach(function (i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.UNSIGNED_BYTE, false, 8, (i - 1) * 4); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.b[2]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW); o.n = m.n; o.type = m.idx.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    o.wn = m.water.length / 16 * 6; if (o.wn) { var q = new Uint16Array(o.wn); for (var i = 0, v = 0; i < o.wn; i += 6, v += 4) q.set([v, v + 1, v + 2, v, v + 2, v + 3], i); gl.bindVertexArray(o.wv); gl.bindBuffer(gl.ARRAY_BUFFER, o.wb[0]); gl.bufferData(gl.ARRAY_BUFFER, m.water, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.wb[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q, gl.STATIC_DRAW); }
    gl.bindVertexArray(null); return o;
  }
  var REAL = { get: W.get, sky: function (x, y, z) { return y >= W.H ? 15 : W.inside(x, y, z) ? W.sky[W.idx(x, y, z)] : 15; }, lit: function (x, y, z) { return W.inside(x, y, z) ? W.lit[W.idx(x, y, z)] : 0; } };
  function buildChunk(i) {
    var cx = (i % W.CW) * 16, cz = (i / W.CW | 0) * 16, c = chunks[i] || (chunks[i] = { x: cx + 8, z: cz + 8 }); upload(buildMesh(REAL, cx, cx + 16, W.H - 1, cz, cz + 16), c);
    // 草むら
    var a = [], b = [];
    for (var z = cz; z < cz + 16; z++) for (var x = cx; x < cx + 16; x++) { var y = W.ground(x, z); if (W.get(x, y - 1, z) !== 1 || W.get(x, y, z) !== 0) continue; var l = W.lightAt(x, y, z); if (l[0] < 13) continue; var o = W.objAt(x, y, z); if (o && !(OB[o.type].tree || OB[o.type].flower)) continue; var n = U.fbm(x / 7, z / 7, 77, 2), k = n > .52 ? 3 : n > .38 ? 1 : 0; for (var j = 0; j < k; j++) (j % 2 ? b : a).push(x + .15 + U.hash(x, z, j) * .7, y - .01, z + .15 + U.hash(x, z, j + 9) * .7, U.hash(x, z, j + 3) * 6.28, .8 + U.hash(x, z, j + 5) * .6, l[0] / 15, l[1] / 15, U.hash(x, z, 4)); }
    c.ga = instBuf('grassA', a, c.ga); c.gb = instBuf('grassB', b, c.gb);
  }
  // ---------- 物のまとめ描き ----------
  function meshOf(key, data) { if (meshes[key]) return meshes[key]; data = data || MD.obj[key]; var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); var m = meshes[key] = { b: b, n: data.length / 10, vao: gl.createVertexArray() }; gl.bindVertexArray(m.vao); attribs(b); gl.bindVertexArray(null); return m; }
  function attribs(b) { gl.bindBuffer(gl.ARRAY_BUFFER, b);[[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 40, a[2]); }); }
  function instBuf(key, arr, old) {
    var m = meshOf(key), o = old || { vao: gl.createVertexArray(), b: gl.createBuffer() }; o.key = key; o.n = arr.length / 8; o.verts = m.n; gl.bindVertexArray(o.vao); if (!old) attribs(m.b); gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
    if (!old)[3, 4].forEach(function (i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 3) * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null); return o;
  }
  var dirtyReg = {}, allReg = true, RW = W.W >> 5, NC = W.CW * W.CW;
  function modelKey(o) { return OB[o.type].crop ? o.type + Math.min(3, Math.floor(o.g || 0)) : o.type; }
  function instOf(o) { var c = W.center(o), d = W.dims(o.type, o.rot), l = [0, 0]; for (var i = 0; i < 3; i++) { var q = W.lightAt(c[0] + (i === 1 ? .6 : i === 2 ? -.6 : 0), o.y + Math.min(d[1] - 1, 1) * (i ? 0 : 1), c[2] + (i === 1 ? .6 : i === 2 ? -.6 : 0)); l[0] = Math.max(l[0], q[0]); l[1] = Math.max(l[1], q[1]); } if (OB[o.type].tree) l[0] = 15; var sd = U.hash(o.x, o.z, 3), tr = OB[o.type].tree; return [c[0], o.y, c[2], o.rot * Math.PI / 2 + (tr ? sd * 6 : 0), (o.s || 1) * (tr ? .85 + sd * .42 : 1), l[0] / 15, l[1] / 15, sd]; }
  W.on(function (t, o) { if (t === 'light') allReg = true; else dirtyReg[(o.x >> 5) + (o.z >> 5) * RW] = true; });
  function refreshObj(o) { dirtyReg[(o.x >> 5) + (o.z >> 5) * RW] = true; }
  function buildRegions() {
    var want = allReg ? null : dirtyReg, groups = {}; if (!allReg && !Object.keys(dirtyReg).length) return;
    W.objs.forEach(function (o) { var r = (o.x >> 5) + (o.z >> 5) * RW; if (want && !want[r]) return; var k = r + ':' + modelKey(o); (groups[k] = groups[k] || []).push(o); });
    Object.keys(regions).forEach(function (k) { if (!groups[k] && (!want || want[+k.split(':')[0]])) regions[k].n = 0; });
    Object.keys(groups).forEach(function (k) { var a = []; groups[k].forEach(function (o) { var q = instOf(o); for (var i = 0; i < 8; i++) a.push(q[i]); }); var s = k.split(':'), r = regions[k] = instBuf(s[1], a, regions[k]); r.r = +s[0]; });
    allReg = false; dirtyReg = {};
  }

  // ---------- 時刻と季節の色 ----------
  function c3(h) { var c = MD.hex(h); return [Math.pow(c[0], 2.2), Math.pow(c[1], 2.2), Math.pow(c[2], 2.2)]; }
  var KEYS = [[0, '#0b1230', '#1c2a55', '#6f86c8', .34, '#31406f', '#1a2140'], [4.6, '#121a3e', '#2b3561', '#6f86c8', .30, '#38466f', '#20274a'], [5.8, '#4a63a8', '#f2a886', '#ffb27a', .9, '#8a86a8', '#6b5566'], [7.2, '#4f93d8', '#ffdcb4', '#ffd9a0', 1.25, '#a9bcd6', '#8d8474'], [10, '#3f8fe0', '#bfe3f4', '#fff0d2', 1.42, '#b4cfe8', '#978f7c'], [15, '#3f8fe0', '#c4e4f2', '#ffeecb', 1.42, '#b4cfe8', '#978f7c'], [17.2, '#5d8ccc', '#ffd5a0', '#ffc27a', 1.6, '#b3b6cc', '#96816e'], [18.5, '#5a5c9e', '#ff9d6e', '#ff8a52', 1.2, '#8f84a6', '#6f5660'], [19.6, '#232c62', '#7d5a86', '#8a86c0', .30, '#4b5384', '#322f52'], [21, '#0d1536', '#1f2d5a', '#6f86c8', .34, '#33426f', '#1b2243'], [24, '#0b1230', '#1c2a55', '#6f86c8', .34, '#31406f', '#1a2140']].map(function (k) { return { h: k[0], top: c3(k[1]), hor: c3(k[2]), sun: V.mul(c3(k[3]), k[4]), at: V.mul(c3(k[5]), k[0] > 7 && k[0] < 17 ? .88 : 1.2), ab: V.mul(c3(k[6]), k[0] > 7 && k[0] < 17 ? .9 : 1.15) }; });
  function skyState(h, rain) {
    var i = 0; while (KEYS[i + 1].h < h) i++; var a = KEYS[i], b = KEYS[i + 1], k = (h - a.h) / (b.h - a.h), s = {};['top', 'hor', 'sun', 'at', 'ab'].forEach(function (n) { s[n] = V.lerp(a[n], b[n], k); });
    var day = h > 5.4 && h < 19, t = day ? (h - 5.4) / 13.6 : ((h + 24 - 19) % 24) / 10.4, g = t * Math.PI; s.dir = V.norm([Math.cos(g) * .85, .18 + Math.sin(g) * .95, .42]); s.night = U.smooth(18.2, 20, h) + (1 - U.smooth(4.6, 6.4, h)); s.night = U.clamp(s.night, 0, 1);
    var fade = U.smooth(0, .05, t) * U.smooth(1, .95, t); s.sun = V.mul(s.sun, fade);
    if (rain > 0) { var gr = V.lerp([.30, .36, .42], [.03, .04, .07], s.night); s.top = V.lerp(s.top, V.mul(gr, .8), rain * .85); s.hor = V.lerp(s.hor, gr, rain * .8); s.sun = V.mul(s.sun, 1 - rain * .68); s.at = V.mul(s.at, 1 - rain * .12); }
    return s;
  }

  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return false; aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    paintTiles(); P.t = program(TVS, TFS.replace('__GLOW__', tiles.glow)); P.o = program(ovs(true), OFS); P.c = program(ovs(false), OFS); P.td = program(TVS, DFS); P.od = program(ovs(true), DFS); P.cd = program(ovs(false), DFS); P.w = program(WVS, WFS); P.s = program(SVS, SFS); P.p = program(PVS, PFS); P.b = program(SVS, BFS);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); quad = gl.createVertexArray(); gl.bindVertexArray(quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ptVao = gl.createVertexArray(); gl.bindVertexArray(ptVao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); ptBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, MAXP * 32, gl.DYNAMIC_DRAW);[[1, 0], [2, 16]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], 4, gl.FLOAT, false, 32, a[1]); gl.vertexAttribDivisor(a[0], 1); }); gl.bindVertexArray(null);
    Object.keys(MD.animal).forEach(function (s) { var a = MD.animal[s];['head', 'body', 'arm', 'leg', 'tail', 'eye'].forEach(function (k) { if (a[k].length) meshOf(s + '_' + k, a[k]); }); });
    fbo.sm = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fbo.sm); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SMS, SMS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);[[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(function (a) { gl.texParameteri(gl.TEXTURE_2D, a[0], a[1]); });
    fbo.smf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.smf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, fbo.sm, 0); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); return true;
  }
  function tex(w, h) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);[[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (a) { gl.texParameteri(gl.TEXTURE_2D, a[0], a[1]); }); var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t: t, f: f, w: w, h: h }; }
  function msaa(w, h) { var n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), o = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, o.f);[[o.c, gl.RGBA8, gl.COLOR_ATTACHMENT0], [o.d, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(function (a) { gl.bindRenderbuffer(gl.RENDERBUFFER, a[0]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, a[1], w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a[2], gl.RENDERBUFFER, a[0]); }); return o; }
  function freeTex(t) { if (t) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); } } function freeMs(m) { if (m) { gl.deleteFramebuffer(m.f); gl.deleteRenderbuffer(m.c); gl.deleteRenderbuffer(m.d); } }
  function resize(w, h) { SW = gl.canvas.width = Math.max(2, w); SH = gl.canvas.height = Math.max(2, h); freeTex(fbo.a); freeTex(fbo.b1); freeTex(fbo.b2); freeMs(fbo.ms); fbo.a = tex(SW, SH); var q = [Math.max(1, SW >> 2), Math.max(1, SH >> 2)]; fbo.b1 = tex(q[0], q[1]); fbo.b2 = tex(q[0], q[1]); fbo.ms = msaa(SW, SH); }

  // 世界の変わった所を作り直す。1回に少しずつ
  function sync(all) { W.flushLight(); var d = W.takeDirty(); for (var k in d) pend[k] = true; var ks = Object.keys(pend), n = all ? 999 : 6; if (cam.focus) ks.sort(function (a, b) { return dist(a) - dist(b); }); for (var i = 0; i < ks.length && i < n; i++) { buildChunk(+ks[i]); delete pend[ks[i]]; } buildRegions(); }
  var pend = {}, cam = {}; function dist(k) { return Math.hypot((k % W.CW) * 16 + 8 - cam.focus[0], (k / W.CW | 0) * 16 + 8 - cam.focus[2]); }
  function frustum(m) { var p = [];[[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(function (a) { p.push([m[3] + a[1] * m[a[0]], m[7] + a[1] * m[4 + a[0]], m[11] + a[1] * m[8 + a[0]], m[15] + a[1] * m[12 + a[0]]]); }); return function (x0, y0, z0, x1, y1, z1) { for (var i = 0; i < 6; i++) { var q = p[i]; if (q[0] * (q[0] > 0 ? x1 : x0) + q[1] * (q[1] > 0 ? y1 : y0) + q[2] * (q[2] > 0 ? z1 : z0) + q[3] < 0) return false; } return true; }; }

  // ---------- 住民・道具など、動くものの部品 ----------
  // who: { sp, p, yaw, a:毛, b:服, walk, swing, pose, blink, lt:[sky,blk], tool, s, look, hop }
  function drawWho(pr, w) {
    var an = MD.animal[w.sp], s = w.s || 1, u = pr.u, t = w.t || 0, sit = w.pose === 'sit', lie = w.pose === 'sleep', sw = Math.sin(w.walk || 0), mv = Math.min(1, w.move || 0), bob = mv * Math.abs(Math.cos(w.walk || 0)) * .055 + (mv < .1 ? Math.sin(t * 2.2 + (w.sd || 0)) * .010 : 0);
    if (u.uTa) { gl.uniform3fv(u.uTa, w.a); gl.uniform3fv(u.uTb, w.b); gl.uniform4f(u.uLt, w.lt[0], w.lt[1], 0, 1); }
    var root = lie ? M.trs([w.p[0], w.p[1] + .14, w.p[2]], w.yaw, -Math.PI / 2, 0, s) : M.trs([w.p[0], w.p[1] + (sit ? -.04 : .22) * s + bob, w.p[2]], w.yaw, (w.lean || 0) + mv * .06, (w.roll || 0) + sw * .035 * mv, s);
    function part(k, m) { var o = meshes[w.sp + '_' + k]; if (!o) return; gl.uniformMatrix4fv(u.uM, false, M.mul(root, m)); gl.bindVertexArray(o.vao); gl.drawArrays(gl.TRIANGLES, 0, o.n); }
    part('body', M.trs([0, 0, 0])); part('tail', M.trs([0, 0, 0], Math.sin(t * 3 + (w.sd || 0)) * .16 + sw * .2 * mv));
    var hy = (w.look || 0), nod = (w.nod || 0) + (w.talk ? Math.sin(t * 13) * .05 : Math.sin(t * 1.3 + (w.sd || 0)) * .02), hm = M.trs([0, .40, 0], hy, nod, (w.tilt || 0)); part('head', hm);
    var bl = lie || w.blink ? .12 : 1; part('eye', M.mul(hm, M.trs([0, an.ey, an.ez], 0, 0, 0, [1, bl, 1])));
    var la = sit ? -1.35 : sw * .75 * mv, ra = sit ? -1.35 : -sw * .75 * mv; part('leg', M.trs([.115, .02, 0], 0, la)); part('leg', M.trs([-.115, .02, 0], 0, ra));
    var A1 = -sw * .7 * mv, A2 = sw * .7 * mv, z1 = .28, z2 = -.28; if (w.arm) { A2 = -w.arm[0]; z2 = -(w.arm[1] || .28); if (w.arm[2] !== undefined) { A1 = -w.arm[2]; z1 = w.arm[3] || .28; } }
    if (w.carry) { A1 = A2 = -1.5; } part('arm', M.trs([.25, .34, 0], 0, A1, z1)); var am = M.trs([-.25, .34, 0], 0, A2, z2); part('arm', am);
    if (w.tool) { var o = meshOf(w.tool); gl.uniformMatrix4fv(u.uM, false, M.mul(root, M.mul(am, M.trs([0, -.28, .03], 0, w.toolRx === undefined ? 1.35 : w.toolRx)))); gl.bindVertexArray(o.vao); gl.drawArrays(gl.TRIANGLES, 0, o.n); }
  }
  function drawProp(pr, q) { var o = meshOf(q.key), u = pr.u; if (u.uTa) { gl.uniform3fv(u.uTa, q.a || [1, 1, 1]); gl.uniform3fv(u.uTb, q.a || [1, 1, 1]); gl.uniform4f(u.uLt, q.lt ? q.lt[0] : 1, q.lt ? q.lt[1] : 0, .5, 1); } gl.uniformMatrix4fv(u.uM, false, q.m); gl.bindVertexArray(o.vao); gl.drawArrays(gl.TRIANGLES, 0, o.n); }

  var cur = {}, BEND = [0, .0044, .0078], bendMode = 1, bend = [0, 0, 0];
  function drop(x, z) { var a = x - bend[0], b = z - bend[1]; return (a * a + b * b) * bend[2]; }
  function common(pr, st, vp, sm) {
    var u = pr.u; gl.useProgram(pr.p); if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, st.eye); if (u.uSun) gl.uniform3fv(u.uSun, st.sky.dir); gl.uniform3fv(u.uSunC, st.sky.sun); gl.uniform3fv(u.uAmbT, st.sky.at); if (u.uAmbB) gl.uniform3fv(u.uAmbB, st.sky.ab); gl.uniform3fv(u.uFog, st.fog);
    if (u.uSMat) gl.uniformMatrix4fv(u.uSMat, false, sm); if (u.uSM) gl.uniform1i(u.uSM, 1); if (u.uTex) gl.uniform1i(u.uTex, 0); gl.uniform1f(u.uNight, st.sky.night); gl.uniform1f(u.uT, st.t % 3000); gl.uniform1f(u.uFogD, st.fogD); gl.uniform1f(u.uRain, st.rain); if (u.uSoft) gl.uniform1f(u.uSoft, 1.7 / SMS); if (u.uSeason) gl.uniform4fv(u.uSeason, st.season); if (u.uWind) gl.uniform1f(u.uWind, 1 + st.rain);
    if (u.uPl) gl.uniform3fv(u.uPl, st.pl || [0, -9, 0]); if (u.uCut) { gl.uniform4fv(u.uCut, st.cut ? [0, st.cut.y, 0, 1] : [0, 0, 0, 0]); gl.uniform4fv(u.uCutB, st.cut ? st.cut.box : [0, 0, 0, 0]); } if (u.uGhost) gl.uniform4f(u.uGhost, 0, 0, 0, 0); if (u.uOff) gl.uniform3f(u.uOff, 0, 0, 0); if (u.uBend) gl.uniform3fv(u.uBend, st.bend || [0, 0, 0]); if (u.uSelf) gl.uniform1f(u.uSelf, 0); if (u.uTop) { gl.uniform3fv(u.uTop, st.sky.top); gl.uniform3fv(u.uHor, st.sky.hor); }
  }
  // sc: { eye, target, fov, hour, season[4], rain, t, pl, cut, whos, props, ghost, cursor, parts, pn, dist }
  function draw(sc) {
    cam.focus = sc.target; sync(false); var st = sc; st.sky = skyState(sc.hour, sc.rain); st.fog = V.lerp(V.lerp(st.sky.hor, st.sky.at, .35), st.sky.top, .12); st.fogD = sc.fogD || .0050;
    var asp = SW / SH, view = M.look(sc.eye, sc.target, [0, 1, 0]), vp = M.mul(M.persp(sc.fov, asp, .25, 320), view), fr = frustum(vp); bend = st.bend = [sc.target[0], sc.target[2], BEND[bendMode]]; function vis(x0, y0, z0, x1, y1, z1) { var k = bend[2], ax = Math.max(Math.abs(x0 - bend[0]), Math.abs(x1 - bend[0])), az = Math.max(Math.abs(z0 - bend[1]), Math.abs(z1 - bend[1])), nx = Math.max(0, x0 - bend[0], bend[0] - x1), nz = Math.max(0, z0 - bend[1], bend[1] - z1), n = nx * nx + nz * nz, b1 = y1 - k * n; if (k && b1 < horizon(Math.sqrt(n))) return false; return fr(x0, y0 - k * (ax * ax + az * az), z0, x1, b1, z1); }
    // 丸みのむこうにかくれる物は描かない
    function horizon(d) { var k = bend[2], h = Math.max(4, sc.eye[1] - 6), t = Math.sqrt(h / k) * 1.15 + sc.dist; return d < t ? -1e9 : -k * t * t - (d - t) * 2 * k * t - 2; }
    cur.vp = vp; cur.inv = M.inv(vp);
    // 影
    var hs = U.clamp(sc.dist * 1.35 + 8, 20, 74), f = sc.target.slice(), d = st.sky.dir, lv = M.look(V.add(f, d, 90), f, [0, 1, 0]), tx = hs * 2 / SMS, o = M.point(lv, [0, 0, 0]); var lp = M.ortho(hs, 1, 190); lv[12] -= o[0] - Math.round(o[0] / tx) * tx; lv[13] -= o[1] - Math.round(o[1] / tx) * tx; var sm = M.mul(lp, lv), sv = frustum(sm);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.smf); gl.viewport(0, 0, SMS, SMS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    function terrain(pr, v) { for (var i = 0; i < NC; i++) { var c = chunks[i]; if (!c || !c.n || !v(c.x - 8, 0, c.z - 8, c.x + 8, 40, c.z + 8)) continue; gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, c.n, c.type, 0); } }
    function objects(v) { for (var k in regions) { var r = regions[k]; if (!r.n) continue; var x = (r.r % RW) * 32, z = (r.r / RW | 0) * 32; if (!v(x - 2, 4, z - 2, x + 34, 40, z + 34)) continue; gl.bindVertexArray(r.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, r.verts, r.n); } }
    gl.useProgram(P.td.p); gl.uniformMatrix4fv(P.td.u.uVP, false, sm); gl.uniform3f(P.td.u.uOff, 0, 0, 0); terrain(P.td, sv);
    gl.disable(gl.CULL_FACE); gl.useProgram(P.od.p); gl.uniformMatrix4fv(P.od.u.uVP, false, sm); gl.uniform1f(P.od.u.uT, st.t % 3000); gl.uniform1f(P.od.u.uWind, 1 + st.rain); objects(sv);
    gl.useProgram(P.cd.p); gl.uniformMatrix4fv(P.cd.u.uVP, false, sm); gl.uniform1f(P.cd.u.uT, st.t % 3000); gl.uniform1f(P.cd.u.uWind, 1); sc.whos.forEach(function (w) { var p = w.p; if (sv(p[0] - 1, p[1] - .5, p[2] - 1, p[0] + 1, p[1] + 2, p[2] + 1)) drawWho(P.cd, w); }); sc.props.forEach(function (q) { if (!q.ns) drawProp(P.cd, q); });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // 本番
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.ms.f); gl.viewport(0, 0, SW, SH); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbo.sm); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArr);
    common(P.t, st, vp, sm); if (st.pl) gl.disable(gl.CULL_FACE); terrain(P.t, vis); if (st.caps && st.caps.length) caps(st.caps); gl.disable(gl.CULL_FACE);
    common(P.o, st, vp, sm); gl.uniform3f(P.o.u.uTa, 1, 1, 1); gl.uniform3f(P.o.u.uTb, 1, 1, 1); objects(vis);
    var gd = sc.dist > 40 ? 34 : 46; for (var i = 0; i < NC; i++) { var c = chunks[i]; if (!c || Math.hypot(c.x - sc.target[0], c.z - sc.target[2]) > gd || !vis(c.x - 8, 10, c.z - 8, c.x + 8, 38, c.z + 8)) continue;[c.ga, c.gb].forEach(function (g) { if (g && g.n) { gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, g.verts, g.n); } }); }
    common(P.c, st, vp, sm); sc.props.forEach(function (q) { drawProp(P.c, q); }); sc.whos.forEach(function (w) { var p = w.p; gl.uniform1f(P.c.u.uSelf, 1); if (w.self || vis(p[0] - 1, p[1] - .5, p[2] - 1, p[0] + 1, p[1] + 2, p[2] + 1)) drawWho(P.c, w); });
    if (sc.cursor) { gl.uniform1f(P.c.u.uSelf, 1); gl.uniform3fv(P.c.u.uTa, sc.cursor.c); gl.uniform4f(P.c.u.uLt, 1, 1, .5, 1); var cu = sc.cursor; gl.uniformMatrix4fv(P.c.u.uM, false, M.trs([cu.x + cu.w / 2, cu.y, cu.z + cu.d / 2], 0, 0, 0, [cu.w, cu.h, cu.d])); var cm = meshOf('cursor'); gl.bindVertexArray(cm.vao); gl.drawArrays(gl.TRIANGLES, 0, cm.n); }
    common(P.s, st, null, null); var F = V.norm(V.sub(sc.target, sc.eye)), R = V.norm(V.cross(F, [0, 1, 0])), UU = V.cross(R, F), tn = Math.tan(sc.fov / 2); gl.uniform3fv(P.s.u.uR, R); gl.uniform3fv(P.s.u.uU, UU); gl.uniform3fv(P.s.u.uF, F); gl.uniform2f(P.s.u.uK, tn * asp, tn); gl.uniform1f(P.s.u.uDip, Math.min(.75, 1.9 * Math.sqrt(bend[2] * Math.max(1, sc.eye[1] - W.SEA))));      // 地面がまるいぶん 地平線が下がるので 空も下まで続ける
    gl.uniform3fv(P.s.u.uSunV, d); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); gl.depthMask(false); common(P.w, st, vp, sm); for (i = 0; i < NC; i++) { c = chunks[i]; if (c && c.wn && vis(c.x - 8, 8, c.z - 8, c.x + 8, 14, c.z + 8)) { gl.bindVertexArray(c.wv); gl.drawElements(gl.TRIANGLES, c.wn, gl.UNSIGNED_SHORT, 0); } }
    // 外がわの海（島のまわりに広がる水平線）
    gl.bindVertexArray(farSea()); gl.drawArrays(gl.TRIANGLES, 0, sea.n);
    if (sc.ghost) ghost(sc.ghost, st, vp, sm);
    if (sc.pn) { gl.useProgram(P.p.p); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sc.parts, 0, sc.pn * 8); gl.uniformMatrix4fv(P.p.u.uVP, false, vp); gl.uniform3fv(P.p.u.uBend, st.bend); gl.uniform3fv(P.p.u.uR, R); gl.uniform3fv(P.p.u.uU, UU); gl.bindVertexArray(ptVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sc.pn); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo.a.f); gl.blitFramebuffer(0, 0, SW, SH, 0, 0, SW, SH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.useProgram(P.b.p); gl.bindVertexArray(quad); gl.uniform1i(P.b.u.uA, 0); gl.uniform1i(P.b.u.uB, 1); gl.uniform1f(P.b.u.uBl, U.lerp(.93, .62, st.sky.night)); gl.uniform1f(P.b.u.uVg, 1);
    function pass(s, t, m, x, y) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : SW, t ? t.h : SH); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform1i(P.b.u.uMode, m); gl.uniform2f(P.b.u.uD, x, y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    var a = fbo.b1, b = fbo.b2; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); pass(fbo.a, a, 0, 1 / SW, 1 / SH); pass(a, b, 1, 1 / a.w, 0); pass(b, a, 1, 0, 1 / a.h); pass(a, b, 1, 2.3 / a.w, 0); pass(b, a, 1, 0, 2.3 / a.h); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a.t); pass(fbo.a, null, 2, 0, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.enable(gl.DEPTH_TEST);
  }
  // 家の中を見せるときの、かべの切り口のふた
  var capB; function caps(list) { var pos = [], at = [], idx = [], n = 0, t = tiles.plankDark; list.forEach(function (c) { if (c.length > 3) { var e = .03, lo = .5, hi = 2.746, f = c[3], z = c[2] + (f ? e : 1 - e), x = c[0] + (f === 3 ? e : 1 - e), q = f < 2 ? [[c[0], lo, z], [c[0] + 1, lo, z], [c[0] + 1, hi, z], [c[0], hi, z]] : [[x, lo, c[2] + 1], [x, lo, c[2]], [x, hi, c[2]], [x, hi, c[2] + 1]]; if (f === 1 || f === 3) q = [q[1], q[0], q[3], q[2]]; q.forEach(function (a) { pos.push(a[0], c[1] + a[1], a[2]); at.push([4, 5, 0, 1][f], t, 3, 0, 46, 22, 0, 0); }); } else [[0, 1], [1, 1], [1, 0], [0, 0]].forEach(function (q) { pos.push(c[0] + q[0], c[1], c[2] + q[1]); at.push(2, t, 3, 0, 52, 26, 0, 0); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }); capB = upload({ pos: new Float32Array(pos), at: new Uint8Array(at), idx: new Uint16Array(idx), water: new Float32Array(0), n: idx.length }, capB); gl.bindVertexArray(capB.vao); gl.drawElements(gl.TRIANGLES, capB.n, capB.type, 0); }
  var sea; function farSea() { if (sea) return sea; var v = [], y = SEA - .14, F = 288, w = W.W, g = 16, q = []; for (var x = -F; x < w + F; x += g) for (var z = -F; z < w + F; z += g) if (x < 0 || z < 0 || x >= w || z >= w) q.push([x, z, x + g, z + g]); q.forEach(function (r) { [[0, 1], [2, 1], [2, 3], [0, 1], [2, 3], [0, 3]].forEach(function (k) { v.push(r[k[0]], y, r[k[1]], 0); }); }); sea = gl.createVertexArray(); sea.n = v.length / 4; gl.bindVertexArray(sea); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); return sea; }

  // ---------- 見本（置く前の半とうめいの絵、メニューの小さな絵） ----------
  function rotated(list, w, d, r) { return list.map(function (l) { var x = l[0], z = l[2], b = l[3]; if (b.slice(0, 2) === 'o:') { var p = b.split(':'), def = OB[p[1]], rr = +p[2], fw = rr % 2 ? def.d : def.w, fd = rr % 2 ? def.w : def.d, X, Z; if (r === 0) { X = x; Z = z; } else if (r === 1) { X = z; Z = w - x - fw; } else if (r === 2) { X = w - x - fw; Z = d - z - fd; } else { X = d - z - fd; Z = x; } return [X, l[1], Z, 'o:' + p[1] + ':' + ((rr + r) % 4)]; } var id = D.BID[b], B = BL[id], nx = r === 0 ? x : r === 1 ? z : r === 2 ? w - 1 - x : d - 1 - z, nz = r === 0 ? z : r === 1 ? w - 1 - x : r === 2 ? d - 1 - z : x; if (B.slope) { var dv = [[1, 0], [-1, 0], [0, 1], [0, -1]][B.dir], k = r === 0 ? dv : r === 1 ? [dv[1], -dv[0]] : r === 2 ? [-dv[0], -dv[1]] : [-dv[1], dv[0]]; var nd = k[0] === 1 ? 0 : k[0] === -1 ? 1 : k[1] === 1 ? 2 : 3; b = BL[B.base + nd].key; } return [nx, l[1], nz, b]; }); }
  function miniScene(list) {
    var map = {}, objs = [], x0 = 99, x1 = -99, z0 = 99, z1 = -99, y1 = 0, O = 4; list.forEach(function (l) { x0 = Math.min(x0, l[0]); x1 = Math.max(x1, l[0]); z0 = Math.min(z0, l[2]); z1 = Math.max(z1, l[2]); y1 = Math.max(y1, l[1] + 1); if (l[3].slice(0, 2) === 'o:') { objs.push(l); var q = l[3].split(':'), f = OB[q[1]], r2 = +q[2] % 2; x1 = Math.max(x1, l[0] + (r2 ? f.d : f.w) - 1); z1 = Math.max(z1, l[2] + (r2 ? f.w : f.d) - 1); y1 = Math.max(y1, l[1] + (f.tree ? 3.4 : f.h)); } else map[(l[0] + O) + ',' + (l[1] + O) + ',' + (l[2] + O)] = D.BID[l[3]]; });
    var m = upload(buildMesh({ get: function (x, y, z) { return map[x + ',' + y + ',' + z] || 0; }, sky: function () { return 15; }, lit: function () { return 0; } }, x0 + O, x1 + O + 1, y1 + O + 2, z0 + O, z1 + O + 1)), g = {}; m.off = -O;
    objs.forEach(function (l) { var p = l[3].split(':'), def = OB[p[1]], r = +p[2], w = r % 2 ? def.d : def.w, d = r % 2 ? def.w : def.d, k = def.crop ? p[1] + '3' : p[1]; (g[k] = g[k] || []).push(l[0] + w / 2, l[1], l[2] + d / 2, r * Math.PI / 2, 1, 1, 0, .5); if (p[1] === 'windmill') m.mill = true; }); m.objs = Object.keys(g).map(function (k) { return instBuf(k, g[k]); }); m.box = [x0, 0, z0, x1 + 1, y1, z1 + 1]; return m;
  }
  function drawMini(m, st, vp, sm, off, gc) {
    common(P.t, st, vp, sm); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, texArr); gl.uniform3f(P.t.u.uOff, off[0] + m.off, off[1] + m.off, off[2] + m.off); if (gc) gl.uniform4fv(P.t.u.uGhost, gc); gl.bindVertexArray(m.vao); if (m.n) gl.drawElements(gl.TRIANGLES, m.n, m.type, 0);
    var tv = M.mul(vp, M.trs(off)); common(P.o, st, tv, sm); if (st.bend) gl.uniform3f(P.o.u.uBend, st.bend[0] - off[0], st.bend[1] - off[2], st.bend[2]); if (gc) gl.uniform4fv(P.o.u.uGhost, gc); gl.uniform3fv(P.o.u.uEye, V.sub(st.eye, off)); gl.uniform3f(P.o.u.uPl, 0, -9, 0); if (gc) gl.uniform4f(P.o.u.uCut, 0, 0, 0, 0); m.objs.forEach(function (o) { gl.bindVertexArray(o.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, o.verts, o.n); });
  }
  function ghost(g, st, vp, sm) { var k = g.key + ':' + g.rot, m = ghostCache[k] || (ghostCache[k] = miniScene(g.list)), s2 = Object.assign({}, st, { cut: g.cutOk ? st.cut : null, pl: [0, -9, 0] }); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.colorMask(false, false, false, false); drawMini(m, s2, vp, sm, g.p, [0, 0, 0, .5]); gl.colorMask(true, true, true, true); gl.depthMask(false); drawMini(m, s2, vp, sm, g.p, g.ok ? [.55, 1, .75, .62] : [1, .25, .2, .62]); gl.disable(gl.CULL_FACE); }
  var iconFb;
  function icon(list, size, o) {
    o = o || {}; if (!iconFb) iconFb = { ms: msaa(160, 160), t: tex(160, 160) }; var m = list ? miniScene(list) : null, b = m ? m.box : o.box, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2 - (o.down || 0), (b[2] + b[5]) / 2], r = V.len([b[3] - b[0], b[4] - b[1], b[5] - b[2]]) / 2 * (o.zoom || 1.0), dir = V.norm(o.dir || [.62, .62, 1]), fov = .5, e = V.add(c, dir, r / Math.sin(fov / 2) * 1.02);
    var st = { eye: e, t: 1, rain: 0, season: [0, 1, 0, 0], sky: skyState(10, 0), fog: [.7, .8, .9], fogD: .00001 }; st.sky.dir = V.norm([.35, .8, .62]); var vp = M.mul(M.persp(fov, 1, .05, 200), M.look(e, c, [0, 1, 0])), far = new Float32Array(16); far[15] = 1; far[12] = far[13] = 9;
    gl.bindFramebuffer(gl.FRAMEBUFFER, iconFb.ms.f); gl.viewport(0, 0, 160, 160); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbo.sm);
    if (m) { drawMini(m, st, vp, far, [0, 0, 0]); if (m.mill) { common(P.c, st, vp, far); drawProp(P.c, { key: 'blades', m: M.trs([1.5, 3.35, 2.75], 0, 0, .4) }); } } if (o.who) { common(P.c, st, vp, far); gl.uniform1f(P.c.u.uSelf, 1); drawWho(P.c, o.who); } if (o.prop) { common(P.c, st, vp, far); drawProp(P.c, o.prop); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, iconFb.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, iconFb.t.f); gl.blitFramebuffer(0, 0, 160, 160, 0, 0, 160, 160, gl.COLOR_BUFFER_BIT, gl.NEAREST); var px = new Uint8ClampedArray(160 * 160 * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, iconFb.t.f); gl.readPixels(0, 0, 160, 160, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    var cv = document.createElement('canvas'); cv.width = cv.height = 160; var x = cv.getContext('2d'), im = x.createImageData(160, 160); for (var j = 0; j < 160; j++) im.data.set(px.subarray((159 - j) * 640, (160 - j) * 640), j * 640); x.putImageData(im, 0, 0); var c2 = document.createElement('canvas'); c2.width = c2.height = size || 96; var y = c2.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(cv, 0, 0, c2.width, c2.height);
    if (m) { gl.deleteVertexArray(m.vao); m.b.forEach(function (q) { gl.deleteBuffer(q); }); m.objs.forEach(function (q) { gl.deleteVertexArray(q.vao); gl.deleteBuffer(q.b); }); } return c2.toDataURL();
  }
  function project(p) { var q = M.point(cur.vp, [p[0], p[1] - drop(p[0], p[2]), p[2]]); return { x: q[0] * .5 + .5, y: .5 - q[1] * .5, front: q[3] > 0 }; }
  function unproject(x, y) { var a = M.point(cur.inv, [x * 2 - 1, 1 - y * 2, -1]), b = M.point(cur.inv, [x * 2 - 1, 1 - y * 2, .9]); a = a.slice(0, 3); return { o: a, d: V.norm(V.sub(b.slice(0, 3), a)) }; }
  function reset() { chunks = []; for (var k in regions) regions[k].n = 0; allReg = true; pend = {}; for (var i = 0; i < NC; i++) pend[i] = true; }
  KM.Gfx = { init: init, resize: resize, draw: draw, sync: sync, reset: reset, refreshObj: refreshObj, rotated: rotated, icon: icon, project: project, unproject: unproject, skyState: skyState, drop: drop, round: function (v) { if (v !== undefined) bendMode = v; return bendMode; }, MAXP: MAXP };
})();
