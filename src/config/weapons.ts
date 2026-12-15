import {
  MIN_WEAPON_IMPACT_SPEED,
  WEAPON_PALETTE,
  type WeaponId,
} from './constants';

export type { WeaponId };

/** Free starters vs. permanently unlocked through a rewarded ad. */
export type WeaponUnlock = 'free' | 'ad';

export type WeaponSkillId =
  | 'parry_dash'
  | 'seismic_slam'
  | 'piercing_lunge'
  | 'mega_bonk'
  | 'plasma_wave'
  | 'cluster_burst'
  | 'soul_reap'
  | 'rocket_uppercut'
  | 'arc_tether'
  | 'ricochet_toss'
  | 'glacial_wall'
  | 'gravity_well';

export type WeaponUltimateId =
  | 'blade_storm'
  | 'meteor_smash'
  | 'rift_impaler'
  | 'chefs_wrath'
  | 'hyper_beam'
  | 'nuke_barrage'
  | 'death_spiral'
  | 'giga_piledriver'
  | 'thunder_cage'
  | 'blade_vortex'
  | 'blizzard_nova'
  | 'orbital_strike';

export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly slot: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
  /** Melee reach in meters. Also the projectile spawn offset for ranged arms. */
  readonly reachM: number;
  readonly widthM: number;
  readonly massKg: number;
  readonly damage: number;
  readonly knockbackMultiplier: number;
  readonly swingSpeedMultiplier: number;
  readonly hitCooldownSec: number;
  /** Ranged weapons fire a pooled projectile instead of a melee sweep. */
  readonly ranged: boolean;
  readonly unlock: WeaponUnlock;
  readonly skill: WeaponSkillId;
  readonly skillCooldownSec: number;
  readonly skillDamage: number;
  readonly skillImpulse: number;
  readonly ultimate: WeaponUltimateId;
  readonly ultimateDamage: number;
  readonly ultimateImpulse: number;
  readonly color: number;
  readonly accentColor: number;
}

