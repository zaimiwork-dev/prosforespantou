// Γαλαξίας' paper leaflet, read by an ordinary program (2026-12-31). The PDF comes out of a
// design program, so every name and price in it is real text with a place on the page
// (lib/pdf-page). This file knows how Γαλαξίας lays a page out; nothing here talks to the
// internet or the database.
//
// Every price stands in a blue bubble (white on page 27): «ΜΟΝΟ» or the old price struck out,
// the price, and small under it the price per kilo, litre, piece or wash. «Τιμή σετ» is what a
// 1+1 or 2+1 costs, with «Τιμή τεμ.» beside it. The name (maker in heavy capitals, then what it
// is and its size) stands under, beside or over the photo; a producer's own page has its own
// letters. A mint card is a whole range («όλα τα … -20%») whose prices are of the pictured item.
//
// Yellow boxes «με 200 πόντους» are prices for the points of the Bravo card: not offers.
//
// What cannot be read for certain is left out and reported, never guessed. The leaflet proves
// itself: price ÷ size has to be the price per kilo it prints.
//
// Pure. A box is [x0, y0, x1, y1], y downwards.
import { around, gap, pairUp, troublesIn } from './leaflet-core.mjs';

const BLUE = '0,124,196';
const MINT = '221,240,235';
const NUMBERS = /^CFAstyStd-Bold$/;

const tall = (r) => r.box[3] - r.box[1];
const wide = (r) => r.box[2] - r.box[0];
const midX = (r) => (r.box[0] + r.box[2]) / 2;
const midY = (r) => (r.box[1] + r.box[3]) / 2;
const isOn = (box, r, slack = 0) => midX(r) >= box[0] - slack && midX(r) <= box[2] + slack && midY(r) >= box[1] - slack && midY(r) <= box[3] + slack;
const toNumber = (s) => Number(s.replace(',', '.'));
const toCents = (v) => Math.round(v * 100) / 100;

// The fonts hold a few letters under the number of another one that is drawn alike.
const ALIKE = { '∆': 'Δ', 'µ': 'μ', 'ɩ': 'ι', '΄': '΄', 'Ω': 'Ω', 'ʼ': '’', '\u00ad': '' };
const LATIN = { A: 'Α', B: 'Β', E: 'Ε', Z: 'Ζ', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', Y: 'Υ', X: 'Χ', o: 'ο', v: 'ν' };
const GREEK = Object.fromEntries(Object.entries(LATIN).map(([l, g]) => [g, l]));
/**
 * A word written with the letters of two alphabets gets one: «TIΜΕΣ» has a letter that is only
 * Greek, «ΜΙΜΙΚΟS» one that is only Latin; «EYΡΗΚΑ» fits both and goes where most of it is.
 */
export const greekWords = (text) => text
  .replace(/[∆µɩΩʼ\u00ad]/g, (c) => ALIKE[c])
  .replace(/\p{L}+/gu, (w) => {
    const latin = [...w].filter((c) => /[A-Za-z]/.test(c)); const greek = [...w].filter((c) => /[Α-Ωα-ωΆ-ώ]/.test(c));
    if (!latin.length || !greek.length) return w;
    const canGreek = latin.every((c) => LATIN[c]); const canLatin = greek.every((c) => GREEK[c]);
    if (canGreek && (!canLatin || greek.length >= latin.length)) return [...w].map((c) => LATIN[c] ?? c).join('');
    return canLatin ? [...w].map((c) => GREEK[c] ?? c).join('') : w;
  });

/** The words of the page itself: a double page also carries the half that is printed on the other one. */
const onPage = (page) => page.runs.filter((r) => midX(r) > 0 && midX(r) < page.width && midY(r) > 0 && midY(r) < page.height);

// Two names side by side can stand 5,3 points apart; a space inside a name is never that wide.
const sameLine = (a, b) => {
  const [small, large] = [tall(a), tall(b)].sort((x, y) => x - y);
  const room = large * 0.5 + 1;
  return Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) > small * 0.55 && b.box[0] - a.box[2] < room && a.box[0] - b.box[2] < room;
};
/** Runs beside each other on one line, words apart by the width of a space. */
export function linesOf(runs) {
  const lines = [];
  for (const r of [...runs].sort((a, b) => tall(b) - tall(a) || a.box[0] - b.box[0])) {
    const line = lines.find((l) => sameLine(l, r) && tall(r) > tall(l) * 0.35);
    if (line) { line.runs.push(r); line.box = around([line.box, r.box]); } else lines.push({ runs: [r], box: r.box });
  }
  // Two halves that only meet through a run in the middle.
  for (let i = 0; i < lines.length; i++) for (let k = i + 1; k < lines.length; k++) {
    const [a, b] = [lines[i], lines[k]];
    if (sameLine(a, b)) { a.runs.push(...b.runs); a.box = around([a.box, b.box]); lines.splice(k, 1); k = i; }
  }
  for (const l of lines) {
    l.runs.sort((a, b) => a.box[0] - b.box[0]);
    const space = 0.2 * Math.max(...l.runs.map(tall));
    l.text = greekWords(l.runs.reduce((s, r, i) => s + (i && r.box[0] - l.runs[i - 1].box[2] > space ? ' ' : '') + r.text, '')).replace(/\s+/g, ' ').trim();
  }
  return lines.filter((l) => l.text).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
}

