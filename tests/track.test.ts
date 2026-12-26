import { describe, expect, it } from 'vitest';
import { RACE, cen, curv, head, roadPos } from '../src/sim';

describe('track', () => {
  it('starts dead straight, so the grid lines up', () => {
    for (const s of [0, 20, 40, 55]) {
      expect(cen(s)).toBe(0);
      expect(head(s)).toBe(0);
    }
  });

  it('puts d metres to the right of the centre line', () => {
    const [x0, z0] = roadPos(900, 0);
    const [x1, z1, a] = roadPos(900, 5);
    expect(Math.hypot(x1 - x0, z1 - z0)).toBeCloseTo(5, 10);
    expect((x1 - x0) * Math.cos(a) + (z1 - z0) * Math.sin(a)).toBeCloseTo(5, 10);
  });

  it('bends both ways during a race', () => {
    const bends = Array.from({ length: RACE / 10 }, (_, i) => curv(i * 10));
    expect(Math.max(...bends)).toBeGreaterThan(0.003);
    expect(Math.min(...bends)).toBeLessThan(-0.003);
  });
});
