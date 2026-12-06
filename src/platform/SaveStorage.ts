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
