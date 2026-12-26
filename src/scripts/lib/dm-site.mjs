// Discount Markt's own website (2026-12-23). It sells nothing online, and an old
// note of ours said there was nothing to read there. The owner asked why, and was
// right. It has three things we want:
//   /offer-brochures/  every leaflet that is out, this week's and the next one's,
//                      each with its days;
//   /offer/…/          more than half of the running offers: the name with its
//                      maker (the leaflet often shows only the logo), price,
//                      days and a clean photo of the whole pack;
//   /brand/…/          every product of the store's own brands, about 430, with
//                      a clean photo and without a price, under tabs («Λευκά
//                      Τυριά», «Βούτυρα»): the only aisles this store has.
// The leaflet stays the complete list. Pure: the pages come in as text.
import { load } from 'cheerio';
import { sizesOf, unitLine } from './dm-leaflet-page.mjs';
import { keyOf, tidy, wordsOf } from './dm-words.mjs';

export const SITE = 'https://discountmarkt.gr';

/** The leaflets on /offer-brochures/: [{ id, title: 'Από 27/12 έως 31/12', from: '27/12', until: '31/12' }]. */
export function leafletsOf(html) {
  const $ = load(html);
  const found = new Map();
  for (const a of $('a[href*="brochure-viewer"]').toArray()) {
    const id = $(a).attr('href').match(/[?&]id=(\d+)/)?.[1];
    if (!id || found.has(id)) continue;
    const title = tidy($(a).text());
    const [from = null, until = null] = title.match(/\d{1,2}\/\d{1,2}/g) ?? [];
    found.set(id, { id, title, from, until });
  }
  return [...found.values()];
}

