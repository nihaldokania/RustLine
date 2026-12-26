/**
 * The training environment: a race with no graphics.
 *
 * One learning car, optionally against the five hand-written rivals. It uses exactly the same
 * physics as the game, so whatever learns to drive here can drive there.
 */
import { newCar, stepCar, CRASH_IMPACT } from './car';
import type { Controls } from './car';
import { seededRandom } from './math';
import type { Random } from './math';
import { RIVAL_SPECS, newRival, raceAI, raceContact, raceGrid, slipstream, standings } from './race';
import type { Level, Racer, Rival } from './race';
import { RACE, ROAD_LIMIT, curv } from './track';

export interface EnvOptions {
  /** Race against the hand-written rivals, or drive alone with null. */
  rivals: Level | null;
  /** Seconds per step. */
  dt?: number;
  /** Give up after this many seconds. */
  timeLimit?: number;
}

/** What happened during one step. Turning this into a score is the learner's job, not the environment's. */
export interface EnvStep {
  /** Metres gained along the road. */
  progress: number;
  /** Speed of impact with a barrier, m/s, or 0. */
  crash: number;
  /** Speed of impact with another car, m/s, or 0. */
  contact: number;
  finished: boolean;
  done: boolean;
}

export const OBSERVATION_SIZE = 9;

export class DriveEnv {
  car: Racer = { ...newCar(), time: 0, cd: 0, ft: 0 };
  rivals: Rival[] = [];
  private random: Random = seededRandom(0);
  private readonly dt: number;
  private readonly timeLimit: number;

  constructor(private readonly opt: EnvOptions) {
    this.dt = opt.dt ?? 1 / 30;
    this.timeLimit = opt.timeLimit ?? 120;
  }

  /** Start a new race. The same seed always gives the same race. */
  reset(seed: number): number[] {
    this.random = seededRandom(seed);
    this.car = { ...newCar(), time: 0, cd: 0, ft: 0 };
    this.rivals = this.opt.rivals ? RIVAL_SPECS.map(newRival) : [];
    raceGrid(this.rivals, this.car, this.random);
    this.car.cd = 0; // skip the countdown
    return this.observe();
  }

  step(controls: Controls): EnvStep {
    const { car, dt } = this;
    const before = car.s;
    const { wall } = stepCar(car, controls, dt, { boostTopSpeed: 80 });
    let contact = 0;
    if (this.opt.rivals) {
      raceAI(this.rivals, car, dt, this.opt.rivals, false, this.random);
      raceContact(this.rivals, car, (_kind, speed) => {
        contact = Math.max(contact, speed);
      });
      slipstream(this.rivals, car, dt, true);
    }
    car.time += dt;
    const finished = car.s >= RACE;
    if (finished && !car.ft) car.ft = car.time - (car.s - RACE) / Math.max(car.v, 1);
    return {
      progress: car.s - before,
      crash: wall && wall.impact > CRASH_IMPACT ? wall.impact : 0,
      contact,
      finished,
      done: finished || car.time >= this.timeLimit,
    };
  }

  /** What the driver can see, scaled to roughly -1..1. A starting point: extend it when you add rivals. */
  observe(): number[] {
    const c = this.car;
    return [
      c.v / 80,
      c.d / ROAD_LIMIT,
      c.yaw,
      c.mv,
      c.steer,
      c.boost / 100,
      curv(c.s + 15) * 150,
      curv(c.s + 45) * 150,
      curv(c.s + 90) * 150,
    ];
  }

  /** Finishing position, 1 to 6. */
  place(): number {
    return standings(this.rivals, this.car).findIndex((r) => r.me) + 1;
  }
}
