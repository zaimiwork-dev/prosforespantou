// ΑΒ's paper leaflet, read by an ordinary program (2026-12-23; the owner wants
// the app not to depend on AI). The PDF comes out of a design program, so every
// name and price in it is real text with a place on the page (lib/pdf-page).
// This file knows how ΑΒ lays a page out; nothing here talks to the internet or
// the database.
//
// One offer is a white card: the name at the top (maker in capitals, then what
// it is and its size), a RED box with the price and what it buys («η συσκ.»,
// «το κιλό», «οι 2 συσκ.»), a yellow tag on the box («ΜΟΝΟ», «4,50€ -50%»,
// «1+1 ΔΩΡΟ») and the price per kilo or litre in grey underneath. A card may
// hold several products. A BLUE box is «κάθε μέρα χαμηλή τιμή» and a price
// without a box is the ordinary one (usually with card points): not offers.
//
// What cannot be read for certain is left out and reported, never guessed. The
// leaflet proves itself: price ÷ size has to be the price per kilo it prints.

import { DRAINED_RE, foldSizes } from '../../lib/pack-info.ts';
import { around, troublesIn } from './leaflet-core.mjs';

const PRICE_FONT = /^CFDin/;
const NAME_FONT = /AstyCF-(?:Medium|Book|Bold)$/;
const BLACK = '0,0,0';
const RED = '237,29,36';
const YELLOW = '255,203,5';
const BLUE = '40,170,225';

const tall = (r) => r.box[3] - r.box[1];
const wide = (r) => r.box[2] - r.box[0];
const midX = (r) => (r.box[0] + r.box[2]) / 2;
const midY = (r) => (r.box[1] + r.box[3]) / 2;
const holds = (box, x, y) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
const isOn = (box, r) => holds(box, midX(r), midY(r));
const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ').trim();

/** What a price buys, from the words under it: 'one' pack, 'x2' packs, a 'kilo', a 'litre', a square 'metre'. */
export function perOf(label) {
  const t = fold(label);
  if (/^(?:το|ανα)?\s*κιλο/.test(t)) return 'kilo';
  if (/^(?:το|ανα)?\s*λιτρο/.test(t)) return 'litre';
  if (/^(?:το|ανα)?\s*(?:m2|m²|τ\.?μ|μετρο)/.test(t)) return 'metre';
  const several = t.match(/^(?:οι|τα)\s*(\d+)\s*(?:συσκ|τεμ|φιαλ)/);
  if (several) return `x${several[1]}`;
  if (/^(?:η|το|ανα)?\s*(?:συσκ|φιαλη|τεμ|κιβωτιο|σετ|ζευγαρι)/.test(t)) return 'one';
  return null;
}

/** Every price of a page: the euros in tall digits, the cents small and raised beside them. */
export function printedPrices(runs) {
  const digits = runs.filter((r) => PRICE_FONT.test(r.font));
  const out = [];
  for (const whole of digits) {
    if (!/^\d{1,3}$/.test(whole.text)) continue;
    const h = tall(whole);
    const cents = digits
      .filter((r) => /^\d{2} ?€$/.test(r.text) && r.box[0] >= whole.box[2] - 1 && r.box[0] - whole.box[2] < h * 0.6
        && Math.abs(r.box[1] - whole.box[1]) < h * 0.25 && tall(r) < h * 0.8)
      .sort((a, b) => a.box[0] - b.box[0])[0];
    if (!cents) continue;
    const label = digits
      .filter((r) => perOf(r.text) && r.box[1] >= cents.box[3] - 2 && r.box[1] < whole.box[3] + h * 0.35
        && midX(r) > whole.box[2] - 2 && midX(r) < cents.box[2] + h * 0.8 && tall(r) < h * 0.5)
      .sort((a, b) => a.box[1] - b.box[1])[0];
    out.push({
      value: Number(`${whole.text}.${cents.text.slice(0, 2)}`),
      height: h,
      bold: /Bold/.test(whole.font),
      color: whole.color,
      label: label?.text ?? null,
      per: perOf(label?.text),
      box: around([whole.box, cents.box, ...(label ? [label.box] : [])]),
    });
  }
  return out;
}

// The font draws «ό» of a word in capitals as a plain «Ο», but the file keeps
// «ΧΟΙΡΙΝΌ»: Greek capitals carry no accent.
const capitals = (s) => s.replace(/[Α-ΩΆΈΉΊΌΎΏ]{2,}/g, (w) => w.normalize('NFD').replace(/\u0301/g, '').normalize('NFC'));

