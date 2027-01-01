// How much a Greek household wants what stands on a shelf, 0 (almost never
// bought) to 10 (every week, in nearly every home).
//
// Until 2027-01-01 the ranking guessed this from words in the product name:
// «γάλα» put a body lotion («Γαλάκτωμα») and a honey-and-milk soap among the
// milks, and 25 of the 70 top offers were nappies. Every product now has a shelf
// (lib/browse-tree), so the shelf decides, and words only tell apart what shares
// one shelf (olive oil and balsamic cream, toilet paper and napkins).
//
// Where the numbers come from:
//   • ΕΛΣΤΑΤ, household budget survey 2024: meat 76 € a month, dairy and eggs 57,
//     vegetables 50, bread and cereals 49, fruit 28, fish 25, oils 21, sweets 18,
//     water/soft drinks/juice 10, coffee and tea 10; and the quantities behind them
//     (8,5 l of milk, 2,4 kg of cheese, 2,3 kg of pasta, 17 eggs …).
//   • how often it runs out (milk weekly, flour monthly, hair dye rarely) and how
//     many homes buy it at all: nappies and pet food are big money in few homes.
//     Those who want them have the shelf, their list and «Για σένα».
//
// Pure and strip-safe: read by the site and by the .mjs scripts.

const SHELF: Record<string, number> = {
  'meat/meat': 10, 'meat/poultry': 10, 'meat/fish': 8,
  'dairy/milk': 9, 'dairy/milk/goat': 5, 'dairy/milk/plant': 4, 'dairy/milk/ariani': 3, 'dairy/milk/chocolate': 3, 'dairy/milk/evaporated': 5,
  'dairy/eggs': 10, 'dairy/yogurt': 9, 'dairy/butter': 7, 'dairy/cream': 4, 'dairy/desserts': 3,
  'cheese/white': 4, 'cheese/white/feta': 10, 'cheese/yellow': 6, 'cheese/yellow/edam': 8, 'cheese/yellow/graviera': 8,
  'cheese/yellow/kasseri': 8, 'cheese/yellow/sliced': 7, 'cheese/yellow/semihard': 7, 'cheese/yellow/special': 3,
  'cheese/deli': 6, 'cheese/spread': 4, 'cheese/dips': 3, 'cheese/plant': 1,
  'fresh/veg': 10, 'fresh/fruit': 10, 'fresh/salads': 6,
  'bakery/bread': 8, 'bakery/rusks': 5, 'bakery/cereal': 5, 'bakery/spreads': 5, 'bakery/pastry': 4, 'bakery/pies': 3, 'bakery/bars': 2,
  'pasta/pasta': 9, 'pasta/rice': 7, 'pasta/legumes': 7,
  'cooking/oil': 3, 'cooking/flour': 5, 'cooking/sugar': 3, 'cooking/sauces': 3, 'cooking/olives': 4, 'cooking/spices': 2, 'cooking/stock': 3, 'cooking/baking': 2, 'cooking/other': 2,
  'canned/fish': 3, 'canned/veg': 4, 'canned/meals': 2, 'canned/mash': 2,
  'drinks/coffee': 2, 'drinks/coffee/greek': 9, 'drinks/coffee/instant': 6, 'drinks/coffee/filter': 5, 'drinks/coffee/espresso': 6, 'drinks/coffee/cappuccino': 3,
  'drinks/water': 4, 'drinks/soft': 4, 'drinks/juice': 5, 'drinks/beer': 5, 'drinks/tea': 3, 'drinks/energy': 1, 'drinks/wine': 4, 'drinks/spirits': 2,
  'frozen/veg': 5, 'frozen/fish': 5, 'frozen/meat': 4, 'frozen/potatoes': 5, 'frozen/pies': 4, 'frozen/icecream': 2,
  'home/laundry': 3, 'home/laundry/liquid': 9, 'home/laundry/capsules': 6, 'home/laundry/powder': 6, 'home/laundry/softener': 6,
  'home/laundry/stains': 2, 'home/laundry/machine': 2, 'home/laundry/drying': 1,
  'home/paper': 5, 'home/clean': 3, 'home/bath': 3, 'home/insects': 1,
  'home/kitchen': 4, 'home/kitchen/dishes': 8, 'home/kitchen/dishwasher': 4, 'home/kitchen/wrap': 5, 'home/kitchen/sponges': 3, 'home/kitchen/clean': 3, 'home/kitchen/party': 1,
  'care/hair': 3, 'care/hair/shampoo': 6, 'care/hair/conditioner': 3, 'care/hair/styling': 2, 'care/hair/treatment': 1, 'care/hair/colour': 1,
  'care/body': 1, 'care/body/wash': 6, 'care/body/soap': 5, 'care/body/deo': 4, 'care/body/moist': 2, 'care/body/sun': 1,
  'care/oral': 3, 'care/shave': 3, 'care/women': 1, 'care/other': 1, 'care/condoms': 1,
  'baby/nappies': 2, 'baby/wipes': 3, 'baby/care': 2, 'baby/food': 2,
  'pets/cat': 3, 'pets/dog': 3, 'pets/other': 1,
  'snacks/biscuits': 4, 'snacks/chocolate': 4, 'snacks/salty': 4, 'snacks/crackers': 3, 'snacks/wafers': 3, 'snacks/nuts': 3, 'snacks/candy': 2, 'snacks/other': 1,
};

