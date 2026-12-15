// Small persisted store shared by the shopping list, favourites, recent
// searches, interest and taste: a module-level value loaded once from
// AsyncStorage and written through on every change.
import AsyncStorage from '@react-native-async-storage/async-storage';

export function createPersistedStore<T>(storageKey: string, empty: T, sanitize: (raw: unknown) => T) {
  let state: T = empty;
  let loaded = false;
  const listeners = new Set<() => void>();
  const ready: Promise<void> = AsyncStorage.getItem(storageKey)
    .then((raw) => {
      // Anything changed before the read finished wins over the stale disk copy.
      if (raw && state === empty) state = sanitize(JSON.parse(raw));
    })
    .catch(() => {
      // Corrupt or unreadable storage: start empty rather than crash the screen.
    })
    .then(() => {
      loaded = true;
      listeners.forEach((l) => l());
    });

  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };

  return {
    subscribe,
    get: () => state,
    isLoaded: () => loaded,
    // Mutations wait for the first read so a quick tap cannot be overwritten by it.
    update(fn: (s: T) => T) {
      return ready.then(() => {
        state = fn(state);
        listeners.forEach((l) => l());
        return AsyncStorage.setItem(storageKey, JSON.stringify(state)).catch(() => {});
      });
    },
  };
}
