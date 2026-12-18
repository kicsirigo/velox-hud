import { useEffect, useRef } from 'react';
import { Scaling } from 'lucide-react';
import { bearingToCardinal } from '../../core/geo/distance';
import type { CardinalSize, TelemetryLiveRefData } from '../../core/types';

export interface CompassDialProps {
  readonly headingDeg: number;
  readonly cumulativeHeadingDeg: number;
  readonly size: CardinalSize;
  readonly liveRef?: React.RefObject<TelemetryLiveRefData>;
  readonly onCycleSize: () => void;
}

const SIZE_CLASS: Record<CardinalSize, string> = {
  sm: 'text-base',
  md: 'text-xl',
  lg: 'text-3xl',
};

export function CompassDial({
  headingDeg,
  cumulativeHeadingDeg,
  size,
  liveRef,
  onCycleSize,
}: CompassDialProps) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const degreeTextRef = useRef<HTMLSpanElement | null>(null);
  const smoothedHeadingRef = useRef<number>(cumulativeHeadingDeg);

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

    const updateRing = (nowMs: number) => {
      const dtSec =
        lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 1 / 60;
      lastFrameMs = nowMs;

      const targetHeading = liveRef.current ? liveRef.current.cumulativeHeadingDeg : 0;

      if (prefersReduced) {
        smoothedHeadingRef.current = targetHeading;
      } else {
        const alpha = 1 - Math.exp(-16 * dtSec);
        smoothedHeadingRef.current += (targetHeading - smoothedHeadingRef.current) * alpha;
      }

      if (ringRef.current) {
        ringRef.current.style.transform = `rotate(${(-smoothedHeadingRef.current).toFixed(2)}deg)`;
      }
      if (degreeTextRef.current) {
        const deg = ((Math.round(smoothedHeadingRef.current) % 360) + 360) % 360;
        degreeTextRef.current.textContent = `${String(deg).padStart(3, '0')}°`;
      }

      rafId = window.requestAnimationFrame(updateRing);
    };

    rafId = window.requestAnimationFrame(updateRing);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveRef]);

  useEffect(() => {
    if (liveRef) {
      return;
    }
    smoothedHeadingRef.current = cumulativeHeadingDeg;
    if (ringRef.current) {
      ringRef.current.style.transform = `rotate(${(-cumulativeHeadingDeg).toFixed(1)}deg)`;
    }
  }, [liveRef, cumulativeHeadingDeg]);

  const normalizedHeading = ((Math.round(headingDeg) % 360) + 360) % 360;
  const cardinal = bearingToCardinal(normalizedHeading, 16);

  return (
    <div
      role="meter"
      aria-label="Compass heading"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={normalizedHeading}
      aria-valuetext={`${normalizedHeading} degrees ${cardinal}`}
      className="flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl p-3.5 sm:gap-4 velox-surface"
    >
      <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden">
        {/* Top Lubber Triangle */}
        <div
          className="absolute -top-1 left-1/2 z-10 -translate-x-1/2"
          aria-hidden="true"
        >
          <svg width="10" height="8" viewBox="0 0 10 8">
            <polygon points="5,8 0,0 10,0" fill="var(--color-accent)" />
          </svg>
        </div>

        {/* Continuous Shortest-Arc Rotating Rose */}
        <div
          ref={ringRef}
          className="h-full w-full"
          style={{
            ...(liveRef ? {} : { transform: `rotate(${(-cumulativeHeadingDeg).toFixed(1)}deg)` }),
            willChange: 'transform',
          }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 80 80" className="h-full w-full">
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="var(--bg-canvas)"
              stroke="var(--border-subtle)"
              strokeWidth="2"
            />
            <text x="40" y="15" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--status-alert)">N</text>
            <text x="66" y="43" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--text-secondary)">E</text>
            <text x="40" y="70" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--text-secondary)">S</text>
            <text x="14" y="43" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--text-secondary)">W</text>
          </svg>
        </div>

        <span
          ref={degreeTextRef}
          className="pointer-events-none absolute font-mono text-xs font-bold velox-tabular"
          style={{ color: 'var(--text-primary)' }}
        >
          {String(normalizedHeading).padStart(3, '0')}°
        </span>
      </div>

      <div className="flex flex-1 flex-col items-start">
        <span
          className="text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Heading
        </span>
        <span
          className={`font-black leading-tight tracking-tight velox-tabular ${SIZE_CLASS[size]}`}
          style={{ color: 'var(--color-accent)' }}
        >
          {cardinal}
        </span>
        <span className="text-xs velox-tabular" style={{ color: 'var(--text-secondary)' }}>
          {normalizedHeading}° True
        </span>
      </div>

      <button
        type="button"
        onClick={onCycleSize}
        aria-label={`Resize compass cardinal display (current ${size})`}
        className="velox-touch-target inline-flex items-center justify-center rounded-xl velox-elevated"
        style={{ color: 'var(--text-secondary)' }}
      >
        <Scaling size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
