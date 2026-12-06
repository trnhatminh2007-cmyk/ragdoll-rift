import * as planck from 'planck';
import { describe, expect, it } from 'vitest';
import {
  ARENA_CEILING_Y_M,
  ARENA_FLOOR_Y_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_RIGHT_WALL_X_M,
  BARREL_BLAST_DAMAGE,
  BARREL_BLAST_RADIUS_M,
  BARREL_HIT_STOP_MS,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_DEFS,
  BOUNCE_PAD_LAUNCH_VY_MPS,
  ENEMY_ARCHETYPES,
  EXPLOSIVE_BARREL_DEFS,
  FIXED_DT_SEC,
  PLAYER_INVULN_DURATION_SEC,
  PLAYER_MAX_HP,
  POSITION_ITERATIONS,
  SPIKE_PIT_DEF,
  VELOCITY_ITERATIONS,
  type EnemyArchetypeId,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import {
  RAGDOLL_PART_NAMES,
  type RagdollFighter,
} from '../src/core/RagdollFactory';
import { WaveManager } from '../src/gameplay/WaveManager';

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

function getFighterTotalMass(fighter: RagdollFighter): number {
  let sum = 0;
  for (const part of RAGDOLL_PART_NAMES) {
    sum += fighter.bodies[part].getMass();
  }
  return sum;
}

describe('Week 3 Combat, Enemy AI, Hazards & Compatibility', () => {
  it('spawns all 4 base enemies and 2 bosses with distinct scale, mass, knockback resistance, and colors', () => {
    const physics = new PhysicsWorld({ mode: 'combat' });
    const baseTotalMass = 7.6; // 3.0 + 1.0 + 0.8*2 + 1.0*2

    const allArchetypes: EnemyArchetypeId[] = [
      'slime',
      'bat',
      'mummy',
      'golem_small',
      'boss_golem',
      'boss_dragon',
    ];

    const spawned: Record<string, RagdollFighter> = {};
    let idx = 0;
    for (const arch of allArchetypes) {
      const cfg = ENEMY_ARCHETYPES[arch];
      const f = physics.spawnEnemyFighter(arch, 12 + idx * 2.5, 4.0);
      expect(f, `Failed to spawn ${arch}`).not.toBeNull();
      spawned[arch] = f!;

      expect(f!.archetype).toBe(arch);
      expect(f!.scale).toBeCloseTo(cfg.scale, 5);
      expect(f!.massScale).toBeCloseTo(cfg.massScale, 5);
      expect(f!.hp).toBe(cfg.baseHp);
      expect(f!.maxHp).toBe(cfg.baseHp);
      expect(getFighterTotalMass(f!)).toBeCloseTo(
        baseTotalMass * cfg.massScale,
        1,
      );

      // PEGI 12 colorblind-safe non-red palette check
      expect(cfg.primaryColor).not.toBe(0xff0000);
      expect(cfg.accentColor).not.toBe(0xff0000);
      idx += 1;
    }

    // Knockback resistance: bat/slime displace significantly further than mummy/golem_small under equal shockwave
    const kbPhysics = new PhysicsWorld({ mode: 'combat' });
    const bat = kbPhysics.spawnEnemyFighter('bat', 18.0, 2.6)!;
    const mummy = kbPhysics.spawnEnemyFighter('mummy', 18.0, 2.6)!;
    const golem = kbPhysics.spawnEnemyFighter('golem_small', 18.0, 2.6)!;

    // Place each independently at radius 2m from shockwave origin (16, 2.6) by testing separately
    const idle = createEmptyInputState();
    const measureDisplacement = (arch: EnemyArchetypeId): number => {
      const w = new PhysicsWorld({ mode: 'combat' });
      const enemy = w.spawnEnemyFighter(arch, 20.0, 2.6)!;
      w.triggerShockwave(18.0, 2.6, 5.0, 1, 25);
      for (let s = 0; s < 15; s++) {
        w.applyInput(idle);
        w.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      }
      return enemy.bodies.torso.getPosition().x - 20.0;
    };

    const batDisp = measureDisplacement('bat');
    const slimeDisp = measureDisplacement('slime');
    const mummyDisp = measureDisplacement('mummy');
    const golemDisp = measureDisplacement('golem_small');

    expect(bat.archetype).toBe('bat');
    expect(mummy.archetype).toBe('mummy');
    expect(golem.archetype).toBe('golem_small');
    expect(batDisp).toBeGreaterThan(mummyDisp * 1.5);
    expect(slimeDisp).toBeGreaterThan(golemDisp * 1.5);
  });

  it('executes enemy AI behaviors: ground chase & pit jump, slime hop, bat hover/bob, boss_dragon dive, melee cooldown & 0.45s player invuln', () => {
    expect(PLAYER_INVULN_DURATION_SEC).toBe(0.45);
    const idle = createEmptyInputState();

    // 1. Ground chase & pit jump (mummy on right side of spike_pit chasing player on left side)
    const chasePhysics = new PhysicsWorld({ mode: 'combat' });
    const mummy = chasePhysics.spawnEnemyFighter('mummy', 18.5, 2.2)!;
    const startMummyX = mummy.bodies.torso.getPosition().x;
    let mummySawPitJump = false;

    for (let s = 0; s < 120; s++) {
      chasePhysics.applyInput(idle);
      chasePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      const pos = mummy.bodies.torso.getPosition();
      const vel = mummy.bodies.torso.getLinearVelocity();
      if (pos.x <= 17.5 && vel.y > 2.0) {
        mummySawPitJump = true;
      }
    }
    expect(mummy.bodies.torso.getPosition().x).toBeLessThan(startMummyX - 1.0);
    expect(mummySawPitJump).toBe(true);

    // 2. Slime periodic hop (hopIntervalSec = 1.3s)
    const slimePhysics = new PhysicsWorld({ mode: 'combat' });
    const slime = slimePhysics.spawnEnemyFighter('slime', 9.0, 2.0)!;
    let maxSlimeVyAfterSettle = 0;
    for (let s = 0; s < 120; s++) {
      slimePhysics.applyInput(idle);
      slimePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (s >= 45) {
        maxSlimeVyAfterSettle = Math.max(
          maxSlimeVyAfterSettle,
          slime.bodies.torso.getLinearVelocity().y,
        );
      }
    }
    expect(maxSlimeVyAfterSettle).toBeGreaterThan(1.5);

    // 3. Bat flying hover/bob (stays airborne above ground in open air)
    const batPhysics = new PhysicsWorld({ mode: 'combat' });
    const bat = batPhysics.spawnEnemyFighter('bat', 15.0, 4.5)!;
    let minBatY = 99;
    let maxBatY = 0;
    for (let s = 0; s < 120; s++) {
      batPhysics.applyInput(idle);
      batPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      const y = bat.bodies.torso.getPosition().y;
      minBatY = Math.min(minBatY, y);
      maxBatY = Math.max(maxBatY, y);
    }
    expect(minBatY).toBeGreaterThan(ARENA_FLOOR_Y_M + 1.1);
    expect(maxBatY - minBatY).toBeGreaterThan(0.2);

    // 4. Boss Dragon hover then dive after diveIntervalSec (3.2s)
    const dragonPhysics = new PhysicsWorld({ mode: 'combat' });
    const dragon = dragonPhysics.spawnEnemyFighter('boss_dragon', 24.0, 5.5)!;
    let hoverMaxY = 0;
    let diveMinY = 99;
    for (let s = 0; s < 270; s++) {
      dragonPhysics.applyInput(idle);
      dragonPhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      const y = dragon.bodies.torso.getPosition().y;
      const t = (s + 1) * FIXED_DT_SEC;
      if (t >= 1.5 && t <= 3.0) {
        hoverMaxY = Math.max(hoverMaxY, y);
      }
      if (t >= 3.3 && t <= 4.3) {
        diveMinY = Math.min(diveMinY, y);
      }
    }
    expect(hoverMaxY).toBeGreaterThan(4.2);
    expect(diveMinY).toBeLessThan(hoverMaxY - 0.8);

    // 5. Melee damage with cooldown and 0.45s player invulnerability window
    const meleePhysics = new PhysicsWorld({ mode: 'combat' });
    // Week 8 moved the player spawn into the open pocket at x≈4; place the
    // attacker within melee reach of wherever the player actually is.
    const meleePlayerX = meleePhysics.player.bodies.torso.getPosition().x;
    const attacker = meleePhysics.spawnEnemyFighter(
      'golem_small',
      meleePlayerX + 1.0,
      2.6,
    )!;
    expect(meleePhysics.player.hp).toBe(PLAYER_MAX_HP);

    for (let s = 0; s < 40; s++) {
      meleePhysics.applyInput(idle);
      meleePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      if (meleePhysics.player.hp < PLAYER_MAX_HP) {
        break;
      }
    }
    expect(meleePhysics.player.hp).toBe(
      PLAYER_MAX_HP - ENEMY_ARCHETYPES.golem_small.baseDamage,
    );
    expect(meleePhysics.player.invulnTimerSec).toBeGreaterThan(0.35);
    expect(meleePhysics.player.invulnTimerSec).toBeLessThanOrEqual(
      PLAYER_INVULN_DURATION_SEC,
    );
    expect(attacker.attackCooldownSec).toBeGreaterThan(0);

    // Second strike during invuln window must be blocked
    const hpAfterFirstHit = meleePhysics.player.hp;
    expect(meleePhysics.damagePlayer(10, 0, 0)).toBe(false);
    expect(meleePhysics.player.hp).toBe(hpAfterFirstHit);

    // Wait > 0.45s invuln window, then player can take damage again
    for (let s = 0; s < 35; s++) {
      meleePhysics.applyInput(idle);
      meleePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    expect(meleePhysics.player.invulnTimerSec).toBe(0);
    expect(meleePhysics.damagePlayer(5, 0, 0)).toBe(true);
    expect(meleePhysics.player.hp).toBe(hpAfterFirstHit - 5);
  });

  it('enforces combat hazards: spike_pit instant kill & overhead clear, bounce_pad launch & 0.25s cooldown, explosive_barrel AoE/Hit-Stop/respawn', () => {
    const idle = createEmptyInputState();

    // 1. Spike Pit instant kill for enemy & player, safe overhead clear
    const spikePhysics = new PhysicsWorld({ mode: 'combat' });
    const victimEnemy = spikePhysics.spawnEnemyFighter(
      'golem_small',
      SPIKE_PIT_DEF.centerX,
      1.9,
    )!;
    spikePhysics.applyInput(idle);
    const outEnemy = spikePhysics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    expect(victimEnemy.dead).toBe(true);
    expect(victimEnemy.hp).toBe(0);
    expect(
      Array.from({ length: outEnemy.hazardEventCount }, (_, i) => outEnemy.hazardEvents[i]).some(
        (ev) => ev.kind === 'spike_kill' && ev.fighterId === victimEnemy.fighterId,
      ),
    ).toBe(true);

    // Overhead jump/bounce above spike_pit clears safely
    moveFighterTo(spikePhysics.player, SPIKE_PIT_DEF.centerX, 3.8);
    for (const part of RAGDOLL_PART_NAMES) {
      spikePhysics.player.bodies[part].setLinearVelocity(
        new planck.Vec2(6.0, 4.0),
      );
    }
    for (let s = 0; s < 10; s++) {
      spikePhysics.applyInput(idle);
      spikePhysics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      expect(spikePhysics.player.dead).toBe(false);
    }

    // Player falling into spike pit is instantly killed
    moveFighterTo(spikePhysics.player, SPIKE_PIT_DEF.centerX, 1.85);
    spikePhysics.applyInput(idle);
    const outPlayer = spikePhysics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    expect(spikePhysics.player.dead).toBe(true);
    expect(spikePhysics.player.hp).toBe(0);
    expect(
      Array.from({ length: outPlayer.hazardEventCount }, (_, i) => outPlayer.hazardEvents[i]).some(
        (ev) => ev.kind === 'spike_kill' && ev.fighterId === spikePhysics.player.fighterId,
      ),
    ).toBe(true);

    // 2. Bounce Pads launch upward with ~0.25s cooldown
    expect(BOUNCE_PAD_DEFS).toHaveLength(2);
    expect(BOUNCE_PAD_COOLDOWN_SEC).toBe(0.25);
    const bouncePhysics = new PhysicsWorld({ mode: 'combat' });
    const leftPad = BOUNCE_PAD_DEFS[0];
    moveFighterTo(bouncePhysics.player, leftPad.centerX, 1.9);

    bouncePhysics.applyInput(idle);
    const bounceOut = bouncePhysics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    expect(bouncePhysics.player.bodies.torso.getLinearVelocity().y).toBeGreaterThan(
      BOUNCE_PAD_LAUNCH_VY_MPS - 1.5,
    );
    expect(bouncePhysics.player.bounceCooldownSec).toBeCloseTo(
      BOUNCE_PAD_COOLDOWN_SEC,
      2,
    );

    const bounceEvents = Array.from(
      { length: bounceOut.hazardEventCount },
      (_, i) => bounceOut.hazardEvents[i],
    ).filter((ev) => ev.kind === 'bounce');
    expect(bounceEvents).toHaveLength(1);
    expect(bounceEvents[0].hazardId).toBe('left');

    // Immediate next step while cooldown > 0 must NOT re-trigger bounce even if placed back on pad
    moveFighterTo(bouncePhysics.player, leftPad.centerX, 1.9);
    bouncePhysics.applyInput(idle);
    const cooldownOut = bouncePhysics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    const retriggered = Array.from(
      { length: cooldownOut.hazardEventCount },
      (_, i) => cooldownOut.hazardEvents[i],
    ).some((ev) => ev.kind === 'bounce');
    expect(retriggered).toBe(false);

    // 3. Explosive Barrels: detonation on hit/detonateBarrel -> AoE damage, knockback, Hit-Stop, respawn on next wave
    expect(EXPLOSIVE_BARREL_DEFS).toHaveLength(2);
    const barrelPhysics = new PhysicsWorld({ mode: 'combat' });
    expect(barrelPhysics.barrels).toHaveLength(2);

    const leftBarrel = EXPLOSIVE_BARREL_DEFS[0];
    const nearEnemy = barrelPhysics.spawnEnemyFighter(
      'golem_small',
      leftBarrel.centerX + 2.0,
      2.6,
    )!;
    const farEnemy = barrelPhysics.spawnEnemyFighter(
      'mummy',
      leftBarrel.centerX + BARREL_BLAST_RADIUS_M + 3.0,
      2.6,
    )!;

    // Trigger barrel via weapon swing or direct detonation & verify step output
    const barrelTriggered = barrelPhysics.detonateBarrel('left', true);
    expect(barrelTriggered).toBe(true);
    expect(barrelPhysics.barrels[0].exploded).toBe(true);
    expect(barrelPhysics.barrels[0].body.isActive()).toBe(false);

    // Second detonation on already-exploded barrel returns false
    expect(barrelPhysics.detonateBarrel('left', true)).toBe(false);

    expect(nearEnemy.hp).toBe(
      ENEMY_ARCHETYPES.golem_small.baseHp - BARREL_BLAST_DAMAGE,
    );
    expect(nearEnemy.knockCount).toBeGreaterThanOrEqual(1);
    expect(farEnemy.hp).toBe(ENEMY_ARCHETYPES.mummy.baseHp);

    // Verify barrel detonation hit-stop & hazard event via weapon hit in step()
    const weaponHitBarrelPhysics = new PhysicsWorld({ mode: 'combat' });
    const rightBarrel = EXPLOSIVE_BARREL_DEFS[1];
    moveFighterTo(weaponHitBarrelPhysics.player, rightBarrel.centerX - 1.3, 2.2);
    const swingInput = createEmptyInputState();
    swingInput.aimActive = true;
    swingInput.pointerWorldX = rightBarrel.centerX + 0.5;
    swingInput.pointerWorldY = rightBarrel.centerY;
    swingInput.swingTriggered = true;

    let barrelHitStop = 0;
    let barrelEventSeen = false;
    for (let s = 0; s < 30; s++) {
      swingInput.swingTriggered = s % 8 === 0;
      weaponHitBarrelPhysics.applyInput(swingInput);
      const out = weaponHitBarrelPhysics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      barrelHitStop = Math.max(barrelHitStop, out.hitStopTriggeredMs);
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (
          out.hazardEvents[h].kind === 'barrel_explode' &&
          out.hazardEvents[h].hazardId === 'right'
        ) {
          barrelEventSeen = true;
        }
      }
      if (barrelEventSeen) break;
    }
    expect(barrelEventSeen).toBe(true);
    expect(barrelHitStop).toBeGreaterThanOrEqual(BARREL_HIT_STOP_MS);

    // Respawn barrels on next wave
    weaponHitBarrelPhysics.respawnBarrels();
    expect(weaponHitBarrelPhysics.barrels[1].exploded).toBe(false);
    expect(weaponHitBarrelPhysics.barrels[1].body.isActive()).toBe(true);
  });

  it(
    'maintains finite transforms & zero crashes over 1,500 combat steps with deferred destruction, and preserves sandbox bodyCount === 67',
    () => {
    // 1. Combat wave stability + deferred destruction
    const combat = new PhysicsWorld({ mode: 'combat' });
    const waveMgr = new WaveManager({ rng: () => 0.35 });
    const input = createEmptyInputState();

    for (let step = 0; step < 1500; step++) {
      input.moveX = Math.sin(step * 0.04) > 0 ? 0.7 : -0.7;
      input.jumpPressed = step % 90 === 0;
      input.aimActive = true;
      const pPos = combat.player.bodies.torso.getPosition();
      input.pointerWorldX = pPos.x + Math.cos(step * 0.15) * 2.0;
      input.pointerWorldY = pPos.y + Math.sin(step * 0.15) * 2.0;
      input.swingTriggered = step % 18 === 0;

      combat.applyInput(input);
      combat.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      waveMgr.update(FIXED_DT_SEC, combat);

      if (step % 150 === 0 && combat.getLivingEnemyCount() > 0) {
        combat.triggerShockwave(pPos.x, pPos.y, 12, 60, 20);
      }

      for (let fIdx = 0; fIdx < combat.allFighters.length; fIdx++) {
        const fighter = combat.allFighters[fIdx];
        expect(fighter.destroyed).toBe(false);
        for (const part of RAGDOLL_PART_NAMES) {
          const pos = fighter.bodies[part].getPosition();
          expect(Number.isNaN(pos.x)).toBe(false);
          expect(Number.isNaN(pos.y)).toBe(false);
          expect(Number.isFinite(pos.x)).toBe(true);
          expect(Number.isFinite(pos.y)).toBe(true);
          expect(pos.x).toBeGreaterThanOrEqual(ARENA_LEFT_WALL_X_M);
          expect(pos.x).toBeLessThanOrEqual(ARENA_RIGHT_WALL_X_M);
          expect(pos.y).toBeGreaterThanOrEqual(ARENA_FLOOR_Y_M);
          expect(pos.y).toBeLessThanOrEqual(ARENA_CEILING_Y_M);
        }
      }
    }

    // 2. Sandbox compatibility check
    const defaultSandbox = new PhysicsWorld();
    expect(defaultSandbox.arenaMode).toBe('sandbox');
    expect(defaultSandbox.dummies).toHaveLength(3);
    expect(defaultSandbox.barrels).toHaveLength(0);

    const stressSandbox = new PhysicsWorld({
      dummyCount: 9,
      continuousCollision: true,
    });
    expect(stressSandbox.arenaMode).toBe('sandbox');
    expect(stressSandbox.allFighters).toHaveLength(10);
    expect(stressSandbox.getBodySnapshotCount()).toBe(67);
  },
  15_000,
  );
});
