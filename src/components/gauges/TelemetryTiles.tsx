import { Compass, Gauge, MapPin, Mountain, Route, Timer } from 'lucide-react';
import { formatCoordinate } from '../../core/geo/distance';
import {
  DISTANCE_UNIT_LABELS,
  formatAltitude,
  formatDistance,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type {
  AltitudeUnit,
  CoordFormat,
  DistanceUnit,
  SpeedUnit,
  TelemetrySnapshot,
} from '../../core/types';

export interface TelemetryTilesProps {
  readonly snapshot: TelemetrySnapshot;
  readonly speedUnit: SpeedUnit;
  readonly distanceUnit: DistanceUnit;
  readonly altitudeUnit: AltitudeUnit;
  readonly coordFormat: CoordFormat;
  readonly mslCorrectionEnabled: boolean;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TelemetryTiles({
  snapshot,
  speedUnit,
  distanceUnit,
  altitudeUnit,
  coordFormat,
  mslCorrectionEnabled,
}: TelemetryTilesProps) {
  const unitLabel = SPEED_UNIT_LABELS[speedUnit];
  const distUnitLabel = DISTANCE_UNIT_LABELS[distanceUnit];
  const altitudeMeters = mslCorrectionEnabled
    ? snapshot.altitudeMslMeters
    : snapshot.altitudeEllipsoidalMeters;

  const altText =
    altitudeMeters !== null && Number.isFinite(altitudeMeters)
      ? formatAltitude(altitudeMeters, altitudeUnit)
      : '—';

  const latText =
    snapshot.latitude !== null
      ? formatCoordinate(snapshot.latitude, 'lat', coordFormat)
      : '—';
  const lonText =
    snapshot.longitude !== null
      ? formatCoordinate(snapshot.longitude, 'lon', coordFormat)
      : '—';

  const tiles = [
    {
      label: 'Trip',
      value: `${formatDistance(snapshot.tripDistanceMeters, distanceUnit, 2)} ${distUnitLabel}`,
      sub: `ODO ${formatDistance(snapshot.odometerMeters, distanceUnit, 0)} ${distUnitLabel}`,
      icon: Route,
    },
    {
      label: 'Max Speed',
      value: `${formatSpeed(snapshot.maxSpeedMs, speedUnit, 0)} ${unitLabel}`,
      sub: `Avg ${formatSpeed(snapshot.movingAvgSpeedMs, speedUnit, 0)} ${unitLabel}`,
      icon: Gauge,
    },
    {
      label: 'Duration',
      value: formatDuration(snapshot.elapsedMs),
      sub: `Moving ${formatDuration(snapshot.movingMs)}`,
      icon: Timer,
    },
    {
      label: mslCorrectionEnabled ? 'Altitude (MSL)' : 'Altitude (WGS84)',
      value: altText,
      sub: mslCorrectionEnabled ? 'EGM96 Geoid' : 'Ellipsoidal',
      icon: Mountain,
    },
  ] as const;

  return (
    <section aria-label="Telemetry metrics" className="w-full space-y-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div
              key={tile.label}
              className="flex flex-col justify-between rounded-xl p-3 velox-surface"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {tile.label}
                </span>
                <Icon
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  style={{ color: 'var(--color-accent)' }}
                />
              </div>
              <div
                className="mt-1.5 text-lg font-bold leading-tight velox-tabular"
                style={{ color: 'var(--text-primary)' }}
              >
                {tile.value}
              </div>
              <div
                className="mt-0.5 text-xs velox-tabular"
                style={{ color: 'var(--text-secondary)' }}
              >
                {tile.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Coordinates Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 velox-surface">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--color-accent)' }}
          />
          <span
            className="truncate font-mono text-xs velox-tabular"
            style={{ color: 'var(--text-primary)' }}
          >
            {latText} · {lonText}
          </span>
        </div>
        <span
          className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider shrink-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Compass size={13} strokeWidth={1.75} aria-hidden="true" />
          {coordFormat.toUpperCase()}
        </span>
      </div>
    </section>
  );
}
