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
import { isUniversalGtin } from './gtin.ts';
import { sameSize } from './packaging.ts';
import { mentionsWord } from './gtin-fold.ts';

export const INFER_CHAINS = ['sklavenitis', 'marketin', 'discountmarkt', 'lidl'];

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
  const universal = (k: string) => [...(input.gtinsOf.get(k) ?? [])].filter(isUniversalGtin);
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
      if (!sameSize(name, otherName)) { skipped.size++; continue; }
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
