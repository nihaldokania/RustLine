/**
 * The road.
 *
 * Everything on it is described in "road space":
 *   s = distance along the road in metres
 *   d = distance across it in metres (0 is the centre line, positive is right)
 */
import { smoothstep } from './math';

/** Metres between gates, and the length of a race. */
export const GATE = 1000;
export const RACE = 4000;

/** How far a car's centre can get from the centre line before it hits the barrier. */
export const ROAD_LIMIT = 7.35;

/** Sideways position of the centre line. The road shader (F_ROAD) repeats this formula, so change both. */
export const cen = (s: number): number =>
  smoothstep(60, 520, s) * (55 * Math.sin(s * 0.0057) + 16 * Math.sin(s * 0.017 + 1.3));

/** Direction the road points at s, in radians. */
export const head = (s: number): number => Math.atan(cen(s + 0.5) - cen(s - 0.5));

/** How sharply the road bends at s, in radians per metre. Positive bends right. */
export const curv = (s: number): number => (head(s + 4) - head(s - 4)) / 8;

/** Road space to world space: [x, z, heading]. */
export const roadPos = (s: number, d: number): [number, number, number] => {
  const a = head(s);
  return [cen(s) + Math.cos(a) * d, -s + Math.sin(a) * d, a];
};
