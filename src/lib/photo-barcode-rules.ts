// Which barcodes read from a store's own product photos count as that item's
// barcode (owner 2026-12-19: «lets do smth to get rid of that risk»). The
// photo is the pack the store sells, so a clean read is proof — stored as
// item_barcodes source 'photo', which barcode-links and the fold treat like
// any barcode the store gave. The risk is a photo that shows ANOTHER product
// (a store re-using one picture, a single can on a six-pack's page), so a read
// is accepted only when every check passes, and anything doubtful goes to a
// review list instead of the catalog:
//   1. one barcode across the item's photos, read at least twice — or
//      confirmed by check 4 or 5. A misread can pass the check digit, and
//      comes back NEXT TO the real barcode from another line across the same
//      bars (12-19: ΤΟΠ 1281126210002 beside the printed 5201106210002); of
//      two numbers, the one check 4 or 5 confirms is taken, else held;
//   2. the photo carrying it is on no other item of the store (same bytes);
//   3. the barcode was read for no other item of the store;
//   4. it agrees with the barcode we had deduced for the item, if any;
//   5. other stores selling that barcode name the same size, flavour and
//      brand; with no other store to compare, a multipack is held back (its
//      photo may show one unit's barcode);
//   6. with nothing from 4 or 5, some store has given us a barcode of the same
//      maker (first 7 digits). Two reads are not enough: a small barcode is
//      misread the SAME way every time, in its left half (12-23, seen on the
//      packs: DROLIO 5208046040881 read 3 times as 4209006040881; printed
//      stripes and lines of text read as barcodes too). That gives a maker
//      nobody has. All 6 wrong codes found that day fail this check; 30 of 30
//      random codes that pass it were right. A held one comes back by itself
//      once a store gives us a barcode of that maker.
// Pure: src/scripts/sklavenitis-photo-barcodes.mjs reads and writes.
import { agreedGtin, isUniversalGtin } from './gtin.ts';
import { sameSizeByName } from './packaging.ts';
import { mentionsWord } from './gtin-fold.ts';
import { variantConflict } from './offer-similarity.ts';

export type PhotoItem = {
  code: string;
  name: string;
  // Every photo fetched for the item: its fingerprint, the barcodes read in
  // it and how many reads found each (absent = 1).
  photos: { sha1: string; codes: string[]; hits?: Record<string, number> }[];
};
export type AcceptedPhotoBarcode = { code: string; name: string; barcode: string };
export type HeldPhotoBarcode = { code: string; name: string; barcodes: string[]; reason: string };

