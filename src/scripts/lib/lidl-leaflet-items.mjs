// From what Lidl's printed leaflet says to the offers its website does not list
// (2026-12-24). lib/lidl-leaflet reads the pages; this file decides, for every
// printed price that holds today:
//   - the site has the same item, for today or for other days: the site's own data
//     say more (exact seconds, photo), so the paper adds nothing;
//   - the site has it as an ordinary product: the offer takes its number, and its
//     name and photo with it;
//   - we know the item from earlier weeks and its price proves it: the same;
//   - else it keeps the leaflet's own words, with a code made of them.
// What is not certain is left out with its reason, never filled in.
//
// Pure: no database, no internet.
import crypto from 'node:crypto';
import { sizeConflict } from '../../lib/pack-info.ts';
import { foldText } from '../../lib/product-linker.ts';
import { NOTE_SEPARATOR } from '../../lib/sticker.ts';
import { athensTime } from './athens-dates.mjs';
import { makerOf } from './dm-site.mjs';
import { keyOf, tidy, wordsOf } from './dm-words.mjs';
import { pairUp } from './leaflet-core.mjs';
import { priceFitsSize, weightsOf } from './lidl-leaflet.mjs';
import { nameWithPack, packOf } from './lidl-pack.mjs';

const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.011;
const holds = (days, now) => !days || ((!days.from || days.from <= now) && (!days.until || now <= days.until));

// ── The name ─────────────────────────────────────────────────────────────────

const MARK = /^\[\s*[\dA-ZΑ-Ω]\s*\]\s*/u; // «[ 1 ] ESMARA»: which of the page's photos it is
const BROKEN = '\u0002'; // how PDFium writes a hyphen at the end of a line

// «ΔΙΌΠΤΡΑ», «ΡΙΖΟΒΟΛΙΆ»: Greek capitals carry no accent («CARRÉ» does).
const BARE = { Ά: 'Α', Έ: 'Ε', Ή: 'Η', Ί: 'Ι', Ό: 'Ο', Ύ: 'Υ', Ώ: 'Ω' };
const bareCapitals = (text) => text.replace(/[Α-ΩΪΫΆΈΉΊΌΎΏ]{2,}/g, (w) => w.replace(/[ΆΈΉΊΌΎΏ]/g, (c) => BARE[c]));

/**
 * The lines of a printed name as one. A word broken over two lines is whole again
 * («Απορρυπα-», «ντικό»), unless both halves are words («πλάτης-», «αυχένα»):
 * isWord says which ones Lidl uses.
 */
export function nameOf(lines, isWord = () => false) {
  const text = lines.map((l) => l.replace(MARK, '')).reduce((all, line) => {
    if (!all.endsWith(BROKEN)) return `${all} ${line}`;
    const before = all.slice(0, -1);
    const halves = [before.match(/\p{L}+$/u)?.[0], line.match(/^\p{L}+/u)?.[0]];
    return `${before}${halves.every((h) => h && isWord(h)) ? '-' : ''}${line}`;
  });
  return bareCapitals(tidy(text.replaceAll(BROKEN, '-').replace(/[’‘]/g, "'").replace(/\s\/\s?|\s?\/\s/g, ' / ')));
}

/** The words Lidl uses, for nameOf. */
export function vocabulary(names) {
  const words = new Set(names.flatMap((n) => n.match(/\p{L}{3,}/gu) ?? []).map(foldText));
  return (word) => words.has(foldText(word));
}

const WHOLE = [[/συσκ\.(?!\s*\d)/giu, 'συσκευασία'], [/τεμ\.(?!\s*\d)/giu, 'τεμάχιο']];
const MANY = [[/(\d)\s*συσκ\.?/giu, '$1 συσκευασίες'], [/(\d)\s*τεμ\.?/giu, '$1 τεμάχια'], [/(\d)\s*kg\b/gi, '$1 κιλά']];
const inFull = (text, words) => words.reduce((t, [short, long]) => t.replace(short, long), text);

/** The size as the app writes it, or null. */
const sizeOf = (o) => {
  const text = o.size && /^(?:κάθε|το)\s+(?:συσκ|τεμ)\.$/iu.test(o.size) ? inFull(o.size, WHOLE) : o.size;
  return packOf({ packaging: { text }, price: o.price, oldPrice: o.oldPrice, discount: { discountText: o.gift } });
};

// ── The days ─────────────────────────────────────────────────────────────────

