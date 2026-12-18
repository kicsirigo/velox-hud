import { describe, expect, it } from 'vitest';
import {
  accumulateTripFix,
  createTripAccumulator,
  resetTrip,
  setOdometerMeters,
} from '../../src/core/telemetry/tripStats';

describe('trip accumulator & odometer', () => {
  it('does not increment trip distance or odometer during stationary jitter (< 0.5 m/s) (Review Focus #5)', () => {
    let acc = createTripAccumulator(10_000);
    acc = accumulateTripFix(acc, {
      latitude: 47.4979,
      longitude: 19.0402,
      speedMs: 0,
      timestampMs: 1_000,
    });
    // 5 m jitter while speed is 0.2 m/s (< 0.5 m/s threshold)
    acc = accumulateTripFix(acc, {
      latitude: 47.497945,
      longitude: 19.0402,
      speedMs: 0.2,
      timestampMs: 2_000,
    });

    expect(acc.tripDistanceMeters).toBe(0);
    expect(acc.odometerMeters).toBe(10_000);
    expect(acc.movingMs).toBe(0);
    expect(acc.elapsedMs).toBe(1_000);
  });

  it('accumulates moving distance, tracks maxSpeedMs, and separates moving vs total avg speed', () => {
    let acc = createTripAccumulator(50_000);
    // Start at t = 0
    acc = accumulateTripFix(acc, {
      latitude: 47.0,
      longitude: 19.0,
      speedMs: 0,
      timestampMs: 0,
    });
    // Wait stationary for 10 seconds
    acc = accumulateTripFix(acc, {
      latitude: 47.0,
      longitude: 19.0,
      speedMs: 0,
      timestampMs: 10_000,
    });
    // Move ~111.17 m north (0.001 deg lat at 47°N ≈ 111.17 m) over 10 seconds at 11.12 m/s
    acc = accumulateTripFix(acc, {
      latitude: 47.001,
      longitude: 19.0,
      speedMs: 11.12,
      timestampMs: 20_000,
    });

    expect(acc.tripDistanceMeters).toBeGreaterThan(110);
    expect(acc.tripDistanceMeters).toBeLessThan(113);
    expect(acc.odometerMeters).toBeCloseTo(50_000 + acc.tripDistanceMeters, 6);
    expect(acc.maxSpeedMs).toBe(11.12);
    expect(acc.movingMs).toBe(10_000);
    expect(acc.elapsedMs).toBe(20_000);
    // Moving avg (~11.12 m/s) should be ~2x total avg (~5.56 m/s)
    expect(acc.movingAvgSpeedMs).toBeCloseTo(acc.totalAvgSpeedMs * 2, 4);
  });

  it('rejects negative, NaN, and Infinity values in setOdometerMeters and createTripAccumulator', () => {
    const acc = createTripAccumulator(1_000);

    expect(() => setOdometerMeters(acc, -1)).toThrow(RangeError);
    expect(() => setOdometerMeters(acc, NaN)).toThrow(RangeError);
    expect(() => setOdometerMeters(acc, Infinity)).toThrow(RangeError);
    expect(() => createTripAccumulator(-5)).toThrow(RangeError);
    expect(() => createTripAccumulator(NaN)).toThrow(RangeError);

    const updated = setOdometerMeters(acc, 123_456);
    expect(updated.odometerMeters).toBe(123_456);
  });

  it('resets trip metrics while preserving cumulative odometer', () => {
    let acc = createTripAccumulator(20_000);
    acc = accumulateTripFix(acc, { latitude: 47.0, longitude: 19.0, speedMs: 10, timestampMs: 0 });
    acc = accumulateTripFix(acc, { latitude: 47.001, longitude: 19.0, speedMs: 12, timestampMs: 10_000 });
    const savedOdo = acc.odometerMeters;

    const reset = resetTrip(acc);
    expect(reset.tripDistanceMeters).toBe(0);
    expect(reset.maxSpeedMs).toBe(0);
    expect(reset.elapsedMs).toBe(0);
    expect(reset.movingMs).toBe(0);
    expect(reset.odometerMeters).toBe(savedOdo);
  });
});
