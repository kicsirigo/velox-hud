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

export interface DirectGnssPermissionStatus {
  readonly location?: string;
}

export interface DirectGnssFixPayload {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters?: number | null;
  readonly dopplerSpeedMs?: number | null;
  readonly headingDeg?: number | null;
  readonly altitudeMeters?: number | null;
  readonly altitudeAccuracyMeters?: number | null;
  readonly timestampMs?: number | null;
  readonly satellitesUsed?: number | null;
  readonly satellitesVisible?: number | null;
}

export interface DirectGnssLastKnownFixResult extends Partial<DirectGnssFixPayload> {
  readonly available: boolean;
}

export interface DirectGnssListenerHandle {
  remove(): Promise<void>;
}

export interface DirectGnssPluginLike {
  checkPermissions(): Promise<DirectGnssPermissionStatus>;
  requestPermissions(): Promise<DirectGnssPermissionStatus>;
  startWatch(): Promise<unknown>;
  stopWatch(): Promise<unknown>;
  getLastKnownFix(): Promise<DirectGnssLastKnownFixResult>;
  addListener(
    eventName: 'gnssFix',
    listenerFunc: (fix: DirectGnssFixPayload) => void,
  ): Promise<DirectGnssListenerHandle>;
}

export interface NativeCompassHeadingPayload {
  readonly headingDeg: number;
  readonly magneticHeadingDeg?: number;
  readonly declinationDeg?: number;
  readonly accuracy?: number;
  readonly timestampMs?: number;
}

export interface NativeCompassPluginLike {
  startWatch(): Promise<unknown>;
  stopWatch(): Promise<unknown>;
  setLocation?(options: {
    readonly latitude: number;
    readonly longitude: number;
    readonly altitudeMeters?: number;
  }): Promise<unknown>;
  addListener(
    eventName: 'compassHeading',
    listenerFunc: (payload: NativeCompassHeadingPayload) => void,
  ): Promise<DirectGnssListenerHandle>;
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

function isDirectGnssPluginLike(value: unknown): value is DirectGnssPluginLike {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['checkPermissions'] === 'function' &&
    typeof candidate['requestPermissions'] === 'function' &&
    typeof candidate['startWatch'] === 'function' &&
    typeof candidate['stopWatch'] === 'function' &&
    typeof candidate['getLastKnownFix'] === 'function' &&
    typeof candidate['addListener'] === 'function'
  );
}

export function getDirectGnssPlugin(): DirectGnssPluginLike | null {
  if (!isCapacitorNative()) {
    return null;
  }
  const cap = getCapacitorGlobal();
  if (cap === null || cap.Plugins === undefined) {
    return null;
  }
  const plugin = cap.Plugins['DirectGnss'];
  return isDirectGnssPluginLike(plugin) ? plugin : null;
}

function isNativeCompassPluginLike(value: unknown): value is NativeCompassPluginLike {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['startWatch'] === 'function' &&
    typeof candidate['stopWatch'] === 'function' &&
    typeof candidate['addListener'] === 'function'
  );
}

