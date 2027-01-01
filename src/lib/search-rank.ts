// Search relevance — shared by the server search action AND the client
// suggestion dropdown so the two can't drift (they previously each had their
// own copy of the greeklish expansion and both matched bare substrings).
//
// Why this exists: substring LIKE + ORDER BY expiry meant searching "γάλα"
// (milk) returned body lotions ("ΓΑΛΑκτωμα") and honey-milk soaps before any
// actual milk. Ranking principles, in order of weight:
//   1. WHERE the term matches: whole word in the name > word-prefix in the
//      name > substring in the name > description/category only.
//   2. WHAT the user means: the query runs through the same categorizer the
//      catalog uses — "γάλα" maps to Γαλακτοκομικά, so dairy rows outrank a
//      soap whose scent name also contains the word.
//   3. Popularity (hotScore) breaks ties, never decides relevance.
//
// Pure + strip-safe (no enums/decorators) — imported by .mjs-style client
// components and server actions alike.

import { categorize, DEPARTMENTS } from './categories.ts';
import { brandByEar } from './brands-by-ear.ts';
import { oneAlphabet } from './one-alphabet.ts';
import { giftAsked, isSimpleQuery, parseQuery, queryText, UNIT_PATTERNS, type ParsedQuery, type QueryNumber, type QueryWord } from './search-query.ts';

const GREEKLISH_MAP: Record<string, string> = {
  th: 'θ', ch: 'χ', ps: 'ψ', ou: 'ου', mp: 'μπ',
  a: 'α', b: 'β', g: 'γ', d: 'δ', e: 'ε',
  z: 'ζ', h: 'η', i: 'ι', k: 'κ', l: 'λ',
  m: 'μ', n: 'ν', x: 'ξ', o: 'ο', p: 'π',
  r: 'ρ', s: 'σ', t: 'τ', u: 'υ', y: 'υ',
  f: 'φ', v: 'β', w: 'ω', q: 'κ',
};

// Written in normalised form (no accents, final sigma as «σ») because that is
// what both the SQL recall and the ranking compare against.
const SYNONYMS = [
  ['gouda', 'γουδα', 'γκουντα'],
  ['bacon', 'μπεικον', 'μπεηκον'],
  ['edam', 'ενταμ'],
  ['cheddar', 'τσενταρ'],
  ['kelloggs', 'κελογκσ'],
  ['quaker', 'κουακερ'],
  ['pampers', 'παμπερσ'],
  // Words the chains write two ways. Counts are live offers per spelling on
  // 2026-11-16 (.local-scratch/spelling-pairs.mjs): a shopper typing one
  // spelling was not shown the other.
  ['αντηλιακ', 'αντιηλιακ'],
  ['μπυρ', 'μπιρ'], // μπύρα 17 / μπίρα 58
  ['αυγα', 'αβγα'],
  ['beer', 'μπυρα', 'μπιρα'],
  ['ντοματ', 'τοματ'], // ντομάτα 47 / τομάτα 192
  ['τσιπσ', 'chips'], // 26 / 33
  ['εσπρεσο', 'εσπρεσσο', 'espresso'], // 0 / 0 / 121
  ['καπουτσινο', 'cappuccino'], // 0 / 17
  ['πιτσα', 'pizza'], // 37 / 16
  ['μπεργκερ', 'burger'], // 2 / 13
  ['κρακερ', 'cracker'], // 8 / 15
  ['βοτκα', 'vodka'], // 5 / 8
  ['ουισκι', 'whisky', 'whiskey'], // 22 / 7 / 2
  ['κετσαπ', 'ketchup'], // 59 / 4
  ['σαμπουαν', 'shampoo'], // 408 / 27
  ['γιαουρτι', 'yogurt', 'yoghurt'], // 109 / 10 / 6
  ['κρουασαν', 'croissant'], // 75 / 3
  ['mayonnaise', 'μαγιονεζα'],
  ['μαγιονεζα', 'mayo'], // 50 / 11
  ['σοκολατα', 'chocolate'], // 508 / 38
  ['τοστ', 'toast'], // 88 / 5
  // «Barilla gluten free» found nothing: names say «Χωρίς Γλουτένη» (round 4).
  ['γλουτενη', 'gluten'],
  ['λακτοζη', 'lactose'],
  ['βρωμ', 'oat'], // «alpro oat» found nothing: names say «Βρώμης» (round 7)
  ['χωρισ', 'free'],
];

const PAIRS: Record<string, [string, string]> = { ντ: ['d', 'nd'], μπ: ['b', 'mb'], γκ: ['g', 'ng'] };

const MEAT = ['μοσχαρ', 'χοιριν', 'κοτοπουλ', 'αρνι', 'κατσικ', 'κιμασ', 'μπριζολ', 'πανσετ', 'παντσετ'];
const FRUIT = ['μηλα', 'πορτοκαλια', 'μπανανεσ', 'μπανανα', 'μανταρινια', 'αχλαδια', 'ακτινιδια', 'λεμονια', 'σταφυλια', 'φραουλεσ', 'ροδακινα', 'καρπουζι', 'πεπονι'];
const VEGETABLES = ['ντοματεσ', 'αγγουρια', 'μαρουλι', 'λαχανο', 'κολοκυθια', 'καροτα', 'μπροκολο', 'σπανακι', 'πιπεριεσ', 'κουνουπιδι', 'κρεμμυδια', 'πατατεσ', 'μελιτζανεσ', 'πρασο'];
// Bin bags: stores write «απορριμμάτων» (or a slip of it), shoppers «σκουπιδιών».
const RUBBISH = ['απορριμματ', 'απορριματ', 'απορ.'];
const FISH = ['τσιπουρ', 'λαβρακι', 'σολομοσ', 'μπακαλιαρ', 'γαυροσ', 'σαρδελ', 'γλωσσα', 'περκα', 'ξιφια', 'φαγκρι']; // not «κολιόσ»: on a pack it is the dairy

