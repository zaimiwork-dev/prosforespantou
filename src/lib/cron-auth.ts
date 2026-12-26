// Who may call the machine-only routes (Vercel cron, GitHub Actions, the
// Σκλαβενίτης PC task): Authorization: Bearer ${CRON_SECRET}.
//
// Without the variable (a preview deployment, a typo in its name) the answer is
// no. Comparing with `Bearer ${process.env.CRON_SECRET}` said yes to anybody who
// sent the words «Bearer undefined».
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s: string) => createHash('sha256').update(s).digest();

export function isCronCaller(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`));
}
