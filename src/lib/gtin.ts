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

export function isUniversalGtin(raw: unknown): boolean {
  const code = String(raw ?? '').trim();
  if (!/^\d+$/.test(code) || !checkDigitOk(code)) return false;
  // A placeholder, not a barcode: «0000000000000» passes the check digit and
  // sat on a Μασούτης watermelon record (2026-12-07). The shortest real code is
  // an EAN-8, so fewer than 8 digits after the leading zeros is never one.
  if (code.replace(/^0+/, '').length < 8) return false;
  switch (code.length) {
    case 8: return !/^[02]/.test(code); // EAN-8 0/2: restricted circulation
    case 12: return !/^[245]/.test(code); // UPC-A 2 weight, 4 in-store, 5 coupon
    case 13: return !/^(2|0[245]|98|99)/.test(code); // in-store, padded UPC 2/4/5, coupons/receipts
    case 14: return code[0] !== '0' || isUniversalGtin(code.slice(1));
    default: return false;
  }
}
