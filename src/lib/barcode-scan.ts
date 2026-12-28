// What a scanned barcode is at our stores (the app's scanner, GET
// /api/v1/barcodes/:code): the products whose pack carries this number, each with
// every price we can prove today, the same rows as its own page (lib/item-view).
//
// A barcode finds a product by:
//   1. the product's main barcode, or one of its others (lib/barcode-products);
//   2. a store's item that carries it (item_barcodes): the store said so itself.
//      One deduced from a «same product» answer ('inferred') is no proof: such an
//      item can appear as a price beside the product, never as what the code is.
//      Nor is an item with more barcodes than any real one has (lib/link-truth):
//      My Market's search put one cream cheese on 41 of them.
// A store's own code (prefix 2: ΑΒ's own brands, the scales) names a product only
// inside that store, so it is looked up on store items alone; two stores may use
// the same one, and then both are answered, each with its store.
//
// No name matching here: a barcode we do not hold is «not found», never a guess.
import { productIdsByBarcode } from './barcode-products.ts';
import { RETIRED_SUPERMARKET_IDS } from './constants.js';
import { gtinForms, isUniversalGtin, isWholeBarcode } from './gtin.ts';
import { itemHead, onePerStore, type ItemHead } from './item-view-core.ts';
import { MAX_BARCODES_PER_ITEM, printedBarcode } from './link-truth.ts';
import { loadItemPrices, type ListPricesReader } from './list-prices.ts';
import type { PricePoint } from './watch-alerts.ts';

export type ScannedItem = { item: ItemHead; prices: PricePoint[] };

/** Products shown for one barcode: nearly always one; more when stores disagree about what it is. */
export const MAX_PRODUCTS = 3;
// A product's items at our stores: a handful. A record with more has gone wrong.
const MAX_ITEMS = 24;

/** One store item of a product the barcode names. `carries`: the store itself gives it this barcode. */
export type Candidate = ScannedItem & { carries: boolean };

// The store's own price of an item, as its page shows it large.
const ownPrice = (c: Candidate) => c.prices.find((p) => p.chain === c.item.chain) ?? null;
// One price of one store item: an offer by its id, a regular price by its item.
const stamp = (p: PricePoint, code: string | null | undefined) => p.offerId ?? `${p.chain}#${code ?? ''}#${p.price}`;

/**
 * The pages to answer with, best first. Per product the one that says most: an
 * item with a price of its own today, compared with the most stores, the
 * cheapest of them. A second product only when it adds a price the first does
 * not already compare (the nightly links join most records of one product).
 */
export function pickScanned(candidates: Candidate[], mainIds: readonly string[]): ScannedItem[] {
  const byProduct = new Map<string, Candidate[]>();
  for (const c of candidates) byProduct.set(c.item.productId, [...(byProduct.get(c.item.productId) ?? []), c]);
  const products = [...byProduct.entries()].map(([id, list]) => ({
    id,
    list,
    best: [...list].sort((a, b) =>
      Number(!!ownPrice(b)) - Number(!!ownPrice(a))
      || b.prices.length - a.prices.length
      || (ownPrice(a)?.price ?? 0) - (ownPrice(b)?.price ?? 0)
      || Number(b.carries) - Number(a.carries))[0],
    carriers: list.filter((c) => c.carries).length,
  }));
  products.sort((a, b) =>
    Number(!!ownPrice(b.best)) - Number(!!ownPrice(a.best))
    || Number(mainIds.includes(b.id)) - Number(mainIds.includes(a.id))
    || b.carriers - a.carriers
    || b.best.prices.length - a.best.prices.length);

  const out: ScannedItem[] = [];
  const shown = new Set<string>();
  for (const { list, best } of products) {
    const priced = list.filter((c) => ownPrice(c));
    if (out.length > 0 && priced.every((c) => shown.has(stamp(ownPrice(c)!, c.item.code)))) continue;
    out.push({ item: best.item, prices: best.prices });
    // The page's own regular price row carries no item code: it is this item.
    for (const p of best.prices) shown.add(stamp(p, p.chain === best.item.chain ? best.item.code : p.code));
    if (out.length === MAX_PRODUCTS) break;
  }
  return out;
}

