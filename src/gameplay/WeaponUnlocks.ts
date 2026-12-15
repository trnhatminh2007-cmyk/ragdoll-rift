import {
  FREE_WEAPON_IDS,
  WEAPONS,
  WEAPON_SLOT_ORDER,
  type WeaponId,
} from '../config/weapons';

const VALID_IDS: ReadonlySet<string> = new Set(WEAPON_SLOT_ORDER);

/**
 * Account-wide weapon unlocks. Pure logic (raw string in/out): the app layer
 * persists `serialize()` through `SaveStorage`, so this file stays free of DOM
 * and platform imports.
 *
 * The three starter weapons are always unlocked. The other three are granted
 * permanently by watching a rewarded ad in the Armory.
 */
export class WeaponUnlocks {
  private readonly unlocked = new Set<WeaponId>(FREE_WEAPON_IDS);

  isUnlocked(id: WeaponId): boolean {
    return this.unlocked.has(id);
  }

  /** Returns true only when this call actually unlocked a new weapon. */
  unlock(id: WeaponId): boolean {
    if (this.unlocked.has(id)) {
      return false;
    }
    this.unlocked.add(id);
    return true;
  }

  getUnlockedIds(): readonly WeaponId[] {
    return WEAPON_SLOT_ORDER.filter((id) => this.unlocked.has(id));
  }

  serialize(): string {
    return JSON.stringify({
      version: 1,
      weapons: this.getUnlockedIds(),
    });
  }

  /** Safe load: malformed saves fall back to the three starters. */
  load(raw: string | null): void {
    this.unlocked.clear();
    for (const id of FREE_WEAPON_IDS) {
      this.unlocked.add(id);
    }
    if (raw === null) {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as { weapons?: unknown };
      if (!Array.isArray(parsed.weapons)) {
        return;
      }
      for (const candidate of parsed.weapons) {
        if (
          typeof candidate === 'string' &&
          VALID_IDS.has(candidate) &&
          WEAPONS[candidate as WeaponId] !== undefined
        ) {
          this.unlocked.add(candidate as WeaponId);
        }
      }
    } catch {
      // Keep the starters.
    }
  }
}
