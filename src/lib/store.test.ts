import { afterEach, describe, expect, it, vi } from 'vitest';
import { useShoppingListStore } from './store';

afterEach(() => { vi.unstubAllGlobals(); useShoppingListStore.setState({ items: [] }); });

describe('getShareText', () => {
  it('names the pack the price buys, and who pays that price', () => {
    vi.stubGlobal('window', { location: { origin: 'https://x' } });
    const { addItem, getShareText } = useShoppingListStore.getState();
    // The offer is a 12-pack; its catalogue record is the single can.
    const beer = { id: 'o1', supermarket: 'ab', productName: 'Μπύρα Άλφα 9+3 Δώρο 330ml', discountedPrice: 8.4, product: { name: 'Μπύρα Άλφα 330ml' } };
    addItem(beer);
    addItem(beer);
    addItem({ id: 'o2', supermarket: 'lidl', productName: 'Μπανάνες', description: 'Με Lidl Plus', discountedPrice: 0.99 });
    const lines = getShareText().replace(/\u00a0/g, ' ').split('\n').filter((l) => l.startsWith('•'));
    expect(lines[0]).toMatch(/^• 2x Μπύρα Άλφα 9\+3 Δώρο 330ml \(.+\) - 16,80 €$/);
    expect(lines[1]).toMatch(/^• 1x Μπανάνες \(με Lidl Plus\) \(.+\) - 0,99 €$/);
  });

  it('an ended offer has no price and is not in the sum', () => {
    vi.stubGlobal('window', { location: { origin: 'https://x' } });
    const { addItem, getShareText } = useShoppingListStore.getState();
    addItem({ id: 'o1', supermarket: 'ab', productName: 'Γάλα', discountedPrice: 1.2 });
    addItem({ id: 'o2', supermarket: 'ab', productName: 'Φέτα', discountedPrice: 5 });
    const text = getShareText({ o2: { price: 5, live: false } }).replace(/\u00a0/g, ' ');
    expect(text).toMatch(/• 1x Φέτα \(.+\) - έληξε/);
    expect(text).toContain('Σύνολο: 1,20 €');
  });

  it('says the price of today, not of the day it was added', () => {
    vi.stubGlobal('window', { location: { origin: 'https://x' } });
    const { addItem, getShareText } = useShoppingListStore.getState();
    addItem({ id: 'o1', supermarket: 'ab', productName: 'Γάλα', discountedPrice: 1.99 });
    addItem({ id: 'o1' });
    const text = getShareText({ o1: { price: 2.49, live: true } }).replace(/\u00a0/g, ' ');
    expect(text).toMatch(/• 2x Γάλα \(.+\) - 4,98 €/);
    expect(text).toContain('Σύνολο: 4,98 €');
  });
});
