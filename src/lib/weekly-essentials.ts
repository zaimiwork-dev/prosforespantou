// «Τα βασικά της εβδομάδας» — one card per household staple, showing the best
// value ACTIVE OFFER for it today, compared per kilo / litre / piece.
//
// Why a curated list and not hotScore: a shopper of 60+ opens the app to learn
// where milk, oil and detergent are cheapest this week, not to browse gum. The
// rail answers that question in one glance.
//
// Why precise rules and not the KVI keyword list in hotness.ts: ranking can
// tolerate a false positive, a «φθηνότερο» claim cannot. Measured on the live
// set (2026-09-15): bare "γαλα" catches soap «Μέλι & Γάλα», "cola" catches
// chocolate ice cream, "φετα" catches frozen pies, "μπυρα" catches alcohol-free.
// Each staple is therefore department-scoped with explicit exclusions, and is
// compared on ONE unit so sizes are fair (a 4 lt tin vs a 1 lt bottle).
//
// Diapers are compared inside one size (Νο4): per-piece prices across sizes
// always crown newborn packs, which is true and useless.
//
// 2026-12-14 (owner: «I don't see anyone buying OCEANA γλαύκος φέτα»): the
// cheapest per kilo is nearly always a single-store own label nobody has heard
// of. A basic must be a RECOGNISED product (isRecognised below), the list now
// has ~28 kinds ordered most-bought first (ESSENTIALS order = rail order), and
// the pick is made INSIDE the shopper's stores (opts.allow), not by filtering a
// global list afterwards.
//
// Pure + strip-safe (no enums) so scripts and tests import it directly.

import { netQuantity, type UnitPrice } from './pack-info.ts';
import { isPerKilo, offerUnitPrice, pricePerWeight, sizedName } from './offer-unit.ts';
import { oneAlphabet } from './one-alphabet.ts';
import { priceCondition } from './sticker.ts';

export type EssentialDef = {
  id: string;
  label: string;
  departments: string[];
  include: RegExp[];
  exclude?: RegExp;
  per: UnitPrice['per'];
  // Compared by the weight in the name, not by what the pack is counted in.
  byWeight?: true;
  // Typical weekly pack, in grams/ml (kilo/litre kinds) or washes (μεζούρα):
  // sizes outside it are dropped before the per-unit comparison. A kind with a
  // window needs a readable size.
  window?: { min?: number; max?: number };
  // Recognition needed: 'brand' = packaged dry goods, the BRAND must be known
  // (isBrandRecognised); 'none' = fresh food sold unbranded (meat, chicken,
  // eggs, bread); default = isRecognised.
  need?: 'brand' | 'none';
  // The shelves of the product tree («cat/sub/leaf», lib/browse-tree) it may stand
  // on: «Λουκάνικα Χωριάτικα Φέτα» was ΑΒ's feta until 2026-12-24.
  shelves?: string[];
};

// Shared exclusion for fresh-food kinds: pet food that borrows the name.
const NO_PETS = 'σκυλ|γατ|κατοικιδ|pet';

// JS \b is ASCII-only; Greek tokens need explicit non-letter boundaries.
const L = 'a-zα-ως';
const start = (t: string) => new RegExp(`(?:^|[^${L}])${t}`);
const whole = (t: string) => new RegExp(`(?:^|[^${L}])${t}(?:[^${L}]|$)`);

export function normalizeName(s: string | null | undefined): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const DAIRY = 'Γαλακτοκομικά & Είδη Ψυγείου';
const CHEESE = 'Τυριά & Αλλαντικά';
const PANTRY = 'Είδη Παντοπωλείου';
const BREAKFAST = 'Πρωινό & Ροφήματα';
const DRINKS = 'Κάβα';
const CLEANING = 'Είδη Καθαρισμού & Σπιτιού';
const BABY = 'Βρεφικά Είδη';

const BAKERY = 'Αρτοποιία';
const MEAT = 'Κρέας & Ψάρι';
const CANNED = 'Κονσέρβες';

