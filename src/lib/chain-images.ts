// The photos the stores publish: which address is the sharp one, which is only a
// thumbnail, and whose server it is on (owner 2026-12-03: «the icons are super
// blurry»). Measured 2026-12-24, longest side of what the lists link: My Market
// and Market In 200 px, ΑΒ 256, Bazaar 264, Σκλαβενίτης 320. What we keep is an
// 800 px WebP (scripts/lib/mirror-images), so our copy starts from the big one.
//
// Pure + strip-safe (imported by the .mjs scrapers and the backfill scripts).

// Σκλαβενίτης until 2026-12-05: s1.sklavenitis.gr/images/Product/… (180 px), with
// the same file under /ProductDetail/ (450) and /1600x1600/. Since then:
// www.sklavenitis.gr/images/320x320/1/jpg/files/products/<SKU>/0.jpg (1 = which
// version of the photo; jpeg and other numbers occur), served at 480, 640, 960,
// 1200 and 1600 too. The rule for the old address no longer matched, so all 3,313
// of its offers showed the 320 px picture until this was noticed.
const SKLAVENITIS_OLD = /^(https?:\/\/s1\.sklavenitis\.gr\/images\/)(Product|ProductDetail)\//;
const SKLAVENITIS = /^(https?:\/\/www\.sklavenitis\.gr\/images\/)\d+x\d+(\/(?:\d+\/)?[a-z]+\/files\/products\/)/;
// Bazaar (OpenCart): /image/cache/catalog/…_1-264x264.jpg is a resized copy of
// /image/catalog/…_1.jpg (1200×1200, checked 12-03).
const BAZAAR_CACHE = /^(https?:\/\/www\.bazaar-online\.gr\/image\/)cache\/+(catalog\/.+?)-\d+x\d+(\.[a-z]+)$/i;
const MYMARKET_STYLE = /\/images\/styles\/(?:thumbnail|alt_thumbnail|medium)\//;

const bazaarOriginal = (_: string, site: string, path: string, ext: string) => `${site}${path}${ext}`;

/** What a card may link directly: sharp on a phone, about 100 KB. */
export function sharpChainImage(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  return url
    .replace(SKLAVENITIS_OLD, (_, site) => `${site}ProductDetail/`)
    .replace(SKLAVENITIS, (_, site, path) => `${site}480x480${path}`)
    .replace(BAZAAR_CACHE, bazaarOriginal);
}

/**
 * The store's photo our own copy is made from: too heavy to link, right to
 * shrink. Σκλαβενίτης' 960 px weigh half of its 1600 and end as the same 800.
 */
export function photoSource(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  return url
    .replace(SKLAVENITIS_OLD, (_, site) => `${site}1600x1600/`)
    .replace(SKLAVENITIS, (_, site, path) => `${site}960x960${path}`)
    .replace(BAZAAR_CACHE, bazaarOriginal)
    .replace(MYMARKET_STYLE, '/images/styles/original/');
}

/** ΑΒ names the sizes of a photo; 'respListGrid' is its 256 px list picture. */
export function abPhoto(images: { format?: string; url?: string }[] | null | undefined): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const sharpest = ['zoom', 'xlarge', 'respListGrid', 'small'].map((f) => images.find((i) => i.format === f)).find(Boolean);
  const url = (sharpest ?? images[0]).url;
  if (!url) return null;
  return url.startsWith('http') ? url : `https://www.ab.gr${url}`;
}

/** Market In's lists link 200 px thumbnails; the photo is on the product's page. */
export const isThumb = (url: string | null | undefined): boolean => /\/Images\/Products\/Thumbs\//i.test(url ?? '');

// Whose server a photo is on: a part of the address, per store. Κρητικός is no
// store any more (lib/constants), but its photos are still up.
export const PHOTO_HOSTS: Record<string, string[]> = {
  ab: ['www.ab.gr'],
  bazaar: ['bazaar-online.gr'],
  galaxias: ['galaxias.shop'],
  kritikos: ['s3.eu-central-1.amazonaws.com/w4ve'],
  lidl: ['assets.schwarz', 'lidl-hellas.gr'],
  marketin: ['market-in.gr'],
  masoutis: ['blob.core.windows.net'],
  mymarket: ['mymarket.gr'],
  sklavenitis: ['sklavenitis.gr'],
  wolt: ['wolt.com'],
};

export const isOnServerOf = (chain: string, url: string | null | undefined): boolean =>
  (PHOTO_HOSTS[chain] ?? []).some((part) => (url ?? '').includes(part));
