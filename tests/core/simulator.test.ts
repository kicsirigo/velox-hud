import { describe, it, expect, vi, afterEach } from 'vitest';
import { createDriveSimulator } from '../../src/core/sensors/simulator';
import type { GnssFix, RawImuSample } from '../../src/core/types';

describe('createDriveSimulator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('scenic scenario emits deterministic advancing WGS-84 fixes, speed ramp, lateral G, and roll/pitch', () => {
    vi.useFakeTimers();
    const fixes: GnssFix[] = [];
    const imuSamples: RawImuSample[] = [];

    const sim = createDriveSimulator('scenic', {
      tickIntervalMs: 100,
      startTimestampMs: 1700000000000,
    });

    expect(sim.kind).toBe('simulator');
    sim.start({
      onGnssFix: (f) => fixes.push(f),
      onImuSample: (s) => imuSamples.push(s),
    });

    vi.advanceTimersByTime(15000);
    sim.stop();

    expect(fixes.length).toBeGreaterThanOrEqual(14);
    expect(imuSamples.length).toBeGreaterThanOrEqual(140);

    // Coordinates are valid WGS-84 and advance over time
    const first = fixes[0]!;
    const last = fixes[fixes.length - 1]!;
    expect(first.latitude).toBeGreaterThanOrEqual(-90);
    expect(first.latitude).toBeLessThanOrEqual(90);
    expect(first.longitude).toBeGreaterThanOrEqual(-180);
    expect(first.longitude).toBeLessThanOrEqual(180);
    expect(last.latitude !== first.latitude || last.longitude !== first.longitude).toBe(true);

    // Positive speed ramp
    const maxSpeed = Math.max(...fixes.map((f) => f.dopplerSpeedMs ?? 0));
    expect(maxSpeed).toBeGreaterThan(12);
    expect(last.dopplerSpeedMs ?? 0).toBeGreaterThan(first.dopplerSpeedMs ?? 0);

    // Cornering lateral acceleration (ax) and pitch/roll tilt reflected in IMU
    const maxAbsAx = Math.max(...imuSamples.map((s) => Math.abs(s.ax)));
    expect(maxAbsAx).toBeGreaterThan(0.5);
    const hasNonZeroGyro = imuSamples.some(
      (s) => Math.abs(s.gx ?? 0) > 0.01 || Math.abs(s.gy ?? 0) > 0.01,
    );
    expect(hasNonZeroGyro).toBe(true);
  });

  it('highway scenario ramps to highway speeds (> 30 m/s)', () => {
    vi.useFakeTimers();
    const fixes: GnssFix[] = [];
    const sim = createDriveSimulator('highway', {
      tickIntervalMs: 100,
      startTimestampMs: 1700000000000,
    });

    sim.start({
      onGnssFix: (f) => fixes.push(f),
      onImuSample: () => {},
    });

    vi.advanceTimersByTime(20000);
    sim.stop();

    const maxSpeed = Math.max(...fixes.map((f) => f.dopplerSpeedMs ?? 0));
    expect(maxSpeed).toBeGreaterThan(30);
  });

  it('tunnel_test scenario produces a 5-second GNSS blackout while IMU continues, then resumes', () => {
    vi.useFakeTimers();
    const fixes: GnssFix[] = [];
    const imuSamples: RawImuSample[] = [];
    const startMs = 1700000000000;

    const sim = createDriveSimulator('tunnel_test', {
      tickIntervalMs: 100,
      startTimestampMs: startMs,
    });

    sim.start({
      onGnssFix: (f) => fixes.push(f),
      onImuSample: (s) => imuSamples.push(s),
    });

    vi.advanceTimersByTime(16000);
    sim.stop();

    // IMU samples should be continuous throughout the 16s (~160 samples)
    expect(imuSamples.length).toBeGreaterThanOrEqual(150);

    // Verify there is a >= 5000ms gap between consecutive GNSS fixes (the tunnel blackout)
    let maxGapMs = 0;
    for (let i = 1; i < fixes.length; i++) {
      const gap = fixes[i]!.timestampMs - fixes[i - 1]!.timestampMs;
      if (gap > maxGapMs) maxGapMs = gap;
    }
    expect(maxGapMs).toBeGreaterThanOrEqual(5000);

    // And fixes resume after the blackout
    const lastFix = fixes[fixes.length - 1]!;
    expect(lastFix.timestampMs - startMs).toBeGreaterThanOrEqual(12000);
  });

  it('stop() halts all emissions immediately', () => {
    vi.useFakeTimers();
    const fixes: GnssFix[] = [];
    const sim = createDriveSimulator('scenic', { tickIntervalMs: 100 });

    sim.start({
      onGnssFix: (f) => fixes.push(f),
      onImuSample: () => {},
    });

    vi.advanceTimersByTime(3000);
    sim.stop();
    const countAtStop = fixes.length;

    vi.advanceTimersByTime(5000);
    expect(fixes.length).toBe(countAtStop);
  });
});
