import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import {
  formatAltitude,
  formatDistance,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type {
  AltitudeUnit,
  DistanceUnit,
  SpeedUnit,
  TrackPoint,
  TripRecord,
} from '../../core/types';

export interface TripReplayModalProps {
  readonly trip: TripRecord | null;
  readonly points: readonly TrackPoint[];
  readonly speedUnit: SpeedUnit;
  readonly distanceUnit: DistanceUnit;
  readonly altitudeUnit: AltitudeUnit;
  readonly onClose: () => void;
}

const PLAYBACK_SPEEDS = [1, 2, 5, 10] as const;

export function TripReplayModal({
  trip,
  points,
  speedUnit,
  distanceUnit,
  altitudeUnit,
  onClose,
}: TripReplayModalProps) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<(typeof PLAYBACK_SPEEDS)[number]>(2);

  useEffect(() => {
    setIndex(0);
    setPlaying(false);
  }, [trip?.id]);

  useEffect(() => {
    if (!playing || points.length <= 1) {
      return;
    }
    const intervalMs = Math.max(40, Math.round(500 / rate));
    const timer = window.setInterval(() => {
      setIndex((prev) => {
        if (prev >= points.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, rate, points.length]);

  useEffect(() => {
    if (!trip) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trip, onClose]);

  const projectedRoute = useMemo(() => {
    if (points.length === 0) {
      return null;
    }
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const pt of points) {
      if (pt.latitude < minLat) minLat = pt.latitude;
      if (pt.latitude > maxLat) maxLat = pt.latitude;
      if (pt.longitude < minLon) minLon = pt.longitude;
      if (pt.longitude > maxLon) maxLon = pt.longitude;
    }
    const latSpan = Math.max(1e-5, maxLat - minLat);
    const lonSpan = Math.max(1e-5, maxLon - minLon);

    const coords = points.map((pt) => ({
      x: 16 + ((pt.longitude - minLon) / lonSpan) * 268,
      y: 134 - ((pt.latitude - minLat) / latSpan) * 118,
    }));

    const pathD = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    return { coords, pathD };
  }, [points]);

  if (!trip) {
    return null;
  }

  const currentPoint = points[index] ?? null;
  const activeCoord = projectedRoute?.coords[index] ?? null;
  const unitLabel = SPEED_UNIT_LABELS[speedUnit];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="replay-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.78)' }}
    >
      <div className="w-full max-w-lg rounded-2xl p-4 velox-elevated shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="replay-modal-title"
              className="truncate text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              {trip.name}
            </h2>
            <p className="text-xs velox-tabular" style={{ color: 'var(--text-secondary)' }}>
              {formatDistance(trip.distanceMeters, distanceUnit, 2)} · {points.length} trackpoints
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip replay"
            className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-surface"
            style={{ color: 'var(--text-primary)' }}
          >
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Offline Vector Route Preview */}
        <div
          className="mt-3 overflow-hidden rounded-xl border"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <svg viewBox="0 0 300 150" className="h-40 w-full" aria-label="Trip route map preview">
            {projectedRoute && (
              <>
                <path
                  d={projectedRoute.pathD}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {activeCoord && (
                  <circle
                    cx={activeCoord.x}
                    cy={activeCoord.y}
                    r="6"
                    fill="var(--color-accent)"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                )}
              </>
            )}
          </svg>
        </div>

        {/* Synced Telemetry Readouts */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs velox-tabular">
          <div className="rounded-xl p-2.5 velox-surface">
            <div style={{ color: 'var(--text-secondary)' }}>Speed</div>
            <div className="text-base font-bold" style={{ color: 'var(--color-accent)' }}>
              {currentPoint ? `${formatSpeed(currentPoint.speedMs, speedUnit, 0)} ${unitLabel}` : '—'}
            </div>
          </div>
          <div className="rounded-xl p-2.5 velox-surface">
            <div style={{ color: 'var(--text-secondary)' }}>Altitude</div>
            <div className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              {currentPoint?.altitudeMeters !== null && currentPoint?.altitudeMeters !== undefined
                ? formatAltitude(currentPoint.altitudeMeters, altitudeUnit)
                : '—'}
            </div>
          </div>
          <div className="rounded-xl p-2.5 velox-surface">
            <div style={{ color: 'var(--text-secondary)' }}>Heading</div>
            <div className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              {currentPoint?.headingDeg !== null && currentPoint?.headingDeg !== undefined
                ? `${Math.round(currentPoint.headingDeg)}°`
                : '—'}
            </div>
          </div>
        </div>

        {/* Scrubber & Controls */}
        <div className="mt-4 space-y-3">
          <input
            type="range"
            min={0}
            max={Math.max(0, points.length - 1)}
            value={index}
            onChange={(e) => {
              setPlaying(false);
              setIndex(Number(e.target.value));
            }}
            aria-label="Trip playback timeline scrubber"
            className="w-full accent-[var(--color-accent)]"
          />

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (index >= points.length - 1) {
                  setIndex(0);
                }
                setPlaying((prev) => !prev);
              }}
              disabled={points.length <= 1}
              aria-label={playing ? 'Pause replay' : 'Play replay'}
              className="velox-touch-target inline-flex items-center gap-2 rounded-xl px-4 text-sm font-semibold velox-accent-btn disabled:opacity-45"
            >
              {playing ? (
                <Pause size={18} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Play size={18} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>

            <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
              {PLAYBACK_SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setRate(spd)}
                  aria-label={`Playback speed ${spd}x`}
                  aria-pressed={rate === spd}
                  className={`velox-touch-target rounded-xl px-3 text-xs font-bold velox-tabular ${
                    rate === spd ? 'velox-accent-btn' : 'velox-surface'
                  }`}
                  style={rate === spd ? undefined : { color: 'var(--text-secondary)' }}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
