// One page of a picture leaflet (Μασούτης) → what is printed on it (2026-12-31).
//
// The page was read several times (lib/paper-words says why). Here the readings of one
// spot vote, and the page's own arithmetic decides which name belongs to which price:
// price ÷ size has to be the price per kilo that is printed under it.
//
// How such a page is laid out: the photo, the price in a red circle to its right, under
// the circle «ΤΙΜΗ/ΚΙΛΟ: 13,96€» or «ΤΟ ΤΕΜ.», the name under the photo in one to five
// lines. Or the circle says -20%, the price is black, the old one small above it and
// under it «ΤΙΜΗ/ΚΙΛΟ: 9,50€/6,17€», the old one struck out in both. Notices («Οι τιμές αφορούν…») run in small letters along the bottom of a frame.
//
// Pure: no database, no internet. A box is [x0, y0, x1, y1] in pixels of the page.
import { netQuantity } from '../../lib/pack-info.ts';
import { around, gap, pairUp } from './leaflet-core.mjs';
import { bestLines, readLine, shapeOf } from './paper-words.mjs';

const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const tall = (b) => b[3] - b[1];
const away = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]);
const box = (words) => around(words.map((w) => w.b));

/** The words of a reading, and each two that touch as one: «1,1» «5€» is 1,15€. */
const pieces = (words) => words.flatMap((w, i) => {
  const next = words[i + 1];
  return next && next.b[0] - w.b[2] < 0.35 * tall(w.b) && tall(next.b) > 0.4 * tall(w.b) ? [w, { t: w.t + next.t, b: box([w, next]) }] : [w];
});

/** Readings of one spot are one: → [{ b, votes: Map value → times, value, sure }] */
function vote(found, near) {
  const spots = [];
  for (const f of found.sort((a, b) => b.weight - a.weight)) {
    let spot = spots.find((s) => away(s.b, f.b) < near || gap(s.b, f.b) === 0);
    if (!spot) { if (f.weak) continue; spots.push(spot = { b: f.b, votes: new Map(), first: f }); }
    spot.votes.set(f.value, (spot.votes.get(f.value) ?? 0) + f.weight);
    if (f.lang === 'en') (spot.english ??= []).push(f.value);
  }
  return spots.map(({ b, votes, first, english = [] }) => {
    const [[value, most], [, second] = [null, 0]] = [...votes].sort((x, y) => y[1] - x[1]);
    return { b, value, english: english.length ? english.includes(value) : null, votes: most, sure: most >= 2 && most >= 2 * second, lead: most / Math.max(second, 0.5), mark: first.mark, others: [...votes.keys()].filter((v) => v !== value) };
  });
}

const BIG = 36;
const MINUS = /^[-–—¯‾_~]/;
/** The prices in the circles, in cents. */
export function bigPrices(readings) {
  const found = [];
  for (const { words, lang } of readings) for (const w of pieces(words)) {
    if (tall(w.b) < BIG || MINUS.test(w.t) || /%|\/[0ΟO]/.test(w.t)) continue;
    const t = w.t.replace(/[ΟOοo]/g, '0').replace(/[Ιl|](?=[\d,])/g, '1');
    const m = t.match(/^[^\d-]?(\d{1,3})[,.](\d{2})[^\d%]{0,2}$/);
    if (m) { found.push({ value: +m[1] * 100 + +m[2], b: w.b, weight: 1, lang }); continue; }
    const whole = t.match(/^[^\d-]?(\d{1,3})[€ε]$/);
    // «254€» can be 2,54 with an unread comma: it backs a price, it does not make one.
    if (whole) found.push({ value: whole[1].length === 3 ? +whole[1] : +whole[1] * 100, b: w.b, weight: whole[1].length === 3 ? 0.5 : 1, weak: whole[1].length === 3 });
  }
  // The cents are printed smaller: «84€» can be the end of 0,84€. A price without cents
  // has to be seen again and again, or be proven by what is printed around it (readPage).
  return vote(found, 45).map((p) => (p.value % 100 === 0 && p.value > 0 && (p.votes < 5 || p.lead < 4) ? { ...p, sure: false } : p));
}

