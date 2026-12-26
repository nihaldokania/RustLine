import * as THREE from 'three';
import { sin, cos, abs, min, max, floor, round, random, PI, hypot, clamp } from './maths';
import { roadPos, RACE } from '../sim';
import { LIB, SP } from './shaders';
import { dist, inst, lampAt } from './city';
import { shape } from './shapes';

// Pedestrians: one instanced body, walked by the vertex shader. Commuters, people on phones, chatting pairs, and a crowd at race start and finish.
// Parts: 0 coat 1 skin 2 hair or hood 3,4 legs 5,6 arms 7 umbrella 8,9 shoes 10 phone 11,12 hands
function personGeo() {
  const g = shape(),
    n = 10;
  g.sweep(
    [
      [0, 0.6, 0.01, 0.185, 0.135],
      [0, 0.72, 0.01, 0.18, 0.132],
      [0, 0.9, 0, 0.172, 0.122],
      [0, 1.02, 0, 0.155, 0.112],
      [0, 1.16, 0, 0.172, 0.12],
      [0, 1.3, 0.005, 0.192, 0.126],
      [0, 1.39, 0.01, 0.196, 0.116],
      [0, 1.445, 0.012, 0.155, 0.09],
      [0, 1.475, 0.012, 0.095, 0.074],
      [0, 1.5, 0.01, 0.07, 0.066],
      [0, 1.53, 0.006, 0.058, 0.06],
    ],
    14,
    0,
  );
  g.sweep(
    [
      [0, 1.47, 0.004, 0.052, 0.054],
      [0, 1.54, -0.004, 0.05, 0.054],
    ],
    n,
    1,
  );
  g.sweep(
    [
      [0, 1.515, -0.022, 0.004, 0.004],
      [0, 1.52, -0.022, 0.04, 0.048],
      [0, 1.555, -0.014, 0.058, 0.076],
      [0, 1.6, -0.006, 0.069, 0.088],
      [0, 1.65, 0, 0.074, 0.094],
      [0, 1.7, 0.004, 0.07, 0.09],
      [0, 1.74, 0.008, 0.05, 0.066],
      [0, 1.758, 0.01, 0.004, 0.004],
    ],
    12,
    1,
  );
  g.sweep(
    [
      [0, 1.495, 0.058, 0.04, 0.022],
      [0, 1.56, 0.05, 0.072, 0.05],
      [0, 1.62, 0.044, 0.082, 0.066],
      [0, 1.675, 0.034, 0.085, 0.084],
      [0, 1.715, 0.012, 0.081, 0.1],
      [0, 1.752, 0.01, 0.056, 0.07],
      [0, 1.778, 0.012, 0.004, 0.004],
    ],
    14,
    2,
  );
  g.sweep(
    [
      [0, 1.655, -0.092, 0.008, 0.006],
      [0, 1.625, -0.1, 0.011, 0.012],
      [0, 1.612, -0.094, 0.013, 0.01],
    ],
    8,
    1,
  );
  for (const e of [-1, 1]) g.ball(e * 0.076, 1.632, 0.0, 0.01, 0.026, 0.018, 6, 1);
  for (const [e, l, a, s, h] of [
    [-1, 3, 5, 8, 11],
    [1, 4, 6, 9, 12],
  ]) {
    g.sweep(
      [
        [e * 0.08, 0.93, 0, 0.08, 0.086],
        [e * 0.086, 0.78, -0.004, 0.076, 0.08],
        [e * 0.088, 0.62, -0.006, 0.066, 0.072],
        [e * 0.086, 0.5, -0.008, 0.056, 0.062],
        [e * 0.086, 0.38, 0.006, 0.056, 0.062],
        [e * 0.086, 0.22, 0.008, 0.046, 0.05],
        [e * 0.086, 0.09, 0.004, 0.042, 0.046],
      ],
      n,
      l,
    );
    g.sweep(
      [
        [e * 0.088, 0.1, 0.03, 0.04, 0.046],
        [e * 0.088, 0.06, 0.02, 0.046, 0.075],
        [e * 0.09, 0.03, -0.02, 0.048, 0.125],
        [e * 0.09, 0.002, -0.022, 0.047, 0.125],
      ],
      n,
      s,
    );
    g.sweep(
      [
        [e * 0.15, 1.445, 0.01, 0.045, 0.052],
        [e * 0.195, 1.41, 0.01, 0.055, 0.06],
        [e * 0.226, 1.33, 0.01, 0.053, 0.057],
        [e * 0.248, 1.16, 0.008, 0.047, 0.051],
        [e * 0.25, 1.02, 0.002, 0.042, 0.046],
        [e * 0.25, 0.92, -0.002, 0.04, 0.044],
      ],
      n,
      a,
    );
    g.ball(e * 0.25, 0.87, -0.004, 0.026, 0.062, 0.038, 8, h);
  }
  // umbrella: pole and a shallow eight-panel canopy
  g.sweep(
    [
      [0.23, 1.2, -0.33, 0.008, 0.008],
      [0.16, 2.1, -0.22, 0.006, 0.006],
    ],
    6,
    7,
  );
  const R = [
    [0, 0.13],
    [0.2, 0.115],
    [0.38, 0.07],
    [0.5, 0.0],
    [0.56, -0.055],
  ];
  for (let i = 0; i < 8; i++) {
    const p = (r, y, a) => [0.14 + cos(a) * r, 2.0 + y, -0.18 + sin(a) * r],
      nn = (a, s) => {
        const v = [cos(a) * s, 1, sin(a) * s],
          l = hypot(...v);
        return v.map((x) => x / l);
      };
    for (let j = 0; j < R.length - 1; j++) {
      const a = (i / 8) * 2 * PI,
        b = ((i + 1) / 8) * 2 * PI,
        m = (a + b) / 2,
        s = 0.15 + j * 0.22,
        k = [j / 4, 1, 0],
        k2 = [(j + 1) / 4, 1, 0];
      g.tri(
        p(R[j][0], R[j][1], a),
        p(R[j + 1][0], R[j + 1][1], a),
        p(R[j + 1][0], R[j + 1][1], b),
        nn(m, s),
        nn(m, s),
        nn(m, s),
        7,
        k,
        k2,
        k2,
      );
      g.tri(
        p(R[j][0], R[j][1], a),
        p(R[j + 1][0], R[j + 1][1], b),
        p(R[j][0], R[j][1], b),
        nn(m, s),
        nn(m, s),
        nn(m, s),
        7,
        k,
        k2,
        k,
      );
    }
  }
  g.box(0.1, 1.27, -0.36, 0.075, 0.15, 0.01, 10, { rx: -0.6 });
  return g.geo();
}
const V_PED = /* glsl */ `
attribute float part;attribute vec3 piv;attribute vec4 iP,iA;attribute vec3 iC1,iC2,iC3; // iA: stride phase, stride size, height, kind (0 walk 1 umbrella 2 phone 3 cheer)
varying vec3 vP,vN,vL,vC1,vC2,vC3;varying float vK,vRim,vKind;uniform float uT;
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
void rx(inout vec3 p,inout vec3 n,vec2 o,float a){float c=cos(a),s=sin(a);vec2 q=p.yz-o;p.yz=o+vec2(c*q.x-s*q.y,s*q.x+c*q.y);n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z);}
void main(){
  vec3 p=position,n=normal;float k=floor(part+.5),ph=iA.x,a=iA.y,kd=floor(iA.w+.5);vL=position;vRim=piv.y>.5?piv.x:0.;
  bool L=k==3.||k==8.,Rt=k==4.||k==9.;
  if(L||Rt){float s=L?1.:-1.,f=ph+(L?0.:3.14159);float kn=.10*a+1.05*a*max(0.,cos(f)),hip=sin(f)*.50*a+.06*a;
    if(k>7.)rx(p,n,vec2(.09,.01),.45*a*max(0.,-sin(f-.5)));
    float w=smoothstep(.57,.43,position.y);rx(p,n,vec2(.50,0.),-kn*w);rx(p,n,vec2(.92,0.),hip);}
  bool aL=k==5.||k==11.,aR=k==6.||k==12.;
  if(aL||aR){float s=aL?-1.:1.,f=ph+(aL?3.14159:0.);float sh=sin(f)*.42*a,el=.22+.30*a;
    if(kd==1.&&aR){sh=.50;el=1.70;}if(kd==2.){sh=aR?.42:.10;el=aR?1.75:.5;}
    if(kd==3.){float b=sin(uT*(5.+iA.z*3.)+ph*4.+(aL?0.:1.2));sh=2.45+.30*b;el=.35+.35*b;}
    float w=smoothstep(1.22,1.08,position.y);rx(p,n,vec2(1.15,0.),el*w);rx(p,n,vec2(1.42,0.),sh);if(kd==3.)p.x+=s*.10*smoothstep(1.4,2.,p.y);if(kd==2.&&aR)p.x-=.12*w;}
  if(k==0.){float h=smoothstep(.95,.60,p.y);p.z+=h*sin(ph)*sign(p.x)*.17*a*smoothstep(0.,.08,abs(p.x));p.z*=1.+.45*h*a*abs(sin(ph));if(fract(iC2.g*1931.)<.5)p.y=max(p.y,.86);}
  if((k==1.||k==2.)&&kd==2.)rx(p,n,vec2(1.50,0.),.38);
  if((k==7.&&kd!=1.)||(k==10.&&kd!=2.))p=vec3(0.);
  p.y+=a*.022*cos(ph*2.)-.012*a;if(kd==3.)p.y+=.05*max(0.,sin(uT*(5.+iA.z*3.)+ph*4.));
  if(k!=3.&&k!=4.&&k!=8.&&k!=9.)p.z-=(p.y-.9)*.05*a;
  p*=iA.z;vN=rotY(n,iP.w);vP=rotY(p,iP.w)+iP.xyz;vC1=iC1;vC2=iC2;vC3=iC3;vK=k;vKind=kd;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const F_PED =
  LIB +
  /* glsl */ `
