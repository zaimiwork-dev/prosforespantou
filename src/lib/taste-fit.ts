// How well an offer fits what this shopper really takes, inside a kind they like
// (2027-01-01). The kind alone is too wide: a mother with No 4 nappies was shown
// No 1 and No 6, someone who takes gluten-free pasta was shown wheat pasta, and a
// plain filter coffee brought hazelnut, caramel and vanilla (persona test r11).
//
// Three things are read from the names:
//   words  what it is («κετσαπ», «μουσταρδα»): like goes with like inside a wide shelf
//   marks  the special versions: without gluten / lactose / caffeine / alcohol / sugar,
//          organic, vegan, wholegrain, flavoured coffee and beer
//   nappy  the number of a nappy
// A mark counts both ways: who takes the special version gets it first, who never
// does gets the ordinary one first. Nothing is ever hidden, only moved down, and
// nothing about the shopper is stored: lib/for-you computes it and forgets it.
//
// Pure + strip-safe.

const fold = (name: string) =>
  ` ${name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\d%+.,]+/gu, ' ')} `;

export type Mark = 'gluten' | 'lactose' | 'caffeine' | 'alcohol' | 'sugar' | 'organic' | 'vegan' | 'whole' | 'flavour';

// `on`: the shelves where the words mean this (a mouthwash «χωρίς αλκοόλ» is no beer).
const FOOD = /^(?!care|home|pets)/;
// `by`: the shelves where the ordinary version has the thing, said or not (a bread that
// says nothing is a wheat bread; a yoghurt without the word «γλουτένη» is no risk).
const MARKS: { mark: Mark; on: RegExp; says: RegExp; by?: RegExp }[] = [
  { mark: 'gluten', on: FOOD, says: /γλουτεν|gluten/, by: /^(pasta\/pasta|bakery(?!\/spreads)|cooking\/flour|snacks\/(biscuits|crackers|wafers)|frozen\/pies|drinks\/beer)/ },
  { mark: 'lactose', on: FOOD, says: /λακτοζ|lactose|lacto free|freelact|delact/, by: /^(dairy\/(milk\/(?!plant)|yogurt|cream|desserts|butter)|cheese\/(spread|white\/fresh))/ },
  { mark: 'caffeine', on: /^drinks/, says: /χωρισ καφειν|ντεκαφ|decaf/ },
  { mark: 'alcohol', on: /^drinks\/(beer|wine|spirits)/, says: /χωρισ αλκοολ| ανευ |alcohol free|(?<!\d)0[.,]0/ },
  { mark: 'sugar', on: FOOD, says: /χωρισ (?:προσθετη |προσθηκη )?ζαχαρ| zero |sugar ?free|no sugar|στεβια|stevia/ },
  { mark: 'organic', on: FOOD, says: /βιολογικ| bio / },
  { mark: 'vegan', on: FOOD, says: /vegan|βιγκαν/ },
  { mark: 'whole', on: /^(bakery|pasta|snacks|cooking)/, says: /ολικησ|ολ\.? ?αλεσ|integral|whole ?(?:grain|wheat)/ },
  { mark: 'flavour', on: /^drinks\/(coffee|beer)/, says: /γευση|flavou?r|φουντουκ|καραμελ|βανιλ|αμυγδαλ|σοκολατ|κανελ|καρυδα|λεμον|radler|γκρειπ|lime/ },
];
// What someone avoids for their health, or to stay awake or sober: the other
// version is hardly ever what they want. The rest are tastes.
const FIRM: ReadonlySet<Mark> = new Set<Mark>(['gluten', 'lactose', 'caffeine', 'alcohol']);
// … and these two hold in every shelf, not only where they were seen.
const DIET: ReadonlySet<Mark> = new Set<Mark>(['gluten', 'lactose']);

const NAPPY_NO = / [nν][oο]?\.? ?(\d)\+?(?![\d.,])/;

// Packing, sizes and shop talk say nothing about what it is.
const TALK = /^(τεμ|τμχ|συσκ|δωρο|εκπτ|φθην|δωρε|προσφ|φυλλ|ρολλ|ρολα|μεζο|πλυσ|κουτι|φιαλ|βαζο|ποτηρ|σακουλ|πακετ|multi|pack|value|size|ελλην|εισαγ|ποπ|π\.ο|τησ|του|των|για|απο|και|χωρ|με$|σε$|the|with|and|new|νεο|αλλα|μικρ|μεγαλ|extra|plus|κιλο|λιτρ|eco|οικον)/;
const MAX_WORDS = 8;

export type Fit = { words: string[]; marks: Mark[]; nappy: number | null };
export const NO_FIT: Fit = { words: [], marks: [], nappy: null };

/** What a name says it is. `type`: its browse-tree key («drinks/coffee/filter»). */
export function fitOf(name: string | null | undefined, type: string | null, brand?: string | null): Fit {
  if (!name || !type) return NO_FIT;
  const text = fold(name);
  const maker = new Set(fold(brand ?? '').split(' ').filter(Boolean));
  const words: string[] = [];
  for (const raw of text.split(' ')) {
    if (words.length >= MAX_WORDS) break;
    if (raw.length < 3 || /\d/.test(raw) || maker.has(raw) || TALK.test(raw)) continue;
    const stem = raw.slice(0, 5);
    if (!words.includes(stem)) words.push(stem);
  }
  const no = type === 'baby/nappies' ? text.match(NAPPY_NO)?.[1] : undefined;
  return { words, marks: MARKS.filter((m) => m.on.test(type) && m.says.test(text)).map((m) => m.mark), nappy: no ? Number(no) : null };
}