export function getNativeCompassPlugin(): NativeCompassPluginLike | null {
  if (!isCapacitorNative()) {
    return null;
  }
  const cap = getCapacitorGlobal();
  if (cap === null || cap.Plugins === undefined) {
    return null;
  }
  const plugin = cap.Plugins['NativeCompass'];
  return isNativeCompassPluginLike(plugin) ? plugin : null;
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

function directGnssPayloadToGnssFix(payload: DirectGnssFixPayload): GnssFix {
  const satellitesUsed = toFiniteOrNull(payload.satellitesUsed);
  const satellitesVisible = toFiniteOrNull(payload.satellitesVisible);
  return {
    latitude: payload.latitude,
    longitude: payload.longitude,
    accuracyMeters:
      typeof payload.accuracyMeters === 'number' && Number.isFinite(payload.accuracyMeters)
        ? payload.accuracyMeters
        : 999,
    dopplerSpeedMs: toFiniteOrNull(payload.dopplerSpeedMs),
    headingDeg: toFiniteOrNull(payload.headingDeg),
    altitudeMeters: toFiniteOrNull(payload.altitudeMeters),
    altitudeAccuracyMeters: toFiniteOrNull(payload.altitudeAccuracyMeters),
    ...(satellitesUsed !== null ? { satellitesUsed } : {}),
    ...(satellitesVisible !== null ? { satellitesVisible } : {}),
    timestampMs:
      typeof payload.timestampMs === 'number' && Number.isFinite(payload.timestampMs)
        ? payload.timestampMs
        : Date.now(),
  };
}

function isDirectGnssPermissionGranted(status: DirectGnssPermissionStatus): boolean {
  return status.location === 'granted';
}

async function ensureDirectGnssPermission(plugin: DirectGnssPluginLike): Promise<boolean> {
  try {
    const current = await plugin.checkPermissions();
    if (isDirectGnssPermissionGranted(current)) {
      return true;
    }
    const requested = await plugin.requestPermissions();
    return isDirectGnssPermissionGranted(requested);
  } catch {
    return false;
  }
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
  readonly beta?: number | null;
  readonly gamma?: number | null;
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

function computeTiltCompensatedWebHeading(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg: number,
): number | null {
  const degToRad = Math.PI / 180;
  const a = alphaDeg * degToRad;
  const b = betaDeg * degToRad;
  const g = gammaDeg * degToRad;

  const cA = Math.cos(a);
  const sA = Math.sin(a);
  const cB = Math.cos(b);
  const sB = Math.sin(b);
  const cG = Math.cos(g);
  const sG = Math.sin(g);

  // W3C Z-X'-Y'' rotation matrix R mapping device frame to world ENU
  const r00 = cA * cG - sA * sB * sG;
  const r01 = -cB * sA;
  const r02 = cA * sG + cG * sA * sB;
  const r10 = cG * sA + cA * sB * sG;
  const r11 = cA * cB;
  const r12 = sA * sG - cA * cG * sB;
  const r22 = cB * cG;

  const normScreen = ((Math.round(screenAngleDeg) % 360) + 360) % 360;
  let topE = r01;
  let topN = r11;
  if (normScreen === 90) {
    topE = r00;
    topN = r10;
  } else if (normScreen === 180) {
    topE = -r01;
    topN = -r11;
  } else if (normScreen === 270) {
    topE = -r00;
    topN = -r10;
  }

  const backE = -r02;
  const backN = -r12;
  let fwdE = r22 >= 0 ? r22 * topE + backE : backE;
  let fwdN = r22 >= 0 ? r22 * topN + backN : backN;

  if (Math.hypot(fwdE, fwdN) < 0.15) {
    fwdE = r22 >= 0 ? topE : -topE;
    fwdN = r22 >= 0 ? topN : -topN;
  }
  if (Math.hypot(fwdE, fwdN) < 1e-4) {
    return null;
  }
  return normalizeHeadingDeg((Math.atan2(fwdE, fwdN) * 180) / Math.PI);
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
    const screenAngle = getScreenOrientationAngleDeg();
    if (
      typeof event.beta === 'number' &&
      Number.isFinite(event.beta) &&
      typeof event.gamma === 'number' &&
      Number.isFinite(event.gamma)
    ) {
      const tiltCompensated = computeTiltCompensatedWebHeading(
        event.alpha,
        event.beta,
        event.gamma,
        screenAngle,
      );
      if (tiltCompensated !== null) {
        return tiltCompensated;
      }
    }
    return normalizeHeadingDeg(360 - event.alpha + screenAngle);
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
  let directGnssListener: DirectGnssListenerHandle | null = null;
  let directGnssWatching = false;
  let nativeCompassListener: DirectGnssListenerHandle | null = null;
  let nativeCompassWatching = false;
  let lastDeclinationSyncMs = 0;
  let wakeLockSentinel: WakeLockSentinelLike | null = null;
  let active = false;
  let activeCallbacks: TelemetryCallbacks | null = null;
  let motionListener: ((event: DeviceMotionEvent) => void) | null = null;
  let absoluteOrientationListener: ((event: Event) => void) | null = null;
  let orientationListener: ((event: Event) => void) | null = null;
  let receivedAbsoluteOrientation = false;
  let visibilityListener: (() => void) | null = null;

  function syncNativeCompassLocation(
    latitude: number,
    longitude: number,
    altitudeMeters: number | null,
  ): void {
    const now = Date.now();
    if (lastDeclinationSyncMs !== 0 && now - lastDeclinationSyncMs < 60_000) {
      return;
    }
    const compass = getNativeCompassPlugin();
    if (compass === null || typeof compass.setLocation !== 'function') {
      return;
    }
    lastDeclinationSyncMs = now;
    void compass
      .setLocation({
        latitude,
        longitude,
        ...(altitudeMeters !== null && Number.isFinite(altitudeMeters) ? { altitudeMeters } : {}),
      })
      .catch(() => undefined);
  }

  async function startNativeCompass(plugin: NativeCompassPluginLike): Promise<boolean> {
    if (nativeCompassListener === null) {
      try {
        const handle = await plugin.addListener(
          'compassHeading',
          (payload: NativeCompassHeadingPayload) => {
            if (!active || activeCallbacks === null) {
              return;
            }
            if (typeof payload.headingDeg === 'number' && Number.isFinite(payload.headingDeg)) {
              const ts =
                typeof payload.timestampMs === 'number' && Number.isFinite(payload.timestampMs)
                  ? payload.timestampMs
                  : Date.now();
              activeCallbacks.onCompassHeading?.(normalizeHeadingDeg(payload.headingDeg), ts);
            }
          },
        );
        if (!active) {
          void handle.remove().catch(() => undefined);
          return false;
        }
        nativeCompassListener = handle;
      } catch {
        return false;
      }
    }

    if (!nativeCompassWatching) {
      try {
        await plugin.startWatch();
        if (!active) {
          void plugin.stopWatch().catch(() => undefined);
          return false;
        }
        nativeCompassWatching = true;
      } catch {
        return false;
      }
    }
    return true;
  }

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
    const fix = positionToGnssFix(position);
    syncNativeCompassLocation(fix.latitude, fix.longitude, fix.altitudeMeters);
    activeCallbacks.onGnssFix(fix);
  }

  function emitDirectGnssFix(payload: DirectGnssFixPayload): void {
    if (!active || activeCallbacks === null) {
      return;
    }
    if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
      return;
    }
    activeCallbacks.onPermissionChange?.('granted');
    const fix = directGnssPayloadToGnssFix(payload);
    syncNativeCompassLocation(fix.latitude, fix.longitude, fix.altitudeMeters);
    activeCallbacks.onGnssFix(fix);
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

  async function startDirectGnss(plugin: DirectGnssPluginLike): Promise<boolean> {
    const granted = await ensureDirectGnssPermission(plugin);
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

    if (directGnssListener === null) {
      try {
        const handle = await plugin.addListener('gnssFix', (payload: DirectGnssFixPayload) => {
          emitDirectGnssFix(payload);
        });
        if (!active) {
          void handle.remove().catch(() => undefined);
          return false;
        }
        directGnssListener = handle;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to subscribe to DirectGnss';
        handleGeoError(undefined, msg);
        return false;
      }
    }

    if (!directGnssWatching) {
      try {
        await plugin.startWatch();
        if (!active) {
          void plugin.stopWatch().catch(() => undefined);
          return false;
        }
        directGnssWatching = true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to start DirectGnss watch';
        handleGeoError(undefined, msg);
        return false;
      }
    }

    return true;
  }

  async function requestDirectGnssFix(plugin: DirectGnssPluginLike): Promise<boolean> {
    if (!directGnssWatching) {
      const started = await startDirectGnss(plugin);
      if (!started) {
        return false;
      }
    }

    try {
      const lastKnown = await plugin.getLastKnownFix();
      if (
        active &&
        lastKnown.available &&
        typeof lastKnown.latitude === 'number' &&
        typeof lastKnown.longitude === 'number'
      ) {
        emitDirectGnssFix({
          latitude: lastKnown.latitude,
          longitude: lastKnown.longitude,
          accuracyMeters: lastKnown.accuracyMeters,
          dopplerSpeedMs: lastKnown.dopplerSpeedMs,
          headingDeg: lastKnown.headingDeg,
          altitudeMeters: lastKnown.altitudeMeters,
          altitudeAccuracyMeters: lastKnown.altitudeAccuracyMeters,
          timestampMs: lastKnown.timestampMs,
          satellitesUsed: lastKnown.satellitesUsed,
          satellitesVisible: lastKnown.satellitesVisible,
        });
        return true;
      }
      return directGnssWatching;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Waiting for GPS fix';
      handleGeoError(undefined, msg);
      return directGnssWatching;
    }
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
      const directGnss = getDirectGnssPlugin();
      if (directGnss !== null) {
        const geoOk = await startDirectGnss(directGnss);
        return motionOk && geoOk;
      }
      if (isCapacitorNative()) {
        const geoOk = await startCapacitorGeolocation();
        return motionOk && geoOk;
      }
      const webGeoOk = await requestWebCurrentPosition();
      return motionOk && webGeoOk;
    },

    async requestLocationFix(): Promise<boolean> {
      const directGnss = getDirectGnssPlugin();
      if (directGnss !== null) {
        return requestDirectGnssFix(directGnss);
      }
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

      const directGnss = getDirectGnssPlugin();
      if (directGnss !== null) {
        void startDirectGnss(directGnss);
      } else if (isCapacitorNative()) {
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

        const nativeCompass = getNativeCompassPlugin();
        if (nativeCompass !== null) {
          void startNativeCompass(nativeCompass);
        } else {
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

      if (directGnssListener !== null) {
        const listenerToRemove = directGnssListener;
        directGnssListener = null;
        try {
          await listenerToRemove.remove();
        } catch {
          // ignore remove errors
        }
      }

      if (directGnssWatching) {
        directGnssWatching = false;
        const directGnss = getDirectGnssPlugin();
        if (directGnss !== null) {
          try {
            await directGnss.stopWatch();
          } catch {
            // ignore stopWatch errors
          }
        }
      }

      if (nativeCompassListener !== null) {
        const listenerToRemove = nativeCompassListener;
        nativeCompassListener = null;
        try {
          await listenerToRemove.remove();
        } catch {
          // ignore remove errors
        }
      }

      if (nativeCompassWatching) {
        nativeCompassWatching = false;
        const nativeCompass = getNativeCompassPlugin();
        if (nativeCompass !== null) {
          try {
            await nativeCompass.stopWatch();
          } catch {
            // ignore stopWatch errors
          }
        }
      }
      lastDeclinationSyncMs = 0;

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
