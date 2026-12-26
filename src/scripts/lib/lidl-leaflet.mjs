// Lidl's printed weekly leaflet, page by page (2026-12-24). lidl-hellas.gr lists
// its offers as data (lib/lidl-reading), but not all of them: of the ~300 prices
// of a leaflet some 50 stand only on paper. The PDF is made by a design program,
// so its words are real text (lib/pdf-page) and a plain program can read them.
//
// Every offer is one block of lines with the same left edge
//
//     DELUXE                       ┐ name (LidlFontCondPro-Bold), the maker first
//     Τυρί Roquefort               ┘
//     100 g                        ┐ size, price per kilo, limit (LidlFontCondPro-Book, -Regular)
//     1 Kg = Από 29,90€ σε 23,90€  ┘
//
// and a price (LidlFontPrice) right of it or under it, with a label over it
// («-20%», «Με Lidl Plus», «Μόνο για λίγο») and the old price beside that. The
// leaflet proves itself: 23,90 € a kilo × 100 g is 2,39 €, and 2,99 € less 20% too.
//
// The file also holds words of older leaflets under the pictures («Από Πέμπτη
// 04.06.» beneath «Από Πέμπτη 17.12.»), so a word counts only when it can be SEEN.
//
// Pure: a page as lib/pdf-page reads it, and the same page drawn.
import { oneAlphabet } from './dm-words.mjs';
import { around, pairUp, troublesIn } from './leaflet-core.mjs';

const tall = (r) => r.box[3] - r.box[1];
const midX = (b) => (b[0] + b[2]) / 2;
const midY = (b) => (b[1] + b[3]) / 2;
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const shared = (a, b) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
const isOn = (box, [x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
const middle = (b) => [midX(b), midY(b)];
const number = (s) => Number(String(s).replace(',', '.'));

const PRICE = /^LidlFontPrice-/;
const NAME = /^LidlFontCondPro-Bold$/;
const DETAIL = /^LidlFontCondPro-(?:Book|Regular)$/;
const LABEL = /^LidlFontPro-Bold$/;
const OLD = /^LidlFontPro-Book$/;
const BADGE = /^LidlFontPro-BoldItalic$/;

// ── What can be seen ─────────────────────────────────────────────────────────

const SHADE = 60; // how far a pixel may be from the letter's colour (its edges are softer)
const SEEN = 0.04; // the thinnest line of the leaflet covers 5% of its box

/** The share of a word's box that shows its colour on the drawn page. */
function inkOf(run, { data, width, height }, scale) {
  const [r, g, b] = run.color.split(',').map(Number);
  const [x0, y0, x1, y1] = [Math.max(0, Math.floor(run.box[0] * scale)), Math.max(0, Math.floor(run.box[1] * scale)),
    Math.min(width, Math.ceil(run.box[2] * scale)), Math.min(height, Math.ceil(run.box[3] * scale))];
  let hit = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const k = (y * width + x) * 4;
      if (Math.abs(data[k] - r) + Math.abs(data[k + 1] - g) + Math.abs(data[k + 2] - b) < SHADE) hit++;
    }
  }
  return x1 > x0 && y1 > y0 ? hit / ((x1 - x0) * (y1 - y0)) : 0;
}

/**
 * The words of a page a shopper can see. `drawn` is the page as a picture
 * (`drawPage`). Of two words on the same spot the one painted last is seen.
 */
export function wordsSeen(page, drawn) {
  const scale = drawn.width / page.width;
  const inside = page.runs.filter(({ box: b }) => b[0] > -2 && b[1] > -2 && b[2] < page.width + 4 && b[3] < page.height + 2);
  const seen = inside.filter((r) => inkOf(r, drawn, scale) >= SEEN);
  return seen.filter((r) => !seen.some((o) => o !== r && o.z > r.z && o.color === r.color && shared(o.box, r.box) > 0.5 * area(r.box)));
}

// ── Prices, with what stands over and beside them ───────────────────────────