/** «23.12.» of a leaflet that holds from `from` to `until` → that day in the right year. */
function dateOf({ day, month }, { from, until }, ...clock) {
  const years = [...new Set([from.getUTCFullYear(), until.getUTCFullYear()])];
  return years.map((y) => athensTime(y, month, day, ...clock)).sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0];
}

/** The days of an offer: the ones printed for it, until the leaflet's last day. Null when they are not among the leaflet's. */
export function periodOf(days, leaflet) {
  const from = dateOf(days.from, leaflet, 0, 0, 0);
  const until = days.until ? dateOf(days.until, leaflet, 23, 59, 59) : leaflet.until;
  return from >= leaflet.from && until <= leaflet.until && from < until ? { from, until } : null;
}

// ── The same item twice ──────────────────────────────────────────────────────

// Words that set no item apart from its brothers.
const QUIET = new Set(wordsOf('xxl ποικιλία διάφορα διάφορες σετ είδη και με σε από για ή ελληνικά ελληνικές ελληνικό κάθε τεμ premium'));
const SIZE_WORD = /\d/;
/** A name ready to be compared: who makes it, and the words that say what it is. */
export function sayingOf(name, maker = makerOf(name)) {
  const his = new Set(wordsOf(maker ?? ''));
  const words = [...new Set(wordsOf(name))].filter((w) => !his.has(w) && !SIZE_WORD.test(w));
  const loud = words.filter((w) => !QUIET.has(w));
  return { maker: keyOf([...his]), words: loud.length ? loud : words };
}

// «βανίλιες» and «βανίλιας», «αρνί» and «αρνιού»: one stem, another ending.
function sameWord(a, b) {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= Math.max(a.length, b.length) - 3;
}

/**
 * 0 … 1: how much two names say the same. 0 for two makers («ESMARA» is not
 * «ESMARA MEN»), and when more than half of the shorter name is not in the other;
 * a half is enough (`sure`) for the same amount of the same maker.
 */
export function likeness(a, b, sure = false) {
  if (a.maker && b.maker && a.maker !== b.maker) return 0;
  const both = a.words.filter((w) => b.words.some((v) => sameWord(w, v))).length;
  const less = Math.min(a.words.length, b.words.length);
  if (!less || both / less < 0.5 || (both / less === 0.5 && !(sure && a.maker && a.maker === b.maker))) return 0;
  return (2 * both) / (a.words.length + b.words.length);
}

const sizes = (a, b) => sizeConflict(a.name, { name: b.name, unitInfo: null });

// Printed twice: on the front page and inside, or in the leaflets of two weeks.
function sameTwice(a, b) {
  if (!near(a.price, b.price) || (a.old && b.old && !near(a.old, b.old))) return false;
  if (a.key === b.key) return true;
  const apart = a.leaflet !== b.leaflet || a.page !== b.page; // no page prints an item twice
  return apart && !sizes(a, b).conflict && a.saying.maker === b.saying.maker && likeness(a.saying, b.saying) >= 0.8;
}

// ── From paper to the app ────────────────────────────────────────────────────

const HOUR = 36e5;
// Most of what is printed the site has too, for the same days. A leaflet of which that
// is not true was read wrong, or is not this week's; `why` says so. prints: [{ x, s: its
// item on the site }].
function agreement(prints) {
  const found = prints.filter(({ s }) => s);
  const dated = found.filter(({ x, s }) => x.printed.days && s.days);
  const off = dated.filter(({ x, s }) => !x.days || (s.days.from && s.days.from - x.days.from > HOUR) || (s.days.until && x.days.until - s.days.until > HOUR));
  const why = found.length < prints.length * 0.3 ? `only ${found.length} of its ${prints.length} offers are on the site`
    : off.length > dated.length * 0.1 ? `${off.length} of ${dated.length} offers have other days than on the site` : null;
  return { offers: prints.length, found: found.length, dated: dated.length, off: off.length, why };
}

/** No item number is printed: one from the words, the same as long as Lidl prints the same ones. */
export const OWN_CODE = 'leaflet-';
export const leafletCode = (name) => `${OWN_CODE}${crypto.createHash('sha1').update(keyOf(wordsOf(name))).digest('hex').slice(0, 12)}`;

const LABELS = /-\s*\d|€|Μόνο|Αχτύπητη|Δώρο|Lidl Plus/iu;
/** A size that says how much is in the pack, or what is weighed: food, drinks, soap. */
export const AMOUNT = /\d|κιλό/iu;
/** «Κάθε συσκ.» and nothing more: a tool, a book. «Κάθε συσκ. 180 g» is cheese. */
export const isPackOnly = (size) => /^κάθε\s+συσκ/iu.test(size ?? '') && !AMOUNT.test(size);