const PER = [['kilo', /Κ[ΙI]Λ[ΟO]/], ['litre', /Λ[ΙI]ΤΡ[ΟO]/], ['piece', /[ΤΠ]ΕΜ|ΜΕΖ|ΦΥΛΛ|ΠΛΥΣ|ΜΕΤΡ/]];
const upper = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
/** «ΤΙΜΗ/ΚΙΛΟ: 13,96€» → { per: 'kilo', value: 1396 } */
export function unitPrices(readings) {
  const found = [];
  for (const { words } of readings) {
    const at = words.findIndex((w) => /Τ[ΙI1l]ΜΗ/.test(upper(w.t)));
    if (at < 0) continue;
    const from = words.slice(at);
    const text = upper(from.map((w) => w.t).join(' '));
    const per = PER.find(([, re]) => re.test(text))?.[0];
    const m = text.replace(/[ΟO](?=[\d,]|\d)/g, '0').match(/[:.;•]\s*(\d{1,3})\s?[,.]\s?(\d{2})/) ?? text.match(/\s(\d{1,3})\s?[,.]\s?(\d{2})/) ?? text.match(/[:.;•]\s*(\d{1,3})()\s?€/); // «ΤΙΜΗ/ΚΙΛΟ: 6€»
    if (per && m) found.push({ value: `${per} ${+m[1] * 100 + +m[2]}`, b: box(from.slice(0, 3)), weight: 1 });
  }
  // «9,50€/6,17€» in a row of its own, under «ΤΙΜΗ/ΚΙΛΟ:»: the second is today's.
  const heads = readings.flatMap(({ words }) => words.filter((w) => /Τ[ΙI1l]ΜΗ/.test(upper(w.t))).map((w) => ({ w, per: PER.find(([, re]) => re.test(upper(words.map((v) => v.t).join(' '))))?.[0] }))).filter((h) => h.per);
  for (const { words } of readings) for (let i = 0; i < words.length; i++) for (let n = 1; n <= 3 && i + n <= words.length; n++) {
    const some = words.slice(i, i + n); const b = box(some);
    // The stroke through the old one makes letters of its digits: «54ΐθ9€Ι49,80€».
    const m = some.map((w) => w.t).join('').replace(/[ΟOοo]/g, '0').match(/^\d(?:[\d,.]{2,5}\D{1,3}?|\S{2,7}€[/ΙIl|1])(\d{1,3})[,.ι](\d{2})[€ε]?$/);
    const head = m && tall(b) < BIG && heads.find((h) => mid(b)[1] - mid(h.w.b)[1] > 8 && mid(b)[1] - mid(h.w.b)[1] < 45 && Math.abs(mid(b)[0] - mid(h.w.b)[0]) < 80);
    if (head) found.push({ value: `${head.per} ${+m[1] * 100 + +m[2]}`, b, weight: 1 });
  }
  return vote(found, 40).map((s) => ({ ...s, per: s.value.split(' ')[0], value: +s.value.split(' ')[1] }));
}

const drawn = (t) => shapeOf(t).replace(/[^\p{L}\p{N}+]/gu, '');
const BADGE = [
  ['kilo', /^T?[O0]?K[I1]?[ΛA][O0]$/], ['piece', /^[TΠ]OTEM/], ['pack', /^IIΣYΣK/], ['packs', /^(?:OI[2-9]ΣY|TA[2-9]T?EM)/], ['many', /^ME[2-9]T?EM/], ['gift', /\d\+\d|ΔΩPO/],
];
/** What stands under a price: by the kilo, for one piece, for so many packs; «με 2 τεμ. -10%» is 'many'. */
export function badges(readings) {
  const found = [];
  for (const { words } of readings) for (let i = 0; i < words.length; i++) for (let n = 1; n <= 3 && i + n <= words.length; n++) {
    const some = words.slice(i, i + n);
    const text = some.map((w) => w.t).join(' ');
    const kind = BADGE.find(([, re]) => re.test(drawn(text)))?.[0];
    if (kind) found.push({ value: kind === 'packs' ? `packs ${drawn(text).match(/\d/)[0]}` : kind, b: box(some), weight: 1, mark: text });
  }
  return vote(found, 30);
}