// The piece `b` goes on right after `a`, on the same height.
const goesOn = (a, b) => b[0] - a[2] > -6 && b[0] - a[2] < 14 && b[1] < a[3] && b[3] > a[1];
/**
 * «4,59€», in one piece or in several («1» «,» «85€»), «79€», «34,99€*». Cents that stand
 * apart without their comma («2» and a small «39€») are neither 239 € nor 39 €: value null.
 */
export function printedPrices(runs) {
  const parts = runs.filter((r) => PRICE.test(r.font)).sort((a, b) => a.box[0] - b.box[0]);
  const prices = [];
  for (const r of parts) {
    const p = prices.find((x) => !/€/.test(x.text) && goesOn(x.box, r.box) && r.color === x.color);
    if (p) {
      p.apart ||= /^\d/.test(r.text) && !/,/.test(p.text) && tall(r) < tall(p) * 0.8;
      p.text += r.text;
      p.box = around([p.box, r.box]);
    } else prices.push({ text: r.text, box: r.box, color: r.color, apart: false });
  }
  // The euros in another colour than the cents.
  const isRest = (p) => prices.some((o) => o !== p && /\d,?$/.test(o.text) && goesOn(o.box, p.box));
  return prices.map(({ apart, ...p }) => {
    const m = p.text.replace(/\s/g, '').match(/^(\d{1,4})(?:,(\d{2}))?€\*?$/);
    return { ...p, value: m && !apart && !isRest(p) ? Number(`${m[1]}.${m[2] ?? '00'}`) : null };
  });
}

const near = (a, b, by = 0.011) => Math.abs(a - b) < by;

/** Is `old` what the label says it is: «-20%» of 2,99 € is 2,39 €, «-1€» of 9,99 € is 8,99 €. */
export function labelFits({ price, percent, less }, old) {
  if (!(old > price)) return false;
  if (percent) return Math.abs((1 - price / old) * 100 - percent) < 1.2; // Lidl cuts the percentage down to a whole one
  return less ? near(old - less, price) : false;
}

const LABELS = [
  ['percent', /-\s*(\d{1,2})\s*%/], ['less', /-\s*(\d+(?:,\d{2})?)\s*€/],
  ['gift', /(\+?\s*\d+(?:,\d+)?(?:\s*\+\s*\d+)?\s*(?:%|g|kg|ml|L|τεμ\.?)?\s*Δώρο)/i],
];

function labelOf(runs, p) {
  // «Με Lidl Plus» over «-20%» over the price.
  const over = runs.filter((r) => LABEL.test(r.font) && r.box[0] > p.box[0] - 6 && r.box[0] < p.box[2] && r.box[3] < p.box[1] + 8 && r.box[1] > p.box[1] - 30)
    .sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const text = over.map((r) => r.text).join(' ').replace(/\s+/g, ' ').trim();
  const found = Object.fromEntries(LABELS.map(([key, pattern]) => [key, text.match(pattern)?.[1] ?? null]));
  return {
    label: text || null,
    plus: /Lidl Plus/i.test(text),
    percent: found.percent ? Number(found.percent) : null,
    less: found.less ? number(found.less) : null,
    gift: found.gift?.replace(/\s+/g, ' ').trim() ?? null,
  };
}

// Of the crossed-out numbers around a price the one its own label proves. «8,85€»
// also stands beside the next price; there no label speaks of it.
function oldPriceOf(runs, p) {
  const beside = runs.filter((r) => OLD.test(r.font) && /^\d{1,4}(?:,\d{2})?\s*€?$/.test(r.text)
    && r.box[0] > p.box[0] && r.box[0] < p.box[2] + 34 && r.box[1] > p.box[1] - 26 && r.box[1] < p.box[3]);
  const values = [...new Set(beside.map((r) => number(r.text.replace(/\s*€/, ''))))];
  const proven = values.filter((v) => labelFits(p, v));
  return proven.length === 1 ? proven[0] : null;
}

