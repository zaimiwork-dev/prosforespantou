// Discount Markt's paper leaflet, read by an ordinary program (2026-12-23; the
// owner wants the app not to depend on AI). Since 2026-12-22 the store puts the
// design program's own file online, so every name and price in it is real text
// with a place on the page (lib/pdf-page). This file knows how Discount Markt
// lays a page out; nothing here talks to the internet or the database.
//
// One offer is a price in tall digits («3,99» with «ΜΟΝΟ» on the cents and maybe
// «ΤΟ ΚΙΛΟ» under them), the name beside it (maker, what it is, size; the kinds
// after a «•» in thin letters) and the price per kilo or litre in small letters
// under the price («*1κιλ: μόνο 6,23€»). The dates stand at the top of a page
// and differ: the whole leaflet, three days, one day.
//
// What cannot be read for certain is left out and reported, never guessed. The
// leaflet proves itself: price ÷ size has to be the price per kilo it prints.

const NAME = /^CeraPro-Regular$/;
const KIND = /^CeraPro-Light$/; // «• μαύρη σοκολάτα / μέλι»
const tall = (r) => r.box[3] - r.box[1];
const wide = (r) => r.box[2] - r.box[0];
const midX = (r) => (r.box[0] + r.box[2]) / 2;
const midY = (r) => (r.box[1] + r.box[3]) / 2;
const isOn = (box, r) => midX(r) >= box[0] && midX(r) <= box[2] && midY(r) >= box[1] && midY(r) <= box[3];
const around = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];
// The empty space between two boxes; 0 when they touch.
const gap = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));
const number = (s) => Number(String(s).replace(',', '.'));
const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ').trim();

/** What a price buys, from the words under it: 'one' pack or piece, a 'kilo', a 'portion'; null for words not known. */
export function perOf(label) {
  if (!label) return 'one';
  const t = fold(label).replace(/^h /, 'η '); // «H ΣΥΣΚ.» with a Latin H
  if (/^(?:το|1) ?κιλο$/.test(t)) return 'kilo';
  if (/^η μεριδα$/.test(t)) return 'portion';
  if (/^(?:η συσκ|η συσκευασια|το τεμαχιο|το τεμ|το σετ|το ζευγαρι|η φιαλη)\.?$/.test(t)) return 'one';
  return null;
}

/** Every price of a page: the euros in tall digits, the comma, the cents small and raised, «ΜΟΝΟ» over them. */
export function printedPrices(runs) {
  const only = runs.filter((r) => r.text === 'ΜΟΝΟ');
  const out = [];
  for (const whole of runs) {
    const h = tall(whole);
    if (!/^\d{1,3}$/.test(whole.text) || h < 15) continue;
    const beside = (r, from) => r.box[0] >= from - 4 && r.box[0] - from < h * 0.35 && r.box[1] > whole.box[1] - 2 && r.box[3] < whole.box[3] + h * 0.45;
    // «,49» in one piece, or the comma and the cents apart.
    const joined = runs.find((r) => /^,\d{2}$/.test(r.text) && beside(r, whole.box[2]));
    const comma = joined ?? runs.find((r) => r.text === ',' && beside(r, whole.box[2]));
    const cents = joined ?? (comma && runs.find((r) => /^\d{2}$/.test(r.text) && r.font === whole.font && beside(r, comma.box[2]) && tall(r) < h * 0.85));
    if (!cents) continue;
    const word = only.find((r) => r.box[3] <= cents.box[1] + 4 && cents.box[1] - r.box[3] < h * 0.3 && gap(r.box, cents.box) < h * 0.4);
    if (!word) continue;
    const label = runs
      .filter((r) => /^CeraPro-Medium$/.test(r.font) && r !== word && r.text !== 'ΜΟΝΟ' && r.box[1] >= cents.box[3] - 2 && r.box[1] - cents.box[3] < h * 0.6
        && midX(r) > whole.box[0] && midX(r) < cents.box[2] + h * 0.5)
      .sort((a, b) => a.box[1] - b.box[1])[0];
    out.push({
      value: number(`${whole.text},${cents.text.replace(',', '')}`),
      height: h,
      color: whole.color,
      label: label?.text ?? null,
      box: around([whole.box, cents.box, word.box, ...(label ? [label.box] : [])]),
      word,
    });
  }
  return out;
}

