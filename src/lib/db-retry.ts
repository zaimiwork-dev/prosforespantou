// «No connection was free»: Supabase's pooler, or the login to it, gave up
// before the statement was sent. Nothing ran, so asking again is always safe,
// writes included. Between 12-17 and 12-22 these two messages ended every import
// that died on the database; the scripts' older withDbRetry knows neither.
const WAITED = /ECHECKOUTTIMEOUT|unable to check out connection|authentication did not complete/i;
// Turned away at the door, at once: the pooler had its 200 callers (2027-01-01).
const FULL = /EMAXCONN|max client connections reached/i;

const says = (pattern: RegExp, e: unknown): boolean => pattern.test(e instanceof Error ? e.message : String(e));
export const isNoConnection = (e: unknown): boolean => says(WAITED, e) || says(FULL, e);
const isFull = (e: unknown): boolean => says(FULL, e);

// Each failed attempt already waited 15 s at the pooler: ~4 minutes in all.
const DELAYS = [5_000, 10_000, 20_000, 40_000, 60_000];
// A page must answer or fail within seconds: two more tries, and only when it was turned away at once.
const PAGE_DELAYS = [300, 900];

export async function retryNoConnection<T>(
  label: string,
  fn: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
  page = false,
): Promise<T> {
  const [delays, again] = page ? [PAGE_DELAYS, isFull] : [DELAYS, isNoConnection];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!again(e) || attempt >= delays.length) throw e;
      console.log(`   ⏳ no database connection free (${label}), retry ${attempt + 1} in ${delays[attempt] / 1000}s`);
      await wait(delays[attempt]);
    }
  }
}
