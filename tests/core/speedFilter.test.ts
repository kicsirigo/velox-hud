import { describe, expect, it } from 'vitest';
import type { GnssFix } from '../../src/core/types';
import {
  createSpeedFilter,
  predictSpeedWithImu,
  updateSpeedWithGnss,
} from '../../src/core/telemetry/speedFilter';

function makeFix(overrides: Partial<GnssFix> = {}): GnssFix {
  return {
    latitude: 47.4979,
    longitude: 19.0402,
    accuracyMeters: 8,
    dopplerSpeedMs: null,
    headingDeg: null,
    altitudeMeters: 120,
    altitudeAccuracyMeters: 5,
    timestampMs: 1_000,
    ...overrides,
  };
}

describe('GNSS drift gate, Doppler priority & 1D velocity EKF', () => {
  it('rejects high-accuracy-error fixes (> 25 m) without polluting velocity', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 15, timestampMs: 1_000 }));
    const beforeSpeed = state.speedMs;

    state = updateSpeedWithGnss(
      state,
      makeFix({
        latitude: 47.51,
        accuracyMeters: 45,
        dopplerSpeedMs: 90,
        timestampMs: 2_000,
      }),
    );

    expect(state.speedMs).toBe(beforeSpeed);
    expect(state.rejectedFixCount).toBe(1);
  });

  it('clamps stationary GPS drift (3 m jump within 12 m accuracy, null Doppler) to 0 m/s (Review Focus #5)', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(
      state,
      makeFix({ latitude: 47.4979, longitude: 19.0402, accuracyMeters: 12, timestampMs: 1_000 }),
    );
    // ~3 m north (0.000027 deg lat ≈ 3.0 m)
    state = updateSpeedWithGnss(
      state,
      makeFix({ latitude: 47.497927, longitude: 19.0402, accuracyMeters: 12, timestampMs: 2_000 }),
    );

    expect(state.speedMs).toBe(0);
    expect(state.signalState).toBe('locked');
  });

  it('prefers Doppler speed over noisy position delta', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(
      state,
      makeFix({ latitude: 47.4979, longitude: 19.0402, dopplerSpeedMs: 20, timestampMs: 1_000 }),
    );
    // Position barely changed (noisy), but Doppler reports 20 m/s
    state = updateSpeedWithGnss(
      state,
      makeFix({ latitude: 47.497905, longitude: 19.0402, dopplerSpeedMs: 20, timestampMs: 2_000 }),
    );

    expect(state.speedMs).toBeGreaterThan(18.5);
    expect(state.speedMs).toBeLessThanOrEqual(20.5);
  });

  it('uses IMU prediction to track 2.5 m/s² acceleration between GNSS fixes', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 10, timestampMs: 1_000 }));
    const initialSpeed = state.speedMs;

    // 10 IMU steps at 10 Hz (0.1 s each = 1.0 s total) under +2.5 m/s²
    for (let i = 1; i <= 10; i += 1) {
      state = predictSpeedWithImu(state, 2.5, 0.1, 1_000 + i * 100);
    }

    expect(state.speedMs).toBeCloseTo(initialSpeed + 2.5, 1);
    expect(state.signalState).toBe('locked');
  });

  it('maintains decaying dead-reckoning during a 5 s tunnel and expires to lost past 15 s', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 25, timestampMs: 1_000 }));
    // Stabilize at 25 m/s
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 25, timestampMs: 2_000 }));
    const entrySpeed = state.speedMs;

    // 5 seconds without GNSS (t = 2_000 -> 7_000 in 200ms steps, zero accel)
    for (let t = 2_200; t <= 7_000; t += 200) {
      state = predictSpeedWithImu(state, 0, 0.2, t);
    }

    expect(state.signalState).toBe('dead_reckoning');
    expect(state.speedMs).toBeGreaterThan(10);
    expect(state.speedMs).toBeLessThan(entrySpeed);

    // Past 15 s outage (t = 18_000, age = 16 s > 15 s)
    state = predictSpeedWithImu(state, 0, 0.2, 18_000);
    expect(state.signalState).toBe('lost');
    expect(state.speedMs).toBe(0);
  });

  it('clamps huge tab-sleep dtSec = 60 without velocity explosion (Review Focus #1)', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 10, timestampMs: 1_000 }));

    // Tab woke up with dtSec = 60 and residual 2.0 m/s² accel bias, still within GNSS age window
    const predicted = predictSpeedWithImu(state, 2.0, 60, 2_000);

    // Clamped dt <= 0.25s -> max delta = 2.0 * 0.25 = 0.5 m/s
    expect(predicted.speedMs).toBeLessThanOrEqual(state.speedMs + 0.51);
    expect(predicted.speedMs).toBeGreaterThanOrEqual(state.speedMs);
  });

  it('keeps speed at 0 m/s when phone is shaken at ±25 m/s² while stationary (ZUPT gate)', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 0, timestampMs: 1_000 }));
    expect(state.speedMs).toBe(0);

    // 2 seconds of vigorous ±25 m/s² shaking at 50 Hz (20 ms steps)
    for (let i = 1; i <= 100; i += 1) {
      const accel = i % 2 === 0 ? 25 : -25;
      state = predictSpeedWithImu(state, accel, 0.02, 1_000 + i * 20, 0);
    }

    expect(state.speedMs).toBe(0);
  });

  it('skips IMU speed integration when angular shake rate exceeds 90 deg/s', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 12, timestampMs: 1_000 }));
    const beforeSpeed = state.speedMs;

    // 20 frames of +8 m/s² while spinning/shaking phone at 150 deg/s
    for (let i = 1; i <= 20; i += 1) {
      state = predictSpeedWithImu(state, 8.0, 0.05, 1_000 + i * 50, 150);
    }

    expect(state.speedMs).toBe(beforeSpeed);
  });

  it('converges from 16.7 m/s (60 km/h) to 0 m/s within 2 consecutive zero GNSS fixes', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 16.7, timestampMs: 1_000 }));
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 16.7, timestampMs: 2_000 }));
    expect(state.speedMs).toBeGreaterThan(16);

    // First zero fix: drops sharply
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 0, timestampMs: 3_000 }));
    expect(state.speedMs).toBeLessThan(3);

    // Second consecutive zero fix: snaps cleanly to 0
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 0, timestampMs: 4_000 }));
    expect(state.speedMs).toBe(0);
    expect(state.consecutiveZeroFixes).toBe(2);
  });

  it('does not enter dead_reckoning below 3.0 m/s and decays rapidly to 0 within ~1.5 s', () => {
    let state = createSpeedFilter();
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 2.0, timestampMs: 1_000 }));
    state = updateSpeedWithGnss(state, makeFix({ dopplerSpeedMs: 2.0, timestampMs: 2_000 }));

    // Advance past deadReckoningStartMs (2.5 s) + 1.5 s of decay (t = 4_500 -> 6_000)
    for (let t = 4_600; t <= 6_100; t += 100) {
      state = predictSpeedWithImu(state, 0, 0.1, t);
    }

    expect(state.signalState).not.toBe('dead_reckoning');
    expect(state.speedMs).toBe(0);
  });
});
