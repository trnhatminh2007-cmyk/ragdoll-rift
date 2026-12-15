import { describe, expect, it } from 'vitest';
import { FIXED_DT_SEC, POSITION_ITERATIONS, VELOCITY_ITERATIONS } from '../src/config/constants';
import {
  MAP_ORDER,
  MAPS,
  getMapDefinition,
  type MapId,
} from '../src/config/maps';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { PhysicsWorldContext } from '../src/core/PhysicsWorldContext';
import {
  applyPickupToFighter,
  findPickupLandingY,
} from '../src/core/MapRuntime';
import { damagePlayerFighter } from '../src/core/CombatResolver';
import type { RagdollFighter } from '../src/core/RagdollFactory';

function step(world: PhysicsWorld, n: number) {
  for (let i = 0; i < n; i++) {
    world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function moveFighter(fighter: RagdollFighter, x: number, y: number) {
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
  for (const body of bodies) {
    const pos = body.getPosition().clone();
    pos.x += dx;
    pos.y += dy;
    body.setTransform(pos, 0);
    body.setLinearVelocity({ x: 0, y: 0 });
    body.setAngularVelocity(0);
  }
  fighter.invulnTimerSec = 0;
}

function spawnOnMap(mapId: MapId): PhysicsWorld {
  return new PhysicsWorld({ mode: 'duel', mapId });
}

describe('Map catalogue: four playable arenas', () => {
  it('defines 52-56m x 21-23m bounds with valid spawns and props', () => {
    expect(MAP_ORDER).toHaveLength(4);
    for (const id of MAP_ORDER) {
      const map = getMapDefinition(id);
      expect(map.widthM).toBeGreaterThanOrEqual(52);
      expect(map.widthM).toBeLessThanOrEqual(56);
      expect(map.heightM).toBeGreaterThanOrEqual(21);
      expect(map.heightM).toBeLessThanOrEqual(23);
      for (const spawn of map.spawns) {
        expect(spawn.x).toBeGreaterThan(map.leftWallX + 1);
        expect(spawn.x).toBeLessThan(map.rightWallX - 1);
        expect(spawn.y).toBeGreaterThan(map.floorY);
        expect(spawn.y).toBeLessThan(map.ceilingY - 1);
      }
      // Multi-route arenas: every map needs the floor lane plus flanking routes.
      expect(map.platforms.length).toBeGreaterThanOrEqual(4);
      for (const platform of map.platforms) {
        // Bank/wall-mounted platforms may tuck into the wall body, but they
        // must never stick out of the arena footprint.
        expect(platform.centerX - platform.width * 0.5).toBeGreaterThanOrEqual(0);
        expect(platform.centerX + platform.width * 0.5).toBeLessThanOrEqual(
          map.widthM,
        );
        expect(platform.centerX).toBeGreaterThan(map.leftWallX);
        expect(platform.centerX).toBeLessThan(map.rightWallX);
        expect(platform.width).toBeGreaterThan(0);
        expect(platform.height).toBeGreaterThan(0);
      }
      for (const pad of map.bouncePads) {
        expect(pad.centerX).toBeGreaterThan(map.leftWallX);
        expect(pad.centerX).toBeLessThan(map.rightWallX);
      }
      for (const barrel of map.barrels) {
        expect(barrel.centerX).toBeGreaterThan(map.leftWallX);
        expect(barrel.centerX).toBeLessThan(map.rightWallX);
      }
      expect(map.pickupSafeXs.length).toBeGreaterThan(0);
    }
  });

  it('switches active maps and rebuilds static bodies without leaking fighters', () => {
    const world = spawnOnMap('rift_colosseum');
    expect(world.activeMap.id).toBe('rift_colosseum');
    world.setActiveMap('sky_bridges');
    expect(world.activeMap.id).toBe('sky_bridges');
    expect(world.getFighter(0).spawnX).toBe(MAPS.sky_bridges.spawns[0].x);
    step(world, 5);
    expect(world.players).toHaveLength(2);
  });
});

describe('Advanced mobility: double jump, wall kick and dash', () => {
  it('allows one air jump and resets it on landing', () => {
    const world = spawnOnMap('rift_colosseum');
    const input = createEmptyInputState();
    world.applyInput(input);
    step(world, 40);
    const f = world.getFighter(0);
    expect(f.grounded).toBe(true);
    expect(f.airJumpsUsed).toBe(0);

    input.jumpPressed = true;
    world.applyInput(input);
    step(world, 20);
    expect(f.grounded).toBe(false);

    input.jumpPressed = true;
    world.applyInput(input);
    step(world, 1);
    expect(f.airJumpsUsed).toBe(1);
    expect(f.bodies.torso.getLinearVelocity().y).toBeGreaterThan(0);

    step(world, 600);
    expect(f.airJumpsUsed).toBe(0);
  });

  it('dashes with a cooldown and a short invulnerability window', () => {
    const world = spawnOnMap('rift_colosseum');
    const input = createEmptyInputState();
    world.applyInput(input);
    step(world, 10);
    const f = world.getFighter(0);
    input.dashTriggered = true;
    input.dashDir = 1;
    world.applyInput(input);
    step(world, 1);
    expect(f.dashCooldownSec).toBeGreaterThan(1);
    expect(f.invulnTimerSec).toBeGreaterThan(0);
    expect(f.bodies.torso.getLinearVelocity().x).toBeGreaterThan(1);
    input.dashTriggered = true;
    input.dashDir = -1;
    world.applyInput(input);
    step(world, 1);
    expect(f.bodies.torso.getLinearVelocity().x).toBeGreaterThan(0);
  });
});

describe('Map hazards: portals, crumble bridges and buffs', () => {
  it('teleports between pads with a 1.5s per-fighter cooldown', () => {
    const world = spawnOnMap('cyber_lab');
    const f = world.getFighter(0);
    moveFighter(f, 10.0, 2.2);
    step(world, 3);
    expect(f.bodies.torso.getPosition().x).toBeGreaterThan(30);
    expect(f.teleportCooldownSec).toBeGreaterThan(0);

    moveFighter(f, 10.0, 2.2);
    step(world, 3);
    expect(f.bodies.torso.getPosition().x).toBeLessThan(15);
  });

  it('collapses a crumble bridge after 1.4s and rebuilds after 3.5s', () => {
    const world = spawnOnMap('magma_foundry');
    const f = world.getFighter(0);
    moveFighter(f, 15.5, 5.4);
    step(world, 90);
    expect(world._mapState.crumble[0].downSec).toBeGreaterThan(0);

    step(world, 220);
    expect(world._mapState.crumble[0].downSec).toBe(0);
    expect(world._mapState.crumble[0].timerSec).toBe(0);
  });

  it('applies fury, shield and haste buffs with shield absorption', () => {
    const world = spawnOnMap('rift_colosseum');
    const f = world.getFighter(0);
    const ctx = world as unknown as PhysicsWorldContext;
    applyPickupToFighter(ctx, f, 'buff_fury');
    expect(f.furyTimerSec).toBeGreaterThan(6);
    applyPickupToFighter(ctx, f, 'buff_haste');
    expect(f.hasteTimerSec).toBeGreaterThan(6);
    applyPickupToFighter(ctx, f, 'buff_shield');
    expect(f.shieldHp).toBe(30);

    f.hp = 100;
    f.invulnTimerSec = 0;
    damagePlayerFighter(ctx, f, 20, 0, 0);
    expect(f.hp).toBe(100);
    expect(f.shieldHp).toBe(10);
  });

  it('drops pickups downward onto reachable safe platforms across all maps', () => {
    for (const id of MAP_ORDER) {
      const world = spawnOnMap(id);
      const map = getMapDefinition(id);
      for (const safeX of map.pickupSafeXs) {
        const landingY = findPickupLandingY(map, safeX, map.ceilingY);
        expect(landingY).toBeGreaterThanOrEqual(map.floorY);
        expect(landingY).toBeLessThanOrEqual(10.5);
      }
      moveFighter(world.getFighter(0), 2.2, map.ceilingY - 2.5);
      moveFighter(world.getFighter(1), map.widthM - 2.2, map.ceilingY - 2.5);
      world._mapState.nextPickupSec = 0;
      step(world, 120);
      const slot = world._mapState.pickups.find((p) => p.active);
      expect(slot).toBeDefined();
      if (slot !== undefined) {
        const expectedY = findPickupLandingY(map, slot.x, map.ceilingY) + 0.65;
        expect(slot.y).toBeCloseTo(expectedY, 1);
      }
    }
  });

  it('applies haste speed boost cleanly to horizontal movement', () => {
    const normalWorld = spawnOnMap('rift_colosseum');
    const hasteWorld = spawnOnMap('rift_colosseum');
    hasteWorld.getFighter(0).hasteTimerSec = 5;

    const moveRight = createEmptyInputState();
    moveRight.moveX = 1;
    for (let i = 0; i < 30; i++) {
      normalWorld.applyInput(moveRight);
      hasteWorld.applyInput(moveRight);
      step(normalWorld, 1);
      step(hasteWorld, 1);
    }

    const normalVx = normalWorld.getFighter(0).bodies.torso.getLinearVelocity().x;
    const hasteVx = hasteWorld.getFighter(0).bodies.torso.getLinearVelocity().x;
    expect(normalVx).toBeGreaterThan(7.5);
    expect(hasteVx).toBeGreaterThan(normalVx + 1.5);
  });
});
