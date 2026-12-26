/** Simple drivers to compare against. Neither of them learns anything. */
import type { Controls, DriveEnv } from '../src/sim';
import { seededRandom } from '../src/sim';

export type Driver = (env: DriveEnv) => Controls;

/** Holds the throttle and steers back to the middle of the road. */
export const laneKeeper: Driver = ({ car }) => ({
  steer: Math.max(-1, Math.min(1, -car.d * 0.1 - car.yaw * 2.4)),
  throttle: true,
  brake: 0,
  handbrake: false,
  boost: car.boost > 50,
});

/** Presses things at random, changing its mind a few times a second. */
export function randomDriver(seed: number): Driver {
  const random = seededRandom(seed);
  let held: Controls = { steer: 0, throttle: true, brake: 0, handbrake: false, boost: false };
  let ticks = 0;
  return () => {
    if (ticks++ % 8 === 0) {
      held = {
        steer: random() * 2 - 1,
        throttle: random() < 0.8,
        brake: random() < 0.1 ? 1 : 0,
        handbrake: random() < 0.05,
        boost: random() < 0.3,
      };
    }
    return held;
  };
}
