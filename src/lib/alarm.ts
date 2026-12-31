// The only message the owner gets about the machinery: a store whose offers are
// old, an app that does not answer, or something that will stop everything if it
// is left alone. (Owner, 2026-12-23: it has to run by itself.)
//
// One message when a trouble starts, one when it is over, a reminder every three
// days in between. What mends itself the next night is never told: most limits
// below are two missed nights, or the same finding two days in a row.
//
// Pure. scripts/alarm.mjs gathers the facts (GitHub, twice a day);
// api/cron/dispatch does it for GitHub itself (Vercel); lib/tell-owner sends.
import { SUPERMARKETS } from './constants.js';
import { SITE_CLOSED, type FeedHealth } from './pipeline-health.ts';
import type { MissingAisle } from './aisle-watch.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Two nights in a row without a good reading. */
const TWO_NIGHTS = 50 * HOUR;
/** The free database stops taking anything new at 500 MB. */
export const DB_LIMIT_MB = 500;
const DB_FULL_AT = 0.9;
/** Fewer than this share of a store's usual offers: the shopper sees an empty store. */
const FEW = 0.3;
const FEW_FROM = 40;
const KEY_WARNING = 14 * DAY;
const REMIND_EVERY = 3 * DAY;

export type Trouble = {
  /** The same for as long as it lasts: «offers:lidl:leaflet». Its group stands before the first colon. */
  id: string;
  /** Short enough for a phone's lock screen. */
  title: string;
  text: string;
  /** What the owner can do. */
  todo: string;
  /** Hours it must have lasted before it is worth a message. */
  wait?: number;
  /** The store is read, only not to the end of its list. */
  partly?: true;
};

const store = (id: string): string => SUPERMARKETS.find((s: { id: string; name: string }) => s.id === id)?.name ?? id;
const dayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', weekday: 'long', day: 'numeric', month: 'long' });
const onDay = (d: Date): string => dayFormat.format(d).replace(',', '');
const askClaude = (words: string): string => `Open Claude on the laptop and write: «${words}»`;

// ── What can be wrong ────────────────────────────────────────────────────────

/** Stores that were not read: their offers, and the regular prices of all they sell. */
export function feedTroubles(feeds: FeedHealth[], now: Date): Trouble[] {
  const out: Trouble[] = [];
  for (const { spec, status, lastOkAt, lastRun } of feeds) {
    // Wolt adds barcodes to products we already have; no shopper sees it stop.
    if (spec.source === 'wolt' || spec.source === 'baseline' || status === 'pending') continue;
    if (lastOkAt && now.getTime() - lastOkAt.getTime() <= Math.max(spec.maxAgeHours * HOUR, TWO_NIGHTS)) continue;
    const name = store(spec.chain);
    const when = lastOkAt ? `The last good reading was on ${onDay(lastOkAt)}.` : 'There has been no good reading yet.';
    const offers = spec.source !== 'catalog';
    const both = offers && feeds.some((f) => f.spec.chain === spec.chain && f.spec.source !== spec.source && (f.spec.source === 'web' || f.spec.source === 'leaflet'));
    const what = !offers ? 'regular prices' : spec.source === 'paper' ? 'printed-leaflet offers' : spec.source === 'shelf' ? 'offers marked on the shelf' : both && spec.source === 'leaflet' ? 'leaflet offers' : 'offers';
    const closed = feeds.some((f) => f.spec.chain === spec.chain && f.lastRun?.warnings.some((w) => w.startsWith(SITE_CLOSED)));
    const missing = offers ? 'ew offers are missing from the app.' : 'ew products are missing and some regular prices may have changed.';
    const id = `${offers ? 'offers' : 'prices'}:${spec.chain}:${spec.source}`;
    // Read last night as well, but not all of it: what it brought is in the app, and such
    // a read ends no offer. The words below would hide that the ended ones still show.
    if (!closed && lastRun && !lastRun.healthOk && lastRun.scrapedItems > 0 && now.getTime() - lastRun.finishedAt.getTime() <= spec.maxAgeHours * HOUR) {
      out.push({
        id,
        partly: true,
        title: offers ? `${name}: ended ${what} may still show` : `${name}: some ${what} are old`,
        text: `The store is read, but not to the end of its list. ${lastOkAt ? `The last full reading was on ${onDay(lastOkAt)}.` : 'There has been no full reading yet.'} ${offers ? 'Offers that are over may still be in the app, and some new ones may be missing.' : 'What was not read keeps its earlier price.'}`,
        todo: askClaude(`${name}: the ${what} are not read to the end, please fix it`),
      });
      continue;
    }
    out.push({
      id,
      title: `${name}: the ${what} are old`,
      text: `${when} ${closed ? `${SITE_CLOSED} for now, so n` : 'N'}${missing}`,
      // Its site refuses GitHub, so the owner's own computer reads it at night.
      todo: closed ? 'Nothing. The app reads the store again by itself when its website is back.' : spec.chain === 'sklavenitis'
        ? 'The laptop reads this store at night. Leave it on and plugged in, with the VPN off; it catches up by itself the next night.'
        : askClaude(`${name}: the ${what} are old, please fix it`),
    });
  }
  return out;
}