// «-20%» proves a price and its old price, not whose they are. When the size denies both,
// they still belong to a tin priced without its juice (olives of 400 g: 1,59 € at 4,18 € a
// kilo and 1,99 € at 5,24 € are both 380 g); otherwise they are the neighbour's.
function isNeighbours(o) {
  const { price, oldPrice, unit, size } = o;
  if (!oldPrice || !unit.old || priceFitsSize({ ...o, price: oldPrice, unit: { ...unit, value: unit.old } })) return false;
  const [weight, before] = [price / unit.value, oldPrice / unit.old];
  const rounding = 0.006 * (1 / price + 1 / oldPrice + 1 / unit.value + 1 / unit.old);
  return Math.abs(weight / before - 1) > rounding || !weightsOf(size).some((w) => weight / w >= 0.55 && weight / w <= 1.02);
}

// What one printed offer is, or why it is none.
function readOffer(o, leaflet, isWord) {
  const name = nameOf(o.name, isWord);
  const size = sizeOf(o);
  const onlyPlus = o.plus && !o.plusPrice;
  const item = {
    leaflet: leaflet.name, page: o.page, printed: o,
    name: nameWithPack(name, size), size, price: o.price, old: o.oldPrice,
    type: onlyPlus ? 'member' : o.oldPrice ? 'strikethrough' : 'mono',
    marked: LABELS.test(o.label ?? ''),
    note: onlyPlus ? `Με Lidl Plus${o.limit ? `, ${inFull(o.limit, MANY).replace(/^Έ/u, 'έ')}` : ''}` : null,
  };
  item.key = keyOf(wordsOf(item.name));
  item.saying = sayingOf(item.name);
  return item;
}

/**
 * leaflets: [{ name, from, until, pages: readPage of each }], today's.
 * site: what lidl-hellas.gr lists, [{ code, name, maker, photo, prices, price, days, ordinary }]:
 *   `prices` every one it has for some day, `price` its regular one, `days` when it
 *   is in the shops ({ from, until } or null), `ordinary` no offer today and no days.
 * known: our own record of Lidl's items, [{ code, name, price }].
 *
 * → { items, left, later, over, onSite, close, agreed }: what the site lacks, for
 * ingestOffers (`printed` beside it says where it stands), what was left out and
 * why, how many have not begun or are over, how many the site has, and which of
 * those under a name that is not quite the same. agreed: how far each leaflet and the
 * site say the same; nothing of one with a `why` is used.
 */
