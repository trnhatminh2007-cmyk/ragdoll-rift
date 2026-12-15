import { NET_BODY_COUNT, NET_POSE_FLOATS, wrapAngleRad } from './protocol';

export const INTERPOLATION_DELAY_MS = 50;
const RING_CAPACITY = 4;

interface SnapshotFrame {
  timestampMs: number;
  readonly pose: Float32Array;
}

export function lerpAngleRad(a: number, b: number, t: number): number {
  const diff = wrapAngleRad(b - a);
  return wrapAngleRad(a + diff * t);
}

/**
 * Zero-allocation ring buffer interpolator for Guest ragdoll rendering.
 * Keeps a 4-frame history and samples 50ms behind the latest snapshot so
 * 25Hz network updates render smoothly at 60 FPS.
 */
export class SnapshotInterpolator {
  private readonly frames: SnapshotFrame[];
  private count = 0;
  private head = 0;

  constructor() {
    this.frames = [];
    for (let i = 0; i < RING_CAPACITY; i++) {
      this.frames.push({
        timestampMs: 0,
        pose: new Float32Array(NET_POSE_FLOATS),
      });
    }
  }

  reset(): void {
    this.count = 0;
    this.head = 0;
  }

  get size(): number {
    return this.count;
  }

  push(timestampMs: number, pose42: Readonly<Float32Array>): void {
    if (this.count > 0) {
      const latestIdx = (this.head - 1 + RING_CAPACITY) % RING_CAPACITY;
      if (timestampMs < this.frames[latestIdx].timestampMs) {
        return;
      }
      if (timestampMs === this.frames[latestIdx].timestampMs) {
        this.frames[latestIdx].pose.set(pose42);
        return;
      }
    }

    const slot = this.frames[this.head];
    slot.timestampMs = timestampMs;
    slot.pose.set(pose42);
    this.head = (this.head + 1) % RING_CAPACITY;
    if (this.count < RING_CAPACITY) {
      this.count += 1;
    }
  }

  /**
   * Writes the interpolated 42-float pose for `renderNowMs - delayMs` into `outPose42`.
   * Returns false only if no snapshots have been received yet.
   */
  sample(
    renderNowMs: number,
    outPose42: Float32Array,
    delayMs: number = INTERPOLATION_DELAY_MS,
  ): boolean {
    if (this.count === 0) {
      return false;
    }
    if (this.count === 1) {
      const onlyIdx = (this.head - 1 + RING_CAPACITY) % RING_CAPACITY;
      outPose42.set(this.frames[onlyIdx].pose);
      return true;
    }

    const targetMs = renderNowMs - delayMs;
    const oldestStart = (this.head - this.count + RING_CAPACITY) % RING_CAPACITY;

    // Clamp to oldest if target precedes history.
    if (targetMs <= this.frames[oldestStart].timestampMs) {
      outPose42.set(this.frames[oldestStart].pose);
      return true;
    }

    const latestIdx = (this.head - 1 + RING_CAPACITY) % RING_CAPACITY;
    if (targetMs >= this.frames[latestIdx].timestampMs) {
      outPose42.set(this.frames[latestIdx].pose);
      return true;
    }

    for (let i = 0; i < this.count - 1; i++) {
      const idxA = (oldestStart + i) % RING_CAPACITY;
      const idxB = (oldestStart + i + 1) % RING_CAPACITY;
      const frameA = this.frames[idxA];
      const frameB = this.frames[idxB];
      if (targetMs >= frameA.timestampMs && targetMs <= frameB.timestampMs) {
        const span = frameB.timestampMs - frameA.timestampMs;
        const alpha = span > 0.001 ? (targetMs - frameA.timestampMs) / span : 1;
        this.lerpPose(frameA.pose, frameB.pose, alpha, outPose42);
        return true;
      }
    }

    outPose42.set(this.frames[latestIdx].pose);
    return true;
  }

  private lerpPose(
    a: Readonly<Float32Array>,
    b: Readonly<Float32Array>,
    t: number,
    out: Float32Array,
  ): void {
    const clampedT = t < 0 ? 0 : t > 1 ? 1 : t;
    for (let i = 0; i < NET_BODY_COUNT; i++) {
      const base = i * 3;
      out[base] = a[base] + (b[base] - a[base]) * clampedT;
      out[base + 1] = a[base + 1] + (b[base + 1] - a[base + 1]) * clampedT;
      out[base + 2] = lerpAngleRad(a[base + 2], b[base + 2], clampedT);
    }
  }
}
