// Read-only question, on GitHub only (ab.gr refuses the dev PC): do ΑΒ's product
// pages show the back of the pack, and can the barcode on it be read? Half of
// the items have a barcode we already know, to see whether the photo agrees.
// Prints; writes nothing. Stops if robots.txt closes product pages or ΑΒ refuses.
//
//   gh workflow run scrape-chains.yml -f chain=ab-photos-probe
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const { default: prisma } = await import('../lib/prisma.ts');
const { readPhotoBarcodes } = await import('./lib/photo-barcode.mjs');
const { fetchWithBackoff, pace } = await import('./lib/polite-http.mjs');
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'el-GR,el;q=0.9' };
const get = async (url) => { await pace(1200); return fetchWithBackoff(url, { headers: HEADERS }, { label: url.slice(0, 90) }); };

const robots = await (await get('https://www.ab.gr/robots.txt')).text();
console.log(`robots.txt:\n${robots.slice(0, 2500)}\n`);
const closed = robots.split(/\r?\n/).some((l) => /^disallow:\s*\/(\*?\/?p\/|el\/p|\s*$)/i.test(l.trim()));

const items = await prisma.$queryRawUnsafe(`
  SELECT * FROM (
    SELECT m.chain_itemcode AS code, m.item_name AS name, b.barcodes,
      row_number() OVER (PARTITION BY (b.barcodes IS NULL) ORDER BY md5(m.chain_itemcode)) AS n
    FROM chain_product_mappings m
    LEFT JOIN LATERAL (SELECT array_agg(DISTINCT barcode) AS barcodes FROM item_barcodes
      WHERE chain = 'ab' AND chain_itemcode = m.chain_itemcode AND source <> 'inferred') b ON true
    WHERE m.supermarket = 'ab' AND m.item_name IS NOT NULL AND m.aisle LIKE '%τυποποιημένα%'
      AND EXISTS (SELECT 1 FROM discounts d WHERE d.supermarket = 'ab' AND d.chain_itemcode = m.chain_itemcode AND d.is_active)
  ) t WHERE n <= 12`);
await prisma.$disconnect();

let pages = 0, withMore = 0, read = 0, agree = 0;
for (const it of closed ? [] : items) {
  const res = await get(`https://www.ab.gr/el/p/${it.code}`);
  if (res.status === 403 || res.status === 429) { console.log(`ΑΒ refused: HTTP ${res.status} — stopped`); break; }
  const html = res.ok ? await res.text() : '';
  if (html) pages++;
  const photos = [...new Set([...html.replace(/\\u002F/g, '/').matchAll(/\/medias\/[^"'\\\s?)]+\.(?:jpe?g|png|webp)/gi)].map((m) => m[0]))];
  if (photos.length > 1) withMore++;
  const hits = {};
  for (const p of photos.slice(0, 6)) {
    const img = await get(`https://www.ab.gr${p}`);
    if (img.ok) for (const [c, n] of Object.entries((await readPhotoBarcodes(Buffer.from(await img.arrayBuffer()))).hits)) hits[c] = (hits[c] ?? 0) + n;
  }
  const codes = Object.keys(hits);
  if (codes.length) read++;
  if (codes.some((c) => it.barcodes?.includes(c))) agree++;
  console.log(`${it.code} HTTP ${res.status} photos ${photos.length} known ${it.barcodes ?? '-'} read ${JSON.stringify(hits)} «${it.name}»`);
}
console.log({ closed, items: items.length, pages, withMore, read, agree });
