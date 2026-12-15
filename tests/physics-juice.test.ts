import { describe, expect, it } from 'vitest';
import { Vec2 } from 'planck';
import {
  FIXED_DT_SEC,
  HIT_STOP_HEAVY_MS,
  HIT_STOP_LIGHT_MS,
  HIT_STOP_NORMAL_MS,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import {
  computeHitStopMs,
  computeKnockbackImpulse,
} from '../src/core/CombatResolver';
import { PhysicsWorld } from '../src/core/PhysicsWorld';

describe('Physics juice: mass-weighted knockback and hit-stop tiers', () => {
  it('scales knockback with weapon mass and swing speed', () => {
    const sword = computeKnockbackImpulse(0.65, 1.0, 6, false);
    const hammer = computeKnockbackImpulse(1.35, 1.8, 6, false);
    const spear = computeKnockbackImpulse(0.55, 0.95, 6, false);
    expect(hammer).toBeGreaterThan(sword);
    expect(sword).toBeGreaterThan(spear);

    const slowHammer = computeKnockbackImpulse(1.35, 1.8, 3, false);
    const fastHammer = computeKnockbackImpulse(1.35, 1.8, 9, false);
    expect(fastHammer).toBeGreaterThan(slowHammer);

    const chip = computeKnockbackImpulse(1.35, 1.8, 6, true);
    expect(chip).toBeLessThan(hammer);
  });

  it('tiers hit-stop by damage and weapon weight', () => {
    expect(computeHitStopMs(4, 0.65, false, false)).toBe(HIT_STOP_LIGHT_MS);
    expect(computeHitStopMs(12, 0.65, false, false)).toBe(HIT_STOP_NORMAL_MS);
    expect(computeHitStopMs(26, 0.65, false, false)).toBe(HIT_STOP_HEAVY_MS);
    expect(computeHitStopMs(12, 1.35, false, false)).toBe(HIT_STOP_HEAVY_MS);
    expect(computeHitStopMs(12, 0.65, true, false)).toBe(HIT_STOP_HEAVY_MS);
    expect(computeHitStopMs(12, 0.65, false, true)).toBe(120);
  });

  it('wall-slam adds chip damage and a wall_slam event when a launched duelist hits hard', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    p2.bodies.torso.setTransform(
      new Vec2(physics.activeMap.rightWallX - 0.1, 2.6),
      0,
    );
    p2.bodies.torso.setLinearVelocity(new Vec2(16, 0));
    p2.invulnTimerSec = 0;
    p2.slamWindowSec = 1.0;
    p2.slamCooldownSec = 0;

    let sawWallSlam = false;
    let cooldownAtHit = 0;
    for (let i = 0; i < 60; i++) {
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      for (let e = 0; e < out.hazardEventCount; e++) {
        if (out.hazardEvents[e].kind === 'wall_slam') {
          sawWallSlam = true;
          cooldownAtHit = Math.max(cooldownAtHit, p2.slamCooldownSec);
        }
      }
    }

    expect(sawWallSlam).toBe(true);
    expect(p2.hp).toBeLessThan(100);
    expect(cooldownAtHit).toBeGreaterThan(0);
  });

  it('does not slam without the post-hit window', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    p2.bodies.torso.setTransform(
      new Vec2(physics.activeMap.rightWallX - 0.1, 2.6),
      0,
    );
    p2.bodies.torso.setLinearVelocity(new Vec2(16, 0));
    p2.invulnTimerSec = 0;
    p2.slamWindowSec = 0;

    for (let i = 0; i < 60; i++) {
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(p2.hp).toBe(100);
  });
});
