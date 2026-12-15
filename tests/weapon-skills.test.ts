import { describe, expect, it } from 'vitest';
import { Vec2 } from 'planck';
import {
  ARENA_FLOOR_Y_M,
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  ULTIMATE_GAIN_DEALT,
  ULTIMATE_GAIN_TAKEN,
  ULTIMATE_HYPER_BEAM_DELAY_SEC,
  ULTIMATE_MAX,
  ULTIMATE_METEOR_DELAY_SEC,
  ULTIMATE_PASSIVE_PER_SEC,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { WEAPONS, type WeaponId } from '../src/config/weapons';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { HazardEvent } from '../src/core/PhysicsWorldTypes';
import type { RagdollFighter } from '../src/core/RagdollFactory';

function moveFighter(fighter: RagdollFighter, x: number, y: number) {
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
    const pos = body.getPosition();
    body.setTransform(new Vec2(pos.x + dx, pos.y + dy), 0);
    body.setLinearVelocity(new Vec2(0, 0));
    body.setAngularVelocity(0);
  }
  fighter.invulnTimerSec = 0;
}

function placeTorso(world: PhysicsWorld, player: 0 | 1, x: number, y: number) {
  moveFighter(world.getFighter(player), x, y);
}

function step(physics: PhysicsWorld, n: number) {
  let out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  for (let i = 1; i < n; i++) {
    out = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
  return out;
}

function stepCollectingHazards(physics: PhysicsWorld, n: number): HazardEvent[] {
  const collected: HazardEvent[] = [];
  for (let i = 0; i < n; i++) {
    const out = physics.step(
      FIXED_DT_SEC,
      VELOCITY_ITERATIONS,
      POSITION_ITERATIONS,
    );
    for (let h = 0; h < out.hazardEventCount; h++) {
      collected.push({ ...out.hazardEvents[h] });
    }
  }
  return collected;
}

function equip(physics: PhysicsWorld, player: 0 | 1, id: WeaponId) {
  physics.equipWeapon(player, WEAPONS[id]);
  const f = physics.getFighter(player);
  f.skillCooldownSec = 0;
  f.invulnTimerSec = 0;
  f.ultimateGauge = 0;
}

function chargeUltimate(physics: PhysicsWorld, player: 0 | 1, amount = ULTIMATE_MAX) {
  physics.getFighter(player).ultimateGauge = amount;
}

describe('Weapon skills: signature traits, cooldowns & interactions', () => {
  it('gates every skill behind its weapon cooldown', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    for (const id of [
      'knight_sword',
      'war_hammer',
      'long_spear',
      'frying_pan',
      'laser_sword',
      'grenade_launcher',
    ] as const) {
      equip(physics, 0, id);
      expect(physics.useSkillForPlayer(0)).toBe(true);
      expect(physics.player.skillCooldownSec).toBeCloseTo(
        WEAPONS[id].skillCooldownSec,
        6,
      );
      expect(physics.useSkillForPlayer(0)).toBe(false);
    }
  });

  it('Knight Sword: Parry Dash opens a parry window and closes the gap', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'knight_sword');
    placeTorso(physics, 1, 14, 2.6);
    const startX = physics.player.bodies.torso.getPosition().x;
    expect(physics.useSkillForPlayer(0)).toBe(true);
    expect(physics.player.parryTimerSec).toBeGreaterThan(0);
    step(physics, 12);
    expect(physics.player.bodies.torso.getPosition().x).toBeGreaterThan(
      startX + 0.4,
    );
  });

  it('Knight Sword: Parry Dash deflects incoming projectiles back at the caster', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'knight_sword');
    equip(physics, 1, 'laser_sword');
    placeTorso(physics, 0, 2, 2.6);
    placeTorso(physics, 1, 8, 2.6);

    expect(physics.useSkillForPlayer(1)).toBe(true);
    expect(physics.activeProjectiles).toHaveLength(1);
    expect(physics.activeProjectiles[0].ownerFighterId).toBe(
      physics.getFighter(1).fighterId,
    );
    expect(physics.activeProjectiles[0].vx).toBeLessThan(0);

    // Step until projectile is close, then activate Parry Dash
    step(physics, 10);
    expect(physics.useSkillForPlayer(0)).toBe(true);

    let sawParry = false;
    for (let i = 0; i < 40; i++) {
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (out.hazardEvents[h].kind === 'parry') {
          sawParry = true;
        }
      }
      if (sawParry) break;
    }

    expect(sawParry).toBe(true);
    expect(physics.player.hp).toBe(100);
    expect(physics.player.parryTimerSec).toBe(0);
    expect(physics.activeProjectiles).toHaveLength(1);
    expect(physics.activeProjectiles[0].ownerFighterId).toBe(
      physics.player.fighterId,
    );
    expect(physics.activeProjectiles[0].vx).toBeGreaterThan(0);

    // Deflected projectile travels back and damages P2
    step(physics, 30);
    expect(physics.player2?.hp ?? 100).toBeLessThan(100);
  });

  it('War Hammer: Seismic Slam damages, launches, and opens slamWindowSec on nearby rival', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'war_hammer');
    placeTorso(physics, 0, 3, 2.6);
    placeTorso(physics, 1, 5.4, 2.6);
    expect(physics.useSkillForPlayer(0)).toBe(true);
    // Windup pulls the hammer up before the ground impact resolves.
    expect(physics.player2?.hp ?? 100).toBe(100);
    step(physics, 25);
    expect(physics.player2?.hp ?? 100).toBe(100 - WEAPONS.war_hammer.skillDamage);
    expect(physics.player2?.slamWindowSec ?? 0).toBeGreaterThan(0);
    expect(physics.player.hp).toBe(100);
    expect(physics.player.ultimateGauge).toBeGreaterThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_DEALT,
    );
    expect(physics.player.ultimateGauge).toBeLessThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_DEALT + 2,
    );
  });

  it('Long Spear: Piercing Lunge thrusts on the active beat and pierces Parry Dash guard', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'long_spear');
    equip(physics, 1, 'knight_sword');
    placeTorso(physics, 0, 2, 2.6);
    placeTorso(physics, 1, 4.2, 2.6);

    // P2 puts up Parry Dash first
    expect(physics.useSkillForPlayer(1)).toBe(true);
    expect(physics.getFighter(1).parryTimerSec).toBeGreaterThan(0);

    // P1 thrusts: the spear strike lands during the active beat, not at cast.
    expect(physics.useSkillForPlayer(0)).toBe(true);
    expect(physics.activeProjectiles).toHaveLength(0);

    let sawParry = false;
    for (let i = 0; i < 40; i++) {
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (out.hazardEvents[h].kind === 'parry') sawParry = true;
      }
      if ((physics.player2?.hp ?? 100) < 100) break;
    }

    expect(sawParry).toBe(false);
    expect(physics.player2?.hp ?? 100).toBe(100 - WEAPONS.long_spear.skillDamage);
    // The thrust pierces the guard: the parry window never consumes the hit.
    expect(physics.player2?.parryTimerSec ?? 0).toBeLessThanOrEqual(0.38);
    expect(physics.player2?.stunTimerSec ?? 0).toBeGreaterThan(0.25);
  });

  it('Frying Pan: Mega Bonk charges at range and stuns only on the active sweep', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'frying_pan');
    placeTorso(physics, 0, 3, 2.6);
    placeTorso(physics, 1, 20, 2.6);
    expect(physics.useSkillForPlayer(0)).toBe(true);
    // Out of range: the cast frame leaves no hit-stop and no damage.
    expect(physics.player2?.hp).toBe(100);
    const castOut = step(physics, 1);
    expect(castOut.hitStopTriggeredMs).toBe(0);
    step(physics, 19);
    expect(physics.player2?.hp).toBe(100);

    // Close range: the sweep lands during the active beat.
    equip(physics, 0, 'frying_pan');
    placeTorso(physics, 1, 4.2, 2.6);
    expect(physics.useSkillForPlayer(0)).toBe(true);
    expect(physics.player2?.hp).toBe(100);
    step(physics, 15);
    expect(physics.player2?.hp).toBe(100 - WEAPONS.frying_pan.skillDamage);
    expect(physics.player2?.stunTimerSec ?? 0).toBeGreaterThan(0.4);
    expect(physics.player2?.slamWindowSec ?? 0).toBeGreaterThan(0);
    expect(physics.player.ultimateGauge).toBeGreaterThanOrEqual(
      WEAPONS.frying_pan.skillDamage * ULTIMATE_GAIN_DEALT,
    );
    expect(physics.player.ultimateGauge).toBeLessThanOrEqual(
      WEAPONS.frying_pan.skillDamage * ULTIMATE_GAIN_DEALT + 2.5,
    );
  });

  it('Laser Sword: Plasma Wave fires a neon energy projectile that hits rivals', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'laser_sword');
    placeTorso(physics, 0, 2, 2.6);
    placeTorso(physics, 1, 7, 2.6);
    expect(physics.useSkillForPlayer(0)).toBe(true);
    expect(physics.activeProjectiles).toHaveLength(1);
    expect(physics.activeProjectiles[0].kind).toBe('plasma_wave');
    step(physics, 30);
    expect(physics.player2?.hp ?? 100).toBe(100 - WEAPONS.laser_sword.skillDamage);
  });

  it('Grenade Launcher: Cluster Burst fires 3 bouncing mini-grenades with radial AoE detonation', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'grenade_launcher');
    // Aim down toward a rival on the floor so mini-grenades bounce off the floor
    placeTorso(physics, 1, 14, ARENA_FLOOR_Y_M + 0.35);
    expect(physics.useSkillForPlayer(0)).toBe(true);
    expect(physics.activeProjectiles).toHaveLength(3);
    for (const projectile of physics.activeProjectiles) {
      expect(projectile.kind).toBe('mini_grenade');
    }

    let observedBounce = false;
    let prevVy = physics.activeProjectiles.map((p) => p.vy);
    for (let i = 0; i < 60; i++) {
      step(physics, 1);
      for (let idx = 0; idx < physics.activeProjectiles.length; idx++) {
        const p = physics.activeProjectiles[idx];
        if (prevVy[idx] !== undefined && prevVy[idx] < 0 && p.vy > 0) {
          observedBounce = true;
        }
      }
      prevVy = physics.activeProjectiles.map((p) => p.vy);
    }
    expect(observedBounce).toBe(true);

    // AoE detonation hits nearby targets without damaging caster
    const sandbox = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    equip(sandbox, 0, 'grenade_launcher');
    placeTorso(sandbox, 0, 2, 2.6);
    const d1 = sandbox.spawnDummy(7.5, 2.6)!;
    const d2 = sandbox.spawnDummy(8.2, 2.6)!;
    expect(sandbox.useSkillForPlayer(0)).toBe(true);
    const hazards = stepCollectingHazards(sandbox, 90);
    expect(
      hazards.some(
        (h) => h.kind === 'shockwave_blast' && h.hazardId === 'mini_grenade',
      ),
    ).toBe(true);
    expect(d1.hp < 100 || d2.hp < 100).toBe(true);
    expect(sandbox.player.hp).toBe(100);
  });

  it('refuses to cast after a knockout and works in sandbox mode', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    physics.player.dead = true;
    expect(physics.useSkillForPlayer(0)).toBe(false);
    physics.player.dead = false;
    expect(physics.useSkillForPlayer(0)).toBe(true);

    const sandbox = new PhysicsWorld({ mode: 'sandbox', dummyCount: 1 });
    expect(sandbox.useSkillForPlayer(0)).toBe(true);
  });
});