const UNITS = { κιλ: 'kilo', λιτ: 'litre', τεμ: 'piece', μεζ: 'wash', μετ: 'metre', ρολ: 'roll', φυλ: 'sheet', δοσ: 'wash' };
/**
 * «*1κιλ: μόνο 6,23€» → { per: 'kilo', value: 6.23, of: null }. A line can say
 * which of the sizes it is for («*180γρ: 1κιλ: μόνο 15,83€» → of: '180γρ'), and
 * may have lost its «1κιλ» («*300γρ: μόνο 6,63€» → per: null).
 */
export function unitLine(text) {
  const t = fold(text).replace(/\s+/g, ' ');
  const m = t.match(/^\*? ?((?:[^:*]*: ?)+)(?:απο \d+[,.]\d+€? ?[-–] ?)?(?:μονο )?(\d+[,.]\d{2}) ?€$/);
  if (!m) return null;
  let per = null;
  let of = null;
  for (const part of m[1].split(':').map((p) => p.trim()).filter(Boolean)) {
    const unit = part.match(/^1 ?(κιλ|λιτ|τεμ|μεζ|μετ|ρολ|φυλ|δοσ)[α-ω]*\.?$/)?.[1];
    if (unit) per = UNITS[unit];
    else of = part;
  }
  return { per, value: number(m[2]), of };
}

// Letters drawn on one baseline, next to each other, are one printed line.
function linesOf(runs) {
  const lines = [];
  for (const r of runs) {
    const line = lines.at(-1);
    const l = line?.runs.at(-1);
    if (l && Math.abs(r.box[3] - l.box[3]) < 3.2 && r.box[0] >= l.box[2] - 1.5 && r.box[0] - l.box[2] < 10) {
      line.runs.push(r);
      line.box = around([line.box, r.box]);
    } else {
      lines.push({ runs: [r], box: r.box });
    }
  }
  for (const l of lines) {
    // Between two words lie 1.6 points and more, inside a word one at most.
    l.text = l.runs.reduce((s, r, i) => s + (i && r.box[0] - l.runs[i - 1].box[2] > 1.3 ? ' ' : '') + r.text, '').replace(/\s+/g, ' ').trim();
    l.kind = l.runs.every((r) => KIND.test(r.font));
  }
  return lines;
}

const follows = (l, last, box) => {
  const step = l.box[3] - last.box[3];
  // A «•» line that stands apart («• μονή …», «• διπλή …») begins a block of its own.
  return step > 3 && step < (l.kind && last.kind && l.text.startsWith('•') ? 1.45 * tall(last) : 13.5) && (Math.abs(l.box[0] - box[0]) < 6 || Math.abs(l.box[2] - box[2]) < 6 || Math.abs(midX(l) - (box[0] + box[2]) / 2) < 6);
};

/** The blocks of words of a page, line by line. The file keeps the lines of a block together, nearly always. */
export function textBlocks(runs) {
  const blocks = [];
  for (const line of linesOf(runs)) {
    const last = blocks.at(-1);
    if (last && follows(line, last.lines.at(-1), last.box)) {
      last.lines.push(line);
      last.box = around([last.box, line.box]);
    } else {
      blocks.push({ lines: [line], box: line.box });
    }
  }
  // «Ψηφιακή ζυγαριά» … «αποσκευών»: the second line came later in the file.
  for (let i = 0; i < blocks.length; i++) {
    const next = blocks.findIndex((b, k) => k !== i && follows(b.lines[0], blocks[i].lines.at(-1), blocks[i].box)
      && !(blocks[i].lines.at(-1).kind && !b.lines[0].kind));
    if (next < 0) continue;
    blocks[i].lines.push(...blocks[next].lines);
    blocks[i].box = around([blocks[i].box, blocks[next].box]);
    blocks.splice(next, 1);
    i = -1;
  }
  return blocks;
}
const textOf = (block) => block.lines.map((l) => l.text).join(' ');

// The cards with round corners of the pages with household things.
const cardsOf = (page) => page.shapes
  .filter((s) => s.segments >= 9 && wide(s) > 90 && tall(s) > 90 && wide(s) < page.width * 0.6 && tall(s) < page.height * 0.5)
  .map((s) => s.box);

const DAYS = ['κυριακη', 'δευτερα', 'τριτη', 'τεταρτη', 'πεμπτη', 'παρασκευη', 'σαββατο'];
/**
 * The days a page prints: [{ day: 'κυριακη', date: '27/12' }, …] in the order of
 * the page, with `range` true for «από … έως …» and false for a list of days
 * («ΜΟΝΟ ΓΙΑ ΤΡΙΤΗ 29/12 ΤΕΤΑΡΤΗ 30/12 ΠΕΜΠΤΗ 31/12», «ΙΣΧΥΕΙ ΓΙΑ ΠΕΜΠΤΗ 31/12»).
 * Null when it prints none.
 */
