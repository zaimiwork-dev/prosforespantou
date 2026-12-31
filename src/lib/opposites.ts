// Two names that say contrary things («Λευκός» / «Ερυθρός», «Πλήρες» / «Ελαφρύ»)
// are two products, however alike the rest is (2026-12-24). The name guards
// before this one count words, so one contrary word in a long name was lost: the
// app compared ΖΑΓΟΡΙ's sparkling water with its still one at four stores.
//
// Each row was measured on 44,475 pairs of items that carry the same barcode, so
// are one product: 9,700 times both names spoke of the same thing, and never said
// the opposite. The rows in SLIPS did (0.2-1%: a store writes «Κουτί» on a
// bottle), so they may only judge a pair that no barcode proves.
//
// A name that says nothing is no opposite, with these exceptions: sparkling water
// (no store sells it without the word, except Ξυνό Νερό), and ALWAYS_SAID below.
//
// Pure + strip-safe.

type Contrary = { only?: RegExp; says: Record<string, RegExp> };

const CONTRARIES: Record<string, Contrary> = {
  wine: { only: /οινοσ|κρασι|wine|ρετσινα|σανγκρια|sangria|κτημα|αφρωδ|vermouth|βερμουτ|martini/, says: { white: /λευκ|white|bianco|blanc/, red: /ερυθρ|κοκκιν| red |rosso|rouge/, rose: /ροζε| rose|rosato/ } },
  bubbles: { says: { with: /(?<!χωρισ )(?<!χωρισ καθολου )ανθρακικ|ανθρακουχ|sparkling/, without: /χωρισ (?:καθολου )?ανθρακικ| still |αναερι/ } },
  sugar: { says: { none: /χωρισ (?:προσθετη |προσθηκη )?ζαχαρ|zero|sugar ?free|no sugar|0% ζαχαρ|ζαχαρη 0%/, less: /λιγοτερη ζαχαρ|less sugar/ } },
  fat: { only: /γαλα|γιαουρτ|τυρι|επιδορπ/, says: { full: /πληρεσ|πληρη/, light: /ελαφρ|light|ημιαπαχ|χαμηλ/, none: /απαχ(?!ι)|(?<!\d)0 ?%/ } },
  milk: { says: { cow: /αγελαδ/, goat: /κατσικ|γιδιν/, sheep: /προβει/ } },
  chocolate: { only: /σοκολατ|κουβερτουρ|chocol/, says: { milk: /γαλακτοσ|milk/, dark: /υγειασ|dark|bitter|πικρ/, white: /λευκη|white/ } },
  coffee: { only: /καφε|coffee|espresso|nescafe/, says: { filter: /φιλτρου|filter/, instant: /στιγμιαι|instant/, greek: /ελληνικ/, capsules: /καψουλ|capsul|caps / } },
  meat: { says: { chicken: /κοτοπουλ|chicken/, turkey: /γαλοπουλ|turkey/, pork: /χοιριν|pork/, beef: /μοσχαρ|βοει|βοδι|beef|angus/, lamb: /αρνι|αρνισ/ } },
  poultry: { only: /κοτοπουλ|γαλοπουλ/, says: { breast: /στηθοσ|φιλετ/, leg: /μπουτ/, wing: /φτερουγ/, whole: /ολοκληρ/ } },
  cooked: { says: { smoked: /καπνιστ|smoked/, boiled: /βραστ|βρασμεν/, roast: /ψητ/ } },
  fish: { says: { tuna: /τονοσ|τονου|τονο /, salmon: /σολομ/, sardine: /σαρδελ/, mackerel: /σκουμπρ/, cod: /μπακαλιαρ/, anchovy: /γαυρ|αντζουγ/, shrimp: /γαριδ/, octopus: /χταποδ/, squid: /καλαμαρ/ } },
  frozen: { says: { fresh: /νωπ/, frozen: /κατεψυγ|κατ γμ/ } },
  cut: { says: { grated: /τριμμεν/, slices: /φετεσ|σε φετα/ } },
  pasta: { says: { spaghetti: /σπαγγετ|σπαγετ|spaghett/, penne: /πενν|penne/, rigatoni: /ριγκατονι|rigatoni/, screws: /βιδεσ|fusill|τριβελι/, bows: /φιογκ|farfall|φαρφαλ/, linguine: /λιγκουιν|linguin/, tagliatelle: /ταλιατελ|tagliatel/, lasagne: /λαζανια|lasagn/, lazanaki: /λαζανακι/, kofto: /κοφτ/, kritharaki: /κριθαρακι/, hilopites: /χυλοπιτ/, shells: /κοχυλ|αχιβαδ/ } },
  oil: { only: /ελαιολαδ/, says: { extra: /εξαιρετικ/, classic: /κλασσ?ικ/, light: /ελαφρ|light/ } },
  olives: { only: /ελιεσ/, says: { green: /πρασιν/, kalamon: /καλαμων/, black: /μαυρ/, throumpes: /θρουμπ/ } },
  taste: { says: { spicy: /πικαντικ|καυτερ|spicy| hot /, sweet: /γλυκ|sweet/ } },
  eggs: { only: /αυγα/, says: { free: /ελευθερασ/, barn: /αχυρων/, organic: /βιολογικ/ } },
  laundry: { only: /απορρυπαντικ|πλυντηρ|μαλακτικ/, says: { liquid: /υγρο|gel|τζελ/, powder: /σκονη/, capsules: /καψουλ|pods|caps|ταμπλετ|tabs/ } },
  refill: { says: { refill: /ανταλλακτικ|refill/, pump: /αντλια|pump/ } },
  brush: { only: /οδοντοβουρτ/, says: { soft: /μαλακ|soft/, medium: /μετρι|medium/, hard: /σκληρ|hard/ } },
  person: { says: { men: / men |ανδρ|αντρικ| for him|homme/, women: /γυναικ|women| for her|femme/ } },
  nappy: { only: /πανεσ|pants|βρακακ/, says: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((n) => [n, new RegExp(`[nν][oο] ?${n}(?!\\d)`)])) },
  container: { only: /μπ[υι]ρα|beer|αναψυκτ|cola|νερο|σοδα|tonic/, says: { can: /κουτι|can /, bottle: /φιαλη|μπουκαλι|pet / } },
  grain: { only: /ψωμι|τοστ|μακαρον|σπαγγ|πενν|αλευρι|φρυγαν|κρακερ|κριτσιν|παξιμαδ/, says: { whole: /ολικησ|ολ\.? ?αλεσ|ολικ\. ?αλεσ|integral/, white: /σταρενι|λευκ|σιτου(?! ολικ)/ } },
};

