import { describe, expect, it } from 'vitest';
import {
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { PhysicsWorld } from '../src/core/PhysicsWorld';

function stepFor(world: PhysicsWorld, seconds: number): void {
  const dt = 1 / 60;
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    world.step(dt, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

describe('Week 7 enemy stuck hotfix', () => {
  it('grants spawn grace without shortening a longer invulnerability', () => {
    const world = new PhysicsWorld();

    world.grantPlayerSpawnGrace(3);
    expect(world.player.invulnTimerSec).toBe(3);

    world.grantPlayerSpawnGrace(1);
    expect(world.player.invulnTimerSec).toBe(3);
  });

  it('walks a platform-camped enemy off the edge toward a lower player', () => {
    const world = new PhysicsWorld({ mode: 'combat', dummyCount: 0 });
    // Left platform top is y=4.3; the default player spawn is on the floor.
    expect(world.spawnEnemy('slime', 7.5, 5.2)).toBe(true);

    stepFor(world, 8);

    const slime = world.allFighters.find((f) => f.archetype === 'slime');
    expect(slime).toBeDefined();
    expect(slime?.bodies.torso.getPosition().y).toBeLessThan(4.0);
  });

  it('does not leave the Wave 5 golem camped on the left platform', () => {
    const world = new PhysicsWorld({ mode: 'combat', dummyCount: 0 });
    expect(world.spawnEnemy('boss_golem', 7.5, 5.6)).toBe(true);

    stepFor(world, 12);

    const boss = world.allFighters.find((f) => f.archetype === 'boss_golem');
    expect(boss).toBeDefined();
    expect(boss?.bodies.torso.getPosition().y).toBeLessThan(4.0);
  });
});
