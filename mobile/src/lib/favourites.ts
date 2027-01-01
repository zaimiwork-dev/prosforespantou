// Favourites of the first versions, on the device: shown on «Λίστα» until removed. The heart
// follows a product now (components/watch-sheet), so nothing adds to them.
import { useSyncExternalStore } from 'react';
import { track } from './analytics';
import { createPersistedStore } from './shopping-list';

export type Favourite = {
  key: string;
  productId: string | null;
  name: string;
  chain: string | null;
};

function sanitize(raw: unknown): Favourite[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is Favourite => !!f && typeof f.key === 'string' && typeof f.name === 'string');
}

const EMPTY: Favourite[] = [];
const store = createPersistedStore<Favourite[]>('prosfores-pantou:favourites:v1', EMPTY, sanitize);

export function removeFavourite(key: string) {
  let gone: Favourite | undefined;
  return store
    .update((favs) => {
      gone = favs.find((f) => f.key === key);
      return favs.filter((f) => f.key !== key);
    })
    .then(() => {
      if (gone) track('unfavorite', { supermarket: gone.chain ?? undefined });
    });
}

export function useFavourites() {
  const favourites = useSyncExternalStore(store.subscribe, store.get, store.get);
  const loaded = useSyncExternalStore(store.subscribe, store.isLoaded, store.isLoaded);
  return { favourites, loaded };
}
