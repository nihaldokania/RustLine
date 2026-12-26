import * as THREE from 'three';
import { sin, cos, min, max, floor, round, PI, rng } from './maths';
import { cen, head, roadPos, GATE, RACE } from '../sim';
import { SP } from './shaders';

// Districts, sign atlas and the procedural instanced city.
const DIST = [
  // each gate opens a new district with its own light, fog and grade (all linear RGB)
  {
    name: 'Brickworks',
    fogA: [0.024, 0.046, 0.058],
    fogB: [0.004, 0.009, 0.017],
    amb: [0.1, 0.145, 0.18],
    lamp: [
      [1, 0.56, 0.22],
      [0.62, 0.86, 1],
      [1, 0.62, 0.3],
    ],
    pal: [
      [1, 0.1, 0.26],
      [0.12, 0.78, 1],
      [1, 0.42, 0.08],
      [0.25, 1, 0.68],
    ],
    lift: [-0.004, 0.002, 0.008],
    gam: [1, 1.0, 1.02],
    gain: [1.03, 1.0, 0.98],
    sh: [-0.01, 0.004, 0.014],
    hi: [0.018, 0.004, -0.012],
    sc: [1.34, 0.3],
  },
  {
    name: 'Kanal Market',
    fogA: [0.056, 0.028, 0.046],
    fogB: [0.01, 0.006, 0.018],
    amb: [0.18, 0.115, 0.17],
    lamp: [
      [1, 0.36, 0.5],
      [0.66, 0.84, 1],
      [1, 0.6, 0.34],
    ],
    pal: [
      [1, 0.12, 0.4],
      [0.22, 0.72, 1],
      [1, 0.66, 0.16],
      [1, 0.24, 0.14],
    ],
    lift: [0.002, -0.003, 0.008],
    gam: [1.02, 0.99, 1.02],
    gain: [1.03, 0.98, 1.0],
    sh: [0.002, -0.006, 0.016],
    hi: [0.018, 0.006, -0.01],
    sc: [1.3, 0.3],
  },
  {
    name: 'Acid Flats',
    fogA: [0.036, 0.056, 0.032],
    fogB: [0.005, 0.011, 0.009],
    amb: [0.13, 0.165, 0.12],
    lamp: [
      [0.74, 1, 0.52],
      [1, 0.7, 0.34],
      [0.66, 1, 0.8],
    ],
    pal: [
      [0.55, 1, 0.16],
      [0.1, 1, 0.72],
      [1, 0.52, 0.1],
      [1, 0.16, 0.32],
    ],
    lift: [-0.004, 0.004, 0],
    gam: [1, 1.02, 0.99],
    gain: [1.01, 1.02, 0.95],
    sh: [-0.01, 0.008, 0.004],
    hi: [0.014, 0.012, -0.02],
    sc: [1.26, 0.3],
  },
  {
    name: 'Red Quay',
    fogA: [0.07, 0.034, 0.02],
    fogB: [0.013, 0.007, 0.009],
    amb: [0.19, 0.12, 0.1],
    lamp: [
      [1, 0.42, 0.2],
      [1, 0.62, 0.32],
      [0.6, 0.84, 1],
    ],
    pal: [
      [1, 0.1, 0.08],
      [1, 0.42, 0.1],
      [0.16, 0.76, 1],
      [1, 0.22, 0.32],
    ],
    lift: [0.002, -0.002, 0.006],
    gam: [1.02, 0.99, 1.0],
    gain: [1.04, 0.99, 0.95],
    sh: [-0.002, 0, 0.014],
    hi: [0.022, 0.006, -0.018],
    sc: [1.3, 0.3],
  },
];
const dist = (s) => DIST[max(0, floor(s / GATE)) % DIST.length];

