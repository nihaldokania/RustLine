import { describe, expect, it } from 'vitest';
import { AutoQuality } from '../src/game/quality';

/** Run at a steady frame rate for some seconds. */
function run(auto: AutoQuality, fps: number, seconds: number): AutoQuality {
  for (let i = 0; i < fps * seconds; i++) auto.sample(1 / fps);
  return auto;
}

describe('automatic quality', () => {
  it('leaves a fast computer alone', () => {
    const auto = run(new AutoQuality(), 60, 60);
    expect([auto.level, auto.scale]).toEqual(['medium', 1]);
  });

  it('ignores a page the browser has put in the background', () => {
    const auto = run(new AutoQuality(), 1, 300);
    expect([auto.level, auto.scale]).toEqual(['medium', 1]);
  });

  it('steps down on a slow computer, resolution first', () => {
    const auto = run(new AutoQuality(), 30, 4);
    expect(auto.level).toBe('medium');
    expect(auto.scale).toBeLessThan(1);
    run(auto, 30, 60);
    expect([auto.level, auto.scale]).toEqual(['low', 0.6]);
  });

  it('recovers after a short slow spell', () => {
    const auto = run(new AutoQuality(), 30, 60);
    run(auto, 60, 200);
    expect([auto.level, auto.scale]).toEqual(['medium', 1]);
  });

  it('does not keep bouncing between levels', () => {
    const auto = new AutoQuality();
    let changes = 0;
    // fine on low, too slow on medium
    for (let i = 0; i < 30000; i++) if (auto.sample(auto.level === 'low' ? 1 / 60 : 1 / 30)) changes++;
    expect(auto.level).toBe('low');
    expect(changes).toBeLessThan(25);
  });
});
