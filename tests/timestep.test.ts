import { describe, expect, it, vi } from 'vitest';
import {
  BOSS_KILL_SLOW_MO_DURATION_SEC,
  BOSS_KILL_SLOW_MO_SCALE,
  FIXED_DT,
  FIXED_DT_SEC,
  MAX_FRAME_DELTA_MS,
} from '../src/config/constants';
import { FixedTimestep } from '../src/core/FixedTimestep';

describe('FixedTimestep (60Hz Accumulator & Accumulator-Safe Hit-Stop)', () => {
  it('uses FIXED_DT = 1000 / 60 and MAX_FRAME_DELTA_MS = 100', () => {
    const ts = new FixedTimestep();
    expect(ts.fixedDtMs).toBeCloseTo(1000 / 60, 10);
    expect(FIXED_DT).toBeCloseTo(1000 / 60, 10);
    expect(MAX_FRAME_DELTA_MS).toBe(100);
  });

  it('locks 144Hz (6.944ms) and 165Hz (6.06ms) render loops to ~60 physics steps/sec', () => {
    // 144Hz simulation over 1 second (144 frames * 6.944ms = 999.936ms)
    const ts144 = new FixedTimestep();
    let steps144 = 0;
    for (let i = 0; i < 144; i++) {
      steps144 += ts144.advance(6.944, (dtSec) => {
        expect(dtSec).toBeCloseTo(FIXED_DT_SEC, 10);
        return 0;
      });
    }
    expect(steps144).toBeGreaterThanOrEqual(59);
    expect(steps144).toBeLessThanOrEqual(60);

    // 165Hz simulation over 1 second (165 frames * 6.06ms = 999.9ms)
    const ts165 = new FixedTimestep();
    let steps165 = 0;
    for (let i = 0; i < 165; i++) {
      steps165 += ts165.advance(6.06, (dtSec) => {
        expect(dtSec).toBeCloseTo(FIXED_DT_SEC, 10);
        return 0;
      });
    }
    expect(steps165).toBeGreaterThanOrEqual(59);
    expect(steps165).toBeLessThanOrEqual(60);
  });

  it('clamps giant frame deltas (500ms) to MAX_FRAME_DELTA_MS (100ms -> at most 6 steps, never 30)', () => {
    const ts = new FixedTimestep();
    const onStep = vi.fn((_dtSec: number) => 0);

    const steps = ts.advance(500, onStep);

    expect(steps).toBeGreaterThanOrEqual(5);
    expect(steps).toBeLessThanOrEqual(6);
    expect(onStep).toHaveBeenCalledTimes(steps);
  });

  it('preserves accumulatorMs and returns 0 steps during 50ms hit-stop until freeze expires', () => {
    const ts = new FixedTimestep();
    const onStep = vi.fn((_dtSec: number) => 0);
    const onHitStopRender = vi.fn((_clampedDeltaMs: number) => {});

    // Seed a non-zero residual in accumulatorMs (< FIXED_DT)
    const preSteps = ts.advance(8.5, onStep);
    expect(preSteps).toBe(0);
    expect(ts.accumulatorMs).toBeCloseTo(8.5, 6);

    // Trigger 50ms hit-stop
    ts.triggerHitStop(50);
    expect(ts.hitStopRemainingMs).toBe(50);

    // Frame 1 during freeze (16.6667ms): 50 -> 33.3333ms
    expect(ts.advance(16.6667, onStep, onHitStopRender)).toBe(0);
    expect(ts.accumulatorMs).toBeCloseTo(8.5, 6);
    expect(ts.hitStopRemainingMs).toBeCloseTo(33.3333, 4);

    // Frame 2 during freeze (16.6667ms): 33.3333 -> 16.6666ms
    expect(ts.advance(16.6667, onStep, onHitStopRender)).toBe(0);
    expect(ts.accumulatorMs).toBeCloseTo(8.5, 6);
    expect(ts.hitStopRemainingMs).toBeCloseTo(16.6666, 4);

    // Frame 3 during freeze (16.6667ms): 16.6666 -> 0ms
    expect(ts.advance(16.6667, onStep, onHitStopRender)).toBe(0);
    expect(ts.accumulatorMs).toBeCloseTo(8.5, 6);
    expect(ts.hitStopRemainingMs).toBe(0);

    expect(onStep).not.toHaveBeenCalled();
    expect(onHitStopRender).toHaveBeenCalledTimes(3);
    expect(onHitStopRender).toHaveBeenCalledWith(16.6667);

    // Frame 4 after freeze expires: 8.5 + 16.6667 = 25.1667ms -> 1 physics step
    const resumedSteps = ts.advance(16.6667, onStep, onHitStopRender);
    expect(resumedSteps).toBe(1);
    expect(onStep).toHaveBeenCalledTimes(1);
    expect(ts.accumulatorMs).toBeCloseTo(8.5 + 16.6667 - FIXED_DT, 4);
  });

  it('activates hit-stop immediately when onFixedStep returns a positive hit-stop duration', () => {
    const ts = new FixedTimestep();
    let callCount = 0;

    // 40ms delta would normally run 2 steps; returning 50ms on step 1 schedules hit-stop,
    // then next advance call freezes cleanly without accumulating delta.
    const steps = ts.advance(20, () => {
      callCount += 1;
      return 50;
    });

    expect(steps).toBe(1);
    expect(callCount).toBe(1);
    expect(ts.hitStopRemainingMs).toBe(50);
    const savedAccumulator = ts.accumulatorMs;

    const frozenSteps = ts.advance(16.6667, () => {
      callCount += 1;
      return 0;
    });
    expect(frozenSteps).toBe(0);
    expect(callCount).toBe(1);
    expect(ts.accumulatorMs).toBe(savedAccumulator);

    ts.reset();
    expect(ts.hitStopRemainingMs).toBe(0);
    expect(ts.accumulatorMs).toBe(0);
  });

  it('guards against NaN deltas and non-finite hit-stop durations without poisoning accumulatorMs', () => {
    const ts = new FixedTimestep();
    const onStep = vi.fn((_dtSec: number) => 0);

    // Non-finite hit-stop durations (Infinity, NaN, negative) must not freeze physics
    ts.triggerHitStop(Infinity);
    expect(ts.hitStopRemainingMs).toBe(0);
    ts.triggerHitStop(NaN);
    expect(ts.hitStopRemainingMs).toBe(0);

    // NaN frame delta must return 0 steps and leave accumulatorMs finite (0)
    expect(ts.advance(NaN, onStep)).toBe(0);
    expect(Number.isFinite(ts.accumulatorMs)).toBe(true);
    expect(ts.accumulatorMs).toBe(0);

    // Subsequent valid 16.6667ms frame advances normally
    expect(ts.advance(16.6667, onStep)).toBe(1);
    expect(onStep).toHaveBeenCalledTimes(1);
    expect(Number.isFinite(ts.accumulatorMs)).toBe(true);
  });

  it('runs triggerSlowMo(0.3, 0.25) for 0.3s real time at 0.25x accumulator rate while passing FIXED_DT_SEC', () => {
    const ts = new FixedTimestep();
    const observedDts: number[] = [];

    expect(BOSS_KILL_SLOW_MO_DURATION_SEC).toBe(0.3);
    expect(BOSS_KILL_SLOW_MO_SCALE).toBe(0.25);

    ts.triggerSlowMo(0.3, 0.25);
    expect(ts.isSlowMoActive).toBe(true);
    expect(ts.slowMoRemainingSec).toBeCloseTo(0.3, 6);
    expect(ts.slowMoScale).toBeCloseTo(0.25, 6);

    // 18 frames * 16.666667ms = 300ms real time -> ~75ms scaled -> 4 fixed physics steps (not 18)
    let totalSteps = 0;
    for (let i = 0; i < 18; i++) {
      totalSteps += ts.advance(FIXED_DT, (dtSec) => {
        observedDts.push(dtSec);
        return 0;
      });
    }

    expect(totalSteps).toBe(4);
    expect(observedDts).toHaveLength(4);
    for (const dtSec of observedDts) {
      expect(dtSec).toBeCloseTo(FIXED_DT_SEC, 10);
    }
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoRemainingSec).toBe(0);
    expect(ts.slowMoScale).toBe(1);
  });

  it('pauses slow-mo countdown cleanly during Hit-Stop without eating slow-mo time and restores slowMoScale = 1 on boundary frame', () => {
    const ts = new FixedTimestep();
    const onStep = vi.fn((_dtSec: number) => 0);
    const onHitStopRender = vi.fn((_clampedDeltaMs: number) => {});

    ts.triggerHitStop(60);
    ts.triggerSlowMo(0.3, 0.25);

    // 3 frames * 20ms = 60ms real time consumed solely by Hit-Stop
    for (let i = 0; i < 3; i++) {
      expect(ts.advance(20, onStep, onHitStopRender)).toBe(0);
    }
    expect(onStep).not.toHaveBeenCalled();
    expect(onHitStopRender).toHaveBeenCalledTimes(3);
    expect(ts.hitStopRemainingMs).toBe(0);
    expect(ts.isSlowMoActive).toBe(true);
    expect(ts.slowMoRemainingSec).toBeCloseTo(0.3, 6);
    expect(ts.slowMoScale).toBeCloseTo(0.25, 6);

    // Advance 250ms in 50ms chunks -> 50ms remaining slow-mo
    for (let i = 0; i < 5; i++) {
      ts.advance(50, onStep);
    }
    expect(ts.isSlowMoActive).toBe(true);
    expect(ts.slowMoRemainingSec).toBeCloseTo(0.05, 6);

    // Boundary frame: 80ms frame = 50ms * 0.25 (12.5ms) + 30ms * 1.0 (30ms) = 42.5ms effective
    const accBeforeBoundary = ts.accumulatorMs;
    const stepsOnBoundary = ts.advance(80, onStep);
    const expectedEffectiveAfter = accBeforeBoundary + (50 * 0.25 + 30) - stepsOnBoundary * FIXED_DT;
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoRemainingSec).toBe(0);
    expect(ts.slowMoScale).toBe(1);
    expect(ts.accumulatorMs).toBeCloseTo(expectedEffectiveAfter, 4);
  });

  it('guards invalid triggerSlowMo arguments and clears slow-mo state on reset()', () => {
    const ts = new FixedTimestep();

    ts.triggerSlowMo(0, 0.25);
    ts.triggerSlowMo(-0.5, 0.25);
    ts.triggerSlowMo(NaN, 0.25);
    ts.triggerSlowMo(0.3, 0);
    ts.triggerSlowMo(0.3, -0.2);
    ts.triggerSlowMo(0.3, 1.5);
    ts.triggerSlowMo(0.3, Infinity);
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoRemainingSec).toBe(0);
    expect(ts.slowMoScale).toBe(1);

    ts.triggerSlowMo(0.3, 0.25);
    ts.triggerHitStop(40);
    ts.advance(10, () => 0);
    expect(ts.isSlowMoActive).toBe(true);

    ts.reset();
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoRemainingSec).toBe(0);
    expect(ts.slowMoScale).toBe(1);
    expect(ts.hitStopRemainingMs).toBe(0);
    expect(ts.accumulatorMs).toBe(0);
  });
});
