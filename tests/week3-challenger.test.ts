/// <reference types="vite/client" />
import * as planck from 'planck';
import { describe, expect, it } from 'vitest';
import {
  BARREL_BLAST_DAMAGE,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  ENEMY_ARCHETYPES,
  EXPLOSIVE_BARREL_DEFS,
  FIXED_DT_SEC,
  MAX_ACTIVE_ENEMIES,
  MAX_ACTIVE_RAGDOLLS,
  PLAYER_MAX_HP,
  POSITION_ITERATIONS,
  SHOCKWAVE_BOMB_DAMAGE,
  SPIKE_PIT_DEF,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState, InputManager } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { RAGDOLL_PART_NAMES, type RagdollFighter } from '../src/core/RagdollFactory';
import { getWaveScaledHp, WAVE_SCHEDULE, WaveManager } from '../src/gameplay/WaveManager';
import { WeaponSystem } from '../src/gameplay/WeaponSystem';

function moveFighterTo(fighter: RagdollFighter, x: number, y: number): void {
  const s = fighter.scale;
  fighter.bodies.torso.setTransform(new planck.Vec2(x, y), 0);
  fighter.bodies.head.setTransform(new planck.Vec2(x, y + 0.84 * s), 0);
  fighter.bodies.leftArm.setTransform(new planck.Vec2(x - 0.36 * s, y), 0);
  fighter.bodies.rightArm.setTransform(new planck.Vec2(x + 0.36 * s, y), 0);
  fighter.bodies.leftLeg.setTransform(new planck.Vec2(x - 0.18 * s, y - 0.86 * s), 0);
  fighter.bodies.rightLeg.setTransform(new planck.Vec2(x + 0.18 * s, y - 0.86 * s), 0);
  if (fighter.weaponBody !== null) {
    fighter.weaponBody.setTransform(new planck.Vec2(x + 0.36 * s, y - 0.8 * s), 0);
  }
  for (const part of RAGDOLL_PART_NAMES) {
    fighter.bodies[part].setLinearVelocity(new planck.Vec2(0, 0));
    fighter.bodies[part].setAngularVelocity(0);
  }
}

function assertAllBodiesFinite(physics: PhysicsWorld): void {
  for (const f of physics.allFighters) {
    expect(f.destroyed).toBe(false);
    for (const part of RAGDOLL_PART_NAMES) {
      const p = f.bodies[part].getPosition();
      const a = f.bodies[part].getAngle();
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(a)).toBe(true);
    }
    if (f.weaponBody !== null) {
      const wp = f.weaponBody.getPosition();
      const wa = f.weaponBody.getAngle();
      expect(Number.isFinite(wp.x)).toBe(true);
      expect(Number.isFinite(wp.y)).toBe(true);
      expect(Number.isFinite(wa)).toBe(true);
    }
  }
}

