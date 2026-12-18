import { Radio, Satellite, WifiOff } from 'lucide-react';
import type { SignalState } from '../../core/types';

export interface SignalBadgeProps {
  readonly signalState: SignalState;
  readonly accuracyMeters: number | null;
  readonly isSimulated?: boolean;
}

const SIGNAL_CONFIG: Record<
  SignalState,
  { readonly label: string; readonly colorVar: string }
> = {
  locked: { label: 'GNSS Lock', colorVar: 'var(--status-lock)' },
  weak: { label: 'Weak GNSS', colorVar: 'var(--status-warn)' },
  dead_reckoning: { label: 'IMU Tunnel DR', colorVar: 'var(--status-warn)' },
  lost: { label: 'No Signal', colorVar: 'var(--status-alert)' },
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

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium velox-elevated velox-tabular"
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
        style={{ color: cfg.colorVar }}
      />
      <span style={{ color: 'var(--text-primary)' }}>
        {isSimulated ? `SIM · ${cfg.label}` : cfg.label}
      </span>
      {accuracyText !== null && signalState !== 'lost' && (
        <span style={{ color: 'var(--text-secondary)' }}>{accuracyText}</span>
      )}
    </div>
  );
}
