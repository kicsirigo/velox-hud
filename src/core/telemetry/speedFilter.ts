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
  readonly lastGnssSpeedMs: number;
  readonly consecutiveZeroFixes: number;
  readonly filteredAccelMs2: number;
  readonly hasImuAccel: boolean;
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
const ZUPT_MIN_GNSS_SPEED_MS = 1.5;
const SHAKE_GYRO_THRESHOLD_DEG_SEC = 90;
const ACCEL_LPF_TAU_SEC = 0.25;
const MIN_VEHICLE_ACCEL_MS2 = -11;
const MAX_VEHICLE_ACCEL_MS2 = 9;
const ZERO_FIX_MEASUREMENT_VARIANCE = 0.08;
const ZERO_CONVERGE_SNAP_MS = 0.4;
const DEAD_RECKONING_MIN_GNSS_SPEED_MS = 3.0;
const LOW_SPEED_DECAY_RATE = 1.8;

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
    lastGnssSpeedMs: 0,
    consecutiveZeroFixes: 0,
    filteredAccelMs2: 0,
    hasImuAccel: false,
  };
}

/**
 * 1D Velocity EKF IMU prediction step with ZUPT stationary & angular-shake gate,
 * LPF + vehicle accel bounds, dt clamping (<= 0.25s), and realistic tunnel
 * dead-reckoning decay (2.5s..15s) / expiry (>15s).
 */
export function predictSpeedWithImu(
  state: SpeedFilterState,
  longitudinalAccelMs2: number,
  dtSec: number,
  nowMs: number,
  gyroMagDegSec = 0,
): SpeedFilterState {
  if (
    !Number.isFinite(longitudinalAccelMs2) ||
    !Number.isFinite(dtSec) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(gyroMagDegSec)
  ) {
    return state;
  }

  if (state.lastFixTimestampMs === null) {
    return {
      ...state,
      speedMs: 0,
      signalState: 'lost',
      filteredAccelMs2: 0,
      hasImuAccel: false,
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
      filteredAccelMs2: 0,
      hasImuAccel: false,
      lastPredictTimestampMs: nowMs,
    };
  }

  const clampedDt = Math.min(config.maxDtSec, Math.max(config.minDtSec, dtSec));
  const isStationaryZupt = state.lastGnssSpeedMs < ZUPT_MIN_GNSS_SPEED_MS;
  const isAngularShake = Math.abs(gyroMagDegSec) > SHAKE_GYRO_THRESHOLD_DEG_SEC;

  let vPred = state.speedMs;
  let nextFilteredAccel = state.filteredAccelMs2;
  let nextHasImuAccel = state.hasImuAccel;

  if (isStationaryZupt) {
    nextFilteredAccel = 0;
    nextHasImuAccel = false;
  } else if (!isAngularShake) {
    const clampedAccel = Math.max(
      MIN_VEHICLE_ACCEL_MS2,
      Math.min(MAX_VEHICLE_ACCEL_MS2, longitudinalAccelMs2),
    );
    if (!state.hasImuAccel) {
      nextFilteredAccel = clampedAccel;
      nextHasImuAccel = true;
    } else {
      const alpha = clampedDt / (ACCEL_LPF_TAU_SEC + clampedDt);
      nextFilteredAccel = state.filteredAccelMs2 + alpha * (clampedAccel - state.filteredAccelMs2);
    }
    vPred = Math.max(0, state.speedMs + nextFilteredAccel * clampedDt);
  }

  const pPred = state.variance + config.processNoiseQ * clampedDt;

  let signalState = state.signalState;
  if (gnssAgeMs > config.deadReckoningStartMs) {
    if (state.lastGnssSpeedMs >= DEAD_RECKONING_MIN_GNSS_SPEED_MS) {
      signalState = 'dead_reckoning';
      vPred *= Math.exp(-config.deadReckoningDecayRate * clampedDt);
      if (vPred < ZERO_SNAP_THRESHOLD_MS) {
        vPred = 0;
      }
    } else {
      vPred *= Math.exp(-LOW_SPEED_DECAY_RATE * clampedDt);
      if (vPred < ZERO_SNAP_THRESHOLD_MS) {
        vPred = 0;
      }
      signalState = vPred === 0 ? 'lost' : 'weak';
    }
  }

  return {
    ...state,
    speedMs: vPred,
    variance: pPred,
    signalState,
    filteredAccelMs2: nextFilteredAccel,
    hasImuAccel: nextHasImuAccel,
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

  const consecutiveZeroFixes = z === 0 ? state.consecutiveZeroFixes + 1 : 0;
  if (z === 0) {
    rMeas = ZERO_FIX_MEASUREMENT_VARIANCE;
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

  if (z === 0 && (consecutiveZeroFixes >= 2 || nextSpeed < ZERO_CONVERGE_SNAP_MS)) {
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

  const resetAccel = z === 0 && nextSpeed === 0;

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
    lastGnssSpeedMs: z,
    consecutiveZeroFixes,
    filteredAccelMs2: resetAccel ? 0 : state.filteredAccelMs2,
    hasImuAccel: resetAccel ? false : state.hasImuAccel,
  };
}
