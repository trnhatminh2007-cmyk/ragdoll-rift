import { describe, expect, it } from 'vitest';
import {
  ARENA_PLATFORMS,
  PLAYER2_COOP_SPAWN_X_M,
  PLAYER2_SPAWN_Y_M,
  PLAYER2_VERSUS_SPAWN_X_M,
  PLAYER_SPAWN_X_M,
  PLAYER_SPAWN_Y_M,
  PLAYER_MAX_HP,
  type WeaponId,
} from '../src/config/constants';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  findBindingConflict,
  isValidKeyCode,
  normalizeSettings,
  serializeSettings,
} from '../src/config/settings';
import {
  META_ALL_WEAPONS,
  META_STARTER_WEAPONS,
  META_STAT_MAX_LEVEL,
  META_STAT_UPGRADE_COSTS,
  MetaProgression,
} from '../src/gameplay/MetaProgression';
import { WeaponSystem } from '../src/gameplay/WeaponSystem';

function metaWithGold(gold: number): MetaProgression {
  const meta = new MetaProgression();
  meta.load(JSON.stringify({ version: 1, gold }));
  return meta;
}

describe('Week 8 — MetaProgression', () => {
  it('starts with the 3 starter weapons, no gold and no purchased stats', () => {
    const meta = new MetaProgression();
    expect(meta.gold).toBe(0);
    expect(meta.getUsableWeaponIds()).toEqual([...META_STARTER_WEAPONS]);
    expect(meta.isWeaponOwned('knight_sword')).toBe(true);
    expect(meta.isWeaponOwned('frying_pan')).toBe(false);
    for (const id of ['max_hp', 'swing_force', 'stun_resist', 'gold_gain'] as const) {
      expect(meta.getStatLevel(id)).toBe(0);
      expect(meta.getStatCost(id)).toBe(META_STAT_UPGRADE_COSTS[id][0]);
    }
  });

  it('buys stats only when gold covers the cost and stops at level 5', () => {
    const poor = metaWithGold(10);
    expect(poor.purchaseStat('max_hp')).toBe(false);
    expect(poor.getStatLevel('max_hp')).toBe(0);

    const rich = metaWithGold(100_000);
    let spent = 0;
    for (let level = 0; level < META_STAT_MAX_LEVEL; level++) {
      expect(rich.purchaseStat('max_hp')).toBe(true);
      spent += META_STAT_UPGRADE_COSTS.max_hp[level];
    }
    expect(rich.getStatLevel('max_hp')).toBe(META_STAT_MAX_LEVEL);
    expect(rich.isStatMaxed('max_hp')).toBe(true);
    expect(rich.getStatCost('max_hp')).toBeNull();
    expect(rich.purchaseStat('max_hp')).toBe(false);
    expect(rich.gold).toBe(100_000 - spent);
  });

  it('applies stat effects to HP, knockback, stun resist and gold gain', () => {
    const meta = metaWithGold(100_000);
    for (let i = 0; i < META_STAT_MAX_LEVEL; i++) {
      meta.purchaseStat('max_hp');
      meta.purchaseStat('swing_force');
      meta.purchaseStat('stun_resist');
      meta.purchaseStat('gold_gain');
    }
    expect(meta.getMaxHpBonus()).toBe(50);
    expect(meta.getMaxHpBonusFraction()).toBeCloseTo(50 / PLAYER_MAX_HP, 6);
    expect(meta.getKnockbackMultiplier()).toBeCloseTo(1.3, 6);
    expect(meta.getStunResist()).toBeCloseTo(0.4, 6);
    expect(meta.getGoldGainMultiplier()).toBeCloseTo(1.5, 6);

    const banked = meta.awardRunGold(100);
    expect(banked).toBe(150);
    expect(meta.isDirty).toBe(true);
  });

  it('unlocks weapons with gold and refuses free / double unlocks', () => {
    const meta = metaWithGold(800);
    expect(meta.unlockWeapon('knight_sword')).toBe(false);
    expect(meta.unlockWeapon('frying_pan')).toBe(true);
    expect(meta.gold).toBe(600);
    expect(meta.unlockWeapon('frying_pan')).toBe(false);
    expect(meta.unlockWeapon('grenade_launcher')).toBe(true);
    expect(meta.gold).toBe(0);
    expect(meta.unlockWeapon('laser_sword')).toBe(false);
    expect(meta.isWeaponOwned('laser_sword')).toBe(false);
  });

  it('equips only usable weapons and lets a trial weapon run once', () => {
    const meta = metaWithGold(1000);
    expect(meta.equipWeapon('laser_sword')).toBe(false);
    expect(meta.grantTrialWeapon('laser_sword')).toBe(true);
    expect(meta.isWeaponUsable('laser_sword')).toBe(true);
    expect(meta.getUsableWeaponIds()).toContain('laser_sword');
    expect(meta.getRunWeaponId()).toBe('laser_sword');
    // Trial weapons are never persisted as the default loadout.
    expect(meta.equipWeapon('laser_sword')).toBe(false);

    meta.endRun();
    expect(meta.hasTrial).toBe(false);
    expect(meta.isWeaponUsable('laser_sword')).toBe(false);
    expect(meta.equippedWeapon).toBe('knight_sword');
    expect(meta.getRunWeaponId()).toBe('knight_sword');
  });

  it('round-trips through serialize/load and drops trials from the save', () => {
    const meta = metaWithGold(2000);
    meta.purchaseStat('gold_gain');
    meta.unlockWeapon('frying_pan');
    meta.equipWeapon('frying_pan');
    meta.grantTrialWeapon('grenade_launcher');

    const restored = new MetaProgression();
    restored.load(meta.serialize());
    expect(restored.gold).toBe(meta.gold);
    expect(restored.getStatLevel('gold_gain')).toBe(1);
    expect(restored.isWeaponOwned('frying_pan')).toBe(true);
    expect(restored.equippedWeapon).toBe('frying_pan');
    expect(restored.hasTrial).toBe(false);
    expect(restored.getRunWeaponId()).toBe('frying_pan');
  });

  it('survives malformed saves without throwing or granting free stuff', () => {
    const meta = metaWithGold(999);
    meta.load('{not json');
    expect(meta.gold).toBe(0);
    expect(meta.getUsableWeaponIds()).toEqual([...META_STARTER_WEAPONS]);
    expect(meta.equippedWeapon).toBe('knight_sword');

    meta.load(
      JSON.stringify({
        gold: -50,
        statLevels: { max_hp: 99, swing_force: 'x' },
        ownedWeapons: ['frying_pan', 'not_a_weapon', 42],
        equippedWeapon: 'grenade_launcher',
      }),
    );
    expect(meta.gold).toBe(0);
    expect(meta.getStatLevel('max_hp')).toBe(META_STAT_MAX_LEVEL);
    expect(meta.getStatLevel('swing_force')).toBe(0);
    expect(meta.isWeaponOwned('frying_pan')).toBe(true);
    // Equipping an unowned weapon falls back to the starter sword.
    expect(meta.equippedWeapon).toBe('knight_sword');
  });
});

