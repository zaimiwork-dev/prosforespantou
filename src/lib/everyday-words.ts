// What people type at home → what the packs say (persona test r10, Ιρίνα, 2027-01-01).
//
// Measured with 311 everyday searches over the live offers and the whole catalogue: 52 found
// nothing at all with the product on the shelf («χάπια πλυντηρίου πιάτων», «πάνες για ηλικιωμένους»,
// «φθηνό λάδι»), and 39 of 120 English ones («cat food», «potatoes»; «milk» showed Milka). Three
// plain ideas, all of them word lists read by a person, no AI:
//   • words that say nothing about the product («φθηνό», «κάτι», «προσφορά») are not searched;
//   • an everyday phrase is searched as the pack writes it, next to what was typed;
//   • what something is FOR («κιμάς για μπιφτέκια») is asked first and let go when nothing says it.
// Pure and strip-safe. Everything here is in the search's own spelling: small letters, no accents,
// «σ» for «ς» (normalizeSearchText).

/** Said around the product, never on the pack. Not searched while another word is left. */
const FILLER = new Set([
  'κατι', 'καποιο', 'καποια', 'καποιον', 'θελω', 'ψαχνω', 'χρειαζομαι', 'βρεσ', 'δειξε', 'εχει', 'εχετε', 'υπαρχει', 'ειναι', 'μου', 'μασ',
  'τισ', 'τουσ', 'στισ', 'στουσ', 'οτι', 'αυτο', 'αυτα', 'πιο', 'πολυ', 'λιγο', 'λιγη', 'μονο',
  'φθηνο', 'φθηνοσ', 'φθηνη', 'φθηνα', 'φθηνεσ', 'φθηνουσ', 'φτηνο', 'φτηνοσ', 'φτηνη', 'φτηνα', 'φτηνεσ', 'φτηνουσ',
  'φθηνοτερο', 'φθηνοτερη', 'φθηνοτεροσ', 'φθηνοτερα', 'φτηνοτερο', 'φτηνοτερη', 'φτηνοτεροσ', 'φτηνοτερα', 'οικονομικο', 'οικονομικα', 'οικονομικοσ', 'οικονομικη',
  'καλο', 'καλοσ', 'καλη', 'καλα', 'καλεσ', 'καλυτερο', 'καλυτερη', 'καλυτεροσ', 'ωραιο', 'ωραια',
  'προσφορα', 'προσφορεσ', 'εκπτωση', 'εκπτωσεισ', 'τιμη', 'τιμεσ', 'ποσο', 'κανει', 'κοστιζει', 'σημερα', 'αυριο',
  'προιον', 'προιοντα', 'ειδη', 'ειδοσ', 'μαρκα', 'σουπερμαρκετ', 'φαρμακο',
  'cheap', 'cheapest', 'offer', 'offers', 'for', 'buy', 'price',
]);
export const isFiller = (word: string) => FILLER.has(word);

/** True of a little, rarely on the pack: asked first, let go when nothing says it. */
const MAYBE = /^(μεγαλ(ο|οσ|η|α|εσ|ουσ|ων)|μικρ(ο|οσ|η|α|εσ|ουσ|ων)|ετοιμ(ο|οσ|η|α|εσ)|σπιτικ(ο|οσ|η|α|εσ)|χυμα|χωριατικ(ο|οσ|η|α|εσ)|κονσερβα|κονσερβεσ|ολοκληρ(ο|οσ|η|α)|συσκευασια|πακετο|κουτι|μπουκαλι|χεριων)$/;
export const isMaybe = (word: string) => MAYBE.test(word);

/** Who it is for is part of what it is: «τροφή για γάτες» must never become any pet food. */
const SOMEONE = /^(γατ|σκυλ|μωρ|παιδι|βρεφ|νεογν|ηλικιωμεν|ενηλικ|αντρ|ανδρ|γυναικ|διαβητικ|πουλι|παπαγαλ|ψαρι|νεσπρεσο|nespresso|dolce|κατσαριδ|κουνουπ|μυρμηγκ|ποντικ|μυγ|σκορ|εντομ)/;
export const isSomeone = (word: string) => SOMEONE.test(word);

/** The forms of a short word a stem cannot cover: «για τα πιάτα» is written «Πιάτων», «για τα χέρια» «Χεριών». */
export function formsOf(word: string): string[] {
  if (!/^[α-ω]{4,}$/.test(word)) return [];
  const out = word.endsWith('ια') ? ['ι', 'ιων', 'ιου'].map((e) => word.slice(0, -2) + e)
    : word.endsWith('εσ') ? ['α', 'ασ', 'ησ', 'ων'].map((e) => word.slice(0, -2) + e)
      : /[αο]$/.test(word) ? ['α', 'ο', 'ων', 'ου', 'ασ', 'ατοσ'].map((e) => word.slice(0, -1) + e)
        : [];
  return out.filter((f) => f.length >= 5 && f !== word);
}

