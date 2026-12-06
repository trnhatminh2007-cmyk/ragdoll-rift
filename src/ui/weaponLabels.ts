import type { WeaponId } from '../config/constants';
import { STRINGS } from '../config/strings';

const WEAPON_NAMES: Record<WeaponId, string> = {
  knight_sword: STRINGS.WEAPON_KNIGHT_SWORD,
  war_hammer: STRINGS.WEAPON_WAR_HAMMER,
  long_spear: STRINGS.WEAPON_LONG_SPEAR,
  frying_pan: STRINGS.WEAPON_FRYING_PAN,
  laser_sword: STRINGS.WEAPON_LASER_SWORD,
  grenade_launcher: STRINGS.WEAPON_GRENADE_LAUNCHER,
};

export function getWeaponDisplayName(weaponId: WeaponId): string {
  return WEAPON_NAMES[weaponId];
}
