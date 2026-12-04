import { describe, expect, it } from 'vitest';
import {
  COLLISION_CATEGORY,
  COLLISION_MASK,
  FIXED_DT_SEC,
  GRAVITY_Y,
  PIXELS_PER_METER,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { RAGDOLL_PART_NAMES, RagdollFighter } from '../src/core/RagdollFactory';

function normalizeAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function assertFighterFiniteAndIntact(fighter: RagdollFighter): void {
  const torsoPos = fighter.bodies.torso.getPosition();
  expect(Number.isFinite(torsoPos.x)).toBe(true);
  expect(Number.isFinite(torsoPos.y)).toBe(true);
  expect(Number.isFinite(fighter.bodies.torso.getAngle())).toBe(true);

  for (const part of RAGDOLL_PART_NAMES) {
    const body = fighter.bodies[part];
    const pos = body.getPosition();
    const angle = body.getAngle();
    expect(Number.isNaN(pos.x)).toBe(false);
    expect(Number.isNaN(pos.y)).toBe(false);
    expect(Number.isFinite(pos.x)).toBe(true);
    expect(Number.isFinite(pos.y)).toBe(true);
    expect(Number.isFinite(angle)).toBe(true);

    // Joint explosion check: limbs/head must remain within anatomical range of torso
    const dist = Math.hypot(pos.x - torsoPos.x, pos.y - torsoPos.y);
    expect(dist).toBeLessThan(2.5);
  }

  if (fighter.weaponBody !== null) {
    const wPos = fighter.weaponBody.getPosition();
    expect(Number.isFinite(wPos.x)).toBe(true);
    expect(Number.isFinite(wPos.y)).toBe(true);
    expect(Number.isFinite(fighter.weaponBody.getAngle())).toBe(true);
    const wDist = Math.hypot(wPos.x - torsoPos.x, wPos.y - torsoPos.y);
    expect(wDist).toBeLessThan(3.0);
  }
}

describe('PhysicsWorld & 6-Body Planck.js Ragdoll', () => {
  it('configures Y-up gravity (0, -10) and PIXELS_PER_METER = 40', () => {
    expect(PIXELS_PER_METER).toBe(40);
    expect(GRAVITY_Y).toBe(-10);

    const physics = new PhysicsWorld();
    const gravity = physics.world.getGravity();
    expect(gravity.x).toBe(0);
    expect(gravity.y).toBe(-10);
  });

  it('spawns 6-body player ragdoll + bullet weapon + 3 stationary dummies', () => {
    const physics = new PhysicsWorld();

    expect(RAGDOLL_PART_NAMES).toEqual([
      'head',
      'torso',
      'leftArm',
      'rightArm',
      'leftLeg',
      'rightLeg',
    ]);

    for (const part of RAGDOLL_PART_NAMES) {
      expect(physics.player.bodies[part]).toBeDefined();
    }
    expect(physics.player.weaponBody).not.toBeNull();
    expect(physics.player.weaponBody?.isBullet()).toBe(true);

    expect(physics.dummies).toHaveLength(3);
    for (const dummy of physics.dummies) {
      for (const part of RAGDOLL_PART_NAMES) {
        expect(dummy.bodies[part]).toBeDefined();
      }
      expect(dummy.weaponBody).toBeNull();
    }
  });

  it('assigns per-fighter negative groupIndex and WORLD/PLAYER/ENEMY/WEAPON collision bits so limbs never self-collide', () => {
    const physics = new PhysicsWorld();

    for (const fighter of physics.allFighters) {
      const expectedGroup = -fighter.fighterId;
      const expectedCategory = fighter.isPlayer
        ? COLLISION_CATEGORY.PLAYER
        : COLLISION_CATEGORY.ENEMY;
      const expectedMask = fighter.isPlayer
        ? COLLISION_MASK.PLAYER
        : COLLISION_MASK.ENEMY;

      for (const part of RAGDOLL_PART_NAMES) {
        const fixture = fighter.bodies[part].getFixtureList();
        expect(fixture).not.toBeNull();
        expect(fixture?.getFilterGroupIndex()).toBe(expectedGroup);
        expect(fixture?.getFilterCategoryBits()).toBe(expectedCategory);
        expect(fixture?.getFilterMaskBits()).toBe(expectedMask);
      }

      if (fighter.weaponBody !== null) {
        const weaponFixture = fighter.weaponBody.getFixtureList();
        expect(weaponFixture).not.toBeNull();
        expect(weaponFixture?.getFilterGroupIndex()).toBe(expectedGroup);
        expect(weaponFixture?.getFilterCategoryBits()).toBe(COLLISION_CATEGORY.WEAPON);
        expect(weaponFixture?.getFilterMaskBits()).toBe(COLLISION_MASK.WEAPON);
      }
    }

    // Verify self-collision bitmask check: same negative groupIndex suppresses collision
    expect(
      physics.player.bodies.torso.getFixtureList()?.getFilterGroupIndex(),
    ).toBe(
      physics.player.weaponBody?.getFixtureList()?.getFilterGroupIndex(),
    );
  });

  it('survives 600 fixed steps (10 simulated seconds) idle with finite coords, upright balance, and no joint explosion', () => {
    const physics = new PhysicsWorld();
    const idleInput = createEmptyInputState();

    for (let step = 0; step < 600; step++) {
      physics.applyInput(idleInput);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }

    for (const fighter of physics.allFighters) {
      assertFighterFiniteAndIntact(fighter);
      const torsoAngle = normalizeAngle(fighter.bodies.torso.getAngle());
      expect(Math.abs(torsoAngle)).toBeLessThan(0.25);
    }
  });

  it('moves player right on WASD input (moveX = 1) and activates cheatStiffnessTimerSec > 0', () => {
    const physics = new PhysicsWorld();
    const startX = physics.player.bodies.torso.getPosition().x;
    const input = createEmptyInputState();

    for (let step = 0; step < 60; step++) {
      input.moveX = 1;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      expect(physics.player.cheatStiffnessTimerSec).toBeGreaterThan(0);
    }

    const endX = physics.player.bodies.torso.getPosition().x;
    expect(endX).toBeGreaterThan(startX + 1.5);
    assertFighterFiniteAndIntact(physics.player);
  });

  it('swings weapon into each of the 3 stationary dummies, triggers hit-stop & knockback, and dummies recover upright', () => {
    const physics = new PhysicsWorld();
    const input = createEmptyInputState();

    // Let ragdolls settle upright briefly on the floor
    for (let s = 0; s < 30; s++) {
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }

    const initialDummyXs = physics.dummies.map((d) => d.bodies.torso.getPosition().x);
    const maxDummyXs = [...initialDummyXs];
    const dummyHitStopMs = [0, 0, 0];
    const dummyImpactCounts = [0, 0, 0];

    for (let dummyIdx = 0; dummyIdx < physics.dummies.length; dummyIdx++) {
      const dummy = physics.dummies[dummyIdx];
      let stepsInRange = 0;

      // Walk player within weapon reach of the target dummy and swing through it
      for (let step = 0; step < 600; step++) {
        const playerX = physics.player.bodies.torso.getPosition().x;
        const dummyPos = dummy.bodies.torso.getPosition();
        const distance = dummyPos.x - playerX;

        const hasBlockerInFront = physics.dummies.some((other) => {
          if (other.fighterId === dummy.fighterId) {
            return false;
          }
          const ox = other.bodies.torso.getPosition().x;
          return ox > playerX - 0.3 && ox < dummyPos.x && ox - playerX < 2.2;
        });

        input.moveX = distance > 1.85 ? 1 : distance < 1.0 ? -0.5 : 0;
        input.jumpPressed = hasBlockerInFront && physics.player.grounded;
        input.aimActive = true;

        if (distance > 2.25) {
          // Wind up upward-forward while approaching
          stepsInRange = 0;
          input.pointerWorldX = playerX + 0.5;
          input.pointerWorldY = dummyPos.y + 2.0;
          input.swingTriggered = false;
        } else {
          // Immediately swing downward through dummy, then re-cock if needed
          const phase = stepsInRange % 32;
          if (phase < 18) {
            input.pointerWorldX = dummyPos.x + 0.2;
            input.pointerWorldY = dummyPos.y - 0.5;
            input.swingTriggered = phase === 0 || phase === 8;
          } else {
            input.pointerWorldX = playerX + 0.5;
            input.pointerWorldY = dummyPos.y + 2.0;
            input.swingTriggered = false;
          }
          stepsInRange += 1;
        }

        physics.applyInput(input);
        const out = physics.step(
          FIXED_DT_SEC,
          VELOCITY_ITERATIONS,
          POSITION_ITERATIONS,
        );

        for (let d = 0; d < physics.dummies.length; d++) {
          maxDummyXs[d] = Math.max(
            maxDummyXs[d],
            physics.dummies[d].bodies.torso.getPosition().x,
          );
        }

        for (let k = 0; k < out.impactCount; k++) {
          const hitId = out.impacts[k].targetFighterId;
          const hitIdx = physics.dummies.findIndex((d) => d.fighterId === hitId);
          if (hitIdx !== -1) {
            dummyImpactCounts[hitIdx] += 1;
            if (out.hitStopTriggeredMs > 0) {
              dummyHitStopMs[hitIdx] = Math.max(
                dummyHitStopMs[hitIdx],
                out.hitStopTriggeredMs,
              );
            }
          }
        }

        if (
          dummyHitStopMs[dummyIdx] > 0 &&
          dummyImpactCounts[dummyIdx] > 0 &&
          dummy.knockCount > 0
        ) {
          break;
        }
      }

      expect(dummyHitStopMs[dummyIdx], `Dummy ${dummyIdx} hit-stop`).toBeGreaterThan(0);
      expect(dummyImpactCounts[dummyIdx], `Dummy ${dummyIdx} impacts`).toBeGreaterThan(0);
      expect(dummy.knockCount, `Dummy ${dummyIdx} knockCount`).toBeGreaterThanOrEqual(1);
    }

    // Step idle so all 3 knocked dummies finish displacing and recover upright
    input.moveX = 0;
    input.aimActive = false;
    input.swingTriggered = false;

    for (let s = 0; s < 240; s++) {
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let d = 0; d < physics.dummies.length; d++) {
        maxDummyXs[d] = Math.max(
          maxDummyXs[d],
          physics.dummies[d].bodies.torso.getPosition().x,
        );
      }
    }

    for (let dummyIdx = 0; dummyIdx < physics.dummies.length; dummyIdx++) {
      const dummy = physics.dummies[dummyIdx];
      expect(
        maxDummyXs[dummyIdx],
        `Dummy ${dummyIdx} should be knocked rightward`,
      ).toBeGreaterThan(initialDummyXs[dummyIdx] + 0.15);

      assertFighterFiniteAndIntact(dummy);
      const recoveredAngle = normalizeAngle(dummy.bodies.torso.getAngle());
      expect(
        Math.abs(recoveredAngle),
        `Dummy ${dummyIdx} should recover upright after knockback`,
      ).toBeLessThan(0.25);
    }
  });

  it('does not wall-jump or climb to the ceiling when pressing against the left wall with repeated jumpPressed = true', () => {
    const physics = new PhysicsWorld();
    const input = createEmptyInputState();
    let maxY = physics.player.bodies.torso.getPosition().y;

    for (let step = 0; step < 240; step++) {
      input.moveX = -1;
      input.jumpPressed = true;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      const pos = physics.player.bodies.torso.getPosition();
      maxY = Math.max(maxY, pos.y);
      expect(pos.x).toBeGreaterThanOrEqual(0.9);
    }

    expect(maxY).toBeLessThan(6.0);
    assertFighterFiniteAndIntact(physics.player);
  });
});
