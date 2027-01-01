// The shopping list lives on the device (no login). A module-level store: loaded
// from AsyncStorage once, written through on every change, read in components
// with useShoppingList() — no context provider, so no root layout is involved.
// Behaviour mirrors the website's store (src/lib/store.ts): adding an offer that
// is already listed raises its quantity; lowering the last unit removes it.
import { useSyncExternalStore } from 'react';
import { daysLeft } from '@shared/expiry-label';
import { priceNow, type ItemPrices } from '@shared/list-basket';
import type { DealCard } from './api';
import { track } from './analytics';
import { formatPrice } from './format';
import { createPersistedStore } from './persisted-store';
import { noteTaste } from './taste';

const KEY = 'prosfores-pantou:list:v1';
// Same origin the share text of the website ends with.
const SITE_ORIGIN = 'https://prosforespantou.gr';

// A snapshot of the offer taken when it was added: the offer may be gone from
// the API days later, but the list must still show what the shopper saw.
export type ListItem = {
  id: string;
  productId: string | null;
  name: string;
  chain: string | null;
  price: number;
  imageUrl: string | null;
  validUntil: string;
  // False when validUntil is our ingest default, not a date the chain
  // published (DealCard contract): such an offer is never shown as ended.
  datesFromSource: boolean;
  quantity: number;
  checked: boolean;
  // A line the shopper wrote («ψωμί»), not an offer: no store, no price
  // (persona test 2026-12-02 — «πού γράφω ψωμί;»). Never counted or compared.
  note?: boolean;
  // Whether the offer is over, as the server answered (withPriceNow). Never saved.
  ended?: boolean;
  // When the price ends, as the server answered today and only if the store says it. Never
  // saved: a store keeps an offer longer, and the date of the day it was added went stale.
  until?: string;
};

export const isNote = (i: Pick<ListItem, 'note'>) => i.note === true;

// Sold by weight: the price is for one kilo and so is the quantity (the name ends
// with the store's own «Το κιλό», listName). A whole piece of meat stood in the
// total as if it weighed a kilo and nothing said so (testers, 2026-12-31).
export const isByKilo = (i: Pick<ListItem, 'name' | 'note'>) => !isNote(i) && /το κιλ[οό](?:\s*\([^)]*\))?$/i.test(i.name.trim());
/** «2 κιλά», «3 τεμάχια». */
export const amountOf = (n: number, byKilo: boolean) => (byKilo ? (n === 1 ? '1 κιλό' : `${n} κιλά`) : n === 1 ? '1 τεμάχιο' : `${n} τεμάχια`);

// The persisted store shared by list, favourites, recent searches and taste
// lives in persisted-store.ts (a cycle-free home); re-exported for the old imports.
export { createPersistedStore };

function sanitize(raw: unknown): ListItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (i): i is ListItem => !!i && typeof i.id === 'string' && typeof i.name === 'string' && Number.isFinite(i.price),
  );
}

const EMPTY: ListItem[] = [];
const store = createPersistedStore<ListItem[]>(KEY, EMPTY, sanitize);

// One statistic per offer that really left the list (the website counts the
// same way); emitted after the write, from what the updater actually removed.
const trackRemoved = (gone: ListItem[]) =>
  gone.filter((i) => !isNote(i)).forEach((i) => track('list_remove', { discountId: i.id, supermarket: i.chain ?? undefined }));