/** Lines right under each other that share an edge or a middle are one block. */
export function blocksOf(lines) {
  const blocks = [];
  for (const l of lines) {
    const block = blocks.find((b) => {
      const last = b.lines.at(-1);
      const down = l.box[1] - last.box[3];
      return down > -2 && down < 7.5 && (Math.abs(l.box[0] - last.box[0]) < 4 || Math.abs(l.box[0] - b.box[0]) < 4 || Math.abs(l.box[2] - last.box[2]) < 3 || Math.abs(midX(l) - midX(last)) < 3);
    });
    if (block) { block.lines.push(l); block.box = around([block.box, l.box]); } else blocks.push({ lines: [l], box: l.box });
  }
  // «ΓΙΑ» [a wide space] «ΚΑΤΑΣΚΕΥΗ»: one line alone, close beside a line of a name, is the rest of it.
  for (const lone of blocks.filter((b) => b.lines.length === 1)) {
    const [l] = lone.lines;
    for (const b of blocks) {
      const beside = b !== lone && b.lines.find((o) => l.box[0] - o.box[2] > 0 && l.box[0] - o.box[2] < tall(l) + 1 && Math.abs(midY(o) - midY(l)) < 1.5 && Math.abs(tall(o) - tall(l)) < 2.5);
      if (!beside) continue;
      beside.text = `${beside.text} ${l.text}`; beside.runs.push(...l.runs); beside.box = around([beside.box, l.box]); b.box = around([b.box, l.box]);
      blocks.splice(blocks.indexOf(lone), 1);
      break;
    }
  }
  return blocks;
}

const PER = { kg: 'kilo', lt: 'litre', 'τεμ.': 'one', 'μεζ.': 'wash', 'φ.': 'sheet' };
/** «1 Kg 12,72€ 10,10€» → what one kilo costs now (the last amount), and what it did before. */
function unitOf(runs) {
  // «2» and «8,67€» can be two pieces of one number.
  const text = greekWords(runs.reduce((s, r, i) => s + (i && r.box[0] - runs[i - 1].box[2] > 0.8 ? ' ' : '') + r.text, ''));
  const m = text.match(/1 ?(Kg|Lt|τεμ\.|μεζ\.|φ\.)((?: ?\d+,\d\d ?€)+)/i);
  if (!m) return null;
  const amounts = [...m[2].matchAll(/\d+,\d\d/g)].map((a) => toNumber(a[0]));
  return { per: PER[m[1].toLowerCase()], value: amounts.at(-1), before: amounts.length > 1 ? amounts[0] : null };
}

