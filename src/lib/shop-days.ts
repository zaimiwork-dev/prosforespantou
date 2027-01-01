// Days the supermarkets are closed: every Sunday, and the holidays on which the law closes them.
// On New Year's Day «Λήγουν σύντομα» opened with offers that ended that same night, and nobody
// could buy one (persona test r11, Μιχάλης; the same every Sunday). Shops in tourist places may
// open: such an offer is only put after the ones that can still be bought everywhere, never hidden.
// Clean Monday and Whit Monday are left to each store, so they are not here. Pure.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });

/** How far Athens is ahead of UTC at that moment, in ms. */
function offset(at: number): number {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}

/** A number for each day in Greece: two moments of the same day give the same one. */
export const greekDay = (at: number): number => Math.floor((at + offset(at)) / DAY);

/** Orthodox Easter Sunday of a year, as a greekDay (Meeus, Julian calendar + 13 days until 2099). */
function easter(year: number): number {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  return Date.UTC(year, month - 1, ((d + e + 114) % 31) + 1) / DAY + 13;
}

const HOLIDAYS = new Set(['1-1', '1-6', '3-25', '5-1', '8-15', '10-28', '12-25', '12-26']);

/** Are the supermarkets closed on that day? */
export function shopsClosed(at: number): boolean {
  const day = greekDay(at);
  const date = new Date(day * DAY);
  if (date.getUTCDay() === 0) return true;
  return HOLIDAYS.has(`${date.getUTCMonth() + 1}-${date.getUTCDate()}`) || day === easter(date.getUTCFullYear()) + 1;
}
