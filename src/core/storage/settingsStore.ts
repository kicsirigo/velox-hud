import type {
  AccentPresetId,
  AltitudeUnit,
  AppSettings,
  CardinalSize,
  CoordFormat,
  DashboardView,
  DialFace,
  DistanceUnit,
  FontMode,
  NeedleStyle,
  OrientationLock,
  SpeedDisplayMode,
  SpeedScale,
  SpeedUnit,
  ThemeMode,
} from '../types';

export const SETTINGS_STORAGE_KEY = 'velox-hud:settings:v1';

export const DEFAULT_SETTINGS: AppSettings = {
  schemaVersion: 1,
  speedUnit: 'kmh',
  distanceUnit: 'km',
  altitudeUnit: 'm',
  coordFormat: 'dd',
  theme: 'oled-dark',
  accentPreset: 'amber',
  customAccentHex: '#F59E0B',
  fontMode: 'sans',
  dialFace: 'chrono',
  needleStyle: 'blade',
  speedScale: 220,
  speedLimitMs: null,
  speedAlertMuted: false,
  mslCorrectionEnabled: true,
  oledShiftEnabled: true,
  orientationLock: 'auto',
  keepAwakeEnabled: true,
  showRollingOdometer: true,
  digitalZoomMode: false,
  compassSize: 'md',
  odometerMeters: 0,
  activeView: 'speed',
  speedDisplayMode: 'analog',
};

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
const DASHBOARD_VIEWS: readonly DashboardView[] = ['speed', 'hud', 'dynamics', 'map', 'trips'];
const SPEED_DISPLAY_MODES: readonly SpeedDisplayMode[] = ['analog', 'digital'];
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEnumOrFallback<T extends string | number>(
  raw: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const val = raw[key];
  for (const candidate of allowed) {
    if (val === candidate) {
      return candidate;
    }
  }
  return fallback;
}

function readBooleanOrFallback(
  raw: Record<string, unknown>,
  key: string,
  fallback: boolean,
): boolean {
  const val = raw[key];
  return typeof val === 'boolean' ? val : fallback;
}

function readNonNegativeFiniteOrFallback(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const val = raw[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

function readSpeedLimitOrFallback(
  raw: Record<string, unknown>,
  key: string,
  fallback: number | null,
): number | null {
  const val = raw[key];
  if (val === null) {
    return null;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 200) {
    return val;
  }
  return fallback;
}

function readHexColorOrFallback(
  raw: Record<string, unknown>,
  key: string,
  fallback: string,
): string {
  const val = raw[key];
  return typeof val === 'string' && HEX_COLOR_RE.test(val) ? val : fallback;
}

/**
 * Safely validate an unknown object into AppSettings, falling back to DEFAULT_SETTINGS
 * for any missing or out-of-range fields.
 */
export function sanitizeSettings(raw: unknown): AppSettings {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_SETTINGS };
  }

  const rawActiveView = raw['activeView'];
  let activeView: DashboardView;
  let speedDisplayMode: SpeedDisplayMode;

  if (rawActiveView === 'analog') {
    activeView = 'speed';
    speedDisplayMode = 'analog';
  } else if (rawActiveView === 'digital') {
    activeView = 'speed';
    speedDisplayMode = 'digital';
  } else {
    activeView = readEnumOrFallback(raw, 'activeView', DASHBOARD_VIEWS, DEFAULT_SETTINGS.activeView);
    speedDisplayMode = readEnumOrFallback(
      raw,
      'speedDisplayMode',
      SPEED_DISPLAY_MODES,
      DEFAULT_SETTINGS.speedDisplayMode,
    );
  }

  return {
    schemaVersion: 1,
    speedUnit: readEnumOrFallback(raw, 'speedUnit', SPEED_UNITS, DEFAULT_SETTINGS.speedUnit),
    distanceUnit: readEnumOrFallback(
      raw,
      'distanceUnit',
      DISTANCE_UNITS,
      DEFAULT_SETTINGS.distanceUnit,
    ),
    altitudeUnit: readEnumOrFallback(
      raw,
      'altitudeUnit',
      ALTITUDE_UNITS,
      DEFAULT_SETTINGS.altitudeUnit,
    ),
    coordFormat: readEnumOrFallback(raw, 'coordFormat', COORD_FORMATS, DEFAULT_SETTINGS.coordFormat),
    theme: readEnumOrFallback(raw, 'theme', THEME_MODES, DEFAULT_SETTINGS.theme),
    accentPreset: readEnumOrFallback(
      raw,
      'accentPreset',
      ACCENT_PRESETS,
      DEFAULT_SETTINGS.accentPreset,
    ),
    customAccentHex: readHexColorOrFallback(
      raw,
      'customAccentHex',
      DEFAULT_SETTINGS.customAccentHex,
    ),
    fontMode: readEnumOrFallback(raw, 'fontMode', FONT_MODES, DEFAULT_SETTINGS.fontMode),
    dialFace: readEnumOrFallback(raw, 'dialFace', DIAL_FACES, DEFAULT_SETTINGS.dialFace),
    needleStyle: readEnumOrFallback(raw, 'needleStyle', NEEDLE_STYLES, DEFAULT_SETTINGS.needleStyle),
    speedScale: readEnumOrFallback(raw, 'speedScale', SPEED_SCALES, DEFAULT_SETTINGS.speedScale),
    speedLimitMs: readSpeedLimitOrFallback(raw, 'speedLimitMs', DEFAULT_SETTINGS.speedLimitMs),
    speedAlertMuted: readBooleanOrFallback(
      raw,
      'speedAlertMuted',
      DEFAULT_SETTINGS.speedAlertMuted,
    ),
    mslCorrectionEnabled: readBooleanOrFallback(
      raw,
      'mslCorrectionEnabled',
      DEFAULT_SETTINGS.mslCorrectionEnabled,
    ),
    oledShiftEnabled: readBooleanOrFallback(
      raw,
      'oledShiftEnabled',
      DEFAULT_SETTINGS.oledShiftEnabled,
    ),
    orientationLock: readEnumOrFallback(
      raw,
      'orientationLock',
      ORIENTATION_LOCKS,
      DEFAULT_SETTINGS.orientationLock,
    ),
    keepAwakeEnabled: readBooleanOrFallback(
      raw,
      'keepAwakeEnabled',
      DEFAULT_SETTINGS.keepAwakeEnabled,
    ),
    showRollingOdometer: readBooleanOrFallback(
      raw,
      'showRollingOdometer',
      DEFAULT_SETTINGS.showRollingOdometer,
    ),
    digitalZoomMode: readBooleanOrFallback(
      raw,
      'digitalZoomMode',
      DEFAULT_SETTINGS.digitalZoomMode,
    ),
    compassSize: readEnumOrFallback(
      raw,
      'compassSize',
      CARDINAL_SIZES,
      DEFAULT_SETTINGS.compassSize,
    ),
    odometerMeters: readNonNegativeFiniteOrFallback(
      raw,
      'odometerMeters',
      DEFAULT_SETTINGS.odometerMeters,
    ),
    activeView,
    speedDisplayMode,
  };
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Load AppSettings from localStorage with safe JSON parsing and field-level fallback.
 */
export function loadSettings(storage?: Storage): AppSettings {
  const store = resolveStorage(storage);
  if (store === null) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (raw === null) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Persist validated AppSettings to localStorage under the versioned key.
 */
export function saveSettings(settings: AppSettings, storage?: Storage): void {
  const store = resolveStorage(storage);
  if (store === null) {
    return;
  }
  const safe = sanitizeSettings(settings);
  try {
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}
