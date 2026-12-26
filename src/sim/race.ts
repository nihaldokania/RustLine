/** Race rules: the starting grid, the hand-written rivals, contact between cars, slipstream and standings. */
import { clamp, mix } from './math';
import type { Random } from './math';
import { WHEEL_RADIUS } from './car';
import type { Car } from './car';
import { RACE, curv, head } from './track';

export type Level = 'easy' | 'normal' | 'hard';

/** The player's car plus what a race needs to know about it. */
export interface Racer extends Car {
  /** Race clock, s. */
  time: number;
  /** Countdown left before the start, s. */
  cd: number;
  /** Finish time, or 0 while still racing. */
  ft: number;
}

export interface RivalSpec {
  /** Name. */
  n: string;
  /** Top speed, m/s. */
  vm: number;
  /** Launch strength. */
  ac: number;
  /** Cornering grip. */
  gr: number;
  /** Aggression: above 0.8 they defend their line against you. */
  ag: number;
}

export interface Rival extends RivalSpec {
  s: number;
  d: number;
  v: number;
  yaw: number;
  /** Sideways speed, m/s. */
  lv: number;
  /** Preferred offset from the racing line, m. */
  off: number;
  /** Seconds until the next change of boost. */
  bt: number;
  boost: number;
  ft: number;
  spin: number;
  steer: number;
  brake: number;
  /** Leftover twist from a knock, rad. */
  hit: number;
  /** Used by the renderer to tell which way a car faces. */
  lane: number;
  phase: number;
}

export const RIVAL_SPECS: readonly RivalSpec[] = [
  { n: 'Vanta', vm: 64.5, ac: 1.04, gr: 1.1, ag: 0.9 },
  { n: 'Quill', vm: 63.6, ac: 1.0, gr: 1.06, ag: 0.3 },
  { n: 'Torque', vm: 63.0, ac: 1.08, gr: 0.98, ag: 1 },
  { n: 'Sable', vm: 62.2, ac: 0.97, gr: 1.02, ag: 0.5 },
  { n: 'Echo', vm: 61.2, ac: 0.95, gr: 0.96, ag: 0.4 },
];

/** Difficulty: v scales pace and grip, b scales how long they boost. */
export const LEVEL: Record<Level, { v: number; b: number }> = {
  easy: { v: 0.875, b: 0.4 },
  normal: { v: 0.935, b: 0.8 },
  hard: { v: 1.0, b: 1.2 },
};

/** Collision box, m. */
export const CAR_LENGTH = 4.55;
export const CAR_WIDTH = 2.0;

export const newRival = (spec: RivalSpec): Rival => ({
  ...spec,
  s: 0,
  d: 0,
  v: 0,
  yaw: 0,
  lv: 0,
  off: 0,
  bt: 0,
  boost: 0,
  ft: 0,
  spin: 0,
  steer: 0,
  brake: 0,
  hit: 0,
  lane: -1,
  phase: 0,
});

/** Line everyone up two by two, with the player on the last row. */
export function raceGrid(rivals: Rival[], player: Racer, random: Random): void {
  rivals.forEach((r, i) => {
    Object.assign(r, {
      s: 46 - i * 7,
      d: i % 2 ? 2.3 : -2.3,
      v: 0,
      yaw: 0,
      lv: 0,
      off: (i - 2) * 1.3,
      bt: 3 + random() * 5,
      boost: 0,
      ft: 0,
      spin: 0,
      steer: 0,
      brake: 0,
      hit: 0,
      lane: -1,
      phase: random() * 9,
    });
  });
  Object.assign(player, { s: 11, d: 2.3, v: 0, time: 0, cd: 4.7, ft: 0 });
}

