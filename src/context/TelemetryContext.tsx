import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { parseGpxToTrip } from '../core/gpx/gpxParser';
import { parseAndValidateBackup, serializeBackup } from '../core/storage/backupSchema';
import { loadSettings, sanitizeSettings, saveSettings } from '../core/storage/settingsStore';
import { createTripDb, type TripDatabase } from '../core/storage/tripDb';
import { getAccessibleInkColor } from '../core/telemetry/units';
import type {
  AppSettings,
  DashboardView,
  DriveScenario,
  ParkingSpot,
  PermissionStatusState,
  SpeedDisplayMode,
  TelemetryLiveRefData,
  TelemetrySnapshot,
  TelemetrySource,
  TelemetrySourceKind,
  TrackPoint,
  TripRecord,
} from '../core/types';
import { useLiveTelemetry } from '../hooks/useLiveTelemetry';

export interface TelemetryState {
  readonly snapshot: TelemetrySnapshot;
  readonly settings: AppSettings;
  readonly sourceKind: TelemetrySourceKind;
  readonly simulatorScenario: DriveScenario;
  readonly trips: readonly TripRecord[];
  readonly parkingSpot: ParkingSpot | null;
  readonly liveTrackPoints: readonly TrackPoint[];
  readonly sourceError: string | null;
  readonly permissionState: PermissionStatusState;
  readonly replayTrip: TripRecord | null;
  readonly replayPoints: readonly TrackPoint[];
}

export interface TelemetryActions {
  readonly updateSettings: (patch: Partial<AppSettings>) => void;
  readonly setActiveView: (view: DashboardView) => void;
  readonly setSpeedDisplayMode: (mode: SpeedDisplayMode) => void;
  readonly setSourceKind: (kind: TelemetrySourceKind, scenario?: DriveScenario) => void;
  readonly setSimulatorScenario: (scenario: DriveScenario) => void;
  readonly calibrateImu: () => void;
  readonly resetPeakG: () => void;
  readonly startRecording: () => void;
  readonly stopRecording: (tripName?: string) => Promise<TripRecord | null>;
  readonly resetTripStats: () => void;
  readonly setOdometerMeters: (meters: number) => void;
  readonly saveParkingSpot: (label?: string) => Promise<boolean>;
  readonly clearParkingSpot: () => Promise<void>;
  readonly refreshTrips: () => Promise<void>;
  readonly deleteTrip: (tripId: string) => Promise<void>;
  readonly getTripPoints: (tripId: string) => Promise<TrackPoint[]>;
  readonly importGpx: (xml: string) => Promise<TripRecord>;
  readonly exportBackupJson: () => Promise<string>;
  readonly restoreBackupJson: (rawJson: string) => Promise<void>;
  readonly openReplay: (trip: TripRecord) => Promise<void>;
  readonly closeReplay: () => void;
  readonly requestSensorPermissions: () => Promise<boolean>;
  readonly locateNow: () => Promise<boolean>;
}

export interface TelemetryMeta {
  readonly liveRef: React.RefObject<TelemetryLiveRefData>;
}

export interface TelemetryContextValue {
  readonly state: TelemetryState;
  readonly actions: TelemetryActions;
  readonly meta: TelemetryMeta;
}

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

export interface TelemetryProviderProps {
  readonly children: ReactNode;
  readonly initialSourceKind?: TelemetrySourceKind;
  readonly initialScenario?: DriveScenario;
  readonly customSource?: TelemetrySource;
  readonly tripDb?: TripDatabase;
}

function applyThemeTokens(settings: AppSettings): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.theme);
  root.setAttribute('data-accent', settings.accentPreset);

  if (settings.accentPreset === 'custom') {
    try {
      const ink = getAccessibleInkColor(settings.customAccentHex);
      root.style.setProperty('--color-accent-custom', settings.customAccentHex);
      root.style.setProperty('--color-on-accent-custom', ink);
    } catch {
      root.style.setProperty('--color-accent-custom', '#f59e0b');
      root.style.setProperty('--color-on-accent-custom', '#000000');
    }
  } else {
    root.style.removeProperty('--color-accent-custom');
    root.style.removeProperty('--color-on-accent-custom');
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      'content',
      settings.theme === 'oled-dark' ? '#000000' : '#F8FAFC',
    );
  }
}

