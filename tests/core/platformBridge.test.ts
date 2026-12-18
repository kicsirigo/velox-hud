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

  it('uses DirectGnss exclusively on native Android without invoking @capacitor/geolocation', async () => {
    const listenerBox: { fn: ((payload: Record<string, unknown>) => void) | null } = { fn: null };
    const mockListenerRemove = vi.fn().mockResolvedValue(undefined);
    const mockDirectCheckPermissions = vi.fn().mockResolvedValue({ location: 'prompt' });
    const mockDirectRequestPermissions = vi.fn().mockResolvedValue({ location: 'granted' });
    const mockDirectAddListener = vi.fn().mockImplementation(
      (eventName: string, handler: (payload: Record<string, unknown>) => void) => {
        if (eventName === 'gnssFix') {
          listenerBox.fn = handler;
        }
        return Promise.resolve({ remove: mockListenerRemove });
      },
    );
    const mockDirectStartWatch = vi.fn().mockResolvedValue({ watching: true });
    const mockDirectStopWatch = vi.fn().mockResolvedValue(undefined);
    const mockDirectGetLastKnownFix = vi.fn().mockResolvedValue({
      available: true,
      latitude: 47.501,
      longitude: 19.051,
      accuracyMeters: 5.5,
      dopplerSpeedMs: 14.2,
      headingDeg: 180,
      altitudeMeters: 112,
      timestampMs: 1_700_000_010_000,
      satellitesUsed: 9,
      satellitesVisible: 16,
    });

    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        DirectGnss: {
          checkPermissions: mockDirectCheckPermissions,
          requestPermissions: mockDirectRequestPermissions,
          addListener: mockDirectAddListener,
          startWatch: mockDirectStartWatch,
          stopWatch: mockDirectStopWatch,
          getLastKnownFix: mockDirectGetLastKnownFix,
        },
      },
    };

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
      expect(mockDirectCheckPermissions).toHaveBeenCalledTimes(1);
      expect(mockDirectRequestPermissions).toHaveBeenCalledTimes(1);
      expect(mockDirectAddListener).toHaveBeenCalledWith('gnssFix', expect.any(Function));
      expect(mockDirectStartWatch).toHaveBeenCalledTimes(1);
    });

    expect(onPermissionChange).toHaveBeenCalledWith('granted');
    expect(mockCheckPermissions).not.toHaveBeenCalled();
    expect(mockRequestPermissions).not.toHaveBeenCalled();
    expect(mockWatchPosition).not.toHaveBeenCalled();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();

    // Simulate live hardware GNSS fix from DirectGnssPlugin
    expect(listenerBox.fn).not.toBeNull();
    listenerBox.fn?.({
      latitude: 47.4979,
      longitude: 19.0402,
      accuracyMeters: 4.2,
      dopplerSpeedMs: 18.5,
      headingDeg: 92.5,
      altitudeMeters: 118.4,
      altitudeAccuracyMeters: 3.1,
      timestampMs: 1_700_000_005_000,
      satellitesUsed: 10,
      satellitesVisible: 18,
    });

    expect(onGnssFix).toHaveBeenLastCalledWith({
      latitude: 47.4979,
      longitude: 19.0402,
      accuracyMeters: 4.2,
      dopplerSpeedMs: 18.5,
      headingDeg: 92.5,
      altitudeMeters: 118.4,
      altitudeAccuracyMeters: 3.1,
      satellitesUsed: 10,
      satellitesVisible: 18,
      timestampMs: 1_700_000_005_000,
    });

    // requestLocationFix uses DirectGnss.getLastKnownFix
    const fixOk = await source.requestLocationFix?.();
    expect(fixOk).toBe(true);
    expect(mockDirectGetLastKnownFix).toHaveBeenCalledTimes(1);
    expect(onGnssFix).toHaveBeenLastCalledWith({
      latitude: 47.501,
      longitude: 19.051,
      accuracyMeters: 5.5,
      dopplerSpeedMs: 14.2,
      headingDeg: 180,
      altitudeMeters: 112,
      altitudeAccuracyMeters: null,
      satellitesUsed: 9,
      satellitesVisible: 16,
      timestampMs: 1_700_000_010_000,
    });

    // stop() removes the gnssFix listener and calls stopWatch()
    await source.stop();
    expect(mockListenerRemove).toHaveBeenCalledTimes(1);
    expect(mockDirectStopWatch).toHaveBeenCalledTimes(1);
    expect(mockClearWatch).not.toHaveBeenCalled();
  });

  it('reports denied permission and skips startWatch when DirectGnss permission is declined', async () => {
    const mockDirectCheckPermissions = vi.fn().mockResolvedValue({ location: 'denied' });
    const mockDirectRequestPermissions = vi.fn().mockResolvedValue({ location: 'denied' });
    const mockDirectAddListener = vi.fn();
    const mockDirectStartWatch = vi.fn();
    const mockDirectStopWatch = vi.fn().mockResolvedValue(undefined);
    const mockDirectGetLastKnownFix = vi.fn();

    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        DirectGnss: {
          checkPermissions: mockDirectCheckPermissions,
          requestPermissions: mockDirectRequestPermissions,
          addListener: mockDirectAddListener,
          startWatch: mockDirectStartWatch,
          stopWatch: mockDirectStopWatch,
          getLastKnownFix: mockDirectGetLastKnownFix,
        },
      },
    };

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

    expect(mockDirectAddListener).not.toHaveBeenCalled();
    expect(mockDirectStartWatch).not.toHaveBeenCalled();
    expect(mockCheckPermissions).not.toHaveBeenCalled();
    expect(mockWatchPosition).not.toHaveBeenCalled();

    await source.stop();
  });

  it('surfaces GPS provider disabled error from DirectGnss without falling back to @capacitor/geolocation', async () => {
    const mockListenerRemove = vi.fn().mockResolvedValue(undefined);
    const mockDirectCheckPermissions = vi.fn().mockResolvedValue({ location: 'granted' });
    const mockDirectRequestPermissions = vi.fn();
    const mockDirectAddListener = vi.fn().mockResolvedValue({ remove: mockListenerRemove });
    const mockDirectStartWatch = vi.fn().mockRejectedValue(new Error('GPS provider is disabled'));
    const mockDirectStopWatch = vi.fn().mockResolvedValue(undefined);
    const mockDirectGetLastKnownFix = vi.fn().mockResolvedValue({ available: false });

    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        DirectGnss: {
          checkPermissions: mockDirectCheckPermissions,
          requestPermissions: mockDirectRequestPermissions,
          addListener: mockDirectAddListener,
          startWatch: mockDirectStartWatch,
          stopWatch: mockDirectStopWatch,
          getLastKnownFix: mockDirectGetLastKnownFix,
        },
      },
    };

    const onError = vi.fn();
    const source = createWebHardwareSource({ enableWakeLock: false });
    await source.start({
      onGnssFix: vi.fn(),
      onImuSample: vi.fn(),
      onError,
    });

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'GPS provider is disabled' }));
    });

    expect(mockWatchPosition).not.toHaveBeenCalled();
    await source.stop();
    expect(mockListenerRemove).toHaveBeenCalledTimes(1);
  });

  it('uses NativeCompass plugin on native Android, forwards True North location, ignores WebView orientation events, and cleans up on stop', async () => {
    const compassListenerBox: { fn: ((payload: Record<string, unknown>) => void) | null } = {
      fn: null,
    };
    const gnssListenerBox: { fn: ((payload: Record<string, unknown>) => void) | null } = {
      fn: null,
    };
    const mockCompassRemove = vi.fn().mockResolvedValue(undefined);
    const mockCompassStart = vi.fn().mockResolvedValue({ watching: true, sensor: 'rotation_vector' });
    const mockCompassStop = vi.fn().mockResolvedValue(undefined);
    const mockCompassSetLocation = vi.fn().mockResolvedValue(undefined);
    const mockCompassAddListener = vi.fn().mockImplementation(
      (eventName: string, handler: (payload: Record<string, unknown>) => void) => {
        if (eventName === 'compassHeading') {
          compassListenerBox.fn = handler;
        }
        return Promise.resolve({ remove: mockCompassRemove });
      },
    );

    const mockDirectRemove = vi.fn().mockResolvedValue(undefined);
    (globalThis as Record<string, unknown>)['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        DirectGnss: {
          checkPermissions: vi.fn().mockResolvedValue({ location: 'granted' }),
          requestPermissions: vi.fn().mockResolvedValue({ location: 'granted' }),
          addListener: vi.fn().mockImplementation(
            (eventName: string, handler: (payload: Record<string, unknown>) => void) => {
              if (eventName === 'gnssFix') {
                gnssListenerBox.fn = handler;
              }
              return Promise.resolve({ remove: mockDirectRemove });
            },
          ),
          startWatch: vi.fn().mockResolvedValue({ watching: true }),
          stopWatch: vi.fn().mockResolvedValue(undefined),
          getLastKnownFix: vi.fn().mockResolvedValue({ available: false }),
        },
        NativeCompass: {
          startWatch: mockCompassStart,
          stopWatch: mockCompassStop,
          setLocation: mockCompassSetLocation,
          addListener: mockCompassAddListener,
        },
      },
    };

    const onCompassHeading = vi.fn();
    const onGnssFix = vi.fn();
    const source = createWebHardwareSource({ enableWakeLock: false });

    await source.start({
      onGnssFix,
      onImuSample: vi.fn(),
      onCompassHeading,
    });

    await vi.waitFor(() => {
      expect(mockCompassAddListener).toHaveBeenCalledWith('compassHeading', expect.any(Function));
      expect(mockCompassStart).toHaveBeenCalledTimes(1);
    });

    // Emit native hardware compass heading
    compassListenerBox.fn?.({ headingDeg: 142.5, timestampMs: 1_700_000_020_000 });
    expect(onCompassHeading).toHaveBeenLastCalledWith(142.5, 1_700_000_020_000);

    // WebView deviceorientationabsolute must be ignored while NativeCompass is active
    onCompassHeading.mockClear();
    const noisyWebEvt = new Event('deviceorientationabsolute') as Event & {
      alpha: number;
      absolute: boolean;
    };
    noisyWebEvt.alpha = 10;
    noisyWebEvt.absolute = true;
    window.dispatchEvent(noisyWebEvt);
    expect(onCompassHeading).not.toHaveBeenCalled();

    // GNSS fix feeds coordinates into NativeCompass.setLocation for geomagnetic declination
    gnssListenerBox.fn?.({
      latitude: 47.4979,
      longitude: 19.0402,
      accuracyMeters: 5,
      altitudeMeters: 120,
      timestampMs: 1_700_000_025_000,
    });
    expect(mockCompassSetLocation).toHaveBeenCalledWith({
      latitude: 47.4979,
      longitude: 19.0402,
      altitudeMeters: 120,
    });

    await source.stop();
    expect(mockCompassRemove).toHaveBeenCalledTimes(1);
    expect(mockCompassStop).toHaveBeenCalledTimes(1);
  });
});
