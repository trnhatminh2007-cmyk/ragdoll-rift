import type { ColorblindMode } from './constants';

/**
 * Week 8 accessibility settings. Pure data + validation only: no DOM, no
 * platform SDK, so it can be unit-tested and loaded before the arena exists.
 */
export type KeyAction = 'moveLeft' | 'moveRight' | 'jump' | 'reset';

export type KeyBindings = Readonly<Record<KeyAction, string>>;

export const KEY_ACTIONS: readonly KeyAction[] = [
  'moveLeft',
  'moveRight',
  'jump',
  'reset',
] as const;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'KeyW',
  reset: 'KeyR',
};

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

// Keys the rebinding UI accepts. Menus already own Escape/Enter/Tab, so those
// stay out of the gameplay binding pool. B/O/M and 1-6 are reserved for the
// shop, settings, mute and weapon-slot hotkeys, so a remap can never shadow
// them. Space is hardcoded to jump (see InputManager), so the UI rejects it for
// the movement actions while still allowing it as a Jump binding.
const ALLOWED_KEY_CODE =
  /^(?:Key[A-Z]|Digit[0-9]|Space|Arrow(?:Up|Down|Left|Right))$/;

const RESERVED_KEY_CODES: ReadonlySet<string> = new Set([
  'KeyB',
  'KeyO',
  'KeyM',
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
  'KeyJ',
  'KeyK',
  'KeyL',
  'KeyI',
  'KeyU',
  'KeyQ',
  'KeyE',
  'KeyZ',
  'KeyX',
  'KeyC',
  'KeyV',
];

function takeFreeKey(used: Set<string>, preferred: string): string {
  if (!used.has(preferred)) {
    return preferred;
  }
  for (const spare of SPARE_KEY_POOL) {
    if (!used.has(spare)) {
      return spare;
    }
  }
  // The pool only runs out if every reserved key is taken, which the UI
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
      // Space is also hardcoded to jump; keep it out of move/reset bindings.
      !(candidate === 'Space' && action !== 'jump') &&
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
    muted: typeof source.muted === 'boolean' ? source.muted : DEFAULT_SETTINGS.muted,
    colorblindMode:
      typeof mode === 'string' &&
      (COLORBLIND_MODES as readonly string[]).includes(mode)
        ? (mode as ColorblindMode)
        : DEFAULT_SETTINGS.colorblindMode,
    keyBindings: normalizeBindings(source.keyBindings),
  };
}

export function serializeSettings(settings: GameSettings): string {
  return JSON.stringify({
    version: 1,
    sfxVolume: settings.sfxVolume,
    bgmVolume: settings.bgmVolume,
    muted: settings.muted,
    colorblindMode: settings.colorblindMode,
    keyBindings: settings.keyBindings,
  });
}

/** Desktop-only key remapping; touch devices keep the on-screen pads. */
export function usesCustomKeyBindings(bindings: KeyBindings): boolean {
  return KEY_ACTIONS.some((action) => bindings[action] !== DEFAULT_KEY_BINDINGS[action]);
}
