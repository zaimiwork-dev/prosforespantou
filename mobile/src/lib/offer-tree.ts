// Προσφορές by the «Όλα τα προϊόντα» tree (owner 2026-12-16: «we need the
// categories and sub categories on the προσφορές as well»). Links from Αρχική
// and Αναζήτηση still name an old aisle (a department, ?category=…); here it
// becomes its tree group. Two aisles have no one group («Πρωινό & Ροφήματα» is
// coffee AND cereal; «Άλλο» is everything else): they keep the old filter.
import type { BrowseBranch, OfferTreeNode } from './api';

const DEPT_TO_PLACE: Record<string, BrowseBranch> = {
  'Φρούτα & Λαχανικά': { cat: 'fresh' },
  'Κρέας & Ψάρι': { cat: 'meat' },
  'Γαλακτοκομικά & Είδη Ψυγείου': { cat: 'dairy' },
  'Τυριά & Αλλαντικά': { cat: 'cheese' },
  'Σαλάτες & Αλοιφές': { cat: 'cheese', sub: 'dips' },
  'Κονσέρβες': { cat: 'canned' },
  'Αρτοποιία': { cat: 'bakery' },
  'Κατεψυγμένα': { cat: 'frozen' },
  'Είδη Παντοπωλείου': { cat: 'cooking' },
  'Σνακ & Γλυκά': { cat: 'snacks' },
  'Κάβα': { cat: 'drinks' },
  'Προσωπική Φροντίδα': { cat: 'care' },
  'Βρεφικά Είδη': { cat: 'baby' },
  'Είδη Καθαρισμού & Σπιτιού': { cat: 'home' },
  'Είδη Κατοικιδίων': { cat: 'pets' },
};

export function placeForDept(dept?: string | null): BrowseBranch | null {
  return (dept && DEPT_TO_PLACE[dept]) || null;
}

/**
 * How many offers an aisle's tile opens: the count of the tree branch it leads
 * to. The department's own count differs (tile 194, list 116 — tester
 * 2026-12-22). null when the aisle has no branch or the tree is not here.
 */
export function placeOffers(tree: OfferTreeNode[] | null | undefined, dept: string): number | null {
  const p = placeForDept(dept);
  if (!p || !tree) return null;
  const { group, sub } = nodesFor(tree, p);
  const node = p.sub ? sub : group;
  return node ? node.offers : 0;
}

const ID = /^[a-z]{2,20}$/;

/** A branch from link parameters (?cat=&sub=&leaf=), or null when malformed. */
export function placeFromParams(cat?: string, sub?: string, leaf?: string): BrowseBranch | null {
  if (!cat || !ID.test(cat)) return null;
  if (sub && !ID.test(sub)) return { cat };
  if (leaf && (!sub || !ID.test(leaf))) return { cat, sub };
  return { cat, ...(sub ? { sub } : {}), ...(leaf ? { leaf } : {}) };
}

export const placeKey = (p: BrowseBranch | null) => (p ? [p.cat, p.sub ?? '', p.leaf ?? ''].join('/') : '');

/** The tree nodes a branch names (each null when the tree lacks it). */
export function nodesFor(tree: OfferTreeNode[] | null, p: BrowseBranch | null) {
  const group = p ? tree?.find((g) => g.id === p.cat) ?? null : null;
  const sub = p?.sub ? group?.subs?.find((s) => s.id === p.sub) ?? null : null;
  const leaf = p?.leaf ? sub?.subs?.find((l) => l.id === p.leaf) ?? null : null;
  return { group, sub, leaf };
}