// Runs on one baseline with a word's gap between them are one printed line.
function linesOf(runs) {
  const lines = [];
  // The raised «2» of «2,9m²» comes last: by then its line exists.
  const usual = (r) => tall(r) >= 6.2 || !/^\d{1,2}$/.test(r.text);
  for (const r of [...runs].sort((a, b) => usual(b) - usual(a) || a.box[3] - b.box[3] || a.box[0] - b.box[0])) {
    const raised = !usual(r);
    const line = lines.find((l) => (raised
      ? r.box[1] >= l.box[1] - 3 && r.box[3] <= l.box[3] + 1 && l.runs.some((o) => Math.abs(r.box[0] - o.box[2]) < 2.5)
      : Math.abs(l.baseline - r.box[3]) < Math.max(3, tall(r) * 0.45) && r.box[0] - l.box[2] < 9 && l.box[0] - r.box[2] < 9));
    if (line) {
      line.runs.push(r);
      line.box = around([line.box, r.box]);
    } else {
      lines.push({ runs: [r], box: r.box, baseline: r.box[3] });
    }
  }
  for (const l of lines) {
    l.runs.sort((a, b) => a.box[0] - b.box[0]);
    // «ΧΟΙΡΙΝ» «Ό»: a letter of a word can be drawn on its own, so a space is a
    // gap in proportion to the letters, not just a new run.
    const space = 0.25 * Math.max(...l.runs.map(tall));
    l.text = capitals(l.runs.reduce((s, r, i) => s + (i && r.box[0] - l.runs[i - 1].box[2] > space ? ' ' : '') + r.text, ''))
      .replace(/(\d\s?m) ?2(?=\s|$)/g, '$1²');
  }
  return lines.sort((a, b) => a.box[1] - b.box[1]);
}

// Lines right under each other that share an edge are one block of text.
function blocksOf(lines) {
  const blocks = [];
  for (const l of lines) {
    const block = blocks.find((b) => {
      const last = b.lines[b.lines.length - 1];
      const gap = l.box[1] - last.box[3];
      const near = gap > -3 && gap < Math.max(tall(l), tall(last)) * 1.1;
      const edge = Math.abs(l.box[0] - b.box[0]) < 5 || Math.abs(l.box[2] - b.box[2]) < 5 || Math.abs(midX(l) - midX(b)) < 5;
      return near && edge;
    });
    if (block) {
      block.lines.push(l);
      block.box = around([block.box, l.box]);
    } else {
      blocks.push({ lines: [l], box: l.box });
    }
  }
  return blocks;
}
const textOf = (block) => block.lines.map((l) => l.text).join(' ');

const DATES = /^απ[οό]\s+\S+\s+(\d{1,2})\/(\d{1,2})\s+[εέ]ως\s+\S+\s+(\d{1,2})\/(\d{1,2})$/i;
/** «Από Δευτέρα 14/12 έως Πέμπτη 24/12», alone on its line → '14/12-24/12'. */
export function printedDates(text) {
  const m = String(text ?? '').replace(/\s+/g, ' ').trim().match(DATES);
  return m ? `${m[1]}/${m[2]}-${m[3]}/${m[4]}` : null;
}
// The period of a card or a page: null when none is printed, 'several' when it is
// not clear which one an offer has.
const periodOf = (lines) => {
  const all = [...new Set(lines.map((l) => printedDates(l.text)).filter(Boolean))];
  return all.length > 1 ? 'several' : all[0] ?? null;
};
/** The leaflet's own period, at the top of its cover: for every offer without dates of its own. */
export const coverDates = (page) => printedDates(linesOf(page.runs).find((l) => printedDates(l.text))?.text);

const isUpright = (r) => tall(r) < 22 || r.text.length < 4 || wide(r) > tall(r);
const SMALL_PRINT = /^απολαυστε υπευθυνα$|^οι τιμεσ ισχυουν|^\*?βρειτε αναλυτικεσ/;
const isMain = (p) => p.bold && p.height >= 20;

/**
 * The white cards of a page, the one painted last first: ΑΒ lays a big card for
 * three products over the empty cards of the page's template.
 */
export function cardsOf(page) {
  return page.shapes
    .filter((s) => s.color === '255,255,255' && s.segments >= 5 && wide(s) > 90 && tall(s) > 50 && s.box[0] > -5 && s.box[2] < page.width + 5)
    .map((s) => s.box)
    .reverse();
}