/** The circles that say what is taken off: «-12%» (often read «¯120/0») or «-0,50€». */
export function cutsOf(readings) {
  const found = [];
  for (const { words } of readings) for (const w of pieces(words)) {
    if (tall(w.b) < 24) continue;
    const t = w.t.replace(/[ΟOοo]/g, '0');
    const share = t.match(/^[^\d]{0,2}(\d{1,2})\s?(?:%|0\/0|\/0)/);
    const euros = MINUS.test(t) && (t.match(/^\D+(\d{1,2})[,.](\d{2})\D{0,2}$/) ?? t.match(/^\D+(\d{1,2})()[€ε]$/)); // «-0,50€», «-3€»
    if (share && (MINUS.test(t) || tall(w.b) >= 34)) found.push({ value: `${+share[1]}%`, b: w.b, weight: 1 });
    else if (euros) found.push({ value: `${+euros[1] * 100 + +euros[2]}c`, b: w.b, weight: 1 });
  }
  return vote(found, 45);
}
const less = (old, cut) => (cut.endsWith('%') ? old * (1 - parseInt(cut, 10) / 100) : old - parseInt(cut, 10));

const SIZE = /\d\s?(?:g|gr|kg|ml|cl|l|lt|γρ|λίτ|κιλ|τεμ|εκ|μεζ)/i;
/**
 * The old price: small and struck out, above today's. The stroke hides the comma or reads as
 * a digit («29353» is 29,53), so it counts only when what is taken off makes today's price
 * out of it: the circle beside it, or, where the circle was not read (the reader often skips
 * a lone «-20%»), exactly one of the usual percentages and twice the same old price. That
 * proves today's price as well: of 1,16 and 11,16 it is the one that 13,95 makes.
 */
const USUAL = ['10%', '12%', '15%', '20%', '25%', '30%', '33%', '35%', '40%', '50%'];
export function oldPrice(price, readings, cuts) {
  const votes = new Map();
  for (const { words } of readings) for (const w of words) {
    const up = price.b[1] - mid(w.b)[1];
    if (up < -12 || up > 60 || w.b[2] < price.b[0] || w.b[0] > price.b[2] + 40 || tall(w.b) > BIG || /%/.test(w.t)) continue;
    const digits = w.t.replace(/[ΟOοoθΘ]/g, '0').replace(/[ΙIl|]/g, '1').replace(/\D/g, '');
    if (digits.length < 3 || digits.length > 6) continue;
    const ways = [+digits, +(digits.slice(0, -3) + digits.slice(-2))];
    for (const value of [price.value, ...price.others]) for (const old of new Set(ways)) if (old > value) for (const cut of new Set([...cuts.map((c) => c.value), ...USUAL])) {
      if (Math.abs(less(old, cut) - value) > (cut.endsWith('%') ? 0.51 : 0)) continue; // rounded to a cent
      const k = `${old} ${cut} ${value}`; votes.set(k, (votes.get(k) ?? 0) + (cuts.some((c) => c.value === cut) ? 2 : 1));
    }
  }
  const [best] = [...votes].filter(([, n]) => n >= 2)
    // A digit gets lost, none is made up: the longer number first.
    .sort((a, b) => a[0].split(' ')[2].length < b[0].split(' ')[2].length ? 1 : a[0].split(' ')[2].length > b[0].split(' ')[2].length ? -1 : b[1] - a[1]);
  if (!best) return null;
  const [old, cut, value] = best[0].split(' ');
  return { old: +old, cut, value: +value };
}

// What is said about a whole frame or shop, never the name of one thing.
const NOTICE = /αγοραζοντασ|στηριζ|πληροφορι|διαγωνισμ|κερδισ|κερδιζ|τυχερο|προσφορα ισχυει|συνοδεψτε|^(?:τα|με) \d\s?τεμ|^σε επιλεγμενα$|^το κιλο$|^το τεμ|^η συσκ|^οι \d συ|ασυναγωνιστ|επιπλεον φερ|^μονο$|^οφελοσ|συμμετεχ|οι τιμες|τιμες αφορ|εικονιζομεν|διευκριν|διατιθε|απεικον|περιορισμεν|χωρου πωλ|απιστευτες|εως εξαντλ|καταστημα|επιλεγμενα προιοντα|masoutis|ισχυει|κληρωσ/;
const fold = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

