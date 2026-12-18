import { Geolocation, type CallbackID, type Position } from '@capacitor/geolocation';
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

interface GenericCoordsLike {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number;
  readonly speed: number | null;
  readonly heading: number | null;
  readonly altitude: number | null;
  readonly altitudeAccuracy?: number | null;
}

interface GenericPositionLike {
  readonly coords: GenericCoordsLike;
  readonly timestamp: number;
}

function positionToGnssFix(position: GenericPositionLike): GnssFix {
  const { coords } = position;
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracyMeters: Number.isFinite(coords.accuracy) ? coords.accuracy : 999,
    dopplerSpeedMs: toFiniteOrNull(coords.speed),
    headingDeg: toFiniteOrNull(coords.heading),
    altitudeMeters: toFiniteOrNull(coords.altitude),
    altitudeAccuracyMeters: toFiniteOrNull(coords.altitudeAccuracy),
    timestampMs: Number.isFinite(position.timestamp) ? position.timestamp : Date.now(),
  };
}

function isCapacitorPermissionGranted(status: {
  readonly location?: string;
  readonly coarseLocation?: string;
}): boolean {
  return status.location === 'granted' || status.coarseLocation === 'granted';
}

async function ensureCapacitorLocationPermission(): Promise<boolean> {
  try {
    const current = await Geolocation.checkPermissions();
    if (isCapacitorPermissionGranted(current)) {
      return true;
    }
    const requested = await Geolocation.requestPermissions({
      permissions: ['location', 'coarseLocation'],
    });
    return isCapacitorPermissionGranted(requested);
  } catch {
    return false;
  }
}

interface DeviceOrientationEventLike extends Event {
  readonly alpha?: number | null;
  readonly absolute?: boolean;
  readonly webkitCompassHeading?: number;
}

function getScreenOrientationAngleDeg(): number {
  if (typeof window === 'undefined') {
    return 0;
  }
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === 'number' && Number.isFinite(angle)) {
    return angle;
  }
  return 0;
}

function normalizeHeadingDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function extractCompassHeadingDeg(
  event: DeviceOrientationEventLike,
  isAbsoluteEvent: boolean,
): number | null {
  if (
    typeof event.webkitCompassHeading === 'number' &&
    Number.isFinite(event.webkitCompassHeading)
  ) {
    return normalizeHeadingDeg(event.webkitCompassHeading + getScreenOrientationAngleDeg());
  }

  const hasAbsoluteAlpha =
    (isAbsoluteEvent || event.absolute === true) &&
    typeof event.alpha === 'number' &&
    Number.isFinite(event.alpha);

  if (hasAbsoluteAlpha && typeof event.alpha === 'number') {
    return normalizeHeadingDeg(360 - event.alpha + getScreenOrientationAngleDeg());
  }

  return null;
}

/**
 * Create a hardware TelemetrySource backed by Capacitor Geolocation on native
 * Android/iOS runtimes and Web Geolocation (enableHighAccuracy) in browsers,
 * plus DeviceMotion/Orientation IMU events and Screen Wake Lock with visibility recovery.
 */
