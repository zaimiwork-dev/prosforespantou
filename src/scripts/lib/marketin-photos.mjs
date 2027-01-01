// Market In's photos at 800×800. Its lists link 200×200 thumbnails; the photo is
// on the product's page, named by a code of its own, so a page has to be read for
// it, once per item. An offer's earlier photo saves the reading.
//
// Caller passes its client; pages are read at the shop's pace (marketin-api).

import { createHash } from 'node:crypto';
import { isOnServerOf, isThumb } from '../../lib/chain-images.ts';
import { largeImage, sleep, PACE_MS } from './marketin-api.mjs';

/** What our storage keeps a copy of. Not a thumbnail: its copy would pass for the photo in largePhotos, ever after. */
export const isPhoto = (url) => isOnServerOf('marketin', url) && !isThumb(url);

/** Of these item codes, the ones whose product shows a thumbnail or no photo. */
export async function wantPhotos(prisma) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT m.chain_itemcode AS code FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
      WHERE m.supermarket = 'marketin' AND (coalesce(p.image_url, '') = '' OR p.image_url LIKE '%/Images/Products/Thumbs/%')`);
  return new Set(rows.map((r) => r.code));
}

/**
 * Puts the large photo on the items (it.imageUrl, in place). maxPages: how many
 * product pages one run may read; which ones changes from day to day, so that the
 * few pages without a photo do not hold up the rest.
 */
export async function largePhotos(prisma, items, { maxPages = Infinity, day = new Date().toISOString().slice(0, 10), read = largeImage, pause = PACE_MS } = {}) {
  const known = new Map();
  for (const d of await prisma.discount.findMany({
    where: { supermarket: 'marketin', chainItemcode: { in: items.map((it) => it.id) }, imageUrl: { not: null } },
    select: { chainItemcode: true, imageUrl: true },
  })) if (d.imageUrl && !isThumb(d.imageUrl)) known.set(d.chainItemcode, d.imageUrl);

  const out = { reused: 0, read: 0, failed: 0, left: 0 };
  const missing = [];
  for (const it of items) {
    if (known.has(it.id)) { it.imageUrl = known.get(it.id); out.reused++; } else missing.push(it);
  }
  if (missing.length > maxPages) {
    const turn = new Map(missing.map((it) => [it, createHash('sha1').update(`${day} ${it.id}`).digest('hex')]));
    missing.sort((a, b) => (turn.get(a) < turn.get(b) ? -1 : 1));
    out.left = missing.length - maxPages;
  }
  for (const it of missing.slice(0, maxPages)) {
    try {
      const big = await read(it.url);
      if (big) it.imageUrl = big;
      out.read++;
    } catch {
      out.failed++; // keeps the thumbnail
    }
    await sleep(pause);
  }
  return out;
}