// Pieces of one row are one line. More empty space than between two words: something there was not read.
function rows(lines) {
  const out = [];
  for (const l of [...lines].sort((a, b) => a.b[0] - b.b[0])) {
    // The left edge of a column of its own: the neighbour's name begins here.
    const column = lines.some((o) => o !== l && Math.abs(o.b[0] - l.b[0]) < 9 && Math.abs(mid(o.b)[1] - mid(l.b)[1]) > 12 && Math.abs(mid(o.b)[1] - mid(l.b)[1]) < 46);
    const row = !column && out.find((r) => Math.abs(mid(r.b)[1] - mid(l.b)[1]) < 8 && l.b[0] - r.b[2] > -6 && l.b[0] - r.b[2] < 3 * Math.max(tall(l.b), 16));
    if (!row) { out.push({ ...l, holes: 0 }); continue; }
    Object.assign(row, { text: `${row.text} ${l.text}`, ok: row.ok + l.ok, all: row.all + l.all, unsure: [...row.unsure, ...l.unsure], against: [...(row.against ?? []), ...(l.against ?? [])], holes: row.holes + (l.b[0] - row.b[2] > 0.9 * Math.max(tall(l.b), 16) ? 1 : 0), b: around([row.b, l.b]) });
  }
  return out;
}

/** Lines that stand one under the other, by their left edge or their middle, are one name. */
export function nameBlocks(lines) {
  const blocks = [];
  for (const l of rows(lines).sort((a, b) => a.b[1] - b.b[1])) {
    const under = blocks.filter((k) => {
      const last = k.lines.at(-1).b;
      const down = l.b[1] - last[3];
      return down > -8 && down < 15 && Math.abs(tall(l.b) - tall(last)) < 13
        && (Math.abs(l.b[0] - k.lines[0].b[0]) < 22 || Math.abs(mid(l.b)[0] - mid(k.lines[0].b)[0]) < 16 || Math.abs(l.b[2] - k.lines[0].b[2]) < 9);
    }).sort((a, b) => Math.abs(l.b[0] - a.b[0]) - Math.abs(l.b[0] - b.b[0]))[0];
    if (under) { under.lines.push(l); under.b = around([under.b, l.b]); } else blocks.push({ lines: [l], b: l.b });
  }
  return blocks;
}

/** Does price ÷ size give the printed price per kilo, litre or piece? null: nothing to compare. */
export const fitsUnit = (total, unit, text, packs = 1) => {
  const price = total / packs;
  if (unit?.per === 'piece') {
    const counts = [...text.matchAll(/(\d{1,4})\s?(?:μεζ|τεμ|pack|φύλλ|πλύσ|ρολ|κάψ|τμχ)/gi)].map((m) => +m[1]).filter((n) => n > 0);
    return counts.length ? counts.some((n) => Math.abs(price / n - unit.value) <= 1) : null;
  }
  const q = netQuantity(text);
  if (!q?.qty || !unit) return null;
  const more = [...text.matchAll(/\+\s?(\d+)\s?(?:γρ|g|ml)\.?\s?δ[ώω]ρο/gi)].reduce((n, m) => n + +m[1], 0); // «650γρ. +130γρ. δώρο»
  const amount = q.qty > 20 ? (q.qty + more) / 1000 : q.qty;
  return Math.abs(price / amount - unit.value) <= Math.max(2, 1 / amount + 1);
};

const pad = (n) => String(n).padStart(2, '0');
/**
 * Days that hold for a part of the page: «22-31/12/26» in a bar, for everything under it
 * down to the next bar. The English reader sees them best. → [{ y, from, to }], 'yyyy-mm-dd'
 */
