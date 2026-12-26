import * as THREE from 'three';
import { sin, cos, min, max, PI, hypot, mix } from './maths';

// Car bodies: a handful of cross-sections, smoothed into dense panels with a Catmull-Rom spline.
// Parts: 0 body 1 greenhouse (windows are cut in the shader) 2 white light 3 tail light 4 trim 5 tyre 6 wheel 7 accent 8 lamp glass 9 bare metal
function carGeo(kind) {
  const P = [],
    N = [],
    T = [],
    W = [];
  let piv = [0, 0, 0];
  const tri = (a, b, c, na, nb, nc, t, pa = piv, pb = piv, pc = piv) => {
    for (const [v, n, p] of [
      [a, na, pa],
      [b, nb, pb],
      [c, nc, pc],
    ]) {
      P.push(...v);
      N.push(...n);
      T.push(t);
      W.push(...p);
    }
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nm = (v) => {
      const l = hypot(...v) || 1;
      return v.map((x) => x / l);
    };
  const quad = (a, b, c, d, t) => {
    const n = nm(cr(sub(b, a), sub(d, a)));
    tri(a, b, c, n, n, n, t);
    tri(a, c, d, n, n, n, t);
  };
  const box = (x, y, z, w, h, l, t, sh = 0, tw = 1) => {
    const v = (i, j, k) => [
      x + (i - 0.5) * w * (j ? tw : 1),
      y + (j - 0.5) * h,
      z + (k - 0.5) * l + (j - 0.5) * sh,
    ];
    quad(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), t);
    quad(v(1, 0, 0), v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), t);
    quad(v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), t);
    quad(v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0), t);
    quad(v(0, 1, 1), v(1, 1, 1), v(1, 1, 0), v(0, 1, 0), t);
    quad(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1), t);
  };
  const tube = (x, y, z, r, l, t, ri = 0.8) => {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 2 * PI,
        b = ((i + 1) / 14) * 2 * PI,
        A = [cos(a), sin(a)],
        B = [cos(b), sin(b)],
        p = (q, k, zz) => [x + q[0] * r * k, y + q[1] * r * k, z + zz],
        na = [...A, 0],
        nb = [...B, 0],
        nz = [0, 0, 1];
      tri(p(A, 1, 0), p(B, 1, 0), p(B, 1, l), na, nb, nb, t);
      tri(p(A, 1, 0), p(B, 1, l), p(A, 1, l), na, nb, na, t);
      tri(p(A, ri, l), p(A, 1, l), p(B, 1, l), nz, nz, nz, t);
      tri(p(A, ri, l), p(B, 1, l), p(B, ri, l), nz, nz, nz, t);
      tri([x, y, z + l - 0.05], p(A, ri, l - 0.05), p(B, ri, l - 0.05), nz, nz, nz, 4);
    }
  };
  const crm = (a, b, c, d, t) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  // smooth a row of points; w keeps each point's fractional index for the window cut-outs
  const spline = (p, n) => {
    const o = [];
    for (let i = 0; i < p.length - 1; i++)
      for (let k = 0; k < n; k++) {
        const t = k / n,
          a = p[max(0, i - 1)],
          b = p[i],
          c = p[i + 1],
          d = p[min(p.length - 1, i + 2)];
        o.push(b.map((_, j) => crm(a[j], b[j], c[j], d[j], t)));
      }
    o.push(p[p.length - 1]);
    return o;
  };
  function loft(rows, part, nu, nv, cap) {
    // rows: [z, [[x,y]...half profile from the sill or belly up to the centre line]]
    const half = rows[0][1].length,
      full = rows.map(([z, p]) => [
        ...p.map(([x, y], i) => [x, y, z, i / (half - 1)]),
        ...p
          .slice(0, -1)
          .reverse()
          .map(([x, y], i) => [-x, y, z, 1 - (i + 1) / (half - 1)]),
      ]);
    const across = full.map((r) => spline(r, nv)),
      m = across[0].length,
      G = [];
    for (let j = 0; j < m; j++) {
      const col = spline(
        across.map((r) => r[j]),
        nu,
      );
      col.forEach((v, i) => {
        (G[i] ??= [])[j] = v;
      });
    }
    const nr = G.length,
      nn = G.map((r, i) =>
        r.map((v, j) => {
          const a = G[max(0, i - 1)][j],
            b = G[min(nr - 1, i + 1)][j],
            c = r[max(0, j - 1)],
            d = r[min(m - 1, j + 1)];
          return nm(cr(sub(d, c), sub(b, a)));
        }),
      );
    const h = (i, j) => (part === 1 ? [i / nu, G[i][j][3], 0] : [0, 0, 0]),
      V = (i, j) => G[i][j].slice(0, 3);
    for (let i = 0; i < nr - 1; i++)
      for (let j = 0; j < m - 1; j++) {
        const q = [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ].map(([a, b]) => [V(a, b), nn[a][b], h(a, b)]);
        tri(q[0][0], q[1][0], q[2][0], q[0][1], q[1][1], q[2][1], part, q[0][2], q[1][2], q[2][2]);
        tri(q[0][0], q[2][0], q[3][0], q[0][1], q[2][1], q[3][1], part, q[0][2], q[2][2], q[3][2]);
      }
    if (cap)
      for (const [r, s, t] of [
        [G[0], 1, cap[0]],
        [G[nr - 1], -1, cap[1]],
      ]) {
        const n = [0, 0, -s],
          y0 = min(...r.map((v) => v[1])),
          y1 = max(...r.map((v) => v[1])),
          c = [0, (y0 + y1) / 2, r[0][2]];
        for (let j = 0; j < m - 1; j++) {
          const a = r[j].slice(0, 3),
            b = r[j + 1].slice(0, 3);
          s > 0 ? tri(c, b, a, n, n, n, t) : tri(c, a, b, n, n, n, t);
        }
      }
  }
  // body section: half width, belly, shoulder and deck heights, waist tuck, crown
  const B = (z, hw, yb, ys, yt, tuck = 0.02) => [
    z,
    [
      [0, yb],
      [hw * 0.7, yb],
      [hw * 0.93, yb + 0.035],
      [hw * 0.985, yb + 0.14],
      [hw - tuck, yb + (ys - yb) * 0.52],
      [hw * 0.992, ys - 0.075],
      [hw * 0.955, ys - 0.008],
      [hw * 0.8, ys + (yt - ys) * 0.45],
      [hw * 0.45, ys + (yt - ys) * 0.86],
      [0, yt],
    ],
  ];
  const C = (z, hb, ht, y0, y1) => [
    z,
    [
      [hb, y0],
      [mix(hb, ht, 0.45) + 0.02, mix(y0, y1, 0.45)],
      [ht + 0.012, y1 - 0.055],
      [ht * 0.8, y1 - 0.008],
      [0, y1 + 0.018],
    ],
  ];
  const rs = { hero: { n: 3, h: 1 }, gt: { n: 3, h: 1 }, sedan: { n: 2, h: 1 }, van: { n: 2, h: 1 } }[kind].n;
  let wz = 1.38;
  if (kind === 'van') {
    loft(
      [
        B(-2.46, 0.8, 0.36, 0.74, 0.8, 0),
        B(-2.38, 0.92, 0.28, 0.92, 0.99, 0),
        B(-2.1, 0.97, 0.24, 1.06, 1.13, 0),
        B(-1.72, 0.99, 0.22, 1.14, 1.22, 0),
        B(-1.05, 1, 0.22, 1.16, 1.24, 0),
        B(0, 1, 0.22, 1.16, 1.24, 0),
        B(1.4, 1, 0.22, 1.16, 1.24, 0),
        B(2.35, 1, 0.22, 1.16, 1.24, 0),
        B(2.46, 0.97, 0.28, 1.14, 1.22, 0),
      ],
      0,
      rs,
      2,
      [4, 4],
    );
    // tall cargo box over the belt line
    const D = (z, hb, ht, y0, y1) => [
      z,
      [
        [hb, y0],
        [hb, mix(y0, y1, 0.5)],
        [ht, y1 - 0.12],
        [ht * 0.86, y1 - 0.02],
        [0, y1 + 0.02],
      ],
    ];
    loft(
      [
        D(-1.86, 0.88, 0.8, 1.1, 1.18),
        D(-1.6, 0.94, 0.84, 1.08, 1.5),
        D(-1.2, 0.97, 0.89, 1.08, 2.02),
        D(-0.7, 0.985, 0.92, 1.08, 2.12),
        D(0.6, 0.985, 0.92, 1.08, 2.14),
        D(2.3, 0.985, 0.92, 1.08, 2.12),
        D(2.46, 0.96, 0.9, 1.08, 2.05),
      ],
      0,
      rs,
      2,
      [4, 4],
    );
    for (const e of [-1, 1]) {
      box(e * 0.965, 1.5, -0.92, 0.05, 0.48, 0.62, 8, 0.12);
      box(e * 0.7, 0.74, -2.42, 0.34, 0.13, 0.1, 8);
      box(e * 0.72, 0.75, -2.47, 0.2, 0.06, 0.05, 2);
      box(e * 0.9, 1.05, 2.47, 0.09, 0.62, 0.05, 3);
      box(e * 1.03, 1.28, -1.35, 0.1, 0.24, 0.14, 4);
      box(e * 1.0, 0.3, 0, 0.04, 0.1, 1.7, 4);
    }
    box(0, 1.52, -1.6, 1.5, 0.52, 0.06, 8, 0.42, 0.93);
    box(0, 0.44, -2.44, 1.7, 0.16, 0.12, 4);
    box(0, 0.42, 2.46, 1.86, 0.18, 0.14, 4);
    box(0, 1.18, 2.475, 0.016, 1.5, 0.02, 4);
    box(0, 0.62, 2.5, 0.48, 0.11, 0.02, 2);
    box(0, 2.2, 0.5, 1.2, 0.1, 1.4, 4);
  } else {
    const hero = kind === 'hero',
      gt = kind === 'gt',
      tall = hero ? 0 : gt ? 0.03 : 0.13;
    if (hero)
      loft(
        [
          B(-2.27, 0.62, 0.27, 0.4, 0.43),
          B(-2.2, 0.8, 0.215, 0.49, 0.51),
          B(-2.02, 0.9, 0.185, 0.555, 0.565),
          B(-1.72, 0.965, 0.17, 0.655, 0.62),
          B(-1.38, 1.0, 0.165, 0.745, 0.665),
          B(-1.02, 0.985, 0.16, 0.735, 0.7, 0.03),
          B(-0.45, 0.965, 0.155, 0.725, 0.75, 0.055),
          B(0.25, 0.965, 0.155, 0.75, 0.79, 0.06),
          B(0.85, 0.99, 0.16, 0.8, 0.83, 0.04),
          B(1.38, 1.02, 0.17, 0.855, 0.865),
          B(1.8, 1.005, 0.2, 0.855, 0.885),
          B(2.1, 0.965, 0.26, 0.84, 0.875),
          B(2.2, 0.93, 0.31, 0.8, 0.84),
        ],
        0,
        rs,
        2,
        [4, 4],
      );
    else
      loft(
        [
          B(-2.27, 0.66, 0.29, 0.52, 0.55),
          B(-2.19, 0.83, 0.23, 0.61, 0.64),
          B(-1.98, 0.92, 0.195, 0.68, 0.71),
          B(-1.72, 0.965, 0.18, 0.735, 0.74),
          B(-1.38, 0.99, 0.17, 0.785, 0.79),
          B(-1.0, 0.975, 0.165, 0.8, 0.835, 0.02),
          B(-0.4, 0.955, 0.16, 0.8 + tall * 0.4, 0.85 + tall * 0.4, 0.035),
          B(0.3, 0.955, 0.16, 0.82 + tall * 0.4, 0.87 + tall * 0.4, 0.035),
          B(0.9, 0.975, 0.165, 0.85 + tall * 0.4, 0.895 + tall * 0.4, 0.025),
          B(1.38, 1.0, 0.17, 0.87 + tall * 0.4, 0.92 + tall * 0.4),
          B(1.82, 0.98, 0.2, 0.87 + tall * 0.4, 0.93 + tall * 0.4),
          B(2.12, 0.94, 0.27, 0.85 + tall * 0.4, 0.91 + tall * 0.4),
          B(2.21, 0.9, 0.33, 0.8 + tall * 0.4, 0.86 + tall * 0.4),
        ],
        0,
        rs,
        2,
        [4, 4],
      );
    const y = hero ? 0 : 0.1 + tall * 0.5;
    loft(
      hero
        ? [
            C(-1.06, 0.66, 0.6, 0.665, 0.7),
            C(-0.62, 0.8, 0.62, 0.7, 0.925),
            C(-0.12, 0.835, 0.6, 0.72, 1.145),
            C(0.22, 0.84, 0.6, 0.74, 1.185),
            C(0.66, 0.835, 0.585, 0.77, 1.165),
            C(1.22, 0.79, 0.56, 0.82, 1.045),
            C(1.98, 0.66, 0.52, 0.85, 0.895),
          ]
        : [
            C(-0.98, 0.7, 0.64, 0.76, 0.81),
            C(-0.52, 0.8, 0.66, 0.78, 1.06 + tall * 0.4),
            C(0.0, 0.83, 0.64, 0.79, 1.25 + tall),
            C(0.36, 0.835, 0.64, 0.8, 1.275 + tall),
            C(0.8, 0.83, 0.63, 0.82, 1.25 + tall),
            C(1.3, 0.79, 0.6, 0.85, 1.12 + tall * 0.8),
            C(1.92, 0.68, 0.56, 0.88, 0.95 + tall * 0.4),
          ],
      1,
      rs + 1,
      3,
    );
    for (const e of [-1, 1]) {
      // lamps: glass housing, projectors, running light
      if (hero) {
        box(e * 0.6, 0.445, -2.2, 0.42, 0.085, 0.17, 8, 0.03);
        box(e * 0.69, 0.452, -2.285, 0.13, 0.034, 0.03, 2);
        box(e * 0.51, 0.452, -2.285, 0.13, 0.034, 0.03, 2);
        box(e * 0.6, 0.415, -2.283, 0.38, 0.01, 0.03, 2);
      } else {
        box(e * 0.62, 0.545, -2.19, 0.36, 0.11, 0.17, 8, 0.04);
        box(e * 0.7, 0.55, -2.275, 0.12, 0.05, 0.03, 2);
        box(e * 0.54, 0.55, -2.275, 0.12, 0.05, 0.03, 2);
      }
      box(e * 0.62, 0.3, -2.2, 0.34, 0.12, 0.1, 4);
      box(e * 0.985, 0.185, 0, 0.05, 0.09, 1.86, 4);
      box(e * 0.955, (hero ? 0.83 : 0.95) + y * 0.3, -0.5, 0.17, 0.1, 0.16, 0, -0.04, 0.9);
      box(e * 0.86, (hero ? 0.8 : 0.92) + y * 0.3, -0.48, 0.12, 0.03, 0.06, 4);
      box(e * 0.99, (hero ? 0.655 : 0.7) + y * 0.2, 0.62, 0.015, 0.03, 0.17, 4);
      tube(e * 0.46, 0.285, 2.13, 0.052, 0.14, 9);
      tube(e * 0.6, 0.285, 2.13, 0.052, 0.14, 9);
      if (hero || gt) for (let q = 0; q < 3; q++) box(e * (0.12 + q * 0.1), 0.225, 2.1, 0.014, 0.15, 0.26, 4);
    }
    const ty = hero ? 0.7 : 0.735 + tall * 0.3;
    box(0, ty, 2.195, 1.74, 0.15, 0.04, 8);
    box(0, ty + 0.025, 2.218, 1.66, 0.024, 0.02, 3);
    if (!hero) box(0, ty - 0.035, 2.218, 1.66, 0.014, 0.02, 3);
    else for (const e of [-1, 1]) box(e * 0.62, ty - 0.035, 2.218, 0.4, 0.014, 0.02, 3);
    box(0, 0.5, 2.215, 0.46, 0.115, 0.015, 2);
    box(0, 0.245, 2.07, 1.62, 0.1, 0.3, 4);
    box(0, 0.39, 2.2, 1.7, 0.1, 0.03, 4);
    box(0, 0.205, -2.13, 1.52, 0.035, 0.3, 4);
    box(0, 0.34, -2.235, 0.7, 0.1, 0.05, 4);
    if (hero) {
      box(0, 1.065, 2.03, 1.8, 0.028, 0.3, 0, -0.03);
      for (const e of [-1, 1]) {
        box(e * 0.91, 1.055, 2.03, 0.022, 0.14, 0.34, 4);
        box(e * 0.52, 0.965, 2.0, 0.028, 0.19, 0.13, 4, 0.05);
      }
      for (let q = 0; q < 5; q++)
        box(0, 1.115 - q * 0.036, 1.16 + q * 0.155, 1.0 - q * 0.02, 0.016, 0.07, 4, -0.02);
      box(0, 1.215, 0.42, 0.34, 0.05, 0.4, 4, 0.0, 0.85);
      box(0.42, 1.32, 0.62, 0.01, 0.3, 0.01, 4);
      for (const e of [-1, 1]) box(e * 0.34, 0.715, -1.42, 0.26, 0.012, 0.2, 4);
    }
    if (gt) {
      box(0, 1.0 + tall * 0.4, 2.1, 1.5, 0.022, 0.2, 0, 0.03);
      for (const e of [-1, 1]) box(e * 0.55, 0.965 + tall * 0.4, 2.08, 0.03, 0.07, 0.1, 4);
    }
  }
  // wheels: revolved tyre, dished rim face, arch lip and dark liner
  const rw = 0.345,
    tp = [
      [0.68, 0.255],
      [0.68, 0.315],
      [0.705, 0.34],
      [0.76, 0.346],
      [0.9, 0.346],
      [0.955, 0.34],
      [0.985, 0.312],
      [0.985, 0.262],
      [0.968, 0.24],
    ];
  for (const e of [-1, 1])
    for (const z of [-wz, wz]) {
      const n = 30;
      piv = [e * 0.84, rw, z];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * PI,
          b = ((i + 1) / n) * 2 * PI,
          p = (q, t) => [e * q[0], rw + sin(t) * q[1], z + cos(t) * q[1]];
        const o = (A, B_, C_, na, nb, nc, t) =>
          e > 0 ? tri(A, B_, C_, na, nb, nc, t) : tri(A, C_, B_, na, nc, nb, t);
        for (let j = 0; j < tp.length - 1; j++) {
          const q0 = tp[max(0, j - 1)],
            q1 = tp[j],
            q2 = tp[j + 1],
            q3 = tp[min(tp.length - 1, j + 2)],
            no = (u, v, t) => {
              const dx = v[0] - u[0],
                dr = v[1] - u[1];
              return nm([-dr * e, sin(t) * dx, cos(t) * dx]);
            };
          const n1a = no(q0, q2, a),
            n1b = no(q0, q2, b),
            n2a = no(q1, q3, a),
            n2b = no(q1, q3, b);
          o(p(q1, a), p(q2, b), p(q2, a), n1a, n2b, n2a, 5);
          o(p(q1, a), p(q1, b), p(q2, b), n1a, n1b, n2b, 5);
        }
        const nx = [e, 0, 0],
          f = [0.972, 0.246],
          c = [e * 0.945, rw, z];
        o(p(f, a), p(f, b), c, nx, nx, nx, 6);
      }
      piv = [0, 0, 0];
      const m = 22,
        a0 = -0.42,
        a1 = PI + 0.42,
        bx = kind === 'van' ? 1.0 : 0.992;
      for (let i = 0; i < m; i++) {
        const a = mix(a0, a1, i / m),
          b = mix(a0, a1, (i + 1) / m),
          q = (x, r, t) => [e * x, rw + sin(t) * r, z + cos(t) * r],
          nr = (t) => [0, sin(t), cos(t)],
          ni = (t) => [0, -sin(t), -cos(t)],
          nx = [e, 0, 0],
          mxn = (t) => nm([e * 0.6, sin(t) * 0.8, cos(t) * 0.8]);
        const o = (A, B_, C_, D_, na, nb, t) => {
          tri(A, B_, C_, na, nb, nb, t);
          tri(A, C_, D_, na, nb, na, t);
        };
        const lip = kind === 'hero' || kind === 'gt' ? 4 : 0;
        o(
          q(bx + 0.018, 0.378, a),
          q(bx + 0.018, 0.378, b),
          q(bx + 0.014, 0.405, b),
          q(bx + 0.014, 0.405, a),
          nx,
          nx,
          lip,
        );
        o(
          q(bx + 0.014, 0.405, a),
          q(bx + 0.014, 0.405, b),
          q(bx - 0.13, 0.452, b),
          q(bx - 0.13, 0.452, a),
          mxn(a),
          mxn(b),
          lip,
        );
        o(
          q(bx + 0.018, 0.378, a),
          q(bx + 0.018, 0.378, b),
          q(0.6, 0.392, b),
          q(0.6, 0.392, a),
          ni(a),
          ni(b),
          4,
        );
        const c = [e * 0.62, rw, z];
        tri(c, q(0.62, 0.4, a), q(0.62, 0.4, b), nx, nx, nx, 4);
      }
    }
  const g = new THREE.BufferGeometry();
  for (const [k, a, n] of [
    ['position', P, 3],
    ['normal', N, 3],
    ['part', T, 1],
    ['piv', W, 3],
  ])
    g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  return g;
}

export { carGeo };
