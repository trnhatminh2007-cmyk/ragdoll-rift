import { describe, expect, it } from 'vitest';
import { NET_POSE_FLOATS } from '../src/net/protocol';
import {
  lerpAngleRad,
  SnapshotInterpolator,
} from '../src/net/SnapshotInterpolator';

describe('SnapshotInterpolator', () => {
  it('wraps shortest-arc angles cleanly across +-PI', () => {
    const a = Math.PI - 0.1;
    const b = -Math.PI + 0.1;
    const mid = lerpAngleRad(a, b, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.01);
  });

  it('interpolates positions and handles edge clamping + ring wraparound', () => {
    const interp = new SnapshotInterpolator();
    const out = new Float32Array(NET_POSE_FLOATS);
    expect(interp.sample(100, out)).toBe(false);

    const p0 = new Float32Array(NET_POSE_FLOATS);
    const p1 = new Float32Array(NET_POSE_FLOATS);
    const p2 = new Float32Array(NET_POSE_FLOATS);
    p0[0] = 4.0;
    p0[1] = 2.0;
    p1[0] = 8.0;
    p1[1] = 6.0;
    p2[0] = 12.0;
    p2[1] = 10.0;

    interp.push(100, p0);
    expect(interp.sample(100, out, 50)).toBe(true);
    expect(out[0]).toBeCloseTo(4.0, 4);

    interp.push(200, p1);
    // renderNowMs = 200, delay = 50 -> targetMs = 150 (midpoint between 100 and 200)
    expect(interp.sample(200, out, 50)).toBe(true);
    expect(out[0]).toBeCloseTo(6.0, 4);
    expect(out[1]).toBeCloseTo(4.0, 4);

    // Clamp to oldest when target precedes history
    expect(interp.sample(110, out, 50)).toBe(true);
    expect(out[0]).toBeCloseTo(4.0, 4);

    // Ring wraparound (> 4 pushes)
    interp.push(300, p2);
    interp.push(400, p2);
    interp.push(500, p2);
    expect(interp.size).toBe(4);
    expect(interp.sample(600, out, 50)).toBe(true);
    expect(out[0]).toBeCloseTo(12.0, 4);
  });
});
