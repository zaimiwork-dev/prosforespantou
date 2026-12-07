// «Παρόμοιες» under a lactose-free product: lactose-free first, then plant
// milks, then the rest (owner 2026-12-07, after a persona whose son is lactose
// intolerant saw regular milk first under ΔΕΛΤΑ χωρίς λακτόζη). Pure.

const fold = (s: string) => s.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');

// [χx]: some stores type «Xωρίς» with a Latin X.
const LACTOSE_FREE = /[χx]ωρισ\s+λακτοζη|lactose[\s-]?free|lacto[\s-]?free|χ\/λακτοζ|ελευθερο\s+λακτοζ|0%\s*λακτοζ/;
// «Γάλα» as a word — not «γαλακτοκομικά», «γαλακτοφόρος».
const MILK = /(^|[^α-ωa-z])γαλα([^α-ωa-z]|$)|(^|[^a-z])milk/;
const PLANT = /ροφημα\s+(απο\s+)?(βρωμ|αμυγδαλ|σογι|ρυζι|καρυδ|φουντουκ|κασιου|μπιζελ)|φυτικο\s+ροφημα|(oat|almond|soy|soya|rice|coconut|hazelnut)\s*(drink|milk)|alpro|oatly/;

export const isLactoseFree = (name: string | null | undefined) => !!name && LACTOSE_FREE.test(fold(name));
export const isPlantDrink = (name: string | null | undefined) => !!name && PLANT.test(fold(name));
const isMilk = (name: string) => MILK.test(fold(name));

/**
 * Sort tier for a candidate under `source` (lower first). 0 for everything
 * when the source is not lactose-free — the usual likeness order stands.
 */
export function dietTier(source: string, candidate: string): number {
  if (!isLactoseFree(source)) return 0;
  const milk = isMilk(source);
  const lf = isLactoseFree(candidate);
  if (lf && (!milk || isMilk(candidate))) return 0;
  if (milk && isPlantDrink(candidate)) return 1;
  if (lf) return 2;
  return 3;
}

/** Whether plant drinks from other aisles belong under this product. */
export const wantsPlantDrinks = (source: string) => isLactoseFree(source) && isMilk(source);
