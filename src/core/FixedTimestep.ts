import {
  BOSS_KILL_SLOW_MO_DURATION_SEC,
  BOSS_KILL_SLOW_MO_SCALE,
  FIXED_DT,
  FIXED_DT_SEC,
  MAX_FRAME_DELTA_MS,
} from '../config/constants';

export class FixedTimestep {
  readonly fixedDtMs: number = FIXED_DT;
  hitStopRemainingMs = 0;
  accumulatorMs = 0;
  slowMoRemainingSec = 0;
  slowMoScale = 1;

  get isSlowMoActive(): boolean {
    return this.slowMoRemainingSec > 0;
  }

  triggerHitStop(durationMs: number): void {
    if (
      Number.isFinite(durationMs) &&
      durationMs > 0 &&
      durationMs > this.hitStopRemainingMs
    ) {
      this.hitStopRemainingMs = durationMs;
    }
  }

  triggerSlowMo(
    durationSec: number = BOSS_KILL_SLOW_MO_DURATION_SEC,
    scale: number = BOSS_KILL_SLOW_MO_SCALE,
  ): void {
    if (
      !Number.isFinite(durationSec) ||
      durationSec <= 0 ||
      !Number.isFinite(scale) ||
      scale <= 0 ||
      scale > 1
    ) {
      return;
    }
    this.slowMoScale = this.slowMoRemainingSec > 0 ? Math.min(this.slowMoScale, scale) : scale;
    this.slowMoRemainingSec = Math.max(this.slowMoRemainingSec, durationSec);
  }

  reset(): void {
    this.hitStopRemainingMs = 0;
    this.accumulatorMs = 0;
    this.slowMoRemainingSec = 0;
    this.slowMoScale = 1;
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

    let effectiveDeltaMs: number;
    if (this.slowMoRemainingSec > 0) {
      const clampedSec = clampedDelta * 0.001;
      if (clampedSec <= this.slowMoRemainingSec + 1e-9) {
        effectiveDeltaMs = clampedDelta * this.slowMoScale;
        this.slowMoRemainingSec -= clampedSec;
        if (this.slowMoRemainingSec <= 1e-9) {
          this.slowMoRemainingSec = 0;
          this.slowMoScale = 1;
        }
      } else {
        const slowPartMs = this.slowMoRemainingSec * 1000;
        const normalPartMs = clampedDelta - slowPartMs;
        effectiveDeltaMs = slowPartMs * this.slowMoScale + normalPartMs;
        this.slowMoRemainingSec = 0;
        this.slowMoScale = 1;
      }
    } else {
      effectiveDeltaMs = clampedDelta;
    }

    this.accumulatorMs += effectiveDeltaMs;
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
