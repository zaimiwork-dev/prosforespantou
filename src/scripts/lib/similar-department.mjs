// Which department is a leaflet offer that no product record knows? (2026-12-23)
// Three voices: the store's own items with the most similar names, the keywords
// of lib/categories, and the other offers on the same page of the leaflet. A
// single word put «ORAL B pro kids frozen ηλεκτρική οδοντόβουρτσα» with the
// frozen food; its neighbours on ab.gr are toothbrushes.
//
// Measured on ab.gr: of 1,521 items, asked of a shop without them, the similar
// names alone get 93 % right, the keywords alone 75 %. Of ΑΒ's leaflet 14/12–02/01
// the three together get 172 of 175 known offers right and all 71 others (by eye).
//
// Pure: no database, no internet.
import { parseName } from '../../lib/product-linker.ts';

const wordsOf = (name) => [...new Set(parseName(name).tokens.map((t) => t.key))].filter((w) => !/^\d/.test(w));
// «ολικής» and «ολική»: one stem, another ending.
function sameWord(a, b) {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 5 && n >= Math.max(a.length, b.length) - 2;
}

const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);

const NEIGHBOURS = 5;

/**
 * items: [{ name, department }] of one store. The answer is a function:
 * name → Map(department → how sure, 0–1). A rare word weighs more than a common
 * one; words nobody else uses lower the certainty of the whole answer.
 */
export function similarDepartments(items) {
  const users = new Map(); // word → the items that have it
  items.forEach((item, i) => { for (const w of wordsOf(item.name)) users.set(w, [...(users.get(w) ?? []), i]); });
  const vocabulary = [...users.keys()];
  const found = new Map();
  const usersOf = (word) => {
    if (!found.has(word)) found.set(word, new Set(vocabulary.filter((v) => sameWord(word, v)).flatMap((v) => users.get(v))));
    return found.get(word);
  };
  return (name) => {
    const shared = new Map();
    let whole = 0;
    for (const word of wordsOf(name)) {
      const all = usersOf(word);
      const weight = Math.log(items.length / Math.max(all.size, 1));
      whole += weight;
      for (const i of all) shared.set(i, (shared.get(i) ?? 0) + weight);
    }
    const nearest = [...shared].sort((a, b) => b[1] - a[1]).slice(0, NEIGHBOURS);
    const votes = new Map();
    for (const [i, weight] of nearest) add(votes, items[i].department, weight ** 2);
    const total = sum(votes);
    for (const [department, v] of votes) votes.set(department, (v / total) * (nearest[0][1] / whole));
    return votes;
  };
}

const KEYWORDS = 0.35;
const PAGE = 0.5;

/**
 * offers: [{ name, page, known, only }]: `known` is the department when the item
 * is on the store's site, `only` the departments it can be in (a Set) or null.
 * → the department of each, null when nobody says anything.
 */
export function decideDepartments(offers, similar, keywords) {
  const own = offers.map((o) => (o.known ? new Map([[o.known, 1]]) : similar(o.name)));
  return offers.map((o, i) => {
    if (o.known) return o.known;
    const votes = new Map(own[i]);
    add(votes, keywords(o.name), KEYWORDS);
    const page = new Map();
    offers.forEach((x, k) => { if (k !== i && x.page === o.page) for (const [d, v] of own[k]) add(page, d, v); });
    const all = sum(page);
    for (const [d, v] of page) add(votes, d, (PAGE * v) / all);
    const [best] = [...votes].filter(([d, v]) => v > 0 && d && d !== 'Άλλο' && (!o.only || o.only.has(d))).sort((a, b) => b[1] - a[1]);
    return best?.[0] ?? null;
  });
}
