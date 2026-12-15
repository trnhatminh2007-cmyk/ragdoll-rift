import { describe, expect, it } from 'vitest';
import { Vec2 } from 'planck';
import {
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { MAPS, MAP_ORDER, type MapPlatformDef } from '../src/config/maps';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';

/**
 * Teleport the whole ragdoll (not just the torso) above `x, top` and give every
 * part terminal downward speed. Returns the torso body.
 */
function dropAbove(
  physics: PhysicsWorld,
  x: number,
  top: number,
  dropHeight: number,
  fallSpeed: number,
): void {
  physics.resetPlayersForDuel();
  const fighter = physics.player;
  const torso = fighter.bodies.torso;
  const from = torso.getPosition();
  const dy = top + dropHeight - from.y;
  const dx = x - from.x;
  const bodies = [
    fighter.bodies.head,
    torso,
    fighter.bodies.leftArm,
    fighter.bodies.rightArm,
    fighter.bodies.leftLeg,
    fighter.bodies.rightLeg,
  ];
  for (const body of bodies) {
    const p = body.getPosition();
    body.setTransform(new Vec2(p.x + dx, p.y + dy), body.getAngle());
    body.setLinearVelocity(new Vec2(0, -fallSpeed));
  }
}

interface LandingResult {
  minTorsoYOverPlatform: number;
  finalTorsoY: number;
  finalTorsoX: number;
  top: number;
}

/** Drop, sample every fixed step, and report the lowest torso above the slab. */
function measureLanding(
  physics: PhysicsWorld,
  platform: MapPlatformDef,
  centerX: number,
  steps: number,
): LandingResult {
  const top = platform.centerY + platform.height * 0.5;
  dropAbove(physics, centerX, top, 2.4, 22);
  // Ignore the very edges: a fighter that tumbles off the side is not "sunk".
  const margin = Math.min(0.6, platform.width * 0.25);
  const insideX = (x: number): boolean =>
    x >= platform.centerX - platform.width * 0.5 + margin &&
    x <= platform.centerX + platform.width * 0.5 - margin;
  let minTorsoYOverPlatform = Number.POSITIVE_INFINITY;
  const p2 = createEmptyInputState();
  p2.autoAim = true;
  const p1 = createEmptyInputState();
  p1.autoAim = true;
  for (let i = 0; i < steps; i++) {
    physics.applyInput(p1);
    physics.applySecondPlayerInput(p2);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    const pos = physics.player.bodies.torso.getPosition();
    if (insideX(pos.x) && pos.y < minTorsoYOverPlatform) {
      minTorsoYOverPlatform = pos.y;
    }
  }
  const final = physics.player.bodies.torso.getPosition();
  return {
    minTorsoYOverPlatform,
    finalTorsoY: final.y,
    finalTorsoX: final.x,
    top,
  };
}

describe('platform landing (P0.3)', () => {
  it('never sinks the torso into a thin platform at terminal fall speed', () => {
    for (const mapId of MAP_ORDER) {
      const physics = new PhysicsWorld({ mode: 'duel' });
      physics.setActiveMap(mapId);
      const map = MAPS[mapId];
      for (const platform of map.platforms) {
        // Moving platforms slide away under the drop (up to 9 m in <1 s), so a
        // stationary drop cannot settle on them. Static / crumble slabs are the
        // ones that used to swallow the torso.
        if (platform.kind === 'moving') {
          continue;
        }
        const result = measureLanding(physics, platform, platform.centerX, 45);
        // Never tunnel THROUGH the slab (torso below the top surface).
        expect(
          result.minTorsoYOverPlatform,
          `${mapId}/${platform.id} fell through the platform (top=${result.top})`,
        ).toBeGreaterThan(result.top - 0.05);
        // When the fighter settles on the slab, the torso must sit clear of it.
        const settledOnPlatform =
          result.finalTorsoX >= platform.centerX - platform.width * 0.5 &&
          result.finalTorsoX <= platform.centerX + platform.width * 0.5;
        if (settledOnPlatform) {
          expect(
            result.finalTorsoY,
            `${mapId}/${platform.id} torso sank into the platform (top=${result.top})`,
          ).toBeGreaterThan(result.top + 0.8);
        }
      }
    }
  }, 60_000);

  it('can run immediately after landing on a solid platform', () => {
    let checked = 0;
    for (const mapId of MAP_ORDER) {
      const physics = new PhysicsWorld({ mode: 'duel' });
      physics.setActiveMap(mapId);
      const map = MAPS[mapId];
      for (const platform of map.platforms) {
        if (platform.kind === 'moving') {
          continue;
        }
        const result = measureLanding(physics, platform, platform.centerX, 45);
        // Only assert movement when the fighter actually settled on this slab.
        const resting =
          result.finalTorsoY > result.top + 0.8 &&
          result.finalTorsoY < result.top + 2.6 &&
          Math.abs(result.finalTorsoX - platform.centerX) <=
            platform.width * 0.5;
        if (!resting) {
          continue;
        }
        const startX = result.finalTorsoX;
        const input = createEmptyInputState();
        input.moveX = 1;
        input.autoAim = true;
        for (let i = 0; i < 20; i++) {
          physics.applyInput(input);
          physics.applySecondPlayerInput(createEmptyInputState());
          physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        }
        const moved = physics.player.bodies.torso.getPosition().x - startX;
        expect(
          moved,
          `${mapId}/${platform.id} is stuck after landing`,
        ).toBeGreaterThan(0.15);
        checked += 1;
      }
    }
    // Make sure the movement assertion actually ran on every map.
    expect(checked).toBeGreaterThanOrEqual(4);
  }, 60_000);
});
