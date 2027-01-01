// A Vercel server goes to sleep right after its answer, and with it the timer that closes
// the database connections nobody uses: it would keep them while it sleeps, and others find no
// free one. So after its last question a server stays awake until its idle connections are
// closed. The same as attachDatabasePool of @vercel/functions.
import type { Pool } from 'pg';

type Vercel = { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined };
const vercel = () => (globalThis as Record<symbol, Vercel | undefined>)[Symbol.for('@vercel/request-context')]?.get?.();

export function closeBeforeSleep(pool: Pool, idleMs: number): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rest = () => {};
  pool.on('release', () => {
    const request = vercel();
    if (!request?.waitUntil) return;
    clearTimeout(timer);
    rest();
    request.waitUntil(new Promise<void>((resolve) => {
      rest = resolve;
      timer = setTimeout(resolve, idleMs + 100);
    }));
  });
}