/** Stores that show almost nothing right now. `shown`: the numbers the app itself gives. */
export function emptyStores(shown: Record<string, number>, feeds: FeedHealth[]): Trouble[] {
  const usual = new Map<string, number>();
  for (const f of feeds) {
    if (f.spec.source !== 'web' && f.spec.source !== 'leaflet') continue;
    // Between two paper leaflets a store may rightly have nothing for days.
    if (f.spec.maxAgeHours > 48) continue;
    usual.set(f.spec.chain, (usual.get(f.spec.chain) ?? 0) + (f.referenceItems ?? 0));
  }
  return [...usual].filter(([chain, n]) => n >= FEW_FROM && (shown[chain] ?? 0) < n * FEW).map(([chain, n]) => ({
    id: `few:${chain}`,
    title: `${store(chain)}: only ${shown[chain] ?? 0} offers`,
    text: `The app usually shows about ${Math.round(n)}.`,
    todo: chain === 'sklavenitis'
      ? 'The laptop reads this store at night. Leave it on and plugged in, with the VPN off.'
      : askClaude(`${store(chain)} shows only ${shown[chain] ?? 0} offers, please fix it`),
  }));
}

/** Whole aisles that have not come in for two nights (lib/aisle-watch). */
export function aisleTroubles(byStore: { chain: string; missing: MissingAisle[] }[], now: Date): Trouble[] {
  const yesterday = now.getTime() - DAY / 2;
  return byStore.flatMap(({ chain, missing }) => missing.filter((m) => Date.parse(m.since) < yesterday).map((m) => ({
    id: `aisles:${chain}:${m.aisle}`,
    title: `${store(chain)}: «${m.aisle}» is missing`,
    text: `The store's last reading brought ${m.now} of about ${m.items} products of this aisle. So it has been since ${onDay(new Date(m.since))}.`,
    todo: askClaude(`${store(chain)}: the aisle «${m.aisle}» is missing, please look`),
  })));
}

/** Nightly work that leaves a mark when it is done (scripts/mark-done.mjs). */
export const JOBS = {
  comparisons: { hours: 50, title: 'Comparisons are not being renewed', text: 'The nightly step that finds the same product in other stores has not finished' },
  counts: { hours: 50, title: 'The «Φθηνότερο» marks are old', text: 'The morning step that decides which store is cheapest has not finished' },
  photos: { hours: 50, title: 'Photos may not be loading', text: 'The daily look at the photos has not gone well' },
  backup: { hours: 80, title: 'No backup of the data', text: 'The daily copy of the database has not been made' },
  ai: { hours: 120, title: 'The AI helper has stopped', text: 'Offers, prices and barcode comparisons go on without it, only new comparisons by name are waiting. It has not worked' },
} as const;
export type JobName = keyof typeof JOBS;

/** `done`: when each job last went through. */
export function jobTroubles(done: Partial<Record<JobName, Date>>, now: Date): Trouble[] {
  return (Object.keys(JOBS) as JobName[]).flatMap((job) => {
    const at = done[job];
    if (!at || now.getTime() - at.getTime() <= JOBS[job].hours * HOUR) return [];
    return [{ id: `job:${job}`, title: JOBS[job].title, text: `${JOBS[job].text} since ${onDay(at)}.`, todo: askClaude(`${JOBS[job].title}, please fix it`) }];
  });
}

/** `mb`: the size of the database today. */
export function spaceTroubles(mb: number): Trouble[] {
  if (mb < DB_LIMIT_MB * DB_FULL_AT) return [];
  return [{
    id: 'space:database',
    title: `The database is ${Math.round((100 * mb) / DB_LIMIT_MB)}% full`,
    text: `It holds ${Math.round(mb)} of the ${DB_LIMIT_MB} MB of the free plan. When it is full, new offers stop coming in.`,
    todo: askClaude('the database is nearly full, please make room'),
  }];
}

