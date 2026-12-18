import '@testing-library/jest-dom/vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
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
    emitFix(speedMs: number, timestampMs = Date.now()) {
      activeCallbacks?.onGnssFix({
        latitude: 47.4979,
        longitude: 19.0402,
        accuracyMeters: 5,
        dopplerSpeedMs: speedMs,
        headingDeg: 45,
        altitudeMeters: 150,
        altitudeAccuracyMeters: 4,
        timestampMs,
      });
    },
  };
}

describe('DashboardShell', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('switches cleanly between Analog, Digital, HUD, and Trips views', async () => {
    const user = userEvent.setup();
    const { source } = createControlledSource();
    const db = createTripDb(`velox-test-nav-${Date.now()}`);

    render(<App providerProps={{ customSource: source, tripDb: db }} />);

    // Default Analog view
    expect(screen.getByRole('meter', { name: /analog speedometer/i })).toBeInTheDocument();

    // Switch to Digital
    await user.click(screen.getByRole('button', { name: /digital view/i }));
    expect(screen.getByRole('meter', { name: /digital speedometer/i })).toBeInTheDocument();

    // Switch to HUD
    await user.click(screen.getByRole('button', { name: /hud view/i }));
    expect(screen.getByTestId('hud-view')).toBeInTheDocument();

    // Exit HUD returns to Analog
    await user.click(screen.getByRole('button', { name: /exit hud mode/i }));
    expect(screen.getByRole('meter', { name: /analog speedometer/i })).toBeInTheDocument();

    // Switch to Trips
    await user.click(screen.getByRole('button', { name: /trips view/i }));
    expect(screen.getByText(/saved trips/i)).toBeInTheDocument();

    await db.close();
  });

  it('toggles Demo Drive Simulator mode and updates signal badge to SIM', async () => {
    const user = userEvent.setup();
    const db = createTripDb(`velox-test-sim-${Date.now()}`);

    render(<App providerProps={{ tripDb: db }} />);

    await user.click(screen.getByRole('button', { name: /start demo drive simulator/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/SIM/);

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
});
