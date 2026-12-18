import type { ImuDynamics, RawImuSample } from '../types';

export const STANDARD_GRAVITY_MS2 = 9.80665;
const GRAVITY_TAU_SEC = 0.4;
const COMPLEMENTARY_ALPHA = 0.96;
const MIN_DT_SEC = 0.005;
const MAX_DT_SEC = 0.25;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface ImuProcessorState {
  readonly gravityX: number;
  readonly gravityY: number;
  readonly gravityZ: number;
  readonly initialized: boolean;
  readonly rawRollDeg: number;
  readonly rawPitchDeg: number;
  readonly rollOffsetDeg: number;
  readonly pitchOffsetDeg: number;
  readonly isCalibrated: boolean;
  readonly lastTimestampMs: number | null;
  readonly dynamics: ImuDynamics;
}

const ZERO_DYNAMICS: ImuDynamics = {
  longitudinalG: 0,
  lateralG: 0,
  totalG: 0,
  peakLongitudinalG: 0,
  peakLateralG: 0,
  peakTotalG: 0,
  rollDeg: 0,
  pitchDeg: 0,
  isCalibrated: false,
};

export function createImuState(): ImuProcessorState {
  return {
    gravityX: 0,
    gravityY: 0,
    gravityZ: STANDARD_GRAVITY_MS2,
    initialized: false,
    rawRollDeg: 0,
    rawPitchDeg: 0,
    rollOffsetDeg: 0,
    pitchOffsetDeg: 0,
    isCalibrated: false,
    lastTimestampMs: null,
    dynamics: { ...ZERO_DYNAMICS },
  };
}

function computeAccelAngles(gx: number, gy: number, gz: number): { rollDeg: number; pitchDeg: number } {
  const rollDeg = gx === 0 && gz === 0 ? 0 : Math.atan2(gx, gz) * RAD_TO_DEG;
  const xzNorm = Math.hypot(gx, gz);
  const pitchDeg = gy === 0 && xzNorm === 0 ? 0 : Math.atan2(gy, xzNorm) * RAD_TO_DEG;
  return { rollDeg, pitchDeg };
}

/**
 * Captures the current gravity-derived mounting orientation as the zero tare reference
 * so vehicle roll/pitch and horizontal G-force axes align regardless of phone mount angle.
 */
export function calibrateImuTare(state: ImuProcessorState): ImuProcessorState {
  const { rollDeg, pitchDeg } = computeAccelAngles(state.gravityX, state.gravityY, state.gravityZ);
  return {
    ...state,
    rawRollDeg: rollDeg,
    rawPitchDeg: pitchDeg,
    rollOffsetDeg: rollDeg,
    pitchOffsetDeg: pitchDeg,
    isCalibrated: true,
    dynamics: {
      ...state.dynamics,
      rollDeg: 0,
      pitchDeg: 0,
      isCalibrated: true,
    },
  };
}

/**
 * Rotates device-frame linear acceleration into the vehicle's leveled horizontal frame
 * using the tared pitch and roll offsets.
 */
function projectToVehicleHorizontal(
  linX: number,
  linY: number,
  linZ: number,
  rollOffsetDeg: number,
  pitchOffsetDeg: number,
): { lateralMs2: number; longitudinalMs2: number } {
  const pitchRad = -pitchOffsetDeg * DEG_TO_RAD;
  const rollRad = -rollOffsetDeg * DEG_TO_RAD;

  // Undo pitch around X axis
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const y1 = linY * cosP - linZ * sinP;
  const z1 = linY * sinP + linZ * cosP;

  // Undo roll around Y axis
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);
  const x2 = linX * cosR + z1 * sinR;

  return { lateralMs2: x2, longitudinalMs2: y1 };
}

/**
 * Processes a raw accelerometer (+ optional gyroscope) sample:
 * 1. Separates Earth gravity via frame-rate-independent exponential LPF (tau = 0.4s)
 * 2. Projects linear acceleration onto vehicle longitudinal & lateral axes
 * 3. Fuses roll & pitch via complementary filter (0.96 gyro / 0.04 accel)
 * 4. Tracks peak G-force magnitudes
 */