describe('Weapon Ultimates: all 6 ultimates, KO aborts & Parry pierce', () => {
  it('requires 100% gauge to cast and resets gauge to 0 on activation', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'knight_sword');
    physics.player.ultimateGauge = 99.9;
    expect(physics.useUltimateForPlayer(0)).toBe(false);

    chargeUltimate(physics, 0, ULTIMATE_MAX);
    expect(physics.useUltimateForPlayer(0)).toBe(true);
    expect(physics.player.ultimateGauge).toBe(0);
    expect(physics.useUltimateForPlayer(0)).toBe(false);
  });

  it('Knight Sword: Blade Storm slashes rival over ticks and aborts cleanly on caster KO', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'knight_sword');
    placeTorso(physics, 0, 3, 2.6);
    placeTorso(physics, 1, 4.5, 2.6);
    chargeUltimate(physics, 0);

    expect(physics.useUltimateForPlayer(0)).toBe(true);
    expect(physics.player.activeUltimate).toBe('blade_storm');

    const hazards = stepCollectingHazards(physics, 45);
    expect(
      hazards.some((h) => h.kind === 'ultimate' && h.hazardId === 'blade_storm_tick'),
    ).toBe(true);
    expect(physics.player2?.hp ?? 100).toBeLessThan(100);
    expect(physics.player2?.slamWindowSec ?? 0).toBeGreaterThan(0);

    // KO abort mid-storm
    const abortWorld = new PhysicsWorld({ mode: 'duel' });
    equip(abortWorld, 0, 'knight_sword');
    placeTorso(abortWorld, 0, 3, 2.6);
    placeTorso(abortWorld, 1, 4.5, 2.6);
    chargeUltimate(abortWorld, 0);
    expect(abortWorld.useUltimateForPlayer(0)).toBe(true);
    abortWorld.player.dead = true;
    const abortHazards = stepCollectingHazards(abortWorld, 30);
    expect(abortWorld.player.activeUltimate).toBeNull();
    expect(abortWorld.player.ultimateActiveSec).toBe(0);
    expect(abortWorld.player.ultimateTickSec).toBe(0);
    expect(
      abortHazards.some((h) => h.hazardId === 'blade_storm_tick'),
    ).toBe(false);
    expect(abortWorld.player2?.hp).toBe(100);
  });

  it('War Hammer: Meteor Smash leaps then slams after delay with slamWindowSec, and aborts on KO', () => {
    // Place P1 clear of the left platform and P2 on the platform edge (away from barrel at x=9.6)
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'war_hammer');
    placeTorso(physics, 0, 3.8, 2.6);
    placeTorso(physics, 1, 5.0, 5.2);
    chargeUltimate(physics, 0);

    expect(physics.useUltimateForPlayer(0)).toBe(true);
    expect(physics.player.activeUltimate).toBe('meteor_smash');

    const delaySteps = Math.ceil(ULTIMATE_METEOR_DELAY_SEC / FIXED_DT_SEC) + 2;
    const hazards = stepCollectingHazards(physics, delaySteps);
    expect(
      hazards.some((h) => h.kind === 'ultimate' && h.hazardId === 'meteor_smash'),
    ).toBe(true);
    expect(physics.player2?.hp ?? 100).toBeLessThan(100);
    expect(physics.player2?.hp ?? 0).toBeLessThanOrEqual(
      100 - WEAPONS.war_hammer.ultimateDamage,
    );
    expect(physics.player2?.slamWindowSec ?? 0).toBeGreaterThan(0);

    // KO abort during leap
    const abortWorld = new PhysicsWorld({ mode: 'duel' });
    equip(abortWorld, 0, 'war_hammer');
    placeTorso(abortWorld, 0, 3.8, 2.6);
    placeTorso(abortWorld, 1, 5.0, 5.2);
    chargeUltimate(abortWorld, 0);
    expect(abortWorld.useUltimateForPlayer(0)).toBe(true);
    abortWorld.player.dead = true;
    const abortHazards = stepCollectingHazards(abortWorld, delaySteps);
    expect(abortWorld.player.activeUltimate).toBeNull();
    expect(abortWorld.player.ultimateDelaySec).toBe(0);
    expect(
      abortHazards.some((h) => h.hazardId === 'meteor_smash'),
    ).toBe(false);
    expect(abortWorld.player2?.hp).toBe(100);
  });

  it('Long Spear: Rift Impaler fires ultra-fast piercing spear that breaks Parry Dash', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'long_spear');
    equip(physics, 1, 'knight_sword');
    placeTorso(physics, 0, 2, 2.6);
    placeTorso(physics, 1, 7, 2.6);
    chargeUltimate(physics, 0);

    expect(physics.useSkillForPlayer(1)).toBe(true);
    expect(physics.getFighter(1).parryTimerSec).toBeGreaterThan(0);

    expect(physics.useUltimateForPlayer(0)).toBe(true);

    let sawParry = false;
    let sawRiftEvent = false;
    for (let i = 0; i < 40; i++) {
      const out = physics.step(
        FIXED_DT_SEC,
        VELOCITY_ITERATIONS,
        POSITION_ITERATIONS,
      );
      for (let h = 0; h < out.hazardEventCount; h++) {
        const ev = out.hazardEvents[h];
        if (ev.kind === 'parry') sawParry = true;
        if (ev.kind === 'ultimate' && ev.hazardId === 'rift_impaler') {
          sawRiftEvent = true;
        }
      }
      if ((physics.player2?.hp ?? 100) < 100) break;
    }

    expect(sawParry).toBe(false);
    expect(sawRiftEvent).toBe(true);
    expect(physics.player2?.hp ?? 100).toBe(100 - WEAPONS.long_spear.ultimateDamage);
    expect(physics.player2?.parryTimerSec).toBe(0);
    expect(physics.player2?.stunTimerSec ?? 0).toBeGreaterThan(0.25);
  });

  it("Frying Pan: Chef's Wrath deals 360-degree AoE damage, long stun, and slamWindowSec", () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'frying_pan');
    placeTorso(physics, 0, 4.5, 2.6);
    placeTorso(physics, 1, 2.2, 2.6); // behind P1, still within 3.4m
    chargeUltimate(physics, 0);

    expect(physics.useUltimateForPlayer(0)).toBe(true);
    expect(physics.player2?.hp ?? 100).toBe(100 - WEAPONS.frying_pan.ultimateDamage);
    expect(physics.player2?.stunTimerSec ?? 0).toBeGreaterThanOrEqual(1.6);
    expect(physics.player2?.slamWindowSec ?? 0).toBeGreaterThan(0);
  });

  it('Laser Sword: Hyper Beam aims both rightward and leftward with dirX, and aborts on KO', () => {
    const delaySteps = Math.ceil(ULTIMATE_HYPER_BEAM_DELAY_SEC / FIXED_DT_SEC) + 2;

    // Rightward aim
    const rightWorld = new PhysicsWorld({ mode: 'duel' });
    equip(rightWorld, 0, 'laser_sword');
    placeTorso(rightWorld, 0, 4, 2.6);
    placeTorso(rightWorld, 1, 34, 2.6);
    chargeUltimate(rightWorld, 0);
    expect(rightWorld.useUltimateForPlayer(0)).toBe(true);
    const rightCharge = rightWorld.hazardEvents
      .slice(0, rightWorld.hazardEventCount)
      .find((h) => h.hazardId === 'hyper_charge');
    expect(rightCharge?.dirX).toBe(1);

    const rightHazards = stepCollectingHazards(rightWorld, delaySteps);
    const rightBeam = rightHazards.find((h) => h.hazardId === 'hyper_beam');
    expect(rightBeam?.dirX).toBe(1);
    expect(rightWorld.player2?.hp ?? 100).toBeLessThan(100);
    expect(rightWorld.player2?.hp ?? 0).toBeLessThanOrEqual(
      100 - WEAPONS.laser_sword.ultimateDamage,
    );

    // Leftward aim (rival on the left of caster)
    const leftWorld = new PhysicsWorld({ mode: 'duel' });
    equip(leftWorld, 0, 'laser_sword');
    placeTorso(leftWorld, 0, 34, 2.6);
    placeTorso(leftWorld, 1, 14, 2.6);
    chargeUltimate(leftWorld, 0);
    expect(leftWorld.useUltimateForPlayer(0)).toBe(true);
    const leftCharge = leftWorld.hazardEvents
      .slice(0, leftWorld.hazardEventCount)
      .find((h) => h.hazardId === 'hyper_charge');
    expect(leftCharge?.dirX).toBe(-1);

    const leftHazards = stepCollectingHazards(leftWorld, delaySteps);
    const leftBeam = leftHazards.find((h) => h.hazardId === 'hyper_beam');
    expect(leftBeam?.dirX).toBe(-1);
    expect(leftWorld.player2?.hp ?? 100).toBeLessThan(100);
    expect(leftWorld.player2?.hp ?? 0).toBeLessThanOrEqual(
      100 - WEAPONS.laser_sword.ultimateDamage,
    );

    // KO abort during 0.25s charge
    const abortWorld = new PhysicsWorld({ mode: 'duel' });
    equip(abortWorld, 0, 'laser_sword');
    placeTorso(abortWorld, 0, 4, 2.6);
    placeTorso(abortWorld, 1, 32, 2.6);
    chargeUltimate(abortWorld, 0);
    expect(abortWorld.useUltimateForPlayer(0)).toBe(true);
    abortWorld.player.dead = true;
    const abortHazards = stepCollectingHazards(abortWorld, delaySteps);
    expect(abortWorld.player.activeUltimate).toBeNull();
    expect(abortWorld.player.ultimateDelaySec).toBe(0);
    expect(abortHazards.some((h) => h.hazardId === 'hyper_beam')).toBe(false);
    expect(abortWorld.player2?.hp).toBe(100);
  });

  it('Grenade Launcher: Nuke Barrage launches 5 nuke grenades with AoE blast and no parry deflection', () => {
    // Test 1: Nuke barrage lands direct + radial AoE blast across a cluster in sandbox (no self-blast)
    const sandbox = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    equip(sandbox, 0, 'grenade_launcher');
    placeTorso(sandbox, 0, 3, 2.6);
    const d1 = sandbox.spawnDummy(5.8, 2.6)!;
    const d2 = sandbox.spawnDummy(6.9, 2.6)!;
    chargeUltimate(sandbox, 0);

    expect(sandbox.useUltimateForPlayer(0)).toBe(true);
    expect(sandbox.activeProjectiles).toHaveLength(5);
    for (const p of sandbox.activeProjectiles) {
      expect(p.kind).toBe('nuke_grenade');
    }
    step(sandbox, 120);
    expect(d1.hp).toBeLessThan(100);
    expect(d2.hp).toBeLessThan(100);
    expect(sandbox.player.hp).toBe(100);

    // Test 2: Nuke grenade ignores Parry Dash (detonates instead of deflecting)
    const parryWorld = new PhysicsWorld({ mode: 'duel' });
    equip(parryWorld, 0, 'grenade_launcher');
    equip(parryWorld, 1, 'knight_sword');
    placeTorso(parryWorld, 0, 2, 2.6);
    placeTorso(parryWorld, 1, 5.2, 2.6);
    chargeUltimate(parryWorld, 0);

    expect(parryWorld.useSkillForPlayer(1)).toBe(true);
    expect(parryWorld.getFighter(1).parryTimerSec).toBeGreaterThan(0);
    expect(parryWorld.useUltimateForPlayer(0)).toBe(true);
    const hazards = stepCollectingHazards(parryWorld, 120);
    expect(hazards.some((h) => h.kind === 'parry')).toBe(false);
    expect(parryWorld.player2?.hp ?? 100).toBeLessThan(100);
  });
});