export function TelemetryProvider({
  children,
  initialSourceKind = 'hardware',
  initialScenario = 'scenic',
  customSource,
  tripDb: providedTripDb,
}: TelemetryProviderProps) {
  const tripDbRef = useRef<TripDatabase | null>(providedTripDb ?? null);
  if (tripDbRef.current === null) {
    tripDbRef.current = createTripDb();
  }
  const tripDb = tripDbRef.current;

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [sourceKind, setSourceKindState] = useState<TelemetrySourceKind>(initialSourceKind);
  const [simulatorScenario, setSimulatorScenarioState] = useState<DriveScenario>(initialScenario);
  const [trips, setTrips] = useState<readonly TripRecord[]>([]);
  const [parkingSpot, setParkingSpot] = useState<ParkingSpot | null>(null);
  const [replayTrip, setReplayTrip] = useState<TripRecord | null>(null);
  const [replayPoints, setReplayPoints] = useState<readonly TrackPoint[]>([]);

  // Apply theme & accent tokens whenever settings change
  useEffect(() => {
    applyThemeTokens(settings);
    saveSettings(settings);
  }, [settings]);

  const refreshTrips = useCallback(async () => {
    try {
      const [loadedTrips, loadedParking] = await Promise.all([
        tripDb.listTrips(),
        tripDb.getParkingSpot(),
      ]);
      setTrips(loadedTrips);
      setParkingSpot(loadedParking);
    } catch {
      // IndexedDB may be unavailable in restricted contexts
    }
  }, [tripDb]);

  useEffect(() => {
    void refreshTrips();
  }, [refreshTrips]);

  const handleOdometerPersist = useCallback((meters: number) => {
    setSettings((prev) => {
      if (Math.abs(prev.odometerMeters - meters) < 0.5) {
        return prev;
      }
      return sanitizeSettings({ ...prev, odometerMeters: meters });
    });
  }, []);

  const live = useLiveTelemetry({
    settings,
    sourceKind,
    simulatorScenario,
    customSource,
    tripDb,
    onOdometerPersist: handleOdometerPersist,
    onTripSaved: () => {
      void refreshTrips();
    },
  });

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => sanitizeSettings({ ...prev, ...patch }));
  }, []);

  const setActiveView = useCallback((view: DashboardView) => {
    setSettings((prev) => sanitizeSettings({ ...prev, activeView: view }));
  }, []);

  const setSpeedDisplayMode = useCallback((mode: SpeedDisplayMode) => {
    setSettings((prev) => sanitizeSettings({ ...prev, speedDisplayMode: mode }));
  }, []);

  const setSourceKind = useCallback((kind: TelemetrySourceKind, scenario?: DriveScenario) => {
    if (scenario !== undefined) {
      setSimulatorScenarioState(scenario);
    }
    setSourceKindState(kind);
  }, []);

  const setSimulatorScenario = useCallback((scenario: DriveScenario) => {
    setSimulatorScenarioState(scenario);
  }, []);

  const setOdometerMetersAction = useCallback(
    (meters: number) => {
      if (!Number.isFinite(meters) || meters < 0) {
        throw new RangeError('Odometer must be a non-negative finite number');
      }
      live.setOdometer(meters);
      setSettings((prev) => sanitizeSettings({ ...prev, odometerMeters: meters }));
    },
    [live],
  );

  const saveParkingSpot = useCallback(
    async (label?: string): Promise<boolean> => {
      const lat = live.snapshot.latitude;
      const lon = live.snapshot.longitude;
      if (lat === null || lon === null) {
        return false;
      }
      const spot: ParkingSpot = {
        latitude: lat,
        longitude: lon,
        savedAtMs: Date.now(),
        accuracyMeters: live.snapshot.accuracyMeters,
        ...(label ? { label } : {}),
      };
      await tripDb.saveParkingSpot(spot);
      setParkingSpot(spot);
      return true;
    },
    [live.snapshot.latitude, live.snapshot.longitude, live.snapshot.accuracyMeters, tripDb],
  );

  const clearParkingSpot = useCallback(async () => {
    await tripDb.clearParkingSpot();
    setParkingSpot(null);
  }, [tripDb]);

  const deleteTrip = useCallback(
    async (tripId: string) => {
      await tripDb.deleteTrip(tripId);
      await refreshTrips();
    },
    [tripDb, refreshTrips],
  );

  const getTripPoints = useCallback(
    async (tripId: string): Promise<TrackPoint[]> => {
      return tripDb.getTripPoints(tripId);
    },
    [tripDb],
  );

  const importGpx = useCallback(
    async (xml: string): Promise<TripRecord> => {
      const parsed = parseGpxToTrip(xml);
      await tripDb.saveTrip(parsed.trip, parsed.points);
      await refreshTrips();
      return parsed.trip;
    },
    [tripDb, refreshTrips],
  );

  const exportBackupJson = useCallback(async (): Promise<string> => {
    const payload = await tripDb.exportAll(settings, '1.0.0');
    return serializeBackup(payload);
  }, [tripDb, settings]);

  const restoreBackupJson = useCallback(
    async (rawJson: string): Promise<void> => {
      const validated = parseAndValidateBackup(rawJson);
      await tripDb.restoreAll(validated);
      const nextSettings = sanitizeSettings(validated.settings);
      setSettings(nextSettings);
      live.setOdometer(nextSettings.odometerMeters);
      await refreshTrips();
    },
    [tripDb, live, refreshTrips],
  );

  const openReplay = useCallback(
    async (trip: TripRecord) => {
      const pts = await tripDb.getTripPoints(trip.id);
      setReplayTrip(trip);
      setReplayPoints(pts);
    },
    [tripDb],
  );

  const closeReplay = useCallback(() => {
    setReplayTrip(null);
    setReplayPoints([]);
  }, []);

  const value = useMemo<TelemetryContextValue>(
    () => ({
      state: {
        snapshot: live.snapshot,
        settings,
        sourceKind,
        simulatorScenario,
        trips,
        parkingSpot,
        liveTrackPoints: live.liveTrackPoints,
        sourceError: live.sourceError,
        permissionState: live.permissionState,
        replayTrip,
        replayPoints,
      },
      actions: {
        updateSettings,
        setActiveView,
        setSpeedDisplayMode,
        setSourceKind,
        setSimulatorScenario,
        calibrateImu: live.calibrateImu,
        resetPeakG: live.resetPeakG,
        startRecording: live.startRecording,
        stopRecording: live.stopRecording,
        resetTripStats: live.resetTripStats,
        setOdometerMeters: setOdometerMetersAction,
        saveParkingSpot,
        clearParkingSpot,
        refreshTrips,
        deleteTrip,
        getTripPoints,
        importGpx,
        exportBackupJson,
        restoreBackupJson,
        openReplay,
        closeReplay,
        requestSensorPermissions: live.requestSensorPermissions,
        locateNow: live.locateNow,
      },
      meta: {
        liveRef: live.liveRef,
      },
    }),
    [
      live.snapshot,
      live.liveTrackPoints,
      live.sourceError,
      live.permissionState,
      live.calibrateImu,
      live.resetPeakG,
      live.startRecording,
      live.stopRecording,
      live.resetTripStats,
      live.requestSensorPermissions,
      live.locateNow,
      live.liveRef,
      settings,
      sourceKind,
      simulatorScenario,
      trips,
      parkingSpot,
      replayTrip,
      replayPoints,
      updateSettings,
      setActiveView,
      setSpeedDisplayMode,
      setSourceKind,
      setSimulatorScenario,
      setOdometerMetersAction,
      saveParkingSpot,
      clearParkingSpot,
      refreshTrips,
      deleteTrip,
      getTripPoints,
      importGpx,
      exportBackupJson,
      restoreBackupJson,
      openReplay,
      closeReplay,
    ],
  );

  return <TelemetryContext.Provider value={value}>{children}</TelemetryContext.Provider>;
}

export function useTelemetry(): TelemetryContextValue {
  const ctx = useContext(TelemetryContext);
  if (ctx === null) {
    throw new Error('useTelemetry must be used within a TelemetryProvider');
  }
  return ctx;
}