export function printedDays(runs) {
  const dates = runs.filter((r) => /^\d{1,2}\/\d{1,2}$/.test(r.text));
  if (!dates.length) return null;
  const days = dates.map((d) => {
    const word = runs
      .filter((r) => DAYS.includes(fold(r.text)) && Math.abs(midY(r) - midY(d)) < 6 && r.box[2] <= d.box[0] + 2 && d.box[0] - r.box[2] < 15)
      .sort((a, b) => b.box[2] - a.box[2])[0];
    return { day: word ? fold(word.text) : null, date: d.text, box: d.box };
  }).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const near = (word) => runs.some((r) => fold(r.text) === word && dates.some((d) => gap(r.box, d.box) < 90));
  return { range: near('απο') && near('εωσ'), days: days.map(({ day, date }) => ({ day, date })) };
}

/** Sizes in a printed name: kilos, litres, metres, or pieces. «250γρ 3τεμ» is said as 250 γρ and 3 pieces. */
export function sizesOf(text) {
  const t = fold(text).replace(/(\d),(\d)/g, '$1.$2');
  const out = [];
  for (const m of t.matchAll(/(?:(\d+) ?[x×χ] ?)?(\d+(?:\.\d+)?) ?(κιλ[α-ω]*|kg|γρ[α-ω]*|gr|g(?![a-z])|λιτ[α-ω]*|lt|ml|l(?![a-z])|μετ[α-ω]*|τεμ[α-ω]*|μεζ[α-ω]*|ρολ[α-ω]*|φυλλ[α-ω]*)/g)) {
    const times = Number(m[1] ?? 1);
    const n = Number(m[2]);
    const u = m[3];
    if (/^(κιλ|kg)/.test(u)) out.push({ kind: 'kilo', amount: n * times });
    else if (/^(γρ|g)/.test(u)) out.push({ kind: 'kilo', amount: (n * times) / 1000 });
    else if (/^(λιτ|lt|l$)/.test(u)) out.push({ kind: 'litre', amount: n * times });
    else if (/^ml/.test(u)) out.push({ kind: 'litre', amount: (n * times) / 1000 });
    else if (/^μετ/.test(u)) out.push({ kind: 'metre', amount: n * times });
    else if (/^μεζ/.test(u)) out.push({ kind: 'wash', amount: n * times });
    else if (/^ρολ/.test(u)) out.push({ kind: 'roll', amount: n * times });
    else if (/^φυλλ/.test(u)) out.push({ kind: 'sheet', amount: n * times });
    else out.push({ kind: 'piece', amount: n * times });
  }
  return out;
}

/**
 * The leaflet's own proof: price ÷ size = the price per kilo, litre or piece it
 * prints. true, false, or null when it prints none (or the name has no size).
 */
export function priceFitsSize(o) {
  if (!o.unit || o.per !== 'one') return null;
  const text = o.lines.map((l) => l.text).join(' ');
  const sizes = sizesOf(o.unit.of ?? text);
  const pieces = [1, ...sizesOf(text).filter((s) => s.kind === 'piece').map((s) => s.amount)];
  if (o.gift) pieces.push(o.gift.pay + o.gift.free, ...pieces.filter((p) => p > 1).map((p) => p * (o.gift.pay + o.gift.free)));
  // Detergents and creams print litres for kilos and the other way round.
  const loose = (kind) => (kind === 'kilo' || kind === 'litre' ? 'weight' : kind);
  const wanted = o.unit.per ? loose(o.unit.per) : 'weight';
  const amounts = sizes.filter((s) => loose(s.kind) === wanted && s.amount > 0)
    .flatMap((s) => (s.kind === 'piece' ? [s.amount, ...(o.gift ? [s.amount * (o.gift.pay + o.gift.free)] : [])] : pieces.map((n) => s.amount * n)));
  if (!amounts.length) return null;
  // Both numbers are rounded to a cent, which is a lot on «0,01€».
  const slack = 0.012 + 0.0051 / o.unit.value;
  return amounts.some((a) => Math.abs(o.price / a / o.unit.value - 1) <= slack);
}

