// One catalogue product as the app's «Όλα τα προϊόντα» list shows it (GET
// /api/v1/products, owner 2026-12-02: «the whole catalog exists so that people
// can check the items they want even if they are not on a sale, and they can
// get notifications … and of course for price comparison»). Tapping a row
// opens the store item (GET /api/v1/items/:chain/:code): prices at each store
// and «Ειδοποίησέ με».
//
// The price is the one the website's catalogue tile shows (components/
// ProductCard): the current offer, else the last regular price with the date
// we saw it. API v1: fields are only ever added.
import { shownSize, storedSize } from '../pack-info.ts';
import { brandKey, tidyLabel, withoutMakerNote } from '../product-list.ts';
import { resolveImage } from './deal-card.ts';
import { isPaidAtTheTill, isPriceForAll } from '../offer-kinds.ts';
import { properWords } from '../proper-words.ts';
export type ProductRow = {
  productId: string;
  name: string;
  brand: string | null;
  unitInfo: string | null;
  imageUrl: string | null;
  // The store item the row opens.
  item: { chain: string; code: string };
  price: null | {
    value: number;
    chain: string;
    kind: 'offer' | 'shelf';
    // offer only: the offer to open, and its was-price when the store printed one.
    offerId: string | null;
    originalPrice: number | null;
    // shelf only: when we saw this regular price.
    recordedAt: string | null;
  };
  // Searches only: a full match for the words typed, not one that was also
  // found (added 2026-12-31; absent for a branch and on an older server).
  strong?: boolean;
  // Not on offer at the store above, but the same product is at this one (added 2027-01-01).
  elsewhere?: { value: number; chain: string; offerId: string };
};

type CatalogLike = {
  id: string;
  name: string;
  brand: string | null;
  unitInfo: string | null;
  imageUrl: string | null;
  offer: null | {
    id: string;
    supermarket: string | null;
    discountedPrice: number;
    originalPrice: number | null;
    productName: string;
    imageUrl: string | null;
    offerType?: string | null;
  };
  shelf: null | { price: number; recordedAt: string; supermarket: string };
  item: null | { chain: string; code: string };
  strong?: boolean;
  elsewhere?: { price: number; supermarket: string; offerId: string };
};

const clean = (s: string | null) => {
  const t = (s ?? '').trim();
  return t && t !== '-' && t !== '—' ? t : null;
};

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

// The grey line under the name: no brand the name already starts with or
// contains («ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ ΒΟΥΝΟΥ Τυρί Φέτα» + «ΜΙΚΡΕΣ ΦΑΡΜΕΣ ΤΟΥ Β…»), and
// no store-written price per kilo («12.40€/κιλ» — our own unit prices are
// formatted «12,40 €/κιλό»; a stale copy of theirs would contradict them).
function metaFor(name: string, brand: string | null, unitInfo: string | null) {
  // «NO BRAND», «MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ»: the stores' bookkeeping, not a maker.
  const b = brandKey(clean(brand)) ? tidyLabel(brand!) : null;
  return {
    brand: b && !fold(name).includes(fold(b)) ? b : null,
    // The name above it says its own size already; this line never contradicts it.
    unitInfo: storedSize(unitInfo) && shownSize(name, unitInfo),
  };
}

// null for a product with no store item: nothing to open.
export function toProductRow(p: CatalogLike): ProductRow | null {
  if (!p.item) return null;
  const o = p.offer;
  // A points offer's price is the regular one (deal-card `points`): show it as such.
  // Under a price not everyone pays (Lidl Plus, «Μόνο online») the regular one is the crossed-out price.
  const offerPrice = o && o.supermarket && isPriceForAll(o.offerType)
    ? { value: o.discountedPrice, chain: o.supermarket, kind: 'offer' as const, offerId: o.id, originalPrice: o.originalPrice && o.originalPrice > o.discountedPrice ? o.originalPrice : null, recordedAt: null }
    : null;
  const shelfPrice = offerPrice ? null
    : p.shelf ? { value: p.shelf.price, chain: p.shelf.supermarket, kind: 'shelf' as const, offerId: null, originalPrice: null, recordedAt: p.shelf.recordedAt }
    // points offer: its price IS today's regular price
    : o && o.supermarket && (isPaidAtTheTill(o.offerType) || o.originalPrice) ? { value: isPaidAtTheTill(o.offerType) ? o.discountedPrice : o.originalPrice!, chain: o.supermarket, kind: 'shelf' as const, offerId: null, originalPrice: null, recordedAt: null }
    : null;
  const name = properWords(withoutMakerNote(o?.productName || p.name));
  return {
    productId: p.id,
    name,
    ...metaFor(name, p.brand, p.unitInfo),
    imageUrl: resolveImage({ imageUrl: o?.imageUrl ?? null, product: { imageUrl: p.imageUrl } }),
    item: p.item,
    price: offerPrice ?? shelfPrice,
    ...(p.elsewhere && !offerPrice ? { elsewhere: { value: p.elsewhere.price, chain: p.elsewhere.supermarket, offerId: p.elsewhere.offerId } } : {}),
    ...(p.strong === undefined ? {} : { strong: p.strong }),
  };
}
