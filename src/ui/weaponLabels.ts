import type { WeaponId } from '../config/constants';
import {
  WEAPONS,
  type WeaponSkillId,
  type WeaponUltimateId,
} from '../config/weapons';
import { STRINGS } from '../config/strings';

export interface WeaponStatBars {
  readonly damagePct: number;
  readonly speedPct: number;
  readonly knockbackPct: number;
}

const WEAPON_NAMES: Record<WeaponId, string> = {
  knight_sword: STRINGS.WEAPON_KNIGHT_SWORD,
  war_hammer: STRINGS.WEAPON_WAR_HAMMER,
  long_spear: STRINGS.WEAPON_LONG_SPEAR,
  frying_pan: STRINGS.WEAPON_FRYING_PAN,
  laser_sword: STRINGS.WEAPON_LASER_SWORD,
  grenade_launcher: STRINGS.WEAPON_GRENADE_LAUNCHER,
  shadow_scythe: STRINGS.WEAPON_SHADOW_SCYTHE,
  rocket_gauntlet: STRINGS.WEAPON_ROCKET_GAUNTLET,
  tesla_staff: STRINGS.WEAPON_TESLA_STAFF,
  storm_chakram: STRINGS.WEAPON_STORM_CHAKRAM,
  frost_scepter: STRINGS.WEAPON_FROST_SCEPTER,
  gravity_railgun: STRINGS.WEAPON_GRAVITY_RAILGUN,
};

const WEAPON_TRAITS: Record<WeaponId, string> = {
  knight_sword: STRINGS.WEAPON_TRAIT_KNIGHT_SWORD,
  war_hammer: STRINGS.WEAPON_TRAIT_WAR_HAMMER,
  long_spear: STRINGS.WEAPON_TRAIT_LONG_SPEAR,
  frying_pan: STRINGS.WEAPON_TRAIT_FRYING_PAN,
  laser_sword: STRINGS.WEAPON_TRAIT_LASER_SWORD,
  grenade_launcher: STRINGS.WEAPON_TRAIT_GRENADE_LAUNCHER,
  shadow_scythe: STRINGS.WEAPON_TRAIT_SHADOW_SCYTHE,
  rocket_gauntlet: STRINGS.WEAPON_TRAIT_ROCKET_GAUNTLET,
  tesla_staff: STRINGS.WEAPON_TRAIT_TESLA_STAFF,
  storm_chakram: STRINGS.WEAPON_TRAIT_STORM_CHAKRAM,
  frost_scepter: STRINGS.WEAPON_TRAIT_FROST_SCEPTER,
  gravity_railgun: STRINGS.WEAPON_TRAIT_GRAVITY_RAILGUN,
};

const SKILL_NAMES: Record<WeaponSkillId, string> = {
  parry_dash: STRINGS.WEAPON_SKILL_PARRY_DASH,
  seismic_slam: STRINGS.WEAPON_SKILL_SEISMIC_SLAM,
  piercing_lunge: STRINGS.WEAPON_SKILL_PIERCING_LUNGE,
  mega_bonk: STRINGS.WEAPON_SKILL_MEGA_BONK,
  plasma_wave: STRINGS.WEAPON_SKILL_PLASMA_WAVE,
  cluster_burst: STRINGS.WEAPON_SKILL_CLUSTER_BURST,
  soul_reap: STRINGS.WEAPON_SKILL_SOUL_REAP,
  rocket_uppercut: STRINGS.WEAPON_SKILL_ROCKET_UPPERCUT,
  arc_tether: STRINGS.WEAPON_SKILL_ARC_TETHER,
  ricochet_toss: STRINGS.WEAPON_SKILL_RICOCHET_TOSS,
  glacial_wall: STRINGS.WEAPON_SKILL_GLACIAL_WALL,
  gravity_well: STRINGS.WEAPON_SKILL_GRAVITY_WELL,
};

const SKILL_DESCRIPTIONS: Record<WeaponSkillId, string> = {
  parry_dash: STRINGS.WEAPON_SKILL_PARRY_DASH_DESC,
  seismic_slam: STRINGS.WEAPON_SKILL_SEISMIC_SLAM_DESC,
  piercing_lunge: STRINGS.WEAPON_SKILL_PIERCING_LUNGE_DESC,
  mega_bonk: STRINGS.WEAPON_SKILL_MEGA_BONK_DESC,
  plasma_wave: STRINGS.WEAPON_SKILL_PLASMA_WAVE_DESC,
  cluster_burst: STRINGS.WEAPON_SKILL_CLUSTER_BURST_DESC,
  soul_reap: STRINGS.WEAPON_SKILL_SOUL_REAP_DESC,
  rocket_uppercut: STRINGS.WEAPON_SKILL_ROCKET_UPPERCUT_DESC,
  arc_tether: STRINGS.WEAPON_SKILL_ARC_TETHER_DESC,
  ricochet_toss: STRINGS.WEAPON_SKILL_RICOCHET_TOSS_DESC,
  glacial_wall: STRINGS.WEAPON_SKILL_GLACIAL_WALL_DESC,
  gravity_well: STRINGS.WEAPON_SKILL_GRAVITY_WELL_DESC,
};