// «6x400γρ», «2+1 δώρο», «4 τεμ.»: a pack of several units.
const MULTIPACK_RE = /(?<![\d.,])(?:[2-9]|[1-9]\d)\s*[x×χ*]\s*\d|\d\s*\+\s*\d|(?<![\d.,])(?:[2-9]|[1-9]\d)\s*(?:τεμ|τμχ)/i;
export function looksMultipack(name: string): boolean {
  return MULTIPACK_RE.test(name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
}

// A word typed in Latin capitals that all have a Greek twin («NOYNOY» on Wolt
// for «ΝΟΥΝΟΥ») is read as the Greek word, for the brand check only.
const TWIN: Record<string, string> = {
  A: 'Α', B: 'Β', E: 'Ε', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', X: 'Χ', Y: 'Υ', Z: 'Ζ',
};
const greekTwins = (s: string) => s.replace(/\b[ABEHIKMNOPTXYZ]{2,}\b/g, (w) => [...w].map((c) => TWIN[c]).join(''));
// And a Latin word with a Greek capital typed in («ΒLUE DRAGON», Greek Β) as Latin.
const LATIN_OF = Object.fromEntries(Object.entries(TWIN).map(([l, g]) => [g, l]));
const latinTwins = (s: string) => s.replace(/[\p{L}]+/gu, (w) => (/[A-Za-z]/.test(w) && /[Α-Ω]/.test(w) ? [...w].map((c) => LATIN_OF[c] ?? c).join('') : w));

/** The maker's number: the first 7 of 13 digits. An 8-digit code has none we can tell. */
export function makerOf(barcode: string): string | null {
  return barcode.length === 12 || barcode.length === 13 ? barcode.padStart(13, '0').slice(0, 7) : null;
}

/** The other store's name for the barcode tells the same product: size, flavour, brand. */
export function otherNameAgrees(name: string, other: string): boolean {
  if (!sameSizeByName(name, other) || variantConflict(name, other)) return false;
  const [a, b] = [greekTwins(latinTwins(name)), greekTwins(latinTwins(other))];
  const [c, d] = [latinTwins(name), latinTwins(other)];
  return mentionsWord(name, other) || mentionsWord(other, name) || mentionsWord(a, b) || mentionsWord(b, a)
    || mentionsWord(c, d) || mentionsWord(d, c);
}

export function decidePhotoBarcodes(input: {
  items: PhotoItem[];
  // barcode → other stores' names for it (proven listings only, not this store's).
  othersOf: Map<string, string[]>;
  // item code → barcodes deduced for it earlier (item_barcodes source 'inferred').
  deducedOf: Map<string, Set<string>>;
  // makerOf() of every barcode a store gave us itself (not photos, not deductions).
  knownMakers: Set<string>;
}): { accepted: AcceptedPhotoBarcode[]; held: HeldPhotoBarcode[] } {
  const codesOf = new Map<string, string[]>();
  const photoOwners = new Map<string, Set<string>>();
  for (const it of input.items) {
    codesOf.set(it.code, [...new Set(it.photos.flatMap((p) => p.codes).filter(isUniversalGtin))]);
    for (const p of it.photos) photoOwners.set(p.sha1, (photoOwners.get(p.sha1) ?? new Set<string>()).add(it.code));
  }
  const barcodeOwners = new Map<string, Set<string>>();
  for (const [code, codes] of codesOf) {
    for (const b of codes) barcodeOwners.set(b, (barcodeOwners.get(b) ?? new Set<string>()).add(code));
  }

  const accepted: AcceptedPhotoBarcode[] = [];
  const held: HeldPhotoBarcode[] = [];
  for (const it of input.items) {
    const codes = codesOf.get(it.code) ?? [];
    if (codes.length === 0) continue;
    const hold = (reason: string) => held.push({ code: it.code, name: it.name, barcodes: codes, reason });
    // Deduced from another store's item, which may write more zeros before the number
    // than the pack does («0000054492387» for 54492387).
    const deduced = new Set([...(input.deducedOf.get(it.code) ?? [])].map(agreedGtin));
    const isDeduced = (b: string) => deduced.has(agreedGtin(b));
    const confirmed = (b: string) => isDeduced(b) || (input.othersOf.get(b) ?? []).some((o) => otherNameAgrees(it.name, o));
    let barcode = codes[0];
    if (codes.length > 1) {
      const sure = codes.filter(confirmed);
      if (sure.length !== 1) { hold('several barcodes in its photos'); continue; }
      barcode = sure[0];
    }
    const sharedPhoto = it.photos
      .filter((p) => p.codes.includes(barcode))
      .flatMap((p) => [...(photoOwners.get(p.sha1) ?? [])])
      .filter((c) => c !== it.code);
    if (sharedPhoto.length) { hold(`same photo as item ${[...new Set(sharedPhoto)].join(', ')}`); continue; }
    const sameBarcode = [...(barcodeOwners.get(barcode) ?? [])].filter((c) => c !== it.code);
    if (sameBarcode.length) { hold(`same barcode read for item ${sameBarcode.join(', ')}`); continue; }
    if (deduced.size && !isDeduced(barcode)) { hold(`deduced ${[...deduced].join(', ')} earlier`); continue; }
    const others = input.othersOf.get(barcode) ?? [];
    const clash = others.find((o) => !sameSizeByName(it.name, o));
    if (clash) { hold(`other store names another size: «${clash}»`); continue; }
    const agrees = others.some((o) => otherNameAgrees(it.name, o));
    if (others.length && !agrees) { hold(`no other store's name agrees: «${others[0]}»`); continue; }
    if (!others.length && !isDeduced(barcode) && !input.knownMakers.has(makerOf(barcode) ?? '')) { hold('no store has a barcode of this maker'); continue; }
    if (!others.length && looksMultipack(it.name)) { hold('multipack, no other store to compare'); continue; }
    const reads = it.photos.reduce((n, p) => n + (p.codes.includes(barcode) ? (p.hits?.[barcode] ?? 1) : 0), 0);
    if (reads < 2 && !agrees && !isDeduced(barcode)) { hold('read only once, nothing to confirm it'); continue; }
    accepted.push({ code: it.code, name: it.name, barcode });
  }
  return { accepted, held };
}
