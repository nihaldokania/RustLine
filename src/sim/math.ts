/** Small maths helpers shared by the simulator and the game. */

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smoothstep = (lo: number, hi: number, x: number): number => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/** A source of random numbers in [0, 1). Pass a seeded one to make a run repeatable. */
export type Random = () => number;

/** mulberry32: a tiny seeded generator. The same seed always gives the same sequence. */
export function seededRandom(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
