/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import loadoutSource from '../src/ui/LoadoutScreen.ts?raw';
import { Vec2 } from 'planck';
import {
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { STRINGS } from '../src/config/strings';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { beginContact, resolvePendingImpacts } from '../src/core/CombatResolver';
import type { PhysicsWorldContext } from '../src/core/PhysicsWorldContext';
import type { Fixture } from 'planck';
import { DEFAULT_KEY_BINDINGS } from '../src/config/settings';
import { formatControlsHint } from '../src/ui/keyLegend';
import { ONBOARDING_SAVE_KEY } from '../src/platform/SaveStorage';

function stepInput(
  physics: PhysicsWorld,
  input: ReturnType<typeof createEmptyInputState>,
  steps: number,
): void {
  input.autoAim = true;
  const idle = createEmptyInputState();
  idle.autoAim = true;
  for (let i = 0; i < steps; i++) {
    physics.applyInput(input);
    physics.applySecondPlayerInput(idle);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function teleportPlayer(physics: PhysicsWorld, x: number, y: number): void {
  const fighter = physics.player;
  const torso = fighter.bodies.torso;
  const from = torso.getPosition();
  const dx = x - from.x;
  const dy = y - from.y;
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
    body.setLinearVelocity(new Vec2(0, 0));
  }
}

function fakeContact(a: Fixture, b: Fixture): never {
  return {
    getFixtureA: () => a,
    getFixtureB: () => b,
    getManifold: () => ({ pointCount: 0 }),
    getWorldManifold: () => undefined,
  } as never;
}

describe('barrel trigger (P1.3)', () => {
  it('does not explode when a fighter simply walks into it', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const barrel = physics.barrels.find((b) => b.id === 'left');
    expect(barrel).toBeDefined();
    if (barrel === undefined) {
      return;
    }
    teleportPlayer(physics, barrel.x - 2.0, barrel.y + 1.0);
    const walk = createEmptyInputState();
    walk.moveX = 1;
    stepInput(physics, walk, 80);
    expect(barrel.exploded).toBe(false);
    expect(physics.player.hp).toBe(100);
  });

  it('explodes when a weapon swing hits it', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const barrel = physics.barrels.find((b) => b.id === 'left');
    expect(barrel).toBeDefined();
    const weaponBody = physics.player.weaponBody;
    expect(weaponBody).not.toBeNull();
    if (barrel === undefined || weaponBody === null) {
      return;
    }
    const barrelFixture = barrel.body.getFixtureList();
    const weaponFixture = weaponBody.getFixtureList();
    expect(barrelFixture).not.toBeNull();
    expect(weaponFixture).not.toBeNull();
    // Same contact path Box2D uses; the deferred resolver runs outside step().
    beginContact(
      physics as unknown as PhysicsWorldContext,
      fakeContact(weaponFixture as Fixture, barrelFixture as Fixture),
    );
    resolvePendingImpacts(physics as unknown as PhysicsWorldContext);
    expect(barrel.exploded).toBe(true);
  });

  it('explodes when a knocked-back (launched) fighter slams into it', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const barrel = physics.barrels.find((b) => b.id === 'left');
    expect(barrel).toBeDefined();
    if (barrel === undefined) {
      return;
    }
    teleportPlayer(physics, barrel.x - 1.3, barrel.y + 0.4);
    // Simulate the post-hit state: the duelist is flying into the barrel.
    physics.player.stunTimerSec = 0.6;
    physics.player.slamWindowSec = 0.6;
    for (const body of [
      physics.player.bodies.torso,
      physics.player.bodies.leftLeg,
      physics.player.bodies.rightLeg,
      physics.player.bodies.head,
    ]) {
      body.setLinearVelocity(new Vec2(14, 0));
    }
    let exploded = false;
    for (let i = 0; i < 40 && !exploded; i++) {
      stepInput(physics, createEmptyInputState(), 1);
      exploded = barrel.exploded;
    }
    expect(exploded).toBe(true);
  });
});

describe('legend follows key remap (P1.5)', () => {
  it('uses the remapped key instead of the default A/D', () => {
    const remapped = { ...DEFAULT_KEY_BINDINGS, p1MoveLeft: 'KeyZ' };
    const hint = formatControlsHint(remapped, true);
    expect(hint).toContain('Z/D');
    expect(hint).not.toContain('A/D');
    expect(formatControlsHint(DEFAULT_KEY_BINDINGS, true)).toContain('A/D');
  });
});

describe('first-run onboarding (P1.4)', () => {
  it('persists under the documented key and exposes ASCII buttons', () => {
    expect(ONBOARDING_SAVE_KEY).toBe('ragdoll_rift_onboarding_v1');
    expect(STRINGS.ONBOARDING_GO).toBe('GOT IT');
    expect(STRINGS.ONBOARDING_SKIP).toBe('SKIP');
    const text = [
      STRINGS.ONBOARDING_MOVE_DESC,
      STRINGS.ONBOARDING_ATTACK_DESC,
      STRINGS.ONBOARDING_SKILL_DESC,
      STRINGS.ONBOARDING_HAZARDS_DESC,
    ].join(' ');
    // ASCII English only.
    expect(/^[\x20-\x7E]+$/.test(text)).toBe(true);
  });
});

describe('loadout names are not truncated (P1.1)', () => {
  it('never uses CSS ellipsis inside LoadoutScreen', () => {
    expect(loadoutSource).not.toContain('text-overflow:ellipsis');
    expect(loadoutSource).toContain('white-space:normal');
  });
});

describe('solo entry (P0.1)', () => {
  it('labels the first primary action as VS RIFT BOT', () => {
    expect(STRINGS.HOME_HUB_VS_AI).toBe('VS RIFT BOT');
  });
});