export function toItems(leaflets, { site, known, now }) {
  const left = [];
  const leave = (x, why) => left.push({ leaflet: x.leaflet, page: x.page, name: x.name, price: x.price, why });
  const isWord = vocabulary([...site, ...known].map((i) => i.name));
  const knownBy = Map.groupBy(known, (k) => keyOf(wordsOf(k.name)));
  const all = leaflets.flatMap((l) => l.pages.flatMap((p) => p.offers.map((o) => ({ ...readOffer(o, l, isWord), days: o.days && periodOf(o.days, l), sheet: p, file: l }))));

  // Which item of the site is it? The best pair first, over all of both lists.
  const asked = site.map((s) => ({ ...s, saying: sayingOf(s.name, s.maker), key: keyOf(wordsOf(s.name)) }));
  const cost = (x, s) => {
    if (!s.prices.some((p) => near(p, x.price) || near(p, x.printed.plusPrice))) return Infinity;
    if (x.key === s.key) return 0;
    const { conflict, reason } = sizes(x, s);
    if (conflict) return Infinity;
    const like = likeness(x.saying, s.saying, reason === 'ok: same size');
    return like ? 1 - like + 0.01 : Infinity;
  };
  // Every print of an item asks for the same one.
  const groups = [];
  for (const x of all) {
    const group = groups.find((g) => g.some((y) => sameTwice(x, y)));
    if (group) group.push(x); else groups.push([x]);
  }
  const costs = new Map(groups.map((g) => [g, new Map(asked.map((s) => [s, Math.min(...g.map((x) => cost(x, s)))]))]));
  const pairs = pairUp(groups, asked, (g, s) => costs.get(g).get(s));

  const agreed = leaflets.map((l) => ({ name: l.name, ...agreement(groups.flatMap((g) => g.filter((x) => x.file === l).map((x) => ({ x, s: pairs.get(g) })))) }));
  const refused = agreed.filter((a) => a.why);
  if (refused.length) {
    const rest = toItems(leaflets.filter((l) => !refused.some((r) => r.name === l.name)), { site, known, now });
    return { ...rest, agreed: [...refused, ...rest.agreed] };
  }

  // A page without a printed day (a page of pet food) has the days the site gives
  // for what stands on it.
  for (const x of all.filter((y) => !y.printed.days && !y.sheet.stars)) {
    const told = groups.filter((g) => g.some((y) => y.sheet === x.sheet) && pairs.has(g)).map((g) => pairs.get(g).days).filter(Boolean);
    const [first] = told;
    if (first && told.every((d) => +d.from === +first.from) && first.from >= x.file.from) x.days = { from: first.from, until: x.file.until };
  }

  const close = [...pairs].filter(([g, s]) => costs.get(g).get(s) > 0).map(([g, s]) => ({ page: g[0].page, leaflet: g[0].leaflet, price: g[0].price, name: g[0].name, site: s.name, like: Math.round((1.01 - costs.get(g).get(s)) * 100) / 100 }));
  let later = 0;
  let over = 0;
  let onSite = 0;
  const items = new Map();
  const twoPrices = new Set();
  for (const group of groups) {
    const s = pairs.get(group);
    if (s && !s.ordinary) { onSite++; continue; } // on offer there, today or on other days
    const dated = group.filter((x) => x.days);
    if (!dated.length) { leave(group[0], group[0].printed.days ? 'its day is not among the leaflet\'s' : 'no day is printed on its page'); continue; }
    const today = dated.filter((x) => x.days.from <= now && now <= x.days.until);
    if (!today.length) { if (dated.some((x) => x.days.from > now)) later++; else over++; continue; }
    // Last week with Lidl Plus, this week for everyone: that price is for everyone.
    const open = today.filter((x) => x.type !== 'member');
    const running = open.length ? open : today;
    // The longest name says the most; the leaflet that ends last says until when.
    const x = running.toSorted((a, b) => (b.old ? 1 : 0) - (a.old ? 1 : 0) || b.name.length - a.name.length)[0];
    const last = running.reduce((a, b) => (b.days.until > a.days.until ? b : a));
    const first = running.reduce((a, b) => (b.days.from < a.days.from ? b : a));
    if (x.type === 'member' && !x.old) { leave(x, 'what it costs without Lidl Plus is not printed'); continue; }
    if (priceFitsSize(x.printed) === false && (!x.old || isNeighbours(x.printed))) { leave(x, `price ÷ size is not the printed ${x.printed.unit.value} per ${x.printed.unit.per}`); continue; }

    const old = knownBy.get(x.key) ?? [];
    const same = s ?? old.find((k) => near(k.price, x.old) || near(k.price, x.price)) ?? (old.length === 1 && old[0].price == null ? old[0] : null);
    // Printed at the price it always has, without a word about it: no offer. A tool
    // or a plant («Κάθε συσκ.») is only in the shops for these days.
    if (same && !x.marked && !x.old && AMOUNT.test(x.printed.size) && near(same.price, x.price)) { leave(x, 'its ordinary price'); continue; }
    const code = same?.code ?? leafletCode(x.name);
    // On offer on the site now, at another price: that one is the store's latest word.
    if (asked.some((y) => !y.ordinary && holds(y.days, now) && (y.code === code || y.key === x.key))) { leave(x, 'the site has it on offer at another price'); continue; }
    if (items.has(code) && !near(items.get(code).price, x.price)) twoPrices.add(code);
    if (items.has(code)) continue;
    items.set(code, {
      name: same?.name ?? x.name,
      price: x.price,
      originalPrice: x.old,
      chainItemcode: code,
      barcode: null,
      brand: null,
      category: null,
      imageUrl: s?.photo ?? null,
      validFrom: first.days.from.toISOString(),
      validUntil: last.days.until.toISOString(),
      offerType: x.type,
      description: [x.note, x.size].filter(Boolean).join(NOTE_SEPARATOR) || null,
      printed: {
        leaflet: x.leaflet, page: x.page, offer: x.printed, name: x.name, size: x.size, own: !same,
        prints: group.map((y) => ({ leaflet: y.leaflet, page: y.page, offer: y.printed })),
      },
    });
  }
  for (const code of twoPrices) {
    const { name, price, printed } = items.get(code);
    items.delete(code);
    leave({ ...printed, name, price }, 'printed twice with two prices');
  }
  return { items: [...items.values()], left, later, over, onSite, close, agreed };
}
