// Calls a minute from one address to the lists the website reads through server actions. The
// numbers are at least those of the same lists in the app's API (lib/api/respond): many phones
// share the address of one mobile network. Counted per server (lib/rate-limit).
import { headers } from 'next/headers';
import { checkRateLimit } from '@/lib/rate-limit';

const A_MINUTE = { list: 300, offer: 240, pool: 300, blend: 120, shelves: 120, catalog: 120 };

/** What an action throws when its screen has a «could not load» of its own. Not an error of ours: sentry.server.config.js leaves it out. */
export const TOO_MANY_CALLS = 'Too many requests';

export async function tooManyCalls(what: keyof typeof A_MINUTE, part = ''): Promise<boolean> {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  return !checkRateLimit(`action:${what}${part}:${ip}`, A_MINUTE[what], 60_000);
}
