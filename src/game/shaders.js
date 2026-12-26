import { abs } from './maths';

// All GLSL for the game. Every surface shares LIB, so lamps, headlights and fog agree everywhere.
// Every opaque surface writes its distance from the camera into alpha: the volumetric pass reads it as depth.
const NL = 36,
  SP = 22; // lamp table size, metres between lamps (and between building slots)

const LIB = /* glsl */ `
precision highp float;
#define PI 3.14159265
#define NL ${NL}
#define SP ${SP}.0
uniform float uT, uLamp0, uHLi, uFogD, uPBR;
uniform vec4 uLamp[NL]; uniform vec3 uLampC[NL];
uniform vec3 uHLp, uHLd, uFogA, uFogB, uAmb;
uniform vec4 uRoad;                   // road frame near the player: centre x,z and right-hand normal x,z
uniform sampler2D uGr, uGrN;
uniform samplerCube uEnv; uniform vec3 uEnvP; uniform float uGI;
uniform vec4 uSh[7];                  // car footprints: x, z, cos and sin of the heading
// undo a car's heading: world direction to car space
vec3 toCar(vec3 p,vec4 car){return vec3(car.z*p.x+car.w*p.z,p.y,car.z*p.z-car.w*p.x);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){return vec2(h21(p),h21(p+37.7));}
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
// Cook-Torrance: GGX distribution, Smith-Schlick geometry, Schlick Fresnel
vec3 ggx(vec3 N,vec3 V,vec3 L,vec3 alb,float r,float m){
  vec3 H=normalize(V+L);float nl=max(dot(N,L),0.),nv=max(dot(N,V),.05),nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);
  float a=r*r,a2=a*a,d=nh*nh*(a2-1.)+1.,D=a2/(PI*d*d),k=(r+1.)*(r+1.)/8.;
  float G=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));
  vec3 F0=mix(vec3(.04),alb,m),F=F0+(1.-F0)*pow(1.-vh,5.);
  return ((1.-F)*(1.-m)*alb/PI+min(D*G,24.)*F)*nl;
}
// Live light probe: a cube map of the street, re-projected onto the canyon walls. High mips are irradiance, low mips are reflections.
// The probe is lit by the previous probe, so light keeps bouncing from wall to road to wall.
vec3 env(vec3 P,vec3 R,float r){
  vec2 n=uRoad.zw;float d=dot(P.xz-uRoad.xy,n),rn=dot(R.xz,n);float t=min((14.5-d*sign(rn))/max(abs(rn),.02),90.);
  return min(textureLod(uEnv,P+R*max(t,1.)-uEnvP,r*6.5).rgb,vec3(9.));
}
#ifdef SHADOW
// soft shadows: how closely does the ray to the light pass each car? Penumbra widens with distance from the caster.
float carSh(vec3 P,vec3 L,float mx,int from){float s=1.;const vec3 H=vec3(.97,.56,2.2);
  // lamps are high up, so only a car within a few metres can block one. Headlights throw long shadows.
  float reach=from==0?110.:1400.;
  for(int i=from;i<7;i++){vec3 q=P-vec3(uSh[i].x,.60,uSh[i].y);if(dot(q,q)>reach)continue;
    vec3 o=toCar(q,uSh[i])/H,d=toCar(L,uSh[i])/H;float t=clamp(-dot(o,d)/dot(d,d),0.,mx);q=o+d*t;q*=q;float l=sqrt(sqrt(dot(q,q))),w=.07+.035*t;
    s*=mix(1.,smoothstep(1.-w*1.6,1.+w,l),smoothstep(0.,.25,t));}
  return mix(1.,s,uGI);}
#elif defined(INTERIOR)
float carSh(vec3 P,vec3 L,float mx,int from){vec3 o=toCar(P-vec3(uSh[0].x,0.,uSh[0].y),uSh[0]),d=toCar(L,uSh[0]);
  float t=(1.13-o.y)/max(d.y,.02);vec3 h=o+d*t;float w=smoothstep(-.08,-.20,h.z)*smoothstep(.80,.66,abs(h.x));   // windscreen
  float ts=(.74*sign(d.x)-o.x)/(abs(d.x)<.01?.01:d.x);vec3 q=o+d*ts;w=max(w,smoothstep(.80,.84,q.y)*smoothstep(1.12,1.06,q.y)*smoothstep(-.62,-.50,q.z)*.8);   // side glass
  return w*.8+.015;}
#else
#define carSh(a,b,c,d) 1.
#endif
// Light from the four nearest street lamps (inverse square), the player's headlights, and the probe
vec3 lit(vec3 P,vec3 N,vec3 V,vec3 alb,float r,float m){
  vec3 c=alb*(1.-m*.6)*uAmb*(.55+.45*N.y);
  if(uGI>.5){float near=smoothstep(95.,30.,length(P-uEnvP));
#ifdef INTERIOR
    c*=.35;alb*=.55;
#endif
    c=mix(c,c*.30+alb*(1.-m)*env(P,N,.86)*1.0,near);}
  int i0=int(floor(-P.z/SP-uLamp0));
  for(int j=-1;j<3;j++){
    int i=clamp(i0+j,0,NL-1);vec3 d=uLamp[i].xyz-P;float q=dot(d,d),l=sqrt(q);d/=l;
    float w=clamp(1.-q/1900.,0.,1.);
    float cone=smoothstep(-.1,.7,d.y)*.72+.28;
    c+=ggx(N,V,d,alb,r,m)*uLampC[i]*(430.*w*w*cone/(q+5.)*carSh(P,d,l,0));
  }
  vec3 d=uHLp-P;float l=length(d);d/=l;float sp=dot(-d,uHLd);
  c+=ggx(N,V,d,alb,r,m)*vec3(.82,.95,1.)*(uHLi*smoothstep(.86,.985,sp)*smoothstep(130.,20.,l)*900./(l*l+30.)*carSh(P,d,l,1));
  return c;
}
vec3 skyc(vec3 rd){float h=max(rd.y,0.);return mix(uFogA,uFogB,pow(h,.42))+uFogA*.7*exp(-h*9.);}
vec3 fog(vec3 c,vec3 P,out float dist){
  vec3 v=P-cameraPosition;dist=length(v);
  float f=1.-exp(-pow(dist*uFogD,1.35));f*=mix(1.,.55,smoothstep(20.,160.,P.y));
  return mix(c,skyc(v/dist),f);
}
`;

const VBOX = /* glsl */ `
attribute vec4 iPos,iDim,iA,iB,iC;    // iPos: xyz + yaw, iDim: size + material
varying vec3 vP,vL,vN,vLN;varying vec4 vD,vA,vB,vC;
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
void main(){vL=position*iDim.xyz;vLN=normal;vN=rotY(normal,iPos.w);vP=rotY(vL,iPos.w)+iPos.xyz;
vD=iDim;vA=iA;vB=iB;vC=iC;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;

// ---------- 2. PBR: brick and rust maps are baked on the GPU once at load ----------
const BAKE = /* glsl */ `
precision highp float;varying vec2 vUv;uniform float uMode;
float h21(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define H(a) h21(mod(i+a,per)+per*.37)
return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
float fbm(vec2 u,float per){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(u*per,per);per*=2.;a*=.5;}return s/.985;}
// brick wall: xy = colour id, z = height
float brick(vec2 u,out vec2 id,out float mortar){
  vec2 g=u*vec2(8.,20.);g.x+=.5*mod(floor(g.y),2.);id=vec2(mod(floor(g.x),8.),floor(g.y));
  vec2 f=fract(g);vec2 e=min(f,1.-f)*vec2(.40,.16);
  float n=fbm(u+.13,24.);float d=min(e.x,e.y)+(n-.5)*.016;
  mortar=1.-smoothstep(.008,.02,d);
  float chip=smoothstep(.66,.8,fbm(u+.61,12.))*.5;
  return (1.-mortar)*(.62+.25*h21(id+3.)-chip)+n*.22+.1*fbm(u,64.);
}
float scr(vec2 u){float s=0.;for(int i=0;i<70;i++){float k=float(i);
  vec2 a=vec2(h21(vec2(k,1.)),h21(vec2(k,2.)));float t=(h21(vec2(k,3.))-.5)*.9+step(.8,h21(vec2(k,7.)))*1.4;
  vec2 d=vec2(cos(t),sin(t));vec2 p=u-a;p-=floor(p+.5);float l=.03+.22*pow(h21(vec2(k,4.)),2.);
  float x=dot(p,d),y=dot(p,vec2(-d.y,d.x))+x*x*(h21(vec2(k,6.))-.5)*1.2;
  float w=.0007+.0013*h21(vec2(k,5.));
  s=max(s,smoothstep(w*1.6,w*.4,abs(y))*smoothstep(l,l*.5,abs(x)));}return s;}
