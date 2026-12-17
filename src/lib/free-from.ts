// «Χωρίς λακτόζη / γλουτένη» as a real difference (2026-12-17). Stores add the
// words to foods that are free of it anyway (chocolate, plant drinks,
// mayonnaise, cured meat), so a free-from word on one side only is a
// different product ONLY on foods brands sell both ways — the AI judge's rule
// (src/scripts/comparison-judge-rules.md). Used by the daily data check and the
// mapping audit.
import { lacksAskedFreeFrom, normalizeSearchText } from './search-rank.ts';

const BOTH_WAYS = /γαλα|γιαουρτ|τυρι|κρεμα γαλακτ|βουτυρ|ζυμαρικ|μακαρον|σπαγγετ|πεν(ν)?ε|κριθαρακ|λαζαν|ψωμ|τοστ|φρυγαν|παξιμαδ|μπισκοτ|κρακερ|αλευρ|δημητριακ|κορν ?φλεικσ|πανε|πανερισμ|κροκετ|ψαροκροκετ|σνιτσελ|nuggets/;
const FREE_ANYWAY = /φυτικ|αμυγδαλ|σογια|βρωμησ|καρυδ|ρυζιου|plant|vegan|σοκολατα/;

/** Is this a food sold both with and without lactose / gluten? */
export function soldBothWays(name: string | null | undefined): boolean {
  const t = normalizeSearchText(name ?? '');
  return BOTH_WAYS.test(t) && !FREE_ANYWAY.test(t);
}

/** One name is lactose-/gluten-free and the other is not, on a food where that matters. */
export function freeFromConflict(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || !(soldBothWays(a) || soldBothWays(b))) return false;
  return lacksAskedFreeFrom(a, normalizeSearchText(b)) || lacksAskedFreeFrom(b, normalizeSearchText(a));
}
