// Where the other supermarkets keep things (2026-12-24): what a leaflet without aisles
// asks to find a shelf for its items (lib/dm-shelves decides). Shared by the leaflets
// of Discount Markt and Lidl.
import { categorizeForChain } from '../../lib/categories.ts';
import { departmentOf } from '../../lib/shelf-department.ts';
import { shelfAisle } from '../../lib/shelf-aisles.ts';
import { NO_SHELF, shelfId } from './dm-shelves.mjs';
import { withDbRetry } from './ingest-offers.mjs';
import { similarDepartments } from './similar-department.mjs';

/** What each other store sells (chain null: every store), by the app's shelf. Not what we placed ourselves: Discount Markt's items and the ones only a leaflet has (codes «abl-…», «msp-…», «gxp-…», «leaflet-…»). */
export async function similarShelves(prisma, chain) {
  const shop = await withDbRetry('where the other stores keep things', () => prisma.$queryRaw`
    SELECT DISTINCT coalesce(m.item_name, p.name) AS name, p.browse_cat AS cat, p.browse_sub AS sub
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.aisle IS NOT NULL AND m.supermarket NOT IN (${chain ?? ''}, 'discountmarkt')
      AND m.chain_itemcode !~ '^(abl|msp|gxp|leaflet)-' AND p.merged_into IS NULL`);
  return similarDepartments(shop.map((s) => ({ name: s.name, department: shelfId(s) })));
}

const NOT_FOOD = ['Προσωπική Φροντίδα', 'Βρεφικά Είδη', 'Είδη Καθαρισμού & Σπιτιού', 'Είδη Κατοικιδίων'];
/** Writes a found shelf into an item: `aisle` in our own words for it, `category` its department. shelf: a shelf id, NO_SHELF, or null when nobody knows. */
export function standOn(chain, item, shelf) {
  const label = categorizeForChain(chain, item.name).dept;
  const [cat, sub] = shelf && shelf !== NO_SHELF ? shelf.split('/') : [];
  item.aisle = shelf && shelfAisle(cat ? { cat, sub } : null, chain);
  // «Φρυγανιέρα» is a toaster: without a shelf its name alone puts it on no food list.
  item.category = cat ? departmentOf(cat, sub, label) : shelf && !NOT_FOOD.includes(label) ? shelfAisle(null) : label;
}