float grungeH(vec2 u){return fbm(u+.4,32.)*.8+fbm(u,8.)*.5-scr(u)*.7;}
void main(){
  vec2 u=vUv,id;float m;
  if(uMode<.5){                                     // brick albedo, roughness in alpha
    brick(u,id,m);float r=h21(id+9.),n=fbm(u,8.),soot=smoothstep(.45,.8,fbm(u+.3,4.));
    vec3 c=mix(vec3(.20,.045,.026),vec3(.36,.105,.05),r);c=mix(c,vec3(.10,.035,.035),step(.8,h21(id+21.))*.8);
    c*=.7+.6*n;c=mix(c,vec3(.17,.155,.14)*(.6+.6*n),m);c*=1.-.6*soot;
    gl_FragColor=vec4(c,mix(mix(.62,.86,r),.95,m)-soot*.12);
  }else if(uMode<1.5){                              // brick normal, height in alpha
    vec2 e=vec2(1./2048.,1./1024.);float h=brick(u,id,m),hx=brick(u+vec2(e.x,0.),id,m),hy=brick(u+vec2(0.,e.y),id,m);
    vec3 n=normalize(vec3((h-hx)*5.,(h-hy)*5.,1.));gl_FragColor=vec4(n*.5+.5,h);
  }else if(uMode<2.5){                              // grunge: rust field, scratches, fine grain, streaks
    gl_FragColor=vec4(fbm(u,5.),scr(u),fbm(u+.27,40.),fbm(u*vec2(1.,1.)+vec2(0.,vn(u*vec2(32.,2.),32.)*.02),16.));
  }else{                                            // grunge normal
    float e=1./1024.;float h=grungeH(u);vec3 n=normalize(vec3((h-grungeH(u+vec2(e,0.)))*9.,(h-grungeH(u+vec2(0.,e)))*9.,1.));
    gl_FragColor=vec4(n*.5+.5,h);
  }
}`;

// ---------- 1. Instanced buildings: one box, one shader, every facade different ----------
const F_BUILD =
  LIB +
  /* glsl */ `
