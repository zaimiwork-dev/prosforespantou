// Αγαπημένα: what the shopper keeps for later, on the phone only (♡). Being told about a
// product is a separate choice, the bell (owner 2027-01-02; from 12-03 until then the heart
// did both, and every heart lived on the server). lib/alerts holds the bells.
import { useSyncExternalStore } from 'react';
import type { ItemPrices } from '@shared/list-basket';
import { track } from './analytics';
import type { WatchView } from './api';
import { createPersistedStore } from './shopping-list';

export type Favourite = {
  key: string;
  productId: string | null;
  name: string;
  chain: string | null;
  // The store's item. Missing on a favourite of the first versions, and on an offer without one.
  code?: string | null;
  offerId?: string | null;
  at?: number;
};

/** What a heart or a bell stands on. `also`: the same product at other stores (a card shows one for all). */
export type Keepable = {
  chain: string | null;
  code: string | null;
  offerId?: string | null;
  productId?: string | null;
  name: string;
  also?: { chain: string; code: string | null; offerId?: string | null }[];
};

function sanitize(raw: unknown): Favourite[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is Favourite => !!f && typeof f.key === 'string' && typeof f.name === 'string');
}

const EMPTY: Favourite[] = [];
const store = createPersistedStore<Favourite[]>('prosfores-pantou:favourites:v1', EMPTY, sanitize);

const same = (a: { chain: string | null; code?: string | null }, chain: string | null, code?: string | null) =>
  Boolean(a.chain && a.code) && a.chain === chain && a.code === code;

/** The saved line for this product, if any. */
export const findFavourite = (list: Favourite[], t: Keepable): Favourite | null =>
  list.find((f) => same(f, t.chain, t.code)
    || (t.also ?? []).some((x) => same(f, x.chain, x.code))
    || Boolean(t.offerId && f.offerId === t.offerId)
    // A favourite of the first versions knows only its product.
    || Boolean(!f.code && !f.offerId && f.productId && f.productId === t.productId)) ?? null;

export function asFavourite(t: Keepable, now = Date.now()): Favourite {
  // A card that stands on an offer: that offer's own item, so that its bell lands on the same line.
  const item = t.chain && t.code ? { chain: t.chain, code: t.code } : (t.also ?? []).find((x) => x.code && x.offerId && x.offerId === t.offerId) ?? null;
  return {
    key: item ? `${item.chain}#${item.code}` : t.offerId ? `offer:${t.offerId}` : `name:${t.name}`,
    productId: t.productId ?? null, name: t.name, chain: item?.chain ?? t.chain, code: item?.code ?? null, offerId: t.offerId ?? null, at: now,
  };
}

/** Saved once, whoever asks (the heart, a bell); true when it was not there. */
export async function addFavourite(t: Keepable): Promise<boolean> {
  let added = false;
  await store.update((favs) => {
    added = !findFavourite(favs, t);
    return added ? [asFavourite(t), ...favs] : favs;
  });
  if (added) track('favorite', { supermarket: t.chain ?? undefined });
  return added;
}

export async function removeFavourite(key: string): Promise<void> {
  let gone: Favourite | undefined;
  await store.update((favs) => {
    gone = favs.find((f) => f.key === key);
    return favs.filter((f) => f.key !== key);
  });
  if (gone) track('unfavorite', { supermarket: gone.chain ?? undefined });
}

/** «Αναίρεση»: the same line, where it was. */
export const putFavouriteBack = (f: Favourite): Promise<void> =>
  store.update((favs) => (favs.some((x) => x.key === f.key) ? favs : [...favs, f].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))));

export function useFavourites() {
  const favourites = useSyncExternalStore(store.subscribe, store.get, store.get);
  const loaded = useSyncExternalStore(store.subscribe, store.isLoaded, store.isLoaded);
  return { favourites, loaded };
}

export type KeptItem = { key: string; name: string; at: number; favourite: Favourite | null; watch: WatchView | null };

/** One list: what has a heart and what has a bell, each product once, the newest first. A bell from
 *  the time the heart did both has no line on the phone. */
export function keptItems(favourites: Favourite[], watches: WatchView[]): KeptItem[] {
  const left = [...favourites];
  const belled = watches.map((w): KeptItem => {
    const i = left.findIndex((f) => same(f, w.chain, w.code));
    const favourite = i < 0 ? null : left.splice(i, 1)[0];
    return { key: `${w.chain}#${w.code}`, name: w.name, at: favourite?.at ?? (Date.parse(w.createdAt) || 0), favourite, watch: w };
  });
  return [...belled, ...left.map((f): KeptItem => ({ key: f.key, name: f.name, at: f.at ?? 0, favourite: f, watch: null }))]
    .sort((a, b) => b.at - a.at);
}

/** The cheapest price of today and where, as a watch shows it. `kind` null: the item's own store, offer or not. */
export function bestNow(p: ItemPrices | undefined): { chain: string; price: number; kind: 'offer' | 'shelf' | null; offerId: string | null } | null {
  if (!p) return null;
  const all = p.elsewhere.map((e) => ({ chain: e.chain, price: e.price, kind: e.kind as 'offer' | 'shelf' | null, offerId: e.offerId ?? null }));
  if (p.live && p.chain) all.unshift({ chain: p.chain, price: p.price, kind: null, offerId: null });
  return all.filter((x) => x.price > 0).reduce<(typeof all)[number] | null>((best, x) => (!best || x.price < best.price ? x : best), null);
}
