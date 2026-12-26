/** How fast is the simulator, and how good are the drivers we have to beat? Run with: npm run bench */
import { DriveEnv } from '../src/sim';
import type { Level } from '../src/sim';
import { laneKeeper, randomDriver } from './drivers';
import type { Driver } from './drivers';

function run(name: string, rivals: Level | null, races: number, makeDriver: (seed: number) => Driver): void {
  const env = new DriveEnv({ rivals });
  const started = performance.now();
  let steps = 0,
    finishes = 0,
    wins = 0,
    crashes = 0,
    seconds = 0;
  for (let seed = 0; seed < races; seed++) {
    const driver = makeDriver(seed);
    env.reset(seed);
    for (;;) {
      const r = env.step(driver(env));
      steps++;
      if (r.crash) crashes++;
      if (!r.done) continue;
      if (r.finished) {
        finishes++;
        seconds += env.car.ft;
        if (rivals && env.place() === 1) wins++;
      }
      break;
    }
  }
  const elapsed = (performance.now() - started) / 1000;
  console.log(
    [
      name.padEnd(30),
      `finished ${finishes}/${races}`.padEnd(18),
      `average ${finishes ? (seconds / finishes).toFixed(1) + ' s' : '-'}`.padEnd(16),
      `crashes per race ${(crashes / races).toFixed(1)}`.padEnd(24),
      (rivals ? `won ${((wins / races) * 100).toFixed(0)}%` : '').padEnd(10),
      `${(races / elapsed).toFixed(0)} races/s, ${(steps / elapsed / 1e6).toFixed(2)}M steps/s`,
    ].join(''),
  );
}

run('alone, random', null, 100, randomDriver);
run('alone, lane keeper', null, 200, () => laneKeeper);
for (const level of ['easy', 'normal', 'hard'] as const) {
  run(`lane keeper vs ${level} rivals`, level, 200, () => laneKeeper);
}
