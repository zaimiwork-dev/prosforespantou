// A store's item that an old name guess filed under ANOTHER product gets its own.
//
// Until the summer of 2026 an AI matched items to products by name (match_cache;
// mapping matched_via 'cache'). Where it was wrong nothing ever corrected it: the
// item had a product, so the store's catalogue made none for it. Head & Shoulders
// «Classic Clean» sat on the «2σε1», Knorr's vegetable and chicken cubes both on
// the legume ones, and its shelf price, its history and its place in «Όλα τα
// προϊόντα» were the other item's or missing. On 12-24 that was about 1,100 items,
// some 600 of them on offer.
//
// An item stays where one of its own barcodes puts it, or a link to another
// store's item that belongs there. Otherwise it leaves when
//   - the two names state another size,
//   - they state another variety, or each has a word the other lacks, or
//   - another item of the same store has the better claim: a store does not list
//     one product under two names.
// Leaving too often costs little: the same product stands twice until a barcode
// joins the records (scripts/fold-onto-gtin.mjs), and comparisons follow the
// items, not the records. Staying wrongly shows the wrong product.
//
// Pure + strip-safe. scripts/lib/item-homes.mjs loads and writes; the store's
// catalogue run (ingest-catalog) makes the new record from the store's own data.

import { wordsApart } from './barcode-aliases.ts';
import { nameSimilarity, numberConflict, quantityConflict, variantConflict } from './offer-similarity.ts';
import { saysOpposite } from './opposites.ts';
import { sizeConflict } from './pack-info.ts';
import { sameSizeByName } from './packaging.ts';

export type GuessedItem = { code: string; name: string; productId: string };
export type HomeRecord = { name: string; unitInfo: string | null };
/** Another item of the same store on the record; `name` null when never read. */
export type Neighbour = { code: string; name: string | null; via: string | null };
export type Leaving = GuessedItem & { why: 'size' | 'variety' | 'words' | 'neighbour' };
export type Tie = 'barcode' | 'link' | null;

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\d]+/gu, '');

// Made from it, or put there by a barcode: not a guess.
const BELONGS = new Set(['catalog', 'barcode', 'inferred']);

function whyNotIts(item: GuessedItem, record: HomeRecord, neighbours: Neighbour[], tie: Tie): Leaving['why'] | null {
  if (tie === 'barcode') return null;
  if (!sameSizeByName(item.name, record.name) || sizeConflict(item.name, record).conflict) return 'size';
  if (tie === 'link' || plain(item.name) === plain(record.name)) return null;
  if (variantConflict(item.name, record.name) || quantityConflict(item.name, record.name)
    || numberConflict(item.name, record.name) || saysOpposite(item.name, record.name)) return 'variety';
  if (wordsApart(item.name, record.name)) return 'words';
  const mine = nameSimilarity(item.name, record.name);
  const taken = neighbours.some((n) => {
    if (n.code === item.code || (n.name && plain(n.name) === plain(item.name))) return false; // the store gave it a new code
    return BELONGS.has(n.via ?? '') || (n.name ? nameSimilarity(n.name, record.name) > mine : false);
  });
  return taken ? 'neighbour' : null;
}

export function itemsLeaving(input: {
  guesses: GuessedItem[]; // the store's items whose mapping is a name guess
  records: Map<string, HomeRecord>;
  neighbours: Map<string, Neighbour[]>; // product → the store's items on it
  tie: (item: GuessedItem) => Tie;
}): Leaving[] {
  return input.guesses.flatMap((item) => {
    const record = input.records.get(item.productId);
    const why = record ? whyNotIts(item, record, input.neighbours.get(item.productId) ?? [], input.tie(item)) : null;
    return why ? [{ ...item, why }] : [];
  });
}
