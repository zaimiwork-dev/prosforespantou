import { describe, expect, it } from 'vitest';
import { sameSize, sameSizeByName } from '../../lib/packaging';
import { cardLines, offerPiecePrice, offerUnitPrice } from '../../lib/offer-unit';
import { nameWithPack, packOf } from './lidl-pack.mjs';

const pack = (text: string | null, more: Record<string, unknown> = {}) => packOf({ price: 1, packaging: text === null ? undefined : { text }, ...more });

describe('packOf: Lidl’s pack text as the rest of the app reads it', () => {
  it('a size, with or without «Κάθε συσκ.»', () => {
    expect(pack('200 g')).toBe('200g');
    expect(pack('1 Κg')).toBe('1kg'); // a Greek Κ
    expect(pack('1,5 L')).toBe('1,5lt');
    expect(pack('6 x 330 ml')).toBe('6x330ml');
    expect(pack('Κάθε συσκ. 110 g')).toBe('110g');
    expect(pack('Κάθε συσκ.300 g')).toBe('300g');
    expect(pack('Κάθε συσκευασία 450 g')).toBe('450g');
    expect(pack('Συσκ. 3 Κg')).toBe('3kg');
    expect(pack('4 x 72 τεμάχια')).toBe('4x72τεμ.');
    expect(pack('3 τεμ.)')).toBe('3τεμ.');
    expect(pack('Κάθε συσκ. 1,16 L · 1 μεζ. = 0,07€')).toBe('1,16lt');
    expect(pack('(30 cm x 30 m)')).toBe('30cm x 30m');
    expect(pack('Κάθε συσκ 400 g')).toBe('400g'); // the printed leaflet, without its dot
  });
  it('a unit, or a choice of packs, stays', () => {
    expect(pack('Το κιλό')).toBe('Το κιλό');
    expect(pack('To κιλό')).toBe('Το κιλό'); // the bananas: Latin T and o
    expect(pack('Κάθε συσκευασία')).toBe('Κάθε συσκευασία');
    expect(pack('Κάθε συσκ. 135 g / 150 g / 150 g')).toBe('135g / 150g / 150g');
    expect(pack('Κάθε συσκ. 70 g, 90 g, 100 g')).toBe('70g, 90g, 100g');
    expect(pack('10 τεμ./12 τεμ. / 14 τεμ.')).toBe('10τεμ. / 12τεμ. / 14τεμ.');
    expect(pack(null)).toBeNull();
    expect(packOf(undefined)).toBeNull();
  });
  it('the weight of the whole pack, and the net one', () => {
    expect(pack('140 g (4 τεμ.)')).toBe('4τεμ. 140g');
    expect(pack('1,26 Kg (2 x 630 g)')).toBe('2x630g');
    expect(pack('600 g (540 g)')).toBe('540g');
    expect(pack('425 ml (285 g)')).toBe('285g');
  });
  it('gifts', () => {
    expect(pack('400 g + 100 g δώρο')).toBe('400g+100g δώρο');
    expect(pack('4 L + 1 L δώρο')).toBe('4lt+1lt δώρο');
    expect(pack('60 g 3 + 1 δώρο')).toBe('4x60g (3+1 δώρο)');
    expect(pack('5 + 1 δώρο x 330 ml')).toBe('6x330ml (5+1 δώρο)');
    expect(pack('10 τεμ.+ 2 τεμ. δώρο (990 g)')).toBe('12τεμ. 990g');
  });
  it('«2+1 Δώρο» beside one piece: three, when the crossed-out price is for three', () => {
    const discount = { discountText: '2+1 Δώρο' };
    expect(pack('300 g', { price: 1.54, oldPrice: 2.31, discount })).toBe('3x300g (2+1 δώρο)');
    expect(pack('300 g', { price: 1.54, oldPrice: 1.99, discount })).toBe('300g');
    expect(pack('300 g', { price: 1.54, discount })).toBe('300g');
    expect(pack('375 g', { price: 2.19, discount: { discountText: '+100 g Δώρο' } })).toBe('375g');
  });
});

