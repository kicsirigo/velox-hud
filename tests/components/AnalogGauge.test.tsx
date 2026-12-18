import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnalogGauge } from '../../src/components/gauges/AnalogGauge';
import { HudView } from '../../src/components/gauges/HudView';

describe('AnalogGauge & HudView', () => {
  it('renders major scale ticks for 40, 220, and 450 scales', () => {
    const { rerender } = render(
      <AnalogGauge
        speedMs={5}
        speedUnit="kmh"
        speedScale={40}
        dialFace="chrono"
        needleStyle="blade"
      />,
    );
    expect(screen.getByTestId('scale-tick-0')).toHaveTextContent('0');
    expect(screen.getByTestId('scale-tick-40')).toHaveTextContent('40');
    expect(screen.queryByTestId('scale-tick-220')).not.toBeInTheDocument();

    rerender(
      <AnalogGauge
        speedMs={25}
        speedUnit="kmh"
        speedScale={220}
        dialFace="motorsport"
        needleStyle="neon"
      />,
    );
    expect(screen.getByTestId('scale-tick-0')).toHaveTextContent('0');
    expect(screen.getByTestId('scale-tick-220')).toHaveTextContent('220');

    rerender(
      <AnalogGauge
        speedMs={50}
        speedUnit="kmh"
        speedScale={450}
        dialFace="minimal"
        needleStyle="halo"
      />,
    );
    expect(screen.getByTestId('scale-tick-0')).toHaveTextContent('0');
    expect(screen.getByTestId('scale-tick-450')).toHaveTextContent('450');
  });

  it('exposes accessible role="meter" and converts m/s to km/h accurately', () => {
    // 25 m/s * 3.6 = 90 km/h
    render(
      <AnalogGauge
        speedMs={25}
        speedUnit="kmh"
        speedScale={220}
        dialFace="chrono"
        needleStyle="blade"
      />,
    );

    const meter = screen.getByRole('meter', { name: /analog speedometer/i });
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '220');
    expect(meter).toHaveAttribute('aria-valuenow', '90');
    expect(meter).toHaveAttribute('aria-valuetext', '90 km/h');
  });

  it('renders 6-digit rolling odometer formatted in selected distance unit', () => {
    // 123_456 meters = 123 km -> "000123 km"
    render(
      <AnalogGauge
        speedMs={0}
        speedUnit="kmh"
        speedScale={220}
        dialFace="chrono"
        needleStyle="blade"
        showRollingOdometer
        odometerMeters={123_456}
        distanceUnit="km"
      />,
    );

    const odo = screen.getByTestId('rolling-odometer');
    expect(odo).toHaveAttribute('aria-label', 'Odometer 000123 km');
  });

  it('renders HudView on pure black canvas with toggleable horizontal mirror and exit button', async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();

    render(
      <HudView
        speedMs={20}
        speedUnit="kmh"
        speedScale={220}
        distanceUnit="km"
        tripDistanceMeters={4200}
        headingDeg={90}
        fontMode="sans"
        isOverspeed={false}
        onExitHud={onExit}
      />,
    );

    const hudRoot = screen.getByTestId('hud-view');
    expect(hudRoot).toHaveStyle({ backgroundColor: 'rgb(0, 0, 0)' });

    const stage = screen.getByTestId('hud-projection-stage');
    expect(stage).toHaveAttribute('data-mirrored', 'true');
    expect(stage).toHaveClass('velox-hud-stage');

    await user.click(screen.getByRole('button', { name: /disable hud horizontal mirror/i }));
    expect(stage).toHaveAttribute('data-mirrored', 'false');
    expect(stage).not.toHaveClass('velox-hud-stage');

    await user.click(screen.getByRole('button', { name: /exit hud mode/i }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
