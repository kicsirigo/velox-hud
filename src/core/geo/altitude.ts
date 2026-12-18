/**
 * Compact 15° × 15° EGM96 geoid undulation table (N in integer meters).
 * Rows: latitude 90°, 75°, 60°, 45°, 30°, 15°, 0°, -15°, -30°, -45°, -60°, -75°, -90° (13 rows).
 * Cols: longitude 0°, 15°, 30°, ..., 345° (24 cols, wrapping 360° -> 0°).
 *
 * Orthometric (Mean Sea Level) height = Ellipsoidal height (WGS-84) - N(lat, lon).
 */
const EGM96_GRID: readonly (readonly number[])[] = [
  // 90°N (North Pole)
  [14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14],
  // 75°N
  [37, 29, 20, 14, 11, 8, 3, -5, -10, -7, -2, 3, 5, 4, 2, -2, -9, -15, -13, -4, 10, 26, 39, 43],
  // 60°N
  [48, 34, 22, 12, 4, -8, -22, -31, -30, -24, -10, 6, 14, 14, 11, -3, -24, -40, -43, -28, -2, 26, 52, 62],
  // 45°N
  [49, 46, 36, 16, -2, -26, -42, -45, -35, -18, 12, 32, 24, 6, -12, -24, -30, -35, -36, -32, -22, -4, 24, 44],
  // 30°N
  [42, 31, 14, -4, -30, -56, -64, -50, -24, 8, 30, 36, 18, -6, -22, -30, -32, -30, -28, -32, -36, -24, 10, 34],
  // 15°N
  [26, 18, 4, -18, -48, -92, -74, -42, -6, 28, 52, 34, 8, -14, -22, -16, -14, -18, -22, -38, -42, -20, 4, 22],
  // 0° (Equator)
  [18, 12, -6, -28, -62, -102, -84, -40, 18, 58, 78, 56, 24, 4, -8, -10, -6, 8, 16, -12, -22, -10, 8, 16],
  // 15°S
  [16, 14, 4, -16, -38, -56, -54, -26, 22, 54, 62, 56, 36, 16, 4, 2, 6, 22, 34, 14, -8, -10, 4, 14],
  // 30°S
  [24, 28, 26, 10, -10, -26, -30, -14, 14, 34, 42, 46, 32, 10, -8, -16, -12, 8, 22, 12, 4, 6, 14, 20],
  // 45°S
  [22, 32, 38, 30, 12, -6, -18, -22, -14, 4, 20, 28, 22, 2, -18, -28, -26, -8, 8, 12, 14, 16, 18, 20],
  // 60°S
  [12, 20, 24, 20, 8, -8, -22, -30, -34, -26, -14, -4, -2, -14, -28, -36, -34, -20, -4, 8, 14, 14, 12, 10],
  // 75°S
  [-6, 0, 4, 2, -6, -16, -26, -34, -40, -42, -38, -32, -28, -32, -38, -44, -42, -32, -20, -10, -4, -4, -6, -8],
  // 90°S (South Pole)
  [-30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30, -30],
];

const LAT_STEP = 15;
const LON_STEP = 15;
const MAX_ROW = EGM96_GRID.length - 1; // 12
const NUM_COLS = 24;

function readGrid(row: number, col: number): number {
  return EGM96_GRID[row]?.[col] ?? 0;
}

/**
 * Returns the bilinearly interpolated EGM96 geoid undulation N (in meters)
 * for the given WGS-84 latitude and longitude.
 */
export function getGeoidUndulationMeters(lat: number, lon: number): number {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new RangeError('Latitude and longitude must be finite numbers');
  }

  const clampedLat = Math.min(90, Math.max(-90, lat));
  const normalizedLon = ((lon % 360) + 360) % 360;

  const rowFloat = (90 - clampedLat) / LAT_STEP;
  const r0 = Math.min(MAX_ROW, Math.floor(rowFloat));
  const r1 = Math.min(MAX_ROW, r0 + 1);
  const fr = rowFloat - r0;

  const colFloat = normalizedLon / LON_STEP;
  const c0 = Math.floor(colFloat) % NUM_COLS;
  const c1 = (c0 + 1) % NUM_COLS;
  const fc = colFloat - Math.floor(colFloat);

  const n00 = readGrid(r0, c0);
  const n01 = readGrid(r0, c1);
  const n10 = readGrid(r1, c0);
  const n11 = readGrid(r1, c1);

  const top = n00 + (n01 - n00) * fc;
  const bottom = n10 + (n11 - n10) * fc;
  return top + (bottom - top) * fr;
}

/**
 * Converts a WGS-84 ellipsoidal altitude (meters) to Mean Sea Level (orthometric)
 * altitude using the embedded EGM96 geoid undulation model.
 */
export function ellipsoidalToMsl(ellipsoidalMeters: number, lat: number, lon: number): number {
  if (!Number.isFinite(ellipsoidalMeters)) {
    throw new RangeError('Ellipsoidal altitude must be a finite number');
  }
  return ellipsoidalMeters - getGeoidUndulationMeters(lat, lon);
}