describe('nameWithPack: the size in the name, as every other store writes it', () => {
  it('adds one size, never a unit or a choice', () => {
    expect(nameWithPack('ΖΑΓΟΡΙ Φυσικό μεταλλικό νερό', '6x1,5lt')).toBe('ΖΑΓΟΡΙ Φυσικό μεταλλικό νερό 6x1,5lt');
    expect(nameWithPack('SANITAS Σακούλες easypack 60L', '20τεμ.')).toBe('SANITAS Σακούλες easypack 60L 20τεμ.');
    expect(nameWithPack('TUBORG Tonic', '6x330ml (5+1 δώρο)')).toBe('TUBORG Tonic 6x330ml (5+1 δώρο)');
    expect(nameWithPack('ALESTO Κάσιους XXL', '400g+100g δώρο')).toBe('ALESTO Κάσιους XXL 400g+100g δώρο');
    for (const p of ['Το κιλό', 'Κάθε συσκευασία', '5x43g / 5x39g', '70g, 90g, 100g', null]) expect(nameWithPack('Αλλαντικά', p)).toBe('Αλλαντικά');
  });
  it('does not say it twice', () => {
    expect(nameWithPack('Ούζο 700 ML', '700ml')).toBe('Ούζο 700 ML');
    expect(nameWithPack('Ελαιόλαδο 5 L', '5lt')).toBe('Ελαιόλαδο 5 L');
  });
  it('is the same product as the other stores’ item with that barcode', () => {
    for (const [name, text, other] of [
      ['ΖΑΓΟΡΙ Φυσικό μεταλλικό νερό', '12 x 500 ml', 'ΖΑΓΟΡΙ ΦΥΣΙΚΟ ΜΕΤΑΛΛΙΚΟ ΝΕΡΟ PET 12x500ml'],
      ['TUBORG Tonic', '5 + 1 δώρο x 330 ml', 'Tuborg Τόνικ 330ml. 5+1Δώρο'],
      ['SANITAS Σακούλες απορριμμάτων easypack με χερούλι 30 L', '20 τεμ.', 'Sanitas Easy Pack Σακούλες Απορριμμάτων Μεσαίες 50x55cm. 20τεμ.'],
      ['BABYCARE Μωρομάντηλα χαμομήλι', '4 x 72 τεμάχια', 'BABY CARE Μωρομάντηλα Χαμομήλι 4x72 Τεμάχια'],
    ]) {
      expect(sameSizeByName(name, other)).toBe(false);
      expect(sameSize(nameWithPack(name, pack(text)), other)).toBe(true);
      expect(sameSizeByName(nameWithPack(name, pack(text)), other)).toBe(true);
    }
  });
});

describe('what the card then says', () => {
  const offer = (title: string, text: string, price: number, more = {}) => {
    const size = pack(text, { price, ...more })!;
    const o = { name: nameWithPack(title, size), price, description: size };
    const unit = offerUnitPrice(o);
    return { ...cardLines(o.name, o.description), unit, piece: offerPiecePrice(o, unit) };
  };
  it('the size once, under the name', () => {
    expect(offer('Τοματίνια', 'Συσκ. 500 g', 2.69)).toMatchObject({ title: 'Τοματίνια', size: '500g', unit: { per: 'κιλό', value: 5.38 } });
    expect(offer('SANITAS Σακούλες easypack 60L', '20 τεμ.', 2.19)).toMatchObject({ title: 'SANITAS Σακούλες easypack 60L', size: '20τεμ.' });
  });
  it('the price per kilo Lidl prints itself', () => {
    expect(offer('Αρτοσκεύασμα μπαγκέτα', '300 g', 1.54, { oldPrice: 2.31, discount: { discountText: '2+1 Δώρο' } }))
      .toMatchObject({ size: '3×300g (2+1 δώρο)', unit: { per: 'κιλό', value: 1.71 }, piece: { units: 3, value: 0.51 } });
    expect(offer('Κρουασάν βουτύρου', '60 g 3 + 1 δώρο', 1.95)).toMatchObject({ unit: { per: 'κιλό', value: 8.13 }, piece: { units: 4, value: 0.49 } });
    expect(offer('LA VACHE QUI RIT Τυροβουτιές', '140 g (4 τεμ.)', 2.25).unit).toEqual({ per: 'κιλό', value: 16.07 });
    expect(offer('FRESHONA Καλαμπόκι γλυκό', '425 ml (285 g)', 0.75).unit).toEqual({ per: 'κιλό', value: 2.63 });
    expect(offer('Μπανάνες', 'To κιλό', 1.15).unit).toEqual({ per: 'κιλό', value: 1.15 });
  });
  it('none for a choice of packs', () => {
    expect(offer('Mars / Snickers / Twix', 'Κάθε συσκ. 135 g / 150 g / 150 g', 2.17)).toMatchObject({ size: '135g / 150g / 150g', unit: null });
    expect(offer('Αλλαντικά', 'Κάθε συσκ. 70 g, 90 g, 100 g', 2.19).unit).toBeNull();
  });
});
