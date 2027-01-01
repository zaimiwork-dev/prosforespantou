// Client for the app API (/api/v1/…, src/app/api/v1 in the website repo).
// The response types are imported from the server's own contract file, so a
// field rename there fails this app's type-check instead of a phone.
import type { DealCard } from '@shared/api/deal-card';
import type { PriceTimeline } from '@shared/price-timeline';
import type { ItemPrices } from '@shared/list-basket';
import type { PricePoint, WatchView } from '@shared/watch-alerts';
import type { ProductRow } from '@shared/api/product-row';
import type { ListPrice, ListProduct, ProductListResponse } from '@shared/product-list';
import type { ForYouItem } from './taste';
import { checkConnectionWith, connectionWorks } from './photo-retry';

export type { DealCard, PriceTimeline, PricePoint, ProductRow, WatchView, ListPrice, ListProduct, ProductListResponse };

// EXPO_PUBLIC_API_URL points a dev build at a preview deployment or a local
// server (e.g. http://192.168.1.20:3000); production builds use the live site.
export const API_BASE = (process.env.EXPO_PUBLIC_API_URL || 'https://prosforespantou.gr').replace(/\/+$/, '');

export type HomeResponse = {
  total: number;
  counts: { bySupermarket: Record<string, number>; byCategory: Record<string, number> };
  essentials: DealCard[];
  top: DealCard[];
  endingSoon: DealCard[];
};

export type Chain = {
  id: string;
  name: string;
  short: string;
  color: string;
  bg: string;
  logoUrl: string | null;
  leafletUrl: string | null;
  offers: number;
};

export type MetaResponse = {
  chains: Chain[];
  // byChain: offers per store (older servers leave it out).
  categories: { id: string; label: string; full: string; offers: number; byChain?: Record<string, number> }[];
  total: number;
  // Server switch for anonymous statistics (older servers leave it out = off).
  analytics?: { anonymous: boolean };
};

export class ApiError extends Error {
  // reason: the server's own words ('unknown device'); '' when the answer was
  // not ours (a deployment's or a proxy's HTML page).
  constructor(public status: number, message: string, public reason = '') {
    super(message);
  }
}

async function failure(res: Response, path: string): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return new ApiError(res.status, `${path} → HTTP ${res.status}`, typeof body?.error === 'string' ? body.error : '');
}

// Bad signal in a shop: a request that hangs must end as an error the screen can
// show (or fall back from), not spin forever. AbortSignal.any/timeout exist in
// Hermes on RN 0.88 (checked in react-native's AbortSignal.js) and in browsers.
export const REQUEST_TIMEOUT_MS = 15_000;

// Photos waiting for the signal: the smallest thing our site has, from its cache.
// 'no-cors' matters only to the app's web version, where the site is another address.
checkConnectionWith(() => fetch(`${API_BASE}/robots.txt`, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }));

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const res = await fetch(`${API_BASE}/api/v1${path}`, { signal: combined, headers: { Accept: 'application/json' } });
    if (!res.ok) throw await failure(res, path);
    const answer = (await res.json()) as T;
    connectionWorks();
    return answer;
  } catch (e) {
    // The caller's own cancellation stays an abort; only our timer is an ApiError.
    if (!(e instanceof ApiError) && timeout.aborted && !signal?.aborted) throw new ApiError(0, `${path} → timeout`);
    throw e;
  }
}

// GET /api/v1/list-prices — each list item's price at the other chains (the
// rows of its comparison sheet), for the shared src/lib/list-basket.ts.
export type ListPricesResponse = { items: Record<string, ItemPrices> };

