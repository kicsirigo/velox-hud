import { useEffect, useRef } from 'react';
import { Crosshair, RotateCcw } from 'lucide-react';
import type { ImuDynamics, TelemetryLiveRefData } from '../../core/types';

export interface GForceMeterProps {
  readonly imu: ImuDynamics;
  readonly liveRef?: React.RefObject<TelemetryLiveRefData>;
  readonly onCalibrate: () => void;
  readonly onResetPeak: () => void;
}

const MAX_G = 1.5;
const RADIUS_PX = 62;

export function GForceMeter({
  imu,
  liveRef,
  onCalibrate,
  onResetPeak,
}: GForceMeterProps) {
  const dotRef = useRef<HTMLDivElement | null>(null);
  const smoothedXRef = useRef(0);
  const smoothedYRef = useRef(0);

  useEffect(() => {
    if (!liveRef) {
      return undefined;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastFrameMs = 0;

    const updateDot = (nowMs: number) => {
      const dtSec =
        lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 1 / 60;
      lastFrameMs = nowMs;

      const latG = liveRef.current ? liveRef.current.lateralG : 0;
      const lonG = liveRef.current ? liveRef.current.longitudinalG : 0;

      const mag = Math.hypot(latG, lonG);
      const scale = mag > MAX_G ? MAX_G / mag : 1;
      const targetX = ((latG * scale) / MAX_G) * RADIUS_PX;
      const targetY = ((-lonG * scale) / MAX_G) * RADIUS_PX;

      if (prefersReduced) {
        smoothedXRef.current = targetX;
        smoothedYRef.current = targetY;
      } else {
        const alpha = 1 - Math.exp(-16 * dtSec);
        smoothedXRef.current += (targetX - smoothedXRef.current) * alpha;
        smoothedYRef.current += (targetY - smoothedYRef.current) * alpha;
      }

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${smoothedXRef.current.toFixed(1)}px, ${smoothedYRef.current.toFixed(1)}px, 0)`;
      }

      rafId = window.requestAnimationFrame(updateDot);
    };

    rafId = window.requestAnimationFrame(updateDot);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveRef]);

  useEffect(() => {
    if (liveRef) {
      return;
    }
    const mag = Math.hypot(imu.lateralG, imu.longitudinalG);
    const scale = mag > MAX_G ? MAX_G / mag : 1;
    const x = ((imu.lateralG * scale) / MAX_G) * RADIUS_PX;
    const y = ((-imu.longitudinalG * scale) / MAX_G) * RADIUS_PX;
    smoothedXRef.current = x;
    smoothedYRef.current = y;
    if (dotRef.current) {
      dotRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  }, [liveRef, imu.lateralG, imu.longitudinalG]);

  return (
    <div
      role="meter"
      aria-label="G-force meter"
      aria-valuemin={0}
      aria-valuemax={MAX_G}
      aria-valuenow={Number(Math.min(MAX_G, Math.max(0, imu.totalG)).toFixed(2))}
      aria-valuetext={`${imu.totalG.toFixed(2)} G`}
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl p-2.5 sm:p-3.5 velox-surface"
    >
      <div className="flex min-h-[48px] flex-nowrap items-center justify-between gap-1">
        <div className="min-w-0">
          <h3
            className="truncate text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            G-Force
          </h3>
          <div
            className="whitespace-nowrap text-base font-bold leading-tight velox-tabular sm:text-lg"
            style={{ color: 'var(--text-primary)' }}
          >
            {imu.totalG.toFixed(2)} G
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onCalibrate}
            aria-label="Zero calibrate G-force sensor"
            title="Zero Calibrate"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl velox-elevated sm:h-11 sm:w-11"
            style={{ color: imu.isCalibrated ? 'var(--status-lock)' : 'var(--text-primary)' }}
          >
            <Crosshair size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onResetPeak}
            aria-label="Reset peak G-force"
            title="Reset Peak G"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl velox-elevated sm:h-11 sm:w-11"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 2D Friction Circle */}
      <div className="relative mx-auto my-2 flex aspect-square w-full max-w-[150px] items-center justify-center overflow-hidden">
        <svg viewBox="0 0 150 150" className="h-full w-full" aria-hidden="true">
          {/* Crosshair */}
          <line x1="75" y1="10" x2="75" y2="140" stroke="var(--border-subtle)" strokeWidth="1" />
          <line x1="10" y1="75" x2="140" y2="75" stroke="var(--border-subtle)" strokeWidth="1" />
          {/* 0.5G, 1.0G, 1.5G Rings */}
          <circle cx="75" cy="75" r={RADIUS_PX * (0.5 / MAX_G)} fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
          <circle cx="75" cy="75" r={RADIUS_PX * (1.0 / MAX_G)} fill="none" stroke="var(--border-subtle)" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="75" cy="75" r={RADIUS_PX} fill="none" stroke="var(--gauge-tick)" strokeWidth="1.5" />
          <text x="78" y="55" fontSize="8" fill="var(--text-secondary)">0.5</text>
          <text x="78" y="34" fontSize="8" fill="var(--text-secondary)">1.0</text>
          <text x="78" y="16" fontSize="8" fill="var(--text-secondary)">1.5G</text>
        </svg>

        {/* GPU-composited Live G-Dot */}
        <div
          ref={dotRef}
          className="pointer-events-none absolute h-3.5 w-3.5 rounded-full shadow-md"
          style={{
            backgroundColor: 'var(--color-accent)',
            boxShadow: '0 0 10px var(--color-accent-glow)',
            willChange: 'transform',
          }}
          aria-hidden="true"
        />
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs velox-tabular">
        <div className="rounded-lg px-2 py-1.5 velox-elevated">
          <div style={{ color: 'var(--text-secondary)' }}>Peak</div>
          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {imu.peakTotalG.toFixed(2)} G
          </div>
        </div>
        <div className="rounded-lg px-2 py-1.5 velox-elevated">
          <div style={{ color: 'var(--text-secondary)' }}>Lat / Lon</div>
          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {imu.lateralG.toFixed(1)} / {imu.longitudinalG.toFixed(1)}
          </div>
        </div>
      </div>
    </div>
  );
}