// ---------- sign atlas: red = tube core, green = glow, blue = panel ----------
function signAtlas() {
  const S = 2048,
    c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  const F =
    '"Chakra Petch","Noto Sans JP","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","Noto Sans CJK JP",sans-serif';
  const neon = (f, w) => {
    g.save();
    g.strokeStyle = '#0f0';
    g.fillStyle = '#0f0';
    g.shadowColor = '#0f0';
    g.shadowBlur = w * 3;
    g.globalAlpha = 0.75;
    f(w * 1.6);
    g.shadowBlur = 0;
    g.globalAlpha = 1;
    g.strokeStyle = '#f00';
    g.fillStyle = '#f00';
    f(w * 0.72);
    g.restore();
  };
  const cell = (x, y, w, h, fn, bg) => {
    g.save();
    g.beginPath();
    g.rect(x + 2, y + 2, w - 4, h - 4);
    g.clip();
    g.translate(x, y);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, `rgb(0,0,${bg})`);
    gr.addColorStop(1, `rgb(0,0,${(bg * 0.35) | 0})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    fn(w, h);
    g.restore();
  };
  const txt = (t, x, y, px, lw) => {
    g.font = `700 ${px}px ${F}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    neon((l) => {
      g.lineWidth = l;
      g.strokeText(t, x, y);
    }, lw);
  };
  const frame = (w, h, lw = 6) =>
    neon((l) => {
      g.lineWidth = l;
      g.strokeRect(20, 20, w - 40, h - 40);
    }, lw);
  const V = ['ラーメン', '電脳街', '酒場', 'ホテル', 'HOTEL', '薬局', '24H', '麺屋'],
    H = [
      'NOODLES',
      'CHROME BAR',
      'パーツ',
      'PAWN & LOAN',
      'OPEN LATE',
      'カラオケ',
      'RUST BUCKET',
      'SYNTH MEAT',
      '夜市',
      'TYRES',
      'ARCADE',
      'CLINIC',
      '質屋',
      'VOLT',
      'FINISH',
      'GATE',
    ];
  V.forEach((t, i) =>
    cell(
      i * 256,
      0,
      256,
      1024,
      (w, h) => {
        const a = [...t],
          st = (h - 120) / a.length,
          px = min(st * 0.92, 186);
        a.forEach((ch, j) => txt(ch, w / 2, 60 + st * (j + 0.5), px, i % 2 ? 9 : 7));
        if (i % 3 != 1) frame(w, h);
      },
      [70, 150, 40, 110, 60, 170, 90, 30][i],
    ),
  );
  H.forEach((t, i) =>
    cell(
      (i % 4) * 512,
      1024 + (i >> 2) * 128,
      512,
      128,
      (w, h) => {
        let px = 84;
        g.font = `700 ${px}px ${F}`;
        px = min(px, (px * (w - 70)) / g.measureText(t).width);
        txt(t, w / 2, h / 2 + 4, px, 4.5);
        if (i % 3 == 0) frame(w, h, 3.5);
      },
      [60, 20, 150, 90, 30, 130][i % 6],
    ),
  );
  const P = (l, d) => {
    g.lineWidth = l;
    g.stroke(new Path2D(d));
  };
  const ads = [
    // noodle bowl, watching eye, cocktail, robot head
    (l) =>
      P(
        l,
        'M70 250H442C436 356 372 420 256 420S76 356 70 250ZM180 420H332M120 215C170 180 200 240 256 205S350 180 392 215M300 205 420 70M330 212 452 92M170 160C150 130 190 110 170 78M236 160C216 130 256 110 236 78M70 285C130 320 200 270 256 300S380 320 440 285',
      ),
    (l) =>
      P(
        l,
        'M50 256C120 140 392 140 462 256 392 372 120 372 50 256ZM256 170A86 86 0 1 0 256 342 86 86 0 1 0 256 170M256 218A38 38 0 1 0 256 294 38 38 0 1 0 256 218M110 150 70 100M200 118 184 60M312 118 328 60M402 150 442 100',
      ),
    (l) =>
      P(
        l,
        'M100 110H412L256 286ZM256 286V420M170 424H342M132 146H380M330 130 400 50M318 172A24 24 0 1 0 318 220 24 24 0 1 0 318 172',
      ),
    (l) =>
      P(
        l,
        'M130 150H382V360H130ZM256 150V92M256 92A16 16 0 1 0 256 60 16 16 0 1 0 256 92M180 215H230V262H180ZM282 215H332V262H282ZM180 312H332M206 312V338M256 312V338M306 312V338M130 220H92V296H130M382 220H420V296H382M200 360V424H312V360',
      ),
  ];
  ads.forEach((f, i) =>
    cell(
      i * 512,
      1536,
      512,
      512,
      (w, h) => {
        neon(f, 9);
        frame(w, h, 6);
        txt(['熱い麺', 'WE SEE U', 'HAPPY HR', 'HIRE ME'][i], 256, 470, 44, 3);
      },
      [70, 120, 50, 95][i],
    ),
  );
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
const cellV = (i) => [i / 8, 0.5, 1 / 8, 0.5],
  cellH = (i) => [(i % 4) / 4, 0.5 - ((i >> 2) + 1) / 16, 1 / 4, 1 / 16],
  cellA = (i) => [i / 4, 0, 1 / 4, 1 / 4];

// ---------- instancing helper ----------
function inst(base, n, spec, mat) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  const a = {};
  for (const k in spec) {
    a[k] = new Float32Array(n * spec[k]);
    const b = new THREE.InstancedBufferAttribute(a[k], spec[k]);
    b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(k, b);
  }
  g.instanceCount = n;
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.max = n;
  m.a = a;
  m.touch = () => {
    for (const k in spec) g.attributes[k].needsUpdate = true;
  };
  return m;
}
const BOXSPEC = { iPos: 4, iDim: 4, iA: 4, iB: 4, iC: 4 };
function put(m, i, pos, dim, A = [0, 0, 0, 0], B = [0, 0, 0, 0], C = [0, 0, 0, 0]) {
  const a = m.a;
  i *= 4;
  for (let k = 0; k < 4; k++) {
    a.iPos[i + k] = pos[k];
    a.iDim[i + k] = dim[k];
    a.iA[i + k] = A[k];
    a.iB[i + k] = B[k];
    a.iC[i + k] = C[k];
  }
}

