import { describe, expect, it } from 'vitest';
import { atChain, basketText, cheapestLine, cheaperElsewhere, compareBasket, priceNow, type ItemPrices } from './list-basket';

const fmt = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const NAMES: Record<string, string> = { ab: 'AB Vassilopoulos', sklavenitis: 'Σκλαβενίτης', masoutis: 'Μασούτης', mymarket: 'My Market', lidl: 'Lidl' };
const nameOf = (c: string) => NAMES[c] ?? c;

const at = (chain: string, price: number, elsewhere: [string, number][] = [], live = true): ItemPrices => ({
  chain,
  price,
  live,
  elsewhere: elsewhere.map(([c, p]) => ({ chain: c, price: p, kind: 'offer' as const })),
});

describe('priceNow', () => {
  it('today’s price; the one it was added at when the offer is over or nobody answered', () => {
    expect(priceNow(1.99, { price: 2.49, live: true })).toBe(2.49);
    expect(priceNow(1.99, { price: 2.49, live: false })).toBe(1.99);
    expect(priceNow(1.99, undefined)).toBe(1.99);
  });

  it('the advice follows it: 2,49 € now, 2,19 € next door is cheaper there, not dearer', () => {
    const prices: ItemPrices = { chain: 'ab', price: 2.49, live: true, elsewhere: [{ chain: 'lidl', price: 2.19, kind: 'shelf' }] };
    const item = (price: number) => ({ id: 'a', chain: 'ab', price, quantity: 1 });
    expect(cheaperElsewhere(item(1.99), prices)).toBeNull();
    expect(cheaperElsewhere(item(priceNow(1.99, prices)), prices)).toMatchObject({ chain: 'lidl', savings: 0.3 });
  });
});

