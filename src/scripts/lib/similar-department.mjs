// Which department, or which shelf, is a leaflet offer that no product record
// knows? (2026-12-23) Three voices: where the stores keep the items with the most
// similar names, the keywords of lib/categories, and the other offers on the same
// page of the leaflet. A single word put «ORAL B pro kids frozen ηλεκτρική
// οδοντόβουρτσα» with the frozen food; its neighbours on ab.gr are toothbrushes.
//
// Measured with 15,900 items of five stores, asked of a shop without that product:
// the right one of our 75 shelves for 87 % by the similar names, 78 % by the words
// alone, 89 % by the two together. ΑΒ's leaflet 14/12–02/01: 173 of 175 known offers.
//
// Pure: no database, no internet.
import { parseName } from '../../lib/product-linker.ts';

const wordsOf = (name) => [...new Set(parseName(name).tokens.map((t) => t.key))].filter((w) => !/^\d/.test(w));
// «ολικής» and «ολική»: one stem, another ending.
const STEM = 5;
function sameStem(a, b) {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= STEM && n >= Math.max(a.length, b.length) - 2;
}

const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);

const NEIGHBOURS = 15;
const LOUDER = 6; // the nearest names speak loudest: their likeness to this power
// «Κυδώνια» are quinces and not «Γλυκό Κυδώνι σε βάζο»: the words only the other
// name has count too, but less than those only the asked one has.
const ASKED = 2 / 3;
// A word counts less when …
const MAKER = 0.5; // … it is the maker's: «ΜΠΕΛΑΣ φέτα» sells hard cheese too;
const FLAVOUR = 0.5; // … it is a flavour: «πραλίνα με γεύση μελομακάρονο»;
const ENDING = 0.8; // … only the stem is the same: «φρυγανιέρα» is no «φρυγανιές».

/**
 * items: [{ name, department }] of the stores; `department` is any label, also a
 * shelf («cheese/yellow»). The answer is a function: (name, its maker or null, the
 * only departments to look in or null) → Map(department → how sure, 0–1). A rare
 * word weighs more than a common one; words nobody else uses lower the certainty
 * of the whole answer.
 */
export function similarDepartments(items) {
  const words = items.map((item) => wordsOf(item.name));
  const users = new Map(); // word → the items that have it
  words.forEach((list, i) => { for (const w of list) { if (!users.has(w)) users.set(w, []); users.get(w).push(i); } });
  const byStart = new Map();
  for (const w of users.keys()) { const s = w.slice(0, STEM); if (!byStart.has(s)) byStart.set(s, []); byStart.get(s).push(w); }
  const weigh = (count) => Math.log(items.length / Math.max(count, 1));
  const whole = words.map((list) => list.reduce((n, w) => n + weigh(users.get(w).length), 0));
  const found = new Map(); // word → item → how much of the word it has
  const usersOf = (word) => {
    if (!found.has(word)) {
      const forms = (byStart.get(word.slice(0, STEM)) ?? []).filter((v) => v !== word && sameStem(word, v));
      found.set(word, new Map([...forms.flatMap((v) => users.get(v)).map((i) => [i, ENDING]), ...(users.get(word) ?? []).map((i) => [i, 1])]));
    }
    return found.get(word);
  };
  return (name, maker = null, only = null) => {
    const his = new Set(wordsOf(maker ?? ''));
    const kind = new Set(wordsOf(name.split(/\s(?:γεύση|άρωμα)\s/iu)[0]));
    const shared = new Map();
    let asked = 0;
    for (const word of wordsOf(name)) {
      const all = usersOf(word);
      const weight = weigh(all.size) * (his.has(word) ? MAKER : 1) * (kind.has(word) ? 1 : FLAVOUR);
      asked += weight;
      if (weight > 0) for (const [i, part] of all) add(shared, i, weight * part);
    }
    const nearest = [...shared].filter(([i]) => !only || only.has(items[i].department))
      .map(([i, weight]) => [i, weight / (asked ** ASKED * whole[i] ** (1 - ASKED))])
      .sort((a, b) => b[1] - a[1]).slice(0, NEIGHBOURS);
    const votes = new Map();
    for (const [i, like] of nearest) add(votes, items[i].department, like ** LOUDER);
    const total = sum(votes);
    for (const [department, v] of votes) votes.set(department, (v / total) * Math.min(1, nearest[0][1]));
    return votes;
  };
}

/** What a group says together: Map(department → its part, 0–1) of the votes of its members. */
export function groupVotes(list) {
  const votes = new Map();
  for (const own of list) for (const [d, v] of own) add(votes, d, v);
  const all = sum(votes);
  for (const [d, v] of votes) votes.set(d, v / all);
  return votes;
}

const KEYWORDS = 0.25;
const PAGE = 0.5;

/** What an offer's own name says: Map(department → votes). keywords: name → its department or null. */
export function nameVotes({ name, maker = null, only = null }, similar, keywords) {
  const votes = new Map(similar(name, maker, only));
  const word = keywords(name);
  if (word && word !== 'Άλλο') add(votes, word, KEYWORDS);
  return votes;
}

/**
 * offers: [{ name, maker, page, known, only, group }]: `known` is the department
 * when the store says it, `only` the departments it can be in (a Set) or null,
 * `group` the votes (groupVotes) of the products the store itself keeps beside it;
 * pageWeight: how loud the rest of its page speaks.
 * → the department of each, null when nobody says anything.
 */
export function decideDepartments(offers, similar, keywords, pageWeight = PAGE) {
  const own = offers.map((o) => (o.known ? new Map([[o.known, 1]]) : nameVotes(o, similar, keywords)));
  return offers.map((o, i) => {
    if (o.known) return o.known;
    const page = groupVotes(own.filter((_, k) => k !== i && offers[k].page === o.page));
    const votes = new Map(own[i]);
    for (const [d, v] of page) add(votes, d, pageWeight * v);
    for (const [d, v] of o.group ?? []) add(votes, d, v);
    const [best] = [...votes].filter(([d, v]) => v > 0 && d && d !== 'Άλλο' && (!o.only || o.only.has(d))).sort((a, b) => b[1] - a[1]);
    return best?.[0] ?? null;
  });
}
