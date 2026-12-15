import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { WEAPONS } from '../src/config/weapons';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { RagdollFighter } from '../src/core/RagdollFactory';

function step(world: PhysicsWorld, n: number): void {
  for (let i = 0; i < n; i++) {
    world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function stepCollectingHazards(
  world: PhysicsWorld,
  n: number,
  out: string[],
): void {
  for (let i = 0; i < n; i++) {
    world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    for (let h = 0; h < world.hazardEventCount; h++) {
      out.push(world.hazardEvents[h].hazardId);
    }
  }
}

function moveFighter(fighter: RagdollFighter, x: number, y: number): void {
  const cur = fighter.bodies.torso.getPosition();
  const dx = x - cur.x;
  const dy = y - cur.y;
  const bodies = [
    fighter.bodies.head,
    fighter.bodies.torso,
    fighter.bodies.leftArm,
    fighter.bodies.rightArm,
    fighter.bodies.leftLeg,
    fighter.bodies.rightLeg,
    ...(fighter.weaponBody !== null ? [fighter.weaponBody] : []),
  ];
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    const pos = body.getPosition();
    body.setTransform(
      { x: pos.x + dx, y: pos.y + dy },
      0,
    );
    body.setLinearVelocity({ x: 0, y: 0 });
    body.setAngularVelocity(0);
  }
  fighter.invulnTimerSec = 0;
}

describe('Skill 3-beat choreography (windup -> motion -> impact)', () => {
  function stepOnce(world: PhysicsWorld) {
    return world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }

  it('never hit-stops when the cast whiffs', () => {
    const air = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const airCaster = air.getFighter(0);
    air.equipWeapon(0, WEAPONS.war_hammer);
    moveFighter(airCaster, 6, 9);
    moveFighter(air.getFighter(1), 45, 2.6);
    expect(air.useSkill(airCaster)).toBe(true);
    expect(stepOnce(air).hitStopTriggeredMs).toBe(0);

    const far = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const rocketCaster = far.getFighter(0);
    far.equipWeapon(0, WEAPONS.rocket_gauntlet);
    moveFighter(rocketCaster, 6, 2.6);
    moveFighter(far.getFighter(1), 48, 2.6);
    expect(far.useSkill(rocketCaster)).toBe(true);
    expect(stepOnce(far).hitStopTriggeredMs).toBe(0);

    const guard = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const knight = guard.getFighter(0);
    guard.equipWeapon(0, WEAPONS.knight_sword);
    moveFighter(knight, 20, 2.6);
    moveFighter(guard.getFighter(1), 45, 2.6);
    expect(guard.useSkill(knight)).toBe(true);
    expect(stepOnce(guard).hitStopTriggeredMs).toBe(0);
  });

  it('seismic slam only bursts after the hammer reaches the floor', () => {
    const world = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const caster = world.getFighter(0);
    world.equipWeapon(0, WEAPONS.war_hammer);
    moveFighter(caster, 20, 8.5);
    moveFighter(world.getFighter(1), 21.2, 2.6);
    expect(world.useSkill(caster)).toBe(true);

    const hazards: string[] = [];
    let sawBurst = false;
    let hitStopBeforeGround = 0;
    for (let i = 0; i < 120; i++) {
      const out = stepOnce(world);
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (out.hazardEvents[h].hazardId === 'seismic_slam') {
          sawBurst = true;
        }
        hazards.push(out.hazardEvents[h].hazardId);
      }
      if (!sawBurst && out.hitStopTriggeredMs > 0) {
        hitStopBeforeGround = Math.max(
          hitStopBeforeGround,
          out.hitStopTriggeredMs,
        );
      }
      if (sawBurst) break;
    }
    expect(sawBurst).toBe(true);
    expect(hitStopBeforeGround).toBe(0);
    expect(world.getFighter(1).hp).toBeLessThan(100);
  });

  it('mega bonk and rocket uppercut land during the active beat', () => {
    const bonk = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const pan = bonk.getFighter(0);
    bonk.equipWeapon(0, WEAPONS.frying_pan);
    moveFighter(pan, 20, 2.6);
    moveFighter(bonk.getFighter(1), 21.4, 2.6);
    expect(bonk.useSkill(pan)).toBe(true);
    expect(stepOnce(bonk).hitStopTriggeredMs).toBe(0);
    let bonkHitStop = 0;
    for (let i = 0; i < 30; i++) {
      const out = stepOnce(bonk);
      bonkHitStop = Math.max(bonkHitStop, out.hitStopTriggeredMs);
      if (bonk.getFighter(1).hp < 100) break;
    }
    expect(bonk.getFighter(1).hp).toBeLessThan(100);
    expect(bonkHitStop).toBeGreaterThanOrEqual(45);
    expect(bonk.getFighter(1).stunTimerSec).toBeGreaterThan(0);

    const uppercut = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const fist = uppercut.getFighter(0);
    uppercut.equipWeapon(0, WEAPONS.rocket_gauntlet);
    moveFighter(fist, 20, 2.6);
    moveFighter(uppercut.getFighter(1), 21.2, 2.6);
    expect(uppercut.useSkill(fist)).toBe(true);
    expect(stepOnce(uppercut).hitStopTriggeredMs).toBe(0);
    let upperHitStop = 0;
    for (let i = 0; i < 30; i++) {
      const out = stepOnce(uppercut);
      upperHitStop = Math.max(upperHitStop, out.hitStopTriggeredMs);
      if (uppercut.getFighter(1).hp < 100) break;
    }
    expect(uppercut.getFighter(1).hp).toBeLessThan(100);
    expect(upperHitStop).toBeGreaterThanOrEqual(45);
  });
});

describe('Signature skill mechanics', () => {
  it('Glacial Wall repels intruders and shatters its ice on expiry', () => {
    const world = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const caster = world.getFighter(0);
    const rival = world.getFighter(1);
    step(world, 5);

    world.equipWeapon(0, WEAPONS.frost_scepter);
    moveFighter(caster, 10, 2.6);
    moveFighter(rival, 11.4, 2.6);
    expect(world.useSkill(caster)).toBe(true);
    // The wall only exists after the short windup.
    expect(caster.glacialWallSec).toBe(0);
    step(world, 10);
    expect(caster.glacialWallSec).toBeGreaterThan(0);

    const rivalX0 = rival.bodies.torso.getPosition().x;
    step(world, 20);
    // The rival is pushed back out of the wall volume.
    expect(rival.bodies.torso.getPosition().x).toBeGreaterThan(rivalX0);

    const hazards: string[] = [];
    stepCollectingHazards(world, 130, hazards);
    expect(hazards).toContain('glacial_wall_shatter');
    expect(caster.glacialWallSec).toBe(0);
  });

  it('Arc Tether drags the victim toward the caster and ticks damage', () => {
    const world = new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
    const caster = world.getFighter(0);
    const rival = world.getFighter(1);
    step(world, 5);

    world.equipWeapon(0, WEAPONS.tesla_staff);
    moveFighter(caster, 20, 2.6);
    moveFighter(rival, 24, 2.6);
    caster.invulnTimerSec = 0;
    rival.invulnTimerSec = 0;
    expect(world.useSkill(caster)).toBe(true);
    step(world, 10);
    expect(caster.tetherTargetFighterId).toBe(rival.fighterId);

    const startX = rival.bodies.torso.getPosition().x;
    const hazards: string[] = [];
    stepCollectingHazards(world, 40, hazards);
    expect(rival.bodies.torso.getPosition().x).toBeLessThan(startX);
    expect(hazards).toContain('arc_tether_tick');
    expect(caster.tetherTimerSec).toBeLessThan(1.2);
  });
});