// ── Names, with what stands under them ──────────────────────────────────────

/** The lines of a page: pieces side by side on one height («1 Kg = Από» «29,90€» «σε 23,90€»). */
function linesOf(runs) {
  const lines = [];
  for (const r of runs.filter((x) => (NAME.test(x.font) || DETAIL.test(x.font)) && (tall(x) < 13 || x.text.length < 3)).sort((a, b) => a.box[0] - b.box[0])) {
    const bold = NAME.test(r.font);
    const line = lines.find((l) => l.bold === bold && l.color === r.color && Math.abs(midY(l.last) - midY(r.box)) < 4 && r.box[0] - l.box[2] > -3 && r.box[0] - l.box[2] < 9);
    if (line) { line.text += (r.box[0] - line.box[2] < 1.2 ? '' : ' ') + r.text; line.box = around([line.box, r.box]); line.last = r.box; } else lines.push({ text: r.text, box: r.box, last: r.box, bold, color: r.color });
  }
  return lines.sort((a, b) => a.box[1] - b.box[1]);
}

/** Lines with the same left edge, one under the other: first the name, then the rest. */
export function blocksOf(runs) {
  const blocks = [];
  for (const l of linesOf(runs)) {
    const follows = (b) => {
      const last = b.lines.at(-1);
      const down = l.box[1] - last.box[3];
      return last.color === l.color && Math.abs(b.left - l.box[0]) < 2.5 && down > -4 && down < 9 && !(l.bold && !last.bold);
    };
    const block = blocks.findLast(follows);
    if (block) block.lines.push(l);
    else blocks.push({ left: l.box[0], lines: [l] });
  }
  return blocks.filter((b) => b.lines[0].bold && b.lines.some((l) => l.bold && /\p{L}{2}/u.test(l.text)))
    .map(({ lines }) => {
      const texts = (bold) => lines.filter((l) => l.bold === bold).map((l) => oneAlphabet(l.text.replace(/\s+/g, ' ').trim()));
      return { box: around(lines.map((l) => l.box)), name: texts(true), details: texts(false) };
    });
}

const AMOUNT = String.raw`\d+(?:[.,]\d+)?\s*(?:[kκ]?g|ml|cl|l)(?![a-zα-ω])`;
// «100 g», «3 x 125 g», «105 g (3 τεμ.)», «375 g + 125 g δώρο», «2 + 1 δώρο», «5 + 1 δώρο x 330 ml», «Το κιλό».
const SIZE = new RegExp([
  String.raw`^(?:κ[άα]θε\s+)?συσκ(?:\.|ευασία)?(?:\s*\d.*)?$`,
  String.raw`^(?:κ[άα]θε|το)\s+τεμ(?:\.|άχιο)?$`,
  String.raw`^το\s+κιλό(?:\s*\(\d+\s*τεμ\.?\))?$`,
  String.raw`^(?:κ[άα]θε\s+(?:συσκ\.|τεμ\.)\s*)?(?:\d+\s*\+\s*\d+\s*δώρο\s+)?(?:\d+(?:\s*\+\s*\d+\s*δώρο)?\s*[xχ×]\s*)?${AMOUNT}(?:\s*[/+(]\s*(?:\d+\s*τεμ\.?|(?:\d+\s*[xχ×]\s*)?${AMOUNT})\s*\)?)*(?:\s*δώρο)?$`,
  String.raw`^\d+\s*\+\s*\d+\s*δώρο$`,
  String.raw`^\d+\s*(?:τεμ\.?|τεμάχια|ρολά|φύλλα|ζευγάρια)$`,
].join('|'), 'iu');
const UNIT = /1\s*([kκ]g|l|μεζ\.?|τεμ\.?)\s*=\s*(?:από\s*(\d+(?:,\d+)?)\s*€?\s*σε\s*)?(\d+(?:,\d+)?)\s*€?/iu;
const LIMIT = /^έως\s+\d+\s*\p{L}+\.?$/iu;
const PER = { k: 'kilo', κ: 'kilo', l: 'litre', μ: 'wash', τ: 'piece' };

