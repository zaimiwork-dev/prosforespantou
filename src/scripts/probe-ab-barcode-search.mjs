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
import { KNOWN_PQ_HASH, AB_ENDPOINT, AB_API_HEADERS, resolvePqHash } from './lib/ab-persisted-query.mjs';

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
