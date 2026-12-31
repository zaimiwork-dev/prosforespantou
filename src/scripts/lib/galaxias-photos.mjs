// The product's own photo out of Γαλαξίας' leaflet, for what its shop does not have (2026-12-31).
// Every product picture is an object of its own in the PDF (lib/pdf-page), drawn alone: no price,
// no words, no neighbour. There are no cards, so the row says whose a picture is: on most pages
// each one stands right of its price («price, picture, price, picture»), on the pages of one
// maker left of it («picture, price»). A row that is neither gives no photo: the app shows its
// icon then. A wrong photo is worse than none (Ajax beside Soupline, Klinex beside Skip).
import { around } from './leaflet-core.mjs';

const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
const middle = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const ROW = 35; // prices whose middles are this near in height stand in one row
const REACH = 90; // no picture stands further from its words

/**
 * page: of lib/pdf-page. prices: every price of the page, [{ priceBox, nameBox? }], also those
 * that are not used: their pictures belong to them. files: of pdf.pictureFiles(page), to know a
 * badge that stands beside several prices. → Map(price → [numbers in page.images]).
 */
export function picturesOf(page, prices, files = []) {
  const rows = [];
  for (const p of [...prices].sort((a, b) => middle(a.priceBox)[1] - middle(b.priceBox)[1])) {
    const y = middle(p.priceBox)[1]; const row = rows.at(-1);
    if (row && y - row.y < ROW) row.things.push({ price: p, x: middle(p.priceBox)[0] }); else rows.push({ y, things: [{ price: p, x: middle(p.priceBox)[0] }] });
  }
  for (const row of rows) row.box = around(row.things.flatMap(({ price }) => [price.priceBox, ...(price.nameBox ? [price.nameBox] : [])]));
  page.images.forEach(({ box }, no) => {
    // Not the background, a banner or a dish on a table; not a flag or an award.
    if (area(box) > page.width * page.height * 0.09 || area(box) < 700) return;
    const [x, y] = middle(box);
    if (x < 0 || x > page.width || y < 0 || y > page.height) return;
    const off = (row) => Math.max(row.box[1] - y, 0, y - row.box[3]);
    const row = rows.reduce((best, r) => (best && off(best) <= off(r) ? best : r), null);
    if (row && off(row) < 15) row.things.push({ no, x });
  });
  const own = new Map();
  for (const { things } of rows) {
    things.sort((a, b) => a.x - b.x);
    const isPrice = (t) => Boolean(t.price);
    const [first, last] = [isPrice(things[0]), isPrice(things.at(-1))];
    if (first === last) continue;
    if (last) things.reverse(); // now always: a price, then its pictures
    let price = null;
    for (const t of things) {
      if (isPrice(t)) { price = t.price; continue; }
      const b = around(price.nameBox ? [price.priceBox, price.nameBox] : [price.priceBox]);
      if (Math.max(b[0] - t.x, 0, t.x - b[2]) < REACH) own.set(price, [...(own.get(price) ?? []), t.no]);
    }
  }
  // «ΓΙΟΡΤΕΣ ΓΙΑ ΟΛΟΥΣ» on two offers is one picture file: no product.
  const users = new Map();
  for (const [p, nos] of own) for (const no of nos) if (files[no]) users.set(files[no].mark, (users.get(files[no].mark) ?? new Set()).add(p));
  for (const [p, nos] of own) {
    const mine = nos.filter((no) => !files[no] || users.get(files[no].mark).size === 1);
    if (mine.length) own.set(p, mine); else own.delete(p);
  }
  return own;
}