varying vec3 vP,vL,vN,vLN;varying vec4 vD,vA,vB,vC;  // vA: seed, near flag. vB: neon position. vC: neon colour
uniform sampler2D uBr,uBrN;uniform vec3 uPal[4];
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),alb,E=vec3(0.);float r=.8,m=0.,sd=vA.x,st=vD.w;
  bool side=abs(vLN.x)>.5,top=abs(vLN.y)>.5;
  float W=side?vD.z:vD.x;vec2 q=vec2((side?vL.z*sign(vLN.x):-vL.x*sign(vLN.z))+W*.5,vL.y);
  vec3 T=vec3(-vN.z,0.,vN.x);                       // horizontal tangent along +q.x
  float px=max(fwidth(q.x),fwidth(q.y));
  if(top){alb=vec3(.03);r=.5;}
  else{
    vec2 buv=q/vec2(3.2,3.2);vec4 b=texture2D(uBr,buv);vec3 bn=texture2D(uBrN,buv).xyz*2.-1.;
    float grime=texture2D(uGr,q*.031+sd).r,streak=texture2D(uGr,q*vec2(.11,.012)+sd).b;
    if(st<.5){b.rgb=mix(vec3(dot(b.rgb,vec3(.4,.4,.2))),b.rgb,.70);alb=b.rgb*mix(vec3(1.),mix(vec3(1.25,.95,.8),vec3(.7,.75,.9),fract(sd*7.)),.8);r=b.a;}
    else{vec2 p=q/vec2(1.6,1.7);vec2 g=abs(fract(p)-.5);float ln=smoothstep(.5-.02-px*.4,.5-px*.2,max(g.x,g.y));
      alb=mix(vec3(.075,.08,.09),vec3(.11,.10,.095),fract(sd*5.))*(.75+.5*h21(floor(p)))*(1.-.7*ln);r=.45+.3*grime;bn=vec3(0.,0.,1.);m=st>1.5?.5:.15;}
    alb*=.75+1.3*grime;alb*=mix(1.,.6,smoothstep(.45,.75,streak));
    float wet=smoothstep(.42,.62,streak);r=mix(r,.28,wet*.7);
    if(uPBR<.5){alb=vec3(.12);r=.9;m=0.;bn=vec3(0.,0.,1.);}
    N=normalize(T*bn.x*(st<.5?1.:0.)+vec3(0.,1.,0.)*bn.y+N*bn.z);

    // windows: all of them are lit
    float gf=(vA.y>.5&&vP.y<vL.y+1.)?4.3:0.;bool shop=q.y<gf;
    float bw=st>1.5?2.4:mix(2.7,3.6,fract(sd*3.)),fh=st>1.5?3.:3.5;
    float nb=max(floor((W-1.)/bw),1.);vec2 mg=vec2((W-nb*bw)*.5,gf);
    if(shop){bw=(W-1.6)/3.;nb=3.;mg=vec2(.8,0.);fh=4.3;}
    vec2 w=(q-mg)/vec2(bw,fh),id=floor(w),f=fract(w);
    vec2 a=shop?vec2(.05,.10):st>1.5?vec2(.10,.2):mix(vec2(.24,.2),vec2(.16,.25),step(.5,fract(sd*11.))),bb=shop?vec2(.95,.80):vec2(1.-a.x,.84);
    vec2 aa=vec2(px)/vec2(bw,fh);
    vec2 i2=smoothstep(a-aa,a+aa,f)*(1.-smoothstep(bb-aa,bb+aa,f));
    float inr=step(0.,w.x)*step(w.x,nb)*step(q.y,vD.y-1.3),open=i2.x*i2.y*inr;
    // the glass sits behind the wall: shift the lookup along the view ray, what falls outside is the reveal
    vec3 vr=vec3(dot(-V,T),-V.y,max(dot(V,normalize(vN)),.08));float dep=(shop?.35:.20)*smoothstep(.5,.12,px);
    vec2 f2=f+vr.xy/vr.z*dep/vec2(bw,fh);vec2 i3=smoothstep(a-aa,a+aa,f2)*(1.-smoothstep(bb-aa,bb+aa,f2));
    float win=open*i3.x*i3.y,rev=open-win;f=mix(f,f2,win);
    vec2 fr=vec2(.12)/vec2(bw,fh);vec2 o2=smoothstep(a-fr-aa,a-fr+aa,f)*(1.-smoothstep(bb+fr-aa,bb+fr+aa,f));
    float frame=o2.x*o2.y*step(0.,w.x)*step(w.x,nb)*step(q.y,vD.y-1.3)-win;
    alb=mix(alb,alb*.55+vec3(.02),rev);r=mix(r,.8,rev);if(rev>.5){vec2 o=f2-.5;N=abs(o.x*bw)/bw>abs(o.y*fh)/fh?-T*sign(o.x):vec3(0.,-sign(o.y),0.);}
    float mul=min(abs(f.x-.5)*bw,abs(f.y-mix(a.y,bb.y,.62))*fh);
    float bar=shop?0.:(1.-smoothstep(.035,.035+px,mul))*win;win-=bar;frame+=bar;
    alb=mix(alb,st<.5?vec3(.13,.125,.12):vec3(.03),clamp(frame,0.,1.));
    vec2 hv=h22(id+floor(sd*913.));float hh=h21(id*1.7+sd*77.);
    vec3 lc=hv.x<.50?vec3(1.,.47,.15):hv.x<.78?vec3(1.,.66,.36):hv.x<.90?vec3(.50,.78,1.):mix(vec3(.9),uPal[int(hh*3.99)],.75);
    float li=mix(.22,1.5,pow(hv.y,2.));if(shop){li=.72;lc=mix(vec3(1.,.66,.40),uPal[int(hh*3.99)],.30);}
    // interior mapping: trace the view ray into a fake room behind the glass
    vec3 rd=vec3(dot(-V,T),-V.y,max(dot(V,normalize(vN)),.02));vec3 ro=vec3(f*vec2(bw,fh),0.);vec3 bx=vec3(bw,fh,shop?6.:3.6);
    vec3 tt=vec3(((rd.x>0.?bx.x:0.)-ro.x)/rd.x,((rd.y>0.?bx.y:0.)-ro.y)/rd.y,bx.z/rd.z);
    if(abs(rd.x)<1e-4)tt.x=1e3;if(abs(rd.y)<1e-4)tt.y=1e3;
    float th=min(tt.x,min(tt.y,tt.z));vec3 hp=ro+rd*th;
    float room=.35+.65*exp(-hp.z*.24);if(th==tt.y)room*=rd.y>0.?1.5:.35;if(th==tt.z)room*=.55+.4*step(.5,fract(hp.x*.7+hh*3.))*step(hp.y,2.1);
    room*=.6+.6*smoothstep(0.,fh,hp.y);
    vec3 tint=vec3(1.);
    if(shop){ // shelves of goods, a strip light in the ceiling
      vec2 sp=vec2((th==tt.x?hp.z:hp.x)+.003,hp.y);float row=floor(sp.y/.46),iw=.13+.12*h21(vec2(row,sd*31.));float it=floor(sp.x/iw);vec2 g=vec2(fract(sp.x/iw),fract(sp.y/.46));
      float ih=.45+.42*h21(vec2(it,row)+id),on=step(.10,g.y)*step(g.y,ih)*step(.06,g.x)*step(g.x,.94);vec3 pc=.05+.42*vec3(h21(vec2(it,row+3.)),h21(vec2(it,row+9.)),h21(vec2(it,row+15.)));
      if(th==tt.y)room=rd.y>0.?.25+4.*step(abs(hp.x-bw*.5),.12):.16+.2*exp(-hp.z);
      else if(h21(id*3.1+sd*53.)>.42){ // cafe or bar: panelled wall, counter, posters, pendant lamps
        float hx=th==tt.x?hp.z:hp.x;vec3 wall=mix(vec3(.30,.16,.08),mix(vec3(.12,.16,.17),uPal[int(hh*3.99)]*.35,.5),step(.5,hv.x));tint=wall*(.75+.25*step(.06,fract(hx*1.6)));
        vec2 po=vec2(fract(hx*.62+hv.y)-.5,(hp.y-1.95));if(abs(po.x)<.24&&abs(po.y)<.42)tint=mix(vec3(.42,.36,.28),uPal[int(h21(vec2(floor(hx*.62+hv.y),hh))*3.99)]*.6,step(.12,abs(po.y)));
        if(hp.y<1.08)tint=vec3(.07,.045,.03)*(1.+1.5*step(1.02,hp.y));room=(.35+1.5*exp(-pow(abs(fract(hx*.9)-.5)*2.6,2.)-abs(hp.y-2.2)*1.1))*exp(-hp.z*.06);
        vec2 qd=vec2((fract((ro.x+rd.x/rd.z*2.2)*.9)-.5)/.9,ro.y+rd.y/rd.z*2.2-2.75);room+=7.*smoothstep(.13,.08,length(qd*vec2(1.,1.4)))*step(0.,bw-(ro.x+rd.x/rd.z*2.2))*step(0.,ro.x+rd.x/rd.z*2.2);}
      else{float far=smoothstep(.17,.05,px);pc=mix(vec3(dot(pc,vec3(.33))),pc,.75);tint=mix(vec3(.17),mix(vec3(.05),pc,on),far);tint=mix(tint,vec3(.42),step(g.y,.07)*far);room=(.55+.35*g.y)*exp(-hp.z*.10);if(sp.y>2.8){tint=vec3(.34);room=.5+.5*smoothstep(4.3,3.2,sp.y);}}
      float px0=1.+hh*bw*.6,bod=min(length((vec2(hp.x,hp.y)-vec2(px0,.95))*vec2(1.,.36))-.24,length(vec2(hp.x,hp.y)-vec2(px0,1.62))-.12);room*=1.-.9*step(bod,0.)*step(.55,hv.x)*step(.5,hp.z);
    }else{ // wall picture, furniture line, lamp glow
      float hx=th==tt.x?hp.z:hp.x;if(th!=tt.y){room*=mix(1.,.30,step(hp.y,.75+.5*h21(vec2(floor(hx*1.1),hh))));room*=1.-.55*step(abs(hx-1.2-hv.y),.32)*step(abs(hp.y-1.75),.24);}
      else if(rd.y>0.)room*=1.+5.*exp(-dot(hp.xz-vec2(bw*.5,1.5),hp.xz-vec2(bw*.5,1.5))*9.);
      tint=mix(vec3(1.),vec3(.95,.86,.74),hh);
      float cl=step(.42,hh),cu=mix(.12,.62,hv.x);float cur=cl*max(step(f.x,mix(a.x,.5,cu)),step(mix(bb.x,.5,cu),f.x));   // drawn curtains
      float fold=.5+.5*sin(f.x*bw*34.+sin(f.y*5.+hh*9.));room=mix(room,.20+.26*mix(.5,fold,smoothstep(.06,.02,px)),cur);
    }
    room=mix(room,.6,smoothstep(.25,1.1,px));
    vec3 we=lc*li*room*tint;
    vec3 mean=mix(vec3(1.,.66,.40),uPal[int(fract(sd*17.)*3.99)],.15)*.13;
    E+=mix(we*win,mean,smoothstep(1.1,2.6,px));
    alb=mix(alb,vec3(.01),win);r=mix(r,.12,win);if(win>.5)N=normalize(vN);
    if(st>1.5){float v=abs(q.x-W*.5);E+=vC.rgb*3.*(1.-smoothstep(.12,.12+px,v))*step(.6,fract(sd*29.));}
  }
  if(!top){alb*=mix(.35,1.,smoothstep(0.,2.2,vP.y));                      // dirt and occlusion where wall meets pavement
    alb*=1.-.35*smoothstep(.9,0.,vD.y-vL.y);}
  vec3 c=lit(vP,N,V,alb,r,m);
  // the building's own neon washes over its bricks
  if(vC.w>0.){vec3 d=vec3(vB.x,clamp(vL.y,vB.y-vB.w,vB.y+vB.w),vB.z)-vL;float q2=dot(d,d);float ya=atan(vN.z,vN.x)-atan(vLN.z,vLN.x);
    vec3 Lw=rotY(normalize(d),ya);c+=ggx(N,V,Lw,alb,r,m)*vC.rgb*vC.w*95./(q2+2.);}
  if(uGI>.5&&!top){float nv=max(dot(N,V),0.),g=1.-r;float Fb=.04+.96*pow(1.-nv,5.);float nr=smoothstep(110.,40.,length(vP-uEnvP));c+=env(vP,reflect(-V,N),r)*Fb*g*g*nr;}
  float dist;c=fog(c+E*1.9,vP,dist);gl_FragColor=vec4(c,dist);
}`;

// Instanced boxes: posts, pipes, ducts, barriers, light strips, pickups, flyers
const F_PROP =
  LIB +
  /* glsl */ `
