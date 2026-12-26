import * as THREE from 'three';
import { sin, cos, abs, min, max, floor, ceil, round, PI, hypot, mix } from './maths';
import { cen, head, roadPos, GATE, RACE } from '../sim';
import { LIB } from './shaders';
import { dist } from './city';
import { shape } from './shapes';

// Driver's view: right-hand-drive cabin, turning wheel with gloved hands, live instruments and a working mirror.
// Coordinates are the car's own: x right, y up, z back. Parts: 0 dash 1 trim 2 carbon 3 wheel rim 4 wheel metal 5 glove 6 sleeve
// 7 cluster screen 8 nav screen 9 mirror glass 10 headliner 11 light strip 12 wheel button
const EYE = [0.36, 1.0, 0.16],
  WHEEL = [0.36, 0.705, -0.385],
  TILT = 0.4;
function cockpitGeo() {
  const g = shape(),
    X = WHEEL[0];
  // dash: a soft section swept across the car
  const sec = [
      [-1.06, 0.7],
      [-0.92, 0.765],
      [-0.76, 0.8],
      [-0.62, 0.806],
      [-0.55, 0.79],
      [-0.525, 0.745],
      [-0.52, 0.69],
      [-0.5, 0.64],
      [-0.44, 0.59],
      [-0.4, 0.52],
      [-0.42, 0.42],
      [-0.5, 0.3],
    ],
    nx = 12;
  const nrm = sec.map((_, i) => {
    const a = sec[max(0, i - 1)],
      b = sec[min(sec.length - 1, i + 1)],
      dz = b[0] - a[0],
      dy = b[1] - a[1],
      l = hypot(dz, dy);
    return [0, dz / l, -dy / l];
  });
  for (let i = 0; i < sec.length - 1; i++)
    for (let j = 0; j < nx; j++) {
      const x0 = mix(-0.84, 0.84, j / nx),
        x1 = mix(-0.84, 0.84, (j + 1) / nx),
        q = (x, k) => [x, sec[k][1] - 0.03 * (x / 0.84) ** 4, sec[k][0] - 0.05 * (x / 0.84) ** 2];
      g.tri(q(x0, i), q(x1, i), q(x1, i + 1), nrm[i], nrm[i], nrm[i + 1], 0, [0, 0, 0]);
      g.tri(q(x0, i), q(x1, i + 1), q(x0, i + 1), nrm[i], nrm[i + 1], nrm[i + 1], 0, [0, 0, 0]);
    }
  // binnacle, screens, console
  g.sweep(
    Array.from({ length: 15 }, (_, i) => {
      const a = mix(PI * 1.02, -0.02 * PI, i / 14);
      return [X + cos(a) * 0.176, 0.745 + sin(a) * 0.094, -0.535, 0.006, 0.05];
    }),
    8,
    1,
    { up: [0, 0, 1] },
  );
  g.box(X, 0.768, -0.545, 0.325, 0.13, 0.012, 2, { rx: -0.22 });
  g.box(X, 0.77, -0.5365, 0.306, 0.112, 0.001, 7, { rx: -0.22, uvFace: true });
  g.box(-0.02, 0.775, -0.53, 0.285, 0.175, 0.014, 2, { rx: -0.2, ry: -0.26 });
  g.box(-0.02, 0.776, -0.5215, 0.268, 0.158, 0.001, 8, { rx: -0.2, ry: -0.26, uvFace: true });
  g.box(-0.02, 0.5, -0.3, 0.2, 0.1, 0.62, 1);
  g.box(-0.02, 0.553, -0.34, 0.16, 0.008, 0.3, 2);
  g.sweep(
    [
      [0.02, 0.55, -0.22, 0.012, 0.012],
      [0.02, 0.66, -0.235, 0.01, 0.01],
    ],
    8,
    4,
  );
  g.ball(0.02, 0.685, -0.238, 0.024, 0.028, 0.024, 10, 1);
  for (const x of [-0.62, -0.34, 0.68]) {
    g.box(x, 0.735, -0.56, 0.13, 0.05, 0.05, 1, { rx: -0.2 });
    for (let i = 0; i < 3; i++) g.box(x, 0.722 + i * 0.013, -0.531, 0.118, 0.003, 0.012, 2, { rx: -0.2 });
  }
  g.box(0, 0.7, -0.508, 1.6, 0.0045, 0.006, 11);
  g.sweep(
    [
      [X, 0.7, -0.4, 0.034, 0.034],
      [X, 0.665, -0.52, 0.045, 0.045],
    ],
    12,
    1,
  );
  // shell: pillars, header, doors
  for (const e of [-1, 1]) {
    g.sweep(
      [
        [e * 0.8, 0.7, -1.05, 0.03, 0.045],
        [e * 0.755, 0.86, -0.72, 0.028, 0.042],
        [e * 0.685, 1.02, -0.36, 0.028, 0.042],
        [e * 0.615, 1.125, -0.08, 0.032, 0.045],
        [e * 0.6, 1.15, 0.3, 0.045, 0.04],
        [e * 0.6, 1.13, 0.9, 0.05, 0.04],
      ],
      10,
      10,
      { up: [0, 1, 0] },
    );
    g.sweep(
      [
        [e * 0.825, 0.755, -1.05, 0.04, 0.035],
        [e * 0.835, 0.775, -0.5, 0.05, 0.032],
        [e * 0.84, 0.785, 0.1, 0.055, 0.03],
        [e * 0.84, 0.8, 0.9, 0.055, 0.03],
      ],
      10,
      1,
      { up: [0, 1, 0] },
    );
    g.box(e * 0.845, 0.52, -0.15, 0.05, 0.5, 1.8, 0);
    g.box(e * 0.805, 0.6, -0.2, 0.05, 0.05, 0.55, 1);
    g.box(e * 0.818, 0.715, -0.35, 0.006, 0.004, 0.95, 11);
  }
  g.box(0, 1.15, 0.38, 1.24, 0.03, 0.95, 10);
  g.sweep(
    [
      [-0.62, 1.128, -0.115, 0.03, 0.026],
      [-0.3, 1.146, -0.145, 0.03, 0.026],
      [0, 1.15, -0.15, 0.03, 0.026],
      [0.3, 1.146, -0.145, 0.03, 0.026],
      [0.62, 1.128, -0.115, 0.03, 0.026],
    ],
    8,
    10,
    { up: [0, 1, 0] },
  );
  g.box(0.4, 1.118, -0.085, 0.3, 0.012, 0.12, 10, { rx: 0.18 });
  // rear-view mirror
  const mr = { rx: 0.1, ry: -0.33 };
  g.box(0.02, 1.052, -0.3, 0.235, 0.068, 0.018, 1, mr);
  g.box(0.0235, 1.052, -0.2902, 0.222, 0.057, 0.001, 9, { ...mr, uvFace: true });
  g.sweep(
    [
      [0.02, 1.08, -0.305, 0.007, 0.007],
      [0.02, 1.135, -0.2, 0.007, 0.007],
    ],
    8,
    1,
  );
  // wheel, modelled flat, turned and tilted in the vertex shader (piv.x = 1)
  const on = { piv: [1, 0, 0] };
  g.sweep(
    Array.from({ length: 44 }, (_, i) => {
      const a = (i / 44) * 2 * PI,
        r = 0.17;
      return [cos(a) * r, max(sin(a) * r, -0.138), 0, 0.0155, 0.0135];
    }),
    12,
    3,
    { closed: true, up: [0, 0, 1], ...on },
  );
  g.ball(0, -0.005, 0.012, 0.052, 0.046, 0.026, 16, 1, on);
  g.box(-0.092, 0.004, 0.004, 0.115, 0.03, 0.012, 4, on);
  g.box(0.092, 0.004, 0.004, 0.115, 0.03, 0.012, 4, on);
  for (const e of [-1, 1]) g.box(e * 0.024, -0.082, 0.002, 0.014, 0.115, 0.01, 4, { rz: e * 0.12, ...on });
  for (const e of [-1, 1])
    for (let i = 0; i < 3; i++)
      g.box(e * (0.062 + i * 0.021), 0.006, 0.013, 0.013, 0.013, 0.006, i === 1 ? 12 : 2, on);
  g.box(0, 0.17, 0.002, 0.018, 0.03, 0.031, 12, on);
  // hands at nine and three, forearms stretch from a fixed elbow to the moving hand
  for (const e of [-1, 1]) {
    const x = e * 0.17;
    g.sweep(
      [
        [x + e * 0.036, -0.052, 0.02, 0.012, 0.02],
        [x + e * 0.034, -0.03, 0.03, 0.022, 0.03],
        [x + e * 0.028, 0.005, 0.034, 0.026, 0.032],
        [x + e * 0.02, 0.036, 0.03, 0.021, 0.027],
        [x + e * 0.012, 0.05, 0.024, 0.008, 0.012],
      ],
      10,
      5,
      on,
    );
    for (let f = 0; f < 4; f++) {
      const y = 0.036 - f * 0.0215,
        r = 0.0112 - f * 0.0006;
      g.sweep(
        [
          [x + e * 0.036, y, 0.022, r, r],
          [x + e * 0.032, y + 0.001, -0.008, r, r],
          [x + e * 0.012, y + 0.002, -0.0275, r, r],
          [x - e * 0.014, y + 0.002, -0.024, r, r],
          [x - e * 0.026, y + 0.002, -0.006, r * 0.8, r * 0.8],
        ],
        8,
        5,
        { up: [0, 1, 0], ...on },
      );
    }
    g.sweep(
      [
        [x + e * 0.018, 0.022, 0.04, 0.013, 0.013],
        [x - e * 0.004, 0.045, 0.034, 0.0125, 0.0125],
        [x - e * 0.014, 0.068, 0.022, 0.011, 0.011],
        [x - e * 0.016, 0.078, 0.016, 0.004, 0.004],
      ],
      8,
      5,
      on,
    );
    g.sweep(
      Array.from({ length: 9 }, (_, i) => {
        const u = i / 8,
          r = u > 0.93 ? 0.034 : mix(0.056, 0.033, u);
        return [0, 0, u * 0.0001 - u, r, r * 0.92];
      }),
      12,
      6,
      { up: [0, 1, 0], w: (u) => [2, u, e] },
    );
  }
  return g.geo();
}
const V_INT = /* glsl */ `
attribute float part;attribute vec3 piv;uniform vec3 uRel,uRot;uniform float uWh;varying vec3 vP,vN,vL,vLN,vU;varying float vK;
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
vec3 rx(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
vec3 rz(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);}
const vec3 WC=vec3(${WHEEL.map((v) => v.toFixed(4))});
void main(){vec3 p=position,n=normal;bool scr=part>6.5&&part<9.5;
  if(!scr&&piv.x>1.5){float u=piv.y;vec3 H=rx(rz(vec3(piv.z*.206,-.030,.040),uWh),-${TILT.toFixed(2)})+WC,E=vec3(WC.x+piv.z*.255,.545,.10);
    vec3 d=normalize(H-E),a=normalize(cross(vec3(0.,1.,0.),d)),b=cross(d,a);p=mix(E,H,u)+(a*position.x+b*position.y)*1.;n=a*normal.x+b*normal.y;}
  else if(!scr&&piv.x>.5){p=rx(rz(p,uWh),-${TILT.toFixed(2)})+WC;n=rx(rz(n,uWh),-${TILT.toFixed(2)});}
  vL=p;vLN=n;vK=part;vU=piv;p=rz(rx(p,uRot.y),uRot.z);n=rz(rx(n,uRot.y),uRot.z);vec3 q=rotY(p,uRot.x)+uRel;vN=rotY(n,uRot.x);vP=q+cameraPosition;
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*q,1.);}`; // camera-relative, so the cabin never jitters far from the origin
const F_INT =
  '#define INTERIOR\n' +
  LIB +
  /* glsl */ `
varying vec3 vP,vN,vL,vLN,vU;varying float vK;uniform sampler2D uScr,uRear;uniform vec3 uRot,uUG;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),alb=vec3(.02),E=vec3(0.),ln=abs(vLN);float r=.6,m=0.,k=floor(vK+.5);if(!gl_FrontFacing)N=-N;
  vec2 uv=ln.y>.6?vL.xz:ln.x>.6?vL.zy:vL.xy;vec4 g=texture2D(uGr,uv*3.1),h=texture2D(uGr,uv*11.);vec3 gn=texture2D(uGrN,uv*9.).xyz-.5;
  if(k<.5){alb=vec3(.034,.035,.038)*(.7+.7*g.r);r=.50+.25*h.b;N=normalize(N+gn*.22);
    float st=1.-smoothstep(.0008,.0016,abs(vL.y-.752));E=uUG*.0;alb=mix(alb,uUG*.35,st*step(.45,fract(vL.x*110.))*step(vL.z,-.5));
    alb=mix(alb,vec3(.10,.045,.018),smoothstep(.60,.64,g.r)*step(vL.y,.7)*.5);}
  else if(k<1.5){alb=vec3(.012)*(.8+.5*h.b);r=.45+.2*g.b;}
  else if(k<2.5){vec2 q=uv*260.;float w=mod(floor(q.x)+floor(q.y),2.);alb=vec3(.010)+.014*w*(.5+.5*sin((w>.5?q.x:q.y)*6.28));r=.28;}
  else if(k<3.5){alb=vec3(.024)*(.7+.8*h.b);r=.52;N=normalize(N+gn*.35);}
  else if(k<4.5){alb=vec3(.34,.33,.32)*(.7+.5*h.b);m=1.;r=.38+.2*g.b;}
  else if(k<5.5){alb=mix(vec3(.060,.050,.042),vec3(.13,.095,.065),smoothstep(.5,.62,h.r)*.6);r=.62;N=normalize(N+gn*.45);}
  else if(k<6.5){alb=vec3(.040,.047,.058)*(.7+.7*g.b);r=.82;float f=sin(vU.y*46.+g.r*9.);N=normalize(N+vN*0.+vec3(0.,f*.12,f*.10));if(vU.y>.88)alb=vec3(.035,.031,.028);}
  else if(k<8.5){vec2 s=k<7.5?vec2(vU.x,.5+vU.y*.5):vec2(vU.x*.625,vU.y*.5);vec3 t=texture2D(uScr,s).rgb;t*=t;E=t*1.55*(.94+.06*sin(vU.y*700.));alb=vec3(.004);r=.10;}
  else if(k<9.5){E=min(texture2D(uRear,vec2(1.-vU.x,vU.y)).rgb,vec3(4.))*.80;E*=smoothstep(0.,.03,vU.x)*smoothstep(1.,.97,vU.x);alb=vec3(0.);r=.3;}
  else if(k<10.5){alb=vec3(.045,.045,.048)*(.7+.6*h.b);r=.9;}
  else if(k<11.5)E=uUG*.55;
  else E=vec3(1.,.10,.06)*.7;
  vec3 c=lit(vP,N,V,alb,r,m);
  if(k<6.5||k>9.5&&k<10.5){float nv=max(dot(N,V),0.);vec3 F0=mix(vec3(.04),alb,m);c+=env(vP,reflect(-V,N),max(r,.25))*(F0+(1.-r)*(1.-F0)*pow(1.-nv,5.))*.30;}
  if(k>6.5&&k<8.5)c+=env(vP,reflect(-V,N),.1)*.03;
  // instruments spill onto the wheel, the hands and the underside of the binnacle
  vec3 d=vec3(${WHEEL[0]},.78,-.51)-vL;c+=alb*vec3(.55,.95,1.)*.085/(dot(d,d)+.012)*max(dot(normalize(d),vLN),.12);
  c+=alb*uUG*.35*exp(-abs(vL.y-.70)*14.);
  gl_FragColor=vec4(c+E,length(vP-cameraPosition));
}`;

