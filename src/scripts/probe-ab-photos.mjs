// Read-only question, on GitHub only (ab.gr refuses the dev PC): do ΑΒ's product
// pages show the back of the pack, and can the barcode on it be read? Half of
// the items have a barcode we already know, to see whether the photo agrees.
// Prints; writes nothing. Stops if robots.txt closes product pages or ΑΒ refuses.
// First run (12-23): every photo is listed in several sizes, and reading the
// first six files read one or two photos. Now the largest of each photo is read.
//
//   gh workflow run scrape-chains.yml -f chain=ab-photos-probe
import dotenv from 'dotenv';
import sharp from 'sharp';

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
      row_number() OVER (PARTITION BY (b.barcodes IS NULL) ORDER BY md5(m.chain_itemcode || 'b')) AS n
    FROM chain_product_mappings m
    LEFT JOIN LATERAL (SELECT array_agg(DISTINCT barcode) AS barcodes FROM item_barcodes
      WHERE chain = 'ab' AND chain_itemcode = m.chain_itemcode AND source <> 'inferred') b ON true
    WHERE m.supermarket = 'ab' AND m.item_name IS NOT NULL
      AND EXISTS (SELECT 1 FROM discounts d WHERE d.supermarket = 'ab' AND d.chain_itemcode = m.chain_itemcode AND d.is_active)
  ) t WHERE n <= 10`);
await prisma.$disconnect();

// The page's own data describes each file: { format: 'zoom', galleryIndex: 2, url }.
// → the largest file of each photo; without that data, every file, and the small ones are skipped below.
function photosOf(html) {
  const text = html.replace(/\\u002F/g, '/').replace(/\\"/g, '"');
  const listed = [...text.matchAll(/\{[^{}]*"url":"([^"]*\/medias\/[^"]+)"[^{}]*\}/g)].map(([o, url]) => ({
    url, format: o.match(/"format":"([^"]+)"/)?.[1] ?? '?', index: o.match(/"galleryIndex":(\d+)/)?.[1] ?? '?',
  }));
  const files = [...new Set([...text.matchAll(/\/medias\/[^"'\\\s?)]+\.(?:jpe?g|png|webp)/gi)].map((m) => m[0]))];
  const zoom = [...new Map(listed.filter((l) => l.format === 'zoom' || l.format === 'xlarge').sort((a, b) => (a.format === 'zoom' ? 1 : -1) - (b.format === 'zoom' ? 1 : -1)).map((l) => [l.index, l.url])).values()];
  return { listed, files, photos: zoom.length > 1 ? zoom : files };
}

let pages = 0, withMore = 0, read = 0, agree = 0;
for (const it of closed ? [] : items) {
  const res = await get(`https://www.ab.gr/el/p/${it.code}`);
  if (res.status === 403 || res.status === 429) { console.log(`ΑΒ refused: HTTP ${res.status} — stopped`); break; }
  const html = res.ok ? await res.text() : '';
  if (html) pages++;
  const { listed, files, photos } = photosOf(html);
  if (photos.length > 1) withMore++;
  if (pages <= 2) console.log(JSON.stringify(listed.slice(0, 30)).slice(0, 3000));
  const hits = {}, seen = [];
  for (const p of photos.slice(0, 24)) {
    const img = await get(new URL(p, 'https://www.ab.gr').href);
    if (!img.ok) { seen.push(`HTTP ${img.status}`); continue; }
    const buf = Buffer.from(await img.arrayBuffer());
    const { width = 0, height = 0 } = await sharp(buf).metadata();
    seen.push(`${width}x${height}`);
    if (Math.max(width, height) < 700) continue;
    for (const [c, n] of Object.entries((await readPhotoBarcodes(buf)).hits)) hits[c] = (hits[c] ?? 0) + n;
  }
  const codes = Object.keys(hits);
  if (codes.length) read++;
  if (codes.some((c) => it.barcodes?.includes(c))) agree++;
  console.log(`${it.code} HTTP ${res.status} files ${files.length} photos ${photos.length} (${seen.join(' ')}) known ${it.barcodes ?? '-'} read ${JSON.stringify(hits)} «${it.name}»`);
}
console.log({ closed, items: items.length, pages, withMore, read, agree });