varying vec3 vP,vL,vN,vLN;varying vec4 vD,vA,vB,vC; // vA: colour + glow
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),alb=vA.rgb,E=vec3(0.);float r=.6,m=.2,k=vD.w;
  vec2 uv=(abs(vLN.y)>.5?vL.xz:abs(vLN.x)>.5?vL.zy:vL.xy)*.38+vP.xz*.0003;
  vec4 g=texture2D(uGr,uv);
  if(k>2.5){alb*=.5+g.r;r=.55+.4*g.b;m=0.;}
  else if(k>1.5&&uPBR>.5){float ru=smoothstep(.40,.56,g.r+g.b*.12);alb=mix(alb,mix(vec3(.05,.018,.01),vec3(.30,.085,.02),g.b),ru);r=mix(.35,.92,ru);m=mix(.8,0.,ru);}
  else{alb*=.6+.7*g.r;r=.35+.4*g.b;m=.5;}
  if(uPBR<.5){alb=vec3(.12);r=.9;m=0.;}
  if(vA.w>0.){E=vA.rgb*vA.w;E*=1.+.25*(1.-abs(dot(N,V)));alb=vec3(.02);}
  float dist;vec3 c=fog(lit(vP,N,V,alb,r,m)+E,vP,dist);gl_FragColor=vec4(c,dist);
}`;

const F_SIGN =
  LIB +
  /* glsl */ `
