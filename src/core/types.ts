/**
 * Canonical domain types for VeloxHUD.
 *
 * All internal physical quantities use SI units:
 * - Speed: meters per second (m/s)
 * - Distance & Altitude: meters (m)
 * - Angles & Coordinates: degrees (deg)
 * - Acceleration: m/s² (raw IMU) or standard gravity G (processed dynamics)
 * - Timestamps & Durations: milliseconds (ms)
 */

export type SpeedUnit = 'kmh' | 'mph' | 'knots';
export type DistanceUnit = 'km' | 'mi' | 'nm';
export type AltitudeUnit = 'm' | 'ft';
export type CoordFormat = 'dd' | 'ddm' | 'dms';

export type ThemeMode = 'oled-dark' | 'daylight-light';

export type AccentPresetId =
  | 'amber'
  | 'crimson'
  | 'cyan'
  | 'alpine'
  | 'emerald'
  | 'rally'
  | 'lime'
  | 'arctic'
  | 'cobalt'
  | 'solar'
  | 'custom';

export type FontMode = 'sans' | 'technical' | 'lcd';
export type DialFace = 'chrono' | 'motorsport' | 'minimal';
export type NeedleStyle = 'blade' | 'neon' | 'halo';
export type SpeedScale = 40 | 120 | 220 | 320 | 450;
export type DashboardView = 'speed' | 'hud' | 'dynamics' | 'map' | 'trips';
export type SpeedDisplayMode = 'analog' | 'digital';
export type SignalState = 'locked' | 'weak' | 'dead_reckoning' | 'lost';
export type OrientationLock = 'auto' | 'portrait' | 'landscape';
export type CardinalSize = 'sm' | 'md' | 'lg';
export type DriveScenario = 'scenic' | 'highway' | 'tunnel_test';
export type TelemetrySourceKind = 'hardware' | 'simulator' | 'replay';
export type PermissionStatusState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface GnssFix {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters: number;
  readonly dopplerSpeedMs: number | null;
  readonly headingDeg: number | null;
  readonly altitudeMeters: number | null;
  readonly altitudeAccuracyMeters: number | null;
  readonly satellitesUsed?: number | null;
  readonly satellitesVisible?: number | null;
  readonly timestampMs: number;
}

export interface RawImuSample {
  /** Device X acceleration including gravity (m/s²). */
  readonly ax: number;
  /** Device Y acceleration including gravity (m/s²). */
  readonly ay: number;
  /** Device Z acceleration including gravity (m/s²). */
  readonly az: number;
  /** Optional angular rate around X axis (deg/s). */
  readonly gx?: number;
  /** Optional angular rate around Y axis (deg/s). */
  readonly gy?: number;
  /** Optional angular rate around Z axis (deg/s). */
  readonly gz?: number;
  readonly timestampMs: number;
}

export interface ImuDynamics {
  readonly longitudinalG: number;
  readonly lateralG: number;
  readonly totalG: number;
  readonly peakLongitudinalG: number;
  readonly peakLateralG: number;
  readonly peakTotalG: number;
  readonly rollDeg: number;
  readonly pitchDeg: number;
  readonly isCalibrated: boolean;
}

export interface TelemetrySnapshot {
  readonly speedMs: number;
  readonly rawSpeedMs: number | null;
  readonly headingDeg: number;
  readonly cumulativeHeadingDeg: number;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly accuracyMeters: number | null;
  readonly altitudeEllipsoidalMeters: number | null;
  readonly altitudeMslMeters: number | null;
  readonly satellitesUsed?: number | null;
  readonly satellitesVisible?: number | null;
  readonly signalState: SignalState;
  readonly tripDistanceMeters: number;
  readonly odometerMeters: number;
  readonly maxSpeedMs: number;
  readonly movingAvgSpeedMs: number;
  readonly totalAvgSpeedMs: number;
  readonly elapsedMs: number;
  readonly movingMs: number;
  readonly isOverspeed: boolean;
  readonly isRecording: boolean;
  readonly imu: ImuDynamics;
  readonly lastFixTimestampMs: number | null;
  readonly timestampMs: number;
}

/**
 * Mutable 60 Hz reference payload consumed inside requestAnimationFrame loops
 * without triggering React re-renders.
 */
export interface TelemetryLiveRefData {
  speedMs: number;
  cumulativeHeadingDeg: number;
  longitudinalG: number;
  lateralG: number;
  totalG: number;
  rollDeg: number;
  pitchDeg: number;
  timestampMs: number;
}

export interface TripRecord {
  readonly id: string;
  readonly name: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly distanceMeters: number;
  readonly maxSpeedMs: number;
  readonly movingAvgSpeedMs: number;
  readonly totalAvgSpeedMs: number;
  readonly durationMs: number;
  readonly movingDurationMs: number;
  readonly pointCount: number;
  readonly notes?: string;
}

export interface TrackPoint {
  readonly tripId: string;
  readonly seq: number;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeMeters: number | null;
  readonly speedMs: number;
  readonly headingDeg: number | null;
  readonly accuracyMeters: number | null;
  readonly timestampMs: number;
}

export interface ParkingSpot {
  readonly latitude: number;
  readonly longitude: number;
  readonly savedAtMs: number;
  readonly accuracyMeters: number | null;
  readonly label?: string;
}

export interface AppSettings {
  readonly schemaVersion: 1;
  readonly speedUnit: SpeedUnit;
  readonly distanceUnit: DistanceUnit;
  readonly altitudeUnit: AltitudeUnit;
  readonly coordFormat: CoordFormat;
  readonly theme: ThemeMode;
  readonly accentPreset: AccentPresetId;
  readonly customAccentHex: string;
  readonly fontMode: FontMode;
  readonly dialFace: DialFace;
  readonly needleStyle: NeedleStyle;
  readonly speedScale: SpeedScale;
  readonly speedLimitMs: number | null;
  readonly speedAlertMuted: boolean;
  readonly mslCorrectionEnabled: boolean;
  readonly oledShiftEnabled: boolean;
  readonly orientationLock: OrientationLock;
  readonly keepAwakeEnabled: boolean;
  readonly showRollingOdometer: boolean;
  readonly digitalZoomMode: boolean;
  readonly compassSize: CardinalSize;
  readonly odometerMeters: number;
  readonly activeView: DashboardView;
  readonly speedDisplayMode: SpeedDisplayMode;
}

export interface BackupPayloadV1 {
  readonly schemaVersion: 1;
  readonly exportedAtMs: number;
  readonly appVersion: string;
  readonly settings: AppSettings;
  readonly trips: readonly TripRecord[];
  readonly trackPoints: readonly TrackPoint[];
  readonly parkingSpot: ParkingSpot | null;
}

export interface TelemetryCallbacks {
  readonly onGnssFix: (fix: GnssFix) => void;
  readonly onImuSample: (sample: RawImuSample) => void;
  readonly onCompassHeading?: (headingDeg: number, timestampMs: number) => void;
  readonly onError?: (error: Error) => void;
  readonly onPermissionChange?: (state: PermissionStatusState) => void;
}

export interface TelemetrySource {
  readonly id: string;
  readonly kind: TelemetrySourceKind;
  start(callbacks: TelemetryCallbacks): Promise<void> | void;
  stop(): Promise<void> | void;
  requestPermissions?: () => Promise<boolean>;
  requestLocationFix?: () => Promise<boolean>;
}