describe('compareBasket', () => {
  it('names the chain that has the whole list for less', () => {
    const items = [
      { id: 'a', chain: 'masoutis', price: 2, quantity: 1 },
      { id: 'b', chain: 'masoutis', price: 3, quantity: 2 },
    ];
    const c = compareBasket(items, {
      a: at('masoutis', 2, [['sklavenitis', 1.5]]),
      b: at('masoutis', 3, [['sklavenitis', 2.5], ['ab', 2]]),
    });
    expect(c.items).toBe(2);
    expect(c.compared).toBe(2);
    expect(c.listTotal).toBe(8);
    expect(c.whole).toMatchObject({ chain: 'sklavenitis', found: 2, cost: 6.5, listCost: 8 });
    // All items first, then most items.
    expect(c.chains.map((b) => b.chain)).toEqual(['sklavenitis', 'ab']);
    // AB has only item b (×2): compared with what b costs on the list.
    expect(c.chains[1]).toMatchObject({ found: 1, cost: 4, listCost: 6, moved: 1 });

    const t = basketText(c, fmt, nameOf);
    expect(t.lead).toBe('Όλη η λίστα κοστίζει λιγότερο στον Σκλαβενίτη: 6,50 € αντί 8,00 €.');
    expect(t.rows[0]).toMatchObject({ label: 'Έχει όλη τη λίστα σου', detail: 'Εκεί κάνουν 6,50 € αντί 8,00 €: 1,50 € λιγότερα', tone: 'cheaper' });
    expect(t.rows[1]).toMatchObject({ label: 'Έχει το 1 από τα 2 προϊόντα σου', tone: 'cheaper' });

    // Typed lines («ψωμί») are not priced, so it is not «όλη η λίστα» (round 7).
    const typed = basketText(c, fmt, nameOf, 3);
    expect(typed.lead).toBe('Χωρίς όσα έγραψες εσύ, η λίστα κοστίζει λιγότερο στον Σκλαβενίτη: 6,50 € αντί 8,00 €.');
    expect(typed.rows[0].label).toBe('Έχει όλα τα προϊόντα σου με τιμή');
  });

  it('says the list is already at the cheapest chain when another chain has everything for more', () => {
    const items = [
      { id: 'a', chain: 'ab', price: 2, quantity: 1 },
      { id: 'b', chain: 'ab', price: 3, quantity: 1 },
    ];
    const c = compareBasket(items, {
      a: at('ab', 2, [['lidl', 2.2]]),
      b: at('ab', 3, [['lidl', 3]]),
    });
    expect(c.whole).toMatchObject({ chain: 'ab', moved: 0, cost: 5 });
    const t = basketText(c, fmt, nameOf);
    expect(t.lead).toBe('Όλη η λίστα σου είναι ήδη στο φθηνότερο κατάστημα.');
    // The list's own chain is not a row (nothing would move there).
    expect(t.rows).toEqual([{ chain: 'lidl', label: 'Έχει όλη τη λίστα σου', detail: 'Εκεί κάνουν 5,20 € αντί 5,00 €: 0,20 € περισσότερα', tone: 'dearer' }]);
  });

  it('never totals a chain that lacks items against the whole list', () => {
    const items = [
      { id: 'a', chain: 'masoutis', price: 2, quantity: 1 },
      { id: 'b', chain: 'masoutis', price: 3, quantity: 1 },
      { id: 'c', chain: 'masoutis', price: 10, quantity: 1 },
    ];
    const c = compareBasket(items, {
      a: at('masoutis', 2, [['sklavenitis', 2]]),
      b: at('masoutis', 3, [['sklavenitis', 2.5]]),
      c: at('masoutis', 10),
    });
    expect(c.whole).toBeNull();
    expect(c.chains).toMatchObject([{ chain: 'sklavenitis', found: 2, cost: 4.5, listCost: 5, moved: 2 }]);
    // Which two, so the shopper can check: their prices add up to the row's cost.
    expect(c.chains[0].lines).toHaveLength(2);
    const qty = 1;
    expect(c.chains[0].lines.reduce((s, l) => s + l.price * qty, 0)).toBeCloseTo(4.5);
    const t = basketText(c, fmt, nameOf);
    expect(t.lead).toBe('Βρήκαμε 2 από τα 3 προϊόντα σου και σε άλλα καταστήματα.');
    expect(t.rows[0].label).toBe('Έχει τα 2 από τα 3 προϊόντα σου');
  });

  it('compares a list spread over chains with a chain that has it all', () => {
    const items = [
      { id: 'a', chain: 'ab', price: 2, quantity: 1 },
      { id: 'b', chain: 'masoutis', price: 3, quantity: 1 },
    ];
    const c = compareBasket(items, {
      a: at('ab', 2, [['sklavenitis', 1.9], ['masoutis', 2.4]]),
      b: at('masoutis', 3, [['sklavenitis', 2.9], ['ab', 3.5]]),
    });
    expect(c.whole).toMatchObject({ chain: 'sklavenitis', cost: 4.8 });
    // Each chain's own item counts at the list price.
    expect(c.chains.find((b) => b.chain === 'ab')).toMatchObject({ found: 2, cost: 5.5, listCost: 5, moved: 1 });
    expect(basketText(c, fmt, nameOf).lead).toBe('Όλη η λίστα κοστίζει λιγότερο στον Σκλαβενίτη: 4,80 € αντί 5,00 €.');
  });

  it('makes no «whole list» claim when the chain with everything costs more than the list split as it is', () => {
    const items = [
      { id: 'a', chain: 'ab', price: 2, quantity: 1 },
      { id: 'b', chain: 'masoutis', price: 3, quantity: 1 },
    ];
    const c = compareBasket(items, {
      a: at('ab', 2, [['masoutis', 2.4]]),
      b: at('masoutis', 3, [['ab', 3.5]]),
    });
    expect(c.whole?.moved).toBe(1);
    expect(basketText(c, fmt, nameOf).lead).toBe('Βρήκαμε και τα 2 προϊόντα σου σε άλλα καταστήματα.');
  });

  it('leaves out an offer that has ended, and items with no price elsewhere make no card', () => {
    const items = [
      { id: 'a', chain: 'ab', price: 2, quantity: 1 },
      { id: 'b', chain: 'ab', price: 3, quantity: 1 },
    ];
    const c = compareBasket(items, {
      a: at('ab', 2, [['lidl', 1]], false),
      b: at('ab', 3),
    });
    expect(c.items).toBe(1);
    expect(c.compared).toBe(0);
    expect(basketText(c, fmt, nameOf).lead).toBeNull();
    // Unknown ids (not returned by the server) are left out too.
    expect(compareBasket(items, {}).items).toBe(0);
  });

  it('does not call it «όλη η λίστα» while an item is left out', () => {
    const items = [
      { id: 'a', chain: 'masoutis', price: 2, quantity: 1 },
      { id: 'b', chain: 'masoutis', price: 3, quantity: 1 },
    ];
    const ended = at('masoutis', 3, [['sklavenitis', 2]], false);
    const cheaper = compareBasket(items, { a: at('masoutis', 2, [['sklavenitis', 1.5]]), b: ended });
    expect(cheaper).toMatchObject({ items: 1, left: 1 });
    const t = basketText(cheaper, fmt, nameOf);
    expect(t.lead).toBe('Βρήκαμε 1 από τα 2 προϊόντα σου και σε άλλα καταστήματα.');
    expect(t.rows[0]).toMatchObject({ label: 'Έχει το 1 από τα 2 προϊόντα σου', detail: 'Εκεί αυτά κάνουν 1,50 € αντί 2,00 €: 0,50 € λιγότερα' });
    expect(cheapestLine(cheaper, 0, false, fmt, nameOf)).toBeNull();
    // Nor «ήδη στο φθηνότερο κατάστημα».
    const dearer = compareBasket(items, { a: at('masoutis', 2, [['sklavenitis', 2.5]]), b: ended });
    expect(basketText(dearer, fmt, nameOf).lead).toBe('Βρήκαμε 1 από τα 2 προϊόντα σου και σε άλλα καταστήματα.');
  });

  it('uses the cheapest row per chain and ignores rows at the item\'s own chain', () => {
    const c = compareBasket([{ id: 'a', chain: 'ab', price: 2, quantity: 3 }], {
      a: at('ab', 2, [['ab', 1], ['lidl', 1.8], ['lidl', 1.5]]),
    });
    expect(c.chains).toMatchObject([{ chain: 'lidl', found: 1, cost: 4.5, listCost: 6, moved: 1 }]);
    const t = basketText(c, fmt, nameOf);
    expect(t.lead).toBe('Όλη η λίστα κοστίζει λιγότερο στα Lidl: 4,50 € αντί 6,00 €.');
    expect(t.rows[0].label).toBe('Έχει το προϊόν σου');
  });

  it('names a cheaper chain in the headline only from a 0,10 € saving', () => {
    const items = [{ id: 'a', chain: 'masoutis', price: 4.97, quantity: 1 }];
    const small = compareBasket(items, { a: at('masoutis', 4.97, [['sklavenitis', 4.9]]) });
    const t = basketText(small, fmt, nameOf);
    expect(t.lead).toBe('Βρήκαμε το προϊόν σου και σε άλλα καταστήματα.');
    expect(t.rows[0]).toMatchObject({ detail: 'Εκεί κάνουν 4,90 € αντί 4,97 €: 0,07 € λιγότερα', tone: 'cheaper' });
    const enough = compareBasket(items, { a: at('masoutis', 4.97, [['sklavenitis', 4.87]]) });
    expect(basketText(enough, fmt, nameOf).lead).toBe('Όλη η λίστα κοστίζει λιγότερο στον Σκλαβενίτη: 4,87 € αντί 4,97 €.');
  });

  it('calls an equal price «ίδια τιμή»', () => {
    const c = compareBasket([{ id: 'a', chain: 'ab', price: 2, quantity: 1 }], { a: at('ab', 2, [['mymarket', 2]]) });
    const t = basketText(c, fmt, nameOf);
    expect(t.rows[0]).toMatchObject({ tone: 'same' });
    expect(t.lead).toBe('Βρήκαμε το προϊόν σου και σε άλλα καταστήματα.');
  });
});