/**
 * One page → { offers, left }. `left` says what was printed but could not be
 * read for certain, with the reason.
 */
export function readPage(page) {
  const runs = page.runs.filter((r) => r.box[0] > -5 && r.box[2] < page.width + 5);
  const lines = linesOf(runs.filter((r) => isUpright(r) && !PRICE_FONT.test(r.font)));
  const prices = printedPrices(runs);
  const cards = cardsOf(page);
  const sheet = {
    page, runs, lines, prices,
    dates: periodOf(lines.filter((l) => !cards.some((c) => isOn(c, l)))),
  };
  const at = (card) => ({ card, mains: prices.filter((p) => isMain(p) && isOn(card, p)) });

  const offers = [];
  const left = [];
  const done = new Set();
  const miss = (m, why, seen) => left.push({ page: page.no, price: m.value, why, ...(seen ? { seen } : {}) });
  for (const main of prices.filter(isMain)) {
    if (done.has(main)) continue;
    const under = cards.filter((c) => isOn(c, main));
    if (!under.length) { done.add(main); miss(main, 'the price is not on a card'); continue; }
    const { mains } = at(under[0]);
    mains.forEach((m) => done.add(m));
    const top = readCard(sheet, { card: under[0], mains });
    if (top.offers) { offers.push(...top.offers); continue; }
    // The wine pages paint one white sheet over all their cards. Then every
    // price must have a small card of its own with one name at its top.
    const each = mains.map((m) => {
      const small = cards.filter((c) => c !== under[0] && isOn(c, m)).map(at).find((c) => c.mains.length === 1);
      const read = small && readCard(sheet, small).offers;
      return read?.length === 1 && read[0].nameBox[1] - read[0].card[1] < 25 ? read[0] : null;
    });
    if (each.every(Boolean)) offers.push(...each);
    else for (const m of mains) miss(m, top.why, top.seen);
  }
  // Tall digits on a red box that became no price: its cents are printed in a new way.
  const reds = page.shapes.filter((s) => s.color === RED).map((s) => s.box);
  for (const r of runs) {
    if (/^CFDin.*Bold/.test(r.font) && tall(r) >= 20 && /^\d{1,3}(?:,(?:\d{2} ?€?)?)?$/.test(r.text) && reds.some((b) => isOn(b, r)) && !prices.some((p) => isOn(p.box, r))) {
      miss({ value: null }, 'a price that was not understood', r.text);
    }
  }
  // A small price inside a yellow bubble («ΦΑΡΙΝΑ» on p. 4): the product's name
  // is only in its photo.
  const bubbles = page.shapes.filter((s) => s.color === YELLOW).map((s) => s.box);
  for (const p of prices) {
    if (p.bold && !isMain(p) && p.color === BLACK && bubbles.some((b) => isOn(b, p)) && !offers.some((o) => o.single === p.value)) {
      miss(p, 'no name is printed beside the price');
    }
  }
  return { offers, left };
}