export function sectionDates(readings) {
  const found = [];
  for (const { words } of readings) {
    const text = words.map((w) => w.t).join(' ');
    const m = text.match(/(?<![\d/])(\d{1,2})(?:\s?\/\s?(\d{1,2}))?\s?[-–]\s?(\d{1,2})\s?\/\s?(\d{1,2})\s?\/\s?(?:20)?(\d{2})(?!\d)/);
    if (!m) continue;
    const [, d1, m1, d2, m2, yy] = m.map((v) => (v == null ? null : +v));
    const from = m1 ?? m2;
    if (d1 > 31 || d2 > 31 || m2 > 12 || from > 12 || !d1 || !d2 || !m2) continue;
    found.push({ value: `20${pad(from > m2 ? yy - 1 : yy)}-${pad(from)}-${pad(d1)} 20${pad(yy)}-${pad(m2)}-${pad(d2)}`, b: box(words), weight: 1 });
  }
  return vote(found, 40).filter((s) => tall(s.b) < 40).map((s) => ({ y: mid(s.b)[1], from: s.value.split(' ')[0], to: s.value.split(' ')[1], sure: s.sure })).sort((a, b) => a.y - b.y);
}

/**
 * «Σε επιλεγμένα / καταστήματα»: a small label over one photo, or one for the page at its
 * foot. Both words, in one line or two: «σε ορισμένα καταστήματα πιθανώς να μη διατίθενται…»
 * is small print that stands on most pages and says nothing about one item.
 */
function someShops(readings) {
  const small = readings.filter(({ words }) => words.length <= 2).flatMap(({ words }) => words.filter((w) => tall(w.b) < 26).map((w) => ({ t: fold(w.t), b: w.b })));
  const some = small.filter((w) => /^επιλε[γν]μενα$/.test(w.t));
  const over = (w) => some.some((o) => { const up = mid(w.b)[1] - mid(o.b)[1]; return up > -6 && up < 32 && gap(o.b, w.b) < 24; });
  return vote(small.filter((w) => w.t === 'καταστηματα' && over(w)).map((w) => ({ value: 'shops', b: w.b, weight: 1 })), 40).filter((s) => s.votes >= 2);
}
/** «* Τα προϊόντα θα τα βρείτε σε επιλεγμένα καταστήματα…»: a sentence about the whole page. */
const PAGE_IN_SOME = /βρειτε (?:μονο )?σε επιλε[γν]μενα κατ/;
/**
 * Which items the small labels speak of → { sure: Set, maybe: Set }. A label lies on a photo
 * or touches it, so the item whose photo is nearest has it; photoOf(item): its box, null when
 * unknown. Without a photo the name decides, which stands under the label. Items that are as
 * near get it both: better one «σε επιλεγμένα καταστήματα» too many than a walk to a shop
 * that does not have it. `maybe`: a label near them found no owner, and it could be theirs.
 */
export function labelled(labels, items, photoOf = (_) => null) {
  const sure = new Set(); const maybe = new Set();
  for (const label of labels) {
    const [x, y] = mid(label);
    const below = items.filter((i) => mid(i.b)[1] >= y - 20).map((i) => {
      const photo = photoOf(i); const n = i.nameBox; const [px, py] = mid(i.b);
      const far = 3 * Math.max(0, x - px - 60) + (n && n[1] > y ? 2 * Math.max(n[0] - x, x - n[2], 0) + n[1] - y : Math.abs(px - x) + py - y);
      return { i, touch: photo ? gap(label, photo) : Infinity, far, limit: photo ? 120 : px < x ? 1000 : 400, photo };
    });
    const on = below.filter((c) => c.touch < 60).sort((a, b) => a.touch - b.touch);
    if (on.length) { for (const c of on) if (c.touch <= on[0].touch + 6) sure.add(c.i); continue; }
    const over = below.filter((c) => c.far < c.limit).sort((a, b) => a.far - b.far);
    for (const c of over) if (c.far <= over[0].far + 60) sure.add(c.i);
    if (!over.length || over[0].far >= 400) for (const c of below) if (!c.photo && c.far < 1400) maybe.add(c.i);
  }
  for (const i of sure) maybe.delete(i);
  return { sure, maybe };
}

/**
 * Words that some reading, even one, saw at an end of a line of the name and the name does
 * not have: «DANETTE Twi» is «DANETTE Twix 4x115g». Half a name is another product.
 */
