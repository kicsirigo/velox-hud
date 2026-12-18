import { describe, it, expect, afterEach } from 'vitest';
import { createTripDb, type TripDatabase } from '../../src/core/storage/tripDb';
import { DEFAULT_SETTINGS } from '../../src/core/storage/settingsStore';
import type { ParkingSpot, TrackPoint, TripRecord } from '../../src/core/types';

function makeTrip(id: string, startedAtMs: number): TripRecord {
  return {
    id,
    name: `Trip ${id}`,
    startedAtMs,
    endedAtMs: startedAtMs + 60000,
    distanceMeters: 2400,
    maxSpeedMs: 28,
    movingAvgSpeedMs: 20,
    totalAvgSpeedMs: 18,
    durationMs: 60000,
    movingDurationMs: 54000,
    pointCount: 3,
  };
}

function makePoints(tripId: string, count = 3): TrackPoint[] {
  return Array.from({ length: count }, (_, seq) => ({
    tripId,
    seq,
    latitude: 47.4979 + seq * 0.001,
    longitude: 19.0402 + seq * 0.001,
    altitudeMeters: 100 + seq,
    speedMs: 15 + seq,
    headingDeg: 45,
    accuracyMeters: 5,
    timestampMs: 1700000000000 + seq * 1000,
  }));
}

describe('tripDb (IndexedDB persistence)', () => {
  const openDbs: TripDatabase[] = [];

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) {
        await db.close();
      }
    }
  });

  function createIsolatedDb(suffix: string): TripDatabase {
    const db = createTripDb(`velox-hud-test-${suffix}-${Math.random().toString(36).slice(2)}`);
    openDbs.push(db);
    return db;
  }

  it('saves, lists (newest first), fetches ordered points, and deletes trips', async () => {
    const db = createIsolatedDb('crud');
    const tripOld = makeTrip('t-old', 1700000000000);
    const tripNew = makeTrip('t-new', 1700005000000);

    await db.saveTrip(tripOld, makePoints('t-old', 3));
    await db.saveTrip(tripNew, makePoints('t-new', 5));

    const trips = await db.listTrips();
    expect(trips.map((t) => t.id)).toEqual(['t-new', 't-old']);

    const newPoints = await db.getTripPoints('t-new');
    expect(newPoints).toHaveLength(5);
    expect(newPoints.map((p) => p.seq)).toEqual([0, 1, 2, 3, 4]);

    await db.deleteTrip('t-new');
    const afterDelete = await db.listTrips();
    expect(afterDelete.map((t) => t.id)).toEqual(['t-old']);
    expect(await db.getTripPoints('t-new')).toEqual([]);
  });

  it('saves, retrieves, and clears parking spot', async () => {
    const db = createIsolatedDb('parking');
    expect(await db.getParkingSpot()).toBeNull();

    const spot: ParkingSpot = {
      latitude: 47.4979,
      longitude: 19.0402,
      savedAtMs: 1700009000000,
      accuracyMeters: 4.5,
      label: 'Garage 3F',
    };

    await db.saveParkingSpot(spot);
    expect(await db.getParkingSpot()).toEqual(spot);

    await db.clearParkingSpot();
    expect(await db.getParkingSpot()).toBeNull();
  });

  it('exportAll and restoreAll wipe existing data and restore exact snapshot', async () => {
    const db1 = createIsolatedDb('export');
    const tripA = makeTrip('t-a', 1700001000000);
    const pointsA = makePoints('t-a', 4);
    const spot: ParkingSpot = {
      latitude: 47.5,
      longitude: 19.05,
      savedAtMs: 1700002000000,
      accuracyMeters: 5,
    };

    await db1.saveTrip(tripA, pointsA);
    await db1.saveParkingSpot(spot);

    const backup = await db1.exportAll(DEFAULT_SETTINGS, '1.0.0');
    expect(backup.schemaVersion).toBe(1);
    expect(backup.trips).toHaveLength(1);
    expect(backup.trackPoints).toHaveLength(4);
    expect(backup.parkingSpot).toEqual(spot);

    const db2 = createIsolatedDb('restore');
    await db2.saveTrip(makeTrip('t-stale', 1699999000000), makePoints('t-stale', 2));
    await db2.restoreAll(backup);

    const restoredTrips = await db2.listTrips();
    expect(restoredTrips.map((t) => t.id)).toEqual(['t-a']);
    expect(await db2.getTripPoints('t-stale')).toEqual([]);
    expect(await db2.getTripPoints('t-a')).toHaveLength(4);
    expect(await db2.getParkingSpot()).toEqual(spot);
  });
});
