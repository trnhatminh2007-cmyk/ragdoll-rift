import type { HowlOptions } from 'howler';
import * as planck from 'planck';
import { describe, expect, it, vi } from 'vitest';
import {
  AudioManager,
  isIOSDevice,
  type HowlInstance,
  type HowlerGlobalLike,
} from '../src/audio/AudioManager';
import {
  CORPSE_DESPAWN_SEC,
  CRIT_DAMAGE_MULTIPLIER,
  CRIT_HIT_STOP_DURATION_MS,
  CRIT_IMPACT_SPEED_MPS,
  CRIT_WAR_HAMMER_SPEED_MPS,
  FIXED_DT_SEC,
  HIT_STOP_DURATION_MS,
  MAX_ACTIVE_ENEMIES,
  MAX_ACTIVE_RAGDOLLS,
  PLAYER_MAX_HP,
  POSITION_ITERATIONS,
  SPIKE_PIT_DEF,
  VELOCITY_ITERATIONS,
  type EnemyArchetypeId,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { ObjectPool } from '../src/core/ObjectPool';
import {
  PhysicsWorld,
  type CorpseFreezeSnapshot,
  type PhysicsStepOutput,
} from '../src/core/PhysicsWorld';
import {
  RAGDOLL_PART_NAMES,
  type RagdollFighter,
} from '../src/core/RagdollFactory';
import { WaveManager } from '../src/gameplay/WaveManager';
import { STARTER_WEAPONS } from '../src/gameplay/WeaponSystem';

function assertFiniteFighterTransforms(
  fighter: RagdollFighter,
  stepIndex: number,
): void {
  expect(fighter.destroyed).toBe(false);
  const torsoPos = fighter.bodies.torso.getPosition();
  const torsoAngle = fighter.bodies.torso.getAngle();
  expect(Number.isFinite(torsoPos.x), `step ${stepIndex} torso.x`).toBe(true);
  expect(Number.isFinite(torsoPos.y), `step ${stepIndex} torso.y`).toBe(true);
  expect(Number.isFinite(torsoAngle), `step ${stepIndex} torso.angle`).toBe(
    true,
  );

  for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
    const part = RAGDOLL_PART_NAMES[i];
    const body = fighter.bodies[part];
    const pos = body.getPosition();
    const angle = body.getAngle();
    expect(Number.isFinite(pos.x), `step ${stepIndex} ${part}.x`).toBe(true);
    expect(Number.isFinite(pos.y), `step ${stepIndex} ${part}.y`).toBe(true);
    expect(Number.isFinite(angle), `step ${stepIndex} ${part}.angle`).toBe(
      true,
    );

    const distFromTorso = Math.hypot(pos.x - torsoPos.x, pos.y - torsoPos.y);
    expect(
      distFromTorso,
      `step ${stepIndex} joint separation on ${part}`,
    ).toBeLessThan(3.0 * fighter.scale);
  }
}

function assertFiniteCorpseFreezeSnapshot(snap: CorpseFreezeSnapshot): void {
  expect(snap.fighterId).toBeGreaterThan(1);
  expect(Number.isFinite(snap.scale) && snap.scale > 0).toBe(true);
  const values: readonly number[] = [
    snap.torsoX,
    snap.torsoY,
    snap.torsoAngle,
    snap.headX,
    snap.headY,
    snap.headAngle,
    snap.leftArmX,
    snap.leftArmY,
    snap.leftArmAngle,
    snap.rightArmX,
    snap.rightArmY,
    snap.rightArmAngle,
    snap.leftLegX,
    snap.leftLegY,
    snap.leftLegAngle,
    snap.rightLegX,
    snap.rightLegY,
    snap.rightLegAngle,
  ];
  for (let i = 0; i < values.length; i++) {
    expect(Number.isFinite(values[i])).toBe(true);
  }
}

