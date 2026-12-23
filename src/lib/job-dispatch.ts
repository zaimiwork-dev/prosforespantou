// Starts the GitHub store jobs on time. GitHub's own scheduler starts our
// scheduled runs 5–10 h late, every day (measured 12-01 … 12-07: the 04:00 UTC
// resolvers started 14:30; Μασούτης offers landed ~16:00 Athens), so a Vercel
// cron per UTC hour asks GitHub to run the workflow NOW (workflow_dispatch with
// chain='scheduled' and cron=<the schedule string the jobs listen for>).
//
// Every string below is one `on.schedule` entry of
// .github/workflows/scrape-chains.yml (a test keeps the two in step), and each
// slot has a Vercel cron at its hour in vercel.json. The Hobby plan fires a
// cron anywhere within its hour, so jobs that must follow others sit one slot
// later (the resolvers run in h05, after every offers job of h00–h03).
//
// Once the repo variable CRON_SOURCE is 'vercel', the workflow ignores GitHub's
// own (late) schedule events, except the pipeline-health watchdog, which stays
// as the alarm if this dispatcher ever stops. Back to GitHub's scheduler:
// `gh variable set CRON_SOURCE --body github`.

export const DISPATCH_REPO = 'zaimiwork-dev/prosforespantou';
export const DISPATCH_WORKFLOW = 'scrape-chains.yml';

export const DISPATCH_SLOTS: Record<string, string[]> = {
  h22: ['10 22 * * *', '15 22 * * *', '20 22 * * *', '25 22 * * *'], // AB, Γαλαξίας, Lidl, Discount Markt — their offers end/start at midnight Athens
  h00: ['0 0 * * *', '30 0 * * *'], // My Market offers, barcode lookups
  h01: ['0 1 * * *'], // Σκλαβενίτης offers (no-op without PROXY_URL; the PC runs it)
  h02: ['15 2 * * *', '30 2 * * *', '45 2 * * *'], // Γαλαξίας, Bazaar offers, Market In
  h03: ['0 3 * * *', '15 3 * * *', '30 3 * * *', '45 3 * * *'], // AB offers, Μασούτης leaflet (daily since 12-17), Μασούτης offers, Lidl catalog
  h04: ['30 4 * * *'], // AB catalog
  h05: ['0 4 * * *', '0 5 * * 0'], // resolvers (after all offers), Wolt enrichment (Sun)
  h06: ['0 6 * * *', '15 6 * * *', '20 6 * * *', '30 6 * * *'], // My Market catalog, Lidl offers, Discount Markt again, Μασούτης catalog
  h07: ['0 7 * * *', '30 7 * * *'], // Σκλαβενίτης catalog (no-op without PROXY_URL), Bazaar catalog
  h08: ['0 8 * * *', '30 8 * * *'], // pipeline-health + image-hosts; comparison counts + «Φθηνότερο» after the morning imports
  h09: ['0 9 * * *'], // retry-failed: re-run every import whose latest run failed (12-17: 14 of 19 night imports failed on a DB overload)
};

/** The schedule strings due in this slot now: weekly ones only on their UTC weekday. Unknown slot → null. */
export function dueCrons(slot: string, now: Date): string[] | null {
  const crons = DISPATCH_SLOTS[slot];
  if (!crons) return null;
  return crons.filter((cron) => {
    const weekday = cron.trim().split(/\s+/)[4];
    return weekday === '*' || Number(weekday) === now.getUTCDay();
  });
}
