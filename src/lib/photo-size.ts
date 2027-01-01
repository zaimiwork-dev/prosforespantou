// Small copies of the product photos in our own storage (2027-01-01). A photo is kept 800px
// wide for the product page, and the same file was sent to cards that show it at 100-150: the
// home of the app weighed 2 MB before a finger touched it and 6,4 MB scrolled through. Every
// photo has a second file of 400px (27 → 10 KB on average, no difference to the eye), at an
// address made from its own, so nothing in the database changes. Shared by the app
// (@shared/photo-size) and the scripts that store photos (scripts/lib/store-photo.mjs).
const BASE = 'https://images.prosforespantou.gr/';
const PHOTO = /\.(jpe?g|png|webp)$/i;
/** The size is in the name: another one would need another address, phones keep a photo for good. */
export const SMALL = 's400/';

/** «ab/3af38a.jpg» → «s400/ab/3af38a.webp». Null for a file that is no photo, or is small already. */
export function smallKey(key: string): string | null {
  return PHOTO.test(key) && !key.startsWith(SMALL) ? `${SMALL}${key.replace(PHOTO, '.webp')}` : null;
}

/** The small copy's address, or null when the photo is not in our storage (Γαλαξίας, Market In). */
export function smallPhoto(url: string | null | undefined): string | null {
  const key = url?.startsWith(BASE) ? smallKey(url.slice(BASE.length)) : null;
  return key && BASE + key;
}
