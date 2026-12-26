/** How the player's car moves. No graphics, sound or input handling: state and controls in, new state out. */
import { clamp } from './math';
import { ROAD_LIMIT, curv, head } from './track';

export const WHEEL_RADIUS = 0.345;

export interface Car {
  /** Distance along the road, m. */
  s: number;
  /** Distance across the road, m. */
  d: number;
  /** Speed, m/s. */
  v: number;
  /** Where the nose points, relative to the road, rad. */
  yaw: number;
  /** Where the car is really moving, relative to the road, rad. It lags behind yaw: that lag is the slide. */
  mv: number;
  /** Smoothed steering, -1 (left) to 1 (right). */
  steer: number;
  /** Boost left, 0 to 100. */
  boost: number;
  boosting: boolean;
  /** Slipstream strength, 0 to 1. */
  draft: number;
  /** Wheel rotation, rad. Only used for drawing. */
  spin: number;
}

export interface Controls {
  /** -1 (full left) to 1 (full right). */
  steer: number;
  throttle: boolean;
  /** 0 to 1. */
  brake: number;
  handbrake: boolean;
  boost: boolean;
}

export interface StepOptions {
  /** Top speed while boosting, m/s. Races use 80, the endless run 86. */
  boostTopSpeed: number;
  /** Held on the start line: no movement. */
  held?: boolean;
  /** Always straighten the car, even while steering. Used when nobody is driving. */
  selfCentre?: boolean;
}

export interface StepResult {
  /** Speed along the road, m/s. */
  progress: number;
  /** Set when the car touched a barrier. */
  wall: null | { side: number; impact: number };
}

export const newCar = (): Car => ({
  s: 0,
  d: 0,
  v: 0,
  yaw: 0,
  mv: 0,
  steer: 0,
  boost: 40,
  boosting: false,
  draft: 0,
  spin: 0,
});

/** A knock harder than this counts as a crash. Anything softer is a scrape. */
export const CRASH_IMPACT = 1.2;

/** Move the car forward by dt seconds. Changes `car` in place. */
export function stepCar(car: Car, input: Controls, dt: number, opt: StepOptions): StepResult {
  // The wheel turns quickly towards the input and returns even faster.
  car.steer += (input.steer - car.steer) * Math.min(1, dt * (input.steer ? 6.5 : 9));

  car.boosting = input.boost && car.boost > 0 && car.v > 8;
  if (car.boosting) car.boost = Math.max(0, car.boost - 24 * dt);

  // Engine: pull fades to nothing at top speed.
  const topSpeed = (car.boosting ? opt.boostTopSpeed : 62) + car.draft * 5;
  const pull = car.boosting ? 30 : 17;
  if (input.throttle || car.boosting) {
    car.v += pull * (1 - (car.v / topSpeed) ** 2) * dt * (car.v > topSpeed ? 1.6 : 1);
  } else {
    car.v -= (2.5 + car.v * 0.06) * dt;
  }
  if (input.brake) car.v -= 34 * input.brake * dt;
  if (input.handbrake) car.v -= 9 * dt;
  car.v = opt.held ? 0 : Math.max(0, car.v);

  // Steering: weaker at speed, stronger with the handbrake. The bend pushes the nose outwards.
  const progress = car.v * Math.cos(car.mv);
  const turnRate =
    car.steer * (1.25 - 0.0085 * car.v) * Math.min(1, car.v / 9) * (input.handbrake ? 1.55 : 1);
  car.yaw += (turnRate - curv(car.s) * progress * 0.45) * dt;
  if (!input.steer || opt.selfCentre) car.yaw *= Math.exp(-dt * 1.5);
  car.yaw = clamp(car.yaw, -1.1, 1.1);

  // Grip: how fast the direction of travel catches up with the nose.
  car.mv += (car.yaw - car.mv) * Math.min(1, dt * (input.handbrake ? 1.7 : 7.5));

  car.s += progress * Math.cos(head(car.s)) * dt;
  car.d += car.v * Math.sin(car.mv) * dt;
  car.spin -= (car.v / WHEEL_RADIUS) * dt;

  // Barriers.
  if (Math.abs(car.d) <= ROAD_LIMIT) return { progress, wall: null };
  const side = Math.sign(car.d);
  const impact = Math.abs(car.v * Math.sin(car.mv));
  car.d = side * ROAD_LIMIT;
  car.mv *= -0.25;
  car.yaw *= 0.35;
  car.v *= impact > CRASH_IMPACT ? 1 - Math.min(0.4, impact * 0.022) : 1 - 0.35 * dt;
  return { progress, wall: { side, impact } };
}
