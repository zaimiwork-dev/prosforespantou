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
import { addNote, addToList, amountOf, buildShareText, endsSoon, groupByChain, isByKilo, isExpired, listedQuantity, listName, putBack, putBackAll, removeChecked, removeFromList, replaceNoteWithOffer, replaceNoteWithShelf, shelfRef, toggleChecked, withPriceNow, type ListItem } from './shopping-list';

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

describe('sold by weight', () => {
  it('is known by the store\'s own «Το κιλό», and counted in kilos', () => {
    expect(isByKilo({ name: listName({ name: 'Κιμάς βόειος XXL', title: 'Κιμάς βόειος XXL', size: 'Το κιλό' }) })).toBe(true);
    expect(isByKilo({ name: 'Ρύζι 1 κιλό' })).toBe(false);
    expect(isByKilo({ name: 'κιμάς το κιλό', note: true })).toBe(false);
    expect([amountOf(1, true), amountOf(2, true), amountOf(1, false), amountOf(3, false)]).toEqual(['1 κιλό', '2 κιλά', '1 τεμάχιο', '3 τεμάχια']);
  });
});

describe('a typed line that becomes a product at its regular price', () => {
  it('keeps its count and tick, and can be asked for by store and code', async () => {
    await addNote('κιμάς κοτόπουλο');
    const read = async () => JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]') as ListItem[];
    const note = (await read()).find((i) => i.name === 'κιμάς κοτόπουλο')!;
    await replaceNoteWithShelf(note.id, { chain: 'ab', code: '71', name: 'Κιμάς Κοτόπουλου 700g', price: 5.76, imageUrl: null, productId: 'p' }, 2);
    const now = await read();
    expect(now.some((i) => i.id === note.id)).toBe(false);
    expect(now.find((i) => i.id === 'shelf:ab:71')).toMatchObject({ price: 5.76, quantity: 2, chain: 'ab' });
    expect(shelfRef('shelf:ab:71')).toEqual({ chain: 'ab', code: '71' });
    expect(shelfRef(note.id)).toBeNull();
    await removeFromList('shelf:ab:71');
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

describe('withPriceNow', () => {
  const now = (price: number, live: boolean) => ({ chain: 'ab', price, live, elsewhere: [] });

  it('counts the price of today, not of the day it was added', () => {
    const milk = withPriceNow(item({ price: 1.99, quantity: 2 }), now(2.49, true));
    expect(groupByChain([milk], NOW).total).toBeCloseTo(4.98);
    expect(buildShareText([milk], () => 'ΑΒ')).toContain('Σύνολο: 4,98');
  });

  it('an offer the store took back early has ended; one it kept longer has not', () => {
    const gone = withPriceNow(item({ price: 2 }), now(2, false));
    expect([isExpired(gone, NOW), groupByChain([gone], NOW).total]).toEqual([true, 0]);
    const longer = withPriceNow(item({ validUntil: '2026-11-01T00:00:00Z' }), now(2, true));
    expect(isExpired(longer, NOW)).toBe(false);
  });

  it('without an answer the line stays as it was added', () => {
    const milk = item({ price: 1.99 });
    expect(withPriceNow(milk, undefined)).toBe(milk);
  });

  it('«Αναίρεση» does not save the answer: tomorrow the offer may be running again', async () => {
    await putBack(withPriceNow(item({ id: 'back' }), { ...now(2, false), until: '2026-11-15T21:59:59Z' }), 0);
    const saved = JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]');
    expect(saved.find((i: ListItem) => i.id === 'back')).not.toHaveProperty('ended');
    expect(saved.find((i: ListItem) => i.id === 'back')).not.toHaveProperty('until');
    await removeFromList('back');
  });
});

describe('endsSoon', () => {
  const noon = Date.parse('2027-01-01T10:00:00Z');
  const on = (until?: string, live = true) => withPriceNow(item({ validUntil: '2027-01-01T21:59:59Z' }), { chain: 'ab', price: 2, live, elsewhere: [], ...(until ? { until } : {}) });

  it('says today and tomorrow by the day in Athens, nothing later', () => {
    expect(endsSoon(on('2027-01-01T21:59:59Z'), noon)).toBe('Λήγει σήμερα');
    expect(endsSoon(on('2027-01-02T21:59:59Z'), noon)).toBe('Λήγει αύριο');
    expect(endsSoon(on('2027-01-03T21:59:59Z'), noon)).toBeNull();
  });
  it('says nothing by the date saved on the phone: the store may have kept the offer longer', () => {
    expect(endsSoon(item({ validUntil: '2027-01-01T21:59:59Z' }), noon)).toBeNull();
    expect(endsSoon(on(), noon)).toBeNull();
  });
  it('says nothing about an offer that is over', () => {
    expect(endsSoon(on('2027-01-01T21:59:59Z', false), noon)).toBeNull();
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

  it('says what the price asks for last, and not that the e-shop has none left', () => {
    const salad = { name: 'Φρεσκούλης Ιταλική 425g', title: 'Φρεσκούλης Ιταλική' };
    expect(listName({ ...salad, size: 'Εξαντλημένο online · 425g', condition: 'Εξαντλημένο online' })).toBe('Φρεσκούλης Ιταλική 425g');
    expect(listName({ ...salad, size: 'Με Lidl Plus · 425g', condition: 'Με Lidl Plus' })).toBe('Φρεσκούλης Ιταλική 425g (με Lidl Plus)');
    expect(listName({ ...salad, size: 'Με ΑΒ Plus, εξαντλημένο online', condition: 'Με ΑΒ Plus, εξαντλημένο online' })).toBe('Φρεσκούλης Ιταλική (με ΑΒ Plus)');
    const meat = listName({ name: 'Κιμάς', title: 'Κιμάς', size: 'Σε επιλεγμένα καταστήματα · Το κιλό', condition: 'Σε επιλεγμένα καταστήματα' });
    expect(meat).toBe('Κιμάς Το κιλό (σε επιλεγμένα καταστήματα)');
    expect(isByKilo({ name: meat })).toBe(true);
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

describe('two written lines at the same moment', () => {
  it('stay two: removing one leaves the other', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_766_700_000_000);
    await Promise.all([addNote('ψωμί ολικής'), addNote('αυγά βιολογικά')]);
    vi.restoreAllMocks();
    const saved = async () => JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]') as ListItem[];
    const bread = (await saved()).find((i) => i.name === 'ψωμί ολικής')!;
    expect(listedQuantity(bread.id)).toBe(1);
    await removeFromList(bread.id);
    expect((await saved()).map((i) => i.name)).toContain('αυγά βιολογικά');
    expect(listedQuantity(bread.id)).toBe(0);
  });
});

describe('deleting the ticked lines', () => {
  const stored = async () => (JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1')) ?? '[]') as ListItem[]).map((i) => i.name);
  it('says which went, and puts each back in its own place', async () => {
    for (const w of ['ένα', 'δύο', 'τρία', 'τέσσερα']) await addNote(`διαγραφή ${w}`);
    const ours = async () => (await stored()).filter((n) => n.startsWith('διαγραφή'));
    const all = JSON.parse((await AsyncStorage.getItem('prosfores-pantou:list:v1'))!) as ListItem[];
    for (const w of ['ένα', 'τρία']) await toggleChecked(all.find((i) => i.name === `διαγραφή ${w}`)!.id);
    const before = await stored();
    const gone = await removeChecked();
    expect(gone.map((g) => g.item.name)).toEqual(['διαγραφή ένα', 'διαγραφή τρία']);
    expect(await ours()).toEqual(['διαγραφή δύο', 'διαγραφή τέσσερα']);
    await putBackAll(gone);
    expect(await stored()).toEqual(before);
  });
  it('says when the same words were already there', async () => {
    expect(await addNote('ξύδι μία φορά')).toBe(true);
    expect(await addNote('Ξύδι  μία φορά')).toBe(false);
    expect(await addNote('   ')).toBe(false);
  });
});
