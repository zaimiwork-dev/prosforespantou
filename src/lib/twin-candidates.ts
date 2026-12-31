// The same thing at another store, for an offer nobody compares yet (owner
// 2026-12-31: «start on the barcodes»). One live offer in five had neither a
// barcode nor a comparison. The nightly link proposer (scripts/link-export →
// link-products-offline) had never put 1.536 of them to the judge: it wants the
// brand where it expects it, a size in both names and a very high score. So
// «Νιτσιάκος Φιλέτο Στήθος 700γρ» stood alone at My Market (8,32 €) and at
// Σκλαβενίτης (11,20 €).
//
// This one starts from the offer: which item of each other store shares its
// words, states the same size and says nothing contrary. Only a question for the
// judge (scripts/verify-comparisons.mjs, LINKS_META): never a link by itself.
//
// Pure + strip-safe.
import { sizeAgrees } from './barcode-inference.ts';
import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { mentionsWord } from './gtin-fold.ts';
import { nameSimilarity, numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';
import { saysOpposite } from './opposites.ts';
import { foldText, phoneticKey } from './product-linker.ts';

export type TwinItem = {
  chain: string; code: string; name: string;
  brand?: string | null; productId?: string | null; barcode?: string | null; priority?: number;
};
export type TwinPair = { a: TwinItem; b: TwinItem; score: number };

// Under this the pairs read by hand (2026-12-31, 1.240 of them) were almost never one product.
export const TWIN_FLOOR = 0.6;
// A word this many names carry («γάλα», «500γρ») finds nothing by itself.
const COMMON_WORD = 1500;

const NO_BRAND_RE = /no ?brand|ιδιωτικη|^[^\p{L}\d]*$/u;
const wordKeys = (s: string) => [...new Set(foldText(s).split(/[^\p{L}\d]+/u).filter((w) => w.length >= 3).map(phoneticKey))];

/** Both stores name a brand, not the same one, and neither name mentions the other's. */
export function brandsClash(a: TwinItem, b: TwinItem): boolean {
  const [ba, bb] = [a.brand ?? '', b.brand ?? ''];
  if (NO_BRAND_RE.test(foldText(ba)) || NO_BRAND_RE.test(foldText(bb))) return false;
  return !mentionsWord(ba, bb) && !mentionsWord(b.name, ba) && !mentionsWord(a.name, bb);
}

/** Two proven barcodes that differ: two products, whatever the names say. */
const barcodesClash = (a: TwinItem, b: TwinItem) =>
  isUniversalGtin(a.barcode ?? '') && isUniversalGtin(b.barcode ?? '') && agreedGtin(a.barcode as string) !== agreedGtin(b.barcode as string);

export function couldBeTwins(a: TwinItem, b: TwinItem): boolean {
  return a.chain !== b.chain && !(a.productId && a.productId === b.productId) && !barcodesClash(a, b)
    && sizeAgrees(a.name, b.name) && !quantityConflict(a.name, b.name)
    && !variantConflict(a.name, b.name) && !numberConflict(a.name, b.name)
    && !saysOpposite(a.name, b.name) && !brandsClash(a, b);
}

/**
 * For each wanted offer its closest look-alike at every other store, best first,
 * at most `perItem`. `skip` leaves a pair out before it takes a place (already judged).
 */
export function twinCandidates(input: {
  wanted: TwinItem[];
  others: TwinItem[];
  perItem?: number;
  floor?: number;
  skip?: (a: TwinItem, b: TwinItem) => boolean;
}): TwinPair[] {
  const { wanted, others, perItem = 3, floor = TWIN_FLOOR, skip = () => false } = input;
  const byWord = new Map<string, TwinItem[]>();
  for (const o of others) for (const w of wordKeys(o.name)) {
    const list = byWord.get(w);
    if (list) list.push(o); else byWord.set(w, [o]);
  }
  const out: TwinPair[] = [];
  for (const a of wanted) {
    const words = wordKeys(a.name);
    const shared = new Map<TwinItem, number>();
    for (const w of words) {
      const list = byWord.get(w) ?? [];
      if (list.length > COMMON_WORD) continue;
      for (const b of list) shared.set(b, (shared.get(b) ?? 0) + 1);
    }
    const best = new Map<string, TwinPair>(); // store → its closest
    for (const [b, n] of shared) {
      if (n < 2 && words.length > 2) continue;
      const score = nameSimilarity(a.name, b.name);
      if (score < floor || score <= (best.get(b.chain)?.score ?? 0)) continue;
      if (!couldBeTwins(a, b) || skip(a, b)) continue;
      best.set(b.chain, { a, b, score });
    }
    out.push(...[...best.values()].sort((x, y) => y.score - x.score).slice(0, perItem));
  }
  return out;
}
