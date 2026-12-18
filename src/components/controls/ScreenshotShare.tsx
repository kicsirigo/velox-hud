import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { bearingToCardinal } from '../../core/geo/distance';
import {
  formatDistance,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type { AppSettings, TelemetrySnapshot } from '../../core/types';

export interface ScreenshotShareProps {
  readonly snapshot: TelemetrySnapshot;
  readonly settings: AppSettings;
}

function renderTelemetryCardToCanvas(
  snapshot: TelemetrySnapshot,
  settings: AppSettings,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return canvas;
  }

  const isDark = settings.theme === 'oled-dark';
  const bg = isDark ? '#000000' : '#F8FAFC';
  const surface = isDark ? '#0A0A0D' : '#FFFFFF';
  const border = isDark ? '#27272F' : '#CBD5E1';
  const primary = isDark ? '#F8FAFC' : '#09090B';
  const secondary = isDark ? '#A1A1AA' : '#475569';
  const accent =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() ||
        '#F59E0B'
      : '#F59E0B';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer frame
  ctx.fillStyle = surface;
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(36, 36, 1008, 568, 28);
  ctx.fill();
  ctx.stroke();

  // Brand header
  ctx.fillStyle = accent;
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('VELOXHUD', 72, 98);

  ctx.fillStyle = secondary;
  ctx.font = '500 20px monospace';
  const timestamp = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(snapshot.timestampMs));
  ctx.fillText(timestamp, 72, 130);

  // Primary Speed Readout
  const speedText = formatSpeed(snapshot.speedMs, settings.speedUnit, 0);
  const unitLabel = SPEED_UNIT_LABELS[settings.speedUnit].toUpperCase();
  ctx.fillStyle = primary;
  ctx.font = '900 180px sans-serif';
  ctx.fillText(speedText, 72, 345);

  ctx.fillStyle = accent;
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(unitLabel, 76, 400);

  // Right-side telemetry grid
  const stats = [
    { label: 'TRIP DISTANCE', value: formatDistance(snapshot.tripDistanceMeters, settings.distanceUnit, 2) },
    { label: 'MAX SPEED', value: `${formatSpeed(snapshot.maxSpeedMs, settings.speedUnit, 0)} ${unitLabel}` },
    { label: 'HEADING', value: `${Math.round(snapshot.headingDeg)}° ${bearingToCardinal(snapshot.headingDeg, 8)}` },
    { label: 'PEAK G-FORCE', value: `${snapshot.imu.peakTotalG.toFixed(2)} G` },
  ];

  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 540 + col * 240;
    const y = 170 + row * 165;

    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, 220, 140, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = secondary;
    ctx.font = '600 16px sans-serif';
    ctx.fillText(stat.label, x + 20, y + 42);

    ctx.fillStyle = primary;
    ctx.font = 'bold 34px monospace';
    ctx.fillText(stat.value, x + 20, y + 102);
  });

  // Footer
  ctx.fillStyle = secondary;
  ctx.font = '500 18px sans-serif';
  ctx.fillText('Offline GPS Speedometer & Vehicle Telemetry · Zero Tracking', 72, 560);

  return canvas;
}

export function ScreenshotShare({ snapshot, settings }: ScreenshotShareProps) {
  const [shared, setShared] = useState(false);

  const handleShare = async () => {
    const canvas = renderTelemetryCardToCanvas(snapshot, settings);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );

    if (!blob) {
      return;
    }

    const file = new File([blob], `velox-hud-${Date.now()}.png`, { type: 'image/png' });

    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: 'VeloxHUD Telemetry Snapshot',
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
      setShared(true);
      window.setTimeout(() => setShared(false), 1800);
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      aria-label="Capture and share telemetry snapshot"
      className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
      style={{ color: shared ? 'var(--status-lock)' : 'var(--text-primary)' }}
    >
      {shared ? (
        <Check size={18} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Share2 size={18} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
