import { describe, expect, it } from 'vitest';
import { appendPage } from './deal-pages';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { interleaveByCategory } from '@/lib/interleave-deals';
import { spreadFamilies } from '@/lib/deal-family';

const BRANDS = ['Μέλισσα', 'Νουνού', 'Dixan', 'Whiskas', 'Λουμίδης', 'Ariel', 'Φάγε'];
// Two pages as the server ranks them: a few departments lead, others arrive later.
const row = (i) => ({
  id: `d${i}`, productId: `p${i}`, supermarket: 'ab', discountedPrice: 1 + i / 100,
  productName: `${BRANDS[(i * 3) % 7]} είδος ${i}`,
  category: i < 24 ? ['Pets', 'Pets', 'Dairy'][i % 3] : ['Coffee', 'Pets', 'Cleaning', 'Dairy'][i % 4],
});
const page1 = Array.from({ length: 24 }, (_, i) => row(i));
const page2 = Array.from({ length: 24 }, (_, i) => row(24 + i));
const ids = (rows) => rows.map((d) => d.id);

describe('appendPage', () => {
  it('a new page leaves the cards on the screen where they are', () => {
    const first = appendPage([], page1, true);
    const both = appendPage(first, page2, true);
    expect(ids(both).slice(0, 24)).toEqual(ids(first));
    expect(new Set(ids(both)).size).toBe(48);
  });

  it('the first page is mixed as before', () => {
    expect(ids(appendPage([], page1, true))).toEqual(ids(spreadFamilies(interleaveByCategory(dedupeDeals(page1)))));
  });

  it('an explicit sort is the server’s order, untouched', () => {
    expect(ids(appendPage(appendPage([], page1, false), page2, false))).toEqual(ids([...page1, ...page2]));
  });

  it('a cheaper row of the same item takes its place instead of a second card', () => {
    const first = appendPage([], page1, true);
    const slot = first.findIndex((d) => d.id === 'd5');
    const both = appendPage(first, [{ ...row(5), id: 'cheaper', discountedPrice: 0.5 }], true);
    expect(both).toHaveLength(24);
    expect(both[slot].id).toBe('cheaper');
  });
});
