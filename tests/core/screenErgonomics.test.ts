import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  keepAwakeMock,
  allowSleepMock,
  orientationLockMock,
  orientationUnlockMock,
  statusBarHideMock,
  statusBarShowMock,
} = vi.hoisted(() => ({
  keepAwakeMock: vi.fn<() => Promise<void>>(),
  allowSleepMock: vi.fn<() => Promise<void>>(),
  orientationLockMock: vi.fn<(opts: { orientation: string }) => Promise<void>>(),
  orientationUnlockMock: vi.fn<() => Promise<void>>(),
  statusBarHideMock: vi.fn<() => Promise<void>>(),
  statusBarShowMock: vi.fn<() => Promise<void>>(),
}));

vi.mock('@capacitor-community/keep-awake', () => ({
  KeepAwake: {
    keepAwake: keepAwakeMock,
    allowSleep: allowSleepMock,
  },
}));

vi.mock('@capacitor/screen-orientation', () => ({
  ScreenOrientation: {
    lock: orientationLockMock,
    unlock: orientationUnlockMock,
  },
}));

vi.mock('@capacitor/status-bar', () => ({
  StatusBar: {
    hide: statusBarHideMock,
    show: statusBarShowMock,
  },
}));

import { useScreenErgonomics } from '../../src/hooks/useScreenErgonomics';

function setCapacitorMock(mock: Record<string, unknown> | undefined) {
  const g = globalThis as Record<string, unknown>;
  if (mock === undefined) {
    delete g['Capacitor'];
  } else {
    g['Capacitor'] = mock;
  }
}

