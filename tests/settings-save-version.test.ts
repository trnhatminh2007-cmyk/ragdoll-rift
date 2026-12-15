import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  serializeSettings,
  SETTINGS_SAVE_VERSION,
} from '../src/config/settings';
import { loadSettings } from '../src/app/worldOptions';

function customBindings(): Record<string, string> {
  return { ...DEFAULT_KEY_BINDINGS, p1MoveLeft: 'KeyZ' };
}

describe('loadSettings: P2.4 legacy saves must not mute or remap', () => {
  it('drops an unversioned (Week 8) payload instead of restoring it', () => {
    const legacy = JSON.stringify({
      muted: true,
      sfxVolume: 0.2,
      bgmVolume: 0.8,
      colorblindMode: 'deuteranopia',
      keyBindings: customBindings(),
    });

    const loaded = loadSettings(legacy);

    expect(loaded.muted).toBe(false);
    expect(loaded.sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(loaded.bgmVolume).toBe(DEFAULT_SETTINGS.bgmVolume);
    expect(loaded.colorblindMode).toBe('default');
    expect(loaded.keyBindings).toEqual(DEFAULT_KEY_BINDINGS);
    expect(loaded.keyBindings.p1MoveLeft).toBe('KeyA');
  });

  it('keeps a valid v2 payload intact (mute, volumes, custom KeyZ binding)', () => {
    expect(SETTINGS_SAVE_VERSION).toBe(2);

    const v2 = JSON.stringify({
      version: SETTINGS_SAVE_VERSION,
      muted: true,
      sfxVolume: 0.2,
      bgmVolume: 0.8,
      colorblindMode: 'deuteranopia',
      keyBindings: customBindings(),
    });

    const loaded = loadSettings(v2);

    expect(loaded.muted).toBe(true);
    expect(loaded.sfxVolume).toBeCloseTo(0.2, 5);
    expect(loaded.bgmVolume).toBeCloseTo(0.8, 5);
    expect(loaded.colorblindMode).toBe('deuteranopia');
    expect(loaded.keyBindings.p1MoveLeft).toBe('KeyZ');
    expect(loaded.keyBindings).toEqual(customBindings());
  });

  it('round-trips serializeSettings through loadSettings', () => {
    const loaded = loadSettings(
      serializeSettings({
        ...DEFAULT_SETTINGS,
        muted: true,
        sfxVolume: 0.4,
        bgmVolume: 0.6,
      }),
    );
    expect(loaded.muted).toBe(true);
    expect(loaded.sfxVolume).toBeCloseTo(0.4, 5);
    expect(loaded.bgmVolume).toBeCloseTo(0.6, 5);
  });

  it('falls back to defaults for malformed or untrusted payloads', () => {
    const badPayloads: (string | null)[] = [
      null,
      '',
      'not json',
      '{"muted":true',
      'null',
      '"a string"',
      '42',
      '[]',
      '{}',
      JSON.stringify({ version: 1, muted: true }),
      JSON.stringify({ version: 3, muted: true }),
      JSON.stringify({ version: '2', muted: true }),
    ];

    for (const raw of badPayloads) {
      const loaded = loadSettings(raw);
      expect(loaded.muted).toBe(false);
      expect(loaded.keyBindings).toEqual(DEFAULT_KEY_BINDINGS);
      expect(loaded.keyBindings.p1MoveLeft).toBe('KeyA');
    }
  });
});
