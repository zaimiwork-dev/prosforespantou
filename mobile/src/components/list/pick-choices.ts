// Which offers «Διάλεξε προϊόν» shows for a line the shopper typed («γάλα»).
// Pure, so it is tested without React Native (pick-choices.test.ts).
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
// not counts, and stay in the search.
const UNIT_AFTER = /^(?:λ|λτ|λιτ|λιτρ[α-ω]*|lt?|ltr|ml|μλ|κ|κιλ[α-ω]*|kg|γρ|γραμ[α-ω]*|gr?|g)\.?$/;
const plain = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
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
      // A leading bare count («3 γάλατα»), unless a unit follows («2 λίτρα»).
      const m = q.match(/^\s(\d{1,2})\s+(\S+)/);
      if (!m || UNIT_AFTER.test(plain(m[2]))) return false;
      quantity = Number(m[1]);
      q = q.replace(/^\s\d{1,2}\s+/, ' ');
      return true;
    })();
  const n = quantity as number | null;
  return { query: q.replace(/\s+/g, ' ').trim() || text.trim(), quantity: n && n > 0 && n <= 99 ? n : null };
}
