// «No connection was free»: Supabase's pooler, or the login to it, gave up
// before the statement was sent. Nothing ran, so asking again is always safe,
// writes included. Between 12-17 and 12-22 these two messages ended every import
// that died on the database; the scripts' older withDbRetry knows neither.
const NO_CONNECTION = /ECHECKOUTTIMEOUT|unable to check out connection|authentication did not complete/i;

export const isNoConnection = (e: unknown): boolean => NO_CONNECTION.test(e instanceof Error ? e.message : String(e));

// Each failed attempt already waited 15 s at the pooler: ~4 minutes in all.
const DELAYS = [5_000, 10_000, 20_000, 40_000, 60_000];

export async function retryNoConnection<T>(
  label: string,
  fn: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isNoConnection(e) || attempt >= DELAYS.length) throw e;
      console.log(`   ⏳ no database connection free (${label}), retry ${attempt + 1} in ${DELAYS[attempt] / 1000}s`);
      await wait(DELAYS[attempt]);
    }
  }
}
