import { min, max, floor, random, clamp, mix, rng } from './maths';

// Music. Score: an original, generated trap / R&B track, played live by Web Audio. Player: the driver's own song files.
class Score {
  constructor(C, out, seed = (random() * 1e9) | 0) {
    this.C = C;
    this.R = rng(seed);
    this.n = 0;
    this.next = C.currentTime + 0.08;
    this.sp = 60 / 138 / 4;
    this.sec = 0;
    this.bar0 = 0;
    const G = (this.G = (v, to) => {
      const n = C.createGain();
      n.gain.value = v;
      if (to) n.connect(to);
      return n;
    });
    const cmp = C.createDynamicsCompressor();
    cmp.threshold.value = -16;
    cmp.ratio.value = 3.5;
    cmp.attack.value = 0.006;
    cmp.release.value = 0.18;
    cmp.connect(out);
    this.bus = G(0.62, cmp);
    // hall: decaying noise, dark at the tail
    const len = (C.sampleRate * 2.8) | 0,
      ir = C.createBuffer(2, len, C.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let l = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len;
        l += (random() * 2 - 1 - l) * mix(0.75, 0.1, Math.sqrt(u));
        d[i] = l * (1 - u) ** 2.6;
      }
    }
    const cv = C.createConvolver();
    cv.buffer = ir;
    const hp = C.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 240;
    this.rev = G(0.9, cv);
    cv.connect(hp).connect(G(0.55, this.bus));
    const dl = C.createDelay(1),
      fb = G(0.38),
      lp = C.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2300;
    dl.delayTime.value = this.sp * 3;
    this.echo = G(0.5, dl);
    dl.connect(lp).connect(fb).connect(dl);
    lp.connect(this.bus);
    lp.connect(this.rev);
    this.duck = G(1, this.bus);
    this.padF = C.createBiquadFilter();
    this.padF.type = 'lowpass';
    this.padF.frequency.value = 900;
    this.padF.Q.value = 0.6;
    this.padF.connect(this.duck);
    this.padF.connect(G(0.55, this.rev));
    this.sub = G(0.8);
    const sh = C.createWaveShaper(),
      k = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) {
      const x = i / 512 - 1;
      k[i] = Math.tanh(x * 2.3) * 0.8;
    }
    sh.curve = k;
    const sl = C.createBiquadFilter();
    sl.type = 'lowpass';
    sl.frequency.value = 1500;
    this.sub.connect(sh).connect(sl).connect(G(0.34, this.bus));
    const nb = (this.nb = C.createBuffer(1, C.sampleRate, C.sampleRate)),
      d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
    this.sR = G(0.5, this.rev);
    this.sR2 = G(0.35, this.rev);
    this.sE = G(0.5, this.echo); // shared sends, made once
    this.write();
  }
  // C minor, two bars per chord: Cm9, Abmaj7, Ebmaj9, Gm7
  write() {
    const R = this.R,
      rh = [
        [0, 3, 6, 10, 14],
        [0, 3, 8, 11],
        [2, 6, 8, 12, 14],
        [0, 6, 10, 12],
      ],
      sc = [60, 63, 65, 67, 70, 72, 75, 77];
    const phrase = (sp) => {
      let i = 2 + floor(R() * 4);
      const o = [];
      for (let b = 0; b < 2; b++) {
        const p = rh[floor(R() * 4)];
        p.forEach((s, j) => {
          if (R() < sp) return;
          i = clamp(i + [-2, -1, -1, 0, 1, 1, 2][floor(R() * 7)], 0, 7);
          o.push([b * 16 + s, sc[i], (p[j + 1] ?? 16) - s]);
        });
      }
      return o;
    };
    const A = phrase(0.12),
      B = phrase(0.2),
      a = phrase(0.35),
      b = phrase(0.45);
    this.mel = [A, A, A, B];
    this.bell = [a, b, a, b];
    const K = [
      [0, 7, 10],
      [0, 3, 10],
      [0, 6, 11],
      [0, 10, 13],
    ];
    this.kick = [0, 1, 2, 3].map(() => K[floor(R() * 4)]);
    this.roll = [0, 1, 2, 3].map(() => [floor(R() * 4), R() < 0.5 ? 3 : 4]);
  }
  o(f, t, d, type, v, to, { a = 0.004, det = 0, glide = 0, gt = 0.06 } = {}) {
    const C = this.C,
      o = C.createOscillator(),
      g = C.createGain();
    o.type = type;
    o.detune.value = det;
    o.frequency.setValueAtTime(glide || f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(f, t + gt);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.setValueAtTime(v, max(t + a, t + d * 0.55));
    g.gain.exponentialRampToValueAtTime(0.0006, t + d);
    o.connect(g);
    [].concat(to).forEach((x) => g.connect(x));
    o.start(t);
    o.stop(t + d + 0.03);
    return o;
  }
  nz(t, d, type, f, v, to, q = 0.8) {
    const C = this.C,
      s = C.createBufferSource(),
      b = C.createBiquadFilter(),
      g = C.createGain();
    s.buffer = this.nb;
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0006, t + d);
    s.connect(b).connect(g);
    [].concat(to).forEach((x) => g.connect(x));
    s.start(t, random() * 0.8);
    s.stop(t + d + 0.02);
  }
  hz(m) {
    return 440 * 2 ** ((m - 69) / 12);
  }
  pad(ch, t, d) {
    const C = this.C;
    ch.forEach((m, i) => {
      for (const [dt, p] of [
        [-9, -0.6],
        [8, 0.6],
      ]) {
        const o = C.createOscillator(),
          g = C.createGain(),
          s = C.createStereoPanner();
        o.type = 'sawtooth';
        o.frequency.value = this.hz(m);
        o.detune.value = dt + (random() - 0.5) * 4;
        s.pan.value = p * (i % 2 ? 1 : -1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.088, t + 0.5);
        g.gain.setValueAtTime(0.088, t + d - 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + d + 0.5);
        o.connect(g).connect(s).connect(this.padF);
        o.start(t);
        o.stop(t + d + 0.6);
      }
    });
  }
  // wordless hum: a saw through three vowel resonances, with slides and late vibrato
  hum(f, from, t, d, v) {
    const C = this.C,
      o = C.createOscillator(),
      o2 = C.createOscillator(),
      vb = C.createOscillator(),
      vg = C.createGain(),
      g = C.createGain();
    for (const [x, dt] of [
      [o, -5],
      [o2, 6],
    ]) {
      x.type = 'sawtooth';
      x.detune.value = dt;
      x.frequency.setValueAtTime(from || f, t);
      x.frequency.exponentialRampToValueAtTime(f, t + 0.09);
      vg.connect(x.detune);
    }
    vb.frequency.value = 5.3;
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(d > 0.4 ? 26 : 6, t + d);
    vb.connect(vg);
    for (const [ff, q, a] of [
      [520, 7, 1],
      [980, 8, 0.55],
      [2650, 9, 0.16],
    ]) {
      const b = C.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.setValueAtTime(ff * 0.82, t);
      b.frequency.linearRampToValueAtTime(ff, t + 0.12);
      b.Q.value = q;
      const k = C.createGain();
      k.gain.value = a;
      o.connect(b);
      o2.connect(b);
      b.connect(k).connect(g);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.05);
    g.gain.setValueAtTime(v, t + max(0.06, d * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.12);
    g.connect(this.duck);
    g.connect(this.sR);
    g.connect(this.sE);
    for (const x of [o, o2, vb]) {
      x.start(t);
      x.stop(t + d + 0.2);
    }
  }
  jump(sec) {
    this.sec = sec;
    this.bar0 = Math.ceil(this.n / 16);
    this.n = this.bar0 * 16;
    if (sec === 2) this.hit = true;
  } // restart on a bar line
  drop() {
    this.sec = 2;
    this.next = this.C.currentTime + 0.03;
    this.n = Math.ceil(this.n / 16) * 16;
    this.bar0 = this.n / 16;
    this.hit = true;
  } // race start: straight into the hook
  tick(ahead = 0.2) {
    const now = this.C.currentTime;
    if (this.next < now - 0.5) this.next = now + 0.05;
    while (this.next < now + ahead) {
      this.step(this.n++, this.next);
      this.next += this.sp;
    }
  }
  step(n, t) {
    const sp = this.sp,
      s = n % 16,
      bar = ((n / 16) | 0) - this.bar0;
    if (s === 0 && bar >= 8) {
      this.sec = this.sec >= 5 ? 1 : this.sec + 1;
      this.bar0 = (n / 16) | 0;
      if (this.sec === 1) this.write();
    }
    const b = ((n / 16) | 0) - this.bar0,
      c = (b >> 1) % 4,
      bs = (b % 2) * 16 + s,
      S = this.sec,
      hook = S === 2 || S === 4,
      verse = S === 1 || S === 3,
      drums = hook || verse,
      T = t + (s % 2 ? sp * 0.1 : 0); // a little swing
    const root = [36, 32, 39, 31][c],
      ch = [
        [51, 55, 58, 62],
        [48, 51, 55, 60],
        [50, 53, 55, 58],
        [50, 53, 58, 62],
      ][c],
      hz = (m) => this.hz(m),
      wet = [this.duck, this.sR2];
    if (bs === 0) {
      this.pad(ch, t, sp * 32);
      const f = this.padF.frequency;
      f.cancelScheduledValues(t);
      f.setTargetAtTime(hook ? 1900 : verse ? 1050 : 700, t, 1.2);
    }
    if (this.hit && s === 0) {
      this.hit = false;
      this.nz(t, 1.9, 'highpass', 4200, 0.2, [this.bus, this.rev]);
      this.o(hz(24), t, 1.4, 'sine', 0.5, this.sub, { glide: 180, gt: 0.12 });
    }
    if (drums) {
      const K = this.kick[c],
        fill = b === 7 && s > 11;
      if (K.includes(s) && !fill) {
        this.o(46, t, 0.24, 'sine', 0.5, this.bus, { a: 0.002, glide: 165, gt: 0.055 });
        this.nz(t, 0.018, 'highpass', 2500, 0.12, this.bus);
        const g = this.duck.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(0.42, t);
        g.linearRampToValueAtTime(1, t + 0.26);
        const nx = K.find((x) => x > s) ?? 16,
          sl = s === K[K.length - 1] && b % 2;
        this.o(hz(root), t, sp * (nx - s) * 0.96, 'sine', 0.92, this.sub, {
          a: 0.004,
          glide: hz(root + (sl ? 12 : 0.8)),
          gt: sl ? 0.16 : 0.03,
        });
      }
      if (s === 8) {
        this.nz(t, 0.2, 'bandpass', 1750, 0.95, [this.bus, this.sR2], 0.7);
        for (const d of [0.011, 0.023]) this.nz(t + d, 0.05, 'bandpass', 1500, 0.55, this.bus, 0.8);
        this.o(190, t, 0.09, 'triangle', 0.22, this.bus, { glide: 260 });
      }
      const [rb, rn] = this.roll[c],
        beat = s >> 2;
      if (beat === rb && b % 2) {
        if (s % 4 === 0)
          for (let i = 0; i < rn * 2; i++)
            this.nz(
              t + (i * sp * 4) / (rn * 2),
              0.035,
              'highpass',
              8600,
              0.2 + (0.3 * i) / (rn * 2),
              this.bus,
            );
      } else if (s % 2 === 0) this.nz(T, 0.04, 'highpass', 8800, s % 4 ? 0.38 : 0.52, this.bus);
      if (s === 14 && b % 4 === 1) this.nz(T, 0.26, 'highpass', 7600, 0.24, this.bus);
      if (hook && s % 8 === 4 && b % 2 === 0) this.nz(T, 0.06, 'bandpass', 5200, 0.1, wet, 2);
      if (fill) this.nz(t, 0.07, 'bandpass', 1700 + s * 90, 0.3, this.bus, 0.8);
    } else if (S === 5 && b === 7)
      this.nz(t, 0.2, 'bandpass', 500 + s * 340, 0.03 + s * 0.012, [this.bus, this.rev], 1.4);
    for (const [q, m, d] of this.mel[c])
      if (q === bs && (hook || S === 5)) {
        this.hum(hz(m), this.last, T, min(d, 8) * sp * 0.95, hook ? 0.62 : 0.46);
        if (hook && c === 3)
          this.hum(hz(m + ([60, 67, 72].includes(m) ? 3 : 4)), 0, T, min(d, 8) * sp * 0.9, 0.22);
        this.last = hz(m);
      }
    if (!hook)
      for (const [q, m] of this.bell[c])
        if (q === bs)
          for (const [r, v] of [
            [1, 0.15],
            [2.004, 0.075],
            [4.01, 0.028],
          ])
            this.o(hz(m + 12) * r, T, r > 1 ? 0.35 : 0.9, 'sine', v, [this.duck, this.sR, this.sE], {
              a: 0.003,
            });
    if (hook && s % 4 === 2)
      ch.slice(1).forEach((m, i) => this.o(hz(m + 12), T + i * 0.008, 0.16, 'triangle', 0.075, wet));
  }
}

