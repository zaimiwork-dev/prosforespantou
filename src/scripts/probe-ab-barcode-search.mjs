// Read-only probe (2026-12-06, owner: «we need a way to register all of our
// items in barcodes»): does AB's own search answer a barcode with AB's item?
// www.ab.gr blocks the dev PC but serves GitHub runners, so this runs in the
// workflow (chain=ab-barcode-probe). No writes. Known pairs come from Wolt
// picture names (item_barcodes source 'wolt-image', proven 1,217/14).
//
// Tries, per barcode: ProductList (the API the site's listing pages use) as a
// SEARCH with the barcode as searchQuery, then as keywords, then the site's
// search page HTML. Prints which AB item codes came back.
import dotenv from 'dotenv';
import { KNOWN_PQ_HASH, AB_ENDPOINT, AB_API_HEADERS, resolvePqHash, extractScriptUrls, listBuildManifestChunks } from './lib/ab-persisted-query.mjs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const PAIRS = [
  ['7089793', '5204653002236', 'ΤΣΑΝΑΚΙΑ Κουλούρια Καρότο 230g'],
  ['7755578', '8445291610507', 'NESCAFE Azera Freddo Espresso 140g'],
  ['7766803', '5202178086533', 'Freelact Stracciatella 2% 2x150g'],
  ['7554140', '5201109001829', 'NATURA Αντισηπτικό Gel Χεριών 400ml'],
  ['7757010', '5201314165248', 'TEZA Αντικουνουπικό Υγρό Σετ'],
  ['7757691', '5000204410969', 'RAID Αντικουνουπικό Ανταλλακτικό 2x36ml'],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let hash = KNOWN_PQ_HASH;
if (process.env.DATABASE_URL) {
  try {
    const { default: prisma } = await import('../lib/prisma.ts');
    hash = await resolvePqHash(prisma);
    await prisma.$disconnect();
  } catch (e) { console.log('hash from DB failed, using compiled-in:', e.message); }
}

function url(vars) {
  const variables = encodeURIComponent(JSON.stringify({
    productListingType: 'SEARCH', lang: 'gr', productCodes: '', categoryCode: '', excludedProductCodes: '', brands: '',
    keywords: '', productTypes: '', lazyLoadCount: 10, pageNumber: 0, sort: '', searchQuery: '',
    hideProductsWithoutPromo: false, hideUnavailableProducts: false, maxItemsToDisplay: 0, includePotentialActivatableOffers: false,
    ...vars,
  }));
  const ext = encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } }));
  return `${AB_ENDPOINT}?operationName=ProductList&variables=${variables}&extensions=${ext}`;
}

async function viaApi(label, vars, want) {
  try {
    const r = await fetch(url(vars), { headers: { ...AB_API_HEADERS, Referer: 'https://www.ab.gr/search' } });
    const t = await r.text();
    let j = null;
    try { j = JSON.parse(t); } catch { /* not JSON */ }
    const prods = j?.data?.productList?.products || [];
    const codes = prods.map((p) => `${p.code} ${p.name}`);
    const hit = prods.some((p) => String(p.code) === want);
    console.log(`  ${label}: HTTP ${r.status} ${j?.errors ? 'ERR ' + JSON.stringify(j.errors).slice(0, 160) : ''} n=${prods.length} ${hit ? (prods.length === 1 ? 'EXACT' : 'AMONG') : 'miss'} ${JSON.stringify(codes.slice(0, 3))}`);
  } catch (e) { console.log(`  ${label}: ${e.message}`); }
}

// Control: the same calls with a WORD. If these also return nothing, the
// barcode misses above say nothing about AB — the call shape is wrong.
console.log('\nCONTROL «nescafe»');
await viaApi('SEARCH searchQuery', { searchQuery: 'nescafe' }, '7755578'); await sleep(1500);
await viaApi('SEARCH keywords', { keywords: 'nescafe' }, '7755578'); await sleep(1500);
await viaApi('TEXT_SEARCH searchQuery', { productListingType: 'TEXT_SEARCH', searchQuery: 'nescafe' }, '7755578'); await sleep(1500);

// Recon: which listing types and search operations does the site's code use?
{
  const H = { 'User-Agent': AB_API_HEADERS['User-Agent'], 'Accept-Language': 'el-GR' };
  const html = await (await fetch('https://www.ab.gr/search?q=nescafe', { headers: H })).text();
  const inline = extractScriptUrls(html);
  const { chunks } = await listBuildManifestChunks({ html, headers: H });
  const all = [...new Set([...inline, ...chunks])];
  const types = new Set(); const ops = new Map();
  for (const u of all.slice(0, 400)) {
    let src; try { const r = await fetch(u, { headers: H }); if (!r.ok) continue; src = await r.text(); } catch { continue; }
    for (const m of src.matchAll(/["']([A-Z][A-Z_]*SEARCH[A-Z_]*)["']/g)) types.add(m[1]);
    for (const m of src.matchAll(/(?:operationName|query|name:\{kind:"Name",value:)\s*[:=]?\s*["']?(\w*[Ss]earch\w*)/g)) {
      if (!ops.has(m[1])) { const i = m.index; ops.set(m[1], src.slice(Math.max(0, i - 120), i + 260).replace(/\s+/g, ' ')); }
    }
  }
  console.log(`\nRECON scanned ${all.length} bundles; listing types: ${[...types].join(', ')}`);
  for (const [k, v] of [...ops].slice(0, 25)) console.log(`  op ${k}: …${v}…`);
}

for (const [want, barcode, name] of PAIRS) {
  console.log(`\n${barcode} → want AB ${want} (${name})`);
  await viaApi('SEARCH searchQuery', { searchQuery: barcode }, want); await sleep(1500);
  await viaApi('SEARCH keywords', { keywords: barcode }, want); await sleep(1500);
  await viaApi('TEXT_SEARCH searchQuery', { productListingType: 'TEXT_SEARCH', searchQuery: barcode }, want); await sleep(1500);
  try {
    const r = await fetch(`https://www.ab.gr/search?q=${barcode}`, { headers: { 'User-Agent': AB_API_HEADERS['User-Agent'], 'Accept-Language': 'el-GR' } });
    const html = await r.text();
    console.log(`  search page: HTTP ${r.status} len=${html.length} want-code-in-page=${html.includes(want)} barcode-in-page=${html.includes(barcode)}`);
  } catch (e) { console.log(`  search page: ${e.message}`); }
  await sleep(1500);
}
