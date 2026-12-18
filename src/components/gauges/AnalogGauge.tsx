import { useEffect, useMemo, useRef } from 'react';
import {
  convertSpeed,
  formatSpeed,
  SPEED_UNIT_LABELS,
} from '../../core/telemetry/units';
import type {
  DialFace,
  DistanceUnit,
  FontMode,
  NeedleStyle,
  SpeedScale,
  SpeedUnit,
  TelemetryLiveRefData,
} from '../../core/types';
import { RollingOdometer } from './RollingOdometer';

export interface AnalogGaugeProps {
  readonly speedMs: number;
  readonly speedUnit: SpeedUnit;
  readonly speedScale: SpeedScale;
  readonly dialFace: DialFace;
  readonly needleStyle: NeedleStyle;
  readonly fontMode?: FontMode;
  readonly speedLimitMs?: number | null;
  readonly isOverspeed?: boolean;
  readonly showRollingOdometer?: boolean;
  readonly odometerMeters?: number;
  readonly distanceUnit?: DistanceUnit;
  readonly liveRef?: React.RefObject<TelemetryLiveRefData>;
}

const START_ANGLE = -135;
const SWEEP_ANGLE = 270;
const CX = 160;
const CY = 160;

interface TickSpec {
  readonly majorStep: number;
  readonly minorStep: number;
}

const SCALE_TICKS: Record<SpeedScale, TickSpec> = {
  40: { majorStep: 5, minorStep: 2.5 },
  120: { majorStep: 20, minorStep: 5 },
  220: { majorStep: 20, minorStep: 10 },
  320: { majorStep: 40, minorStep: 10 },
  450: { majorStep: 50, minorStep: 25 },
};