// Writes (POST/PATCH/DELETE) for the phone's own data — «Ειδοποίησέ με».
// Same timeout rule as get(); the server answers {error} on failure.
async function send<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/api/v1${path}`, {
      method,
      signal: timeout,
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw await failure(res, path);
    return (await res.json()) as T;
  } catch (e) {
    if (!(e instanceof ApiError) && timeout.aborted) throw new ApiError(0, `${path} → timeout`);
    throw e;
  }
}

export type WatchRequest = {
  offerId?: string;
  chain?: string;
  code?: string;
  onOffer: boolean;
  onDrop: boolean;
  targetPrice: number | null;
  // «Μόνο στα καταστήματά μου»: alert only for these stores; missing/[] = every store.
  chains?: string[];
};

export type DealSort = 'hot' | 'expiring' | 'discount' | 'newest' | 'price_asc' | 'price_desc' | 'unit_asc';

export type DealsQuery = {
  limit?: number;
  offset?: number;
  // One id or several: the server ranks and pages `chain=ab,lidl` as ONE query.
  chain?: string | string[];
  categories?: string[];
  sort?: DealSort;
  // One branch of the «Όλα τα προϊόντα» tree (server 2026-12-16; an older
  // server ignores it). With it, `categories` is ignored.
  place?: BrowseBranch;
};

export type DealsResponse = { deals: DealCard[]; total: number; nextOffset: number | null };

// strong: how many of the first deals are full matches; the rest were also
// found («με φέτα», a word missing, 0% beer). Absent on an older server.
// facets: «what kind?» chips for the whole result set (added 2026-12-14; absent
// on an older server): [{ key, label, count }], biggest first. `type=<key>` keeps one kind.
export type TypeFacet = { key: string; label: string; count: number };
// total: how many offers were found; `deals` holds the best 60 (added
// 2026-12-22; absent on an older server).
// searchedAs: no product has all the words typed, these were looked for instead (server 2027-01-01).
export type SearchResponse = { query: string; deals: DealCard[]; strong?: number; facets?: TypeFacet[]; total?: number; searchedAs?: string };

// GET /api/v1/products — the whole catalogue, on offer or not (added 2026-12-02).
export type ProductsResponse = { query: string; products: ProductRow[]; total: number; nextOffset: number | null; searchedAs?: string };

// GET /api/v1/browse — the «Όλα τα προϊόντα» tree (added 2026-12-11): groups →
// subgroups → (some) a third level, with products and today's offers in each.
// image: the photo of the branch's best-known product (server 2026-12-16; absent from older servers).
export type BrowseNode = { id: string; label: string; products: number; offers: number; image?: string | null; subs?: BrowseNode[] };
export type BrowseResponse = { groups: BrowseNode[] };
export type BrowseBranch = { cat: string; sub?: string; leaf?: string };
// GET /api/v1/deals/tree — the same tree for Προσφορές (server 2026-12-16):
// offers per branch, the number GET /api/v1/deals?cat=… then lists.
export type OfferTreeNode = { id: string; label: string; offers: number; image: string | null; subs?: OfferTreeNode[] };
export type OfferTreeResponse = { groups: OfferTreeNode[] };

// GET /api/v1/items/:chain/:code — one store item, on offer or not: every
// price we can prove today (cheapest first; 'offer' rows carry the offer id)
// and its price history at its own store.
export type ItemResponse = {
  item: { chain: string; code: string; productId: string; name: string; imageUrl: string | null; brand: string | null; unitInfo: string | null };
  prices: PricePoint[];
  timeline: PriceTimeline | null;
};

// GET /api/v1/barcodes/:code — the scanner (added 2026-12-24): the product whose
// pack carries this number, with its prices as on its own page. Empty: we do not
// hold the number. More than one only when stores disagree about what it is.
export type ScannedItem = ItemResponse['item'] & { prices: PricePoint[] };
export type BarcodeResponse = { code: string; items: ScannedItem[] };

// GET /api/v1/suggest — completions while typing (src/lib/suggest.ts on the server).
export type SuggestResponse = {
  query: string;
  // q + type (added 2026-12-14): a tap searches `q` narrowed to that kind, not `text`.
  terms: { text: string; count: number; q?: string; type?: string }[];
  categories: { id: string; label: string; count: number }[];
};

// member: the store's price for members («Με Lidl Plus», 2026-12-31; absent on an older server).
type MemberPrice = { price: number; words: string };
export type ComparisonRow =
  | { type: 'offer'; deal: DealCard; member?: MemberPrice }
  // name: the store's own item name (added 2026-12-04; absent on an older server).
  // code: the store's item code → /item/[chain]/[code] (added 2026-12-19).
  | { type: 'shelf'; chain: string; price: number; recordedAt: string; checkedAt: string; name?: string | null; code?: string | null; member?: MemberPrice };

export type PriceHistory = {
  points: { recordedAt: string; price: number; supermarket: string; kind: string | null }[];
  min: number | null;
  max: number | null;
  avg: number | null;
  current: number | null;
  verdict: 'lowest' | 'good' | 'fair' | 'meh' | 'high' | null;
  percentAboveMin: number | null;
  daysCovered: number;
  normalPrice: number | null;
  supermarket: string | null;
};

export type OfferResponse = {
  // itemCode: the store's item code (added 2026-11-23; absent from older cached answers).
  // aisle: the product's own shelf («Ενεργειακά & ισοτονικά»), 2026-12-19; absent from older answers.
  offer: DealCard & { description: string | null; active: boolean; leafletUrl: string | null; itemCode?: string | null; aisle?: string | null };
  comparison: ComparisonRow[];
  history: PriceHistory;
  // Shelf price as steps + promos as points, full history (lib/price-timeline
  // on the server). Optional: a response cached before 2026-11-12 has none.
  // Draw a chart only when `timeline.reliable && timeline.quality === 'ok'`.
  timeline?: PriceTimeline;
  similar: DealCard[];
};

// GET /api/v1/feed — the home screen as ordered rails. Titles, order and which
// rails exist are the server's decision; the app draws whatever it is given
// and treats unknown `id`s like any other rail. `seeAll` = parameters for the
// Προσφορές tab's «Όλες» link (null: no link).
export type FeedSection = {
  id: string;
  title: string;
  subtitle: string | null;
  seeAll: { chain?: string; category?: string; sort?: DealSort; screen?: 'essentials' | 'for-you' | 'popular' } | null;
  deals: DealCard[];
};
export type FeedResponse = { total: number; sections: FeedSection[] };
// GET /api/v1/essentials — «Τα βασικά της εβδομάδας», one offer per kind.
export type EssentialsResponse = { deals: DealCard[] };
// POST /api/v1/for-you — «Για σένα» from the phone's own taste summary
// (lib/taste). With `fill` (this app) the list is always completed with
// discovery offers; `personal` = how many come from the shopper's own taste,
// and `reason` stays set while the profile is not active yet.
export type ForYouRequest = {
  items: ForYouItem[];
  chains?: string[];
  only?: boolean;
  exclude?: string[];
  skip?: string[];
  limit?: number;
  fill?: boolean;
  // Offers and products already on the home rows: never used as discovery.
  shown?: string[];
  // Sent away with «×» (in `exclude` too, which older servers read): their near twins stay away as well.
  hidden?: string[];
};
export type ForYouResponse = {
  deals: DealCard[];
  features?: { label: string; level: string }[];
  personal?: number;
  reason?: 'not-enough-data';
};

function query(params: Record<string, string | number | undefined>): string {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return q ? `?${q}` : '';
}

export const api = {
  home: (signal?: AbortSignal) => get<HomeResponse>('/home', signal),
  // chains = the shopper's stores, cats = their top departments (lib/interest).
  // v=2: the 2026-12-15 home (five sections with short names, then the aisles).
  feed: (q: { chains?: string[]; cats?: string[]; only?: boolean } = {}, signal?: AbortSignal) =>
    get<FeedResponse>(`/feed${query({ chains: q.chains?.join(',') || undefined, cats: q.cats?.join(',') || undefined, only: q.only ? '1' : undefined, v: 2 })}`, signal),
  essentials: (q: { chains?: string[]; only?: boolean } = {}, signal?: AbortSignal) =>
    get<EssentialsResponse>(`/essentials${query({ chains: q.only && q.chains?.length ? q.chains.join(',') : undefined, only: q.only && q.chains?.length ? '1' : undefined })}`, signal),
  // GET /api/v1/popular — «Τα πιο δημοφιλή», the page behind the home rail.
  popular: (q: { chains?: string[]; only?: boolean } = {}, signal?: AbortSignal) =>
    get<EssentialsResponse>(`/popular${query({ chains: q.only && q.chains?.length ? q.chains.join(',') : undefined, only: q.only && q.chains?.length ? '1' : undefined })}`, signal),
  forYou: (body: ForYouRequest) => send<ForYouResponse>('POST', '/for-you', body),
  meta: (signal?: AbortSignal) => get<MetaResponse>('/meta', signal),
  deals: (q: DealsQuery = {}, signal?: AbortSignal) =>
    get<DealsResponse>(
      `/deals${query({
        limit: q.limit,
        offset: q.offset,
        chain: Array.isArray(q.chain) ? q.chain.join(',') || undefined : q.chain,
        category: q.place ? undefined : q.categories?.length ? q.categories.join(',') : undefined,
        sort: q.sort,
        cat: q.place?.cat,
        sub: q.place?.sub,
        leaf: q.place?.leaf,
      })}`,
      signal,
    ),
  dealsTree: (chains?: string[], signal?: AbortSignal) =>
    get<OfferTreeResponse>(`/deals/tree${query({ chain: chains && chains.length > 0 ? chains.join(',') : undefined })}`, signal),
  // chain: one id or several, comma-separated («Μόνο τα καταστήματά μου»).
  // prefer: the shopper's stores, ranked a little higher (not a filter).
  search: (text: string, chain?: string, signal?: AbortSignal, prefer?: string[], type?: string) =>
    get<SearchResponse>(`/search${query({ q: text, chain, prefer: prefer && prefer.length > 0 ? prefer.join(',') : undefined, type })}`, signal),
  suggest: (text: string, signal?: AbortSignal) => get<SuggestResponse>(`/suggest${query({ q: text })}`, signal),
  offer: (id: string, signal?: AbortSignal) => get<OfferResponse>(`/offers/${encodeURIComponent(id)}`, signal),
  // chains: «Μόνο τα καταστήματά μου» — only products those stores sell.
  products: (text: string, offset = 0, signal?: AbortSignal, chains?: string[]) =>
    get<ProductsResponse>(`/products${query({ q: text, offset: offset || undefined, chains: chains && chains.length > 0 ? chains.join(',') : undefined })}`, signal),
  browse: (chains?: string[], signal?: AbortSignal) =>
    get<BrowseResponse>(`/browse${query({ chains: chains && chains.length > 0 ? chains.join(',') : undefined })}`, signal),
  // One branch of the tree: offers first, then the rest A→Z.
  productsIn: (b: BrowseBranch, offset = 0, signal?: AbortSignal, chains?: string[]) =>
    get<ProductsResponse>(`/products${query({ cat: b.cat, sub: b.sub, leaf: b.leaf, offset: offset || undefined, chains: chains && chains.length > 0 ? chains.join(',') : undefined })}`, signal),
  // «Όλα τα προϊόντα» v2 (2026-12-16): every product of a search or a branch at
  // once, each with every store's price today, its kind and brand; the screen
  // filters and sorts on the phone (lib/product-list-view).
  productList: (target: { q: string } | BrowseBranch, signal?: AbortSignal) =>
    get<ProductListResponse>(`/products${query('q' in target
      ? { v: 2, q: target.q }
      : { v: 2, cat: target.cat, sub: target.sub, leaf: target.leaf })}`, signal),
  // «Λάθος τιμή ή στοιχείο; Πες μας» (POST /api/v1/reports, added 2026-12-02).
  report: (body: { offerId?: string; chain?: string; code?: string; reason: 'price' | 'ended' | 'details' | 'other'; note?: string; name?: string; price?: number }) =>
    send<{ ok: true }>('POST', '/reports', body),
  item: (chain: string, code: string, signal?: AbortSignal) =>
    get<ItemResponse>(`/items/${encodeURIComponent(chain)}/${encodeURIComponent(code)}`, signal),
  barcode: (code: string, signal?: AbortSignal) => get<BarcodeResponse>(`/barcodes/${encodeURIComponent(code)}`, signal),
  // «Ειδοποίησέ με» (lib/alerts): the phone registers once, then keeps watches.
  registerDevice: (platform: 'android' | 'ios' | 'web') => send<{ deviceId: string }>('POST', '/devices', { platform }),
  setPushToken: (deviceId: string, pushToken: string | null) =>
    send<{ ok: true }>('PATCH', `/devices/${encodeURIComponent(deviceId)}`, { pushToken }),
  watches: (deviceId: string, signal?: AbortSignal) =>
    get<{ watches: WatchView[] }>(`/devices/${encodeURIComponent(deviceId)}/watches`, signal),
  watch: (deviceId: string, body: WatchRequest) =>
    send<{ watch: WatchView }>('POST', `/devices/${encodeURIComponent(deviceId)}/watches`, body),
  unwatch: (deviceId: string, watchId: string) =>
    send<{ ok: true }>('DELETE', `/devices/${encodeURIComponent(deviceId)}/watches/${encodeURIComponent(watchId)}`),
  // items: «chain:code» of lines at a regular price (server 2026-12-31; an older one leaves them out).
  listPrices: (ids: string[], items: string[] = [], signal?: AbortSignal) =>
    get<ListPricesResponse>(`/list-prices${query({ ids: [...ids].sort().join(',') || undefined, items: [...items].sort().join(',') || undefined })}`, signal),
};
