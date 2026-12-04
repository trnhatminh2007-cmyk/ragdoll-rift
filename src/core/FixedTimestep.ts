import { FIXED_DT, FIXED_DT_SEC, MAX_FRAME_DELTA_MS } from '../config/constants';

export class FixedTimestep {
  readonly fixedDtMs: number = FIXED_DT;
  hitStopRemainingMs = 0;
  accumulatorMs = 0;

  triggerHitStop(durationMs: number): void {
    if (
      Number.isFinite(durationMs) &&
      durationMs > 0 &&
      durationMs > this.hitStopRemainingMs
    ) {
      this.hitStopRemainingMs = durationMs;
    }
  }

  reset(): void {
    this.hitStopRemainingMs = 0;
    this.accumulatorMs = 0;
  }

  advance(
    rawDeltaMs: number,
    onFixedStep: (dtSec: number) => number,
    onHitStopRender?: (clampedDeltaMs: number) => void,
  ): number {
    const safeDelta = Number.isFinite(rawDeltaMs) ? rawDeltaMs : 0;
    const clampedDelta = Math.min(Math.max(safeDelta, 0), MAX_FRAME_DELTA_MS);

    if (this.hitStopRemainingMs > 0) {
      this.hitStopRemainingMs = Math.max(0, this.hitStopRemainingMs - clampedDelta);
      if (onHitStopRender !== undefined) {
        onHitStopRender(clampedDelta);
      }
      return 0;
    }

    this.accumulatorMs += clampedDelta;
    let steps = 0;

    while (this.accumulatorMs >= this.fixedDtMs) {
      const triggeredMs = onFixedStep(FIXED_DT_SEC);
      if (Number.isFinite(triggeredMs) && triggeredMs > 0) {
        this.triggerHitStop(triggeredMs);
      }
      this.accumulatorMs -= this.fixedDtMs;
      steps += 1;
    }

    return steps;
  }
}
