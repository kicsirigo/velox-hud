import '@testing-library/jest-dom/vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/storage/settingsStore';
import { createTripDb } from '../../src/core/storage/tripDb';
import type { TelemetryCallbacks, TelemetrySource } from '../../src/core/types';

function createControlledSource() {
  let activeCallbacks: TelemetryCallbacks | null = null;
  const source: TelemetrySource = {
    id: 'test-controlled',
    kind: 'hardware',
    start(cb) {
      activeCallbacks = cb;
    },
    stop() {
      activeCallbacks = null;
    },
  };

  return {
    source,
    emitFix(
      speedMs: number,
      timestampMs = Date.now(),
      extra?: { satellitesUsed?: number; satellitesVisible?: number },
    ) {
      activeCallbacks?.onGnssFix({
        latitude: 47.4979,
        longitude: 19.0402,
        accuracyMeters: 5,
        dopplerSpeedMs: speedMs,
        headingDeg: 45,
        altitudeMeters: 150,
        altitudeAccuracyMeters: 4,
        timestampMs,
        ...extra,
      });
    },
  };
}

describe('DashboardShell', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('switches cleanly between Speed (Analog/Digital), HUD, Dynamics, and Trips views', async () => {
    const user = userEvent.setup();
    const { source } = createControlledSource();
    const db = createTripDb(`velox-test-nav-${Date.now()}`);

    render(<App providerProps={{ customSource: source, tripDb: db }} />);

    // Default Speed view with Analog speedometer
    expect(screen.getByRole('meter', { name: /analog speedometer/i })).toBeInTheDocument();

    // Toggle to Digital via top segmented pill
    await user.click(screen.getByRole('button', { name: /^digital$/i }));
    expect(screen.getByRole('meter', { name: /digital speedometer/i })).toBeInTheDocument();

    // Toggle back to Analog
    await user.click(screen.getByRole('button', { name: /^analog$/i }));
    expect(screen.getByRole('meter', { name: /analog speedometer/i })).toBeInTheDocument();

    // Switch to Dynamics view
    await user.click(screen.getByRole('button', { name: /dynamics view/i }));
    expect(screen.getByTestId('dynamics-view')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: /g-force meter/i })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: /roll and pitch inclinometer/i })).toBeInTheDocument();
    expect(screen.getByText(/0\.00 km/i)).toBeInTheDocument();
    expect(screen.getByText(/ODO 0 km/i)).toBeInTheDocument();

    // Switch to HUD
    await user.click(screen.getByRole('button', { name: /hud view/i }));
    expect(screen.getByTestId('hud-view')).toBeInTheDocument();

    // Exit HUD returns to Speed view (Analog)
    await user.click(screen.getByRole('button', { name: /exit hud mode/i }));
    expect(screen.getByRole('meter', { name: /analog speedometer/i })).toBeInTheDocument();

    // Switch to Trips
    await user.click(screen.getByRole('button', { name: /trips view/i }));
    expect(screen.getByText(/saved trips/i)).toBeInTheDocument();

    await db.close();
  });

  it('toggles Demo Drive Simulator mode from Settings and updates signal badge to SIM', async () => {
    const user = userEvent.setup();
    const db = createTripDb(`velox-test-sim-${Date.now()}`);

    render(<App providerProps={{ tripDb: db }} />);

    await user.click(screen.getByRole('button', { name: /open cockpit settings/i }));
    await user.click(screen.getByRole('button', { name: /start demo drive simulator/i }));
    await user.click(screen.getByRole('button', { name: /close settings/i }));

    expect(screen.getByRole('status')).toHaveTextContent(/SIM/);

    await db.close();
  });

  it('displays satellite count in SignalBadge when provided by GNSS fixes', async () => {
    const { source, emitFix } = createControlledSource();
    const db = createTripDb(`velox-test-sats-${Date.now()}`);

    render(<App providerProps={{ customSource: source, tripDb: db }} />);

    act(() => {
      emitFix(10, 1_700_000_000_000, { satellitesUsed: 9, satellitesVisible: 16 });
    });

    expect(screen.getByRole('status')).toHaveTextContent(/GPS.*9\/16/);

    await db.close();
  });

  it('displays an accessible overspeed alert banner when speed exceeds configured limit', async () => {
    // Configure 50 km/h (13.8889 m/s) speed limit
    saveSettings({
      ...DEFAULT_SETTINGS,
      speedLimitMs: 50 / 3.6,
      speedAlertMuted: true,
    });

    const { source, emitFix } = createControlledSource();
    const db = createTripDb(`velox-test-alert-${Date.now()}`);

    render(<App providerProps={{ customSource: source, tripDb: db }} />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Emit several fixes at 22 m/s (~79 km/h) so EKF rises cleanly above 50 km/h
    const baseTime = 1_700_000_000_000;
    act(() => {
      for (let i = 0; i < 6; i += 1) {
        emitFix(22, baseTime + i * 1000);
      }
    });

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent(/speed limit exceeded/i);

    await db.close();
  });

  it('toggles fullscreen via top-bar button and auto-enables/restores fullscreen for HUD view', async () => {
    const user = userEvent.setup();
    const nativeSetFullscreen = vi.fn(async ({ enabled }: { enabled: boolean }) => ({
      isFullscreen: enabled,
    }));
    const g = globalThis as Record<string, unknown>;
    g['Capacitor'] = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        ImmersiveMode: {
          setFullscreen: nativeSetFullscreen,
        },
      },
    };

    try {
      const { source } = createControlledSource();
      const db = createTripDb(`velox-test-fs-${Date.now()}`);
      render(<App providerProps={{ customSource: source, tripDb: db }} />);

      const fsBtn = screen.getByRole('button', { name: /enter fullscreen/i });
      expect(fsBtn).toHaveAttribute('aria-pressed', 'false');

      await user.click(fsBtn);
      expect(nativeSetFullscreen).toHaveBeenCalledWith({ enabled: true });
      expect(screen.getByRole('button', { name: /exit fullscreen/i })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      await user.click(screen.getByRole('button', { name: /exit fullscreen/i }));
      expect(nativeSetFullscreen).toHaveBeenCalledWith({ enabled: false });

      // Entering HUD auto-enables fullscreen; exiting HUD restores it to false
      await user.click(screen.getByRole('button', { name: /hud view/i }));
      expect(nativeSetFullscreen).toHaveBeenLastCalledWith({ enabled: true });

      await user.click(screen.getByRole('button', { name: /exit hud mode/i }));
      expect(nativeSetFullscreen).toHaveBeenLastCalledWith({ enabled: false });

      await db.close();
    } finally {
      delete g['Capacitor'];
    }
  });
});
