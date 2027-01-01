// «Is it cheap for what it is?» An offer's place among its own kind by what a kilo, a
// litre, a wash or a piece costs: 0 = the cheapest, 1 = the dearest. For the order of
// the lists (lib/hotness).
//
// A «−54 %» on dishwasher tablets at 0,45 € each stood above a pack at 0,24 €, and
// smoked graviera at 17,82 €/κιλό above every plain one. Of eight shoppers asked about
// 292 offers without knowing where they came from (2027-01-01), being cheap per kilo
// moved the answer more than the discount did.
//
// Its kind is the shelf it stands on, counted in the same unit; on a shelf with few
// prices nothing is said. Pure and strip-safe: the nightly script loads it.
import type { UnitPrice } from './pack-info.ts';

export type UnitRankRow = { id: string; shelf: string | null; unit: UnitPrice | null };

const ENOUGH = 12;
const family = (per: string) => (per === 'κιλό' || per === 'λίτρο' ? 'kl' : per);

export function unitRanks(rows: UnitRankRow[]): Map<string, number> {
  const kinds = new Map<string, { id: string; value: number }[]>();
  for (const r of rows) {
    if (!r.shelf || !r.unit || !(r.unit.value > 0)) continue;
    const key = `${r.shelf}|${family(r.unit.per)}`;
    const list = kinds.get(key) ?? [];
    list.push({ id: r.id, value: r.unit.value });
    kinds.set(key, list);
  }
  const out = new Map<string, number>();
  for (const list of kinds.values()) {
    if (list.length < ENOUGH) continue;
    list.sort((a, b) => a.value - b.value);
    for (let i = 0; i < list.length; ) {
      let end = i;
      while (end + 1 < list.length && list[end + 1].value === list[i].value) end++;
      // Equal prices share one place: the middle of theirs.
      for (let k = i; k <= end; k++) out.set(list[k].id, (i + end) / 2 / (list.length - 1));
      i = end + 1;
    }
  }
  return out;
}