function positionFighterBodies(
  fighter: RagdollFighter,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const s = fighter.scale;
  fighter.bodies.torso.setTransform(new planck.Vec2(x, y), 0);
  fighter.bodies.head.setTransform(new planck.Vec2(x, y + 0.84 * s), 0);
  fighter.bodies.leftArm.setTransform(new planck.Vec2(x - 0.36 * s, y), 0);
  fighter.bodies.rightArm.setTransform(new planck.Vec2(x + 0.36 * s, y), 0);
  fighter.bodies.leftLeg.setTransform(
    new planck.Vec2(x - 0.18 * s, y - 0.86 * s),
    0,
  );
  fighter.bodies.rightLeg.setTransform(
    new planck.Vec2(x + 0.18 * s, y - 0.86 * s),
    0,
  );
  if (fighter.weaponBody !== null) {
    fighter.weaponBody.setTransform(
      new planck.Vec2(x + 0.36 * s, y - 0.8 * s),
      0,
    );
    fighter.weaponBody.setLinearVelocity(new planck.Vec2(vx, vy));
    fighter.weaponBody.setAngularVelocity(0);
  }
  for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
    const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
    body.setLinearVelocity(new planck.Vec2(vx, vy));
    body.setAngularVelocity(0);
  }
}

function cockWeaponUp(physics: PhysicsWorld, steps = 16): void {
  const input = createEmptyInputState();
  for (let s = 0; s < steps; s++) {
    const pPos = physics.player.bodies.torso.getPosition();
    input.aimActive = true;
    input.swingTriggered = false;
    input.pointerWorldX = pPos.x + 0.85;
    input.pointerWorldY = pPos.y + 1.5;
    physics.applyInput(input);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function performNormalHit(
  physics: PhysicsWorld,
  enemy: RagdollFighter,
): Readonly<PhysicsStepOutput> {
  // Moderate aim sweep without swingTriggered boost -> normal impact (2.0 <= relSpeed < 8.0 m/s)
  const input = createEmptyInputState();
  for (let s = 0; s < 14; s++) {
    const pPos = physics.player.bodies.torso.getPosition();
    input.aimActive = true;
    input.swingTriggered = false;
    input.moveX = 0;
    input.pointerWorldX = pPos.x + 0.9;
    input.pointerWorldY = pPos.y + 1.4;
    physics.applyInput(input);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }

  const pPos = physics.player.bodies.torso.getPosition();
  positionFighterBodies(enemy, pPos.x + 1.35, pPos.y);
  enemy.attackCooldownSec = 5.0;

  for (let s = 0; s < 24; s++) {
    const curP = physics.player.bodies.torso.getPosition();
    const curE = enemy.bodies.torso.getPosition();
    const t = Math.min(1, s / 12);
    input.aimActive = true;
    input.swingTriggered = false;
    input.moveX = 0;
    input.pointerWorldX = curE.x + 0.2;
    input.pointerWorldY = curP.y + 1.2 - t * 1.8;
    physics.applyInput(input);
    const out = physics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    if (out.impactCount > 0) {
      return out;
    }
  }

  throw new Error(
    `Failed to trigger normal weapon impact against fighter ${enemy.fighterId}.`,
  );
}

function performCritSwing(
  physics: PhysicsWorld,
  enemy: RagdollFighter,
  useHammerSpeed = false,
): Readonly<PhysicsStepOutput> {
  cockWeaponUp(physics, useHammerSpeed ? 22 : 16);

  const pPos = physics.player.bodies.torso.getPosition();
  const targetOffsetX = useHammerSpeed ? 1.42 : 0.95 + 0.4 * enemy.scale;
  positionFighterBodies(
    enemy,
    pPos.x + targetOffsetX,
    pPos.y,
    useHammerSpeed ? -5.8 : 0,
    0,
  );
  enemy.attackCooldownSec = 5.0;

  const input = createEmptyInputState();
  for (let s = 0; s < 28; s++) {
    const curP = physics.player.bodies.torso.getPosition();
    const curE = enemy.bodies.torso.getPosition();
    input.aimActive = true;
    input.moveX = 0;
    input.swingTriggered = s === 0 || s === 8;
    input.pointerWorldX = curE.x + 0.25;
    input.pointerWorldY = curP.y - 0.6;
    physics.applyInput(input);
    const out = physics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    if (out.impactCount > 0) {
      return out;
    }
  }

  throw new Error(
    `Failed to trigger crit weapon impact against fighter ${enemy.fighterId}.`,
  );
}

interface MockHowlRecord {
  options: HowlOptions;
  instance: HowlInstance;
  playCount: number;
  stopCount: number;
  unloadCount: number;
  lastVolume: number | undefined;
  lastRate: number | undefined;
  isPlayingFlag: boolean;
}

function createMockAudioHarness() {
  const records: MockHowlRecord[] = [];
  let nextSoundId = 1;

  const createHowl = (options: HowlOptions): HowlInstance => {
    const record: MockHowlRecord = {
      options,
      playCount: 0,
      stopCount: 0,
      unloadCount: 0,
      lastVolume: typeof options.volume === 'number' ? options.volume : undefined,
      lastRate: undefined,
      isPlayingFlag: false,
      instance: {
        play(): number {
          record.playCount += 1;
          record.isPlayingFlag = true;
          return nextSoundId++;
        },
        stop(): unknown {
          record.stopCount += 1;
          record.isPlayingFlag = false;
          return undefined;
        },
        volume(volume: number): unknown {
          record.lastVolume = volume;
          return undefined;
        },
        rate(rate: number): unknown {
          record.lastRate = rate;
          return undefined;
        },
        playing(): boolean {
          return record.isPlayingFlag;
        },
        unload(): unknown {
          record.unloadCount += 1;
          record.isPlayingFlag = false;
          return undefined;
        },
      },
    };
    records.push(record);
    return record.instance;
  };

  const resumeMock = vi.fn(() => Promise.resolve());
  const muteMock = vi.fn((_muted: boolean) => undefined);
  const howler: HowlerGlobalLike = {
    ctx: {
      state: 'suspended',
      resume: resumeMock,
    },
    mute: muteMock,
  };

  return {
    records,
    createHowl,
    howler,
    resumeMock,
    muteMock,
  };
}

describe('Week 4 Juice & Physics LOD', () => {
  it(
    'runs 50-enemy continuous spawn/kill stress test with <= 10 active ragdolls, 1.5s corpse freeze snapshots, and 0 Planck body/joint leaks',
    () => {
      const physics = new PhysicsWorld({ mode: 'combat' });
      physics.setStressImmortal(true);

      const baselineBodyCount = physics.world.getBodyCount();
      const baselineJointCount = physics.world.getJointCount();
      expect(physics.allFighters).toHaveLength(1);

      const archetypes: readonly EnemyArchetypeId[] = [
        'slime',
        'bat',
        'mummy',
        'golem_small',
      ];
      const idle = createEmptyInputState();

      let totalSpawned = 0;
      let totalKilledEvents = 0;
      let totalFreezeSnapshotsEmitted = 0;
      let sawCorpseLingeringBefore1500ms = false;
      let stepIndex = 0;

      // Continuously spawn up to 50 enemies and kill them in overlapping waves
      while (totalSpawned < 50 || physics.getLivingEnemyCount() > 0) {
        while (
          totalSpawned < 50 &&
          physics.getActiveEnemyCount() < MAX_ACTIVE_ENEMIES
        ) {
          const arch = archetypes[totalSpawned % archetypes.length];
          const laneX = 19.5 + (totalSpawned % 5) * 1.8;
          const laneY = arch === 'bat' ? 5.2 : 2.6;
          const spawned = physics.spawnEnemy(arch, laneX, laneY, 20);
          expect(spawned).toBe(true);
          totalSpawned += 1;
        }

        // Track pre-step dead fighters that should not freeze before CORPSE_DESPAWN_SEC
        const deadBeforeDespawn: number[] = [];
        for (let i = 0; i < physics.allFighters.length; i++) {
          const f = physics.allFighters[i];
          if (
            !f.isPlayer &&
            f.dead &&
            f.deathTimerSec + FIXED_DT_SEC < CORPSE_DESPAWN_SEC - 1e-6
          ) {
            deadBeforeDespawn.push(f.fighterId);
          }
        }

        physics.applyInput(idle);
        const out = physics.step(
          FIXED_DT_SEC,
          VELOCITY_ITERATIONS,
          POSITION_ITERATIONS,
        );
        stepIndex += 1;

        // Kill living enemies after step() (mirroring WaveManager.update order) so KillEvents are captured on stepOutput
        if (stepIndex % 3 === 1 && physics.getLivingEnemyCount() > 0) {
          physics.triggerShockwave(15.0, 4.0, 30.0, 200, 8.0);
        }

        expect(physics.allFighters.length).toBeLessThanOrEqual(
          MAX_ACTIVE_RAGDOLLS,
        );
        expect(physics.getActiveEnemyCount()).toBeLessThanOrEqual(
          MAX_ACTIVE_ENEMIES,
        );

        for (let i = 0; i < physics.allFighters.length; i++) {
          assertFiniteFighterTransforms(physics.allFighters[i], stepIndex);
        }

        for (let i = 0; i < deadBeforeDespawn.length; i++) {
          const lingering = physics.findFighterById(deadBeforeDespawn[i]);
          expect(lingering).not.toBeNull();
          sawCorpseLingeringBefore1500ms = true;
        }

        totalKilledEvents += out.killEventCount;
        for (let i = 0; i < out.corpseFreezeCount; i++) {
          assertFiniteCorpseFreezeSnapshot(out.corpseFreezes[i]);
          totalFreezeSnapshotsEmitted += 1;
        }

        if (stepIndex > 2500) {
          throw new Error(
            `50-enemy stress test exceeded safety step limit (spawned=${totalSpawned}, living=${physics.getLivingEnemyCount()}, frozen=${totalFreezeSnapshotsEmitted}).`,
          );
        }
      }

      expect(totalSpawned).toBe(50);
      expect(totalKilledEvents).toBe(50);
      expect(sawCorpseLingeringBefore1500ms).toBe(true);

      // Wait >= 1.5s (1.75s = 105 fixed steps) after the 50th enemy dies
      const settleSteps = Math.ceil((CORPSE_DESPAWN_SEC + 0.25) / FIXED_DT_SEC);
      for (let s = 0; s < settleSteps; s++) {
        physics.applyInput(idle);
        const out = physics.step(
          FIXED_DT_SEC,
          VELOCITY_ITERATIONS,
          POSITION_ITERATIONS,
        );
        stepIndex += 1;

        expect(physics.allFighters.length).toBeLessThanOrEqual(
          MAX_ACTIVE_RAGDOLLS,
        );
        for (let i = 0; i < physics.allFighters.length; i++) {
          assertFiniteFighterTransforms(physics.allFighters[i], stepIndex);
        }
        for (let i = 0; i < out.corpseFreezeCount; i++) {
          assertFiniteCorpseFreezeSnapshot(out.corpseFreezes[i]);
          totalFreezeSnapshotsEmitted += 1;
        }
      }

      expect(physics.allFighters).toHaveLength(1);
      expect(physics.getActiveEnemyCount()).toBe(0);
      expect(totalFreezeSnapshotsEmitted).toBe(50);
      expect(physics.world.getBodyCount()).toBe(baselineBodyCount);
      expect(physics.world.getJointCount()).toBe(baselineJointCount);
    },
    20_000,
  );

  it('distinguishes normal (70ms) vs crit/heavy (105ms) impacts, emits DamageEvent/KillEvent, and sets bossKilledThisStep on boss defeat', () => {
    expect(HIT_STOP_DURATION_MS).toBe(70);
    expect(CRIT_HIT_STOP_DURATION_MS).toBe(105);
    expect(CRIT_IMPACT_SPEED_MPS).toBe(8.0);
    expect(CRIT_WAR_HAMMER_SPEED_MPS).toBe(6.5);
    expect(CRIT_DAMAGE_MULTIPLIER).toBe(1.35);

    // 1. Normal hit with Knight Sword (relSpeed < 8.0 m/s -> 70ms hit-stop, isCrit: false)
    const normalWorld = new PhysicsWorld({ mode: 'combat' });
    const normalTarget = normalWorld.spawnEnemyFighter('mummy', 22.0, 2.6, 200)!;
    const normalOut = performNormalHit(normalWorld, normalTarget);
    expect(normalOut.impactCount).toBeGreaterThanOrEqual(1);
    const normalImpact = normalOut.impacts[0];
    expect(normalImpact.targetFighterId).toBe(normalTarget.fighterId);
    expect(normalImpact.relSpeed).toBeLessThan(CRIT_IMPACT_SPEED_MPS);
    expect(normalImpact.isCrit).toBe(false);
    expect(normalImpact.killedTarget).toBe(false);
    expect(normalOut.hitStopTriggeredMs).toBe(HIT_STOP_DURATION_MS);
    expect(normalOut.damageEventCount).toBeGreaterThanOrEqual(1);
    expect(normalOut.damageEvents[0].isCrit).toBe(false);
    expect(normalOut.damageEvents[0].isPlayerTarget).toBe(false);
    expect(normalOut.damageEvents[0].amount).toBe(normalImpact.damage);
    expect(normalOut.bossKilledThisStep).toBe(false);

    // 2. Crit hit with Knight Sword (relSpeed >= 8.0 m/s -> 105ms hit-stop, isCrit: true, CRIT_DAMAGE_MULTIPLIER)
    const critWorld = new PhysicsWorld({ mode: 'combat' });
    const critTarget = critWorld.spawnEnemyFighter('mummy', 22.0, 2.6, 200)!;
    const critOut = performCritSwing(critWorld, critTarget);
    expect(critOut.impactCount).toBeGreaterThanOrEqual(1);
    const critImpact = critOut.impacts[0];
    expect(critImpact.targetFighterId).toBe(critTarget.fighterId);
    expect(critImpact.relSpeed).toBeGreaterThanOrEqual(CRIT_IMPACT_SPEED_MPS);
    expect(critImpact.isCrit).toBe(true);
    expect(critImpact.damage).toBeGreaterThan(normalImpact.damage);
    expect(critOut.hitStopTriggeredMs).toBe(CRIT_HIT_STOP_DURATION_MS);
    expect(critOut.damageEventCount).toBeGreaterThanOrEqual(1);
    expect(critOut.damageEvents[0].isCrit).toBe(true);
    expect(critOut.damageEvents[0].amount).toBe(critImpact.damage);

    // 3. War Hammer triggers crit at heavy threshold (>= 6.5 m/s)
    const hammerWorld = new PhysicsWorld({ mode: 'combat' });
    hammerWorld.equipWeapon(STARTER_WEAPONS.war_hammer);
    const hammerTarget = hammerWorld.spawnEnemyFighter('slime', 22.0, 2.6, 200)!;
    const hammerOut = performCritSwing(hammerWorld, hammerTarget, true);
    expect(hammerOut.impactCount).toBeGreaterThanOrEqual(1);
    const hammerImpact = hammerOut.impacts[0];
    expect(hammerImpact.relSpeed).toBeGreaterThanOrEqual(
      CRIT_WAR_HAMMER_SPEED_MPS,
    );
    expect(hammerImpact.isCrit).toBe(true);
    expect(hammerOut.hitStopTriggeredMs).toBe(CRIT_HIT_STOP_DURATION_MS);

    // 4. Boss defeat emits KillEvent + bossKilledThisStep === true (both boss_golem & boss_dragon)
    const golemWorld = new PhysicsWorld({ mode: 'combat' });
    const bossGolem = golemWorld.spawnEnemyFighter('boss_golem', 22.0, 2.6, 10)!;
    const golemKillOut = performCritSwing(golemWorld, bossGolem);
    expect(golemKillOut.impacts[0].killedTarget).toBe(true);
    expect(golemKillOut.enemiesKilledThisStep).toBe(1);
    expect(golemKillOut.bossKilledThisStep).toBe(true);
    expect(golemKillOut.killEventCount).toBe(1);
    expect(golemKillOut.killEvents[0].fighterId).toBe(bossGolem.fighterId);
    expect(golemKillOut.killEvents[0].archetype).toBe('boss_golem');
    expect(golemKillOut.killEvents[0].isBoss).toBe(true);

    const dragonWorld = new PhysicsWorld({ mode: 'combat' });
    const bossDragon = dragonWorld.spawnEnemyFighter(
      'boss_dragon',
      22.0,
      2.6,
      10,
    )!;
    const dragonKillOut = performCritSwing(dragonWorld, bossDragon);
    expect(dragonKillOut.impacts[0].killedTarget).toBe(true);
    expect(dragonKillOut.bossKilledThisStep).toBe(true);
    expect(dragonKillOut.killEventCount).toBe(1);
    expect(dragonKillOut.killEvents[0].archetype).toBe('boss_dragon');
    expect(dragonKillOut.killEvents[0].isBoss).toBe(true);
  });

  it(
    'runs Wave 10 Stress preset with 1 boss_dragon + 8 enemies, keeps player immortal, and replenishes fallen enemies without ending run',
    () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveManager = new WaveManager({ rng: () => 0.3 });
    const idle = createEmptyInputState();

    waveManager.startWave10Stress(physics);

    expect(waveManager.isWave10Stress).toBe(true);
    expect(waveManager.currentWave).toBe(10);
    expect(waveManager.runState).toBe('playing');
    expect(physics.allFighters).toHaveLength(MAX_ACTIVE_RAGDOLLS);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);

    const initialBoss = waveManager.getActiveBoss(physics);
    expect(initialBoss).not.toBeNull();
    expect(initialBoss!.archetype).toBe('boss_dragon');

    let nonBossCount = 0;
    let bossCount = 0;
    for (let i = 0; i < physics.allFighters.length; i++) {
      const f = physics.allFighters[i];
      if (f.isPlayer) {
        continue;
      }
      if (f.archetype === 'boss_dragon') {
        bossCount += 1;
      } else {
        nonBossCount += 1;
      }
    }
    expect(bossCount).toBe(1);
    expect(nonBossCount).toBe(8);

    // Stress immortality prevents lethal damage & spike_pit death, and WaveManager heals player when < 50% HP
    expect(physics.damagePlayer(9999, 0, 0)).toBe(true);
    expect(physics.player.hp).toBe(1);
    expect(physics.player.dead).toBe(false);
    expect(physics.isPlayerDead()).toBe(false);

    waveManager.update(FIXED_DT_SEC, physics);
    expect(physics.player.hp).toBe(PLAYER_MAX_HP);
    expect(physics.getPlayerHpFraction()).toBe(1);

    // Spike pit launches immortal player upward instead of killing
    positionFighterBodies(physics.player, SPIKE_PIT_DEF.centerX, 1.85);
    physics.applyInput(idle);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    waveManager.update(FIXED_DT_SEC, physics);
    expect(physics.player.dead).toBe(false);
    expect(physics.player.hp).toBeGreaterThanOrEqual(1);
    expect(physics.player.bodies.torso.getLinearVelocity().y).toBeGreaterThan(
      5.0,
    );

    // Wipe out all 9 enemies (including boss_dragon), then step through 1.5s corpse freeze + stagger replenishment
    physics.triggerShockwave(15.0, 4.0, 30.0, 500, 12.0);
    expect(physics.getLivingEnemyCount()).toBe(0);

    const replenishSteps = 450; // 7.5s > 1.5s corpse freeze + 9 * 0.55s stagger
    for (let s = 0; s < replenishSteps; s++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveManager.update(FIXED_DT_SEC, physics);
      expect(waveManager.runState).toBe('playing');
      expect(waveManager.currentWave).toBe(10);
      expect(physics.player.dead).toBe(false);
      expect(physics.allFighters.length).toBeLessThanOrEqual(
        MAX_ACTIVE_RAGDOLLS,
      );
    }

    expect(waveManager.totalKilled).toBeGreaterThanOrEqual(9);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);
    expect(physics.allFighters).toHaveLength(MAX_ACTIVE_RAGDOLLS);
    const replenishedBoss = waveManager.getActiveBoss(physics);
    expect(replenishedBoss).not.toBeNull();
    expect(replenishedBoss!.archetype).toBe('boss_dragon');
  }, 15_000);

  it('verifies ObjectPool capacity, activeItemsView, reuse, and releaseAll()', () => {
    interface PooledTestItem {
      value: number;
      resetCalls: number;
    }

    const pool = new ObjectPool<PooledTestItem>(
      () => ({ value: 0, resetCalls: 0 }),
      (item) => {
        item.value = 0;
        item.resetCalls += 1;
      },
      3,
    );

    expect(pool.capacity).toBe(3);
    expect(pool.activeCount).toBe(0);
    expect(pool.activeItemsView).toHaveLength(0);

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    a.value = 10;
    b.value = 20;
    c.value = 30;
    expect(pool.activeCount).toBe(3);
    expect(pool.capacity).toBe(3);
    expect(pool.activeItemsView).toHaveLength(3);

    // Auto-growth beyond initial capacity
    const d = pool.acquire();
    d.value = 40;
    expect(pool.activeCount).toBe(4);
    expect(pool.capacity).toBe(4);

    // Release resets item and allows reuse without growing capacity
    pool.release(b);
    expect(b.value).toBe(0);
    expect(b.resetCalls).toBe(1);
    expect(pool.activeCount).toBe(3);
    expect(pool.capacity).toBe(4);

    // Releasing an already-released item is a safe no-op
    pool.release(b);
    expect(b.resetCalls).toBe(1);
    expect(pool.activeCount).toBe(3);

    const reused = pool.acquire();
    expect(reused).toBe(b);
    expect(pool.activeCount).toBe(4);
    expect(pool.capacity).toBe(4);

    pool.releaseAll();
    expect(pool.activeCount).toBe(0);
    expect(pool.capacity).toBe(4);
    expect(pool.activeItemsView).toHaveLength(0);
    expect(a.value).toBe(0);
    expect(c.value).toBe(0);
    expect(d.value).toBe(0);
  });

  it('verifies AudioManager relative paths, iOS html5 detection, unlock/resume, mute toggle, [0, 1] volume clamping, and destroy()', () => {
    // 1. iOS detection utility
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
        platform: 'iPhone',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
        platform: 'iPad',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(false);

    // 2. Desktop AudioManager instance with injected mocks
    const desktopHarness = createMockAudioHarness();
    const desktopAudio = new AudioManager({
      createHowl: desktopHarness.createHowl,
      howler: desktopHarness.howler,
      navigator: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Win32',
        maxTouchPoints: 0,
      },
    });

    expect(desktopAudio.isIOS).toBe(false);
    expect(desktopAudio.isMuted).toBe(false);
    expect(desktopAudio.isUnlocked).toBe(false);
    expect(desktopHarness.records).toHaveLength(18);

    const expectedPaths = [
      './assets/audio/swing_knight_sword.mp3',
      './assets/audio/swing_war_hammer.mp3',
      './assets/audio/swing_long_spear.mp3',
      './assets/audio/swing_frying_pan.mp3',
      './assets/audio/swing_laser_sword.mp3',
      './assets/audio/swing_grenade_launcher.mp3',
      './assets/audio/hit.mp3',
      './assets/audio/death.mp3',
      './assets/audio/pickup.mp3',
      './assets/audio/player_hurt.mp3',
      './assets/audio/ui_click.mp3',
      './assets/audio/wave_start.mp3',
      './assets/audio/boss_spawn.mp3',
      './assets/audio/draft_open.mp3',
      './assets/audio/draft_pick.mp3',
      './assets/audio/victory.mp3',
      './assets/audio/game_over.mp3',
      './assets/audio/bgm.mp3',
    ];
    for (let i = 0; i < expectedPaths.length; i++) {
      expect(desktopHarness.records[i].options.src).toEqual([
        expectedPaths[i],
      ]);
      expect(desktopHarness.records[i].options.html5).toBe(false);
    }
    expect(desktopHarness.records[17].options.loop).toBe(true);

    // Unlock resumes suspended AudioContext and starts BGM
    desktopAudio.unlock();
    expect(desktopAudio.isUnlocked).toBe(true);
    expect(desktopHarness.resumeMock).toHaveBeenCalledTimes(1);
    expect(desktopHarness.records[17].playCount).toBe(1);

    // Play SFX with pitch rate & volumeScale
    desktopAudio.playSfx('hit', { rate: 0.85, volumeScale: 0.5 });
    expect(desktopHarness.records[6].playCount).toBe(1);
    expect(desktopHarness.records[6].lastRate).toBeCloseTo(0.85, 6);
    expect(desktopHarness.records[6].lastVolume).toBeCloseTo(0.375, 6);

    // Mute / unmute toggle
    expect(desktopAudio.toggleMute()).toBe(true);
    expect(desktopAudio.isMuted).toBe(true);
    expect(desktopHarness.muteMock).toHaveBeenLastCalledWith(true);

    desktopAudio.playSfx('swing_knight_sword');
    expect(desktopHarness.records[0].playCount).toBe(0);

    expect(desktopAudio.toggleMute()).toBe(false);
    expect(desktopAudio.isMuted).toBe(false);
    expect(desktopHarness.muteMock).toHaveBeenLastCalledWith(false);

    // Volume clamping [0, 1]
    desktopAudio.setSfxVolume(2.5);
    expect(desktopAudio.getSfxVolume()).toBe(1);
    desktopAudio.setSfxVolume(-0.2);
    expect(desktopAudio.getSfxVolume()).toBe(0);
    desktopAudio.setSfxVolume(0.6);
    expect(desktopAudio.getSfxVolume()).toBe(0.6);
    expect(desktopHarness.records[0].lastVolume).toBe(0.6);

    desktopAudio.setBgmVolume(1.5);
    expect(desktopAudio.getBgmVolume()).toBe(1);
    desktopAudio.setBgmVolume(-3);
    expect(desktopAudio.getBgmVolume()).toBe(0);
    desktopAudio.setBgmVolume(0.25);
    expect(desktopAudio.getBgmVolume()).toBe(0.25);
    expect(desktopHarness.records[17].lastVolume).toBe(0.25);

    // Destroy stops and unloads all Howl instances
    desktopAudio.destroy();
    for (let i = 0; i < desktopHarness.records.length; i++) {
      expect(desktopHarness.records[i].stopCount).toBeGreaterThanOrEqual(1);
      expect(desktopHarness.records[i].unloadCount).toBe(1);
    }

    // 3. iOS AudioManager instance passes html5: true to all Howl instances
    const iosHarness = createMockAudioHarness();
    const iosAudio = new AudioManager({
      createHowl: iosHarness.createHowl,
      howler: iosHarness.howler,
      navigator: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
        platform: 'iPhone',
        maxTouchPoints: 5,
      },
    });
    expect(iosAudio.isIOS).toBe(true);
    expect(iosHarness.records).toHaveLength(18);
    for (let i = 0; i < iosHarness.records.length; i++) {
      expect(iosHarness.records[i].options.html5).toBe(true);
    }
    iosAudio.destroy();

    // Deferred init: automatic cues before the first gesture must not create a
    // single Howl (and therefore no AudioContext), then unlock() builds them.
    const deferredHarness = createMockAudioHarness();
    const deferredAudio = new AudioManager({
      createHowl: deferredHarness.createHowl,
      howler: deferredHarness.howler,
      deferHowlInit: true,
    });
    expect(deferredHarness.records).toHaveLength(0);
    deferredAudio.playSfx('wave_start');
    deferredAudio.playSfx('boss_spawn');
    expect(deferredHarness.records).toHaveLength(0);
    deferredAudio.unlock();
    expect(deferredHarness.records).toHaveLength(18);
    deferredAudio.destroy();
  });
});
