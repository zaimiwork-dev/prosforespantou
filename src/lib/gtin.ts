// Universal barcodes only (owner 2026-12-06: «we need the universal
// barcodes/gtin»). A GTIN printed by the maker names the same product in every
// store. An in-store code does not: GS1 leaves prefixes 20–29 (and UPC 2/4/5,
// EAN-8 0/2) to each retailer for loose produce, the deli counter and anything
// sold by weight, with the weight or price folded into the digits. Linking
// stores on those joined Γαλαξίας's «ΟΛΥΜΠΟΣ ΧΑΛΒΑΣ ΚΑΚΑΟ» to My Market's
// «Creta Farms Χοιρινή Ωμοπλάτη» (both 2101368000000) — so a code that is not
// a universal GTIN never links two stores and is never asked of a store.

function checkDigitOk(code: string): boolean {
  const digits = [...code].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// One number, several spellings: Μασούτης and Wolt fill an EAN-8 with zeros up
// to 13 digits, an American barcode comes with 12 or 13. On 2026-12-25 158 of
// our 385 EAN-8 numbers stood in both spellings, and code that compared the text
// took them for two products. So codes are compared in ONE spelling: 8 digits
// for an 8-digit number, 13 for the rest, 14 only with a real leading digit.
// What no store writes as a barcode (letters, other lengths, a row of zeros)
// comes back as it is. normalizeBarcode (scripts/lib/ingest-offers) is another
// thing: it decides what is STORED, and that text is part of a unique key.
export function agreedGtin(raw: string): string {
  if (!/^(?:\d{8}|\d{12,14})$/.test(raw)) return raw;
  const number = raw.replace(/^0+/, '');
  if (number.length < 8) return raw;
  return number.length === 8 ? number : number.padStart(13, '0');
}

// Every spelling a maker's barcode may be stored in, the one asked for first.
// A store's private code has only its own: nothing else may be found by it.
export function gtinForms(raw: string): string[] {
  if (!isUniversalGtin(raw)) return [raw];
  const number = agreedGtin(raw.trim()).replace(/^0+/, '');
  const lengths = [8, 13, 12, 14].filter((n) => n >= number.length);
  return [...new Set([raw, ...lengths.map((n) => number.padStart(n, '0'))])];
}

export function isUniversalGtin(raw: unknown): boolean {
  const read = String(raw ?? '').trim();
  if (!/^(?:\d{8}|\d{12,14})$/.test(read) || !checkDigitOk(read)) return false;
  // The number decides, not its spelling: «0000021011337» is the private code
  // 21011337 (2026-12-25). A carton's 14 digits hold the number it packs.
  const code = agreedGtin(read);
  const number = code.length === 14 ? agreedGtin(code.slice(1)) : code;
  // A placeholder, not a barcode: «0000000000000» passes the check digit and
  // sat on a Μασούτης watermelon record (2026-12-07). The shortest real code is
  // an EAN-8, so fewer than 8 digits after the leading zeros is never one.
  if (number.replace(/^0+/, '').length < 8) return false;
  return number.length === 8
    ? !/^[02]/.test(number) // EAN-8 0/2: restricted circulation
    : !/^(2|0[245]|98|99)/.test(number); // in-store, UPC 2 weight / 4 in-store / 5 coupon, coupons/receipts
}

/** A whole barcode, a store's own included: 8, 12, 13 or 14 digits whose last one checks the rest. */
export function isWholeBarcode(raw: unknown): boolean {
  const code = String(raw ?? '').trim();
  return /^(\d{8}|\d{12,14})$/.test(code) && code.replace(/^0+/, '').length >= 7 && checkDigitOk(code);
}

/** The short American code (UPC-E) in full: it is a 12-digit one with its run of zeros left out. */
export function expandUpcE(raw: unknown): string | null {
  const m = /^([01])(\d)(\d)(\d)(\d)(\d)(\d)(\d)$/.exec(String(raw ?? '').trim());
  if (!m) return null;
  const [, n, a, b, c, d, e, f, check] = m;
  const body = f <= '2' ? `${a}${b}${f}0000${c}${d}${e}`
    : f === '3' ? `${a}${b}${c}00000${d}${e}`
    : f === '4' ? `${a}${b}${c}${d}00000${e}`
    : `${a}${b}${c}${d}${e}0000${f}`;
  const full = `${n}${body}${check}`;
  return checkDigitOk(full) ? full : null;
}
