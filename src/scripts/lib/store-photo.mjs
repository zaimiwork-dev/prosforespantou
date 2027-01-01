// A photo into our storage together with its small copy (lib/photo-size says where and why).
import sharp from 'sharp';
import { smallKey } from '../../lib/photo-size.ts';

export const SMALL_SIDE = 400;
const SMALL_QUALITY = 78;

/** At most 400px on its longer side, webp; null when the bytes are no photo we can read. */
export async function smallCopy(bytes) {
  try {
    const { format, pages } = await sharp(bytes).metadata();
    if (!['jpeg', 'png', 'webp'].includes(format) || pages > 1) return null;
    return await sharp(bytes).rotate().resize({ width: SMALL_SIDE, height: SMALL_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: SMALL_QUALITY }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * Stores the photo, then its small copy. Only the photo itself may fail the caller: without a
 * small copy the app shows the photo, and small-photos.mjs makes the copy later.
 */
export async function storePhoto(storage, key, bytes, contentType) {
  await storage.upload(key, bytes, contentType);
  const to = smallKey(key);
  if (!to) return;
  try {
    const small = await smallCopy(bytes);
    if (!small) throw new Error('not a photo we can read');
    await storage.upload(to, small, 'image/webp');
  } catch (e) {
    console.log(`   ⚠️ no small copy of ${key}: ${String(e.message).slice(0, 80)}`);
  }
}
