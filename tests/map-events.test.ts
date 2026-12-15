import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { MAPS, type MapId } from '../src/config/maps';
import { findPickupLandingY } from '../src/core/MapRuntime';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { PhysicsWorldContext } from '../src/core/PhysicsWorldContext';
import type {
  MeteorStrikeState,
  SupplyCrateState,
} from '../src/core/PhysicsWorldTypes';
import type { RagdollFighter } from '../src/core/RagdollFactory';

/** Hard cap for every loop below: 100 s of simulation at 60 Hz. */
const STEP_BUDGET = 6000;

function step(world: PhysicsWorld, n = 1): void {
  for (let i = 0; i < n; i++) {
    world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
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

function mapEvents(world: PhysicsWorld) {
  return (world as unknown as PhysicsWorldContext)._mapState.events;
}

/** Hazard slots are reused every step; only the first `hazardEventCount` are live. */
function recordHazardIds(world: PhysicsWorld, out: Set<string>): void {
  for (let i = 0; i < world.hazardEventCount; i++) {
    out.add(world.hazardEvents[i].hazardId);
  }
}

describe('Timed arena events', () => {
  it('starts the first timed event after 15-22 s', () => {
    // Cyber-lab's first event is a supply drop, which stays active while the
    // crate falls, so the "not none" check holds across the 15-22 s window.
    const world = spawnOnMap('cyber_lab');
    const ev = mapEvents(world);

    step(world, Math.round(14 / FIXED_DT_SEC));
    expect(ev.activeKind).toBe('none');
    expect(ev.nextEventSec).toBeGreaterThan(0);

    step(world, Math.round(8 / FIXED_DT_SEC));
    expect(ev.activeKind).not.toBe('none');
  });

  it('telegraphs meteors for ~2.4 s then impacts', () => {
    // Sky-bridges' first event is the meteor rain.
    const world = spawnOnMap('sky_bridges');
    const ev = mapEvents(world);
    const ids = new Set<string>();

    let meteor: MeteorStrikeState | null = null;
    for (let i = 0; i < Math.round(60 / FIXED_DT_SEC); i++) {
      step(world);
      recordHazardIds(world, ids);
      if (ev.activeKind === 'meteor') {
        for (const m of ev.meteors) {
          if (m.active && !m.struck) {
            meteor = m;
            break;
          }
        }
        break;
      }
    }

    expect(meteor).not.toBeNull();
    expect(ids.has('meteor_warn')).toBe(true);
    const target = meteor as MeteorStrikeState;
    expect(target.warnSec).toBeGreaterThan(0);

    const f = world.getFighter(0);
    f.shieldHp = 0;
    const hpBefore = f.hp;
    const landingY = findPickupLandingY(
      MAPS.sky_bridges,
      target.x,
      MAPS.sky_bridges.ceilingY,
    );
    let impactSeen = false;
    for (let i = 0; i < Math.round(5 / FIXED_DT_SEC); i++) {
      // Stand under the warned meteor on a solid platform so impact is guaranteed.
      moveFighter(f, target.x, landingY + 1.3);
      step(world);
      recordHazardIds(world, ids);
      if (ids.has('meteor_impact')) {
        impactSeen = true;
        break;
      }
    }

    expect(impactSeen).toBe(true);
    expect(f.hp).toBeLessThan(hpBefore);
  });

  it('drops a supply crate and opens pickups', () => {
    const world = spawnOnMap('rift_colosseum');
    const ctx = world as unknown as PhysicsWorldContext;
    const ev = ctx._mapState.events;
    const ids = new Set<string>();

    let supplySeen = false;
    for (let i = 0; i < STEP_BUDGET; i++) {
      step(world);
      recordHazardIds(world, ids);
      if (ev.activeKind === 'supply') {
        supplySeen = true;
        break;
      }
    }
    expect(supplySeen).toBe(true);
    expect(ids.has('supply_warn')).toBe(true);

    const floorY = MAPS.rift_colosseum.floorY;
    const f = world.getFighter(0);
    for (let i = 0; i < Math.round(15 / FIXED_DT_SEC); i++) {
      let crate: SupplyCrateState | null = null;
      for (const c of ev.crates) {
        if (c.active) {
          crate = c;
          break;
        }
      }
      if (crate === null || ids.has('supply_open')) {
        break;
      }
      // Wait under the falling crate so it opens as soon as it lands.
      moveFighter(f, crate.x, floorY + 1.3);
      step(world);
      recordHazardIds(world, ids);
    }

    expect(ids.has('supply_open')).toBe(true);
    expect(ctx._mapState.pickups.some((p) => p.active)).toBe(true);
  });

  it('cyber_lab laser gates warn then fire and damage', () => {
    const world = spawnOnMap('cyber_lab');
    const ids = new Set<string>();
    const f = world.getFighter(0);
    f.shieldHp = 0;
    const hpBefore = f.hp;

    const gateX = MAPS.cyber_lab.laserGates[0].x;
    for (let i = 0; i < Math.round(5 / FIXED_DT_SEC); i++) {
      // Hold the fighter inside the beam's yBottom..yTop band.
      moveFighter(f, gateX, 4);
      step(world);
      recordHazardIds(world, ids);
    }

    expect(ids.has('laser_gate_warn')).toBe(true);
    expect(ids.has('laser_gate_fire')).toBe(true);
    expect(f.laserCooldownSec > 0 || f.hp < hpBefore).toBe(true);
  });

  it('magma surge raises lava and burns ground fighters', () => {
    const world = spawnOnMap('magma_foundry');
    const ctx = world as unknown as PhysicsWorldContext;
    const ev = ctx._mapState.events;
    const ids = new Set<string>();

    let surgeSeen = false;
    for (let i = 0; i < Math.round(60 / FIXED_DT_SEC); i++) {
      step(world);
      recordHazardIds(world, ids);
      if (ev.lavaSurgeSec > 0) {
        surgeSeen = true;
        break;
      }
    }
    expect(surgeSeen).toBe(true);
    expect(ids.has('lava_surge_warn')).toBe(true);

    const f = world.getFighter(0);
    f.shieldHp = 0;
    const hpBefore = f.hp;
    const floorY = MAPS.magma_foundry.floorY;
    let tickSeen = false;
    for (let i = 0; i < Math.round(10 / FIXED_DT_SEC); i++) {
      // Stay on the molten floor, away from the two moving saws.
      moveFighter(f, 27, floorY + 0.6);
      step(world);
      recordHazardIds(world, ids);
      if (ids.has('lava_surge_tick')) {
        tickSeen = true;
        break;
      }
    }

    expect(tickSeen).toBe(true);
    expect(f.hp).toBeLessThan(hpBefore);
  });
});