/** `ends`: when the key runs out with which Vercel starts the night's work at GitHub. */
export function keyTroubles(ends: Date | null, now: Date): Trouble[] {
  if (!ends || ends.getTime() - now.getTime() > KEY_WARNING) return [];
  return [{
    id: 'key:github',
    title: 'The key for the nightly work runs out soon',
    text: `It ends on ${onDay(ends)}. After that no store is read on time.`,
    todo: askClaude('the GitHub key runs out, help me make a new one'),
  }];
}

export function silentApp(answers: boolean): Trouble[] {
  return answers ? [] : [{
    id: 'app:silent',
    title: 'The app does not answer',
    text: 'Three tries within a minute, and no offers came back.',
    todo: `Open prosforespantou.gr on your phone. If it stays empty: ${askClaude('the app is down').replace('Open', 'open')}`,
  }];
}

/** A serious finding of the daily data check (scripts/check-data-truth.mjs). */
export type Finding = { kind: string; store?: string; text: string };
const FINDINGS: Record<string, string> = {
  price: 'prices differ from the store',
  missing: 'offers are missing',
  gone: 'offers shown that the store no longer has',
  impossible: 'prices that cannot be right',
  compare: 'wrong comparisons',
  cache: 'the app shows old prices',
  pages: 'offer pages do not open',
};

/** Found by reading the store's own site, so only where that worked today. */
const AT_THE_STORE = ['price', 'missing'];

/**
 * The stores with offers whose own site could not be read today. `live` and `read` are
 * feeds («ab-web»); one read feed is enough: some (Wolt's) are never read a second time.
 */
export function unreadStores(live: string[], read: Iterable<string>): string[] {
  const store = (feed: string) => feed.split('-')[0];
  const seen = new Set([...read].map(store));
  return [...new Set(live.map(store))].filter((s) => !seen.has(s));
}

/**
 * What a finished check has looked at, for whatIsNew. Nobody compared the `unread`
 * stores (unreadStores), so what was wrong there is not over.
 */
export function checkLooked(unread: string[]): string[] {
  const read = SUPERMARKETS.map((s: { id: string }) => s.id).filter((id: string) => !unread.includes(id));
  return ['look', ...Object.keys(FINDINGS).flatMap((kind) => (AT_THE_STORE.includes(kind) ? read.map((id: string) => `check:${kind}:${id}`) : [`check:${kind}`]))];
}

/** One a day may be a store changing its prices at that moment: told on the second day. */
export function findingTroubles(findings: Finding[]): Trouble[] {
  const out = new Map<string, Trouble>();
  for (const f of findings) {
    if (!FINDINGS[f.kind]) continue;
    const id = ['check', f.kind, f.store].filter(Boolean).join(':');
    out.set(id, {
      id,
      title: `${f.store ? `${store(f.store)}: ` : ''}${FINDINGS[f.kind]}`,
      text: [out.get(id)?.text, f.text].filter(Boolean).join(' '),
      todo: askClaude('look at the last data check and fix what it found'),
      wait: 20,
    });
  }
  return [...out.values()];
}

/**
 * `result`: how GitHub says the check's job ended. In the evening it is «skipped».
 * Cut off by its time limit it is «cancelled», not «failure» (lib/retry-failed).
 */
export const checkWasDue = (result?: string): boolean => !!result && result !== 'skipped';

/** The check itself broke off, so today nobody compared our prices with the stores'. */
export function brokenCheck(finished: boolean): Trouble[] {
  return finished ? [] : [{
    id: 'look:crashed',
    title: 'The daily check could not finish',
    text: 'It compares our prices with the stores\' own sites. The app itself goes on.',
    todo: askClaude('the daily data check breaks off, please fix it'),
    wait: 20,
  }];
}

/**
 * What Vercel sees of GitHub, where all the nightly work runs. `refused`: GitHub's
 * answer when it would not start it. `lastLook`: when scripts/alarm.mjs last ran.
 */
export function githubTroubles({ refused, lastLook }: { refused?: string | null; lastLook?: Date | null }, now: Date): Trouble[] {
  const out: Trouble[] = [];
  if (refused) {
    out.push({
      id: 'github:refused',
      title: 'The nightly work cannot start',
      text: `GitHub does not accept it (${refused}). Without it no store is read on time.`,
      todo: askClaude('GitHub refuses to start the nightly work, please fix it'),
    });
  }
  if (lastLook && now.getTime() - lastLook.getTime() > 40 * HOUR) {
    out.push({
      id: 'github:silent',
      title: 'The daily check has stopped',
      text: `Nothing has looked after the stores and the app since ${onDay(lastLook)}.`,
      todo: askClaude('the daily check has stopped, please look'),
    });
  }
  return out;
}

