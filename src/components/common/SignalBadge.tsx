import { Radio, Satellite, WifiOff } from 'lucide-react';
import type { SignalState } from '../../core/types';

export interface SignalBadgeProps {
  readonly signalState: SignalState;
  readonly accuracyMeters: number | null;
  readonly isSimulated?: boolean;
  readonly satellitesUsed?: number | null;
  readonly satellitesVisible?: number | null;
}

const SIGNAL_CONFIG: Record<
  SignalState,
  { readonly label: string; readonly shortLabel: string; readonly colorVar: string }
> = {
  locked: { label: 'GPS', shortLabel: 'GPS', colorVar: 'var(--status-lock)' },
  weak: { label: 'Weak GPS', shortLabel: 'Weak', colorVar: 'var(--status-warn)' },
  dead_reckoning: { label: 'Tunnel DR', shortLabel: 'DR', colorVar: 'var(--status-warn)' },
  lost: { label: 'No GPS', shortLabel: 'No GPS', colorVar: 'var(--status-alert)' },
};

export function SignalBadge({
  signalState,
  accuracyMeters,
  isSimulated = false,
  satellitesUsed = null,
  satellitesVisible = null,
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

  const hasSatellites =
    satellitesUsed !== null &&
    satellitesVisible !== null &&
    Number.isFinite(satellitesUsed) &&
    Number.isFinite(satellitesVisible) &&
    satellitesVisible > 0;

  const detailText =
    signalState === 'lost' || isSimulated
      ? null
      : hasSatellites
        ? `${satellitesUsed}/${satellitesVisible}`
        : accuracyText;

  const primaryLabel = isSimulated ? 'SIM' : cfg.shortLabel;
  const ariaParts = [
    isSimulated ? `SIM ${cfg.label}` : cfg.label,
    hasSatellites ? `${satellitesUsed} of ${satellitesVisible} satellites` : null,
    accuracyText && signalState !== 'lost' ? accuracyText : null,
  ].filter(Boolean);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ariaParts.join(' ')}
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap sm:gap-1.5 sm:px-2.5 sm:text-xs velox-elevated velox-tabular"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: isSimulated ? 'var(--color-accent)' : cfg.colorVar }}
      />
      <Icon
        size={13}
        strokeWidth={1.75}
        aria-hidden="true"
        className="hidden shrink-0 sm:inline"
        style={{ color: isSimulated ? 'var(--color-accent)' : cfg.colorVar }}
      />
      <span style={{ color: 'var(--text-primary)' }}>{primaryLabel}</span>
      {detailText !== null && (
        <span style={{ color: 'var(--text-secondary)' }}>{detailText}</span>
      )}
    </div>
  );
}
