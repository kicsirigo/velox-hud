import type { AltitudeUnit, DistanceUnit, SpeedUnit } from '../types';

export const SPEED_FACTORS = {
  kmh: 3.6,
  mph: 2.2369362920544,
  knots: 1.9438444924406,
} as const satisfies Record<SpeedUnit, number>;

export const DISTANCE_FACTORS = {
  km: 0.001,
  mi: 0.00062137119223733,
  nm: 0.00053995680345572,
} as const satisfies Record<DistanceUnit, number>;

export const ALTITUDE_FACTORS = {
  m: 1,
  ft: 3.2808398950131,
} as const satisfies Record<AltitudeUnit, number>;

export const SPEED_UNIT_LABELS = {
  kmh: 'km/h',
  mph: 'mph',
  knots: 'kn',
} as const satisfies Record<SpeedUnit, string>;

export const DISTANCE_UNIT_LABELS = {
  km: 'km',
  mi: 'mi',
  nm: 'nm',
} as const satisfies Record<DistanceUnit, string>;

export const ALTITUDE_UNIT_LABELS = {
  m: 'm',
  ft: 'ft',
} as const satisfies Record<AltitudeUnit, string>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function convertSpeed(speedMs: number, unit: SpeedUnit): number {
  if (!Number.isFinite(speedMs)) return 0;
  return speedMs * SPEED_FACTORS[unit];
}

export function convertSpeedToMs(value: number, unit: SpeedUnit): number {
  if (!Number.isFinite(value)) return 0;
  return value / SPEED_FACTORS[unit];
}

export function convertDistance(meters: number, unit: DistanceUnit): number {
  if (!Number.isFinite(meters)) return 0;
  return meters * DISTANCE_FACTORS[unit];
}

export function convertDistanceToMeters(value: number, unit: DistanceUnit): number {
  if (!Number.isFinite(value)) return 0;
  return value / DISTANCE_FACTORS[unit];
}

export function convertAltitude(meters: number, unit: AltitudeUnit): number {
  if (!Number.isFinite(meters)) return 0;
  return meters * ALTITUDE_FACTORS[unit];
}

export function formatSpeed(speedMs: number, unit: SpeedUnit, decimals = 0): string {
  const safeSpeed = Number.isFinite(speedMs) ? Math.max(0, speedMs) : 0;
  return convertSpeed(safeSpeed, unit).toFixed(decimals);
}

export function formatDistance(meters: number, unit: DistanceUnit, decimals = 1): string {
  const safeMeters = Number.isFinite(meters) ? Math.max(0, meters) : 0;
  return convertDistance(safeMeters, unit).toFixed(decimals);
}

export function formatAltitude(meters: number, unit: AltitudeUnit): string {
  if (!Number.isFinite(meters)) return '--';
  return `${Math.round(convertAltitude(meters, unit))} ${ALTITUDE_UNIT_LABELS[unit]}`;
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/**
 * Computes WCAG 2.1 relative luminance for a `#RRGGBB` background color and returns
 * the higher-contrast foreground ink (`'#000000'` or `'#FFFFFF'`).
 */
export function getAccessibleInkColor(hexBg: string): '#000000' | '#FFFFFF' {
  if (!HEX_COLOR_RE.test(hexBg)) {
    throw new RangeError(`Invalid 6-digit hex color: "${hexBg}"`);
  }

  const r = Number.parseInt(hexBg.slice(1, 3), 16);
  const g = Number.parseInt(hexBg.slice(3, 5), 16);
  const b = Number.parseInt(hexBg.slice(5, 7), 16);

  const luminance =
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b);

  const contrastWithBlack = (luminance + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (luminance + 0.05);

  return contrastWithBlack >= contrastWithWhite ? '#000000' : '#FFFFFF';
}
