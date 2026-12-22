// Open the main «Όλα τα προϊόντα» shelves once, so the first shopper gets a
// ready answer instead of a 2–5 s build (owner 2026-12-16: «it takes so long to
// load»). Runs after the LAST imports of the morning (scrape-chains.yml,
// comparison-counts and retry-failed): every import expires the shelves, and the
// run at 05:46 UTC, 143 shelves long, was wiped by the next import at 06:33.
// Only the 15 groups: the way in, and a subgroup is small enough to build fast.
//
// Reads the tree from /api/v1/browse, then GETs /api/v1/products?v=2 for each
// group, two at a time and under the API's 120/min limit. A `w=` stamp makes
// each request reach the server (not a CDN copy), so the server's own cache is
// the one that gets built. Read-only, needs no secrets; never fails the run.
// Usage: node src/scripts/warm-shelves.mjs (SITE_URL to point elsewhere).
const SITE = process.env.SITE_URL || 'https://prosforespantou.gr';
const PARALLEL = 2;
const GAP_MS = 700; // ≈ 85 requests a minute at most

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  const t = Date.now();
  try {
    const res = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(60_000) });
    await res.arrayBuffer();
    return { ok: res.ok, status: res.status, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t, error: e.message };
  }
}

export async function warmShelves() {
  const stamp = Date.now();
  let groups;
  try {
    const res = await fetch(`${SITE}/api/v1/browse?w=${stamp}`, { signal: AbortSignal.timeout(60_000) });
    groups = (await res.json())?.groups;
  } catch (e) {
    console.log(`   ↻ shelves: could not read the tree (non-fatal): ${e.message}`);
    return;
  }
  const paths = (groups ?? []).map((g) => ({ cat: g.id }));
  const started = Date.now();
  const times = [];
  let failed = 0;
  let next = 0;
  async function worker() {
    while (next < paths.length) {
      const p = paths[next++];
      const qs = new URLSearchParams({ v: '2', ...p, w: String(stamp) });
      const t = Date.now();
      const r = await get(`/api/v1/products?${qs}`);
      times.push(r.ms);
      if (!r.ok) {
        failed++;
        console.log(`   ↻ shelf ${Object.values(p).join('/')}: HTTP ${r.status}${r.error ? ` ${r.error}` : ''}`);
      }
      await sleep(Math.max(0, GAP_MS * PARALLEL - (Date.now() - t)));
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  times.sort((a, b) => a - b);
  const p = (q) => times[Math.min(times.length - 1, Math.floor(q * times.length))] ?? 0;
  console.log(`   ↻ shelves warmed: ${paths.length - failed}/${paths.length} in ${Math.round((Date.now() - started) / 1000)} s (median ${p(0.5)} ms, slowest ${times.at(-1) ?? 0} ms)`);
}

if (process.argv[1]?.endsWith('warm-shelves.mjs')) {
  await warmShelves();
}