// One-way: the shopper's everyday word → how product names say it. Not the
// other way round — «ελαιόλαδο» must not bring sunflower oil.
// «λάδι»: product names say «Ελαιόλαδο» / «Ηλιέλαιο», so the search found only
// hair and truffle oil (persona test 2026-12-02); the department boost then
// puts the olive oils first.
const ONE_WAY: Record<string, string[]> = {
  λαδι: ['ελαιολαδο', 'ηλιελαιο'],
  // «Παπαγάλος» is Λουμίδης' classic coffee; store names often say only
  // «Λουμίδης» (round 5: «ΚΑΦΕΣ ΠΑΠΑΓΑΛΟΣ» missed ΑΒ's Λουμίδης at 7,34 €).
  παπαγαλοσ: ['λουμιδη'],
  // Pasta is sold by its shape: «ΜΕΛΙΣΣΑ GLUTEN FREE ΣΠΑΓΓΕΤΙ» never says
  // «ζυμαρικά», so «ζυμαρικά χωρίς γλουτένη» showed sauces (round 7, Ελένη).
  ζυμαρικα: ['σπαγγετι', 'σπαγετι', 'πεννεσ', 'πενεσ', 'κριθαρακι', 'χυλοπιτ', 'ταλιατελ', 'φουσιλι', 'μακαρονια', 'spaghetti', 'penne', 'fusilli', 'pasta'],
  // Most stores write wine as «Οίνος» («ΝΕΜΕΑ Αγιωργίτικο Ερυθρός Οίνος»):
  // «ΚΡΑΣΙ ΝΕΜΕΑ» showed 5 Μασούτης wines and none of the 17 others (persona
  // round 8, Κώστας). Not «οινο»: that is also «οινόπνευμα».
  // «μακαρόνια χωρίς γλουτένη» found nothing in the catalogue: the names say
  // «Σπαγγέτι». The long shapes only; «ζυμαρικά» is the word for all of them.
  μακαρονια: ['σπαγγετι', 'σπαγετι', 'spaghetti', 'λινγκουινι', 'linguine'],
  // Fish is sold by its own name: «ψάρια» found only cat food (2026-12-22).
  σκουπιδιων: RUBBISH,
  σκουπιδια: RUBBISH,
  // «φρούτα» gave fruit cups in juice: fresh fruit is sold by its own name too.
  φρουτα: FRUIT,
  λαχανικα: VEGETABLES,
  // «κρέας» gave ravioli «με κρέας» and stock cubes (2026-12-22).
  κρεασ: MEAT,
  κρεατα: MEAT,
  ψαρια: FISH,
  ψαρι: FISH,
  κρασι: ['οινοσ', 'οινου', 'οινων', 'wine'],
  κρασια: ['οινοσ', 'οινου', 'οινων', 'wine'],
  οινοσ: ['κρασι'],
  // Nobody writes it, everybody says it.
  οδοντοπαστα: ['οδοντοκρεμα'],
  // The plural found four offers, «Νεράιδες» wine first; the names say «Νερό» (persona test r9).
  νερα: ['νερο'],
  // What a grandmother calls them: each found nothing with the thing on offer (persona test r11, Δέσποινα).
  σπορελαιο: ['ηλιελαιο', 'αραβοσιτελαιο', 'καλαμποκελαιο'],
  μπελντεσ: ['τοματοπολτ', 'πελτε'],
  πελτεσ: ['τοματοπολτ'],
  πελτε: ['τοματοπολτ'],
  γιουφκαδεσ: ['χυλοπιτ'],
  κοκκινογουλια: ['παντζαρ'],
  κοκκινογουλι: ['παντζαρ'],
  μπουγαδα: ['απορρυπαντικο πλυντηριου ρουχων', 'απορρυπαντικο ρουχων', 'υγρο πλυντηριου ρουχων', 'σκονη πλυντηριου ρουχων'],
  βουτηματα: ['κουλουρακ', 'μπισκοτ'],
  πιτυριδα: ['αντιπιτυριδικ'],
};

// The same, for words that bend (μοσχαρίσιος, -α, -ια): matched by how they start.
// Found by typing 229 lines of a weekly list (persona test r9, Μαρία: «κιμάς
// μοσχαρίσιος» and «αυγά 10άδα» said «δεν βρήκαμε προσφορές» with both on offer);
// 25 of them found nothing. Store items per wording, 2026-12-31.
const LAUNDRY = ['υγρο πλυντηριου', 'σκονη πλυντηριου', 'καψουλεσ πλυντηριου', 'ταμπλετεσ πλυντηριου', 'υγρο πιατων', 'υγρο ρουχων'];
const ONE_WAY_START: [RegExp, string[]][] = [
  // Beef is «Μοσχάρι» (212), «Βοδινό» (253) or «Βόειο» (161), hardly ever «μοσχαρίσιο» (21).
  [/^(μοσχαρισι|βοδιν|βοει)/, ['μοσχαρ', 'βοει', 'βοδιν']],
  // 632 detergents never say the word: «SKIP Υγρό Πλυντηρίου Ρούχων» (245 at ΑΒ).
  [/^απορρυπαντικ/, LAUNDRY],
  // «κρασί άσπρο», «ζάχαρη άσπρη»: names say «Λευκό».
  [/^ασπρ(οσ|η|ο|ου|εσ|α|οι|ησ)$/, ['λευκ']],
  [/^αγελαδιν/, ['αγελαδ']],
  [/^γατ(α|ασ|εσ|ων|ια)$/, ['γατασ', 'γατεσ', 'γατων']],
  [/^σκυλ(οσ|ου|ο|ουσ|ια|ων)$/, ['σκυλου', 'σκυλουσ', 'σκυλων']],
  // One store in four writes «Γατοτροφή», the rest «Τροφή Γάτας», «Κονσέρβα Γάτας» (6 of 28 offers found).
  [/^γατοτροφ/, ['τροφη γατασ', 'τροφη για γατ', 'τροφη για στειρωμενεσ γατ', 'κονσερβα γατασ', 'πατε για γατ', 'whiskas', 'sheba', 'gourmet']],
  [/^σκυλοτροφ/, ['τροφη σκυλ', 'τροφη για σκυλ', 'τροφη για ενηλικουσ σκυλ', 'κονσερβα σκυλ', 'πατε για σκυλ', 'pedigree']],
  [/^τζιν$/, ['gin']],
  [/^πρωτειν/, ['protein', 'πρωτειν']],
  // «εμφιαλωμένο νερό»: no name says bottled.
  [/^εμφιαλωμεν/, ['νερο', 'μεταλλικο']],
  [/^κουνουπι(α|ων)$/, ['κουνουπιων', 'εντομοαπωθητικ', 'ιπταμενων εντομων']],
  [/^νυχτ/, ['night', 'νυκτ']],
  [/^φραπε/, ['στιγμιαι', 'frappe']],
  [/^κονιακ/, ['cognac', 'brandy', 'μπραντι', 'metaxa']],
  [/^παιδι(ων|α|κο|κη|κα|κοσ|κεσ)$/, ['παιδικ', 'kids', 'junior']],
  [/^μωρ(ου|ο|α|ων)$/, ['βρεφικ', 'baby', 'μωρ']],
  [/^καλαμαρακι/, ['καλαμαρ']],
  [/^(λαδοκολλ?|λαδοχαρτ)/, ['αντικολλητικο χαρτι', 'αντικολλητικα φυλλα', 'χαρτι ψησιματοσ']],
  [/^κονκασε$/, ['ψιλοκομμεν', 'κυβακια']],
  // «αλεύρι που φουσκώνει»
  [/^φουσκων/, ['φαρινα', 'αυτοδιογκ']],
];

// «COROΛA», «PeneloΠe»: a Latin name with one Greek letter that has no Latin twin, read by its sound.
const SOUND: Record<string, string> = { γ: 'g', δ: 'd', λ: 'l', ξ: 'x', π: 'p', σ: 's', φ: 'f', ω: 'o' };
const soundsLatin = (w: string): string =>
  ((w.match(/[a-z]/g)?.length ?? 0) * 3 >= w.length * 2 ? w.replace(/[α-ω]/g, (c) => SOUND[c] ?? c) : w);

/** What is typed and what is written, comparable: small letters, no accents, each word in one alphabet. Same length as the text. */
export function normalizeSearchText(s: string | null | undefined): string {
  // Final-sigma folding is load-bearing: JS lowercases a trailing Σ to «ς»
  // (context-sensitive) while Postgres lower() always yields «σ» — without
  // folding both to «σ», "kafes"→"καφεσ" never matches "Καφές" in SQL and the
  // JS ranking disagrees with recall (tour bug 2026-07-07: zero offers for
  // the greeklish example our own empty-state suggests). Keep in sync with
  // the translate(…, 'ς', 'σ') wrappers in search-deals + get-catalog-products.
  const t = oneAlphabet(s ?? '').toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /[a-z][α-ω]|[α-ω][a-z]/.test(t) ? t.replace(/[a-zα-ω]+/g, (w) => (/[a-z]/.test(w) && /[α-ω]/.test(w) ? soundsLatin(w) : w)) : t;
}

