import { describe, expect, it } from 'vitest';
import {
  calibrateImuTare,
  createImuState,
  processImuSample,
  resetPeakGForce,
  shortestArcStep,
} from '../../src/core/telemetry/imu';

const G = 9.80665;

describe('IMU gravity separation, tare calibration & shortest-arc heading', () => {
  it('reports ~0.00 G linear accel and 0 deg roll/pitch for a flat resting phone', () => {
    let state = createImuState();
    state = processImuSample(state, { ax: 0, ay: 0, az: G, timestampMs: 1_000 });
    state = processImuSample(state, { ax: 0, ay: 0, az: G, timestampMs: 1_020 });

    expect(state.dynamics.lateralG).toBeCloseTo(0, 3);
    expect(state.dynamics.longitudinalG).toBeCloseTo(0, 3);
    expect(state.dynamics.totalG).toBeCloseTo(0, 3);
    expect(state.dynamics.rollDeg).toBeCloseTo(0, 2);
    expect(state.dynamics.pitchDeg).toBeCloseTo(0, 2);
  });

  it('zeroes pitch and reports 0.00 G at rest after calibrateImuTare on a 30 deg tilted mount', () => {
    const tiltRad = (30 * Math.PI) / 180;
    const ay = G * Math.sin(tiltRad);
    const az = G * Math.cos(tiltRad);

    let state = createImuState();
    state = processImuSample(state, { ax: 0, ay, az, timestampMs: 1_000 });
    expect(state.dynamics.pitchDeg).toBeCloseTo(30, 1);

    state = calibrateImuTare(state);
    expect(state.dynamics.isCalibrated).toBe(true);
    expect(Math.abs(state.dynamics.pitchDeg)).toBeLessThanOrEqual(0.1);

    state = processImuSample(state, { ax: 0, ay, az, timestampMs: 1_020 });
    expect(Math.abs(state.dynamics.pitchDeg)).toBeLessThanOrEqual(0.1);
    expect(state.dynamics.longitudinalG).toBeCloseTo(0, 2);
    expect(state.dynamics.lateralG).toBeCloseTo(0, 2);
  });

  it('measures ~0.50 G lateral accel and latches peakLateralG >= 0.45 until reset', () => {
    let state = createImuState();
    state = processImuSample(state, { ax: 0, ay: 0, az: G, timestampMs: 1_000 });
    // Sudden sustained 4.903 m/s² (0.50 G) lateral cornering force
    state = processImuSample(state, { ax: 4.903325, ay: 0, az: G, timestampMs: 1_020 });

    expect(state.dynamics.lateralG).toBeGreaterThanOrEqual(0.45);
    expect(state.dynamics.lateralG).toBeLessThanOrEqual(0.55);
    expect(state.dynamics.peakLateralG).toBeGreaterThanOrEqual(0.45);

    // Return to straight-line rest -> peak remains latched
    state = processImuSample(state, { ax: 0, ay: 0, az: G, timestampMs: 1_040 });
    expect(state.dynamics.peakLateralG).toBeGreaterThanOrEqual(0.45);

    // Reset peaks
    state = resetPeakGForce(state);
    expect(state.dynamics.peakLateralG).toBe(0);
    expect(state.dynamics.peakLongitudinalG).toBe(0);
    expect(state.dynamics.peakTotalG).toBe(0);
  });

  it('interpolates compass heading along the shortest arc across 355 -> 5 and 5 -> 355 (Review Focus #2)', () => {
    expect(shortestArcStep(355, 5)).toBe(365);
    expect(shortestArcStep(5, 355)).toBe(-5);
    expect(shortestArcStep(365, 355)).toBe(355);
    expect(shortestArcStep(720, 10)).toBe(730);
    expect(shortestArcStep(-5, 5)).toBe(5);
  });
});
