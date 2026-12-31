// A page of a picture leaflet, its readings and its pixels together → what is kept of it
// (Μασούτης, 2026-12-31). lib/paper-page knows the words, lib/paper-photo the picture.
import { labelled, readPage } from './paper-page.mjs';
import { circleAt, photosOf } from './paper-photo.mjs';

/** page: { n, data, width, height } → { page, words, amounts, orphans, items } */
export function printedOn(page, readings, lex) {
  const read = readPage(readings, lex);
  if (read.labels.length) {
    const photos = photosOf(page, read.items, read.items.flatMap((i) => (i.unit ? [i.unit.b] : [])));
    const { sure, maybe } = labelled(read.labels, read.items, (item) => photos.get(item)?.box ?? null);
    for (const i of sure) i.someShops = true;
    for (const i of maybe) i.maybeSomeShops = true;
  }
  const words = readings.flatMap((r) => r.words);
  return {
    page: page.n, words: words.length, amounts: words.filter((w) => /\d€|\d[,.]\d\d$/.test(w.t)).length, orphans: read.units.length,
    items: read.items.map(({ name, unit, ...i }) => ({ ...i, unit: unit && { per: unit.per, value: unit.value, b: unit.b }, lines: name?.lines.map((l) => l.text) ?? [], disc: circleAt(page, i.b) })),
  };
}
