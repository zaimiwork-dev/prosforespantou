// The dates a store prints are days in Greece. Shared by the importers.

/** Today in Athens, «2026-12-24». */
export function athensToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** A wall-clock time in Athens → Date, with the right offset for that day (+02:00 winter, +03:00 summer). */
export function athensTime(yyyy, mm, dd, h = 0, mi = 0, ss = 0) {
  const two = (n) => String(n).padStart(2, '0');
  const guess = new Date(`${yyyy}-${two(mm)}-${two(dd)}T${two(h)}:${two(mi)}:${two(ss)}Z`);
  const athens = new Date(guess.toLocaleString('en-US', { timeZone: 'Europe/Athens' }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (athens.getTime() - utc.getTime()));
}

const HALF_A_YEAR = 182 * 864e5;

/**
 * «ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11» → { validFrom, validUntil }: the start of
 * the first day and the end of the last one, as ISO instants. Leaflets print no
 * year: it is the one that puts the period nearest to `now` (on 28 December
 * «03/01 έως 16/01» is next year, on 2 January «14/12 έως 02/01» began last year).
 * Null when there are no two dates, or they run backwards (which over a new year
 * looks like most of a year).
 */
export function parseHeaderDates(text, now = new Date()) {
  const m = String(text ?? '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?[^0-9]+?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const [, d1, m1, y1, d2, m2, y2] = m;
  const fullYear = (y) => (y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : null);
  const overNewYear = Number(m2) < Number(m1) ? 1 : 0;
  const starting = (year) => ({
    from: athensTime(year, m1, d1),
    until: athensTime(fullYear(y2) ?? year + overNewYear, m2, d2, 23, 59, 59),
  });
  const printed = fullYear(y1) ?? (y2 ? fullYear(y2) - overNewYear : null);
  const thisYear = now.getUTCFullYear();
  let period = starting(printed ?? thisYear);
  if (!printed && period.from - now > HALF_A_YEAR) period = starting(thisYear - 1);
  else if (!printed && now - period.until > HALF_A_YEAR) period = starting(thisYear + 1);
  const { from, until } = period;
  if (Number.isNaN(from.getTime()) || Number.isNaN(until.getTime()) || until < from || until - from > HALF_A_YEAR) return null;
  return { validFrom: from.toISOString(), validUntil: until.toISOString() };
}