function greeklishToGreek(text: string): string {
  const lower = text.toLowerCase();
  let result = '';
  let i = 0;
  while (i < lower.length) {
    const two = lower[i] + (lower[i + 1] ?? '');
    if (GREEKLISH_MAP[two]) { result += GREEKLISH_MAP[two]; i += 2; }
    else if (GREEKLISH_MAP[lower[i]]) { result += GREEKLISH_MAP[lower[i]]; i++; }
    else { result += lower[i]; i++; }
  }
  return result;
}

// Query → all the spellings it might appear as (greeklish both ways, common
// ambiguity fixes, brand synonyms). Identical behavior to the two previous
// inline copies; now there is exactly one.
export function expandSearch(query: string): string[] {
  const raw = normalizeSearchText(query.trim());
  if (!raw) return [];
  const terms = new Set<string>([raw]);
  // «κολγκέιτ» → colgate, beside what was typed (lib/brands-by-ear).
  const brand = brandByEar(raw);
  if (brand) terms.add(brand);

  // «χυμό», «τόνο», «καφέ», as one writes them on a list: the name says «Χυμός». Without it the
  // pineapple «σε φυσικό χυμό» was the first juice.
  if (/^(?:[α-ω]{3,}ο|καφε)$/.test(raw)) terms.add(`${raw}σ`);

  const isLatin = /^[a-zA-Z\s]+$/.test(raw);
  // «Schär», «Müller»: a German/French letter means a foreign brand, not
  // Greeklish — «schar» read as «σχαρ» found «Σχάρας» cheese (persona round 7).
  const foreign = /[äöüßéèàçñ]/i.test(query);
  if (isLatin && !foreign) {
    const greek = normalizeSearchText(greeklishToGreek(raw));
    terms.add(greek);
    if (raw.includes('x')) terms.add(greek.replace(/ξ/g, 'χ'));
    if (raw.includes('h')) {
      terms.add(greek.replace(/η/g, 'χ'));
      terms.add(greek.replace(/η/g, 'ι'));
    }
    if (raw.includes('u')) terms.add(greek.replace(/ου/g, 'υ'));
    if (raw.includes('y')) terms.add(greek.replace(/υ/g, 'ι'));
    if (raw.includes('w')) terms.add(greek.replace(/ω/g, 'ο'));
    if (raw.includes('b')) terms.add(greek.replace(/β/g, 'μπ'));
    if (raw.includes('d')) terms.add(greek.replace(/δ/g, 'ντ'));
    if (raw.includes('g')) terms.add(greek.replace(/γ/g, 'γκ'));
    if (raw.includes('c')) terms.add(greek.replace(/ψ/g, 'κ').replace(/τσ/g, 'κ'));
  } else {
    const grToLat: Record<string, string> = {
      'α': 'a', 'β': 'v', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'h', 'θ': 'th',
      'ι': 'i', 'κ': 'k', 'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'ο': 'o', 'π': 'p',
      'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't', 'υ': 'y', 'φ': 'f', 'χ': 'x', 'ψ': 'ps', 'ω': 'o',
    };
    let latin = '';
    for (let i = 0; i < raw.length; i++) latin += grToLat[raw[i]] || raw[i];
    terms.add(latin);
    // «Μερέντα» is written «Merenda», «μπάρμπα» «barmba»: ντ, μπ, γκ are one
    // Latin letter at the start of a word, two inside it.
    if (/ντ|μπ|γκ/.test(raw)) {
      const latinPairs = raw.replace(/(^|\s)(ντ|μπ|γκ)/g, (_m, before, pair) => before + PAIRS[pair][0])
        .replace(/ντ|μπ|γκ/g, (pair) => PAIRS[pair][1]);
      terms.add([...latinPairs].map((c) => grToLat[c] || c).join(''));
    }
    if (raw.includes('χ')) {
      terms.add(latin.replace(/x/g, 'h'));
      terms.add(latin.replace(/x/g, 'ch'));
    }
    if (raw.includes('η')) terms.add(latin.replace(/h/g, 'i'));
    if (raw.includes('υ')) {
      terms.add(latin.replace(/y/g, 'u'));
      terms.add(latin.replace(/y/g, 'i'));
    }
    if (raw.includes('ω')) terms.add(latin.replace(/o/g, 'w'));
    if (raw.includes('β')) terms.add(latin.replace(/v/g, 'b'));
  }

  const expanded = new Set<string>();
  for (const term of terms) {
    expanded.add(term);
    for (const group of SYNONYMS) {
      for (const syn of group) {
        if (term.includes(syn)) {
          for (const s of group) expanded.add(term.replace(syn, s));
        }
      }
    }
    for (const [word, names] of Object.entries(ONE_WAY)) {
      if (term === word) for (const n of names) expanded.add(n);
    }
    for (const [start, names] of ONE_WAY_START) {
      if (start.test(term)) for (const n of names) expanded.add(n);
    }
  }
  return Array.from(expanded);
}

