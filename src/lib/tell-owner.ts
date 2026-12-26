// Tells the owner what is new among the troubles (rules: lib/alarm) and remembers
// it in scraper_state, so that nothing is told twice. Used by scripts/alarm.mjs
// and by api/cron/dispatch, each for the groups it has looked at.
import { ownerMail, whatIsNew, type Known, type OwnerMail, type Trouble } from './alarm.ts';
import { sendOwnerMail } from './email.ts';

const KEY = 'alarm';

type Store = {
  scraperState: {
    findUnique(args: { where: { key: string } }): Promise<{ value: string } | null>;
    upsert(args: { where: { key: string }; update: { value: string }; create: { key: string; value: string } }): Promise<unknown>;
  };
};

/** `error` only when there was something to tell and it could not be sent. */
export async function tellOwner(db: Store, troubles: Trouble[], looked: string[], now: Date, dryRun = false): Promise<{ mail: OwnerMail | null; error?: string }> {
  const saved = (await db.scraperState.findUnique({ where: { key: KEY } }))?.value;
  let before: Known = {};
  try { before = saved ? JSON.parse(saved) : {}; } catch { /* unreadable: everything is news again */ }
  const news = whatIsNew(before, troubles, looked, now);
  const mail = ownerMail(news);
  if (dryRun) return { mail };
  const sent: { ok: boolean; error?: string } = mail ? await sendOwnerMail(mail) : { ok: true };
  const value = JSON.stringify(sent.ok ? news.known : news.untold);
  if (value !== saved) await db.scraperState.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  return sent.ok ? { mail } : { mail, error: sent.error ?? 'not sent' };
}
