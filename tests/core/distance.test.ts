import { describe, expect, it } from 'vitest';
import {
  bearingToCardinal,
  formatCoordinate,
  haversineDistanceMeters,
  initialBearingDegrees,
  vincentyDistanceMeters,
} from '../../src/core/geo/distance';

describe('geodesic distance & bearing', () => {
  it('computes Budapest to Vienna distance within expected WGS-84 bounds', () => {
    // Budapest (47.4979, 19.0402) -> Vienna (48.2082, 16.3738)
    // Known WGS-84 geodesic distance: ~214,320 m
    const vincenty = vincentyDistanceMeters(47.4979, 19.0402, 48.2082, 16.3738);
    const haversine = haversineDistanceMeters(47.4979, 19.0402, 48.2082, 16.3738);

    expect(vincenty).toBeGreaterThan(213_800);
    expect(vincenty).toBeLessThan(214_800);
    expect(Math.abs(vincenty - haversine)).toBeLessThan(1_000);
  });

  it('returns 0 for coincident points', () => {
    expect(vincentyDistanceMeters(47.4979, 19.0402, 47.4979, 19.0402)).toBe(0);
    expect(haversineDistanceMeters(47.4979, 19.0402, 47.4979, 19.0402)).toBe(0);
  });

  it('falls back cleanly to Haversine on antipodal points without NaN', () => {
    // Half Earth circumference on mean sphere R=6371008.8: pi * R ≈ 20,015,114 m
    // On WGS-84 meridian/equator: ~20,003,931 m
    const d = vincentyDistanceMeters(0, 0, 0, 180);
    expect(Number.isFinite(d)).toBe(true);
    expect(d).toBeGreaterThan(20_000_000);
    expect(d).toBeLessThan(20_020_000);
  });

  it('throws RangeError on non-finite coordinates', () => {
    expect(() => vincentyDistanceMeters(NaN, 19, 48, 16)).toThrow(RangeError);
    expect(() => vincentyDistanceMeters(47, Infinity, 48, 16)).toThrow(RangeError);
    expect(() => haversineDistanceMeters(47, 19, -Infinity, 16)).toThrow(RangeError);
    expect(() => initialBearingDegrees(NaN, 0, 1, 1)).toThrow(RangeError);
  });

  it('computes initial bearing from Budapest to Vienna (~292 deg WNW)', () => {
    const bearing = initialBearingDegrees(47.4979, 19.0402, 48.2082, 16.3738);
    expect(bearing).toBeGreaterThan(290);
    expect(bearing).toBeLessThan(294);
    expect(bearingToCardinal(bearing, 16)).toBe('WNW');
    expect(bearingToCardinal(bearing, 8)).toBe('NW');
  });

  it('maps bearings to 8-point and 16-point cardinal strings across wrap-around', () => {
    expect(bearingToCardinal(0, 8)).toBe('N');
    expect(bearingToCardinal(359.9, 8)).toBe('N');
    expect(bearingToCardinal(90, 8)).toBe('E');
    expect(bearingToCardinal(225, 8)).toBe('SW');
    expect(bearingToCardinal(-90, 8)).toBe('W');
    expect(bearingToCardinal(22.5, 16)).toBe('NNE');
    expect(bearingToCardinal(337.5, 16)).toBe('NNW');
  });

  it('formats coordinates in DD, DDM, and DMS with hemisphere suffixes', () => {
    expect(formatCoordinate(47.4979, 'lat', 'dd')).toBe('47.49790° N');
    expect(formatCoordinate(-33.8688, 'lat', 'dd')).toBe('33.86880° S');
    expect(formatCoordinate(-122.4194, 'lon', 'dd')).toBe('122.41940° W');
    expect(formatCoordinate(19.0402, 'lon', 'ddm')).toBe("19° 02.412' E");
    expect(formatCoordinate(47.5, 'lat', 'dms')).toBe('47° 30\' 00.0" N');
    expect(formatCoordinate(-0.5, 'lon', 'dms')).toBe('0° 30\' 00.0" W');
  });
});
