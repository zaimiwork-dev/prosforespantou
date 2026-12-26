// How many rows a day may add to click_events. Its two writers are open to
// everybody (actions/track-event) and the limit per address allows 6,000
// impressions a minute: at 640 bytes a row with its indexes (measured
// 2026-12-25) one stranger filled the free database, and with it stopped the
// night's imports, in about half an hour. Now a day adds about 20 MB at
// the most, and the alarm (lib/alarm, spaceTroubles) speaks before it is full.
//
// Clicks and searches have some room of their own: worth more than impressions.
import * as Sentry from '@sentry/nextjs';
import prisma from '@/lib/prisma';

export const IMPRESSIONS_UP_TO = 25_000;
export const EVENTS_UP_TO = 30_000;
const LOOK_EVERY = 60_000;

let known = { day: '', rows: 0, at: 0 };
let toldOn = '';

/** False when today is full: the caller drops the rows without an error. */
export async function eventRoom(rows: number, upTo: number): Promise<boolean> {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  if (known.day !== day || now - known.at > LOOK_EVERY) {
    const inTable = await prisma.clickEvent.count({ where: { createdAt: { gte: new Date(`${day}T00:00:00Z`) } }, take: EVENTS_UP_TO });
    known = { day, rows: inTable, at: now };
  }
  if (known.rows + rows > upTo) {
    if (toldOn !== day) {
      toldOn = day;
      Sentry.captureMessage(`click_events: today's room is used up (${known.rows} rows), the rest of the day is not counted`, 'warning');
    }
    return false;
  }
  known.rows += rows;
  return true;
}
