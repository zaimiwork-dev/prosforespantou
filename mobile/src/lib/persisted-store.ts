// Small persisted store shared by the shopping list, favourites, recent
// searches, interest and taste: a module-level value loaded once from
// AsyncStorage and written through on every change.
import { readOwn, saveOwn } from './own-storage';

export function createPersistedStore<T>(storageKey: string, empty: T, sanitize: (raw: unknown) => T) {
  let state: T = empty;
  // The first read is over, whatever it gave: the screen may draw.
  let loaded = false;
  // What is on the phone has been read. Until then nothing is written: it would
  // replace a whole saved list with the one line just added.
  let known = false;
  // Changes made meanwhile, to be made again on the saved copy.
  let waiting: ((s: T) => T)[] = [];
  let reading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  const read = () => {
    reading ??= readOwn(storageKey)
      .then((raw) => {
        let saved = empty;
        try {
          if (raw) saved = sanitize(JSON.parse(raw));
        } catch {
          // Corrupt: nothing in it to keep. Start empty rather than crash the screen.
        }
        state = waiting.reduce((s, fn) => fn(s), saved);
        waiting = [];
        known = true;
      })
      .catch(() => {
        // Unreadable for now: the next change tries again.
      })
      .finally(() => {
        reading = null;
      });
    return reading;
  };
  const ready: Promise<void> = read().then(() => {
    loaded = true;
    emit();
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
    /** Empties it and hands back the way to undo that («Αναίρεση»). */
    async clear(): Promise<() => Promise<void>> {
      await ready;
      const was = state;
      await this.update(() => empty);
      return () => this.update(() => was);
    },
    // Mutations wait for the first read so a quick tap cannot be overwritten by it.
    async update(fn: (s: T) => T): Promise<void> {
      await ready;
      state = fn(state);
      emit();
      if (!known) {
        waiting.push(fn);
        await read();
        if (!known) return;
        emit();
      }
      await saveOwn(storageKey, JSON.stringify(state));
    },
  };
}
