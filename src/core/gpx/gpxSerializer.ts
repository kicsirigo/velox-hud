import type { TrackPoint, TripRecord } from '../types';

export interface GpxTrackPointExtensions {
  readonly longitudinalG?: number;
  readonly lateralG?: number;
  readonly totalG?: number;
}

export type GpxSerializablePoint = TrackPoint & GpxTrackPointExtensions;

const XML_ESCAPE_MAP: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/**
 * Escape all 5 XML special characters for safe interpolation in text nodes and attributes.
 */
export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => XML_ESCAPE_MAP[ch] ?? ch);
}

function isValidLatLon(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function formatIsoTime(timestampMs: number): string | null {
  if (!Number.isFinite(timestampMs)) {
    return null;
  }
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

/**
 * Serialize a TripRecord and its TrackPoints into a valid GPX 1.1 XML document
 * with VeloxHUD extensions for speed, heading, accuracy, and optional G-force telemetry.
 * Points with non-finite or out-of-range coordinates are omitted.
 */
export function serializeTripToGpx(
  trip: TripRecord,
  points: readonly GpxSerializablePoint[],
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="VeloxHUD" xmlns="http://www.topografix.com/GPX/1/1" xmlns:velox="https://veloxhud.app/ns/gpx/1">',
    '  <metadata>',
    `    <name>${escapeXml(trip.name)}</name>`,
  ];

  if (typeof trip.notes === 'string' && trip.notes.length > 0) {
    lines.push(`    <desc>${escapeXml(trip.notes)}</desc>`);
  }

  const startIso = formatIsoTime(trip.startedAtMs);
  if (startIso !== null) {
    lines.push(`    <time>${startIso}</time>`);
  }

  lines.push('  </metadata>');
  lines.push('  <trk>');
  lines.push(`    <name>${escapeXml(trip.name)}</name>`);

  if (typeof trip.notes === 'string' && trip.notes.length > 0) {
    lines.push(`    <desc>${escapeXml(trip.notes)}</desc>`);
  }

  lines.push('    <trkseg>');

  for (const pt of points) {
    if (!isValidLatLon(pt.latitude, pt.longitude)) {
      continue;
    }

    lines.push(
      `      <trkpt lat="${pt.latitude.toFixed(7)}" lon="${pt.longitude.toFixed(7)}">`,
    );

    if (pt.altitudeMeters !== null && Number.isFinite(pt.altitudeMeters)) {
      lines.push(`        <ele>${pt.altitudeMeters.toFixed(2)}</ele>`);
    }

    const ptIso = formatIsoTime(pt.timestampMs);
    if (ptIso !== null) {
      lines.push(`        <time>${ptIso}</time>`);
    }

    const extLines: string[] = [];
    if (Number.isFinite(pt.speedMs) && pt.speedMs >= 0) {
      extLines.push(`          <velox:speed>${pt.speedMs.toFixed(3)}</velox:speed>`);
    }
    if (pt.headingDeg !== null && Number.isFinite(pt.headingDeg)) {
      extLines.push(`          <velox:heading>${pt.headingDeg.toFixed(2)}</velox:heading>`);
    }
    if (pt.accuracyMeters !== null && Number.isFinite(pt.accuracyMeters) && pt.accuracyMeters >= 0) {
      extLines.push(`          <velox:accuracy>${pt.accuracyMeters.toFixed(2)}</velox:accuracy>`);
    }
    if (pt.longitudinalG !== undefined && Number.isFinite(pt.longitudinalG)) {
      extLines.push(`          <velox:longitudinalG>${pt.longitudinalG.toFixed(3)}</velox:longitudinalG>`);
    }
    if (pt.lateralG !== undefined && Number.isFinite(pt.lateralG)) {
      extLines.push(`          <velox:lateralG>${pt.lateralG.toFixed(3)}</velox:lateralG>`);
    }
    if (pt.totalG !== undefined && Number.isFinite(pt.totalG)) {
      extLines.push(`          <velox:totalG>${pt.totalG.toFixed(3)}</velox:totalG>`);
    }

    if (extLines.length > 0) {
      lines.push('        <extensions>');
      lines.push(...extLines);
      lines.push('        </extensions>');
    }

    lines.push('      </trkpt>');
  }

  lines.push('    </trkseg>');
  lines.push('  </trk>');
  lines.push('</gpx>');

  return lines.join('\n');
}
