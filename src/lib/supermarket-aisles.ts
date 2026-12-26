type Shelved = {
  category?: string | null;
  productName?: string | null;
  /** The product's shelf (lib/browse-tree). */
  product?: { browseCat?: string | null; browseSub?: string | null } | null;
};

type AisleDeal = Shelved & {
  discountPercent?: number | null;
  discountedPrice?: number | null;
};

export type SupermarketAisle<T> = {
  key: string;
  label: string;
  // A CategoryIcon key, rendered as a stroke glyph by the aisle strip.
  icon: string;
  deals: T[];
};

const DEPARTMENT_ORDER = [
  'Φρούτα & Λαχανικά',
  'Κρέας & Ψάρι',
  'Γαλακτοκομικά & Είδη Ψυγείου',
  'Τυριά & Αλλαντικά',
  'Σαλάτες & Αλοιφές',
  'Αρτοποιία',
  'Κατεψυγμένα',
  'Κονσέρβες',
  'Είδη Παντοπωλείου',
  'breakfast',
  'coffee',
  'tea',
  'juice',
  'Σνακ & Γλυκά',
  'alcohol',
  'soft-drinks',
  'water',
  'drinks-other',
  'Προσωπική Φροντίδα',
  'Βρεφικά Είδη',
  'Είδη Καθαρισμού & Σπιτιού',
  'Είδη Κατοικιδίων',
  'Άλλο',
];

// `icon` is a CategoryIcon key (src/components/CategoryIcon.js), not an
// emoji: the aisle strip renders the same stroke glyphs as the rest of the
// UI. Sub-aisles with no department of their own borrow the nearest one.
const META: Record<string, { label: string; icon: string }> = {
  'Φρούτα & Λαχανικά': { label: 'Φρούτα & Λαχανικά', icon: 'Φρούτα & Λαχανικά' },
  'Κρέας & Ψάρι': { label: 'Κρέας & Ψάρι', icon: 'Κρέας & Ψάρι' },
  'Γαλακτοκομικά & Είδη Ψυγείου': { label: 'Γαλακτοκομικά & Ψυγείο', icon: 'Γαλακτοκομικά & Είδη Ψυγείου' },
  'Τυριά & Αλλαντικά': { label: 'Τυριά & Αλλαντικά', icon: 'Τυριά & Αλλαντικά' },
  'Σαλάτες & Αλοιφές': { label: 'Σαλάτες & Αλοιφές', icon: 'Σαλάτες & Αλοιφές' },
  'Αρτοποιία': { label: 'Αρτοποιία', icon: 'Αρτοποιία' },
  'Κατεψυγμένα': { label: 'Κατεψυγμένα', icon: 'Κατεψυγμένα' },
  'Κονσέρβες': { label: 'Κονσέρβες', icon: 'Κονσέρβες' },
  'Είδη Παντοπωλείου': { label: 'Είδη Παντοπωλείου', icon: 'Είδη Παντοπωλείου' },
  breakfast: { label: 'Πρωινό & Δημητριακά', icon: 'Αρτοποιία' },
  coffee: { label: 'Καφές', icon: 'Πρωινό & Ροφήματα' },
  tea: { label: 'Τσάι & Ροφήματα', icon: 'Πρωινό & Ροφήματα' },
  juice: { label: 'Χυμοί', icon: 'Πρωινό & Ροφήματα' },
  'Σνακ & Γλυκά': { label: 'Σνακ & Γλυκά', icon: 'Σνακ & Γλυκά' },
  alcohol: { label: 'Αλκοολούχα Ποτά', icon: 'Κάβα' },
  'soft-drinks': { label: 'Αναψυκτικά & Energy Drinks', icon: 'Κάβα' },
  water: { label: 'Νερά', icon: 'Κάβα' },
  'drinks-other': { label: 'Άλλα Ποτά', icon: 'Κάβα' },
  'Προσωπική Φροντίδα': { label: 'Προσωπική Φροντίδα', icon: 'Προσωπική Φροντίδα' },
  'Βρεφικά Είδη': { label: 'Βρεφικά Είδη', icon: 'Βρεφικά Είδη' },
  'Είδη Καθαρισμού & Σπιτιού': { label: 'Καθαρισμός & Σπίτι', icon: 'Είδη Καθαρισμού & Σπιτιού' },
  'Είδη Κατοικιδίων': { label: 'Είδη Κατοικιδίων', icon: 'Είδη Κατοικιδίων' },
  'Άλλο': { label: 'Άλλο', icon: 'Άλλο' },
};

