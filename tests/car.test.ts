import { describe, expect, it } from 'vitest';
import { ROAD_LIMIT, newCar, stepCar } from '../src/sim';
import type { Car, Controls } from '../src/sim';

const idle: Controls = { steer: 0, throttle: false, brake: 0, handbrake: false, boost: false };
const opt = { boostTopSpeed: 80 };

function drive(car: Car, input: Partial<Controls>, seconds: number, dt = 1 / 60): Car {
  for (let t = 0; t < seconds; t += dt) stepCar(car, { ...idle, ...input }, dt, opt);
  return car;
}

describe('car', () => {
  it('accelerates towards 62 m/s and no further', () => {
    const car = newCar();
    let fastest = 0;
    for (let i = 0; i < 1800; i++) {
      const steer = Math.max(-1, Math.min(1, -car.d * 0.1 - car.yaw * 2.4)); // stay on the road
      stepCar(car, { ...idle, steer, throttle: true }, 1 / 60, opt);
      fastest = Math.max(fastest, car.v);
    }
    expect(fastest).toBeGreaterThan(60);
    expect(fastest).toBeLessThanOrEqual(62);
  });

  it('goes faster on boost and uses it up', () => {
    const car = drive({ ...newCar(), v: 60, boost: 100 }, { throttle: true, boost: true }, 3);
    expect(car.v).toBeGreaterThan(65);
    expect(car.boost).toBeLessThan(30);
  });

  it('brakes to a stop without going backwards', () => {
    expect(drive({ ...newCar(), v: 50 }, { brake: 1 }, 5).v).toBe(0);
  });

  it('steers the way you press', () => {
    expect(drive({ ...newCar(), v: 30 }, { steer: 1 }, 0.5).d).toBeGreaterThan(0.2);
    expect(drive({ ...newCar(), v: 30 }, { steer: -1 }, 0.5).d).toBeLessThan(-0.2);
  });

  it('stops at the barrier, reports the hit and loses speed', () => {
    const car: Car = { ...newCar(), v: 50, d: ROAD_LIMIT - 0.01, yaw: 0.4, mv: 0.4 };
    const { wall } = stepCar(car, idle, 1 / 60, opt);
    expect(wall?.side).toBe(1);
    expect(wall?.impact).toBeGreaterThan(5);
    expect(car.d).toBe(ROAD_LIMIT);
    expect(car.v).toBeLessThan(45);
  });

  it('does not move while held on the start line', () => {
    const car = newCar();
    stepCar(car, { ...idle, throttle: true }, 1 / 60, { ...opt, held: true });
    expect(car.v).toBe(0);
    expect(car.s).toBe(0);
  });
});
