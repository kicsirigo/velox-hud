/** 2 km/h hysteresis band expressed in canonical m/s. */
export const OVERSPEED_HYSTERESIS_MS = 2 / 3.6;

/** Minimum interval between repeated overspeed audio chimes (ms). */
export const CHIME_COOLDOWN_MS = 4_000;

export interface SpeedAlertState {
  readonly isOverspeed: boolean;
  readonly lastChimeMs: number | null;
}

export interface SpeedAlertResult {
  readonly state: SpeedAlertState;
  readonly isOverspeed: boolean;
  readonly shouldChime: boolean;
}

export function createSpeedAlertState(): SpeedAlertState {
  return {
    isOverspeed: false,
    lastChimeMs: null,
  };
}

/**
 * Evaluates overspeed state with 2 km/h hysteresis and a 4000 ms chime cooldown.
 */
export function evaluateSpeedAlert(
  state: SpeedAlertState,
  speedMs: number,
  limitMs: number | null,
  nowMs: number,
  muted = false,
): SpeedAlertResult {
  if (
    limitMs === null ||
    !Number.isFinite(limitMs) ||
    limitMs <= 0 ||
    !Number.isFinite(speedMs) ||
    !Number.isFinite(nowMs)
  ) {
    const nextState: SpeedAlertState = {
      isOverspeed: false,
      lastChimeMs: state.lastChimeMs,
    };
    return {
      state: nextState,
      isOverspeed: false,
      shouldChime: false,
    };
  }

  let isOverspeed: boolean;
  if (!state.isOverspeed) {
    isOverspeed = speedMs >= limitMs;
  } else {
    const clearThreshold = Math.max(0, limitMs - OVERSPEED_HYSTERESIS_MS);
    isOverspeed = speedMs > clearThreshold;
  }

  const cooldownReady =
    state.lastChimeMs === null || nowMs - state.lastChimeMs >= CHIME_COOLDOWN_MS;
  const shouldChime = isOverspeed && !muted && cooldownReady;

  const nextState: SpeedAlertState = {
    isOverspeed,
    lastChimeMs: shouldChime ? nowMs : state.lastChimeMs,
  };

  return {
    state: nextState,
    isOverspeed,
    shouldChime,
  };
}