export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  knight_sword: {
    id: 'knight_sword',
    slot: 1,
    reachM: 1.15,
    widthM: 0.18,
    massKg: 0.65,
    damage: 12,
    knockbackMultiplier: 1.0,
    swingSpeedMultiplier: 1.0,
    hitCooldownSec: 0.14,
    ranged: false,
    unlock: 'free',
    skill: 'parry_dash',
    skillCooldownSec: 5.0,
    skillDamage: 18,
    skillImpulse: 26,
    ultimate: 'blade_storm',
    ultimateDamage: 28,
    ultimateImpulse: 36,
    color: WEAPON_PALETTE.KNIGHT_SWORD_COLOR,
    accentColor: WEAPON_PALETTE.KNIGHT_SWORD_ACCENT,
  },
  war_hammer: {
    id: 'war_hammer',
    slot: 2,
    reachM: 1.25,
    widthM: 0.3,
    massKg: 1.35,
    damage: 22,
    knockbackMultiplier: 1.8,
    swingSpeedMultiplier: 0.78,
    hitCooldownSec: 0.22,
    ranged: false,
    unlock: 'free',
    skill: 'seismic_slam',
    skillCooldownSec: 7.0,
    skillDamage: 16,
    skillImpulse: 34,
    ultimate: 'meteor_smash',
    ultimateDamage: 34,
    ultimateImpulse: 55,
    color: WEAPON_PALETTE.WAR_HAMMER_COLOR,
    accentColor: WEAPON_PALETTE.WAR_HAMMER_ACCENT,
  },
  long_spear: {
    id: 'long_spear',
    slot: 3,
    reachM: 1.9,
    widthM: 0.14,
    massKg: 0.55,
    damage: 10,
    knockbackMultiplier: 0.95,
    swingSpeedMultiplier: 1.18,
    hitCooldownSec: 0.12,
    ranged: false,
    unlock: 'free',
    skill: 'piercing_lunge',
    skillCooldownSec: 5.5,
    skillDamage: 15,
    skillImpulse: 30,
    ultimate: 'rift_impaler',
    ultimateDamage: 30,
    ultimateImpulse: 50,
    color: WEAPON_PALETTE.LONG_SPEAR_COLOR,
    accentColor: WEAPON_PALETTE.LONG_SPEAR_ACCENT,
  },
  frying_pan: {
    id: 'frying_pan',
    slot: 4,
    reachM: 0.95,
    widthM: 0.42,
    massKg: 0.9,
    damage: 14,
    knockbackMultiplier: 1.45,
    swingSpeedMultiplier: 0.92,
    hitCooldownSec: 0.18,
    ranged: false,
    unlock: 'ad',
    skill: 'mega_bonk',
    skillCooldownSec: 6.0,
    skillDamage: 15,
    skillImpulse: 24,
    ultimate: 'chefs_wrath',
    ultimateDamage: 24,
    ultimateImpulse: 40,
    color: WEAPON_PALETTE.FRYING_PAN_COLOR,
    accentColor: WEAPON_PALETTE.FRYING_PAN_ACCENT,
  },
  laser_sword: {
    id: 'laser_sword',
    slot: 5,
    reachM: 1.5,
    widthM: 0.12,
    massKg: 0.45,
    damage: 13,
    knockbackMultiplier: 0.8,
    swingSpeedMultiplier: 1.3,
    hitCooldownSec: 0.1,
    ranged: false,
    unlock: 'ad',
    skill: 'plasma_wave',
    skillCooldownSec: 5.0,
    skillDamage: 12,
    skillImpulse: 16,
    ultimate: 'hyper_beam',
    ultimateDamage: 26,
    ultimateImpulse: 45,
    color: WEAPON_PALETTE.LASER_SWORD_COLOR,
    accentColor: WEAPON_PALETTE.LASER_SWORD_ACCENT,
  },
  grenade_launcher: {
    id: 'grenade_launcher',
    slot: 6,
    reachM: 1.0,
    widthM: 0.5,
    massKg: 1.8,
    damage: 20,
    knockbackMultiplier: 2.0,
    swingSpeedMultiplier: 0.7,
    hitCooldownSec: 0.5,
    ranged: true,
    unlock: 'ad',
    skill: 'cluster_burst',
    skillCooldownSec: 7.5,
    skillDamage: 14,
    skillImpulse: 28,
    ultimate: 'nuke_barrage',
    ultimateDamage: 24,
    ultimateImpulse: 42,
    color: WEAPON_PALETTE.GRENADE_LAUNCHER_COLOR,
    accentColor: WEAPON_PALETTE.GRENADE_LAUNCHER_ACCENT,
  },
  shadow_scythe: {
    id: 'shadow_scythe',
    slot: 7,
    reachM: 1.7,
    widthM: 0.2,
    massKg: 0.8,
    damage: 15,
    knockbackMultiplier: 1.25,
    swingSpeedMultiplier: 1.05,
    hitCooldownSec: 0.16,
    ranged: false,
    unlock: 'free',
    skill: 'soul_reap',
    skillCooldownSec: 6.0,
    skillDamage: 16,
    skillImpulse: 22,
    ultimate: 'death_spiral',
    ultimateDamage: 30,
    ultimateImpulse: 44,
    color: WEAPON_PALETTE.SHADOW_SCYTHE_COLOR,
    accentColor: WEAPON_PALETTE.SHADOW_SCYTHE_ACCENT,
  },
  rocket_gauntlet: {
    id: 'rocket_gauntlet',
    slot: 8,
    reachM: 1.0,
    widthM: 0.4,
    massKg: 1.5,
    damage: 18,
    knockbackMultiplier: 2.3,
    swingSpeedMultiplier: 1.15,
    hitCooldownSec: 0.15,
    ranged: false,
    unlock: 'ad',
    skill: 'rocket_uppercut',
    skillCooldownSec: 5.5,
    skillDamage: 17,
    skillImpulse: 48,
    ultimate: 'giga_piledriver',
    ultimateDamage: 32,
    ultimateImpulse: 52,
    color: WEAPON_PALETTE.ROCKET_GAUNTLET_COLOR,
    accentColor: WEAPON_PALETTE.ROCKET_GAUNTLET_ACCENT,
  },
  tesla_staff: {
    id: 'tesla_staff',
    slot: 9,
    reachM: 1.15,
    widthM: 0.16,
    massKg: 0.6,
    damage: 11,
    knockbackMultiplier: 0.8,
    swingSpeedMultiplier: 1.0,
    hitCooldownSec: 0.35,
    ranged: true,
    unlock: 'ad',
    skill: 'arc_tether',
    skillCooldownSec: 6.5,
    skillDamage: 6,
    skillImpulse: 10,
    ultimate: 'thunder_cage',
    ultimateDamage: 28,
    ultimateImpulse: 46,
    color: WEAPON_PALETTE.TESLA_STAFF_COLOR,
    accentColor: WEAPON_PALETTE.TESLA_STAFF_ACCENT,
  },
  storm_chakram: {
    id: 'storm_chakram',
    slot: 10,
    reachM: 0.85,
    widthM: 0.3,
    massKg: 0.7,
    damage: 14,
    knockbackMultiplier: 1.1,
    swingSpeedMultiplier: 1.2,
    hitCooldownSec: 0.45,
    ranged: true,
    unlock: 'ad',
    skill: 'ricochet_toss',
    skillCooldownSec: 5.0,
    skillDamage: 15,
    skillImpulse: 24,
    ultimate: 'blade_vortex',
    ultimateDamage: 26,
    ultimateImpulse: 40,
    color: WEAPON_PALETTE.STORM_CHAKRAM_COLOR,
    accentColor: WEAPON_PALETTE.STORM_CHAKRAM_ACCENT,
  },
  frost_scepter: {
    id: 'frost_scepter',
    slot: 11,
    reachM: 1.25,
    widthM: 0.18,
    massKg: 0.5,
    damage: 12,
    knockbackMultiplier: 0.9,
    swingSpeedMultiplier: 1.0,
    hitCooldownSec: 0.38,
    ranged: true,
    unlock: 'ad',
    skill: 'glacial_wall',
    skillCooldownSec: 6.0,
    skillDamage: 14,
    skillImpulse: 32,
    ultimate: 'blizzard_nova',
    ultimateDamage: 22,
    ultimateImpulse: 34,
    color: WEAPON_PALETTE.FROST_SCEPTER_COLOR,
    accentColor: WEAPON_PALETTE.FROST_SCEPTER_ACCENT,
  },
  gravity_railgun: {
    id: 'gravity_railgun',
    slot: 12,
    reachM: 1.55,
    widthM: 0.22,
    massKg: 2.2,
    damage: 24,
    knockbackMultiplier: 1.6,
    swingSpeedMultiplier: 0.72,
    hitCooldownSec: 0.8,
    ranged: true,
    unlock: 'ad',
    skill: 'gravity_well',
    skillCooldownSec: 7.0,
    skillDamage: 18,
    skillImpulse: 30,
    ultimate: 'orbital_strike',
    ultimateDamage: 36,
    ultimateImpulse: 56,
    color: WEAPON_PALETTE.GRAVITY_RAILGUN_COLOR,
    accentColor: WEAPON_PALETTE.GRAVITY_RAILGUN_ACCENT,
  },
};

