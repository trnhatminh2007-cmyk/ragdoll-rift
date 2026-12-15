import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAP_ID,
  MAP_ORDER,
  MAPS,
  type MapDefinition,
  type MapId,
} from '../src/config/maps';
import { OUTER_WALL_EXTENT_M } from '../src/config/constants';
import { PhysicsWorld } from '../src/core/PhysicsWorld';

interface ArenaBodySnapshot {
  x: number;
  y: number;
  part: string;
}

/** Every body owned by the current arena geometry (never fighters/projectiles). */
function arenaBodies(physics: PhysicsWorld): ArenaBodySnapshot[] {
  const out: ArenaBodySnapshot[] = [];
  let body = physics.world.getBodyList();
  while (body !== null) {
    const data = body.getUserData() as { kind?: string; part?: string } | null;
    if (data !== null && data.kind === 'world') {
      const pos = body.getPosition();
      out.push({
        x: Math.round(pos.x * 100) / 100,
        y: Math.round(pos.y * 100) / 100,
        part: data.part ?? '?',
      });
    }
    body = body.getNext();
  }
  return out;
}

/**
 * Static body centres a map MUST create: bounds, static platforms, spike
 * sensor, bounce pads, barrels, plus the moving/crumble platform bodies owned
 * by MapRuntime.
 */
function expectedArenaBodies(map: MapDefinition): string[] {
  const halfOuter = OUTER_WALL_EXTENT_M * 0.5;
  const out: string[] = [];
  const add = (x: number, y: number): void => {
    out.push(`${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`);
  };
  if (!map.voidBottom && !map.lavaBottom) {
    add(map.widthM * 0.5, map.floorY - halfOuter);
  }
  add(map.widthM * 0.5, map.ceilingY + halfOuter);
  add(map.leftWallX - halfOuter, map.heightM * 0.5);
  add(map.rightWallX + halfOuter, map.heightM * 0.5);
  for (const platform of map.platforms) {
    add(platform.centerX, platform.centerY);
  }
  if (map.spikePit !== null) {
    add(map.spikePit.centerX, map.spikePit.centerY);
  }
  for (const pad of map.bouncePads) {
    add(pad.centerX, pad.centerY);
  }
  for (const barrel of map.barrels) {
    add(barrel.centerX, barrel.centerY);
  }
  return out.sort();
}

function actualKeyList(bodies: ArenaBodySnapshot[]): string[] {
  return bodies.map((b) => `${b.x},${b.y}`).sort();
}

describe('map switch isolation (P0.2)', () => {
  it('only keeps the current map geometry after switching (no invisible walls)', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    expect(physics.activeMap.id).toBe(DEFAULT_MAP_ID);

    for (const mapId of MAP_ORDER) {
      physics.setActiveMap(mapId);
      const map = MAPS[mapId];
      const actual = arenaBodies(physics);
      expect(actual.length, `${mapId} body count`).toBe(
        expectedArenaBodies(map).length,
      );
      // Exact position-set equality: a leftover Colosseum wall/barrel/platform
      // from the previous map would show up here.
      expect(actualKeyList(actual), `${mapId} geometry`).toEqual(
        expectedArenaBodies(map),
      );
      // Nothing outside the current map envelope (old walls used to sit at the
      // previous map's x coordinates, e.g. x=6 while Sky Bridges starts at 1).
      for (const body of actual) {
        expect(body.x).toBeGreaterThanOrEqual(map.leftWallX - OUTER_WALL_EXTENT_M - 0.01);
        expect(body.x).toBeLessThanOrEqual(map.rightWallX + OUTER_WALL_EXTENT_M + 0.01);
        expect(body.y).toBeGreaterThanOrEqual(-OUTER_WALL_EXTENT_M - 0.01);
        expect(body.y).toBeLessThanOrEqual(map.ceilingY + OUTER_WALL_EXTENT_M + 0.01);
      }
    }
  });

  it('does not accumulate bodies after 10 round-trips', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const startCount = arenaBodies(physics).length;
    for (let i = 0; i < 10; i++) {
      physics.setActiveMap(MAP_ORDER[i % MAP_ORDER.length]);
    }
    physics.setActiveMap(DEFAULT_MAP_ID);
    expect(arenaBodies(physics).length).toBe(startCount);
  });

  it('destroys the previous map barrels and spawns exactly the new ones', () => {
    const physics = new PhysicsWorld({ mode: 'duel' }); // rift_colosseum has 2
    expect(physics.barrels.map((b) => b.id).sort()).toEqual(['left', 'right']);
    physics.setActiveMap('sky_bridges'); // no barrels
    expect(physics.barrels).toHaveLength(0);
    physics.setActiveMap('magma_foundry'); // 2 barrels
    expect(physics.barrels.map((b) => b.id).sort()).toEqual(['left', 'right']);
    // Every barrel body must still be alive and belong to the world body list.
    for (const barrel of physics.barrels) {
      expect(barrel.body.isActive()).toBe(true);
    }
  });

  it('respawns both fighters on the new map marks', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    for (const mapId of MAP_ORDER) {
      physics.setActiveMap(mapId);
      const map = MAPS[mapId];
      expect(physics.player.bodies.torso.getPosition().x).toBeCloseTo(
        map.spawns[0].x,
        0,
      );
      expect(physics.player2?.bodies.torso.getPosition().x).toBeCloseTo(
        map.spawns[1].x,
        0,
      );
    }
  });

  it('is a no-op when the requested map is already active', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const before = arenaBodies(physics).length;
    physics.setActiveMap(DEFAULT_MAP_ID as MapId);
    expect(arenaBodies(physics).length).toBe(before);
  });
});
