import { LOADOUT_SLOTS } from '../config/constants';
import {
  WEAPON_SLOT_ORDER,
  type WeaponId,
} from '../config/weapons';

const ROWS = 3;
const COLS = 4;

export interface PlayerLoadout {
  cursorIndex: number;
  readonly slots: (WeaponId | null)[];
  ready: boolean;
}

export type IsUnlockedFn = (id: WeaponId) => boolean;

function createPlayerLoadout(): PlayerLoadout {
  return {
    cursorIndex: 0,
    slots: new Array<WeaponId | null>(LOADOUT_SLOTS).fill(null),
    ready: false,
  };
}

/**
 * Pre-match loadout screen state for both duelists.
 *
 * Pure logic: independent P1/P2 cursors over a 4x3 weapon grid, three slots
 * each, auto-READY when a player has picked three unlocked weapons. The UI and
 * the ad-unlock flow live outside this module.
 */
export class LoadoutState {
  private readonly players: [PlayerLoadout, PlayerLoadout] = [
    createPlayerLoadout(),
    createPlayerLoadout(),
  ];

  reset(): void {
    this.players[0] = createPlayerLoadout();
    this.players[1] = createPlayerLoadout();
  }

  getCursorIndex(player: 0 | 1): number {
    return this.players[player].cursorIndex;
  }

  getCursorWeapon(player: 0 | 1): WeaponId {
    return WEAPON_SLOT_ORDER[this.players[player].cursorIndex];
  }

  getSlots(player: 0 | 1): readonly (WeaponId | null)[] {
    return this.players[player].slots;
  }

  getPickedWeapons(player: 0 | 1): readonly WeaponId[] {
    const out: WeaponId[] = [];
    for (const id of this.players[player].slots) {
      if (id !== null) out.push(id);
    }
    return out;
  }

  /** 0 = not picked, 1..3 = pick order badge. */
  getPickIndex(player: 0 | 1, id: WeaponId): number {
    const index = this.players[player].slots.indexOf(id);
    return index < 0 ? 0 : index + 1;
  }

  isReady(player: 0 | 1): boolean {
    return this.players[player].ready;
  }

  bothReady(): boolean {
    return this.players[0].ready && this.players[1].ready;
  }

  /** Move one cell in the 4x3 grid, clamped at the edges. */
  moveCursor(player: 0 | 1, dx: number, dy: number): void {
    const state = this.players[player];
    let row = Math.floor(state.cursorIndex / COLS);
    let col = state.cursorIndex % COLS;
    col = Math.max(0, Math.min(COLS - 1, col + dx));
    row = Math.max(0, Math.min(ROWS - 1, row + dy));
    state.cursorIndex = row * COLS + col;
  }

  /** Toggle the weapon currently under that player's cursor. */
  toggleCursor(player: 0 | 1, isUnlocked: IsUnlockedFn): void {
    this.toggleWeapon(player, this.getCursorWeapon(player), isUnlocked);
  }

  /**
   * Toggle a specific weapon (mouse/tap). Locked weapons cannot be picked;
   * duplicates inside one player's three slots are not allowed.
   */
  toggleWeapon(
    player: 0 | 1,
    id: WeaponId,
    isUnlocked: IsUnlockedFn,
  ): void {
    const state = this.players[player];
    const existing = state.slots.indexOf(id);
    if (existing >= 0) {
      state.slots[existing] = null;
      state.ready = false;
      return;
    }
    if (!isUnlocked(id)) {
      return;
    }
    const open = state.slots.indexOf(null);
    if (open < 0) {
      return;
    }
    state.slots[open] = id;
    state.ready = state.slots.every((slot) => slot !== null);
  }

  /** Remove a picked weapon by slot index (0..2). */
  clearSlot(player: 0 | 1, slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= LOADOUT_SLOTS) {
      return;
    }
    const state = this.players[player];
    state.slots[slotIndex] = null;
    state.ready = false;
  }

  /** Convenience for QA/deep links: fill both players with the given three. */
  fillStarters(
    ids: readonly WeaponId[],
    isUnlocked: IsUnlockedFn,
  ): void {
    this.reset();
    for (const id of ids) {
      this.toggleWeapon(0, id, isUnlocked);
      this.toggleWeapon(1, id, isUnlocked);
    }
  }
}