// The coffee of a treat, not of every morning.
const COFFEE_TREAT = /latte|mocha|cappuc|matcha|γευση|flavour|αρωματικ|σοκολατ|καραμελ|caramel|βανιλι|vanilla|φουντουκ|hazelnut|cookie|ροφημα|ice coffee|φιλτρα καφε|χαρτινα φιλτρα/;

// One shelf, two worlds: the words (no accents, small letters) of its everyday
// kind and what that kind is worth. The first rule that fits wins.
const KIND: Record<string, [RegExp, number][]> = {
  'cooking/oil': [[/ξυδι|ξιδι|βαλσαμ|κρεμα|σπρει|spray/, 3], [/ελαιολαδο/, 8], [/ηλιελαιο|αραβοσιτελαιο|σπορελαιο|πυρηνελαιο|ελαιο/, 7]],
  'cooking/sugar': [[/γλυκαντικ|στεβια|stevia|slim|sucra|καστανη|μαυρη|ακατεργαστ|μεριδε[σς]|στικ|αχνη|υποκαταστατ|σφολιατιν|καρυδα[σς]|χουρμα/, 2], [/ζαχαρη/, 7]],
  'cooking/sauces': [[/πελτε|πασ?σατα|κονκασε|passata|pummaro|τοματακ|τοματοπολτ|ντοματοπολτ|τοματοχυμ|συμπυκν|ψιλοκομμεν|στον τριφτη|αποφλοιωμεν|χυμο[σς] ν?τοματα/, 9], [/κετσαπ|ketchup|μαγιονεζα|μουσταρδα/, 4]],
  'cooking/spices': [[/αλατι/, 4]],
  'cheese/deli': [[/παστουρμ|σουτζουκ|προσουτ|prosciut|σαλαμι|gourmet|καβουρμα|λουκανικ/, 4], [/γαλοπουλα|ζαμπον|παριζα/, 7]],
  // on the feta's shelf stand other white cheeses too
  'cheese/white/feta': [[/γαρο[σς]/, 1], [/φετα/, 10], [/./, 6]],
  'dairy/milk/uht': [[/μεγαλων|παιδικ|junior/, 6]], 'dairy/milk/fresh': [[/μεγαλων|παιδικ|junior/, 6]],
  'dairy/yogurt': [[/κεφιρ|kefir/, 5], [/^(?!.*(επιδορπι|εδεσμα)).*(?<![\d.,])1 ?(kg|κιλ)/, 10]],
  'canned/fish': [[/σαλατα/, 2], [/τονο[σς]/, 7]],
  'drinks/water': [[/σοδα|ανθρακ|perrier|λεμονι|τονικ/, 3], [/νερο/, 8]],
  'drinks/soft': [[/coca|cola|pepsi|πορτοκαλαδα|λεμοναδα|λεμονιτα|γκαζοζα|sprite|fanta|7up/, 5]],
  'drinks/beer': [[/alcohol.?free|χωρι[σς] αλκοολ|\b0[.,]0 ?%/, 2]],
  'home/paper': [[/υγεια[σς]|κουζινα[σς]/, 10]],
  'home/clean': [[/αρωματικ|κονταρι|σκουπα|glade|airwick|air wick|κερι|ανταλλακτικ|πανακι|κουβα|σφουγγαριστρ|πετσετ/, 1], [/χλωριν|πατωμα|γενικη[σς]|γενικου|υγρο καθαρισμ|ajax|azax/, 5]],
  'dairy/eggs': [[/ασπραδι|κροκο[σς]/, 3], [/ορτυκ/, 4]],
  'care/oral': [[/οδοντοκρεμα|οδοντοπαστα/, 6], [/οδοντοβουρτσ/, 4]],
  'care/women': [[/σερβιετ|ταμπον|always|everyday/, 5]],
  'pasta/pasta': [[/noodle|νουντλ|instant|snack|σε φακελ|cup/, 2], [/τορτελ|ραβιολ|gnocchi|νιοκι|τραχανα|κινοα|λαζανια/, 5]],
  'bakery/bread': [[/tortilla|τορτιγι|wrap|λαβας/, 3]],
  'bakery/spreads': [[/muffin|κρουασαν|μπισκοτ/, 3], [/μελι\b|μερεντα|merenda|nutella|μαρμελαδα/, 6]],
  'frozen/veg': [[/burger|μπιφτεκ|φαλαφελ|φυτικ|nugget|onion rings/, 2], [/αρακα|φασολακ|σπανακι|μπαμι|αγκιναρ|λαχανικ|ανακατ/, 6]],
  'dairy/milk/evaporated': [[/βρεφικ|noulac|frisolac/, 2]],
  'drinks/coffee/instant': [[COFFEE_TREAT, 3]], 'drinks/coffee/filter': [[COFFEE_TREAT, 3]], 'drinks/coffee/espresso': [[COFFEE_TREAT, 3]], 'drinks/coffee/greek': [[COFFEE_TREAT, 4]],
  'fresh/fruit': [[/φρουτοσαλατα|αποξηραμεν|σε σιροπι|σε χυμο|χουρμα|καρυδα|βρασμεν/, 4]],
  'fresh/veg': [[/στον ατμο|ατμου|ψητ[αεη]/, 5]],
  // the feast roast, not the week's mince and chops
  'meat/meat': [[/πατε|τζελατιν|ελαφι|αγριογουρουν|αγριοχοιρ|μαυρου χοιρου|wagyu/, 3], [/ρολο|πορκετα|κοτσι|angus|black angus|γεμιστ/, 6]],
  'meat/poultry': [[/φτερουγ|κοπανακ|drumstick|μαριναρ|μαριναδα|συκωτ/, 8], [/nugget|παναρισμ|σνιτσελ|ρολο|γαλοπουλα ολοκληρη|παπια|γεμιστ|cordon/, 6]],
};

