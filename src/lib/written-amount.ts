// Amounts as people write them on a shopping list: «μισό κιλό φέτα», «δύο
// λίτρα γάλα», «ένα τέταρτο ζαμπόν», «2 κιλά πατάτες» (tester's list,
// 2026-12-22: «μισό» as a search word matched nothing, so the line found 0
// offers; «2 λίτρα» with a 1-litre carton put one carton on the list).
// Pure, no imports: the search (lib/search-query) and the app's list use it.

const fold = (s: string) => s.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

const WORDS: Record<string, string> = {
  μισο: '0.5', ενα: '1', εναμισι: '1.5', εναμιση: '1.5', δυο: '2', δυομισι: '2.5', τρια: '3', τεσσερα: '4', πεντε: '5',
};
// «αυγά εξάδα», «νερά δωδεκάδα», «μια ντουζίνα αυγά»: a pack of so many (stores write «6άδα», «10τεμ»).
const PACK_OF: Record<string, string> = { τριαδα: '3', τετραδα: '4', εξαδα: '6', οκταδα: '8', δεκαδα: '10', δωδεκαδα: '12', ντουζινα: '12', εικοσαδα: '20', τριανταδα: '30' };
const PACK_WORD = new RegExp(`(^| )(${Object.keys(PACK_OF).join('|')})(?= |$)`, 'g');
const WORD_AMOUNT = new RegExp(`(^| )(${Object.keys(WORDS).join('|')}) (κιλο|κιλα|λιτρο|λιτρα)(?= |$)`, 'g');

/** Folded text (no accents, σ for ς) with written amounts as numbers: «μισο κιλο φετα» → «0.5 κιλο φετα». */
export function amountsAsNumbers(folded: string): string {
  return folded
    .replace(/(^| )μισοκιλο(?= |$)/g, (_m, sp) => `${sp}0.5 κιλο`)
    .replace(/(^| )(?:1\/2|½) ?(?:του )?(κιλο|λιτρο)υ?(?= |$)/g, (_m, sp, unit) => `${sp}0.5 ${unit}`)
    .replace(/(^| )(?:ενα )?τεταρτο(?: (?:του )?κιλου?)?(?= |$)/g, (_m, sp) => `${sp}250 g`)
    .replace(PACK_WORD, (_m, sp, word) => `${sp}${PACK_OF[word]} τεμ`)
    .replace(WORD_AMOUNT, (_m, sp, word, unit) => `${sp}${WORDS[word]} ${unit}`);
}

const AMOUNT = /(?:^| )(\d{1,2}(?:[.,]\d+)?) ?(λιτρ[α-ω]*|λιτ|λτ|lt|ltr|l|κιλ[α-ω]*|kg)\.?(?= |$)/g;

/** The one amount of kilos or litres in a list line, from 1 up: «2 λίτρα γάλα» → 2 λίτρο. */
export function writtenAmount(text: string): { value: number; per: 'κιλό' | 'λίτρο' } | null {
  const found = [...amountsAsNumbers(fold(text)).matchAll(AMOUNT)];
  if (found.length !== 1) return null;
  const value = Number(found[0][1].replace(',', '.'));
  return value >= 1 && value <= 30 ? { value, per: /^(λ|l)/.test(found[0][2]) ? 'λίτρο' : 'κιλό' } : null;
}

/**
 * How many of an offer make the amount written: «2 λίτρα» = 2 cartons of 1 lt,
 * 1 bottle of 2 lt. What one contains comes from its own price and €/κιλό, so
 * gifts and «Το κιλό» count too. null when it is not a whole number of packs
 * («2 λίτρα» in 1,5-litre bottles): then the shopper decides.
 */
export function packsForAmount(text: string, offer: { price: number; unit?: { value: number; per: string } | null }): number | null {
  const want = writtenAmount(text);
  if (!want || !offer.unit || offer.unit.per !== want.per || !(offer.unit.value > 0) || !(offer.price > 0)) return null;
  const packs = want.value / (offer.price / offer.unit.value);
  const whole = Math.round(packs);
  return whole >= 1 && whole <= 20 && Math.abs(packs - whole) <= 0.03 * whole ? whole : null;
}
