import { useCallback, useEffect, useRef, useState } from 'react';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { acquireWakeLock, isCapacitorNative } from '../core/sensors/platformBridge';
import type { OrientationLock } from '../core/types';

type WakeLockSentinelHandle = Awaited<ReturnType<typeof acquireWakeLock>>;

interface ImmersiveModePluginLike {
  setFullscreen(options: { readonly enabled: boolean }): Promise<{ readonly isFullscreen?: boolean } | void>;
}

interface CapacitorWithPlugins {
  readonly Plugins?: Readonly<Record<string, unknown>>;
}

function getImmersiveModePlugin(): ImmersiveModePluginLike | null {
  if (!isCapacitorNative()) {
    return null;
  }
  const g: Record<string, unknown> = globalThis;
  const cap = g['Capacitor'] as CapacitorWithPlugins | undefined;
  const candidate = cap?.Plugins?.['ImmersiveMode'];
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof (candidate as Record<string, unknown>)['setFullscreen'] === 'function'
  ) {
    return candidate as ImmersiveModePluginLike;
  }
  return null;
}

export interface ScreenErgonomicsResult {
  readonly isFullscreen: boolean;
  readonly wakeLockActive: boolean;
  readonly setFullscreen: (enabled: boolean) => Promise<void>;
  readonly toggleFullscreen: () => Promise<void>;
}

/**
 * Manages Wake Lock / KeepAwake, Immersive Fullscreen mode, and Screen Orientation lock
 * across Capacitor native runtimes (Android/iOS) and standard web browsers.
 */
export function useScreenErgonomics(
  keepAwakeEnabled: boolean,
  orientationLock: OrientationLock,
): ScreenErgonomicsResult {
  const initialFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenElement);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(initialFullscreen);
  const isFullscreenRef = useRef<boolean>(initialFullscreen);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelHandle>(null);

  // Wake Lock / Native KeepAwake management
  useEffect(() => {
    let cancelled = false;
    const native = isCapacitorNative();

    async function requestLock(): Promise<void> {
      if (!keepAwakeEnabled) {
        if (native) {
          try {
            await KeepAwake.allowSleep();
          } catch {
            // ignore native allowSleep error
          }
        }
        if (sentinelRef.current !== null) {
          try {
            await sentinelRef.current.release();
          } catch {
            // ignore release error
          }
          sentinelRef.current = null;
        }
        if (!cancelled) {
          setWakeLockActive(false);
        }
        return;
      }

      if (native) {
        try {
          await KeepAwake.keepAwake();
          if (!cancelled) {
            setWakeLockActive(true);
          }
          return;
        } catch {
          // Fall through to web Wake Lock fallback if native KeepAwake fails
        }
      }

      const sentinel = await acquireWakeLock();
      if (cancelled) {
        if (sentinel !== null) {
          try {
            await sentinel.release();
          } catch {
            // ignore
          }
        }
        return;
      }
      sentinelRef.current = sentinel;
      setWakeLockActive(sentinel !== null);
    }

    void requestLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && keepAwakeEnabled) {
        void requestLock();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (native && keepAwakeEnabled) {
        void KeepAwake.allowSleep().catch(() => undefined);
      }
      if (sentinelRef.current !== null) {
        void sentinelRef.current.release().catch(() => undefined);
        sentinelRef.current = null;
      }
    };
  }, [keepAwakeEnabled]);

  // Orientation Lock management (Capacitor ScreenOrientation + Web fallback)
  useEffect(() => {
    if (isCapacitorNative()) {
      if (orientationLock === 'auto') {
        void ScreenOrientation.unlock().catch(() => undefined);
      } else {
        void ScreenOrientation.lock({ orientation: orientationLock }).catch(() => undefined);
      }
      return;
    }

    if (typeof window === 'undefined' || !window.screen || !window.screen.orientation) {
      return;
    }
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (lockType: 'portrait' | 'landscape' | 'any') => Promise<void>;
    };
    try {
      if (orientationLock === 'auto') {
        if (typeof orientation.unlock === 'function') {
          orientation.unlock();
        }
      } else if (typeof orientation.lock === 'function') {
        void orientation.lock(orientationLock).catch(() => {
          // Browsers reject orientation.lock outside fullscreen or on desktop; ignore cleanly
        });
      }
    } catch {
      // Ignore unsupported orientation lock errors
    }
  }, [orientationLock]);

  // Web Fullscreen change listener
  useEffect(() => {
    if (typeof document === 'undefined' || isCapacitorNative()) {
      return;
    }
    const onFullscreenChange = () => {
      const next = Boolean(document.fullscreenElement);
      isFullscreenRef.current = next;
      setIsFullscreen(next);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const setFullscreen = useCallback(async (enabled: boolean) => {
    if (isCapacitorNative()) {
      const immersivePlugin = getImmersiveModePlugin();
      if (immersivePlugin !== null) {
        try {
          const result = await immersivePlugin.setFullscreen({ enabled });
          const next =
            result && typeof result.isFullscreen === 'boolean' ? result.isFullscreen : enabled;
          isFullscreenRef.current = next;
          setIsFullscreen(next);
          return;
        } catch {
          // Fall back to StatusBar if custom plugin call fails
        }
      }

      try {
        if (enabled) {
          await StatusBar.hide();
        } else {
          await StatusBar.show();
        }
        isFullscreenRef.current = enabled;
        setIsFullscreen(enabled);
      } catch {
        // Ignore StatusBar errors
      }
      return;
    }

    if (typeof document === 'undefined') {
      return;
    }
    try {
      if (enabled) {
        if (
          !document.fullscreenElement &&
          typeof document.documentElement.requestFullscreen === 'function'
        ) {
          await document.documentElement.requestFullscreen();
          isFullscreenRef.current = true;
          setIsFullscreen(true);
        }
      } else if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
        isFullscreenRef.current = false;
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen rejection
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const currentlyFullscreen = isCapacitorNative()
      ? isFullscreenRef.current
      : typeof document !== 'undefined'
        ? Boolean(document.fullscreenElement) || isFullscreenRef.current
        : isFullscreenRef.current;
    await setFullscreen(!currentlyFullscreen);
  }, [setFullscreen]);

  return {
    isFullscreen,
    wakeLockActive,
    setFullscreen,
    toggleFullscreen,
  };
}
