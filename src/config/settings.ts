import type { ColorblindMode } from './constants';

/**
 * Accessibility settings. Pure data + validation only: no DOM, no platform SDK,
 * so it can be unit-tested and loaded before the arena exists.
 */
export type KeyAction =
  | 'p1MoveLeft'
  | 'p1MoveRight'
  | 'p1Jump'
  | 'p1Attack'
  | 'p1Skill'
  | 'p1Ultimate'
  | 'p1WeaponPrev'
  | 'p1WeaponNext'
  | 'p2MoveLeft'
  | 'p2MoveRight'
  | 'p2Jump'
  | 'p2Attack'
  | 'p2Skill'
  | 'p2Ultimate'
  | 'p2WeaponPrev'
  | 'p2WeaponNext';

export type KeyBindings = Readonly<Record<KeyAction, string>>;

export const P1_KEY_ACTIONS: readonly KeyAction[] = [
  'p1MoveLeft',
  'p1MoveRight',
  'p1Jump',
  'p1Attack',
  'p1Skill',
  'p1Ultimate',
  'p1WeaponPrev',
  'p1WeaponNext',
] as const;

export const P2_KEY_ACTIONS: readonly KeyAction[] = [
  'p2MoveLeft',
  'p2MoveRight',
  'p2Jump',
  'p2Attack',
  'p2Skill',
  'p2Ultimate',
  'p2WeaponPrev',
  'p2WeaponNext',
] as const;

export const KEY_ACTIONS: readonly KeyAction[] = [
  ...P1_KEY_ACTIONS,
  ...P2_KEY_ACTIONS,
] as const;

/**
 * P2 sits on the two clusters that are physically adjacent on a full keyboard:
 * the arrow cluster (move / jump) and the numeric keypad (attack / skill /
 * ultimate / weapon swap). Both clusters are keyed by `KeyboardEvent.code`, so
 * NumLock on or off does not matter.
 */
export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  p1MoveLeft: 'KeyA',
  p1MoveRight: 'KeyD',
  p1Jump: 'KeyW',
  p1Attack: 'KeyF',
  p1Skill: 'KeyG',
  p1Ultimate: 'KeyH',
  p1WeaponPrev: 'KeyQ',
  p1WeaponNext: 'KeyE',
  p2MoveLeft: 'ArrowLeft',
  p2MoveRight: 'ArrowRight',
  p2Jump: 'ArrowUp',
  p2Attack: 'Numpad1',
  p2Skill: 'Numpad2',
  p2Ultimate: 'Numpad3',
  p2WeaponPrev: 'Numpad4',
  p2WeaponNext: 'Numpad6',
};

/**
 * Secondary P2 preset for laptops / compact keyboards without a numeric
 * keypad. Never touches a P1 key, so it can be swapped in at any time from the
 * Settings modal.
 */
export const LAPTOP_P2_KEY_BINDINGS: KeyBindings = {
  ...DEFAULT_KEY_BINDINGS,
  p2Attack: 'Enter',
  p2Skill: 'Slash',
  p2Ultimate: 'ShiftRight',
  p2WeaponPrev: 'Comma',
  p2WeaponNext: 'Period',
};

export type P2Preset = 'numpad' | 'laptop';

/** Which P2 preset the current bindings look like. */
export function detectP2Preset(bindings: KeyBindings): P2Preset {
  return bindings.p2Attack === DEFAULT_KEY_BINDINGS.p2Attack
    ? 'numpad'
    : 'laptop';
}

/**
 * Replaces every P2 binding with the chosen preset while keeping P1 untouched.
 * If a preset key is already taken by a P1 action, that one action falls back
 * to the same slot in the other preset, then to the current binding, so the
 * result never contains duplicate codes.
 */
export function withP2Preset(
  bindings: KeyBindings,
  preset: P2Preset,
): KeyBindings {
  const primary =
    preset === 'numpad' ? DEFAULT_KEY_BINDINGS : LAPTOP_P2_KEY_BINDINGS;
  const secondary =
    preset === 'numpad' ? LAPTOP_P2_KEY_BINDINGS : DEFAULT_KEY_BINDINGS;
  const next: Record<KeyAction, string> = { ...bindings };
  const used = new Set<string>();
  for (const action of P1_KEY_ACTIONS) {
    used.add(next[action]);
  }
  for (const action of P2_KEY_ACTIONS) {
    const candidates = [primary[action], secondary[action], bindings[action]];
    let chosen = bindings[action];
    for (const candidate of candidates) {
      if (isValidKeyCode(candidate) && !used.has(candidate)) {
        chosen = candidate;
        break;
      }
    }
    next[action] = chosen;
    used.add(chosen);
  }
  return next;
}

/** Fixed one-key aliases that the rebinding UI never lets another action take. */
export const JUMP_ALIAS_CODE = 'Space';

