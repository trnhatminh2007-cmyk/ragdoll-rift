import { describe, expect, it } from 'vitest';
import {
  ARENA_FLOOR_Y_M,
  ARENA_HEIGHT_M,
  ARENA_WIDTH_M,
  BOSS_TELEGRAPH_DURATION_SEC,
  DRAGON_DIVE_DURATION_SEC,
  DRAGON_FIREBALL_COUNT,
  DRAGON_ROAR_STUN_SEC,
  ENEMY_ARCHETYPES,
  ENEMY_KILL_BASE_GOLD,
  ENEMY_KILL_BASE_XP,
  FIXED_DT_SEC,
  GOLEM_CHARGE_HIT_RANGE_M,
  GOLEM_SLAM_HIT_STOP_MS,
  GOLEM_SLAM_RADIUS_M,
  OFFSCREEN_RECYCLE_MARGIN_PX,
  PIXELS_PER_METER,
  PLAYER_MAX_HP,
  POSITION_ITERATIONS,
  REVIVE_INVULN_DURATION_SEC,
  ROGUELITE_BOSS_HP,
  SPIKE_PIT_DEF,
  VELOCITY_ITERATIONS,
  WAVE_CLEAR_BASE_GOLD,
  WAVE_CLEAR_BASE_XP,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import {
  PhysicsWorld,
  type PhysicsStepOutput,
} from '../src/core/PhysicsWorld';
import { UpgradeSystem } from '../src/gameplay/UpgradeSystem';
import { WaveManager } from '../src/gameplay/WaveManager';
import type {
  BossInfoSnapshot,
  PositionSnapshot,
  WaveWorldPort,
} from '../src/gameplay/WaveTypes';
import { STARTER_WEAPONS } from '../src/gameplay/WeaponSystem';

class MockWaveWorld implements WaveWorldPort {
  living = 0;
  playerDead = false;
  playerPos: PositionSnapshot = { x: 6, y: 2.6 };
  playerHpFraction = 1;
  lastSpawnedArchetype: string | null = null;
  lastSpawnedMaxHp: number | undefined = undefined;
  spawnedHistory: Array<{ archetype: string; maxHp?: number }> = [];
  barrelRespawns = 0;
  stressImmortal = false;
  appliedModifiersCount = 0;
  pickedCardCalls: Array<{ cardId: string; stackCount: number }> = [];

  spawnEnemy(
    archetype: string,
    _spawnX: number,
    _spawnY: number,
    maxHpOverride?: number,
  ): boolean {
    this.living += 1;
    this.lastSpawnedArchetype = archetype;
    this.lastSpawnedMaxHp = maxHpOverride;
    this.spawnedHistory.push({ archetype, maxHp: maxHpOverride });
    return true;
  }

  getActiveEnemyCount(): number {
    return this.living;
  }

  getLivingEnemyCount(): number {
    return this.living;
  }

  isPlayerDead(): boolean {
    return this.playerDead;
  }

  getPlayerPosition(out: PositionSnapshot): boolean {
    out.x = this.playerPos.x;
    out.y = this.playerPos.y;
    return true;
  }

  getActiveBossInfo(_out: BossInfoSnapshot): boolean {
    return false;
  }

  healPlayerFraction(_fraction: number): number {
    return 0;
  }

  getPlayerHpFraction(): number {
    return this.playerHpFraction;
  }

  setStressImmortal(enabled: boolean): void {
    this.stressImmortal = enabled;
  }

  respawnBarrels(): void {
    this.barrelRespawns += 1;
  }

  triggerShockwave(): number {
    return 0;
  }

  applyUpgradeModifiers(): void {
    this.appliedModifiersCount += 1;
  }

  onUpgradeCardPicked(cardId: string, newStackCount: number): void {
    this.pickedCardCalls.push({ cardId, stackCount: newStackCount });
  }
}

function stepWorld(
  physics: PhysicsWorld,
  steps: number,
  perStepInput?: (stepIdx: number) => void,
): PhysicsStepOutput {
  let last!: PhysicsStepOutput;
  for (let i = 0; i < steps; i++) {
    perStepInput?.(i);
    last = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
  return last;
}

describe('Week 5 Bosses, Roguelite WaveManager & Upgrade Combat Effects (M2)', () => {
  it('triggers drafting after Waves 1, 3, 5, 7, pauses spawns/supply drops while drafting, scales bosses to 500/1500 HP, and tracks runGold/runXp', () => {
    const upgradeSystem = new UpgradeSystem({ rng: () => 0 });
    const world = new MockWaveWorld();
    const wm = new WaveManager({
      upgradeSystem,
      enableRoguelite: true,
      supplyIntervalRangeSec: [2.0, 2.0],
      rng: () => 0,
    });

    const draftWaves: number[] = [];

    for (let wave = 1; wave <= 10; wave++) {
      expect(wm.currentWave).toBe(wave);
      expect(wm.runState).toBe('playing');

      // Drain spawn queue completely and clear enemies each tick
      for (let tick = 0; tick < 60; tick++) {
        wm.update(0.6, world);
        world.living = 0;
        if (wm.queuedCount === 0) {
          wm.update(0.016, world);
        }
        if (wm.runState !== 'playing') {
          break;
        }
      }

      if (wave === 10) {
        expect(wm.runState).toBe('victory');
        break;
      }

      expect(wm.runState).toBe('wave_clear');
      wm.update(1.6, world);

      if (wave === 1 || wave === 3 || wave === 5 || wave === 7) {
        draftWaves.push(wave);
        expect(wm.runState).toBe('drafting');
        expect(upgradeSystem.isDraftOpen()).toBe(true);

        // Confirm update() is paused during drafting (no spawns, no supply events, wave does not advance)
        const preLiving = world.living;
        const preWave = wm.currentWave;
        wm.update(5.0, world);
        expect(wm.runState).toBe('drafting');
        expect(wm.currentWave).toBe(preWave);
        expect(world.living).toBe(preLiving);
        expect(wm.supplyEventCount).toBe(0);

        const picked = wm.confirmDraftPick(0, world);
        expect(picked).not.toBeNull();
        expect(wm.runState).toBe('playing');
        expect(wm.currentWave).toBe(wave + 1);
      } else {
        expect(wm.runState).toBe('playing');
        expect(wm.currentWave).toBe(wave + 1);
      }
    }

    expect(draftWaves).toEqual([1, 3, 5, 7]);
    expect(world.pickedCardCalls).toHaveLength(4);
    expect(world.appliedModifiersCount).toBe(4);

    // Check Roguelite boss HP overrides (Wave 5 = 500, Wave 10 = 1500)
    const golemSpawn = world.spawnedHistory.find((s) => s.archetype === 'boss_golem');
    const dragonSpawn = world.spawnedHistory.find((s) => s.archetype === 'boss_dragon');
    expect(golemSpawn?.maxHp).toBe(ROGUELITE_BOSS_HP.boss_golem);
    expect(dragonSpawn?.maxHp).toBe(ROGUELITE_BOSS_HP.boss_dragon);

    // Economy tracking (non-zero, scales with xp_gold_gain, resets on startRun)
    expect(wm.runGold).toBeGreaterThan(0);
    expect(wm.runXp).toBeGreaterThan(0);

    // Verify xp_gold_gain 1.5x scaling on Wave 1 clear
    const xpSystem = new UpgradeSystem({ rng: () => 0 });
    const xpWorld = new MockWaveWorld();
    const xpWm = new WaveManager({
      upgradeSystem: xpSystem,
      enableRoguelite: true,
      rng: () => 0,
    });
    xpSystem.applyStackCounts({ xp_gold_gain: 1 });
    for (let tick = 0; tick < 20; tick++) {
      xpWm.update(0.6, xpWorld);
      xpWorld.living = 0;
      if (xpWm.queuedCount === 0) {
        xpWm.update(0.016, xpWorld);
      }
      if (xpWm.runState !== 'playing') {
        break;
      }
    }
    const expectedGold =
      Math.round(ENEMY_KILL_BASE_GOLD * 2 * 1.5) +
      Math.round(ENEMY_KILL_BASE_GOLD * 1 * 1.5) * 3 +
      Math.round(WAVE_CLEAR_BASE_GOLD * 1 * 1.5);
    const expectedXp =
      Math.round(ENEMY_KILL_BASE_XP * 2 * 1.5) +
      Math.round(ENEMY_KILL_BASE_XP * 1 * 1.5) * 3 +
      Math.round(WAVE_CLEAR_BASE_XP * 1 * 1.5);
    expect(xpWm.runGold).toBe(expectedGold);
    expect(xpWm.runXp).toBe(expectedXp);

    xpWm.startRun();
    expect(xpWm.runGold).toBe(0);
    expect(xpWm.runXp).toBe(0);
    expect(xpSystem.getTotalStacksTaken()).toBe(0);
  });

  it('pulls active supply drops toward the player when magnet upgrade is active', () => {
    const upgradeSystem = new UpgradeSystem({ rng: () => 0 });
    const world = new MockWaveWorld();
    world.playerPos = { x: 6.0, y: 2.6 };

    const wm = new WaveManager({
      upgradeSystem,
      enableRoguelite: true,
      supplyIntervalRangeSec: [0.05, 0.05],
      rng: () => 0.1, // spawns on left zone around x=3.8, near player at x=6.0
    });
    upgradeSystem.applyStackCounts({ magnet: 3 }); // 12.0m radius, 12.0 m/s

    // Keep Wave 1 active so updateSupplyDrops continues ticking
    world.living = 1;

    // Spawn supply drop and let it fall into magnet range
    let sawSpawn = false;
    let sawPickup = false;
    for (let i = 0; i < 60; i++) {
      wm.update(0.1, world);
      world.living = 1;
      for (let e = 0; e < wm.supplyEventCount; e++) {
        const ev = wm.supplyEvents[e];
        if (ev.kind === 'spawn') sawSpawn = true;
        if (ev.kind === 'heal_pickup' || ev.kind === 'shockwave_trigger') {
          sawPickup = true;
        }
      }
      if (sawPickup) break;
    }

    expect(sawSpawn).toBe(true);
    expect(sawPickup).toBe(true);
  });

  it('executes boss_golem 0.5s telegraph, slam AoE + hit-stop, and charge with spike_pit leap without suiciding', () => {
    const physics = new PhysicsWorld({ mode: 'combat', rng: () => 0.5 });
    // Week 8 spawn moved to x≈4; keep the golem inside slam trigger range.
    const golemX = physics.player.bodies.torso.getPosition().x + 2.5;
    const golem = physics.spawnEnemyFighter('boss_golem', golemX, 3.0, 500);
    expect(golem).not.toBeNull();
    expect(golem!.maxHp).toBe(500);
    expect(golem!.massScale).toBe(5.0);
    expect(ENEMY_ARCHETYPES.boss_golem.massScale).toBe(5.0);

    let sawTelegraph = false;
    let telegraphTimerObserved = 0;
    let sawSlam = false;
    let slamHitStopMs = 0;
    const initialPlayerHp = physics.player.hp;

    // Close range -> first special (bossAttackCursor=0) is slam
    for (let i = 0; i < 240; i++) {
      const out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (golem!.bossActionState === 'telegraph' && golem!.bossActionKind === 'slam') {
        if (!sawTelegraph) {
          telegraphTimerObserved = golem!.bossActionTimerSec;
        }
        sawTelegraph = true;
      }
      for (let e = 0; e < out.specialEventCount; e++) {
        const ev = out.specialEvents[e];
        if (ev.kind === 'boss_slam') {
          sawSlam = true;
          expect(ev.radiusM).toBeCloseTo(GOLEM_SLAM_RADIUS_M, 5);
          slamHitStopMs = out.hitStopTriggeredMs;
        }
      }
      if (sawSlam) break;
    }

    expect(sawTelegraph).toBe(true);
    expect(telegraphTimerObserved).toBeCloseTo(BOSS_TELEGRAPH_DURATION_SEC, 1);
    expect(sawSlam).toBe(true);
    expect(slamHitStopMs).toBeGreaterThanOrEqual(GOLEM_SLAM_HIT_STOP_MS);
    expect(physics.player.hp).toBeLessThan(initialPlayerHp);

    // Second test: place player far right across spike_pit so golem charges across [13.2, 16.8]
    const chargeWorld = new PhysicsWorld({ mode: 'combat', rng: () => 0.5 });
    const chargeGolem = chargeWorld.spawnEnemyFighter('boss_golem', 10.2, 2.8, 500)!;
    // Move player (including weaponBody) to right arena side x=24.0 so dist2D > GOLEM_SLAM_TRIGGER_RANGE_M
    for (const part of Object.values(chargeWorld.player.bodies)) {
      const p = part.getPosition();
      part.setTransform({ x: p.x + 18.0, y: p.y } as never, part.getAngle());
    }
    if (chargeWorld.player.weaponBody !== null) {
      const wp = chargeWorld.player.weaponBody.getPosition();
      chargeWorld.player.weaponBody.setTransform(
        { x: wp.x + 18.0, y: wp.y } as never,
        chargeWorld.player.weaponBody.getAngle(),
      );
    }
    chargeGolem.bossCooldownSec = 0.05;
    chargeGolem.bossAttackCursor = 1; // charge

    let sawChargeEvent = false;
    let sawChargeMoveAcrossPit = false;
    for (let i = 0; i < 650; i++) {
      const out = chargeWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let e = 0; e < out.specialEventCount; e++) {
        const ev = out.specialEvents[e];
        if (ev.kind === 'boss_charge') {
          sawChargeEvent = true;
          expect(ev.radiusM).toBeCloseTo(GOLEM_CHARGE_HIT_RANGE_M, 5);
        }
      }
      const gx = chargeGolem.bodies.torso.getPosition().x;
      if (gx > SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5) {
        sawChargeMoveAcrossPit = true;
      }
      if (sawChargeMoveAcrossPit) break;
    }

    expect(sawChargeEvent).toBe(true);
    expect(sawChargeMoveAcrossPit).toBe(true);
    expect(chargeGolem.dead).toBe(false);
  });

  it('executes boss_dragon 0.5s telegraph, pooled fireballs recycled > cameraBounds+100px, dive timing, and 0.8s roar stun', () => {
    const physics = new PhysicsWorld({ mode: 'combat', rng: () => 0.5 });
    const dragon = physics.spawnEnemyFighter('boss_dragon', 18.0, 5.0, 1500)!;
    expect(dragon.maxHp).toBe(1500);

    // 1. Trigger fireball telegraph -> spawn 2 pooled fireballs
    dragon.bossCooldownSec = 0.05;
    dragon.bossAttackCursor = 0; // fireball

    let sawFireballEvent = false;
    let sawFireballTelegraph = false;
    for (let i = 0; i < 120; i++) {
      const out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (dragon.bossActionState === 'telegraph' && dragon.bossActionKind === 'fireball') {
        sawFireballTelegraph = true;
      }
      for (let e = 0; e < out.specialEventCount; e++) {
        if (out.specialEvents[e].kind === 'boss_fireball') {
          sawFireballEvent = true;
        }
      }
      if (sawFireballEvent) break;
    }

    expect(sawFireballTelegraph).toBe(true);
    expect(sawFireballEvent).toBe(true);
    expect(physics.activeProjectiles.length).toBeGreaterThanOrEqual(DRAGON_FIREBALL_COUNT);
    expect(physics.activeProjectiles.every((p) => p.kind === 'fireball' && p.owner === 'enemy')).toBe(
      true,
    );

    // 2. Verify off-screen recycling (> cameraBounds + 100px) via recycleOutOfBoundsProjectiles
    const marginM = OFFSCREEN_RECYCLE_MARGIN_PX / PIXELS_PER_METER;
    // Wide bounds keep projectiles alive just outside arena bounds until beyond cameraBounds + 100px
    physics.recycleOutOfBoundsProjectiles(
      -marginM,
      ARENA_WIDTH_M + marginM,
      -marginM,
      ARENA_HEIGHT_M + marginM,
    );
    expect(physics.activeProjectiles.length).toBeGreaterThan(0);

    // Shrink bounds so active projectiles are outside cameraBounds + 100px -> recycled to ObjectPool
    physics.recycleOutOfBoundsProjectiles(0, 1, 0, 1);
    expect(physics.activeProjectiles.length).toBe(0);

    // 3. Verify dive timing (telegraph at 2.7s, dive attack at 3.2s for 0.85s)
    const diveWorld = new PhysicsWorld({ mode: 'combat', rng: () => 0.5 });
    const diveDragon = diveWorld.spawnEnemyFighter('boss_dragon', 18.0, 5.0, 1500)!;
    diveDragon.bossCooldownSec = 99; // isolate dive
    let sawDiveTelegraph = false;
    let sawDiveAttack = false;
    const totalDiveSteps = Math.round((3.2 + DRAGON_DIVE_DURATION_SEC + 0.1) / FIXED_DT_SEC);
    for (let i = 0; i < totalDiveSteps; i++) {
      diveWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (diveDragon.bossActionState === 'telegraph' && diveDragon.bossActionKind === 'dive') {
        sawDiveTelegraph = true;
      }
      if (diveDragon.bossActionState === 'attack' && diveDragon.bossActionKind === 'dive') {
        sawDiveAttack = true;
      }
    }
    expect(sawDiveTelegraph).toBe(true);
    expect(sawDiveAttack).toBe(true);

    // 4. Verify roar stun (0.8s stunTimerSec blocks player movement & swing)
    const roarWorld = new PhysicsWorld({ mode: 'combat', rng: () => 0.5 });
    const roarDragon = roarWorld.spawnEnemyFighter('boss_dragon', 7.5, 4.0, 1500)!;
    roarDragon.bossCooldownSec = 0.05;
    roarDragon.bossAttackCursor = 1; // roar when within DRAGON_ROAR_RADIUS_M

    let sawRoar = false;
    for (let i = 0; i < 120; i++) {
      const out = roarWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let e = 0; e < out.specialEventCount; e++) {
        if (out.specialEvents[e].kind === 'boss_roar') {
          sawRoar = true;
        }
      }
      if (sawRoar) break;
    }

    expect(sawRoar).toBe(true);
    expect(roarWorld.player.stunTimerSec).toBeCloseTo(DRAGON_ROAR_STUN_SEC, 1);

    const stunInput = createEmptyInputState();
    stunInput.moveX = 1;
    stunInput.jumpPressed = true;
    stunInput.swingTriggered = true;
    roarWorld.applyInput(stunInput);
    const stunnedOut = roarWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    expect(stunnedOut.swingTriggeredThisStep).toBe(false);
    expect(roarWorld.player.walkPhase).toBe(0);
  });

  it('executes Offense & Utility upgrade cards in PhysicsWorld (giant_weapon, split_strike, crit_rate, crit_lifesteal, chain_lightning, explosive_kills, low_gravity, extra_jump)', () => {
    const upgrades = new UpgradeSystem({ rng: () => 0 });
    upgrades.applyStackCounts({
      giant_weapon: 2, // 1.9x scale & KB
      split_strike: 3, // 3 slashes
      crit_rate: 3, // +45% crit
      crit_lifesteal: 2, // 30% crit heal
      chain_lightning: 2, // 2 arcs
      explosive_kills: 2, // radial blast on kill
      low_gravity: 3, // 0.5x gravity
      extra_jump: 2, // +2 air jumps
    });

    const physics = new PhysicsWorld({ mode: 'combat', rng: () => 0 });
    const baseWeaponMass = physics.player.weaponBody!.getMass();
    physics.applyUpgradeModifiers(upgrades.modifiers);
    physics.onUpgradeCardPicked('giant_weapon', 2, upgrades.modifiers);

    expect(physics.weaponScaleMult).toBeCloseTo(1.9, 5);
    // Mass remains unchanged so War Hammer doesn't droop
    expect(physics.player.weaponBody!.getMass()).toBeCloseTo(baseWeaponMass, 4);

    // Damage player slightly so crit_lifesteal can heal
    physics.damagePlayer(30, 0, 0);
    physics.player.invulnTimerSec = 0;
    const hpBeforeCritHeal = physics.player.hp;

    // Spawn a cluster of enemies near player weapon arc (HP=28 survives slash so melee crit_lifesteal hits, then dies)
    const e1 = physics.spawnEnemyFighter('slime', 7.15, 2.6, 28)!;
    const e2 = physics.spawnEnemyFighter('slime', 8.3, 2.6, 50)!;
    const e3 = physics.spawnEnemyFighter('slime', 9.2, 2.6, 50)!;
    e1.attackCooldownSec = 99;
    e2.attackCooldownSec = 99;
    e3.attackCooldownSec = 99;

    let sawSlash = false;
    let sawLifesteal = false;
    let sawLightning = false;
    let sawExplosiveKill = false;

    const input = createEmptyInputState();

    for (let i = 0; i < 160; i++) {
      const pPos = physics.player.bodies.torso.getPosition();
      const phase = i % 16;
      input.moveX = 0;
      input.aimActive = true;
      input.pointerWorldX = pPos.x + 1.5;
      input.pointerWorldY = phase < 6 ? pPos.y + 1.4 : pPos.y - 0.8;
      input.swingTriggered = phase === 6;
      physics.applyInput(input);
      const out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (physics.activeProjectiles.some((p) => p.kind === 'slash')) {
        sawSlash = true;
      }
      if (out.lightningArcCount > 0) {
        sawLightning = true;
      }
      for (let s = 0; s < out.specialEventCount; s++) {
        const ev = out.specialEvents[s];
        if (ev.kind === 'lifesteal_heal') sawLifesteal = true;
        if (ev.kind === 'explosive_kill') sawExplosiveKill = true;
      }
      if (sawSlash && sawLifesteal && sawLightning && sawExplosiveKill) break;
    }

    expect(sawSlash).toBe(true);
    expect(sawLifesteal).toBe(true);
    expect(sawLightning).toBe(true);
    expect(sawExplosiveKill).toBe(true);
    expect(physics.player.hp).toBeGreaterThan(hpBeforeCritHeal);
    expect(e1.dead).toBe(true);
    expect(e2.hp < 50 || e3.hp < 50).toBe(true);

    // Extra jump & Low gravity check
    const lowGravPhysics = new PhysicsWorld({ mode: 'combat', rng: () => 0 });
    const normalPhysics = new PhysicsWorld({ mode: 'combat', rng: () => 0 });
    const lowGravUpgrades = new UpgradeSystem();
    lowGravUpgrades.applyStackCounts({ low_gravity: 3, extra_jump: 2 });
    lowGravPhysics.applyUpgradeModifiers(lowGravUpgrades.modifiers);
    lowGravPhysics.onUpgradeCardPicked('extra_jump', 2, lowGravUpgrades.modifiers);

    // Launch both players upward and let them fall for 35 steps
    for (const part of Object.values(lowGravPhysics.player.bodies)) {
      part.setTransform({ x: part.getPosition().x, y: part.getPosition().y + 4.0 } as never, 0);
    }
    for (const part of Object.values(normalPhysics.player.bodies)) {
      part.setTransform({ x: part.getPosition().x, y: part.getPosition().y + 4.0 } as never, 0);
    }
    stepWorld(lowGravPhysics, 35);
    stepWorld(normalPhysics, 35);
    expect(lowGravPhysics.player.bodies.torso.getPosition().y).toBeGreaterThan(
      normalPhysics.player.bodies.torso.getPosition().y,
    );

    // Mid-air extra jump test while genuinely airborne (flush 2 steps first so stale floor contact clears)
    for (const part of Object.values(lowGravPhysics.player.bodies)) {
      const p = part.getPosition();
      part.setTransform({ x: p.x, y: p.y + 5.0 } as never, 0);
      part.setLinearVelocity({ x: 0, y: 0 } as never);
    }
    if (lowGravPhysics.player.weaponBody !== null) {
      const wp = lowGravPhysics.player.weaponBody.getPosition();
      lowGravPhysics.player.weaponBody.setTransform({ x: wp.x, y: wp.y + 5.0 } as never, 0);
      lowGravPhysics.player.weaponBody.setLinearVelocity({ x: 0, y: 0 } as never);
    }
    lowGravPhysics.applyInput(createEmptyInputState());
    stepWorld(lowGravPhysics, 2);
    expect(lowGravPhysics.player.grounded).toBe(false);
    lowGravPhysics.player.airJumpsRemaining = 2;
    lowGravPhysics.player.jumpCooldownSec = 0;
    const airInput = createEmptyInputState();
    airInput.jumpPressed = true;
    lowGravPhysics.applyInput(airInput);
    lowGravPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    expect(lowGravPhysics.player.airJumpsRemaining).toBe(1);
    expect(lowGravPhysics.player.bodies.torso.getLinearVelocity().y).toBeGreaterThan(5.0);
  });

  it('executes Defense upgrade cards (max_hp, hp_regen, damage_reduction, kinetic_shield block+reflect+recharge, cooldown_reduction, and revive on lethal hit & spike_pit)', () => {
    const upgrades = new UpgradeSystem();
    upgrades.applyStackCounts({
      max_hp: 1, // +30 -> 130
      hp_regen: 3, // 6 HP/s
      damage_reduction: 2, // -30%
      kinetic_shield: 1, // 8s CD, 18 N*s reflect
      cooldown_reduction: 1, // 0.8x CD -> shield recharges faster
      revive: 2, // 55% HP revive
    });

    const physics = new PhysicsWorld({ mode: 'combat' });
    physics.equipWeapon(STARTER_WEAPONS.knight_sword);
    physics.applyUpgradeModifiers(upgrades.modifiers);
    physics.onUpgradeCardPicked('max_hp', 1, upgrades.modifiers);
    physics.onUpgradeCardPicked('kinetic_shield', 1, upgrades.modifiers);

    expect(physics.player.maxHp).toBe(130);
    expect(physics.player.hp).toBe(130);
    expect(physics.kineticShieldReady).toBe(true);

    // Spawn nearby enemy to test kinetic_shield reflect. Week 8 moved the
    // player spawn, so anchor the slime to the player instead of a fixed X.
    const shieldPlayerX = physics.player.bodies.torso.getPosition().x;
    const nearbyEnemy = physics.spawnEnemyFighter(
      'slime',
      shieldPlayerX + 1.2,
      2.6,
      50,
    )!;
    const blocked = physics.damagePlayer(20, 0, 0);
    expect(blocked).toBe(false);
    expect(physics.player.hp).toBe(130);
    expect(physics.kineticShieldReady).toBe(false);
    expect(nearbyEnemy.bodies.torso.getLinearVelocity().x).toBeGreaterThan(1.0);

    // Damage reduction (-30% on 20 => 14 dmg => 116 HP)
    const dealt = physics.damagePlayer(20, 0, 0);
    expect(dealt).toBe(true);
    expect(physics.player.hp).toBe(116);

    // HP Regen (+6 HP/s over ~1.03s => +6 HP)
    physics.player.invulnTimerSec = 0;
    stepWorld(physics, 62);
    expect(physics.player.hp).toBeGreaterThanOrEqual(121);

    // Cooldown reduction speeds up Kinetic Shield recharge (8.0s * 0.8 = 6.4s)
    let recharged = false;
    for (let i = 0; i < 400; i++) {
      const out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let s = 0; s < out.specialEventCount; s++) {
        if (out.specialEvents[s].kind === 'shield_recharge') {
          recharged = true;
        }
      }
      if (recharged) break;
    }
    expect(recharged).toBe(true);
    expect(physics.kineticShieldReady).toBe(true);

    // Revive on lethal hit (after breaking shield)
    physics.damagePlayer(10, 0, 0); // consumes shield
    physics.player.invulnTimerSec = 0;
    physics.damagePlayer(500, 0, 0); // lethal hit -> revive!
    expect(physics.player.dead).toBe(false);
    expect(physics.player.hp).toBe(Math.round(130 * 0.55));
    expect(physics.player.invulnTimerSec).toBeCloseTo(REVIVE_INVULN_DURATION_SEC, 2);

    // Second lethal hit in the same run kills player
    physics.player.invulnTimerSec = 0;
    physics.damagePlayer(500, 0, 0);
    expect(physics.player.dead).toBe(true);

    // Revive on spike_pit lifts player safely above pit without instant re-kill
    const pitPhysics = new PhysicsWorld({ mode: 'combat' });
    const pitUpgrades = new UpgradeSystem();
    pitUpgrades.applyStackCounts({ revive: 1 }); // 35% HP
    pitPhysics.applyUpgradeModifiers(pitUpgrades.modifiers);

    // Move player directly into center spike_pit
    for (const part of Object.values(pitPhysics.player.bodies)) {
      part.setTransform({ x: SPIKE_PIT_DEF.centerX, y: ARENA_FLOOR_Y_M + 0.35 } as never, 0);
    }

    let sawReviveBurst = false;
    for (let i = 0; i < 20; i++) {
      const out = pitPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let s = 0; s < out.specialEventCount; s++) {
        if (out.specialEvents[s].kind === 'revive_burst') {
          sawReviveBurst = true;
        }
      }
    }

    expect(sawReviveBurst).toBe(true);
    expect(pitPhysics.player.dead).toBe(false);
    expect(pitPhysics.player.hp).toBe(Math.round(PLAYER_MAX_HP * 0.35));
    expect(pitPhysics.player.bodies.torso.getPosition().y).toBeGreaterThan(
      ARENA_FLOOR_Y_M + 1.5,
    );
  });
});
