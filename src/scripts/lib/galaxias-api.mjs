// Γαλαξίας (galaxias.shop) — read the whole catalogue from the shop's public
// Magento 2 GraphQL API (magento2.galaxias.shop/graphql, the same endpoint
// their own site calls). Owner 2026-11-23: «we need offers from galaksias».
// One walk feeds both the offers adapter (adapters/galaxias.mjs) and the
// regular-price catalogue (galaxias-catalog.mjs). Their item code (sku) IS the
// product's barcode (EAN-13), so every item compares by barcode.
import { fetchWithBackoff, pace } from './polite-http.mjs';
import { whyPartial } from './whole-list.mjs';

const API = 'https://magento2.galaxias.shop/graphql';
const PAGE_SIZE = 100;
const FIELDS = [
  'sku name url_key unit_measurement cost_per_unit',
  'categories{ name level }',
  'image{ url }',
  'catalog_rules{ action_name actions{ amount } from name promoType qty requiredPoints yieldPoints is_silent stores to tags }',
  'price_range{ minimum_price{ regular_price{ value } } }',
].join(' ');

async function query(q) {
  const res = await fetchWithBackoff(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: 'https://galaxias.shop',
      Referer: 'https://galaxias.shop/',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    },
    body: JSON.stringify({ query: q }),
  }, { label: 'Γαλαξίας API', retries: 4, timeoutMs: 60_000, baseDelayMs: 4000 });
  if (!res.ok) throw new Error(`Γαλαξίας API HTTP ${res.status}`);
  const j = await res.json();
  if (j.errors?.length) throw new Error(`Γαλαξίας API: ${j.errors[0].message}`);
  return j.data;
}

/**
 * Every product of the shop. Returns { products, pages, total, partial }.
 * partial = a page failed after retries, or came without products while the shop
 * says more follow (the caller must not treat missing items as gone).
 */
export async function fetchAllProducts({ paceMs = 700, jitterMs = 400, maxPages = Infinity, log = console.log, ask = query } = {}) {
  const first = await ask(`{ products(filter: { price: { from: "0" } }, pageSize: ${PAGE_SIZE}, currentPage: 1) { total_count page_info { total_pages } items { ${FIELDS} } } }`);
  const total = first.products.total_count;
  const stated = first.products.page_info.total_pages;
  const pages = Math.min(stated, maxPages);
  const bySku = new Map(first.products.items.map((p) => [p.sku, p]));
  let read = first.products.items.length ? 1 : 0;
  for (let page = 2; page <= pages; page++) {
    await pace(paceMs, jitterMs);
    try {
      const d = await ask(`{ products(filter: { price: { from: "0" } }, pageSize: ${PAGE_SIZE}, currentPage: ${page}) { items { ${FIELDS} } } }`);
      for (const p of d.products.items) bySku.set(p.sku, p);
      if (d.products.items.length) read++;
      else log(`   page ${page} came without products`);
    } catch (e) {
      log(`   page ${page} failed: ${e.message}`);
    }
    if (page % 10 === 0) log(`   page ${page}/${pages} — ${bySku.size} products`);
  }
  const why = whyPartial({ read, stated, of: 'pages' });
  for (const w of why) log(`   ⚠️ ${w} This walk is partial.`);
  return { products: [...bySku.values()], pages, total, partial: why.length > 0 };
}

/**
 * The walk, once a day: the first step of the job walks and writes the cache,
 * the next steps (catalog, web offers, leaflet offers) reuse it. A cache older
 * than maxAgeMs is walked again.
 */
export async function loadProducts({ cachePath, maxAgeMs = 3 * 3600_000, ...walk } = {}) {
  const fs = await import('node:fs');
  if (cachePath && fs.existsSync(cachePath) && Date.now() - fs.statSync(cachePath).mtimeMs < maxAgeMs) {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    console.log(`   Γαλαξίας: ${cached.products.length} products from the walk cache (${cachePath})`);
    return cached;
  }
  const r = await fetchAllProducts(walk);
  if (cachePath) fs.writeFileSync(cachePath, JSON.stringify(r));
  return r;
}

// The department-level category (level 2), as the shop names it.
export const topCategory = (p) => (p.categories ?? []).filter((c) => c.level === 2).map((c) => c.name?.trim()).find(Boolean) ?? null;

// Every category it stands in under the shop's root, department first:
// «Τρόφιμα > Δημητριακά».
export const aisleOf = (p) => (p.categories ?? []).filter((c) => c.level >= 2 && c.name?.trim())
  .sort((a, b) => a.level - b.level).map((c) => c.name.trim()).join(' > ') || null;

// The product photo, or null for Magento's «no photo» placeholder
// (…/placeholder/default/default_image_rise.png): 1,865 products and 181 live
// offers showed that grey picture as if it were the product (2026-12-02).
export const imageOf = (p) => {
  const url = p.image?.url ?? null;
  return url && !/\/placeholder\//.test(url) ? url : null;
};

/** Its printed leaflets as its own site lists them: [{ brochure_id, name, pdf, from_date, to_date }]. */
export const fetchBrochures = async (ask = query) => (await ask('{ brochures(page: 1, pageSize: 32) { brochure_id name pdf from_date to_date } }')).brochures;