const GIFT = /(\d)\s*\+\s*(\d)\s*δωρο/;
export const giftOf = (text) => {
  const m = fold(text).match(GIFT);
  return m ? { pay: Number(m[1]), free: Number(m[2]) } : null;
};
const CONDITION = /οι προσφορεσ ισχυουν για (.+)$/;
const nearest = (prices, box) => prices.reduce((best, p) => (gap(p.box, box) < gap(best.box, box) ? p : best));

// Letters with an outline are in the file twice, the second time maybe without their «•».
const within = (r, o) => r.box[0] > o.box[0] - 1 && r.box[1] > o.box[1] - 1 && r.box[2] < o.box[2] + 1 && r.box[3] < o.box[3] + 1;
const once = (runs) => runs.filter((r, i) => !runs.some((o, k) => o.font === r.font && within(r, o)
  && (o.text === r.text ? k < i : o.text.length > r.text.length && o.text.includes(r.text))));

const FAR = 45; // points between a price and its name; most touch
const NOBODY = 90; // what it costs to leave a price without a name
/**
 * Which name belongs to which price, so that all of them together stand closest.
 * `cost(price, block)` is Infinity for a pair that cannot be. → Map price → block.
 */
export function pairUp(prices, blocks, cost) {
  const pairs = new Map();
  const open = new Set(prices);
  while (open.size) {
    // Prices that want the same names are solved together, apart from the rest.
    const group = [open.values().next().value];
    const names = new Set();
    for (const p of group) {
      open.delete(p);
      for (const b of blocks) if (cost(p, b) < Infinity) names.add(b);
      for (const o of open) if ([...names].some((b) => cost(o, b) < Infinity) && !group.includes(o)) group.push(o);
    }
    const wanted = group.map((p) => [p, [...names].filter((b) => cost(p, b) < Infinity).sort((a, b) => cost(p, a) - cost(p, b))]);
    let best = { sum: Infinity, picks: [] };
    const taken = new Set();
    const picks = [];
    const search = (i, sum) => {
      if (sum >= best.sum) return;
      if (i === wanted.length) { best = { sum, picks: [...picks] }; return; }
      const [p, options] = wanted[i];
      for (const b of options) {
        if (taken.has(b)) continue;
        taken.add(b);
        picks.push([p, b]);
        search(i + 1, sum + cost(p, b));
        picks.pop();
        taken.delete(b);
      }
      search(i + 1, sum + NOBODY);
    };
    search(0, 0);
    for (const [p, b] of best.picks) pairs.set(p, b);
  }
  return pairs;
}

/**
 * One page → { offers, left, days, printed }. An offer: { page, lines: [{ text,
 * kind }], price, per, oldPrice, unit, gift, onlyIn, card, nameBox, priceBox }.
 * `left` says what was printed but could not be read for certain, with the
 * reason; `printed` counts the prices.
 */
