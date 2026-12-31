// Reads a leaflet that is only pictures (Μασούτης) with the text reader of Windows, once,
// and keeps what is printed in it for the daily import (masoutis-paper.mjs). 2026-12-31.
//
//   node src/scripts/paper-read.mjs            the store's leaflets that were not read yet
//   IDS=amks node src/scripts/paper-read.mjs   these, read again
//   ONLY_LOOK=1: only says (to GitHub, `unread`) whether something is to be read.
//   DRY_RUN=1: writes the result to a file here, nothing online. NAMES_FILE: the known words
//   from a file instead of the database. PAGES_DIR: where <id>-<page>.jpg already are.
//   PAGES=9-16: only these, with DRY_RUN. KEEP_READINGS=1: every single reading too (big), to
//   try a change in lib/paper-words or -page without reading again.
//
// No AI: the pages are cut into pieces (lib/paper-readings), Windows reads each (Greek and
// English), the readings vote and the printed arithmetic decides (lib/paper-words, -page).
// Windows only: Linux has no such reader. A page takes about 15 seconds.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { fetchLeaflets, getCred } from './adapters/masoutis.mjs';
import { athensDay, leafletPage, leafletSettings, leafletsOf, readKey, troublesIn } from './lib/paper-leaflet.mjs';
import { readPage } from './lib/paper-page.mjs';
import { circleAt } from './lib/paper-photo.mjs';
import { fileOf, inOrder, PAGE_WIDTH, pieceOf, piecesOf, secondLook } from './lib/paper-readings.mjs';
import { lexicon } from './lib/paper-words.mjs';
import { fetchWithBackoff } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const AT_ONCE = 8; // pages whose pieces are on the disk at the same time
const READERS = Math.max(2, Math.min(8, os.cpus().length));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-'));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function get(url, label) {
  const res = await fetchWithBackoff(url, {}, { label, timeoutMs: 60_000 });
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Every page as pixels, at the width the sizes in lib/paper-page were measured on. */
async function pagesOf(leaflet) {
  const count = leafletSettings((await get(`${leaflet.url}javascript/config.js`, `settings of ${leaflet.id}`)).toString('utf8')).pages;
  if (!count) throw new Error(`leaflet ${leaflet.id} does not say how many pages it has`);
  const pages = [];
  const [first, last] = DRY_RUN && process.env.PAGES ? process.env.PAGES.split('-').map(Number) : [1, count];
  for (let n = first; n <= Math.min(last, count); n++) {
    const kept = process.env.PAGES_DIR && path.join(process.env.PAGES_DIR, `${leaflet.id}-${n}.jpg`);
    const file = kept && fs.existsSync(kept) ? fs.readFileSync(kept) : await get(leafletPage(leaflet, n), `page ${n}`);
    const { data, info } = await sharp(file).resize({ width: PAGE_WIDTH }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    pages.push({ n, data, width: info.width, height: info.height });
    if (!kept) await wait(400);
  }
  return pages;
}

async function cut(page, piece, dir) {
  let p = sharp(page.data, { raw: { width: page.width, height: page.height, channels: 3 } })
    .extract({ left: piece.left, top: piece.top, width: piece.w, height: piece.h })
    .resize({ width: Math.round(piece.w * piece.scale), kernel: 'lanczos3' });
  if (piece.green) p = sharp(await p.extractChannel(1).negate().png({ compressionLevel: 1 }).toBuffer());
  if (piece.pad) p = p.extend({ top: piece.pad, bottom: piece.pad, left: piece.pad, right: piece.pad, background: '#fff' });
  await p.jpeg({ quality: 93 }).toFile(path.join(dir, piece.lang, `${fileOf(piece)}.jpg`));
}

const reader = (input, output, lang, part, parts) => new Promise((ok, fail) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('scripts/windows/read-text.ps1'), '-In', input, '-Out', output, '-Lang', lang, '-Part', String(part), '-Parts', String(parts)], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let said = ''; p.stderr.on('data', (d) => { said += d; });
  p.on('error', fail); p.on('close', (code) => (code ? fail(new Error(`Windows' reader (${lang}) stopped: ${said.slice(0, 400)}`)) : ok()));
});

/** Cuts the pieces, has Windows read them, → [{ piece, read }]. A piece without an answer is an error. */
async function look(jobs) {
  const dir = fs.mkdtempSync(path.join(work, 'look-')); const out = path.join(dir, 'out');
  for (const d of ['el', 'en', 'out']) fs.mkdirSync(path.join(dir, d));
  const todo = [...jobs];
  await Promise.all(Array.from({ length: READERS }, async () => { while (todo.length) { const { page, piece } = todo.shift(); await cut(page, piece, dir); } }));
  const share = { el: Math.max(1, Math.round(READERS * 0.7)), en: Math.max(1, Math.round(READERS * 0.3)) };
  await Promise.all(Object.entries(share).flatMap(([lang, n]) => (jobs.some((j) => j.piece.lang === lang) ? Array.from({ length: n }, (_, k) => reader(path.join(dir, lang), out, lang === 'en' ? 'en-US' : 'el', k, n)) : [])));
  const found = fs.readdirSync(out).map((f) => ({ piece: pieceOf(f), read: JSON.parse(fs.readFileSync(path.join(out, f), 'utf8').replace(/^\uFEFF/, '')) }));
  fs.rmSync(dir, { recursive: true, force: true });
  if (found.length !== jobs.length) throw new Error(`${jobs.length - found.length} of ${jobs.length} pieces were not read`);
  return found;
}

