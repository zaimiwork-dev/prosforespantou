// Read the retail barcode printed in a product photo, with the local ZXing
// reader (zxing-wasm, MIT; the wasm file ships in node_modules, so no network
// and no AI). Owner 2026-12-19: «we need to extract the barcode from the
// supermarkets, one way or another». Σκλαβενίτης publishes no GTIN anywhere,
// but its own product photos show the back of the pack.
//
// Measured 12-19 on Σκλαβενίτης photos: the reader misses a small barcode on
// the whole photo (it scales the photo down) and on enlarged pieces, and finds
// it on 260–480 px pieces cut at the photo's own scale. So: the whole photo
// first, then overlapping 480 px tiles, never enlarged.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

const require = createRequire(import.meta.url);
prepareZXingModule({
  overrides: { wasmBinary: fs.readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer },
  fireImmediately: true,
});

// Naming formats in the options stopped detection (12-19), so every format is
// read and only EAN/UPC results are kept.
const OPTS = { tryHarder: true, maxNumberOfSymbols: 4 };
const RETAIL = /^(EAN|UPC)/i;
const TILE = 480;
const TILES_AT = 1080;
const BIG_TILE = 960;

const retail = (results) => [...new Set(results.filter((r) => r.isValid && RETAIL.test(r.format)).map((r) => r.text))];

/** Overlapping tile origins along one side: half-tile steps, the far edge included. */
export function tileStarts(length, tile = TILE) {
  if (length <= tile) return [0];
  const out = [];
  for (let v = 0; v + tile < length; v += Math.round(tile / 2)) out.push(v);
  out.push(length - tile);
  return [...new Set(out)];
}

/**
 * buf: image bytes (jpg/png). → { codes, hits } — hits[code] = how many of the
 * reads (whole photo, smaller copy, each overlapping tile) found it.
 *
 * Every read is done, none skipped: a misread can pass the check digit (12-19:
 * 9740968401655 next to Lurpak's real 5740900401655 on one photo), and a real
 * barcode is found by several overlapping reads while a misread is found once
 * (lib/photo-barcode-rules wants 2 reads, or another store, to confirm it).
 */
export async function readPhotoBarcodes(buf) {
  const hits = {};
  const add = (results) => { for (const c of retail(results)) hits[c] = (hits[c] ?? 0) + 1; };
  add(await readBarcodes(new Uint8Array(buf), OPTS));
  let img = buf;
  let { width: W, height: H } = await sharp(buf).metadata();
  if (W && H) {
    // A big photo (2160 px) is read whole at its own size — that alone found 2
    // barcodes the 1080 px photo hid — and tiled at 1080 px: 480 px tiles of
    // the 2160 px photo took 5× as long and found nothing more (12-19, 26 photos).
    if (Math.max(W, H) > TILES_AT * 1.2) {
      const scale = TILES_AT / Math.max(W, H);
      W = Math.round(W * scale);
      H = Math.round(H * scale);
      img = await sharp(buf).resize(W, H).png().toBuffer();
      add(await readBarcodes(new Uint8Array(img), OPTS));
    }
    await addTiles(img, W, H, Math.min(TILE, W, H), add);
    // A barcode found once on a big photo (often by the whole 2160 px read
    // alone) is read again in 960 px tiles at full size: 4 and 8 tiles found
    // the two such barcodes of the 12-19 test, and nothing new on 24 photos
    // without one — so only as a second look.
    const { width: BW, height: BH } = await sharp(buf).metadata();
    if (img !== buf && Object.values(hits).some((n) => n < 2)) await addTiles(buf, BW, BH, Math.min(BIG_TILE, BW, BH), add);
  }
  return { codes: Object.keys(hits), hits };
}

async function addTiles(img, W, H, tile, add) {
  for (const y of tileStarts(H, tile)) {
    for (const x of tileStarts(W, tile)) {
      const png = await sharp(img).extract({ left: x, top: y, width: tile, height: tile }).png().toBuffer();
      add(await readBarcodes(new Uint8Array(png), OPTS));
    }
  }
}
