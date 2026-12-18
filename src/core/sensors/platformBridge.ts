import type { GnssFix, RawImuSample, TelemetryCallbacks, TelemetrySource } from '../types';

export interface HardwareSourceOptions {
  readonly enableWakeLock?: boolean;
  readonly highAccuracyTimeoutMs?: number;
}

interface CapacitorLike {
  readonly isNativePlatform?: () => boolean;
  readonly getPlatform?: () => string;
  readonly Plugins?: Readonly<Record<string, unknown>>;
}

interface MotionEventWithPermission {
  readonly requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
}

interface NavigatorWithWakeLock {
  readonly wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

function getCapacitorGlobal(): CapacitorLike | null {
  const g: Record<string, unknown> = globalThis;
  const cap = g['Capacitor'];
  if (typeof cap === 'object' && cap !== null) {
    return cap as CapacitorLike;
  }
  return null;
}

/**
 * Detect whether VeloxHUD is running inside a Capacitor native container (Android/iOS).
 */
export function isCapacitorNative(): boolean {
  const cap = getCapacitorGlobal();
  if (cap === null) {
    return false;
  }
  if (typeof cap.isNativePlatform === 'function') {
    try {
      return cap.isNativePlatform() === true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Return the active Capacitor platform identifier ('android' | 'ios' | 'web').
 */
export function getRuntimePlatform(): string {
  const cap = getCapacitorGlobal();
  if (cap !== null && typeof cap.getPlatform === 'function') {
    try {
      const platform = cap.getPlatform();
      if (typeof platform === 'string' && platform.length > 0) {
        return platform;
      }
    } catch {
      // fall back to web
    }
  }
  return 'web';
}

/**
 * Check if a specific Capacitor native plugin is registered (e.g. 'Geolocation', 'Motion', 'KeepAwake').
 */
export function hasCapacitorPlugin(pluginName: string): boolean {
  const cap = getCapacitorGlobal();
  if (cap === null || cap.Plugins === undefined) {
    return false;
  }
  return Object.hasOwn(cap.Plugins, pluginName) && cap.Plugins[pluginName] !== undefined;
}

/**
 * Request iOS 13+ DeviceMotion / DeviceOrientation permissions.
 * Must be invoked directly inside a synchronous user tap/click handler on iOS Safari.
 * Resolves to true on platforms that do not require explicit motion permission.
 */
export async function requestMotionPermissions(): Promise<boolean> {
  let granted = true;

  if (typeof DeviceMotionEvent !== 'undefined') {
    const motionCtor = DeviceMotionEvent as unknown as MotionEventWithPermission;
    if (typeof motionCtor.requestPermission === 'function') {
      try {
        const res = await motionCtor.requestPermission();
        if (res !== 'granted') {
          granted = false;
        }
      } catch {
        granted = false;
      }
    }
  }

  if (typeof DeviceOrientationEvent !== 'undefined') {
    const orientCtor = DeviceOrientationEvent as unknown as MotionEventWithPermission;
    if (typeof orientCtor.requestPermission === 'function') {
      try {
        const res = await orientCtor.requestPermission();
        if (res !== 'granted') {
          granted = false;
        }
      } catch {
        granted = false;
      }
    }
  }

  return granted;
}

/**
 * Acquire a Screen Wake Lock if supported by the browser.
 */
export async function acquireWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const nav = navigator as unknown as NavigatorWithWakeLock;
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
    return null;
  }
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    return null;
  }
}

function toFiniteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Create a hardware TelemetrySource backed by Web Geolocation (enableHighAccuracy),
 * DeviceMotion/Orientation IMU events, Screen Wake Lock with visibilitychange recovery,
 * and Capacitor native runtime detection.
 */
export function createWebHardwareSource(options: HardwareSourceOptions = {}): TelemetrySource {
  const enableWakeLock = options.enableWakeLock ?? true;
  const highAccuracyTimeoutMs = options.highAccuracyTimeoutMs ?? 10_000;

  let watchId: number | null = null;
  let wakeLockSentinel: WakeLockSentinelLike | null = null;
  let active = false;
  let motionListener: ((event: DeviceMotionEvent) => void) | null = null;
  let visibilityListener: (() => void) | null = null;

  async function requestAndHoldWakeLock(): Promise<void> {
    if (!enableWakeLock || !active) {
      return;
    }
    if (wakeLockSentinel !== null && !wakeLockSentinel.released) {
      return;
    }
    wakeLockSentinel = await acquireWakeLock();
  }

  return {
    id: isCapacitorNative() ? 'capacitor-hardware' : 'web-hardware',
    kind: 'hardware',

    async requestPermissions(): Promise<boolean> {
      return requestMotionPermissions();
    },

    async start(callbacks: TelemetryCallbacks): Promise<void> {
      if (active) {
        return;
      }
      active = true;

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        callbacks.onPermissionChange?.('unsupported');
        callbacks.onError?.(new Error('Geolocation API is not supported on this device'));
      } else {
        watchId = navigator.geolocation.watchPosition(
          (position) => {
            callbacks.onPermissionChange?.('granted');
            const coords = position.coords;
            const fix: GnssFix = {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracyMeters: Number.isFinite(coords.accuracy) ? coords.accuracy : 999,
              dopplerSpeedMs: toFiniteOrNull(coords.speed),
              headingDeg: toFiniteOrNull(coords.heading),
              altitudeMeters: toFiniteOrNull(coords.altitude),
              altitudeAccuracyMeters: toFiniteOrNull(coords.altitudeAccuracy),
              timestampMs: Number.isFinite(position.timestamp) ? position.timestamp : Date.now(),
            };
            callbacks.onGnssFix(fix);
          },
          (geoErr) => {
            if (geoErr.code === 1) {
              callbacks.onPermissionChange?.('denied');
            }
            callbacks.onError?.(new Error(geoErr.message || 'Geolocation error'));
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: highAccuracyTimeoutMs,
          },
        );
      }

      if (typeof window !== 'undefined') {
        motionListener = (event: DeviceMotionEvent) => {
          const acc = event.accelerationIncludingGravity;
          if (!acc) {
            return;
          }
          const ax = acc.x;
          const ay = acc.y;
          const az = acc.z;
          if (
            typeof ax !== 'number' ||
            typeof ay !== 'number' ||
            typeof az !== 'number' ||
            !Number.isFinite(ax) ||
            !Number.isFinite(ay) ||
            !Number.isFinite(az)
          ) {
            return;
          }

          const rot = event.rotationRate;
          const sample: RawImuSample = {
            ax,
            ay,
            az,
            ...(rot && typeof rot.beta === 'number' && Number.isFinite(rot.beta)
              ? { gx: rot.beta }
              : {}),
            ...(rot && typeof rot.gamma === 'number' && Number.isFinite(rot.gamma)
              ? { gy: rot.gamma }
              : {}),
            ...(rot && typeof rot.alpha === 'number' && Number.isFinite(rot.alpha)
              ? { gz: rot.alpha }
              : {}),
            timestampMs: Date.now(),
          };
          callbacks.onImuSample(sample);
        };
        window.addEventListener('devicemotion', motionListener);
      }

      if (enableWakeLock) {
        await requestAndHoldWakeLock();
        if (typeof document !== 'undefined') {
          visibilityListener = () => {
            if (document.visibilityState === 'visible') {
              void requestAndHoldWakeLock();
            }
          };
          document.addEventListener('visibilitychange', visibilityListener);
        }
      }
    },

    async stop(): Promise<void> {
      active = false;

      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }

      if (motionListener !== null && typeof window !== 'undefined') {
        window.removeEventListener('devicemotion', motionListener);
        motionListener = null;
      }

      if (visibilityListener !== null && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', visibilityListener);
        visibilityListener = null;
      }

      if (wakeLockSentinel !== null) {
        const sentinel = wakeLockSentinel;
        wakeLockSentinel = null;
        try {
          if (!sentinel.released) {
            await sentinel.release();
          }
        } catch {
          // ignore release errors
        }
      }
    },
  };
}
