import '../style.css';
import * as THREE from 'three';
import { sin, cos, abs, min, max, floor, round, random, PI, exp, sign, clamp, mix, ss } from './maths';
import {
  head,
  curv,
  roadPos,
  GATE,
  RACE,
  CRASH_IMPACT,
  stepCar,
  LEVEL,
  raceGrid,
  raceAI,
  raceContact,
  slipstream,
  standings,
} from '../sim';
import {
  NL,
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
} from './shaders';
import { dist, signAtlas, inst, BOXSPEC, put, City, lampAt } from './city';
import { carGeo } from './cars';
import { Crowd } from './people';
import { EYE, cockpitGeo, V_INT, F_INT, Dials } from './cockpit';
import { AutoQuality } from './quality';
import { Score, Player } from './soundtrack';
import { makeRivals, clockT } from './rivals';

{
  const $ = (id) => document.getElementById(id),
    V3 = THREE.Vector3,
    canvas = $('c');
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches,
    touch = matchMedia('(pointer:coarse)').matches;
  const fail = (m) => {
    $('mP').textContent = m;
    $('go').textContent = 'Cannot start';
    $('lab').hidden = true;
  };
  let R = null;
  try {
    R = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      depth: false,
    });
  } catch (e) {}
  if (
    !R ||
    !R.capabilities.isWebGL2 ||
    !(R.extensions.get('EXT_color_buffer_float') || R.extensions.get('EXT_color_buffer_half_float'))
  )
    fail(
      'This game needs WebGL 2 with hardware acceleration. Turn on graphics acceleration in your browser settings, or try another browser.',
    );
  else
    (async () => {
      R.autoClear = false;
      R.outputColorSpace = THREE.LinearSRGBColorSpace;
      R.info.autoReset = false;
      const store = {
        get(k, d) {
          try {
            return JSON.parse(localStorage.getItem('rustline.' + k)) ?? d;
          } catch (e) {
            return d;
          }
        },
        set(k, v) {
          try {
            localStorage.setItem('rustline.' + k, JSON.stringify(v));
          } catch (e) {}
        },
      };

      // ---------- render plumbing ----------
      const HF = THREE.HalfFloatType,
        LIN = THREE.LinearFilter,
        fsG = new THREE.PlaneGeometry(2, 2),
        fsC = new THREE.Camera(),
        fsS = new THREE.Scene(),
        fsQ = new THREE.Mesh(fsG);
      fsQ.frustumCulled = false;
      fsS.add(fsQ);
      const rt = (w, h, o = {}) =>
        new THREE.WebGLRenderTarget(max(2, w | 0), max(2, h | 0), {
          type: HF,
          minFilter: LIN,
          magFilter: LIN,
          depthBuffer: false,
          ...o,
        });
      const pass = (m, t) => {
        fsQ.material = m;
        R.setRenderTarget(t);
        R.render(fsS, fsC);
      };
      const fsm = (f, u, d = {}) =>
        new THREE.ShaderMaterial({
          vertexShader: V_FS,
          fragmentShader: f,
          uniforms: u,
          defines: d,
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
        });

      const bakeM = fsm(BAKE, { uMode: { value: 0 } });
      const bake = (mode, w, h, type) => {
        const t = rt(w, h, {
          type,
          wrapS: THREE.RepeatWrapping,
          wrapT: THREE.RepeatWrapping,
          minFilter: THREE.LinearMipmapLinearFilter,
          generateMipmaps: true,
          anisotropy: min(8, R.capabilities.getMaxAnisotropy()),
        });
        bakeM.uniforms.uMode.value = mode;
        pass(bakeM, t);
        return t.texture;
      };
      const U8 = THREE.UnsignedByteType,
        tBr = bake(0, 2048, 1024, HF),
        tBrN = bake(1, 2048, 1024, U8),
        tGr = bake(2, 1024, 1024, U8),
        tGrN = bake(3, 1024, 1024, U8);
      try {
        await Promise.race([
          Promise.all([
            document.fonts.load('700 80px "Chakra Petch"'),
            document.fonts.load('500 16px "Chakra Petch"'),
          ]),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      } catch (e) {}
      const tAt = signAtlas();

      const vec = (n, f) => Array.from({ length: n }, f),
        v4 = () => new THREE.Vector4(),
        v3 = () => new V3();
      const U = {
        uT: { value: 0 },
        uLamp0: { value: 0 },
        uHLi: { value: 1 },
        uFogD: { value: 0.0052 },
        uPBR: { value: 1 },
        uLamp: { value: vec(NL, v4) },
        uLampC: { value: vec(NL, v3) },
        uHLp: { value: v3() },
        uHLd: { value: v3() },
        uFogA: { value: v3() },
        uFogB: { value: v3() },
        uAmb: { value: v3() },
        uRoad: { value: v4() },
        uGr: { value: tGr },
        uGrN: { value: tGrN },
        uPal: { value: vec(4, v3) },
        uUG: { value: new V3(0.05, 0.9, 0.85) },
        uVel: { value: v3() },
        uEnv: { value: null },
        uEnvP: { value: v3() },
        uGI: { value: 1 },
        uSh: { value: vec(7, v4) },
      };
      const mat = (v, f, u = {}, o = {}) =>
        new THREE.ShaderMaterial({
          vertexShader: v,
          fragmentShader: f,
          uniforms: { ...U, ...u },
          blending: THREE.NoBlending,
          ...o,
        });
      const add = {
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      };
      const mBuild = mat(VBOX, F_BUILD, { uBr: { value: tBr }, uBrN: { value: tBrN } }),
        mProp = mat(VBOX, F_PROP),
        mSign = mat(VBOX, F_SIGN, { uAt: { value: tAt } }),
        mCar = mat(V_CAR, F_CAR, {}, { side: THREE.DoubleSide }),
        heroU = { uRelP: { value: v4() }, uCock: { value: 0 }, uRear: { value: null } },
        mHero = mat(V_CAR, F_CAR, heroU, { side: THREE.DoubleSide, defines: { HERO: 1 } }),
        intU = {
          uRel: { value: v3() },
          uRot: { value: v3() },
          uWh: { value: 0 },
          uScr: { value: null },
          uRear: { value: null },
        },
        mInt = mat(V_INT, F_INT, intU, { side: THREE.DoubleSide });
      const SH = U.uSh.value,
        roadU = {
          uRef: { value: null },
          uRes: { value: new THREE.Vector2() },
          uMir: { value: 1 },
          uLine: { value: new THREE.Vector2(-9e3, -9e3) },
        },
        mRoad = mat(V_ROAD, F_ROAD, roadU, { defines: { SHADOW: 1 } });

      const scene = new THREE.Scene(),
        city = new City(mBuild, mProp, mSign);
      scene.matrixWorldAutoUpdate = true;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-PI / 2), mRoad);
      road.frustumCulled = false;
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 16),
        mat(V_SKY, F_SKY, {}, { side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth }),
      );
      sky.frustumCulled = false;
      sky.renderOrder = 9;
      const dyn = inst(city.box, 220, BOXSPEC, mProp);
      const CARSPEC = { iPos: 3, iRot: 3, iCol: 3, iM: 4, iU: 4 },
        NT = 16,
        NVAN = 5;
      const hero = inst(carGeo('hero'), 1, CARSPEC, mHero),
        sedans = inst(carGeo('sedan'), NT - NVAN, CARSPEC, mCar),
        vans = inst(carGeo('van'), NVAN, CARSPEC, mCar),
        rivG = [inst(carGeo('hero'), 3, CARSPEC, mCar), inst(carGeo('gt'), 2, CARSPEC, mCar)],
        carM = [hero, sedans, vans, ...rivG];
      const quadG = new THREE.PlaneGeometry(2, 2),
        NR = touch ? 900 : 1900,
        rain = inst(quadG, NR, { iS: 3 }, mat(V_RAIN, F_RAIN, {}, add));
      for (let i = 0; i < NR * 3; i++) rain.a.iS[i] = random();
      rain.touch();
      rain.renderOrder = 20;
      const NF = 160,
        fx = inst(quadG, NF, { iP: 3, iQ: 3, iC: 4 }, mat(V_FX, F_FX, {}, add));
      fx.renderOrder = 21;
      const crowd = new Crowd(touch ? 70 : 130, U),
        dials = new Dials(),
        cabin = new THREE.Mesh(cockpitGeo(), mInt);
      cabin.frustumCulled = false;
      cabin.visible = false;
      // nearest things first: what they cover is never shaded
      cabin.renderOrder = -3;
      carM.forEach((m) => (m.renderOrder = -2));
      intU.uScr.value = dials.t;
      const rearT = rt(416, 108, { depthBuffer: true }),
        rcam = new THREE.PerspectiveCamera(17, 416 / 108, 0.3, 700);
      intU.uRear.value = heroU.uRear.value = rearT.texture;
      scene.add(city.b, city.p, city.s, dyn, ...carM, road, sky, rain, fx, crowd.m, crowd.b, cabin);
      // Dynamic light probe: two cube maps take turns. One is redrawn a face per frame while everything is lit by the other,
      // so each new probe already contains the last one's bounce light.
      const cubes = [0, 1].map(
          () =>
            new THREE.WebGLCubeRenderTarget(touch ? 128 : 256, {
              type: HF,
              generateMipmaps: true,
              minFilter: THREE.LinearMipmapLinearFilter,
              magFilter: LIN,
            }),
        ),
        cube = new THREE.CubeCamera(0.4, 900, cubes[0]);
      cube.coordinateSystem = R.coordinateSystem;
      cube.updateCoordinateSystem();
      let face = 0,
        wr = 0,
        cubeReady = false;
      U.uEnv.value = cubes[1].texture;
      function drawCube(n) {
        const p = st.camP,
          vis = [...carM, rain, fx, cabin, crowd.b, crowd.m],
          mir = roadU.uMir.value;
        vis.forEach((m) => {
          m.was = m.visible;
          m.visible = false;
        });
        roadU.uMir.value = 0;
        for (let i = 0; i < n; i++) {
          if (!face) {
            cube.position.set(p[0], 1.1, p[1]);
            cube.updateMatrixWorld(true);
          }
          const t = cubes[wr];
          t.texture.generateMipmaps = face === 5;
          R.setRenderTarget(t, face);
          R.clear();
          R.render(scene, cube.children[face]);
          face = (face + 1) % 6;
          if (!face) {
            U.uEnv.value = t.texture;
            U.uEnvP.value.copy(cube.position);
            wr ^= 1;
          }
        }
        vis.forEach((m) => (m.visible = m.was));
        roadU.uMir.value = mir;
        cubeReady = true;
      }

      const cam = new THREE.PerspectiveCamera(62, 1, 0.12, 1400),
        mcam = new THREE.PerspectiveCamera();
      mcam.matrixAutoUpdate = false;
      mcam.matrixWorldAutoUpdate = false;
      const VU = {
        uScene: { value: null },
        uRt: { value: v3() },
        uUp: { value: v3() },
        uFw: { value: v3() },
        uBm: { value: vec(8, v4) },
        uBd: { value: vec(8, v4) },
        uSk: { value: vec(4, v4) },
        uSkD: { value: vec(4, v3) },
        uFr: { value: 0 },
      };
      const mVol = (n) =>
        new THREE.ShaderMaterial({
          vertexShader: V_FS,
          fragmentShader: F_VOL,
          uniforms: { ...U, ...VU },
          defines: { STEPS: n, NB: n < 20 ? 4 : 6 },
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
        });
      const giU = {
          uScene: { value: null },
          uRt: VU.uRt,
          uUp: VU.uUp,
          uFw: VU.uFw,
          uVPx: { value: new THREE.Vector2() },
          uFr: VU.uFr,
        },
        mGI = (n) => fsm(F_GI, giU, { TAPS: n }),
        gibU = { uScene: giU.uScene, uGiT: { value: null }, uVPx: giU.uVPx },
        mGIB = fsm(F_GIB, gibU),
        dU = {
          uA: { value: null },
          uB: { value: null },
          uPx: { value: new THREE.Vector2() },
          uFirst: { value: 0 },
          uVolOn: { value: 1 },
        },
        mDown = fsm(F_DOWN, dU),
        uU = {
          uA: { value: null },
          uB: { value: null },
          uPx: { value: new THREE.Vector2() },
          uK: { value: 0.9 },
        },
        mUp = fsm(F_UP, uU);
      const G = {
          uScene: { value: null },
          uVol: { value: null },
          uBloom: { value: null },
          uPx: { value: new THREE.Vector2() },
          uVPx: { value: new THREE.Vector2() },
          uVolOn: { value: 1 },
          uBloomOn: { value: 1 },
          uGrade: { value: 1 },
          uT: U.uT,
          uHurt: { value: 0 },
          uGI: U.uGI,
          uGiT: { value: null },
          uGPx: { value: new THREE.Vector2() },
          uLens: { value: 1 },
          uGlass: { value: 0 },
          uWipe: { value: calm ? 0 : 1 },
          uAsp: { value: 1 },
          uShut: { value: 0.5 },
          uFoc: { value: v4() },
          uSh: U.uSh,
          uPVP: { value: new THREE.Matrix4() },
          uCamP: { value: v3() },
          uRt: VU.uRt,
          uUp: VU.uUp,
          uFw: VU.uFw,
          uLift: { value: v3() },
          uGam: { value: v3() },
          uGain: { value: v3() },
          uShT: { value: v3() },
          uHiT: { value: v3() },
          uSC: { value: new THREE.Vector2(1, 0) },
        },
        mFinal = fsm(F_FINAL, G);

      const QUAL = {
        low: { px: 0.62e6, msaa: 0, ref: 0.4, vol: 0.33, steps: 16, gi: 0.4, taps: 10 },
        medium: { px: 1.3e6, msaa: 4, ref: 0.5, vol: 0.45, steps: 26, gi: 0.5, taps: 16 },
        high: { px: 2.4e6, msaa: 4, ref: 0.55, vol: 0.45, steps: 32, gi: 0.5, taps: 18 },
      };
      let qMode = store.get('q', 'auto'),
        q = qMode === 'auto' ? (touch ? 'low' : 'medium') : qMode,
        dyns = 1,
        T = {},
        vm = null,
        gm_ = null;
      let auto = new AutoQuality(q);
      function targets() {
        for (const k in T) [].concat(T[k]).forEach((t) => t.dispose());
        const Q = QUAL[q],
          w = innerWidth,
          h = innerHeight,
          pr = min(devicePixelRatio || 1, 2, Math.sqrt(Q.px / (w * h))) * dyns;
        R.setPixelRatio(pr);
        R.setSize(w, h, false);
        const W = max(2, floor(w * pr)),
          H = max(2, floor(h * pr));
        T = {
          main: rt(W, H, { depthBuffer: true, samples: Q.msaa }),
          ref: rt(W * Q.ref, H * Q.ref, {
            depthBuffer: true,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
          }),
          vol: rt(W * Q.vol, H * Q.vol),
          gi: rt(W * Q.gi, H * Q.gi),
          gib: rt(W * Q.gi, H * Q.gi),
          down: [],
          up: [],
        };
        let a = W / 2,
          b = H / 2;
        for (let i = 0; i < 6 && min(a, b) > 4; i++) {
          T.down.push(rt(a, b));
          if (i) T.up.push(rt(a * 2, b * 2));
          a /= 2;
          b /= 2;
        }
        if (!vm || vm.defines.STEPS !== Q.steps) {
          vm?.dispose();
          vm = mVol(Q.steps);
        }
        roadU.uRes.value.set(W, H);
        roadU.uRef.value = T.ref.texture;
        cam.aspect = w / h;
        G.uAsp.value = w / h;
        giU.uVPx.value.set(1 / T.gi.width, 1 / T.gi.height);
        G.uGPx.value.copy(giU.uVPx.value);
        G.uPx.value.set(1 / W, 1 / H);
        if (!gm_ || gm_.defines.TAPS !== Q.taps) {
          gm_?.dispose();
          gm_ = mGI(Q.taps);
        }
      }

      // ---------- effect switches ----------
      const FX = [
          ['Instanced city', 'inst'],
          ['PBR materials', 'pbr'],
          ['Mirror road', 'mir'],
          ['Neon bloom', 'bloom'],
          ['Light beams', 'vol'],
          ['Color grade', 'grade'],
          ['Global light, shadows', 'gi'],
          ['Motion blur, focus', 'lens'],
        ],
        on = { inst: 1, pbr: 1, mir: 1, bloom: 1, vol: 1, grade: 1, gi: 1, lens: 1 };
      $('fx').innerHTML = FX.map(
        ([n, k], i) => `<button id="fx-${k}" aria-pressed="true"><kbd>${i + 1}</kbd>${n}<s></s></button>`,
      ).join('');
      const flip = (k) => {
        on[k] ^= 1;
        $('fx-' + k).setAttribute('aria-pressed', !!on[k]);
      };
      FX.forEach(
        ([, k]) =>
          ($('fx-' + k).onclick = (e) => {
            flip(k);
            if (st.mode === 'play') e.currentTarget.blur();
          }),
      );

      function draw() {
        R.info.reset();
        U.uPBR.value = on.pbr;
        U.uGI.value = on.gi;
        for (const m of [city.b, city.p, city.s, crowd.m, crowd.b])
          m.geometry.instanceCount = on.inst ? m.max : 1;
        const inCar = camMode === 2 && st.mode !== 'menu';
        cabin.visible = false;
        heroU.uCock.value = 0;
        heroU.uRelP.value.w = 0;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        drawCube(cubeReady ? (q === 'low' && (tick ^= 1) ? 0 : 1) : 12);
        if (on.mir) {
          // mirror the camera basis in the plane y=0, flipping "right" to keep it a rotation
          const e = cam.matrixWorld.elements,
            m = mcam.matrixWorld.elements;
          for (let i = 0; i < 16; i++) m[i] = e[i] * (i % 4 === 1 ? -1 : 1);
          for (const i of [0, 1, 2]) m[i] *= -1;
          mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert();
          mcam.projectionMatrix.copy(cam.projectionMatrix);
          mcam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
          road.visible = rain.visible = crowd.b.visible = false;
          R.setRenderTarget(T.ref);
          R.clear();
          R.render(scene, mcam);
          road.visible = rain.visible = crowd.b.visible = true;
        }
        if (inCar && (tick2 = (tick2 + 1) % (q === 'low' ? 3 : 2)) === 0) {
          const m = roadU.uMir.value;
          roadU.uMir.value = 0;
          hero.visible = rain.visible = fx.visible = false;
          rcam.updateMatrixWorld();
          R.setRenderTarget(rearT);
          R.clear();
          R.render(scene, rcam);
          hero.visible = rain.visible = fx.visible = true;
          roadU.uMir.value = m;
        }
        cabin.visible = inCar;
        heroU.uCock.value = inCar ? 1 : 0;
        heroU.uRelP.value.set(
          st.hp[0] - cam.position.x,
          st.hp[1] - cam.position.y,
          st.hp[2] - cam.position.z,
          1,
        );
        intU.uRel.value.copy(heroU.uRelP.value);
        G.uGlass.value = inCar ? 1 : 0;
        fx.visible = !inCar || parts.length > 0;
        roadU.uMir.value = on.mir;
        R.setRenderTarget(T.main);
        R.clear();
        R.render(scene, cam);
        cabin.visible = false;
        {
          const e = cam.matrixWorld.elements,
            t = Math.tan((cam.fov * PI) / 360);
          VU.uRt.value.set(e[0], e[1], e[2]).multiplyScalar(t * cam.aspect);
          VU.uUp.value.set(e[4], e[5], e[6]).multiplyScalar(t);
          VU.uFw.value.set(-e[8], -e[9], -e[10]);
          VU.uScene.value = giU.uScene.value = T.main.texture;
          U_cam(vm);
          if (on.vol) pass(vm, T.vol);
          if (on.gi) {
            pass(gm_, T.gi);
            gibU.uGiT.value = T.gi.texture;
            pass(mGIB, T.gib);
          }
        }
        if (on.bloom) {
          dU.uVolOn.value = on.vol;
          dU.uB.value = T.vol.texture;
          let src = T.main;
          T.down.forEach((t, i) => {
            dU.uFirst.value = i ? 0 : 1;
            dU.uA.value = src.texture;
            dU.uPx.value.set(1 / src.width, 1 / src.height);
            pass(mDown, t);
            src = t;
          });
          for (let i = T.down.length - 2; i >= 0; i--) {
            uU.uA.value = src.texture;
            uU.uB.value = T.down[i].texture;
            uU.uPx.value.set(1 / src.width, 1 / src.height);
            pass(mUp, T.up[i]);
            src = T.up[i];
          }
          G.uBloom.value = src.texture;
        }
        G.uScene.value = T.main.texture;
        G.uVol.value = T.vol.texture;
        G.uVPx.value.set(1 / T.vol.width, 1 / T.vol.height);
        G.uVolOn.value = on.vol;
        G.uBloomOn.value = on.bloom;
        G.uGrade.value = on.grade;
        G.uGiT.value = T.gib.texture;
        G.uLens.value = on.lens;
        G.uCamP.value.copy(cam.position);
        const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
          px = innerHeight ? T.main.height / 1080 : 1;
        if (!pv_ || cam.position.distanceTo(pc_) > 9) {
          pv_ = vp;
          pc_ = cam.position.clone();
        }
        G.uPVP.value.copy(pv_);
        G.uShut.value = calm ? 0 : clamp(0.55 / 60 / max(dtL, 0.004), 0.1, 1.1);
        pv_ = vp;
        pc_.copy(cam.position);
        st.mode === 'menu'
          ? G.uFoc.value.set(9, 70, 6.5 * px, 0)
          : G.uFoc.value.set(55, 330, 2.3 * px, inCar ? 0 : 3 * px);
        pass(mFinal, null);
      }
      let tick = 0,
        tick2 = 1,
        pv_ = null,
        pc_ = new V3(),
        dtL = 1 / 60;
      const U_cam = () => fsC.matrixWorld.setPosition(cam.position.x, cam.position.y, cam.position.z); // gives the pass a true cameraPosition
      fsC.matrixAutoUpdate = false;
      fsC.matrixWorldAutoUpdate = false;

      // ---------- game state ----------
      const st = {
        mode: 'menu',
        s: 0,
        d: -2,
        yaw: 0,
        mv: 0,
        v: 0,
        steer: 0,
        hull: 100,
        boost: 60,
        time: 40,
        score: 0,
        near: 0,
        shake: 0,
        hurt: 0,
        roll: 0,
        pitch: 0,
        spin: 0,
        wear: 0.55,
        gate: 1,
        boosting: false,
        t: 0,
        best: store.get('best', 0),
        gm: 'run',
        cd: 0,
        ft: 0,
        draft: 0,
        camP: [0, 0],
        hp: [0, 0, 0],
        bestR: store.get('race', {}),
      };
      let lvl = store.get('lvl', 'normal');
      if (!LEVEL[lvl]) lvl = 'normal';
      const riv = makeRivals();
      const race = () => st.gm === 'race';
      let camMode = store.get('view', 0),
        cc = null;
      if (![0, 1, 2].includes(camMode)) camMode = 0;
      const VIEWS = ['Chase view', 'Close view', 'Driver view'];
      function setView(i) {
        camMode = i;
        store.set('view', i);
        cc = null;
        $('hud').classList.toggle('drv', i === 2);
        $('bV').textContent = 'View: ' + ['chase', 'close', 'driver'][i];
        if (st.mode === 'play' && $('count').hidden) say(VIEWS[i], 0.9);
      }
      const keys = {},
        pad = { l: 0, r: 0, b: 0, n: 0 };
      const paints = [
        [0.2, 0.22, 0.23],
        [0.3, 0.26, 0.16],
        [0.05, 0.11, 0.15],
        [0.26, 0.05, 0.04],
        [0.32, 0.32, 0.3],
        [0.06, 0.07, 0.075],
        [0.1, 0.16, 0.12],
      ];
      const cars = vec(NT, (_, i) => ({
        i,
        van: i < NVAN,
        s: -999,
        d: 0,
        v: 0,
        yaw: 0,
        vd: 0,
        om: 0,
        col: paints[i % 7],
        wear: 0.25 + random() * 0.6,
        spin: 0,
        hit: 0,
        passed: true,
        brake: 0,
      }));
      const lanes = [-6, -2, 2, 6],
        cells = vec(10, (_, i) => ({ s: 0, d: 0, on: false }));
      let nextCell = 120;
      const flyers = vec(26, () => ({
        d: (random() - 0.5) * 150,
        y: 30 + random() * 62,
        s: random() * 600,
        v: (random() < 0.5 ? -1 : 1) * (16 + random() * 26),
      }));
      function spawn(c, near) {
        for (let k = 0; k < 12; k++) {
          const L = lanes[floor(random() * 4)],
            s = st.s + (near ? 60 + random() * 520 : 380 + random() * 240);
          if (st.s < 200 && L < 0 && s < st.s + 110) continue;
          if (cars.every((o) => o === c || abs(o.d - L) > 2 || abs(o.s - s) > 26)) {
            Object.assign(c, {
              s,
              d: L,
              lane: L,
              v: L < 0 ? 20 + random() * 11 : -(19 + random() * 12),
              yaw: 0,
              vd: 0,
              om: 0,
              hit: 0,
              passed: false,
              brake: 0,
            });
            return;
          }
        }
        c.s = -999;
        c.d = 60;
      }
      function reset() {
        Object.assign(st, {
          s: 0,
          d: -2,
          yaw: 0,
          mv: 0,
          v: 14,
          steer: 0,
          hull: 100,
          boost: 60,
          time: 40,
          score: 0,
          near: 0,
          shake: 0,
          hurt: 0,
          wear: 0.55,
          gate: 1,
          boosting: false,
          cd: 0,
          ft: 0,
          draft: 0,
        });
        cells.forEach((c) => (c.on = false));
        nextCell = 120;
        cc = null;
        cubeReady = false;
        face = 0;
        city.reset(race());
        crowd.reset(st.gm === 'race' ? 11 : 0, race());
        count(-1);
        sayT = 0;
        $('say').classList.remove('on');
        if (race()) {
          raceGrid(riv, st, random);
          cars.forEach((c) => {
            c.s = -999;
            c.d = 60;
          });
          roadU.uLine.value.set(52, RACE);
          st.boost = 40;
        } else {
          cars.forEach((c) => spawn(c, true));
          roadU.uLine.value.set(-9e3, -9e3);
        }
      }

      // start lights: one lamp per second, then all green
      let goT = 0;
      function count(n) {
        const e = $('count');
        e.hidden = n < 0;
        if (n < 0) return;
        e.className = n ? '' : 'go';
        $('num').textContent = n === 4 ? 'Get ready' : n || 'GO!';
        $('num').className = n === 4 ? 'rdy' : '';
        [...$('lamps').children].forEach(
          (l, i) => (l.className = n === 0 ? 'g' : n < 4 && i <= 3 - n ? 'r' : ''),
        );
        const b = $('num');
        b.style.animation = 'none';
        void b.offsetWidth;
        b.style.animation = '';
        goT = n ? 0 : 1.1;
      }
      let sayT = 0;
      const say = (t, d = 1.5) => {
        $('say').textContent = t;
        $('say').classList.add('on');
        sayT = d;
      };
      // sparks and flames
      const parts = [];
      const spark = (p, v, life, col, w) => {
        if (parts.length < NF - 4) parts.push({ p: [...p], v: [...v], l: life, L: life, col, w });
      };
      const burst = (p, n, pow, dir) => {
        for (let i = 0; i < n; i++)
          spark(
            [p[0], p[1] + random() * 0.5, p[2]],
            [(random() - 0.5) * pow + dir[0], random() * pow * 0.5, (random() - 0.5) * pow + dir[1]],
            0.25 + random() * 0.5,
            random() < 0.7 ? [9, 3.4, 0.7] : [4, 8, 9],
            0.018,
          );
      };

      function damage(x) {
        st.hull = max(0, st.hull - x);
        st.wear = min(1, 0.55 + (100 - st.hull) * 0.0042);
        st.hurt = min(1, st.hurt + x * 0.035);
        st.shake = min(1, st.shake + x * 0.05);
      }
      function step(dt) {
        const S = st,
          play = S.mode === 'play';
        S.t += dt;
        U.uT.value = S.t % 4000;
        let inS = 0,
          gas = 1,
          brk = 0,
          hb = 0,
          bo = 0;
        const held = race() && S.cd > 0;
        if (held && play) {
          const b = Math.ceil(S.cd);
          S.cd -= dt;
          const n = Math.ceil(S.cd);
          if (n !== b && n < 5) {
            count(n);
            if (n < 4) sfx(n > 0 ? 'beep' : 'go');
            if (n === 0) A.score?.drop();
          }
        }
        if (play) {
          inS =
            (keys.ArrowRight || keys.KeyD || pad.r ? 1 : 0) - (keys.ArrowLeft || keys.KeyA || pad.l ? 1 : 0);
          gas = keys.ArrowUp || keys.KeyW || touch ? 1 : 0;
          brk = keys.ArrowDown || keys.KeyS || pad.b ? 1 : 0;
          hb = keys.Space ? 1 : 0;
          bo = keys.ShiftLeft || keys.ShiftRight || pad.n ? 1 : 0;
          if (brk) gas = 0;
        } else if (S.mode === 'menu') {
          // autopilot behind the menu
          let tgt = -2;
          for (const c of cars)
            if (c.s > S.s - 4 && c.s < S.s + 45 && abs(c.d - S.d) < 2.4 && c.lane < 0)
              tgt = c.d < -4 ? -2 : -6;
          inS = clamp((tgt - S.d) * 0.16 - S.yaw * 3.2, -1, 1);
          gas = S.v < 27 ? 1 : 0;
        } else {
          gas = 0;
          brk = 0.5;
        }
        if (held) gas = bo = 0;
        // the same function the training environment uses
        const { progress: vs, wall } = stepCar(
          S,
          { steer: inS, throttle: !!gas, brake: brk, handbrake: !!hb, boost: !!bo && play },
          dt,
          { boostTopSpeed: race() ? 80 : 86, held, selfCentre: !play },
        );
        S.roll += (-S.steer * S.v * 0.0011 - S.roll) * min(1, dt * 7);
        S.pitch +=
          ((brk ? -0.022 : 0) + (gas ? 0.01 : 0) + (S.boosting ? 0.018 : 0) - S.pitch) * min(1, dt * 6);
        // barriers
        if (wall) {
          const [x, z, a] = roadPos(S.s, wall.side * 8.35),
            crash = wall.impact > CRASH_IMPACT;
          if (crash) {
            if (play) damage(wall.impact * 0.85);
            sfx('hit', min(1, wall.impact / 12));
          }
          burst([x, 0.45, z], crash ? 14 : 2, 5, [sin(a) * S.v * 0.55, -cos(a) * S.v * 0.55]);
        }
        if (race()) {
          raceAI(riv, S, dt, lvl, !play, random);
          raceContact(riv, S, (kind, rel, b) => {
            const [x, z, a] = roadPos((S.s + b.s) / 2, (S.d + b.d) / 2);
            if (rel > 1.2) {
              burst([x, 0.5, z], min(26, (4 + rel * 2) | 0), 6, [sin(a) * S.v * 0.8, -cos(a) * S.v * 0.8]);
              sfx('hit', min(0.8, 0.15 + rel * 0.05));
              if (play) damage(min(12, rel * (kind === 'end' ? 0.5 : 0.22)));
              S.shake = min(1, S.shake + rel * 0.03);
            } else if (random() < 0.3) burst([x, 0.4, z], 1, 4, [sin(a) * S.v * 0.8, -cos(a) * S.v * 0.8]);
          });
          if (slipstream(riv, S, dt, play) > 0.1 && play && sayT <= 0 && S.boost < 100)
            say('Slipstream', 0.5);
        }
        // traffic
        for (const c of race() ? [] : cars) {
          if (c.s < S.s - 45 || c.s > S.s + 680 || c.d === 60) spawn(c, false);
          if (!c.hit) {
            c.brake = 0;
            for (const o of cars)
              if (
                o !== c &&
                abs(o.d - c.d) < 2.2 &&
                (o.s - c.s) * sign(c.v) > 0 &&
                abs(o.s - c.s) < 14 &&
                abs(o.v) < abs(c.v)
              ) {
                c.v += (o.v - c.v) * min(1, dt * 3);
                c.brake = 1;
              }
            if (
              c.lane < 0 &&
              S.s > c.s - 26 &&
              S.s > c.s &&
              S.s - c.s < 14 &&
              abs(S.d - c.d) < 2 &&
              S.v < c.v
            ) {
              c.v += (S.v - c.v) * min(1, dt * 3);
              c.brake = 1;
            }
            c.d += (c.lane - c.d) * dt;
          } else {
            c.v *= exp(-dt * 1.1);
            c.d += c.vd * dt;
            c.vd *= exp(-dt * 1.4);
            c.yaw += c.om * dt;
            c.om *= exp(-dt * 1.6);
            if (abs(c.d) > 7.2) {
              c.d = sign(c.d) * 7.2;
              c.vd *= -0.4;
            }
          }
          c.s += c.v * dt * cos(head(c.s));
          c.spin -= (abs(c.v) / 0.36) * dt;
          const ds = c.s - S.s,
            dd = c.d - S.d;
          if (abs(ds) < 4.5 && abs(dd) < 1.95 && !c.hit) {
            const rel = abs(S.v - c.v);
            c.hit = 1;
            c.passed = true;
            c.vd = sign(dd || 1) * (3 + rel * 0.12);
            c.om = (random() - 0.5) * rel * 0.16;
            const sv = S.v;
            S.v = max(4, S.v * (c.v < 0 ? 0.35 : 0.62));
            c.v = c.v < 0 ? c.v * 0.1 + sv * 0.25 : max(c.v, sv * 0.9) + 2;
            if (play) damage(5 + rel * 0.27);
            const [x, z, a] = roadPos(S.s + 2.3 * sign(ds || 1), S.d + dd * 0.4);
            burst([x, 0.6, z], 46, 9, [sin(a) * sv * 0.4, -cos(a) * sv * 0.4]);
            sfx('hit', 1);
            if (play) say('Crunch', 0.8);
          } else if (!c.passed && ds < 0) {
            c.passed = true;
            if (play && abs(dd) < 3.05 && abs(S.v - c.v) > 9) {
              const onc = c.v < 0;
              S.near++;
              S.boost = min(100, S.boost + (onc ? 20 : 12));
              S.score += onc ? 300 : 150;
              say(onc ? 'Oncoming +300' : 'Close pass +150', 0.9);
              sfx('near');
            }
          }
        }
        // cells
        if (S.s + 260 > nextCell) {
          const L = lanes[floor(random() * 4)],
            n = 4;
          for (let i = 0; i < n; i++) {
            const c = cells.find((c) => !c.on || c.s < S.s - 10);
            if (c) Object.assign(c, { s: nextCell + i * 11, d: L + (i - 1.5) * 0.35, on: true });
          }
          nextCell += 150 + random() * 130;
        }
        if (race())
          for (const r of riv)
            for (const c of cells)
              if (c.on && abs(c.s - r.s) < 2.6 && abs(c.d - r.d) < 1.5) {
                c.on = false;
                r.bt = min(r.bt, 1);
              }
        for (const c of cells)
          if (c.on && abs(c.s - S.s) < 2.8 && abs(c.d - S.d) < 1.6) {
            c.on = false;
            if (play) {
              S.score += 50;
              S.boost = min(100, S.boost + 5);
              sfx('cell');
            }
          }
        if (play && race()) {
          if (!held) S.time += dt;
          if (S.s >= S.gate * GATE && S.s < RACE) {
            S.gate++;
            say(dist(S.s + 2).name, 1.6);
            sfx('gate');
          }
          if (S.hull <= 0) {
            S.hull = 45;
            S.v *= 0.15;
            S.wear = 1;
            say('Wrecked. Limping on', 1.8);
          }
          if (S.s >= RACE) {
            S.ft = S.time - (S.s - RACE) / max(S.v, 1);
            finish();
          }
        } else if (S.mode === 'over' && race()) S.time += dt;
        if (play && !race()) {
          S.score += vs * dt;
          S.time -= dt;
          if (S.s >= S.gate * GATE) {
            const add = max(13, 20 - S.gate);
            S.gate++;
            S.time += add;
            S.score += 500;
            S.hull = min(100, S.hull + 12);
            S.wear = min(1, 0.55 + (100 - S.hull) * 0.0042);
            say(`${dist(S.s + 2).name}, +${add} s`, 2.2);
            sfx('gate');
          }
          if (S.hull <= 0) over('Totalled');
          else if (S.time <= 0) {
            S.time = 0;
            over('Out of time');
          }
        }
        S.shake *= exp(-dt * 3.2);
        S.hurt *= exp(-dt * 2.2);
        for (let i = parts.length; i--;) {
          const p = parts[i];
          p.l -= dt;
          if (p.l <= 0) {
            parts.splice(i, 1);
            continue;
          }
          p.v[1] -= 14 * dt;
          for (let j = 0; j < 3; j++) p.p[j] += p.v[j] * dt;
          if (p.p[1] < 0.03) {
            p.p[1] = 0.03;
            p.v[1] *= -0.45;
          }
        }
        flyers.forEach((f) => {
          f.s += f.v * dt;
          const r = f.s - S.s;
          if (r > 620) f.s -= 640;
          if (r < -20) f.s += 640;
        });
        crowd.update(S, dt, race());
        if (goT > 0 && (goT -= dt) <= 0) count(-1);
        if (sayT > 0 && (sayT -= dt) <= 0) $('say').classList.remove('on');
      }

      // ---------- write state into instance buffers and uniforms ----------
      const lerp3 = (v, a, k) => {
        v.x += (a[0] - v.x) * k;
        v.y += (a[1] - v.y) * k;
        v.z += (a[2] - v.z) * k;
      };
      let first = true;
      const setCar = (m, i, x, y, z, yaw, pi, ro, col, M, Ug = [0, 0, 0], sp = 0) => {
        m.a.iU.set([...Ug, sp], i * 4);
        m.a.iPos.set([x, y, z], i * 3);
        m.a.iRot.set([yaw, pi, ro], i * 3);
        m.a.iCol.set(col, i * 3);
        m.a.iM.set(M, i * 4);
      };
      function sync(dt) {
        const S = st,
          D = dist(S.s),
          k = first ? 1 : 1 - exp(-dt * 1.6);
        lerp3(U.uFogA.value, D.fogA, k);
        lerp3(U.uFogB.value, D.fogB, k);
        lerp3(U.uAmb.value, D.amb, k);
        D.pal.forEach((c, i) => lerp3(U.uPal.value[i], c, k));
        for (const [a, b] of [
          ['uLift', 'lift'],
          ['uGam', 'gam'],
          ['uGain', 'gain'],
          ['uShT', 'sh'],
          ['uHiT', 'hi'],
        ])
          lerp3(G[a].value, D[b], k);
        G.uSC.value.set(mix(G.uSC.value.x, D.sc[0], k), mix(G.uSC.value.y, D.sc[1], k));
        first = false;
        city.update(S.s);
        const k0 = floor(S.s / SP) - 3;
        U.uLamp0.value = k0;
        for (let i = 0; i < NL; i++) {
          const l = lampAt(k0 + i),
            f = ss(NL - 1, NL - 6, i);
          U.uLamp.value[i].set(...l.p, 1);
          U.uLampC.value[i].set(l.c[0] * f, l.c[1] * f, l.c[2] * f);
        }
        const [x, z, a] = roadPos(S.s, S.d),
          yaw = a + S.yaw,
          [rx, rz] = roadPos(S.s, 0);
        U.uRoad.value.set(rx, rz, cos(a), sin(a));
        const fw = [sin(yaw), -cos(yaw)],
          rt_ = [cos(yaw), sin(yaw)],
          bob = S.v > 3 && !calm ? sin(S.t * 31) * 0.004 : 0;
        setCar(
          hero,
          0,
          x,
          bob,
          z,
          yaw,
          S.pitch,
          S.roll,
          [0.016, 0.115, 0.15],
          [
            S.wear,
            keys.ArrowDown || keys.KeyS || keys.Space || pad.b || S.mode === 'over' ? 1 : 0,
            S.spin % (2 * PI),
            S.steer * 0.38,
          ],
          [0.05, 0.62, 0.58],
          S.v,
        );
        hero.touch();
        S.camP = [x, z];
        S.hp = [x, bob, z];
        SH[0].set(x, z, cos(yaw), sin(yaw));
        U.uHLp.value.set(x + fw[0] * 2.2, 0.62, z + fw[1] * 2.2);
        U.uHLd.value.set(fw[0], -0.045, fw[1]).normalize();
        U.uVel.value.set(fw[0] * S.v, 0, fw[1] * S.v);
        const others = race() ? riv : cars;
        sedans.visible = vans.visible = !race();
        rivG.forEach((m) => (m.visible = race()));
        if (race()) {
          const n = [0, 0];
          for (const c of riv) {
            const [cx, cz, ca] = roadPos(c.s, c.d);
            c.w = [cx, cz, ca + c.yaw];
            setCar(
              rivG[c.geo],
              n[c.geo]++,
              cx,
              bob,
              cz,
              c.w[2],
              c.brake ? -0.015 : 0.006,
              -c.lv * 0.006,
              c.col,
              [c.wear, c.brake, c.spin % (2 * PI), c.steer],
              c.ug,
              c.v,
            );
          }
          rivG.forEach((m) => m.touch());
        }
        const near = [...others].sort((p, q) => abs(p.s - S.s - 8) - abs(q.s - S.s - 8));
        let iv = 0,
          is = 0;
        if (!race())
          for (const c of cars) {
            const [cx, cz, ca] = roadPos(c.s, c.d),
              y = ca + c.yaw + (c.lane > 0 ? PI : 0);
            c.w = [cx, cz, y];
            setCar(
              c.van ? vans : sedans,
              c.van ? iv++ : is++,
              cx,
              0,
              cz,
              y,
              0,
              0,
              c.col,
              [c.wear, c.brake, c.spin % (2 * PI), 0],
              [0, 0, 0],
              c.v,
            );
          }
        sedans.touch();
        vans.touch();
        for (let i = 0; i < 6; i++) {
          const w = near[i]?.w;
          w ? SH[i + 1].set(w[0], w[1], cos(w[2]), sin(w[2])) : SH[i + 1].set(0, 1e4, 1, 0);
        }
        for (let i = 0; i < 2; i++) {
          const e = i ? 1 : -1;
          VU.uBm.value[i].set(
            x + fw[0] * 2.15 + rt_[0] * e * 0.62,
            0.5,
            z + fw[1] * 2.15 + rt_[1] * e * 0.62,
            2.1,
          );
          VU.uBd.value[i].set(fw[0], -0.012, fw[1], 0.12);
        }
        const lit_ = others
          .filter((c) => c.s > S.s - 20 && c.s < S.s + 140 && !(c.hit && abs(c.v) < 3))
          .sort((p, q) => (p.lane < 0) - (q.lane < 0) || p.s - q.s);
        for (let i = 2; i < 8; i++) {
          const c = lit_[i - 2];
          if (!c) {
            VU.uBm.value[i].set(0, -50, 0, 0);
            VU.uBd.value[i].set(0, 1, 0, 0.1);
            continue;
          }
          const f = [sin(c.w[2]), -cos(c.w[2])];
          VU.uBm.value[i].set(c.w[0] + f[0] * 2.2, 0.6, c.w[1] + f[1] * 2.2, c.lane > 0 ? 3 : 1.6);
          VU.uBd.value[i].set(f[0], -0.01, f[1], 0.17);
        }
        for (let i = 0; i < 4; i++) {
          const s = (floor(S.s / 420) + i * 0.75 + 0.6) * 420,
            e = i & 1 ? 1 : -1,
            [sx, sz] = roadPos(s, e * (62 + i * 13)),
            t = S.t * 0.16 * (calm ? 0 : 1) + i * 2.1;
          VU.uSk.value[i].set(sx, 70, sz, 1);
          VU.uSkD.value[i].set(sin(t) * 0.34 - e * 0.12, 1, cos(t * 0.8) * 0.34).normalize();
        }
        // moving boxes: cells, flyers
        let n = 0;
        for (const c of cells) {
          if (!c.on || c.s > S.s + 300) continue;
          const [cx, cz, ca] = roadPos(c.s, c.d),
            t = S.t * 3 + c.s;
          put(dyn, n++, [cx, 0.55 + sin(t) * 0.08, cz, t * 0.7], [0.1, 0.62, 0.42, 1], [0.25, 1, 0.55, 6]);
          put(
            dyn,
            n++,
            [cx, 0.62 + sin(t) * 0.08, cz, t * 0.7 + PI / 2],
            [0.1, 0.48, 0.42, 1],
            [1, 0.95, 0.3, 5],
          );
        }
        for (const f of flyers) {
          const [fx_, fz, fa] = roadPos(f.s, f.d),
            y = fa + (f.v < 0 ? PI : 0),
            g = [sin(y), -cos(y)];
          put(dyn, n++, [fx_, f.y, fz, y], [2, 0.7, 4.4, 0], [0.05, 0.055, 0.06, 0]);
          put(
            dyn,
            n++,
            [fx_ + g[0] * 2.2, f.y + 0.2, fz + g[1] * 2.2, y],
            [1.7, 0.16, 0.1, 1],
            [0.8, 0.95, 1, 14],
          );
          put(
            dyn,
            n++,
            [fx_ - g[0] * 2.2, f.y + 0.3, fz - g[1] * 2.2, y],
            [1.8, 0.14, 0.1, 1],
            [1, 0.05, 0.08, 12],
          );
          put(dyn, n++, [fx_, f.y - 0.12, fz, y], [1.4, 0.08, 2.6, 1], [...D.pal[1], 6]);
        }
        if (race() && S.s < 170) {
          const [gx, gz, ga] = roadPos(56, 0),
            c = cos(ga),
            s_ = sin(ga),
            N = Math.ceil(S.cd),
            b = (d, y, w, h, l, m, col, e) =>
              put(dyn, n++, [gx + c * d, y, gz + s_ * d, ga], [w, h, l, m], [...col, e]),
            st_ = [0.1, 0.105, 0.11];
          b(-8.9, 0, 0.45, 7.9, 0.45, 2, st_, 0);
          b(8.9, 0, 0.45, 7.9, 0.45, 2, st_, 0);
          b(0, 7.6, 18.2, 0.35, 0.45, 2, st_, 0);
          b(0, 5.55, 7.4, 2.0, 0.35, 0, [0.02, 0.021, 0.024], 0);
          for (let i = 0; i < 3; i++) {
            const go = S.cd <= 0,
              r = !go && N <= 3 - i,
              p = (i - 1) * 2.3,
              z = 0.22,
              q = [gx + c * p - s_ * z, 0, gz + s_ * p + c * z];
            put(
              dyn,
              n++,
              [q[0], 5.85, q[2], ga],
              [1.45, 1.4, 0.1, 1],
              [...(go ? [0.08, 1, 0.3] : r ? [1, 0.03, 0.02] : [0.1, 0.012, 0.01]), go || r ? 9 : 0.5],
            );
          }
        }
        dyn.geometry.instanceCount = n;
        dyn.touch();
        // streaks
        let m = 0;
        const F = fx.a,
          line = (p, q, c, w) => {
            if (m >= NF) return;
            F.iP.set(p, m * 3);
            F.iQ.set(q, m * 3);
            F.iC.set([...c, w], m * 4);
            m++;
          };
        for (const p of parts) {
          const t = p.l / p.L;
          line(
            p.p,
            [p.p[0] - p.v[0] * 0.035, p.p[1] - p.v[1] * 0.035, p.p[2] - p.v[2] * 0.035],
            p.col.map((c) => c * t),
            p.w,
          );
        }
        // mist off the wet road behind every fast car
        if (!calm)
          for (const c of [{ s: S.s, v: S.v, w: [x, z, yaw] }, ...near]) {
            const v = abs(c.v),
              ds = c.s - S.s;
            if (v < 16 || ds < -6 || ds > 95 || m > NF - 14) continue;
            const y = c.w[2],
              f = [sin(y), -cos(y)],
              q = [cos(y), sin(y)],
              A = ss(16, 60, v) * (ds ? 1 : 0.35);
            for (const e of [-1, 1])
              for (let i = 0; i < 2; i++) {
                const L = (2 + v * 0.055) * (0.8 + random() * 0.4),
                  o = e * (0.8 + random() * 0.12),
                  h = 0.22 + i * 0.2,
                  bx = c.w[0] - f[0] * 1.9 + q[0] * o,
                  bz = c.w[1] - f[1] * 1.9 + q[1] * o,
                  k = (0.05 + random() * 0.03) * A;
                line(
                  [bx, h, bz],
                  [bx - f[0] * L + (random() - 0.5) * 0.3, h + 0.35 + i * 0.35, bz - f[1] * L],
                  [k, k * 1.05, k * 1.12],
                  0.26 + i * 0.22,
                );
              }
          }
        if (S.boosting)
          for (const e of [-1, 1]) {
            const L = 1.1 + random() * 0.7,
              q = [x - fw[0] * 2.35 + rt_[0] * e * 0.53, 0.29, z - fw[1] * 2.35 + rt_[1] * e * 0.53],
              r = [q[0] - fw[0] * L, 0.32, q[2] - fw[1] * L];
            line(q, r, [1.6, 3.2, 7], 0.07);
            line(q, [mix(q[0], r[0], 0.6), 0.31, mix(q[2], r[2], 0.6)], [8, 8.5, 9], 0.03);
          }
        fx.geometry.instanceCount = max(1, m);
        if (!m) F.iC.fill(0, 0, 4);
        fx.touch();
        // camera
        const want =
          S.mode === 'menu' ? a + sin(S.t * 0.11) * 0.5 - 0.42 : a + S.yaw * 0.62 + (S.mv - S.yaw) * 0.35;
        if (!cc) cc = { y: want, f: 62 };
        cc.y += (want - cc.y) * min(1, dt * (S.mode === 'menu' ? 2 : 6.5));
        const drv = camMode === 2 && S.mode !== 'menu',
          M =
            S.mode === 'menu'
              ? [5.4, 1.25, 0.75, 5]
              : [
                  [6.3, 2.15, 0.95, 9],
                  [4.7, 1.15, 0.8, 7],
                ][camMode] || [6.3, 2.15, 0.95, 9],
          g = [sin(cc.y), -cos(cc.y)],
          sk = calm ? 0 : S.shake * 0.16 + (S.boosting ? 0.012 : 0),
          j = () => (random() - 0.5) * sk;
        const back = M[0] + (S.mode === 'play' && camMode < 2 ? S.v * 0.012 : 0);
        cam.position.set(x - g[0] * back + j(), M[1] + j(), z - g[1] * back + j());
        const l =
          S.mode === 'menu'
            ? [x + fw[0] * 3 - rt_[0] * 1.6, M[2], z + fw[1] * 3 - rt_[1] * 1.6]
            : [x + g[0] * M[3], M[2], z + g[1] * M[3]];
        cam.up.set(sin(S.roll * (calm ? 0 : 0.8)) * cos(a), 1, 0);
        cam.lookAt(...l);
        if (drv) {
          // seated: the eye is bolted to the car, the head leans and looks into the bend
          const cr = cos(S.roll),
            sr = sin(S.roll),
            cp = cos(S.pitch),
            sp = sin(S.pitch),
            cy = cos(yaw),
            sy = sin(yaw),
            lean = calm ? 0 : -S.steer * S.v * 0.00045,
            jig = calm ? 0 : S.v * 0.00003 + S.shake * 0.02,
            loc = ([lx, ly, lz]) => {
              [ly, lz] = [cp * ly - sp * lz, sp * ly + cp * lz];
              [lx, ly] = [cr * lx - sr * ly, sr * lx + cr * ly];
              return [cy * lx - sy * lz, ly, sy * lx + cy * lz];
            },
            e = loc([EYE[0] + lean, EYE[1] + sin(S.t * 37) * jig, EYE[2] + (S.boosting ? 0.012 : 0)]);
          cam.position.set(x + e[0], bob + e[1], z + e[2]);
          S.look =
            (S.look || 0) +
            (clamp(curv(S.s + S.v * 0.5) * 14, -0.16, 0.16) + S.steer * 0.07 - (S.look || 0)) *
              min(1, dt * 4);
          const lk = S.look,
            f = loc([sin(lk), -0.085, -cos(lk)]),
            u = loc([0, 1, 0]);
          cam.up.set(u[0], u[1], u[2]);
          cam.lookAt(cam.position.x + f[0], cam.position.y + f[1], cam.position.z + f[2]);
          intU.uRot.value.set(yaw, S.pitch, S.roll);
          intU.uWh.value = -clamp(S.steer * 0.85 + curv(S.s) * 28 * min(1, S.v / 20), -1.1, 1.1);
          const b = loc([0, 1.12, 1.9]);
          rcam.position.set(x + b[0], b[1], z + b[2]);
          rcam.up.set(0, 1, 0);
          rcam.lookAt(x + b[0] - fw[0] * 20, 0.55, z + b[2] - fw[1] * 20);
          dials.update(S, { others, race: race(), place: race() ? place() + 1 : 0 }, dt);
        }
        const nr = drv ? 0.09 : 0.12;
        if (cam.near !== nr) cam.near = nr;
        const pf = innerWidth / innerHeight < 1 ? 14 : 0,
          wf =
            S.mode === 'menu'
              ? 52
              : drv
                ? 61 + S.v * 0.07 + (S.boosting ? 4 : 0)
                : 60 + S.v * 0.17 + (S.boosting ? 9 : 0);
        cc.f += (wf - cc.f) * min(1, dt * 3);
        cam.fov = cc.f + pf;
        road.position.set(cam.position.x, 0, cam.position.z);
        G.uHurt.value = S.hurt;
        VU.uFr.value = calm ? 0 : floor(S.t * 60) % 32;
      }

      // ---------- sound: everything synthesised ----------
      let AC = null,
        A = {},
        sound = store.get('snd', true);
      function audio() {
        if (AC) {
          AC.resume();
          return;
        }
        try {
          AC = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
          return;
        }
        const lim = AC.createDynamicsCompressor(),
          mas = AC.createGain(),
          out = (A.out = AC.createGain());
        lim.threshold.value = -4;
        lim.ratio.value = 14;
        lim.knee.value = 3;
        lim.attack.value = 0.003;
        lim.release.value = 0.12;
        mas.gain.value = 0.5;
        mas.connect(lim).connect(AC.destination);
        out.gain.value = 0;
        out.connect(mas);
        const g = (v) => {
          const n = AC.createGain();
          n.gain.value = v;
          return n;
        };
        const nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate),
          d = nb.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
        A.noise = nb;
        A.lp = AC.createBiquadFilter();
        A.lp.type = 'lowpass';
        A.lp.Q.value = 3;
        A.eg = g(0.1);
        A.lp.connect(A.eg).connect(out);
        A.osc = [1, 1.007, 0.5].map((m, i) => {
          const o = AC.createOscillator();
          o.type = i < 2 ? 'sawtooth' : 'square';
          o.connect(A.lp);
          o.start();
          return [o, m];
        });
        const loop = (f, q, v, t = 'bandpass') => {
          const s = AC.createBufferSource();
          s.buffer = nb;
          s.loop = true;
          const b = AC.createBiquadFilter();
          b.type = t;
          b.frequency.value = f;
          b.Q.value = q;
          const n = g(v);
          s.connect(b).connect(n).connect(out);
          s.start();
          return n;
        };
        loop(5200, 0.4, 0.035);
        A.wind = loop(700, 0.5, 0);
        A.mus = g(0);
        A.mus.connect(mas);
        A.mine = g(0);
        A.mine.connect(mas);
        A.score = new Score(AC, A.mus);
        try {
          AC.createMediaElementSource(songs.el).connect(A.mine);
        } catch (e) {}
        levels();
      }
      // soundtrack choice: built-in, the driver's own files, or none
      let mus = store.get('mus', 'built'),
        mvol = store.get('mvol', 70),
        svol = store.get('svol', 70),
        mlast = mus === 'off' ? 'built' : mus;
      if (!['built', 'mine', 'off'].includes(mus)) mus = 'built';
      const songs = new Player(() => musUI());
      function levels() {
        if (!AC) return;
        const t = AC.currentTime,
          v = (mvol / 100) ** 1.6 * 1.9,
          own = mus === 'mine' && songs.list.length > 0;
        A.mus.gain.setTargetAtTime(mus === 'built' || (mus === 'mine' && !own) ? v * 0.62 : 0, t, 0.12);
        A.mine.gain.setTargetAtTime(own ? v * 0.62 : 0, t, 0.12);
        A.out.gain.setTargetAtTime(sound ? (svol / 100) ** 1.6 * 1.77 : 0, t, 0.05);
        own && mvol > 0 && !document.hidden ? songs.play() : songs.stop();
      }
      function volUI() {
        for (const [k, v, on] of [
          ['mus', mvol, mus !== 'off'],
          ['snd', svol, sound],
        ]) {
          for (const e of document.querySelectorAll(`input[data-v=${k}]`)) {
            e.value = v;
            e.classList.toggle('off', !on);
          }
          for (const e of document.querySelectorAll(`button[data-m=${k}]`)) {
            e.setAttribute('aria-pressed', on);
            e.querySelector('em').textContent = on && v ? v : 'off';
          }
        }
      }
      function toggle(k) {
        audio();
        if (k === 'mus') {
          const on = mus === 'off' || !mvol;
          if (on && !mvol) {
            mvol = 70;
            store.set('mvol', 70);
          }
          setMus(on ? mlast : 'off');
        } else {
          sound = !(sound && svol);
          if (sound && !svol) svol = 70;
          store.set('snd', sound);
          store.set('svol', svol);
          volUI();
          levels();
        }
        if (st.mode === 'play' && $('count').hidden)
          say(k === 'mus' ? `Music ${mus === 'off' ? 'off' : 'on'}` : `Sound ${sound ? 'on' : 'off'}`, 0.9);
      }
      function setVol(k, v) {
        audio();
        if (k === 'mus') {
          mvol = v;
          store.set('mvol', v);
          if (mus === 'off' && v) setMus(mlast);
        } else {
          svol = v;
          store.set('svol', v);
          if (!sound && v) {
            sound = true;
            store.set('snd', true);
          }
        }
        volUI();
        levels();
      }
      for (const e of document.querySelectorAll('input[data-v]')) {
        e.oninput = () => setVol(e.dataset.v, +e.value);
        e.onchange = () => {
          if (e.dataset.v === 'snd' && st.mode !== 'play') sfx('cell');
        };
        e.onpointerup = () => {
          if (st.mode === 'play') e.blur();
        };
      }
      for (const e of document.querySelectorAll('button[data-m]'))
        e.onclick = () => {
          toggle(e.dataset.m);
          if (st.mode === 'play') e.blur();
        };
      function musUI() {
        volUI();
        for (const b of $('music').querySelectorAll('button'))
          b.setAttribute('aria-pressed', b.value === mus);
        $('mine').hidden = mus !== 'mine';
        const n = songs.list.length;
        $('trk').textContent =
          (songs.err ? songs.err.replace(/\.$/, '') + '. ' : '') +
          (n
            ? `${songs.i + 1} of ${n}: ${songs.name()}` +
              (songs.kept === false ? ' (will be gone after a reload)' : '')
            : 'No songs yet. The built-in track plays until you add some.');
        $('nx').hidden = $('clr').hidden = !n;
      }
      function setMus(m) {
        mus = m;
        if (m !== 'off') mlast = m;
        store.set('mus', m);
        musUI();
        levels();
      }
      $('music').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        audio();
        setMus(b.value);
        if (b.value === 'mine' && !songs.list.length) $('files').click();
      };
      const addSongs = async (f) => {
        const n = await songs.add(f);
        if (n) {
          audio();
          setMus('mine');
        } else {
          songs.err = 'Those are not audio files. Try MP3, M4A, WAV or FLAC.';
          musUI();
        }
      };
      $('files').onchange = (e) => {
        const f = [...e.target.files];
        e.target.value = '';
        if (f.length) addSongs(f);
      };
      addEventListener('dragover', (e) => e.preventDefault());
      addEventListener('drop', (e) => {
        e.preventDefault();
        if (e.dataTransfer?.files.length) addSongs(e.dataTransfer.files);
      });
      $('nx').onclick = () => songs.go(1);
      $('clr').onclick = async () => {
        await songs.clear();
        levels();
      };
      musUI();
      const env_ = (f, t, dur, type, vol, cut, to) => {
        const o = AC.createOscillator(),
          n = AC.createGain(),
          b = AC.createBiquadFilter();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        b.type = 'lowpass';
        b.frequency.setValueAtTime(cut, t);
        b.frequency.exponentialRampToValueAtTime(max(80, cut * 0.25), t + dur);
        n.gain.setValueAtTime(vol, t);
        n.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        o.connect(b).connect(n);
        o.start(t);
        o.stop(t + dur + 0.02);
        return n;
      };
      const nz = (t, dur, f, vol, to) => {
        const s = AC.createBufferSource(),
          n = AC.createGain(),
          b = AC.createBiquadFilter();
        s.buffer = A.noise;
        b.type = f > 3000 ? 'highpass' : 'lowpass';
        b.frequency.value = f;
        n.gain.setValueAtTime(vol, t);
        n.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        s.connect(b).connect(n).connect(to);
        s.start(t, random());
        s.stop(t + dur);
      };
      function sfx(k, v = 1) {
        if (!AC) return;
        const t = AC.currentTime,
          o = A.out;
        if (k === 'hit') {
          nz(t, 0.35, 900, 0.6 * v, o);
          env_(120, t, 0.3, 'triangle', 0.6 * v, 900, 38).connect(o);
        }
        if (k === 'beep') env_(440, t, 0.18, 'square', 0.12, 3000).connect(o);
        if (k === 'go')
          [0, 7, 12].forEach((n) => env_(880 * 2 ** (n / 12), t, 0.9, 'square', 0.1, 4200).connect(o));
        if (k === 'near') nz(t, 0.28, 1500, 0.3, o);
        if (k === 'cell') {
          env_(880, t, 0.12, 'square', 0.09, 4000).connect(o);
          env_(1320, t + 0.06, 0.18, 'square', 0.09, 4000).connect(o);
        }
        if (k === 'gate')
          [0, 3, 7, 12].forEach((n, i) =>
            env_(330 * 2 ** (n / 12), t + i * 0.07, 0.5, 'sawtooth', 0.12, 3500).connect(o),
          );
      }
      function hum() {
        if (!AC) return;
        const S = st,
          t = AC.currentTime,
          gear = (S.v % 15.5) / 15.5,
          f = S.mode === 'menu' || S.mode === 'play' ? 46 + gear * 52 + S.v * 0.7 : 40;
        A.osc.forEach(([o, m]) => o.frequency.setTargetAtTime(f * m, t, 0.05));
        A.lp.frequency.setTargetAtTime(240 + S.v * 13 + (S.boosting ? 900 : 0), t, 0.08);
        A.eg.gain.setTargetAtTime(S.mode === 'play' ? 0.075 : 0.02, t, 0.1);
        A.wind.gain.setTargetAtTime(S.v * 0.0022, t, 0.2);
        if (mus === 'built' || (mus === 'mine' && !songs.list.length)) A.score.tick(0.3);
      }

      // ---------- menus and input ----------
      const menu = $('menu'),
        go = $('go');
      let hudT = 0;
      const res = $('res'),
        alt = $('alt'),
        intro = $('mP').textContent;
      function play(gm) {
        audio();
        if (st.mode !== 'pause') {
          if (typeof gm === 'string') st.gm = gm;
          reset();
          if (!race()) say('Go', 1);
          A.score?.jump(race() ? 0 : 2);
        }
        st.mode = 'play';
        menu.hidden = true;
        menu.classList.remove('first');
        $('hud').hidden = false;
        $('hud').className = st.gm + (camMode === 2 ? ' drv' : '');
        $('pads').classList.add('on');
        $('lab').open = false;
        document.activeElement?.blur();
      }
      function over(t) {
        st.mode = 'over';
        const n = floor(st.score),
          b = n > st.best;
        if (b) {
          st.best = n;
          store.set('best', n);
        }
        setTimeout(() => {
          if (st.mode !== 'over') return;
          show(
            t,
            `${n.toLocaleString('en')} points, ${(st.s / 1000).toFixed(1)} km, ${st.near} close passes. ${b ? 'That is your new best.' : `Your best is ${st.best.toLocaleString('en')}.`}`,
            'Drive again',
            'Race instead',
          );
        }, 1100);
      }
      const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th'],
        place = () => standings(riv, st).findIndex((r) => r.me);
      function finish() {
        st.mode = 'over';
        const pos = place(),
          t = st.ft,
          old = st.bestR[lvl],
          b = !old || t < old;
        if (b) {
          st.bestR[lvl] = t;
          store.set('race', st.bestR);
        }
        say(ORD[pos], 2.4);
        sfx('gate');
        setTimeout(() => {
          if (st.mode !== 'over' || !race()) return;
          const T = (r) => r.ft || st.time + (RACE - r.s) / max(r.v, 30),
            list = standings(riv, st).sort((a, b) => T(a) - T(b));
          show(
            pos ? `You came ${ORD[pos]}` : 'You won',
            `${clockT(t)} over 4 km against ${lvl} rivals. ${b ? 'That is your best time.' : `Your best is ${clockT(old)}.`}`,
            'Race again',
            'Endless run',
          );
          res.replaceChildren(
            ...list.map((r, i) => {
              const li = document.createElement('li');
              for (const v of [i + 1, r.n, i ? `+${(T(r) - T(list[0])).toFixed(1)} s` : clockT(T(r))]) {
                const e = document.createElement('span');
                e.textContent = v;
                li.append(e);
              }
              if (r.me) li.className = 'me';
              return li;
            }),
          );
          res.hidden = false;
        }, 2300);
      }
      function pause() {
        if (st.mode !== 'play') return;
        st.mode = 'pause';
        show(
          'Paused',
          race()
            ? `${ORD[place()]} of 6, ${((RACE - st.s) / 1000).toFixed(1)} km to go.`
            : `${floor(st.score).toLocaleString('en')} points so far.`,
          'Resume',
          'Quit to menu',
        );
      }
      function home() {
        st.gm = 'run';
        st.mode = 'menu';
        reset();
        st.s = 150;
        st.v = 24;
        cars.forEach((c) => spawn(c, true));
        show('Rustline', intro, 'Start race', 'Endless run');
      }
      function show(t, p, b, b2) {
        $('mT').textContent = t;
        $('mP').textContent = p;
        go.textContent = b;
        alt.textContent = b2;
        res.hidden = true;
        menu.hidden = false;
        $('hud').hidden = true;
        $('lvl').hidden = st.mode === 'pause';
        $('pads').classList.remove('on');
        go.focus({ preventScroll: true });
      }
      go.onclick = () => play(st.mode === 'menu' ? 'race' : st.gm);
      alt.onclick = () =>
        st.mode === 'pause' ? home() : play(st.mode === 'menu' ? 'run' : race() ? 'run' : 'race');
      const lv = () => {
        for (const b of $('lvl').querySelectorAll('button')) b.setAttribute('aria-pressed', b.value === lvl);
      };
      $('lvl').onclick = (e) => {
        const b = e.target.closest('button');
        if (b) {
          lvl = b.value;
          store.set('lvl', lvl);
          lv();
        }
      };
      lv();
      addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const i = '12345678'.indexOf(e.key);
        if (e.key && i >= 0 && e.key.length === 1 && !e.repeat) flip(FX[i][1]);
        if (st.mode === 'play') {
          if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
          keys[e.code] = true;
          if (e.code === 'KeyC' && !e.repeat) {
            setView((camMode + 1) % 3);
          }
          if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) pause();
        } else if (e.code === 'KeyP' && !e.repeat && st.mode === 'pause') play();
        if (e.code === 'KeyM' && !e.repeat) toggle('mus');
        if (e.code === 'KeyK' && !e.repeat) toggle('snd');
        if (e.code === 'KeyN' && !e.repeat && mus === 'mine' && songs.list.length) {
          songs.go(1);
          if (st.mode === 'play') say(songs.name(), 1.6);
        }
      });
      addEventListener('keyup', (e) => {
        keys[e.code] = false;
      });
      const drop = () => {
        for (const k in keys) keys[k] = false;
        pad.l = pad.r = pad.b = pad.n = 0;
        pause();
      };
      addEventListener('blur', drop);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          drop();
          AC?.suspend();
          songs.stop();
        } else {
          AC?.resume();
          levels();
        }
      });
      for (const [id, k] of [
        ['pL', 'l'],
        ['pR', 'r'],
        ['pB', 'b'],
        ['pN', 'n'],
      ]) {
        const b = $(id);
        b.onpointerdown = (e) => {
          e.preventDefault();
          pad[k] = 1;
          try {
            b.setPointerCapture(e.pointerId);
          } catch (_) {}
        };
        b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => (pad[k] = 0);
        b.oncontextmenu = (e) => e.preventDefault();
      }
      const qs = ['auto', 'low', 'medium', 'high'];
      const ql = () => ($('bQ').textContent = 'Quality: ' + qMode);
      ql();
      $('bQ').onclick = () => {
        qMode = qs[(qs.indexOf(qMode) + 1) % 4];
        q = qMode === 'auto' ? (touch ? 'low' : 'medium') : qMode;
        dyns = 1;
        auto = new AutoQuality(q);
        store.set('q', qMode);
        ql();
        targets();
      };
      $('bV').onclick = $('pV').onclick = () => setView((camMode + 1) % 3);
      $('bV').textContent = 'View: ' + ['chase', 'close', 'driver'][camMode];

      $('bF').onclick = () => {
        (document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen?.()
        )?.catch?.(() => {
          $('bF').textContent = 'Not available';
        });
      };
      let rz_ = 0;
      addEventListener('resize', () => {
        clearTimeout(rz_);
        rz_ = setTimeout(targets, 120);
      });
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        st.mode = 'pause';
        show(
          'Graphics reset',
          'The browser dropped the graphics context. Reload the page to keep driving.',
          'Reload',
          'Reload',
        );
        alt.hidden = true;
        go.onclick = () => location.reload();
      });

      const tags = riv.map((r) => {
          const e = document.createElement('i');
          e.textContent = r.n;
          $('tags').append(e);
          return e;
        }),
        pv = v3();
      let rows = null;
      function hud() {
        const S = st;
        $('kmh').textContent = round(S.v * 3.6);
        $('bBoost').style.transform = `scaleX(${S.boost / 100})`;
        $('bHull').style.transform = `scaleX(${S.hull / 100})`;
        $('dist').textContent = dist(S.s).name;
        if (race()) {
          const L = standings(riv, S);
          $('score').textContent = `${place() + 1} / 6`;
          $('gate').textContent = `Finish in ${max(0, ceil10(RACE - S.s)).toLocaleString('en')} m`;
          $('time').textContent = clockT(S.time);
          $('clock').classList.remove('low');
          rows ??= L.map(() => {
            const li = document.createElement('li');
            li.append(document.createElement('span'), document.createElement('span'));
            $('board').append(li);
            return li;
          });
          L.forEach((r, i) => {
            const g = (r.s - S.s) / max(S.v, 20);
            rows[i].className = r.me ? 'me' : '';
            rows[i].firstChild.textContent = `${i + 1} ${r.n}`;
            rows[i].lastChild.textContent = r.me
              ? ''
              : r.ft
                ? 'done'
                : (g > 0 ? '-' : '+') + abs(g).toFixed(1);
          });
          return;
        }
        $('score').textContent = floor(S.score).toLocaleString('en');
        $('gate').textContent = `Gate in ${max(0, ceil10(S.gate * GATE - S.s))} m`;
        $('time').textContent = S.time.toFixed(1);
        $('clock').classList.toggle('low', S.time < 8);
      }
      function nameTags() {
        const seen = [];
        riv
          .map((r, i) => [r.s - st.s, r, tags[i]])
          .sort((a, b) => a[0] - b[0])
          .forEach(([ds, r, e]) => {
            let ok = race() && st.mode === 'play' && ds > -1 && ds < 130 && r.w;
            if (ok) {
              pv.set(r.w[0], camMode === 2 ? 1.62 : 1.75, r.w[1]).project(cam);
              const x = (pv.x * 0.5 + 0.5) * innerWidth,
                y = (-pv.y * 0.5 + 0.5) * innerHeight;
              ok = pv.z < 1 && !seen.some((q) => abs(q[0] - x) < 54 && abs(q[1] - y) < 18);
              if (ok) {
                seen.push([x, y]);
                e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
              }
            }
            e.style.opacity = ok ? clamp(1.2 - ds / 130, 0, 0.95) : 0;
          });
      }
      const ceil10 = (x) => Math.ceil(x / 10) * 10;

      // ---------- loop, with automatic resolution ----------
      let last = 0,
        acc = 0,
        fr = 0,
        raf = 0;
      function frame(t) {
        raf = requestAnimationFrame(frame);
        const raw = (t - last) / 1000 || 0;
        last = t;
        const dt = clamp(raw, 0, 0.04);
        if (st.mode !== 'pause') {
          step(dt / 2);
          step(dt / 2);
          sync(dt);
        }
        hum();
        dtL = raw || 1 / 60;
        draw();
        nameTags();
        if (auto.sample(raw) && qMode === 'auto') {
          q = auto.level;
          dyns = auto.scale;
          targets();
        }
        if (raw < 2) {
          acc += raw;
          fr++;
        }
        if (acc > 1) {
          const n = on.inst
            ? city.b.max +
              city.p.max +
              city.s.max +
              dyn.geometry.instanceCount +
              NR +
              crowd.n * 2 +
              (race() ? 6 : NT + 1)
            : 3 + dyn.geometry.instanceCount + NR + 6;
          $('stat').textContent =
            `${round(fr / acc)} fps. ${n.toLocaleString('en')} instances in ${R.info.render.calls} draw calls, ${T.main.width} by ${T.main.height}.`;
          acc = fr = 0;
        }
        if ((hudT += dt) > 0.06) {
          hudT = 0;
          hud();
        }
      }

      if (innerWidth < 640) $('lab').open = false;
      targets();
      reset();
      st.v = 24;
      st.s = 150;
      const start = (d) => {
        if (d?.run) {
          const { riv: rv, ...o } = d.run;
          st.gm = o.gm === 'race' && rv?.length === 5 ? 'race' : 'run';
          reset();
          Object.assign(st, o, { mode: 'pause', gm: st.gm });
          if (race()) riv.forEach((r, i) => Object.assign(r, rv[i]));
          else cars.forEach((c) => spawn(c, true));
          nextCell = st.s + 100;
          $('hud').className = st.gm;
          show('Paused', 'The game was updated. Your run is still here.', 'Resume', 'Quit to menu');
        }
      };
      const hot = window.claude?.hot;
      hot?.snapshot?.(() => {
        const r = {};
        for (const k of ['s', 'd', 'v', 'hull', 'boost', 'time', 'score', 'near', 'wear', 'gate', 'gm', 'cd'])
          r[k] = st[k];
        if (race()) r.riv = riv.map(({ s, d, v, ft, off, phase, bt }) => ({ s, d, v, ft, off, phase, bt }));
        return st.mode === 'play' || st.mode === 'pause' ? { run: r } : {};
      });
      if (hot?.ready) hot.ready(start);
      else start(hot?.data);
      sync(0.016);
      draw();
      go.disabled = alt.disabled = false;
      if (st.mode === 'menu') go.textContent = 'Start race';
      window.rustline = {
        toggle,
        setVol,
        vols: () => ({ mvol, svol, mus, sound }),
        A,
        songs,
        addSongs,
        setMus,
        st,
        riv,
        nameTags,
        standings: () => standings(riv, st),
        setLvl(x) {
          lvl = x;
        },
        home,
        cars,
        keys,
        on,
        step,
        sync,
        draw,
        flip,
        play,
        hud,
        targets,
        cam,
        stop() {
          cancelAnimationFrame(raf);
        },
        go() {
          last = 0;
          raf = requestAnimationFrame(frame);
        },
        setQ(x) {
          q = x;
          qMode = x;
          targets();
        },
        setCam(x) {
          setView(x);
        },
        crowd,
        count,
        R,
      };
      raf = requestAnimationFrame(frame);
    })().catch((e) => {
      console.error(e);
      fail('The game hit an error while loading: ' + e.message);
    });
}
