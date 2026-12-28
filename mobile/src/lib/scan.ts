// What the camera (app/scan.tsx) and the typed number make of a barcode. Pure.
import { expandUpcE, isUniversalGtin, isWholeBarcode } from '@shared/gtin';
import { netQuantity, sameNetSize } from '@shared/pack-info';

/** The kinds of barcode products carry; QR codes and the rest are not asked for. */
export const PRODUCT_CODES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

/** `raw`: Android sends the number a second time, unformatted. */
export type Read = { data: string; type: string; raw?: string };

/**
 * The product's number in what the camera read, or null. The short American code
 * is written out in full; it has 8 digits like a short European one, so the
 * camera's `type` decides. (An iPhone gives an American code 12 digits, an
 * Android phone 12 or 13: the server knows them as one.)
 */
export function codeOf({ data, raw, type }: Read): string | null {
  for (const text of [data, raw]) {
    const digits = String(text ?? '').trim();
    const code = type === 'upc_e' && digits.length === 8 ? expandUpcE(digits) : isWholeBarcode(digits) ? digits : null;
    if (code) return code;
  }
  return null;
}

/** The store's own label (cheese and meat that were weighed, its own brands), not the maker's barcode. */
export const isStoreCode = (code: string): boolean => isWholeBarcode(code) && !isUniversalGtin(code);

// Half of a long barcode can pass for a short one: a short one counts when it is
// seen twice.
const TWICE_WITHIN_MS = 2000;
/** After «Σκάναρε άλλο» the phone still points at the last product: it is not read again at once. */
export const SAME_AGAIN_AFTER_MS = 3000;

export type Reader = {
  /** What the camera sees now; the number when it is read, null otherwise. After that nothing until next(). */
  see: (read: Read, now: number) => string | null;
  /** «Σκάναρε άλλο». */
  next: (now: number) => void;
};

export function makeReader(): Reader {
  let done = false;
  let last: { code: string; until: number } | null = null;
  let short: { code: string; at: number } | null = null;
  return {
    see(read, now) {
      const code = done ? null : codeOf(read);
      if (!code) return null;
      if (last && last.code === code && now < last.until) return null;
      if (code.length === 8 || read.type === 'upc_e') {
        const seen = short && short.code === code && now - short.at <= TWICE_WITHIN_MS;
        short = { code, at: now };
        if (!seen) return null;
      }
      done = true;
      short = null;
      last = { code, until: Infinity };
      return code;
    },
    next(now) {
      done = false;
      short = null;
      if (last) last = { ...last, until: now + SAME_AGAIN_AFTER_MS };
    },
  };
}

export type Typed = { code: string } | { problem: string };

/** The number typed by hand, or what is wrong with it. */
export function typedCode(text: string): Typed {
  const digits = text.replace(/[\s.\-]/g, '');
  if (digits === '') return { problem: 'Γράψε τον αριθμό που είναι κάτω από τις γραμμές.' };
  if (!/^\d+$/.test(digits)) return { problem: 'Γράψε μόνο αριθμούς.' };
  if (isWholeBarcode(digits)) return { code: digits };
  // The first digit stands apart, left of the bars: 12 of the 13 were typed.
  if (digits.length === 12) return { problem: 'Λείπει ή είναι λάθος ένα ψηφίο. Το πρώτο είναι μόνο του, αριστερά από τις γραμμές.' };
  if (digits.length === 8 || (digits.length >= 13 && digits.length <= 14)) return { problem: 'Κάποιο ψηφίο είναι λάθος. Έλεγξέ τα ένα ένα.' };
  return { problem: `Έγραψες ${digits.length} ${digits.length === 1 ? 'ψηφίο' : 'ψηφία'}. Τα barcode έχουν 13, τα μικρά 8.` };
}

const flat = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N},.%]+/gu, '');

// «41.5g» in the name and «41,5g» beside it are one size, as are «200gr» and «200 γρ.».
const saysSize = (name: string, size: string) => netQuantity(name) !== null && netQuantity(size) !== null && sameNetSize(name, size);

/** The grey line under the name: the brand and the size, unless the name says them («COCA-COLA Αναψυκτικό 1lt»). */
export function besideName(name: string, brand: string | null, size: string | null): string {
  const said = flat(name);
  return [brand, size].filter((x): x is string => !!x && /[\p{L}\p{N}]/u.test(x) && !said.includes(flat(x)) && !saysSize(name, x)).join(' · ');
}
