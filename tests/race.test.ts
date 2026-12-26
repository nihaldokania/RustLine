import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DriveEnv, OBSERVATION_SIZE, RACE } from '../src/sim';
import type { Level } from '../src/sim';
import { laneKeeper, randomDriver } from '../tools/drivers';
import type { Driver } from '../tools/drivers';

/** Drive one race and note where every car is once a second. */
function record(seed: number, driver: Driver, level: Level): number[][] {
  const env = new DriveEnv({ rivals: level });
  env.reset(seed);
  const rows: number[][] = [];
  for (let i = 0; ; i++) {
    const r = env.step(driver(env));
    if (i % 30 === 0)
      rows.push([env.car.s, env.car.d, env.car.v, ...env.rivals.flatMap((o) => [o.s, o.d, o.v])]);
    if (r.done) return rows;
  }
}

describe('race', () => {
  it('replays exactly from the same seed', () => {
    expect(record(7, randomDriver(1), 'normal')).toEqual(record(7, randomDriver(1), 'normal'));
  });

  it('is different with another seed', () => {
    expect(record(7, laneKeeper, 'normal')).not.toEqual(record(8, laneKeeper, 'normal'));
  });

  it('gets everyone home', () => {
    const env = new DriveEnv({ rivals: 'normal' });
    env.reset(3);
    let last = env.step(laneKeeper(env));
    while (!last.done) last = env.step(laneKeeper(env));
    expect(last.finished).toBe(true);
    expect(env.car.s).toBeGreaterThanOrEqual(RACE);
    expect(env.place()).toBeGreaterThanOrEqual(1);
    expect(env.place()).toBeLessThanOrEqual(6);
  });

  it('gives the driver a full set of finite observations', () => {
    const env = new DriveEnv({ rivals: 'hard' });
    expect(env.reset(1)).toHaveLength(OBSERVATION_SIZE);
    for (let i = 0; i < 300; i++) env.step(laneKeeper(env));
    expect(env.observe().every(Number.isFinite)).toBe(true);
  });

  // If this fails you changed how the game drives. When that was the point, delete the fixture and run again.
  it('still drives the way it did when this was recorded', () => {
    const file = new URL('./fixtures/race.json', import.meta.url);
    const now = record(42, laneKeeper, 'normal').map((row) => row.map((x) => Number(x.toFixed(6))));
    if (!existsSync(file)) writeFileSync(file, JSON.stringify(now));
    expect(now).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  });
});