// What a store never leaves out, so a silent name means the ordinary one. Pairs that
// carry one barcode (2026-12-31): wholegrain pasta 247 said by both names, 0 by one
// only; gluten-free dry pasta 43 and 0; alcohol-free beer 159 and 0. Σκλαβενίτης' white
// «BARILLA Σπαγγέτι Νο5» sat on the record «BARILLA ΣΠΑΓΓΕΤΙ ΟΛ.ΑΛΕΣΗΣ N.5» with its
// name and photo (persona test r9). NOT so for milk, bread, cold cuts or sauces, where
// 17-77% of the pairs say it on one side only.
const DRY_PASTA = { only: /μακαρον|σπαγγ|σπαγετ|spagh|πενν|penne|πεννε|ζυμαρ|κριθαρακ|βιδεσ|fusil|φουζιλ|ταλιατ|tagliat|λαζαν|lasagn|linguin|λινγκουιν|λιγκουιν|rigaton|ριγκατον|φαρφαλ|farfal/, not: /σαλτσ|σουπ|γευμα|τορτελ|ραβιολ|noodle|νουντλ|σαλατ|pesto|κυβο|σκευασ|μακαρονακια|μακαρονια με|με κιμα/ };
const ALWAYS_SAID: { about: string; only: RegExp; not: RegExp | null; says: RegExp }[] = [
  { about: 'wholegrain', ...DRY_PASTA, says: /ολικ(?:ησ|\.| )|ολ\.? ?αλ(?:εσ|\.| )|integral|whole ?(?:grain|wheat)/ },
  { about: 'gluten', ...DRY_PASTA, says: /γλουτεν|gluten/ },
  { about: 'alcohol', only: /μπυρ|μπιρ|beer|lager/, not: null, says: /χωρισ αλκοολ|(?<!\d)0[.,]0(?!\d)|free|zero|ανευ|(?<![\d.,])0 ?%/ },
];