// The odd version of an everyday product: fewer homes want it.
const NICHE = /χωρι[σς] (γλουτενη|λακτοζη|καφεινη|αλκοολ)|βιολογικ|\bbio\b|vegan|πρωτε[ιϊ]ν|protein|decaf|ντεκαφ/;
// … and the one very few want: «καφές» showed a decaf second (2027-01-01).
const RARE = /χωρι[σς] (γλουτενη|καφεινη)|gluten.?free|decaf|ντεκαφ/;

// Same shelf, other time of the year (month 1–12).
const SEASON: [RegExp, number[], number][] = [
  [/^frozen\/icecream/, [5, 6, 7, 8, 9], 4],
  [/^home\/insects/, [5, 6, 7, 8, 9, 10], 4],
  [/^care\/body\/sun/, [5, 6, 7, 8], 5],
  [/^drinks\/(beer|water|soft)/, [6, 7, 8], 1],
  [/^drinks\/tea/, [11, 12, 1, 2], 1],
];

// A present whose feast is over: nobody looks for Santa in January.
const FEASTS: [RegExp, number[]][] = [
  [/χριστουγεν|christmas|xmas|santa(?! mar)\b|αη βασιλ|advent\b/, [11, 12]],
  [/πασχαλιν|λαμπαδ/, [3, 4, 5]],
];

// A product without a shelf (new tonight, or too strange to place) is judged by
// its department, a little below the department's everyday shelves.
// What has no shelf in the house department is pots, batteries and blankets.
const DEPARTMENT: Record<string, number> = {
  'Κρέας & Ψάρι': 7, 'Γαλακτοκομικά & Είδη Ψυγείου': 6, 'Φρούτα & Λαχανικά': 7, 'Τυριά & Αλλαντικά': 5, 'Αρτοποιία': 4,
  'Είδη Παντοπωλείου': 5, 'Πρωινό & Ροφήματα': 5, 'Είδη Καθαρισμού & Σπιτιού': 1, 'Κατεψυγμένα': 4, 'Κονσέρβες': 3,
  'Σαλάτες & Αλοιφές': 3, 'Κάβα': 3, 'Σνακ & Γλυκά': 3, 'Βρεφικά Είδη': 3, 'Είδη Κατοικιδίων': 2, 'Προσωπική Φροντίδα': 2, 'Άλλο': 1,
};
const UNKNOWN = 2;

export type Shelf = { cat?: string | null; sub?: string | null; leaf?: string | null };

/** «Γάλα» and «ΓΑΛΑ» alike: small letters, no accents. */
export function plain(s: string | null | undefined): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** The shelf as one key: «dairy/milk/uht», or null. */
export function shelfKey(s: Shelf | null | undefined): string | null {
  return s?.cat && s.sub ? [s.cat, s.sub, s.leaf].filter(Boolean).join('/') : null;
}

/** 0–10: how many homes buy this, and how often. */
export function demandOf(o: { name?: string | null; shelf?: Shelf | null; category?: string | null; month?: number }): number {
  const key = shelfKey(o.shelf);
  const name = plain(o.name);
  if (o.month && FEASTS.some(([re, months]) => re.test(name) && !months.includes(o.month!))) return 0;
  if (!key) return DEPARTMENT[o.category ?? ''] ?? UNKNOWN;
  const sub = `${o.shelf!.cat}/${o.shelf!.sub}`;
  const kind = KIND[key]?.find(([re]) => re.test(name));
  let d = kind ? kind[1] : SHELF[key] ?? SHELF[sub] ?? UNKNOWN;
  if (o.month) for (const [re, months, more] of SEASON) if (re.test(key) && months.includes(o.month)) d += more;
  if (d >= 4 && NICHE.test(name)) d -= RARE.test(name) ? 4 : 2;
  return Math.max(0, Math.min(10, d));
}

/** From here up a product is a basic of the weekly shop (lib/hotness isStaple). */
export const STAPLE_DEMAND = 7;
