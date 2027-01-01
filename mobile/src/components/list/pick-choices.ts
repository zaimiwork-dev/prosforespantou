// Which offers «Διάλεξε προϊόν» shows for a line the shopper typed («γάλα»).
// Pure, so it is tested without React Native (pick-choices.test.ts).
import { packsForAmount } from '@shared/written-amount';
import type { DealCard, ProductRow } from '@/lib/api';
import { dedupeCards } from '@/lib/lists';

// Enough to choose from, few enough to read (owner 2026-12-09: the list must
// not have so much on it that it confuses people).
export const MAX_CHOICES = 10;

/**
 * In the search's own order (best match first). Sorting by €/κιλό put nuggets
 * first for «κοτόπουλο φιλέτο», ready meals for «κιμά» and μελομακάρονα for
 * «μακαρόνια» (persona round 7, Σοφία). `exact` = the server found full
 * matches (`strong`), so the sheet can say honestly when it did not. `more` =
 * the full matches after the first ten, shown on a tap: the cheapest nappies
 * were number 11 and nothing said there was more (Μαρία, 2026-12-31).
 */
export function pickChoices(deals: DealCard[], strong: number | undefined): { deals: DealCard[]; more: DealCard[]; exact: boolean } {
  // Only the full matches when there are any: the also-found after them put dog
  // snacks under «μοσχάρι» and laundry powder under «απορρυπαντικό πιάτων»
  // (round 7, Κώστας, Ελένη, Νίκος). With none, only the closest one's aisle.
  const exact = typeof strong === 'number' && strong > 0;
  const aisle = deals[0]?.category;
  const pool = exact ? deals.slice(0, strong) : deals.filter((d) => d.category === aisle);
  const cards = dedupeCards(pool);
  return { deals: cards.slice(0, MAX_CHOICES), more: exact ? cards.slice(MAX_CHOICES) : [], exact };
}

/** At least so many products at their regular price, however many offers there are. */
export const MIN_SHELF_CHOICES = 3;

/**
 * Products at a store's regular price, after the offers: most of what a family
 * writes down is not on offer today, and «κιμάς κοτόπουλο» stayed without a price
 * and out of the total (testers, 2026-12-31). Full matches only, none that an
 * offer above already shows, and only with a price and an item to open.
 */
export function pickShelf(products: ProductRow[], deals: DealCard[]): ProductRow[] {
  const shown = new Set(deals.map((d) => d.productId).filter(Boolean));
  const room = Math.max(MIN_SHELF_CHOICES, MAX_CHOICES - deals.length);
  return products
    .filter((p) => p.strong && p.price?.kind === 'shelf' && p.price.chain === p.item.chain && !shown.has(p.productId))
    .slice(0, room);
}

// «γάλα x3», «3x γάλα», «γάλα ×3», «3 γάλατα», «αυγά 2 τεμ»: the count goes to
// the quantity and out of the search (Γιώργος, round 7: his «x3» became 1, and
// «x3» as a search word matches nothing). «2 λίτρα γάλα» / «1,5lt» are sizes,
// not counts, and stay in the search (how many packs that is: quantityFor).
const UNIT_AFTER = /^(?:λ|λτ|λιτ|λιτρ[α-ω]*|lt?|ltr|ml|μλ|κ|κιλ[α-ω]*|kg|γρ|γραμ[α-ω]*|gr?|g)\.?$/;
const plain = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// «δύο γάλατα» (not «ένα»: that is what a line means anyway).
// «10 αυγά», «12 ρολά», «30 κάψουλες»: what one pack holds, not how many packs
// (Μαρία, 2026-12-31: ten packs of eggs). From four up; «2 αυγά» stays a count.
const COMES_IN_PACKS = /(?:^|\s)(?:αυγ|αβγ|ρολ[αό]|καψουλ|φακελ|φακακι|πανες|πανα(?=\s|$)|ταμπλετ|μεζουρ|πλυσεισ|σακουλ|χαρτομαντ|μωρομαντ|φιλτρ)/;
const PACK_FROM = 4;
// «πάνες 5», «μακαρόνια 6», «βρεφικό γάλα 2»: the number is the kind, not how many.
const NUMBERED = /(?:^|\s)(?:παν[εα]|μακαρον|σπαγγ|σπαγετ|κριθαρακ|βρεφικ|μωρ|μπεμπ|μπαταρι|βαφ|νουμ|νο|μεγεθ|γαλα [α-ω]+ηλικιας)/;
const COUNT_WORD: Record<string, number> = { δυο: 2, τρια: 3, τρεις: 3, τεσσερα: 4, τεσσερις: 4, πεντε: 5, εξι: 6 };
export function noteQuery(text: string): { query: string; quantity: number | null } {
  let quantity: number | null = null;
  let q = ` ${text.trim()} `;
  const inPacks = COMES_IN_PACKS.test(plain(q));
  const take = (re: RegExp, pieces = false) => {
    const m = q.match(re);
    if (!m || (pieces && inPacks && Number(m[1]) >= PACK_FROM)) return false;
    quantity = Number(m[1]);
    q = q.replace(re, ' ');
    return true;
  };
  take(/\s[x×χ]\s?(\d{1,2})(?=\s)/i) ||
    take(/\s(\d{1,2})\s?[x×χ](?=\s)/i) ||
    take(/\s(\d{1,2})\s?(?:τεμ\.?|τεμάχια|τμχ|κομμάτια)(?=\s)/i, true) ||
    ((): boolean => {
      // A leading bare count («3 γάλατα», «δύο γάλατα»), unless a unit follows («2 λίτρα»).
      const m = q.match(/^\s(\S+)\s+(\S+)/);
      const count = m && (/^\d{1,2}$/.test(m[1]) ? Number(m[1]) : COUNT_WORD[plain(m[1])]);
      if (!m || !count || UNIT_AFTER.test(plain(m[2]))) return false;
      if (inPacks && count >= PACK_FROM) {
        q = q.replace(/^\s\S+/, ` ${count}`); // «έξι αυγά» → «6 αυγά»
        return false;
      }
      quantity = count;
      q = q.replace(/^\s\S+\s+/, ' ');
      return true;
    })() ||
    ((): boolean => {
      // «γάλα 2»: two of them (persona test r10: it offered baby milk, «2ης ηλικίας»). Greek
      // words only: «pampers 5» is a size.
      const m = plain(q).match(/^\s([α-ω]+(?:\s[α-ω]+)?)\s([2-9])\s$/);
      if (!m || inPacks || NUMBERED.test(m[1])) return false;
      quantity = Number(m[2]);
      q = q.replace(/\s\d\s$/, ' ');
      return true;
    })();
  const n = quantity as number | null;
  return { query: q.replace(/\s+/g, ' ').trim() || text.trim(), quantity: n && n > 0 && n <= 99 ? n : null };
}

/**
 * How many pieces of this offer the line asks for: a count («x3», «3 γάλατα»), else
 * the amount in packs of this size («2 λίτρα γάλα» = 2 cartons of 1 lt); null =
 * it does not say, or it is not a whole number of packs.
 */
export function quantityFor(text: string, deal: Pick<DealCard, 'price' | 'unit'>): number | null {
  return noteQuery(text).quantity ?? packsForAmount(text, deal);
}