// ---------- 1. the city: a ring of slots, each regenerated from its own seed ----------
const SLOTS = 34,
  NB = 9,
  NP = 190,
  NS = 11; // slots alive, then buildings, props and signs per slot
class City {
  constructor(mB, mP, mS) {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.box = box;
    this.b = inst(box, SLOTS * NB, BOXSPEC, mB);
    this.p = inst(box, SLOTS * NP, BOXSPEC, mP);
    this.s = inst(box, SLOTS * NS, BOXSPEC, mS);
    this.first = null; // slot number at the start of the buffers
    this.race = false;
  }
  reset(race) {
    this.race = race;
    this.first = null;
  }
  update(s) {
    const k0 = floor(s / SP) - 3;
    if (k0 === this.first) return;
    // Slots stay in order from near to far. Near walls then hide far ones before their pixels are shaded.
    const moved = this.first === null ? SLOTS : k0 - this.first,
      keep = moved > 0 && moved < SLOTS ? SLOTS - moved : 0;
    if (keep)
      for (const m of [this.b, this.p, this.s])
        for (const k in BOXSPEC) m.a[k].copyWithin(0, moved * (m.max / SLOTS) * BOXSPEC[k]);
    for (let i = keep; i < SLOTS; i++) this.gen(k0 + i, i);
    this.first = k0;
    this.b.touch();
    this.p.touch();
    this.s.touch();
  }
  gen(k, i) {
    const R = rng(k * 7919 + 13),
      D = dist(k * SP),
      pal = D.pal,
      pick = () => pal[floor(R() * 4)],
      s0 = k * SP,
      a = head(s0),
      ca = cos(a),
      sa = sin(a);
    let nb = i * NB,
      np = i * NP,
      ns = i * NS;
    const eb = nb + NB,
      ep = np + NP,
      es = ns + NS;
    const at = (d, l, y = 0, yaw = 0) => {
      return [cen(s0) + ca * d - sa * l, y, -s0 + sa * d + ca * l, a + yaw];
    }; // d across the road, l backwards along it
    const prop = (p, w, h, l, mat, col, e = 0) => {
      if (np < ep) put(this.p, np++, p, [w, h, l, mat], [...col, e]);
    };
    const sgn = (p, w, h, cell, col, panel, pw = 1) => {
      if (ns < es) put(this.s, ns++, p, [w, h, 0.22, 0], cell, [...col, R()], [...panel, pw]);
    };
    const curb = (s, side) => {
      const [x, z, y] = roadPos(s, side);
      return [x, 0, z, y];
    };
    const steel = [0.16, 0.17, 0.18],
      conc = [0.16, 0.155, 0.15],
      dark = [0.03, 0.032, 0.036];
    // street lamp: alternates sides
    const L = lampAt(k),
      e = L.e;
    prop(at(e * 9.3, 0), 0.2, 10.9, 0.2, 2, steel);
    prop(at(e * 8.1, 0, 10.8), 2.7, 0.14, 0.18, 2, steel);
    prop(at(e * 7.0, 0, 10.6), 1.1, 0.12, 0.44, 1, L.c, 17);
    prop(at(e * 9.3, 0, 2.4), 0.24, 1.1, 0.24, 1, L.c, 2.4);
    // gate frame
    if (k > 0 && floor(s0 / GATE) !== floor((s0 - SP) / GATE)) {
      const g = round(s0 / GATE) * GATE,
        c = dist(g + 5).pal[1];
      for (const q of [-1, 1]) {
        const p = curb(g, q * 8.9);
        prop(p, 0.7, 7.4, 0.7, 2, steel);
        prop([p[0] - ca * q * 0.4, 0, p[2] - sa * q * 0.4, p[3]], 0.12, 7.2, 0.3, 1, c, 7);
      }
      const p = curb(g, 0);
      prop([p[0], 7.2, p[2], p[3]], 18.4, 0.6, 0.7, 2, steel);
      prop([p[0], 7.05, p[2], p[3]], 17.2, 0.13, 0.3, 1, c, 8);
      sgn([p[0], 7.9, p[2], p[3]], 8, 2, cellH(this.race && g === RACE ? 14 : 15), c, c, 1.1);
    }
    for (const e of [-1, 1]) {
      // street front: mostly brick
      const w = 17.5 + R() * 4.2,
        dep = 11 + R() * 6,
        h = 13 + R() * R() * 36,
        f = 14.2 + R() * 1.3,
        brick = R() < 0.74,
        c = e * (f + dep / 2),
        fx = e * f;
      const neon = pick(),
        sl = (R() < 0.5 ? -1 : 1) * (w / 2 - 1.2),
        sh = 2.6 + R() * 1.6,
        sy = 6.4 + R() * 3 + sh;
      put(
        this.b,
        nb++,
        at(c, 0),
        [dep, h, w, brick ? 0 : 1],
        [R(), 1, 0, 0],
        [-e * (dep / 2 + 0.9), sy, sl, sh],
        [...neon, 0.85],
      );
      // blade sign, faces traffic
      const cv = floor(R() * 8);
      sgn(at(fx - e * (sh * 0.27 + 0.35), sl, sy - sh), sh * 0.5, sh * 2, cellV(cv), neon, pick(), 1);
      prop(at(fx - e * 0.2, sl, sy - sh * 0.6), 0.5, 0.12, 0.12, 0, dark);
      prop(at(fx - e * 0.2, sl, sy + sh * 0.6), 0.5, 0.12, 0.12, 0, dark);
      // shop fascia and awning
      const sw = min(w - 3, 7 + R() * 4);
      sgn(
        at(fx - e * 0.22, (R() - 0.5) * (w - sw - 1), 4.35, PI / 2),
        sw,
        (sw / 4) * 0.82,
        cellH(floor(R() * 14)),
        pick(),
        pick(),
        0.95,
      );
      if (R() < 0.6) {
        const l = (R() - 0.5) * (w - 7);
        prop(at(fx - e * 0.8, l, 3.55), 1.6, 0.14, 5.4, 2, [0.12, 0.05, 0.05]);
        prop(at(fx - e * 1.62, l, 3.53), 0.07, 0.09, 5.4, 1, pick(), 4.5);
      }
      prop(at(fx - e * 0.12, 0, 4.15), 0.34, 0.22, w + 0.1, 3, conc);
      prop(at(c, 0, h - 0.5), dep + 0.8, 0.55, w + 0.8, 3, conc);
      if (R() < 0.32) prop(at(fx - e * 0.42, 0, h - 0.62), 0.06, 0.07, w + 0.8, 1, neon, 3.2);
      if (R() < 0.22) {
        const l = -sl;
        prop(at(fx - e * 0.1, l, 4.4), 0.07, h - 5, 0.07, 1, pick(), 3);
      }
      // fire escape: platforms, rails and stringers on some brick fronts
      if (brick && R() < 0.5 && h > 13) {
        const l = -sl * 0.45,
          n = min(5, floor((h - 6) / 3.5));
        for (let q = 0; q < n; q++) {
          const y = 7.55 + q * 3.5;
          prop(at(fx - e * 0.62, l, y), 1.15, 0.07, 4.2, 2, dark);
          prop(at(fx - e * 1.18, l, y + 0.95), 0.05, 0.05, 4.2, 2, dark);
          prop(at(fx - e * 1.18, l, y + 0.5), 0.035, 0.035, 4.2, 2, dark);
          for (const u of [-2.08, 0, 2.08]) prop(at(fx - e * 1.18, l + u, y), 0.045, 1, 0.045, 2, dark);
        }
        for (const u of [-2.1, 2.1]) prop(at(fx - e * 0.12, l + u, 4.3), 0.06, n * 3.5 + 1, 0.06, 2, dark);
      }
      // string courses between storeys
      for (let y = 7.7; y < min(h - 3, 24); y += 7)
        prop(at(fx - e * 0.07, 0, y), 0.16, 0.16, w + 0.06, 3, brick ? [0.15, 0.13, 0.12] : conc);
      // air handlers, pipes, cable ducts
      for (let q = 0; q < 7; q++) {
        const y = 7.2 + floor(R() * max(1, (h - 9) / 3.5)) * 3.5,
          l = (floor(R() * 5) - 2) * 3;
        if (y > h - 2) continue;
        prop(at(fx - e * 0.35, l, y), 0.7, 0.75, 1.05, 2, steel);
        if (R() < 0.3)
          prop(
            at(fx - e * 0.72, l + 0.36, y + 0.55),
            0.05,
            0.07,
            0.07,
            1,
            R() < 0.5 ? [1, 0.1, 0.06] : [0.1, 1, 0.4],
            7,
          );
      }
      for (let q = 0; q < 3; q++)
        prop(
          at(fx - e * 0.14, (R() - 0.5) * (w - 1), R() < 0.5 ? 0 : 4.4),
          0.17,
          h * (0.5 + R() * 0.45),
          0.17,
          2,
          steel,
        );
      prop(at(fx - e * 0.2, 0, 7.0), 0.12, 0.12, w * 0.9, 2, steel);
      // roof
      for (let q = 0; q < 3; q++)
        prop(
          at(c + (R() - 0.5) * dep * 0.6, (R() - 0.5) * w * 0.7, h),
          1.5 + R() * 3,
          1 + R() * 2.6,
          1.5 + R() * 3,
          2,
          steel,
        );
      const mh = 5 + R() * 8,
        ml = (R() - 0.5) * w * 0.6;
      prop(at(c, ml, h), 0.12, mh, 0.12, 0, dark);
      prop(at(c, ml, h + mh), 0.24, 0.24, 0.24, 1, [1, 0.06, 0.04], 10);
      // billboard with lamps
      if (R() < 0.42) {
        const z = 7 + R() * 4,
          y = h < 20 ? h + 1.2 : 9 + R() * max(0, h - 22);
        if (h < 20) {
          sgn(at(e * (f + z / 2 - 1), 0, y), z, z, cellA(floor(R() * 4)), pick(), pick(), 1.15);
          for (const l of [-z / 2 + 1, z / 2 - 1])
            prop(at(e * (f + z / 2 - 1 + l), 0.3, h), 0.2, 1.4, 0.2, 2, steel);
        } else sgn(at(fx - e * 0.25, 0, y, PI / 2), z, z, cellA(floor(R() * 4)), pick(), pick(), 1.05);
      }
      // pavement clutter: kiosk, bins, vending machine
      if (R() < 0.5) {
        const l = (R() - 0.5) * 14;
        prop(at(e * 12.9, l), 0.9, 2.05, 1.15, 2, [0.08, 0.09, 0.11]);
        prop(at(e * 12.42, l, 0.55), 0.06, 1.25, 0.95, 1, pick(), 3);
      }
      for (let q = 0; q < 2; q++)
        if (R() < 0.6)
          prop(at(e * (12.6 + R()), (R() - 0.5) * 18), 0.7, 0.6 + R() * 0.6, 0.7, 2, [0.1, 0.09, 0.07]);
      // second row and skyline towers
      put(
        this.b,
        nb++,
        at(e * (f + dep + 10 + R() * 8), (R() - 0.5) * 8),
        [14 + R() * 8, 30 + R() * 42, 15 + R() * 7, R() < 0.35 ? 0 : R() < 0.5 ? 1 : 2],
        [R(), 0, 0, 0],
        [0, 0, 0, 0],
        [...pick(), 0],
      );
      put(
        this.b,
        nb++,
        at(e * (70 + R() * 130), (R() - 0.5) * 20),
        [20 + R() * 22, 70 + R() * R() * 170, 20 + R() * 18, 2],
        [R(), 0, 0, 0],
        [0, 0, 0, 0],
        [...pick(), 0],
      );
      // barrier with a light strip, short segments so it follows the bend
      for (let q = 0; q < 4; q++) {
        const p = curb(s0 + ((q - 1.5) * SP) / 4, e * 8.62);
        prop(p, 0.34, 0.62, SP / 4 + 0.25, 3, conc);
        prop([p[0], 0.62, p[2], p[3]], 0.12, 0.06, SP / 4 + 0.2, 1, D.lamp[0], 1.1);
      }
    }
    // cables across the street
    if (R() < 0.55) {
      const y = 9 + R() * 7,
        l = (R() - 0.5) * 16;
      for (let q = 0; q < 4; q++) {
        const u = ((q + 0.5) / 4) * 2 - 1;
        prop(at(u * 14.5, l, y - 1.2 * (1 - u * u)), 7.5, 0.05, 0.05, 0, dark);
      }
      if (R() < 0.6)
        for (let q = 0; q < 5; q++) {
          const u = (q - 2) / 3;
          prop(at(u * 14.5, l, y - 1.2 * (1 - u * u) - 0.42), 0.34, 0.42, 0.34, 1, pick(), 5);
        }
    }
    // skybridge
    const br = k > 6 && R() < 0.14;
    if (br)
      put(
        this.b,
        nb++,
        at(0, 0, 13 + R() * 9),
        [31, 4.6, 5.5, R() < 0.5 ? 0 : 1],
        [R(), 0, 0, 0],
        [0, 0, 0, 0],
        [...pick(), 0],
      );
    while (nb < eb) put(this.b, nb++, [0, -99, 0, 0], [0, 0, 0, 0]);
    while (np < ep) put(this.p, np++, [0, -99, 0, 0], [0, 0, 0, 0]);
    while (ns < es) put(this.s, ns++, [0, -99, 0, 0], [0, 0, 0, 0]);
  }
}
function lampAt(k) {
  const e = k & 1 ? 1 : -1,
    D = dist(k * SP),
    c = D.lamp[((((k * 7 + 3) % 5) + 5) % 5) % 3],
    a = head(k * SP);
  return { e, c, p: [cen(k * SP) + cos(a) * e * 7, 10.5, -k * SP + sin(a) * e * 7] };
}

export { DIST, dist, signAtlas, cellV, cellH, cellA, inst, BOXSPEC, put, SLOTS, NB, NP, NS, City, lampAt };