function readCard({ page, runs, lines, prices, dates }, { card, mains }) {
  const own = lines.filter((l) => isOn(card, l) && !SMALL_PRINT.test(fold(l.text)));
  const cardDates = periodOf(own);
  // A name is black, in the name font. A line with red or slanted words in it is
  // a note about other products («Σούπερ τιμές σε όλα …», «-35% ΙΣΧΥΕΙ …»).
  const blocks = blocksOf(own.filter((l) => !printedDates(l.text)));
  const every = (b, test) => b.lines.every((l) => l.runs.every(test));
  const plain = blocks.filter((b) => every(b, (r) => NAME_FONT.test(r.font) && r.color === BLACK));
  const about = blocks.filter((b) => !every(b, (r) => r.color !== RED && !/Obl$/.test(r.font))).map(textOf);

  // Prices side by side are one row; the names of a row stand above or beside
  // it, at one height.
  const rows = [];
  for (const m of [...mains].sort((a, b) => midY(a) - midY(b))) {
    const row = rows.find((r) => Math.abs(midY(r[0]) - midY(m)) < 25);
    if (row) row.push(m); else rows.push([m]);
  }
  const pairs = [];
  const heads = new Set();
  let from = card[1];
  for (const row of rows) {
    row.sort((a, b) => midX(a) - midX(b));
    const until = Math.max(...row.map((m) => m.box[3]));
    const inside = plain.filter((b) => b.box[1] >= from - 2 && b.box[1] < until);
    const first = Math.min(...inside.map((b) => b.box[1]));
    const names = inside.filter((b) => b.box[1] < first + 14).sort((a, b) => a.box[0] - b.box[0]);
    names.forEach((b) => heads.add(b));
    if (names.length === row.length) {
      // As many prices as names, but not each other's: one name is a logo and another price
      // a picture. A price stands under its name or right of it, before the next name.
      if (row.some((m, i) => m.box[2] < names[i].box[0] || midX(m) > (names[i + 1]?.box[0] ?? Infinity))) return { why: 'a price stands beside another name', seen: plain.map(textOf).join(' / ') };
      row.forEach((m, i) => pairs.push([m, names[i], row]));
    }
    // One price for several jars side by side («DULCE», three flavours of 180g).
    else if (row.length === 1 && names.length > 1 && names.length <= 4) names.forEach((n) => pairs.push([row[0], n, row]));
    else return { why: `${row.length} price(s) and ${names.length} name(s) on the card`, seen: plain.map(textOf).join(' / ') };
    from = until;
  }

  // Black text that is no name: a condition («Σε επιλεγμένα καταστήματα»).
  const conditions = plain.filter((b) => !heads.has(b)).map(textOf);
  const offers = pairs.map(([main, head, row]) => {
    const nearest = (p) => p !== main && isOn(card, p) && row.every((o) => Math.abs(midX(o) - midX(p)) >= Math.abs(midX(main) - midX(p)));
    const unit = prices.find((p) => p.bold && !isMain(p) && p.per && nearest(p) && p.box[1] > main.box[3] - 4 && p.box[1] < main.box[3] + 40) ?? null;
    const beside = prices.find((p) => !p.bold && p.per === 'one' && nearest(p) && Math.abs(midY(p) - midY(main)) < 12 && midX(p) < midX(main)) ?? null;
    const under = page.shapes.filter((s) => s.color && s.color !== '255,255,255' && wide(s) < 170 && isOn(s.box, main)).pop();
    const tag = tagOf(page, runs, prices, main);
    return {
      page: page.no,
      kind: main.color === BLACK ? 'plain' : under?.color === RED ? 'offer' : under?.color === BLUE ? 'everyday' : 'unknown',
      lines: head.lines.map((l) => l.text),
      price: main.value,
      per: main.per,
      label: main.label,
      unitPrice: unit ? { value: unit.value, per: unit.per } : null,
      ...tag,
      single: tag.single ?? beside?.value ?? null,
      dates: cardDates ?? dates,
      conditions,
      about,
      card,
      priceBox: main.box,
      nameBox: head.box,
    };
  });
  const shared = pairs.length > mains.length;
  if (shared && !offers.every((o) => priceFitsSize(o) === true)) return { why: 'one price for several names, not proven by the price per kilo', seen: plain.map(textOf).join(' / ') };
  return { offers };
}

// The yellow tag on top of a price: «ΜΟΝΟ», the old price with the percentage,
// «1+1 ΔΩΡΟ», «ΟΙ 2 ΣΥΣΚ. -35%», «0,82€ η συσκ. 2+1 ΔΩΡΟ».
function tagOf(page, runs, prices, main) {
  const box = page.shapes
    .filter((s) => s.color === YELLOW && s.box[1] < main.box[1] && s.box[3] > main.box[1] - 30 && Math.abs(midX(s) - midX(main)) < 45 && wide(s) < 140)
    .sort((a, b) => Math.abs(midX(a) - midX(main)) - Math.abs(midX(b) - midX(main)))[0]?.box;
  if (!box) return { tag: null, oldPrice: null, single: null, percent: null, gift: null };
  const inTag = prices.filter((p) => p !== main && p.color === BLACK && isOn(box, p));
  const words = linesOf(runs.filter((r) => PRICE_FONT.test(r.font) && r.color === BLACK && isOn(box, r) && !inTag.some((p) => isOn(p.box, r))));
  const tag = words.map((l) => l.text).join(' ').trim() || null;
  const percent = tag?.match(/[-–](\d{1,2}) ?%/);
  const gift = tag?.match(/(\d)\s*\+\s*(\d)/);
  return {
    tag,
    oldPrice: inTag.find((p) => !p.per)?.value ?? null,
    single: inTag.find((p) => p.per === 'one')?.value ?? null,
    percent: percent ? Number(percent[1]) : null,
    gift: gift ? { pay: Number(gift[1]), free: Number(gift[2]) } : null,
  };
}

