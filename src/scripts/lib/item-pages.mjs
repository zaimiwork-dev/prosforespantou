// Where each item's own page is, for the stores whose lists are the only place that says so
// (My Market, Market In). When an item leaves the lists its page is what we ask
// (lib/off-the-list), and by then nothing tells us its address any more.
//
// One file per store in our photo storage (R2), added to by every run: { code: address }.
// ITEM_PAGES_DIR: a folder here instead, for a rehearsal.
import fs from 'node:fs';
import path from 'node:path';
import { makeR2Backend } from './r2-storage.mjs';

const keyOf = (chain) => `item-pages/${chain}.json`;

async function kept(chain, storage) {
  if (process.env.ITEM_PAGES_DIR) {
    const file = path.join(process.env.ITEM_PAGES_DIR, `${chain}.json`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  }
  if (!storage) return {};
  try {
    return JSON.parse((await storage.download(keyOf(chain))).bytes.toString('utf8'));
  } catch (e) {
    if (/HTTP 404/.test(e.message)) return {}; // the first run
    throw e;
  }
}

/**
 * The addresses known so far with these added: { addressOf(code), warnings }. Written back
 * unless `dryRun`. Without the storage only today's are known, and the run says so.
 * @param {string} chain
 * @param {Iterable<[string, string | null]>} pages [code, address] of every item listed now
 */
export async function itemPages(chain, pages, { dryRun = false, storage = makeR2Backend() } = {}) {
  let known = {};
  const warnings = [];
  let readable = Boolean(storage || process.env.ITEM_PAGES_DIR);
  if (!readable) warnings.push('No storage keys: the pages of items that left the list are not known.');
  try {
    known = await kept(chain, storage);
  } catch (e) {
    readable = false; // writing now would lose what is there
    warnings.push(`The addresses of the items' pages could not be read: ${e.message}`);
  }
  let added = 0;
  for (const [code, address] of pages) if (code && address && known[code] !== address) { known[code] = address; added++; }
  if (added && readable && !dryRun && storage && !process.env.ITEM_PAGES_DIR) {
    try {
      await storage.upload(keyOf(chain), Buffer.from(JSON.stringify(known)), 'application/json');
    } catch (e) {
      warnings.push(`The addresses of the items' pages were not saved: ${e.message}`);
    }
  }
  return { addressOf: (code) => known[code] ?? null, warnings };
}
