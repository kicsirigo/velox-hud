import type { CoordFormat } from '../types';

const WGS84_A = 6_378_137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_B = WGS84_A * (1 - WGS84_F);
const EARTH_MEAN_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const VINCENTY_MAX_ITER = 200;
const VINCENTY_TOLERANCE = 1e-12;

const CARDINALS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const CARDINALS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

function assertFiniteCoords(lat1: number, lon1: number, lat2: number, lon2: number): void {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    throw new RangeError('Coordinates must be finite numbers');
  }
}

/**
 * Great-circle Haversine distance on a mean sphere (R = 6,371,008.8 m).
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  assertFiniteCoords(lat1, lon1, lat2, lon2);
  if (lat1 === lat2 && lon1 === lon2) return 0;

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLambda = (lon2 - lon1) * DEG_TO_RAD;

  const sinDPhi = Math.sin(dPhi * 0.5);
  const sinDLambda = Math.sin(dLambda * 0.5);

  const aRaw = sinDPhi * sinDPhi + Math.cos(phi1) * Math.cos(phi2) * sinDLambda * sinDLambda;
  const a = Math.min(1, Math.max(0, aRaw));
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_MEAN_RADIUS_M * c;
}

/**
 * WGS-84 ellipsoidal geodesic distance via Vincenty's inverse formula,
 * with automatic Haversine fallback for non-convergent (nearly antipodal) pairs.
 */
export function vincentyDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  assertFiniteCoords(lat1, lon1, lat2, lon2);
  if (lat1 === lat2 && lon1 === lon2) return 0;

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const L = (lon2 - lon1) * DEG_TO_RAD;

  const U1 = Math.atan((1 - WGS84_F) * Math.tan(phi1));
  const U2 = Math.atan((1 - WGS84_F) * Math.tan(phi2));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  let lambdaP = 2 * Math.PI;
  let iter = 0;

  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let cosSqAlpha = 0;
  let cos2SigmaM = 0;

  while (Math.abs(lambda - lambdaP) > VINCENTY_TOLERANCE && iter < VINCENTY_MAX_ITER) {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);

    const term1 = cosU2 * sinLambda;
    const term2 = cosU1 * sinU2 - sinU1 * cosU2 * cosLambda;
    sinSigma = Math.sqrt(term1 * term1 + term2 * term2);
    if (sinSigma === 0) return 0;

    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);

    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    cosSqAlpha = 1 - sinAlpha * sinAlpha;
    cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;

    const C = (WGS84_F / 16) * cosSqAlpha * (4 + WGS84_F * (4 - 3 * cosSqAlpha));
    lambdaP = lambda;
    lambda =
      L +
      (1 - C) *
        WGS84_F *
        sinAlpha *
        (sigma +
          C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));

    iter += 1;
  }

  if (iter >= VINCENTY_MAX_ITER) {
    return haversineDistanceMeters(lat1, lon1, lat2, lon2);
  }

  const uSq = (cosSqAlpha * (WGS84_A * WGS84_A - WGS84_B * WGS84_B)) / (WGS84_B * WGS84_B);
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const deltaSigma =
    B *
    sinSigma *
    (cos2SigmaM +
      (B / 4) *
        (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
          (B / 6) *
            cos2SigmaM *
            (-3 + 4 * sinSigma * sinSigma) *
            (-3 + 4 * cos2SigmaM * cos2SigmaM)));

  return WGS84_B * A * (sigma - deltaSigma);
}

/**
 * Initial forward azimuth from point 1 to point 2 in degrees [0, 360).
 */
export function initialBearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  assertFiniteCoords(lat1, lon1, lat2, lon2);
  if (lat1 === lat2 && lon1 === lon2) return 0;

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lon2 - lon1) * DEG_TO_RAD;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

  return ((Math.atan2(y, x) * RAD_TO_DEG) % 360 + 360) % 360;
}

/**
 * Maps a bearing in degrees to an 8-point or 16-point compass cardinal label.
 */
export function bearingToCardinal(deg: number, points: 8 | 16 = 8): string {
  if (!Number.isFinite(deg)) {
    throw new RangeError('Bearing must be a finite number');
  }
  const normalized = ((deg % 360) + 360) % 360;
  const table = points === 16 ? CARDINALS_16 : CARDINALS_8;
  const sectorSize = 360 / table.length;
  const index = Math.floor((normalized + sectorSize * 0.5) / sectorSize) % table.length;
  return table[index] ?? 'N';
}

/**
 * Formats a latitude or longitude in Decimal Degrees (DD), Degrees Decimal Minutes (DDM),
 * or Degrees Minutes Seconds (DMS) with N/S/E/W hemisphere suffix.
 */
export function formatCoordinate(
  value: number,
  axis: 'lat' | 'lon',
  format: CoordFormat,
): string {
  if (!Number.isFinite(value)) {
    throw new RangeError('Coordinate must be a finite number');
  }

  const hemisphere = axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  const abs = Math.abs(value);

  if (format === 'dd') {
    return `${abs.toFixed(5)}° ${hemisphere}`;
  }

  if (format === 'ddm') {
    let degrees = Math.floor(abs);
    let minutes = (abs - degrees) * 60;
    if (Number(minutes.toFixed(3)) >= 60) {
      degrees += 1;
      minutes = 0;
    }
    const minStr = minutes.toFixed(3).padStart(6, '0');
    return `${degrees}° ${minStr}' ${hemisphere}`;
  }

  let degrees = Math.floor(abs);
  const rawMinutes = (abs - degrees) * 60;
  let minutes = Math.floor(rawMinutes);
  let seconds = (rawMinutes - minutes) * 60;

  if (Number(seconds.toFixed(1)) >= 60) {
    seconds = 0;
    minutes += 1;
    if (minutes >= 60) {
      minutes = 0;
      degrees += 1;
    }
  }

  const minStr = String(minutes).padStart(2, '0');
  const secStr = seconds.toFixed(1).padStart(4, '0');
  return `${degrees}° ${minStr}' ${secStr}" ${hemisphere}`;
}