// ── What of it is news ───────────────────────────────────────────────────────

/** What is wrong since when, and when the owner was last told. */
export type Known = Record<string, { since: string; title: string; told?: string }>;
export type News = { fresh: Trouble[]; still: Trouble[]; over: string[]; known: Known; untold: Known };

/**
 * `looked`: what was really looked at this time, whole groups («offers») or a part of
 * one («aisles:ab»). Any other trouble stays as it is: not seeing it is not the same
 * as it being over.
 * `known` is what to remember once the message has gone out, `untold` when it could not.
 */
export function whatIsNew(before: Known, troubles: Trouble[], looked: Iterable<string>, now: Date): News {
  const seen = new Set(looked);
  const lookedAt = (id: string): boolean => id.split(':').some((_, i, parts) => seen.has(parts.slice(0, i + 1).join(':')));
  const open = new Set(troubles.map((t) => t.id));
  const news: News = { fresh: [], still: [], over: [], known: {}, untold: {} };
  for (const [id, was] of Object.entries(before)) {
    if (open.has(id)) continue;
    if (!lookedAt(id)) news.known[id] = news.untold[id] = was;
    else if (was.told) { news.over.push(was.title); news.untold[id] = was; }
  }
  for (const t of troubles) {
    const was = before[t.id] ?? { since: now.toISOString(), title: t.title };
    news.untold[t.id] = was;
    const lasted = now.getTime() - Date.parse(was.since);
    const fresh = !was.told && lasted >= (t.wait ?? 0) * HOUR;
    const again = !!was.told && now.getTime() - Date.parse(was.told) >= REMIND_EVERY;
    if (fresh) news.fresh.push(t);
    if (again) news.still.push(t);
    news.known[t.id] = fresh || again ? { ...was, title: t.title, told: now.toISOString() } : was;
  }
  return news;
}

export type OwnerMail = { subject: string; text: string };

/** From this many of one kind on, one line for all of them. */
const TOGETHER = 4;

/** Null when there is nothing to tell. */
export function ownerMail({ fresh, still, over }: Pick<News, 'fresh' | 'still' | 'over'>): OwnerMail | null {
  if (!fresh.length && !still.length && !over.length) return null;
  const tell = [...together(fresh), ...together(still).map((t) => ({ ...t, title: `Still: ${t.title}` }))];
  // Two troubles of one store often have one answer: say it once, under the last.
  const parts = tell.map((t, i) => `${t.title}\n${t.text}${tell[i + 1]?.todo === t.todo ? '' : `\nWhat to do: ${t.todo}`}`);
  if (over.length) parts.push(`Solved since the last message:\n${over.map((o) => `- ${o}`).join('\n')}`);
  parts.push('You get this message only when something is really broken: when it starts, every three days while it lasts, and when it is solved.');
  const more = tell.length > 1 ? ` (+${tell.length - 1} more)` : '';
  return { subject: tell.length ? `${tell[0].title}${more}` : `Solved: ${over[0]}${over.length > 1 ? ` (+${over.length - 1} more)` : ''}`, text: parts.join('\n\n') };
}

/** Nine stores that were not read are one trouble (the night's work did not start), not nine. */
function together(troubles: Trouble[]): Trouble[] {
  const groups = new Map<string, Trouble[]>();
  for (const t of troubles) {
    const g = t.id.split(':')[0];
    groups.set(g, [...(groups.get(g) ?? []), t]);
  }
  return [...groups].flatMap(([group, list]) => {
    if (list.length < TOGETHER) return list;
    const partly = list.some((t) => t.partly);
    const title = partly && group === 'offers' ? 'Many stores are not read properly'
      : group === 'offers' ? 'The offers of many stores are old'
      : group === 'prices' ? 'The regular prices of many stores are old'
      : group === 'few' ? 'Many stores show almost no offers'
      : group === 'aisles' ? 'Many aisles are missing'
      : `${list[0].title} (+${list.length - 1} more)`;
    const text = !partly && (group === 'offers' || group === 'prices')
      ? `${[...new Set(list.map((t) => t.title.split(': ')[0]))].join(', ')}.\n${list[0].text}`
      : list.map((t) => `- ${t.title}. ${t.text}`).join('\n');
    return [{ id: group, title, text, todo: askClaude(`${title.replace(/^The/, 'the')}, please fix it`) }];
  });
}
