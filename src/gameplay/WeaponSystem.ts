import {
  MIN_WEAPON_IMPACT_SPEED,
  WEAPON_PALETTE,
  type WeaponId,
} from '../config/constants';

export type { WeaponId };

export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly slot: 1 | 2 | 3 | 4 | 5 | 6;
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
  // Week 8 meta-shop unlocks. They reuse the swing physics but each has a
  // clearly different reach / mass / knockback profile.
  frying_pan: {
    id: 'frying_pan',
    slot: 4,
    reachM: 0.95,
    widthM: 0.42,
    massKg: 0.9,
    damage: 14,
    knockbackMultiplier: 1.4,
    swingSpeedMultiplier: 0.92,
    hitCooldownSec: 0.18,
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
    knockbackMultiplier: 0.7,
    swingSpeedMultiplier: 1.3,
    hitCooldownSec: 0.1,
    color: WEAPON_PALETTE.LASER_SWORD_COLOR,
    accentColor: WEAPON_PALETTE.LASER_SWORD_ACCENT,
  },
  grenade_launcher: {
    id: 'grenade_launcher',
    slot: 6,
    reachM: 1.0,
    widthM: 0.5,
    massKg: 1.8,
    damage: 30,
    knockbackMultiplier: 2.1,
    swingSpeedMultiplier: 0.6,
    hitCooldownSec: 0.3,
    color: WEAPON_PALETTE.GRENADE_LAUNCHER_COLOR,
    accentColor: WEAPON_PALETTE.GRENADE_LAUNCHER_ACCENT,
  },
};

export const WEAPON_SLOT_ORDER: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
  'frying_pan',
  'laser_sword',
  'grenade_launcher',
] as const;

const DAMAGE_SPEED_RANGE_MPS = 10.0;
/**
 * Week 8 (playtest B7): reports of 5-45 damage on the same weapon made swing
 * speed feel random. Cap the speed bonus at +25% instead of +50% so the
 * damage range stays readable while fast swings still feel rewarding.
 */
const DAMAGE_SPEED_BONUS_MAX = 0.25;

export class WeaponSystem {
  private _activeWeaponId: WeaponId = 'knight_sword';
  private defaultWeaponId: WeaponId = 'knight_sword';
  /** Week 8: only permanently-owned (or trial) weapons may be equipped. */
  private usableIds: ReadonlySet<WeaponId> = new Set<WeaponId>([
    'knight_sword',
    'war_hammer',
    'long_spear',
  ]);

  get activeWeaponId(): WeaponId {
    return this._activeWeaponId;
  }

  getActiveWeapon(): WeaponDefinition {
    return STARTER_WEAPONS[this._activeWeaponId];
  }

  isUsable(id: WeaponId): boolean {
    return this.usableIds.has(id);
  }

  /** Applied at boot and again after the meta shop changes the loadout. */
  setLoadout(ids: readonly WeaponId[], startId: WeaponId): WeaponDefinition {
    this.usableIds = new Set<WeaponId>(ids);
    const nextDefault = this.usableIds.has(startId)
      ? startId
      : (ids[0] ?? 'knight_sword');
    this.defaultWeaponId = nextDefault;
    this._activeWeaponId = nextDefault;
    return STARTER_WEAPONS[nextDefault];
  }

  setActiveWeapon(id: WeaponId): WeaponDefinition {
    this._activeWeaponId = id;
    return STARTER_WEAPONS[id];
  }

  switchWeapon(id: WeaponId): WeaponDefinition {
    return this.setActiveWeapon(id);
  }

  switchBySlot(slot: number): WeaponDefinition | null {
    if (Number.isInteger(slot) && slot >= 1 && slot <= WEAPON_SLOT_ORDER.length) {
      const id = WEAPON_SLOT_ORDER[slot - 1];
      if (!this.usableIds.has(id)) {
        return null;
      }
      return this.setActiveWeapon(id);
    }
    return null;
  }

  computeDamage(relSpeed: number, weapon?: WeaponDefinition): number {
    const def = weapon ?? STARTER_WEAPONS[this._activeWeaponId];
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
    const scaled = Math.round(baseDamage * (1 + DAMAGE_SPEED_BONUS_MAX * bonusT));
    const clamped =
      scaled < baseDamage ? baseDamage : scaled > maxDamage ? maxDamage : scaled;
    return Math.max(1, clamped);
  }

  reset(): void {
    this._activeWeaponId = this.defaultWeaponId;
  }
}
