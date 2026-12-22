// Which offers «Διάλεξε προϊόν» shows for a line the shopper typed («γάλα»).
// Pure, so it is tested without React Native (pick-choices.test.ts).
import { packsForAmount } from '@shared/written-amount';
import type { DealCard } from '@/lib/api';
import { dedupeCards } from '@/lib/lists';

// Enough to choose from, few enough to read (owner 2026-12-09: the list must
// not have so much on it that it confuses people).
export const MAX_CHOICES = 10;

/**
 * In the search's own order (best match first). Sorting by €/κιλό put nuggets
 * first for «κοτόπουλο φιλέτο», ready meals for «κιμά» and μελομακάρονα for
 * «μακαρόνια» (persona round 7, Σοφία). `exact` = the server found full
 * matches (`strong`), so the sheet can say honestly when it did not.
 */
export function pickChoices(deals: DealCard[], strong: number | undefined): { deals: DealCard[]; exact: boolean } {
  // Only the full matches when there are any: the also-found after them put dog
  // snacks under «μοσχάρι» and laundry powder under «απορρυπαντικό πιάτων»
  // (round 7, Κώστας, Ελένη, Νίκος). With none, only the closest one's aisle.
  const exact = typeof strong === 'number' && strong > 0;
  const aisle = deals[0]?.category;
  const pool = exact ? deals.slice(0, strong) : deals.filter((d) => d.category === aisle);
  return { deals: dedupeCards(pool).slice(0, MAX_CHOICES), exact };
}

// «γάλα x3», «3x γάλα», «γάλα ×3», «3 γάλατα», «αυγά 2 τεμ»: the count goes to
// the quantity and out of the search (Γιώργος, round 7: his «x3» became 1, and
// «x3» as a search word matches nothing). «2 λίτρα γάλα» / «1,5lt» are sizes,
// not counts, and stay in the search (how many packs that is: quantityFor).
const UNIT_AFTER = /^(?:λ|λτ|λιτ|λιτρ[α-ω]*|lt?|ltr|ml|μλ|κ|κιλ[α-ω]*|kg|γρ|γραμ[α-ω]*|gr?|g)\.?$/;
const plain = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// «δύο γάλατα» (not «ένα»: that is what a line means anyway).
const COUNT_WORD: Record<string, number> = { δυο: 2, τρια: 3, τρεις: 3, τεσσερα: 4, τεσσερις: 4, πεντε: 5, εξι: 6 };
export function noteQuery(text: string): { query: string; quantity: number | null } {
  let quantity: number | null = null;
  let q = ` ${text.trim()} `;
  const take = (re: RegExp) => {
    const m = q.match(re);
    if (!m) return false;
    quantity = Number(m[1]);
    q = q.replace(re, ' ');
    return true;
  };
  take(/\s[x×χ]\s?(\d{1,2})(?=\s)/i) ||
    take(/\s(\d{1,2})\s?[x×χ](?=\s)/i) ||
    take(/\s(\d{1,2})\s?(?:τεμ\.?|τεμάχια|τμχ|κομμάτια)(?=\s)/i) ||
    ((): boolean => {
      // A leading bare count («3 γάλατα», «δύο γάλατα»), unless a unit follows («2 λίτρα»).
      const m = q.match(/^\s(\S+)\s+(\S+)/);
      const count = m && (/^\d{1,2}$/.test(m[1]) ? Number(m[1]) : COUNT_WORD[plain(m[1])]);
      if (!m || !count || UNIT_AFTER.test(plain(m[2]))) return false;
      quantity = count;
      q = q.replace(/^\s\S+\s+/, ' ');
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
