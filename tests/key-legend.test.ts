import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  LAPTOP_P2_KEY_BINDINGS,
  type KeyBindings,
} from '../src/config/settings';
import { formatKeyCodeLabel } from '../src/ui/icons';
import {
  formatControlsHint,
  formatP1Legend,
  formatP2Legend,
} from '../src/ui/keyLegend';

const ASCII_ONLY = /^[\x20-\x7E]+$/;

describe('keyLegend', () => {
  it('reuses formatKeyCodeLabel for crisp key labels', () => {
    expect(formatKeyCodeLabel('KeyZ')).toBe('Z');
    expect(formatKeyCodeLabel('ArrowLeft')).toBe('Left');
    expect(formatKeyCodeLabel('Numpad1')).toBe('Num1');
  });

  it('renders the default P1/P2 legends exactly like the old strings', () => {
    expect(formatP1Legend(DEFAULT_KEY_BINDINGS, true)).toBe(
      'P1: A/D W F/Space G H Q/E',
    );
    expect(formatP2Legend(DEFAULT_KEY_BINDINGS, true)).toBe(
      'P2: Arrows Up Num1/2/3 Num4/6',
    );
    expect(formatControlsHint(DEFAULT_KEY_BINDINGS, true)).toBe(
      'P1: A/D W F/Space G H Q/E  |  P2: Arrows Up Num1/2/3 Num4/6',
    );
    expect(formatControlsHint(DEFAULT_KEY_BINDINGS, false)).toBe(
      'P1: A/D move  W jump  F/Space attack  G skill  H ult  Q/E weapon   |   ' +
        'P2: Arrows move  Up jump  Num1 attack  Num2 skill  Num3 ult  Num4/6 weapon',
    );
  });

  it('follows a key remap instead of showing the stale default', () => {
    const remapped: KeyBindings = { ...DEFAULT_KEY_BINDINGS, p1MoveLeft: 'KeyZ' };
    const short = formatControlsHint(remapped, true);
    const full = formatControlsHint(remapped, false);

    expect(short).toContain('Z/D');
    expect(short).not.toContain('A/D');
    expect(full).toContain('Z/D move');
    expect(full).not.toContain('A/D');
  });

  it('falls back to explicit P2 pairs when arrows are rebound', () => {
    const remapped: KeyBindings = {
      ...DEFAULT_KEY_BINDINGS,
      p2MoveLeft: 'Numpad4',
      p2MoveRight: 'Numpad6',
    };
    expect(formatP2Legend(remapped, true)).toBe(
      'P2: Num4/6 Up Num1/2/3 Num4/6',
    );
  });

  it('spells out the laptop P2 preset without numpad compaction', () => {
    expect(formatP2Legend(LAPTOP_P2_KEY_BINDINGS, true)).toBe(
      'P2: Arrows Up Enter / RShift ,/.',
    );
    expect(formatP2Legend(LAPTOP_P2_KEY_BINDINGS, false)).toBe(
      'P2: Arrows move  Up jump  Enter attack  / skill  RShift ult  ,/. weapon',
    );
  });

  it('keeps every legend ASCII only', () => {
    const variants: ReadonlyArray<readonly [KeyBindings, boolean]> = [
      [DEFAULT_KEY_BINDINGS, true],
      [DEFAULT_KEY_BINDINGS, false],
      [LAPTOP_P2_KEY_BINDINGS, true],
      [LAPTOP_P2_KEY_BINDINGS, false],
      [{ ...DEFAULT_KEY_BINDINGS, p1MoveLeft: 'KeyZ' }, true],
    ];
    for (const [bindings, short] of variants) {
      expect(formatControlsHint(bindings, short)).toMatch(ASCII_ONLY);
    }
  });
});
