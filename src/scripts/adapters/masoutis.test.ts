import { describe, expect, it } from 'vitest';
import { buyMoreSticker, soldByWeight, toOfferItem } from './masoutis.mjs';

// Fields of real rows (2026-12-22).
const row = (r: Record<string, unknown>) => ({ Itemcode: 1, Discount: 'μόνo', IfWeight: false, ...r });
const POTATOES = row({ ItemDescr: 'Πατάτες Νευροκοπίου 3kg', PosPrice: 1.05, StartPrice: 1.05, ItemVolume: '1.05€/κιλ', IfWeight: true });

describe('Μασούτης: sold by weight', () => {
  it('needs both statements of the store: by weight, and the kilo price is the price', () => {
    expect(soldByWeight(POTATOES)).toBe(true);
    expect(soldByWeight({ ...POTATOES, IfWeight: false })).toBe(false);
    expect(soldByWeight({ ...POTATOES, PosPrice: 3.15 })).toBe(false);
    expect(soldByWeight(row({ PosPrice: 0.96, ItemVolume: '32.00€/κιλ' }))).toBe(false);
    expect(soldByWeight(row({ PosPrice: 0.96, ItemVolume: null, IfWeight: true }))).toBe(false);
  });
});

describe('Μασούτης: what the shopper must buy', () => {
  it('in the few words of a sticker', () => {
    expect(buyMoreSticker('ΜΕ 2Τ ΕΠΙΛ P&G MIX,ΕΚΠ-10% (επιλέξτε 2)')).toBe('-10% στα 2');
    expect(buyMoreSticker('ΜΕ 2Τ DETTOL-VANISΗ MIX,ΕΚΠ-10% (επιλέξτε 2)')).toBe('-10% στα 2');
    expect(buyMoreSticker('1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)')).toBe('1+1 Δώρο');
    for (const plain of ['μόνo', '-35%', '', null, undefined]) expect(buyMoreSticker(plain)).toBeNull();
  });
  it('the offer carries it, with «Το κιλό» when both are true', () => {
    expect(toOfferItem(POTATOES)).toMatchObject({ price: 1.05, originalPrice: null, description: 'Το κιλό', offerType: 'mono' });
    expect(toOfferItem(row({ ItemDescr: 'Green 1,5lt', PosPrice: 1.64, StartPrice: 1.64, Discount: '1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)' })).description).toBe('1+1 Δώρο');
    expect(toOfferItem({ ...POTATOES, Discount: '1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)' }).description).toBe('1+1 Δώρο · Το κιλό');
    expect(toOfferItem(row({ ItemDescr: 'Κρασί 750ml', PosPrice: 2.82, StartPrice: 4.34, Discount: '-35%' }))).toMatchObject({ originalPrice: 4.34, description: null, offerType: 'strikethrough' });
  });
});