export type SearchableDeal = {
  productName?: string | null;
  description?: string | null;
  category?: string | null;
  hotScore?: number | null;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const B = '[^a-z0-9α-ωϊϋΐΰς]'; // not-a-word-char (normalized text)
const SHORT_SUBSTRING_MIN = 5;

// «Μελιτζάνες Ιμάμ με φέτα», «Πρωτεΐνη ορού γάλακτος με γάλα»: after «με» /
// «και» / «&» the word names an INGREDIENT, not the product; after «χωρίς»
// («Κέτσαπ χωρίς ζάχαρη») even less. Searching «φέτα» must show feta first
// (owner's catalogue, 2026-12-02: the dishes came first). Such a match loses
// this much — below the product itself even with the department boost and an
// offer's popularity tiebreak on top. (Text is normalized: «χωρίς» → «χωρισ».)
export const INGREDIENT_PENALTY = 45;
// «για»/«for»: what it is FOR, not what it is — «Σάλτσα για ζυμαρικά» is not
// pasta (persona round 7, «ζυμαρικά χωρίς γλουτένη» → sauces first).
// «με γεύση»/«με άρωμα»: what it TASTES of — «Noodles Στιγμής με γεύση
// Μοσχάρι» is not beef (persona round 8). Only with «με»: «Γεύση²» is a bread
// line and «Θράκης Γεύσεις» a brand. Not «τύπου»: «Τυρί τύπου Gouda» IS the
// gouda Greek stores sell.
const INGREDIENT_BEFORE = /(^|[^a-z0-9α-ωϊϋΐΰς])(με|και|&|with|χωρισ|without|για|for|με γευση|με φυσικη γευση|με αρωμα)[^a-z0-9α-ωϊϋΐΰς]*$/;

// Every place `re` (global) matches in `name` is right after an ingredient word.
function onlyAsIngredient(re: RegExp, name: string): boolean {
  let any = false;
  re.lastIndex = 0; // the caller's .test() moved it; matchAll starts from it
  for (const m of name.matchAll(re)) {
    any = true;
    if (!INGREDIENT_BEFORE.test(name.slice(0, m.index + m[1].length))) return false;
  }
  return any;
}

// A department counts only when it says the word itself or its plural («τυρί»
// → «Τυριά & Αλλαντικά»). «Γαλακτοκομικά & Είδη Ψυγείου» is not milk: «γάλα
// φρέσκο» listed fresh pastry sheets (tester 2026-12-22).
const departmentWords = new Map<string, string[]>();
function inDepartment(term: string, category: string): boolean {
  let words = departmentWords.get(category);
  if (!words) departmentWords.set(category, (words = category.split(/[^a-zα-ω]+/).filter(Boolean)));
  return words.some((w) => w.startsWith(term) && w.length - term.length <= 2);
}

/**
 * For the SQL recall, which matches the department's text too: the departments
 * these spellings really name, or null when no department merely contains them.
 * «γαλα» → [] (only by accident inside «Γαλακτοκομικά»: those rows took the
 * places of real milks among the 300 read).
 */
export function departmentsNamed(variants: string[]): string[] | null {
  let accident = false;
  const named = DEPARTMENTS.filter((d) => {
    const n = normalizeSearchText(d);
    const really = variants.some((v) => inDepartment(v, n));
    if (!really && variants.some((v) => n.includes(v))) accident = true;
    return really;
  });
  return accident ? [...named] : null;
}

/** The words of a query that say WHAT it is («γάλα» in «γάλα φρέσκο»), [] when unclear or all of them. */
export function thingWords(p: ParsedQuery): QueryWord[] {
  const dept = searchIntentDepartment(p.words.map((w) => w.text).join(' '), p.words.flatMap((w) => w.variants));
  if (dept === 'Άλλο') return [];
  const things = p.words.filter((w) => searchIntentDepartment(w.text, w.variants) === dept);
  return things.length < p.words.length ? things : [];
}

/**
 * The query without what it is for and the words packs rarely say («κιμάς για μπιφτέκια» → «κιμασ»),
 * or null. For a thing that is clear on its own only: «υγρό για πιάτα» without «πιάτα» is any liquid.
 * Who it is for («who») is never let go: cat food is not any pet food.
 */
export function softened(p: ParsedQuery): string | null {
  const hard = p.words.filter((w) => !w.soft || w.soft === 'who');
  if (hard.length === 0 || hard.length === p.words.length) return null;
  const clear = searchIntentDepartment(hard.map((w) => w.text).join(' '), hard.flatMap((w) => w.variants)) !== 'Άλλο';
  const kept = p.words.filter((w) => !w.soft || w.soft === 'who' || (w.soft === 'for' && !clear));
  return kept.length === p.words.length ? null : queryText(kept.map((w) => w.text), p.numbers);
}

// What was typed plus, for Latin letters, the Greek it stands for: «krema galaktos» asks for cream as
// much as «κρέμα γάλακτος» does. Without it every cream counted as an unasked variant, and the app said
// «δεν βρήκαμε ακριβώς» above 52 creams on offer (persona test r10).
const askedMemo = new Map<string, string>();
function asked(query: string): string {
  let text = askedMemo.get(query);
  if (text === undefined) {
    const raw = normalizeSearchText(query);
    text = /[a-z]/.test(raw) ? [raw, ...parseQuery(query).words.flatMap((w) => w.variants.filter((v) => !/[a-z]/.test(v)))].join(' ') : raw;
    if (askedMemo.size > 500) askedMemo.clear();
    askedMemo.set(query, text);
  }
  return text;
}

// How strongly one term matches one deal. 0 = no match.
function termScore(term: string, name: string, rest: string, category = ''): number {
  if (!term || term.length < 2) return 0;
  const t = escapeRe(term);
  const whole = new RegExp(`(^|${B})${t}(?=${B}|$)`, 'g');
  if (whole.test(name)) return onlyAsIngredient(whole, name) ? 100 - INGREDIENT_PENALTY : 100; // whole word in name
  const prefix = new RegExp(`(^|${B})${t}`, 'g');
  if (prefix.test(name)) return onlyAsIngredient(prefix, name) ? 70 - INGREDIENT_PENALTY : 70; // word-prefix in name
  // Very short bare substrings are usually false positives in Greek search:
  // "gala" should not match "μεγάλα". Prefixes still match ("γάλακτος").
  if (name.includes(term)) return term.length >= SHORT_SUBSTRING_MIN ? 35 : 0;
  if (rest.includes(term) || (category && inDepartment(term, category))) return 10; // description/category only
  return 0;
}

export const CATEGORY_INTENT_BOOST = 50;
// «γύρος», «τσιπούρα», «μπρόκολο»: the store keeps most of them in the freezer. They are the thing too,
// a little after the fresh one; without this the app said «δεν βρήκαμε ακριβώς γύρος» above 23 of them.
// Only when the name starts with it: a lemon ice cream is no lemon, a pie with peppers no pepper.
const FROZEN_TOO = new Set(['Κρέας & Ψάρι', 'Φρούτα & Λαχανικά']);
const FROZEN_DISH = /παγωτ|σορμπε|γρανιτ|πιτα(?![α-ω])|πιτακ|πιτσ|pizza|μπουγατσ|ζυμη|φυλλο|σφολιατ|ψωμι|γευμα|σαλτσα|μιγμα|μειγμα/;
function departmentBoost(intentDept: string, candidateDept: string | null | undefined, name: string, terms: string[]): number {
  if (intentDept === 'Άλλο') return 0;
  if (candidateDept === intentDept) return CATEGORY_INTENT_BOOST;
  if (candidateDept !== 'Κατεψυγμένα' || !FROZEN_TOO.has(intentDept) || FROZEN_DISH.test(name)) return 0;
  const first = name.split(/[^a-z0-9α-ωϊϋΐΰσ]+/).filter(Boolean).slice(0, 4);
  return terms.some((t) => t.length >= 3 && first.some((w) => w.startsWith(t))) ? CATEGORY_INTENT_BOOST - 12 : 0;
}

// Tie-break: the earlier the word stands in the name, the likelier it names
// the product («Φέτα ΠΟΠ», «Eurofood Φέτα») rather than one of its flavours
// («Almito Πάστα Λιαστή Τομάτα Φέτα & Ελιά») — they all scored 150 and came
// out in update order (catalogue, 2026-12-03). Never more than popularity.
// The second word counts as much as the first (2027-01-01): most names open with the
// maker, and «Γάλα …» of one store stood above every «Όλυμπος Γάλα …».
const POSITION_BONUS = [6, 6, 4, 2];
function positionBonus(terms: string[], name: string): number {
  const words = name.split(/[^a-z0-9α-ωϊϋΐΰσ]+/).filter(Boolean);
  for (let i = 0; i < Math.min(words.length, POSITION_BONUS.length); i++) {
    if (terms.some((t) => t.length >= 2 && words[i].startsWith(t))) return POSITION_BONUS[i];
  }
  return 0;
}

// Words the categorizer leaves out on purpose, because inside a product name
// they say little («Τόνος σε νερό», «Νερό ντεμακιγιάζ»). Typed on their own
// they are clear: «νερό» showed tuna and make-up remover first (2026-12-22).
// Herbs and spices too (2027-01-01): «ρίγανη» opened with four bags of crisps,
// «χαμομήλι» with baby wipes, and «πιπέρι» was read as peppers.
const ofDepartment = (dept: string, words: string) => Object.fromEntries(words.split(' ').map((w) => [w, dept]));
const TYPED_DEPARTMENT: Record<string, string> = {
  ...ofDepartment('Κάβα', 'νερο νερα'),
  ...ofDepartment('Είδη Παντοπωλείου', 'ριγανη πιπερι παπρικα κανελα βανιλια βανιλιεσ βασιλικοσ θυμαρι δεντρολιβανο κουρκουμασ κουρκουμα κυμινο μοσχοκαρυδο γαρυφαλλο δαφνη καρυ σουσαμι ελιεσ ελια'),
  ...ofDepartment('Πρωινό & Ροφήματα', 'χαμομηλι'),
};
// «Λάδι σώματος», «μάσκα μαλλιών με αβοκάντο», «γάλα σώματος»: for the body, whatever it is made of.
const BODY = /(^|[^α-ω])(σωμα(?![α-ω])|σωματοσ|μαλλια|μαλλιων|προσωπο|προσωπου|χεριων|δερμα(?![α-ω])|δερματοσ|ποδιων|νυχια|νυχιων|χειλη|χειλιων)/;
// «Καφετιέρα» is no coffee and «φόρμα κέικ» no cake.
const TOOL = /καφετιερ|ψωμιερ|τοστιερ|φριτεζ|αυγοθηκ|αυγουλιερ|κοφτησ|στυφτησ|ποτηρ|κατσαρολ|τηγανι(?![α-ω])|φορμα|ταψι|σουρωτηρι|τριφτησ|μαχαιρι|κουταλ|πιρουνι|φλιτζαν|κουπα(?![α-ω])|κουπεσ|θερμοσ(?![α-ω])/;

export function searchIntentDepartment(query: string, terms = expandSearch(query)): string {
  const words = normalizeSearchText(query).split(/[^a-zα-ω]+/).filter(Boolean);
  const typed = words.map((w) => TYPED_DEPARTMENT[w]).find(Boolean);
  if (typed && words.length === 1) return typed;
  const direct = categorize(query);
  if (FOOD.has(direct) && BODY.test(words.join(' '))) return CARE;
  if (FOOD.has(direct) && TOOL.test(words.join(' '))) return 'Είδη Καθαρισμού & Σπιτιού';
  if (direct !== 'Άλλο') return direct;
  if (typed) return typed;

  // Greeklish queries ("gala") need the expanded Greek spelling ("γαλα") for
  // intent. Without this, exact scent words in soap/body-care tied real dairy.
  for (const term of terms) {
    const dept = categorize(term);
    if (dept !== 'Άλλο') return dept;
  }
  return 'Άλλο';
}

export function scoreSearchResult<T extends SearchableDeal>(
  query: string,
  deal: T,
  terms = expandSearch(query),
  intentDept = searchIntentDepartment(query, terms),
  plain = false, // how the WORDS match, without the department boost and popularity
): number {
  if (terms.length === 0) return 0;

  const name = normalizeSearchText(deal.productName);
  if (lacksAskedFreeFrom(query, name)) return 0;
  const rest = normalizeSearchText(deal.description);
  // «1+1»: the gift is the thing asked for, and it stands in the store's own offer text. «Δεν βρήκαμε
  // ακριβώς «1+1»» was said above 108 of them (persona test r10, Αλέξανδρος). Not the «5+1» of a pack.
  const gift = giftAsked(terms[0]);
  if (gift) return new RegExp(`(^|[^0-9])${gift.replace('+', ' ?\\+ ?')}(?![0-9])`).test(`${name} ¦ ${rest}`) ? 100 + (plain ? 0 : Math.min(Math.max(deal.hotScore ?? 0, 0), 60) * 0.1) : 0;
  const category = normalizeSearchText(deal.category);
  let best = 0;
  for (const term of terms) {
    const s = termScore(term, name, rest, category);
    if (s > best) best = s;
  }
  if (best === 0) return 0;
  const candidateDept = deal.category || categorize(deal.productName);
  if (!plain) best += departmentBoost(intentDept, candidateDept, name, terms);
  best -= petPenalty(intentDept, candidateDept);
  best -= alcoholFreePenalty(query, name);
  if (!plain) best += Math.min(Math.max(deal.hotScore ?? 0, 0), 60) * 0.1; // popularity = tiebreak only
  if (!plain) best += positionBonus(terms, name);
  // In the plain score an unasked variant is not the thing at all: «ΦΑΓΕ Total
  // 2% 1kg» at stores with only the lactose-free tub on offer should say «not
  // on offer» and show the regular one's shelf price (persona round 4). Same for
  // a burger under a meat search (notTheMeat).
  const prepared = notTheMeat(query, name, candidateDept);
  if (plain && (prepared || unaskedVariants(query, name, true) > 0)) best = Math.min(best, STRONG_PLAIN_MIN - 11);
  else if (!plain) best -= unaskedVariants(query, name);
  // Kept as a match (0 = dropped), only lower.
  if (prepared && !plain) best = Math.max(best - PREPARED_PENALTY, 0.5);
  return best;
}

// Rank a candidate list for a query. Returns matches only, best first.
// bonus: added to a row that matched at all (the app's «your stores» nudge).
export function rankSearchResults<T extends SearchableDeal>(query: string | string[], deals: T[], bonus?: (deal: T) => number): T[] {
  return rankSearchScored(query, deals, bonus).map((x) => x.deal);
}

// A match about as good as the best one is «strong»; the rest were also found
// (only «με φέτα», a typed word missing, a 0% beer, pet food). The app's price
// sorts order the strong ones first: sorting by €/λίτρο had put pies above
// feta, fresh milk above baby milk and 0% beers above beer (persona test r2).
// Also absolute: the words must name the product (a whole word or a word start
// in the name, every word there) — «Μελιτζάνες Ιμάμ με φέτα» is never a strong
// «φετα» match, even at a store that has no feta on offer (then there are
// none, and the app says so). `plain` = the score without the department
// boost and popularity: whole word 100, word start 70, «με …» 55, pet food /
// 0% beer / a missing word lower.
export const STRONG_GAP = 40;
export const STRONG_PLAIN_MIN = 61;
export function isStrongMatch(score: number, topScore: number, plain = Infinity): boolean {
  return score >= topScore - STRONG_GAP && plain >= STRONG_PLAIN_MIN;
}

export function rankSearchScored<T extends SearchableDeal>(query: string | string[], deals: T[], bonus?: (deal: T) => number): { deal: T; score: number; plain: number }[] {
  // Several queries (the typed one and its spelling correction): a row scores
  // its best under any of them.
  const queries = Array.isArray(query) ? query : [query];
  const scorers = queries.map((q) => makeScorer(q)).filter((x): x is NonNullable<typeof x> => x !== null);
  const plainScorers = queries.map((q) => makeScorer(q, true)).filter((x): x is NonNullable<typeof x> => x !== null);
  if (scorers.length === 0) return [];
  const typed = queries[0] ?? '';
  const score = (deal: SearchableDeal) =>
    (lacksAskedFreeFrom(typed, normalizeSearchText(deal.productName)) ? 0 : Math.max(...scorers.map((f) => f(deal))));
  const scored: { deal: T; score: number; plain: number }[] = [];
  for (const deal of deals) {
    const s = score(deal);
    if (s === 0) continue;
    const plain = Math.max(...plainScorers.map((f) => f(deal)));
    scored.push({ deal, score: s + (bonus ? bonus(deal) : 0), plain });
  }
  return scored.sort((a, b) => b.score - a.score);
}

// ── Several words, sizes, numbers (lib/search-query, 2026-12-02) ──────────
// One plain word keeps the original scoring above exactly. Otherwise each word
// scores on its own (any order), a missing word costs, the words written
// together in the name earn a little, and every size/number the shopper typed
// that the name states («Νο5», «5lt», «2%») ranks the product higher — sizes
// never exclude anything.
const NUMBER_HIT = 12;
const NUMBER_WITH_UNIT_HIT = 25;
// «νούμερο 5» asks for that size alone: more than STRONG_GAP, so the other
// sizes stay in the list but are not «strong» matches.
const SIZE_NUMBER_HIT = 45;
const MISSING_WORD = 30;
const PHRASE_HIT = 10;

function numberScore(n: QueryNumber, name: string): number {
  if (n.value.endsWith('%')) return name.includes(n.value) ? NUMBER_HIT : 0;
  const v = escapeRe(n.value).replace('\\.', '[.,]');
  const bare = new RegExp(`(^|[^0-9.,])${v}(?![0-9])`);
  if (!bare.test(name)) return 0;
  // «pampers 4» = size Νο4, not the «4» of «4-8kg» on a Νο2 pack (round 7).
  if (!n.unit && new RegExp(`(^|[^a-z0-9α-ω])(?:νο|no|n|ν|νουμερο|μεγεθοσ|size)[.°ºο]?\\s*${v}(?![0-9])`).test(name)) return n.size ? SIZE_NUMBER_HIT : NUMBER_WITH_UNIT_HIT;
  if (n.unit && new RegExp(`(^|[^0-9.,])${v}\\s*${UNIT_PATTERNS[n.unit]}(?![a-zα-ω])`).test(name)) return NUMBER_WITH_UNIT_HIT;
  // «2 λίτρα γάλα»: the «2» of «2ης Βρεφικής» or «2,3% λιπαρά» is not the size,
  // nor the «5» of «2kg-5kg» a «νούμερο 5».
  if ((n.size || (n.unit && n.unit !== 'pcs')) && !new RegExp(`(^|[^0-9.,])${v}(?![0-9.,]|\\s*[%a-zα-ω])`).test(name)) return 0;
  return NUMBER_HIT;
}

// Pet food only ranks high when the search is about pets: «στήθος κοτόπουλο»
// pulled in Sheba and Friskies «με κοτόπουλο» (persona test round 2). Still
// found, just below the people food.
const PETS = 'Είδη Κατοικιδίων';
export const PET_PENALTY = 40;
// The same for what is washed with, when food is asked: «γιαούρτι με μέλι» opened
// with five body lotions, which really do say both words (2027-01-01).
const CARE = 'Προσωπική Φροντίδα';
const NOT_EATEN = new Set([CARE, 'Είδη Καθαρισμού & Σπιτιού']);
const FOOD = new Set(['Κρέας & Ψάρι', 'Γαλακτοκομικά & Είδη Ψυγείου', 'Φρούτα & Λαχανικά', 'Τυριά & Αλλαντικά', 'Αρτοποιία', 'Είδη Παντοπωλείου', 'Πρωινό & Ροφήματα', 'Κατεψυγμένα', 'Κονσέρβες', 'Σαλάτες & Αλοιφές', 'Κάβα', 'Σνακ & Γλυκά']);
function petPenalty(intentDept: string, candidateDept: string | null | undefined): number {
  if (candidateDept === PETS) return intentDept !== PETS ? PET_PENALTY : 0;
  return candidateDept && NOT_EATEN.has(candidateDept) && FOOD.has(intentDept) ? PET_PENALTY : 0;
}

// «μπύρα» sorted by €/λίτρο showed alcohol-free beers on top (persona test r2:
// «η φθηνότερη μπύρα είναι... χωρίς αλκοόλ. Άκυρο»). They rank below beer
// unless the search asks for them («μπυρα χωρις αλκοολ», «amstel free», «0%»).
export const ALCOHOL_FREE_PENALTY = 45;
const BEER = /μπυρ|μπιρ|beer|bier|radler/;
const ALCOHOL_FREE = new RegExp(`χωρισ αλκοολ|αλκοολ 0|alcohol[ -]?free|non[ -]?alcoholic|(^|${B})(ανευ|free|zero)(?=${B}|$)|(^|${B})0[.,]0(?![0-9])|(^|${B})0 ?%`);
const ASKS_ALCOHOL_FREE = new RegExp(`χωρισ|ανευ|free|zero|αλκοολ|(^|${B})0(?![0-9])`);
function alcoholFreePenalty(query: string, name: string): number {
  return BEER.test(name) && ALCOHOL_FREE.test(name) && !ASKS_ALCOHOL_FREE.test(asked(query)) ? ALCOHOL_FREE_PENALTY : 0;
}

// A meat search means the meat (persona round 8: «μοσχαρι» by €/κιλό put
// burgers first — «Εγώ θέλω κρέας για την Κυριακή, όχι μπιφτέκια» — and
// «κοτοπουλο φιλετο» a souvlaki). Burgers, souvlaki, gyros, nuggets, schnitzel,
// cold cuts, sausages, noodles, sauces, pies, baby jars and plant «chicken» are
// still found, below the meat and never a full match — unless the search names
// one of them («μπιφτέκι κοτόπουλο»). Not turkey: «γαλοπούλα» usually means
// the cold cut. A form after «για»/«με» is what the meat is FOR or comes WITH
// («Κιμάς για μπιφτέκια», «Σπάλα για βραστό»), not what it is.
export const PREPARED_PENALTY = 35;
const MEAT_ASKED = /κρεασ|κρεατ(?=α)|μοσχαρ|βοδιν|βοει|κοτοπουλ|χοιριν|αρνι|κατσικ|κουνελ|chicken|beef|pork/;
const PREPARED = new RegExp(`(^|${B})(σουβλακ|μπιφτεκ|burger|μπεργκερ|κεμπαπ|kebab|γυρο|κοντοσουβλ|σεφταλ|σουτζουκ|κεφτε|nugget|νατζετ|σνιτσελ|schnitzel|cordon|gordon|πανε(?![α-ω])|παναρισμ|κοτομπουκ|κροκετ|κοτολιχουδ|προψημ|λουκ|ζαμπον|σαλαμ|παριζ|μορταδελ|προσουτ|πατε(?![α-ω])|μπεικον|bacon|καπνιστ|βραστ|ψητ[οη](?![α-ω])|noodle|νουντλ|σουπ[αεσ]|ζωμ|σαλτσ|μιγμα|μειγμα|μαρινατ|πιτα(?![α-ω])|πιτακ|πιτσα|pizza|ραβιολ|τορτελ|κανελον|λαζαν|κυβο[ισ]|φωλια|spring|γευμα|meal|φυτικ|vegan|plant)`, 'g');
// Departments where nothing is the raw meat («Knorr Κύβοι Κοτόπουλο», Gerber
// jars, cold cuts — every meat-named row there on 12-19 was processed).
const NOT_MEAT_DEPTS = new Set(['Τυριά & Αλλαντικά', 'Βρεφικά Είδη', 'Είδη Παντοπωλείου', 'Αρτοποιία', 'Σαλάτες & Αλοιφές', 'Κονσέρβες']);
function notTheMeat(query: string, name: string, candidateDept: string | null | undefined): boolean {
  // «μοσχάρι για σούπα» is meat: the soup is what it is for.
  const q = asked(query).replace(/ για .*$/, '');
  if (!MEAT_ASKED.test(q)) return false;
  PREPARED.lastIndex = 0;
  if (PREPARED.test(q)) return false; // the search names the form itself
  if (candidateDept && NOT_MEAT_DEPTS.has(candidateDept)) return true;
  PREPARED.lastIndex = 0;
  return PREPARED.test(name) && !onlyAsIngredient(PREPARED, name);
}

// A variant the search did not ask for ranks a little lower: «ΦΑΓΕ Total 2%
// 1kg» showed the lactose-free tub first (persona test r3). A tie-break, never
// enough to hide it.
export const UNASKED_VARIANT = 8;
// still: the thing itself in another make («μπανάνες» → organic bananas): lower,
// yet a full match — the list said «δεν βρήκαμε ακριβώς μπανάνες» (2026-12-22).
// other: another thing altogether, which only shares the words: below everything that is the thing.
const VARIANTS: { name: RegExp; asked: RegExp; still?: true; other?: true }[] = [
  // «Freelact» is Όλυμπος' lactose-free line: ΑΒ names it without «χωρίς
  // λακτόζη» (data check 12-17 flagged the same barcode as an ordinary yoghurt).
  { name: /χωρισ λακτοζη|lactose[ -]?free|lacto[ -]?free|freelact/, asked: /λακτοζ|lacto/ },
  { name: /χωρισ γλουτενη|gluten[ -]?free/, asked: /γλουτεν|gluten/ },
  { name: /(^|[^a-zα-ω])(light|λαιτ)([^a-zα-ω]|$)/, asked: /light|λαιτ/ },
  { name: /(^|[^a-zα-ω])zero([^a-zα-ω]|$)/, asked: /zero|ζερο|χωρισ ζαχαρη/ },
  // «BΩ» (Τρίκκη) is «βιο» with a Greek or Latin first letter.
  { name: /(^|[^a-zα-ω])(bio|βιολογικ|(?:[bβ]ω|βιο|organic)(?![a-zα-ω]))/, asked: /bio|βιο|[bβ]ω(?![a-zα-ω])|organic/, still: true },
  // «γαλα» put chocolate milk first; «λαδι 5 λιτρα» sunflower oil (round 4).
  { name: /κακαο|σοκολατουχ/, asked: /κακαο|σοκολ|cocoa|choco/ },
  { name: /ηλιελαιο|σπορελαιο|αραβοσιτελαιο|sunflower/, asked: /ηλιελ|σπορελ|αραβοσ|sunflower|ηλιοτροπ/ },
  // «γαλα βρεφικο 2» brought baby body milk and creams (round 4).
  { name: /γαλα\s+σωματοσ|body\s*milk|γαλακτωμα|καθαρισμου|κρεμα/, asked: /^(?!.*(γαλα|gala|milk))|σωματ|body|γαλακτωμ|καθαρισ|κρεμ/ },
  // «φετα» showed «OCEANA γλαύκος φέτα» (a fish SLICE) as the cheapest feta per kilo (round 5).
  // … and «Almito Πάστα Λιαστή Τομάτα Φέτα & Ελιά», a spread, as the cheapest one (2026-12-22).
  { name: /(^|[^a-zα-ω])(παστα|αλοιφη|ντιπ|dip|κρακερ|τσιπσ|chips|πιτσα|pizza|σαλατα)[^a-zα-ω].*φετ/, asked: /^(?!.*(φετα|feta))|παστα|αλοιφ|ντιπ|dip|κρακερ|τσιπσ|chips|πιτσ|pizza|σαλατ/ },
  { name: /(γλαυκ|σολομ|ξιφι|μπακαλιαρ|τονο|πεσκανδρ|φιλετο).{0,30}φετ|φετ.{0,30}(γλαυκ|σολομ|ξιφι|μπακαλιαρ)/, asked: /^(?!.*(φετα|feta))|γλαυκ|σολομ|ξιφι|μπακαλ|τονο|πεσκ|ψαρ/ },
  // «αυγα» put an egg-white chocolate product before eggs (round 4).
  { name: /ασπραδι|egg\s*white/, asked: /ασπραδ|white/ },
  // «γάλα» showed six tins of condensed milk before any fresh one, «σερβιέτες»
  // and «πάνες» incontinence products (2026-12-22). `asked` is also true for
  // every search without that word: «νουνού» may well mean the tin.
  { name: /συμπυκν|εβαπ|evapor|ζαχαρουχ/, asked: /^(?!.*(γαλα|gala|milk))|συμπυκν|εβαπ|evapor|ζαχαρουχ|νουνου|nounou|noynoy|βλαχα/ },
  // «φακές» put a tuna salad with lentils first (2026-12-22).
  { name: /τονοσαλ|γευμα|κους κους/, asked: /^(?!.*(φακεσ|φακη|φασολια|ρεβιθια))|τονο|γευμα|κους/ },
  // «νερό»: tuna in water, micellar water (the department boost alone lets a popular one through).
  { name: /τονοσ|σολομ|σαρδελ|ντεμακ|micell|προσωπου/, asked: /^(?!.*νερ[οα])|τονο|σολομ|σαρδελ|ντεμακ|micell|προσωπ/ },
  // «νερό» is still water: a sparkling one, or one with mastic, came first (2027-01-01).
  { name: /ανθρακουχ|sparkling|αναψυκτ|μαστιχ/, asked: /^(?!.*νερ[οα])|ανθρακ|sparkl|αναψυκτ|μαστιχ|σοδ/, still: true },
  // «γάλα φρέσκο» put a suckling pig first («χοιρίδιο γάλακτος»).
  { name: /χοιριδ|μοσχαρ|αρνι|κατσικακι/, asked: /^(?!.*γαλα)|χοιρ|μοσχ|αρνι|κατσικ|κρεασ/, other: true },
  // «ντομάτες», «πατάτες» on their own are the fresh ones: sun-dried in oil, then tins, came first (r10, Νίκος).
  { name: /λιαστ|αποφλοι|κονσερβ|ψιλοκομμ|passata|πολτο|τριμμεν|κυβακ|παστα|τουρσι|κατεψυγμ|κτψ|προτηγαν|τσιπσ|chips|πουρε|σκονη|αποξηρ|σιροπι|μαρμελαδα|σαλτσα|σουπα|σε σπρει|spray|χαλβασ|κομποστα/, asked: new RegExp(`^(?!(${[...FRUIT, ...VEGETABLES, 'τοματεσ', 'ντοματα', 'τοματα', 'πατατα', 'κρεμμυδι', 'καροτο'].join('|')})$)`) },
  // «φουντούκια», «μέλι», «κανέλα» on their own are the thing, not the chocolate, the cake or the soap that
  // holds some: the first were chocolates, biscuits and softeners (2027-01-01).
  { name: /σοκολατ|chocolat|μπισκοτ|cookie|γκοφρετ|κρουασαν|κεικ|cake|παγωτ|χαλβα|παστελι|τσουρεκ|(^|[^α-ω])μπαρ(α|εσ)(?![α-ω])|δημητριακ|επιδορπ|γιαουρτ|κεφιρ|κρεμα|πραλιν|τσιχλ|τσικλ|ζελε|στρουντελ|strudel|rolls|λικερ|χυμοσ|ποτο(?![α-ω])|ροφημα|smoothie|muffin|μαλακτικ|σαμπουαν|αφρολουτρ|αφροντουσ|σαπουν|μωρομαντ|μαντηλακ|υγειασ|οδοντοκρεμ|αποσμητικ|τσιπσ|chips|κρακερ|σνακ|snack|pringles|lay.?s(?![a-z])|cheetos|sticks|στικσ|κριτσιν|ταρτ|tart|γευση|γεμιση|σαντιγι|shampoo|οδοντικ|απορρυπαντ|καθαριστ|πιατων|αποσμητ|μουσταρδ|chutney|σαλτσ|μαρμελαδ|καφε[σ ]/,
    asked: /^(?!(φουντουκια|φουντουκι|φυστικια|φιστικια|αμυγδαλα|αμυγδαλο|καρυδια|κασιουσ|σταφιδεσ|σουσαμι|μελι|κανελα|βανιλια|βανιλιεσ|μεντα|δυοσμοσ|ριγανη|πιπερι|παπρικα|βασιλικοσ|κερασια|φραουλεσ|ροδακινα|βερικοκα|καρυδα|χαμομηλι|πορτοκαλια|λεμονια|μηλα|αβοκαντο|ανανασ)$)/, other: true },
  // «χυμός» is drunk: two tins of tomato juice for cooking stood first, the orange juices fourth (r11).
  { name: /τοματ|σε (φυσικο )?χυμο|κομποστ/, asked: /^(?!.*(χυμ(οσ|ο|οι|ουσ)(?![α-ω])|juice|(^|[^a-z])[xh]ymo))|τοματ|tomat|λαχαν|vegetable/, other: true },
  // «γλυκό» on its own: sweetcorn, a shower gel and sweet wine were first.
  { name: /καλαμποκ|αφρολουτρ|κρεμοσαπ|σαμπουαν|σωματοσ|κρασι|οινοσ|λευκοσ|ερυθροσ|ροζε|τραχαν|πιπερι|παπρικα|πατατ|σαλτσα|μουσταρδ/, asked: /^(?!γλυκ[οα]$)/, other: true },
  // «ζαμπόν για τοστ»: Cheetos «με γεύση τοστ ζαμπόν τυρί» were first.
  { name: /(σνακ|snack|τσιπσ|chips|πατατακ|γαριδακ|κρακερ).*(ζαμπον|μπεικον|τοστ)/, asked: /^(?!.*(ζαμπον|μπεικον|τοστ))|σνακ|snack|τσιπσ|chips|πατατακ|γαριδακ|κρακερ|cheetos|lay|tasty|τσακιρ|jumbo|ruffles|dorit|pringles/, other: true },
  { name: /ακρατει/, asked: /^(?!.*(σερβιετ|πανεσ|πανα|servietes|panes))|ακρατ|ενηλικ|tena|sani|discreet/ },
];
// Free-from searches are a safety question (persona round 4, a coeliac
// dietitian): «Barilla χωρίς γλουτένη» also listed regular Barilla penne.
// When the search asks for lactose- or gluten-free, a name that does not say
// so is not a result at all.
// Sugar and salt too (persona test r10, Φανή, diabetic): «γιαούρτι χωρίς ζάχαρη» brought nine yogurts
// «χωρίς λακτόζη», because one «χωρίς» is like another to a word search. «30% λιγότερη» is not without.
const WITHOUT = (what: string, en: string) => new RegExp(
  `(χωρισ|χωρ[.]|διχωσ|ανευ|without|no|zero|(^|[^0-9.,])0 ?%)(?: (?!λιγ|λγ|less|απο|και|with|με )[^ ]+){0,4}? (${what}|${en})|${en}[ -]?free|(^|[^a-z])zero(?![a-z]).*(${en})`);
const FREE_FROM: { name: RegExp; asked: RegExp }[] = [
  VARIANTS[0], VARIANTS[1],
  { name: new RegExp(`${WITHOUT('ζαχαρ|σακχαρ', 'sugar').source}|(^|[^a-zα-ω])zero([^a-zα-ω]|$)`), asked: /(χωρισ|διχωσ|ανευ|without|no)( [^ ]+)? (ζαχαρ|σακχαρ|sugar)|sugar[ -]?free/ },
  { name: new RegExp(`${WITHOUT('αλατ', 'salt').source}|αναλατ|unsalted`), asked: /(χωρισ|διχωσ|ανευ|without|no)( [^ ]+)? (αλατι|salt)|αναλατ|unsalted|salt[ -]?free/ },
];
// Exported: callers that also rank a spelling-corrected query apply it with the
// query AS TYPED — a correction must never drop «gluten» and let regular pasta in.
export function lacksAskedFreeFrom(query: string, name: string): boolean {
  const q = asked(query);
  return FREE_FROM.some((v) => v.asked.test(q) && !v.name.test(name));
}

function unaskedVariants(query: string, name: string, otherThing = false): number {
  const q = asked(query);
  let n = 0;
  for (const v of VARIANTS) if (!(otherThing && v.still) && v.name.test(name) && !v.asked.test(q)) n += v.other ? 6 : 1;
  return n * UNASKED_VARIANT;
}

export function scoreParsedQuery(p: ParsedQuery, deal: SearchableDeal, intentDept: string, plain = false): number {
  if (p.words.length === 0) return 0;
  const name = normalizeSearchText(deal.productName);
  if (lacksAskedFreeFrom(p.raw, name)) return 0;
  const rest = normalizeSearchText(deal.description);
  const category = normalizeSearchText(deal.category);
  let sum = 0;
  let missing = 0;
  for (const w of p.words) {
    let best = 0;
    for (const v of w.variants) best = Math.max(best, termScore(v, name, rest, category));
    if (best === 0) missing++;
    sum += best;
  }
  if (missing === p.words.length) return 0;
  let score = sum / p.words.length - missing * MISSING_WORD;
  if (missing === 0 && p.words.length > 1 && name.includes(p.words.map((w) => w.text).join(' '))) score += PHRASE_HIT;
  for (const n of p.numbers) score += numberScore(n, name);
  const candidateDept = deal.category || categorize(deal.productName);
  if (!plain) score += departmentBoost(intentDept, candidateDept, name, p.words.flatMap((w) => w.variants));
  score -= petPenalty(intentDept, candidateDept);
  score -= alcoholFreePenalty(p.raw, name);
  if (!plain) score += Math.min(Math.max(deal.hotScore ?? 0, 0), 60) * 0.1;
  if (!plain) score += positionBonus(p.words[0]?.variants ?? [], name);
  const prepared = notTheMeat(p.raw, name, candidateDept);
  if (plain && (prepared || unaskedVariants(p.raw, name, true) > 0)) score = Math.min(score, STRONG_PLAIN_MIN - 11);
  else if (!plain) score -= unaskedVariants(p.raw, name) + (prepared ? PREPARED_PENALTY : 0);
  // Found but weak (a word missing): stays in the list, below the full matches.
  return Math.max(score, 0.5);
}

// The scorer for a query: the original one-word scoring, or the several-words
// one. null for an empty query. Used by the offers search and the catalogue.
// plain: without the department boost and popularity (see isStrongMatch).
export function makeScorer(query: string, plain = false): ((deal: SearchableDeal) => number) | null {
  const parsed = parseQuery(query);
  const gift = giftAsked(parsed.raw);
  if (gift) return (deal) => scoreSearchResult(gift, deal, [gift], 'Άλλο', plain);
  const terms = expandSearch(query);
  if (terms.length === 0) return null;
  // What department does this query "mean"? Reuses the catalog categorizer, so
  // searching a staple boosts the rows that live where the staple lives.
  const intentDept = searchIntentDepartment(query, isSimpleQuery(parsed) ? terms : parsed.words.flatMap((w) => w.variants));
  if (isSimpleQuery(parsed) && parsed.words.length === 1 && parsed.words[0].text === parsed.raw) {
    // The word's own spellings PLUS its singular/plural stem: «ντομάτες» found
    // every «ντομάτα» but scored them 0 and dropped them — 15 results against
    // 60 (persona test round 2).
    const variants = [...new Set([...terms, ...parsed.words[0].variants])];
    return (deal) => scoreSearchResult(query, deal, variants, intentDept, plain);
  }
  if (parsed.words.length === 0) return (deal) => scoreSearchResult(query, deal, terms, intentDept, plain);
  return (deal) => scoreParsedQuery(parsed, deal, intentDept, plain);
}