describe('cheaperElsewhere', () => {
  const item = { id: 'a', chain: 'masoutis', price: 4.99, quantity: 2 };
  it('picks the cheapest other chain, shelf prices included', () => {
    const p: ItemPrices = {
      chain: 'masoutis', price: 4.99, live: true,
      elsewhere: [
        { chain: 'sklavenitis', price: 4.6, kind: 'offer', offerId: 'o1' },
        { chain: 'ab', price: 4.4, kind: 'shelf' },
        { chain: 'masoutis', price: 3, kind: 'offer', offerId: 'own' },
      ],
    };
    expect(cheaperElsewhere(item, p)).toEqual({ chain: 'ab', price: 4.4, kind: 'shelf', offerId: null, savings: 0.59 });
  });
  it('prefers an offer on a tie, needs a real saving and a live offer', () => {
    const tie: ItemPrices = {
      chain: 'masoutis', price: 4.99, live: true,
      elsewhere: [{ chain: 'ab', price: 4.4, kind: 'shelf' }, { chain: 'lidl', price: 4.4, kind: 'offer', offerId: 'o2' }],
    };
    expect(cheaperElsewhere(item, tie)?.chain).toBe('lidl');
    // Owner 12-07: not for a few cents — 0,20 € and 10% of the price.
    expect(cheaperElsewhere(item, at('masoutis', 4.99, [['ab', 4.89]]))).toBeNull(); // 0,10 €
    expect(cheaperElsewhere(item, at('masoutis', 4.99, [['ab', 4.6]]))).toBeNull(); // 0,39 € but 8%
    expect(cheaperElsewhere(item, at('masoutis', 4.99, [['ab', 4.49]]))?.savings).toBe(0.5); // 10%
    const milk = { id: 'm', chain: 'ab', price: 1.8, quantity: 1 };
    expect(cheaperElsewhere(milk, at('ab', 1.8, [['lidl', 1.6]]))?.savings).toBe(0.2); // 0,20 €, 11%
    expect(cheaperElsewhere(milk, at('ab', 1.8, [['lidl', 1.65]]))).toBeNull(); // 0,15 €
    const oil = { id: 'o', chain: 'ab', price: 31.5, quantity: 1 };
    expect(cheaperElsewhere(oil, at('ab', 31.5, [['lidl', 31.2]]))).toBeNull(); // 1%
    expect(cheaperElsewhere(item, at('masoutis', 4.99, [['ab', 1]], false))).toBeNull();
    expect(cheaperElsewhere(item, undefined)).toBeNull();
  });
});

