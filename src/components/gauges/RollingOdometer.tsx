import { convertDistance, DISTANCE_UNIT_LABELS } from '../../core/telemetry/units';
import type { DistanceUnit } from '../../core/types';

export interface RollingOdometerProps {
  readonly meters: number;
  readonly unit: DistanceUnit;
  readonly digits?: number;
}

const DRUM_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * 6-digit mechanical drum rolling odometer display.
 * Renders integer distance in the selected unit (padded to 6 digits).
 */
export function RollingOdometer({
  meters,
  unit,
  digits = 6,
}: RollingOdometerProps) {
  const safeMeters = Number.isFinite(meters) && meters >= 0 ? meters : 0;
  const converted = Math.floor(convertDistance(safeMeters, unit));
  const clamped = Math.min(converted, Math.pow(10, digits) - 1);
  const formatted = String(clamped).padStart(digits, '0');
  const chars = formatted.split('');

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 velox-elevated"
      aria-label={`Odometer ${formatted} ${DISTANCE_UNIT_LABELS[unit]}`}
      data-testid="rolling-odometer"
    >
      <div className="inline-flex items-center gap-0.5" aria-hidden="true">
        {chars.map((char, idx) => {
          const digitVal = Number(char);
          return (
            <div
              key={idx}
              className="relative h-6 w-4 overflow-hidden rounded-sm border text-center font-mono text-sm font-bold leading-6 velox-tabular"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <div
                className="transition-transform duration-300 ease-out"
                style={{
                  transform: `translate3d(0, ${-digitVal * 24}px, 0)`,
                }}
              >
                {DRUM_DIGITS.map((d) => (
                  <div key={d} className="h-6 leading-6">
                    {d}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <span
        className="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color: 'var(--text-secondary)' }}
      >
        {DISTANCE_UNIT_LABELS[unit]}
      </span>
    </div>
  );
}