// instruments: drawn on a small canvas a dozen times a second
class Dials {
  constructor() {
    this.c = document.createElement('canvas');
    this.c.width = 640;
    this.c.height = 512;
    this.g = this.c.getContext('2d');
    this.t = new THREE.CanvasTexture(this.c);
    this.t.colorSpace = THREE.NoColorSpace;
    this.t.minFilter = this.t.magFilter = THREE.LinearFilter;
    this.t.generateMipmaps = false;
    this.a = 1;
  }
  update(S, o, dt) {
    if ((this.a += dt) < 0.08) return;
    this.a = 0;
    const g = this.g,
      F = '"Chakra Petch",ui-sans-serif,sans-serif',
      ice = '#7df5ee',
      dim = '#2f6b72',
      hot = '#ff4a62',
      tx = (s, x, y, px, c = '#eafcff', al = 'left') => {
        g.font = `700 ${px}px ${F}`;
        g.fillStyle = c;
        g.textAlign = al;
        g.fillText(s, x, y);
      };
    g.fillStyle = '#02070a';
    g.fillRect(0, 0, 640, 512);
    // cluster, upper half
    const gear = S.v < 0.5 ? 'N' : min(6, 1 + floor(S.v / 14.5)),
      rev =
        S.v < 0.5 ? (S.cd > 0 ? 0.35 + 0.25 * abs(sin(S.t * 3)) : 0.12) : 0.3 + 0.68 * ((S.v % 14.5) / 14.5);
    for (let i = 0; i < 40; i++) {
      const u = i / 39,
        h = 20 + u * u * 46;
      g.fillStyle = u < rev ? (u > 0.84 ? hot : ice) : '#123037';
      g.fillRect(24 + i * 14.9, 84 - h, 10.5, h);
    }
    tx(String(round(S.v * 3.6)), 320, 206, 120, '#fff', 'center');
    tx('km/h', 320, 240, 24, '#8fc3c9', 'center');
    tx(String(gear), 92, 206, 96, S.boosting ? hot : ice, 'center');
    tx('gear', 92, 240, 24, '#8fc3c9', 'center');
    const bar = (y, l, v, c) => {
      tx(l, 440, y, 24, '#8fc3c9');
      g.fillStyle = '#123037';
      g.fillRect(440, y + 8, 176, 14);
      g.fillStyle = c;
      g.fillRect(440, y + 8, 176 * v, 14);
    };
    bar(136, 'Boost', S.boost / 100, ice);
    bar(200, 'Hull', S.hull / 100, hot);
    // nav, lower left: the road ahead with every car on it
    g.save();
    g.beginPath();
    g.rect(0, 256, 400, 256);
    g.clip();
    g.fillStyle = '#041015';
    g.fillRect(0, 256, 400, 256);
    const x0 = cen(S.s),
      a = head(S.s),
      ca = cos(a),
      sa = sin(a),
      at = (s, d) => {
        const [x, z] = roadPos(s, d),
          dx = x - x0,
          dy = -z - S.s;
        return [200 + (dx * ca - dy * sa) * 0.62 * 1.2, 470 - (dx * sa + dy * ca) * 0.62];
      };
    g.lineCap = 'round';
    for (const [w, c] of [
      [26, '#0f3a42'],
      [20, '#1b5a63'],
    ]) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.beginPath();
      for (let i = -6; i < 34; i++) {
        const [x, y] = at(S.s + i * 12, 0);
        i > -6 ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
    for (const c of o.others) {
      const ds = c.s - S.s;
      if (ds < -60 || ds > 360) continue;
      const [x, y] = at(c.s, c.d * 1.0);
      g.fillStyle = o.race ? '#ffd166' : '#c9dde2';
      g.beginPath();
      g.arc(x, y, 6.5, 0, 7);
      g.fill();
    }
    const [px, py] = at(S.s, S.d);
    g.fillStyle = hot;
    g.beginPath();
    g.moveTo(px, py - 13);
    g.lineTo(px + 10, py + 10);
    g.lineTo(px - 10, py + 10);
    g.fill();
    g.restore();
    tx(o.race ? `${o.place} / 6` : dist(S.s).name, 16, 292, 30);
    tx(
      o.race ? `${max(0, (RACE - S.s) / 1000).toFixed(1)} km` : `${max(0, ceil(S.gate * GATE - S.s))} m`,
      384,
      292,
      30,
      ice,
      'right',
    );
    this.t.needsUpdate = true;
  }
}

export { EYE, WHEEL, TILT, cockpitGeo, V_INT, F_INT, Dials };