export const WEAPON_SLOT_ORDER: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
  'frying_pan',
  'laser_sword',
  'grenade_launcher',
  'shadow_scythe',
  'rocket_gauntlet',
  'tesla_staff',
  'storm_chakram',
  'frost_scepter',
  'gravity_railgun',
] as const;

export const FREE_WEAPON_IDS: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
  'shadow_scythe',
] as const;

export const DEFAULT_WEAPON_ID: WeaponId = 'knight_sword';

const DAMAGE_SPEED_RANGE_MPS = 10.0;
/**
 * Playtest B7: reports of 5-45 damage on the same weapon made swing speed feel
 * random. Cap the speed bonus at +25% so the damage range stays readable while
 * fast swings still feel rewarding.
 */
const DAMAGE_SPEED_BONUS_MAX = 0.25;

/** Move one slot around the twelve-weapon catalogue (wraps). */
export function cycleWeaponId(
  current: WeaponId,
  direction: -1 | 1,
): WeaponId {
  const index = WEAPON_SLOT_ORDER.indexOf(current);
  const safeIndex = index < 0 ? 0 : index;
  const nextIndex =
    (safeIndex + direction + WEAPON_SLOT_ORDER.length) %
    WEAPON_SLOT_ORDER.length;
  return WEAPON_SLOT_ORDER[nextIndex];
}

export function getWeaponDefinition(id: WeaponId): WeaponDefinition {
  return WEAPONS[id];
}

export function isFreeWeapon(id: WeaponId): boolean {
  return WEAPONS[id].unlock === 'free';
}

export function computeWeaponDamage(
  def: WeaponDefinition,
  relSpeed: number,
): number {
  const baseDamage = def.damage;
  const maxDamage = Math.max(
    baseDamage,
    Math.round(baseDamage * (1 + DAMAGE_SPEED_BONUS_MAX)),
  );

  if (!Number.isFinite(relSpeed) || relSpeed <= MIN_WEAPON_IMPACT_SPEED) {
    return Math.max(1, baseDamage);
  }

  const bonusT = Math.min(
    1,
    (relSpeed - MIN_WEAPON_IMPACT_SPEED) / DAMAGE_SPEED_RANGE_MPS,
  );
  const scaled = Math.round(
    baseDamage * (1 + DAMAGE_SPEED_BONUS_MAX * bonusT),
  );
  const clamped =
    scaled < baseDamage ? baseDamage : scaled > maxDamage ? maxDamage : scaled;
  return Math.max(1, clamped);
}
