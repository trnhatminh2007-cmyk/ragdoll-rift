import type { WeaponId } from './constants';
import type { MapId } from './maps';
import type { PropAssetId } from './assetManifest';
import { WEAPONS } from './weapons';

/** Canonical relative URL for each weapon's sprite (`public/assets/weapons/<id>/weapon.png`). */
export function getWeaponSpritePath(id: WeaponId): string {
  return `./assets/weapons/${id}/weapon.png`;
}

/** Canonical relative URL for a weapon's normal skill icon PNG. */
export function getSkillIconPath(weaponId: WeaponId): string {
  return `./assets/weapons/${weaponId}/skill_${WEAPONS[weaponId].skill}.png`;
}

/** Canonical relative URL for a weapon's ultimate icon PNG. */
export function getUltimateIconPath(weaponId: WeaponId): string {
  return `./assets/weapons/${weaponId}/ult_${WEAPONS[weaponId].ultimate}.png`;
}

const ABILITY_ICON_PATHS: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const def of Object.values(WEAPONS)) {
    map[def.skill] = `./assets/weapons/${def.id}/skill_${def.skill}.png`;
    map[def.ultimate] = `./assets/weapons/${def.id}/ult_${def.ultimate}.png`;
  }
  return map;
})();

/** Resolves any skill or ultimate ID to its weapon-scoped icon PNG path. */
export function getAbilityIconPath(abilityId: string): string {
  return ABILITY_ICON_PATHS[abilityId] ?? '';
}

export const MINI_PAN_PROP_ASSET_PATH =
  './assets/weapons/frying_pan/prop_mini_pan.png';

/** Background art per arena map (`public/assets/maps/<id>/bg.webp`). */
export function getMapBgPath(id: MapId): string {
  return `./assets/maps/${id}/bg.webp`;
}

/** Thumbnail preview for each arena map (`public/assets/maps/<id>/thumb.png`). */
export function getMapThumbPath(id: MapId): string {
  return `./assets/maps/${id}/thumb.png`;
}

/** Props that carry a bespoke skin per arena map (`public/assets/maps/<mapId>/<kind>.png`). */
export const THEMED_MAP_PROP_IDS = [
  'platform',
  'bounce_pad',
  'explosive_barrel',
] as const;

export type ThemedMapPropId = (typeof THEMED_MAP_PROP_IDS)[number];

/** Canonical relative URL for a map-themed prop texture. */
export function getMapThemedPropPath(
  id: MapId,
  prop: ThemedMapPropId,
): string {
  return `./assets/maps/${id}/${prop}.png`;
}

export const FIGHTER_SKIN_IDS = ['p1', 'p2'] as const;
export type FighterSkinId = (typeof FIGHTER_SKIN_IDS)[number];

export const FIGHTER_PART_IDS = ['head', 'torso', 'arm', 'leg'] as const;
export type FighterPartId = (typeof FIGHTER_PART_IDS)[number];

/** Canonical relative URL for cel-shaded modular fighter limb/armor sprites. */
export function getFighterPartPath(
  skin: FighterSkinId,
  part: FighterPartId,
): string {
  return `./assets/fighters/${skin}/${part}.png`;
}

/** Organized prop & pickup paths (`maps/<mapId>/`, `maps/shared/`, and `pickups/`). */
export const PROP_ASSET_PATHS: Readonly<Record<PropAssetId, string>> = {
  platform: './assets/maps/rift_colosseum/platform.png',
  bounce_pad: './assets/maps/rift_colosseum/bounce_pad.png',
  spike_pit: './assets/maps/rift_colosseum/spike_pit.png',
  explosive_barrel: './assets/maps/rift_colosseum/explosive_barrel.png',
  moving_platform: './assets/maps/sky_bridges/moving_platform.png',
  crumble_platform: './assets/maps/magma_foundry/crumble_platform.png',
  saw_blade: './assets/maps/magma_foundry/saw_blade.png',
  teleporter_pad: './assets/maps/cyber_lab/teleporter_pad.png',
  bumper_orb: './assets/maps/cyber_lab/bumper_orb.png',
  wind_zone: './assets/maps/sky_bridges/wind_zone.png',
  meteor_hazard_warn: './assets/maps/shared/meteor_hazard_warn.png',
  supply_crate: './assets/maps/shared/supply_crate.png',
  lava_surface: './assets/maps/magma_foundry/lava_surface.png',
  void_mist: './assets/maps/sky_bridges/void_mist.png',
  laser_gate: './assets/maps/cyber_lab/laser_gate.png',
  meteor_rock: './assets/maps/shared/meteor_rock.png',
  prop_grenade: './assets/weapons/grenade_launcher/prop_grenade.png',
  prop_nuke_warhead: './assets/weapons/grenade_launcher/prop_nuke_warhead.png',
  prop_frost_bolt: './assets/weapons/frost_scepter/prop_frost_bolt.png',
  prop_glacial_wall: './assets/weapons/frost_scepter/prop_glacial_wall.png',
  prop_spear_lunge: './assets/weapons/long_spear/prop_spear_lunge.png',
  prop_rail_bolt: './assets/weapons/gravity_railgun/prop_rail_bolt.png',
  healing_apple: './assets/pickups/healing_apple.png',
  shockwave_bomb: './assets/pickups/shockwave_bomb.png',
  buff_fury: './assets/pickups/buff_fury.png',
  buff_shield: './assets/pickups/buff_shield.png',
  buff_haste: './assets/pickups/buff_haste.png',
};
