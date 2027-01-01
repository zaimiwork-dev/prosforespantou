// Makes the small copies (lib/photo-size) that are missing for the photos already in our
// storage. The importers make them for every new photo (lib/store-photo.mjs); this is for the
// older ones, once, and for any that failed since. Adds files only: no photo and no row of the
// database is touched, and it can be stopped and started again.
//
//   node src/scripts/small-photos.mjs                     # counts only
//   APPLY=1 node src/scripts/small-photos.mjs             # makes them (PREFIX=ab/ LIMIT=500 CONCURRENCY=8)
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });

import { smallKey } from '../lib/photo-size.ts';
import { makeR2Backend } from './lib/r2-storage.mjs';
import { smallCopy } from './lib/store-photo.mjs';

const { PREFIX = '', LIMIT = '0', CONCURRENCY = '8', APPLY } = process.env;
const storage = makeR2Backend();
if (!storage) { console.error('R2 is not configured.'); process.exit(1); }

const objects = await storage.listObjects();
const have = new Set(objects.map((o) => o.key));
const missing = objects.filter((o) => o.key.startsWith(PREFIX)).map((o) => ({ ...o, to: smallKey(o.key) })).filter((o) => o.to && !have.has(o.to));
const work = Number(LIMIT) > 0 ? missing.slice(0, Number(LIMIT)) : missing;
// The free plan holds 10 GB.
const gb = objects.reduce((sum, o) => sum + o.size, 0) / 1e9;
console.log(`${objects.length} files in storage (${gb.toFixed(1)} GB), ${missing.length} photos without a small copy${APPLY === '1' ? `, making ${work.length}` : ' (counts only, APPLY=1 makes them)'}`);
if (APPLY !== '1') process.exit(0);

const done = { made: 0, unreadable: 0, failed: 0, before: 0, after: 0 };
let next = 0;
await Promise.all(Array.from({ length: Math.max(1, Number(CONCURRENCY)) }, async () => {
  while (next < work.length) {
    const { key, to } = work[next++];
    try {
      const { bytes } = await storage.download(key);
      const small = await smallCopy(bytes);
      if (!small) { done.unreadable++; continue; }
      await storage.upload(to, small, 'image/webp');
      done.made++; done.before += bytes.length; done.after += small.length;
      if (done.made % 1000 === 0) console.log(`   ${done.made}/${work.length}`);
    } catch (e) {
      if (++done.failed <= 5) console.log(`   ⚠️ ${key}: ${String(e.message).slice(0, 100)}`);
    }
  }
}));
console.log(`${done.made} made, ${done.unreadable} unreadable, ${done.failed} failed; ${Math.round(done.before / 1048576)} MB of photos → ${Math.round(done.after / 1048576)} MB of small copies`);
// A few are normal (a lost connection, a broken file) and cost nothing: the app shows the photo itself.
// More means that something is wrong.
if (done.failed + done.unreadable > work.length / 20) process.exit(1);
