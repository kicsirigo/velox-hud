import { Maximize2, Minimize2 } from 'lucide-react';
import {
  convertSpeed,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type { FontMode, SpeedScale, SpeedUnit } from '../../core/types';

export interface DigitalGaugeProps {
  readonly speedMs: number;
  readonly speedUnit: SpeedUnit;
  readonly speedScale: SpeedScale;
  readonly fontMode: FontMode;
  readonly zoomMode: boolean;
  readonly isOverspeed?: boolean;
  readonly onToggleZoom?: () => void;
}

/**
 * 7-segment bitmask for digits 0-9 (a, b, c, d, e, f, g).
 */
const SEVEN_SEG_MAP: Readonly<Record<string, readonly boolean[]>> = {
  '0': [true, true, true, true, true, true, false],
  '1': [false, true, true, false, false, false, false],
  '2': [true, true, false, true, true, false, true],
  '3': [true, true, true, true, false, false, true],
  '4': [false, true, true, false, false, true, true],
  '5': [true, false, true, true, false, true, true],
  '6': [true, false, true, true, true, true, true],
  '7': [true, true, true, false, false, false, false],
  '8': [true, true, true, true, true, true, true],
  '9': [true, true, true, true, false, true, true],
};

function SevenSegmentDigit({
  char,
  activeColor,
}: {
  readonly char: string;
  readonly activeColor: string;
}) {
  const segs = SEVEN_SEG_MAP[char] ?? SEVEN_SEG_MAP['0']!;
  const offColor = 'var(--gauge-track)';

  return (
    <svg viewBox="0 0 60 104" className="h-[1em] w-[0.58em]" aria-hidden="true">
      {/* a (top) */}
      <polygon points="10,4 50,4 44,12 16,12" fill={segs[0] ? activeColor : offColor} />
      {/* b (top-right) */}
      <polygon points="52,6 56,12 56,48 50,51 46,45 46,14" fill={segs[1] ? activeColor : offColor} />
      {/* c (bottom-right) */}
      <polygon points="50,53 56,56 56,92 52,98 46,90 46,59" fill={segs[2] ? activeColor : offColor} />
      {/* d (bottom) */}
      <polygon points="16,92 44,92 50,100 10,100" fill={segs[3] ? activeColor : offColor} />
      {/* e (bottom-left) */}
      <polygon points="10,53 14,59 14,90 8,98 4,92 4,56" fill={segs[4] ? activeColor : offColor} />
      {/* f (top-left) */}
      <polygon points="8,6 14,14 14,45 10,51 4,48 4,12" fill={segs[5] ? activeColor : offColor} />
      {/* g (middle) */}
      <polygon points="12,52 17,47 43,47 48,52 43,57 17,57" fill={segs[6] ? activeColor : offColor} />
    </svg>
  );
}

export function DigitalGauge({
  speedMs,
  speedUnit,
  speedScale,
  fontMode,
  zoomMode,
  isOverspeed = false,
  onToggleZoom,
}: DigitalGaugeProps) {
  const displaySpeed = convertSpeed(speedMs, speedUnit);
  const roundedSpeed = Math.round(displaySpeed);
  const speedText = formatSpeed(speedMs, speedUnit, 0);
  const unitLabel = SPEED_UNIT_LABELS[speedUnit];
  const progressPct = Math.max(0, Math.min(100, (displaySpeed / speedScale) * 100));

  const accentColor = isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)';
  const valueColor = isOverspeed ? 'var(--status-alert)' : 'var(--text-primary)';

  return (
    <div
      role="meter"
      aria-label="Digital speedometer"
      aria-valuemin={0}
      aria-valuemax={speedScale}
      aria-valuenow={Math.min(speedScale, Math.max(0, roundedSpeed))}
      aria-valuetext={`${speedText} ${unitLabel}`}
      data-font-mode={fontMode}
      data-zoom-mode={zoomMode ? 'true' : 'false'}
      className="relative flex w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl px-4 py-6 velox-surface"
    >
      {onToggleZoom && (
        <button
          type="button"
          onClick={onToggleZoom}
          aria-label={zoomMode ? 'Exit zoom mode' : 'Enter zoom mode'}
          className="velox-touch-target absolute right-2 top-2 inline-flex items-center justify-center rounded-xl transition-colors"
          style={{ color: 'var(--text-secondary)' }}
        >
          {zoomMode ? (
            <Minimize2 size={20} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Maximize2 size={20} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      )}

      {fontMode === 'lcd' ? (
        <div
          className={`flex items-center justify-center gap-2 leading-none ${
            zoomMode ? 'text-[7.5rem] sm:text-[9rem]' : 'text-[5.25rem] sm:text-[6.5rem]'
          }`}
          aria-label={speedText}
        >
          {speedText.split('').map((ch, idx) => (
            <SevenSegmentDigit key={`${idx}-${ch}`} char={ch} activeColor={accentColor} />
          ))}
        </div>
      ) : (
        <div
          className={`font-black leading-none tracking-tighter velox-tabular ${
            fontMode === 'technical' ? 'velox-font-technical' : 'velox-font-sans'
          } ${zoomMode ? 'text-[8rem] sm:text-[10rem]' : 'text-[5.5rem] sm:text-[7rem]'}`}
          style={{ color: valueColor }}
        >
          {speedText}
        </div>
      )}

      <div
        className="mt-2 text-sm font-bold uppercase tracking-[0.22em]"
        style={{ color: accentColor }}
      >
        {unitLabel}
      </div>

      {/* Horizontal RPM-style Speed Bar */}
      <div
        className="mt-5 h-2.5 w-full max-w-sm overflow-hidden rounded-full"
        style={{ backgroundColor: 'var(--gauge-track)' }}
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full transition-[width] duration-100 ease-out"
          style={{
            width: `${progressPct.toFixed(1)}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>
    </div>
  );
}
