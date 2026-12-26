// A whole aisle that stops coming in («ΑΒ > Βρεφικά»: ~270 items, missing for
// weeks before anyone noticed, 2026-12-23). The run looks healthy: 270 of 11,600
// items is nothing next to the whole store. So every catalogue run remembers how
// many items each aisle had, and says so when one comes back almost empty.
//
// A store that only renames or splits an aisle is not a loss: its items are still
// in the run, under another name. Pure; the reading and writing is in
// scripts/lib/aisle-memory.mjs, the message to the owner in lib/alarm.

/** What the last runs saw: aisle → its items, and since when it is missing. */
export type AisleMemory = Record<string, { items: number; missingSince?: string }>;
export type MissingAisle = { aisle: string; items: number; now: number; since: string };

/** Smaller aisles come and go by themselves. */
export const MIN_ITEMS = 30;
/** Fewer than this share of last time's items: the aisle was not read. */
const LOST_BELOW = 0.25;
/** At least this share of its items is in the run under another aisle: renamed. */
const MOVED_FROM = 0.5;
/** After this the store has really closed it (Christmas sweets in January). */
const FORGET_AFTER_DAYS = 21;

/** «Τρόφιμα > Ξηροί Καρποί > Φιστίκια» is watched as «Τρόφιμα > Ξηροί Καρποί». */
export const watchedAisle = (aisle: string): string => aisle.split(' > ').slice(0, 2).join(' > ');

/** How many items of this run each aisle has. */
export function countAisles(aisles: Iterable<string | null>): Map<string, number> {
  const n = new Map<string, number>();
  for (const a of aisles) if (a) n.set(watchedAisle(a), (n.get(watchedAisle(a)) ?? 0) + 1);
  return n;
}

/** The aisles that look lost, before asking where their items went. */
export const suspects = (before: AisleMemory, now: Map<string, number>): string[] =>
  Object.keys(before).filter((a) => before[a].items >= MIN_ITEMS && (now.get(a) ?? 0) < before[a].items * LOST_BELOW);

const days = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/**
 * `moved`: per suspect, how many of its known items are in this run under another
 * aisle. `today`: «2026-12-24». Returns the aisles missing now and what to remember.
 */
export function watchAisles(before: AisleMemory, now: Map<string, number>, moved: Map<string, number>, today: string): { missing: MissingAisle[]; memory: AisleMemory } {
  const memory: AisleMemory = {};
  for (const [aisle, items] of now) memory[aisle] = { items };
  const missing: MissingAisle[] = [];
  for (const aisle of suspects(before, now)) {
    const was = before[aisle];
    const since = was.missingSince ?? today;
    if ((moved.get(aisle) ?? 0) >= was.items * MOVED_FROM || days(since, today) > FORGET_AFTER_DAYS) continue;
    missing.push({ aisle, items: was.items, now: now.get(aisle) ?? 0, since });
    // Keep what it had, or tomorrow's empty aisle would look normal.
    memory[aisle] = { items: was.items, missingSince: since };
  }
  return { missing: missing.sort((a, b) => b.items - a.items), memory };
}

// The line a catalogue run writes in its warnings (ingest_runs), and back again.
const MARK = 'aisle missing';
export const missingLine = (m: MissingAisle): string => `${MARK}: «${m.aisle}» ${m.now} of ${m.items} items, since ${m.since}`;
const LINE = new RegExp(`^${MARK}: «(.+)» (\\d+) of (\\d+) items, since (\\d{4}-\\d{2}-\\d{2})$`);
export function readMissingLine(warning: string): MissingAisle | null {
  const m = LINE.exec(warning);
  return m ? { aisle: m[1], now: Number(m[2]), items: Number(m[3]), since: m[4] } : null;
}