varying vec3 vP,vL,vN,vLN;varying vec4 vD,vA,vB,vC; // vA: atlas rect, vB: tube colour + seed, vC: panel colour + power
uniform sampler2D uAt;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),E=vec3(0.),alb=vec3(.03);
  if(abs(vLN.z)>.5){
    vec2 u=vec2(vL.x/vD.x*sign(vLN.z)+.5,vL.y/vD.y);vec3 t=texture2D(uAt,vA.xy+u*vA.zw).rgb;
    float fl=1.;if(vB.w>.86)fl=.35+.65*step(.32,h11(floor(uT*13.)+vB.w*91.));
    float scan=.86+.14*sin(vL.y*42.-uT*5.);
    E=(vB.rgb*t.g*2.6+mix(vB.rgb,vec3(1.),.62)*t.r*4.6+vC.rgb*t.b*1.1*scan)*fl*vC.w;
  }else E=vC.rgb*.5;
  float dist;vec3 c=fog(lit(vP,N,V,alb,.4,.2)+E,vP,dist);gl_FragColor=vec4(c,dist);
}`;

// ---------- Cars: clearcoat paint, chipped steel, rust and scratches from the baked maps ----------
// parts: 0 body 1 greenhouse 2 white light 3 tail light 4 trim 5 tyre 6 wheel 7 accent glow 8 lamp glass 9 bare metal
const V_CAR = /* glsl */ `
attribute float part;attribute vec3 piv;attribute vec3 iPos,iRot,iCol;attribute vec4 iM,iU; // iM: wear, brake, spin, steer. iU: accent colour, speed
varying vec3 vP,vL,vN,vLN,vCol,vPv;varying vec4 vM,vU;varying float vPart,vYaw;
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
vec3 rx(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
vec3 rz(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);}
uniform vec4 uRelP;
void main(){vec3 p=position,n=normal;bool wh=part>4.5&&part<6.5;
if(wh&&piv.z<0.){p=rotY(p-piv,iM.w)+piv;n=rotY(n,iM.w);}
vL=position;vLN=normal;vPv=piv;if(!wh){p=rz(rx(p,iRot.y),iRot.z);n=rz(rx(n,iRot.y),iRot.z);}
vN=rotY(n,iRot.x);vP=rotY(p,iRot.x)+iPos;vCol=iCol;vM=iM;vU=iU;vPart=part;vYaw=iRot.x;
#ifdef HERO
if(uRelP.w>.5){vec3 q=rotY(p,iRot.x)+uRelP.xyz;vP=q+cameraPosition;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*q,1.);return;}
#endif
gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const F_CAR =
  LIB +
  /* glsl */ `
varying vec3 vP,vL,vN,vLN,vCol,vPv;varying vec4 vM,vU;varying float vPart,vYaw;
uniform float uCock;uniform sampler2D uRear;
void main(){
#ifdef HERO
  if(uCock>.5&&vL.z>-1.03&&!(abs(vL.x)>.87&&vL.y>.76&&vL.z<-.38&&vL.z>-.62))discard;
#endif
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),L=vL,ln=normalize(vLN),alb=vec3(.02),E=vec3(0.);float r=.5,m=0.,coat=0.,glass=0.,occ=1.;
  if(!gl_FrontFacing)N=-N;
  float k=floor(vPart+.5),dc=length(vP-cameraPosition);vec3 Ng=N;
#ifdef HERO
  if(uCock>.5&&vL.z>-.62&&vLN.z>.6&&k<.5){vec2 u=vec2((abs(vL.x)-.955)/.17,(vL.y-.83)/.10);float e=max(abs(u.x),abs(u.y));vec2 w=vec2(vL.x>0.?.80-u.x*.22:.20-u.x*-.22,.5+u.y*.8);   // door mirror glass
    vec3 c=e<.44?min(texture2D(uRear,vec2(1.-w.x,w.y)).rgb,vec3(4.))*.85:vec3(.004);gl_FragColor=vec4(c,2.5);return;}
#endif
  if(k<1.5){
    vec2 wc=vec2(abs(L.z)-1.38,L.y-.345);if(k<.5&&abs(L.x)>.55&&length(wc)<.385)discard;
    if(!gl_FrontFacing&&k<.5){gl_FragColor=vec4(0.,0.,0.,dc);return;}
    vec3 an=abs(ln),T,B;vec2 uv;
    if(an.x>an.y&&an.x>an.z){uv=L.zy;T=vec3(0.,0.,1.);B=vec3(0.,1.,0.);}
    else if(an.y>an.z){uv=L.zx;T=vec3(0.,0.,1.);B=vec3(1.,0.,0.);}else{uv=L.xy;T=vec3(1.,0.,0.);B=vec3(0.,1.,0.);}
    uv=uv*.41+vCol.rg*3.;
    vec4 g=texture2D(uGr,uv),g2=texture2D(uGr,uv*2.9+.31);vec3 gn=texture2D(uGrN,uv*1.7).xyz*2.-1.;
    float wear=vM.x,e=fwidth(L.z)+fwidth(L.y)+.0015;
    // windows are cut out of the greenhouse in its own station/profile coordinates
    float gl=0.,seal=0.;
    if(k>.5){vec2 h=vPv.xy;vec2 w=fwidth(h)+1e-4;
      #define BX(u0,u1,v0,v1) (smoothstep(u0-w.x,u0+w.x,h.x)*(1.-smoothstep(u1-w.x,u1+w.x,h.x))*smoothstep(v0-w.y,v0+w.y,h.y)*(1.-smoothstep(v1-w.y,v1+w.y,h.y)))
      float sl=h.y*1.1;gl=max(BX(.10,1.86,.56,2.),BX(4.15,5.65,.60,2.));gl=max(gl,BX((.55+sl),(3.05),.07,.44));gl=max(gl,BX(3.17,(5.1-sl*1.5),.07,.44));
      seal=max(max(BX(.0,1.96,.53,2.),BX(4.05,5.75,.565,2.)),BX((.42+sl),(5.25-sl*1.5),.03,.475));}
    // rust starts where water sits: sills, arches, seams
    float f=g.r*.62+g2.r*.38+.15*smoothstep(.50,.18,L.y)+.13*smoothstep(.70,.40,length(wc))*step(.5,abs(L.x))+.08*smoothstep(1.7,2.2,L.z)+(wear-.5)*.30;
    float rust=smoothstep(.622,.652,f),chip=smoothstep(.610,.618,f)*(1.-rust);
    float sc=max(smoothstep(.3,.7,g.g),smoothstep(.35,.7,texture2D(uGr,uv*vec2(.55,1.7)+.6).g))*smoothstep(.05,.6,wear)*(1.-rust);
    float line=0.;                                 // panel gaps: doors, bonnet, boot
    #define GAP(x) (1.-smoothstep(.004,.004+e,abs(x)))
    if(k<.5){float sd=step(.55,abs(L.x))*step(.24,L.y);line=max(line,GAP(L.z-.86+.12*(L.y-.5))*sd);line=max(line,GAP(L.z+.62-.1*(L.y-.5))*sd);
      line=max(line,GAP(L.z-1.58)*step(.7,an.y)*step(abs(L.x),.78));line=max(line,GAP(abs(L.x)-.78+.06*(L.z+1.)*step(L.z,0.))*step(.7,an.y)*step(1.5,abs(L.z-.0)+.5)*step(L.z,-.98));line=max(line,GAP(L.y-.27)*step(abs(L.z),.86)*step(.5,an.x));}
    alb=vCol;m=0.;r=.42;coat=1.;
    float flake=h21(floor(uv*900.));alb*=.9+.35*flake*smoothstep(9.,2.,dc);alb*=.88+.24*smoothstep(.3,.7,g.r);
    float dirt=smoothstep(.62,.16,L.y)*.75*smoothstep(.25,.7,g2.r+.2)+.12*g.b;
    if(uPBR>.5){
      float bare=max(chip,sc*.75);alb=mix(alb,vec3(.42,.41,.39),bare);m=mix(m,1.,bare);r=mix(r,.34,bare);coat*=1.-bare;
      vec3 rc=mix(vec3(.055,.020,.011),vec3(.26,.088,.026),smoothstep(.3,.7,g2.b));rc=mix(rc,vec3(.36,.16,.055),smoothstep(.60,.72,g2.r)*.6);
      alb=mix(alb,rc,rust);m=mix(m,0.,rust);r=mix(r,.94,rust);coat*=1.-rust;
      alb=mix(alb,alb*vec3(.62,.40,.28),(1.-rust)*smoothstep(.53,.61,f)*.6);  // rust bleeding under the paint
      alb=mix(alb,vec3(.045,.038,.030),dirt*(1.-rust));coat*=1.-dirt*.9;r=mix(r,.8,dirt);
      float amt=rust*.65+sc*.3;vec3 pn=T*gn.x*amt+B*gn.y*amt;
      // standing raindrops on the upper surfaces
      vec2 dq=uv*95.,di=floor(dq);vec2 dh=h22(di);vec2 dv=fract(dq)-.5-(dh-.5)*.5;float dr=length(dv)/(.10+.20*dh.x);float drop=step(dr,1.)*step(.45,dh.y)*smoothstep(7.,3.,dc)*smoothstep(.1,.5,ln.y);
      pn+=(T*dv.x+B*dv.y)*drop*1.7;coat=max(coat,drop*.9);
      N=normalize(N+rotY(pn,vYaw));Ng=normalize(mix(Ng,N,max(drop,.25*sc)));
    }else{alb=vCol;r=.9;coat=0.;line=0.;}
    alb*=1.-line*.95;coat*=1.-line;
    alb=mix(alb,vec3(.008),seal);m*=1.-seal;r=mix(r,.35,seal);coat=mix(coat,.5,seal);glass=gl;
  }
  else if(k<2.5)E=vec3(.86,.94,1.)*(L.z<0.?10.:.55);
  else if(k<3.5){float seg=.75+.25*step(.10,fract(L.x*11.+.05));E=vec3(1.,.022,.018)*(1.5+vM.y*7.)*seg;}
  else if(k<4.5){alb=vec3(.016)*(.6+texture2D(uGr,L.zy+L.x).r);r=.62;occ=smoothstep(.0,.5,L.y)*.8+.2;}
  else if(k<5.5){float rr=length(L.zy-vPv.zy);alb=vec3(.014)*(.8+.5*texture2D(uGr,L.zy*1.7).r);r=.82;float tr=step(.335,rr);alb*=1.-.5*tr*step(.7,fract(L.x*26.));alb=mix(alb,vec3(.03,.026,.022),.35);}
  else if(k<6.5){ // five split spokes over a brake disc, smeared by rotation
    vec2 p=L.zy-vPv.zy;float rr=length(p),a=atan(p.y,p.x)+vM.z,bl=smoothstep(6.,26.,abs(vU.w)),ca=cos(a*5.);
    float sp=smoothstep(.10,.32,ca)*(1.-smoothstep(.86,.95,ca)*smoothstep(.09,.16,rr));sp=mix(sp,.36,bl);sp=max(sp,smoothstep(.066,.058,rr));sp=max(sp,smoothstep(.225,.232,rr));
    float cal=step(abs(atan(p.y,p.x)-2.4),.42)*step(.10,rr)*step(rr,.215);
    vec3 back=rr<.205?mix(vec3(.10),vec3(.17,.165,.16),step(.10,rr))*(.7+.3*sin(rr*900.)*smoothstep(4.,2.,dc)):vec3(.012);back=mix(back,vU.rgb*.35+.02,cal);
    alb=mix(back*.6,vec3(.20,.195,.19)*(.7+.5*texture2D(uGr,L.zy*1.3).r),sp);m=mix(.6,.95,sp);r=.36;occ=mix(.5,1.,sp);
    N=normalize(N+rotY(vec3(0.,p.y,p.x)*(rr<.23?-1.6:1.2)*sp,vYaw));}
  else if(k<7.5)E=vU.rgb*3.2;
  else if(k<8.5){alb=vec3(.01);r=.08;coat=1.;E=L.z>0.?vec3(.09,.002,.002)*(1.+vM.y*3.):vec3(.02);}
  else{alb=vec3(.42,.40,.38);m=1.;r=.32;}
  vec3 c=lit(vP,N,V,alb,r,m)*occ;
  vec3 R=reflect(-V,N);float nv=max(dot(N,V),0.);vec3 F0=mix(vec3(.04),alb,m);
  vec3 F=F0+(max(vec3(1.-r),F0)-F0)*pow(1.-nv,5.);c+=env(vP,R,r)*F*occ*(k>1.5&&k<3.5||k>6.5&&k<7.5?0.:1.)*(1.-r*.45);
  if(coat>0.){float Fc=(.045+.955*pow(1.-max(dot(Ng,V),0.),5.))*coat;c=c*(1.-Fc)+(env(vP,reflect(-V,Ng),.03)+ggx(Ng,V,normalize(uHLp-vP),vec3(0.),.2,0.)*0.)*Fc;}
  if(glass>0.){vec3 Rg=reflect(-V,normalize(vN)*(gl_FrontFacing?1.:-1.));float Fg=.05+.95*pow(1.-max(dot(normalize(vN),V),0.),5.);
    vec3 in_=vec3(.004,.005,.006)+env(vP,-V,.6)*.045*smoothstep(.75,1.05,L.y);c=mix(c,in_*(1.-Fg)+env(vP,Rg,.0)*Fg*1.1,glass);}
  c+=vU.rgb*alb*.35*smoothstep(.45,.1,L.y);
  float dist;c=fog(c+E,vP,dist);gl_FragColor=vec4(c,dist);
}`;

// ---------- 3. Road: one quad, a mirror image of the city, and a wetness map ----------
const V_ROAD = `varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const F_ROAD =
  LIB +
  /* glsl */ `