describe('useScreenErgonomics', () => {
  const origRequestFullscreen = document.documentElement.requestFullscreen;
  const origExitFullscreen = document.exitFullscreen;
  const origFullscreenElementDesc = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'fullscreenElement',
  );
  const origWakeLockDesc = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
  const origOrientationDesc = Object.getOwnPropertyDescriptor(window.screen, 'orientation');

  beforeEach(() => {
    vi.clearAllMocks();
    setCapacitorMock(undefined);
    keepAwakeMock.mockResolvedValue(undefined);
    allowSleepMock.mockResolvedValue(undefined);
    orientationLockMock.mockResolvedValue(undefined);
    orientationUnlockMock.mockResolvedValue(undefined);
    statusBarHideMock.mockResolvedValue(undefined);
    statusBarShowMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    setCapacitorMock(undefined);
    document.documentElement.requestFullscreen = origRequestFullscreen;
    document.exitFullscreen = origExitFullscreen;
    if (origFullscreenElementDesc) {
      Object.defineProperty(Document.prototype, 'fullscreenElement', origFullscreenElementDesc);
    } else {
      delete (document as unknown as Record<string, unknown>)['fullscreenElement'];
    }
    if (origWakeLockDesc) {
      Object.defineProperty(navigator, 'wakeLock', origWakeLockDesc);
    } else {
      delete (navigator as unknown as Record<string, unknown>)['wakeLock'];
    }
    if (origOrientationDesc) {
      Object.defineProperty(window.screen, 'orientation', origOrientationDesc);
    } else {
      delete (window.screen as unknown as Record<string, unknown>)['orientation'];
    }
  });

  it('invokes native ImmersiveMode.setFullscreen and updates isFullscreen on Capacitor native', async () => {
    const nativeSetFullscreen = vi.fn(async ({ enabled }: { enabled: boolean }) => ({
      isFullscreen: enabled,
    }));
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        ImmersiveMode: {
          setFullscreen: nativeSetFullscreen,
        },
      },
    });

    const { result } = renderHook(() => useScreenErgonomics(true, 'auto'));

    expect(result.current.isFullscreen).toBe(false);

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(nativeSetFullscreen).toHaveBeenCalledWith({ enabled: true });
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(nativeSetFullscreen).toHaveBeenCalledWith({ enabled: false });
    expect(result.current.isFullscreen).toBe(false);

    await act(async () => {
      await result.current.setFullscreen(true);
    });
    expect(nativeSetFullscreen).toHaveBeenLastCalledWith({ enabled: true });
    expect(result.current.isFullscreen).toBe(true);
  });

  it('falls back to Capacitor StatusBar hide/show when ImmersiveMode plugin is absent on native', async () => {
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {},
    });

    const { result } = renderHook(() => useScreenErgonomics(false, 'auto'));

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(statusBarHideMock).toHaveBeenCalledTimes(1);
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(statusBarShowMock).toHaveBeenCalledTimes(1);
    expect(result.current.isFullscreen).toBe(false);
  });

  it('invokes native KeepAwake and ScreenOrientation on Capacitor native', async () => {
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {},
    });

    const { result, rerender, unmount } = renderHook(
      ({ keepAwake, lock }: { keepAwake: boolean; lock: 'auto' | 'portrait' | 'landscape' }) =>
        useScreenErgonomics(keepAwake, lock),
      { initialProps: { keepAwake: true, lock: 'landscape' } },
    );

    await waitFor(() => {
      expect(keepAwakeMock).toHaveBeenCalledTimes(1);
      expect(result.current.wakeLockActive).toBe(true);
    });
    expect(orientationLockMock).toHaveBeenCalledWith({ orientation: 'landscape' });

    rerender({ keepAwake: false, lock: 'portrait' });
    await waitFor(() => {
      expect(allowSleepMock).toHaveBeenCalled();
      expect(result.current.wakeLockActive).toBe(false);
    });
    expect(orientationLockMock).toHaveBeenCalledWith({ orientation: 'portrait' });

    rerender({ keepAwake: true, lock: 'auto' });
    await waitFor(() => {
      expect(keepAwakeMock).toHaveBeenCalledTimes(2);
    });
    expect(orientationUnlockMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(allowSleepMock).toHaveBeenCalled();
  });

  it('uses Web Fullscreen, Wake Lock, and Screen Orientation APIs on browser fallback', async () => {
    let fsEl: Element | null = null;
    Object.defineProperty(Document.prototype, 'fullscreenElement', {
      configurable: true,
      get: () => fsEl,
    });

    const reqFs = vi.fn(async () => {
      fsEl = document.documentElement;
    });
    const exitFs = vi.fn(async () => {
      fsEl = null;
    });
    document.documentElement.requestFullscreen = reqFs;
    document.exitFullscreen = exitFs;

    const releaseMock = vi.fn(async () => undefined);
    const wakeLockRequestMock = vi.fn(async () => ({
      released: false,
      release: releaseMock,
    }));
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: wakeLockRequestMock },
    });

    const webOrientLock = vi.fn(async () => undefined);
    const webOrientUnlock = vi.fn();
    Object.defineProperty(window.screen, 'orientation', {
      configurable: true,
      value: { lock: webOrientLock, unlock: webOrientUnlock },
    });

    const { result, rerender } = renderHook(
      ({ keepAwake, lock }: { keepAwake: boolean; lock: 'auto' | 'portrait' | 'landscape' }) =>
        useScreenErgonomics(keepAwake, lock),
      { initialProps: { keepAwake: true, lock: 'landscape' } },
    );

    await waitFor(() => {
      expect(wakeLockRequestMock).toHaveBeenCalledWith('screen');
      expect(result.current.wakeLockActive).toBe(true);
    });
    expect(webOrientLock).toHaveBeenCalledWith('landscape');

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(reqFs).toHaveBeenCalledTimes(1);
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      await result.current.toggleFullscreen();
    });
    expect(exitFs).toHaveBeenCalledTimes(1);
    expect(result.current.isFullscreen).toBe(false);

    rerender({ keepAwake: false, lock: 'auto' });
    await waitFor(() => {
      expect(releaseMock).toHaveBeenCalledTimes(1);
      expect(result.current.wakeLockActive).toBe(false);
    });
    expect(webOrientUnlock).toHaveBeenCalledTimes(1);
  });
});
