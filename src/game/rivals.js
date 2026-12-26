import { floor } from './maths';
import { RIVAL_SPECS, newRival } from '../sim';

// How each rival looks. How they drive is in sim/race.ts; the order here matches RIVAL_SPECS.
const LOOKS = [
  // geo: body shape, col: paint, ug: accent light, wear: rust
  { geo: 0, col: [0.012, 0.013, 0.016], ug: [0.9, 0.08, 0.12], wear: 0.2 },
  { geo: 1, col: [0.52, 0.5, 0.46], ug: [0.15, 0.55, 1], wear: 0.34 },
  { geo: 0, col: [0.4, 0.045, 0.02], ug: [1, 0.35, 0.06], wear: 0.5 },
  { geo: 1, col: [0.03, 0.055, 0.13], ug: [0.1, 0.9, 0.6], wear: 0.28 },
  { geo: 0, col: [0.42, 0.27, 0.035], ug: [1, 0.75, 0.1], wear: 0.58 },
];
const makeRivals = () => RIVAL_SPECS.map((spec, i) => ({ ...newRival(spec), ...LOOKS[i] }));
const clockT = (t) => `${floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export { LOOKS, makeRivals, clockT };