// Order = how often a Greek household buys the kind (the rail shows the first
// twelve that have an offer; the «Δες περισσότερα» page shows every kind).
export const ESSENTIALS: EssentialDef[] = [
  {
    id: 'milk',
    label: 'Γάλα',
    departments: [DAIRY],
    include: [start('γαλα(?!κτ)')],
    exclude: /σοκολατ|κακαο|καφε|εβαπορε|συμπ|ζαχαρουχ|αραμελωμεν|βρεφ|σκονη|ροφημα|βανιλ|μπαναν|φραουλ|γιαουρτ|κρεμα|ρυζογαλ|protein|πρωτειν|βρωμη|αμυγδαλ|σογια|καρυδ|milko|μεγαλωνω|junior|kid/,
    per: 'λίτρο',
  },
  {
    id: 'bread',
    label: 'Ψωμί του τοστ',
    departments: [BAKERY],
    include: [/ψωμι\s+(?:του\s+)?τοστ|τοστ\s+ψωμι|ψωμι\s+τοστ|ψωμι\s+σαντουιτς|ψωμι\s+(?:ολικη|σικαλ|πολυσπορ|τοστ)/],
    exclude: /παξιμ|φρυγαν|κριθαρ|τριμμ|χωρις\s+γλουτ|gluten|σκορδοψωμ|ζυμη|μιγμα/,
    per: 'κιλό',
  },
  {
    id: 'eggs',
    label: 'Αυγά',
    departments: [DAIRY, PANTRY, 'Άλλο'],
    include: [start('αυγα')],
    exclude: /ασπραδ|σοκολατ|πασχαλ|ζυμαρ|μακαρον|σαλατ|μαγιονεζ|ψιλο|ανθος|κουλουρ|τσουρεκ|βαφη|βαφ|ζελε|γλυκ|νουντλ|σνακ/,
    per: 'τεμ.',
  },
  {
    id: 'feta',
    label: 'Φέτα',
    departments: [CHEESE, DAIRY],
    include: [whole('φετα')],
    exclude: /(?:με|και|&|,)\s+(?:τυρι\s+)?(?:[^\s]+\s+)?φετα|αλειφωτ|στριφταρ|σαλτσ|τορτελ|πιπερ|πιτα|σπανακ|ρολιν|τριγων|κιχ|πιροσκ|σφολιατ|κασσιατ|μυζηθρ|κρεμα|πατε/,
    per: 'κιλό',
  },
  {
    id: 'coffee',
    label: 'Ελληνικός καφές',
    departments: [BREAKFAST],
    include: [/ελληνικ(?:ος|ου)?\s+καφε|καφε(?:ς|σ)?\s+(?:[^\s]+\s+)?(?:[^\s]+\s+)?ελληνικ/],
    exclude: /καψουλ|capsul|ροφημα|γλυκ|μπρικ|φλιτζαν/,
    per: 'κιλό',
  },
  {
    id: 'olive-oil',
    label: 'Ελαιόλαδο',
    departments: [PANTRY],
    include: [start('ελαιολαδ')],
    exclude: /(?:σε|με|και|&)\s+(?:εξαιρετικο\s+)?(?:παρθενο\s+)?ελαιολαδ|τονο|σαρδελ|σαλατ|πατατ|chips|ντοματ|μανιταρ|κριτσιν|παξιμ|ελιες|λαχανικ|πιπερ|σπρει|spray/,
    per: 'λίτρο',
  },
  {
    id: 'yoghurt',
    label: 'Γιαούρτι',
    departments: [DAIRY],
    include: [start('γιαουρτ')],
    exclude: /ποτο|ροφημα|φρουτ|μελι|δημητριακ|μπαρ|σαλτσ|τζατζικ|αλοιφ|παιδικ|βρεφικ|protein|πρωτειν|ζελε|παγωτ|μιγμα|ντιπ|σοκολατ|κρεμα|σταφιδ|βανιλ|καρυδ|μπισκοτ|ταχιν|φυστικ|σνακ|σκυλ|γατ|μαρμελαδ|ροδι|πορτοκαλ|λεμον|μαγιονεζ|ζατζικ|sauce|dip/,
    per: 'κιλό',
  },
  {
    id: 'pasta',
    label: 'Ζυμαρικά',
    departments: [PANTRY],
    include: [/μακαρονι|σπαγγετ|spaghetti|πεννε|penne|κριθαρακ|ζυμαρικ|χυλοπιτ|ταλιατελ|fusilli|βιδες|κοφτο/],
    exclude: /σαλτσ|sauce|ετοιμ|σαλατ|γεμιστ|τορτελ|ravioli|νουντλ|noodl|protein|πρωτειν|χωρις γλουτ|gluten/,
    per: 'κιλό',
  },
  {
    id: 'chicken',
    label: 'Κοτόπουλο',
    departments: [MEAT],
    include: [/κοτοπουλ/],
    // Nobody after a chicken offer means the liver or the carcass for stock.
    exclude: new RegExp(`συκωτ|εντοσθ|στομαχ|καρδουλ|καρδιε|σκελετ|ζωμο|σουπα|σαλατ|κονσ|πατε|αλλαντ|γαλοπουλ|nugget|νογκετ|κροκετ|παναρ|(?:^|[^α-ω])πανε(?:[^α-ω]|$)|ετοιμ|μπεργκερ|burger|μπιφτεκ|σνιτσελ|schnitzel|γυρο|κεμπαπ|cordon|bleu|μπλε|γεμιστ|ρολο|${NO_PETS}`),
    per: 'κιλό',
  },
  {
    id: 'mince',
    label: 'Κιμάς',
    departments: [MEAT],
    include: [whole('κιμα(?:ς)?')],
    exclude: /σαλτσ|μπιφτεκ|κεφτε|σουτζουκ|γεμιστ|μπεργκερ|burger|ετοιμ|μακαρον|σκυλ|γατ|κοτοπουλ|γαλοπουλ|φυτικ|vegan|σογια/,
    per: 'κιλό',
  },
  {
    id: 'toilet-paper',
    label: 'Χαρτί υγείας',
    departments: [CLEANING],
    include: [/χαρτ(?:ι|ια)\s+υγειας/],
    exclude: /υγρ|βρεγμ|θηκη/,
    per: 'ρολό',
  },
  {
    id: 'laundry',
    label: 'Απορρυπαντικό ρούχων',
    departments: [CLEANING],
    include: [/ρουχων/],
    // Softeners share «μεζ» and «ρούχων»; some chains type the Μ as a Latin M.
    exclude: /[mμ]αλακτ|απολυμαντ|πιατ|λεκε|χλωρ|λευκαντ|χεριου|ταμπλετ|αρωμα\s+ρουχ|κρεμαστρ|απλωστρ|καλαθ/,
    per: 'μεζούρα',
  },
  {
    id: 'sugar',
    label: 'Ζάχαρη',
    departments: [PANTRY],
    include: [start('ζαχαρη')],
    exclude: /χωρις|ανευ|υποκαταστ|καρυδα|χουρμα|καραμελ|αχνη|στεβι|γλυκαντικ|σοκολατ|μπισκοτ|δημητριακ|ζαχαρωτ|βανιλ|ζελε|ζαχαροπλαστ|μεσκαλ|ροφημα|καστανη/,
    per: 'κιλό',
  },
  {
    id: 'rice',
    label: 'Ρύζι',
    departments: [PANTRY],
    include: [start('ρυζι')],
    exclude: /ρυζογαλ|ρυζαλευρ|γαλα|κρακερ|γκοφρ|ετοιμ|σνακ|ρολ|χαρτ|ποτο|νιφαδ|αλευρι|μπισκ|δημητρ|ζελε|σαλατ|σουσι|κρεμα|παιδικ|βρεφ|ρυζοκεικ|ρυζογκοφρ|chips|σκυλ|γατ/,
    per: 'κιλό',
  },
  {
    id: 'butter',
    label: 'Βούτυρο',
    departments: [DAIRY],
    include: [start('βουτυρο')],
    exclude: /φυστικ|φιστικ|αμυγδαλ|κακαο|μπισκοτ|σοκολατ|μηλ|κρεμα|γευση|καρυδ|ταχιν/,
    per: 'κιλό',
  },
  {
    id: 'water',
    label: 'Εμφιαλωμένο νερό',
    departments: [DRINKS, PANTRY, BREAKFAST, 'Άλλο'],
    include: [/(?:^|[^a-zα-ως])νερο(?:[^a-zα-ως]|$)|μεταλλικο\s+νερο/],
    exclude: /χυμ|αρωματ|γλυκ|τονικ|ανθρακ|ροφημα|ζελε|οξυγον|ψεκασμ|σπρει|ουζο|τσιπουρ|ποτηρ|βρυση|φιλτρ|παγακ|βεντ|ατμο|απεσταγμ|μωρ|ματιων|προσωπου|αρωμα|κολων|τζελ|γκαζ|πιστολι|spray|σαπουν/,
    per: 'λίτρο',
  },
  {
    id: 'cola',
    label: 'Αναψυκτικό κόλα',
    departments: [DRINKS],
    include: [/coca|pepsi|(?:^|[^a-z])cola(?![a-z])|(?:^|[^α-ω])κολα(?:[^α-ω]|$)/],
    exclude: /ρουμ|ουισκ|βοτκ|τζιν|jack|energy|καραμελ/,
    per: 'λίτρο',
  },
  {
    id: 'beer',
    label: 'Μπύρα',
    departments: [DRINKS],
    include: [start('μπ(?:υ|ι)ρα'), /beer|lager|pils/],
    exclude: /ανευ|χωρις\s+αλκοολ|alcohol\s*free|0[.,]0|ra?r?dler|ποτηρ|ανοιχτηρ|ψυγει|πρετσελ/,
    per: 'λίτρο',
  },
  {
    id: 'sunflower-oil',
    label: 'Ηλιέλαιο',
    departments: [PANTRY],
    include: [/ηλιελαι|σπορελαι|ηλιανθ/],
    exclude: /σπρει|spray|ελιες|τονο|σαρδελ|πατατ|chips|μαργαριν|σαλατ|κρεμα|σαμπουαν|ταχιν|σπορους|σπορο\b/,
    per: 'λίτρο',
  },
  {
    id: 'flour',
    label: 'Αλεύρι',
    departments: [PANTRY],
    include: [start('αλευρι')],
    exclude: /κεικ|αμυγδαλ|καστανο|κρεμα|μιγμα|ζυμη|μπισκοτ|τηγαν|τεμπουρα|αντικολλ|χωρις γλουτ|gluten|ρυζ|κοκκιν|ρεβιθ|καλαμποκ|σικαλ|βρωμη|πιτσ/,
    per: 'κιλό',
  },
  {
    id: 'tomato',
    label: 'Ντομάτα κονσέρβα',
    departments: [CANNED, PANTRY],
    include: [/πασατα|passata|ν?τοματ(?:ες|α|ακια)\s+(?:ψιλ|κονκ|ολοκλ|τριμ|κυβ|στο\s+κουτι|ξυσ)|ψιλοκομμεν\S*\s+ν?τοματ|ν?τοματ\S*\s+ψιλοκομ/],
    exclude: /σαλτσ|κετσαπ|ketchup|χυμο|σουπα|μακαρον|σαλατ|ξηρ|λαδι|φασολ|παστα|ριγανη|πελτε|σκορδ|ελιες|τονο/,
    per: 'κιλό',
  },
  {
    id: 'pulses',
    label: 'Όσπρια',
    departments: [PANTRY, CANNED],
    include: [/φασολι|φακ(?:ες|η)|ρεβιθ|ρεβυθ|φαβα|γιγαντ/],
    exclude: /σαλατ|μπαχαρ|φασολακ|πιπερ|τσιπς|chips|σνακ|μπουκ|ετοιμ|ντιπ|χουμους|χωρισ|γιαχνι|σουπα|μακαρον|ντομ|σαλτσ|σκυλ|γατ|χωρις/,
    per: 'κιλό',
  },
  {
    id: 'kitchen-roll',
    label: 'Χαρτί κουζίνας',
    departments: [CLEANING],
    include: [/χαρτ(?:ι|ια)\s+κουζιν|ρολο\s+κουζιν/],
    exclude: /υγρ|θηκη|βρεγμ|πετσετ(?:ες|α)\s+υγρ/,
    // One roll weighs 94 g, another 1 kg: per roll, four of 110 g (10,57 €/κιλό) were the best.
    per: 'κιλό',
    byWeight: true,
  },
  {
    id: 'dishwashing',
    label: 'Υγρό πιάτων',
    departments: [CLEANING],
    include: [/υγρο\s+πιατ|πιατων\s+υγρο|απορρυπαντικο\s+πιατ/],
    exclude: /πλυντηριου\s+πιατ|ταμπλετ|tabs|καψουλ|capsul|αλατι|λαμπρυν|σφουγγαρ|σπρει|spray|χεριου|σαπουν/,
    per: 'λίτρο',
  },
  {
    id: 'cheese',
    label: 'Κασέρι, γραβιέρα, γκούντα',
    departments: [CHEESE],
    include: [/κασερι|γραβιερ|γκουντα|ημισκληρ|edam|εμμεναλ/],
    exclude: /γαλοπουλ|παριζ|ζαμπον|τριμμεν|αλειφ|πατατ|σνακ|τορτελ|πιτα|σαλτσ|κρεμα|τοστ\s+ψωμι|ποπ\s*κορν|chips/,
    per: 'κιλό',
  },
  {
    id: 'coffee-instant',
    label: 'Στιγμιαίος καφές',
    departments: [BREAKFAST],
    include: [/nescafe|στιγμιαι|frappe|φραπε|φιλτρου\s+καφε|καφε\s+φιλτρου/],
    exclude: /καψουλ|capsul|mocha|μοκα|φακελακ|ροφημα|μιγμα|3\s*in\s*1|2\s*in\s*1|σοκολατ|γλυκ/,
    per: 'κιλό',
  },
  {
    id: 'soft-drink',
    label: 'Πορτοκαλάδα, λεμονάδα',
    departments: [DRINKS],
    include: [/πορτοκαλαδ|λεμοναδ|sprite|fanta|7\s*up|schweppes|σχουεπς/],
    exclude: /ρουμ|ουισκ|βοτκ|τζιν|energy|χυμο|σιροπ|σκονη|αλκοολ/,
    per: 'λίτρο',
  },
  {
    id: 'diapers',
    label: 'Πάνες Νο4',
    departments: [BABY],
    include: [/πανε|pampers|babylino|huggies/],
    // Size 4 only (see DIAPER_SIZE_4); swim pants and adult pads are out.
    exclude: /μωρομαντ|wipes|κρεμα|ακρατει|ενηλικ|swim|μαγιο/,
    per: 'τεμ.',
  },
];

