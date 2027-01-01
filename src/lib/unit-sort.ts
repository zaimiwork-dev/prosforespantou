// «Φθηνότερο ανά κιλό» on the offers tab (persona round 6, Κώστας: «Θέλω ανά
// κιλό, όχι ανά πακέτο» — under «Τιμή» the 90 g fish packs came first). The
// tab pages from the server, so the order is decided over the whole filtered
// set, by the same rule as the app's search sort (search-model.ts sortDeals):
//   - the unit most rows share wins (κιλό and λίτρο are one family; ρολό,
//     μεζούρα, τεμ. and 100 τεμ. are each their own), cheapest first;
//   - the other units follow, the commoner first, each cheapest first too (baby care:
//     after the nappies 3,32 €/λίτρο, 1,19 €/100 τεμ., 1,11, 3,62 … persona test r10);
//   - rows with no unit price come last, in the given order;
//   - pet food goes after the rest unless it is most of the set (round 4:
//     «μοσχαρι» by €/κιλό put dog food first).
// PURE: no Next.js, no Prisma.
import type { UnitPrice } from './pack-info.ts';

export type UnitRow = { id: string; unit: UnitPrice | null; category: string | null };

const PETS = 'Είδη Κατοικιδίων';
const family = (per: string) => (per === 'κιλό' || per === 'λίτρο' ? 'kl' : per);

/** The ids of `rows`, cheapest per unit first. Stable: ties keep the given order. */
export function orderByUnit(rows: UnitRow[]): string[] {
  const usable = (r: UnitRow) => r.unit != null && Number.isFinite(r.unit.value) && r.unit.value > 0;
  const counts = new Map<string, number>();
  for (const r of rows) if (usable(r)) counts.set(family(r.unit!.per), (counts.get(family(r.unit!.per)) ?? 0) + 1);
  const place = new Map([...counts.entries()].sort((a, b) => b[1] - a[1]).map(([per], i) => [per, i]));
  const pets = rows.filter((r) => r.category === PETS).length;
  const petLast = pets > 0 && pets < rows.length / 2;

  const keyed = rows.map((r, i) => ({
    id: r.id,
    i,
    pet: petLast && r.category === PETS ? 1 : 0,
    unit: usable(r) ? place.get(family(r.unit!.per))! : place.size,
    k: usable(r) ? r.unit!.value : 0,
  }));
  keyed.sort((a, b) => {
    if (a.pet !== b.pet) return a.pet - b.pet;
    return a.unit - b.unit || a.k - b.k || a.i - b.i;
  });
  return keyed.map((k) => k.id);
}
