// Tell the website that prices changed (POST /api/revalidate), so its cached
// lists and pages are rebuilt for the next visitor instead of being served
// stale once more (see src/app/api/revalidate/route.ts for the incident).
//
// Never throws and never fails a run: a run whose data is written is a good
// run even if the site could not be told — the caches then expire on their
// own timer as before. No-op without CRON_SECRET (local experiments).
const SITE = process.env.SITE_URL || 'https://prosforespantou.gr';

// The app's first screen, asked for once right after the refresh, so the shared
// home lists are rebuilt by this job and not by the next shopper's phone
// (persona round 8: Home's first open failed after imports — a cold rebuild
// plus a cold server passed the app's 15 s limit). Never throws.
async function warmHome() {
  const t0 = Date.now();
  const got = await Promise.all(['/api/v1/meta', '/api/v1/feed?v=2'].map((path) =>
    fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(60_000) })
      .then((r) => `${path} ${r.status}`)
      .catch((e) => `${path} ${e.name}`)));
  console.log(`   ↻ home warmed in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${got.join(', ')}`);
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
    if (res.ok) await warmHome();
    return res.ok;
  } catch (e) {
    console.log(`   ↻ site cache refresh failed (non-fatal): ${e.message}`);
    return false;
  }
}