const SLIPS = new Set(['container', 'grain']);

const fold = (name: string) => ` ${name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\d%+.,]+/gu, ' ')} `;

const isWater = (text: string) => / νερο | νερου | water /.test(text) && !/ ξ[υι]νο /.test(text);
const sparkles = (text: string) => /ανθρακουχ|(?<!χωρισ |καθολου )ανθρακικ|sparkling|αεριουχ|carbo /.test(text);

// Fat and cocoa: ΦΑΓΕ's 0% and 5% are two yoghurts (2026-12-24: Σκλαβενίτης' 0% was compared with
// everyone's 5%). Of 911 pairs that are one product and say it twice none was more than a point
// apart (3,7% / 3,9%). Not «+35% δωρεάν», «20% λιγότερη ζάχαρη», «100%».
const RATED = /γαλα(?!κτωμα|ξι)|γιαουρτ|κεφιρ|τυρι|φετα |κασερι|γκουντα|gouda|edam|βουτυρ|μαργαριν|επιδορπ| total |σοκολατ|chocol|κακαο|cocoa|cacao/;
const PERCENT = /(?<![\d.,])(?<!\+ ?)(\d{1,2}(?:[.,]\d+)?) ?%(?! ?(?:λιγοτερ|περισσ|δωρ|φθην|εκπτ|επιπλ|extra|free|less|more))/g;
const apart = (p: number, q: number) => Math.abs(p - q) > 1 || (Math.min(p, q) < 0.5 && Math.max(p, q) >= 1);

type Said = { words: Map<string, string[]>; domain: Set<string>; water: boolean; sparkling: boolean; percents: number[] | null; always: (boolean | null)[]; barred: boolean[] };
// The nightly steps ask about the same names thousands of times.
const known = new Map<string, Said>();
function read(name: string): Said {
  const before = known.get(name);
  if (before) return before;
  const text = fold(name);
  const percents = [...text.matchAll(PERCENT)].map((m) => Number(m[1].replace(',', '.')));
  const out: Said = { words: new Map(), domain: new Set(), water: isWater(text), sparkling: sparkles(text), percents: RATED.test(text) ? percents : null,
    always: ALWAYS_SAID.map((r) => (r.says.test(text) ? true : r.only.test(text) ? false : null)),
    barred: ALWAYS_SAID.map((r) => Boolean(r.not?.test(text))) };
  for (const [about, { only, says }] of Object.entries(CONTRARIES)) {
    const found = Object.keys(says).filter((k) => says[k].test(text));
    if (found.length > 0) out.words.set(about, found);
    if (!only || only.test(text)) out.domain.add(about);
  }
  if (known.size >= 100_000) known.clear();
  known.set(name, out);
  return out;
}

/** The fat or cocoa a name states; null for goods without either. */
export const percentsIn = (name: string): number[] | null => read(name).percents;

/** What the two names say the opposite about, or null. `slips`: also the rows that need an unproven pair. */
export function saysOpposite(a: string | null | undefined, b: string | null | undefined, { slips = false } = {}): string | null {
  if (!a || !b || a === b) return null;
  const [x, y] = [read(a), read(b)];
  if (x.water && y.water && x.sparkling !== y.sparkling) return 'bubbles';
  if (x.percents?.length && y.percents?.length && x.percents.every((p) => y.percents!.every((q) => apart(p, q)))) return 'percent';
  for (let i = 0; i < ALWAYS_SAID.length; i++) {
    const { about, only } = ALWAYS_SAID[i];
    if (x.barred[i] || y.barred[i] || (x.always[i] === true) === (y.always[i] === true)) continue;
    // One of the two names must say it is pasta (beer) at all.
    if (only.test(fold(a)) || only.test(fold(b))) return about;
  }
  for (const [about, first] of x.words) {
    const second = y.words.get(about);
    if (!second || (SLIPS.has(about) && !slips) || !(x.domain.has(about) || y.domain.has(about))) continue;
    if (!first.some((word) => second.includes(word))) return about;
  }
  return null;
}
