import { describe, it, expect } from 'vitest';
import { escapeXml, serializeTripToGpx } from '../../src/core/gpx/gpxSerializer';
import { parseGpxToTrip } from '../../src/core/gpx/gpxParser';
import type { TripRecord, TrackPoint } from '../../src/core/types';

function makeTrip(overrides: Partial<TripRecord> = {}): TripRecord {
  return {
    id: 'trip-001',
    name: 'Danube Bend <Evening> & "Test" \'Run\'',
    startedAtMs: 1700000000000,
    endedAtMs: 1700000060000,
    distanceMeters: 1250,
    maxSpeedMs: 25,
    movingAvgSpeedMs: 20.83,
    totalAvgSpeedMs: 20.83,
    durationMs: 60000,
    movingDurationMs: 60000,
    pointCount: 2,
    notes: 'Clear sky <script>alert(1)</script> & dry tarmac',
    ...overrides,
  };
}

function makePoints(): TrackPoint[] {
  return [
    {
      tripId: 'trip-001',
      seq: 0,
      latitude: 47.4979,
      longitude: 19.0402,
      altitudeMeters: 105.5,
      speedMs: 15.25,
      headingDeg: 292.4,
      accuracyMeters: 4.2,
      timestampMs: 1700000000000,
    },
    {
      tripId: 'trip-001',
      seq: 1,
      latitude: 47.5012,
      longitude: 19.0351,
      altitudeMeters: 112.0,
      speedMs: 22.5,
      headingDeg: 310.0,
      accuracyMeters: 5.0,
      timestampMs: 1700000030000,
    },
  ];
}

describe('GPX 1.1 serializer & parser', () => {
  it('escapeXml escapes all 5 XML special characters', () => {
    expect(escapeXml(`<tag attr="a" single='b'>x & y</tag>`)).toBe(
      '&lt;tag attr=&quot;a&quot; single=&apos;b&apos;&gt;x &amp; y&lt;/tag&gt;',
    );
  });

  it('round-trips trip metadata, coordinates, elevation, timestamps, speed and heading', () => {
    const trip = makeTrip();
    const points = makePoints();

    const xml = serializeTripToGpx(trip, points);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('version="1.1"');
    expect(xml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(xml).not.toContain('<script>');
    expect(xml).toContain('Danube Bend &lt;Evening&gt; &amp; &quot;Test&quot; &apos;Run&apos;');

    const parsed = parseGpxToTrip(xml);
    expect(parsed.name).toBe(trip.name);
    expect(parsed.notes).toBe(trip.notes);
    expect(parsed.points).toHaveLength(2);

    const p0 = parsed.points[0]!;
    const p1 = parsed.points[1]!;
    expect(p0.latitude).toBeCloseTo(47.4979, 6);
    expect(p0.longitude).toBeCloseTo(19.0402, 6);
    expect(p0.altitudeMeters).toBeCloseTo(105.5, 2);
    expect(p0.speedMs).toBeCloseTo(15.25, 2);
    expect(p0.headingDeg).toBeCloseTo(292.4, 2);
    expect(p0.timestampMs).toBe(1700000000000);

    expect(p1.latitude).toBeCloseTo(47.5012, 6);
    expect(p1.longitude).toBeCloseTo(19.0351, 6);
    expect(p1.speedMs).toBeCloseTo(22.5, 2);
    expect(parsed.trip.pointCount).toBe(2);
    expect(parsed.trip.maxSpeedMs).toBeCloseTo(22.5, 2);
    expect(parsed.trip.distanceMeters).toBeGreaterThan(400);
  });

  it('omits trackpoints with NaN or Infinity coordinates during serialization', () => {
    const trip = makeTrip();
    const points: TrackPoint[] = [
      ...makePoints(),
      {
        tripId: 'trip-001',
        seq: 2,
        latitude: Number.NaN,
        longitude: 19.04,
        altitudeMeters: 100,
        speedMs: 10,
        headingDeg: 90,
        accuracyMeters: 5,
        timestampMs: 1700000040000,
      },
      {
        tripId: 'trip-001',
        seq: 3,
        latitude: 47.5,
        longitude: Number.POSITIVE_INFINITY,
        altitudeMeters: 100,
        speedMs: 10,
        headingDeg: 90,
        accuracyMeters: 5,
        timestampMs: 1700000050000,
      },
    ];

    const xml = serializeTripToGpx(trip, points);
    expect(xml).not.toContain('NaN');
    expect(xml).not.toContain('Infinity');

    const parsed = parseGpxToTrip(xml);
    expect(parsed.points).toHaveLength(2);
  });

  it('rejects XXE payloads with <!DOCTYPE and <!ENTITY before DOMParser (Review Focus #3)', () => {
    const xxePayload = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<gpx version="1.1" creator="evil" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>&xxe;</name><trkseg>
    <trkpt lat="47.5" lon="19.0"><time>2023-11-14T22:13:20.000Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

    expect(() => parseGpxToTrip(xxePayload)).toThrow(/DOCTYPE|ENTITY|XXE|forbidden/i);
  });

  it('rejects SYSTEM and PUBLIC external references case-insensitively', () => {
    const systemPayload = `<?xml version="1.0"?>
<gpx version="1.1" creator="test">
  <!-- system "http://evil.example/dtd" -->
  <trk><trkseg><trkpt lat="47.5" lon="19.0"/></trkseg></trk>
</gpx>`;
    const publicPayload = `<?xml version="1.0"?>
<gpx version="1.1" creator="test">
  <!-- PUBLIC "-//W3C//DTD" -->
  <trk><trkseg><trkpt lat="47.5" lon="19.0"/></trkseg></trk>
</gpx>`;

    expect(() => parseGpxToTrip(systemPayload)).toThrow(/forbidden|external|XXE|SYSTEM/i);
    expect(() => parseGpxToTrip(publicPayload)).toThrow(/forbidden|external|XXE|PUBLIC/i);
  });

  it('rejects out-of-range latitude lat="95" and longitude lon="181" (Review Focus #3)', () => {
    const badLatGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Bad Lat</name><trkseg>
    <trkpt lat="95" lon="19.0402"><time>2023-11-14T22:13:20.000Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

    const badLonGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Bad Lon</name><trkseg>
    <trkpt lat="47.5" lon="-181.5"><time>2023-11-14T22:13:20.000Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

    expect(() => parseGpxToTrip(badLatGpx)).toThrow(/latitude/i);
    expect(() => parseGpxToTrip(badLonGpx)).toThrow(/longitude/i);
  });

  it('rejects GPX payloads larger than 10 MB', () => {
    const oversized = '<gpx>' + 'a'.repeat(10 * 1024 * 1024 + 10) + '</gpx>';
    expect(() => parseGpxToTrip(oversized)).toThrow(/10\s*MB|size|large/i);
  });

  it('rejects malformed XML', () => {
    expect(() => parseGpxToTrip('<gpx><trk><unclosed></gpx>')).toThrow(/XML|parse/i);
  });
});
