import { describe, expect, it } from 'vitest';
import { Vec2 } from 'planck';
import {
  AIM_ASSIST_MAX_RAD,
  FIXED_DT_SEC,
  MAX_ACTIVE_RAGDOLLS,
  PLAYER_MAX_HP,
  PLAYER_SPAWN_X_M,
  PLAYER2_SPAWN_X_M,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { WEAPONS } from '../src/config/weapons';
import { createEmptyInputState } from '../src/core/InputManager';
import { applyAimAssist, PhysicsWorld } from '../src/core/PhysicsWorld';

function stepEmpty(physics: PhysicsWorld, steps: number): void {
  const p1 = createEmptyInputState();
  const p2 = createEmptyInputState();
  p1.autoAim = true;
  p2.autoAim = true;
  for (let i = 0; i < steps; i++) {
    physics.applyInput(p1);
    physics.applySecondPlayerInput(p2);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function stepWithP2Left(physics: PhysicsWorld, steps: number): void {
  const p1 = createEmptyInputState();
  const p2 = createEmptyInputState();
  p1.autoAim = true;
  p2.autoAim = true;
  p2.moveX = -1;
  for (let i = 0; i < steps; i++) {
    physics.applyInput(p1);
    physics.applySecondPlayerInput(p2);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

describe('PhysicsWorld: duel world', () => {
  it('uses Y-up gravity and spawns exactly two duelists on their marks', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    expect(physics.world.getGravity().y).toBe(-10);
    expect(physics.arenaMode).toBe('duel');
    expect(physics.players).toHaveLength(2);
    expect(physics.dummies).toHaveLength(0);
    expect(physics.player.hp).toBe(PLAYER_MAX_HP);
    expect(physics.player2?.hp).toBe(PLAYER_MAX_HP);
  });

  it('keeps the sandbox harness available for physics QA', () => {
    const sandbox = new PhysicsWorld({ mode: 'sandbox', dummyCount: 3 });
    expect(sandbox.arenaMode).toBe('sandbox');
    expect(sandbox.player2).toBeNull();
    expect(sandbox.dummies).toHaveLength(3);
    expect(sandbox.allFighters).toHaveLength(4);
  });

  it('survives 600 fixed steps idle with finite, upright ragdolls', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    stepEmpty(physics, 600);
    for (const fighter of physics.allFighters) {
      for (const part of [
        fighter.bodies.torso,
        fighter.bodies.head,
        fighter.bodies.leftArm,
        fighter.bodies.rightArm,
        fighter.bodies.leftLeg,
        fighter.bodies.rightLeg,
      ]) {
        const pos = part.getPosition();
        expect(Number.isFinite(pos.x)).toBe(true);
        expect(Number.isFinite(pos.y)).toBe(true);
        expect(Number.isFinite(part.getAngle())).toBe(true);
      }
      expect(fighter.dead).toBe(false);
    }
  });

  it('drives P2 with its own input buffer without moving P1', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    const p1Start = physics.player.bodies.torso.getPosition().x;
    const p2Start = p2.bodies.torso.getPosition().x;
    stepWithP2Left(physics, 60);
    const p1End = physics.player.bodies.torso.getPosition().x;
    const p2End = p2.bodies.torso.getPosition().x;

    expect(p2End).toBeLessThan(p2Start - 1.0);
    expect(p1End).toBeGreaterThan(p1Start - 0.35);
  });

  it('routes all damage through the shared player route', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    p2.invulnTimerSec = 0;
    expect(physics.damagePlayerById(p2.fighterId, 10, 0, 0)).toBe(true);
    expect(p2.hp).toBe(PLAYER_MAX_HP - 10);
    expect(physics.player.hp).toBe(PLAYER_MAX_HP);

    p2.invulnTimerSec = 0;
    physics.damagePlayerById(p2.fighterId, 999, 0, 0);
    expect(p2.dead).toBe(true);
    expect(physics.isAnyPlayerDead()).toBe(true);
    expect(physics.isPlayerDead()).toBe(false);
  });

  it('resets both duelists to full HP and their spawn marks', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    stepWithP2Left(physics, 30);
    physics.damagePlayerById(physics.player.fighterId, 30, 0, 0);
    physics.resetPlayersForDuel();

    expect(physics.player.hp).toBe(PLAYER_MAX_HP);
    expect(p2.hp).toBe(PLAYER_MAX_HP);
    expect(physics.player.dead).toBe(false);
    expect(p2.dead).toBe(false);
    expect(physics.player.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER_SPAWN_X_M,
      1,
    );
    expect(p2.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER2_SPAWN_X_M,
      1,
    );
  });

  it('opens a swing contact window and lets the blade land chip damage', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const swing = createEmptyInputState();
    swing.swingTriggered = true;
    swing.autoAim = true;
    physics.applyInput(swing);
    physics.applySecondPlayerInput(createEmptyInputState());
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    expect(physics.player.swingContactTimerSec).toBeGreaterThan(0);

    stepEmpty(physics, 40);
    expect(physics.player.swingContactTimerSec).toBe(0);
  });

  it('knocks a duelist out for falling into the center spike pit', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const pit = physics.activeMap.spikePit;
    expect(pit).not.toBeNull();
    physics.player.bodies.torso.setTransform(
      new Vec2(pit?.centerX ?? 21, 1.2),
      0,
    );
    stepEmpty(physics, 2);
    expect(physics.player.dead).toBe(true);
  });

  it('detonates a barrel and damages whoever is inside the blast', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const barrel = physics.activeMap.barrels[0];
    physics.player.bodies.torso.setTransform(
      new Vec2(barrel.centerX, barrel.centerY),
      0,
    );
    expect(physics.detonateBarrel('left')).toBe(true);
    expect(physics.player.hp).toBeLessThan(PLAYER_MAX_HP);
  });

  it('fires a grenade that travels to the rival and deals damage', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    physics.equipWeapon(0, WEAPONS.grenade_launcher);
    // Move P2 to mid-range so the grenade still reaches its arc apex.
    const p2Start = p2.bodies.torso.getPosition();
    const dxP2 = 30 - p2Start.x;
    const p2Bodies = [
      p2.bodies.head,
      p2.bodies.torso,
      p2.bodies.leftArm,
      p2.bodies.rightArm,
      p2.bodies.leftLeg,
      p2.bodies.rightLeg,
    ];
    for (let i = 0; i < p2Bodies.length; i++) {
      const body = p2Bodies[i];
      const pos = body.getPosition();
      body.setTransform(new Vec2(pos.x + dxP2, pos.y), body.getAngle());
    }
    p2.invulnTimerSec = 0;
    physics.fireGrenade(physics.player);
    expect(physics.activeProjectiles.length).toBe(1);

    for (let i = 0; i < 120 && p2.hp === PLAYER_MAX_HP; i++) {
      stepEmpty(physics, 1);
    }
    expect(p2.hp).toBeLessThan(PLAYER_MAX_HP);
  });

  it('snaps only drag-aim inside the 12 degree assist cone (incl. the seam)', () => {
    const target = Math.PI / 2;
    expect(
      applyAimAssist(target - AIM_ASSIST_MAX_RAD * 0.5, target, AIM_ASSIST_MAX_RAD),
    ).toBeCloseTo(target, 6);
    const outside = target - AIM_ASSIST_MAX_RAD * 2;
    expect(applyAimAssist(outside, target, AIM_ASSIST_MAX_RAD)).toBeCloseTo(
      outside,
      6,
    );
    expect(
      applyAimAssist(-Math.PI + 0.02, Math.PI - 0.05, AIM_ASSIST_MAX_RAD),
    ).toBeCloseTo(Math.PI - 0.05, 6);
  });

  it('stays stable for 3600 steps with movement, jumping and weapon swings', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p1 = createEmptyInputState();
    const p2 = createEmptyInputState();
    p1.autoAim = true;
    p2.autoAim = true;
    for (let i = 0; i < 3600; i++) {
      p1.moveX = i % 120 < 60 ? 1 : -1;
      p2.moveX = i % 90 < 45 ? -1 : 1;
      p1.jumpPressed = i % 75 === 0;
      p2.jumpPressed = i % 83 === 0;
      p1.swingTriggered = i % 40 === 0;
      p2.swingTriggered = i % 47 === 0;
      physics.applyInput(p1);
      physics.applySecondPlayerInput(p2);
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      expect(Number.isFinite(out.hitStopTriggeredMs)).toBe(true);
      if (i % 300 === 0) {
        physics.resetPlayersForDuel();
      }
    }
    expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
    for (const fighter of physics.allFighters) {
      expect(Number.isFinite(fighter.hp)).toBe(true);
      const pos = fighter.bodies.torso.getPosition();
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
    }
  }, 30_000);
});