// Window and recognition per kind (kept apart from the matching regexes above).
const WINDOWS: Record<string, { min?: number; max?: number }> = {
  milk: { min: 500, max: 2000 }, bread: { min: 300, max: 1500 }, feta: { min: 150, max: 1000 },
  coffee: { min: 100, max: 500 }, 'olive-oil': { min: 500, max: 5000 }, yoghurt: { min: 150, max: 2000 },
  pasta: { min: 250, max: 1000 }, laundry: { min: 15, max: 60 }, sugar: { min: 500, max: 2000 },
  rice: { min: 400, max: 2000 }, butter: { min: 100, max: 500 }, water: { min: 1000, max: 12000 },
  cola: { min: 1000, max: 6000 }, beer: { min: 1000, max: 6000 }, 'sunflower-oil': { min: 1000, max: 5000 },
  flour: { min: 500, max: 2000 }, tomato: { min: 200, max: 1000 }, pulses: { min: 400, max: 1000 },
  dishwashing: { min: 400, max: 2000 }, cheese: { min: 150, max: 1000 }, 'coffee-instant': { min: 50, max: 300 },
  'soft-drink': { min: 1000, max: 6000 },
};
const SHELVES: Record<string, string[]> = {
  milk: ['dairy/milk'], bread: ['bakery/bread'], eggs: ['dairy/eggs'], feta: ['cheese/white/feta'], coffee: ['drinks/coffee/greek'],
  'olive-oil': ['cooking/oil'], yoghurt: ['dairy/yogurt'], pasta: ['pasta/pasta'], chicken: ['meat/poultry'], mince: ['meat/meat'],
  'toilet-paper': ['home/paper'], laundry: ['home/laundry/liquid', 'home/laundry/powder', 'home/laundry/capsules'],
  sugar: ['cooking/sugar'], rice: ['pasta/rice'], butter: ['dairy/butter'], water: ['drinks/water'], cola: ['drinks/soft'],
  beer: ['drinks/beer'], 'sunflower-oil': ['cooking/oil'], flour: ['cooking/flour'], tomato: ['cooking/sauces'], pulses: ['pasta/legumes'],
  'kitchen-roll': ['home/paper'], dishwashing: ['home/kitchen/dishes'], cheese: ['cheese/yellow'],
  'coffee-instant': ['drinks/coffee/instant', 'drinks/coffee/filter'], 'soft-drink': ['drinks/soft'], diapers: ['baby/nappies'],
};
const BRAND_KINDS = new Set(['olive-oil', 'sunflower-oil', 'coffee', 'coffee-instant', 'pasta', 'rice', 'sugar', 'flour',
  'pulses', 'tomato', 'laundry', 'dishwashing', 'toilet-paper', 'kitchen-roll']);