export function leftOut(lines, readings, apart = []) {
  const lost = new Set();
  for (const l of lines) for (const { words } of readings) for (const w of words) {
    const h = Math.max(tall(l), 18);
    if (Math.abs(mid(w.b)[1] - mid(l)[1]) > 9 || tall(w.b) < 12 || tall(w.b) > BIG || !/[\p{L}\d]{2}/u.test(w.t) || /[ΤT][ΙI1l][ΜM][ΗH]/.test(upper(w.t))) continue;
    const after = w.b[2] - l[2] > 0.4 * h && w.b[0] - l[2] < 1.2 * h && w.b[0] > l[0];
    const before = l[0] - w.b[0] > 0.4 * h && l[0] - w.b[2] < 1.2 * h && w.b[2] < l[2];
    if ((after || before) && !apart.some((b) => gap(b, w.b) === 0)) lost.add(w.t);
  }
  // «17,5X19,5εκ.» in the line below, twice at least: print on a photo is seen once.
  const last = lines.at(-1); const below = new Map();
  for (const { words } of readings) for (const w of words) {
    if (tall(w.b) < 12 || tall(w.b) > BIG || !/\d.*(?:\p{L}{1,3}\.?|%)$/u.test(w.t) || Math.abs(w.b[0] - last[0]) > 22 || w.b[1] - last[3] < -8 || w.b[1] - last[3] > 15 || w.b[1] < mid(last)[1]) continue;
    if (!apart.some((b) => gap(b, w.b) === 0)) below.set(w.t, (below.get(w.t) ?? 0) + 1);
  }
  if ([...below.values()].reduce((n, v) => n + v, 0) >= 2) lost.add([...below.keys()][0]);
  return [...lost];
}

