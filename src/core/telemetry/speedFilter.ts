import { initialBearingDegrees, vincentyDistanceMeters } from '../geo/distance';
import type { GnssFix, SignalState } from '../types';

export interface SpeedFilterConfig {
  readonly maxAccuracyMeters: number;
  readonly weakAccuracyMeters: number;
  readonly stationaryDistanceMinMeters: number;
  readonly stationarySpeedThresholdMs: number;
  readonly dopplerVariance: number;
  readonly positionDeltaVariance: number;
  readonly processNoiseQ: number;
  readonly minDtSec: number;
  readonly maxDtSec: number;
  readonly deadReckoningStartMs: number;
  readonly deadReckoningMaxMs: number;
  readonly deadReckoningDecayRate: number;
}

export interface SpeedFilterState {
  readonly config: SpeedFilterConfig;
  readonly speedMs: number;
  readonly rawSpeedMs: number | null;
  readonly variance: number;
  readonly headingDeg: number;
  readonly signalState: SignalState;
  readonly lastAcceptedFix: GnssFix | null;
  readonly lastFixTimestampMs: number | null;
  readonly lastPredictTimestampMs: number | null;
  readonly rejectedFixCount: number;
}

const DEFAULT_CONFIG: SpeedFilterConfig = {
  maxAccuracyMeters: 25,
  weakAccuracyMeters: 15,
  stationaryDistanceMinMeters: 2.5,
  stationarySpeedThresholdMs: 0.7,
  dopplerVariance: 0.09,
  positionDeltaVariance: 0.64,
  processNoiseQ: 0.8,
  minDtSec: 0.005,
  maxDtSec: 0.25,
  deadReckoningStartMs: 2_500,
  deadReckoningMaxMs: 15_000,
  deadReckoningDecayRate: 0.08,
};

const INITIAL_VARIANCE = 4.0;
const ZERO_SNAP_THRESHOLD_MS = 0.15;

export function createSpeedFilter(config?: Partial<SpeedFilterConfig>): SpeedFilterState {
  return {
    config: { ...DEFAULT_CONFIG, ...config },
    speedMs: 0,
    rawSpeedMs: null,
    variance: INITIAL_VARIANCE,
    headingDeg: 0,
    signalState: 'lost',
    lastAcceptedFix: null,
    lastFixTimestampMs: null,
    lastPredictTimestampMs: null,
    rejectedFixCount: 0,
  };
}

/**
 * 1D Velocity EKF IMU prediction step with dt clamping (<= 0.25s) and
 * tunnel dead-reckoning decay (2.5s..15s) / expiry (>15s).
 */
export function predictSpeedWithImu(
  state: SpeedFilterState,
  longitudinalAccelMs2: number,
  dtSec: number,
  nowMs: number,
): SpeedFilterState {
  if (!Number.isFinite(longitudinalAccelMs2) || !Number.isFinite(dtSec) || !Number.isFinite(nowMs)) {
    return state;
  }

  if (state.lastFixTimestampMs === null) {
    return {
      ...state,
      speedMs: 0,
      signalState: 'lost',
      lastPredictTimestampMs: nowMs,
    };
  }

  const { config } = state;
  const gnssAgeMs = Math.max(0, nowMs - state.lastFixTimestampMs);

  if (gnssAgeMs > config.deadReckoningMaxMs) {
    return {
      ...state,
      speedMs: 0,
      variance: INITIAL_VARIANCE,
      signalState: 'lost',
      lastPredictTimestampMs: nowMs,
    };
  }

  const clampedDt = Math.min(config.maxDtSec, Math.max(config.minDtSec, dtSec));
  let vPred = Math.max(0, state.speedMs + longitudinalAccelMs2 * clampedDt);
  const pPred = state.variance + config.processNoiseQ * clampedDt;

  let signalState = state.signalState;
  if (gnssAgeMs > config.deadReckoningStartMs) {
    signalState = 'dead_reckoning';
    vPred *= Math.exp(-config.deadReckoningDecayRate * clampedDt);
    if (vPred < ZERO_SNAP_THRESHOLD_MS) {
      vPred = 0;
    }
  }

  return {
    ...state,
    speedMs: vPred,
    variance: pPred,
    signalState,
    lastPredictTimestampMs: nowMs,
  };
}

