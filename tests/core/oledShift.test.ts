import { describe, expect, it } from 'vitest';
import { getOledShiftOffset } from '../../src/core/display/oledShift';

describe('OLED burn-in pixel shift generator', () => {
  it('returns { x: 0, y: 0 } when disabled', () => {
    for (let step = 0; step < 20; step += 1) {
      expect(getOledShiftOffset(step, false)).toEqual({ x: 0, y: 0 });
    }
  });

  it('stays strictly within [-4, 4] and cycles cleanly over a 16-step closed loop', () => {
    const firstCycle = Array.from({ length: 16 }, (_, i) => getOledShiftOffset(i, true));

    for (const offset of firstCycle) {
      expect(offset.x).toBeGreaterThanOrEqual(-4);
      expect(offset.x).toBeLessThanOrEqual(4);
      expect(offset.y).toBeGreaterThanOrEqual(-4);
      expect(offset.y).toBeLessThanOrEqual(4);
    }

    // Repeats identically on second cycle
    for (let i = 0; i < 16; i += 1) {
      expect(getOledShiftOffset(i + 16, true)).toEqual(firstCycle[i]);
    }

    // Handles negative step indices without throwing
    expect(getOledShiftOffset(-1, true)).toEqual(firstCycle[15]);
  });
});