type Carrier = { chain: string; chainItemcode: string; barcode: string };
const itemOf = (c: { chain: string; chainItemcode: string }) => `${c.chain}#${c.chainItemcode}`;

/** The store items the number may speak for. `all`: every barcode those items carry. */
export function trustedCarriers(all: readonly Carrier[], forms: readonly string[]): { chain: string; chainItemcode: string }[] {
  const codesOf = new Map<string, Set<string>>();
  for (const c of all) codesOf.set(itemOf(c), (codesOf.get(itemOf(c)) ?? new Set<string>()).add(printedBarcode(c.barcode)));
  const out = new Map<string, { chain: string; chainItemcode: string }>();
  for (const c of all) {
    if (forms.includes(c.barcode) && (codesOf.get(itemOf(c))?.size ?? 0) <= MAX_BARCODES_PER_ITEM) out.set(itemOf(c), { chain: c.chain, chainItemcode: c.chainItemcode });
  }
  return [...out.values()];
}

type Mapping = Parameters<typeof itemHead>[0];
type Reader = ListPricesReader & {
  $queryRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
  itemBarcode: { findMany(args: unknown): Promise<unknown[]> };
};
const RETIRED = [...RETIRED_SUPERMARKET_IDS] as string[];

export async function findScanned(prisma: Reader, scanned: string, now: Date = new Date()): Promise<ScannedItem[]> {
  if (!isWholeBarcode(scanned)) return [];
  const forms = gtinForms(scanned);
  const select = { chain: true, chainItemcode: true, barcode: true };
  const [main, named] = await Promise.all([
    isUniversalGtin(scanned) ? productIdsByBarcode(prisma, [scanned]) : new Map<string, string>(),
    prisma.itemBarcode.findMany({
      where: { barcode: { in: forms }, chainItemcode: { not: null }, chain: { notIn: RETIRED }, source: { not: 'inferred' } },
      select,
    }) as Promise<Carrier[]>,
  ]);
  const all = named.length === 0 ? [] : (await prisma.itemBarcode.findMany({
    where: { source: { not: 'inferred' }, OR: named.map((c) => ({ chain: c.chain, chainItemcode: c.chainItemcode })) },
    select,
  })) as Carrier[];
  const mainIds = [...new Set(main.values())];
  const carriers = trustedCarriers(all, forms);
  const carrying = new Set(carriers.map(itemOf));
  if (mainIds.length === 0 && carrying.size === 0) return [];

  const mappings = (await prisma.chainProductMapping.findMany({
    where: {
      supermarket: { notIn: RETIRED },
      OR: [
        ...(mainIds.length > 0 ? [{ productId: { in: mainIds } }] : []),
        ...carriers.map((c) => ({ supermarket: c.chain, chainItemcode: c.chainItemcode })),
      ],
    },
    select: {
      supermarket: true, chainItemcode: true, productId: true, itemName: true,
      product: { select: { name: true, imageUrl: true, brand: true, unitInfo: true } },
    },
    take: 200,
  })) as Mapping[];
  const items = mappings
    .map((m) => ({ m, k: `${m.supermarket}#${m.chainItemcode}` }))
    .map((x) => ({ ...x, carries: carrying.has(x.k) }))
    .sort((a, b) => Number(b.carries) - Number(a.carries))
    .slice(0, MAX_ITEMS);
  const prices = await loadItemPrices(prisma, items.map(({ m }) => ({ chain: m.supermarket, code: m.chainItemcode })), now);
  return pickScanned(items.map(({ m, k, carries }) => ({
    carries,
    item: itemHead(m, prices[k]?.name),
    prices: onePerStore(prices[k]?.points ?? []),
  })), mainIds);
}
