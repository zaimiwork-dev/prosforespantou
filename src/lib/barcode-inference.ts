// Barcodes for the stores that publish none (owner 2026-12-06: «we need to
// find the barcodes somehow»). Market In, Σκλαβενίτης, Lidl and Discount
// Markt give no GTIN anywhere we can reach — checked 12-06: Market In's pages
// carry only its own «Κωδικός Προϊόντος», Σκλαβενίτης' search finds nothing
// for a barcode and its Product JSON-LD has only `sku`, Lidl and Discount
// Markt are leaflet pictures. So a GTIN is deduced: an item confirmed «same»
// as another store's item whose own GTIN is proven inherits that GTIN.
//
// Weaker than a printed barcode, so: only those four stores (Μασούτης, My
// Market and AB are asked through their own site search — real proof), every
// confirmed partner must point at ONE GTIN, the net sizes must agree, and the
// partner's first word (its brand, as a rule) must appear in the item's own
// name — Discount Markt's brandless «Αλεύρι για όλες τις χρήσεις 1κιλ» was
// confirmed against Αλλατίνη's flour. The result is stored as source
// 'inferred' (scripts/barcodes-from-verdicts.mjs): the fold uses it to put the
// item on the GTIN's Product; barcode-links never treats it as proof.
import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { sameSizeByName, statedPieces } from './packaging.ts';
import { netQuantity } from './pack-info.ts';
import { mentionsWord } from './gtin-fold.ts';
import { foldText, phoneticKey } from './product-linker.ts';
import { COMPARISON_SIMILARITY_FLOOR, nameSimilarity, numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';

export const INFER_CHAINS = ['sklavenitis', 'marketin', 'discountmarkt', 'lidl'];

// A barcode is one exact size. sameSizeByName has «no opinion» when one name states
// no size (right for showing two offers side by side, too loose here: Galaxias'
// sizeless «ELVIVE DREAM LONG ΜΑΣΚΑ» would pass for the 700ml shampoo). So a
// weight/volume stated on one side only is a mismatch — unless both names
// state the same count of washes or pieces, which is how detergents and
// nappies are sized («32μεζ» vs «1,44lt 32μεζ»). Neither side stating any
// size (a hair dye shade) still passes on the rest.
export function sizeAgrees(a: string, b: string): boolean {
  if (!sameSizeByName(a, b)) return false;
  if ((netQuantity(a) === null) === (netQuantity(b) === null)) return true;
  const pieces = statedPieces(a);
  return pieces !== null && pieces === statedPieces(b);
}

export type SameVerdict = {
  chainA: string; codeA: string | null; nameA: string;
  chainB: string; codeB: string | null; nameB: string;
  model: string;
};
export type InferredBarcode = { chain: string; code: string; name: string; gtin: string; via: string };

export function inferBarcodes(input: {
  verdicts: SameVerdict[];
  // itemKey («chain#code») → the barcodes PROVEN for it (never inferred ones)
  gtinsOf: Map<string, Set<string>>;
  chains?: string[];
}): { inferred: InferredBarcode[]; skipped: { conflicting: number; size: number; brand: number } } {
  const chains = new Set(input.chains ?? INFER_CHAINS);
  // By the number: one barcode in two spellings (lib/gtin) is one answer, not two.
  const universal = (k: string) => [...new Set([...(input.gtinsOf.get(k) ?? [])].filter(isUniversalGtin).map(agreedGtin))];
  const skipped = { conflicting: 0, size: 0, brand: 0 };
  const found = new Map<string, { chain: string; code: string; name: string; byGtin: Map<string, Set<string>> }>();
  for (const v of input.verdicts) {
    const sides = [
      [v.chainA, v.codeA, v.nameA, v.chainB, v.codeB, v.nameB],
      [v.chainB, v.codeB, v.nameB, v.chainA, v.codeA, v.nameA],
    ] as const;
    for (const [chain, code, name, otherChain, otherCode, otherName] of sides) {
      if (!chains.has(chain) || !code || !otherCode || chain === otherChain) continue;
      const key = `${chain}#${code}`;
      if (universal(key).length > 0) continue; // it has its own barcode
      const theirs = universal(`${otherChain}#${otherCode}`);
      if (theirs.length !== 1) continue;
      if (!sizeAgrees(name, otherName)) { skipped.size++; continue; }
      if (!mentionsWord(name, otherName)) { skipped.brand++; continue; }
      const item = found.get(key) ?? { chain, code, name, byGtin: new Map<string, Set<string>>() };
      item.byGtin.set(theirs[0], (item.byGtin.get(theirs[0]) ?? new Set<string>()).add(v.model));
      found.set(key, item);
    }
  }
  const inferred: InferredBarcode[] = [];
  for (const item of found.values()) {
    if (item.byGtin.size > 1) { skipped.conflicting++; continue; }
    const [[gtin, models]] = [...item.byGtin.entries()];
    inferred.push({ chain: item.chain, code: item.code, name: item.name, gtin, via: [...models].sort().join(',') });
  }
  return { inferred, skipped };
}

// ── Partners worth asking the judge about (scripts/barcode-partners.mjs) ──
// The nightly link proposer only suggests pairs that put a price comparison
// on screen, at a high name score. A deduction needs neither: any item whose
// own GTIN is proven will do as a partner, whether or not we hold its price.
// So for each barcode-less item of the four stores: the closest look-alikes
// among proven items of other stores — same brand word, same net size, no
// flavour/count/number clash (sizeAgrees), names at least COMPARISON_SIMILARITY_FLOOR
// alike — at most `perItem`, one per GTIN. Only candidates: the judge decides.
export type PartnerItem = { chain: string; code: string; name: string; brand?: string | null; priority?: number };
export type PartnerAnchor = { chain: string; code: string; name: string; gtin: string; brand?: string | null };
export type PartnerCandidate = { item: PartnerItem; anchor: PartnerAnchor; score: number };

const wordKeys = (s: string) => [...new Set(foldText(s).split(/[^\p{L}\d]+/u).filter((w) => w.length >= 3).map(phoneticKey))];

export function partnerCandidates(input: {
  items: PartnerItem[];
  anchors: PartnerAnchor[];
  perItem?: number;
  floor?: number;
}): PartnerCandidate[] {
  const perItem = input.perItem ?? 2;
  const floor = input.floor ?? COMPARISON_SIMILARITY_FLOOR;
  const byFirstWord = new Map<string, PartnerAnchor[]>();
  for (const a of input.anchors) {
    if (!isUniversalGtin(a.gtin)) continue;
    const first = wordKeys(a.name)[0];
    if (!first) continue;
    const list = byFirstWord.get(first) ?? [];
    list.push(a);
    byFirstWord.set(first, list);
  }
  const out: PartnerCandidate[] = [];
  for (const item of input.items) {
    const best = new Map<string, PartnerCandidate>(); // gtin → best anchor
    for (const key of wordKeys(item.name)) {
      for (const a of byFirstWord.get(key) ?? []) {
        if (a.chain === item.chain) continue;
        if (!sizeAgrees(item.name, a.name) || !mentionsWord(item.name, a.name)) continue;
        if (variantConflict(item.name, a.name) || quantityConflict(item.name, a.name) || numberConflict(item.name, a.name)) continue;
        const score = nameSimilarity(item.name, a.name);
        if (score < floor) continue;
        const gtin = agreedGtin(a.gtin);
        const prev = best.get(gtin);
        if (!prev || score > prev.score) best.set(gtin, { item, anchor: a, score });
      }
    }
    out.push(...[...best.values()].sort((x, y) => y.score - x.score).slice(0, perItem));
  }
  return out;
}
