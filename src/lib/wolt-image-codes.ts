// Store item code + barcode written in a Wolt picture link (2026-12-06, owner:
// «the only way this app works is if we have the barcodes»).
//
// Older Wolt pictures are named after the store's own item:
//   …/menu-images/<venue folder>/<uuid>_<store item code>_<GTIN-14>_<GTIN-13>.png
//   e.g. Μασούτης …/639b03123b75ae8b6fdeff22/687264a4-…_3864121_15201360528568_5201360528561.png
// The folder belongs to one store (which one is decided from the codes, not
// hard-coded: see folderChains). Newer pictures carry a bare object id and say
// nothing. Pure; src/scripts/barcodes-from-wolt-images.mjs reads and writes.

export type WoltImageCode = { folder: string; code: string; barcodes: string[] };

const RE = /\/menu-images\/([0-9a-f]{24})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_(\d{3,9})((?:_\d{8,14})+)\.[a-z]+(?:[?#].*)?$/i;

// A GTIN-14 with a leading 0 is the GTIN-13 itself; other GTIN-14s name a case
// (indicator digit 1–9) and are dropped — the case is not what a shopper buys.
function baseGtin(t: string): string | null {
  if (t.length === 14) return t[0] === '0' ? t.slice(1) : null;
  return t.length === 13 || t.length === 8 ? t : null;
}

export function parseWoltImage(url: string | null | undefined): WoltImageCode | null {
  const m = String(url ?? '').match(RE);
  if (!m) return null;
  const barcodes = [...new Set(m[3].split('_').filter(Boolean).map(baseGtin).filter((b): b is string => !!b))];
  if (!barcodes.length) return null;
  return { folder: m[1], code: m[2], barcodes };
}

/**
 * Which store each picture folder belongs to: the store whose catalog holds at
 * least `share` of the folder's codes (and at least `min` of them). A folder no
 * store clearly owns is left out.
 */
export function folderChains(
  parsed: WoltImageCode[],
  codesByChain: Map<string, Set<string>>,
  { share = 0.9, min = 5 }: { share?: number; min?: number } = {},
): Map<string, string> {
  const codesByFolder = new Map<string, Set<string>>();
  for (const p of parsed) {
    if (!codesByFolder.has(p.folder)) codesByFolder.set(p.folder, new Set());
    codesByFolder.get(p.folder)!.add(p.code);
  }
  const out = new Map<string, string>();
  for (const [folder, codes] of codesByFolder) {
    for (const [chain, known] of codesByChain) {
      let hit = 0;
      for (const c of codes) if (known.has(c)) hit++;
      if (hit >= min && hit / codes.size >= share) { out.set(folder, chain); break; }
    }
  }
  return out;
}
