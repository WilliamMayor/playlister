import { describe, expect, it } from 'vitest';
import { createRandom } from './random.ts';

const take = (seed: number, count: number) =>
  Array.from({ length: count }, createRandom(seed));

describe('createRandom', () => {
  it('repeats itself for the same seed and not for another', () => {
    expect(take(7, 5)).toEqual(take(7, 5));
    expect(take(7, 5)).not.toEqual(take(8, 5));
  });

  it('spreads its numbers evenly from 0 up to but not including 1', () => {
    const tenths = new Array<number>(10).fill(0);
    for (const value of take(1, 10_000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const tenth = Math.floor(value * 10);
      tenths[tenth] = (tenths[tenth] ?? 0) + 1;
    }
    for (const count of tenths)
      expect(Math.abs(count - 1000)).toBeLessThan(150);
  });
});
