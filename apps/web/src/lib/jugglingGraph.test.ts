import { describe, expect, it } from 'vitest';
import { propColorsOf } from './jugglingGraph';

describe('propColorsOf', () => {
  it('distinguishes all props of a single-orbit pattern (741: 4 balls, period 3)', () => {
    const colors = propColorsOf([7, 4, 1], 24);
    const distinct = new Set(colors);
    expect(distinct.size).toBe(4);
  });

  it('is periodic with the ball-return period (741 balls return every 12 beats)', () => {
    const colors = propColorsOf([7, 4, 1], 24);
    for (let i = 0; i < 12; i++) {
      expect(colors[i + 12]).toBe(colors[i]);
    }
  });

  it('assigns one color per beat for a simple cascade (531)', () => {
    const colors = propColorsOf([5, 3, 1], 6);
    expect(new Set(colors).size).toBe(3);
  });

  it('handles a single-throw period-1 pattern', () => {
    const colors = propColorsOf([3], 6);
    expect(new Set(colors).size).toBe(3);
    expect(colors).toEqual([colors[0], colors[1], colors[2], colors[0], colors[1], colors[2]]);
  });

  it('returns an empty array for an empty pattern', () => {
    expect(propColorsOf([], 10)).toEqual([]);
  });
});
