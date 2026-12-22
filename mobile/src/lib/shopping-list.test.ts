// vi.mock calls are hoisted by vitest; the imports below them are intentional.
/* eslint-disable import/first */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => {
  const mem = new Map<string, string>();
  return {
    default: {
      getItem: async (k: string) => mem.get(k) ?? null,
      setItem: async (k: string, v: string) => void mem.set(k, v),
      removeItem: async (k: string) => void mem.delete(k),
    },
  };
});
vi.mock('./analytics', () => ({ track: () => {} }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { addNote, addToList, buildShareText, groupByChain, isExpired, listName, putBack, removeFromList, replaceNoteWithOffer, type ListItem } from './shopping-list';

const item = (o: Partial<ListItem>): ListItem => ({
  id: 'x', productId: null, name: 'Γάλα', chain: 'ab', price: 2, imageUrl: null,
  validUntil: '2999-01-01T00:00:00Z', datesFromSource: true, quantity: 1, checked: false, ...o,
});
const NOW = Date.parse('2026-11-11T12:00:00Z');

describe('isExpired', () => {
  it('only counts dates the chain published', () => {
    expect(isExpired({ validUntil: '2026-11-01T00:00:00Z', datesFromSource: true }, NOW)).toBe(true);
    expect(isExpired({ validUntil: '2026-11-01T00:00:00Z', datesFromSource: false }, NOW)).toBe(false);
    expect(isExpired({ validUntil: '2026-12-01T00:00:00Z', datesFromSource: true }, NOW)).toBe(false);
    expect(isExpired({ validUntil: 'garbage', datesFromSource: true }, NOW)).toBe(false);
  });
});

describe('groupByChain', () => {
  it('groups, sums with quantity and sorts the biggest subtotal first', () => {
    const { groups, total } = groupByChain(
      [item({ id: '1', chain: 'ab', price: 2, quantity: 2 }), item({ id: '2', chain: 'lidl', price: 10 }), item({ id: '3', chain: 'ab', price: 1 })],
      NOW,
    );
    expect(groups.map((g) => g.chain)).toEqual(['lidl', 'ab']);
    expect(groups[1].subtotal).toBe(5);
    expect(total).toBe(15);
  });
  it('lists an expired offer but does not count it', () => {
    const { groups, total } = groupByChain([item({ validUntil: '2026-11-01T00:00:00Z', price: 9 })], NOW);
    expect(groups[0].items).toHaveLength(1);
    expect(total).toBe(0);
  });
});

describe('buildShareText', () => {
  it('writes the website layout with the chain name and the total', () => {
    const text = buildShareText([item({ quantity: 2, price: 1.5 })], () => 'ΑΒ Βασιλόπουλος');
    // Greek format, no-break space before € (as on the website)
    expect(text).toContain('• 2x Γάλα (ΑΒ Βασιλόπουλος) - 3,00 €');
    expect(text).toContain('Σύνολο: 3,00 €');
    expect(text.startsWith('ΠΡΟΣΦΟΡΕΣ ΠΑΝΤΟΥ')).toBe(true);
  });
  it('is empty when everything has expired', () => {
    expect(buildShareText([item({ validUntil: '2000-01-01T00:00:00Z' })], () => 'x')).toBe('');
  });
});

describe('written lines («ψωμί», persona test 2026-12-02)', () => {
  const note = item({ id: 'note:1', name: 'ψωμί', chain: null, price: 0, note: true });
  it('are never grouped or totalled', () => {
    const { groups, total } = groupByChain([item({ id: 'a', price: 2, quantity: 2 }), note]);
    expect(groups).toHaveLength(1);
    expect(total).toBe(4);
  });
  it('travel in the shared text, without a price', () => {
    const text = buildShareText([item({ id: 'a', price: 2 }), note], () => 'ΑΒ');
    expect(text).toContain('Ακόμα:\n• ψωμί');
    expect(buildShareText([note], () => 'ΑΒ')).toContain('• ψωμί');
    expect(buildShareText([note], () => 'ΑΒ')).not.toContain('Σύνολο');
  });
});

describe('listName', () => {
  it('says the size once', () => {
    expect(listName({ name: 'ΝΟΥΝΟΥ Στραγγιστό 5% 1kg', title: 'ΝΟΥΝΟΥ Στραγγιστό 5%', size: '1kg' })).toBe('ΝΟΥΝΟΥ Στραγγιστό 5% 1kg');
    expect(listName({ name: 'Γάλα 1 lt', title: 'Γάλα 1 lt', size: '1lt' })).toBe('Γάλα 1 lt');
    expect(listName({ name: 'Μπανάνες', title: '', size: null })).toBe('Μπανάνες');
  });
});

describe('putBack («Αναίρεση»)', () => {
  it('returns a removed line to its place, once', async () => {
    const saved = async () => JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]') as ListItem[];
    await addNote('πρώτο'); await new Promise((r) => setTimeout(r, 3));
    await addNote('δεύτερο'); await new Promise((r) => setTimeout(r, 3));
    await addNote('τρίτο');
    const before = await saved();
    const at = before.findIndex((i) => i.name === 'δεύτερο');
    await removeFromList(before[at].id);
    expect((await saved()).some((i) => i.name === 'δεύτερο')).toBe(false);
    await putBack(before[at], at);
    await putBack(before[at], at);
    expect((await saved()).map((i) => i.name)).toEqual(before.map((i) => i.name));
    for (const i of await saved()) await removeFromList(i.id);
  });
});

describe('replaceNoteWithOffer («Διάλεξε προϊόν», owner 2026-12-09)', () => {
  const saved = async (): Promise<ListItem[]> => JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]');
  const offer = (id: string, price: number) => ({
    id, productId: 'p' + id, name: 'Γάλα ΔΕΛΤΑ 1lt', title: '', chain: 'ab', price, imageUrl: null,
    validUntil: '2999-01-01T00:00:00Z', datesFromSource: true,
  });

  it('turns the typed line into the picked offer, keeping its quantity and tick', async () => {
    await addNote('γάλα');
    const note = (await saved()).find((i) => i.note)!;
    await replaceNoteWithOffer(note.id, offer('o1', 1.29));
    const items = await saved();
    expect(items.some((i) => i.id === note.id)).toBe(false);
    expect(items.find((i) => i.id === 'o1')).toMatchObject({ price: 1.29, quantity: 1, checked: false, chain: 'ab' });
    expect(groupByChain(items).total).toBeCloseTo(1.29);
  });

  it('adds to an offer that is already on the list instead of listing it twice', async () => {
    await addToList(offer('o2', 2));
    await addNote('κάτι');
    const note = (await saved()).find((i) => i.note && i.name === 'κάτι')!;
    await replaceNoteWithOffer(note.id, offer('o2', 2));
    const items = await saved();
    expect(items.filter((i) => i.id === 'o2')).toHaveLength(1);
    expect(items.find((i) => i.id === 'o2')!.quantity).toBe(2);
    expect(items.some((i) => i.id === note.id)).toBe(false);
  });
});
