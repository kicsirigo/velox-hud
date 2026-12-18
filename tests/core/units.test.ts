import { describe, expect, it } from 'vitest';
import {
  convertAltitude,
  convertDistance,
  convertSpeed,
  formatDistance,
  formatSpeed,
  getAccessibleInkColor,
} from '../../src/core/telemetry/units';

describe('SI unit conversions & WCAG contrast', () => {
  it('converts canonical m/s speed to km/h, mph, and knots', () => {
    expect(convertSpeed(10, 'kmh')).toBeCloseTo(36, 6);
    expect(convertSpeed(10, 'mph')).toBeCloseTo(22.3693629, 5);
    expect(convertSpeed(10, 'knots')).toBeCloseTo(19.4384449, 5);
  });

  it('converts canonical meters to km, mi, and nm', () => {
    expect(convertDistance(1000, 'km')).toBeCloseTo(1, 6);
    expect(convertDistance(1609.344, 'mi')).toBeCloseTo(1, 5);
    expect(convertDistance(1852, 'nm')).toBeCloseTo(1, 5);
  });

  it('converts canonical meters altitude to m and ft', () => {
    expect(convertAltitude(100, 'm')).toBe(100);
    expect(convertAltitude(100, 'ft')).toBeCloseTo(328.08399, 4);
  });

  it('formats speed and distance strings deterministically', () => {
    expect(formatSpeed(27.7778, 'kmh')).toBe('100');
    expect(formatSpeed(10, 'kmh', 1)).toBe('36.0');
    expect(formatDistance(12_345, 'km', 2)).toBe('12.35');
    expect(formatDistance(1609.344, 'mi', 1)).toBe('1.0');
  });

  it('computes WCAG accessible ink color for dark and light accents', () => {
    expect(getAccessibleInkColor('#F59E0B')).toBe('#000000');
    expect(getAccessibleInkColor('#E2E8F0')).toBe('#000000');
    expect(getAccessibleInkColor('#1D4ED8')).toBe('#FFFFFF');
    expect(getAccessibleInkColor('#000000')).toBe('#FFFFFF');
    expect(getAccessibleInkColor('#FFFFFF')).toBe('#000000');
  });

  it('rejects invalid hex strings in getAccessibleInkColor', () => {
    expect(() => getAccessibleInkColor('#FFF')).toThrow(RangeError);
    expect(() => getAccessibleInkColor('F59E0B')).toThrow(RangeError);
    expect(() => getAccessibleInkColor('#GGGGGG')).toThrow(RangeError);
    expect(() => getAccessibleInkColor('rgb(0,0,0)')).toThrow(RangeError);
  });
});
