export interface OledOffset {
  readonly x: number;
  readonly y: number;
}

/**
 * Deterministic 16-step closed-loop pixel shift path within [-4px, +4px]
 * to mitigate OLED burn-in on static cockpit elements.
 */
export const OLED_SHIFT_PATH: readonly OledOffset[] = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 2 },
  { x: 4, y: 4 },
  { x: 2, y: 4 },
  { x: 0, y: 4 },
  { x: -2, y: 4 },
  { x: -4, y: 4 },
  { x: -4, y: 2 },
  { x: -4, y: 0 },
  { x: -4, y: -2 },
  { x: -4, y: -4 },
  { x: -2, y: -4 },
  { x: 0, y: -4 },
  { x: 2, y: -2 },
] as const;

const ZERO_OFFSET: OledOffset = { x: 0, y: 0 };

/**
 * Returns the pixel shift offset for the given step index, or `{ x: 0, y: 0 }` when disabled.
 */
export function getOledShiftOffset(stepIndex: number, enabled: boolean): OledOffset {
  if (!enabled || !Number.isFinite(stepIndex)) {
    return ZERO_OFFSET;
  }
  const len = OLED_SHIFT_PATH.length;
  const idx = ((Math.trunc(stepIndex) % len) + len) % len;
  return OLED_SHIFT_PATH[idx] ?? ZERO_OFFSET;
}
