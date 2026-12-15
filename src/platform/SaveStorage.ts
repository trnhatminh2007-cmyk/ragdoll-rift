/**
 * Week 8: browser persistence for meta progression and accessibility settings.
 *
 * All access is wrapped: private-mode Safari, disabled storage and quota errors
 * fall back to an in-memory store instead of throwing during boot. The CrazyGames
 * `SDK.data` adapter lands in Week 9 and can implement the same interface.
 */
export interface KeyValueStore {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
}

export const META_SAVE_KEY = 'ragdoll_rift_meta_v1';
export const SETTINGS_SAVE_KEY = 'ragdoll_rift_settings_v1';
/** Persisted rewarded-ad weapon unlocks (account-wide). */
export const WEAPON_UNLOCK_SAVE_KEY = 'ragdoll_rift_weapons_v1';
/** First-run tutorial acknowledgement (write '1' once dismissed). */
export const ONBOARDING_SAVE_KEY = 'ragdoll_rift_onboarding_v1';
/** First-match HUD control hint acknowledgement (write '1' after 5s fade). */
export const CONTROL_HINT_SEEN_KEY = 'ragdoll_rift_hint_seen_v1';

/** Minimal shape of `CrazyGames.SDK.data` (Week 9 cloud save). */
export interface CrazyCloudDataStore {
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Week 9: local storage mirrored into the CrazyGames cloud data store.
 *
 * Reads prefer the cloud copy (so progress follows the player between
 * machines) and fall back to the local copy; writes go to both, each wrapped so
 * a blocked cookie jar or a quota error never breaks a run.
 */
export function createHybridStorage(
  cloud: CrazyCloudDataStore | null,
): KeyValueStore {
  const local = createSafeStorage();
  if (cloud === null) {
    return local;
  }
  return {
    read: (key) => {
      try {
        const remote = cloud.getItem?.(key) ?? null;
        if (remote !== null) {
          return remote;
        }
      } catch {
        // Fall back to the local copy.
      }
      return local.read(key);
    },
    write: (key, value) => {
      local.write(key, value);
      try {
        cloud.setItem?.(key, value);
      } catch {
        // Cloud save is best-effort; the local copy is already written.
      }
    },
    remove: (key) => {
      local.remove(key);
      try {
        cloud.removeItem?.(key);
      } catch {
        // Ignore.
      }
    },
  };
}

export function createSafeStorage(): KeyValueStore {
  const memory = new Map<string, string>();
  let local: Storage | null = null;

  try {
    if (typeof window !== 'undefined' && window.localStorage !== undefined) {
      local = window.localStorage;
      // Probe read/write: some browsers expose the API but throw on use.
      const probeKey = '__ragdoll_rift_probe__';
      local.setItem(probeKey, '1');
      local.removeItem(probeKey);
    }
  } catch {
    local = null;
  }

  if (local === null) {
    return {
      read: (key) => memory.get(key) ?? null,
      write: (key, value) => {
        memory.set(key, value);
      },
      remove: (key) => {
        memory.delete(key);
      },
    };
  }

  const store = local;
  return {
    read: (key) => {
      try {
        return store.getItem(key);
      } catch {
        return memory.get(key) ?? null;
      }
    },
    write: (key, value) => {
      // Always mirror to memory so a failed quota write still survives this session.
      memory.set(key, value);
      try {
        store.setItem(key, value);
      } catch {
        // Keep the in-memory copy.
      }
    },
    remove: (key) => {
      memory.delete(key);
      try {
        store.removeItem(key);
      } catch {
        // Ignore.
      }
    },
  };
}