varying vec3 vP;uniform sampler2D uRef;uniform vec2 uRes;uniform float uMir;uniform vec3 uUG;uniform vec2 uLine;
float cen(float s){float r=smoothstep(60.,520.,s);return r*(55.*sin(s*.0057)+16.*sin(s*.017+1.3));}
void main(){
  vec3 V=cameraPosition-vP;float dist=length(V);V/=dist;float s=-vP.z,f0=cen(s),sl=cen(s+.5)-cen(s-.5),ca=inversesqrt(1.+sl*sl);
  float d=(vP.x-f0)*ca,ad=abs(d),px=fwidth(d)+1e-4;float ls=s/ca;
  vec2 w=vP.xz;vec4 g=texture2D(uGr,w*.021),g2=texture2D(uGr,w*.19),g3=texture2D(uGr,w*.9);
  float road=1.-smoothstep(8.3,8.35,ad);
  float pud=smoothstep(.40,.56,g.r*.75+g2.r*.25);pud=mix(pud*.55,pud,road);
  float tyre=(smoothstep(.55,.1,abs(abs(mod(ad,4.)-2.)-.8)))*road;pud=clamp(pud+tyre*.28,0.,1.);
  vec4 g4=texture2D(uGr,w*2.6);
  float crack=smoothstep(.028,.0,abs(g2.r-.5))*smoothstep(.50,.62,g.b)*(1.-pud);
  float patch_=step(.82,h21(floor(vec2(d*.5+.5,ls/7.))))*road;
  vec3 alb=mix(vec3(.030,.030,.032),vec3(.075,.074,.072),smoothstep(.52,.72,g4.b)*.7)*(.55+.9*g2.r);
  alb*=mix(1.,.62,patch_);alb*=1.-.75*crack;alb*=mix(1.,.45,pud);float r=mix(.50+.12*g3.b,.05,pud);
  if(road<.5){vec2 t=abs(fract(vec2(d,ls)/1.4)-.5);float j=smoothstep(.47,.49,max(t.x,t.y))*smoothstep(.4,.1,px);alb=vec3(.055,.053,.05)*(.5+g2.r)*(1.-.7*j);}
  // paint and LED lines
  vec3 E=vec3(0.);float dash=step(fract(ls/9.),.38);
  float l1=(1.-smoothstep(.07,.07+px,abs(ad-4.)))*dash,l2=1.-smoothstep(.06,.06+px,abs(ad-.17)),l3=1.-smoothstep(.09,.09+px,abs(ad-7.55));
  float worn=smoothstep(.30,.48,g3.r*.5+g2.b*.5)*(1.-.7*crack);
  alb=mix(alb,vec3(.50,.50,.47),clamp(l1+l3,0.,1.)*.8*worn);alb=mix(alb,vec3(.62,.36,.05),l2*.85*worn);
  for(int i=0;i<2;i++){float a=s-(i==0?uLine.x:uLine.y);if(a>0.&&a<2.4&&ad<8.2){float ch=mod(floor(a/.6)+floor((d+20.)/.6),2.);alb=mix(vec3(.02),vec3(.7),ch)*(.6+.4*worn);r=max(r,.25);pud*=.5;}}
  // rain rings
  vec2 n=((texture2D(uGrN,w*.35).xy-.5)*.35+(texture2D(uGrN,w*1.7).xy-.5)*.5*smoothstep(30.,6.,dist))*(1.-pud*.88)+(texture2D(uGrN,w*.06+uT*.006).xy-.5)*.10;
  if(dist<45.)for(int i=0;i<2;i++){vec2 q=w*(1.3+float(i)*.6)+float(i)*7.3,id=floor(q);vec2 h=h22(id);float tm=fract(uT*.9+h.x*7.);vec2 c=fract(q)-.5-(h-.5)*.5;
    float l=length(c),wv=sin((l-tm*.42)*46.)*smoothstep(.07,.0,abs(l-tm*.42))*(1.-tm);n+=c/max(l,.01)*wv*.32*smoothstep(45.,12.,dist);}
  vec3 N=normalize(vec3(n.x*.5,1.,n.y*.5));
  if(uPBR<.5){alb=vec3(.05);N=vec3(0.,1.,0.);}
  vec3 c=lit(vP,N,V,alb,max(r,.22),0.);
  float sh=1.,ug=0.;
  for(int i=0;i<7;i++){vec3 q=vec3(w.x-uSh[i].x,0.,w.y-uSh[i].y);if(dot(q,q)>60.)continue;q=toCar(q,uSh[i]);float b=length(max(abs(q.xz)-vec2(.62,1.75),0.));
    sh*=1.-(1.-smoothstep(0.,.55,b))*mix(.93,.80,uGI);if(i==0)ug=exp(-b*2.1);}
  c*=sh;
  // planar reflection: same pixel, mirrored horizontally by the mirror camera's handedness
  float nv=max(dot(N,V),0.),F=mix(.16,1.,pow(1.-nv,2.6));
  if(uMir>.5){
    vec2 uv=gl_FragCoord.xy/uRes;uv.x=1.-uv.x;float k=1./(1.+dist*.07);
    vec2 o=vec2(-n.x,n.y)*(.16*k+.012);float lod=r*5.5;vec3 rf=vec3(0.);float tw=0.;
    float st=(.002+.07*r)*(.35+k);
    for(int i=-3;i<=3;i++){float x=float(i),wt=exp(-x*x*.18);rf+=min(textureLod(uRef,clamp(uv+o+vec2(0.,x*st*.5),.001,.999),lod).rgb,vec3(14.))*wt;tw+=wt;}
    rf/=tw;c+=rf*F*mix(.42,1.06,pud)*mix(.6,1.,road)*mix(1.,sh,.55);
  }else c+=skyc(vec3(0.,.3,0.))*.12*F;
  c+=uUG*ug*(.05+.35*pud)*.6;
  float dd;c=fog(c+E*sh,vP,dd);gl_FragColor=vec4(c,dd);
}`;

const V_SKY = `varying vec3 vR;void main(){vR=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`;
const F_SKY =
  LIB +
  `varying vec3 vR;void main(){vec3 r=normalize(vR);vec3 c=skyc(r);float n=texture2D(uGr,r.xz/(abs(r.y)+.25)*.12+uT*.0015).r;
c*=.72+.75*smoothstep(.3,.7,n);gl_FragColor=vec4(c,700.);}`;

// rain and sparks: instanced camera-facing streaks
const V_RAIN = /* glsl */ `
attribute vec3 iS;uniform vec3 uVel;uniform float uT;varying float vA;varying vec2 vU;
void main(){vec3 bx=vec3(44.,18.,44.);vec3 vel=vec3(1.2,-15.,0.);
vec3 p=iS*bx+vel*uT*(.85+.3*iS.x);p=mod(p-cameraPosition+bx*.5,bx)-bx*.5+cameraPosition;
vec3 dir=normalize(vel-uVel*.55);float len=.35+length(uVel)*.010;vec3 v=normalize(p-cameraPosition),sd=normalize(cross(dir,v));
vU=position.xy;vec3 q=p+dir*position.y*len+sd*position.x*.011;float dd=length(p-cameraPosition);
vA=smoothstep(22.,9.,dd)*smoothstep(1.2,3.,dd);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`;
const F_RAIN =
  LIB +
  `varying float vA;varying vec2 vU;void main(){gl_FragColor=vec4((uFogA*1.6+vec3(.10,.13,.15))*vA*(1.-abs(vU.x))*(1.-vU.y*vU.y)*.55,0.);}`;
const V_FX = /* glsl */ `
attribute vec3 iP,iQ;attribute vec4 iC;varying vec4 vC;varying vec2 vU;
void main(){vec3 d=iQ-iP,v=normalize(iP-cameraPosition);vec3 s=normalize(cross(d+vec3(1e-4,1e-4,0.),v));vec3 p=mix(iP,iQ,position.y*.5+.5)+s*position.x*iC.w;
vC=iC;vU=position.xy;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const F_FX = `precision highp float;varying vec4 vC;varying vec2 vU;void main(){float a=1.-vU.x*vU.x;gl_FragColor=vec4(vC.rgb*a*a*(1.-vU.y*vU.y),0.);}`;

// ---------- 5. Volumetric light: march the fog, gather lamps and headlight cones ----------
const V_FS = `varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const F_VOL =
  LIB +
  /* glsl */ `
varying vec2 vUv;uniform sampler2D uScene;uniform vec3 uRt,uUp,uFw;uniform vec4 uBm[8],uBd[8],uSk[4];uniform vec3 uSkD[4];uniform float uFr;
float fogn(vec3 p){vec3 q=p+vec3(uT*1.1,-uT*.25,uT*.5);return .25+1.7*texture2D(uGr,q.xz*.013+q.y*.017).r*(.35+1.3*texture2D(uGr,q.xy*.021+q.z*.007).r);}
void main(){
  vec3 rd=normalize(uFw+(vUv.x*2.-1.)*uRt+(vUv.y*2.-1.)*uUp),ro=cameraPosition,c=vec3(0.);
  float D=texture2D(uScene,vUv).a,mx=min(D,150.);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588,vec2(.06711056,.00583715))));
  float pt=0.;
  for(int i=0;i<STEPS;i++){
    float x=(float(i)+j)/float(STEPS),t=mx*x*x*.7+mx*x*.3,dt=t-pt;pt=t;vec3 p=ro+rd*t;
    float dn=fogn(p)*exp(-max(p.y,0.)*.03),near=mix(.05,1.,smoothstep(5.,18.,t));vec3 a=vec3(0.);
    float fi=-p.z/SP-uLamp0;int i0=int(floor(fi));
    for(int k=0;k<2;k++){int q=clamp(i0+k,0,NL-1);vec3 v=p-uLamp[q].xyz;float dw=-v.y;float rr=length(v.xz);
      float cw=.30+max(dw,0.)*.34;float cone=dw>-.1?smoothstep(cw,cw*.45,rr)*.6+smoothstep(cw*.7,0.,rr)*.5:0.;
      a+=uLampC[q]*(cone*30./(1.+dw*dw*.028)*near+.10/(dot(v,v)*.3+1.));}
    for(int k=0;k<NB;k++){vec3 v=p-uBm[k].xyz;float al=dot(v,uBd[k].xyz);if(al<0.||al>60.)continue;float rr=length(v-uBd[k].xyz*al),cw=.10+al*uBd[k].w;
      a+=vec3(.75,.92,1.)*uBm[k].w*(k<2?.55:1.6)*smoothstep(cw,cw*.25,rr)/(1.+al*al*.010)*smoothstep(60.,25.,al);}
    c+=a*dn*dt*exp(-t*.009);
  }
  c*=.0165;
  // searchlights far above the roofs: closest approach of the view ray to each beam axis
  for(int i=0;i<4;i++){vec3 o=uSk[i].xyz-ro,b=uSkD[i];float bb=dot(rd,b),e=dot(rd,o),f=dot(b,o),dn=max(1.-bb*bb,1e-3);
    float t=(e-bb*f)/dn,u=(bb*e-f)/dn;if(t>0.&&t<D&&u>0.){float l=length(rd*t-o-b*u),w=2.6+u*.04;c+=mix(vec3(.7,.95,1.),uFogA*8.,.4)*uSk[i].w*smoothstep(w,0.,l)*exp(-u*.004)*.34;}}
  gl_FragColor=vec4(c,1.);
}`;

// ---------- Ambient occlusion and one screen-space bounce: every sample asks "do you block me, and what colour are you?" ----------
const F_GI = /* glsl */ `precision highp float;varying vec2 vUv;uniform sampler2D uScene;uniform vec3 uRt,uUp,uFw;uniform vec2 uVPx;uniform float uFr;
vec4 S(vec2 u,out vec3 p){vec4 c=texture2D(uScene,u);p=normalize(uFw+(u.x*2.-1.)*uRt+(u.y*2.-1.)*uUp)*c.a;return c;}
void main(){
  vec3 P,a,b,c,d;vec4 s=S(vUv,P);float D=s.a;if(D>85.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  S(vUv+vec2(uVPx.x,0.),a);S(vUv-vec2(uVPx.x,0.),b);S(vUv+vec2(0.,uVPx.y),c);S(vUv-vec2(0.,uVPx.y),d);a-=P;b=P-b;c-=P;d=P-d;
  vec3 n=normalize(cross(dot(a,a)<dot(b,b)?a:b,dot(c,c)<dot(d,d)?c:d)),gi=vec3(0.);float occ=0.,ow=0.,asp=length(uUp)/length(uRt);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),r0=min(.62/D/length(uUp),.22),r1=min(3.2/D/length(uUp),.38);
  for(int i=0;i<TAPS;i++){float k=(float(i)+j)/float(TAPS),an=float(i)*2.39996+j*6.2832;vec2 dir=vec2(cos(an)*asp,sin(an));bool ao=i%2==0;
    vec3 q;vec4 t=S(vUv+dir*(ao?r0*sqrt(k):r1*k),q);vec3 v=q-P;float l=length(v)+1e-3,cs=max(dot(v/l,n)-.10,0.);
    if(ao){occ+=cs*smoothstep(1.5,.2,l);ow+=1.;}else gi+=min(t.rgb,vec3(5.))*cs/(1.+l*l*.35);}
  float f=smoothstep(85.,45.,D);gl_FragColor=vec4(gi/float(TAPS)*4.*f,mix(1.,clamp(1.-occ/ow*2.1,0.,1.),f));
}`;

// Smooths that noisy result at its own low resolution without crossing edges, so the full-size pass has little left to do
const F_GIB = /* glsl */ `precision highp float;varying vec2 vUv;uniform sampler2D uScene,uGiT;uniform vec2 uVPx;
void main(){float D=texture2D(uScene,vUv).a,w=0.;vec4 c=vec4(0.);for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=vUv+(vec2(x,y)+.5)*uVPx;float d=texture2D(uScene,q).a,k=exp(-abs(d-D)*3./(.4+D*.12))+1e-3;c+=texture2D(uGiT,q)*k;w+=k;}gl_FragColor=c/w;}`;

// ---------- 4. Bloom: threshold, then a 13-tap down / tent up pyramid ----------
const F_DOWN = /* glsl */ `precision highp float;varying vec2 vUv;uniform sampler2D uA,uB;uniform vec2 uPx;uniform float uFirst,uVolOn;
vec3 s(vec2 o){vec2 u=vUv+o*uPx;vec3 c=texture2D(uA,u).rgb;if(uFirst>.5){c+=texture2D(uB,u).rgb*uVolOn;c=min(c,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(.55,1.7,l);c/=1.+l*.06;}return c;}
void main(){vec3 c=s(vec2(0.))*.125+(s(vec2(-2.,-2.))+s(vec2(2.,-2.))+s(vec2(-2.,2.))+s(vec2(2.,2.)))*.03125
+(s(vec2(0.,-2.))+s(vec2(0.,2.))+s(vec2(2.,0.))+s(vec2(-2.,0.)))*.0625+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125;gl_FragColor=vec4(c,1.);}`;
const F_UP = /* glsl */ `precision highp float;varying vec2 vUv;uniform sampler2D uA,uB;uniform vec2 uPx;uniform float uK;
void main(){vec3 c=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.;c+=texture2D(uA,vUv+vec2(x,y)*uPx).rgb*w;}
gl_FragColor=vec4(texture2D(uB,vUv).rgb+c*uK,1.);}`;

// ---------- 6. Final: lens, composite, film curve, grade ----------
const F_FINAL = /* glsl */ `precision highp float;varying vec2 vUv;uniform sampler2D uScene,uVol,uBloom,uGiT;uniform vec2 uPx,uVPx,uGPx;
uniform float uVolOn,uBloomOn,uGrade,uT,uHurt,uGI,uLens,uShut;uniform vec3 uLift,uGam,uGain,uShT,uHiT,uRt,uUp,uFw,uCamP;uniform vec2 uSC;uniform vec4 uFoc,uSh[7];uniform mat4 uPVP;uniform float uGlass,uWipe,uAsp;
float h1(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
#define WT 1.7
#define WA 2.05
float ang(vec2 q,float side){vec2 d=q-vec2(side>0.?.62*uAsp:.10*uAsp,-.16);return atan(d.y,-d.x)-.35;}
float since(float a){float u=acos(clamp(1.-2.*a/WA,-1.,1.))/6.2832*WT;return min(mod(uT-u,WT),mod(uT+u,WT));}
// returns the refraction offset; z is the dark line of a wiper blade
vec3 glass(vec2 uv){vec2 q=vec2(uv.x*uAsp,uv.y),o=vec2(0.);float right=step(.42*uAsp,q.x),a=ang(q,right>.5?1.:-1.),len=length(q-vec2(right>.5?.62*uAsp:.10*uAsp,-.16));
  float in_=step(0.,a)*step(a,WA)*step(len,1.02)*uWipe,age=in_>.5?since(a):9.;
  for(int l=0;l<3;l++){float sc=l==0?16.:l==1?30.:52.;vec2 g=q*sc+float(l)*7.7,id=floor(g);float cyc=l==0?5.3:3.7,ph=h1(id+2.1)*cyc,n=floor((uT+ph)/cyc),tm=mod(uT+ph,cyc);vec2 h=vec2(h1(id+n*1.7),h1(id+n*3.1+9.));
    vec2 f=fract(g)-.5-(h-.5)*.55;f.x*=1.+.25*h.x;float r=(.11+.20*h.y)*smoothstep(0.,.25,tm)*smoothstep(cyc,cyc-.8,tm),d=length(f);
    float alive=step(tm+.02,age)*step(l==0?.62:.40,h1(id+n+5.));o+=f*smoothstep(r,r*.55,d)*alive*(l==0?.085:l==1?.05:.03);}
  float th=WA*(.5-.5*cos(6.2832*uT/WT));float bl=uWipe*smoothstep(.011,.006,abs(a-th)*len)*step(.16,len)*step(len,1.02);
  return vec3(o,bl);}
vec3 vol(vec2 u){vec3 c=vec3(0.);for(int y=-1;y<2;y+=2)for(int x=-1;x<2;x+=2)c+=texture2D(uVol,u+vec2(x,y)*uVPx*.6).rgb;return c*.25;}
vec4 gi(vec2 u,float D){vec4 c=vec4(0.);float w=0.;for(int y=-1;y<1;y++)for(int x=-1;x<1;x++){vec2 q=u+(vec2(x,y)+.5)*uGPx;float d=texture2D(uScene,q).a,k=exp(-abs(d-D)*3./(.4+D*.12))+1e-3;c+=texture2D(uGiT,q)*k;w+=k;}return c/w;}
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch: bright neon rolls off to white the way film does
vec3 agx(vec3 c){c=mat3(.842479062,.042328242,.042375655,.0784336,.878468636,.0784336,.079223745,.079166127,.879142974)*c;
  c=(clamp(log2(max(c,1e-10)),-12.47393,4.026069)+12.47393)/16.5;vec3 x2=c*c,x4=x2*x2;c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  return clamp(mat3(1.196879005,-.052896852,-.052971636,-.098020881,1.15190313,-.09804345,-.099029744,-.098961177,1.151073673)*c,0.,1.);}
void main(){
  vec2 p=vUv-.5,uv=vUv;float r2=dot(p,p),blade=0.;vec4 s0=texture2D(uScene,uv);
  if(uGlass>.5&&s0.a>1.9){vec3 g=glass(vUv);vec2 u=clamp(vUv-g.xy*vec2(1./uAsp,1.)*1.6,.002,.998);vec4 t=texture2D(uScene,u);if(t.a>1.9){s0=t;uv=u;p=uv-.5;}blade=g.z;}
  vec3 c=s0.rgb;float D=s0.a;
  if(uLens>.5){
    // where was this point of the city one shutter ago? cars travel with the camera, so they stay sharp
    vec3 wp=uCamP+normalize(uFw+p.x*2.*uRt+p.y*2.*uUp)*min(D,600.);vec4 q=uPVP*vec4(wp,1.);vec2 vel=(uv-(q.xy/q.w*.5+.5))*uShut;vel*=min(1.,.022/max(length(vel),1e-5));
    for(int i=0;i<7;i++){vec3 o=wp-vec3(uSh[i].x,0.,uSh[i].y);vec2 l=abs(vec2(uSh[i].z*o.x+uSh[i].w*o.z,uSh[i].z*o.z-uSh[i].w*o.x));if(l.x<1.15&&l.y<2.5&&o.y<1.6&&o.y>.04)vel=vec2(0.);}
    if(D<1.9)vel=vec2(0.);
    float coc=smoothstep(uFoc.x,uFoc.y,D)*uFoc.z+smoothstep(4.,1.2,D)*uFoc.w;
    if(coc>.35||length(vel/uPx)>.7){float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),w=1.;
      for(int i=0;i<12;i++){float k=(float(i)+j)/12.,an=float(i)*2.39996+j*6.28;vec2 u=uv+vel*(k-.5)+vec2(cos(an),sin(an))*sqrt(k)*coc*uPx;vec4 t=texture2D(uScene,u);float g=smoothstep(-3.,-.8,t.a-D);c+=min(t.rgb,vec3(20.))*g;w+=g;}c/=w;}
  }
  if(uGI>.5){vec4 g=gi(uv,D);float lu=dot(c,vec3(.3,.6,.1));vec3 al=clamp(s0.rgb/(max(s0.r,max(s0.g,s0.b))+.03),0.,1.)*.30+.04;c=c*mix(1.,g.a,smoothstep(1.2,.2,lu))+g.rgb*al*smoothstep(2.,.6,lu);}
  c+=vol(uv)*uVolOn;c*=1.-blade*.93;c+=texture2D(uBloom,vUv).rgb*uBloomOn*.075;
  c=pow(agx(c*2.1),vec3(1.32));
  if(uGrade>.5){
    c=uGain*(c+uLift*(1.-c));c=pow(max(c,0.),1./uGam);                    // lift, gamma, gain
    float l=dot(c,vec3(.2126,.7152,.0722));
    c+=uShT*(1.-smoothstep(0.,.55,l))+uHiT*smoothstep(.45,1.,l);          // split tone
    c=mix(vec3(l),c,uSC.x);c=mix(c,c*c*(3.-2.*c),uSC.y);                  // saturation, S-curve
    c*=1.-smoothstep(.12,.7,r2)*.42;
    c+=(fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5)-.5)*.020;
  }
  c=mix(c,vec3(.75,.02,.08),uHurt*smoothstep(.08,.5,r2)*.6);
  gl_FragColor=vec4(c,1.);
}`;

export {
  NL,
  LIB,
  VBOX,
  BAKE,
  F_BUILD,
  F_PROP,
  F_SIGN,
  V_CAR,
  F_CAR,
  V_ROAD,
  F_ROAD,
  V_SKY,
  F_SKY,
  V_RAIN,
  F_RAIN,
  V_FX,
  F_FX,
  V_FS,
  F_VOL,
  F_GI,
  F_GIB,
  F_DOWN,
  F_UP,
  F_FINAL,
  SP,
};