// A whole phrase → how the packs say it. Tried on the words as typed, small words («για», «το») left
// out. Each was checked against the live names: the right side finds the thing, the left found
// nothing or something else.
const PHRASES: [RegExp, string][] = [
  [/χαπι(α|ακια)? πλυντηρι(ο|ου)( ρουχων| για ρουχα)$/, 'καψουλεσ πλυντηριου ρουχων'],
  [/χαπι(α|ακια)? (πλυντηρι(ο|ου)( πιατων)?|πιατων|πιατα)/, 'ταμπλετεσ πλυντηριου πιατων'],
  [/(αλατα|πουρι) (στο )?πλυντηρι(ο|ου)/, 'αποσκληρυντικο νερου πλυντηριου'],
  [/πανεσ (ηλικιωμενουσ|ηλικιωμενων|ηλικιωμενοι|μεγαλων|μεγαλουσ|ενηλικεσ|ενηλικουσ|ενηλικων|γεροντων)/, 'πανεσ ακρατειασ'],
  [/(κολλα|κολλεσ|χαρτι) (φουρνου|φουρνο|ψησιματοσ)/, 'λαδοκολλα'],
  [/χαρτι (τουαλετασ|τουαλετα|wc)|κωλοχαρτ[οα]|κολοχαρτ[οα]/, 'χαρτι υγειασ'],
  [/(σαπουνι|υγρο) (χερια|χεριων)|κρεμοσαπουνο (χεριων|χερια)/, 'κρεμοσαπουνο'],
  [/σφουγγαρ(ι|ια|ακι|ακια) πιατ(α|ων)/, 'σφουγγαρι κουζινασ'],
  [/μαντ[ηι]λακια (μωρου|μωρα|μωρων|μωρο)/, 'μωρομαντηλα'],
  [/ζελατιν(α|εσ) (φαγητα|φαγητου|φαγητο|τροφιμων|κουζινασ)/, 'μεμβρανη'],
  // The one word knows every way the stores write it (lib/search-rank), «τροφή γάτας» found 13 of 34.
  [/(φαγητο|φαι|τροφη|τροφεσ) (γατεσ|γατα|γατασ|γατια|γατακια)/, 'γατοτροφη'],
  [/(φαγητο|φαι|τροφη|τροφεσ) (σκυλουσ|σκυλο|σκυλοσ|σκυλου|σκυλια|σκυλακι)/, 'σκυλοτροφη'],
  [/(χωρισ|διχωσ) αλατι/, 'αναλατο'],
  [/(αναψυκτικο|αναψυκτικα|cola|κολα|κοκα κολα|coca cola|λεμοναδα|πορτοκαλαδα|γκαζοζα|ενεργειακο ποτο) (?:χωρισ|διχωσ) ζαχαρη/, '$1 zero'],
  [/αμμοσ (γατεσ|γατα|γατασ)/, 'αμμοσ γατασ'],
  [/τυρι(α)? τοστ/, 'τυρι σε φετεσ'],
  [/σοκολατα (κεικ|γλυκα|γλυκο|ζαχαροπλαστικη|ζαχαροπλαστικησ)/, 'κουβερτουρα'],
  [/καφε(σ)? (μπρικι|τουρκικοσ)/, 'ελληνικοσ καφεσ'],
  [/καφε(σ)? (καφετιερα|καφετιερασ|μηχανη)/, 'καφεσ φιλτρου'],
  [/γαλα( [α-ω]+)? καφε$/, 'γαλα$1 εβαπορε'],
  [/γαλα (μωρα|μωρου|μωρο|μωρων|μπεμπη)/, 'γαλα βρεφικησ ηλικιασ'],
  [/ετοιμ(ο|α) φαγητ(ο|α)/, 'ετοιμο γευμα'],
  [/φρεσκα φρουτα|φρουτα φρεσκα/, 'φρουτα'],
  [/φρεσκα λαχανικα|λαχανικα φρεσκα/, 'λαχανικα'],
  [/μαλακτικο μαλλι(ων|α)/, 'μαλακτικη μαλλιων'],
  [/κρεμα (μωρα|μωρου|μωρο|μωρων)/, 'βρεφικη κρεμα'],
  [/κρασι (τραπεζι|τραπεζιου)/, 'κρασι'],
  [/βουρτσακι δοντιων|βουρτσα δοντιων/, 'οδοντοβουρτσα'],
  [/χυμο(σ|ι|υσ) παιδι(α|ων)/, 'παιδικοσ χυμοσ'],
  [/(σαμπουαν) πιτυριδα/, 'σαμπουαν αντιπιτυριδικο'],
  // Persona test r11, Δέσποινα: «κάτι γλυκό για τον καφέ» brought sweetcorn and a shower gel.
  [/γλυκ(ο|α|ακι|ακια) καφε$/, 'μπισκοτα'],
  [/(ευαισθητα|ευαισθητων) (δοντια|δοντιων|ουλα)/, 'οδοντοκρεμα sensitive'],
  [/(βουλωμεν(οσ|η|ο)|βουλωσε|ξεβουλωμα) (νεροχυτησ|νεροχυτη|νεροχυτου|σωληνασ|λεκανη|τουαλετα|αποχετευση)/, 'αποφρακτικο'],
  [/λαδι (τηγανισμα|τηγανι|τηγανητα|τηγανητεσ)/, 'σπορελαιο'],
  [/(νεσκαφε|nescafe) (φραπε|frappe)/, 'nescafe classic'],
  [/(?:καφε(?:σ)? )?φραπε/, 'στιγμιαιοσ καφεσ'],
  [/κοτοπουλο χωρισ κοκ?καλ(ο|α)/, 'φιλετο κοτοπουλο'],
];

