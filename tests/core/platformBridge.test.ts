import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockCheckPermissions = vi.fn();
const mockRequestPermissions = vi.fn();
const mockWatchPosition = vi.fn();
const mockGetCurrentPosition = vi.fn();
const mockClearWatch = vi.fn();

vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    checkPermissions: (...args: unknown[]) => mockCheckPermissions(...args),
    requestPermissions: (...args: unknown[]) => mockRequestPermissions(...args),
    watchPosition: (...args: unknown[]) => mockWatchPosition(...args),
    getCurrentPosition: (...args: unknown[]) => mockGetCurrentPosition(...args),
    clearWatch: (...args: unknown[]) => mockClearWatch(...args),
  },
}));

import { createWebHardwareSource } from '../../src/core/sensors/platformBridge';

describe('platformBridge hardware geolocation', () => {
  const originalCapacitor = (globalThis as Record<string, unknown>)['Capacitor'];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (originalCapacitor === undefined) {
      delete (globalThis as Record<string, unknown>)['Capacitor'];
    } else {
      (globalThis as Record<string, unknown>)['Capacitor'] = originalCapacitor;
    }
  });

  it('uses @capacitor/geolocation checkPermissions -> requestPermissions -> watchPosition + getCurrentPosition on native Capacitor', async () => {
    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };

    mockCheckPermissions.mockResolvedValue({ location: 'prompt', coarseLocation: 'prompt' });
    mockRequestPermissions.mockResolvedValue({ location: 'granted', coarseLocation: 'granted' });
    mockWatchPosition.mockResolvedValue('cap-watch-1');
    mockGetCurrentPosition.mockResolvedValue({
      timestamp: 1_700_000_000_000,
      coords: {
        latitude: 47.4979,
        longitude: 19.0402,
        accuracy: 6,
        speed: 12.5,
        heading: 90,
        altitude: 120,
        altitudeAccuracy: 4,
      },
    });
    mockClearWatch.mockResolvedValue(undefined);

    const onGnssFix = vi.fn();
    const onPermissionChange = vi.fn();
    const onImuSample = vi.fn();

    const source = createWebHardwareSource({ enableWakeLock: false });
    expect(source.id).toBe('capacitor-hardware');

    await source.start({
      onGnssFix,
      onImuSample,
      onPermissionChange,
    });

    await vi.waitFor(() => {
      expect(mockCheckPermissions).toHaveBeenCalledTimes(1);
      expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
      expect(mockWatchPosition).toHaveBeenCalledTimes(1);
      expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);
      expect(onGnssFix).toHaveBeenCalledWith(
        expect.objectContaining({
          latitude: 47.4979,
          longitude: 19.0402,
          accuracyMeters: 6,
        }),
      );
    });

    expect(onPermissionChange).toHaveBeenCalledWith('granted');

    await source.stop();
    expect(mockClearWatch).toHaveBeenCalledWith({ id: 'cap-watch-1' });
  });

  it('reports denied permission on native Capacitor when user declines location', async () => {
    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };

    mockCheckPermissions.mockResolvedValue({ location: 'denied', coarseLocation: 'denied' });
    mockRequestPermissions.mockResolvedValue({ location: 'denied', coarseLocation: 'denied' });

    const onPermissionChange = vi.fn();
    const onError = vi.fn();

    const source = createWebHardwareSource({ enableWakeLock: false });
    await source.start({
      onGnssFix: vi.fn(),
      onImuSample: vi.fn(),
      onPermissionChange,
      onError,
    });

    await vi.waitFor(() => {
      expect(onPermissionChange).toHaveBeenCalledWith('denied');
      expect(onError).toHaveBeenCalled();
    });

    expect(mockWatchPosition).not.toHaveBeenCalled();
    await source.stop();
  });

  it('passes minimumUpdateInterval: 250 to Capacitor Geolocation.watchPosition', async () => {
    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };

    mockCheckPermissions.mockResolvedValue({ location: 'granted', coarseLocation: 'granted' });
    mockWatchPosition.mockResolvedValue('cap-watch-2');
    mockGetCurrentPosition.mockRejectedValue(new Error('timeout'));
    mockClearWatch.mockResolvedValue(undefined);

    const source = createWebHardwareSource({ enableWakeLock: false });
    await source.start({
      onGnssFix: vi.fn(),
      onImuSample: vi.fn(),
    });

    await vi.waitFor(() => {
      expect(mockWatchPosition).toHaveBeenCalledWith(
        expect.objectContaining({
          minimumUpdateInterval: 250,
        }),
        expect.any(Function),
      );
    });

    await source.stop();
  });

  it('emits onCompassHeading from deviceorientationabsolute with screen orientation compensation and cleans up on stop', async () => {
    delete (globalThis as Record<string, unknown>)['Capacitor'];

    const onCompassHeading = vi.fn();
    const source = createWebHardwareSource({ enableWakeLock: false });

    const originalOrientation = window.screen.orientation;
    Object.defineProperty(window.screen, 'orientation', {
      configurable: true,
      value: { angle: 0 },
    });

    try {
      await source.start({
        onGnssFix: vi.fn(),
        onImuSample: vi.fn(),
        onCompassHeading,
      });

      const evtPortrait = new Event('deviceorientationabsolute') as Event & {
        alpha: number;
        absolute: boolean;
      };
      evtPortrait.alpha = 90;
      evtPortrait.absolute = true;
      window.dispatchEvent(evtPortrait);

      expect(onCompassHeading).toHaveBeenLastCalledWith(270, expect.any(Number));

      // Landscape 90° compensation: (270 + 90) % 360 = 0
      Object.defineProperty(window.screen, 'orientation', {
        configurable: true,
        value: { angle: 90 },
      });
      const evtLandscape = new Event('deviceorientationabsolute') as Event & {
        alpha: number;
        absolute: boolean;
      };
      evtLandscape.alpha = 90;
      evtLandscape.absolute = true;
      window.dispatchEvent(evtLandscape);

      expect(onCompassHeading).toHaveBeenLastCalledWith(0, expect.any(Number));

      await source.stop();
      onCompassHeading.mockClear();

      // After stop(), listeners must be removed
      window.dispatchEvent(evtPortrait);
      expect(onCompassHeading).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window.screen, 'orientation', {
        configurable: true,
        value: originalOrientation,
      });
    }
  });

  it('emits onCompassHeading from fallback deviceorientation webkitCompassHeading', async () => {
    delete (globalThis as Record<string, unknown>)['Capacitor'];

    const onCompassHeading = vi.fn();
    const source = createWebHardwareSource({ enableWakeLock: false });

    const originalOrientation = window.screen.orientation;
    Object.defineProperty(window.screen, 'orientation', {
      configurable: true,
      value: { angle: 0 },
    });

    try {
      await source.start({
        onGnssFix: vi.fn(),
        onImuSample: vi.fn(),
        onCompassHeading,
      });

      const iosEvt = new Event('deviceorientation') as Event & {
        webkitCompassHeading: number;
      };
      iosEvt.webkitCompassHeading = 135;
      window.dispatchEvent(iosEvt);

      expect(onCompassHeading).toHaveBeenLastCalledWith(135, expect.any(Number));

      await source.stop();
      onCompassHeading.mockClear();
      window.dispatchEvent(iosEvt);
      expect(onCompassHeading).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window.screen, 'orientation', {
        configurable: true,
        value: originalOrientation,
      });
    }
  });
});