/** Every price of a page: [{ value, old, unitPrice, set, piece, box, bubble, color }]. */
export function pricesOf(page, runs = onPage(page)) {
  const digits = runs.filter((r) => NUMBERS.test(r.font));
  const bubbles = page.shapes.filter((s) => s.segments === 27 && wide(s) > 35 && wide(s) < 90 && tall(s) > 30 && tall(s) < 80);
  const out = [];
  for (const whole of digits) {
    if (!/^\d{1,3}$/.test(whole.text) || tall(whole) < 11) continue;
    const beside = digits.filter((r) => r !== whole && r.box[0] >= whole.box[2] - 3 && r.box[0] - whole.box[2] < 6 && isOn([0, whole.box[1] - 2, page.width, whole.box[3] + 6], r)).sort((a, b) => a.box[0] - b.box[0]);
    const cents = beside.find((r) => /^,?\d\d ?€$/.test(r.text));
    if (!cents) continue;
    const box = around([whole.box, cents.box]);
    const bubble = bubbles.filter((s) => isOn(s.box, { box }, 1)).sort((a, b) => wide(a) - wide(b))[0]?.box ?? null;
    const near = bubble ?? [box[0] - 8, box[1] - 14, box[2] + 14, box[3] + 14];
    const inside = runs.filter((r) => isOn(near, r, 1) && r !== whole && r !== cents);
    const small = inside.filter((r) => /^CFAstyStd-(?:Book|ExtraBold)$/.test(r.font) && r.box[1] > box[3] - 3).sort((a, b) => a.box[0] - b.box[0]);
    const over = inside.filter((r) => NUMBERS.test(r.font) && midY(r) < box[1] + 2);
    const old = over.map((r) => r.text.match(/^(\d+,\d\d) ?€$/)?.[1]).find(Boolean);
    const set = over.some((r) => /^Τιμή σετ$/.test(greekWords(r.text)));
    // «Τιμή τεμ. 1,02€» stands in the bubble or right under it.
    const under = [near[0] - 12, box[3], near[2] + 12, near[3] + 16];
    const label = set && runs.find((r) => /^Τιμή τεμ\.?$/.test(greekWords(r.text)) && isOn(under, r));
    const piece = label && runs.filter((r) => /^\d+,\d\d ?€$/.test(r.text) && r.box[0] > label.box[2] - 2 && r.box[0] < label.box[2] + 14 && Math.abs(midY(r) - midY(label)) < 3)[0];
    out.push({ page: page.no, value: toNumber(`${whole.text},${cents.text.replace(/\D/g, '')}`), old: old ? toNumber(old) : null, only: over.some((r) => /^ΜΟΝΟ$/.test(greekWords(r.text))), unitPrice: unitOf(small.filter((r) => !piece || Math.abs(midY(r) - midY(piece)) > 2)), set, piece: piece ? toNumber(piece.text.replace(' €', '').replace('€', '')) : null, box, bubble, color: whole.color });
  }
  return out;
}

// Text that is no name: the small print, a contest, a page's title.
const NO_NAME = /^(?:∗|\*|διευκρινιζ|οι τιμεσ|οι προσφορεσ|διαρκεια|σκαναρε|για να μαθεισ|δωροεπιταγ|βρειτε|ισχυ|συμμετεχ|αποκτησε|κερδιζ|στο διαγωνισμο|προιοντα |με συνδυαστικη|οροι |απολαυστε|τηλεφωνικ|ολα τα |επιπλεον|αγοραζ|σε χρυσεσ|χρυσεσ τιμεσ|τιμη τεμ|e-δωρο|παρασκευη|bonus|αγορασε|με αγορα|περισσοτερα|εξαιρουνται)/;
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ').trim();
const ITS_PICTURE = /οι τιμεσ αφορουν (?:το εικονιζομενο|τα εικονιζομενα)/;
const NAME_HEIGHT = [4.5, 14];

const textOf = (b) => b.lines.map((l) => l.text).join(' ');
/** The blocks of words of a page that can be the name of something. */
export function namesOf(page, prices, runs = onPage(page)) {
  const free = runs.filter((r) => !prices.some((p) => isOn(p.bubble ?? p.box, r, 1)));
  const lines = linesOf(free).filter((l) => tall(l) >= NAME_HEIGHT[0] && tall(l) <= NAME_HEIGHT[1]);
  return blocksOf(lines).filter((b) => (textOf(b).match(/\p{L}{3,}/gu) ?? []).length >= 1 && !NO_NAME.test(fold(textOf(b))));
}

/**
 * What the words of a name say it holds, in kilos, litres, pieces or washes, each with the words
 * that say so: «45/115/200γρ.» is three answers, «3x500γρ.» one, «330+70ml» one.
 */