// English → Greek, for the many who shop here and do not read Greek. Only when EVERY word of the
// search is in the list: «milk» is «γάλα», «milka» and «corn flakes» stay what they are. Words Greeks
// use themselves (cookies, chips, burger, snacks, conditioner) are left alone.
const ENGLISH: Record<string, string> = {
  milk: 'γαλα', 'fresh milk': 'γαλα φρεσκο', 'almond milk': 'γαλα αμυγδαλου', 'oat milk': 'ροφημα βρωμησ', 'goat milk': 'γαλα κατσικισιο', 'evaporated milk': 'γαλα εβαπορε',
  eggs: 'αυγα', egg: 'αυγα', butter: 'βουτυρο', margarine: 'μαργαρινη', rice: 'ρυζι', bread: 'ψωμι', 'toast bread': 'ψωμι τοστ', 'sliced bread': 'ψωμι τοστ', 'sandwich bread': 'ψωμι τοστ',
  cheese: 'τυρι', 'feta cheese': 'φετα', 'yellow cheese': 'τυρι κασερι', 'grated cheese': 'τριμμενο τυρι', 'cream cheese': 'τυρι κρεμα', yogurt: 'γιαουρτι', yoghurt: 'γιαουρτι', 'greek yogurt': 'γιαουρτι στραγγιστο', 'greek yoghurt': 'γιαουρτι στραγγιστο',
  cream: 'κρεμα γαλακτοσ', 'cooking cream': 'κρεμα γαλακτοσ', 'whipping cream': 'κρεμα γαλακτοσ', 'sour cream': 'ξινη κρεμα', 'whipped cream': 'σαντιγι',
  coffee: 'καφεσ', 'greek coffee': 'ελληνικοσ καφεσ', 'instant coffee': 'στιγμιαιοσ καφεσ', 'filter coffee': 'καφεσ φιλτρου', 'coffee capsules': 'καψουλεσ καφε', tea: 'τσαι', 'green tea': 'πρασινο τσαι', chamomile: 'χαμομηλι',
  sugar: 'ζαχαρη', 'brown sugar': 'ζαχαρη καστανη', salt: 'αλατι', pepper: 'πιπερι', 'black pepper': 'πιπερι μαυρο', flour: 'αλευρι', yeast: 'μαγια', 'baking powder': 'μπεικιν παουντερ', oregano: 'ριγανη', spices: 'μπαχαρικα',
  oil: 'λαδι', 'olive oil': 'ελαιολαδο', 'sunflower oil': 'ηλιελαιο', 'corn oil': 'καλαμποκελαιο', vinegar: 'ξυδι', olives: 'ελιεσ', honey: 'μελι', jam: 'μαρμελαδα', 'peanut butter': 'φυστικοβουτυρο',
  chocolate: 'σοκολατα', 'dark chocolate': 'σοκολατα υγειασ', biscuits: 'μπισκοτα', crisps: 'πατατακια', 'potato chips': 'πατατακια', 'ice cream': 'παγωτο', nuts: 'ξηροι καρποι', almonds: 'αμυγδαλα', walnuts: 'καρυδια', peanuts: 'φυστικια', oats: 'βρωμη', oatmeal: 'βρωμη', cereal: 'δημητριακα', cereals: 'δημητριακα',
  water: 'νερο', 'sparkling water': 'ανθρακουχο νερο', 'mineral water': 'μεταλλικο νερο', juice: 'χυμοσ', 'orange juice': 'χυμοσ πορτοκαλι', 'apple juice': 'χυμοσ μηλο', beer: 'μπυρα', wine: 'κρασι', 'red wine': 'κρασι κοκκινο', 'white wine': 'κρασι λευκο', 'rose wine': 'κρασι ροζε', 'soft drink': 'αναψυκτικο', 'soft drinks': 'αναψυκτικο', soda: 'σοδα',
  pasta: 'ζυμαρικα', spaghetti: 'σπαγγετι', noodles: 'noodles', 'tomato sauce': 'σαλτσα ντοματασ', 'tomato paste': 'τοματοπολτοσ', 'pasta sauce': 'σαλτσα ζυμαρικων', tomato: 'ντοματεσ', tomatoes: 'ντοματεσ', potato: 'πατατεσ', potatoes: 'πατατεσ', onion: 'κρεμμυδια', onions: 'κρεμμυδια', garlic: 'σκορδο', cucumber: 'αγγουρια', cucumbers: 'αγγουρια', carrots: 'καροτα', lettuce: 'μαρουλι', cabbage: 'λαχανο', spinach: 'σπανακι', peppers: 'πιπεριεσ', mushrooms: 'μανιταρια', zucchini: 'κολοκυθια', eggplant: 'μελιτζανεσ', peas: 'αρακασ', corn: 'καλαμποκι',
  lemon: 'λεμονια', lemons: 'λεμονια', apple: 'μηλα', apples: 'μηλα', banana: 'μπανανεσ', bananas: 'μπανανεσ', orange: 'πορτοκαλια', oranges: 'πορτοκαλια', grapes: 'σταφυλια', strawberries: 'φραουλεσ', watermelon: 'καρπουζι', avocado: 'αβοκαντο', fruit: 'φρουτα', fruits: 'φρουτα', vegetables: 'λαχανικα', 'frozen vegetables': 'κατεψυγμενα λαχανικα', salad: 'σαλατα',
  meat: 'κρεασ', beef: 'μοσχαρι', veal: 'μοσχαρι', pork: 'χοιρινο', lamb: 'αρνι', chicken: 'κοτοπουλο', 'chicken breast': 'στηθοσ κοτοπουλο', 'chicken fillet': 'φιλετο κοτοπουλο', 'whole chicken': 'κοτοπουλο ολοκληρο', 'minced meat': 'κιμασ', 'ground beef': 'κιμασ μοσχαρισιοσ', 'minced beef': 'κιμασ μοσχαρισιοσ', ham: 'ζαμπον', turkey: 'γαλοπουλα', sausage: 'λουκανικα', sausages: 'λουκανικα',
  fish: 'ψαρια', 'frozen fish': 'κατεψυγμενα ψαρια', tuna: 'τονοσ', 'canned tuna': 'τονοσ', salmon: 'σολομοσ', shrimp: 'γαριδεσ', shrimps: 'γαριδεσ', prawns: 'γαριδεσ', squid: 'καλαμαρι', octopus: 'χταποδι', sardines: 'σαρδελεσ',
  'frozen pizza': 'πιτσα κατεψυγμενη', 'french fries': 'πατατεσ προτηγανισμενεσ', lentils: 'φακεσ', beans: 'φασολια', chickpeas: 'ρεβιθια', mustard: 'μουσταρδα', hummus: 'χουμουσ', tahini: 'ταχινι',
  'baby food': 'βρεφικη κρεμα', 'baby milk': 'γαλα βρεφικησ ηλικιασ', 'baby formula': 'γαλα βρεφικησ ηλικιασ', diapers: 'πανεσ', nappies: 'πανεσ', 'baby wipes': 'μωρομαντηλα', wipes: 'μωρομαντηλα', 'wet wipes': 'υγρα μαντηλακια',
  'cat food': 'γατοτροφη', 'dog food': 'σκυλοτροφη', 'cat litter': 'αμμοσ γατασ',
  'washing powder': 'σκονη πλυντηριου', 'laundry detergent': 'απορρυπαντικο ρουχων', detergent: 'απορρυπαντικο', 'laundry capsules': 'καψουλεσ πλυντηριου ρουχων', 'fabric softener': 'μαλακτικο ρουχων', softener: 'μαλακτικο ρουχων', bleach: 'χλωρινη', 'dish soap': 'υγρο πιατων', 'dishwashing liquid': 'υγρο πιατων', 'washing up liquid': 'υγρο πιατων', 'dishwasher tablets': 'ταμπλετεσ πλυντηριου πιατων', 'dishwasher salt': 'αλατι πλυντηριου πιατων', 'glass cleaner': 'καθαριστικο τζαμιων', 'floor cleaner': 'υγρο πατωματοσ', 'toilet cleaner': 'καθαριστικο τουαλετασ', sponge: 'σφουγγαρι κουζινασ', sponges: 'σφουγγαρι κουζινασ',
  'toilet paper': 'χαρτι υγειασ', 'kitchen roll': 'χαρτι κουζινασ', 'kitchen paper': 'χαρτι κουζινασ', 'paper towels': 'χαρτι κουζινασ', tissues: 'χαρτομαντηλα', napkins: 'χαρτοπετσετεσ', 'trash bags': 'σακουλεσ σκουπιδιων', 'garbage bags': 'σακουλεσ σκουπιδιων', 'bin bags': 'σακουλεσ σκουπιδιων', foil: 'αλουμινοχαρτο', 'aluminium foil': 'αλουμινοχαρτο', 'aluminum foil': 'αλουμινοχαρτο', 'cling film': 'μεμβρανη', 'baking paper': 'λαδοκολλα', batteries: 'μπαταριεσ', candles: 'κερια', 'light bulbs': 'λαμπεσ',
  toothpaste: 'οδοντοκρεμα', toothbrush: 'οδοντοβουρτσα', mouthwash: 'στοματικο διαλυμα', shampoo: 'σαμπουαν', 'hair conditioner': 'μαλακτικη μαλλιων', 'shower gel': 'αφρολουτρο', soap: 'σαπουνι', 'hand soap': 'κρεμοσαπουνο', 'hand cream': 'κρεμα χεριων', 'face cream': 'κρεμα προσωπου', deodorant: 'αποσμητικο', razor: 'ξυραφακια', razors: 'ξυραφακια', 'shaving foam': 'αφροσ ξυρισματοσ', sunscreen: 'αντηλιακο', 'sun cream': 'αντηλιακο', 'hair dye': 'βαφη μαλλιων', tampons: 'ταμπον', 'sanitary pads': 'σερβιετεσ', pads: 'σερβιετεσ', 'cotton buds': 'μπατονετεσ', 'adult diapers': 'πανεσ ακρατειασ',
};
const LONGEST = 3;

