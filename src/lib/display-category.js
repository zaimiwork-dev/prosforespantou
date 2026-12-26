import { CATEGORY_MAP } from '@/lib/constants';
import { departmentOf } from '@/lib/shelf-department';

const PERSONAL_CARE = CATEGORY_MAP.personal;
const PERSONAL_CARE_NAME_MARKERS = [
  'spf',
  'nivea sun',
  'carroten',
  'noxzema',
  'ambre solaire',
  'sunscreen',
  'sun block',
  'sun lotion',
  'after sun',
  '\u03b1\u03bd\u03c4\u03b7\u03bb\u03b9\u03b1\u03ba',
];

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function displayCategoryForProduct(productName, category) {
  const n = normalize(productName);
  if (PERSONAL_CARE && PERSONAL_CARE_NAME_MARKERS.some((marker) => n.includes(marker))) {
    return PERSONAL_CARE;
  }
  return category;
}

/**
 * The category an offer is shown and ranked under: its product's shelf, as in
 * the lists and their counts; the store's own label only without a shelf. One
 * card in eleven said another category than the list it stood in (2026-12-24).
 * @returns {string}
 */
export function offerCategory(offer) {
  const name = offer.productName || offer.product_name || offer.product?.name;
  return departmentOf(offer.product?.browseCat, offer.product?.browseSub, displayCategoryForProduct(name, offer.category));
}

/**
 * Rows from the database filed that way, for every reader after the query.
 * @template T
 * @param {T[]} offers
 * @returns {T[]}
 */
export const filed = (offers) => offers.map((o) => ({ ...o, category: offerCategory(o) }));
