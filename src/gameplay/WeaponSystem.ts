import {
  DEFAULT_WEAPON_ID,
  FREE_WEAPON_IDS,
  WEAPONS,
  WEAPON_SLOT_ORDER,
  type WeaponDefinition,
  type WeaponId,
} from '../config/weapons';

export type { WeaponDefinition, WeaponId };
export { WEAPONS, WEAPON_SLOT_ORDER, DEFAULT_WEAPON_ID };

const SLOTS = 3;

function starterLoadout(): WeaponId[] {
  return [FREE_WEAPON_IDS[0], FREE_WEAPON_IDS[1], FREE_WEAPON_IDS[2]];
}

/**
 * Per-duelist three-weapon loadout. Each round maps to one slot; Q/E and ,/.
 * cycle inside that player's three picks only.
 */
export class WeaponSystem {
  private readonly loadouts: [WeaponId[], WeaponId[]] = [
    starterLoadout(),
    starterLoadout(),
  ];
  private readonly activeIndex: [number, number] = [0, 0];

  setLoadout(player: 0 | 1, ids: readonly WeaponId[]): void {
    const next: WeaponId[] = [];
    for (const id of ids) {
      if (next.length >= SLOTS) break;
      if (WEAPONS[id] !== undefined && !next.includes(id)) {
        next.push(id);
      }
    }
    while (next.length < SLOTS) {
      const fallback =
        FREE_WEAPON_IDS.find((id) => !next.includes(id)) ??
        DEFAULT_WEAPON_ID;
      next.push(fallback);
    }
    this.loadouts[player] = next;
    this.activeIndex[player] = Math.min(
      this.activeIndex[player],
      SLOTS - 1,
    );
  }

  getLoadout(player: 0 | 1): readonly WeaponId[] {
    return this.loadouts[player];
  }

  getActiveIndex(player: 0 | 1): number {
    return this.activeIndex[player];
  }

  setActiveIndex(player: 0 | 1, index: number): WeaponDefinition {
    const safe = Math.max(0, Math.min(SLOTS - 1, Math.trunc(index)));
    this.activeIndex[player] = safe;
    return WEAPONS[this.loadouts[player][safe]];
  }

  getActiveWeaponId(player: 0 | 1): WeaponId {
    return this.loadouts[player][this.activeIndex[player]];
  }

  getActiveWeapon(player: 0 | 1): WeaponDefinition {
    return WEAPONS[this.getActiveWeaponId(player)];
  }

  /** Pick a specific weapon from that player's loadout (falls back to slot 0). */
  setActiveWeapon(player: 0 | 1, id: WeaponId): WeaponDefinition {
    const index = this.loadouts[player].indexOf(id);
    return this.setActiveIndex(player, index < 0 ? 0 : index);
  }

  /** Walk the three selected weapons, wrapping at both ends. */
  cycle(player: 0 | 1, direction: -1 | 1): WeaponDefinition {
    const next =
      (this.activeIndex[player] + direction + SLOTS) % SLOTS;
    return this.setActiveIndex(player, next);
  }

  reset(): void {
    this.activeIndex[0] = 0;
    this.activeIndex[1] = 0;
  }
}
