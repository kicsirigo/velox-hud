import type {
  DriveScenario,
  GnssFix,
  RawImuSample,
  TelemetryCallbacks,
  TelemetrySource,
} from '../types';

export interface DriveSimulatorOptions {
  /** Simulation step interval in milliseconds (default 100 ms = 10 Hz IMU, 1 Hz GNSS). */
  readonly tickIntervalMs?: number;
  /** Deterministic starting epoch timestamp in milliseconds. */
  readonly startTimestampMs?: number;
}

const GRAVITY_MS2 = 9.80665;
const EARTH_RADIUS_M = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Advance a WGS-84 coordinate along a constant bearing by distanceMeters.
 */
function advanceCoordinate(
  latDeg: number,
  lonDeg: number,
  headingDeg: number,
  distanceMeters: number,
): { latitude: number; longitude: number } {
  if (distanceMeters <= 0) {
    return { latitude: latDeg, longitude: lonDeg };
  }
  const lat1 = latDeg * DEG_TO_RAD;
  const lon1 = lonDeg * DEG_TO_RAD;
  const brng = headingDeg * DEG_TO_RAD;
  const angDist = distanceMeters / EARTH_RADIUS_M;

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAng = Math.sin(angDist);
  const cosAng = Math.cos(angDist);

  const lat2 = Math.asin(sinLat1 * cosAng + cosLat1 * sinAng * Math.cos(brng));
  const lon2 =
    lon1 + Math.atan2(Math.sin(brng) * sinAng * cosLat1, cosAng - sinLat1 * Math.sin(lat2));

  const wrappedLon = ((((lon2 * RAD_TO_DEG) + 540) % 360) - 180);
  return {
    latitude: Math.max(-90, Math.min(90, lat2 * RAD_TO_DEG)),
    longitude: wrappedLon,
  };
}

interface ScenarioKinematics {
  readonly targetSpeedMs: number;
  readonly yawRateDegPerSec: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly pitchRateDegPerSec: number;
  readonly rollRateDegPerSec: number;
  readonly altitudeMeters: number;
  readonly gnssBlackout: boolean;
}

function evaluateScenario(scenario: DriveScenario, tSec: number): ScenarioKinematics {
  if (scenario === 'highway') {
    // Smooth acceleration ramp 0 -> 36 m/s (~130 km/h) over ~14s, then steady cruise with gentle lane sweep
    const targetSpeedMs = 36 * (1 - Math.exp(-tSec / 5.5)) + 1.5 * Math.sin(tSec * 0.2);
    const yawRateDegPerSec = 3.5 * Math.sin(tSec * 0.25);
    const pitchDeg = 1.2 * Math.sin(tSec * 0.15);
    const rollDeg = 1.5 * Math.sin(tSec * 0.25);
    const pitchRateDegPerSec = 1.2 * 0.15 * Math.cos(tSec * 0.15);
    const rollRateDegPerSec = 1.5 * 0.25 * Math.cos(tSec * 0.25);
    const altitudeMeters = 120 + 18 * Math.sin(tSec * 0.08);
    return {
      targetSpeedMs: Math.max(0, targetSpeedMs),
      yawRateDegPerSec,
      pitchDeg,
      rollDeg,
      pitchRateDegPerSec,
      rollRateDegPerSec,
      altitudeMeters,
      gnssBlackout: false,
    };
  }

  if (scenario === 'tunnel_test') {
    // Accelerate to ~25 m/s (90 km/h), enter a 5-second GNSS blackout from t = 5s to t = 10s
    const targetSpeedMs = 25 * (1 - Math.exp(-tSec / 2.2));
    const yawRateDegPerSec = 2.0 * Math.sin(tSec * 0.3);
    const pitchDeg = tSec >= 5 && tSec < 10 ? -2.5 : 0.8 * Math.sin(tSec * 0.2);
    const rollDeg = 1.0 * Math.sin(tSec * 0.3);
    const pitchRateDegPerSec = 0.8 * 0.2 * Math.cos(tSec * 0.2);
    const rollRateDegPerSec = 1.0 * 0.3 * Math.cos(tSec * 0.3);
    const altitudeMeters = 105 - (tSec >= 5 && tSec < 10 ? 8 : 0);
    const gnssBlackout = tSec >= 5.0 && tSec < 10.0;
    return {
      targetSpeedMs: Math.max(0, targetSpeedMs),
      yawRateDegPerSec,
      pitchDeg,
      rollDeg,
      pitchRateDegPerSec,
      rollRateDegPerSec,
      altitudeMeters,
      gnssBlackout,
    };
  }

  // 'scenic': winding mountain road with speed ramp 0 -> ~22 m/s, cornering lateral G & rolling hills
  const targetSpeedMs =
    20 * (1 - Math.exp(-tSec / 3.5)) + 3.0 * Math.sin(tSec * 0.35);
  const yawRateDegPerSec = 12.0 * Math.sin(tSec * 0.45);
  const pitchDeg = 4.0 * Math.sin(tSec * 0.3);
  const rollDeg = 5.5 * Math.sin(tSec * 0.45);
  const pitchRateDegPerSec = 4.0 * 0.3 * Math.cos(tSec * 0.3);
  const rollRateDegPerSec = 5.5 * 0.45 * Math.cos(tSec * 0.45);
  const altitudeMeters = 140 + 35 * Math.sin(tSec * 0.12);
  return {
    targetSpeedMs: Math.max(0, targetSpeedMs),
    yawRateDegPerSec,
    pitchDeg,
    rollDeg,
    pitchRateDegPerSec,
    rollRateDegPerSec,
    altitudeMeters,
    gnssBlackout: false,
  };
}