const FRESH_KINDS = new Set(['chicken', 'mince', 'eggs', 'bread']);
for (const d of ESSENTIALS) {
  d.window = WINDOWS[d.id];
  d.shelves = SHELVES[d.id];
  if (BRAND_KINDS.has(d.id)) d.need = 'brand';
  else if (FRESH_KINDS.has(d.id)) d.need = 'none';
}

// Desserts, ready meals, snacks and specialty products that borrow a staple's
// name (live false positives, 2026-12-14). Tested on the whole name.
const NOT_A_BASIC = /κακαο|cocoa|επιδορπι|κεφτεδ|nugget|νογκετ|meals?(?:[^a-z]|$)|noodle|σφολιατιν|rolls?(?:[^a-z]|$)|cinnamon|μαργαριν|cappuccino|καπουτσιν|latte|λατε|(?:^|[^a-z0-9])[23]\s*in\s*[12]|κρεμωδ|αλειφομεν|spread/;
// Specials lose to plain when a plain one is on offer.
const SPECIAL = /λακτοζ|lactose|light|λαιτ|διαιτ|diet|zero|ζερο|χωρις|ανευ|bio(?:[^a-z]|$)|βιολογικ|οργανικ|demerara|καστανη|βανιλ|σοκολατ|γευση|φραουλ|μπαναν/;

