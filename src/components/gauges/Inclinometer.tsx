import { useEffect, useRef } from 'react';
import { Crosshair } from 'lucide-react';
import type { ImuDynamics, TelemetryLiveRefData } from '../../core/types';

export interface InclinometerProps {
  readonly imu: ImuDynamics;
  readonly liveRef?: React.RefObject<TelemetryLiveRefData>;
  readonly onCalibrate: () => void;
}

export function Inclinometer({ imu, liveRef, onCalibrate }: InclinometerProps) {
  const horizonRef = useRef<HTMLDivElement | null>(null);
  const smoothedRollRef = useRef(imu.rollDeg);
  const smoothedPitchRef = useRef(imu.pitchDeg);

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

    const updateHorizon = (nowMs: number) => {
      const dtSec =
        lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 1 / 60;
      lastFrameMs = nowMs;

      const targetRoll = liveRef.current ? liveRef.current.rollDeg : 0;
      const targetPitch = liveRef.current ? liveRef.current.pitchDeg : 0;

      if (prefersReduced) {
        smoothedRollRef.current = targetRoll;
        smoothedPitchRef.current = targetPitch;
      } else {
        const alpha = 1 - Math.exp(-12 * dtSec);
        smoothedRollRef.current += (targetRoll - smoothedRollRef.current) * alpha;
        smoothedPitchRef.current += (targetPitch - smoothedPitchRef.current) * alpha;
      }

      const clampedRoll = Math.max(-45, Math.min(45, smoothedRollRef.current));
      const clampedPitchPx = Math.max(-28, Math.min(28, smoothedPitchRef.current * 1.1));

      if (horizonRef.current) {
        horizonRef.current.style.transform = `translate3d(0, ${clampedPitchPx.toFixed(1)}px, 0) rotate(${(-clampedRoll).toFixed(1)}deg)`;
      }

      rafId = window.requestAnimationFrame(updateHorizon);
    };

    rafId = window.requestAnimationFrame(updateHorizon);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveRef]);

  useEffect(() => {
    if (liveRef) {
      return;
    }
    smoothedRollRef.current = imu.rollDeg;
    smoothedPitchRef.current = imu.pitchDeg;
    const clampedRoll = Math.max(-45, Math.min(45, imu.rollDeg));
    const clampedPitchPx = Math.max(-28, Math.min(28, imu.pitchDeg * 1.1));
    if (horizonRef.current) {
      horizonRef.current.style.transform = `translate3d(0, ${clampedPitchPx.toFixed(1)}px, 0) rotate(${(-clampedRoll).toFixed(1)}deg)`;
    }
  }, [liveRef, imu.rollDeg, imu.pitchDeg]);

  return (
    <div
      role="meter"
      aria-label="Roll and pitch inclinometer"
      aria-valuemin={-45}
      aria-valuemax={45}
      aria-valuenow={Math.round(Math.max(-45, Math.min(45, imu.rollDeg)))}
      aria-valuetext={`Roll ${imu.rollDeg.toFixed(1)} degrees, Pitch ${imu.pitchDeg.toFixed(1)} degrees`}
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl p-2.5 sm:p-3.5 velox-surface"
    >
      <div className="flex min-h-[48px] flex-nowrap items-center justify-between gap-1">
        <div className="min-w-0">
          <h3
            className="truncate text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Inclinometer
          </h3>
          <div
            className="whitespace-nowrap text-base font-bold leading-tight velox-tabular sm:text-lg"
            style={{ color: 'var(--text-primary)' }}
          >
            {imu.rollDeg >= 0 ? '+' : ''}
            {imu.rollDeg.toFixed(1)}°
          </div>
        </div>
        <button
          type="button"
          onClick={onCalibrate}
          aria-label="Tare inclinometer level"
          title="Tare Level"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl velox-elevated sm:h-11 sm:w-11"
          style={{ color: imu.isCalibrated ? 'var(--status-lock)' : 'var(--text-primary)' }}
        >
          <Crosshair size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Artificial Horizon + Vehicle Silhouette */}
      <div
        className="relative mx-auto my-2 flex aspect-square w-full max-w-[150px] items-center justify-center overflow-hidden rounded-full border"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
        aria-hidden="true"
      >
        <div
          ref={horizonRef}
          className="absolute inset-0 flex items-center justify-center"
          style={{ willChange: 'transform' }}
        >
          <div className="h-[220px] w-[220px] flex flex-col">
            <div className="flex-1" style={{ backgroundColor: 'transparent' }} />
            <div
              className="h-0.5 w-full"
              style={{ backgroundColor: 'var(--color-accent)' }}
            />
            <div
              className="flex-1"
              style={{ backgroundColor: 'var(--color-accent-glow)' }}
            />
          </div>
        </div>

        {/* Fixed Rear Vehicle Silhouette */}
        <svg viewBox="0 0 100 100" className="relative z-10 h-20 w-20">
          <path
            d="M25 60 L30 42 Q32 36 38 36 L62 36 Q68 36 70 42 L75 60 Z"
            fill="none"
            stroke="var(--text-primary)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <rect x="27" y="60" width="10" height="8" rx="2" fill="var(--text-primary)" />
          <rect x="63" y="60" width="10" height="8" rx="2" fill="var(--text-primary)" />
          <line x1="12" y1="50" x2="22" y2="50" stroke="var(--color-accent)" strokeWidth="2" />
          <line x1="78" y1="50" x2="88" y2="50" stroke="var(--color-accent)" strokeWidth="2" />
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs velox-tabular">
        <div className="rounded-lg px-2 py-1.5 velox-elevated">
          <div style={{ color: 'var(--text-secondary)' }}>Roll</div>
          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {imu.rollDeg.toFixed(1)}°
          </div>
        </div>
        <div className="rounded-lg px-2 py-1.5 velox-elevated">
          <div style={{ color: 'var(--text-secondary)' }}>Pitch</div>
          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {imu.pitchDeg.toFixed(1)}°
          </div>
        </div>
      </div>
    </div>
  );
}
