import type {
  AppSettings,
  BackupPayloadV1,
  ParkingSpot,
  TrackPoint,
  TripRecord,
} from '../types';

const DEFAULT_DB_NAME = 'velox-hud-db';
const DB_VERSION = 1;

const STORE_TRIPS = 'trips';
const STORE_TRACK_POINTS = 'trackPoints';
const STORE_META = 'meta';
const PARKING_META_KEY = 'parkingSpot';

interface MetaEntry {
  readonly key: string;
  readonly value: ParkingSpot;
}

export interface TripDatabase {
  saveTrip(trip: TripRecord, points: readonly TrackPoint[]): Promise<void>;
  listTrips(): Promise<TripRecord[]>;
  getTripPoints(tripId: string): Promise<TrackPoint[]>;
  deleteTrip(tripId: string): Promise<void>;
  saveParkingSpot(spot: ParkingSpot): Promise<void>;
  getParkingSpot(): Promise<ParkingSpot | null>;
  clearParkingSpot(): Promise<void>;
  exportAll(settings: AppSettings, appVersion?: string): Promise<BackupPayloadV1>;
  restoreAll(payload: BackupPayloadV1): Promise<void>;
  close(): Promise<void>;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionToPromise(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openDatabase(dbName: string): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment'));
      return;
    }

    const req = indexedDB.open(dbName, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORE_TRIPS)) {
        const tripsStore = db.createObjectStore(STORE_TRIPS, { keyPath: 'id' });
        tripsStore.createIndex('by_startedAt', 'startedAtMs', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_TRACK_POINTS)) {
        const pointsStore = db.createObjectStore(STORE_TRACK_POINTS, {
          keyPath: ['tripId', 'seq'],
        });
        pointsStore.createIndex('by_tripId', 'tripId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

/**
 * Create a local IndexedDB-backed persistence adapter for trips, trackpoints, and parking spot.
 */
export function createTripDb(dbName = DEFAULT_DB_NAME): TripDatabase {
  let dbPromise: Promise<IDBDatabase> | null = null;

  function getDb(): Promise<IDBDatabase> {
    if (dbPromise === null) {
      dbPromise = openDatabase(dbName);
    }
    return dbPromise;
  }

  return {
    async saveTrip(trip: TripRecord, points: readonly TrackPoint[]): Promise<void> {
      const db = await getDb();
      const tx = db.transaction([STORE_TRIPS, STORE_TRACK_POINTS], 'readwrite');
      const tripsStore = tx.objectStore(STORE_TRIPS);
      const pointsStore = tx.objectStore(STORE_TRACK_POINTS);

      tripsStore.put(trip);
      for (const pt of points) {
        pointsStore.put(pt);
      }

      await transactionToPromise(tx);
    },

    async listTrips(): Promise<TripRecord[]> {
      const db = await getDb();
      const tx = db.transaction(STORE_TRIPS, 'readonly');
      const store = tx.objectStore(STORE_TRIPS);
      const records = await requestToPromise<TripRecord[]>(
        store.getAll() as IDBRequest<TripRecord[]>,
      );
      return [...records].sort((a, b) => b.startedAtMs - a.startedAtMs);
    },

    async getTripPoints(tripId: string): Promise<TrackPoint[]> {
      const db = await getDb();
      const tx = db.transaction(STORE_TRACK_POINTS, 'readonly');
      const index = tx.objectStore(STORE_TRACK_POINTS).index('by_tripId');
      const points = await requestToPromise<TrackPoint[]>(
        index.getAll(IDBKeyRange.only(tripId)) as IDBRequest<TrackPoint[]>,
      );
      return [...points].sort((a, b) => a.seq - b.seq);
    },

    async deleteTrip(tripId: string): Promise<void> {
      const db = await getDb();
      const tx = db.transaction([STORE_TRIPS, STORE_TRACK_POINTS], 'readwrite');
      tx.objectStore(STORE_TRIPS).delete(tripId);

      const pointsIndex = tx.objectStore(STORE_TRACK_POINTS).index('by_tripId');
      const keys = await requestToPromise(pointsIndex.getAllKeys(IDBKeyRange.only(tripId)));
      const pointsStore = tx.objectStore(STORE_TRACK_POINTS);
      for (const key of keys) {
        pointsStore.delete(key);
      }

      await transactionToPromise(tx);
    },

    async saveParkingSpot(spot: ParkingSpot): Promise<void> {
      const db = await getDb();
      const tx = db.transaction(STORE_META, 'readwrite');
      const entry: MetaEntry = { key: PARKING_META_KEY, value: spot };
      tx.objectStore(STORE_META).put(entry);
      await transactionToPromise(tx);
    },

    async getParkingSpot(): Promise<ParkingSpot | null> {
      const db = await getDb();
      const tx = db.transaction(STORE_META, 'readonly');
      const entry = await requestToPromise<MetaEntry | undefined>(
        tx.objectStore(STORE_META).get(PARKING_META_KEY) as IDBRequest<MetaEntry | undefined>,
      );
      return entry ? entry.value : null;
    },

    async clearParkingSpot(): Promise<void> {
      const db = await getDb();
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).delete(PARKING_META_KEY);
      await transactionToPromise(tx);
    },

    async exportAll(settings: AppSettings, appVersion = '1.0.0'): Promise<BackupPayloadV1> {
      const db = await getDb();
      const tx = db.transaction([STORE_TRIPS, STORE_TRACK_POINTS, STORE_META], 'readonly');

      const [trips, trackPoints, parkingEntry] = await Promise.all([
        requestToPromise<TripRecord[]>(
          tx.objectStore(STORE_TRIPS).getAll() as IDBRequest<TripRecord[]>,
        ),
        requestToPromise<TrackPoint[]>(
          tx.objectStore(STORE_TRACK_POINTS).getAll() as IDBRequest<TrackPoint[]>,
        ),
        requestToPromise<MetaEntry | undefined>(
          tx.objectStore(STORE_META).get(PARKING_META_KEY) as IDBRequest<MetaEntry | undefined>,
        ),
      ]);

      return {
        schemaVersion: 1,
        exportedAtMs: Date.now(),
        appVersion,
        settings,
        trips: [...trips].sort((a, b) => b.startedAtMs - a.startedAtMs),
        trackPoints: [...trackPoints].sort((a, b) =>
          a.tripId === b.tripId ? a.seq - b.seq : a.tripId.localeCompare(b.tripId),
        ),
        parkingSpot: parkingEntry ? parkingEntry.value : null,
      };
    },

    async restoreAll(payload: BackupPayloadV1): Promise<void> {
      const db = await getDb();
      const tx = db.transaction([STORE_TRIPS, STORE_TRACK_POINTS, STORE_META], 'readwrite');

      const tripsStore = tx.objectStore(STORE_TRIPS);
      const pointsStore = tx.objectStore(STORE_TRACK_POINTS);
      const metaStore = tx.objectStore(STORE_META);

      tripsStore.clear();
      pointsStore.clear();
      metaStore.clear();

      for (const trip of payload.trips) {
        tripsStore.put(trip);
      }
      for (const pt of payload.trackPoints) {
        pointsStore.put(pt);
      }
      if (payload.parkingSpot !== null) {
        const entry: MetaEntry = { key: PARKING_META_KEY, value: payload.parkingSpot };
        metaStore.put(entry);
      }

      await transactionToPromise(tx);
    },

    async close(): Promise<void> {
      if (dbPromise !== null) {
        const db = await dbPromise;
        db.close();
        dbPromise = null;
      }
    },
  };
}