export interface GameSettings {
  sfxVolume: number;
  bgmVolume: number;
  muted: boolean;
  colorblindMode: ColorblindMode;
  keyBindings: KeyBindings;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sfxVolume: 0.75,
  bgmVolume: 0.35,
  muted: false,
  colorblindMode: 'default',
  keyBindings: DEFAULT_KEY_BINDINGS,
};

const COLORBLIND_MODES: readonly ColorblindMode[] = [
  'default',
  'deuteranopia',
  'tritanopia',
];

// Keys the rebinding UI accepts. Menus already own Escape/P, so those stay out
// of the gameplay binding pool. M (mute), O (settings) and 1-6 (sandbox weapon
// slots) are reserved. Space is the fixed attack alias; ShiftLeft stays out of
// the pool so it cannot shadow anything. ShiftRight is a normal bindable key
// (the laptop P2 preset's ultimate). The numeric keypad accepts digits plus
// Enter / decimal / arithmetic keys so the NumLock-off variants are bindable.
const ALLOWED_KEY_CODE =
  /^(?:Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ShiftRight|Arrow(?:Up|Down|Left|Right)|Enter|NumpadEnter|Comma|Period|Slash|Backslash|BracketLeft|BracketRight|Semicolon|Quote|Numpad[0-9]|NumpadAdd|NumpadSubtract|NumpadMultiply|NumpadDivide|NumpadDecimal)$/;

const RESERVED_KEY_CODES: ReadonlySet<string> = new Set([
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
]);

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

const SPARE_KEY_POOL: readonly string[] = [
  'KeyZ',
  'KeyX',
  'KeyC',
  'KeyV',
  'KeyN',
  'KeyT',
  'KeyY',
  'KeyU',
  'KeyI',
  'KeyJ',
  'KeyK',
  'KeyL',
  'KeyG',
  'KeyH',
  'Digit7',
  'Digit8',
  'Digit9',
  'Digit0',
];

function takeFreeKey(used: Set<string>, preferred: string): string {
  if (!used.has(preferred) && isValidKeyCode(preferred)) {
    return preferred;
  }
  for (const spare of SPARE_KEY_POOL) {
    if (!used.has(spare) && isValidKeyCode(spare)) {
      return spare;
    }
  }
  // The pool only runs out if every allowed key is taken, which the UI
  // prevents by rejecting conflicts; fall back to the preferred code.
  return preferred;
}

function normalizeBindings(value: unknown): KeyBindings {
  const source =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const used = new Set<string>();
  const next: Record<KeyAction, string> = { ...DEFAULT_KEY_BINDINGS };

  for (const action of KEY_ACTIONS) {
    const candidate = source[action];
    if (
      typeof candidate === 'string' &&
      isValidKeyCode(candidate) &&
      !used.has(candidate)
    ) {
      next[action] = candidate;
    } else {
      next[action] = takeFreeKey(used, DEFAULT_KEY_BINDINGS[action]);
    }
    used.add(next[action]);
  }

  return next;
}

export function isValidKeyCode(code: string): boolean {
  return ALLOWED_KEY_CODE.test(code) && !RESERVED_KEY_CODES.has(code);
}

/** True when `code` is already bound to a different gameplay action. */
export function findBindingConflict(
  bindings: KeyBindings,
  code: string,
  exceptAction: KeyAction,
): KeyAction | null {
  for (const action of KEY_ACTIONS) {
    if (action !== exceptAction && bindings[action] === code) {
      return action;
    }
  }
  return null;
}

export function normalizeSettings(value: unknown): GameSettings {
  const source =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const mode = source.colorblindMode;
  return {
    sfxVolume: clampUnit(source.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    bgmVolume: clampUnit(source.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
    muted:
      typeof source.muted === 'boolean' ? source.muted : DEFAULT_SETTINGS.muted,
    colorblindMode:
      typeof mode === 'string' &&
      (COLORBLIND_MODES as readonly string[]).includes(mode)
        ? (mode as ColorblindMode)
        : DEFAULT_SETTINGS.colorblindMode,
    keyBindings: normalizeBindings(source.keyBindings),
  };
}

/**
 * Save-schema version for `GameSettings`. Only persisted payloads carrying
 * exactly this version are trusted; anything older (or unversioned) is a
 * legacy shape and is discarded in favour of `DEFAULT_SETTINGS`, so an old
 * save can never mute the player or remap their keys.
 */
export const SETTINGS_SAVE_VERSION = 2;

export function serializeSettings(settings: GameSettings): string {
  return JSON.stringify({
    version: SETTINGS_SAVE_VERSION,
    sfxVolume: settings.sfxVolume,
    bgmVolume: settings.bgmVolume,
    muted: settings.muted,
    colorblindMode: settings.colorblindMode,
    keyBindings: settings.keyBindings,
  });
}

/** Desktop-only key remapping; touch devices have no shared keyboard. */
export function usesCustomKeyBindings(bindings: KeyBindings): boolean {
  return KEY_ACTIONS.some(
    (action) => bindings[action] !== DEFAULT_KEY_BINDINGS[action],
  );
}
