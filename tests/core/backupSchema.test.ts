import { describe, it, expect } from 'vitest';
import {
  serializeBackup,
  parseAndValidateBackup,
  MAX_BACKUP_BYTES,
} from '../../src/core/storage/backupSchema';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  SETTINGS_STORAGE_KEY,
} from '../../src/core/storage/settingsStore';
import type { BackupPayloadV1 } from '../../src/core/types';

function makeValidBackup(): BackupPayloadV1 {
  return {
    schemaVersion: 1,
    exportedAtMs: 1700000000000,
    appVersion: '1.0.0',
    settings: {
      ...DEFAULT_SETTINGS,
      speedUnit: 'mph',
      accentPreset: 'cyan',
      odometerMeters: 42195,
    },
    trips: [
      {
        id: 'trip-1',
        name: 'Morning Commute',
        startedAtMs: 1700000000000,
        endedAtMs: 1700001800000,
        distanceMeters: 18500,
        maxSpeedMs: 30.5,
        movingAvgSpeedMs: 14.2,
        totalAvgSpeedMs: 10.28,
        durationMs: 1800000,
        movingDurationMs: 1300000,
        pointCount: 1,
      },
    ],
    trackPoints: [
      {
        tripId: 'trip-1',
        seq: 0,
        latitude: 47.4979,
        longitude: 19.0402,
        altitudeMeters: 105,
        speedMs: 14.2,
        headingDeg: 180,
        accuracyMeters: 5,
        timestampMs: 1700000000000,
      },
    ],
    parkingSpot: {
      latitude: 47.4979,
      longitude: 19.0402,
      savedAtMs: 1700001800000,
      accuracyMeters: 6,
      label: 'Level B2',
    },
  };
}

describe('backupSchema validator & serializer', () => {
  it('round-trips a valid BackupPayloadV1', () => {
    const payload = makeValidBackup();
    const raw = serializeBackup(payload);
    const parsed = parseAndValidateBackup(raw);

    expect(parsed).toEqual(payload);
  });

  it('rejects __proto__ pollution JSON without mutating Object.prototype (Review Focus #3)', () => {
    const malicious =
      '{"__proto__":{"polluted":true},"schemaVersion":1,"exportedAtMs":1700000000000,"appVersion":"1.0.0","settings":{},"trips":[],"trackPoints":[],"parkingSpot":null}';

    expect(() => parseAndValidateBackup(malicious)).toThrow(/__proto__|forbidden|prototype/i);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('rejects nested constructor and prototype keys', () => {
    const nested = JSON.stringify({
      ...makeValidBackup(),
      parkingSpot: {
        latitude: 47.5,
        longitude: 19.0,
        savedAtMs: 1700000000000,
        accuracyMeters: 5,
        constructor: { prototype: { hacked: true } },
      },
    });

    expect(() => parseAndValidateBackup(nested)).toThrow(/constructor|prototype|forbidden/i);
  });

  it('rejects unsupported schemaVersion', () => {
    const badVersion = JSON.stringify({
      ...makeValidBackup(),
      schemaVersion: 2,
    });
    expect(() => parseAndValidateBackup(badVersion)).toThrow(/schemaVersion/i);
  });

  it('rejects out-of-range coordinates (lat=95) and negative odometer', () => {
    const badCoord = makeValidBackup();
    const rawBadLat = JSON.stringify({
      ...badCoord,
      trackPoints: [{ ...badCoord.trackPoints[0]!, latitude: 95 }],
    });
    expect(() => parseAndValidateBackup(rawBadLat)).toThrow(/latitude/i);

    const rawBadOdo = JSON.stringify({
      ...badCoord,
      settings: { ...badCoord.settings, odometerMeters: -100 },
    });
    expect(() => parseAndValidateBackup(rawBadOdo)).toThrow(/odometerMeters/i);
  });

  it('rejects payloads exceeding 25 MB', () => {
    const oversized = '{"a":"' + 'x'.repeat(MAX_BACKUP_BYTES + 16) + '"}';
    expect(() => parseAndValidateBackup(oversized)).toThrow(/25\s*MB|size|large/i);
  });
});

describe('settingsStore', () => {
  it('saves and loads valid settings using versioned key', () => {
    localStorage.clear();
    const custom = {
      ...DEFAULT_SETTINGS,
      theme: 'daylight-light' as const,
      speedUnit: 'knots' as const,
      speedLimitMs: 25,
    };
    saveSettings(custom);
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeTruthy();

    const loaded = loadSettings();
    expect(loaded).toEqual(custom);
  });

  it('falls back safely to DEFAULT_SETTINGS on corrupted JSON or invalid fields', () => {
    localStorage.clear();
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        speedUnit: 'parsecs',
        odometerMeters: -50,
        customAccentHex: 'javascript:alert(1)',
        theme: 'daylight-light',
      }),
    );
    const loaded = loadSettings();
    expect(loaded.speedUnit).toBe(DEFAULT_SETTINGS.speedUnit);
    expect(loaded.odometerMeters).toBe(0);
    expect(loaded.customAccentHex).toBe(DEFAULT_SETTINGS.customAccentHex);
    expect(loaded.theme).toBe('daylight-light');
  });

  it('migrates legacy analog and digital activeView values to speed + speedDisplayMode', () => {
    localStorage.clear();
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        activeView: 'analog',
      }),
    );
    const migratedAnalog = loadSettings();
    expect(migratedAnalog.activeView).toBe('speed');
    expect(migratedAnalog.speedDisplayMode).toBe('analog');

    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        activeView: 'digital',
      }),
    );
    const migratedDigital = loadSettings();
    expect(migratedDigital.activeView).toBe('speed');
    expect(migratedDigital.speedDisplayMode).toBe('digital');
  });
});
