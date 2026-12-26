// The aisle Lidl's own site gives a product («Κατεψυγμένα τρόφιμα > Πίτσα & Σνακ TK»), for
// lib/shelf-aisles. A machine files them there: of 631 products on 2026-12-24 about 16 stood
// wrong (a beer with the pork, a wine with the detergents). So two of its marks must agree,
// the aisle and what kind of thing it is, and lib/shelf-aisles only half listens (SOFT_STORES).
//
// Pure.

const LEVELS_THAT_SAY_NOTHING = /^(Κόσμοι της ανάγκης|Τρόφιμα και τρόφιμα κοντά σε τρόφιμα)$/;
const FOOD = /^(Αποθέματα τροφίμων|Αρτοποιείο|Γλυκά & Σνακ|Έτοιμα γεύματα|Καφές|Κατεψυγμένα|Κρασί|Κρέας|Λάδια|Μούσλι|Ποτά|Τυριά|Φρούτα|Ψάρια)/;
const HOUSE = /^(Προϋπολογισμός|Προϊόντα φαρμακείου|Προϊόντα για κατοικίδια|Κουζίνα & νοικοκυριό > (Πλύσιμο|Οικιακός))/;
const PLANTS = 'Λουλούδια & φυτά';

/** p: a product of the site's search API. Null when it says nothing we may trust. */
export function lidlAisle(p) {
  const kind = p?.keyfacts?.analyticsCategory ?? p?.category;
  const path = String(p?.keyfacts?.wonCategoryPrimary ?? '').split('/')
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((s) => s && !LEVELS_THAT_SAY_NOTHING.test(s))
    .join(' > ');
  if (!path) return null;
  if (kind === 'P+F' || path.startsWith(PLANTS)) return kind === 'Food' || kind === 'F+V' ? null : PLANTS;
  if (kind === 'NonFood') return FOOD.test(path) ? null : path;
  return FOOD.test(path) || HOUSE.test(path) ? path : null;
}