/**
 * Create a deterministic physics drive simulator TelemetrySource for offline testing,
 * demos, and tunnel dead-reckoning verification.
 */
export function createDriveSimulator(
  scenario: DriveScenario,
  options: DriveSimulatorOptions = {},
): TelemetrySource {
  const tickIntervalMs = Math.max(10, options.tickIntervalMs ?? 100);
  const gnssEveryTicks = Math.max(1, Math.round(1000 / tickIntervalMs));

  let timerId: ReturnType<typeof setInterval> | null = null;

  return {
    id: `simulator-${scenario}`,
    kind: 'simulator',

    start(callbacks: TelemetryCallbacks): void {
      if (timerId !== null) {
        return;
      }

      const startMs = options.startTimestampMs ?? Date.now();
      let tickCount = 0;
      let latitude = 47.4979;
      let longitude = 19.0402;
      let headingDeg = 45.0;
      let speedMs = 0;

      callbacks.onPermissionChange?.('granted');

      const step = () => {
        const dtSec = tickIntervalMs / 1000;
        const tSec = tickCount * dtSec;
        const nowMs = startMs + tickCount * tickIntervalMs;

        const kin = evaluateScenario(scenario, tSec);
        const prevSpeedMs = speedMs;
        // First-order actuator smoothing toward scenario target speed
        const alpha = Math.min(1, dtSec * 2.5);
        speedMs = prevSpeedMs + (kin.targetSpeedMs - prevSpeedMs) * alpha;

        const longitudinalAccelMs2 = tickCount === 0 ? 0 : (speedMs - prevSpeedMs) / dtSec;
        const yawRateRadPerSec = kin.yawRateDegPerSec * DEG_TO_RAD;
        const lateralAccelMs2 = speedMs * yawRateRadPerSec;

        // Advance heading & WGS-84 position
        headingDeg = (((headingDeg + kin.yawRateDegPerSec * dtSec) % 360) + 360) % 360;
        const moved = advanceCoordinate(latitude, longitude, headingDeg, speedMs * dtSec);
        latitude = moved.latitude;
        longitude = moved.longitude;

        // Project Earth gravity vector into tilted phone frame + linear vehicle accelerations
        const pitchRad = kin.pitchDeg * DEG_TO_RAD;
        const rollRad = kin.rollDeg * DEG_TO_RAD;
        const gxGrav = GRAVITY_MS2 * Math.sin(rollRad) * Math.cos(pitchRad);
        const gyGrav = GRAVITY_MS2 * Math.sin(pitchRad);
        const gzGrav = GRAVITY_MS2 * Math.cos(rollRad) * Math.cos(pitchRad);

        const imuSample: RawImuSample = {
          ax: gxGrav + lateralAccelMs2,
          ay: gyGrav + longitudinalAccelMs2,
          az: gzGrav,
          gx: kin.rollRateDegPerSec,
          gy: kin.pitchRateDegPerSec,
          gz: kin.yawRateDegPerSec,
          timestampMs: nowMs,
        };
        callbacks.onImuSample(imuSample);

        if (tickCount % gnssEveryTicks === 0 && !kin.gnssBlackout) {
          const fix: GnssFix = {
            latitude,
            longitude,
            accuracyMeters: 4.5,
            dopplerSpeedMs: speedMs,
            headingDeg,
            altitudeMeters: kin.altitudeMeters,
            altitudeAccuracyMeters: 6.0,
            timestampMs: nowMs,
          };
          callbacks.onGnssFix(fix);
        }

        tickCount += 1;
      };

      // Emit initial t=0 tick synchronously so listeners get immediate lock
      step();
      timerId = setInterval(step, tickIntervalMs);
    },

    stop(): void {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    },
  };
}
