import { describe, expect, it } from 'vitest';
import { ellipsoidalToMsl, getGeoidUndulationMeters } from '../../src/core/geo/altitude';

describe('EGM96 geoid undulation & MSL altitude correction', () => {
  it('returns positive undulation (~+40 to +46 m) in Central Europe', () => {
    const n = getGeoidUndulationMeters(47.5, 19.0);
    expect(n).toBeGreaterThanOrEqual(40);
    expect(n).toBeLessThanOrEqual(46);
  });

  it('returns deep negative undulation (~-90 to -106 m) in the Indian Ocean geoid low', () => {
    const n = getGeoidUndulationMeters(5.0, 80.0);
    expect(n).toBeGreaterThanOrEqual(-106);
    expect(n).toBeLessThanOrEqual(-90);
  });

  it('wraps longitude seamlessly across 0/360 and -180/+180', () => {
    const atNeg180 = getGeoidUndulationMeters(0, -180);
    const atPos180 = getGeoidUndulationMeters(0, 180);
    const atZero = getGeoidUndulationMeters(45, 0);
    const at360 = getGeoidUndulationMeters(45, 360);

    expect(atNeg180).toBeCloseTo(atPos180, 6);
    expect(atZero).toBeCloseTo(at360, 6);
  });

  it('computes MSL orthometric height as ellipsoidal minus geoid undulation', () => {
    const n = getGeoidUndulationMeters(47.5, 19.0);
    const msl = ellipsoidalToMsl(150.0, 47.5, 19.0);
    expect(msl).toBeCloseTo(150.0 - n, 6);
  });

  it('throws RangeError on non-finite inputs', () => {
    expect(() => getGeoidUndulationMeters(NaN, 19)).toThrow(RangeError);
    expect(() => getGeoidUndulationMeters(47, Infinity)).toThrow(RangeError);
    expect(() => ellipsoidalToMsl(NaN, 47, 19)).toThrow(RangeError);
  });
});
