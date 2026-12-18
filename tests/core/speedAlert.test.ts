import { describe, expect, it } from 'vitest';
import { createSpeedAlertState, evaluateSpeedAlert } from '../../src/core/telemetry/speedAlert';

describe('speed limit alert hysteresis & chime cooldown (Review Focus #4)', () => {
  // 50 km/h = 13.8889 m/s; 49 km/h = 13.6111 m/s; 48 km/h = 13.3333 m/s
  const LIMIT_50_KMH = 50 / 3.6;

  it('activates at limit, stays latched within 2 km/h hysteresis band, and clears below 48 km/h', () => {
    let state = createSpeedAlertState();

    // Below limit -> inactive
    let res = evaluateSpeedAlert(state, 49.5 / 3.6, LIMIT_50_KMH, 1_000);
    expect(res.isOverspeed).toBe(false);
    expect(res.shouldChime).toBe(false);
    state = res.state;

    // Crosses 50 km/h -> activates & chimes
    res = evaluateSpeedAlert(state, 50.1 / 3.6, LIMIT_50_KMH, 2_000);
    expect(res.isOverspeed).toBe(true);
    expect(res.shouldChime).toBe(true);
    state = res.state;

    // Drops to 49 km/h (within 2 km/h hysteresis) -> stays active, no chime (cooldown)
    res = evaluateSpeedAlert(state, 49.0 / 3.6, LIMIT_50_KMH, 3_000);
    expect(res.isOverspeed).toBe(true);
    expect(res.shouldChime).toBe(false);
    state = res.state;

    // Drops below 48 km/h (13.30 m/s < 13.3333 m/s) -> clears
    res = evaluateSpeedAlert(state, 13.3, LIMIT_50_KMH, 4_000);
    expect(res.isOverspeed).toBe(false);
    expect(res.shouldChime).toBe(false);
  });

  it('enforces 4000 ms chime cooldown while continuously overspeeding', () => {
    let state = createSpeedAlertState();

    // Trigger at t = 10_000
    let res = evaluateSpeedAlert(state, 15, LIMIT_50_KMH, 10_000);
    expect(res.shouldChime).toBe(true);
    state = res.state;

    // At t = 13_999 (3999 ms elapsed) -> suppressed
    res = evaluateSpeedAlert(state, 15, LIMIT_50_KMH, 13_999);
    expect(res.isOverspeed).toBe(true);
    expect(res.shouldChime).toBe(false);
    state = res.state;

    // At t = 14_000 (4000 ms elapsed) -> chimes again
    res = evaluateSpeedAlert(state, 15, LIMIT_50_KMH, 14_000);
    expect(res.isOverspeed).toBe(true);
    expect(res.shouldChime).toBe(true);
  });

  it('disables alert when limit is null and suppresses chime when muted', () => {
    const state = createSpeedAlertState();

    const noLimit = evaluateSpeedAlert(state, 50, null, 1_000);
    expect(noLimit.isOverspeed).toBe(false);
    expect(noLimit.shouldChime).toBe(false);

    const muted = evaluateSpeedAlert(state, 20, LIMIT_50_KMH, 1_000, true);
    expect(muted.isOverspeed).toBe(true);
    expect(muted.shouldChime).toBe(false);
  });
});