/** «100 g», «1 Kg = Από 29,90€ σε 23,90€», «Έως 3 συσκ.» → what each line says. */
export function readDetails(details) {
  // The price per kilo runs over two or three lines when the column is narrow.
  const at = details.findIndex((t) => /^1\s*(?:[kκ]g|l|μεζ|τεμ)\S*\s*=/iu.test(t));
  // «10 τεμ. / 12 τεμ. /» goes on in the next line.
  const before = (at < 0 ? details : details.slice(0, at)).reduce((lines, t) => (/[/,]$/.test(lines.at(-1) ?? '') ? [...lines.slice(0, -1), `${lines.at(-1)} ${t}`] : [...lines, t]), []);
  const after = at < 0 ? [] : details.slice(at);
  const limit = [...before, ...after].find((t) => LIMIT.test(t)) ?? null;
  const unit = after.filter((t) => t !== limit).join(' ').match(UNIT);
  const words = before.filter((t) => t !== limit);
  return {
    size: words.filter((t) => SIZE.test(t)).join(' ') || null,
    kinds: words.filter((t) => !SIZE.test(t)),
    limit,
    // «1 Kg = 0€» is a slip of the leaflet, not a price.
    unit: unit && number(unit[3]) > 0 ? { per: PER[unit[1][0].toLowerCase()], value: number(unit[3]), old: unit[2] ? number(unit[2]) : null } : null,
  };
}

const TO_KILO = { g: 0.001, ml: 0.001, cl: 0.01, kg: 1, l: 1 };
const amount = (value, unit) => number(value) * TO_KILO[unit.toLowerCase().replace('κ', 'k')];

/** Kilos or litres a price is for: every weight «300 g 2 + 1 δώρο» or «500 g (450 g)» can mean. */
export function weightsOf(size) {
  const text = String(size ?? '').replace(/\s+/g, ' ');
  const found = [...text.matchAll(new RegExp(String.raw`(?:(\d+)(?:\s*\+\s*(\d+)\s*δώρο)?\s*[xχ×]\s*)?(\d+(?:[.,]\d+)?)\s*([kκ]?g|ml|cl|l)(?![a-zα-ω])`, 'giu'))]
    .map((m) => (Number(m[1] ?? 1) + Number(m[2] ?? 0)) * amount(m[3], m[4]));
  if (!found.length) return [];
  const pieces = text.match(/(?:^|[^x×χ\d]\s)(\d+)\s*\+\s*(\d+)\s*δώρο(?!\s*[xχ×])/iu);
  const times = pieces ? Number(pieces[1]) + Number(pieces[2]) : 1;
  return [...new Set([...found, found.reduce((a, b) => a + b, 0)].map((w) => Math.round(w * times * 1e6) / 1e6))];
}

/** Does the printed price per kilo agree? true / false, null when none is printed. */
export function priceFitsSize({ price, unit, size }) {
  if (!unit || (unit.per !== 'kilo' && unit.per !== 'litre')) return null;
  const weights = weightsOf(size);
  if (!weights.length) return null;
  // Both are rounded: the price to a cent, the price per kilo to a cent too.
  return weights.some((w) => Math.abs(price / w - unit.value) <= 0.006 / w + 0.011);
}

// ── Days ────────────────────────────────────────────────────────────────────

const DAY = /(\d{1,2})\.(\d{1,2})\./g;
/** «Από Τετάρτη 23.12.», «Κυριακή 27.12.», «Σάββατο 19.12. & Κυριακή 20.12.», «Από Πέμπτη 17.12. έως 24.12.» */
export function readDays(text) {
  const days = [...String(text ?? '').matchAll(DAY)].map((m) => ({ day: Number(m[1]), month: Number(m[2]) }));
  if (!days.length || days.length > 2) return null;
  const open = /^\s*από/iu.test(text);
  if (days.length === 2) return { from: days[0], until: days[1] };
  return open ? { from: days[0], until: null } : { from: days[0], until: days[0] };
}
const smallest = (boxes, box) => boxes.filter((b) => isOn(b, middle(box))).sort((a, b) => area(a) - area(b))[0] ?? null;

