// On which shelf of the app does an offer of Discount Markt stand? (2026-12-23)
//
// The store has aisles only for its own brands: the tabs of their pages on its
// website (lib/dm-site). For everything else the other supermarkets answer: where
// do they keep what has the most similar name (lib/similar-department)? The rest
// of the leaflet's page decides what stays unclear, «Κυδώνια» among fruit.
//
// Pure: no database, no internet.
import { categorizeForChain } from '../../lib/categories.ts';
import { browsePlace, BROWSE_TREE, isKnownKind, isNamedFrozen, isNonGrocery, norm } from '../../lib/browse-tree.ts';
import { isNeverShelved } from '../../lib/shelf-aisles.ts';
import { wordsOf } from './dm-words.mjs';
import { decideDepartments, groupVotes, nameVotes } from './similar-department.mjs';

/** A shop's label for what has no shelf in the app: pans, toys, slippers. */
export const NO_SHELF = 'none';
/** The shelf of a product record as one word: «cheese/yellow». */
export const shelfId = ({ cat, sub }) => (cat ? `${cat}/${sub}` : NO_SHELF);

// What we know of an offer before we read its name.
const shelvesIn = (ok) => BROWSE_TREE.filter((g) => ok(g.id)).flatMap((g) => g.subs.map((s) => `${g.id}/${s.id}`));
const NOT_FOOD = new Set([NO_SHELF, ...shelvesIn((cat) => ['home', 'care', 'baby', 'pets'].includes(cat))]);
const COUNTERS = new Set(shelvesIn((cat) => ['meat', 'fresh', 'cheese'].includes(cat)));
const OVEN = new Set(shelvesIn((cat) => cat === 'bakery'));
const NO_FROZEN_PIES = new Set([NO_SHELF, ...shelvesIn(() => true).filter((s) => s !== 'frozen/pies')]);
const IN_CM = /\d\s?cm(?!\p{L})/iu;
const BY_WEIGHT = /\d\s?(?:γρ|κιλ|ml|lt|kg)(?!\p{L})/iu;
function onlyIn({ name, brand, loose, baked, noAmount }) {
  if (loose) return COUNTERS;
  if (baked) return OVEN;
  if (noAmount) return NOT_FOOD; // a book: «Ένας γίγαντας στο σχολείο» is no bean
  if (IN_CM.test(name) && !BY_WEIGHT.test(name)) return NOT_FOOD; // «Άγιος Βασίλης 65cm»
  return brand ? null : NO_FROZEN_PIES; // a frozen pie has a maker, a bagel from the oven none
}

const byItsWords = (name) => {
  const place = browsePlace(name, categorizeForChain('discountmarkt', name).dept);
  return place || isNonGrocery(name) ? shelfId(place ?? {}) : null;
};
// Its name says it all: a kind that is one thing in every aisle, something frozen, or a
// name of one word («Φρατζόλα», «Πραλίνα με γεύση …»), which the longer names of others
// only blur.
function saidByName({ name, brand }) {
  if (isNeverShelved(name)) return NO_SHELF;
  const oneWord = !brand && wordsOf(name.split(/\s(?:με|γεύση)\s/u)[0]).filter((w) => /^\D/.test(w)).length === 1;
  return isKnownKind(name) || isNamedFrozen(name) || oneWord ? byItsWords(name) : null;
}

const saying = (text) => wordsOf(text).filter((w) => /^\D{3,}$/.test(w));
const SAME_KIND = 0.5; // of an offer's words in the name of the store's own product
const scaled = (votes, part) => new Map([...votes].map(([shelf, v]) => [shelf, v * part]));
const LABEL = 1 / 3; // the tab's own words, against its products
const OUR_WORDS = new Map(BROWSE_TREE.flatMap((g) => g.subs.map((s) => [norm(s.label), shelfId({ cat: g.id, sub: s.id })])));
const ALL_IT_MAKES = 0.5;
const PAGE = 0.4; // the offers whose name says it all speak louder on a page than elsewhere

/**
 * items: [{ name, also, page, brand, loose, baked, noAmount }] of the leaflet (also:
 * its name on the website; loose: sold by the kilo; baked: only where there is an
 * oven; noAmount: «each pack», where food would have its weight or its pieces),
 * own: the cards of the brand pages, similar: similarDepartments of the other
 * stores' items by shelfId. → the shelf id of each, NO_SHELF for what has none,
 * null when nobody says anything.
 */
export function shelvesOf(items, { own, similar }) {
  // Its own brand means nothing to the other stores: «ΓΛΥΚΙΑ ΠΑΡΑΔΟΣΗ» is no «γλυκιά πάπρικα».
  const brands = new Set(own.map((c) => c.maker).filter(Boolean));
  const bare = (name, brand) => (brands.has(brand) && name.startsWith(brand) ? name.slice(brand.length).trim() : name);
  // The website often says more than the leaflet: «… παγωτό 4 γεύσεις».
  const ask = ({ name, brand, also }) => ({ name: [...new Set([name, also].filter(Boolean).map((n) => bare(n, brand)))].join(' '), maker: brands.has(brand) ? null : brand });

  const products = new Map(); // brand → [{ tab, words, votes }]
  for (const { name, maker, tab } of own.filter((c) => c.maker)) {
    if (!products.has(maker)) products.set(maker, []);
    const asked = ask({ name, brand: maker });
    products.get(maker).push({ tab, words: new Set(saying(asked.name)), votes: nameVotes(asked, similar, byItsWords) });
  }
  // The tab of the brand's most similar product; without one, all the brand makes.
  // The leaflet leaves out a maker too («Αγελαδινό τυρί κομμένο σε φέτες 2κιλ»):
  // then only a product whose name is the same, word for word.
  const beside = ({ name, brand }) => {
    const words = saying(bare(name, brand));
    const like = ({ words: hers }) => { const both = words.filter((w) => hers.has(w)).length; return both / words.length >= SAME_KIND ? both / Math.max(words.length, hers.size) : 0; };
    const all = products.get(brand) ?? (brand ? [] : [...products.values()].flat().filter((p) => like(p) === 1));
    if (!all.length) return null;
    const [nearest] = [...all].filter((p) => p.tab).sort((a, b) => like(b) - like(a));
    if (!nearest || !like(nearest)) return scaled(groupVotes(all.map((p) => p.votes)), ALL_IT_MAKES);
    if (OUR_WORDS.has(norm(nearest.tab))) return new Map([[OUR_WORDS.get(norm(nearest.tab)), 1]]); // «Λευκά Τυριά»
    const label = groupVotes([nameVotes({ name: nearest.tab }, similar, byItsWords)]);
    const mates = groupVotes(all.filter((p) => p.tab === nearest.tab).map((p) => p.votes));
    return new Map([...new Set([...label.keys(), ...mates.keys()])].map((s) => [s, LABEL * (label.get(s) ?? 0) + (1 - LABEL) * (mates.get(s) ?? 0)]));
  };
  return decideDepartments(items.map((i) => {
    const only = onlyIn(i);
    const said = saidByName(i);
    return { ...ask(i), page: i.page, known: said && (!only || only.has(said)) ? said : null, only, group: beside(i) };
  }), similar, byItsWords, PAGE);
}
