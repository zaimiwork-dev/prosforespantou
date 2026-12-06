// Read-only probe (2026-12-06, owner: «we need a way to register all of our
// items in barcodes»): does AB's own search answer a barcode with AB's item?
// www.ab.gr blocks the dev PC but serves GitHub runners, so this runs in the
// workflow (chain=ab-barcode-probe). No writes.
//
// Round 1 asked ProductList (the listing API) as a search — even the word
// control «nescafe» came back empty, so that is not the site's search. The
// site's search page uses its own operation, GetProductSearch
// (productSearchV2(searchQuery, …)). This round opens the real search page in
// a browser, captures that request + answer, then replays the captured hash
// with plain fetch (what a nightly job would do) for each known pair.
// Known pairs come from Wolt picture names (item_barcodes 'wolt-image').
import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());

const PAIRS = [
  ['7089793', '5204653002236', 'ΤΣΑΝΑΚΙΑ Κουλούρια Καρότο 230g'],
  ['7755578', '8445291610507', 'NESCAFE Azera Freddo Espresso 140g'],
  ['7766803', '5202178086533', 'Freelact Stracciatella 2% 2x150g'],
  ['7554140', '5201109001829', 'NATURA Αντισηπτικό Gel Χεριών 400ml'],
  ['7757010', '5201314165248', 'TEZA Αντικουνουπικό Υγρό Σετ'],
  ['7757691', '5000204410969', 'RAID Αντικουνουπικό Ανταλλακτικό 2x36ml'],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36';

function productsOf(json) {
  const d = json?.data || {};
  const box = d.productSearch || d.productSearchV2 || Object.values(d).find((v) => v && Array.isArray(v.products));
  return (box?.products || []).map((p) => ({ code: String(p.code ?? ''), name: p.name }));
}

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ locale: 'el-GR', userAgent: UA });
const page = await ctx.newPage();
let captured = null; // { url, products }
page.on('response', async (res) => {
  const u = res.url();
  if (!/ab\.gr\/api\/v1/.test(u) || !/GetProductSearch/.test(u)) return;
  try { captured = { url: u, products: productsOf(await res.json()) }; } catch { /* not json */ }
});

async function viaBrowser(q) {
  captured = null;
  await page.goto(`https://www.ab.gr/search?q=${encodeURIComponent(q)}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  for (let i = 0; i < 20 && !captured; i++) await sleep(500);
  return captured;
}

const control = await viaBrowser('nescafe');
console.log(`CONTROL «nescafe» via browser: ${control ? `n=${control.products.length} ${JSON.stringify(control.products.slice(0, 3))}` : 'no GetProductSearch request seen'}`);
if (control) {
  const u = new URL(control.url);
  console.log(`  captured: operationName=${u.searchParams.get('operationName')}`);
  console.log(`  variables=${u.searchParams.get('variables')}`);
  console.log(`  extensions=${u.searchParams.get('extensions')}`);
}

let ok = 0, wrong = 0, none = 0;
for (const [want, barcode, name] of PAIRS) {
  const b = await viaBrowser(barcode);
  const codes = b?.products.map((p) => p.code) || [];
  const v = !b ? 'NO-REQUEST' : !codes.length ? 'NONE' : codes.includes(want) ? (codes.length === 1 ? 'EXACT' : 'AMONG') : 'WRONG';
  if (v === 'EXACT' || v === 'AMONG') ok++; else if (v === 'WRONG') wrong++; else none++;
  console.log(`${v.padEnd(10)} ${barcode} want ${want} (${name}) got ${JSON.stringify((b?.products || []).slice(0, 3))}`);
  await sleep(1500);
}
console.log({ ok, wrong, none });

// Replay without a browser: same URL, searchQuery swapped for a barcode.
if (control) {
  const u = new URL(control.url);
  const vars = JSON.parse(u.searchParams.get('variables'));
  for (const [want, barcode] of PAIRS.slice(0, 3)) {
    vars.searchQuery = barcode;
    u.searchParams.set('variables', JSON.stringify(vars));
    const r = await fetch(u.toString(), { headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'el-GR', Origin: 'https://www.ab.gr', Referer: 'https://www.ab.gr/search', 'x-apollo-operation-name': 'GetProductSearch', 'apollo-require-preflight': 'true' } });
    let prods = [];
    let err = '';
    try { const j = await r.json(); prods = productsOf(j); if (j.errors) err = JSON.stringify(j.errors).slice(0, 150); } catch (e) { err = e.message; }
    console.log(`REPLAY ${barcode} want ${want}: HTTP ${r.status} ${err} n=${prods.length} ${JSON.stringify(prods.slice(0, 2))}`);
    await sleep(1500);
  }
}
await browser.close();