// «Φαστ Soft ΜΕ Βούτυρο», «Χυλοπιτάκι με Αυγά»: only the words before «με» /
// «with» say what the product IS.
const HEAD_SPLIT = /\s+(?:με|with)\s+/;
export const headOf = (n: string): string => n.split(HEAD_SPLIT)[0];

// Size gate for diapers: «Νο4», «No 4», «N.4», «Maxi» — but not «4-9kg».
const DIAPER_SIZE_4 = /(?:^|[^a-zα-ω])(?:no|νο|n|ν)\s*\.?\s*4(?![0-9\-–.,])|(?:^|[^a-z])maxi(?![a-z])/;

/** shelf: where its product stands («cheese/white/feta»); without one the name decides alone. */
export function matchesEssential(def: EssentialDef, name: string | null | undefined, category: string | null | undefined, shelf?: string | null): boolean {
  if (!category || !def.departments.includes(category)) return false;
  if (shelf && def.shelves && !def.shelves.some((s) => `${shelf}/`.startsWith(`${s}/`))) return false;
  const full = normalizeName(name);
  if (NOT_A_BASIC.test(full)) return false;
  const n = headOf(full);
  if (!def.include.some((re) => re.test(n))) return false;
  if (def.exclude && def.exclude.test(n)) return false;
  if (def.id === 'diapers' && !DIAPER_SIZE_4.test(full)) return false;
  return true;
}

