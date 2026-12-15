import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  KEY_ACTIONS,
  LAPTOP_P2_KEY_BINDINGS,
  P1_KEY_ACTIONS,
  P2_KEY_ACTIONS,
  detectP2Preset,
  findBindingConflict,
  isValidKeyCode,
  normalizeSettings,
  serializeSettings,
  usesCustomKeyBindings,
  withP2Preset,
} from '../src/config/settings';
import { parsePlayModeParam } from '../src/app/worldOptions';

describe('PvP URL routing', () => {
  it('only accepts local or online play modes', () => {
    expect(parsePlayModeParam('?play=local')).toBe('local');
    expect(parsePlayModeParam('?play=versus')).toBe('local');
    expect(parsePlayModeParam('?play=2p')).toBe('local');
    expect(parsePlayModeParam('play=LOCAL')).toBe('local');
    expect(parsePlayModeParam('?play=online')).toBe('online');
    expect(parsePlayModeParam('?play=1p')).toBeNull();
    expect(parsePlayModeParam('?play=coop')).toBeNull();
    expect(parsePlayModeParam('?play=unknown')).toBeNull();
    expect(parsePlayModeParam('')).toBeNull();
  });
});

describe('PvP key bindings', () => {
  it('ships eight controls per duelist (16 total) with no duplicate keys', () => {
    expect(P1_KEY_ACTIONS).toHaveLength(8);
    expect(P2_KEY_ACTIONS).toHaveLength(8);
    expect(KEY_ACTIONS).toHaveLength(16);

    const used = new Set<string>();
    for (const action of KEY_ACTIONS) {
      const code = DEFAULT_KEY_BINDINGS[action];
      expect(used.has(code), `duplicate default key ${code}`).toBe(false);
      used.add(code);
      expect(isValidKeyCode(code)).toBe(true);
    }
  });

  it('matches the documented P1/P2 schemes including Skill and Ultimate keys', () => {
    expect(DEFAULT_KEY_BINDINGS.p1MoveLeft).toBe('KeyA');
    expect(DEFAULT_KEY_BINDINGS.p1MoveRight).toBe('KeyD');
    expect(DEFAULT_KEY_BINDINGS.p1Jump).toBe('KeyW');
    expect(DEFAULT_KEY_BINDINGS.p1Attack).toBe('KeyF');
    expect(DEFAULT_KEY_BINDINGS.p1Skill).toBe('KeyG');
    expect(DEFAULT_KEY_BINDINGS.p1Ultimate).toBe('KeyH');
    expect(DEFAULT_KEY_BINDINGS.p1WeaponPrev).toBe('KeyQ');
    expect(DEFAULT_KEY_BINDINGS.p1WeaponNext).toBe('KeyE');
    expect(DEFAULT_KEY_BINDINGS.p2MoveLeft).toBe('ArrowLeft');
    expect(DEFAULT_KEY_BINDINGS.p2MoveRight).toBe('ArrowRight');
    expect(DEFAULT_KEY_BINDINGS.p2Jump).toBe('ArrowUp');
    expect(DEFAULT_KEY_BINDINGS.p2Attack).toBe('Numpad1');
    expect(DEFAULT_KEY_BINDINGS.p2Skill).toBe('Numpad2');
    expect(DEFAULT_KEY_BINDINGS.p2Ultimate).toBe('Numpad3');
    expect(DEFAULT_KEY_BINDINGS.p2WeaponPrev).toBe('Numpad4');
    expect(DEFAULT_KEY_BINDINGS.p2WeaponNext).toBe('Numpad6');
  });

  it('accepts every numeric keypad key the layouts need', () => {
    for (const code of [
      'Numpad0',
      'Numpad1',
      'Numpad2',
      'Numpad3',
      'Numpad4',
      'Numpad5',
      'Numpad6',
      'Numpad7',
      'Numpad8',
      'Numpad9',
      'NumpadEnter',
      'NumpadAdd',
      'NumpadSubtract',
      'NumpadMultiply',
      'NumpadDivide',
      'NumpadDecimal',
    ]) {
      expect(isValidKeyCode(code), `${code} must be bindable`).toBe(true);
    }
    expect(isValidKeyCode('NumpadClear')).toBe(false);
    expect(isValidKeyCode('NumpadComma')).toBe(false);
  });

  it('ships a laptop P2 preset that never touches a P1 key', () => {
    const p1Codes = new Set(P1_KEY_ACTIONS.map((a) => DEFAULT_KEY_BINDINGS[a]));
    const used = new Set<string>();
    for (const action of P2_KEY_ACTIONS) {
      const code = LAPTOP_P2_KEY_BINDINGS[action];
      expect(isValidKeyCode(code), `${action} ${code} must be valid`).toBe(true);
      expect(p1Codes.has(code), `${code} must not shadow P1`).toBe(false);
      expect(used.has(code), `duplicate laptop key ${code}`).toBe(false);
      used.add(code);
    }
    expect(LAPTOP_P2_KEY_BINDINGS.p2Attack).toBe('Enter');
    expect(LAPTOP_P2_KEY_BINDINGS.p2Skill).toBe('Slash');
    expect(LAPTOP_P2_KEY_BINDINGS.p2Ultimate).toBe('ShiftRight');
    expect(LAPTOP_P2_KEY_BINDINGS.p2WeaponPrev).toBe('Comma');
    expect(LAPTOP_P2_KEY_BINDINGS.p2WeaponNext).toBe('Period');
    // P1 half is copied verbatim from the defaults.
    for (const action of P1_KEY_ACTIONS) {
      expect(LAPTOP_P2_KEY_BINDINGS[action]).toBe(DEFAULT_KEY_BINDINGS[action]);
    }
  });

  it('switches P2 between the Numpad and laptop presets without changing P1', () => {
    expect(detectP2Preset(DEFAULT_KEY_BINDINGS)).toBe('numpad');
    expect(detectP2Preset(LAPTOP_P2_KEY_BINDINGS)).toBe('laptop');

    const laptop = withP2Preset(DEFAULT_KEY_BINDINGS, 'laptop');
    expect(detectP2Preset(laptop)).toBe('laptop');
    for (const action of P1_KEY_ACTIONS) {
      expect(laptop[action]).toBe(DEFAULT_KEY_BINDINGS[action]);
    }
    for (const action of P2_KEY_ACTIONS) {
      expect(laptop[action]).toBe(LAPTOP_P2_KEY_BINDINGS[action]);
    }

    const back = withP2Preset(laptop, 'numpad');
    expect(detectP2Preset(back)).toBe('numpad');
    for (const action of KEY_ACTIONS) {
      expect(back[action]).toBe(DEFAULT_KEY_BINDINGS[action]);
    }
  });

  it('keeps every binding unique when a P1 key blocks a preset key', () => {
    const clash = { ...DEFAULT_KEY_BINDINGS, p1MoveLeft: 'Numpad1' };
    const next = withP2Preset(clash, 'numpad');
    expect(next.p1MoveLeft).toBe('Numpad1');
    expect(next.p2Attack).not.toBe('Numpad1');
    const used = new Set<string>();
    for (const action of KEY_ACTIONS) {
      expect(used.has(next[action]), `duplicate key ${next[action]}`).toBe(false);
      used.add(next[action]);
      expect(isValidKeyCode(next[action])).toBe(true);
    }
  });

  it('allows ShiftRight and rejects reserved menu/mute/slot keys', () => {
    const reserved = [
      'KeyM',
      'KeyO',
      'KeyR',
      'Escape',
      'KeyP',
      'Space',
      'ShiftLeft',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6',
    ];
    for (const code of reserved) {
      expect(isValidKeyCode(code), `${code} must be reserved`).toBe(false);
    }
    expect(isValidKeyCode('ShiftRight')).toBe(true);
    expect(isValidKeyCode('KeyH')).toBe(true);
    expect(isValidKeyCode('KeyJ')).toBe(true);
    expect(isValidKeyCode('ArrowLeft')).toBe(true);
    expect(isValidKeyCode('Comma')).toBe(true);
  });

  it('detects conflicts across both players including Ultimate keys', () => {
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'KeyA', 'p1MoveRight'),
    ).toBe('p1MoveLeft');
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'ArrowLeft', 'p1MoveLeft'),
    ).toBe('p2MoveLeft');
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'ShiftRight', 'p1Ultimate'),
    ).toBeNull();
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'Numpad3', 'p1Ultimate'),
    ).toBe('p2Ultimate');
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'Numpad3', 'p2Ultimate'),
    ).toBeNull();
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'KeyH', 'p2Ultimate'),
    ).toBe('p1Ultimate');
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'KeyH', 'p1Ultimate'),
    ).toBeNull();
    expect(
      findBindingConflict(DEFAULT_KEY_BINDINGS, 'KeyJ', 'p1MoveLeft'),
    ).toBeNull();
  });

  it('repairs duplicate bindings across all 16 actions in a malformed save', () => {
    const settings = normalizeSettings({
      sfxVolume: 2,
      bgmVolume: -1,
      colorblindMode: 'deuteranopia',
      keyBindings: {
        p1MoveLeft: 'KeyD',
        p1MoveRight: 'KeyD',
        p1Jump: 'KeyD',
        p1Attack: 'KeyD',
        p1Skill: 'KeyD',
        p1Ultimate: 'KeyD',
        p1WeaponPrev: 'KeyD',
        p1WeaponNext: 'KeyD',
        p2MoveLeft: 'KeyD',
        p2MoveRight: 'KeyD',
        p2Jump: 'KeyD',
        p2Attack: 'KeyD',
        p2Skill: 'KeyD',
        p2Ultimate: 'KeyD',
        p2WeaponPrev: 'KeyD',
        p2WeaponNext: 'KeyD',
      },
    });
    expect(settings.sfxVolume).toBe(1);
    expect(settings.bgmVolume).toBe(0);
    expect(settings.colorblindMode).toBe('deuteranopia');
    const used = new Set<string>();
    for (const action of KEY_ACTIONS) {
      const code = settings.keyBindings[action];
      expect(isValidKeyCode(code), `repaired key ${code} must be valid`).toBe(true);
      expect(used.has(code)).toBe(false);
      used.add(code);
    }
  });

  it('round-trips settings and detects custom bindings', () => {
    const custom = {
      ...DEFAULT_SETTINGS,
      keyBindings: { ...DEFAULT_KEY_BINDINGS, p1Ultimate: 'KeyT' },
    };
    const roundTrip = normalizeSettings(JSON.parse(serializeSettings(custom)));
    expect(roundTrip).toEqual(custom);
    expect(usesCustomKeyBindings(roundTrip.keyBindings)).toBe(true);
    expect(usesCustomKeyBindings(DEFAULT_KEY_BINDINGS)).toBe(false);
  });
});