const ULTIMATE_NAMES: Record<WeaponUltimateId, string> = {
  blade_storm: STRINGS.WEAPON_ULTIMATE_BLADE_STORM,
  meteor_smash: STRINGS.WEAPON_ULTIMATE_METEOR_SMASH,
  rift_impaler: STRINGS.WEAPON_ULTIMATE_RIFT_IMPALER,
  chefs_wrath: STRINGS.WEAPON_ULTIMATE_CHEFS_WRATH,
  hyper_beam: STRINGS.WEAPON_ULTIMATE_HYPER_BEAM,
  nuke_barrage: STRINGS.WEAPON_ULTIMATE_NUKE_BARRAGE,
  death_spiral: STRINGS.WEAPON_ULTIMATE_DEATH_SPIRAL,
  giga_piledriver: STRINGS.WEAPON_ULTIMATE_GIGA_PILEDRIVER,
  thunder_cage: STRINGS.WEAPON_ULTIMATE_THUNDER_CAGE,
  blade_vortex: STRINGS.WEAPON_ULTIMATE_BLADE_VORTEX,
  blizzard_nova: STRINGS.WEAPON_ULTIMATE_BLIZZARD_NOVA,
  orbital_strike: STRINGS.WEAPON_ULTIMATE_ORBITAL_STRIKE,
};

const ULTIMATE_DESCRIPTIONS: Record<WeaponUltimateId, string> = {
  blade_storm: STRINGS.WEAPON_ULTIMATE_BLADE_STORM_DESC,
  meteor_smash: STRINGS.WEAPON_ULTIMATE_METEOR_SMASH_DESC,
  rift_impaler: STRINGS.WEAPON_ULTIMATE_RIFT_IMPALER_DESC,
  chefs_wrath: STRINGS.WEAPON_ULTIMATE_CHEFS_WRATH_DESC,
  hyper_beam: STRINGS.WEAPON_ULTIMATE_HYPER_BEAM_DESC,
  nuke_barrage: STRINGS.WEAPON_ULTIMATE_NUKE_BARRAGE_DESC,
  death_spiral: STRINGS.WEAPON_ULTIMATE_DEATH_SPIRAL_DESC,
  giga_piledriver: STRINGS.WEAPON_ULTIMATE_GIGA_PILEDRIVER_DESC,
  thunder_cage: STRINGS.WEAPON_ULTIMATE_THUNDER_CAGE_DESC,
  blade_vortex: STRINGS.WEAPON_ULTIMATE_BLADE_VORTEX_DESC,
  blizzard_nova: STRINGS.WEAPON_ULTIMATE_BLIZZARD_NOVA_DESC,
  orbital_strike: STRINGS.WEAPON_ULTIMATE_ORBITAL_STRIKE_DESC,
};

function clampPct(value: number): number {
  const rounded = Math.round(value);
  return rounded < 0 ? 0 : rounded > 100 ? 100 : rounded;
}

export function getWeaponDisplayName(weaponId: WeaponId): string {
  return WEAPON_NAMES[weaponId];
}

export function getWeaponTrait(weaponId: WeaponId): string {
  return WEAPON_TRAITS[weaponId];
}

export function getWeaponSkillName(weaponId: WeaponId): string {
  return SKILL_NAMES[WEAPONS[weaponId].skill];
}

export function getWeaponSkillDescription(weaponId: WeaponId): string {
  return SKILL_DESCRIPTIONS[WEAPONS[weaponId].skill];
}

export function getWeaponUltimateName(weaponId: WeaponId): string {
  return ULTIMATE_NAMES[WEAPONS[weaponId].ultimate];
}

export function getWeaponUltimateDescription(weaponId: WeaponId): string {
  return ULTIMATE_DESCRIPTIONS[WEAPONS[weaponId].ultimate];
}

export function getSkillCooldown(weaponId: WeaponId): number {
  return WEAPONS[weaponId].skillCooldownSec;
}

/** Normalized 0..100 stat bar values for icon-first Armory cards. */
export function getWeaponStatBars(weaponId: WeaponId): WeaponStatBars {
  const def = WEAPONS[weaponId];
  const effectiveDamage = def.ranged ? def.damage * 1.15 : def.damage;
  return {
    damagePct: clampPct((effectiveDamage / 24) * 100),
    speedPct: clampPct(((def.swingSpeedMultiplier - 0.62) / (1.3 - 0.62)) * 100),
    knockbackPct: clampPct(((def.knockbackMultiplier - 0.68) / (2.0 - 0.68)) * 100),
  };
}
