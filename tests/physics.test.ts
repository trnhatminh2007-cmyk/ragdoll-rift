import * as planck from 'planck';
import { describe, expect, it } from 'vitest';
import {
  ARENA_CEILING_Y_M,
  ARENA_FLOOR_Y_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_PLATFORMS,
  ARENA_RIGHT_WALL_X_M,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  FIXED_DT_SEC,
  GRAVITY_Y,
  LEG_HEIGHT_M,
  MAX_ACTIVE_RAGDOLLS,
  PIXELS_PER_METER,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import {
  isFixtureTag,
  RAGDOLL_PART_NAMES,
  RagdollFighter,
  RIGHT_SHOULDER_TORSO_LOCAL_X,
  RIGHT_SHOULDER_TORSO_LOCAL_Y,
} from '../src/core/RagdollFactory';

function normalizeAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function assertBodyInsideArena(body: planck.Body, label: string): void {
  const pos = body.getPosition();
  const angle = body.getAngle();
  if (
    !Number.isFinite(pos.x) ||
    !Number.isFinite(pos.y) ||
    !Number.isFinite(angle) ||
    pos.x < ARENA_LEFT_WALL_X_M ||
    pos.x > ARENA_RIGHT_WALL_X_M ||
    pos.y < ARENA_FLOOR_Y_M ||
    pos.y > ARENA_CEILING_Y_M
  ) {
    throw new Error(
      `${label} out of bounds or non-finite: x=${pos.x}, y=${pos.y}, angle=${angle}`,
    );
  }
}

function fastAssertFighterStepInvariants(
  fighter: RagdollFighter,
  prevX: number,
  prevY: number,
  step: number,
): void {
  const torsoPos = fighter.bodies.torso.getPosition();
  const tx = torsoPos.x;
  const ty = torsoPos.y;
  const tAngle = fighter.bodies.torso.getAngle();

  if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tAngle)) {
    throw new Error(
      `Step ${step} fighter ${fighter.fighterId} torso non-finite: (${tx}, ${ty}, ${tAngle})`,
    );
  }

  for (let pIdx = 0; pIdx < RAGDOLL_PART_NAMES.length; pIdx++) {
    const part = RAGDOLL_PART_NAMES[pIdx];
    const body = fighter.bodies[part];
    const pos = body.getPosition();
    const angle = body.getAngle();
    if (
      Number.isNaN(pos.x) ||
      Number.isNaN(pos.y) ||
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(angle)
    ) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} ${part} non-finite: (${pos.x}, ${pos.y}, ${angle})`,
      );
    }
    if (
      pos.x < ARENA_LEFT_WALL_X_M ||
      pos.x > ARENA_RIGHT_WALL_X_M ||
      pos.y < ARENA_FLOOR_Y_M ||
      pos.y > ARENA_CEILING_Y_M
    ) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} ${part} tunneled arena bounds: (${pos.x}, ${pos.y})`,
      );
    }
    const dist = Math.hypot(pos.x - tx, pos.y - ty);
    if (dist >= 2.5) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} ${part} joint explosion: dist=${dist}`,
      );
    }
  }

  if (fighter.weaponBody !== null) {
    const wPos = fighter.weaponBody.getPosition();
    const wAngle = fighter.weaponBody.getAngle();
    if (
      !Number.isFinite(wPos.x) ||
      !Number.isFinite(wPos.y) ||
      !Number.isFinite(wAngle)
    ) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} weapon non-finite`,
      );
    }
    if (
      wPos.x < ARENA_LEFT_WALL_X_M ||
      wPos.x > ARENA_RIGHT_WALL_X_M ||
      wPos.y < ARENA_FLOOR_Y_M ||
      wPos.y > ARENA_CEILING_Y_M
    ) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} weapon tunneled arena bounds: (${wPos.x}, ${wPos.y})`,
      );
    }
    const wDist = Math.hypot(wPos.x - tx, wPos.y - ty);
    if (wDist >= 3.0) {
      throw new Error(
        `Step ${step} fighter ${fighter.fighterId} weapon joint explosion: dist=${wDist}`,
      );
    }
  }

  for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
    const plat = ARENA_PLATFORMS[i];
    const minX = plat.centerX - plat.width * 0.5 + 0.4;
    const maxX = plat.centerX + plat.width * 0.5 - 0.4;
    if (prevX >= minX && prevX <= maxX && tx >= minX && tx <= maxX) {
      const topY = plat.centerY + plat.height * 0.5;
      const bottomY = plat.centerY - plat.height * 0.5;
      if (
        (prevY > topY + 0.35 && ty < bottomY - 0.35) ||
        (prevY < bottomY - 0.35 && ty > topY + 0.35)
      ) {
        throw new Error(
          `Step ${step} fighter ${fighter.fighterId} tunneled platform ${plat.id}: prevY=${prevY}, currY=${ty}`,
        );
      }
    }
  }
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
      let phaseMode: 'nudge' | 'back_out' | 'climb_platform' | 'drop_right' | 'approach' = 'approach';
      for (let step = 0; step < 1200; step++) {
        const playerPos = physics.player.bodies.torso.getPosition();
        const playerX = playerPos.x;
        const dummyPos = dummy.bodies.torso.getPosition();
        const distance = dummyPos.x - playerX;
        const verticalDelta = playerPos.y - dummyPos.y;

        const blocker = physics.dummies.find((other) => {
          if (other.fighterId === dummy.fighterId) {
            return false;
          }
          const otherPos = other.bodies.torso.getPosition();
          return (
            Math.abs(otherPos.y - dummyPos.y) < 1.0 &&
            otherPos.x > playerX - 0.3 &&
            otherPos.x < dummyPos.x &&
            otherPos.x - playerX < 2.2
          );
        });

        const overheadPlatform = ARENA_PLATFORMS.find(
          (p) =>
            verticalDelta > 1.2 &&
            playerX >= p.centerX - p.width * 0.5 - 0.1 &&
            playerX <= p.centerX + p.width * 0.5 + 0.1,
        );

        const targetUnderRightPlatform =
          dummyPos.y < 3.8 && dummyPos.x >= 19.5 && dummyPos.x <= 25.5;

        if (
          phaseMode === 'approach' &&
          blocker !== undefined &&
          targetUnderRightPlatform &&
          playerX < dummyPos.x
        ) {
          phaseMode = 'nudge';
        }

        const absDist = Math.abs(distance);
        const dir = distance >= 0 ? 1 : -1;
        let wantJump = false;

        if (phaseMode === 'nudge') {
          // Nudge blocker into target briefly so target clears initial X + 0.15m
          input.moveX = 1;
          if (maxDummyXs[dummyIdx] > initialDummyXs[dummyIdx] + 0.35) {
            phaseMode = 'back_out';
          }
        } else if (phaseMode === 'back_out') {
          // Back out clear of the right platform's left edge before jumping onto it
          input.moveX = -1;
          if (playerX < 17.5) {
            phaseMode = 'climb_platform';
          }
        } else if (phaseMode === 'climb_platform') {
          input.moveX = 1;
          wantJump = physics.player.grounded && playerX >= 16.2 && playerX <= 18.8;
          if (overheadPlatform !== undefined && physics.player.grounded) {
            phaseMode = 'drop_right';
          }
        } else if (phaseMode === 'drop_right') {
          input.moveX = !physics.player.grounded && playerX > 25.5 ? -0.8 : 0.65;
          if (overheadPlatform === undefined && playerPos.y < 3.2 && playerX > 24.5) {
            phaseMode = 'approach';
          }
        } else {
          if (overheadPlatform !== undefined) {
            input.moveX = -1;
          } else {
            const stopDist = dir > 0 ? 1.85 : 0.9;
            input.moveX = absDist > stopDist ? dir : absDist < 0.65 ? -0.5 * dir : 0;
          }
          const clearOfPlatformLeft = playerX < 18.2;
          wantJump =
            physics.player.grounded &&
            verticalDelta <= 1.2 &&
            (blocker !== undefined || (dir < 0 && clearOfPlatformLeft && absDist < 2.6));
        }

        input.jumpPressed = wantJump;
        input.aimActive = true;

        const maxSwingDist = dir > 0 ? 2.35 : 2.05;
        const dist2D = Math.hypot(distance, verticalDelta);
        if (
          phaseMode !== 'approach' ||
          dist2D > maxSwingDist ||
          overheadPlatform !== undefined ||
          (verticalDelta > 0.8 && !physics.player.grounded)
        ) {
          // Tuck weapon behind & clear of overhead platforms while navigating/approaching
          stepsInRange = 0;
          input.pointerWorldX = dir > 0 ? playerX + 0.5 : playerX + 1.4;
          input.pointerWorldY = dir > 0 ? dummyPos.y + 2.0 : dummyPos.y - 0.8;
          input.swingTriggered = false;
        } else {
          // Cock behind/up, then swing horizontally/downward through dummy
          const phase = stepsInRange % 32;
          if (phase < 14) {
            input.pointerWorldX = dir > 0 ? playerX + 0.5 : playerX + 1.4;
            input.pointerWorldY = dummyPos.y + 2.0;
            input.swingTriggered = false;
          } else {
            input.pointerWorldX = dir > 0 ? dummyPos.x + 0.2 : dummyPos.x - 2.5;
            input.pointerWorldY = dir > 0 ? dummyPos.y - 0.5 : dummyPos.y + 0.1;
            input.swingTriggered = phase === 14 || phase === 22;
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
          dummy.knockCount > 0 &&
          maxDummyXs[dummyIdx] > initialDummyXs[dummyIdx] + 0.2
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

  it('creates static world/ground fixtures for both platforms and allows player to jump onto and stand grounded on left and right platforms', () => {
    const physics = new PhysicsWorld({ dummyCount: 0 });
    const input = createEmptyInputState();

    // Verify both ARENA_PLATFORMS exist as static world/ground fixtures
    for (const plat of ARENA_PLATFORMS) {
      let foundPlat = false;
      for (let body = physics.world.getBodyList(); body !== null; body = body.getNext()) {
        if (!body.isStatic()) continue;
        const pos = body.getPosition();
        if (Math.abs(pos.x - plat.centerX) < 0.01 && Math.abs(pos.y - plat.centerY) < 0.01) {
          for (let f = body.getFixtureList(); f !== null; f = f.getNext()) {
            const tag = f.getUserData();
            if (isFixtureTag(tag) && tag.kind === 'world' && tag.part === 'ground') {
              foundPlat = true;
            }
          }
        }
      }
      expect(foundPlat, `Static world/ground fixture missing for ${plat.id} platform`).toBe(true);
    }

    const leftPlat = ARENA_PLATFORMS[0];
    const rightPlat = ARENA_PLATFORMS[1];

    // 1. Walk left outside left platform span [4.5, 10.5], then jump onto left platform
    for (let s = 0; s < 120; s++) {
      input.moveX = -1;
      input.jumpPressed = false;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (physics.player.bodies.torso.getPosition().x < leftPlat.centerX - leftPlat.width * 0.5 - 0.5) {
        break;
      }
    }
    expect(physics.player.bodies.torso.getPosition().x).toBeLessThan(4.5);

    let jumpedLeft = false;
    for (let s = 0; s < 180; s++) {
      const pos = physics.player.bodies.torso.getPosition();
      const onPlatSpan =
        pos.x >= leftPlat.centerX - 1.0 && pos.x <= leftPlat.centerX + 1.0 && pos.y >= 5.1;
      if (onPlatSpan) {
        input.moveX = 0;
        input.jumpPressed = false;
      } else {
        input.moveX = pos.x < leftPlat.centerX ? 1 : -0.5;
        input.jumpPressed = !jumpedLeft && physics.player.grounded && pos.x >= 3.2;
        if (input.jumpPressed) jumpedLeft = true;
      }
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    const leftPos = physics.player.bodies.torso.getPosition();
    expect(leftPos.x).toBeGreaterThanOrEqual(4.5);
    expect(leftPos.x).toBeLessThanOrEqual(10.5);
    expect(leftPos.y).toBeGreaterThanOrEqual(5.1);
    expect(physics.player.grounded).toBe(true);

    // 2. Walk right off left platform toward outside of right platform [19.5, 25.5], then jump onto right platform
    for (let s = 0; s < 300; s++) {
      const pos = physics.player.bodies.torso.getPosition();
      if (pos.x >= 17.2 && pos.y < 3.0 && physics.player.grounded) {
        break;
      }
      input.moveX = 1;
      input.jumpPressed = false;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(physics.player.bodies.torso.getPosition().x).toBeLessThan(19.5);

    let jumpedRight = false;
    for (let s = 0; s < 180; s++) {
      const pos = physics.player.bodies.torso.getPosition();
      const onPlatSpan =
        pos.x >= rightPlat.centerX - 1.0 && pos.x <= rightPlat.centerX + 1.0 && pos.y >= 5.1;
      if (onPlatSpan) {
        input.moveX = 0;
        input.jumpPressed = false;
      } else {
        input.moveX = pos.x < rightPlat.centerX ? 1 : -0.5;
        input.jumpPressed = !jumpedRight && physics.player.grounded && pos.x >= 17.0;
        if (input.jumpPressed) jumpedRight = true;
      }
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    const rightPos = physics.player.bodies.torso.getPosition();
    expect(rightPos.x).toBeGreaterThanOrEqual(19.5);
    expect(rightPos.x).toBeLessThanOrEqual(25.5);
    expect(rightPos.y).toBeGreaterThanOrEqual(5.1);
    expect(physics.player.grounded).toBe(true);
  });

  it('does not set grounded = true when touching the underside of a platform', () => {
    // Part A: Jumping straight up underneath the left platform never passes through or grants grounded = true at underside
    const physics = new PhysicsWorld({ dummyCount: 0 });
    const input = createEmptyInputState();

    // Walk to center of left platform (x = 7.5) on floor
    for (let s = 0; s < 60; s++) {
      const x = physics.player.bodies.torso.getPosition().x;
      input.moveX = x < 7.3 ? 1 : x > 7.7 ? -1 : 0;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }

    let maxYUnder = 0;
    input.moveX = 0;
    for (let s = 0; s < 60; s++) {
      input.jumpPressed = s === 0;
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      const torsoY = physics.player.bodies.torso.getPosition().y;
      const leftLegY = physics.player.bodies.leftLeg.getPosition().y;
      const rightLegY = physics.player.bodies.rightLeg.getPosition().y;
      maxYUnder = Math.max(maxYUnder, torsoY);
      expect(torsoY).toBeLessThan(3.8);
      if (leftLegY > ARENA_FLOOR_Y_M + 0.55 && rightLegY > ARENA_FLOOR_Y_M + 0.55) {
        expect(physics.player.grounded).toBe(false);
      }
    }
    expect(maxYUnder).toBeGreaterThan(2.5);

    // Part B: Direct leg contact against platform underside (y = 3.80) with upward normal check
    const direct = new PhysicsWorld({ dummyCount: 0 });
    const p = direct.player;
    const cx = ARENA_PLATFORMS[0].centerX;
    const platBottom = ARENA_PLATFORMS[0].centerY - ARENA_PLATFORMS[0].height * 0.5;
    const legCenterY = platBottom - LEG_HEIGHT_M * 0.5 + 0.005;
    // Invert ragdoll so legs press directly against underside while well above floor
    p.bodies.leftLeg.setTransform(new planck.Vec2(cx - 0.18, legCenterY), Math.PI);
    p.bodies.rightLeg.setTransform(new planck.Vec2(cx + 0.18, legCenterY), Math.PI);
    p.bodies.torso.setTransform(new planck.Vec2(cx, legCenterY - 0.86), Math.PI);
    p.bodies.head.setTransform(new planck.Vec2(cx, legCenterY - 1.70), Math.PI);
    p.bodies.leftArm.setTransform(new planck.Vec2(cx + 0.36, legCenterY - 0.86), Math.PI);
    p.bodies.rightArm.setTransform(new planck.Vec2(cx - 0.36, legCenterY - 0.86), Math.PI);
    if (p.weaponBody !== null) {
      p.weaponBody.setTransform(new planck.Vec2(cx - 0.36, legCenterY - 1.4), Math.PI);
    }
    for (const part of RAGDOLL_PART_NAMES) {
      p.bodies[part].setLinearVelocity(new planck.Vec2(0, 0.25));
      p.bodies[part].setAngularVelocity(0);
    }

    direct.applyInput(createEmptyInputState());
    direct.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

    expect(p.bodies.leftLeg.getPosition().y).toBeGreaterThan(ARENA_FLOOR_Y_M + 0.55);
    expect(p.bodies.rightLeg.getPosition().y).toBeGreaterThan(ARENA_FLOOR_Y_M + 0.55);
    expect(p.grounded).toBe(false);
  });

  it('prevents wall, floor, and platform tunneling under extreme knockback impulses', () => {
    const physics = new PhysicsWorld({ dummyCount: 3 });
    const input = createEmptyInputState();

    // Position fighters near right wall, floor, and above/below left platform
    const nearWall = physics.dummies[2];
    const nearFloor = physics.dummies[1];
    const abovePlat = physics.dummies[0];
    const belowPlat = physics.player;

    const placeFighter = (f: RagdollFighter, x: number, y: number): void => {
      f.bodies.torso.setTransform(new planck.Vec2(x, y), 0);
      f.bodies.head.setTransform(new planck.Vec2(x, y + 0.84), 0);
      f.bodies.leftArm.setTransform(new planck.Vec2(x - 0.36, y), 0);
      f.bodies.rightArm.setTransform(new planck.Vec2(x + 0.36, y), 0);
      f.bodies.leftLeg.setTransform(new planck.Vec2(x - 0.18, y - 0.86), 0);
      f.bodies.rightLeg.setTransform(new planck.Vec2(x + 0.18, y - 0.86), 0);
      if (f.weaponBody !== null) {
        f.weaponBody.setTransform(new planck.Vec2(x + 0.36, y - 0.8), 0);
      }
    };

    placeFighter(nearWall, 28.2, 3.0);
    placeFighter(nearFloor, 15.0, 2.2);
    placeFighter(abovePlat, 7.5, 5.6);
    placeFighter(belowPlat, 7.5, 2.4);

    // Apply extreme impulses toward wall, floor, and platform
    nearWall.bodies.torso.applyLinearImpulse(new planck.Vec2(240, 120), nearWall.bodies.torso.getWorldCenter(), true);
    nearFloor.bodies.torso.applyLinearImpulse(new planck.Vec2(0, -240), nearFloor.bodies.torso.getWorldCenter(), true);
    abovePlat.bodies.torso.applyLinearImpulse(new planck.Vec2(0, -240), abovePlat.bodies.torso.getWorldCenter(), true);
    belowPlat.bodies.torso.applyLinearImpulse(new planck.Vec2(0, 240), belowPlat.bodies.torso.getWorldCenter(), true);

    const prevX = physics.allFighters.map((f) => f.bodies.torso.getPosition().x);
    const prevY = physics.allFighters.map((f) => f.bodies.torso.getPosition().y);

    for (let step = 0; step < 120; step++) {
      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      for (let i = 0; i < physics.allFighters.length; i++) {
        const f = physics.allFighters[i];
        fastAssertFighterStepInvariants(f, prevX[i], prevY[i], step);
        for (const part of RAGDOLL_PART_NAMES) {
          assertBodyInsideArena(f.bodies[part], `fighter ${f.fighterId} ${part}`);
        }
        if (f.weaponBody !== null) {
          assertBodyInsideArena(f.weaponBody, `fighter ${f.fighterId} weapon`);
        }
        const currPos = f.bodies.torso.getPosition();
        prevX[i] = currPos.x;
        prevY[i] = currPos.y;
      }
    }
  });

  it('enforces MAX_ACTIVE_RAGDOLLS = 10 cap on constructor and spawnDummy()', () => {
    expect(MAX_ACTIVE_RAGDOLLS).toBe(10);

    const capped = new PhysicsWorld({ dummyCount: 25 });
    expect(capped.maxActiveRagdolls).toBe(10);
    expect(capped.allFighters).toHaveLength(10);
    expect(capped.dummies).toHaveLength(9);

    // 10 ragdolls * 6 bodies + 1 player weapon = 61 dynamic bodies (+ 6 static world bodies = 67)
    let dynamicBodyCount = 0;
    for (let b = capped.world.getBodyList(); b !== null; b = b.getNext()) {
      if (b.isDynamic()) {
        dynamicBodyCount += 1;
      }
    }
    expect(dynamicBodyCount).toBe(61);
    expect(capped.getBodySnapshotCount()).toBe(67);

    // spawnDummy() must return null when already at cap
    expect(capped.spawnDummy(15, 2.6)).toBeNull();
    expect(capped.allFighters).toHaveLength(10);

    // Below cap, spawnDummy() succeeds up to 10
    const growable = new PhysicsWorld({ dummyCount: 1 });
    expect(growable.allFighters).toHaveLength(2);
    const spawned = growable.spawnDummy(14, 2.6);
    expect(spawned).not.toBeNull();
    expect(growable.allFighters).toHaveLength(3);
  });

  it('runs stress mode with 10 continuous-collision ragdolls and restores spawn state on resetArena()', () => {
    const stress = new PhysicsWorld({ dummyCount: 9, continuousCollision: true });
    expect(stress.isStressMode).toBe(true);
    expect(stress.allFighters).toHaveLength(10);

    const input = createEmptyInputState();
    const initialDummyXs = stress.dummies.map((d) => d.bodies.torso.getPosition().x);

    for (let step = 0; step < 180; step++) {
      input.moveX = step < 90 ? 1 : -1;
      input.aimActive = true;
      const pPos = stress.player.bodies.torso.getPosition();
      const angle = step * 0.14;
      input.pointerWorldX = pPos.x + RIGHT_SHOULDER_TORSO_LOCAL_X + Math.cos(angle) * 2.0;
      input.pointerWorldY = pPos.y + RIGHT_SHOULDER_TORSO_LOCAL_Y + Math.sin(angle) * 2.0;
      input.swingTriggered = step % 16 === 0;
      stress.applyInput(input);
      stress.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }

    let movedDummies = 0;
    for (let i = 0; i < stress.dummies.length; i++) {
      const dummy = stress.dummies[i];
      assertFighterFiniteAndIntact(dummy);
      if (Math.abs(dummy.bodies.torso.getPosition().x - initialDummyXs[i]) > 0.25) {
        movedDummies += 1;
      }
    }
    expect(movedDummies).toBeGreaterThanOrEqual(5);

    // Reset arena and verify clean spawn state restoration
    stress.resetArena();
    for (const fighter of stress.allFighters) {
      const pos = fighter.bodies.torso.getPosition();
      expect(pos.x).toBeCloseTo(fighter.spawnX, 5);
      expect(pos.y).toBeCloseTo(fighter.spawnY, 5);
      expect(fighter.knockCount).toBe(0);
      expect(fighter.hitCooldownSec).toBe(0);
      expect(fighter.jumpCooldownSec).toBe(0);
      expect(fighter.grounded).toBe(false);
      expect(fighter.bodies.torso.getLinearVelocity().x).toBe(0);
      expect(fighter.bodies.torso.getLinearVelocity().y).toBe(0);
      expect(fighter.bodies.torso.getAngularVelocity()).toBe(0);
    }

    const idle = createEmptyInputState();
    for (let step = 0; step < 60; step++) {
      stress.applyInput(idle);
      stress.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    for (const fighter of stress.allFighters) {
      assertFighterFiniteAndIntact(fighter);
    }

    // Standard arena reset settles cleanly upright on idle steps
    const standard = new PhysicsWorld();
    const moveInput = createEmptyInputState();
    moveInput.moveX = 1;
    moveInput.aimActive = true;
    moveInput.swingTriggered = true;
    for (let step = 0; step < 60; step++) {
      standard.applyInput(moveInput);
      standard.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    standard.resetArena();
    for (let step = 0; step < 60; step++) {
      standard.applyInput(idle);
      standard.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    for (const fighter of standard.allFighters) {
      assertFighterFiniteAndIntact(fighter);
      expect(Math.abs(normalizeAngle(fighter.bodies.torso.getAngle()))).toBeLessThan(0.25);
    }
  });

  it('remains stable for 36,000 fixed steps (10 minutes at 60Hz) with movement, platform jumping, 360-deg weapon swings, and collisions', () => {
    const physics = new PhysicsWorld();
    const input = createEmptyInputState();

    const prevX = physics.allFighters.map((f) => f.bodies.torso.getPosition().x);
    const prevY = physics.allFighters.map((f) => f.bodies.torso.getPosition().y);

    let aimAngle = 0;
    let maxPlayerY = 0;
    let landedOnLeftPlatform = false;
    let landedOnRightPlatform = false;
    let idleCheckpointsPassed = 0;

    const TOTAL_STEPS = 36_000;
    for (let step = 0; step < TOTAL_STEPS; step++) {
      const blockStep = step % 6000;
      const isIdleSettle = blockStep >= 5760;

      if (isIdleSettle) {
        input.moveX = 0;
        input.jumpPressed = false;
        input.aimActive = false;
        input.swingTriggered = false;
      } else {
        const cycleStep = step % 1200;
        const pPos = physics.player.bodies.torso.getPosition();
        const px = pPos.x;

        if (cycleStep < 260) {
          // Phase 1: Move outside left platform (x < 4.2), then jump onto left platform [4.5, 10.5]
          if (cycleStep < 95 && px > 3.6) {
            input.moveX = -1;
            input.jumpPressed = false;
          } else if (px < 4.2) {
            input.moveX = 1;
            input.jumpPressed = physics.player.grounded;
          } else if (px >= 4.5 && px <= 10.5 && pPos.y >= 5.1) {
            input.moveX = px < 7.2 ? 0.5 : px > 7.8 ? -0.5 : 0;
            input.jumpPressed = false;
          } else {
            input.moveX = px < 7.5 ? 1 : -1;
            input.jumpPressed = false;
          }
        } else if (cycleStep < 560) {
          // Phase 2: Cross arena rightward, engage dummies, jump from outside right platform [19.5, 25.5]
          if (px >= 19.5 && px <= 25.5 && pPos.y >= 5.1) {
            input.moveX = px < 22.2 ? 0.5 : px > 22.8 ? -0.5 : 0;
            input.jumpPressed = false;
          } else if (px >= 17.2 && px <= 19.2) {
            input.moveX = 1;
            input.jumpPressed = physics.player.grounded;
          } else {
            input.moveX = px < 22.5 ? 1 : -1;
            input.jumpPressed = false;
          }
        } else if (cycleStep < 740) {
          // Phase 3: Step past right platform (x > 25.8, capped < 26.8 so dummies aren't crushed into wall 29), then jump left onto right platform
          if (px >= 19.5 && px <= 25.5 && pPos.y >= 5.1) {
            input.moveX = px < 22.2 ? 0.5 : px > 22.8 ? -0.5 : 0;
            input.jumpPressed = false;
          } else if (px > 25.8 && px < 27.2) {
            input.moveX = -1;
            input.jumpPressed = physics.player.grounded;
          } else {
            input.moveX = px < 26.4 && cycleStep < 640 ? 1 : -1;
            input.jumpPressed = false;
          }
        } else {
          // Phase 4: Sweep back leftward across floor without crowding dummies against the left wall
          input.moveX = px > 8.5 ? -1 : 0;
          input.jumpPressed = false;
        }

        // 360-degree orbiting weapon aim & periodic swings
        aimAngle += 0.14;
        const tAngle = physics.player.bodies.torso.getAngle();
        const cos = Math.cos(tAngle);
        const sin = Math.sin(tAngle);
        const shoulderX =
          pPos.x + (RIGHT_SHOULDER_TORSO_LOCAL_X * cos - RIGHT_SHOULDER_TORSO_LOCAL_Y * sin);
        const shoulderY =
          pPos.y + (RIGHT_SHOULDER_TORSO_LOCAL_X * sin + RIGHT_SHOULDER_TORSO_LOCAL_Y * cos);
        input.aimActive = true;
        input.pointerWorldX = shoulderX + Math.cos(aimAngle) * 2.2;
        input.pointerWorldY = shoulderY + Math.sin(aimAngle) * 2.2;
        input.swingTriggered = step % 16 === 0;
      }

      physics.applyInput(input);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      const pTorso = physics.player.bodies.torso.getPosition();
      maxPlayerY = Math.max(maxPlayerY, pTorso.y);
      if (physics.player.grounded && pTorso.y >= 5.1) {
        if (pTorso.x >= 4.5 && pTorso.x <= 10.5) {
          landedOnLeftPlatform = true;
        }
        if (pTorso.x >= 19.5 && pTorso.x <= 25.5) {
          landedOnRightPlatform = true;
        }
      }

      for (let i = 0; i < physics.allFighters.length; i++) {
        const fighter = physics.allFighters[i];
        fastAssertFighterStepInvariants(fighter, prevX[i], prevY[i], step);
        const currPos = fighter.bodies.torso.getPosition();
        prevX[i] = currPos.x;
        prevY[i] = currPos.y;
      }

      if (blockStep === 5999) {
        idleCheckpointsPassed += 1;
        for (const fighter of physics.allFighters) {
          assertFighterFiniteAndIntact(fighter);
          const vel = fighter.bodies.torso.getLinearVelocity();
          const speed = Math.hypot(vel.x, vel.y);
          const angVel = Math.abs(fighter.bodies.torso.getAngularVelocity());
          const angle = Math.abs(normalizeAngle(fighter.bodies.torso.getAngle()));

          expect(speed, `Checkpoint step ${step} fighter ${fighter.fighterId} speed`).toBeLessThan(0.25);
          expect(angVel, `Checkpoint step ${step} fighter ${fighter.fighterId} angVel`).toBeLessThan(0.5);
          expect(angle, `Checkpoint step ${step} fighter ${fighter.fighterId} upright`).toBeLessThan(0.25);
        }
      }
    }

    const totalKnockCount = physics.dummies.reduce((sum, d) => sum + d.knockCount, 0);
    expect(idleCheckpointsPassed).toBe(6);
    expect(maxPlayerY).toBeGreaterThanOrEqual(5.1);
    expect(landedOnLeftPlatform || landedOnRightPlatform).toBe(true);
    expect(totalKnockCount).toBeGreaterThan(0);
  }, 30_000);
});