export function holdsOf(text) {
  const t = text.replace(/(\d),(\d)/g, '$1.$2'); const out = [];
  const UNIT = String.raw`(κιλά|κιλό|κιλ\.?|kg|γρ\.?|gr\.?|g|ml|cl|λίτρα|λίτρο|λίτ\.?|lt\.?|l|τεμάχια|τεμ\.?|τμχ\.?|αδα|άδα|ρολά|φύλλα|φύλλων|κάψουλες|κάψ\.?|μεζ\.?|μεζούρες|πλύσεις)(?!\p{L})`;
  const kindOf = (u) => (/^(?:κιλ|kg|γρ|g)/i.test(u) ? 'kilo' : /^(?:ml|cl|λ|l)/i.test(u) ? 'litre' : /^(?:μεζ|πλύσ)/i.test(u) ? 'wash' : 'one');
  const times = (u) => (/^(?:γρ|g|ml)/i.test(u) ? 0.001 : /^cl/i.test(u) ? 0.01 : 1);
  const N = String.raw`(?:\d+\s?[xχ×]\s?)?\d+(?:\.\d+)?(?:\+\d+)?`;
  for (const m of t.matchAll(new RegExp(String.raw`(${N}(?:\s?[\/,]\s?${N})*)\s?${UNIT}`, 'giu'))) {
    for (const one of m[1].split(/\s?[/,]\s?/)) {
      const [, packs, size, more] = one.match(/^(?:(\d+)\s?[xχ×]\s?)?(\d+(?:\.\d+)?)(?:\+(\d+))?$/iu) ?? [];
      if (size) out.push({ kind: kindOf(m[2]), amount: (Number(packs ?? 1) * (Number(size) + Number(more ?? 0))) * times(m[2]), words: `${one.replace(/(\d)\.(\d)/g, '$1,$2')}${/^\p{L}/u.test(m[2]) && /^(?:κιλ|λίτρ|τεμάχ|ρολ|φύλλ|πλύσ|μεζούρ|κάψουλ)/i.test(m[2]) ? ' ' : ''}${m[2]}`, among: m[0].replace(/(\d)\.(\d)/g, '$1,$2') });
    }
  }
  return out;
}

const GIFT = /(\d)\s?\+\s?(\d)\s?ΔΩΡΟ/iu;
/**
 * Does price ÷ size give the price per kilo printed beside it? → { fits: true, size } with the
 * size that does, { fits: false }, or { fits: null } when there is nothing to compare. A set is
 * more than one piece: 2+1 of 50 grams are 150.
 */
export function proofOf({ lines, price, unitPrice, set }) {
  const text = lines.join(' ').normalize('NFC');
  if (!unitPrice) return { fits: null };
  if (/το κιλό/i.test(text)) return { fits: unitPrice.per === 'kilo' && Math.abs(unitPrice.value - price) < 0.005, size: null, kilo: true };
  const plain = text.normalize('NFD').replace(/\u0301/g, '').normalize('NFC');
  const gift = plain.match(GIFT);
  const holds = holdsOf(text).filter((h) => h.kind === unitPrice.per && h.amount > 0);
  if (!holds.length) return { fits: null };
  const pieces = gift ? [Number(gift[1]) + Number(gift[2])] : set ? [2, 3] : [1];
  // Both numbers are rounded to a cent, which is a lot on «0,06€» for one wash.
  const slack = 0.012 + 0.0055 / unitPrice.value;
  for (const h of holds) for (const n of pieces) if (Math.abs(price / unitPrice.value / (h.amount * n) - 1) <= slack) return { fits: true, size: h, pieces: n };
  return { fits: false };
}

const NEVER = Infinity;
/** How badly a name stands to a price: under its bubble with the same left edge is best. */
function costOf(price, name) {
  const b = price.bubble ?? price.box;
  const away = gap(b, name.box);
  if (away > 150) return NEVER;
  const side = Math.min(Math.abs(name.box[0] - b[0]), Math.abs(midX(name) - midX({ box: b })), Math.abs(name.box[2] - b[2]));
  const above = name.box[3] < b[1] + 8 ? 50 : 0;
  const { fits } = proofOf({ lines: name.lines.map((l) => l.text), price: price.value, unitPrice: price.unitPrice, set: price.set });
  return (away * 0.5 + side * 0.4 + above) * (fits ? 0.35 : 1) + (fits === false ? 30 : 0);
}

