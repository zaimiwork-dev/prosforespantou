// What the Προσφορές list holds, as one value. Pure, so the races between «new
// filters», «next page» and «pull to refresh» are tested without a phone.
//
// The cards carry the request they answer (`key`), and «loading» is what is left
// when neither an answer nor a failure matches the request on screen. It used to
// be a flag set by hand: a tap that led to the SAME request (the only store of a
// shopper, opened again from Αρχική) set it, no request followed, and the
// spinner never stopped (review 2026-12-25).
import type { BrowseBranch, DealCard, DealSort, DealsQuery, DealsResponse } from '@/lib/api';
import { arrangeDeals, dedupeCards } from '@/lib/lists';
import { placeKey } from '@/lib/offer-tree';

/** Cards per request, as the shopper scrolls. */
export const PAGE = 24;
// The server's most is 60; whole pages, so a list read again keeps its order.
const READ_AGAIN = 2 * PAGE;

export type DealsList = {
  /** The request the cards answer; null before the first answer. */
  key: string | null;
  deals: DealCard[];
  total: number | null;
  nextOffset: number | null;
  /** The request whose first page did not come, until it is asked again. */
  failedKey: string | null;
  /** When its first page was read (ms); null before the first answer. */
  loadedAt: number | null;
  /** Of an earlier day, and could not be read again (components/offers-age). */
  stale: boolean;
};

export const NO_LIST: DealsList = { key: null, deals: [], total: null, nextOffset: null, failedKey: null, loadedAt: null, stale: false };

/** One text per question to the server: same text, same offers. */
export const requestKey = (chains: string[], categories: string[], sort: DealSort, place: BrowseBranch | null): string =>
  [chains.join(','), categories.join(','), sort, placeKey(place)].join('|');

/** The question back from its text, so an effect can depend on the text alone. */
export function requestOf(key: string): Pick<DealsQuery, 'chain' | 'categories' | 'sort' | 'place'> {
  const [chains, categories, sort, place] = key.split('|');
  const [cat, sub, leaf] = place.split('/');
  return {
    chain: chains ? chains.split(',') : undefined,
    categories: categories ? categories.split(',') : undefined,
    sort: sort as DealSort,
    place: cat ? { cat, ...(sub ? { sub } : {}), ...(leaf ? { leaf } : {}) } : undefined,
  };
}

export type DealsStatus = 'loading' | 'ready' | 'error';
export const statusOf = (list: DealsList, key: string): DealsStatus =>
  list.key === key ? 'ready' : list.failedKey === key ? 'error' : 'loading';

/** The first page did not come: the error takes the cards' place, also after a pull to refresh. */
export const withFailure = (list: DealsList, key: string): DealsList => ({ ...NO_LIST, total: list.total, failedKey: key });

/** Asked again: «loading», not the old failure. */
export const withoutFailure = (list: DealsList): DealsList => (list.failedKey === null ? list : { ...list, failedKey: null });

export const withFirstPage = (key: string, res: DealsResponse, sort: string, now: number): DealsList => ({
  key,
  deals: arrangeDeals(res.deals, sort),
  total: res.total,
  nextOffset: res.nextOffset,
  failedKey: null,
  loadedAt: now,
  stale: false,
});

/**
 * The next page UNDER the cards already shown. Each page is arranged by itself
 * (arrangeDeals: departments take turns): arranging everything again moved most
 * of the cards the shopper was looking at, on every page. A cheaper row for a
 * card already shown takes its place, as before. An answer for another list, or
 * for a page this list no longer waits for, changes nothing.
 */
export function withNextPage(list: DealsList, key: string, offset: number, res: DealsResponse, sort: string): DealsList {
  if (list.key !== key || list.nextOffset !== offset) return list;
  const shown = new Set(list.deals.map((d) => d.id));
  const all = [...list.deals, ...arrangeDeals(res.deals.filter((d) => !shown.has(d.id)), sort)];
  return {
    ...list,
    deals: dedupeCards(all),
    total: res.total,
    nextOffset: res.nextOffset,
  };
}

/**
 * The same list read again, down to where the shopper has scrolled: with the
 * first page alone the list got shorter and jumped under the finger. `reached`
 * is asked after every answer, for more can load meanwhile.
 */
export async function readAgain(ask: (offset: number, limit: number) => Promise<DealsResponse>, reached: () => number): Promise<DealsResponse> {
  const deals: DealCard[] = [];
  let offset = 0;
  for (;;) {
    const res = await ask(offset, Math.min(READ_AGAIN, Math.max(PAGE, reached() - offset)));
    deals.push(...res.deals);
    if (res.nextOffset === null || res.nextOffset <= offset || res.nextOffset >= reached()) return { ...res, deals };
    offset = res.nextOffset;
  }
}

/** Those rows in the place of the old ones, page by page as they were first loaded: what did not change stays where it was. */
export function withRenewal(list: DealsList, key: string, res: DealsResponse, sort: string, now: number): DealsList {
  if (list.key !== key) return list;
  const page = (from: number): DealsResponse => ({
    deals: res.deals.slice(from, from + PAGE),
    total: res.total,
    nextOffset: from + PAGE < res.deals.length ? from + PAGE : res.nextOffset,
  });
  let next = withFirstPage(key, page(0), sort, now);
  for (let from = PAGE; from < res.deals.length; from += PAGE) next = withNextPage(next, key, from, page(from), sort);
  return next;
}
