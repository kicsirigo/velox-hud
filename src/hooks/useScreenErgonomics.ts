import { useCallback, useEffect, useRef, useState } from 'react';
import { acquireWakeLock } from '../core/sensors/platformBridge';
import type { OrientationLock } from '../core/types';

type WakeLockSentinelHandle = Awaited<ReturnType<typeof acquireWakeLock>>;

export interface ScreenErgonomicsResult {
  readonly isFullscreen: boolean;
  readonly wakeLockActive: boolean;
  readonly toggleFullscreen: () => Promise<void>;
}

/**
 * Manages Wake Lock, Fullscreen mode, and Screen Orientation lock
 * with safe fallbacks for browsers that do not implement these APIs.
 */
export function useScreenErgonomics(
  keepAwakeEnabled: boolean,
  orientationLock: OrientationLock,
): ScreenErgonomicsResult {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelHandle>(null);

  // Wake Lock management
  useEffect(() => {
    let cancelled = false;

    async function requestLock(): Promise<void> {
      if (!keepAwakeEnabled) {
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
      if (sentinelRef.current !== null) {
        void sentinelRef.current.release().catch(() => undefined);
        sentinelRef.current = null;
      }
    };
  }, [keepAwakeEnabled]);

  // Orientation Lock management
  useEffect(() => {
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

  // Fullscreen listener
  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') {
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof document.documentElement.requestFullscreen === 'function') {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection
    }
  }, []);

  return {
    isFullscreen,
    wakeLockActive,
    toggleFullscreen,
  };
}