/** An English search in Greek, when every word of it is known: «cat food» → «γατοτροφη». Null otherwise. */
export function fromEnglish(text: string): string | null {
  if (!/^[a-z][a-z ]*$/.test(text)) return null;
  const words = text.split(' ').filter((w) => w && !FILLER.has(w) && w !== 'the' && w !== 'and' && w !== 'of');
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    let took = 0;
    for (let n = Math.min(LONGEST, words.length - i); n > 0 && !took; n--) {
      const gr = ENGLISH[words.slice(i, i + n).join(' ')];
      if (gr) { out.push(gr); took = n; }
    }
    if (!took) return null;
    i += took;
  }
  return out.length > 0 ? out.join(' ') : null;
}

const SMALL = new Set(['για', 'το', 'τα', 'τη', 'την', 'τον', 'του', 'τησ', 'των', 'τισ', 'τουσ', 'στο', 'στη', 'στην', 'στον', 'στα', 'σε', 'απο', 'ο', 'η', 'οι', 'μια', 'ενα']);

/**
 * The same search the way the packs say it, or null when it already is:
 * «χάπια για το πλυντήριο πιάτων» → «ταμπλετεσ πλυντηριου πιατων». `text`: normalized.
 */
export function asOnThePack(text: string): string | null {
  const english = fromEnglish(text);
  if (english) return english;
  const plain = text.split(' ').filter((w) => w && !SMALL.has(w) && !FILLER.has(w)).join(' ');
  for (const [said, pack] of PHRASES) {
    // Whole words only: «…χυμοι παιδια» yes, «αρχαπια» no.
    const re = new RegExp(`(^| )(?:${said.source.replace(/\$$/, '')})(?= |$)${said.source.endsWith('$') ? '$' : ''}`);
    const m = plain.match(re);
    if (!m) continue;
    const own = plain.match(said);
    const put = pack.replace('$1', own?.[1] ?? '');
    return plain.replace(re, `$1${put}`.replace('$1', m[1])).replace(/\s+/g, ' ').trim();
  }
  return null;
}
