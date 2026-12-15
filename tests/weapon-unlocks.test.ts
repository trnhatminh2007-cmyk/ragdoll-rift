import { describe, expect, it } from 'vitest';
import { FREE_WEAPON_IDS } from '../src/config/weapons';
import { WeaponUnlocks } from '../src/gameplay/WeaponUnlocks';

describe('WeaponUnlocks: rewarded-ad permanent unlocks', () => {
  it('starts with exactly the four free starters', () => {
    const unlocks = new WeaponUnlocks();
    expect(unlocks.getUnlockedIds()).toEqual([...FREE_WEAPON_IDS]);
    for (const id of FREE_WEAPON_IDS) {
      expect(unlocks.isUnlocked(id)).toBe(true);
    }
    expect(unlocks.isUnlocked('shadow_scythe')).toBe(true);
    expect(unlocks.isUnlocked('frying_pan')).toBe(false);
    expect(unlocks.isUnlocked('laser_sword')).toBe(false);
    expect(unlocks.isUnlocked('grenade_launcher')).toBe(false);
  });

  it('unlocks a weapon once and is idempotent', () => {
    const unlocks = new WeaponUnlocks();
    expect(unlocks.unlock('laser_sword')).toBe(true);
    expect(unlocks.isUnlocked('laser_sword')).toBe(true);
    expect(unlocks.unlock('laser_sword')).toBe(false);
    expect(unlocks.getUnlockedIds()).toHaveLength(5);
  });

  it('round-trips through serialize/load', () => {
    const unlocks = new WeaponUnlocks();
    unlocks.unlock('frying_pan');
    unlocks.unlock('grenade_launcher');
    const raw = unlocks.serialize();

    const restored = new WeaponUnlocks();
    restored.load(raw);
    expect(restored.isUnlocked('frying_pan')).toBe(true);
    expect(restored.isUnlocked('grenade_launcher')).toBe(true);
    expect(restored.isUnlocked('laser_sword')).toBe(false);
  });

  it('ignores malformed saves and filters unknown weapon ids', () => {
    for (const raw of [null, 'not json', '{}', '{"weapons":null}']) {
      const unlocks = new WeaponUnlocks();
      unlocks.load(raw);
      expect(unlocks.getUnlockedIds()).toEqual([...FREE_WEAPON_IDS]);
    }
    const unlocked = new WeaponUnlocks();
    unlocked.load('{"weapons":["laser_sword","dragon_sword",42]}');
    expect(unlocked.isUnlocked('laser_sword')).toBe(true);
    expect(unlocked.getUnlockedIds()).toHaveLength(5);
  });
});
