// The product's own photo out of ΑΒ's leaflet, for an offer that has none on
// ab.gr (2026-12-23). Every product picture is an object of its own in the PDF
// (lib/pdf-page), so it is drawn alone: no price tag, no words, no neighbour.
// On a card with several products each picture has to belong to one of them for
// certain, otherwise the offers get no photo and the app shows its icon.

const wide = (b) => b[2] - b[0];
const tall = (b) => b[3] - b[1];
const area = (b) => wide(b) * tall(b);
const middle = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const around = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];
const isOn = (box, [x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
const apart = (box, [x, y]) => Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - y, 0, y - box[3]));

/**
 * offers: the offers of one card, [{ nameBox, priceBox }]. → for each one the
 * numbers of its pictures in `images`, or null.
 */
export function picturesOf(images, card, offers) {
  const inside = images.map((image, no) => ({ no, box: image.box }))
    // The page's background lies under the cards and is larger than them.
    .filter(({ box }) => isOn(card, middle(box)) && wide(box) < wide(card) && tall(box) < tall(card) * 1.15 && area(box) > 400);
  const largest = Math.max(0, ...inside.map((p) => area(p.box)));
  const pictures = inside.filter((p) => area(p.box) > largest * 0.12); // a flag or an award is no product
  if (!pictures.length) return offers.map(() => null);
  if (offers.length === 1) return [pictures.map((p) => p.no)];
  const own = offers.map(() => []);
  for (const { no, box } of pictures) {
    const far = offers.map((o) => apart(around([o.nameBox, o.priceBox]), middle(box)) + Math.abs(middle(o.nameBox)[0] - middle(box)[0]) / 10);
    own[far.indexOf(Math.min(...far))].push(no);
  }
  return own.every((p) => p.length === 1) ? own : offers.map(() => null);
}

const SCALE = 5; // pixels to a point: a picture of 120 points is 600 pixels wide

/** The pictures of one offer as a JPEG on white, cut to what is drawn. */
export async function cutPhoto(pdf, page, which, scale = SCALE, box = around(which.map((no) => page.images[no].box))) {
  const { data, width, height } = pdf.drawPictures(page.no, which, box, scale);
  return onWhite(data, width, height);
}

/** RGBA pixels → the JPEG the app shows: cut to what is drawn, a white margin, at most 800 pixels. */
export async function onWhite(data, width, height) {
  const { default: sharp } = await import('sharp');
  const cut = await sharp(data, { raw: { width, height, channels: 4 } }).flatten({ background: '#ffffff' })
    .trim({ background: '#ffffff', threshold: 12 }).png().toBuffer();
  return sharp(cut).resize({ width: 760, height: 760, fit: 'inside', withoutEnlargement: true })
    .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' })
    .jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