const apart = (a, b) => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);
/** «Από» «Δευ» «τ» «έρα» «28.» «12.»: written at an angle, so in pieces → each star as one text. */
function starsOf(runs) {
  let stars = [];
  for (const r of runs.filter((x) => BADGE.test(x.font))) {
    const hers = stars.filter((s) => s.some((o) => apart(o.box, r.box) < 10));
    stars = [...stars.filter((s) => !hers.includes(s)), [...hers.flat(), r]];
  }
  return stars.map((s) => {
    const lines = [];
    for (const r of s.toSorted((a, b) => a.box[0] - b.box[0])) {
      const line = lines.find((l) => Math.abs(midY(l[0].box) - midY(r.box)) < Math.max(tall(l[0]), tall(r)) / 2);
      if (line) line.push(r); else lines.push([r]);
    }
    const texts = lines.toSorted((a, b) => midY(a[0].box) - midY(b[0].box)).map((l) => l.map((r) => r.text).join(''));
    return { box: around(s.map((r) => r.box)), days: readDays(texts.join(' ').replace(/(\d)$/, '$1.')) };
  }).filter((s) => s.days);
}

const STRIP = /^(?:Από|[KΚ]υριακή|Σάββατο|Δευτέρα|Τρίτη|Τετάρτη|Πέμπτη|Παρασκευή)\s/u;
/**
 * The days printed on a page → a function: the days of what stands in this box.
 * The strip at the top («Από Τετάρτη 23.12.») rules the page. A front page has more
 * of them, each for what is under it: «Κυριακή 27.12.» over the left column. A star
 * («Από Δευτέρα 28.12.») rules the card it lies on: the smallest area that also holds
 * a price; the photo of a bouquet is one only where nothing is painted under it.
 */
function daysOf(runs, page, prices) {
  const strips = runs.filter((r) => LABEL.test(r.font) && STRIP.test(r.text) && readDays(r.text))
    .map((r) => ({ days: readDays(r.text), box: smallest(page.shapes.map((s) => s.box), r.box) ?? r.box }))
    .sort((a, b) => a.box[1] - b.box[1]);
  const cards = (of) => of.map((s) => s.box).filter((b) => area(b) > page.width * page.height * 0.05 && prices.some((p) => isOn(b, middle(p.box))));
  const stars = starsOf(runs).map((s) => ({ ...s, card: smallest(cards(page.shapes), s.box) ?? smallest(cards(page.images), s.box) }));
  const of = (box) => {
    const [x, y] = middle(box);
    const over = strips.findLast((s) => x >= s.box[0] && x <= s.box[2] && s.box[3] <= y);
    return stars.find((s) => s.card && isOn(s.card, [x, y]))?.days ?? (over ?? strips[0])?.days ?? null;
  };
  return { of, page: strips[0]?.days ?? null, stars: stars.length };
}

// ── A page ──────────────────────────────────────────────────────────────────

// Points between a name and its price: beside each other with the photo between
// them, or one over the other (a large price then begins a little further left).
const BESIDE = 130;
const UNDER = 45;
/**
 * One page → { no, offers, left, days, stars, printed }. An offer: { page, name:
 * [lines], size, kinds, limit, unit, price, plus, plusPrice, oldPrice, percent,
 * less, gift, label, days, nameBox, priceBox }. `left`: what was printed but is not
 * read for certain, with the reason. `days`: of the strip at the top, null without
 * one; `stars`: how many parts of the page have days of their own. `printed` counts
 * the prices.
 */