// How well known a product is, measured from the catalogue (not from the
// name): the chains whose catalogue holds this very Product, the chains that
// sell ANY product of its brand, and Discount.comparisonCount (other chains
// that show the same product on the comparison sheet).
export type Recognition = {
  productChains: number;
  brandChains: number;
  comparisonCount: number;
};

// THE rule for «a product people know» (owner 2026-12-14): sold at two or
// more chains, or from a brand that has products at three or more chains.
// Single-store own labels and unknown brands (OCEANA, ONE cola, PILS HELLAS,
// My Kouzina, My Soft) fail it. Unmatched offers (no product) fail it too.
export const MIN_PRODUCT_CHAINS = 2;
export const MIN_BRAND_CHAINS = 3;
export function isRecognised(r: Recognition | null | undefined): boolean {
  if (!r) return false;
  return r.productChains >= MIN_PRODUCT_CHAINS
    || r.comparisonCount >= 1
    || r.brandChains >= MIN_BRAND_CHAINS;
}

export function isBrandRecognised(r: Recognition | null | undefined): boolean {
  return !!r && r.brandChains >= MIN_BRAND_CHAINS;
}

/** A maker as one key: «COCA-COLA» = «Coca Cola», «ΚΡΙ ΚΡΙ» = «Κρι-Κρι». */
export const makerKey = (s: string): string =>
  oneAlphabet(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-ZΑ-Ω0-9]/g, '');

