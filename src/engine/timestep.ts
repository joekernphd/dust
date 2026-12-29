export const TARGET_TPS = 60;
export const FIXED_STEP_MS = 1000 / TARGET_TPS;
export const MAX_STEPS_PER_FRAME = 5;

export interface FixedTimestepState {
  lastTimestamp: number | null;
  accumulatorMs: number;
}

export function createFixedTimestep(): FixedTimestepState {
  return {
    lastTimestamp: null,
    // Half-step phase offset prevents 0/2 micro-stutter from tiny 60 Hz frame jitter
    accumulatorMs: FIXED_STEP_MS * 0.5,
  };
}

/**
 * Advances a 60 TPS fixed-timestep accumulator for one requestAnimationFrame.
 * Clamps large frame gaps (e.g. tab backgrounding) to prevent catch-up bursts.
 */
export function advanceFixedTimestep(
  state: FixedTimestepState,
  nowMs: number
): { steps: number; dtMs: number } {
  if (state.lastTimestamp === null) {
    state.lastTimestamp = nowMs;
    return { steps: 1, dtMs: FIXED_STEP_MS };
  }

  const rawDt = nowMs - state.lastTimestamp;
  state.lastTimestamp = nowMs;
  const maxDt = FIXED_STEP_MS * MAX_STEPS_PER_FRAME;
  const dtMs = rawDt > 0 ? Math.min(rawDt, maxDt) : 0;

  state.accumulatorMs += dtMs;

  let steps = 0;
  while (state.accumulatorMs >= FIXED_STEP_MS && steps < MAX_STEPS_PER_FRAME) {
    state.accumulatorMs -= FIXED_STEP_MS;
    steps++;
  }

  if (state.accumulatorMs >= FIXED_STEP_MS) {
    state.accumulatorMs %= FIXED_STEP_MS;
  }

  return { steps, dtMs };
}
