// How many items each aisle of a store had in its last catalogue run, kept in
// scraper_state («aisles.<chain>»), so that a run notices an aisle that stopped
// coming in. The rules are in lib/aisle-watch, the message to the owner in lib/alarm.
import { countAisles, missingLine, suspects, watchAisles, watchedAisle } from '../../lib/aisle-watch.ts';
import { aisleText } from './item-aisles.mjs';

const parse = (text) => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };

/**
 * One line for the run's warnings per missing aisle; remembers today's counts.
 * `items` as for recordItemAisles, the WHOLE catalogue of one store. Call it
 * before recordItemAisles: it asks which aisle the items had until now.
 */
export async function checkAisles(prisma, chain, items, today) {
  const here = new Map();
  for (const it of items) if (it?.chainItemcode) here.set(String(it.chainItemcode), aisleText(it));
  const now = countAisles(here.values());
  if (now.size === 0) return []; // this store gives no aisles
  const key = `aisles.${chain}`;
  const before = parse((await prisma.scraperState.findUnique({ where: { key } }))?.value);

  const moved = new Map();
  const lost = new Set(suspects(before, now));
  if (lost.size > 0) {
    const known = await prisma.$queryRawUnsafe(
      `SELECT chain_itemcode AS code, aisle FROM chain_product_mappings WHERE supermarket = $1 AND aisle IS NOT NULL`, chain);
    for (const k of known) {
      const was = watchedAisle(k.aisle);
      const is = here.get(String(k.code));
      if (lost.has(was) && is && watchedAisle(is) !== was) moved.set(was, (moved.get(was) ?? 0) + 1);
    }
  }

  const { missing, memory } = watchAisles(before, now, moved, today);
  const value = JSON.stringify(memory);
  const note = missing.length ? `${missing.length} missing` : null;
  await prisma.scraperState.upsert({ where: { key }, update: { value, note }, create: { key, value, note } });
  return missing.map(missingLine);
}