// No product of Lidl's and a third of Σκλαβενίτης' has a brand on record, but the store writes
// it in the name: first («LURPAK Βούτυρο ανάλατο»), or in capitals inside it («Γκούντα ΝΟΥΝΟΥ
// σε φέτες»). Without this Lidl had two basics in all (2026-12-24).
const IN_CAPITALS = /^[^a-zα-ωά-ώ]*[A-ZΑ-ΩΆ-Ώ][^a-zα-ωά-ώ]*$/;

/** The makers a name may be giving, as keys, longest first: «ΚΡΙ ΚΡΙ Στραγγιστό», «ΚΡΙ ΚΡΙ», «ΚΡΙ». */
export function makersInName(name: string): string[] {
  const words = name.trim().split(/\s+/);
  const starts = (list: string[], most: number) =>
    [3, 2, 1].filter((n) => n <= most).map((n) => makerKey(list.slice(0, n).join(' ')));
  const at = words.findIndex((w) => w.length > 2 && IN_CAPITALS.test(w));
  const inside = at > 0 && /[a-zα-ωά-ώ]{3}/.test(name) ? words.slice(at) : [];
  const end = inside.findIndex((w) => !IN_CAPITALS.test(w));
  const run = end < 0 ? inside.length : end;
  return [...new Set([...starts(words, words.length - 1), ...starts(inside, run)])].filter((k) => k.length > 1);
}

export type EssentialRow = {
  id: string;
  productName: string;
  category: string;
  discountedPrice: number;
  supermarket: string | null;
  hotScore?: number | null;
  recognition?: Recognition | null;
  /** The offer's description, for the store's own «Το κιλό» or size (lib/offer-unit). */
  description?: string | null;
  /** Its product's shelf, «cat/sub/leaf». */
  shelf?: string | null;
};

export type EssentialPick<T> = {
  id: string;
  label: string;
  deal: T;
  unit: UnitPrice | null;
  // Distinct chains with a comparable offer for this staple today.
  chainCount: number;
};

export type PickOptions = {
  // The shopper's stores when «μόνο τα δικά μου» is on: the pick is made among
  // THEIR offers (null/undefined = every chain).
  allow?: ReadonlySet<string> | null;
  // false: skip the recognised-product gate (scripts / measurement only).
  requireRecognised?: boolean;
};

