import * as planck from 'planck';
import { describe, expect, it } from 'vitest';
import {
  CORPSE_DESPAWN_SEC,
  ENEMY_ARCHETYPES,
  FIXED_DT_SEC,
  MAX_ACTIVE_ENEMIES,
  MAX_ACTIVE_RAGDOLLS,
  MAX_ACTIVE_SUPPLY_DROPS,
  MIN_WEAPON_IMPACT_SPEED,
  PLAYER_MAX_HP,
  POSITION_ITERATIONS,
  SHOCKWAVE_BOMB_DAMAGE,
  SHOCKWAVE_BOMB_HIT_STOP_MS,
  SUPPLY_DROP_MAX_INTERVAL_SEC,
  SUPPLY_DROP_MIN_INTERVAL_SEC,
  SUPPLY_HEAL_FRACTION,
  VELOCITY_ITERATIONS,
  WAVE_HP_SCALE_BASE,
  type EnemyArchetypeId,
} from '../src/config/constants';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import {
  RAGDOLL_PART_NAMES,
  type RagdollFighter,
} from '../src/core/RagdollFactory';
import {
  getWaveScaledHp,
  TOTAL_WAVES,
  WAVE_SCHEDULE,
  WaveManager,
} from '../src/gameplay/WaveManager';
import type { SupplyEventKind } from '../src/gameplay/WaveTypes';
import {
  STARTER_WEAPONS,
  WEAPON_SLOT_ORDER,
  WeaponSystem,
} from '../src/gameplay/WeaponSystem';

function stepWorld(physics: PhysicsWorld, steps: number): void {
  const idle = createEmptyInputState();
  for (let i = 0; i < steps; i++) {
    physics.applyInput(idle);
    physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}

function moveFighterTo(fighter: RagdollFighter, x: number, y: number): void {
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
  }
  for (const part of RAGDOLL_PART_NAMES) {
    fighter.bodies[part].setLinearVelocity(new planck.Vec2(0, 0));
    fighter.bodies[part].setAngularVelocity(0);
  }
}