const capital = (t) => t.replace(/^[•\s*-]*(\p{Ll})/u, (m) => m.toLocaleUpperCase('el'));
/** The page: its prices, each with the name, the price per kilo and the marks that belong to it. */
export function readPage(readings, lex) {
  const greek = readings.filter((r) => r.lang !== 'en');
  const prices = bigPrices(readings);
  const units = unitPrices(greek);
  const cuts = cutsOf(greek);
  const olds = new Map();
  for (const p of prices) { const old = oldPrice(p, greek, cuts.filter((c) => away(c.b, p.b) < 300)); if (old) { olds.set(p, old); p.value = old.value; } }
  const marks = badges(greek);
  const lines = bestLines(readings, lex, { minHeight: 11, maxHeight: 44 })
    // Low letters are a maker's name in small capitals, or print on a photographed pack.
    .filter((l) => tall(l.b) >= 13 || (l.ok === l.all && l.all >= 3 && l.times >= 4))
    .filter((l) => l.times >= 2 && (l.all >= 1 || SIZE.test(l.text) || /Π\.\s?[ΟO]\.\s?Π/.test(l.text)))
    .filter((l) => !/Τ[ΙI1l]ΜΗ|€|^-?\d{1,2}%$/.test(upper(l.raw)) && !marks.some((m) => gap(m.b, l.b) === 0 && Math.abs(mid(m.b)[1] - mid(l.b)[1]) < 12 && l.b[2] - l.b[0] < 1.4 * (m.b[2] - m.b[0])));
  const notices = lines.filter((l) => NOTICE.test(fold(l.text)));
  const blocks = nameBlocks(lines.filter((l) => !notices.includes(l)))
    .map((k) => ({ ...k, text: k.lines.map((l) => l.text).join(' ') }))
    // Print on a photographed pack is rarely a word anybody uses.
    .map((k) => ({ ...k, sound: (k.text.match(/\p{L}{3,}/gu) ?? []).some((w) => lex.known(w)) }))
    .filter((k) => k.lines.reduce((n, l) => n + l.all, 0) >= 4);

  // Its own price per kilo stands right under a price.
  const own = pairUp(prices, units, (p, u) => { const dx = Math.abs(mid(p.b)[0] - mid(u.b)[0]); const dy = mid(u.b)[1] - mid(p.b)[1]; return dy < 30 || dy > 170 || dx > 130 ? Infinity : (dx + dy) / 4; });
  const nearest = (list, p, dx, up, down) => list.filter((m) => Math.abs(mid(m.b)[0] - mid(p.b)[0]) < dx && mid(m.b)[1] - mid(p.b)[1] > -up && mid(m.b)[1] - mid(p.b)[1] < down).sort((a, b) => away(a.b, p.b) - away(b.b, p.b));
  const packsOf = (p) => Number(nearest(marks.filter((m) => /^packs/.test(m.value)), p, 100, 75, 60)[0]?.value.split(' ')[1] ?? 1);
  const cost = (p, k) => {
    const dy = k.b[1] - mid(p.b)[1];
    const dx = Math.max(k.b[0] - p.b[2], 0, p.b[0] - k.b[2]);
    if (dy < -60 || dy > 330 || dx > 260) return Infinity;
    const proof = fitsUnit(p.value, own.get(p), k.text, packsOf(p));
    return Math.min(89, Math.max(0, (proof ? 5 : proof === false ? 60 : 25) + dx / 8 + Math.abs(dy - 110) / 12 + (k.b[0] > p.b[2] ? 25 : 0) + (k.sound ? 0 : 30)));
  };
  const names = pairUp(prices, blocks, cost);
  const labels = someShops(greek);
  // A label at the foot of the page speaks of the whole page, as does the sentence in small print.
  const wholePage = labels.some((l) => l.b[1] > 2000) || greek.some(({ words }) => PAGE_IN_SOME.test(fold(words.map((w) => w.t).join(' '))));
  const dates = sectionDates(readings);
  const savings = vote(greek.flatMap(({ words }) => words.flatMap((w, i) => { const m = /^[ΟO0]ΦΕΛ/.test(upper(w.t)) && words.slice(i + 1).map((v) => v.t).join('').match(/^(\d{1,3})[,.](\d{2})/); return m ? [{ value: +m[1] * 100 + +m[2], b: w.b, weight: 1 }] : []; })), 40);
  const items = prices.map((p) => {
    const old = olds.get(p);
    const unit = own.get(p) ?? null;
    const name = names.get(p) ?? null;
    const under = nearest(marks, p, 100, 150, 120).filter((m) => m.value === 'gift' || mid(m.b)[1] - mid(p.b)[1] > (/^packs/.test(m.value) ? -75 : -40)).map((m) => (m.value === 'gift' ? m.mark : m.value));
    const packs = packsOf(p);
    // Each the other's nearest: a name that another price wants more, or a price that has a
    // nearer name, is a pair by elimination only.
    const mutual = name != null && blocks.every((k) => k === name || cost(p, k) >= cost(p, name) - 0.01) && prices.every((q) => q === p || cost(q, name) >= cost(p, name) - 0.01);
    // «ΤΟ ΚΙΛΟ» with a size in the name is the end of «ΤΙΜΗ/ΚΙΛΟ:».
    if (unit || (name && netQuantity(name.text)?.qty)) for (let at = under.indexOf('kilo'); at >= 0; at = under.indexOf('kilo')) under.splice(at, 1);
    return {
      nameBox: name?.b ?? null, nameLines: name?.lines.map((l) => l.b) ?? [],
      price: p.value, sure: p.sure, votes: p.votes, others: p.others, b: p.b, unit, name,
      text: capital(name?.text ?? ''), unsure: name?.lines.flatMap((l) => l.unsure) ?? [], holes: name?.lines.reduce((n, l) => n + l.holes, 0) ?? 0, figures: name?.lines.flatMap((l) => l.against ?? []) ?? [],
      mutual, someShops: wholePage, english: p.english,
      lost: name ? leftOut(name.lines.map((l) => l.b), readings, [...prices, ...marks, ...units, ...[...names.values()].filter((k) => k !== name).flatMap((k) => k.lines)].map((k) => k.b)) : [],
      dates: dates.filter((d) => d.y < mid(p.b)[1]).at(-1) ?? null,
      proof: name ? fitsUnit(p.value, unit, name.text, packs) : null, packs,
      marks: under, old: old?.old ?? null, cut: old?.cut ?? null, circle: nearest(cuts, p, 260, 200, 60)[0]?.value ?? null,
      saving: nearest(savings, p, 110, 0, 110)[0]?.value ?? null,
    };
  });
  // A proof is worth more than any number of readings; an unlikely price without cents needs one.
  for (const i of items) { if (i.proof || i.old) i.sure = true; else if (i.proof === false) i.sure = false; }
  return { items, blocks: blocks.filter((k) => ![...names.values()].includes(k)), notices, units: units.filter((u) => ![...own.values()].includes(u)), labels: labels.map((l) => l.b).filter((b) => b[1] <= 2000) };
}

export { readLine };
