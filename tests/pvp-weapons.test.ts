import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_RAGDOLLS,
  PLAYER2_SPAWN_X_M,
  PLAYER_SPAWN_X_M,
} from '../src/config/constants';
import {
  FREE_WEAPON_IDS,
  WEAPONS,
  WEAPON_SLOT_ORDER,
  computeWeaponDamage,
} from '../src/config/weapons';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { WeaponSystem } from '../src/gameplay/WeaponSystem';

describe('WeaponSystem: three-slot duel loadouts', () => {
  it('starts both duelists on the three free starters', () => {
    const weapons = new WeaponSystem();
    expect(weapons.getLoadout(0)).toEqual([...FREE_WEAPON_IDS.slice(0, 3)]);
    expect(weapons.getLoadout(1)).toEqual([...FREE_WEAPON_IDS.slice(0, 3)]);
    expect(weapons.getActiveWeaponId(0)).toBe('knight_sword');
    expect(weapons.getActiveWeaponId(1)).toBe('knight_sword');
  });

  it('cycles only inside the three picked weapons, independently per player', () => {
    const weapons = new WeaponSystem();
    weapons.setLoadout(0, ['knight_sword', 'long_spear', 'laser_sword']);
    weapons.setLoadout(1, ['war_hammer', 'frying_pan', 'grenade_launcher']);

    expect(weapons.cycle(0, 1).id).toBe('long_spear');
    expect(weapons.cycle(0, 1).id).toBe('laser_sword');
    expect(weapons.cycle(0, 1).id).toBe('knight_sword');
    expect(weapons.cycle(0, -1).id).toBe('laser_sword');

    expect(weapons.cycle(1, 1).id).toBe('frying_pan');
    expect(weapons.getActiveWeaponId(0)).toBe('laser_sword');
    expect(weapons.getActiveWeaponId(1)).toBe('frying_pan');
  });

  it('sanitizes duplicate, invalid and short loadouts with the free starters', () => {
    const weapons = new WeaponSystem();
    weapons.setLoadout(0, ['laser_sword', 'laser_sword', 'not_a_weapon' as never]);
    const loadout = weapons.getLoadout(0);
    expect(loadout).toHaveLength(3);
    expect(loadout[0]).toBe('laser_sword');
    expect(new Set(loadout).size).toBe(3);
    for (const id of loadout) {
      expect(WEAPON_SLOT_ORDER).toContain(id);
    }
  });

  it('maps each round to a fixed slot and reset returns to slot 0', () => {
    const weapons = new WeaponSystem();
    weapons.setLoadout(0, ['long_spear', 'frying_pan', 'grenade_launcher']);
    expect(weapons.setActiveIndex(0, 1).id).toBe('frying_pan');
    expect(weapons.getActiveIndex(0)).toBe(1);
    weapons.reset();
    expect(weapons.getActiveIndex(0)).toBe(0);
    expect(weapons.getActiveWeaponId(0)).toBe('long_spear');
  });

  it('caps the swing-speed damage bonus at +25% for every weapon', () => {
    for (const id of WEAPON_SLOT_ORDER) {
      const def = WEAPONS[id];
      const max = Math.round(def.damage * 1.25);
      expect(computeWeaponDamage(def, 0)).toBe(def.damage);
      expect(computeWeaponDamage(def, 1000)).toBe(max);
      expect(computeWeaponDamage(def, 50)).toBeLessThanOrEqual(max);
      expect(computeWeaponDamage(def, Number.NaN)).toBe(def.damage);
    }
  });

  it('declares four free and eight ad-locked weapons, each with a skill', () => {
    expect(FREE_WEAPON_IDS).toHaveLength(4);
    const locked = WEAPON_SLOT_ORDER.filter((id) => WEAPONS[id].unlock === 'ad');
    expect(locked).toHaveLength(8);
    for (const id of WEAPON_SLOT_ORDER) {
      expect(WEAPONS[id].skillCooldownSec).toBeGreaterThan(0);
      expect(WEAPONS[id].skillDamage).toBeGreaterThan(0);
    }
  });
});

describe('PhysicsWorld: per-fighter weapon loadouts', () => {
  it('reconfigures only the selected duelist', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    const p2 = physics.player2;
    expect(p2).not.toBeNull();
    if (p2 === null) return;

    physics.equipWeapon(1, WEAPONS.war_hammer);
    expect(p2.weaponId).toBe('war_hammer');
    expect(p2.weaponDamage).toBe(WEAPONS.war_hammer.damage);
    expect(p2.weaponSkillId).toBe('seismic_slam');
    expect(p2.weaponSkillCooldownSec).toBe(WEAPONS.war_hammer.skillCooldownSec);

    expect(physics.player.weaponId).toBe('knight_sword');
    expect(physics.player.weaponSkillId).toBe('parry_dash');
  });

  it('keeps the two spawn marks mirrored and inside the ragdoll cap', () => {
    const physics = new PhysicsWorld({ mode: 'duel' });
    expect(physics.players).toHaveLength(2);
    expect(physics.dummies).toHaveLength(0);
    expect(physics.player.bodies.torso.getPosition().x).toBeCloseTo(
      PLAYER_SPAWN_X_M,
      1,
    );
    expect(physics.player2?.bodies.torso.getPosition().x ?? 0).toBeCloseTo(
      PLAYER2_SPAWN_X_M,
      1,
    );
    expect(physics.allFighters.length).toBeLessThanOrEqual(MAX_ACTIVE_RAGDOLLS);
  });
});
