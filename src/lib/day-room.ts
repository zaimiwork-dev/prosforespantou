// The tables that grow without an account (the app's phones, alerts, installs and reports, the
// site's emails) get so many new rows a day, whoever sends them: the free database is small.
// Clicks and searches have their own room (lib/event-room).
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';

const A_DAY = { appDevice: 20_000, appInstall: 20_000, productWatch: 20_000, priceReport: 2_000, subscriber: 2_000 };
type Table = keyof typeof A_DAY;
const LOOK_EVERY = 60_000;
const known = new Map<Table, { day: string; rows: number; at: number }>();
let told = '';

/** False when the day's rows are used up: answer «too many», write nothing. */
export async function dayRoom(table: Table): Promise<boolean> {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  let k = known.get(table);
  if (!k || k.day !== day || now - k.at > LOOK_EVERY) {
    const since = { gte: new Date(`${day}T00:00:00Z`) };
    const counted = prisma[table] as unknown as { count: (q: object) => Promise<number> };
    k = { day, rows: await counted.count({ where: table === 'appInstall' ? { firstSeenAt: since } : { createdAt: since }, take: A_DAY[table] }), at: now };
    known.set(table, k);
  }
  if (k.rows < A_DAY[table]) { k.rows++; return true; }
  if (told !== `${table} ${day}`) {
    told = `${table} ${day}`;
    Sentry.captureMessage(`${table}: today's ${A_DAY[table]} new rows are used up`, 'warning');
  }
  return false;
}