describe('atChain', () => {
  it('puts the Greek article after «σε»', () => {
    expect(atChain('sklavenitis', 'Σκλαβενίτης')).toBe('στον Σκλαβενίτη');
    expect(atChain('masoutis', 'Μασούτης')).toBe('στον Μασούτη');
    expect(atChain('lidl', 'Lidl')).toBe('στα Lidl');
    expect(atChain('mymarket', 'My Market')).toBe('στο My Market');
  });
});

describe('cheapestLine', () => {
  const two = [
    { id: 'a', chain: 'masoutis', price: 2, quantity: 1 },
    { id: 'b', chain: 'masoutis', price: 3, quantity: 2 },
  ];
  const full = (skl: number, ab: number) => ({
    a: at('masoutis', 2, [['sklavenitis', skl], ['ab', ab]]),
    b: at('masoutis', 3, [['sklavenitis', skl], ['ab', ab]]),
  });

  it('names the cheapest chain that has every item', () => {
    // Σκλαβενίτης 3 x 1,50 + ... = 1,5 + 2 x 1,5 = 4,5 ; ΑΒ 3 x 2 = 6; Μασούτης 8.
    const c = compareBasket(two, full(1.5, 2));
    expect(cheapestLine(c, 0, false, fmt, nameOf)).toBe('Όλη η λίστα φθηνότερα: Σκλαβενίτης 4,50 €');
    expect(cheapestLine(c, 0, true, fmt, nameOf)).toBe('Όλη η λίστα φθηνότερα: Σκλαβενίτης, περίπου 4,50 €');
  });

  it('may name the chain the list already is at, when it is the cheapest', () => {
    const items = [{ id: 'a', chain: 'ab', price: 2, quantity: 1 }, { id: 'b', chain: 'ab', price: 3, quantity: 1 }];
    const c = compareBasket(items, { a: at('ab', 2, [['lidl', 2.2]]), b: at('ab', 3, [['lidl', 3]]) });
    expect(cheapestLine(c, 0, false, fmt, nameOf)).toBe('Όλη η λίστα φθηνότερα: AB Vassilopoulos 5,00 €');
  });

  it('is silent when no other chain has every item', () => {
    const c = compareBasket(two, { a: at('masoutis', 2, [['sklavenitis', 1.5]]), b: at('masoutis', 3) });
    expect(cheapestLine(c, 0, false, fmt, nameOf)).toBeNull();
    // Single chain, nothing to compare with.
    const one = compareBasket([two[0]], { a: at('masoutis', 2) });
    expect(cheapestLine(one, 0, false, fmt, nameOf)).toBeNull();
  });

  it('is silent when two complete chains are within a cent', () => {
    const items = [{ id: 'a', chain: 'masoutis', price: 2, quantity: 1 }, { id: 'b', chain: 'masoutis', price: 3, quantity: 1 }];
    const w = (ab: number) => compareBasket(items, {
      a: at('masoutis', 2, [['sklavenitis', 1.5], ['ab', ab]]),
      b: at('masoutis', 3, [['sklavenitis', 1.5], ['ab', ab]]),
    });
    // Σκλαβενίτης 3,00 €: ΑΒ 3,00 € and 3,01 € are ties, 3,02 € is not.
    expect(cheapestLine(w(1.5), 0, false, fmt, nameOf)).toBeNull();
    expect(cheapestLine(w(1.505), 0, false, fmt, nameOf)).toBeNull();
    expect(cheapestLine(w(1.51), 0, false, fmt, nameOf)).toBe('Όλη η λίστα φθηνότερα: Σκλαβενίτης 3,00 €');
  });

  it('is silent when a line is left out, or the list is empty', () => {
    expect(cheapestLine(compareBasket(two, full(1.5, 2)), 1, false, fmt, nameOf)).toBeNull();
    expect(cheapestLine(compareBasket([], {}), 0, false, fmt, nameOf)).toBeNull();
  });
});