function valueToAngle(value: number, maxScale: number): number {
  const ratio = Math.max(0, Math.min(1, value / maxScale));
  return START_ANGLE + ratio * SWEEP_ANGLE;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, radius, endDeg);
  const end = polarToCartesian(cx, cy, radius, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function AnalogGauge({
  speedMs,
  speedUnit,
  speedScale,
  dialFace,
  needleStyle,
  fontMode = 'sans',
  speedLimitMs = null,
  isOverspeed = false,
  showRollingOdometer = true,
  odometerMeters = 0,
  distanceUnit = 'km',
  liveRef,
}: AnalogGaugeProps) {
  const needleWrapperRef = useRef<HTMLDivElement | null>(null);
  const smoothedAngleRef = useRef<number>(
    valueToAngle(convertSpeed(speedMs, speedUnit), speedScale),
  );

  const displaySpeed = convertSpeed(speedMs, speedUnit);
  const roundedSpeed = Math.round(displaySpeed);
  const speedText = formatSpeed(speedMs, speedUnit, 0);
  const unitLabel = SPEED_UNIT_LABELS[speedUnit];

  const limitDisplay =
    speedLimitMs !== null && Number.isFinite(speedLimitMs) && speedLimitMs > 0
      ? convertSpeed(speedLimitMs, speedUnit)
      : null;

  const ticks = useMemo(() => {
    const spec = SCALE_TICKS[speedScale];
    const items: {
      readonly value: number;
      readonly angle: number;
      readonly isMajor: boolean;
    }[] = [];

    const steps = Math.round(speedScale / spec.minorStep);
    for (let i = 0; i <= steps; i += 1) {
      const value = Number((i * spec.minorStep).toFixed(4));
      const isMajor = Math.abs(value % spec.majorStep) < 1e-4;
      if (dialFace === 'minimal' && !isMajor) {
        continue;
      }
      items.push({
        value,
        angle: valueToAngle(value, speedScale),
        isMajor,
      });
    }
    return items;
  }, [speedScale, dialFace]);

  // Continuous 60/120fps rAF loop mutating GPU transform on the needle wrapper div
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

    const updateNeedle = (nowMs: number) => {
      const dtSec =
        lastFrameMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 1 / 60;
      lastFrameMs = nowMs;

      const currentSpeedMs = liveRef.current ? liveRef.current.speedMs : 0;
      const converted = convertSpeed(currentSpeedMs, speedUnit);
      const targetAngle = valueToAngle(converted, speedScale);

      if (prefersReduced) {
        smoothedAngleRef.current = targetAngle;
      } else {
        const alpha = 1 - Math.exp(-14 * dtSec);
        smoothedAngleRef.current += (targetAngle - smoothedAngleRef.current) * alpha;
      }

      if (needleWrapperRef.current) {
        needleWrapperRef.current.style.transform = `rotate(${smoothedAngleRef.current.toFixed(2)}deg)`;
      }

      rafId = window.requestAnimationFrame(updateNeedle);
    };

    rafId = window.requestAnimationFrame(updateNeedle);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveRef, speedUnit, speedScale]);

  // Static prop fallback when liveRef is not provided
  useEffect(() => {
    if (liveRef) {
      return;
    }
    const targetAngle = valueToAngle(convertSpeed(speedMs, speedUnit), speedScale);
    smoothedAngleRef.current = targetAngle;
    if (needleWrapperRef.current) {
      needleWrapperRef.current.style.transform = `rotate(${targetAngle.toFixed(2)}deg)`;
    }
  }, [liveRef, speedMs, speedUnit, speedScale]);

  const initialAngle = valueToAngle(displaySpeed, speedScale);
  const trackArc = useMemo(
    () => describeArc(CX, CY, 134, START_ANGLE, START_ANGLE + SWEEP_ANGLE),
    [],
  );
  const redlineArc = useMemo(
    () => describeArc(CX, CY, 134, START_ANGLE + SWEEP_ANGLE * 0.85, START_ANGLE + SWEEP_ANGLE),
    [],
  );

  const fontClass = fontMode === 'technical' ? 'velox-font-technical' : 'velox-font-sans';

  return (
    <div
      role="meter"
      aria-label="Analog speedometer"
      aria-valuemin={0}
      aria-valuemax={speedScale}
      aria-valuenow={Math.min(speedScale, Math.max(0, roundedSpeed))}
      aria-valuetext={`${speedText} ${unitLabel}`}
      data-dial-face={dialFace}
      data-needle-style={needleStyle}
      data-speed-scale={speedScale}
      className="velox-analog-gauge relative mx-auto flex h-full max-h-full w-auto max-w-full aspect-square select-none items-center justify-center overflow-hidden"
    >
      {/* Static Dial Face SVG */}
      <svg
        viewBox="0 0 320 320"
        className="h-full w-full"
        aria-hidden="true"
      >
        {/* Outer bezel */}
        <circle
          cx={CX}
          cy={CY}
          r={154}
          fill="var(--gauge-face-bg)"
          stroke={isOverspeed ? 'var(--status-alert)' : 'var(--gauge-bezel)'}
          strokeWidth={dialFace === 'chrono' ? 3 : 2}
        />

        {dialFace === 'chrono' && (
          <circle
            cx={CX}
            cy={CY}
            r={146}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={1}
            opacity={0.7}
          />
        )}

        {/* Base Arc Track */}
        <path
          d={trackArc}
          fill="none"
          stroke="var(--gauge-track)"
          strokeWidth={dialFace === 'motorsport' ? 12 : 4}
          strokeLinecap="round"
        />

        {/* Motorsport Redline Zone */}
        {dialFace === 'motorsport' && (
          <path
            d={redlineArc}
            fill="none"
            stroke="var(--status-alert)"
            strokeWidth={12}
            strokeLinecap="round"
            opacity={0.85}
          />
        )}

        {/* Speed Limit Marker */}
        {limitDisplay !== null && limitDisplay <= speedScale && (() => {
          const limitAngle = valueToAngle(limitDisplay, speedScale);
          const outer = polarToCartesian(CX, CY, 146, limitAngle);
          const inner = polarToCartesian(CX, CY, 124, limitAngle);
          return (
            <line
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke="var(--status-alert)"
              strokeWidth={3.5}
              strokeLinecap="round"
            />
          );
        })()}

        {/* Ticks & Numeric Scale Labels */}
        {ticks.map((tick) => {
          const outerR = dialFace === 'motorsport' ? 124 : 138;
          const innerR = tick.isMajor ? outerR - 14 : outerR - 7;
          const p1 = polarToCartesian(CX, CY, innerR, tick.angle);
          const p2 = polarToCartesian(CX, CY, outerR, tick.angle);
          const labelPt = polarToCartesian(CX, CY, outerR - 27, tick.angle);
          const isRedline = tick.value >= speedScale * 0.85;

          return (
            <g key={tick.value}>
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={
                  isRedline && dialFace !== 'minimal'
                    ? 'var(--status-alert)'
                    : tick.isMajor
                      ? 'var(--gauge-tick-major)'
                      : 'var(--gauge-tick)'
                }
                strokeWidth={tick.isMajor ? 2.4 : 1.2}
                strokeLinecap="round"
              />
              {tick.isMajor && (
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={isRedline && dialFace === 'motorsport' ? 'var(--status-alert)' : 'var(--text-secondary)'}
                  fontSize={speedScale >= 320 ? 11 : 12}
                  fontWeight={600}
                  className="velox-tabular"
                  data-testid={`scale-tick-${tick.value}`}
                >
                  {tick.value}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* GPU-Accelerated Needle Wrapper Div */}
      <div
        ref={needleWrapperRef}
        data-testid="analog-needle-wrapper"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        style={{
          ...(liveRef ? {} : { transform: `rotate(${initialAngle.toFixed(2)}deg)` }),
          willChange: 'transform',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 320 320" className="h-full w-full">
          {needleStyle === 'blade' && (
            <g>
              <polygon
                points="160,36 164.5,162 160,182 155.5,162"
                fill={isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)'}
              />
              <circle cx={CX} cy={CY} r={10} fill="var(--bg-elevated)" stroke="var(--color-accent)" strokeWidth={2.5} />
            </g>
          )}
          {needleStyle === 'neon' && (
            <g>
              <line
                x1={CX}
                y1={CY + 16}
                x2={CX}
                y2={34}
                stroke={isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)'}
                strokeWidth={4}
                strokeLinecap="round"
              />
              <line
                x1={CX}
                y1={CY + 12}
                x2={CX}
                y2={42}
                stroke="#FFFFFF"
                strokeWidth={1.2}
                strokeLinecap="round"
                opacity={0.75}
              />
              <circle cx={CX} cy={CY} r={8} fill={isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)'} />
            </g>
          )}
          {needleStyle === 'halo' && (
            <g>
              <polygon
                points="160,22 168,42 152,42"
                fill={isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)'}
              />
              <circle
                cx={CX}
                cy={CY}
                r={52}
                fill="none"
                stroke={isOverspeed ? 'var(--status-alert)' : 'var(--color-accent)'}
                strokeWidth={2}
                opacity={0.45}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Center Digital Readout & Optional Rolling Odometer */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-[7%]">
        <div
          className={`text-[clamp(1.35rem,11cqmin,2.25rem)] font-extrabold leading-none tracking-tight velox-tabular ${fontClass}`}
          style={{
            color: isOverspeed ? 'var(--status-alert)' : 'var(--text-primary)',
          }}
        >
          {speedText}
        </div>
        <div
          className="mt-0.5 text-[clamp(9px,3.5cqmin,11px)] font-semibold uppercase tracking-widest"
          style={{ color: 'var(--text-secondary)' }}
        >
          {unitLabel}
        </div>
        {showRollingOdometer && (
          <div className="mt-1 velox-gauge-odo">
            <RollingOdometer meters={odometerMeters} unit={distanceUnit} />
          </div>
        )}
      </div>
    </div>
  );
}