/** Drive every hand-written rival for dt seconds. This is the baseline the learned drivers have to beat. */
export function raceAI(
  rivals: Rival[],
  player: Racer,
  dt: number,
  level: Level,
  playerDone: boolean,
  random: Random,
): void {
  const L = LEVEL[level];
  const started = player.cd <= 0;
  const everyone: Array<Rival | Racer> = [...rivals, player];

  for (const r of rivals) {
    const bend = curv(r.s + r.v * 0.35);
    const finished = r.ft > 0;
    const gap = player.s - r.s;

    // Pace: catch up when far behind, ease off when far ahead, never by more than 5%.
    const rubber = playerDone || player.ft ? 1 : 1 + clamp(gap / 260, -0.05, 0.05);
    r.bt -= dt;
    if (r.bt < 0 && started) {
      r.boost = r.boost > 0 ? 0 : (1.4 + random() * 1.4) * L.b;
      r.bt = r.boost > 0 ? r.boost : 5 + random() * 6;
    }
    if (r.boost > 0) r.boost -= dt;
    let target = r.vm * L.v * rubber + (r.boost > 0 && Math.abs(bend) < 0.0035 ? 10 : 0);
    target = Math.min(target, Math.sqrt((27 * r.gr * L.v) / Math.max(Math.abs(bend), 1e-4)));

    // Line: inside of the bend, wandering around a personal preference on the straights.
    let want = clamp(
      Math.sign(bend) * Math.min(1, Math.abs(bend) * 230) * 4.6 +
        r.off * (1 - Math.min(1, Math.abs(bend) * 160)) +
        Math.sin(r.s * 0.011 + r.phase) * 1.2,
      -6.3,
      6.3,
    );

    // Traffic: go round slower cars, give room to cars alongside.
    let blocked = false;
    for (const o of everyone) {
      if (o === r) continue;
      const ds = o.s - r.s;
      const dd = o.d - r.d;
      if (ds > 0 && ds < 9 + Math.max(0, r.v - o.v) * 1.6 && Math.abs(o.d - want) < 2.5) {
        const left = o.d - 2.7;
        const right = o.d + 2.7;
        const costLeft = left < -6.4 ? 1e3 : Math.abs(left - r.d);
        const costRight = right > 6.4 ? 1e3 : Math.abs(right - r.d);
        want = costLeft < costRight ? left : right;
        if (ds < 7.5 && Math.abs(dd) < 1.9) {
          blocked = true;
          target = Math.min(target, o.v + 0.5);
        }
      } else if (Math.abs(ds) < CAR_LENGTH + 1 && Math.abs(dd) < CAR_WIDTH + 0.7) {
        want += dd > 0 ? -1.6 : 1.6;
      }
    }
    if (r.ag > 0.8 && gap < 0 && gap > -11 && player.v > r.v) want = mix(want, player.d, 0.35);

    if (finished) target = 26;
    r.brake = 0;
    if (!started) {
      r.v = 0;
    } else if (r.v < target) {
      r.v += 17 * r.ac * L.v * (1 - (r.v / (target * 1.03)) ** 2) * dt + 0.4 * dt;
    } else {
      r.v -= Math.min(26 * dt, (r.v - target) * 3 * dt);
      r.brake = r.v - target > 3 || blocked ? 1 : 0;
    }

    const maxSlide = Math.min(5.4, r.v * 0.16);
    const wantedSlide = clamp((clamp(want, -6.6, 6.6) - r.d) * 1.5, -maxSlide, maxSlide);
    r.lv += (wantedSlide - r.lv) * Math.min(1, dt * 4.5);
    r.d = clamp(r.d + r.lv * dt, -7.2, 7.2);
    r.hit *= Math.exp(-dt * 3);
    r.yaw = Math.atan2(r.lv, Math.max(r.v, 6)) * 1.1 + r.hit;
    r.steer = clamp(r.lv * 0.05 + bend * 20, -0.4, 0.4);
    r.s += r.v * Math.cos(head(r.s)) * dt;
    r.spin -= (r.v / WHEEL_RADIUS) * dt;
    if (!finished && r.s >= RACE) r.ft = player.time - (r.s - RACE) / Math.max(r.v, 1);
  }
}

export type OnContact = (kind: 'side' | 'end', relativeSpeed: number, other: Rival) => void;

/** Cars are boxes in road space. Side by side they slide apart; nose to tail they trade speed. */
export function raceContact(rivals: Rival[], player: Racer, onContact: OnContact): void {
  const all: Array<Racer | Rival> = [player, ...rivals];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!;
      const b = all[j] as Rival; // the player is always index 0
      const ds = b.s - a.s;
      const dd = b.d - a.d;
      const overlapS = CAR_LENGTH - Math.abs(ds);
      const overlapD = CAR_WIDTH - Math.abs(dd);
      if (overlapS <= 0 || overlapD <= 0) continue;

      if (overlapD < overlapS * 0.55) {
        const side = Math.sign(dd || 1);
        const push = overlapD / 2 + 0.01;
        a.d -= side * push;
        b.d += side * push;
        const slideA = a === player ? player.v * Math.sin(player.mv) : (a as Rival).lv;
        const rel = Math.abs(slideA - b.lv);
        b.lv = side * Math.max(1.2, rel * 0.55);
        b.hit = clamp(side * rel * 0.012, -0.12, 0.12);
        if (a === player) {
          player.mv -= side * 0.018;
          player.yaw -= side * 0.014;
          onContact('side', rel, b);
        } else {
          (a as Rival).lv = -side * Math.max(1, rel * 0.5);
        }
      } else {
        const ahead = Math.sign(ds || 1);
        const front = ahead > 0 ? b : a;
        const rear = ahead > 0 ? a : b;
        const rel = Math.max(0, rear.v - front.v);
        front.s += overlapS / 2;
        rear.s -= overlapS / 2;
        const mean = (front.v + rear.v) / 2;
        front.v = mean + rel * 0.28;
        rear.v = Math.max(0, mean - rel * 0.28);
        if (a === player) onContact('end', rel, b);
      }
    }
  }
}

/** Tucking in behind a rival refills boost and raises top speed. Returns how strong the tow is right now. */
export function slipstream(rivals: Rival[], player: Racer, dt: number, driving: boolean): number {
  let tow = 0;
  for (const r of rivals) {
    const ds = r.s - player.s;
    if (ds > 4.6 && ds < 26 && Math.abs(r.d - player.d) < 1.5 && player.v > 30) {
      tow = Math.max(tow, 1 - (ds - 4.6) / 28);
    }
  }
  player.draft += ((driving ? tow : 0) - player.draft) * Math.min(1, dt * 3);
  if (driving && tow > 0.1) player.boost = Math.min(100, player.boost + tow * 16 * dt);
  return tow;
}

export interface Standing {
  n: string;
  s: number;
  v: number;
  ft: number;
  me?: boolean;
}

/** Finishers by time, then everyone else by distance. */
export function standings(rivals: Rival[], player: Racer): Standing[] {
  const me: Standing = { n: 'You', s: player.s, ft: player.ft, v: player.v, me: true };
  return [me, ...rivals].sort((a, b) => (a.ft && b.ft ? a.ft - b.ft : a.ft ? -1 : b.ft ? 1 : b.s - a.s));
}
