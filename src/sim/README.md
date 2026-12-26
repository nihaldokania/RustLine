# Simulator

The rules of driving, with no graphics, sound or keyboard. The game calls the same functions, so a driver trained here behaves the same there.

| File       | What it does                                                       |
| ---------- | ------------------------------------------------------------------ |
| `track.ts` | Road shape and road coordinates                                    |
| `car.ts`   | Car physics: `stepCar(car, controls, dt, options)`                 |
| `race.ts`  | Starting grid, hand-written rivals, contact, slipstream, standings |
| `env.ts`   | `DriveEnv`: a race you can reset, step and observe                 |
| `math.ts`  | Small helpers and the seeded random generator                      |

Read `car.ts` first, then `env.ts`.

## Road coordinates

Positions are measured along the road, not in x, y and z:

- `s` is metres along the road
- `d` is metres across it. 0 is the centre line, positive is right, and the barriers are at ±7.35

A car also has `yaw`, where its nose points, and `mv`, where it is really going. Both are relative to the road. `mv` lags behind `yaw`, and that lag is the slide.

## Use it

```ts
import { DriveEnv } from './index';

const env = new DriveEnv({ rivals: 'normal' }); // or null to drive alone
let seen = env.reset(42); // the same seed always gives the same race
let result;
do {
  result = env.step({ steer: 0, throttle: true, brake: 0, handbrake: false, boost: false });
  seen = env.observe();
} while (!result.done);
console.log(result.finished, env.place());
```

`step` reports what happened: progress, crashes and contact. It does not give a score. Choosing what to reward belongs to the learner.

## If you change the driving

`tests/race.test.ts` compares a recorded race with a new one, so it fails when the driving changes. If you meant to change it, delete `tests/fixtures/race.json` and run the tests again to record a new one.

The road formula also appears in the road shader, `F_ROAD` in `src/game/shaders.js`. Change both together.