// The driver's own songs. Files stay in this browser (IndexedDB); nothing is uploaded or put in the page.
class Player {
  constructor(ui) {
    this.list = [];
    this.i = 0;
    this.ui = ui;
    this.el = new Audio();
    this.el.preload = 'auto';
    this.bad = 0;
    this.el.onended = () => this.go(1);
    this.el.onplaying = () => {
      this.bad = 0;
      ui();
    };
    this.el.onerror = () => {
      if (!this.want) return;
      this.err = `Can't play ${this.name()}`;
      ui();
      if (++this.bad < this.list.length) this.go(1);
    };
    this.ready = this.load();
  }
  db() {
    return (this._db ??= new Promise((ok, no) => {
      const q = indexedDB.open('rustline-music', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('songs', { autoIncrement: true });
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    }));
  }
  async tx(mode, f) {
    const d = await this.db();
    return new Promise((ok, no) => {
      const t = d.transaction('songs', mode),
        q = f(t.objectStore('songs'));
      t.oncomplete = () => ok(q?.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  }
  async load() {
    try {
      const s = await this.tx('readonly', (o) => o.getAll());
      this.list = s.filter((x) => x?.blob);
    } catch (e) {}
    this.ui();
  }
  name() {
    return this.list[this.i]?.name ?? '';
  }
  async add(files) {
    const f = [...files].filter(
        (f) => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name),
      ),
      was = this.list.length;
    if (!f.length) return 0;
    const s = f.map((b) => ({ name: b.name.replace(/\.[^.]+$/, '').slice(0, 80), blob: b }));
    this.list.push(...s);
    this.i = was;
    this.err = '';
    this.src = null;
    this.kept = true;
    try {
      for (const x of s) await this.tx('readwrite', (o) => o.add(x));
    } catch (e) {
      this.kept = false;
    }
    this.ui();
    return f.length;
  }
  async clear() {
    this.stop();
    this.list = [];
    this.i = 0;
    this.src = null;
    this.err = '';
    try {
      await this.tx('readwrite', (o) => o.clear());
    } catch (e) {}
    this.ui();
  }
  play() {
    this.want = true;
    const s = this.list[this.i];
    if (!s) return;
    if (this.src !== s) {
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(s.blob);
      this.el.src = this.url;
      this.src = s;
    }
    this.el.play().catch(() => {});
  }
  stop() {
    this.want = false;
    this.el.pause();
  }
  go(d) {
    if (!this.list.length) return;
    this.i = (this.i + d + this.list.length) % this.list.length;
    this.src = null;
    this.err = this.bad ? this.err : '';
    if (this.list.length === 1) this.el.currentTime = 0;
    if (this.want) this.play();
    this.ui();
  }
}

export { Score, Player };
