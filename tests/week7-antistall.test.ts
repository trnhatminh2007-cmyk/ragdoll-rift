import { describe, expect, it } from 'vitest';
import { WaveManager } from '../src/gameplay/WaveManager';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  WaveWorldPort,
} from '../src/gameplay/WaveTypes';

class StuckWorld implements WaveWorldPort {
  living = 0;
  cleared = 0;
  private readonly pos: PositionSnapshot = { x: 0, y: 0 };
  private readonly boss: BossInfoSnapshot = {
    archetype: 'boss_golem',
    hp: 0,
    maxHp: 0,
  };

  spawnEnemy(): boolean {
    this.living += 1;
    return true;
  }

  getActiveEnemyCount(): number {
    return this.living;
  }

  getLivingEnemyCount(): number {
    return this.living;
  }

  forceClearStuckEnemies(): number {
    const n = this.living;
    this.living = 0;
    this.cleared += n;
    return n;
  }

  isPlayerDead(): boolean {
    return false;
  }

  getPlayerPosition(out: PositionSnapshot): boolean {
    out.x = this.pos.x;
    out.y = this.pos.y;
    return true;
  }

  getActiveBossInfo(out: BossInfoSnapshot): boolean {
    out.archetype = this.boss.archetype;
    out.hp = this.boss.hp;
    out.maxHp = this.boss.maxHp;
    return false;
  }

  healPlayerFraction(): number {
    return 0;
  }

  getPlayerHpFraction(): number {
    return 1;
  }

  setStressImmortal(): void {}

  respawnBarrels(): void {}

  triggerShockwave(): number {
    return 0;
  }
}

function stepFor(mgr: WaveManager, world: StuckWorld, seconds: number): void {
  const steps = Math.ceil(seconds / 0.1);
  for (let i = 0; i < steps; i++) {
    mgr.update(0.1, world);
  }
}

describe('Week 7 anti-stall hotfix', () => {
  it('force-clears stuck enemies after a long kill-less stretch', () => {
    const world = new StuckWorld();
    const mgr = new WaveManager({ supplyIntervalRangeSec: [999, 999] });

    stepFor(mgr, world, 10);
    expect(world.living).toBeGreaterThan(0);
    expect(world.cleared).toBe(0);

    stepFor(mgr, world, 15);
    expect(world.cleared).toBeGreaterThan(0);
    expect(mgr.currentWave).toBeGreaterThanOrEqual(2);
  });

  it('does not clear while kills keep happening', () => {
    const world = new StuckWorld();
    const mgr = new WaveManager({ supplyIntervalRangeSec: [999, 999] });

    // Let the wave spawn fully, then simulate one kill every 5 seconds by
    // dropping the living count (WaveManager derives kills from the delta).
    stepFor(mgr, world, 3);
    expect(world.living).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) {
      stepFor(mgr, world, 5);
      world.living = Math.max(1, world.living - 1);
    }

    // 20s since the last kill has not elapsed yet at this point in the test.
    expect(world.cleared).toBe(0);
  });
});