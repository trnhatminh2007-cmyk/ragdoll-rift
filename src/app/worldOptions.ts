import { DEFAULT_DUMMY_COUNT } from '../config/constants';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  normalizeSettings,
  SETTINGS_SAVE_VERSION,
  type GameSettings,
} from '../config/settings';
import type { PhysicsWorldOptions } from '../core/PhysicsWorld';

/** Phase 1 only ships local 2P; online is the Phase 2 hook. */
export type PlayMode = 'local' | 'online';

export interface ParsedWorldOptions {
  world: PhysicsWorldOptions;
  playMode: PlayMode | null;
  sandbox: boolean;
}

/**
 * Query modes kept for PvP:
 *   (default)         Live home hub over a duel arena
 *   ?play=local       Straight into Local 2P
 *   ?play=online      Online placeholder (Phase 2)
 *   ?mode=sandbox     Physics harness, dummy ragdolls, no duel HUD
 */
export function parseWorldOptions(): ParsedWorldOptions {
  if (typeof window === 'undefined') {
    return {
      world: { mode: 'duel' },
      playMode: null,
      sandbox: false,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  if (modeParam !== null && modeParam.trim().toLowerCase() === 'sandbox') {
    const raw = params.get('dummies');
    const parsed = raw !== null ? Number.parseInt(raw, 10) : Number.NaN;
    return {
      world: {
        mode: 'sandbox',
        dummyCount: Number.isFinite(parsed) ? parsed : DEFAULT_DUMMY_COUNT,
      },
      playMode: null,
      sandbox: true,
    };
  }

  return {
    world: { mode: 'duel' },
    playMode: parsePlayModeParam(window.location.search),
    sandbox: false,
  };
}

/** Test/dev bypass: ?play=local | ?play=online. */
export function parsePlayModeParam(search: string): PlayMode | null {
  if (search.length === 0) {
    return null;
  }
  const raw = search.charAt(0) === '?' ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  const value = params.get('play');
  if (value === null) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized === 'local' ||
    normalized === 'versus' ||
    normalized === '2p'
  ) {
    return 'local';
  }
  if (normalized === 'online') {
    return 'online';
  }
  return null;
}

/** Fresh copy so callers can never mutate the shared default bindings. */
function defaultSettings(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
  };
}

export function loadSettings(raw: string | null): GameSettings {
  if (raw === null) {
    return defaultSettings();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaultSettings();
  }
  // P2.4: only a committed v2 object is trusted. An unversioned legacy payload
  // used to be normalized in-place, which silently restored `muted:true` and
  // stale key bindings over the new defaults.
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    (parsed as Record<string, unknown>).version !== SETTINGS_SAVE_VERSION
  ) {
    return defaultSettings();
  }
  return normalizeSettings(parsed);
}