/** The PDF named in the flip book's answer. */
export const pdfOf = (answer) => answer.match(/https?:\\?\/\\?\/[^"\s]+?\.pdf/)?.[0]?.replace(/\\\//g, '/').replace(/^http:/, 'https:') ?? null;

const pagesOf = (hrefs, part) => {
  const urls = hrefs.map((h) => new URL(h, SITE));
  return [...new Set(urls.filter((u) => u.origin === SITE && u.pathname.startsWith(`/${part}/`)).map((u) => u.origin + u.pathname))];
};
/** The site's own links to its /offer/… or /brand/… pages. */
export function linksOf(html, part) {
  const $ = load(html);
  return pagesOf($(`a[href*="/${part}/"]`).toArray().map((a) => $(a).attr('href')), part);
}

const MONTH = 30 * 864e5;
/**
 * The same pages in the list the store publishes of them (/offer-sitemap.xml), which
 * does not depend on what its front page shows. An offer page only when it was changed
 * in the last month: the days printed on one have no year.
 */
export function listedPages(xml, part, now) {
  const $ = load(xml, { xml: true });
  const rows = $('url').toArray().map((el) => ({ href: $(el).children('loc').text().trim(), changed: Date.parse($(el).children('lastmod').text()) }));
  return pagesOf(rows.filter((r) => r.href && (part !== 'offer' || now - r.changed < MONTH)).map((r) => r.href), part);
}

/** «ΑΜΒΡΟΣΙΑΔΗΣ ρολό κοτόπουλο»: the site writes the maker first, in capitals. Null when there is none. */
export function makerOf(name) {
  const words = tidy(name).split(' ');
  const end = words.findIndex((w) => /\p{Ll}|\d/u.test(w));
  if (end < 1) return null;
  const maker = words.slice(0, end).join(' ').replace(/[\s/&-]+$/, '');
  return /\p{Lu}{2}/u.test(maker) ? maker : null;
}

// How the leaflet also writes them, misprints included.
const ALSO = { ΕΚΛΕΚΤΟ: ['εκλεκτό Μακεδονίας'], ΧΩΡΙΑΝΟ: ['Ζωριανό', 'Ζωδιανό'] };
/**
 * The makers the leaflet shows as a picture as often as in letters, for
 * lib/dm-leaflet-items: the store's own brands (the cards of their pages), and
 * `others` we have met. «Σοκοτρέλα» is the one brand the site writes in small letters.
 */
export const makersOf = (own, others = []) => [...new Set([...own.map((c) => c.maker), 'Σοκοτρέλα', ...others].filter(Boolean))]
  .map((name) => ({ name, also: ALSO[name] ?? [] }));

const number = (s) => Number(s.replace(',', '.'));

// «Όλα» holds everything, the panels after it one tab's products each.
function tabsOf($) {
  const labels = $('[role="tab"]').toArray().map((t) => tidy($(t).text()));
  const tabs = new Map();
  $('[role="tabpanel"]').toArray().forEach((panel, i) => {
    if (i && labels[i]) for (const el of $(panel).find('article').toArray()) tabs.set($(el).attr('id'), labels[i]);
  });
  return tabs;
}

/**
 * The products of an offer or brand page, each once: [{ id, name, maker, price,
 * oldPrice, per, unit, from, until, photo, tab }]. Only a brand page has tabs, and
 * it has no prices and no days.
 */
export function cardsOf(html) {
  const $ = load(html);
  const tabs = tabsOf($);
  const once = new Set();
  const articles = $('article[id^="brand-product-"]').toArray().filter((el) => !once.has($(el).attr('id')) && once.add($(el).attr('id')));
  return articles.map((el) => {
    const card = $(el);
    const text = (sel) => tidy(card.find(sel).first().text());
    const whole = text('.the-price .integer');
    const cents = text('.the-price .decimal').match(/^\d{2}/)?.[0];
    const old = text('.normal-price .price').match(/\d+,\d{2}/)?.[0];
    const unit = text('.the-unit-price').replace(/\s+€/g, '€');
    const days = card.children('span').first().text().match(/\d{1,2}\.\d{1,2}(?!\d)/g) ?? [];
    const img = card.find('.featured-image img').first();
    const sizes = (img.attr('srcset') ?? '').split(',').map((s) => s.trim().split(/\s+/)).filter(([url, w]) => url && /^\d+w$/.test(w ?? ''));
    const biggest = sizes.sort((a, b) => parseInt(b[1], 10) - parseInt(a[1], 10))[0]?.[0];
    const name = text('.title').replace(/^@\d+\s+/, ''); // «@1005 MY CHEESE regato», a code of theirs
    return {
      id: card.attr('id').replace('brand-product-', ''),
      name,
      maker: makerOf(name),
      price: /^\d+$/.test(whole) && cents ? number(`${whole},${cents}`) : null,
      oldPrice: old ? number(old) : null,
      per: /^το κιλο$/i.test(unit.normalize('NFD').replace(/\p{M}/gu, '')) ? 'kilo' : 'one',
      unit: unitLine(unit),
      from: days[0]?.replace('.', '/') ?? null,
      until: days.at(-1)?.replace('.', '/') ?? null,
      photo: biggest ?? img.attr('src') ?? null,
      tab: tabs.get(card.attr('id')) ?? null,
    };
  }).filter((c) => c.name);
}

// ---- which printed offer is it? --------------------------------------------

const SMALL = new Set('και με σε το τα τη την του των τησ απο για η ο οι χωρισ'.split(' ').flatMap((w) => wordsOf(w)));
const sayingWords = (text) => [...new Set(wordsOf(text).filter((w) => /^\D{2,}$/.test(w) && !SMALL.has(w)))];

// «σιροπιαστό» and «σιροπιαστά», «σουζούκι» and «σουτζούκι».
function alike(a, b) {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short < 5) return false;
  let same = 0;
  while (same < short && a[same] === b[same]) same++;
  if (same >= 5 && same >= Math.max(a.length, b.length) * 0.6) return true;
  // One letter more, less or changed.
  let end = 0;
  while (end < short - same && a.at(-1 - end) === b.at(-1 - end)) end++;
  return short >= 6 && Math.max(a.length, b.length) - same - end <= 1;
}

// Every weight and volume a text can mean: «85γρ 2τεμ» is 85 or 170 grams.
function amountsOf(text) {
  const all = sizesOf(text);
  const packs = [1, ...all.filter((s) => s.kind === 'piece').map((s) => s.amount)];
  return all.filter((s) => s.kind === 'kilo' || s.kind === 'litre').flatMap((s) => packs.map((n) => s.amount * n));
}
const sizesAgree = (a, b) => {
  const [x, y] = [amountsOf(a), amountsOf(b)];
  return !x.length || !y.length || x.some((m) => y.some((n) => Math.abs(m / n - 1) < 0.01));
};

// How much two names say the same, 0–1. A maker only the card has does not count,
// the leaflet shows it as a picture; two makers in letters have to be the same.
function likeness(offer, card) {
  const mine = sayingWords(offer.text);
  const maker = new Set(sayingWords(card.maker ?? ''));
  const other = sayingWords(makerOf(offer.text) ?? '');
  if (maker.size && other.length && !other.some((w) => [...maker].some((m) => alike(w, m)))) return 0;
  const hers = sayingWords(card.name).filter((w) => !maker.has(w) || mine.some((m) => alike(m, w)));
  const hits = hers.filter((w) => mine.some((m) => alike(m, w))).length;
  return hits ? (2 * hits) / (hers.length + mine.filter((m) => !maker.has(m) || hers.includes(m)).length) : 0;
}

// The words of a name beside its maker, when it names one in letters.
function besidesMaker(text) {
  const maker = makerOf(text);
  const of = new Set(sayingWords(maker ?? ''));
  return maker && keyOf(sayingWords(text).filter((w) => !of.has(w)));
}

const ENOUGH = 0.35;
const CLEARLY = 0.08; // … better than the second
const THE_SAME = 0.85;

/**
 * offers: [{ text, title, price }] of the leaflet, cards: of the site, both of
 * one day. The store fills both from one list, so the price is the same to the
 * cent; the sizes agree and one offer at that price says clearly more of the
 * same words (or several with one title: on the cover and inside).
 * → { pairs: Map offer → [cards], alone: [cards], clash: [{ offer, card }],
 * renamed: [{ offer, card }] }. A clash is one product with two prices: we cannot
 * know which one is true. Renamed is one offer with two makers: «HEAD & SHOULDERS
 * αντιπιτυριδικό σαμπουάν 330ml» stood beside a photo of ULTREX, and the site,
 * which has the same photo, says ULTREX (2026-12-21).
 */
export function pairCards(offers, cards) {
  const pairs = new Map();
  const alone = [];
  const clash = [];
  const other = [];
  for (const card of cards) {
    const ranked = offers.filter((o) => sizesAgree(o.text, card.name))
      .map((offer) => ({ offer, like: likeness(offer, card) })).sort((a, b) => b.like - a.like);
    const [first, ...others] = ranked.filter((r) => r.offer.price === card.price);
    const twins = first?.offer.title ? others.filter((r) => r.offer.title === first.offer.title) : [];
    const second = others.find((r) => !twins.includes(r));
    if (first?.like >= ENOUGH && first.like - (second?.like ?? 0) >= CLEARLY) {
      for (const { offer, like } of [first, ...twins]) {
        if (!pairs.has(offer)) pairs.set(offer, []);
        pairs.get(offer).push({ card, like });
      }
      continue;
    }
    const words = besidesMaker(card.name);
    const twoMakers = words && ranked.filter((r) => r.offer.price === card.price && besidesMaker(r.offer.text) === words);
    if (twoMakers?.length) { other.push(...twoMakers.map(({ offer }) => ({ offer, card }))); continue; }
    alone.push(card);
    if (ranked[0]?.like >= THE_SAME && ranked[0].offer.price !== card.price) clash.push({ offer: ranked[0].offer, card });
  }
  const renamed = other.filter((x) => !pairs.has(x.offer));
  for (const [offer, list] of pairs) pairs.set(offer, list.sort((a, b) => b.like - a.like).map((x) => x.card));
  return { pairs, alone, clash, renamed };
}

/**
 * A finder of the store's own products by name, for a photo: the same words and
 * size, whether or not the maker is written; or else, of the same maker and size,
 * the one whose words are all in the other's name («ΧΩΡΙΑΝΟ αγελαδινό ελαφρύ
 * 400γρ», on the site «αγελαδινό τυρί ελαφρύ»). Null when two answer.
 */
export function ownProducts(cards) {
  const read = (name, maker) => {
    const all = wordsOf(name).filter((w) => !SMALL.has(w));
    const of = wordsOf(maker);
    const rest = all.filter((w) => !of.includes(w));
    return { all: keyOf(all), rest: keyOf(rest), words: new Set(rest), size: keyOf(rest.filter((w) => /\d/.test(w))), maker: keyOf(of) };
  };
  const shelf = cards.map((card) => ({ card, ...read(card.name, card.maker) }));
  const holds = (a, b) => [...b.words].every((w) => a.words.has(w));
  return (name, maker = null) => {
    const item = read(name, maker);
    const same = shelf.filter((c) => (!item.maker || !c.maker || c.maker === item.maker) && (c.all === item.all || c.rest === item.all || c.rest === item.rest));
    const found = same.length ? same : shelf.filter((c) => item.maker && c.maker === item.maker && c.size === item.size && (holds(c, item) || holds(item, c)));
    return found.length === 1 ? found[0].card : null;
  };
}
