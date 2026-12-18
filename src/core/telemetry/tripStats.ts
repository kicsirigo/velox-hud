import { vincentyDistanceMeters } from '../geo/distance';

export const MOVING_SPEED_THRESHOLD_MS = 0.5;

export interface AcceptedFix {
  readonly latitude: number;
  readonly longitude: number;
  readonly speedMs: number;
  readonly timestampMs: number;
}

export interface TripAccumulator {
  readonly tripDistanceMeters: number;
  readonly odometerMeters: number;
  readonly maxSpeedMs: number;
  readonly elapsedMs: number;
  readonly movingMs: number;
  readonly movingAvgSpeedMs: number;
  readonly totalAvgSpeedMs: number;
  readonly startedAtMs: number | null;
  readonly lastFix: AcceptedFix | null;
  readonly fixCount: number;
}

function assertValidOdometer(meters: number): void {
  if (!Number.isFinite(meters) || meters < 0) {
    throw new RangeError('Odometer value must be a finite non-negative number');
  }
}

export function createTripAccumulator(initialOdometerMeters: number): TripAccumulator {
  assertValidOdometer(initialOdometerMeters);
  return {
    tripDistanceMeters: 0,
    odometerMeters: initialOdometerMeters,
    maxSpeedMs: 0,
    elapsedMs: 0,
    movingMs: 0,
    movingAvgSpeedMs: 0,
    totalAvgSpeedMs: 0,
    startedAtMs: null,
    lastFix: null,
    fixCount: 0,
  };
}

/**
 * Accumulates an accepted GNSS fix into trip statistics and total odometer.
 * Ignores stationary jitter (< 0.5 m/s) so red-light drift never adds ghost distance.
 */
export function accumulateTripFix(acc: TripAccumulator, fix: AcceptedFix): TripAccumulator {
  if (
    !Number.isFinite(fix.latitude) ||
    !Number.isFinite(fix.longitude) ||
    !Number.isFinite(fix.speedMs) ||
    !Number.isFinite(fix.timestampMs)
  ) {
    return acc;
  }

  const safeSpeed = Math.max(0, fix.speedMs);

  if (acc.lastFix === null) {
    return {
      ...acc,
      startedAtMs: fix.timestampMs,
      lastFix: fix,
      fixCount: 1,
      maxSpeedMs: safeSpeed >= MOVING_SPEED_THRESHOLD_MS ? safeSpeed : 0,
    };
  }

  if (fix.timestampMs <= acc.lastFix.timestampMs) {
    return acc;
  }

  const dtMs = fix.timestampMs - acc.lastFix.timestampMs;
  const elapsedMs = acc.elapsedMs + dtMs;
  const isMoving = safeSpeed >= MOVING_SPEED_THRESHOLD_MS;

  let tripDistanceMeters = acc.tripDistanceMeters;
  let odometerMeters = acc.odometerMeters;
  let movingMs = acc.movingMs;
  let maxSpeedMs = acc.maxSpeedMs;

  if (isMoving) {
    const deltaDist = vincentyDistanceMeters(
      acc.lastFix.latitude,
      acc.lastFix.longitude,
      fix.latitude,
      fix.longitude,
    );
    tripDistanceMeters += deltaDist;
    odometerMeters += deltaDist;
    movingMs += dtMs;
    maxSpeedMs = Math.max(maxSpeedMs, safeSpeed);
  }

  const movingAvgSpeedMs = movingMs > 0 ? tripDistanceMeters / (movingMs / 1000) : 0;
  const totalAvgSpeedMs = elapsedMs > 0 ? tripDistanceMeters / (elapsedMs / 1000) : 0;

  return {
    ...acc,
    tripDistanceMeters,
    odometerMeters,
    maxSpeedMs,
    elapsedMs,
    movingMs,
    movingAvgSpeedMs,
    totalAvgSpeedMs,
    lastFix: fix,
    fixCount: acc.fixCount + 1,
  };
}

/**
 * Sets the cumulative odometer reading in meters, rejecting negative, NaN, or Infinity values.
 */
export function setOdometerMeters(acc: TripAccumulator, meters: number): TripAccumulator {
  assertValidOdometer(meters);
  return {
    ...acc,
    odometerMeters: meters,
  };
}

/**
 * Resets current trip counters to zero while preserving the cumulative odometer.
 */
export function resetTrip(acc: TripAccumulator): TripAccumulator {
  return createTripAccumulator(acc.odometerMeters);
}
