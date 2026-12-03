// The sharpest picture a store serves for the URL its page links (owner
// 2026-12-03: «the icons are super blurry … I think the Sklavenitis ones are
// bad»). Σκλαβενίτης lists show /images/Product/… = 180×180; the same file
// exists at /images/ProductDetail/… = 450×450 (~43 KB, checked 40/40) and
// /images/1600x1600/… (~370 KB, too heavy for lists).
//
// Pure + strip-safe (imported by the .mjs scrapers and the backfill script).

const SKLAVENITIS_THUMB = /^(https?:\/\/s1\.sklavenitis\.gr\/images\/)Product\//;
// Bazaar (OpenCart): /image/cache/catalog/…_1-264x264.jpg is a resized copy of
// /image/catalog/…_1.jpg (1200×1200, checked 12-03); the mirror makes an 800 px WebP.
const BAZAAR_CACHE = /^(https?:\/\/www\.bazaar-online\.gr\/image\/)cache\/+(catalog\/.+?)-\d+x\d+(\.[a-z]+)$/i;

export function sharpChainImage(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  return url.replace(SKLAVENITIS_THUMB, '$1ProductDetail/').replace(BAZAAR_CACHE, '$1$2$3');
}

// The picture worth keeping on our own mirror (images.prosforespantou.gr): the
// mirror shrinks to an 800 px WebP, so it should start from the store's
// biggest copy. Σκλαβενίτης: /images/1600x1600/… (~370 KB, checked 12-03) —
// too heavy to show directly, right as the mirror's source.
const SKLAVENITIS_ANY = /^(https?:\/\/s1\.sklavenitis\.gr\/images\/)(?:Product|ProductDetail)\//;

export function sklavenitisOriginal(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  return url.replace(SKLAVENITIS_ANY, '$11600x1600/');
}
