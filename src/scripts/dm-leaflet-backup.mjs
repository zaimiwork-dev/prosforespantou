// The backup of dm-leaflet.mjs (2026-12-24): a leaflet of Discount Markt that no
// program can read, because its pages are pictures, is read once by Claude. Until
// 2026-12-22 every leaflet was read this way. The job `discountmarkt` runs these
// steps only when the program asks for them (it prints `read=<pdf>`):
//
//   MODE=pages PDF=<url> OUT=<dir>   draws the pages: <dir>/p01.jpg …
//     Claude reads them by leaflet-reading-rules.md, eight at a time
//     → <dir>/read-1.json, read-2.json … ({ headers, offers })
//   MODE=sheets OUT=<dir>            every photo it boxed, on numbered sheets
//     Claude writes the numbers that show something else → <dir>/photo-reject.json
//   MODE=save OUT=<dir>              keeps the reading in scraper_state
//
// No offer is written here: the program then runs again, checks what was read
// (days, price against the printed price per kilo) and publishes it.
//
// dotenv first (ESM hoist trap): lib/prisma needs the address of the database.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import fs from 'node:fs';
import path from 'node:path';
import { READINGS, cropPhoto, readingKey, renderPages, validBox } from './lib/dm-leaflet-backup.mjs';

const { MODE, OUT, PDF, GITHUB_OUTPUT } = process.env;
const file = (name) => path.join(OUT, name);
const pageFile = (no) => file(`p${String(no).padStart(2, '0')}.jpg`);
const readJson = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'));
const tell = (line) => { if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `${line}\n`); };

// What the readers wrote, in one piece. An offer's number is its place in it.
function reading() {
  const parts = fs.readdirSync(OUT).filter((f) => /^read-\d+\.json$/.test(f)).sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10)).map(readJson);
  return { headers: parts.flatMap((p) => p.headers ?? []), offers: parts.flatMap((p) => p.offers ?? []) };
}

async function pagesStep() {
  const res = await fetch(PDF, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${PDF}`);
  const pdf = Buffer.from(await res.arrayBuffer());
  const pages = await renderPages(pdf);
  fs.mkdirSync(OUT, { recursive: true });
  pages.forEach((jpg, i) => fs.writeFileSync(pageFile(i + 1), jpg));
  fs.writeFileSync(file('meta.json'), JSON.stringify({ url: PDF, key: readingKey(pdf), pages: pages.length }));
  console.log(`📄 ${PDF}: ${pages.length} pages drawn`);
  tell(`pages=${pages.length}`);
}

const TILE = 260;
const COLUMNS = 6;
async function sheetsStep() {
  const { default: sharp } = await import('sharp');
  const boxed = reading().offers.flatMap((o, i) => (validBox(o.photo) && fs.existsSync(pageFile(o.page)) ? [{ no: i + 1, ...o }] : []));
  const text = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paper = (width, height, background) => sharp({ create: { width, height, channels: 3, background } });
  let sheets = 0;
  for (let from = 0; from < boxed.length; from += COLUMNS * COLUMNS) {
    const tiles = await Promise.all(boxed.slice(from, from + COLUMNS * COLUMNS).map(async (o) => {
      const photo = await sharp(await cropPhoto(fs.readFileSync(pageFile(o.page)), o.photo)).resize({ width: TILE, height: TILE - 40, fit: 'contain', background: '#ffffff' }).png().toBuffer();
      const label = Buffer.from(`<svg width="${TILE}" height="40"><rect width="100%" height="100%" fill="#eeeeee"/><text x="4" y="16" font-size="14" font-weight="bold" font-family="Arial">${o.no}</text><text x="4" y="34" font-size="12" font-family="Arial">${text(String(o.name).slice(0, 38))}</text></svg>`);
      return paper(TILE, TILE, '#ffffff').composite([{ input: photo, top: 0, left: 0 }, { input: label, top: TILE - 40, left: 0 }]).png().toBuffer();
    }));
    await paper(COLUMNS * TILE, Math.ceil(tiles.length / COLUMNS) * TILE, '#bbbbbb')
      .composite(tiles.map((input, k) => ({ input, left: (k % COLUMNS) * TILE, top: Math.floor(k / COLUMNS) * TILE })))
      .jpeg({ quality: 80 }).toFile(file(`photo-sheet-${++sheets}.jpg`));
  }
  console.log(`🖼️ ${boxed.length} photos on ${sheets} sheets`);
  tell(`sheets=${sheets}`);
}

const FEWEST = 20; // offers of a leaflet; fewer means the pages could not be read
const KEPT_DAYS = 60;
async function saveStep() {
  const { url, key, pages } = readJson('meta.json');
  const { headers, offers } = reading();
  if (offers.length < FEWEST) throw new Error(`only ${offers.length} offers were read on ${pages} pages`);
  // Without the look at the photos none is used: a wrong one is worse than an icon.
  const said = fs.existsSync(file('photo-reject.json')) && readJson('photo-reject.json');
  const rejected = Array.isArray(said) ? new Set(said.map(Number)) : null;
  offers.forEach((o, i) => { if (!rejected || rejected.has(i + 1)) o.photo = null; });
  const { default: prisma } = await import('../lib/prisma.ts');
  const { withDbRetry } = await import('./lib/ingest-offers.mjs');
  const row = { value: JSON.stringify({ headers, offers }), note: `${url}: ${offers.length} offers, read by Claude` };
  await withDbRetry('keep the reading', () => prisma.scraperState.upsert({ where: { key }, create: { key, ...row }, update: row }));
  const { count } = await withDbRetry('old readings', () => prisma.scraperState.deleteMany({ where: { key: { startsWith: READINGS }, updatedAt: { lt: new Date(Date.now() - KEPT_DAYS * 864e5) } } }));
  console.log(`💾 kept ${offers.length} offers of ${pages} pages, ${rejected ? `${rejected.size} photos rejected` : 'no photo was looked at'}${count ? `, ${count} old readings removed` : ''}`);
  process.exit(0);
}

const steps = { pages: pagesStep, sheets: sheetsStep, save: saveStep };
if (!steps[MODE] || !OUT) throw new Error('MODE=pages, sheets or save, and OUT=<dir>');
steps[MODE]().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