varying vec3 vP,vN,vL,vC1,vC2,vC3;varying float vK,vRim,vKind;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),alb,E=vec3(0.);if(!gl_FrontFacing)N=-N;float r=.78,k=floor(vK+.5),near=smoothstep(22.,8.,length(cameraPosition-vP));
  vec4 g=texture2D(uGr,vL.xy*1.3+vC1.rg*5.+vL.z);
  if(k<.5||k==5.||k==6.){alb=vC1*(.75+.5*g.b);r=mix(.86,.60,smoothstep(1.05,1.45,vL.y));                       // shoulders are wet
    if(k<.5){alb*=1.-.6*(1.-smoothstep(.004,.010,abs(vL.x)))*step(vL.z,0.);alb*=1.-.4*(1.-smoothstep(.0,.012,abs(vL.y-1.0)));}
    float led=vC3.r+vC3.g+vC3.b;if(led>.1&&k>.5)E=vC3*1.6*(1.-smoothstep(.007,.012,abs(vL.y-1.24)));
    N=normalize(N+(g.xyz-.5)*.5*near);}
  else if(k<1.5||k>10.5){alb=mix(vec3(.40,.235,.155),vec3(.115,.060,.036),clamp(vC2.g*18.,0.,1.));r=.48;
    if(k<1.5&&vL.z<-.03){vec2 e=vec2(abs(vL.x)-.031,vL.y-1.650);alb*=1.-.45*(1.-smoothstep(.012,.026,length(e*vec2(.8,1.2))));                 // eye sockets, eyes, brows, mouth
      alb=mix(alb,vec3(.42,.40,.38),(1.-smoothstep(.75,1.,length(e/vec2(.014,.0065))))*near);alb=mix(alb,vec3(.01),(1.-smoothstep(.0045,.0060,length(e))));alb*=1.-.8*(1.-smoothstep(.003,.006,abs(e.y-.020+abs(e.x)*.25)))*step(abs(e.x),.018);
      alb=mix(alb,alb*vec3(.75,.32,.30),(1.-smoothstep(.006,.011,abs(vL.y-1.578)))*(1.-smoothstep(.020,.028,abs(vL.x))));}}
  else if(k<2.5){alb=vC2.b>.055?vC1*.8:vec3(.016,.012,.010)+vC2.r*vec3(.35,.18,.08);r=.5;}
  else if(k<4.5){alb=vC2*(.7+.6*g.b);r=.8;}
  else if(k<7.5){alb=vC3*.10+vec3(.012);r=.22;if(vRim>.93)E=vC3*1.1;}
  else if(k<9.5){alb=vec3(.02)+step(.7,fract(vC1.r*57.))*.25*vec3(1.);r=.4;}
  else{alb=vec3(.02);E=vec3(.55,.80,1.)*(vL.z>-.36?2.4:.0);}
  alb*=mix(.45,1.,smoothstep(0.,.9,vP.y));
  vec3 c=lit(vP,N,V,alb,r,0.);
  if(uGI>.5){float f=pow(1.-max(dot(N,V),0.),4.);c+=env(vP,reflect(-V,N),r)*(.03+.35*f)*(1.-r);}
  if(abs(vKind-2.)<.5&&k==1.)c+=alb*vec3(.55,.80,1.)*1.6*max(0.,-normalize(vL-vec3(0.,1.62,0.)).z)*step(k,1.5);     // phone light on the face
  float dist;c=fog(c+E,vP,dist);gl_FragColor=vec4(c,dist);
}`;
// soft shadow on the pavement, stretched away from the nearest lamp
const V_BLOB = `attribute vec4 iB,iD;varying vec2 vU;varying float vA;void main(){vU=position.xy;vA=iD.z;vec2 d=iD.xy;vec2 s=vec2(-d.y,d.x);vec2 q=iB.xy+d*(position.y*.5+.5)*iB.z+s*position.x*iB.w-d*.18;gl_Position=projectionMatrix*viewMatrix*vec4(q.x,.012,q.y,1.);}`;
const F_BLOB = `precision highp float;varying vec2 vU;varying float vA;void main(){float y=vU.y*.5+.5;float a=smoothstep(1.,.25,length(vec2(vU.x,max(0.,(.16-y)*6.))))*smoothstep(1.,.1,y)*vA;gl_FragColor=vec4(vec3(1.-a),0.);}`;

class Crowd {
  constructor(n, U) {
    this.n = n;
    const m = new THREE.ShaderMaterial({
      vertexShader: V_PED,
      fragmentShader: F_PED,
      uniforms: U,
      blending: THREE.NoBlending,
      side: THREE.DoubleSide,
    });
    this.m = inst(personGeo(), n, { iP: 4, iA: 4, iC1: 3, iC2: 3, iC3: 3 }, m);
    this.b = inst(
      new THREE.PlaneGeometry(2, 2),
      n,
      { iB: 4, iD: 4 },
      new THREE.ShaderMaterial({
        vertexShader: V_BLOB,
        fragmentShader: F_BLOB,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.b.renderOrder = 5;
    this.p = Array.from({ length: n }, (_, i) => ({ i }));
    this.span = 165;
  }
  dress(p, s) {
    const D = dist(s),
      r = random,
      c = [
        [0.022, 0.024, 0.03],
        [0.045, 0.05, 0.058],
        [0.1, 0.085, 0.065],
        [0.13, 0.035, 0.03],
        [0.03, 0.055, 0.085],
        [0.17, 0.16, 0.145],
        [0.035, 0.05, 0.035],
        [0.2, 0.13, 0.02],
        [0.012, 0.012, 0.014],
      ][floor(r() * 9)],
      t = [
        [0.018, 0.02, 0.026],
        [0.035, 0.045, 0.075],
        [0.03, 0.028, 0.026],
        [0.075, 0.068, 0.058],
      ][floor(r() * 4)];
    const lum = r() < 0.22 || (p.k === 1 && r() < 0.5) ? D.pal[floor(r() * 4)] : [0, 0, 0],
      a = this.m.a,
      i = p.i * 3;
    a.iC1.set(c, i);
    a.iC2.set([t[0], r() * 0.05 + 0.004, r() < 0.4 ? 0.07 : t[2] * 0.6], i);
    a.iC3.set(lum, i);
  }
  spawn(p, s, race) {
    const r = random,
      e = r() < 0.5 ? -1 : 1;
    Object.assign(p, { s, e, ph: r() * 9, h: 0.92 + r() * 0.15, flee: 0, turn: 0 });
    if (race && (s < 175 || s > RACE - 200) && r() < 0.85) {
      p.k = r() < 0.62 ? 3 : r() < 0.5 ? 2 : 1;
      p.v = 0;
      p.d = 9.35 + r() * r() * 2.4;
      p.face = 2;
    } // spectators at the barrier
    else if (r() < 0.7) {
      p.k = r() < 0.46 ? 1 : r() < 0.12 ? 2 : 0;
      p.v = (r() < 0.5 ? -1 : 1) * (1.05 + r() * 0.65);
      p.d = 9.9 + r() * 2.2;
      p.face = 0;
    } else {
      p.k = r() < 0.5 ? 2 : r() < 0.4 ? 1 : 0;
      p.v = 0;
      p.d = 12.3 + r() * 1.1;
      p.face = r() < 0.6 ? 2 : 1;
      const q = this.p[(p.i + this.n - 1) % this.n];
      if (q.s !== undefined && q.v === 0 && abs(q.s - s) < 12 && r() < 0.7) {
        p.s = q.s + 0.85;
        p.e = q.e;
        p.d = q.d;
        p.face = 3;
        q.face = 1;
      }
    }
    this.dress(p, s);
  }
  reset(s, race) {
    this.p.forEach((p, i) => {
      p.s = undefined;
      p.v = 1;
    });
    this.p.forEach((p, i) => this.spawn(p, s - 14 + ((i + random()) * this.span) / this.n, race));
  }
  update(S, dt, race) {
    const a = this.m.a,
      b = this.b.a;
    for (const p of this.p) {
      if (p.s < S.s - 16) this.spawn(p, p.s + this.span + random() * 6, race);
      else if (p.s > S.s + this.span + 8) this.spawn(p, S.s - 12 + random() * 4, race);
      // a car grinding along the barrier makes people jump back
      if (p.d < 11.6 && abs(p.s - S.s) < 7 && S.d * p.e > 6.9 && S.v > 12) p.flee = 1.1;
      if (p.flee > 0) {
        p.flee -= dt;
        p.d = min(12.9, p.d + 3.4 * dt);
        p.ph += dt * 11;
      }
      p.s += p.v * dt;
      p.ph += (abs(p.v) * dt * 4.35) / p.h;
      const [x, z, h] = roadPos(p.s, p.e * p.d),
        y =
          p.flee > 0
            ? h + (p.e * PI) / 2
            : p.v
              ? h + (p.v < 0 ? PI : 0)
              : p.face === 2
                ? h - (p.e * PI) / 2 + sin(p.ph) * 0.35
                : p.face === 1
                  ? h
                  : h + PI,
        i = p.i * 4;
      a.iP.set([x, 0, z, y], i);
      a.iA.set([p.ph, p.flee > 0 ? 1 : p.v ? min(1, abs(p.v) / 1.5) : 0, p.h, p.k], i);
      const l = lampAt(round(p.s / SP)),
        dx = x - l.p[0],
        dz = z - l.p[2],
        q = hypot(dx, dz) || 1,
        len = clamp((q / 8.7) * 1.7, 0.55, 3.4);
      b.iB.set([x, z, len, 0.3], i);
      b.iD.set([dx / q, dz / q, clamp(1.15 - q / 26, 0.35, 0.85), 0], i);
    }
    this.m.touch();
    this.b.touch();
  }
}

export { personGeo, V_PED, F_PED, V_BLOB, F_BLOB, Crowd };