export function readPage(page) {
  const runs = once(page.runs.filter((r) => r.box[0] > -5 && r.box[2] < page.width + 5));
  const prices = printedPrices(runs);
  const left = [];
  const miss = (value, why, seen) => left.push({ page: page.no, price: value, why, ...(seen ? { seen } : {}) });
  // Every price says «ΜΟΝΟ»; one that was not understood must not pass unseen.
  const alone = runs.filter((r) => r.text === 'ΜΟΝΟ' && !prices.some((p) => p.word === r));
  for (const w of alone) miss(null, 'the price under «ΜΟΝΟ» was not understood', runs.filter((r) => gap(r.box, w.box) < 25).map((r) => r.text).join(' '));

  const upright = runs.filter((r) => (NAME.test(r.font) || KIND.test(r.font)) && (tall(r) < 14 || wide(r) > tall(r)));
  const used = new Set();
  // «ΑΠΟ 2,69», struck through: the old price sits on top of its price.
  const old = [];
  for (const r of upright.filter((x) => /^\d+,\d{2}€?$/.test(x.text))) {
    const from = upright.find((x) => x.text === 'ΑΠΟ' && Math.abs(midY(x) - midY(r)) < 4 && r.box[0] - x.box[2] < 12 && r.box[0] > x.box[0]);
    if (!from) continue;
    old.push({ value: number(r.text.replace('€', '')), box: around([from.box, r.box]) });
    used.add(r).add(from);
  }
  // The price per kilo, in one piece or in several («*1λιτ: από» «5,00» «–» «μόνο 3,99€»).
  const units = [];
  const small = upright.filter((r) => !used.has(r));
  small.forEach((r, i) => {
    if (used.has(r) || !/:/.test(r.text)) return;
    for (let n = 1; n <= 5; n++) {
      const parts = small.slice(i, i + n);
      const read = unitLine(parts.map((p) => p.text).join(' '));
      if (!read) continue;
      units.push({ ...read, box: around(parts.map((p) => p.box)) });
      parts.forEach((p) => used.add(p));
      return;
    }
  });
  const underPrice = (list, p, far) => list.filter((u) => nearest(prices, u.box) === p && gap(u.box, p.box) < far).sort((a, b) => gap(a.box, p.box) - gap(b.box, p.box))[0] ?? null;
  for (const p of prices) {
    p.unit = underPrice(units, p, 30);
    p.old = underPrice(old, p, 15)?.value ?? null;
  }

  const blocks = textBlocks(small.filter((r) => !used.has(r) && !/^(?:ΑΠΟ|ΕΩΣ|ΚΑΙ|ΜΟΝΟ ΓΙΑ|ΙΣΧΥΕΙ ΓΙΑ)$/.test(r.text)))
    .filter((b) => /\p{L}{2}/u.test(textOf(b)) && !/^\*/.test(b.lines[0].text)); // «*λειτουργεί με μπαταρίες»
  const isKind = (b) => b.lines[0].kind;
  const names = blocks.filter((b) => !isKind(b));
  const kinds = blocks.filter(isKind);

  const make = (p, lines, box, card = null) => ({
    page: page.no,
    lines: lines.map(({ text, kind }) => ({ text, kind })),
    price: p.value,
    per: perOf(p.label),
    label: p.label,
    oldPrice: p.old,
    unit: p.unit && { per: p.unit.per, value: p.unit.value, of: p.unit.of },
    gift: giftOf(lines.map((l) => l.text).join(' ')),
    onlyIn: null,
    card,
    nameBox: box,
    priceBox: p.box,
  });
  const offers = [];
  const taken = new Set();
  const done = new Set();
  const give = (p, own, card) => {
    offers.push(make(p, own.flatMap((b) => b.lines), own[0].box, card));
    done.add(p);
    own.forEach((b) => taken.add(b));
  };

  // A card has one name, and one price or several, each under its own line.
  const cards = cardsOf(page);
  const cardOf = (r) => cards.find((c) => isOn(c, r)) ?? null;
  for (const card of cards) {
    const mine = prices.filter((p) => cardOf(p) === card);
    if (!mine.length) continue;
    const heads = names.filter((b) => cardOf(b) === card);
    const under = kinds.filter((b) => cardOf(b) === card);
    const seen = [...heads, ...under].map(textOf).join(' / ');
    const each = mine.map((p) => under.filter((b) => mine.length === 1 || nearest(mine, b.box) === p));
    if (heads.length === 1 && (mine.length === 1 || each.every((k) => k.length === 1))) mine.forEach((p, i) => give(p, [heads[0], ...each[i]], card));
    else for (const p of mine) { miss(p.value, `${heads.length} name(s) and ${mine.length} price(s) on one card`, seen); done.add(p); }
    [...heads, ...under].forEach((b) => taken.add(b));
  }

  // Two prices of one product, each under its own line («• λεμόνι» 0,89, «• σοκολάτα» 0,99).
  const lineOver = (p) => kinds.find((k) => !taken.has(k) && k.box[3] < p.box[1] + 4 && p.box[1] - k.box[3] < 28 && k.box[0] < p.box[2] && k.box[2] > p.box[0]
    && !names.some((b) => follows(k.lines[0], b.lines.at(-1), b.box)));
  const lined = prices.filter((p) => !done.has(p)).map((p) => ({ p, k: lineOver(p) })).filter((x) => x.k);
  while (lined.length > 1) {
    const [first, ...rest] = lined;
    const group = [first, ...rest.filter((x) => gap(x.p.box, first.p.box) < 60)];
    group.forEach((x) => lined.splice(lined.indexOf(x), 1));
    if (group.length < 2) continue;
    const whole = around(group.flatMap((x) => [x.p.box, x.k.box]));
    const head = names.filter((b) => !taken.has(b) && midX(b) > whole[0] && midX(b) < whole[2]).sort((a, b) => gap(a.box, whole) - gap(b.box, whole))[0];
    if (head && gap(head.box, whole) < 20) group.forEach(({ p, k }) => give(p, [head, k], null));
  }

  // Everywhere else the name stands right beside its price. The price per kilo
  // decides when two names are as close.
  const open = prices.filter((p) => !done.has(p));
  const free = names.filter((b) => !taken.has(b));
  const cost = (p, b) => {
    const far = gap(p.box, b.box);
    if (far > FAR) return Infinity;
    const fits = priceFitsSize(make(p, b.lines, b.box));
    return far + (fits === true ? 0 : fits === false ? 50 : 10);
  };
  // Kinds in a block of their own under the name («• διάφοροι τύποι»).
  const whole = (b) => [b, ...kinds.filter((k) => !taken.has(k) && gap(k.box, b.box) < 14)];
  for (const [p, b] of pairUp(open, free, cost)) give(p, whole(b), null);
  // A name on one side of a big photo and its price on the other: only when the
  // price per kilo proves it, and for one name only.
  for (const p of open.filter((x) => !done.has(x))) {
    const hers = free.filter((b) => !taken.has(b) && priceFitsSize(make(p, b.lines, b.box)) === true);
    if (hers.length === 1) give(p, whole(hers[0]), null);
  }
  for (const p of prices) if (!done.has(p)) miss(p.value, 'no name is printed beside the price');
  for (const b of blocks) if (!taken.has(b)) miss(null, 'words without a price', textOf(b));

  // «1+1 ΔΩΡΟ» only on the photo: it is the offer's whose price per litre says so.
  const badges = linesOf(runs.filter((r) => /^CeraPRO-Bold$/.test(r.font)).sort((a, b) => a.box[1] - b.box[1])).map((l) => l.text).filter((t) => /^\d\s*\+\s*\d$/.test(t));
  for (const badge of badges) {
    const [pay, free1] = badge.split('+').map(Number);
    const gift = { pay, free: free1 };
    const hers = offers.filter((o) => !o.gift && priceFitsSize(o) === false && priceFitsSize({ ...o, gift }) === true);
    if (hers.length === 1) hers[0].gift = gift;
    else if (!offers.some((o) => o.gift?.pay === pay && o.gift.free === free1)) miss(null, 'a gift that is on no offer', `${badge} ΔΩΡΟ`);
  }

  // «ΟΙ ΠΡΟΣΦΟΡΕΣ ΙΣΧΥΟΥΝ ΓΙΑ ΤΑ ΚΑΤΑΣΤΗΜΑΤΑ ΠΟΥ ΔΙΑΘΕΤΟΥΝ ΦΟΥΡΝΟ», up the margin:
  // for the offers with «**», or else for the part of the page it stands on.
  for (const r of runs) {
    const text = fold(r.text).match(CONDITION)?.[1];
    if (!text) continue;
    const marked = /^\*\*/.test(r.text);
    const part = [...page.images, ...page.shapes].map((x) => x.box)
      .filter((b) => isOn(b, r) && b[2] - b[0] > page.width * 0.6 && b[3] - b[1] > tall(r)).sort((a, b) => (a[3] - a[1]) - (b[3] - b[1]))[0];
    const hers = offers.filter((o) => (marked ? o.lines.some((l) => /\*\*/.test(l.text)) : part && isOn(part, { box: o.priceBox })));
    if (!hers.length) miss(null, 'a condition that is on no offer', r.text);
    for (const o of hers) o.onlyIn = text;
  }
  for (const o of offers) for (const l of o.lines) l.text = l.text.replace(/\s*\*+$/, '');
  return { offers, left, days: printedDays(runs), printed: prices.length };
}

/**
 * Was this leaflet really read? pages: of the PDF, read: readPage of each. →
 * what is wrong with it, nothing when all is well. The store can change its design
 * any week; then no offer of it may reach a shopper.
 */
export function troublesOf(pages, read) {
  const offers = read.flatMap((r) => r.offers);
  const proofs = offers.map(priceFitsSize).filter((p) => p !== null);
  const right = proofs.filter(Boolean).length;
  const unread = read.flatMap((r) => r.left).filter((l) => l.price != null || /not understood/.test(l.why)).length;
  const wordless = pages.filter((p) => p.runs.length < 5).length;
  return [
    wordless > pages.length / 4 && `${wordless} of ${pages.length} pages have no words`,
    offers.length < 20 && `only ${offers.length} offers`,
    !read.some((r) => r.days) && 'no page says on which days it holds',
    right < offers.length * 0.3 && `only ${right} of ${offers.length} prices could be checked against the price per kilo`,
    proofs.length - right > proofs.length * 0.1 && `${proofs.length - right} of ${proofs.length} prices do not agree with the price per kilo`,
    unread > (offers.length + unread) * 0.15 && `${unread} of ${offers.length + unread} prices could not be read`,
  ].filter(Boolean);
}
