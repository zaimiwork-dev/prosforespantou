// Every live public offer, reduced to what the shared home lists need: the feed
// rails, «Τα πιο δημοφιλή», «Τα βασικά», «Για σένα». One read for all of them:
// until 2026-12-22 each list read the offers again, 60 queries for one opening
// of the app's home.
//
// They come from one small file per store in our storage, each used only while the
// database says that it holds exactly today's offers (lib/offer-file, 2027-01-02:
// 1.3 MB from the storage instead of 5.5 MB from the database).
//
// Server-only (database).
import * as Sentry from '@sentry/nextjs';
import { offerFile, openOffers, readOffers, readPrints } from '@/lib/offer-file';
import prisma from '@/lib/prisma';
import { departmentOf } from '@/lib/shelf-department';
import { greekDay, shopsClosed } from '@/lib/shop-days';

export type LiveOffer = {
  id: string;
  productId: string | null;
  supermarket: string | null;
  productName: string;
  /** The department its product's shelf belongs to (lib/shelf-department). */
  category: string;
  /** The product's shelf (lib/browse-tree); null without one. */
  browseCat: string | null;
  browseSub: string | null;
  browseLeaf: string | null;
  discountedPrice: number;
  originalPrice: number | null;
  discountPercent: number | null;
  baselinePrice: number | null;
  impliedPercent: number | null;
  hotScore: number;
  comparisonCount: number;
  isCheapestInCluster: boolean;
  datesFromSource: boolean;
  /** Milliseconds since 1970. */
  validUntil: number;
  createdAt: number;
  /** The store's sticker and/or «Το κιλό» (lib/offer-unit). */
  description: string | null;
  /** The product's brand as the catalogue has it. */
  brand: string | null;
};

const FILE_WAIT_MS = 3_000;
const REST_MS = 60_000;
/** After a storage that does not answer: no store waits for it again before this moment. */
let restUntil = 0;

/** A store's offers from its file; null = ask the database. */
async function fromFile(store: string, print: string): Promise<LiveOffer[] | null> {
  const secret = process.env.CRON_SECRET;
  const path = offerFile(store);
  if (!secret || !path || Date.now() < restUntil) return null;
  const base = (process.env.OFFER_FILES_URL || process.env.R2_PUBLIC_URL || 'https://images.prosforespantou.gr').trim().replace(/\/+$/, '');
  let file: Buffer;
  try {
    // A new address every minute: the storage's own cache cannot hold on to the file before this one.
    const res = await fetch(`${base}/${path}?t=${Math.floor(Date.now() / 60_000)}`, { cache: 'no-store', signal: AbortSignal.timeout(FILE_WAIT_MS) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    file = Buffer.from(await res.arrayBuffer());
  } catch (error) {
    restUntil = Date.now() + REST_MS;
    console.error(`[live-offers] no file for ${store}, reading the database:`, error);
    return null;
  }
  try {
    return openOffers(store, print, file, secret);
  } catch (error) {
    console.error(`[live-offers] the file of ${store} does not open, reading the database:`, error);
    Sentry.captureException(error);
    return null;
  }
}

const read = async (): Promise<LiveOffer[]> => {
  const now = Date.now();
  const stores = await Promise.all([...await readPrints(prisma)].map(async ([store, print]) => ({ store, rows: await fromFile(store, print) })));
  const rest = stores.filter((s) => !s.rows).map((s) => s.store);
  const all = [...stores.flatMap((s) => s.rows ?? []), ...(rest.length > 0 ? await readOffers(prisma, rest) : [])];
  // Always in the same order, so that equal offers do not change places from one build to the next.
  const rows = all.filter((r) => r.validUntil > now).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const r of rows) r.category = departmentOf(r.browseCat, r.browseSub, r.category);
  return rows;
};

/** A list may join a read that began up to this long ago (lib/shared-list counts it in). */
export const READ_SHARE_MS = 1_000;
let reading: { at: number; rows: Promise<LiveOffer[]> } | null = null;

/** Lists built at the same moment share one read; nothing is kept afterwards. Do not change the rows. */
export function loadLiveOffers(): Promise<LiveOffer[]> {
  if (reading && Date.now() - reading.at < READ_SHARE_MS) return reading.rows;
  const mine = { at: Date.now(), rows: read().finally(() => { if (reading === mine) reading = null; }) };
  reading = mine;
  return mine.rows;
}

type Hot = Pick<LiveOffer, 'id' | 'hotScore' | 'validUntil'>;
/** The site's default order: hottest first, then ending first. */
export const byHot = (a: Hot, b: Hot): number =>
  b.hotScore - a.hotScore || a.validUntil - b.validUntil || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const SOON_DAYS = 7;
/** «Λήγουν σύντομα»: only an end date the store itself published. Our own default (+14 days) is no deadline. */
export const endsSoon = (r: Pick<LiveOffer, 'datesFromSource' | 'validUntil'>, now: number): boolean =>
  r.datesFromSource && r.validUntil > now && r.validUntil <= now + SOON_DAYS * 86_400_000;
/**
 * Its order at a moment: the first day to end first and of one day the hottest, but what a
 * leaflet has besides groceries comes last. Until 2026-12-25 the row opened with a dress and
 * leggings of Lidl. On a day the shops are closed, what ends that night cannot be bought any
 * more: after the rest (lib/shop-days).
 */
export function byEndAt(now: number) {
  const today = greekDay(now);
  const closed = shopsClosed(now);
  const days = new Map<number, number>();
  const dayOf = (t: number) => { let d = days.get(t); if (d === undefined) days.set(t, (d = greekDay(t))); return d; };
  return (a: Hot & { category: string }, b: Hot & { category: string }): number => {
    const [x, y] = [dayOf(a.validUntil), dayOf(b.validUntil)];
    return Number(a.category === 'Άλλο') - Number(b.category === 'Άλλο')
      || (closed ? Number(x === today) - Number(y === today) : 0) || x - y || byHot(a, b);
  };
}
