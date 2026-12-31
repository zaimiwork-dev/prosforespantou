// Γαλαξίας cuts its names short: «GO ON PR.CRIP ΜΠΑΡ.PENU&CAR.50ΓΡ» (313 of its 2,842 live
// offers on 2026-12-31; persona test r9). Where the item is linked by its barcode, the
// product record often holds the same product written out: «Go On Μπάρα Πρωτεΐνης Peanut &
// Caramel 50γρ». The offer then shows that name, and is found by it.
//
// Only by barcode (the caller's job: a name link must not lend a name to a wrong item), only
// when nothing is lost: the record's name is whole, has small letters, and its size agrees.
import { netQuantity, sizeConflict } from '../../lib/pack-info.ts';

/** Stores that cut words in the names they publish. */
export const CUTS_NAMES = new Set(['galaxias']);

const UNIT = /^(?:ΓΡ|ΤΕΜ|ΤΜΧ|ML|GR|G|ΛΤ|LT|L|ΚΙΛ|KG|ΜΕΖ|CM|ΕΚ|MM|ΧΛΣ|CL|W|V|VOL|ΣΕΛ|ΦΥΛ|NO|ΝΟ|DR|ΑΠ|ST)\.$/iu;
/** Words ended by a dot that are not a unit: «ΜΠΑΡ.», «ΑΦΡ.». */
export const cutWords = (name) => (name.match(/\p{L}{1,9}\.(?=\p{L}|\s|&|$)/gu) ?? []).filter((w) => !UNIT.test(w)).length;

const has = (re, s) => re.test(s.normalize('NFD').replace(/[̀-ͯ]/g, ''));
const GIFT = /ΔΩΡ|\d\s*\+\s*\d/i;
// «Νο10.1», «No 7.77»: a shade or a number of pasta is another item.
const number = (s) => s.match(/(?:^|[^\p{L}])(?:no|νο|νo|nο)\.?\s?(\d+(?:[.,]\d+)*)/iu)?.[1].replace(',', '.') ?? null;
const latin = (s) => new Set((s.toLowerCase().match(/[a-z]{5,}(?![a-z.])/g) ?? []));

/** Said by the store's name and not by the record's: a gift, another number, other scents («BALSAM, CALENDULA» / «Honey Yogurt»). */
function loses(own, record) {
  if (has(GIFT, own) && !has(GIFT, record)) return true;
  const [n, m] = [number(own), number(record)];
  if (n && m && n !== m) return true;
  const [a, b] = [latin(own), latin(record)];
  const missing = [...a].filter((w) => !b.has(w)).length;
  const extra = [...b].filter((w) => !a.has(w)).length;
  return missing >= 2 && extra >= 2;
}

/** The name to show: the store's own, or the record's when the store's is cut and the record's is the same thing in full. */
export function readableName(own, record) {
  if (!record || cutWords(own) === 0) return own;
  if (cutWords(record) > 0 || !/\p{Ll}/u.test(record)) return own;
  if (sizeConflict(own, { name: record, unitInfo: null }).conflict) return own;
  const [a, b] = [netQuantity(own), netQuantity(record)];
  if (a && (!b || a.per !== b.per || Math.abs(a.qty - b.qty) > 0.02 * a.qty)) return own;
  return loses(own, record) ? own : record;
}