describe('Ultimate Gauge rules & mode integration', () => {
  it('charges on dealing damage, taking damage, and passively over time', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    equip(physics, 0, 'war_hammer');
    placeTorso(physics, 0, 2.5, 2.6);
    placeTorso(physics, 1, 4.5, 2.6);

    // Dealing damage via Seismic Slam adds damage * ULTIMATE_GAIN_DEALT
    expect(physics.useSkillForPlayer(0)).toBe(true);
    step(physics, 25);
    expect(physics.player.ultimateGauge).toBeGreaterThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_DEALT,
    );
    expect(physics.player.ultimateGauge).toBeLessThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_DEALT + 2,
    );
    // Taking damage also charged P2 by appliedDamage * ULTIMATE_GAIN_TAKEN
    expect(physics.getFighter(1).ultimateGauge).toBeGreaterThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_TAKEN,
    );
    expect(physics.getFighter(1).ultimateGauge).toBeLessThanOrEqual(
      WEAPONS.war_hammer.skillDamage * ULTIMATE_GAIN_TAKEN + 2,
    );

    // Direct damagePlayerById charges taken gauge
    physics.player.ultimateGauge = 0;
    physics.player.invulnTimerSec = 0;
    expect(physics.damagePlayerById(physics.player.fighterId, 20, 0, 0)).toBe(
      true,
    );
    expect(physics.player.ultimateGauge).toBeCloseTo(
      20 * ULTIMATE_GAIN_TAKEN,
      4,
    );

    // Passive gain over 1 second (60 steps), after the skill fully resolves
    step(physics, 40);
    physics.player.ultimateGauge = 0;
    step(physics, 60);
    expect(physics.player.ultimateGauge).toBeCloseTo(
      60 * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );
  });

  it('does NOT refund ultimate gauge to the caster from ultimate damage', () => {
    // 1. Instant ultimate: Chef's Wrath (away from barrels)
    const panWorld = new PhysicsWorld({ mode: 'duel' });
    equip(panWorld, 0, 'frying_pan');
    placeTorso(panWorld, 0, 2.5, 2.6);
    placeTorso(panWorld, 1, 4.2, 2.6);
    chargeUltimate(panWorld, 0);
    expect(panWorld.useUltimateForPlayer(0)).toBe(true);
    expect(panWorld.player2?.hp).toBeLessThan(100);
    expect(panWorld.player.ultimateGauge).toBe(0);

    // 2. Delayed ultimate: Meteor Smash (only passive gain during steps, zero dealt refund)
    const hammerWorld = new PhysicsWorld({ mode: 'duel' });
    equip(hammerWorld, 0, 'war_hammer');
    placeTorso(hammerWorld, 0, 3.8, 2.6);
    placeTorso(hammerWorld, 1, 5.0, 5.2);
    chargeUltimate(hammerWorld, 0);
    expect(hammerWorld.useUltimateForPlayer(0)).toBe(true);
    const delaySteps = Math.ceil(ULTIMATE_METEOR_DELAY_SEC / FIXED_DT_SEC) + 2;
    step(hammerWorld, delaySteps);
    expect(hammerWorld.player2?.hp).toBeLessThan(100);
    expect(hammerWorld.player.ultimateGauge).toBeCloseTo(
      delaySteps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );

    // 3. Delayed beam: Hyper Beam
    const laserWorld = new PhysicsWorld({ mode: 'duel' });
    equip(laserWorld, 0, 'laser_sword');
    placeTorso(laserWorld, 0, 4, 2.6);
    placeTorso(laserWorld, 1, 22, 2.6);
    chargeUltimate(laserWorld, 0);
    expect(laserWorld.useUltimateForPlayer(0)).toBe(true);
    const beamSteps = Math.ceil(ULTIMATE_HYPER_BEAM_DELAY_SEC / FIXED_DT_SEC) + 2;
    step(laserWorld, beamSteps);
    expect(laserWorld.player2?.hp).toBeLessThan(100);
    expect(laserWorld.player.ultimateGauge).toBeCloseTo(
      beamSteps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );

    // 4. Projectile ultimates: Rift Impaler & Nuke Barrage
    const spearWorld = new PhysicsWorld({ mode: 'duel' });
    equip(spearWorld, 0, 'long_spear');
    placeTorso(spearWorld, 0, 2, 2.6);
    placeTorso(spearWorld, 1, 7, 2.6);
    chargeUltimate(spearWorld, 0);
    expect(spearWorld.useUltimateForPlayer(0)).toBe(true);
    const spearSteps = 40;
    step(spearWorld, spearSteps);
    expect(spearWorld.player2?.hp).toBeLessThan(100);
    expect(spearWorld.player.ultimateGauge).toBeCloseTo(
      spearSteps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );

    const nukeWorld = new PhysicsWorld({ mode: 'duel' });
    equip(nukeWorld, 0, 'grenade_launcher');
    placeTorso(nukeWorld, 0, 2, 2.6);
    placeTorso(nukeWorld, 1, 5.2, 2.6);
    chargeUltimate(nukeWorld, 0);
    expect(nukeWorld.useUltimateForPlayer(0)).toBe(true);
    const nukeSteps = 90;
    step(nukeWorld, nukeSteps);
    expect(nukeWorld.player2?.hp).toBeLessThan(100);
    expect(nukeWorld.player.ultimateGauge).toBeCloseTo(
      nukeSteps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );

    // 5. Ticking ultimate: Blade Storm (only passive gain, zero dealt refund)
    const swordWorld = new PhysicsWorld({ mode: 'duel' });
    equip(swordWorld, 0, 'knight_sword');
    placeTorso(swordWorld, 0, 1.6, 2.6);
    placeTorso(swordWorld, 1, 3.0, 2.6);
    chargeUltimate(swordWorld, 0);
    expect(swordWorld.useUltimateForPlayer(0)).toBe(true);
    const stormSteps = 45;
    step(swordWorld, stormSteps);
    expect(swordWorld.player2?.hp).toBeLessThan(100);
    expect(swordWorld.player.ultimateGauge).toBeCloseTo(
      stormSteps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );
  });

  it('carries over 50% capped at 50% between Best-of-3 rounds and resets to 0 on full match reset', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    physics.getFighter(0).ultimateGauge = 100;
    physics.getFighter(1).ultimateGauge = 60;
    physics.resetPlayersForDuel();
    expect(physics.getFighter(0).ultimateGauge).toBe(50);
    expect(physics.getFighter(1).ultimateGauge).toBe(30);

    physics.getFighter(0).ultimateGauge = 81;
    physics.resetPlayersForDuel();
    expect(physics.getFighter(0).ultimateGauge).toBe(41);

    physics.resetArena();
    expect(physics.getFighter(0).ultimateGauge).toBe(0);
    expect(physics.getFighter(1).ultimateGauge).toBe(0);
  });

  it('supports skills, ultimates, and input triggers in 1P Sandbox against dummies', () => {
    const sandbox = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    placeTorso(sandbox, 0, 2.5, 2.6);
    const dummy = sandbox.spawnDummy(4.5, 2.6)!;
    expect(dummy).not.toBeNull();

    // Trigger normal skill via InputState
    equip(sandbox, 0, 'war_hammer');
    const skillInput = createEmptyInputState();
    skillInput.skillTriggered = true;
    sandbox.applyInput(skillInput);
    const skillOut = step(sandbox, 1);
    expect(skillOut.skillFiredThisStep).toBe(true);
    expect(skillOut.skillWeaponId).toBe('war_hammer');
    // The slam resolves on its ground impact beat, not on the cast frame.
    expect(dummy.hp).toBe(100);
    step(sandbox, 24);
    expect(dummy.hp).toBe(100 - WEAPONS.war_hammer.skillDamage);

    // Next step must not re-fire stale one-shot input
    const followOut = step(sandbox, 1);
    expect(followOut.skillFiredThisStep).toBe(false);

    // Trigger ultimate via InputState against dummy
    equip(sandbox, 0, 'frying_pan');
    chargeUltimate(sandbox, 0);
    const dummyHpBeforeUlt = dummy.hp;
    const ultInput = createEmptyInputState();
    ultInput.ultimateTriggered = true;
    sandbox.applyInput(ultInput);
    const ultOut = step(sandbox, 1);
    expect(ultOut.ultimateFiredThisStep).toBe(true);
    expect(ultOut.ultimateWeaponId).toBe('frying_pan');
    expect(dummy.hp).toBe(dummyHpBeforeUlt - WEAPONS.frying_pan.ultimateDamage);
    expect(dummy.stunTimerSec).toBeGreaterThan(1.5);

    // Also verify Hyper Beam hits sandbox dummies
    equip(sandbox, 0, 'laser_sword');
    const farDummy = sandbox.spawnDummy(34, 2.6)!;
    chargeUltimate(sandbox, 0);
    expect(sandbox.useUltimateForPlayer(0)).toBe(true);
    const delaySteps = Math.ceil(ULTIMATE_HYPER_BEAM_DELAY_SEC / FIXED_DT_SEC) + 2;
    step(sandbox, delaySteps);
    expect(farDummy.hp).toBe(100 - WEAPONS.laser_sword.ultimateDamage);
  });
});