describe('Week 8 — accessibility settings', () => {
  it('clamps volumes and rejects unknown colorblind modes', () => {
    const normalized = normalizeSettings({
      sfxVolume: 5,
      bgmVolume: -2,
      muted: 'yes',
      colorblindMode: 'rainbow',
      keyBindings: null,
    });
    expect(normalized.sfxVolume).toBe(1);
    expect(normalized.bgmVolume).toBe(0);
    expect(normalized.muted).toBe(DEFAULT_SETTINGS.muted);
    expect(normalized.colorblindMode).toBe('default');
    expect(normalized.keyBindings).toEqual(DEFAULT_KEY_BINDINGS);
  });

  it('repairs duplicate bindings and rejects reserved hotkeys', () => {
    const normalized = normalizeSettings({
      keyBindings: {
        moveLeft: 'KeyD',
        moveRight: 'KeyD',
        jump: 'KeyB',
        reset: 'KeyA',
      },
    });
    const bindings = normalized.keyBindings;
    const values = Object.values(bindings);
    expect(new Set(values).size).toBe(values.length);
    expect(values).not.toContain('KeyB');
    expect(bindings.moveLeft).toBe('KeyD');
    expect(isValidKeyCode('KeyB')).toBe(false);
    expect(isValidKeyCode('KeyO')).toBe(false);
    expect(isValidKeyCode('KeyM')).toBe(false);
    expect(isValidKeyCode('Digit3')).toBe(false);
    expect(isValidKeyCode('KeyW')).toBe(true);
    expect(isValidKeyCode('Space')).toBe(true);
    // Space may only be saved as Jump; the UI rejects it for Move/Restart.
    const spaceMove = normalizeSettings({
      keyBindings: { ...DEFAULT_KEY_BINDINGS, moveLeft: 'Space' },
    });
    expect(spaceMove.keyBindings.moveLeft).not.toBe('Space');
    const spaceJump = normalizeSettings({
      keyBindings: { ...DEFAULT_KEY_BINDINGS, jump: 'Space' },
    });
    expect(spaceJump.keyBindings.jump).toBe('Space');
    expect(findBindingConflict(bindings, bindings.jump, 'jump')).toBeNull();
  });

  it('serializes settings that normalize back to an equivalent object', () => {
    const custom = {
      ...DEFAULT_SETTINGS,
      sfxVolume: 0.2,
      bgmVolume: 0.9,
      muted: true,
      colorblindMode: 'deuteranopia' as const,
      keyBindings: {
        moveLeft: 'ArrowLeft',
        moveRight: 'ArrowRight',
        jump: 'ArrowUp',
        reset: 'KeyR',
      },
    };
    const restored = normalizeSettings(JSON.parse(serializeSettings(custom)));
    expect(restored).toEqual(custom);
  });
});

