import type {
  AccentPresetId,
  AltitudeUnit,
  AppSettings,
  BackupPayloadV1,
  CardinalSize,
  CoordFormat,
  DashboardView,
  DialFace,
  DistanceUnit,
  FontMode,
  NeedleStyle,
  OrientationLock,
  ParkingSpot,
  SpeedDisplayMode,
  SpeedScale,
  SpeedUnit,
  ThemeMode,
  TrackPoint,
  TripRecord,
} from '../types';

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_TRIPS_COUNT = 10_000;
const MAX_TRACKPOINTS_COUNT = 500_000;
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const SPEED_UNITS: readonly SpeedUnit[] = ['kmh', 'mph', 'knots'];
const DISTANCE_UNITS: readonly DistanceUnit[] = ['km', 'mi', 'nm'];
const ALTITUDE_UNITS: readonly AltitudeUnit[] = ['m', 'ft'];
const COORD_FORMATS: readonly CoordFormat[] = ['dd', 'ddm', 'dms'];
const THEME_MODES: readonly ThemeMode[] = ['oled-dark', 'daylight-light'];
const ACCENT_PRESETS: readonly AccentPresetId[] = [
  'amber',
  'crimson',
  'cyan',
  'alpine',
  'emerald',
  'rally',
  'lime',
  'arctic',
  'cobalt',
  'solar',
  'custom',
];
const FONT_MODES: readonly FontMode[] = ['sans', 'technical', 'lcd'];
const DIAL_FACES: readonly DialFace[] = ['chrono', 'motorsport', 'minimal'];
const NEEDLE_STYLES: readonly NeedleStyle[] = ['blade', 'neon', 'halo'];
const SPEED_SCALES: readonly SpeedScale[] = [40, 120, 220, 320, 450];
const ORIENTATION_LOCKS: readonly OrientationLock[] = ['auto', 'portrait', 'landscape'];
const CARDINAL_SIZES: readonly CardinalSize[] = ['sm', 'md', 'lg'];
const DASHBOARD_VIEWS: readonly DashboardView[] = ['speed', 'dynamics', 'map', 'trips'];
const SPEED_DISPLAY_MODES: readonly SpeedDisplayMode[] = ['analog', 'digital'];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertNoForbiddenKeys(value: unknown, path = 'root'): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (isPlainRecord(value)) {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden prototype-pollution key "${key}" at ${path}`);
      }
      if (Object.hasOwn(value, key)) {
        assertNoForbiddenKeys(value[key], `${path}.${key}`);
      }
    }
  }
}

function requireFiniteNumber(
  obj: Record<string, unknown>,
  key: string,
  min?: number,
  max?: number,
): number {
  const val = obj[key];
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`Invalid backup: "${key}" must be a finite number`);
  }
  if (min !== undefined && val < min) {
    throw new Error(`Invalid backup: "${key}" must be >= ${min}`);
  }
  if (max !== undefined && val > max) {
    throw new Error(`Invalid backup: "${key}" must be <= ${max}`);
  }
  return val;
}

function requireNullableFiniteNumber(
  obj: Record<string, unknown>,
  key: string,
  min?: number,
  max?: number,
): number | null {
  const val = obj[key];
  if (val === null) {
    return null;
  }
  return requireFiniteNumber(obj, key, min, max);
}

function requireString(obj: Record<string, unknown>, key: string, maxLength = 4096): string {
  const val = obj[key];
  if (typeof val !== 'string') {
    throw new Error(`Invalid backup: "${key}" must be a string`);
  }
  if (val.length > maxLength) {
    throw new Error(`Invalid backup: "${key}" exceeds maximum length`);
  }
  return val;
}

function requireOptionalString(
  obj: Record<string, unknown>,
  key: string,
  maxLength = 4096,
): string | undefined {
  const val = obj[key];
  if (val === undefined) {
    return undefined;
  }
  if (typeof val !== 'string' || val.length > maxLength) {
    throw new Error(`Invalid backup: "${key}" must be a string within length limits`);
  }
  return val;
}

function requireBoolean(obj: Record<string, unknown>, key: string): boolean {
  const val = obj[key];
  if (typeof val !== 'boolean') {
    throw new Error(`Invalid backup: "${key}" must be a boolean`);
  }
  return val;
}

function requireEnum<T extends string | number>(
  obj: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T {
  const val = obj[key];
  for (const item of allowed) {
    if (val === item) {
      return item;
    }
  }
  throw new Error(`Invalid backup: "${key}" has unsupported value`);
}

function validateSettingsStrict(raw: unknown): AppSettings {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid backup: "settings" must be an object');
  }

  if (raw['schemaVersion'] !== 1) {
    throw new Error('Invalid backup: settings.schemaVersion must be 1');
  }

  const customAccentHex = requireString(raw, 'customAccentHex', 16);
  if (!HEX_COLOR_RE.test(customAccentHex)) {
    throw new Error('Invalid backup: settings.customAccentHex must be a #RRGGBB hex string');
  }

  const rawActiveView = raw['activeView'];
  let activeView: DashboardView;
  let speedDisplayMode: SpeedDisplayMode;

  if (rawActiveView === 'analog' || rawActiveView === 'hud') {
    activeView = 'speed';
    speedDisplayMode = 'analog';
  } else if (rawActiveView === 'digital') {
    activeView = 'speed';
    speedDisplayMode = 'digital';
  } else {
    activeView = requireEnum(raw, 'activeView', DASHBOARD_VIEWS);
    speedDisplayMode =
      raw['speedDisplayMode'] === undefined
        ? 'analog'
        : requireEnum(raw, 'speedDisplayMode', SPEED_DISPLAY_MODES);
  }

  return {
    schemaVersion: 1,
    speedUnit: requireEnum(raw, 'speedUnit', SPEED_UNITS),
    distanceUnit: requireEnum(raw, 'distanceUnit', DISTANCE_UNITS),
    altitudeUnit: requireEnum(raw, 'altitudeUnit', ALTITUDE_UNITS),
    coordFormat: requireEnum(raw, 'coordFormat', COORD_FORMATS),
    theme: requireEnum(raw, 'theme', THEME_MODES),
    accentPreset: requireEnum(raw, 'accentPreset', ACCENT_PRESETS),
    customAccentHex,
    fontMode: requireEnum(raw, 'fontMode', FONT_MODES),
    dialFace: requireEnum(raw, 'dialFace', DIAL_FACES),
    needleStyle: requireEnum(raw, 'needleStyle', NEEDLE_STYLES),
    speedScale: requireEnum(raw, 'speedScale', SPEED_SCALES),
    speedLimitMs: requireNullableFiniteNumber(raw, 'speedLimitMs', 0.001, 200),
    speedAlertMuted: requireBoolean(raw, 'speedAlertMuted'),
    mslCorrectionEnabled: requireBoolean(raw, 'mslCorrectionEnabled'),
    oledShiftEnabled: requireBoolean(raw, 'oledShiftEnabled'),
    orientationLock: requireEnum(raw, 'orientationLock', ORIENTATION_LOCKS),
    keepAwakeEnabled: requireBoolean(raw, 'keepAwakeEnabled'),
    showRollingOdometer: requireBoolean(raw, 'showRollingOdometer'),
    digitalZoomMode: requireBoolean(raw, 'digitalZoomMode'),
    compassSize: requireEnum(raw, 'compassSize', CARDINAL_SIZES),
    odometerMeters: requireFiniteNumber(raw, 'odometerMeters', 0),
    activeView,
    speedDisplayMode,
  };
}

function validateTrip(raw: unknown): TripRecord {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid backup: trip entry must be an object');
  }
  const id = requireString(raw, 'id', 256);
  if (id.length === 0) {
    throw new Error('Invalid backup: trip.id must not be empty');
  }
  const notes = requireOptionalString(raw, 'notes', 4096);
  return {
    id,
    name: requireString(raw, 'name', 256),
    startedAtMs: requireFiniteNumber(raw, 'startedAtMs', 0),
    endedAtMs: requireFiniteNumber(raw, 'endedAtMs', 0),
    distanceMeters: requireFiniteNumber(raw, 'distanceMeters', 0),
    maxSpeedMs: requireFiniteNumber(raw, 'maxSpeedMs', 0),
    movingAvgSpeedMs: requireFiniteNumber(raw, 'movingAvgSpeedMs', 0),
    totalAvgSpeedMs: requireFiniteNumber(raw, 'totalAvgSpeedMs', 0),
    durationMs: requireFiniteNumber(raw, 'durationMs', 0),
    movingDurationMs: requireFiniteNumber(raw, 'movingDurationMs', 0),
    pointCount: requireFiniteNumber(raw, 'pointCount', 0),
    ...(notes !== undefined ? { notes } : {}),
  };
}

function validateTrackPoint(raw: unknown): TrackPoint {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid backup: trackPoint entry must be an object');
  }
  return {
    tripId: requireString(raw, 'tripId', 256),
    seq: requireFiniteNumber(raw, 'seq', 0),
    latitude: requireFiniteNumber(raw, 'latitude', -90, 90),
    longitude: requireFiniteNumber(raw, 'longitude', -180, 180),
    altitudeMeters: requireNullableFiniteNumber(raw, 'altitudeMeters', -1000, 100_000),
    speedMs: requireFiniteNumber(raw, 'speedMs', 0),
    headingDeg: requireNullableFiniteNumber(raw, 'headingDeg', 0, 360),
    accuracyMeters: requireNullableFiniteNumber(raw, 'accuracyMeters', 0),
    timestampMs: requireFiniteNumber(raw, 'timestampMs', 0),
  };
}

function validateParkingSpot(raw: unknown): ParkingSpot | null {
  if (raw === null) {
    return null;
  }
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid backup: parkingSpot must be an object or null');
  }
  const label = requireOptionalString(raw, 'label', 256);
  return {
    latitude: requireFiniteNumber(raw, 'latitude', -90, 90),
    longitude: requireFiniteNumber(raw, 'longitude', -180, 180),
    savedAtMs: requireFiniteNumber(raw, 'savedAtMs', 0),
    accuracyMeters: requireNullableFiniteNumber(raw, 'accuracyMeters', 0),
    ...(label !== undefined ? { label } : {}),
  };
}

/**
 * Serialize a BackupPayloadV1 to JSON.
 */
export function serializeBackup(payload: BackupPayloadV1): string {
  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and strictly validate an untrusted JSON backup string into a clean BackupPayloadV1.
 * Rejects payloads > 25 MB, prototype-pollution keys (__proto__, constructor, prototype),
 * unsupported schemaVersion, and out-of-range or non-finite values.
 * Zero `as` casts on untrusted data.
 */
export function parseAndValidateBackup(rawJson: string): BackupPayloadV1 {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    throw new Error('Invalid backup: empty JSON input');
  }

  const byteLength = new TextEncoder().encode(rawJson).byteLength;
  if (byteLength > MAX_BACKUP_BYTES) {
    throw new Error(`Backup file exceeds maximum allowed size of 25 MB (${byteLength} bytes)`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson, (key, value: unknown) => {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden prototype-pollution key "${key}"`);
      }
      return value;
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Forbidden prototype-pollution key')) {
      throw err;
    }
    throw new Error('Invalid backup: malformed JSON');
  }

  assertNoForbiddenKeys(parsed);

  if (!isPlainRecord(parsed)) {
    throw new Error('Invalid backup: root payload must be a JSON object');
  }

  if (parsed['schemaVersion'] !== 1) {
    throw new Error('Invalid backup: unsupported schemaVersion (expected 1)');
  }

  const exportedAtMs = requireFiniteNumber(parsed, 'exportedAtMs', 0);
  const appVersion = requireString(parsed, 'appVersion', 64);
  if (appVersion.trim().length === 0) {
    throw new Error('Invalid backup: appVersion must not be empty');
  }

  const settings = validateSettingsStrict(parsed['settings']);

  const rawTrips = parsed['trips'];
  if (!Array.isArray(rawTrips)) {
    throw new Error('Invalid backup: "trips" must be an array');
  }
  if (rawTrips.length > MAX_TRIPS_COUNT) {
    throw new Error(`Invalid backup: too many trips (max ${MAX_TRIPS_COUNT})`);
  }
  const trips: TripRecord[] = rawTrips.map((item) => validateTrip(item));

  const rawTrackPoints = parsed['trackPoints'];
  if (!Array.isArray(rawTrackPoints)) {
    throw new Error('Invalid backup: "trackPoints" must be an array');
  }
  if (rawTrackPoints.length > MAX_TRACKPOINTS_COUNT) {
    throw new Error(`Invalid backup: too many trackPoints (max ${MAX_TRACKPOINTS_COUNT})`);
  }
  const trackPoints: TrackPoint[] = rawTrackPoints.map((item) => validateTrackPoint(item));

  const parkingSpot = validateParkingSpot(parsed['parkingSpot']);

  return {
    schemaVersion: 1,
    exportedAtMs,
    appVersion,
    settings,
    trips,
    trackPoints,
    parkingSpot,
  };
}
