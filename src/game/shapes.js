import * as THREE from 'three';
import { sin, cos, abs, min, max, PI, hypot, clamp, mix } from './maths';

// Small mesh builder shared by the people and the cockpit: smooth tubes along a path, and boxes.
function shape() {
  const P = [],
    N = [],
    T = [],
    W = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    nm = (v) => {
      const l = hypot(...v) || 1;
      return v.map((x) => x / l);
    };
  const tri = (a, b, c, na, nb, nc, t, wa, wb = wa, wc = wa) => {
    if (
      dt(cr(sub(b, a), sub(c, a)), [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) < 0
    )
      [b, c, nb, nc, wb, wc] = [c, b, nc, nb, wc, wb];
    P.push(...a, ...b, ...c);
    N.push(...na, ...nb, ...nc);
    T.push(t, t, t);
    W.push(...wa, ...wb, ...wc);
  };
  // path: [x,y,z, radius across, radius deep]. up: which way "deep" points. closed joins the ends (a ring).
  function sweep(
    path,
    n,
    t,
    { piv = [0, 0, 0], up = [0, 0, 1], closed = false, arc = [0, 2 * PI], w = null } = {},
  ) {
    const L = path.length,
      at = (i) => (closed ? path[(i + L) % L] : path[clamp(i, 0, L - 1)]),
      G = [],
      C = [];
    for (let i = 0; i < L; i++) {
      const q = nm(sub(at(i + 1), at(i - 1))),
        A = nm(cr(up, q)),
        B = cr(q, A),
        [x, y, z, ra, rb] = path[i];
      C.push([x, y, z]);
      G.push(
        Array.from({ length: n + 1 }, (_, j) => {
          const a = mix(arc[0], arc[1], j / n),
            c = cos(a) * ra,
            s = sin(a) * rb;
          return [x + A[0] * c + B[0] * s, y + A[1] * c + B[1] * s, z + A[2] * c + B[2] * s];
        }),
      );
    }
    const full = abs(arc[1] - arc[0] - 2 * PI) < 1e-6,
      gi = (i) => (closed ? G[(i + L) % L] : G[clamp(i, 0, L - 1)]);
    const nn = G.map((r, i) =>
      r.map((v, j) => {
        const a = gi(i - 1)[j],
          b = gi(i + 1)[j],
          c = r[full ? (j - 1 + n) % n : max(0, j - 1)],
          d = r[full ? (j + 1) % n : min(n, j + 1)];
        let q = cr(sub(d, c), sub(b, a));
        if (hypot(...q) < 1e-9)
          q = nm(sub(C[min(i + 1, L - 1)], C[max(0, i - 1)])).map((x) => (i > L / 2 ? x : -x));
        const o = sub(v, C[i]);
        if (dt(q, o) < 0) q = q.map((x) => -x);
        return nm(q);
      }),
    );
    for (let i = 0; i < (closed ? L : L - 1); i++) {
      const k = (i + 1) % L,
        wi = w ? w(i / (L - 1)) : piv,
        wk = w ? w((i + 1) / (L - 1)) : piv;
      for (let j = 0; j < n; j++) {
        tri(G[i][j], G[i][j + 1], G[k][j + 1], nn[i][j], nn[i][j + 1], nn[k][j + 1], t, wi, wi, wk);
        tri(G[i][j], G[k][j + 1], G[k][j], nn[i][j], nn[k][j + 1], nn[k][j], t, wi, wk, wk);
      }
    }
  }
  const ball = (x, y, z, a, b, c, n, t, o = {}) =>
    sweep(
      Array.from({ length: 7 }, (_, i) => {
        const u = (i / 6 - 0.5) * PI;
        return [x, y + sin(u) * b, z, max(0.0005, cos(u) * a), max(0.0005, cos(u) * c)];
      }),
      n,
      t,
      o,
    );
  function box(x, y, z, w, h, l, t, { rx = 0, ry = 0, rz = 0, piv = [0, 0, 0], uvFace = false } = {}) {
    const R = (v) => {
      let [a, b, c] = v;
      [a, b] = [cos(rz) * a - sin(rz) * b, sin(rz) * a + cos(rz) * b];
      [b, c] = [cos(rx) * b - sin(rx) * c, sin(rx) * b + cos(rx) * c];
      [a, c] = [cos(ry) * a - sin(ry) * c, sin(ry) * a + cos(ry) * c];
      return [a, b, c];
    };
    const v = (i, j, k) => {
      const r = R([(i - 0.5) * w, (j - 0.5) * h, (k - 0.5) * l]);
      return [x + r[0], y + r[1], z + r[2]];
    };
    const f = (n, a, b, c, d, uv) => {
      const m = R(n),
        u = uv
          ? [
              [0, 0, 0],
              [1, 0, 0],
              [1, 1, 0],
              [0, 1, 0],
            ]
          : [piv, piv, piv, piv];
      tri(a, b, c, m, m, m, t, u[0], u[1], u[2]);
      tri(a, c, d, m, m, m, t, u[0], u[2], u[3]);
    };
    f([0, 0, 1], v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), uvFace);
    if (uvFace) return;
    f([0, 0, -1], v(1, 0, 0), v(0, 0, 0), v(0, 1, 0), v(1, 1, 0));
    f([1, 0, 0], v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1));
    f([-1, 0, 0], v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0));
    f([0, 1, 0], v(0, 1, 1), v(1, 1, 1), v(1, 1, 0), v(0, 1, 0));
    f([0, -1, 0], v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1));
  }
  const geo = () => {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [
      ['position', P, 3],
      ['normal', N, 3],
      ['part', T, 1],
      ['piv', W, 3],
    ])
      g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    return g;
  };
  return { sweep, ball, box, tri, geo };
}

export { shape };
