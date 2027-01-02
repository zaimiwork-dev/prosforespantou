import { describe, expect, it } from 'vitest';
import { readWatch, watchFields, watchWords } from './watch-link';

const read = (fields: Record<string, string>) => readWatch((f) => fields[f]);
const WATCH = { chain: 'ab', code: '12 3/4&x=1', onOffer: true, onDrop: false, targetPrice: 1.99 };

describe('what the confirmation link carries', () => {
  it('comes back as it was asked, also through the address of a page', () => {
    for (const watch of [WATCH, { ...WATCH, targetPrice: null }, { ...WATCH, onOffer: false, onDrop: true }, { ...WATCH, onOffer: false }]) {
      expect(read(Object.fromEntries(new URLSearchParams(watchFields(watch))))).toEqual(watch);
    }
  });

  it('a link without a product, or a broken one, is no alert', () => {
    const good = watchFields(WATCH);
    for (const bad of [{}, { ...good, chain: 'AB!' }, { ...good, code: '' }, { ...good, code: 'x'.repeat(65) }, { ...good, price: 'x' }, { ...good, price: '-1' }, { chain: 'ab', code: '1', when: '' }]) {
      expect(read(bad)).toBeNull();
    }
    expect(readWatch(() => ['ab', 'lidl'])).toBeNull();
  });

  it('says it in the words of the form', () => {
    expect(watchWords({ ...WATCH, onDrop: true })).toBe('όταν μπει σε προσφορά, όταν πέσει η τιμή, όταν φτάσει 1,99\u00a0€');
  });
});