const TIMES = { kg: 1000, κιλ: 1000, κγ: 1000, lt: 1000, λιτρ: 1000, l: 1000, cl: 10 };
/** Kilos, litres, square metres or pieces in a printed name. «2x250g» is half a kilo, «12 τεμάχια 120g» says both. */
export function sizesOf(text) {
  const t = fold(text).replace(/(\d),(\d)/g, '$1.$2');
  const out = [];
  for (const m of t.matchAll(/(?:(\d+)\s*[x×χ*]\s*)?(\d+(?:\.\d+)?)\s*(kg|κιλ|κγ|gr|γρ|g(?![a-z])|ml|lt|λιτρ|l(?![a-z])|cl)/g)) {
    out.push({ kind: /^(?:kg|κιλ|κγ|gr|γρ|g)$/.test(m[3]) ? 'kilo' : 'litre', amount: (Number(m[2]) * (TIMES[m[3]] ?? 1) * Number(m[1] ?? 1)) / 1000 });
  }
  for (const m of t.matchAll(/(?:(\d+)\s*[x×χ*]\s*)?(\d+)\s*(?:τεμ|τμχ|ρολ|φυλλ|καψ|φακ)/g)) out.push({ kind: 'one', amount: Number(m[2]) * Number(m[1] ?? 1) });
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:m²|m2)/g)) out.push({ kind: 'metre', amount: Number(m[1]) });
  return out;
}

/**
 * The leaflet's own proof: price ÷ size = the price per kilo, litre or piece it
 * prints. true, false, or null when it prints none (or the name has no size).
 */
export function priceFitsSize(o) {
  if (!o.unitPrice) return null;
  const packs = Number(o.per?.match(/^x(\d+)$/)?.[1] ?? 1);
  const sizes = sizesOf(o.lines.join(' ')).filter((s) => s.kind === o.unitPrice.per && s.amount > 0);
  if (!sizes.length) return null;
  // Both numbers are rounded to a cent, which is a lot on «0,01€ το τεμ.». A tin
  // of mushrooms is priced by its drained weight, 55 % of the size and up.
  const slack = 0.02 + 0.006 / o.unitPrice.value;
  const least = DRAINED_RE.test(foldSizes(o.lines.join(' '))) ? 0.55 : 1;
  return sizes.some((s) => {
    const share = o.price / o.unitPrice.value / (s.amount * packs);
    return share >= least - slack && share <= 1 + slack;
  });
}

/** The printed percentage against the two printed prices: true, false, or null when one of them is missing. */
export function percentFits(o) {
  if (!o.percent || !o.oldPrice) return null;
  return Math.abs(100 * (1 - o.price / o.oldPrice) - o.percent) <= 1.2;
}

/** The leaflets ab.gr lists (html of /promotions/leaflet) → their addresses at its viewer. */
export function leafletLinks(html) {
  const data = String(html ?? '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!data) return [];
  const links = new Set();
  // The page is built from parts with random names; a leaflet is the `link` of one of them.
  JSON.parse(data, (key, value) => {
    if (key === 'link' && /^https:\/\/view\.publitas\.com\/[^/]+\/[^/?#]+/.test(value)) links.add(value);
    return value;
  });
  return [...links];
}

/** The PDF behind a leaflet (html of its viewer), or null. */
export const pdfLink = (html) => String(html ?? '').match(/https:[^"'\\ <>]+?\.pdf[^"'\\ <>]*/)?.[0].replace(/&amp;/g, '&') ?? null;

/**
 * Was this leaflet really read? → what is wrong with it, nothing when all is well.
 * ΑΒ can change its design any week; then no offer of it may reach a shopper.
 * Leaflet 14/12–02/01: 247 of 251 prices agree with the price per kilo beside
 * them, 7 of 341 prices could not be read, 1 page of 57 has no words.
 */
export function troublesOf({ pages, offers, left, dates }) {
  const unread = left.length + offers.filter((o) => o.kind === 'unknown').length;
  return [
    !dates && 'no dates on the cover',
    ...troublesIn({ pages, offers, sold: offers.filter((o) => o.kind === 'offer'), fits: priceFitsSize, left, unread, printed: offers.length + left.length, fewest: 5, proven: 0.4 }),
  ].filter(Boolean);
}