function isFixValid(fix: GnssFix, maxAccuracyMeters: number): boolean {
  if (
    !Number.isFinite(fix.latitude) ||
    !Number.isFinite(fix.longitude) ||
    !Number.isFinite(fix.accuracyMeters) ||
    !Number.isFinite(fix.timestampMs)
  ) {
    return false;
  }
  if (Math.abs(fix.latitude) > 90 || Math.abs(fix.longitude) > 180) {
    return false;
  }
  return fix.accuracyMeters >= 0 && fix.accuracyMeters <= maxAccuracyMeters;
}

/**
 * GNSS accuracy gate, stationary drift deadband, Doppler priority,
 * and 1D Velocity EKF measurement update.
 */
export function updateSpeedWithGnss(state: SpeedFilterState, fix: GnssFix): SpeedFilterState {
  const { config } = state;

  if (!isFixValid(fix, config.maxAccuracyMeters)) {
    const staleLost =
      state.lastFixTimestampMs !== null &&
      fix.timestampMs - state.lastFixTimestampMs > config.deadReckoningMaxMs;
    return {
      ...state,
      speedMs: staleLost ? 0 : state.speedMs,
      signalState: staleLost ? 'lost' : state.signalState,
      rejectedFixCount: state.rejectedFixCount + 1,
    };
  }

  const signalState: SignalState =
    fix.accuracyMeters <= config.weakAccuracyMeters ? 'locked' : 'weak';

  const hasDoppler =
    fix.dopplerSpeedMs !== null && Number.isFinite(fix.dopplerSpeedMs) && fix.dopplerSpeedMs >= 0;

  let distMeters = 0;
  let z = 0;
  let rMeas = config.positionDeltaVariance;

  if (state.lastAcceptedFix !== null && fix.timestampMs > state.lastAcceptedFix.timestampMs) {
    distMeters = vincentyDistanceMeters(
      state.lastAcceptedFix.latitude,
      state.lastAcceptedFix.longitude,
      fix.latitude,
      fix.longitude,
    );
  }

  const driftRadiusMeters = Math.max(config.stationaryDistanceMinMeters, fix.accuracyMeters * 0.5);

  if (hasDoppler && fix.dopplerSpeedMs !== null) {
    z = fix.dopplerSpeedMs;
    rMeas = config.dopplerVariance;
  } else if (state.lastAcceptedFix !== null && fix.timestampMs > state.lastAcceptedFix.timestampMs) {
    const dtSec = (fix.timestampMs - state.lastAcceptedFix.timestampMs) / 1000;
    const deltaSpeed = distMeters / dtSec;
    const withinDriftRadius = distMeters < driftRadiusMeters;
    if (
      deltaSpeed < config.stationarySpeedThresholdMs ||
      (withinDriftRadius && state.speedMs < 1.5)
    ) {
      z = 0;
    } else {
      z = deltaSpeed;
    }
    rMeas = config.positionDeltaVariance;
  } else {
    z = 0;
    rMeas = config.positionDeltaVariance;
  }

  let pPred = state.variance;
  if (state.lastFixTimestampMs !== null) {
    const refTime = state.lastPredictTimestampMs ?? state.lastFixTimestampMs;
    const elapsedSec = Math.min(2.0, Math.max(0, (fix.timestampMs - refTime) / 1000));
    pPred = state.variance + config.processNoiseQ * elapsedSec;
  }

  const kalmanGain = pPred / (pPred + rMeas);
  let nextSpeed = Math.max(0, state.speedMs + kalmanGain * (z - state.speedMs));
  const nextVariance = (1 - kalmanGain) * pPred;

  if (z === 0 && nextSpeed < ZERO_SNAP_THRESHOLD_MS) {
    nextSpeed = 0;
  }

  let nextHeading = state.headingDeg;
  if (fix.headingDeg !== null && Number.isFinite(fix.headingDeg)) {
    nextHeading = ((fix.headingDeg % 360) + 360) % 360;
  } else if (
    state.lastAcceptedFix !== null &&
    distMeters >= driftRadiusMeters &&
    nextSpeed >= config.stationarySpeedThresholdMs
  ) {
    nextHeading = initialBearingDegrees(
      state.lastAcceptedFix.latitude,
      state.lastAcceptedFix.longitude,
      fix.latitude,
      fix.longitude,
    );
  }

  return {
    ...state,
    speedMs: nextSpeed,
    rawSpeedMs: z,
    variance: nextVariance,
    headingDeg: nextHeading,
    signalState,
    lastAcceptedFix: fix,
    lastFixTimestampMs: fix.timestampMs,
    lastPredictTimestampMs: fix.timestampMs,
  };
}