// «ψωμί»: a written line. The same words twice stay one line (then it resolves to false).
export function addNote(text: string): Promise<boolean> {
  const name = text.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return Promise.resolve(false);
  const key = name.toLocaleLowerCase('el');
  let added = false;
  return store.update((items) => {
    added = !items.some((i) => isNote(i) && i.name.toLocaleLowerCase('el') === key);
    if (!added) return items;
    return [
      ...items,
      {
        // Two lines in the same millisecond must not share an id: ticking or
        // removing one would take both.
        id: `note:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        productId: null,
        name,
        chain: null,
        price: 0,
        imageUrl: null,
        validUntil: '9999-12-31T00:00:00.000Z',
        datesFromSource: false,
        quantity: 1,
        checked: false,
        note: true,
      },
    ];
  }).then(() => added);
}

export type ShelfPick = { chain: string; code: string; name: string; price: number; imageUrl: string | null; productId: string | null };
const shelfId = (it: Pick<ShelfPick, 'chain' | 'code'>) => `shelf:${it.chain}:${it.code}`;
const shelfItem = (it: ShelfPick, quantity: number, checked = false): ListItem => ({
  id: shelfId(it),
  productId: it.productId,
  name: it.name,
  chain: it.chain,
  price: it.price,
  imageUrl: it.imageUrl,
  validUntil: new Date(Date.now() + 365 * 86400000).toISOString(),
  datesFromSource: false,
  quantity,
  checked,
});
const noteShelf = (it: ShelfPick) => {
  track('list_add', { supermarket: it.chain });
  noteTaste('list', { productId: it.productId, ref: shelfId(it), title: it.name, chain: it.chain });
};

/** «shelf:ab:123» → its store item; null for an offer or a written line. */
export function shelfRef(id: string): { chain: string; code: string } | null {
  const m = /^shelf:([^:]+):(.+)$/.exec(id);
  return m ? { chain: m[1], code: m[2] } : null;
}

// A store item that is not on offer, at the store's regular price (the item
// page, round 5: it used to become a price-less written line, so the total
// left it out). Counted in the total and compared, like the offers (2026-12-31).
export function addShelfToList(it: ShelfPick) {
  noteShelf(it);
  return store.update((items) => withItem(items, shelfItem(it, 1)));
}

type ListableOffer = Pick<DealCard, 'id' | 'productId' | 'name' | 'title' | 'chain' | 'price' | 'imageUrl' | 'validUntil' | 'datesFromSource'> & Partial<Pick<DealCard, 'category' | 'size' | 'condition'>>;

// A deliberate act on an offer teaches the «Για σένα» rail (lib/taste).
const tasteOf = (offer: ListableOffer) => ({ offerId: offer.id, productId: offer.productId, title: offer.title || offer.name, category: offer.category ?? null, chain: offer.chain });

// With its size: «ΝΟΥΝΟΥ Στραγγιστό 5%» alone does not say which tub to take
// (tester 2026-12-22). A card keeps the size apart from the title, after what the price
// asks for («Με Lidl Plus · 1 Kg»): here that stands last, in brackets. That the e-shop
// has none left is left out: it was so on the day it was listed, and the list goes to the shop.
export function listName(offer: Pick<DealCard, 'name' | 'title'> & { size?: string | null; condition?: string | null }): string {
  const title = offer.title || offer.name;
  const { condition } = offer;
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, '');
  const size = condition && offer.size?.startsWith(condition) ? offer.size.slice(condition.length).replace(/^\s*·\s*/, '') : offer.size;
  const sized = size && !flat(title).includes(flat(size)) ? `${title} ${size}` : title;
  const asks = condition?.replace(/(?:^|,\s*)εξαντλημένο online$/i, '');
  return asks ? `${sized} (${asks[0].toLowerCase()}${asks.slice(1)})` : sized;
}

const offerItem = (offer: ListableOffer, quantity: number, checked = false): ListItem => ({
  id: offer.id,
  productId: offer.productId,
  name: listName(offer),
  chain: offer.chain,
  price: offer.price,
  imageUrl: offer.imageUrl,
  validUntil: offer.validUntil,
  datesFromSource: offer.datesFromSource,
  quantity,
  checked,
});

/** Listed already: its quantity grows; else a new line at the end. */
const withItem = (items: ListItem[], it: ListItem): ListItem[] =>
  items.some((i) => i.id === it.id) ? items.map((i) => (i.id === it.id ? { ...i, quantity: i.quantity + it.quantity } : i)) : [...items, it];

export function addToList(offer: ListableOffer, quantity = 1) {
  track('list_add', { discountId: offer.id, supermarket: offer.chain ?? undefined });
  noteTaste('list', tasteOf(offer));
  return store.update((items) => withItem(items, offerItem(offer, quantity)));
}

/** A line the shopper typed («γάλα») becomes the offer they picked for it: a
 *  price, counted in the total and compared (owner 2026-12-09). Keeps the
 *  line's quantity and tick; an offer already listed just gains the quantity. */
export function replaceNoteWithOffer(noteId: string, offer: ListableOffer, count?: number | null) {
  track('list_add', { discountId: offer.id, supermarket: offer.chain ?? undefined });
  noteTaste('list', tasteOf(offer));
  return replaceNote(noteId, count, (quantity, checked) => offerItem(offer, quantity, checked));
}

/** The same with a product that is not on offer, at the store's regular price. */
export function replaceNoteWithShelf(noteId: string, it: ShelfPick, count?: number | null) {
  noteShelf(it);
  return replaceNote(noteId, count, (quantity, checked) => shelfItem(it, quantity, checked));
}

const replaceNote = (noteId: string, count: number | null | undefined, make: (quantity: number, checked: boolean) => ListItem) =>
  store.update((items) => {
    const note = items.find((i) => i.id === noteId);
    // «γάλα x3» (lib noteQuery): the count written in the line wins.
    const quantity = count && count > 0 ? count : (note?.quantity ?? 1);
    return withItem(items.filter((i) => i.id !== noteId), make(quantity, note?.checked ?? false));
  });

/** «Αναίρεση» after a removal: the line goes back where it was. */
export function putBack({ ended: _, until: _until, ...item }: ListItem, index: number) {
  return store.update((items) => (items.some((i) => i.id === item.id) ? items : [...items.slice(0, index), item, ...items.slice(index)]));
}

/** The same for many lines: each goes back to its own place. */
export function putBackAll(gone: { item: ListItem; index: number }[]) {
  return store.update((items) => gone.reduce(
    (list, { item, index }) => (list.some((i) => i.id === item.id) ? list : [...list.slice(0, index), item, ...list.slice(index)]),
    items,
  ));
}

/** Resolves to where the line was, for putBack. */
export function removeFromList(id: string) {
  let gone: ListItem[] = [];
  let index = 0;
  return store
    .update((items) => {
      gone = items.filter((i) => i.id === id);
      index = Math.max(0, items.findIndex((i) => i.id === id));
      return items.filter((i) => i.id !== id);
    })
    .then(() => {
      trackRemoved(gone);
      return index;
    });
}

export function changeQuantity(id: string, delta: number) {
  let gone: ListItem[] = [];
  return store
    .update((items) => {
      const next = items.map((i) => (i.id === id ? { ...i, quantity: i.quantity + delta } : i));
      gone = next.filter((i) => i.quantity <= 0);
      return next.filter((i) => i.quantity > 0);
    })
    .then(() => trackRemoved(gone));
}

export function toggleChecked(id: string) {
  let ticked: ListItem | undefined;
  return store
    .update((items) => items.map((i) => {
      if (i.id !== id) return i;
      if (!i.checked && !isNote(i)) ticked = i;
      return { ...i, checked: !i.checked };
    }))
    // Ticking an offer as bought is a strong «I want this»; un-ticking says nothing.
    .then(() => {
      if (ticked) {
        const offerId = ticked.id.startsWith('shelf:') ? null : ticked.id;
        noteTaste('tick', { offerId, productId: ticked.productId, ref: offerId ? null : ticked.id, title: ticked.name, chain: ticked.chain });
      }
    });
}

/** Resolves to the lines it took and where they were, for putBackAll. */
export function removeChecked() {
  let gone: { item: ListItem; index: number }[] = [];
  return store
    .update((items) => {
      gone = items.flatMap((item, index) => (item.checked ? [{ item, index }] : []));
      return items.filter((i) => !i.checked);
    })
    .then(() => {
      trackRemoved(gone.map((g) => g.item));
      return gone;
    });
}

/**
 * The item as the store sells it today: the server's answer (lib/list-prices) over
 * what was kept when it was added. A store changes the price of a running offer,
 * gives it more days, or takes it back early. No answer yet: as it was added.
 */
export const withPriceNow = (item: ListItem, now: ItemPrices | undefined): ListItem =>
  now ? { ...item, price: priceNow(item.price, now), ended: !now.live, ...(now.until ? { until: now.until } : {}) } : item;

/** «Λήγει σήμερα», «Λήγει αύριο»: nothing without today's answer from the server. */
export function endsSoon(item: Pick<ListItem, 'until' | 'ended'>, now = Date.now()): string | null {
  const days = item.until && !item.ended ? daysLeft(item.until, now) : null;
  return days === 0 ? 'Λήγει σήμερα' : days === 1 ? 'Λήγει αύριο' : null;
}

export const isExpired = (item: Pick<ListItem, 'validUntil' | 'datesFromSource' | 'ended'>, now = Date.now()) => {
  if (item.ended !== undefined) return item.ended;
  if (!item.datesFromSource) return false;
  const t = new Date(item.validUntil).getTime();
  return Number.isFinite(t) && t < now;
};

export type ChainGroup = { chain: string | null; items: ListItem[]; subtotal: number };

// Per chain, biggest subtotal first (as on the website). An expired offer is
// listed but not counted: its price can no longer be paid.
export function groupByChain(items: ListItem[], now = Date.now()): { groups: ChainGroup[]; total: number } {
  const map = new Map<string | null, ChainGroup>();
  for (const item of items) {
    if (isNote(item)) continue;
    let g = map.get(item.chain);
    if (!g) {
      g = { chain: item.chain, items: [], subtotal: 0 };
      map.set(item.chain, g);
    }
    g.items.push(item);
    if (!isExpired(item, now)) g.subtotal += item.price * item.quantity;
  }
  const groups = [...map.values()].sort((a, b) => b.subtotal - a.subtotal);
  return { groups, total: groups.reduce((s, g) => s + g.subtotal, 0) };
}

// Same wording and layout as getShareText() on the website, prices in the
// Greek format both now use («3,00 €»; this used to print «3.00€»).
export function buildShareText(items: ListItem[], shortOf: (chain: string | null) => string): string {
  const live = items.filter((i) => !isNote(i) && !isExpired(i));
  const notes = items.filter(isNote);
  if (live.length === 0 && notes.length === 0) return '';
  if (live.length === 0) {
    return `ΠΡΟΣΦΟΡΕΣ ΠΑΝΤΟΥ — Η λίστα μου\n\n${notes.map((i) => `• ${i.name}`).join('\n')}\n\nΔες περισσότερα στο: ${SITE_ORIGIN}`;
  }
  const total = live.reduce((s, i) => s + i.price * i.quantity, 0);
  const lines = live
    .map((i) => `• ${i.quantity}x ${i.name} (${shortOf(i.chain)}) - ${formatPrice(i.price * i.quantity)}`)
    .join('\n');
  return `ΠΡΟΣΦΟΡΕΣ ΠΑΝΤΟΥ — Η λίστα μου

${lines}

Σύνολο: ${formatPrice(total)}${notes.length > 0 ? `\n\nΑκόμα:\n${notes.map((i) => `• ${i.name}`).join('\n')}` : ''}

Δες περισσότερα στο: ${SITE_ORIGIN}`;
}

/** For a card: draws again only when THIS offer enters or leaves the list. */
export const useIsListed = (id: string): boolean => {
  const has = () => store.get().some((i) => i.id === id);
  return useSyncExternalStore(store.subscribe, has, has);
};

/** How many of it are listed now (not a subscription: for a tap). */
export const listedQuantity = (id: string): number => store.get().find((i) => i.id === id)?.quantity ?? 0;

export function useShoppingList() {
  const items = useSyncExternalStore(store.subscribe, store.get, store.get);
  const loaded = useSyncExternalStore(store.subscribe, store.isLoaded, store.isLoaded);
  return { items, loaded };
}