export function readPage(page, drawn) {
  const runs = wordsSeen(page, drawn);
  const left = [];
  const all = printedPrices(runs);
  for (const p of all.filter((x) => x.value == null)) left.push({ page: page.no, price: null, why: 'a price that is no number', seen: p.text });
  const prices = all.filter((p) => p.value != null).map((p) => ({ ...p, price: p.value, ...labelOf(runs, p) }));
  for (const p of prices) p.oldPrice = oldPriceOf(runs, p);

  // «54,99€» over «Με Lidl Plus 49,99€»: what everyone pays and what it costs with the app.
  const forAll = new Map();
  for (const p of prices.filter((x) => x.plus && !x.percent && !x.less)) {
    const over = prices.filter((o) => o !== p && !o.plus && o.price > p.price && tall(o) < tall(p) && p.box[1] - o.box[3] > -6 && p.box[1] - o.box[3] < 40 && Math.abs(o.box[0] - p.box[0]) < 20);
    if (over.length === 1) forAll.set(over[0], p);
  }
  const tags = prices.filter((p) => ![...forAll.values()].includes(p)).map((p) => (forAll.has(p) ? { ...p, percent: null, less: null, plusPrice: forAll.get(p).price, box: around([p.box, forAll.get(p).box]) } : p));

  const blocks = blocksOf(runs).filter((b) => b.details.length).map((b) => ({ ...b, ...readDetails(b.details) }));
  const cost = (p, b) => {
    if (b.box[0] > p.box[0] + 22) return Infinity; // a name is never right of its price
    const across = Math.max(0, p.box[0] - b.box[2]);
    const down = Math.max(0, p.box[1] - b.box[3], b.box[1] - p.box[3]);
    if (across > BESIDE || down > UNDER) return Infinity;
    const fits = priceFitsSize({ ...b, price: p.price });
    return Math.hypot(across, down * 2) / 2 + (fits === true ? 0 : fits === false ? 40 : 10);
  };
  const days = daysOf(runs, page, tags);
  const pairs = pairUp(tags, blocks, cost);
  // Further apart, with a large photo between them, only the price per kilo proves
  // it: when one name fits one price and nothing else is left that does.
  const alone = blocks.filter((b) => ![...pairs.values()].includes(b));
  for (const p of tags.filter((x) => !pairs.has(x))) {
    const hers = alone.filter((b) => priceFitsSize({ ...b, price: p.price }));
    if (hers.length === 1 && tags.filter((x) => !pairs.has(x) && priceFitsSize({ ...hers[0], price: x.price })).length === 1) pairs.set(p, hers[0]);
  }
  const offers = [];
  for (const p of tags) {
    const b = pairs.get(p);
    if (!b) { left.push({ page: page.no, price: p.price, why: 'no name is printed beside the price' }); continue; }
    offers.push({
      page: page.no, name: b.name, size: b.size, kinds: b.kinds, limit: b.limit, unit: b.unit,
      price: p.price, plus: p.plus, plusPrice: p.plusPrice ?? null, oldPrice: p.oldPrice, percent: p.percent, less: p.less, gift: p.gift, label: p.label,
      days: days.of(p.box), nameBox: b.box, priceBox: p.box,
    });
  }
  return { no: page.no, offers, left, days: days.page, stars: days.stars, printed: all.length };
}

/**
 * Why a leaflet cannot be trusted, in words; [] when it can. It proves itself: every
 * second price also says what a kilo costs, and beside «-20%» stands what it cost
 * before. On 2026-12-24 that agreed for 572 of 577.
 */
export function troublesOf(pages, read) {
  const offers = read.flatMap((r) => r.offers);
  const labelled = offers.filter((o) => o.percent || o.less);
  const bare = labelled.filter((o) => o.oldPrice == null).length;
  return [
    !read.some((r) => r.days) && 'no page says on which days it holds',
    ...troublesIn({ pages, offers, fits: priceFitsSize, left: read.flatMap((r) => r.left), fewest: 60, proven: 0.3 }),
    bare > labelled.length * 0.2 && `${bare} of ${labelled.length} labels like «-20%» have no old price that fits`,
  ].filter(Boolean);
}