describe('Week 8 — weapon loadout and damage readability', () => {
  it('only lets usable weapons be selected by slot', () => {
    const weapons = new WeaponSystem();
    expect(weapons.switchBySlot(4)).toBeNull();
    expect(weapons.isUsable('frying_pan')).toBe(false);

    weapons.setLoadout(['knight_sword', 'frying_pan'], 'frying_pan');
    expect(weapons.activeWeaponId).toBe('frying_pan');
    expect(weapons.isUsable('frying_pan')).toBe(true);
    expect(weapons.switchBySlot(4)?.id).toBe('frying_pan');
    expect(weapons.switchBySlot(2)).toBeNull();
  });

  it('falls back to a usable weapon when the saved start id is not loaded', () => {
    const weapons = new WeaponSystem();
    const def = weapons.setLoadout(['war_hammer'], 'laser_sword');
    expect(def.id).toBe('war_hammer');
    expect(weapons.activeWeaponId).toBe('war_hammer');
  });

  it('caps the swing-speed damage bonus at +25%', () => {
    const weapons = new WeaponSystem();
    const def = weapons.getActiveWeapon();
    const maxDamage = Math.round(def.damage * 1.25);
    expect(weapons.computeDamage(0, def)).toBe(def.damage);
    expect(weapons.computeDamage(9999, def)).toBe(maxDamage);
    expect(weapons.computeDamage(9999, def)).toBeLessThanOrEqual(maxDamage);
  });
});

describe('Week 8 — spawn placement (B5 regression)', () => {
  function assertClearOfPlatform(x: number, y: number): void {
    // Torso centre plus half a body height must sit below every platform that
    // overlaps this X. Spawning under a platform is what made jumps bonk.
    const bodyTop = y + 0.9;
    for (const platform of ARENA_PLATFORMS) {
      const minX = platform.centerX - platform.width * 0.5;
      const maxX = platform.centerX + platform.width * 0.5;
      const overlapsX = x > minX - 0.4 && x < maxX + 0.4;
      if (overlapsX) {
        const underside = platform.centerY - platform.height * 0.5;
        expect(bodyTop).toBeLessThan(underside);
      }
    }
  }

  it('keeps 1P and co-op spawns in the open pocket, not under the left platform', () => {
    expect(PLAYER_SPAWN_X_M).toBe(4.0);
    assertClearOfPlatform(PLAYER_SPAWN_X_M, PLAYER_SPAWN_Y_M);
    assertClearOfPlatform(PLAYER2_COOP_SPAWN_X_M, PLAYER2_SPAWN_Y_M);
  });

  it('mirrors P2 opposite P1 in versus', () => {
    expect(PLAYER2_VERSUS_SPAWN_X_M).toBeGreaterThan(
      ARENA_PLATFORMS[ARENA_PLATFORMS.length - 1].centerX,
    );
    assertClearOfPlatform(PLAYER2_VERSUS_SPAWN_X_M, PLAYER2_SPAWN_Y_M);
  });

  it('exposes exactly 6 shop weapons with the 3 starters free', () => {
    expect(META_ALL_WEAPONS).toHaveLength(6);
    for (const id of META_STARTER_WEAPONS) {
      expect(META_ALL_WEAPONS).toContain(id as WeaponId);
    }
  });
});
