// A leaflet that is only pictures has no words a program could read. Every one of
// Discount Markt was like that until 2026-12-22, and the next may be again. For
// those the job still lets Claude read the pages, once (the rules are in
// scripts/leaflet-reading-rules.md, the steps in scripts/dm-leaflet-backup.mjs).
//
// This file gives such a reading the shape lib/dm-leaflet-page gives a page, so
// the same days, names, codes, checks and photos follow. A reader can err: what it
// was not sure of is left out, unless the printed price per kilo proves the price.
//
// Pure: no database, no internet.
import { validBox } from './dm-leaflet-backup.mjs';
import { facingPage } from './dm-leaflet-items.mjs';
import { giftOf, priceFitsSize } from './dm-leaflet-page.mjs';
import { tidy } from './dm-words.mjs';

const fold = (s) => tidy(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');
const PER = { item: 'one', kg: 'kilo', portion: 'portion' };
const UNITS = { κιλο: 'kilo', λιτρο: 'litre', τεμαχιο: 'piece', μετρο: 'metre', μεζουρα: 'wash' };

/** «ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11» → the days as printedDays of lib/dm-leaflet-page gives them, or null. */
export function daysOf(text) {
  const t = fold(text);
  const days = [...t.matchAll(/(?:(κυριακη|δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο) )?(\d{1,2}\/\d{1,2})/g)].map(([, day = null, date]) => ({ day, date }));
  return days.length ? { range: days.length === 2 && /εωσ/.test(t), days } : null;
}

// «Η ΠΡΟΣΦΟΡΑ ΙΣΧΥΕΙ ΣΤΑ ΚΑΤΑΣΤΗΜΑΤΑ ΠΟΥ ΔΙΑΘΕΤΟΥΝ ΦΟΥΡΝΟ», «με την κάρτα»: not
// everybody gets this price. «ΘΕΛΕΙ ΜΟΝΟ ΖΕΣΤΑΜΑ» says nothing about the price.
const LIMITS = /ισχυ|καρτα|καταστημ|αγορα|κουπον/;
function conditionOf(note) {
  const t = fold(note);
  if (!LIMITS.test(t)) return null;
  const shops = t.match(/καταστηματα που διαθετουν .+$/)?.[0];
  return shops ? `τα ${shops}` : t;
}

/** { headers: [{ page, dates }], offers: [{ page, name, size, price, … }] } → one entry a page, as readPage gives. */
export function pagesOfReading({ headers = [], offers = [] }, count) {
  const own = new Map(headers.map((h) => [Number(h.page), daysOf(h.dates)]).filter(([, d]) => d));
  // What most pages print is the leaflet's own time.
  const said = [...own.values()].map((d) => JSON.stringify(d));
  const most = said.sort((a, b) => said.filter((x) => x === b).length - said.filter((x) => x === a).length)[0];
  return Array.from({ length: count }, (_, i) => {
    const page = i + 1;
    const left = [];
    const read = offers.filter((o) => Number(o.page) === page).flatMap((o, k) => {
      const all = [o.name, o.variants, o.size, o.note].filter(Boolean).join(' ');
      const per = UNITS[fold(o.perUnitOf ?? '')];
      const offer = {
        page,
        lines: [{ text: tidy([o.name, o.size].filter(Boolean).join(' ')), kind: false }, ...(o.variants ? [{ text: `• ${tidy(o.variants)}`, kind: true }] : [])],
        price: Number(o.price),
        per: PER[o.priceFor ?? 'item'] ?? null,
        label: o.priceFor ?? null,
        oldPrice: Number(o.oldPrice) > Number(o.price) ? Number(o.oldPrice) : null,
        unit: per && Number(o.perUnit) > 0 && o.priceFor !== 'kg' ? { per, value: Number(o.perUnit), of: null } : null,
        gift: giftOf(all),
        onlyIn: conditionOf(o.note),
        card: null,
        nameBox: [page, k],
        priceBox: null,
        photo: validBox(o.photo),
      };
      if (o.sure !== false || priceFitsSize(offer) === true) return [offer];
      left.push({ page, price: offer.price, why: 'the reader was not sure', seen: tidy(o.name) });
      return [];
    });
    return { offers: read, left, days: own.get(page) ?? own.get(facingPage(page, count)) ?? (most ? JSON.parse(most) : null), printed: read.length + left.length };
  });
}
