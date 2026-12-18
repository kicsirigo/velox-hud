import { useState } from 'react';
import { FlipHorizontal2, LogOut } from 'lucide-react';
import { bearingToCardinal } from '../../core/geo/distance';
import {
  convertSpeed,
  DISTANCE_UNIT_LABELS,
  formatDistance,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type { DistanceUnit, FontMode, SpeedScale, SpeedUnit } from '../../core/types';

export interface HudViewProps {
  readonly speedMs: number;
  readonly speedUnit: SpeedUnit;
  readonly speedScale: SpeedScale;
  readonly distanceUnit: DistanceUnit;
  readonly tripDistanceMeters: number;
  readonly headingDeg: number;
  readonly fontMode: FontMode;
  readonly isOverspeed: boolean;
  readonly onExitHud: () => void;
}

/**
 * Windshield Head-Up Display (HUD) Projection View.
 * Forces pure #000000 canvas regardless of light/dark theme.
 * Horizontally mirrors ONLY the projection stage via scaleX(-1) so the
 * floating Exit HUD and Mirror toggle controls stay legible and effortless.
 */
export function HudView({
  speedMs,
  speedUnit,
  speedScale,
  distanceUnit,
  tripDistanceMeters,
  headingDeg,
  fontMode,
  isOverspeed,
  onExitHud,
}: HudViewProps) {
  const [mirrored, setMirrored] = useState(true);

  const displaySpeed = convertSpeed(speedMs, speedUnit);
  const roundedSpeed = Math.round(displaySpeed);
  const speedText = formatSpeed(speedMs, speedUnit, 0);
  const unitLabel = SPEED_UNIT_LABELS[speedUnit];
  const cardinal = bearingToCardinal(headingDeg, 8);
  const tripText = `${formatDistance(tripDistanceMeters, distanceUnit, 1)} ${DISTANCE_UNIT_LABELS[distanceUnit]}`;

  const primaryColor = isOverspeed ? '#EF4444' : 'var(--color-accent)';
  const fontClass = fontMode === 'technical' ? 'velox-font-technical' : 'velox-font-sans';

  return (
    <div
      data-testid="hud-view"
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden velox-safe-area"
      style={{ backgroundColor: '#000000', color: '#F8FAFC' }}
    >
      {/* Mirrored Windshield Projection Stage */}
      <div
        role="meter"
        aria-label="HUD speedometer"
        aria-valuemin={0}
        aria-valuemax={speedScale}
        aria-valuenow={Math.min(speedScale, Math.max(0, roundedSpeed))}
        aria-valuetext={`${speedText} ${unitLabel}`}
        data-testid="hud-projection-stage"
        data-mirrored={mirrored ? 'true' : 'false'}
        className={`flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden px-4 sm:px-6 ${
          mirrored ? 'velox-hud-stage' : ''
        }`}
      >
        <div
          className={`max-w-full text-[clamp(7.5rem,36vw,15rem)] font-black leading-none tracking-tighter velox-tabular ${fontClass}`}
          style={{ color: primaryColor }}
        >
          {speedText}
        </div>
        <div
          className="mt-2 text-2xl font-bold uppercase tracking-[0.28em]"
          style={{ color: '#F8FAFC' }}
        >
          {unitLabel}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-xl font-bold velox-tabular">
          <span style={{ color: '#A1A1AA' }}>
            HDG <strong style={{ color: '#F8FAFC' }}>{Math.round(headingDeg)}° {cardinal}</strong>
          </span>
          <span style={{ color: '#A1A1AA' }}>
            TRIP <strong style={{ color: '#F8FAFC' }}>{tripText}</strong>
          </span>
        </div>

        {isOverspeed && (
          <div
            role="alert"
            aria-live="polite"
            className="mt-6 rounded-xl border-2 px-5 py-2 text-lg font-extrabold uppercase tracking-widest velox-overspeed-banner"
            style={{
              borderColor: '#EF4444',
              color: '#EF4444',
              backgroundColor: 'rgba(239, 68, 68, 0.16)',
            }}
          >
            SPEED LIMIT EXCEEDED
          </div>
        )}
      </div>

      {/* Un-mirrored Floating Bottom Control Bar */}
      <div
        className="flex items-center justify-between gap-3 border-t px-4 py-3"
        style={{ borderColor: '#27272F', backgroundColor: '#000000' }}
      >
        <button
          type="button"
          onClick={() => setMirrored((prev) => !prev)}
          aria-label={mirrored ? 'Disable HUD horizontal mirror' : 'Enable HUD horizontal mirror'}
          className="velox-touch-target inline-flex items-center gap-2 rounded-xl border px-4 text-sm font-semibold"
          style={{
            borderColor: '#27272F',
            backgroundColor: '#0A0A0D',
            color: '#F8FAFC',
          }}
        >
          <FlipHorizontal2 size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>{mirrored ? 'Mirrored' : 'Normal'}</span>
        </button>

        <button
          type="button"
          onClick={onExitHud}
          aria-label="Exit HUD mode"
          className="velox-touch-target inline-flex items-center gap-2 rounded-xl px-5 text-sm font-semibold velox-accent-btn"
        >
          <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Exit HUD</span>
        </button>
      </div>
    </div>
  );
}