async function knownWords() {
  if (process.env.NAMES_FILE) return JSON.parse(fs.readFileSync(process.env.NAMES_FILE, 'utf8')).names;
  const { default: prisma } = await import('../lib/prisma.ts');
  const rows = await prisma.$queryRaw`SELECT name FROM products`;
  await prisma.$disconnect();
  return rows.map((r) => r.name);
}

async function readLeaflet(leaflet, lex) {
  const began = Date.now();
  const pages = await pagesOf(leaflet);
  const result = [];
  for (let at = 0; at < pages.length; at += AT_ONCE) {
    const some = pages.slice(at, at + AT_ONCE);
    const first = await look(some.flatMap((page) => piecesOf(page.n, page.width, page.height).map((piece) => ({ page, piece }))));
    const of = (list, page) => list.filter((r) => r.piece.page === page.n);
    const again = some.flatMap((page) => secondLook(page.n, readPage(inOrder(of(first, page)), lex), (b) => circleAt(page, b).red > 0.35, page.width, page.height).map((piece) => ({ page, piece })));
    const second = again.length ? await look(unique(again)) : [];
    for (const page of some) {
      const readings = inOrder([...of(first, page), ...of(second, page)]);
      const read = readPage(readings, lex);
      const words = readings.flatMap((r) => r.words);
      if (DRY_RUN && process.env.KEEP_READINGS) fs.writeFileSync(`readings-${leaflet.id}-${page.n}.json`, JSON.stringify(readings));
      result.push({ page: page.n, words: words.length, amounts: words.filter((w) => /\d€|\d[,.]\d\d$/.test(w.t)).length, orphans: read.units.length, items: read.items.map(({ name, unit, ...i }) => ({ ...i, unit: unit && { per: unit.per, value: unit.value, b: unit.b }, lines: name?.lines.map((l) => l.text) ?? [], disc: circleAt(page, i.b) })) });
    }
    console.log(`   ${leaflet.id}: ${Math.min(at + AT_ONCE, pages.length)} of ${pages.length} pages, ${Math.round((Date.now() - began) / 1000)} s`);
  }
  return { ...leaflet, readAt: new Date().toISOString(), pages: result };
}
const unique = (jobs) => [...new Map(jobs.map((j) => [fileOf(j.piece), j])).values()];

async function run() {
  const listed = leafletsOf(await fetchLeaflets(await getCred()), athensDay());
  const asked = (process.env.IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const storage = DRY_RUN ? null : makeR2Backend();
  if (!DRY_RUN && !storage) throw new Error('no R2 keys: the result could not be kept');
  const todo = [];
  for (const l of listed) if (asked.length ? asked.includes(l.id) : !(storage && await storage.download(readKey(l)).then(() => true, () => false))) todo.push(l);
  console.log(`📰 ${listed.length} leaflet(s) of Μασούτης: ${listed.map((l) => `${l.id} «${l.title}» ${l.from}..${l.to}`).join(', ')}; to read: ${todo.map((l) => l.id).join(', ') || 'none'}`);
  if (process.env.ONLY_LOOK === '1') { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `unread=${todo.length ? 1 : ''}\n`); return; }
  if (!todo.length) return;
  if (process.platform !== 'win32') throw new Error('only Windows has this text reader');
  const names = await knownWords(); const lex = lexicon(names);
  console.log(`   ${names.length} names, ${lex.size} words, ${READERS} readers at once`);
  let bad = 0;
  for (const leaflet of todo) {
    const read = await readLeaflet(leaflet, lex);
    read.troubles = troublesIn(read);
    const items = read.pages.flatMap((p) => p.items);
    console.log(`   ${leaflet.id}: ${items.length} prices, ${items.filter((i) => i.proof || i.old).length} proven, ${items.filter((i) => i.proof === false).length} against${read.troubles.length ? `; NOT CLEAN: ${read.troubles.join('; ')}` : ''}`);
    if (read.troubles.length) bad++;
    const json = Buffer.from(JSON.stringify(read));
    if (storage) await storage.upload(readKey(leaflet), json, 'application/json'); else fs.writeFileSync(`paper-${leaflet.id}.json`, json);
  }
  if (bad) throw new Error(`${bad} leaflet(s) did not read cleanly; their offers will not be used`);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exitCode = 1; }).finally(() => { fs.rmSync(work, { recursive: true, force: true }); process.exit(); });
