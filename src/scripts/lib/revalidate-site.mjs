// Tell the website that prices changed (POST /api/revalidate), so its cached
// lists and pages are rebuilt now instead of when the next visitor asks (see
// src/app/api/revalidate/route.ts).
//
// Never throws and never fails a run: a run whose data is written is a good
// run even if the site could not be told — the caches then expire on their
// own timer as before. No-op without CRON_SECRET (local experiments).
const SITE = process.env.SITE_URL || 'https://prosforespantou.gr';

// Athens hours when nobody opens the app while imports finish one after the
// other: the lists are left for the first import after 05:00 (or the first
// visitor), so the night does not build the same lists ten times.
const QUIET_HOURS = new Set([1, 2, 3, 4]);
const athensHour = (at = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', hourCycle: 'h23' }).format(at));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Build the main lists now, so that no shopper waits for them. The site answers
// the first call from the previous copies and builds the new ones meanwhile;
// the job is done when no list is older than the refresh.
async function warmLists(secret, since) {
  const t0 = Date.now();
  const seconds = () => ((Date.now() - t0) / 1000).toFixed(1);
  let left = [];
  // A list built in the first second may share a database read that began
  // before the refresh (READ_SHARE_MS in src/lib/live-offers.ts).
  await sleep(1_500);
  for (let round = 1; round <= 6; round++) {
    const res = await fetch(`${SITE}/api/warm-lists`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ since }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`warm-lists HTTP ${res.status}`);
    left = (await res.json()).old;
    if (left.length === 0) break;
    await sleep(5_000);
  }
  // The home page is kept as finished HTML: the first request starts its
  // rebuild, from the lists that are ready now.
  const home = await fetch(`${SITE}/`, { signal: AbortSignal.timeout(60_000) });
  await home.arrayBuffer();
  if (left.length > 0) console.log(`   ↻ lists still old after ${seconds()} s: ${left.join(', ')}`);
  else console.log(`   ↻ lists ready in ${seconds()} s, home HTTP ${home.status}`);
}

export async function revalidateSite(label = '') {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.log('   ↻ site cache: CRON_SECRET not set, not refreshed');
    return false;
  }
  try {
    const res = await fetch(`${SITE}/api/revalidate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15_000),
    });
    console.log(`   ↻ site cache refreshed${label ? ` (${label})` : ''}: HTTP ${res.status}`);
    if (!res.ok) return false;
    if (QUIET_HOURS.has(athensHour())) {
      console.log('   ↻ lists: quiet hours in Athens, left for the morning');
      return true;
    }
    // The site's clock, not this machine's (the PC task's clock may be off).
    const { at } = await res.json();
    await warmLists(secret, Date.parse(at)).catch((e) => console.log(`   ↻ lists not built (non-fatal): ${e.message}`));
    return true;
  } catch (e) {
    console.log(`   ↻ site cache refresh failed (non-fatal): ${e.message}`);
    return false;
  }
}