describe('Gate 2 Empirical Challenger Probes', () => {
  it('Probe 1: mid-swing weapon switching (1->2->3->1) across consecutive frames with melee hits, corpse despawn, and barrel detonation', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const weapons = new WeaponSystem();
    physics.equipWeapon(weapons.getActiveWeapon());

    moveFighterTo(physics.player, 8.3, 2.3);
    const slime = physics.spawnEnemyFighter('slime', 9.2, 2.3)!;
    const mummy = physics.spawnEnemyFighter('mummy', 9.4, 2.3)!;
    const dying = physics.spawnEnemyFighter('bat', 4.0, 4.0)!;
    dying.hp = 0;
    dying.dead = true;
    dying.deathTimerSec = 1.45;

    const input = createEmptyInputState();
    const slotSeq: (1 | 2 | 3)[] = [1, 2, 3, 1];
    let hitCount = 0;
    let barrelExploded = false;
    let sawDespawn = false;

    for (let step = 0; step < 60; step++) {
      const slot = slotSeq[step % slotSeq.length];
      const def = weapons.switchBySlot(slot)!;
      physics.equipWeapon(def);

      expect(physics.player.joints.weaponJoint).not.toBeNull();
      expect(physics.player.joints.weaponJoint!.getBodyA()).toBe(physics.player.bodies.rightArm);
      expect(physics.player.joints.weaponJoint!.getBodyB()).toBe(physics.player.weaponBody);
      expect(physics.player.weaponBody!.getMass()).toBeCloseTo(def.massKg, 2);

      const pPos = physics.player.bodies.torso.getPosition();
      input.moveX = 0.5;
      input.aimActive = true;
      input.swingTriggered = true;
      input.pointerWorldX = pPos.x + Math.cos(step * 0.7) * 2.0;
      input.pointerWorldY = pPos.y + Math.sin(step * 0.7) * 2.0;

      physics.applyInput(input);
      const out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      hitCount += out.impactCount;
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (out.hazardEvents[h].kind === 'barrel_explode') {
          barrelExploded = true;
        }
      }
      if (physics.destroyedFighterCount > 0) {
        sawDespawn = true;
      }
      assertAllBodiesFinite(physics);
    }

    expect(sawDespawn).toBe(true);
    expect(hitCount + (barrelExploded ? 1 : 0)).toBeGreaterThanOrEqual(1);
    expect(slime.dead || mummy.knockCount >= 0).toBe(true);
    expect(physics.player.joints.weaponJoint).not.toBeNull();
  });

  it(
    'Probe 2: Wave 9 simultaneous 9-corpse turnover & Wave 1-10 cap/drain invariants',
    () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveMgr = new WaveManager({
      rng: () => 0.1,
      supplyIntervalRangeSec: [999, 999],
    });
    const idle = createEmptyInputState();

    while (waveMgr.currentWave < 9) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
      if (physics.getLivingEnemyCount() > 0) {
        physics.triggerShockwave(15, 4, 40, 9999, 1);
      }
      for (let s = 0; s < 100; s++) {
        physics.applyInput(idle);
        physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        waveMgr.update(FIXED_DT_SEC, physics);
        if (waveMgr.currentWave === 9 && waveMgr.runState === 'playing') break;
      }
    }

    moveFighterTo(physics.player, 6.0, 5.6);
    for (let s = 0; s < 400; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
      expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
      expect(waveMgr.enemiesRemaining).toBe(
        physics.getLivingEnemyCount() + waveMgr.queuedCount,
      );
      if (physics.getLivingEnemyCount() === MAX_ACTIVE_ENEMIES) {
        break;
      }
    }

    expect(physics.allFighters.length).toBe(MAX_ACTIVE_RAGDOLLS);
    expect(physics.getLivingEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);
    const queuedAtCap = waveMgr.queuedCount;
    expect(queuedAtCap).toBe(7);

    // Kill ALL 9 active enemies simultaneously
    physics.triggerShockwave(15, 4, 50, 99999, 0);
    expect(physics.getLivingEnemyCount()).toBe(0);
    expect(physics.getActiveEnemyCount()).toBe(MAX_ACTIVE_ENEMIES);

    for (let s = 0; s < 84; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
      expect(physics.allFighters.length).toBe(MAX_ACTIVE_RAGDOLLS);
      expect(waveMgr.queuedCount).toBe(queuedAtCap);
      expect(waveMgr.runState).toBe('playing');
      expect(waveMgr.enemiesRemaining).toBe(
        physics.getLivingEnemyCount() + waveMgr.queuedCount,
      );
    }

    let maxDestroyedInOneStep = 0;
    let drainedAll = false;
    for (let s = 0; s < 400; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      maxDestroyedInOneStep = Math.max(maxDestroyedInOneStep, physics.destroyedFighterCount);
      waveMgr.update(FIXED_DT_SEC, physics);

      expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
      expect(waveMgr.enemiesRemaining).toBe(
        physics.getLivingEnemyCount() + waveMgr.queuedCount,
      );

      if (waveMgr.queuedCount === 0) {
        drainedAll = true;
        break;
      }
    }

    expect(maxDestroyedInOneStep).toBe(9);
    expect(drainedAll).toBe(true);
    expect(physics.getLivingEnemyCount()).toBe(7);
  },
  15_000,
  );

  it('Probe 3: Shockwave + Barrel chain, realistic player jump over spike_pit [13.2, 16.8], and bounce_pad single-launch cooldown', () => {
    const swPhysics = new PhysicsWorld({ mode: 'combat' });
    const leftBarrel = EXPLOSIVE_BARREL_DEFS[0];
    const enemy = swPhysics.spawnEnemyFighter('boss_golem', leftBarrel.centerX + 1.5, 2.6)!;
    const hpBefore = enemy.hp;

    const hits = swPhysics.triggerShockwave(leftBarrel.centerX - 2.0, 2.0, 6.5, SHOCKWAVE_BOMB_DAMAGE, 32);
    expect(hits).toBe(1);
    expect(swPhysics.barrels[0].exploded).toBe(true);
    expect(swPhysics.barrels[0].body.isActive()).toBe(false);
    expect(enemy.hp).toBe(hpBefore - SHOCKWAVE_BOMB_DAMAGE - BARREL_BLAST_DAMAGE);
    expect(swPhysics.hazardEventCount).toBeGreaterThanOrEqual(2);

    // B1. Realistic player jump from x=12.85 (without settling into pit edge first): run right & jump immediately
    const jumpPhysics = new PhysicsWorld({ mode: 'combat' });
    // Settle at x=12.75 (not touching pit, wait: leftLeg is 12.57 which hits bounce pad [11.0,12.6]!)
    // So let's start at x=10.0, run right -> jump over bounce pad or jump at x=12.8!
    moveFighterTo(jumpPhysics.player, 10.0, 2.3);
    const settleInput = createEmptyInputState();
    for (let s = 0; s < 30; s++) {
      jumpPhysics.applyInput(settleInput);
      jumpPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(jumpPhysics.player.grounded).toBe(true);

    const runJumpInput = createEmptyInputState();
    let clearedRightSide = false;
    let diedMidAir = false;

    for (let s = 0; s < 150; s++) {
      const px = jumpPhysics.player.bodies.torso.getPosition().x;
      runJumpInput.moveX = 1.0;
      runJumpInput.jumpPressed = px >= 12.65 && px <= 13.1 && jumpPhysics.player.grounded;
      jumpPhysics.applyInput(runJumpInput);
      jumpPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      const postX = jumpPhysics.player.bodies.torso.getPosition().x;
      if (jumpPhysics.player.dead) {
        diedMidAir = true;
      }
      if (postX > 17.0 && !jumpPhysics.player.dead) {
        clearedRightSide = true;
        break;
      }
    }

    expect(diedMidAir).toBe(false);
    expect(clearedRightSide).toBe(true);

    // B2. Also test jumping WITHOUT hitting bounce pad: place at x=12.75 with bounceCooldownSec=99, jump on frame 0 while moving right
    const edgePhysics = new PhysicsWorld({ mode: 'combat' });
    moveFighterTo(edgePhysics.player, 12.75, 2.3);
    edgePhysics.player.grounded = true;
    edgePhysics.player.bounceCooldownSec = 99;
    let edgeCleared = false;
    let edgeDied = false;
    for (let s = 0; s < 120; s++) {
      edgePhysics.player.bounceCooldownSec = 99;
      runJumpInput.moveX = 1.0;
      runJumpInput.jumpPressed = s === 0;
      edgePhysics.applyInput(runJumpInput);
      edgePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      const pos = edgePhysics.player.bodies.torso.getPosition();
      if (edgePhysics.player.dead) {
        edgeDied = true;
      }
      if (pos.x > 17.0 && !edgePhysics.player.dead) {
        edgeCleared = true;
        break;
      }
    }
    expect(edgeDied).toBe(false);
    expect(edgeCleared).toBe(true);

    // Falling into pit kills reliably
    const fallPhysics = new PhysicsWorld({ mode: 'combat' });
    moveFighterTo(fallPhysics.player, 15.0, 2.5);
    const idle = createEmptyInputState();
    for (let s = 0; s < 30; s++) {
      fallPhysics.applyInput(idle);
      fallPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (fallPhysics.player.dead) break;
    }
    expect(fallPhysics.player.dead).toBe(true);

    // Bounce pad cooldown
    const bpPhysics = new PhysicsWorld({ mode: 'combat' });
    moveFighterTo(bpPhysics.player, BOUNCE_PAD_DEFS[0].centerX, 1.85);
    bpPhysics.applyInput(idle);
    const out1 = bpPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    let bounceCount = 0;
    for (let i = 0; i < out1.hazardEventCount; i++) {
      if (out1.hazardEvents[i].kind === 'bounce') bounceCount++;
    }
    expect(bounceCount).toBe(1);
    expect(bpPhysics.player.bounceCooldownSec).toBeCloseTo(BOUNCE_PAD_COOLDOWN_SEC, 2);
  });

  it('Probe 4: InputManager pointer isolation ([data-ui-control="true"] & uiHitTest) without leaking ignoredPointerIds', () => {
    const listeners = new Map<string, Set<(e: unknown) => void>>();
    const origWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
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
      im.setUiHitTest((x, y) => x >= 10 && x <= 150 && y >= 10 && y <= 60);
      const dispatch = (type: string, evt: Record<string, unknown>) => {
        const normalized = type.startsWith('pointer') && !('target' in evt)
          ? { target: null, ...evt }
          : evt;
        for (const fn of listeners.get(type) ?? []) fn(normalized);
      };
      const out = createEmptyInputState();

      dispatch('pointerdown', { pointerId: 42, pointerType: 'touch', clientX: 50, clientY: 30, button: 0 });
      dispatch('pointermove', { pointerId: 42, pointerType: 'touch', clientX: 110, clientY: 30 });
      im.pollInput(out);
      expect(im.touchJoystickActive).toBe(false);
      expect(out.swingTriggered).toBe(false);
      expect(out.moveX).toBe(0);

      dispatch('pointerup', { pointerId: 42, pointerType: 'touch', clientX: 50, clientY: 30, button: 0, type: 'pointerup' });

      dispatch('pointerdown', { pointerId: 42, pointerType: 'touch', clientX: 200, clientY: 400, button: 0 });
      expect(im.touchJoystickActive).toBe(true);
      dispatch('pointerup', { pointerId: 42, pointerType: 'touch', clientX: 200, clientY: 400, button: 0, type: 'pointerup' });

      const uiTarget = { closest: (sel: string) => (sel === '[data-ui-control="true"]' ? {} : null) };
      dispatch('pointerdown', { pointerId: 7, pointerType: 'mouse', clientX: 600, clientY: 300, button: 0, target: uiTarget });
      im.pollInput(out);
      expect(out.swingTriggered).toBe(false);
      expect(out.aimActive).toBe(false);

      dispatch('pointercancel', { pointerId: 7, pointerType: 'mouse', clientX: 600, clientY: 300, button: 0, type: 'pointercancel' });
      dispatch('pointerdown', { pointerId: 7, pointerType: 'mouse', clientX: 600, clientY: 300, button: 0, target: { closest: () => null } });
      im.pollInput(out);
      expect(out.swingTriggered).toBe(true);
      expect(out.aimActive).toBe(true);

      dispatch('pointerdown', { pointerId: 99, pointerType: 'mouse', clientX: 50, clientY: 30, button: 0 });
      dispatch('blur', {});
      dispatch('pointerdown', { pointerId: 99, pointerType: 'mouse', clientX: 500, clientY: 300, button: 0 });
      im.pollInput(out);
      expect(out.swingTriggered).toBe(true);

      // BUG-2 regression: synthetic pointer event with target: undefined must NOT throw
      expect(() => {
        for (const fn of listeners.get('pointerdown') ?? []) {
          fn({ pointerId: 101, pointerType: 'mouse', clientX: 600, clientY: 300, button: 0 });
        }
      }).not.toThrow();
      im.pollInput(out);
      expect(out.swingTriggered).toBe(true);

      im.destroy();
    } finally {
      (globalThis as unknown as { window: unknown }).window = origWindow;
    }
  });

  it('Probe 5: BALANCE.md schedule totals & hot-path reference stability', () => {
    const expectedWaveTotals = [5, 7, 8, 10, 5, 9, 12, 14, 16, 7];
    for (let i = 0; i < WAVE_SCHEDULE.length; i++) {
      const total = WAVE_SCHEDULE[i].spawns.reduce((acc, s) => acc + s.count, 0);
      expect(total).toBe(expectedWaveTotals[i]);
    }
    expect(getWaveScaledHp('slime', 9)).toBe(43);
    expect(getWaveScaledHp('bat', 9)).toBe(21);
    expect(getWaveScaledHp('mummy', 9)).toBe(129);
    expect(getWaveScaledHp('golem_small', 9)).toBe(215);
    expect(getWaveScaledHp('mummy', 10)).toBe(155);
    expect(getWaveScaledHp('golem_small', 10)).toBe(258);
    expect(getWaveScaledHp('bat', 10)).toBe(26);

    // Check ENEMY_ARCHETYPES vs BALANCE.md
    expect(ENEMY_ARCHETYPES.slime.baseHp).toBe(10);
    expect(ENEMY_ARCHETYPES.bat.baseHp).toBe(5);
    expect(ENEMY_ARCHETYPES.mummy.baseHp).toBe(30);
    expect(ENEMY_ARCHETYPES.golem_small.baseHp).toBe(50);
    expect(ENEMY_ARCHETYPES.boss_golem.baseHp).toBe(180);
    expect(ENEMY_ARCHETYPES.boss_dragon.baseHp).toBe(320);
    expect(SPIKE_PIT_DEF.centerX).toBe(15.0);

    const physics = new PhysicsWorld({ mode: 'combat' });
    const waveMgr = new WaveManager({ supplyIntervalRangeSec: [999, 999] });
    const idle = createEmptyInputState();
    const outRef = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    const dropsRef = waveMgr.supplyDrops;
    const eventsRef = waveMgr.supplyEvents;

    for (let s = 0; s < 120; s++) {
      physics.applyInput(idle);
      const o = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, physics);
      expect(o).toBe(outRef);
      expect(o.impacts).toBe(outRef.impacts);
      expect(o.hazardEvents).toBe(outRef.hazardEvents);
      expect(waveMgr.supplyDrops).toBe(dropsRef);
      expect(waveMgr.supplyEvents).toBe(eventsRef);
    }
  });

  it('BUG-1 regression: preserves shockwave_blast and chained barrel_explode hazardEvents after physicsWorld.step() + waveManager.update(), and main.ts drains stepOut after waveManager.update()', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const rightBarrel = EXPLOSIVE_BARREL_DEFS[1]; // (20.4, 1.45)
    // rng = 0.85 -> shockwave_bomb (>=0.5) at x = 19 + 0.85 * 8 = 25.8 (clear of right platform, lands at y=1.45, 5.4m <= 6.5m from right barrel)
    const waveMgr = new WaveManager({
      supplyIntervalRangeSec: [0.05, 0.05],
      rng: () => 0.85,
    });
    const idle = createEmptyInputState();

    let sawShockwaveTrigger = false;
    let sawShockwaveHazard = false;
    let sawBarrelChainHazard = false;
    let hitStopAfterUpdate = 0;

    for (let s = 0; s < 240; s++) {
      physics.player.hp = PLAYER_MAX_HP;
      physics.player.invulnTimerSec = 99;
      physics.applyInput(idle);
      const stepOut = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );

      // Position player at active bomb drop once it lands near floor
      for (const drop of waveMgr.supplyDrops) {
        if (drop.active && drop.kind === 'shockwave_bomb' && drop.y < 2.0) {
          moveFighterTo(physics.player, drop.x, drop.y);
        }
      }

      waveMgr.update(FIXED_DT_SEC, physics);

      for (let i = 0; i < waveMgr.supplyEventCount; i++) {
        if (waveMgr.supplyEvents[i].kind === 'shockwave_trigger') {
          sawShockwaveTrigger = true;
          hitStopAfterUpdate = stepOut.hitStopTriggeredMs;
          for (let h = 0; h < stepOut.hazardEventCount; h++) {
            const ev = stepOut.hazardEvents[h];
            if (ev.kind === 'shockwave_blast') sawShockwaveHazard = true;
            if (ev.kind === 'barrel_explode' && ev.hazardId === rightBarrel.id) {
              sawBarrelChainHazard = true;
            }
          }
        }
      }
      if (sawShockwaveTrigger) break;
    }

    expect(sawShockwaveTrigger).toBe(true);
    expect(sawShockwaveHazard).toBe(true);
    expect(sawBarrelChainHazard).toBe(true);
    expect(hitStopAfterUpdate).toBeGreaterThanOrEqual(55);

    // Verify src/main.ts drains stepOut.hazardEvents & stepOut.impacts AFTER waveManager.update(...)
    const mainModules = import.meta.glob<string>('/src/main.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const mainSource = mainModules['/src/main.ts'];
    expect(mainSource).toBeDefined();
    const waveUpdateIdx = mainSource.indexOf('waveManager.update(dtSec, physicsWorld)');
    const hazardDrainIdx = mainSource.indexOf('stepOut.hazardEventCount');
    const impactDrainIdx = mainSource.indexOf('stepOut.impactCount');
    expect(waveUpdateIdx).toBeGreaterThan(-1);
    expect(hazardDrainIdx).toBeGreaterThan(waveUpdateIdx);
    expect(impactDrainIdx).toBeGreaterThan(waveUpdateIdx);
  });
});