const normalize = (value: string | null | undefined) =>
  (value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export type DrinkGroup = { group: string; leaf?: string };

function coffeeLeaf(name: string): string {
  if (/(espresso|nespresso|καψουλ)/.test(name)) return 'espresso';
  if (/(ελληνικ)/.test(name)) return 'greek';
  if (/(στιγμιαι|nescafe|φραπε)/.test(name)) return 'instant';
  if (/(φιλτρ|filter)/.test(name)) return 'filter';
  return 'coffee-other';
}

// The shelves of «Ποτά» as the groups of a store's page.
const DRINK_SHELF: Record<string, DrinkGroup> = {
  beer: { group: 'alcohol', leaf: 'beer' },
  wine: { group: 'alcohol', leaf: 'wine' },
  spirits: { group: 'alcohol', leaf: 'spirits' },
  water: { group: 'water' },
  soft: { group: 'soft-drinks' },
  energy: { group: 'soft-drinks' },
  juice: { group: 'juice' },
  tea: { group: 'tea' },
};

// Only for a product without a shelf. (No \b next to a Greek letter: in JavaScript it never holds there.)
function drinkByName(name: string): DrinkGroup {
  if (/(tonic|ginger (ale|beer))/.test(name)) return { group: 'soft-drinks' };
  if (/(μπυρ|μπιρ|beer|lager|pils|weiss|\bale\b|stout|μηλιτ|cider|somersby)/.test(name)) return { group: 'alcohol', leaf: 'beer' };
  if (/(κρασι|οινο|wine|σαμπαν|prosecco|αφρωδ|ρετσιν|ροζε)/.test(name)) return { group: 'alcohol', leaf: 'wine' };
  // «Τζίντζερ» is ginger, «Virgin …» has no gin.
  if (/(ουζο|τσιπουρ|βοτκ|vodka|ουισκ|whisk|τζιν(?!τζερ)|\bgin\b|ρουμι|\brum\b|λικερ|tequila|aperitif|brandy|κονιακ)/.test(name)) {
    return { group: 'alcohol', leaf: 'spirits' };
  }
  if (/(νερο|water|εμφιαλωμεν|μεταλλικο|επιτραπεζιο)/.test(name)) return { group: 'water' };
  if (/(αναψυκ|cola|coca|pepsi|fanta|sprite|σοδα|soda|λεμοναδ|πορτοκαλαδ|γκαζοζ|energy drink|red bull|monster|powerade|schweppes)/.test(name)) {
    return { group: 'soft-drinks' };
  }
  return { group: 'drinks-other' };
}

function breakfastByName(name: string): DrinkGroup {
  if (/(καφε|coffee|nescafe|espresso|nespresso|καπουτσιν|φραπε)/.test(name)) return { group: 'coffee', leaf: coffeeLeaf(name) };
  if (/(χυμο|νεκταρ|φρουτοποτο)/.test(name)) return { group: 'juice' };
  if (/(τσαι|tea\b|κακαο|cacao|ροφημα)/.test(name)) return { group: 'tea' };
  return { group: 'breakfast' };
}

/**
 * Where «Κάβα» and «Πρωινό & Ροφήματα» split on a store's page; null for any
 * other department. The product's shelf decides, as in every other list. Read
 * from the name, every juice, «Heineken» and «Αγιωργίτικο Ερυθρό» stood under
 * «Άλλα Ποτά», and cereal with cocoa with the tea (2026-12-25).
 */
export function drinkOrBreakfast(deal: Shelved): DrinkGroup | null {
  if (deal.category !== 'Κάβα' && deal.category !== 'Πρωινό & Ροφήματα') return null;
  const name = normalize(deal.productName);
  const { browseCat, browseSub } = deal.product ?? {};
  if (browseCat === 'drinks') {
    if (browseSub === 'coffee') return { group: 'coffee', leaf: coffeeLeaf(name) };
    if (browseSub && DRINK_SHELF[browseSub]) return DRINK_SHELF[browseSub];
  } else if (browseCat) return { group: 'breakfast' }; // spreads, cereal and bars (lib/shelf-department)
  return deal.category === 'Κάβα' ? drinkByName(name) : breakfastByName(name);
}

export function supermarketAisleKey(deal: AisleDeal): string {
  const category = deal.category || 'Άλλο';
  return drinkOrBreakfast(deal)?.group ?? (META[category] ? category : 'Άλλο');
}

export function groupSupermarketDealsByAisle<T extends AisleDeal>(deals: T[]): SupermarketAisle<T>[] {
  const groups = new Map<string, T[]>();
  for (const deal of deals) {
    const key = supermarketAisleKey(deal);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(deal);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => {
      const ai = DEPARTMENT_ORDER.indexOf(a);
      const bi = DEPARTMENT_ORDER.indexOf(b);
      return (ai === -1 ? Number.MAX_SAFE_INTEGER : ai)
        - (bi === -1 ? Number.MAX_SAFE_INTEGER : bi);
    })
    .map(([key, aisleDeals]) => ({
      key,
      label: META[key]?.label || key,
      icon: META[key]?.icon || 'Άλλο',
      // Graspable order inside each aisle: biggest provable discount first,
      // cheapest first among equals — the incoming hotScore order carries
      // ranking jitter that reads as random on a shelf.
      deals: [...aisleDeals].sort((a, b) =>
        ((b.discountPercent ?? 0) - (a.discountPercent ?? 0))
        || ((a.discountedPrice ?? 0) - (b.discountedPrice ?? 0))),
    }));
}
