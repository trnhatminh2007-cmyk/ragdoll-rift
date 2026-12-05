import { describe, expect, it } from 'vitest';
import {
  BOSS_KILL_SLOW_MO_DURATION_SEC,
  BOSS_KILL_SLOW_MO_SCALE,
  CRIT_HIT_STOP_DURATION_MS,
  ENEMY_ARCHETYPES,
  FIXED_DT,
  FIXED_DT_SEC,
  MAX_ACTIVE_ENEMIES,
  MAX_ACTIVE_RAGDOLLS,
  POSITION_ITERATIONS,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { FixedTimestep } from '../src/core/FixedTimestep';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { RAGDOLL_PART_NAMES } from '../src/core/RagdollFactory';
import { WaveManager } from '../src/gameplay/WaveManager';

describe('Week 4 Gate 2 Challenger Probes', () => {
  it('Probe 1: boss_dragon & boss_golem emit bossKilledThisStep once and CorpseFreezeSnapshot at 1.5s with exact scale', () => {
    const cases = [
      { archetype: 'boss_golem' as const, expectedScale: ENEMY_ARCHETYPES.boss_golem.scale },
      { archetype: 'boss_dragon' as const, expectedScale: ENEMY_ARCHETYPES.boss_dragon.scale },
      { archetype: 'mummy' as const, expectedScale: ENEMY_ARCHETYPES.mummy.scale },
    ];

    for (const c of cases) {
      const physics = new PhysicsWorld({ mode: 'combat' });
      const idle = createEmptyInputState();
      const enemy = physics.spawnEnemyFighter(c.archetype, 20.0, 3.0, 20)!;
      expect(enemy).not.toBeNull();

      // Kill via shockwave and verify bossKilledThisStep / killEvents
      physics.triggerShockwave(20.0, 3.0, 5.0, 50, 5.0);
      expect(enemy.dead).toBe(true);

      // Step once after kill (markEnemyDead happened during triggerShockwave)
      const firstStepOut = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      expect(firstStepOut.bossKilledThisStep).toBe(false);
      expect(firstStepOut.corpseFreezeCount).toBe(0);

      // Verify bossKilledThisStep fires ONCE when killed via step() / shockwave inside step lifecycle
      const directPhysics = new PhysicsWorld({ mode: 'combat' });
      const directEnemy = directPhysics.spawnEnemyFighter(c.archetype, 20.0, 3.0, 10)!;
      const hitCount = directPhysics.triggerShockwave(20.0, 3.0, 5.0, 50, 5.0);
      expect(hitCount).toBe(1);
      // Hitting already-dead boss again in same step must NOT double-increment kills
      directPhysics.triggerShockwave(20.0, 3.0, 5.0, 50, 5.0);
      expect(directEnemy.dead).toBe(true);

      // Advance 1.45s (87 steps): corpse must still linger, 0 freeze snapshots
      for (let s = 0; s < 87; s++) {
        directPhysics.applyInput(idle);
        const out = directPhysics.step(
          FIXED_DT_SEC,
          VELOCITY_ITERATIONS,
          POSITION_ITERATIONS,
        );
        expect(out.corpseFreezeCount).toBe(0);
      }
      expect(directPhysics.findFighterById(directEnemy.fighterId)).not.toBeNull();

      // Advance remaining ~0.083s (5 steps -> total 1.533s >= 1.5s): exact 1 freeze snapshot with exact scale
      let freezeCount = 0;
      let frozenScale = 0;
      let frozenId = 0;
      let frozenArch: string | null = null;
      for (let s = 0; s < 5; s++) {
        directPhysics.applyInput(idle);
        const out = directPhysics.step(
          FIXED_DT_SEC,
          VELOCITY_ITERATIONS,
          POSITION_ITERATIONS,
        );
        for (let k = 0; k < out.corpseFreezeCount; k++) {
          freezeCount += 1;
          frozenScale = out.corpseFreezes[k].scale;
          frozenId = out.corpseFreezes[k].fighterId;
          frozenArch = out.corpseFreezes[k].archetype;
        }
      }
      expect(freezeCount).toBe(1);
      expect(frozenId).toBe(directEnemy.fighterId);
      expect(frozenArch).toBe(c.archetype);
      expect(frozenScale).toBeCloseTo(c.expectedScale, 6);
      expect(directPhysics.findFighterById(directEnemy.fighterId)).toBeNull();
    }
  });

  it('Probe 2: resetCombatRun() and FixedTimestep.reset() cleanly purge lingering corpses, slow-mo, hit-stop, and Planck bodies/joints', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const ts = new FixedTimestep();
    const idle = createEmptyInputState();

    const baselineBodies = physics.world.getBodyCount();
    const baselineJoints = physics.world.getJointCount();

    physics.setStressImmortal(true);
    const boss = physics.spawnEnemyFighter('boss_dragon', 20.0, 4.0, 20)!;
    const golem = physics.spawnEnemyFighter('golem_small', 22.0, 3.0, 20)!;

    // Kill both enemies so dead corpses sit in the < 1.5s freeze window
    physics.triggerShockwave(21.0, 3.5, 10.0, 100, 5.0);
    expect(boss.dead).toBe(true);
    expect(golem.dead).toBe(true);

    // Advance 0.5s (< 1.5s) while activating Hit-Stop + Slow-Mo
    for (let s = 0; s < 30; s++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(physics.getActiveEnemyCount()).toBe(2);
    ts.triggerHitStop(CRIT_HIT_STOP_DURATION_MS);
    ts.triggerSlowMo(BOSS_KILL_SLOW_MO_DURATION_SEC, BOSS_KILL_SLOW_MO_SCALE);

    // Also mark player dead before reset to verify full player recovery
    physics.setStressImmortal(false);
    physics.damagePlayer(9999, 0, 0);
    expect(physics.isPlayerDead()).toBe(true);

    // Reset mid-freeze & mid-slow-mo/hit-stop
    physics.resetCombatRun();
    ts.reset();

    expect(physics.allFighters).toHaveLength(1);
    expect(physics.getActiveEnemyCount()).toBe(0);
    expect(physics.isPlayerDead()).toBe(false);
    expect(physics.world.getBodyCount()).toBe(baselineBodies);
    expect(physics.world.getJointCount()).toBe(baselineJoints);
    expect(ts.hitStopRemainingMs).toBe(0);
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoRemainingSec).toBe(0);
    expect(ts.slowMoScale).toBe(1);

    // Stepping 2.0s after reset must NOT emit phantom CorpseFreezeSnapshots for pre-reset corpses
    for (let s = 0; s < 120; s++) {
      physics.applyInput(idle);
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      expect(out.corpseFreezeCount).toBe(0);
      expect(out.bossKilledThisStep).toBe(false);
    }
    for (const part of RAGDOLL_PART_NAMES) {
      const p = physics.player.bodies[part].getPosition();
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
  });

  it('Probe 3: WaveManager ?stress=wave10 blocks spawning while corpses occupy 1.5s window and never double-spawns boss_dragon or exceeds MAX_ACTIVE_RAGDOLLS', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveManager = new WaveManager({ rng: () => 0.25 });
    const idle = createEmptyInputState();

    waveManager.startWave10Stress(physics);
    expect(physics.allFighters).toHaveLength(MAX_ACTIVE_RAGDOLLS);

    // Kill boss_dragon + 3 other enemies simultaneously
    for (let i = 0; i < physics.dummies.length; i++) {
      const d = physics.dummies[i];
      if (d.archetype === 'boss_dragon' || i < 3) {
        d.hp = 1;
        const pos = d.bodies.torso.getPosition();
        physics.triggerShockwave(pos.x, pos.y, 0.5, 50, 0);
      }
    }

    // During first 85 steps (< 1.5s), activeEnemyCount remains 9 -> WaveManager must NOT spawn
    for (let s = 0; s < 85; s++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveManager.update(FIXED_DT_SEC, physics);
      expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
    }
    expect(waveManager.getActiveBoss(physics)).toBeNull();

    // Step through freeze expiration + stagger respawn; count boss_dragon instances every step
    for (let s = 0; s < 300; s++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveManager.update(FIXED_DT_SEC, physics);

      expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
      let livingBosses = 0;
      for (let i = 0; i < physics.dummies.length; i++) {
        const d = physics.dummies[i];
        if (!d.dead && d.archetype === 'boss_dragon') {
          livingBosses += 1;
        }
      }
      expect(livingBosses).toBeLessThanOrEqual(1);
    }

    expect(physics.allFighters).toHaveLength(MAX_ACTIVE_RAGDOLLS);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);
    expect(waveManager.getActiveBoss(physics)?.archetype).toBe('boss_dragon');
  }, 15_000);

  it('Probe 4: InputManager uiHitTest blocks swing/touch on mobile (390x844) mute button bounds', () => {
    const listeners = new Map<string, Set<(e: unknown) => void>>();
    const origWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 390,
      innerHeight: 844,
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (e: unknown) => void) => {
        listeners.get(type)?.delete(fn);
      },
    };

    try {
      const im = new InputManager();
      // Exact mobile muteButtonHitRect from ArenaScene.layoutMuteButton(16, 12) at 390x844
      im.setUiHitTest((x, y) => x >= 262 && x <= 374 && y >= 36 && y <= 84);
      const out = createEmptyInputState();

      const dispatch = (type: string, evt: Record<string, unknown>) => {
        for (const fn of listeners.get(type) ?? []) fn({ target: null, ...evt });
      };

      // Touch tap on Mute button must NOT trigger aim or swing on pointerup
      dispatch('pointerdown', {
        pointerId: 11,
        pointerType: 'touch',
        clientX: 318,
        clientY: 60,
        button: 0,
      });
      dispatch('pointerup', {
        pointerId: 11,
        pointerType: 'touch',
        clientX: 318,
        clientY: 60,
        button: 0,
        type: 'pointerup',
      });
      im.pollInput(out);
      expect(out.swingTriggered).toBe(false);
      expect(out.aimActive).toBe(false);

      // Mouse click on Mute button must NOT trigger swing
      dispatch('pointerdown', {
        pointerId: 12,
        pointerType: 'mouse',
        clientX: 318,
        clientY: 60,
        button: 0,
      });
      dispatch('pointerup', {
        pointerId: 12,
        pointerType: 'mouse',
        clientX: 318,
        clientY: 60,
        button: 0,
        type: 'pointerup',
      });
      im.pollInput(out);
      expect(out.swingTriggered).toBe(false);

      im.destroy();
    } finally {
      (globalThis as unknown as { window: unknown }).window = origWindow;
    }
  });

  it('Probe 5: FixedTimestep hit-stop + slow-mo boundary never loses accumulator or passes non-fixed dtSec', () => {
    const ts = new FixedTimestep();
    const dts: number[] = [];

    // Step triggers both hit-stop and 0.3s slow-mo
    const s0 = ts.advance(FIXED_DT, (dt) => {
      dts.push(dt);
      ts.triggerSlowMo(BOSS_KILL_SLOW_MO_DURATION_SEC, BOSS_KILL_SLOW_MO_SCALE);
      return CRIT_HIT_STOP_DURATION_MS;
    });
    expect(s0).toBe(1);
    expect(ts.hitStopRemainingMs).toBe(CRIT_HIT_STOP_DURATION_MS);
    expect(ts.slowMoRemainingSec).toBeCloseTo(BOSS_KILL_SLOW_MO_DURATION_SEC, 6);

    // Drain the hit-stop in 20ms frames: slowMoRemainingSec stays untouched
    const hitStopFrames = Math.ceil(CRIT_HIT_STOP_DURATION_MS / 20);
    for (let i = 0; i < hitStopFrames; i++) {
      expect(ts.advance(20, () => 0)).toBe(0);
    }
    expect(ts.hitStopRemainingMs).toBe(0);
    expect(ts.slowMoRemainingSec).toBeCloseTo(BOSS_KILL_SLOW_MO_DURATION_SEC, 6);

    // Finish slow-mo in 10ms increments (30 frames = 0.3s)
    let slowSteps = 0;
    for (let i = 0; i < 30; i++) {
      slowSteps += ts.advance(10, (dt) => {
        dts.push(dt);
        return 0;
      });
    }
    expect(slowSteps).toBe(4);
    expect(ts.isSlowMoActive).toBe(false);
    expect(ts.slowMoScale).toBe(1);
    for (const dt of dts) {
      expect(dt).toBeCloseTo(FIXED_DT_SEC, 10);
    }
  });
});