export function processImuSample(
  state: ImuProcessorState,
  sample: RawImuSample,
): ImuProcessorState {
  if (
    !Number.isFinite(sample.ax) ||
    !Number.isFinite(sample.ay) ||
    !Number.isFinite(sample.az) ||
    !Number.isFinite(sample.timestampMs)
  ) {
    return state;
  }

  if (!state.initialized || state.lastTimestampMs === null) {
    const { rollDeg, pitchDeg } = computeAccelAngles(sample.ax, sample.ay, sample.az);
    const calibratedRoll = rollDeg - state.rollOffsetDeg;
    const calibratedPitch = pitchDeg - state.pitchOffsetDeg;
    return {
      ...state,
      gravityX: sample.ax,
      gravityY: sample.ay,
      gravityZ: sample.az,
      initialized: true,
      rawRollDeg: rollDeg,
      rawPitchDeg: pitchDeg,
      lastTimestampMs: sample.timestampMs,
      dynamics: {
        ...state.dynamics,
        longitudinalG: 0,
        lateralG: 0,
        totalG: 0,
        rollDeg: calibratedRoll,
        pitchDeg: calibratedPitch,
        isCalibrated: state.isCalibrated,
      },
    };
  }

  const rawDtSec = (sample.timestampMs - state.lastTimestampMs) / 1000;
  const dtSec = Math.min(MAX_DT_SEC, Math.max(MIN_DT_SEC, rawDtSec));
  const alpha = GRAVITY_TAU_SEC / (GRAVITY_TAU_SEC + dtSec);

  const gravityX = alpha * state.gravityX + (1 - alpha) * sample.ax;
  const gravityY = alpha * state.gravityY + (1 - alpha) * sample.ay;
  const gravityZ = alpha * state.gravityZ + (1 - alpha) * sample.az;

  const linX = sample.ax - gravityX;
  const linY = sample.ay - gravityY;
  const linZ = sample.az - gravityZ;

  const { lateralMs2, longitudinalMs2 } = projectToVehicleHorizontal(
    linX,
    linY,
    linZ,
    state.rollOffsetDeg,
    state.pitchOffsetDeg,
  );

  const lateralG = lateralMs2 / STANDARD_GRAVITY_MS2;
  const longitudinalG = longitudinalMs2 / STANDARD_GRAVITY_MS2;
  const totalG = Math.hypot(lateralG, longitudinalG);

  const accelAngles = computeAccelAngles(gravityX, gravityY, gravityZ);
  const gyroX = sample.gx !== undefined && Number.isFinite(sample.gx) ? sample.gx : 0;
  const gyroY = sample.gy !== undefined && Number.isFinite(sample.gy) ? sample.gy : 0;

  const rawRollDeg =
    COMPLEMENTARY_ALPHA * (state.rawRollDeg + gyroX * dtSec) +
    (1 - COMPLEMENTARY_ALPHA) * accelAngles.rollDeg;
  const rawPitchDeg =
    COMPLEMENTARY_ALPHA * (state.rawPitchDeg + gyroY * dtSec) +
    (1 - COMPLEMENTARY_ALPHA) * accelAngles.pitchDeg;

  const rollDeg = rawRollDeg - state.rollOffsetDeg;
  const pitchDeg = rawPitchDeg - state.pitchOffsetDeg;

  return {
    ...state,
    gravityX,
    gravityY,
    gravityZ,
    rawRollDeg,
    rawPitchDeg,
    lastTimestampMs: sample.timestampMs,
    dynamics: {
      longitudinalG,
      lateralG,
      totalG,
      peakLongitudinalG: Math.max(state.dynamics.peakLongitudinalG, Math.abs(longitudinalG)),
      peakLateralG: Math.max(state.dynamics.peakLateralG, Math.abs(lateralG)),
      peakTotalG: Math.max(state.dynamics.peakTotalG, totalG),
      rollDeg,
      pitchDeg,
      isCalibrated: state.isCalibrated,
    },
  };
}

/**
 * Resets latched peak G-force values to zero while preserving gravity filter and tare state.
 */
export function resetPeakGForce(state: ImuProcessorState): ImuProcessorState {
  return {
    ...state,
    dynamics: {
      ...state.dynamics,
      peakLongitudinalG: 0,
      peakLateralG: 0,
      peakTotalG: 0,
    },
  };
}

/**
 * Advances an unbounded cumulative angle toward `targetBearingDeg` along the shortest
 * angular arc (<= 180°), preventing 359° -> 1° backwards spin artifacts.
 */
export function shortestArcStep(currentCumulativeDeg: number, targetBearingDeg: number): number {
  if (!Number.isFinite(currentCumulativeDeg) || !Number.isFinite(targetBearingDeg)) {
    throw new RangeError('Angles must be finite numbers');
  }
  const normalizedCurrent = ((currentCumulativeDeg % 360) + 360) % 360;
  const normalizedTarget = ((targetBearingDeg % 360) + 360) % 360;
  const delta = ((normalizedTarget - normalizedCurrent + 540) % 360) - 180;
  return currentCumulativeDeg + delta;
}