export function createWebHardwareSource(options: HardwareSourceOptions = {}): TelemetrySource {
  const enableWakeLock = options.enableWakeLock ?? true;
  const highAccuracyTimeoutMs = options.highAccuracyTimeoutMs ?? 10_000;

  let watchId: number | null = null;
  let capacitorWatchId: CallbackID | null = null;
  let wakeLockSentinel: WakeLockSentinelLike | null = null;
  let active = false;
  let activeCallbacks: TelemetryCallbacks | null = null;
  let motionListener: ((event: DeviceMotionEvent) => void) | null = null;
  let absoluteOrientationListener: ((event: Event) => void) | null = null;
  let orientationListener: ((event: Event) => void) | null = null;
  let receivedAbsoluteOrientation = false;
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

  function emitPosition(position: GenericPositionLike): void {
    if (!active || activeCallbacks === null) {
      return;
    }
    activeCallbacks.onPermissionChange?.('granted');
    activeCallbacks.onGnssFix(positionToGnssFix(position));
  }

  function handleGeoError(code: number | undefined, message: string | undefined): void {
    if (!active || activeCallbacks === null) {
      return;
    }
    const lower = (message ?? '').toLowerCase();
    if (code === 1 || lower.includes('denied') || lower.includes('permission')) {
      activeCallbacks.onPermissionChange?.('denied');
    }
    activeCallbacks.onError?.(new Error(message || 'Geolocation error'));
  }

  async function startCapacitorGeolocation(): Promise<boolean> {
    const granted = await ensureCapacitorLocationPermission();
    if (!active) {
      return false;
    }
    if (!granted) {
      activeCallbacks?.onPermissionChange?.('denied');
      activeCallbacks?.onError?.(
        new Error('Location permission denied. Enable location access to see your position.'),
      );
      return false;
    }

    activeCallbacks?.onPermissionChange?.('granted');

    if (capacitorWatchId === null) {
      try {
        const id = await Geolocation.watchPosition(
          {
            enableHighAccuracy: true,
            timeout: highAccuracyTimeoutMs,
            maximumAge: 0,
            interval: 1000,
            minimumUpdateInterval: 250,
          },
          (position: Position | null, err?: unknown) => {
            if (!active) {
              return;
            }
            if (err) {
              const msg =
                err instanceof Error
                  ? err.message
                  : typeof err === 'string'
                    ? err
                    : 'Geolocation watch error';
              handleGeoError(undefined, msg);
              return;
            }
            if (position) {
              emitPosition(position);
            }
          },
        );
        if (!active) {
          void Geolocation.clearWatch({ id }).catch(() => undefined);
          return false;
        }
        capacitorWatchId = id;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to start native GPS watch';
        handleGeoError(undefined, msg);
      }
    }

    // Immediate single-shot fix fallback so UI gets a position right away
    try {
      const immediate = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: highAccuracyTimeoutMs,
        maximumAge: 5_000,
      });
      if (active) {
        emitPosition(immediate);
      }
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Waiting for GPS fix';
      handleGeoError(undefined, msg);
      return capacitorWatchId !== null;
    }
  }

  function startWebGeolocationWatch(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      activeCallbacks?.onPermissionChange?.('unsupported');
      activeCallbacks?.onError?.(new Error('Geolocation API is not supported on this device'));
      return;
    }

    if (watchId === null) {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          emitPosition(position);
        },
        (geoErr) => {
          handleGeoError(geoErr.code, geoErr.message);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: highAccuracyTimeoutMs,
        },
      );
    }
  }

  function requestWebCurrentPosition(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      activeCallbacks?.onPermissionChange?.('unsupported');
      activeCallbacks?.onError?.(new Error('Geolocation API is not supported on this device'));
      return Promise.resolve(false);
    }

    startWebGeolocationWatch();

    return new Promise<boolean>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          emitPosition(position);
          resolve(true);
        },
        (geoErr) => {
          handleGeoError(geoErr.code, geoErr.message);
          resolve(false);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 10_000,
          timeout: highAccuracyTimeoutMs,
        },
      );
    });
  }

  return {
    id: isCapacitorNative() ? 'capacitor-hardware' : 'web-hardware',
    kind: 'hardware',

    async requestPermissions(): Promise<boolean> {
      const motionOk = await requestMotionPermissions();
      if (isCapacitorNative()) {
        const geoOk = await startCapacitorGeolocation();
        return motionOk && geoOk;
      }
      const webGeoOk = await requestWebCurrentPosition();
      return motionOk && webGeoOk;
    },

    async requestLocationFix(): Promise<boolean> {
      if (isCapacitorNative()) {
        return startCapacitorGeolocation();
      }
      return requestWebCurrentPosition();
    },

    async start(callbacks: TelemetryCallbacks): Promise<void> {
      if (active) {
        return;
      }
      active = true;
      activeCallbacks = callbacks;

      if (isCapacitorNative()) {
        void startCapacitorGeolocation();
      } else if (typeof navigator === 'undefined' || !navigator.geolocation) {
        callbacks.onPermissionChange?.('unsupported');
        callbacks.onError?.(new Error('Geolocation API is not supported on this device'));
      } else {
        startWebGeolocationWatch();
        // Also request an immediate fix alongside watchPosition for fast initial lock
        navigator.geolocation.getCurrentPosition(
          (position) => {
            emitPosition(position);
          },
          (geoErr) => {
            if (geoErr.code === 1) {
              handleGeoError(geoErr.code, geoErr.message);
            }
          },
          {
            enableHighAccuracy: true,
            maximumAge: 10_000,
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

        receivedAbsoluteOrientation = false;
        absoluteOrientationListener = (event: Event) => {
          const heading = extractCompassHeadingDeg(event as DeviceOrientationEventLike, true);
          if (heading !== null) {
            receivedAbsoluteOrientation = true;
            callbacks.onCompassHeading?.(heading, Date.now());
          }
        };
        orientationListener = (event: Event) => {
          if (receivedAbsoluteOrientation) {
            return;
          }
          const heading = extractCompassHeadingDeg(event as DeviceOrientationEventLike, false);
          if (heading !== null) {
            callbacks.onCompassHeading?.(heading, Date.now());
          }
        };
        window.addEventListener('deviceorientationabsolute', absoluteOrientationListener);
        window.addEventListener('deviceorientation', orientationListener);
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
      activeCallbacks = null;

      if (capacitorWatchId !== null) {
        const idToClear = capacitorWatchId;
        capacitorWatchId = null;
        try {
          await Geolocation.clearWatch({ id: idToClear });
        } catch {
          // ignore clearWatch errors
        }
      }

      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }

      if (motionListener !== null && typeof window !== 'undefined') {
        window.removeEventListener('devicemotion', motionListener);
        motionListener = null;
      }

      if (absoluteOrientationListener !== null && typeof window !== 'undefined') {
        window.removeEventListener('deviceorientationabsolute', absoluteOrientationListener);
        absoluteOrientationListener = null;
      }

      if (orientationListener !== null && typeof window !== 'undefined') {
        window.removeEventListener('deviceorientation', orientationListener);
        orientationListener = null;
      }
      receivedAbsoluteOrientation = false;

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