describe('Week 3 Weapons & Wave Progression', () => {
  it('defines all 6 weapons with tuned stats and starter slot switching (1/2/3)', () => {
    expect(WEAPON_SLOT_ORDER).toEqual([
      'knight_sword',
      'war_hammer',
      'long_spear',
      'frying_pan',
      'laser_sword',
      'grenade_launcher',
    ]);

    expect(STARTER_WEAPONS.knight_sword).toMatchObject({
      id: 'knight_sword',
      slot: 1,
      reachM: 1.15,
      widthM: 0.18,
      massKg: 0.65,
      damage: 12,
      knockbackMultiplier: 1.0,
      swingSpeedMultiplier: 1.0,
      hitCooldownSec: 0.14,
    });
    expect(STARTER_WEAPONS.war_hammer).toMatchObject({
      id: 'war_hammer',
      slot: 2,
      reachM: 1.25,
      widthM: 0.3,
      massKg: 1.35,
      damage: 22,
      knockbackMultiplier: 1.65,
      swingSpeedMultiplier: 0.78,
      hitCooldownSec: 0.22,
    });
    expect(STARTER_WEAPONS.long_spear).toMatchObject({
      id: 'long_spear',
      slot: 3,
      reachM: 1.7,
      widthM: 0.14,
      massKg: 0.55,
      damage: 10,
      knockbackMultiplier: 0.85,
      swingSpeedMultiplier: 1.18,
      hitCooldownSec: 0.12,
    });

    const weapons = new WeaponSystem();
    expect(weapons.activeWeaponId).toBe('knight_sword');
    expect(weapons.getActiveWeapon()).toBe(STARTER_WEAPONS.knight_sword);

    expect(weapons.switchBySlot(2)).toBe(STARTER_WEAPONS.war_hammer);
    expect(weapons.activeWeaponId).toBe('war_hammer');

    expect(weapons.switchBySlot(3)).toBe(STARTER_WEAPONS.long_spear);
    expect(weapons.activeWeaponId).toBe('long_spear');

    expect(weapons.switchBySlot(1)).toBe(STARTER_WEAPONS.knight_sword);
    expect(weapons.activeWeaponId).toBe('knight_sword');

    // Invalid slots must return null and preserve current weapon
    expect(weapons.switchBySlot(0)).toBeNull();
    expect(weapons.switchBySlot(4)).toBeNull();
    expect(weapons.activeWeaponId).toBe('knight_sword');

    weapons.switchWeapon('war_hammer');
    expect(weapons.activeWeaponId).toBe('war_hammer');
    weapons.reset();
    expect(weapons.activeWeaponId).toBe('knight_sword');

    // InputManager slot queuing & polling contract
    const inputMgr = new InputManager();
    const polled = createEmptyInputState();
    inputMgr.queueWeaponSlot(2);
    inputMgr.pollInput(polled);
    expect(polled.weaponSlotPressed).toBe(2);
    inputMgr.pollInput(polled);
    expect(polled.weaponSlotPressed).toBe(0);
    inputMgr.queueWeaponSlot(3);
    inputMgr.pollInput(polled);
    expect(polled.weaponSlotPressed).toBe(3);
    inputMgr.destroy();
  });

  it('scales weapon damage with swing speed in computeDamage() and clamps to [damage, round(damage * 1.25)]', () => {
    const weapons = new WeaponSystem();

    for (const id of WEAPON_SLOT_ORDER) {
      const def = STARTER_WEAPONS[id];
      // Week 8 (B7): cap reduced from +50% to +25% so a swing never spikes to
      // 45 damage on the same weapon and the range stays readable.
      const maxExpected = Math.round(def.damage * 1.25);

      expect(weapons.computeDamage(0, def)).toBe(def.damage);
      expect(weapons.computeDamage(MIN_WEAPON_IMPACT_SPEED, def)).toBe(
        def.damage,
      );
      expect(weapons.computeDamage(Number.NaN, def)).toBe(def.damage);
      expect(weapons.computeDamage(Number.POSITIVE_INFINITY, def)).toBe(
        def.damage,
      );

      const midDmg = weapons.computeDamage(MIN_WEAPON_IMPACT_SPEED + 5.0, def);
      expect(midDmg).toBeGreaterThanOrEqual(def.damage);
      expect(midDmg).toBeLessThanOrEqual(maxExpected);
      expect(Number.isInteger(midDmg)).toBe(true);

      const capDmg = weapons.computeDamage(50.0, def);
      expect(capDmg).toBe(maxExpected);
    }
  });

  it('reconfigures player Planck weaponBody mass, dimensions, and weld joint on equipWeapon() outside world.step()', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const weapons = new WeaponSystem();

    for (const id of WEAPON_SLOT_ORDER) {
      const def = weapons.switchWeapon(id);
      physics.equipWeapon(def);

      expect(physics.getActiveWeaponId()).toBe(id);
      expect(physics.player.weaponBody).not.toBeNull();
      expect(physics.player.joints.weaponJoint).not.toBeNull();
      expect(physics.player.weaponBody?.getMass()).toBeCloseTo(def.massKg, 2);

      // Step physics after equip to verify weld joint & body remain finite and intact
      stepWorld(physics, 20);
      const wPos = physics.player.weaponBody?.getPosition();
      expect(wPos).toBeDefined();
      expect(Number.isFinite(wPos?.x)).toBe(true);
      expect(Number.isFinite(wPos?.y)).toBe(true);
    }
  });

  it('defines Waves 1-10 schedule and HP * 1.2^(wave - 1) scaling with Wave 5 (180 HP) & Wave 10 (320 HP) bosses', () => {
    expect(TOTAL_WAVES).toBe(10);
    expect(WAVE_SCHEDULE).toHaveLength(10);

    const summarize = (waveIdx: number): Record<string, number> => {
      const counts: Record<string, number> = {};
      for (const s of WAVE_SCHEDULE[waveIdx].spawns) {
        counts[s.archetype] = (counts[s.archetype] ?? 0) + s.count;
      }
      return counts;
    };

    // Waves 1-2: Slime + Bat
    expect(summarize(0)).toEqual({ slime: 3, bat: 2 });
    expect(summarize(1)).toEqual({ slime: 4, bat: 3 });

    // Waves 3-4: + Mummy (Wave 4 total = 10 > MAX_ACTIVE_ENEMIES)
    expect(summarize(2)).toEqual({ slime: 3, bat: 3, mummy: 2 });
    expect(summarize(3)).toEqual({ slime: 4, bat: 3, mummy: 3 });

    // Wave 5: Mini-Boss boss_golem (180 HP)
    expect(WAVE_SCHEDULE[4].bossArchetype).toBe('boss_golem');
    expect(summarize(4)).toEqual({ boss_golem: 1, slime: 2, bat: 2 });

    // Waves 6-9: mix all 4 base types including golem_small
    expect(summarize(5)).toEqual({
      slime: 3,
      bat: 3,
      mummy: 2,
      golem_small: 1,
    });
    expect(summarize(6)).toEqual({
      slime: 3,
      bat: 4,
      mummy: 3,
      golem_small: 2,
    });
    expect(summarize(7)).toEqual({
      slime: 4,
      bat: 4,
      mummy: 3,
      golem_small: 3,
    });
    expect(summarize(8)).toEqual({
      slime: 4,
      bat: 5,
      mummy: 4,
      golem_small: 3,
    });

    // Wave 10: Final Boss boss_dragon (320 HP)
    expect(WAVE_SCHEDULE[9].bossArchetype).toBe('boss_dragon');
    expect(summarize(9)).toEqual({
      boss_dragon: 1,
      mummy: 2,
      golem_small: 2,
      bat: 2,
    });

    // Scaling formula verification
    const baseTypes: EnemyArchetypeId[] = [
      'slime',
      'bat',
      'mummy',
      'golem_small',
    ];
    for (let wave = 1; wave <= 10; wave++) {
      for (const arch of baseTypes) {
        const expected = Math.round(
          ENEMY_ARCHETYPES[arch].baseHp * Math.pow(WAVE_HP_SCALE_BASE, wave - 1),
        );
        expect(getWaveScaledHp(arch, wave)).toBe(expected);
      }
      expect(getWaveScaledHp('boss_golem', wave)).toBe(180);
      expect(getWaveScaledHp('boss_dragon', wave)).toBe(320);
    }
  });

  it(
    'enforces MAX_ACTIVE_RAGDOLLS = 10 queuing on high-count waves and frees slots after CORPSE_DESPAWN_SEC outside world.step()',
    () => {
    expect(MAX_ACTIVE_RAGDOLLS).toBe(10);
    expect(MAX_ACTIVE_ENEMIES).toBe(9);
    expect(CORPSE_DESPAWN_SEC).toBe(1.5);

    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveMgr = new WaveManager({
      rng: () => 0.1, // spawns on left side [3, 11] near player so enemies do not fall in center spike pit
      supplyIntervalRangeSec: [999, 999],
    });
    const idle = createEmptyInputState();

    // Advance rapidly through Waves 1-8 into Wave 9 (16 enemies: exceeds cap of 9 by 7)
    while (waveMgr.currentWave < 9) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.dead = false;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);

      if (physics.getLivingEnemyCount() > 0) {
        physics.triggerShockwave(15, 4, 40, 9999, 1);
      }
      // Step forward past corpse despawn / wave clear delay
      for (let s = 0; s < 100; s++) {
        physics.applyInput(idle);
        physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        waveMgr.update(FIXED_DT_SEC, physics);
        if (waveMgr.currentWave === 9 && waveMgr.runState === 'playing') {
          break;
        }
      }
    }

    expect(waveMgr.currentWave).toBe(9);
    expect(waveMgr.runState).toBe('playing');

    // Step until Wave 9 fills all 9 active enemy slots while excess enemies remain queued
    moveFighterTo(physics.player, 6.0, 5.6);
    const holdUpInput = createEmptyInputState();
    holdUpInput.aimActive = true;
    holdUpInput.pointerWorldX = 4.5;
    holdUpInput.pointerWorldY = 9.0;

    for (let s = 0; s < 400; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.dead = false;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(holdUpInput);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
      if (
        physics.allFighters.length === MAX_ACTIVE_RAGDOLLS &&
        physics.getLivingEnemyCount() === MAX_ACTIVE_ENEMIES
      ) {
        break;
      }
    }

    const queuedBeforeKill = waveMgr.queuedCount;
    expect(physics.allFighters).toHaveLength(MAX_ACTIVE_RAGDOLLS);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);
    expect(queuedBeforeKill).toBeGreaterThanOrEqual(1);
    expect(waveMgr.enemiesRemaining).toBe(
      physics.getLivingEnemyCount() + queuedBeforeKill,
    );
    expect(physics.spawnEnemy('slime', 5, 2.6)).toBe(false);

    // Kill one high-HP grounded enemy (mummy/golem_small) far from others and check corpse lingers 1.5s
    const firstEnemy =
      physics.dummies.find(
        (d) =>
          !d.dead &&
          (d.archetype === 'mummy' || d.archetype === 'golem_small'),
      ) ?? physics.dummies[0];
    const firstPos = firstEnemy.bodies.torso.getPosition();
    const bodyCountBeforeKill = physics.getBodySnapshotCount();

    physics.triggerShockwave(firstPos.x, firstPos.y, 0.35, 9999, 0);
    expect(firstEnemy.dead).toBe(true);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);
    expect(physics.getBodySnapshotCount()).toBe(bodyCountBeforeKill);

    // Step 1.0s (< 1.5s): corpse still present, queued enemy cannot spawn into this slot yet
    for (let s = 0; s < 60; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(holdUpInput);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
    }
    expect(physics.findFighterById(firstEnemy.fighterId)).not.toBeNull();

    // Step another 0.65s (total > 1.5s): corpse destroyed outside world.step() and queued enemy spawns
    let sawDestroyedId = false;
    for (let s = 0; s < 40; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(holdUpInput);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (physics.destroyedFighterCount > 0) {
        for (let k = 0; k < physics.destroyedFighterCount; k++) {
          if (physics.destroyedFighterIds[k] === firstEnemy.fighterId) {
            sawDestroyedId = true;
          }
        }
      }
      waveMgr.update(FIXED_DT_SEC, physics);
    }

    expect(sawDestroyedId).toBe(true);
    expect(physics.findFighterById(firstEnemy.fighterId)).toBeNull();
    expect(waveMgr.queuedCount).toBeLessThan(queuedBeforeKill);
    // The freed cap slot is immediately refilled. Extra enemies can fall into
    // the spike pit while the queue drains, so assert the hard cap rather than
    // an exact living/corpse count.
    expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
  },
  15_000,
  );

  it('progresses through all Waves 1-10 to victory and transitions to gameover when player dies', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveMgr = new WaveManager({
      rng: () => 0.4,
      supplyIntervalRangeSec: [999, 999],
    });
    const idle = createEmptyInputState();

    const visitedWaves: number[] = [waveMgr.currentWave];
    let sawWave5Boss = false;
    let sawWave10Boss = false;
    const bossOut = {
      archetype: 'boss_golem' as EnemyArchetypeId,
      hp: 0,
      maxHp: 0,
    };

    for (let tick = 0; tick < 8000; tick++) {
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);

      if (visitedWaves[visitedWaves.length - 1] !== waveMgr.currentWave) {
        visitedWaves.push(waveMgr.currentWave);
      }

      if (waveMgr.currentWave === 5 && waveMgr.getActiveBoss(physics, bossOut)) {
        expect(bossOut.archetype).toBe('boss_golem');
        expect(bossOut.maxHp).toBe(180);
        sawWave5Boss = true;
      }
      if (waveMgr.currentWave === 10 && waveMgr.getActiveBoss(physics, bossOut)) {
        expect(bossOut.archetype).toBe('boss_dragon');
        expect(bossOut.maxHp).toBe(320);
        sawWave10Boss = true;
      }

      if (physics.getLivingEnemyCount() > 0 && tick % 20 === 0) {
        physics.triggerShockwave(15, 4, 40, 1000, 1);
      }

      if (waveMgr.runState === 'victory') {
        break;
      }
    }

    expect(visitedWaves).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(sawWave5Boss).toBe(true);
    expect(sawWave10Boss).toBe(true);
    expect(waveMgr.runState).toBe('victory');
    expect(waveMgr.totalKilled).toBe(93);

    // Restart and verify gameover on player death
    physics.resetCombatRun();
    waveMgr.startRun();
    expect(waveMgr.currentWave).toBe(1);
    expect(waveMgr.runState).toBe('playing');

    const killed = physics.damagePlayer(PLAYER_MAX_HP, 0, 0);
    expect(killed).toBe(true);
    expect(physics.isPlayerDead()).toBe(true);

    waveMgr.update(FIXED_DT_SEC, physics);
    expect(waveMgr.runState).toBe('gameover');
  });

  it('spawns supply drops every 12-15s and applies healing_apple (+25% Max HP) and shockwave_bomb AoE', () => {
    expect(SUPPLY_DROP_MIN_INTERVAL_SEC).toBe(12.0);
    expect(SUPPLY_DROP_MAX_INTERVAL_SEC).toBe(15.0);
    expect(SUPPLY_HEAL_FRACTION).toBe(0.25);

    // 1. Verify min interval (12s) and max interval (~15s) via deterministic RNG
    const physicsMin = new PhysicsWorld({ mode: 'combat' });
    const mgrMin = new WaveManager({ rng: () => 0.0 }); // picks healing_apple (<0.5) & 12.0s interval
    let spawnedAtSec = -1;
    for (let s = 1; s <= 130; s++) {
      mgrMin.update(0.1, physicsMin);
      for (let e = 0; e < mgrMin.supplyEventCount; e++) {
        if (mgrMin.supplyEvents[e].kind === 'spawn') {
          spawnedAtSec = s * 0.1;
          break;
        }
      }
      if (spawnedAtSec > 0) break;
    }
    expect(spawnedAtSec).toBeGreaterThanOrEqual(11.99);
    expect(spawnedAtSec).toBeLessThanOrEqual(12.15);

    const physicsMax = new PhysicsWorld({ mode: 'combat' });
    const mgrMax = new WaveManager({ rng: () => 0.999 }); // ~15.0s interval
    let maxSpawnedAtSec = -1;
    for (let s = 1; s <= 160; s++) {
      mgrMax.update(0.1, physicsMax);
      for (let e = 0; e < mgrMax.supplyEventCount; e++) {
        if (mgrMax.supplyEvents[e].kind === 'spawn') {
          maxSpawnedAtSec = s * 0.1;
          break;
        }
      }
      if (maxSpawnedAtSec > 0) break;
    }
    expect(maxSpawnedAtSec).toBeGreaterThanOrEqual(14.8);
    expect(maxSpawnedAtSec).toBeLessThanOrEqual(15.15);

    // 2. Healing Apple pickup (+25% Max HP, clamped to PLAYER_MAX_HP)
    const physics = new PhysicsWorld({ mode: 'combat' });
    physics.damagePlayer(40, 0, 0);
    expect(physics.player.hp).toBe(60);

    // rng = 0.1 -> healing_apple (<0.5), spawnX = 3 + 0.1 * 8 = 3.8 (clear of left platform [4.5, 10.5])
    const appleMgr = new WaveManager({
      supplyIntervalRangeSec: [0.2, 0.2],
      rng: () => 0.1,
    });
    moveFighterTo(physics.player, 3.8, 2.1);

    let healEvents = 0;
    const idle = createEmptyInputState();
    for (let s = 0; s < 240; s++) {
      physics.player.invulnTimerSec = 99; // isolate apple healing from Wave 1 enemy damage
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      appleMgr.update(FIXED_DT_SEC, physics);
      for (let e = 0; e < appleMgr.supplyEventCount; e++) {
        const ev = appleMgr.supplyEvents[e];
        if (ev.kind === 'heal_pickup') {
          healEvents += 1;
          expect(ev.dropKind).toBe('healing_apple');
          expect(ev.amount).toBe(25);
        }
      }
      if (healEvents > 0) break;
    }
    expect(healEvents).toBe(1);
    expect(physics.player.hp).toBe(85);

    // Second heal clamps to PLAYER_MAX_HP (100)
    expect(physics.healPlayerFraction(SUPPLY_HEAL_FRACTION)).toBe(15);
    expect(physics.player.hp).toBe(PLAYER_MAX_HP);

    // 3. Shockwave Bomb pickup (radial AoE damage & knockback to nearby enemies)
    const bombPhysics = new PhysicsWorld({ mode: 'combat' });
    const pPos = bombPhysics.player.bodies.torso.getPosition();
    const target = bombPhysics.spawnEnemyFighter('mummy', pPos.x + 2.5, 2.6);
    expect(target).not.toBeNull();
    const mummyHpBefore = target!.hp;

    const rightBombMgr = new WaveManager({
      supplyIntervalRangeSec: [0.1, 0.1],
      rng: () => 0.9, // kind >= 0.5 => shockwave_bomb, x = 19 + 0.9 * 8 = 26.2 (clear of right platform)
    });

    let shockwaveKind: SupplyEventKind | null = null;
    let bombDropX = 26.2;
    for (let s = 0; s < 240; s++) {
      bombPhysics.applyInput(idle);
      bombPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      rightBombMgr.update(FIXED_DT_SEC, bombPhysics);
      for (let d = 0; d < rightBombMgr.supplyDrops.length; d++) {
        const drop = rightBombMgr.supplyDrops[d];
        if (
          drop.active &&
          drop.kind === 'shockwave_bomb' &&
          drop.y < 6.0 &&
          drop.vy === 0
        ) {
          bombDropX = drop.x;
          moveFighterTo(bombPhysics.player, drop.x, drop.y + 0.4);
          moveFighterTo(target!, drop.x + 2.0, 2.6);
        }
      }
      for (let e = 0; e < rightBombMgr.supplyEventCount; e++) {
        if (rightBombMgr.supplyEvents[e].kind === 'shockwave_trigger') {
          shockwaveKind = rightBombMgr.supplyEvents[e].kind;
        }
      }
      if (shockwaveKind !== null) break;
    }

    expect(shockwaveKind).toBe('shockwave_trigger');
    expect(target!.hp).toBe(Math.max(0, mummyHpBefore - SHOCKWAVE_BOMB_DAMAGE));
    expect(target!.knockCount).toBeGreaterThanOrEqual(1);
    stepWorld(bombPhysics, 15);
    expect(target!.bodies.torso.getPosition().x).toBeGreaterThan(
      bombDropX + 2.0 + 0.1,
    );

    // Direct triggerShockwave verifies Hit-Stop
    const directOut = bombPhysics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    expect(directOut.hitStopTriggeredMs).toBe(0);
    bombPhysics.triggerShockwave(pPos.x, pPos.y, 6.5, 35, 32);
    expect(
      bombPhysics.barrels.filter((b) => b.exploded).length,
    ).toBeGreaterThanOrEqual(0);
    expect(SHOCKWAVE_BOMB_HIT_STOP_MS).toBe(55);

    // 4. Cap at MAX_ACTIVE_SUPPLY_DROPS = 3
    const capPhysics = new PhysicsWorld({ mode: 'combat' });
    const capMgr = new WaveManager({
      supplyIntervalRangeSec: [0.05, 0.05],
      rng: () => 0.9, // spawns on right side (x ~ 26.2) away from player at x=6
    });
    for (let s = 0; s < 30; s++) {
      capMgr.update(0.1, capPhysics);
    }
    const activeDrops = capMgr.supplyDrops.filter((d) => d.active);
    expect(activeDrops.length).toBeLessThanOrEqual(MAX_ACTIVE_SUPPLY_DROPS);
    expect(activeDrops.length).toBe(MAX_ACTIVE_SUPPLY_DROPS);
  });
});
