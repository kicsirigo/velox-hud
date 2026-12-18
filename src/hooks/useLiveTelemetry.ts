import { useCallback, useEffect, useRef, useState } from 'react';
import { playOverspeedChime } from '../core/audio/chimeSynth';
import { ellipsoidalToMsl } from '../core/geo/altitude';
import { createWebHardwareSource, requestMotionPermissions } from '../core/sensors/platformBridge';
import { createDriveSimulator } from '../core/sensors/simulator';
import type { TripDatabase } from '../core/storage/tripDb';
import {
  calibrateImuTare,
  createImuState,
  processImuSample,
  resetPeakGForce,
  shortestArcStep,
  STANDARD_GRAVITY_MS2,
} from '../core/telemetry/imu';
import { createSpeedAlertState, evaluateSpeedAlert } from '../core/telemetry/speedAlert';
import {
  createSpeedFilter,
  predictSpeedWithImu,
  updateSpeedWithGnss,
} from '../core/telemetry/speedFilter';
import {
  accumulateTripFix,
  createTripAccumulator,
  resetTrip,
  setOdometerMeters,
} from '../core/telemetry/tripStats';
import type {
  AppSettings,
  DriveScenario,
  GnssFix,
  PermissionStatusState,
  RawImuSample,
  SignalState,
  TelemetryLiveRefData,
  TelemetrySnapshot,
  TelemetrySource,
  TelemetrySourceKind,
  TrackPoint,
  TripRecord,
} from '../core/types';

const UI_COMMIT_INTERVAL_MS = 50; // 20 Hz throttled React state commits
const MAX_LIVE_TRACK_POINTS = 1500;
const GNSS_HEADING_MIN_SPEED_MS = 3.0;
const GNSS_HEADING_FRESH_MS = 3_000;
const COMPASS_LPF_ALPHA = 0.45;