const EDGE = 24; // points: the left edges of a bubble and of its own name
/** The page's own habit: the name stands under its bubble, on the same edge, with no other name or price between. */
function standsUnder(price, name, prices, names) {
  const b = price.bubble ?? price.box;
  if (Math.abs(name.box[0] - b[0]) > EDGE || name.box[1] < b[1] + 20 || name.box[1] - b[3] > 130) return false;
  const between = (box) => box[1] < name.box[1] - 1 && box[3] > b[3] - 1 && box[0] < b[2] && box[2] > b[0];
  return !names.some((n) => n !== name && between(n.box)) && !prices.some((p) => p !== price && between(p.bubble ?? p.box));
}
/** «Διατίθεται σε επιλεγμένα καταστήματα» over the name, «… σε περιορισμένο αριθμό καταστημάτων» under it. */
export const SOME_SHOPS = /διατ[ίι]θε(?:ν)?ται\s+σε\s+(?:επιλεγμ[έε]να\s+καταστ[ήη]ματα|περιορισμ[έε]νο\s+αριθμ[όο]\s+καταστημ[άα]των)\.?/iu;
/** What a name says in heavy capitals: its maker, «CRETA FARMS» (null on a page in a producer's own letters). */
const makerOf = (name) => name.lines.flatMap((l) => l.runs).filter((r) => r.font === 'CFAstyStd-ExtraBold').map((r) => greekWords(r.text)).join(' ').trim() || null;

const WITH_COUNTER = /καταστήματα(?:\s+Γαλαξίας)?\s+που\s+διαθέτουν/iu;
const NAMELESS = 'no name is written beside it'; // on the makers' own pages the names are drawn, not written

/** One page → { offers, left }: `left` is what is printed but could not be read for certain. */
export function readPage(page) {
  const runs = onPage(page);
  const prices = pricesOf(page, runs);
  const names = namesOf(page, prices, runs);
  const lines = linesOf(runs).map((l) => l.text);
  const dated = lines.filter((l) => /\d\/\d/.test(l) && !/διαγωνισμ/iu.test(l)); // lib/galaxias-paper says which are days
  const wholePage = WITH_COUNTER.test(lines.join(' ')); // «… που διαθέτουν τμήμα Bake off»
  const notes = blocksOf(linesOf(runs)).filter((b) => SOME_SHOPS.test(textOf(b)) && textOf(b).length < 90);
  const cards = page.shapes.filter((s) => s.color === MINT && wide(s) > 60 && tall(s) > 40).map((s) => s.box);
  const cost = new Map(prices.map((p) => [p, new Map(names.map((n) => [n, costOf(p, n)]))]));
  const at = (p, n) => cost.get(p).get(n);
  const pairs = pairUp(prices, names, (p, n) => (at(p, n) < 90 ? at(p, n) : NEVER));
  const offers = []; const left = [];
  for (const p of prices) {
    const n = pairs.get(p);
    const leave = (why, seen) => left.push({ page: page.no, price: p.value, why, ...(seen ? { seen } : {}), priceBox: p.bubble ?? p.box });
    if (p.color !== '255,255,255' && p.color !== BLUE) { leave('a price for the points of the card', n && textOf(n)); continue; }
    if (!n) { leave(NAMELESS); continue; }
    const printed = n.lines.map((l) => l.text);
    const proof = proofOf({ lines: printed, price: p.value, unitPrice: p.unitPrice, set: p.set });
    if (!proof.fits && !standsUnder(p, n, prices, names)) { leave('the name may belong to another price', textOf(n)); continue; }
    offers.push({ page: page.no, printed, maker: makerOf(n), price: p.value, oldPrice: p.old, unitPrice: p.unitPrice, set: p.set, piece: p.piece, proof, range: ITS_PICTURE.test(fold(textOf(n))) || cards.some((c) => isOn(c, { box: n.box })), dated, someShops: wholePage || SOME_SHOPS.test(textOf(n)) || notes.some((b) => gap(b.box, n.box) < 28 && b.box[0] < n.box[2] && b.box[2] > n.box[0]), priceBox: p.bubble ?? p.box, nameBox: n.box });
  }
  return { offers, left };
}

/**
 * Why a leaflet must not be used; [] when it was really read. Measured 31/12/2026: «Χρυσές
 * Τιμές» 401 prices, 280 with their name, 94 whose name is drawn, 4 of 268 against their price
 * per kilo; the toys 97 of 108, no price per kilo.
 */
export function troublesOf({ pages, offers, left, days }) {
  const nameless = left.filter((l) => l.why === NAMELESS).length;
  return [
    !days && 'the days on its cover are not those of the list',
    ...troublesIn({ pages, offers, fits: (o) => o.proof.fits, left, unread: left.filter((l) => /may belong/.test(l.why)).length, fewest: 20, proven: 0 }),
    nameless > offers.length && `${nameless} prices have no written name, only ${offers.length} do`,
  ].filter(Boolean);
}
