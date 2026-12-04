import {
  MIN_WEAPON_IMPACT_SPEED,
  WEAPON_PALETTE,
  type WeaponId,
} from '../config/constants';

export type { WeaponId };

export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly slot: 1 | 2 | 3;
  readonly reachM: number;
  readonly widthM: number;
  readonly massKg: number;
  readonly damage: number;
  readonly knockbackMultiplier: number;
  readonly swingSpeedMultiplier: number;
  readonly hitCooldownSec: number;
  readonly color: number;
  readonly accentColor: number;
}

export const STARTER_WEAPONS: Record<WeaponId, WeaponDefinition> = {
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
    knockbackMultiplier: 1.65,
    swingSpeedMultiplier: 0.78,
    hitCooldownSec: 0.22,
    color: WEAPON_PALETTE.WAR_HAMMER_COLOR,
    accentColor: WEAPON_PALETTE.WAR_HAMMER_ACCENT,
  },
  long_spear: {
    id: 'long_spear',
    slot: 3,
    reachM: 1.7,
    widthM: 0.14,
    massKg: 0.55,
    damage: 10,
    knockbackMultiplier: 0.85,
    swingSpeedMultiplier: 1.18,
    hitCooldownSec: 0.12,
    color: WEAPON_PALETTE.LONG_SPEAR_COLOR,
    accentColor: WEAPON_PALETTE.LONG_SPEAR_ACCENT,
  },
};

export const WEAPON_SLOT_ORDER: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
] as const;

const DAMAGE_SPEED_RANGE_MPS = 10.0;

export class WeaponSystem {
  private _activeWeaponId: WeaponId = 'knight_sword';

  get activeWeaponId(): WeaponId {
    return this._activeWeaponId;
  }

  getActiveWeapon(): WeaponDefinition {
    return STARTER_WEAPONS[this._activeWeaponId];
  }

  switchWeapon(id: WeaponId): WeaponDefinition {
    this._activeWeaponId = id;
    return STARTER_WEAPONS[id];
  }

  switchBySlot(slot: number): WeaponDefinition | null {
    if (slot === 1 || slot === 2 || slot === 3) {
      const id = WEAPON_SLOT_ORDER[slot - 1];
      this._activeWeaponId = id;
      return STARTER_WEAPONS[id];
    }
    return null;
  }

  computeDamage(relSpeed: number, weapon?: WeaponDefinition): number {
    const def = weapon ?? STARTER_WEAPONS[this._activeWeaponId];
    const baseDamage = def.damage;
    const maxDamage = Math.max(baseDamage, Math.round(baseDamage * 1.5));

    if (!Number.isFinite(relSpeed) || relSpeed <= MIN_WEAPON_IMPACT_SPEED) {
      return Math.max(1, baseDamage);
    }

    const bonusT = Math.min(
      1,
      (relSpeed - MIN_WEAPON_IMPACT_SPEED) / DAMAGE_SPEED_RANGE_MPS,
    );
    const scaled = Math.round(baseDamage * (1 + 0.5 * bonusT));
    const clamped =
      scaled < baseDamage ? baseDamage : scaled > maxDamage ? maxDamage : scaled;
    return Math.max(1, clamped);
  }

  reset(): void {
    this._activeWeaponId = 'knight_sword';
  }
}