function generateTripId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `trip-${crypto.randomUUID()}`;
  }
  return `trip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialSnapshot(odometerMeters: number): TelemetrySnapshot {
  const imu = createImuState().dynamics;
  return {
    speedMs: 0,
    rawSpeedMs: null,
    headingDeg: 0,
    cumulativeHeadingDeg: 0,
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    altitudeEllipsoidalMeters: null,
    altitudeMslMeters: null,
    satellitesUsed: null,
    satellitesVisible: null,
    signalState: 'lost',
    tripDistanceMeters: 0,
    odometerMeters,
    maxSpeedMs: 0,
    movingAvgSpeedMs: 0,
    totalAvgSpeedMs: 0,
    elapsedMs: 0,
    movingMs: 0,
    isOverspeed: false,
    isRecording: false,
    imu,
    lastFixTimestampMs: null,
    timestampMs: Date.now(),
  };
}

export interface UseLiveTelemetryOptions {
  readonly settings: AppSettings;
  readonly sourceKind: TelemetrySourceKind;
  readonly simulatorScenario: DriveScenario;
  readonly customSource?: TelemetrySource;
  readonly tripDb: TripDatabase;
  readonly onOdometerPersist: (meters: number) => void;
  readonly onTripSaved: () => void;
}

export interface UseLiveTelemetryResult {
  readonly snapshot: TelemetrySnapshot;
  readonly liveRef: React.RefObject<TelemetryLiveRefData>;
  readonly liveTrackPoints: readonly TrackPoint[];
  readonly sourceError: string | null;
  readonly permissionState: PermissionStatusState;
  readonly calibrateImu: () => void;
  readonly resetPeakG: () => void;
  readonly startRecording: () => void;
  readonly stopRecording: (tripName?: string) => Promise<TripRecord | null>;
  readonly resetTripStats: () => void;
  readonly setOdometer: (meters: number) => void;
  readonly requestSensorPermissions: () => Promise<boolean>;
  readonly locateNow: () => Promise<boolean>;
}

export function useLiveTelemetry(options: UseLiveTelemetryOptions): UseLiveTelemetryResult {
  const {
    settings,
    sourceKind,
    simulatorScenario,
    customSource,
    tripDb,
    onOdometerPersist,
    onTripSaved,
  } = options;

  const [snapshot, setSnapshot] = useState<TelemetrySnapshot>(() =>
    createInitialSnapshot(settings.odometerMeters),
  );
  const [liveTrackPoints, setLiveTrackPoints] = useState<readonly TrackPoint[]>([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<PermissionStatusState>('prompt');

  const liveRef = useRef<TelemetryLiveRefData>({
    speedMs: 0,
    cumulativeHeadingDeg: 0,
    longitudinalG: 0,
    lateralG: 0,
    totalG: 0,
    rollDeg: 0,
    pitchDeg: 0,
    timestampMs: Date.now(),
  });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const onOdometerPersistRef = useRef(onOdometerPersist);
  onOdometerPersistRef.current = onOdometerPersist;

  const onTripSavedRef = useRef(onTripSaved);
  onTripSavedRef.current = onTripSaved;

  const speedFilterRef = useRef(createSpeedFilter());
  const imuRef = useRef(createImuState());
  const tripAccRef = useRef(createTripAccumulator(settings.odometerMeters));
  const speedAlertRef = useRef(createSpeedAlertState());
  const cumulativeHeadingRef = useRef(0);
  const lastGnssHeadingTimestampMsRef = useRef<number | null>(null);
  const hasCompassSampleRef = useRef(false);
  const lastAltitudeEllipRef = useRef<number | null>(null);
  const lastAltitudeMslRef = useRef<number | null>(null);
  const lastLatRef = useRef<number | null>(null);
  const lastLonRef = useRef<number | null>(null);
  const lastAccuracyRef = useRef<number | null>(null);
  const lastSatellitesUsedRef = useRef<number | null>(null);
  const lastSatellitesVisibleRef = useRef<number | null>(null);

  const isRecordingRef = useRef(false);
  const recordingTripIdRef = useRef<string>('');
  const recordedPointsRef = useRef<TrackPoint[]>([]);
  const liveTrackRef = useRef<TrackPoint[]>([]);

  const lastCommitMsRef = useRef(0);
  const lastSignalRef = useRef<SignalState>('lost');
  const lastOverspeedRef = useRef(false);
  const lastCommittedRecordingRef = useRef(false);
  const activeSourceRef = useRef<TelemetrySource | null>(null);

  // Keep odometer in sync if updated externally (e.g. from settings restore)
  useEffect(() => {
    if (
      Number.isFinite(settings.odometerMeters) &&
      settings.odometerMeters >= 0 &&
      Math.abs(tripAccRef.current.odometerMeters - settings.odometerMeters) > 1
    ) {
      try {
        tripAccRef.current = setOdometerMeters(tripAccRef.current, settings.odometerMeters);
      } catch {
        // ignore invalid external odometer
      }
    }
  }, [settings.odometerMeters]);

  const commitSnapshot = useCallback((nowMs: number, force = false) => {
    const sf = speedFilterRef.current;
    const imuDyn = imuRef.current.dynamics;
    const acc = tripAccRef.current;
    const alert = speedAlertRef.current;

    // Update 60fps mutable ref immediately
    liveRef.current.speedMs = sf.speedMs;
    liveRef.current.cumulativeHeadingDeg = cumulativeHeadingRef.current;
    liveRef.current.longitudinalG = imuDyn.longitudinalG;
    liveRef.current.lateralG = imuDyn.lateralG;
    liveRef.current.totalG = imuDyn.totalG;
    liveRef.current.rollDeg = imuDyn.rollDeg;
    liveRef.current.pitchDeg = imuDyn.pitchDeg;
    liveRef.current.timestampMs = nowMs;

    const discreteChanged =
      sf.signalState !== lastSignalRef.current ||
      alert.isOverspeed !== lastOverspeedRef.current ||
      isRecordingRef.current !== lastCommittedRecordingRef.current;

    if (!force && !discreteChanged && nowMs - lastCommitMsRef.current < UI_COMMIT_INTERVAL_MS) {
      return;
    }

    lastCommitMsRef.current = nowMs;
    lastSignalRef.current = sf.signalState;
    lastOverspeedRef.current = alert.isOverspeed;
    lastCommittedRecordingRef.current = isRecordingRef.current;

    const normalizedHeading = ((cumulativeHeadingRef.current % 360) + 360) % 360;

    setSnapshot({
      speedMs: sf.speedMs,
      rawSpeedMs: sf.rawSpeedMs,
      headingDeg: normalizedHeading,
      cumulativeHeadingDeg: cumulativeHeadingRef.current,
      latitude: lastLatRef.current,
      longitude: lastLonRef.current,
      accuracyMeters: lastAccuracyRef.current,
      altitudeEllipsoidalMeters: lastAltitudeEllipRef.current,
      altitudeMslMeters: lastAltitudeMslRef.current,
      satellitesUsed: lastSatellitesUsedRef.current,
      satellitesVisible: lastSatellitesVisibleRef.current,
      signalState: sf.signalState,
      tripDistanceMeters: acc.tripDistanceMeters,
      odometerMeters: acc.odometerMeters,
      maxSpeedMs: acc.maxSpeedMs,
      movingAvgSpeedMs: acc.movingAvgSpeedMs,
      totalAvgSpeedMs: acc.totalAvgSpeedMs,
      elapsedMs: acc.elapsedMs,
      movingMs: acc.movingMs,
      isOverspeed: alert.isOverspeed,
      isRecording: isRecordingRef.current,
      imu: imuDyn,
      lastFixTimestampMs: sf.lastFixTimestampMs,
      timestampMs: nowMs,
    });
  }, []);

  const handleGnssFix = useCallback(
    (fix: GnssFix) => {
      const prevSf = speedFilterRef.current;
      const nextSf = updateSpeedWithGnss(prevSf, fix);
      speedFilterRef.current = nextSf;

      const hadPosition = lastLatRef.current !== null && lastLonRef.current !== null;
      const coordsValid =
        Number.isFinite(fix.latitude) &&
        Number.isFinite(fix.longitude) &&
        Math.abs(fix.latitude) <= 90 &&
        Math.abs(fix.longitude) <= 180;

      if (coordsValid) {
        setSourceError(null);
      }

      if (fix.satellitesUsed !== undefined) {
        lastSatellitesUsedRef.current = fix.satellitesUsed;
      }
      if (fix.satellitesVisible !== undefined) {
        lastSatellitesVisibleRef.current = fix.satellitesVisible;
      }

      const accepted = nextSf.lastAcceptedFix === fix;
      if (accepted) {
        lastLatRef.current = fix.latitude;
        lastLonRef.current = fix.longitude;
        lastAccuracyRef.current = fix.accuracyMeters;
        lastAltitudeEllipRef.current = fix.altitudeMeters;
        lastAltitudeMslRef.current =
          fix.altitudeMeters !== null
            ? ellipsoidalToMsl(fix.altitudeMeters, fix.latitude, fix.longitude)
            : null;

        if (nextSf.speedMs >= GNSS_HEADING_MIN_SPEED_MS) {
          lastGnssHeadingTimestampMsRef.current = fix.timestampMs;
          cumulativeHeadingRef.current = shortestArcStep(
            cumulativeHeadingRef.current,
            nextSf.headingDeg,
          );
        } else if (!hasCompassSampleRef.current) {
          cumulativeHeadingRef.current = shortestArcStep(
            cumulativeHeadingRef.current,
            nextSf.headingDeg,
          );
        }

        const prevOdo = tripAccRef.current.odometerMeters;
        tripAccRef.current = accumulateTripFix(tripAccRef.current, {
          latitude: fix.latitude,
          longitude: fix.longitude,
          speedMs: nextSf.speedMs,
          timestampMs: fix.timestampMs,
        });

        if (tripAccRef.current.odometerMeters - prevOdo >= 25) {
          onOdometerPersistRef.current(tripAccRef.current.odometerMeters);
        }

        const altForPoint = settingsRef.current.mslCorrectionEnabled
          ? lastAltitudeMslRef.current
          : lastAltitudeEllipRef.current;

        const point: TrackPoint = {
          tripId: isRecordingRef.current ? recordingTripIdRef.current : 'live',
          seq: isRecordingRef.current
            ? recordedPointsRef.current.length
            : liveTrackRef.current.length,
          latitude: fix.latitude,
          longitude: fix.longitude,
          altitudeMeters: altForPoint,
          speedMs: nextSf.speedMs,
          headingDeg: nextSf.headingDeg,
          accuracyMeters: fix.accuracyMeters,
          timestampMs: fix.timestampMs,
        };

        if (isRecordingRef.current) {
          recordedPointsRef.current.push(point);
        }

        liveTrackRef.current = [
          ...liveTrackRef.current.slice(-(MAX_LIVE_TRACK_POINTS - 1)),
          point,
        ];
        setLiveTrackPoints(liveTrackRef.current);
      } else if (
        coordsValid &&
        Number.isFinite(fix.accuracyMeters) &&
        fix.accuracyMeters >= 0 &&
        (!hadPosition || fix.accuracyMeters <= 250)
      ) {
        // Populate map position even on coarse/indoor GPS fixes (>25m) without loosening speed EKF accuracy
        lastLatRef.current = fix.latitude;
        lastLonRef.current = fix.longitude;
        lastAccuracyRef.current = fix.accuracyMeters;
        if (lastAltitudeEllipRef.current === null && fix.altitudeMeters !== null) {
          lastAltitudeEllipRef.current = fix.altitudeMeters;
          lastAltitudeMslRef.current = ellipsoidalToMsl(
            fix.altitudeMeters,
            fix.latitude,
            fix.longitude,
          );
        }
      }

      const alertRes = evaluateSpeedAlert(
        speedAlertRef.current,
        nextSf.speedMs,
        settingsRef.current.speedLimitMs,
        fix.timestampMs,
        settingsRef.current.speedAlertMuted,
      );
      speedAlertRef.current = alertRes.state;
      if (alertRes.shouldChime) {
        void playOverspeedChime();
      }

      const gotFirstPosition = !hadPosition && lastLatRef.current !== null;
      commitSnapshot(fix.timestampMs, gotFirstPosition);
    },
    [commitSnapshot],
  );

  const handleImuSample = useCallback(
    (sample: RawImuSample) => {
      const prevTs = imuRef.current.lastTimestampMs;
      const nextImu = processImuSample(imuRef.current, sample);
      imuRef.current = nextImu;

      if (prevTs !== null && sample.timestampMs > prevTs) {
        const dtSec = (sample.timestampMs - prevTs) / 1000;
        const aLongMs2 = nextImu.dynamics.longitudinalG * STANDARD_GRAVITY_MS2;
        const gyroMagDegSec = Math.hypot(sample.gx ?? 0, sample.gy ?? 0, sample.gz ?? 0);
        speedFilterRef.current = predictSpeedWithImu(
          speedFilterRef.current,
          aLongMs2,
          dtSec,
          sample.timestampMs,
          gyroMagDegSec,
        );

        const alertRes = evaluateSpeedAlert(
          speedAlertRef.current,
          speedFilterRef.current.speedMs,
          settingsRef.current.speedLimitMs,
          sample.timestampMs,
          settingsRef.current.speedAlertMuted,
        );
        speedAlertRef.current = alertRes.state;
        if (alertRes.shouldChime) {
          void playOverspeedChime();
        }
      }

      commitSnapshot(sample.timestampMs);
    },
    [commitSnapshot],
  );

  const handleCompassHeading = useCallback(
    (headingDeg: number, timestampMs: number) => {
      if (!Number.isFinite(headingDeg) || !Number.isFinite(timestampMs)) {
        return;
      }

      const sf = speedFilterRef.current;
      const gnssHeadingFresh =
        lastGnssHeadingTimestampMsRef.current !== null &&
        timestampMs - lastGnssHeadingTimestampMsRef.current <= GNSS_HEADING_FRESH_MS;
      const preferGnss = sf.speedMs >= GNSS_HEADING_MIN_SPEED_MS && gnssHeadingFresh;

      if (!preferGnss) {
        const target = shortestArcStep(cumulativeHeadingRef.current, headingDeg);
        if (!hasCompassSampleRef.current) {
          cumulativeHeadingRef.current = target;
        } else {
          cumulativeHeadingRef.current =
            cumulativeHeadingRef.current +
            (target - cumulativeHeadingRef.current) * COMPASS_LPF_ALPHA;
        }
      }

      hasCompassSampleRef.current = true;
      commitSnapshot(timestampMs);
    },
    [commitSnapshot],
  );

  // Connect active telemetry source
  useEffect(() => {
    setSourceError(null);
    if (sourceKind === 'replay') {
      activeSourceRef.current = null;
      return;
    }

    const source: TelemetrySource =
      customSource ??
      (sourceKind === 'simulator'
        ? createDriveSimulator(simulatorScenario, { tickIntervalMs: 100 })
        : createWebHardwareSource());

    activeSourceRef.current = source;

    // Reset filter on source switch so simulator/hardware don't bleed into each other
    speedFilterRef.current = createSpeedFilter();
    speedAlertRef.current = createSpeedAlertState();
    hasCompassSampleRef.current = false;
    lastGnssHeadingTimestampMsRef.current = null;
    lastSatellitesUsedRef.current = null;
    lastSatellitesVisibleRef.current = null;
    liveTrackRef.current = [];
    setLiveTrackPoints([]);

    void Promise.resolve(
      source.start({
        onGnssFix: handleGnssFix,
        onImuSample: handleImuSample,
        onCompassHeading: handleCompassHeading,
        onError: (err) => setSourceError(err.message),
        onPermissionChange: (state) => setPermissionState(state),
      }),
    ).catch((err: unknown) => {
      setSourceError(err instanceof Error ? err.message : 'Telemetry source failed to start');
    });

    return () => {
      void Promise.resolve(source.stop()).catch(() => undefined);
      if (activeSourceRef.current === source) {
        activeSourceRef.current = null;
      }
    };
  }, [
    sourceKind,
    simulatorScenario,
    customSource,
    handleGnssFix,
    handleImuSample,
    handleCompassHeading,
  ]);

  const calibrateImu = useCallback(() => {
    imuRef.current = calibrateImuTare(imuRef.current);
    commitSnapshot(Date.now(), true);
  }, [commitSnapshot]);

  const resetPeakG = useCallback(() => {
    imuRef.current = resetPeakGForce(imuRef.current);
    commitSnapshot(Date.now(), true);
  }, [commitSnapshot]);

  const startRecording = useCallback(() => {
    recordingTripIdRef.current = generateTripId();
    recordedPointsRef.current = [];
    tripAccRef.current = resetTrip(tripAccRef.current);
    isRecordingRef.current = true;
    commitSnapshot(Date.now(), true);
  }, [commitSnapshot]);

  const stopRecording = useCallback(
    async (tripName?: string): Promise<TripRecord | null> => {
      if (!isRecordingRef.current) {
        return null;
      }
      isRecordingRef.current = false;
      const points = [...recordedPointsRef.current];
      const acc = tripAccRef.current;
      const now = Date.now();
      const tripId = recordingTripIdRef.current || generateTripId();

      onOdometerPersistRef.current(acc.odometerMeters);
      commitSnapshot(now, true);

      if (points.length === 0 && acc.tripDistanceMeters <= 0) {
        return null;
      }

      const startedAtMs = points[0]?.timestampMs ?? acc.startedAtMs ?? now;
      const endedAtMs = points[points.length - 1]?.timestampMs ?? now;
      const durationMs = Math.max(acc.elapsedMs, Math.max(0, endedAtMs - startedAtMs));

      const defaultName = `Drive ${new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(startedAtMs))}`;

      const record: TripRecord = {
        id: tripId,
        name: tripName && tripName.trim().length > 0 ? tripName.trim() : defaultName,
        startedAtMs,
        endedAtMs,
        distanceMeters: acc.tripDistanceMeters,
        maxSpeedMs: acc.maxSpeedMs,
        movingAvgSpeedMs: acc.movingAvgSpeedMs,
        totalAvgSpeedMs: acc.totalAvgSpeedMs,
        durationMs,
        movingDurationMs: acc.movingMs,
        pointCount: points.length,
      };

      await tripDb.saveTrip(record, points);
      onTripSavedRef.current();
      return record;
    },
    [commitSnapshot, tripDb],
  );

  const resetTripStats = useCallback(() => {
    tripAccRef.current = resetTrip(tripAccRef.current);
    liveTrackRef.current = [];
    setLiveTrackPoints([]);
    commitSnapshot(Date.now(), true);
  }, [commitSnapshot]);

  const setOdometer = useCallback(
    (meters: number) => {
      tripAccRef.current = setOdometerMeters(tripAccRef.current, meters);
      onOdometerPersistRef.current(meters);
      commitSnapshot(Date.now(), true);
    },
    [commitSnapshot],
  );

  const requestSensorPermissions = useCallback(async (): Promise<boolean> => {
    if (activeSourceRef.current?.requestPermissions) {
      const granted = await activeSourceRef.current.requestPermissions();
      setPermissionState(granted ? 'granted' : 'denied');
      return granted;
    }
    const granted = await requestMotionPermissions();
    setPermissionState(granted ? 'granted' : 'denied');
    return granted;
  }, []);

  const locateNow = useCallback(async (): Promise<boolean> => {
    if (activeSourceRef.current?.requestLocationFix) {
      return activeSourceRef.current.requestLocationFix();
    }
    if (activeSourceRef.current?.requestPermissions) {
      return activeSourceRef.current.requestPermissions();
    }
    return lastLatRef.current !== null && lastLonRef.current !== null;
  }, []);

  return {
    snapshot,
    liveRef,
    liveTrackPoints,
    sourceError,
    permissionState,
    calibrateImu,
    resetPeakG,
    startRecording,
    stopRecording,
    resetTripStats,
    setOdometer,
    requestSensorPermissions,
    locateNow,
  };
}