type Offer = { type: string | null; fit?: Fit };
type Liked = { type: string | null; fit?: Fit; score: number };

// A version half the shelf carries tells nothing about who takes it.
const COMMON = 0.5;
const between = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/**
 * 0.1–1.2: how well an offer of a kind the shopper likes fits what they take.
 * `pool` = every live offer (it says how common a word or a version is).
 */
export function fitter(liked: readonly Liked[], pool: readonly Offer[]): (o: Offer) => number {
  const kinds = new Map<string, Liked[]>();
  for (const l of liked) if (l.type && l.fit) kinds.set(l.type, [...(kinds.get(l.type) ?? []), l]);
  if (kinds.size === 0) return () => 1;

  const size = new Map<string, number>();
  const marked = new Map<string, number>(); // `${type} ${mark}`
  const wordIn = new Map<string, number>(); // `${type} ${word}`, only for liked kinds
  for (const o of pool) {
    if (!o.type || !o.fit) continue;
    size.set(o.type, (size.get(o.type) ?? 0) + 1);
    for (const m of o.fit.marks) marked.set(`${o.type} ${m}`, (marked.get(`${o.type} ${m}`) ?? 0) + 1);
    if (kinds.has(o.type)) for (const w of o.fit.words) wordIn.set(`${o.type} ${w}`, (wordIn.get(`${o.type} ${w}`) ?? 0) + 1);
  }
  const tells = (type: string, { mark, on, by }: (typeof MARKS)[number]) => {
    if (by) return by.test(type);
    const part = (marked.get(`${type} ${mark}`) ?? 0) / (size.get(type) ?? 1);
    return on.test(type) && part > 0 && part < COMMON;
  };

  // How much of what they take carries the mark: in each kind, and for a diet over all kinds.
  const share = new Map<string, number>();
  for (const m of MARKS) {
    const { mark } = m;
    let yes = 0;
    let all = 0;
    let items = 0;
    for (const [type, ls] of kinds) {
      if (!tells(type, m)) continue;
      const a = ls.reduce((n, l) => n + l.score, 0);
      const y = ls.reduce((n, l) => n + (l.fit!.marks.includes(mark) ? l.score : 0), 0);
      share.set(`${type} ${mark}`, a > 0 ? y / a : 0);
      yes += y;
      all += a;
      items += ls.filter((l) => l.fit!.marks.includes(mark)).length;
    }
    // One gluten-free biscuit is no diet: two different items, and most of what they take.
    if (DIET.has(mark) && items >= 2 && yes / all >= 0.6) share.set(mark, yes / all);
  }

  const nappies = new Map<number, number>();
  for (const l of kinds.get('baby/nappies') ?? []) if (l.fit!.nappy != null) nappies.set(l.fit!.nappy, (nappies.get(l.fit!.nappy) ?? 0) + l.score);
  const nappy = [...nappies].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;

  const weight = (type: string, w: string) => Math.log(1 + (size.get(type) ?? 1) / (1 + (wordIn.get(`${type} ${w}`) ?? 0)));
  const sum = (type: string, ws: readonly string[]) => ws.reduce((n, w) => n + weight(type, w), 0);

  const likeness = (type: string, words: readonly string[], ls: readonly Liked[]) => {
    const own = sum(type, words);
    let best = 0;
    for (const l of ls) {
      const theirs = sum(type, l.fit!.words);
      if (own + theirs === 0) return 1;
      best = Math.max(best, (2 * sum(type, words.filter((w) => l.fit!.words.includes(w)))) / (own + theirs));
    }
    return best;
  };

  return (o) => {
    if (!o.type || !o.fit) return 1;
    const { type, fit } = o;
    let f = 1;
    for (const m of MARKS) {
      if (!tells(type, m)) continue;
      const { mark } = m;
      const has = fit.marks.includes(mark);
      const r = Math.max(share.get(mark) ?? 0, share.get(`${type} ${mark}`) ?? 0);
      const known = share.has(mark) || share.has(`${type} ${mark}`);
      const firm = FIRM.has(mark);
      if (has) {
        const low = known ? (firm ? 0.35 : 0.7) : 0.85;
        f *= low + (1.1 - low) * between(r, 0.1, 0.5);
      } else if (known) {
        const low = firm ? 0.3 : 0.7;
        f *= 1 - (1 - low) * between(r, 0.6, 0.9);
      }
    }
    const ls = kinds.get(type);
    if (ls) {
      if (nappy != null && type === 'baby/nappies') {
        // The next number is for the baby that grows; every other one does not fit.
        f *= fit.nappy == null ? 0.5 : fit.nappy === nappy ? 1.2 : (nappies.get(fit.nappy) ?? 0) >= nappies.get(nappy)! / 2 ? 1 : fit.nappy === nappy + 1 ? 0.5 : 0.1;
      }
      f *= 0.55 + 0.45 * Math.min(1, likeness(type, fit.words, ls) / 0.5);
    }
    return Math.max(0.1, Math.min(1.2, f));
  };
}
