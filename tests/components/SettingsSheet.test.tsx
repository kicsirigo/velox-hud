import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { createTripDb } from '../../src/core/storage/tripDb';
import type { TelemetrySource } from '../../src/core/types';

const NOOP_SOURCE: TelemetrySource = {
  id: 'noop',
  kind: 'hardware',
  start() {
    // noop
  },
  stop() {
    // noop
  },
};

describe('SettingsSheet', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'oled-dark');
    document.documentElement.setAttribute('data-accent', 'amber');
  });

  it('switches OLED Dark / Daylight Light theme and updates data-theme attribute', async () => {
    const user = userEvent.setup();
    const db = createTripDb(`velox-test-theme-${Date.now()}`);

    render(<App providerProps={{ customSource: NOOP_SOURCE, tripDb: db }} />);

    await user.click(screen.getByRole('button', { name: /open cockpit settings/i }));
    expect(screen.getByRole('dialog', { name: /cockpit settings/i })).toBeInTheDocument();
    expect(screen.getByText('VeloxHUD')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /capture and share telemetry snapshot/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /daylight light/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('daylight-light');

    await user.click(screen.getByRole('button', { name: /oled dark/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('oled-dark');

    await db.close();
  });

  it('updates cockpit accent preset and computes WCAG ink for custom hex', async () => {
    const user = userEvent.setup();
    const db = createTripDb(`velox-test-accent-${Date.now()}`);

    render(<App providerProps={{ customSource: NOOP_SOURCE, tripDb: db }} />);

    await user.click(screen.getByRole('button', { name: /open cockpit settings/i }));

    await user.click(screen.getByRole('button', { name: /select ice cyan accent/i }));
    expect(document.documentElement.getAttribute('data-accent')).toBe('cyan');

    const hexInput = screen.getByLabelText(/custom accent hex value/i);
    await user.clear(hexInput);
    await user.type(hexInput, '#1D4ED8');

    expect(document.documentElement.getAttribute('data-accent')).toBe('custom');
    expect(document.documentElement.style.getPropertyValue('--color-accent-custom')).toBe('#1D4ED8');
    expect(document.documentElement.style.getPropertyValue('--color-on-accent-custom')).toBe('#FFFFFF');

    await db.close();
  });

  it('rejects negative odometer edits with an alert and accepts valid positive readings', async () => {
    const user = userEvent.setup();
    const db = createTripDb(`velox-test-odo-${Date.now()}`);

    render(<App providerProps={{ customSource: NOOP_SOURCE, tripDb: db }} />);

    await user.click(screen.getByRole('button', { name: /open cockpit settings/i }));

    const odoInput = screen.getByLabelText(/odometer reading/i);
    await user.clear(odoInput);
    await user.type(odoInput, '-50');
    await user.click(screen.getByRole('button', { name: /save odo/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/non-negative/i);

    await user.clear(odoInput);
    await user.type(odoInput, '1250');
    await user.click(screen.getByRole('button', { name: /save odo/i }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await db.close();
  });
});
