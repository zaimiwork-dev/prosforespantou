// A file of ours in the public photo storage (downloads there are free), which only our own
// servers and jobs can read or write: packed, encrypted and signed (AES-GCM). One that was
// changed, or put there by somebody without the key, does not open. The key comes from
// CRON_SECRET, which the site and the jobs share; `use` keeps the files apart.
//
// Server-only. No '@/' imports: the jobs load this file with plain node.
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const keyOf = (secret: string, use: string) => createHash('sha256').update(`${use}:${secret}`).digest();

export function seal(text: string, secret: string, use: string): Buffer {
  const packed = brotliCompressSync(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret, use), iv);
  const body = Buffer.concat([cipher.update(packed), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** Throws when the file is damaged, or was sealed with another secret or for another use. */
export function unseal(file: Buffer, secret: string, use: string): string {
  const decipher = createDecipheriv('aes-256-gcm', keyOf(secret, use), file.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(file.subarray(12, 28));
  return brotliDecompressSync(Buffer.concat([decipher.update(file.subarray(28)), decipher.final()])).toString('utf8');
}
