// The photo of a product in «Όλα τα προϊόντα» (products.image_url).
//
// Until 2026-12-24 a catalogue run gave a photo only to the products it made
// itself. The 9,408 on the shelves that lost theirs on 3 November waited for a
// run that never looked at them, and an address the store had stopped serving
// stayed for ever (one in seven of ΑΒ's). Now every run of a store's own list
// gives a photo to a product without one, renews an address on the store's own
// server, and lets a small old copy in our storage go. mirror-catalog.mjs then
// copies the new ones into our storage, at 800 px.
//
// A photo says «this is what you buy»: only the item that IS the product may give
// it. That is its barcode, the item the product was made from, or the very same
// name; never an old name guess, never another pack size.

import { normalizeItemName } from '../../lib/barcode-links.ts';
import { sizeConflict } from '../../lib/pack-info.ts';
import { isOnServerOf, isThumb, photoSource, PHOTO_HOSTS } from '../../lib/chain-images.ts';
import { mirrorPathFor, resolveMirrorBackend } from './mirror-images.mjs';

// Their addresses name the item, and at Σκλαβενίτης the version of its photo, so a
// copy of ours that was made from another address is an old, small one: 1,061
// products of Σκλαβενίτης at 180 px and 149 of Bazaar at 264 (2026-12-24).
const RENEW_COPIES = new Set(['sklavenitis', 'bazaar']);

/** How well an item speaks for a product: 3 its barcode, 2 made from it, 1 same name, 0 not at all. */
export function speaksFor(item, product) {
  if (item.via === 'barcode') return 3;
  if (sizeConflict(item.name, product).conflict) return 0;
  if (item.via === 'catalog') return 2;
  const name = normalizeItemName(item.name);
  return name !== '' && name === normalizeItemName(product.name) ? 1 : 0;
}

/**
 * Which products get which photo.
 * items: [{ code, name, photo, copy, via, productId }]: photo = the store's
 * address, copy = the address our own copy of it has (null: no storage); products: Map id → { name,
 * unitInfo, photo }, photo '' when there is none. onlyEmpty: a list that is not
 * the store's own (Wolt) fills gaps and touches nothing else.
 */
export function planPhotos({ chain, items, products, ourFolder = null, onlyEmpty = false }) {
  const mayChange = (photo) => !photo
    || (!onlyEmpty && (isOnServerOf(chain, photo) || (RENEW_COPIES.has(chain) && ourFolder !== null && photo.startsWith(ourFolder))));
  const speaking = new Map();
  for (const it of items) {
    const product = products.get(it.productId);
    if (!product || !it.photo?.startsWith('https://') || !mayChange(product.photo)) continue;
    const rank = speaksFor(it, product);
    if (rank > 0) speaking.set(it.productId, [...(speaking.get(it.productId) ?? []), { ...it, rank }]);
  }
  const plan = [];
  for (const [id, all] of speaking) {
    const was = products.get(id).photo;
    // Two items of the store on one product: the photo of either may stay.
    if (all.some((it) => it.photo === was || it.copy === was)) continue;
    const [best] = all.sort((a, b) => b.rank - a.rank || (a.code < b.code ? -1 : 1));
    // Three flavours under one name: which of them the product is, nobody said.
    if (best.rank === 1 && new Set(all.map((it) => it.photo)).size > 1) continue;
    if (was && isThumb(best.photo) && !isThumb(was)) continue;
    plan.push({ id, was, url: best.photo });
  }
  return plan;
}

/**
 * The plan for one catalogue run. The database is asked only for products whose
 * photo may change, so an ordinary night reads next to nothing.
 */
export async function photosOfRun(prisma, { chain, items, productOf, viaOf, onlyEmpty = false }, retry = (_label, fn) => fn()) {
  const backend = resolveMirrorBackend();
  const copyOf = (url) => (backend ? backend.publicUrlFor(mirrorPathFor(chain, photoSource(url))) : null);
  const mine = items
    .filter((it) => it.imageUrl && productOf(it))
    .map((it) => ({ code: String(it.chainItemcode ?? it.barcode), name: it.name, photo: it.imageUrl, copy: copyOf(it.imageUrl), via: viaOf(it), productId: productOf(it) }));
  const ourFolder = backend ? backend.publicUrlFor(`${chain}/`) : null;
  const onItsServer = onlyEmpty ? [] : (PHOTO_HOSTS[chain] ?? []).map((part) => `%${part}%`);
  const ourCopies = !onlyEmpty && RENEW_COPIES.has(chain) && ourFolder ? `${ourFolder}%` : null;

  const products = new Map();
  for (let i = 0; i < mine.length; i += 2000) {
    const part = mine.slice(i, i + 2000);
    const rows = await retry('product photos: read', () => prisma.$queryRawUnsafe(
      `SELECT DISTINCT p.id::text, p.name, p.unit_info AS "unitInfo", coalesce(p.image_url, '') AS photo
        FROM unnest($1::uuid[], $2::text[], $3::text[]) AS v(id, photo, copy) JOIN products p ON p.id = v.id
        WHERE coalesce(p.image_url, '') = ''
          OR (p.image_url LIKE ANY ($4::text[]) AND p.image_url <> v.photo)
          OR (p.image_url LIKE $5::text AND p.image_url <> v.copy)`,
      part.map((it) => it.productId), part.map((it) => it.photo), part.map((it) => it.copy), onItsServer, ourCopies));
    for (const r of rows) products.set(r.id, r);
  }
  return planPhotos({ chain, items: mine, products, ourFolder, onlyEmpty });
}

/**
 * Writes a plan, each photo only over the one it was made for. Raw SQL: a new
 * photo is not «the store still has this product» (updated_at).
 */
export async function savePhotos(prisma, plan, retry = (_label, fn) => fn()) {
  let saved = 0;
  for (let i = 0; i < plan.length; i += 1000) {
    const part = plan.slice(i, i + 1000);
    saved += await retry('product photos: save', () => prisma.$executeRawUnsafe(
      `UPDATE products p SET image_url = v.url FROM unnest($1::uuid[], $2::text[], $3::text[]) AS v(id, was, url)
        WHERE p.id = v.id AND coalesce(p.image_url, '') = v.was`,
      part.map((x) => x.id), part.map((x) => x.was), part.map((x) => x.url)));
  }
  return saved;
}
