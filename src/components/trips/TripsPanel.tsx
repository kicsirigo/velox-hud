import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileUp,
  MapPin,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { serializeTripToGpx } from '../../core/gpx/gpxSerializer';
import { formatDistance, formatSpeed, SPEED_UNIT_LABELS } from '../../core/telemetry/units';
import type { DistanceUnit, ParkingSpot, SpeedUnit, TrackPoint, TripRecord } from '../../core/types';
import { ConfirmDialog } from '../common/ConfirmDialog';

export interface TripsPanelProps {
  readonly trips: readonly TripRecord[];
  readonly parkingSpot: ParkingSpot | null;
  readonly speedUnit: SpeedUnit;
  readonly distanceUnit: DistanceUnit;
  readonly onReplayTrip: (trip: TripRecord) => Promise<void>;
  readonly onDeleteTrip: (tripId: string) => Promise<void>;
  readonly onGetTripPoints: (tripId: string) => Promise<TrackPoint[]>;
  readonly onImportGpx: (xml: string) => Promise<TripRecord>;
  readonly onExportBackup: () => Promise<string>;
  readonly onRestoreBackup: (rawJson: string) => Promise<void>;
  readonly onClearParking: () => Promise<void>;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatTripDate(timestampMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestampMs));
}

function formatDurationShort(durationMs: number): string {
  const totalMin = Math.max(0, Math.round(durationMs / 60_000));
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function TripsPanel({
  trips,
  parkingSpot,
  speedUnit,
  distanceUnit,
  onReplayTrip,
  onDeleteTrip,
  onGetTripPoints,
  onImportGpx,
  onExportBackup,
  onRestoreBackup,
  onClearParking,
}: TripsPanelProps) {
  const gpxInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingDelete, setPendingDelete] = useState<TripRecord | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    readonly type: 'error' | 'success';
    readonly text: string;
  } | null>(null);

  const handleExportGpx = async (trip: TripRecord) => {
    try {
      const points = await onGetTripPoints(trip.id);
      const xml = serializeTripToGpx(trip, points);
      const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || 'trip';
      downloadTextFile(`${safeName}.gpx`, xml, 'application/gpx+xml');
      setStatusMessage({ type: 'success', text: `Exported "${trip.name}" as GPX 1.1.` });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'GPX export failed.',
      });
    }
  };

  const handleImportGpxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      const imported = await onImportGpx(text);
      setStatusMessage({
        type: 'success',
        text: `Imported GPX trip "${imported.name}" (${imported.pointCount} points).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid GPX file.',
      });
    }
  };

  const handleExportBackup = async () => {
    try {
      const json = await onExportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(`velox-hud-backup-${stamp}.json`, json, 'application/json');
      setStatusMessage({ type: 'success', text: 'Backup exported to JSON.' });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup export failed.',
      });
    }
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      await onRestoreBackup(text);
      setStatusMessage({ type: 'success', text: 'Backup restored successfully.' });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup restore failed.',
      });
    }
  };

  const unitLabel = SPEED_UNIT_LABELS[speedUnit];

  return (
    <div className="flex w-full min-w-0 flex-col gap-3.5">
      {/* Status / Error Banner */}
      {statusMessage && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium velox-elevated"
          style={{
            color:
              statusMessage.type === 'error'
                ? 'var(--status-alert)'
                : 'var(--status-lock)',
          }}
        >
          {statusMessage.type === 'error' ? (
            <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          ) : (
            <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* GPX & Backup Toolbar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => gpxInputRef.current?.click()}
          aria-label="Import GPX file"
          className="velox-touch-target inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold sm:px-3 velox-surface"
          style={{ color: 'var(--text-primary)' }}
        >
          <FileUp size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="truncate">Import GPX</span>
        </button>

        <button
          type="button"
          onClick={() => void handleExportBackup()}
          aria-label="Export full JSON backup"
          className="velox-touch-target inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold sm:px-3 velox-surface"
          style={{ color: 'var(--text-primary)' }}
        >
          <DatabaseBackup size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="truncate">Backup</span>
        </button>

        <button
          type="button"
          onClick={() => backupInputRef.current?.click()}
          aria-label="Restore JSON backup"
          className="velox-touch-target inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold sm:px-3 velox-surface"
          style={{ color: 'var(--text-primary)' }}
        >
          <Upload size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span className="truncate">Restore</span>
        </button>

        <input
          ref={gpxInputRef}
          type="file"
          accept=".gpx,application/gpx+xml,application/xml,text/xml"
          onChange={(e) => void handleImportGpxFile(e)}
          className="hidden"
          aria-hidden="true"
        />
        <input
          ref={backupInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleRestoreBackupFile(e)}
          className="hidden"
          aria-hidden="true"
        />
      </div>

      {/* Saved Parking Pin Card */}
      {parkingSpot && (
        <div className="flex items-center justify-between gap-3 rounded-2xl p-3.5 velox-surface">
          <div className="flex items-center gap-2.5">
            <MapPin size={18} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--status-lock)' }} />
            <div>
              <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Saved Parking Pin
              </div>
              <div className="font-mono text-xs velox-tabular" style={{ color: 'var(--text-secondary)' }}>
                {parkingSpot.latitude.toFixed(5)}, {parkingSpot.longitude.toFixed(5)} ·{' '}
                {formatTripDate(parkingSpot.savedAtMs)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onClearParking()}
            aria-label="Clear saved parking pin"
            className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
            style={{ color: 'var(--status-alert)' }}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Saved Trips List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Saved Trips ({trips.length})
          </h2>
        </div>

        {trips.length === 0 ? (
          <div
            className="rounded-2xl p-6 text-center text-sm velox-surface"
            style={{ color: 'var(--text-secondary)' }}
          >
            No saved journeys yet. Start recording or import a GPX 1.1 file to log your routes offline.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {trips.map((trip) => (
              <li
                key={trip.id}
                className="flex flex-col gap-2.5 rounded-2xl p-3.5 velox-surface"
              >
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {trip.name}
                    </h3>
                    <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {formatTripDate(trip.startedAtMs)} · {formatDurationShort(trip.durationMs)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void onReplayTrip(trip)}
                      aria-label={`Replay trip ${trip.name}`}
                      className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-accent-btn"
                    >
                      <Play size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportGpx(trip)}
                      aria-label={`Export ${trip.name} as GPX`}
                      className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(trip)}
                      aria-label={`Delete trip ${trip.name}`}
                      className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
                      style={{ color: 'var(--status-alert)' }}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs velox-tabular">
                  <div className="rounded-lg px-2.5 py-1.5 velox-elevated">
                    <div style={{ color: 'var(--text-secondary)' }}>Distance</div>
                    <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {formatDistance(trip.distanceMeters, distanceUnit, 2)}
                    </div>
                  </div>
                  <div className="rounded-lg px-2.5 py-1.5 velox-elevated">
                    <div style={{ color: 'var(--text-secondary)' }}>Max</div>
                    <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {formatSpeed(trip.maxSpeedMs, speedUnit, 0)} {unitLabel}
                    </div>
                  </div>
                  <div className="rounded-lg px-2.5 py-1.5 velox-elevated">
                    <div style={{ color: 'var(--text-secondary)' }}>Avg</div>
                    <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {formatSpeed(trip.movingAvgSpeedMs, speedUnit, 0)} {unitLabel}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete Saved Trip"
        message={
          pendingDelete
            ? `Permanently delete "${pendingDelete.name}" and its ${pendingDelete.pointCount} trackpoints?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            void onDeleteTrip(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
