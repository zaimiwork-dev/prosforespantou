// Write the files the web servers build their lists from (src/lib/offer-file.ts): one per store,
// and only for the stores whose offers changed since their file was written. Called by
// revalidate-site.mjs before the site hears that prices changed.
//
// Changes nothing in the database, and takes only what changed out of it. A file that could not
// be written only costs reading: the site sees that the old one does not match and asks the
// database.
import { offerFile, openOffers, openToUpdate, printOf, readChanges, readPrints, sealOffers } from '../../lib/offer-file.ts';

async function stored(storage, store, secret) {
  try {
    return openToUpdate(store, (await storage.download(offerFile(store))).bytes, secret);
  } catch {
    return { print: '', offers: [] }; // none yet, of an older shape, or not one of ours
  }
}

/** → the stores whose file was written, and how many offers were read for them. */
export async function saveOfferFiles({ db, storage, secret }) {
  const stores = [...await readPrints(db)].filter(([store]) => offerFile(store));
  const files = new Map(await Promise.all(stores.map(async ([store]) => [store, await stored(storage, store, secret)])));
  const changed = stores.filter(([store, print]) => files.get(store).print !== print).map(([store]) => store);
  if (changed.length === 0) return { written: [], read: 0 };
  // One moment for both: a print must belong to the offers it is written beside.
  const known = changed.flatMap((store) => files.get(store).offers.map((o) => o.mark));
  const [prints, { added, gone }] = await db.$transaction(
    async (t) => [await readPrints(t), await readChanges(t, changed, known)],
    { isolationLevel: 'RepeatableRead', maxWait: 20_000, timeout: 60_000 },
  );
  const news = Map.groupBy(added, (o) => o.supermarket);
  const written = [];
  for (const store of changed) {
    const print = prints.get(store);
    if (!print) continue; // its last offers ended meanwhile
    const offers = [...files.get(store).offers.filter((o) => !gone.has(o.mark)), ...(news.get(store) ?? [])];
    // The sum over all its offers must be the database's own, or the file is not written.
    if (printOf(offers.map((o) => o.mark)) !== print) throw new Error(`the offers of ${store} do not add up`);
    const file = sealOffers(store, offers, secret);
    if (openOffers(store, print, file, secret)?.length !== offers.length) throw new Error(`the file of ${store} does not open again`);
    await storage.upload(offerFile(store), file, 'application/octet-stream');
    written.push(store);
  }
  return { written, read: added.length };
}
