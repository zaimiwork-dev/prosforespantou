// Strict duplicate key for canonical Product records (2026-12-13, browse-list
// duplicates). Two records with the same key state the SAME wording and the
// same net size, so they are one shop item filed twice. Deliberately strict:
// every digit stays in the name (Sanilac 1/2/3, «0% λιπαρά» vs «2% λιπαρά»,
// Almiron 1+/2+ are different products), store-brand prefixes are NOT stripped
// (stripping them added 0 groups on 2026-12-13, so it buys nothing).
import { netQuantity } from './pack-info.ts';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ');

/** Lowercase, accents removed, ς→σ, everything but letters/digits collapsed to single spaces. */
export function normalizeName(name: string | null | undefined): string {
  return fold(name ?? '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Departments where one product is sold by weight with no stated pack size. */
export const SIZELESS_OK_CATS: ReadonlySet<string> = new Set(['fresh']);

/** «750 g»-style net size of a record, from its name first, then unitInfo. */
export function netSizeToken(name: string | null | undefined, unitInfo?: string | null): string | null {
  const q = netQuantity(name) ?? netQuantity(unitInfo);
  return q ? `${Math.round(q.qty)}${q.per === 'κιλό' ? 'g' : 'ml'}` : null;
}

/**
 * The strict key, or null when the record cannot be keyed safely (no stated
 * size outside produce). Same key ⇒ same normalized name AND same net size.
 */
export function strictKey(p: { name: string; unitInfo?: string | null; browseCat?: string | null }): string | null {
  const size = netSizeToken(p.name, p.unitInfo);
  if (!size && !(p.browseCat && SIZELESS_OK_CATS.has(p.browseCat))) return null;
  const n = normalizeName(p.name);
  if (!n) return null;
  return `${n}|${size ?? 'nosize'}`;
}

/**
 * Retailer-restricted code, not an identity barcode: GS1 prefix 2 on a 13-digit
 * code is for loose produce / deli, with the weight or price folded into the
 * digits (Γαλαξίας «ΒΙΟΚΑΡΠΟΣ ΛΕΜΟΝΙΑ» 2969207000000 and 2106812000000 are the
 * same item). Never evidence that two records differ, never evidence they match.
 */
export function isStoreWeightCode(raw: string | null | undefined): boolean {
  return /^2\d{12}$/.test((raw ?? '').trim());
}

/**
 * Comparable form of an identity barcode: digits only, leading zeros dropped,
 * the check digit removed and, for a 14-digit GTIN, the packaging indicator
 * too — so 0000087157857 = 87157857 and 35201415207695 = 5201415207694.
 * null for blanks, non-digits, store weight codes and anything shorter than a
 * real code. The check digit is dropped on purpose: it carries no identity and
 * a mistyped one should not split a group.
 */
export function canonicalGtin(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!/^\d+$/.test(s) || isStoreWeightCode(s)) return null;
  const z = s.replace(/^0+/, '');
  if (z.length < 8 || z.length > 14) return null;
  return z.length === 14 ? z.slice(1, -1) : z.slice(0, -1);
}
