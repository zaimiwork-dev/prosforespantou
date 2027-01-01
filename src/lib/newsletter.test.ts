import { describe, expect, it } from 'vitest';
import type { DealCard } from './api/deal-card';
import { formatPrice } from './format-price';
import { athensDate, athensDay, newsletterBody, offerCount, pickNewsletter, savingLine, subjectFor } from './newsletter';

let n = 0;
const card = (over: Partial<DealCard> = {}): DealCard => ({
  id: `d${++n}`, productId: null, chain: 'ab', name: 'Γάλα 1lt', title: 'Γάλα', size: '1lt', category: 'Γαλακτοκομικά',
  price: 1.2, originalPrice: null, percent: null, unit: null, piece: null, baseline: null, verdict: null, compareChains: 1,
  isCheapest: false, imageUrl: 'https://x/img.jpg', validFrom: '', validUntil: '', datesFromSource: false, updatedAt: '',
  sources: [], featured: null, essential: null, sticker: null, points: false, atUsual: false, condition: null, ...over,
});
const section = (id: string, rows: DealCard[]) => ({ id, title: `T-${id}`, subtitle: null, rows });

describe('pickNewsletter', () => {
  it('takes the email rails in order, at most three sections of four', () => {
    const chains = ['ab', 'lidl', 'masoutis', 'bazaar', 'galaxias', 'mymarket', 'marketin', 'sklavenitis', 'discountmarkt'];
    const rows = () => chains.map((chain) => card({ chain }));
    const out = pickNewsletter([
      section('dept:Γαλακτοκομικά', rows()),
      section('new', rows()),
      section('cheapest', rows()),
      section('drops', rows()),
      section('essentials', rows()),
    ]);
    expect(out.map((s) => s.id)).toEqual(['drops', 'essentials', 'cheapest']);
    expect(out.every((s) => s.offers.length === 4)).toBe(true);
  });

  it('caps one store across the whole email and skips points offers', () => {
    const out = pickNewsletter([
      section('drops', [card({ points: true }), ...Array.from({ length: 6 }, () => card({ chain: 'ab' })), card({ chain: 'lidl' })]),
      section('essentials', [card({ chain: 'ab' }), card({ chain: 'lidl' }), card({ chain: 'bazaar' })]),
    ]);
    const all = out.flatMap((s) => s.offers);
    expect(all.filter((d) => d.chain === 'ab')).toHaveLength(3);
    expect(all.some((d) => d.points)).toBe(false);
    expect(offerCount(out)).toBe(all.length);
  });

  it('skips a price only members pay', () => {
    const out = pickNewsletter([section('drops', [card({ chain: 'lidl', condition: 'Με Lidl Plus' }), card({ chain: 'bazaar' }), card({ chain: 'masoutis' })])]);
    expect(out[0].offers.map((d) => d.chain)).toEqual(['bazaar', 'masoutis']);
  });

  it('puts offers with a photo first and drops a section left with one offer', () => {
    const noPhoto = card({ imageUrl: null, chain: 'lidl' });
    const out = pickNewsletter([
      section('drops', [noPhoto, card({ chain: 'bazaar' }), card({ chain: 'masoutis' })]),
      section('essentials', [card({ chain: 'galaxias' })]),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].offers[2]).toBe(noPhoto);
  });
});

describe('text', () => {
  it('says what the card says about the saving', () => {
    expect(savingLine(card({ price: 1, originalPrice: 2, percent: 50 }))).toBe(`αντί ${formatPrice(2)} (−50%)`);
    expect(savingLine(card({ baseline: { price: 2.5, percent: 20, checkedAt: null } }))).toBe(`κανονικά ${formatPrice(2.5)} (−20%)`);
    expect(savingLine(card({ isCheapest: true, compareChains: 4 }))).toBe('το φθηνότερο σε 4 καταστήματα');
    expect(savingLine(card({ sticker: '1+1' }))).toBe('1+1');
    expect(savingLine(card({ unit: { value: 0.83, per: 'λίτρο' } }))).toBe(`${formatPrice(0.83)}/λίτρο`);
    expect(savingLine(card())).toBeNull();
  });

  it('dates in Athens time', () => {
    // 23:30 UTC on Tue 1 Dec = 01:30 Wed 2 Dec in Athens.
    const t = new Date('2026-12-01T23:30:00Z');
    expect(athensDate(t)).toBe('2026-12-02');
    expect(athensDay(t)).toBe('Τετάρτη 2/12');
  });

  it('subject gives the biggest printed saving and the count', () => {
    const now = new Date('2026-12-02T05:00:00Z');
    const s = pickNewsletter([section('drops', [
      card({ percent: 40, originalPrice: 2, price: 1.2 }),
      card({ chain: 'lidl', baseline: { price: 3, percent: 55, checkedAt: null } }),
      card({ chain: 'bazaar', percent: 90 }), // no was-price: not a printed saving
    ])]);
    expect(subjectFor(s, now)).toBe('Έως −55% σε 3 προσφορές · Τετάρτη 2/12');
    expect(subjectFor(pickNewsletter([section('drops', [card(), card({ chain: 'lidl' })])]), now)).toBe('2 προσφορές της ημέρας · Τετάρτη 2/12');
  });

  it('escapes names and links each offer to its page', () => {
    const s = pickNewsletter([section('drops', [card({ title: '<b>Χ</b>', size: null, name: '<b>Χ</b>' }), card({ chain: 'lidl' })])]);
    const b = newsletterBody(s, { site: 'https://prosforespantou.gr', total: 15331, now: new Date('2026-12-02T05:00:00Z') });
    expect(b.html).not.toContain('<b>Χ</b>');
    expect(b.html).toContain('&lt;b&gt;Χ&lt;/b&gt;');
    expect(b.html).toContain(`https://prosforespantou.gr/offer/${s[0].offers[0].id}`);
    expect(b.html).toContain('15.331');
    expect(b.text).toContain('T-DROPS');
  });
});
