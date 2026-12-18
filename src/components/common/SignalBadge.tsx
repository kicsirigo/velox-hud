import { Radio, Satellite, WifiOff } from 'lucide-react';
import type { SignalState } from '../../core/types';

export interface SignalBadgeProps {
  readonly signalState: SignalState;
  readonly accuracyMeters: number | null;
  readonly isSimulated?: boolean;
}

const SIGNAL_CONFIG: Record<
  SignalState,
  { readonly label: string; readonly shortLabel: string; readonly colorVar: string }
> = {
  locked: { label: 'GNSS Lock', shortLabel: 'GPS', colorVar: 'var(--status-lock)' },
  weak: { label: 'Weak GNSS', shortLabel: 'Weak', colorVar: 'var(--status-warn)' },
  dead_reckoning: { label: 'IMU Tunnel DR', shortLabel: 'DR', colorVar: 'var(--status-warn)' },
  lost: { label: 'No Signal', shortLabel: 'No GPS', colorVar: 'var(--status-alert)' },
};

export function SignalBadge({
  signalState,
  accuracyMeters,
  isSimulated = false,
}: SignalBadgeProps) {
  const cfg = SIGNAL_CONFIG[signalState];
  const Icon =
    signalState === 'lost'
      ? WifiOff
      : signalState === 'dead_reckoning'
        ? Radio
        : Satellite;

  const accuracyText =
    accuracyMeters !== null && Number.isFinite(accuracyMeters)
      ? `±${Math.round(accuracyMeters)}m`
      : null;

  const fullText = isSimulated ? `SIM · ${cfg.label}` : cfg.label;
  const compactText = isSimulated ? 'SIM' : cfg.shortLabel;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${fullText}${accuracyText && signalState !== 'lost' ? ` ${accuracyText}` : ''}`}
      className="inline-flex min-w-0 max-w-full shrink items-center gap-1 rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap velox-elevated velox-tabular sm:gap-1.5 sm:px-2.5"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: cfg.colorVar }}
      />
      <Icon
        size={14}
        strokeWidth={1.75}
        aria-hidden="true"
        className="shrink-0"
        style={{ color: cfg.colorVar }}
      />
      <span className="sm:hidden truncate" style={{ color: 'var(--text-primary)' }}>
        {compactText}
      </span>
      <span className="hidden sm:inline truncate" style={{ color: 'var(--text-primary)' }}>
        {fullText}
      </span>
      {accuracyText !== null && signalState !== 'lost' && (
        <span className="hidden sm:inline shrink-0" style={{ color: 'var(--text-secondary)' }}>
          {accuracyText}
        </span>
      )}
    </div>
  );
}
