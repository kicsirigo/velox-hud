import type { TrackPoint, TripRecord } from '../types';

export const MAX_GPX_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ParsedGpxTrip {
  readonly name: string;
  readonly notes?: string;
  readonly trip: TripRecord;
  readonly points: readonly TrackPoint[];
}

const FORBIDDEN_XXE_PATTERNS: readonly { readonly pattern: RegExp; readonly label: string }[] = [
  { pattern: /<!\s*DOCTYPE\b/i, label: 'DOCTYPE' },
  { pattern: /<!\s*ENTITY\b/i, label: 'ENTITY' },
  { pattern: /\bSYSTEM\s+["']/i, label: 'SYSTEM' },
  { pattern: /\bPUBLIC\s+["']/i, label: 'PUBLIC' },
];

const EARTH_RADIUS_M = 6371008.8;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

function getChildTextByLocalName(parent: Element, localName: string): string | null {
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children.item(i);
    if (child && child.localName === localName) {
      return child.textContent;
    }
  }
  return null;
}

function getDescendantTextByLocalName(parent: Element, localName: string): string | null {
  const elements = parent.getElementsByTagName('*');
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements.item(i);
    if (el && el.localName === localName) {
      return el.textContent;
    }
  }
  return null;
}

function parseFiniteFloat(raw: string | null, fieldName: string): number {
  if (raw === null || raw.trim() === '') {
    throw new Error(`Invalid GPX: missing ${fieldName}`);
  }
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid GPX: non-finite ${fieldName}`);
  }
  return value;
}

function parseOptionalFiniteFloat(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) {
    return null;
  }
  return value;
}

function generateTripId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gpx-${crypto.randomUUID()}`;
  }
  return `gpx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Parse and strictly validate a GPX 1.1 XML string.
 * Rejects oversized payloads (> 10 MB), XXE declarations (DOCTYPE/ENTITY/SYSTEM/PUBLIC),
 * malformed XML, and out-of-range or non-finite coordinates.
 */
export function parseGpxToTrip(xml: string, tripId?: string): ParsedGpxTrip {
  if (typeof xml !== 'string' || xml.trim().length === 0) {
    throw new Error('Invalid GPX: empty XML payload');
  }

  const byteLength = new TextEncoder().encode(xml).byteLength;
  if (byteLength > MAX_GPX_BYTES) {
    throw new Error(`GPX file exceeds maximum allowed size of 10 MB (${byteLength} bytes)`);
  }

  for (const { pattern, label } of FORBIDDEN_XXE_PATTERNS) {
    if (pattern.test(xml)) {
      throw new Error(`Forbidden XML construct (${label}) rejected for XXE protection`);
    }
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');

  const parserErrors = doc.getElementsByTagName('parsererror');
  if (parserErrors.length > 0) {
    throw new Error('Invalid GPX: XML parse error');
  }

  const root = doc.documentElement;
  if (!root || root.localName !== 'gpx') {
    throw new Error('Invalid GPX: root element must be <gpx>');
  }

  const metadataEl = Array.from(root.children).find((el) => el.localName === 'metadata') ?? null;
  const trkEl = Array.from(root.children).find((el) => el.localName === 'trk') ?? null;

  const rawName =
    (trkEl ? getChildTextByLocalName(trkEl, 'name') : null) ??
    (metadataEl ? getChildTextByLocalName(metadataEl, 'name') : null) ??
    'Imported GPX Trip';
  const name = rawName.trim().length > 0 ? rawName.trim() : 'Imported GPX Trip';

  const rawNotes =
    (trkEl ? getChildTextByLocalName(trkEl, 'desc') : null) ??
    (metadataEl ? getChildTextByLocalName(metadataEl, 'desc') : null);
  const notes = rawNotes !== null && rawNotes.trim().length > 0 ? rawNotes.trim() : undefined;

  const trkptElements = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'trkpt',
  );

  if (trkptElements.length === 0) {
    throw new Error('Invalid GPX: no <trkpt> trackpoints found');
  }

  const resolvedTripId = tripId ?? generateTripId();
  const points: TrackPoint[] = [];
  const fallbackBaseTimeMs = Date.now();

  for (let seq = 0; seq < trkptElements.length; seq += 1) {
    const el = trkptElements[seq]!;
    const latitude = parseFiniteFloat(el.getAttribute('lat'), 'latitude');
    const longitude = parseFiniteFloat(el.getAttribute('lon'), 'longitude');

    if (latitude < -90 || latitude > 90) {
      throw new Error(`Invalid GPX: latitude out of range [-90, 90]: ${latitude}`);
    }
    if (longitude < -180 || longitude > 180) {
      throw new Error(`Invalid GPX: longitude out of range [-180, 180]: ${longitude}`);
    }

    const eleRaw = getChildTextByLocalName(el, 'ele');
    let altitudeMeters: number | null = null;
    if (eleRaw !== null && eleRaw.trim() !== '') {
      altitudeMeters = parseFiniteFloat(eleRaw, 'elevation');
    }

    const timeRaw = getChildTextByLocalName(el, 'time');
    let timestampMs: number;
    if (timeRaw !== null && timeRaw.trim() !== '') {
      const parsedTime = Date.parse(timeRaw.trim());
      if (!Number.isFinite(parsedTime)) {
        throw new Error(`Invalid GPX: invalid timestamp "${timeRaw}"`);
      }
      timestampMs = parsedTime;
    } else {
      timestampMs = fallbackBaseTimeMs + seq * 1000;
    }

    const extEl = Array.from(el.children).find((c) => c.localName === 'extensions') ?? null;
    const extSpeed = extEl ? parseOptionalFiniteFloat(getDescendantTextByLocalName(extEl, 'speed')) : null;
    const extHeading = extEl
      ? parseOptionalFiniteFloat(getDescendantTextByLocalName(extEl, 'heading'))
      : null;
    const extAccuracy = extEl
      ? parseOptionalFiniteFloat(getDescendantTextByLocalName(extEl, 'accuracy'))
      : null;

    const speedMs = extSpeed !== null && extSpeed >= 0 ? extSpeed : 0;
    const headingDeg =
      extHeading !== null && extHeading >= 0 && extHeading <= 360 ? extHeading : null;
    const accuracyMeters = extAccuracy !== null && extAccuracy >= 0 ? extAccuracy : null;

    points.push({
      tripId: resolvedTripId,
      seq,
      latitude,
      longitude,
      altitudeMeters,
      speedMs,
      headingDeg,
      accuracyMeters,
      timestampMs,
    });
  }

  let distanceMeters = 0;
  let maxSpeedMs = 0;
  let movingDurationMs = 0;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i]!;
    if (pt.speedMs > maxSpeedMs) {
      maxSpeedMs = pt.speedMs;
    }
    if (i > 0) {
      const prev = points[i - 1]!;
      const segDist = haversineMeters(prev.latitude, prev.longitude, pt.latitude, pt.longitude);
      distanceMeters += segDist;
      const dtMs = Math.max(0, pt.timestampMs - prev.timestampMs);
      const segSpeed = pt.speedMs > 0 ? pt.speedMs : dtMs > 0 ? segDist / (dtMs / 1000) : 0;
      if (segSpeed > maxSpeedMs) {
        maxSpeedMs = segSpeed;
      }
      if (segSpeed >= 0.5) {
        movingDurationMs += dtMs;
      }
    }
  }

  const startedAtMs = points[0]!.timestampMs;
  const endedAtMs = points[points.length - 1]!.timestampMs;
  const durationMs = Math.max(0, endedAtMs - startedAtMs);
  const totalAvgSpeedMs = durationMs > 0 ? distanceMeters / (durationMs / 1000) : 0;
  const movingAvgSpeedMs = movingDurationMs > 0 ? distanceMeters / (movingDurationMs / 1000) : 0;

  const trip: TripRecord = {
    id: resolvedTripId,
    name,
    startedAtMs,
    endedAtMs,
    distanceMeters,
    maxSpeedMs,
    movingAvgSpeedMs,
    totalAvgSpeedMs,
    durationMs,
    movingDurationMs,
    pointCount: points.length,
    ...(notes !== undefined ? { notes } : {}),
  };

  return {
    name,
    ...(notes !== undefined ? { notes } : {}),
    trip,
    points,
  };
}