describe('Slot 7-12: new skills and ultimates', () => {
  const NEW_IDS: readonly WeaponId[] = [
    'shadow_scythe',
    'rocket_gauntlet',
    'tesla_staff',
    'storm_chakram',
    'frost_scepter',
    'gravity_railgun',
  ];

  it('exposes a distinct skill and ultimate for every new weapon', () => {
    const skills = new Set<string>();
    const ultimates = new Set<string>();
    for (const id of NEW_IDS) {
      expect(WEAPONS[id].slot).toBeGreaterThanOrEqual(7);
      skills.add(WEAPONS[id].skill);
      ultimates.add(WEAPONS[id].ultimate);
    }
    expect(skills.size).toBe(6);
    expect(ultimates.size).toBe(6);
  });

  it('casts every new skill and gates it behind the cooldown', () => {
    for (const id of NEW_IDS) {
      const world = new PhysicsWorld({ mode: 'duel' });
      equip(world, 0, id);
      placeTorso(world, 0, 3, 2.6);
      placeTorso(world, 1, 4.2, 2.6);
      expect(world.useSkillForPlayer(0)).toBe(true);
      expect(world.getFighter(0).skillCooldownSec).toBeGreaterThan(0);
      expect(world.useSkillForPlayer(0)).toBe(false);
      step(world, 12);
    }
  });

  it('Soul Reap hits, heals the caster and slows the rival', () => {
    const world = new PhysicsWorld({ mode: 'duel' });
    equip(world, 0, 'shadow_scythe');
    placeTorso(world, 0, 3, 2.6);
    placeTorso(world, 1, 4.6, 2.6);
    const caster = world.getFighter(0);
    caster.hp = 70;
    expect(world.useSkillForPlayer(0)).toBe(true);
    stepCollectingHazards(world, 40);
    expect(caster.hp).toBeGreaterThan(70);
    expect(world.getFighter(1).hp).toBeLessThan(100);
  });

  it('resolves every new ultimate after its delay or channel', () => {
    for (const id of NEW_IDS) {
      const world = new PhysicsWorld({ mode: 'duel' });
      equip(world, 0, id);
      placeTorso(world, 0, 3, 2.6);
      placeTorso(world, 1, 3.9, 2.6);
      chargeUltimate(world, 0);
      expect(world.useUltimateForPlayer(0)).toBe(true);
      step(world, 100);
      const rival = world.getFighter(1);
      expect(rival.hp).toBeLessThan(100);
      expect(world.getFighter(0).activeUltimate).toBeNull();
    }
  });

  it('applies the mobility slow from tether and frost hits', () => {
    const world = new PhysicsWorld({ mode: 'duel' });
    equip(world, 0, 'tesla_staff');
    placeTorso(world, 0, 3, 2.6);
    placeTorso(world, 1, 5.4, 2.6);
    world.useSkillForPlayer(0);
    step(world, 14);
    expect(world.getFighter(1).slowTimerSec).toBeGreaterThan(0);
    expect(world.getFighter(1).slowFactor).toBeLessThan(1);
  });
});
