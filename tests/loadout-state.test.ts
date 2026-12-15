import { describe, expect, it } from 'vitest';
import {
  FREE_WEAPON_IDS,
  WEAPON_SLOT_ORDER,
  type WeaponId,
} from '../src/config/weapons';
import { LoadoutState } from '../src/gameplay/LoadoutState';
import { WeaponUnlocks } from '../src/gameplay/WeaponUnlocks';

function setup() {
  const loadout = new LoadoutState();
  const unlocks = new WeaponUnlocks();
  return { loadout, unlocks, isUnlocked: (id: WeaponId) => unlocks.isUnlocked(id) };
}

describe('LoadoutState: independent P1/P2 three-weapon picks', () => {
  it('starts empty with both cursors on the first weapon', () => {
    const { loadout } = setup();
    expect(loadout.getSlots(0)).toEqual([null, null, null]);
    expect(loadout.getSlots(1)).toEqual([null, null, null]);
    expect(loadout.getCursorIndex(0)).toBe(0);
    expect(loadout.getCursorIndex(1)).toBe(0);
    expect(loadout.isReady(0)).toBe(false);
    expect(loadout.bothReady()).toBe(false);
  });

  it('moves each cursor independently on the 4x3 grid, clamped at the edges', () => {
    const { loadout } = setup();
    loadout.moveCursor(0, 1, 0);
    expect(loadout.getCursorIndex(0)).toBe(1);
    expect(loadout.getCursorIndex(1)).toBe(0);

    loadout.moveCursor(1, 0, 1);
    expect(loadout.getCursorIndex(1)).toBe(4);

    loadout.moveCursor(0, -5, -5);
    expect(loadout.getCursorIndex(0)).toBe(0);
    loadout.moveCursor(1, 5, 5);
    expect(loadout.getCursorIndex(1)).toBe(11);
  });

  it('toggles three unlocked weapons and auto-readies', () => {
    const { loadout, unlocks } = setup();
    for (const id of FREE_WEAPON_IDS.slice(0, 3)) {
      loadout.toggleWeapon(0, id, (candidate) => unlocks.isUnlocked(candidate));
    }
    expect(loadout.getSlots(0)).toEqual([...FREE_WEAPON_IDS.slice(0, 3)]);
    expect(loadout.getPickIndex(0, 'war_hammer')).toBe(2);
    expect(loadout.isReady(0)).toBe(true);
    expect(loadout.isReady(1)).toBe(false);
    expect(loadout.bothReady()).toBe(false);
  });

  it('does not allow a fourth pick or duplicates inside one player', () => {
    const { loadout, unlocks } = setup();
    const isUnlocked = (id: WeaponId) => unlocks.isUnlocked(id);
    unlocks.unlock('laser_sword');
    for (const id of FREE_WEAPON_IDS.slice(0, 3)) {
      loadout.toggleWeapon(0, id, isUnlocked);
    }
    loadout.toggleWeapon(0, 'laser_sword', isUnlocked);
    expect(loadout.getSlots(0)).toEqual([...FREE_WEAPON_IDS.slice(0, 3)]);

    loadout.toggleWeapon(0, 'war_hammer', isUnlocked);
    expect(loadout.getSlots(0)).toEqual([
      'knight_sword',
      null,
      'long_spear',
    ]);
    expect(loadout.isReady(0)).toBe(false);
  });

  it('refuses locked weapons until the ad unlock lands', () => {
    const { loadout, unlocks } = setup();
    loadout.toggleWeapon(0, 'laser_sword', (id) => unlocks.isUnlocked(id));
    expect(loadout.getSlots(0)).toEqual([null, null, null]);

    unlocks.unlock('laser_sword');
    loadout.toggleWeapon(0, 'laser_sword', (id) => unlocks.isUnlocked(id));
    expect(loadout.getSlots(0)[0]).toBe('laser_sword');
  });

  it('supports different picks per player and both-ready', () => {
    const { loadout, unlocks } = setup();
    const isUnlocked = (id: WeaponId) => unlocks.isUnlocked(id);
    for (const id of FREE_WEAPON_IDS.slice(0, 3)) {
      loadout.toggleWeapon(0, id, isUnlocked);
    }
    loadout.toggleWeapon(1, 'war_hammer', isUnlocked);
    loadout.toggleWeapon(1, 'long_spear', isUnlocked);
    loadout.toggleWeapon(1, 'knight_sword', isUnlocked);
    expect(loadout.bothReady()).toBe(true);
    expect(loadout.getSlots(0)).toEqual([...FREE_WEAPON_IDS.slice(0, 3)]);
    expect(loadout.getSlots(1)).toEqual([
      'war_hammer',
      'long_spear',
      'knight_sword',
    ]);
  });

  it('fillStarters fills both players and reset clears them', () => {
    const { loadout, unlocks } = setup();
    loadout.fillStarters(WEAPON_SLOT_ORDER.slice(0, 3), (id) =>
      unlocks.isUnlocked(id),
    );
    expect(loadout.bothReady()).toBe(true);
    loadout.reset();
    expect(loadout.getPickedWeapons(0)).toEqual([]);
    expect(loadout.bothReady()).toBe(false);
  });
});