function inWindow(def: EssentialDef, { productName, description, discountedPrice: price }: EssentialRow, unit: UnitPrice | null): boolean {
  const w = def.window!;
  let size: number | null = null;
  if (def.per === 'μεζούρα') {
    // Washes: the pack price over the price per wash.
    size = unit && unit.per === 'μεζούρα' && unit.value > 0 ? Math.round(price / unit.value) : null;
  } else {
    const q = netQuantity(sizedName(productName, description));
    size = q && q.per === def.per ? q.qty : null;
  }
  if (size == null) return false;
  return (w.min == null || size >= w.min) && (w.max == null || size <= w.max);
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// One best offer per kind, in ESSENTIALS order. Best value = lowest price per
// kilo/litre/piece among recognised offers; when none of them has a readable
// unit the lowest shelf price; ties go to the hotter offer, then the id. A price
// only a store's members pay (Lidl Plus) is never the best of the week.
export function pickEssentials<T extends EssentialRow>(
  rows: T[],
  defs: EssentialDef[] = ESSENTIALS,
  opts: PickOptions = {},
): EssentialPick<T>[] {
  const { allow = null, requireRecognised = true } = opts;
  const scoped = allow ? rows.filter((r) => r.supermarket != null && allow.has(r.supermarket)) : rows;
  const out: EssentialPick<T>[] = [];
  for (const def of defs) {
    const cands: { row: T; unit: UnitPrice | null }[] = [];
    for (const row of scoped) {
      if (!row.supermarket || priceCondition(row.description) || !matchesEssential(def, row.productName, row.category, row.shelf)) continue;
      if (requireRecognised && def.need !== 'none' && !(def.need === 'brand' ? isBrandRecognised(row.recognition) : isRecognised(row.recognition))) continue;
      const unit = (def.byWeight ? pricePerWeight : offerUnitPrice)({ name: row.productName, price: row.discountedPrice, description: row.description });
      // Sold by the kilo: the shopper takes as much as they want, no pack to measure.
      if (def.window && !isPerKilo(row.description) && !inWindow(def, row, unit)) continue;
      cands.push({ row, unit: unit && unit.per === def.per ? unit : null });
    }
    if (cands.length === 0) continue;
    // Plain over special: lactose-free, light, flavoured, bio only when no plain one is on offer.
    const plain = cands.filter((c) => !SPECIAL.test(normalizeName(c.row.productName)));
    if (plain.length > 0) cands.splice(0, cands.length, ...plain);
    const withUnit = cands.filter((c) => c.unit);
    const hot = (c: { row: T }) => c.row.hotScore ?? 0;
    const pool = withUnit.length > 0 ? withUnit : cands;
    pool.sort((a, b) =>
      (a.unit && b.unit ? a.unit.value - b.unit.value : 0)
      || a.row.discountedPrice - b.row.discountedPrice
      || hot(b) - hot(a)
      || byId(a.row, b.row));
    const best = pool[0];
    out.push({
      id: def.id,
      label: def.label,
      deal: best.row,
      unit: best.unit,
      chainCount: new Set(cands.map((c) => c.row.supermarket)).size,
    });
  }
  return out;
}

/**
 * The rows pickEssentials can ever choose: each store's own best offer per kind
 * (a few hundred of ~2,000). The best of any set of stores is the best of those
 * stores' bests, so picking from these gives the same cards AND the same chain
 * counts as picking from every row, whichever stores the shopper has
 * (weekly-essentials.test «contenders»).
 */
export function essentialContenders<T extends EssentialRow>(rows: T[], defs: EssentialDef[] = ESSENTIALS): T[] {
  const byChain = new Map<string, T[]>();
  for (const r of rows) {
    if (!r.supermarket) continue;
    const own = byChain.get(r.supermarket);
    if (own) own.push(r);
    else byChain.set(r.supermarket, [r]);
  }
  const keep = new Set<T>();
  for (const own of byChain.values()) for (const pick of pickEssentials(own, defs)) keep.add(pick.deal);
  return [...keep];
}
