import { describe, expect, it } from 'vitest';
import { UNCLEAR_PACK_NOTE, unitPrice } from './pack-info';
import { cardLines, giftOffer, isPerKilo, isUnclearPack, nameByKilo, offerPiecePrice, offerUnitPrice, packFromStorePrice, PER_KILO_NOTE, recordSize, sizeTextOf, statesSize, withoutPackDiscount, withUnitNote } from './offer-unit';

describe('what the price is for', () => {
  it('the store\'s «το κιλό» wins over a size in the name (Μασούτης, 12-22)', () => {
    const potatoes = { name: 'Πατάτες Νευροκοπίου 3kg', price: 1.05 };
    expect(offerUnitPrice({ ...potatoes, description: PER_KILO_NOTE })).toEqual({ per: 'κιλό', value: 1.05 });
    expect(offerUnitPrice(potatoes)).toEqual({ per: 'κιλό', value: 0.35 });
    expect(offerPiecePrice({ name: 'Κρουασάν 4x100g', price: 8, description: PER_KILO_NOTE }, { per: 'κιλό', value: 8 })).toBeNull();
  });
  it('reads it beside a sticker', () => {
    expect(withUnitNote('SUPER ΤΙΜΗ', PER_KILO_NOTE)).toBe('SUPER ΤΙΜΗ · Το κιλό');
    expect(withUnitNote(null, PER_KILO_NOTE)).toBe('Το κιλό');
    for (const t of ['Το κιλό', 'το κιλο', 'SUPER ΤΙΜΗ · Το κιλό', 'Ανά κιλό']) expect(isPerKilo(t), t).toBe(true);
    for (const t of ['Το τεμάχιο', '1 kg', 'SUPER ΤΙΜΗ', 'Συσκ. ~1,2kg', '', null, undefined]) expect(isPerKilo(t), String(t)).toBe(false);
  });
  it('the store\'s size text, then the name, then the product record', () => {
    expect(offerUnitPrice({ name: 'Φέτα 400g', price: 5.2, description: '650 g', unitInfo: '1kg' })).toEqual({ per: 'κιλό', value: 8 });
    expect(offerUnitPrice({ name: 'Φέτα 400g', price: 4, description: 'SUPER ΤΙΜΗ', unitInfo: '1kg' })).toEqual({ per: 'κιλό', value: 10 });
    expect(offerUnitPrice({ name: 'Φέτα', price: 5.2, description: '650 g', unitInfo: '1kg' })).toEqual({ per: 'κιλό', value: 8 });
    expect(offerUnitPrice({ name: 'Μπανάνες', price: 2.4, description: 'Συσκ. ~1,2kg' })).toEqual({ per: 'κιλό', value: 2 });
    expect(offerUnitPrice({ name: 'Φέτα', price: 9 })).toBeNull();
    // Another store sells this product by the kilo; this offer may be a pack.
    expect(offerUnitPrice({ name: 'Τομάτες Βιολογικές Συσκευασμένες', price: 2, unitInfo: PER_KILO_NOTE })).toBeNull();
    expect(offerUnitPrice({ name: 'Κοτόπουλο Μπούτι', price: 4.36, unitInfo: 'Συσκ. ~1,2kg' })).toBeNull();
    expect(offerUnitPrice({ name: 'Φέτα', price: null, description: PER_KILO_NOTE })).toBeNull();
  });
  it('the line under the name: a size or a unit, never «Κάθε συσκευασία» or a sticker', () => {
    expect(sizeTextOf('SUPER ΤΙΜΗ · Το κιλό')).toBe('Το κιλό');
    expect(sizeTextOf('Συσκ. ~1,2kg')).toBe('Συσκ. ~1,2kg');
    expect(sizeTextOf('Κάθε συσκ. 100 g')).toBe('Κάθε συσκ. 100 g');
    for (const t of ['Κάθε συσκευασία', 'Κάθε τεμάχιο', 'SUPER ΤΙΜΗ', '1+1 Δώρο', null]) expect(sizeTextOf(t), String(t)).toBeNull();
  });
  it('the two lines of a card', () => {
    expect(cardLines('Πατάτες Νευροκοπίου 3kg', 'Το κιλό')).toEqual({ title: 'Πατάτες Νευροκοπίου 3kg', size: 'Το κιλό' });
    for (const n of ['Μπρόκολο Εισαγωγής Τιμή Κιλού', 'Μπρόκολο Εισαγωγής (Τιμή Κιλού)', 'Μπρόκολο Εισαγωγής - ΤΙΜΗ ΚΙΛΟΥ', 'Μπρόκολο Εισαγωγής (το κιλό)', 'Μπρόκολο Εισαγωγής το Κιλό']) expect(cardLines(n), n).toEqual({ title: 'Μπρόκολο Εισαγωγής', size: 'Το κιλό' });
    expect(cardLines('Τομάτες Ποιότητα Α΄Τιμή Κιλού', 'SUPER ΤΙΜΗ · Το κιλό').title).toBe('Τομάτες Ποιότητα Α΄');
    expect(cardLines('Γάλα Φρέσκο ΔΕΛΤΑ 1lt', 'SUPER ΤΙΜΗ')).toEqual({ title: 'Γάλα Φρέσκο ΔΕΛΤΑ', size: '1lt' });
    // A price only members pay: those words first, on every card (Lidl Plus).
    expect(cardLines('Ελληνικές πατάτες', 'Με Lidl Plus, έως 7 Kg · Το κιλό')).toEqual({ title: 'Ελληνικές πατάτες', size: 'Με Lidl Plus · Το κιλό' });
    expect(cardLines('GOLDEN SUN Ρύζι Thai Jasmine', 'Με Lidl Plus, έως 3 συσκευασίες · 1 Kg').size).toBe('Με Lidl Plus · 1kg');
    expect(cardLines('AROMATA Αλουμινόχαρτο 30cm x 30m', 'Με Lidl Plus, έως 3 συσκευασίες · 30cm x 30m').size).toBe('Με Lidl Plus');
    expect(offerUnitPrice({ name: 'Ελληνικές πατάτες', price: 0.59, description: 'Με Lidl Plus, έως 7 Kg · Το κιλό' })).toEqual({ per: 'κιλό', value: 0.59 });
    expect(cardLines('Κιμάς βόειος', '650 g')).toEqual({ title: 'Κιμάς βόειος', size: '650g' });
    expect(cardLines('Παντελόνι', 'Κάθε συσκευασία')).toEqual({ title: 'Παντελόνι', size: null });
  });
  it('a pack the store proved: said once, on the size line', () => {
    const note = 'SUPER ΤΙΜΗ · 4x35gr';
    const bars = { name: 'Healthy Habits Bars Μέλι 4τεμ 35gr', price: 3.52, description: note };
    expect(cardLines(bars.name, note)).toEqual({ title: 'Healthy Habits Bars Μέλι', size: '4×35g' });
    expect(cardLines('7 Days Κρουασάν Κακάο 70gr 4τεμ Οικογενειακή Συσκευασία', '4x70gr')).toEqual({ title: '7 Days Κρουασάν Κακάο 70gr 4τεμ Οικογενειακή Συσκευασία', size: '4×70g' });
    expect(cardLines('SANITAS Σακούλες απορριμμάτων 30 L', '20 τεμ.')).toEqual({ title: 'SANITAS Σακούλες απορριμμάτων', size: '30lt' });
    const unit = offerUnitPrice(bars);
    expect(unit).toEqual({ per: 'κιλό', value: 25.14 });
    expect(offerPiecePrice(bars, unit)).toEqual({ units: 4, value: 0.88 });
    // «6x375gr» is wrong in the store's own name: 375 g in all.
    expect(offerUnitPrice({ name: 'Τορτίγιες Μεγάλες 6x375gr', price: 1.75, description: '375gr' })).toEqual({ per: 'κιλό', value: 4.67 });
  });
  it('«1+1 Δώρο»: the free one counts, as in the kilo price the store prints', () => {
    const peas = { name: 'Μπάρμπα Στάθης Αρακάς 420gr', price: 3.29, description: '1+1 Δώρο' };
    const unit = offerUnitPrice(peas);
    expect(unit).toEqual({ per: 'κιλό', value: 3.92 });
    expect(offerPiecePrice(peas, unit)).toEqual({ units: 2, value: 1.65 });
    const bars = { name: 'Corny Big Μπάρες 6x25γρ.', price: 3.16, description: '1+1 Δώρο' };
    expect(offerPiecePrice(bars, offerUnitPrice(bars))).toEqual({ units: 12, value: 0.26 });
    expect(offerUnitPrice({ name: 'Milk 170gr', price: 0.51, description: '2+2' })).toEqual({ per: 'κιλό', value: 1.5 });
    expect(offerUnitPrice({ name: 'Catisfactions 60g', price: 1.96, description: '2 + 1 δώρο' })).toEqual({ per: 'κιλό', value: 21.78 });
    expect(offerUnitPrice({ name: 'Μπούτι', price: 6, description: '1+1 Δώρο · Το κιλό' })).toEqual({ per: 'κιλό', value: 3 });
  });
  it('a gift counted in the name is not counted twice, and other stickers are no gift', () => {
    expect(giftOffer('Βεργίνα 330ml (9+3 Δώρο)', '9+3 Δώρο')).toBeNull();
    expect(giftOffer('ΦΙΞ 5x330ml +1 Δώρο', '5+1 Δώρο')).toBeNull();
    for (const t of ['SUPER ΤΙΜΗ', '-10% στα 2', '60 g 3 + 1 δώρο', '2 + 1 δώρο x 300 g', '', null]) expect(giftOffer('Τσίχλες', t), String(t)).toBeNull();
    expect(giftOffer('Τσίχλες', '2+1 Δώρο · 4x35gr')).toEqual({ pay: 2, take: 3 });
  });
  it('what is in the pack, proved by the price per kilo the store prints (My Market, 12-22)', () => {
    const kilo = (value: number) => ({ per: 'κιλό', value });
    expect(packFromStorePrice('Healthy Habits Bars 4τεμ 35gr', 3.52, kilo(25.14))).toBe('4x35gr');
    expect(packFromStorePrice('Γιώτης Φαρίνα Κόκκινη 500gr 3τεμ', 1.88, kilo(1.25))).toBe('3x500gr');
    expect(packFromStorePrice('Θερισό Νερό Ecosix 1.5lt', 1.69, { per: 'λίτρο', value: 0.19 })).toBe('6x1.5lt');
    // Our reading agrees.
    expect(packFromStorePrice('Alfa Τορτίγια 6τεμ 370gr', 1.73, kilo(4.68))).toBeNull();
    expect(packFromStorePrice('Γιώτης Μαγιά Στιγμής 3τεμ 24gr', 0.74, kilo(30.83))).toBeNull();
    // Cans are priced on the drained weight; a slip of the store proves nothing.
    expect(packFromStorePrice('Rio Mare Τόνος 2x160gr', 6.18, kilo(29.71))).toBeNull();
    expect(packFromStorePrice('Μανιτάρια 2x400gr', 2, kilo(5))).toBeNull();
    expect(packFromStorePrice('Υγεία Κεφίρ 300ml', 1.02, { per: 'λίτρο', value: 3.09 })).toBeNull();
    // A count that is not the proved one, another unit, no size, no price.
    expect(packFromStorePrice('Μπάρες 5τεμ 35gr', 3.52, kilo(25.14))).toBeNull();
    expect(packFromStorePrice('Μπάρες 4τεμ 35gr', 3.52, { per: 'λίτρο', value: 25.14 })).toBeNull();
    expect(packFromStorePrice('Μπάρες', 3.52, kilo(25.14))).toBeNull();
    expect(packFromStorePrice('Μπάρες 4τεμ 35gr', 3.52, null)).toBeNull();
  });
  it('a pack the name does not count is never claimed: the numbers contradict each other (first import, 12-22)', () => {
    const kilo = (value: number) => ({ per: 'κιλό', value });
    const litre = (value: number) => ({ per: 'λίτρο', value });
    const no = UNCLEAR_PACK_NOTE;
    // A decimal slip of the store, or a wrong size in its name: nobody can tell.
    expect(packFromStorePrice('Nivea Men 2 In 1 Anti Age Power Cream Spf 30 50ml', 12.16, litre(24.32))).toBe(no);
    expect(packFromStorePrice('Airwick Αποσμητικό Χώρου Λεβάντα Ανταλλακτικό 20ml', 5.63, litre(28.15))).toBe(no);
    expect(packFromStorePrice('Μακεδονικός Χαλβάς Μπανάνα 35gr', 12.88, kilo(36.8))).toBe(no);
    expect(packFromStorePrice('Kollectiva Μύλος 3 Πιπέρια 30gr', 4.31, kilo(47.89))).toBe(no);
    // «4x90gr» priced as 90 g is four soaps and a mistake; «6x375gr» is one pack and a box count.
    expect(packFromStorePrice('Dove Σαπούνι 4x90gr', 3.58, kilo(39.78))).toBe(no);
    expect(packFromStorePrice('Τορτίγιες Ολικής 6x375gr', 1.75, kilo(4.67))).toBe(no);
    expect(packFromStorePrice('Μπύρα Κουτί 330ml 6τεμ', 5, litre(15.15))).toBe(no);
    expect(packFromStorePrice('Pescanova Σνίτσελ Μπακαλιάρου Κατεψυγμένο 400gr', 2.835, kilo(14.18))).toBe(no);
    expect(packFromStorePrice('Kyknos Τομάτα Ψιλοκομμένη 400gr', 1.16, kilo(4.83))).toBeNull();
    // The name counts them too.
    expect(packFromStorePrice('Mokate Cappuccino 10 Φακέλων 14gr', 2.09, kilo(14.93))).toBe('10x14gr');
    expect(packFromStorePrice('Κρουασάν Πραλίνα 70gr Six Pack', 4.2, kilo(10))).toBe('6x70gr');
    // «2 Pack» of a volume is read by itself since 2026-12-24, «(5+1)» since 12-25.
    expect(packFromStorePrice('Βεργίνα Μπύρα Κουτί 330ml (5+1)', 3.01, litre(1.52))).toBeNull();
    expect(packFromStorePrice('Colgate Οδοντόκρεμα 2 Pack 100ml', 3.49, litre(17.45))).toBeNull();
    // Both say 6 litres of soup: agreed, nothing to add.
    expect(packFromStorePrice('Maggi Zωμός Κότας 12τεμ 6lt', 1.9, litre(0.32))).toBeNull();
    // The name is read as 500 ml by itself: nothing to add.
    expect(packFromStorePrice('Pantene Σαμπουάν 400+100 ml', 3.59, litre(7.18))).toBeNull();
    // Compared by the wash: the weight does not matter.
    expect(packFromStorePrice('Skip Σκόνη 45 μεζούρες 2,5kg', 10, kilo(40))).toBeNull();
  });
  it('contradicting numbers show no price per kilo or piece, on offers and in the product list', () => {
    const o = { name: 'Dove Σαπούνι 4x90gr', price: 3.58, description: withUnitNote('SUPER ΤΙΜΗ', UNCLEAR_PACK_NOTE), unitInfo: '360gr' };
    expect(isUnclearPack(o.description)).toBe(true);
    expect(offerUnitPrice(o)).toBeNull();
    expect(offerPiecePrice(o, null)).toBeNull();
    expect(cardLines(o.name, o.description)).toEqual({ title: 'Dove Σαπούνι', size: '4×90g' });
    expect(cardLines('Σαπούνι 90gr Σετ', UNCLEAR_PACK_NOTE).size).toBeTruthy();
    expect(unitPrice(`${o.name} ${UNCLEAR_PACK_NOTE}`, 3.58)).toBeNull();
    expect(offerUnitPrice({ ...o, description: 'SUPER ΤΙΜΗ', unitInfo: UNCLEAR_PACK_NOTE })).toEqual({ per: 'κιλό', value: 9.94 });
    for (const t of ['SUPER ΤΙΜΗ', 'Κάθε συσκευασία', 'Το κιλό', '4x35gr', null]) expect(isUnclearPack(t), String(t)).toBe(false);
  });
  it('nameByKilo', () => {
    expect(nameByKilo('Τομάτες Ποιότητα Α΄Τιμή Κιλού')).toBe('Τομάτες Ποιότητα Α΄');
    for (const n of ['Τομάτες', 'Πατάτες 3kg', 'Κρέας με το κιλό', 'Τιμή Κιλού Τομάτες', 'Πατάτες 3 κιλά', 'Πατάτες 3κιλά', 'Ψωμί μισό κιλό', 'Ψωμί μισού κιλού']) expect(nameByKilo(n), n).toBeNull();
    // Γαλαξίας' loose goods: its own data states no unit, a few names do (2026-12-24).
    expect(nameByKilo('Αισμπεργκ Εγχωρια Κιλ')).toBe('Αισμπεργκ Εγχωρια');
    expect(nameByKilo('Γαλοπούλα Οβαλ Μισό Tιμή Κιλού')).toBe('Γαλοπούλα Οβαλ Μισό'); // My Market, a Latin T
    expect(nameByKilo('NIKAS Χ.ΓΛ.ΜΠΕΪΚΟΝ GRILL ΦΕΤΕΣ ΚΙΛΟΥ')).toBe('NIKAS Χ.ΓΛ.ΜΠΕΪΚΟΝ GRILL ΦΕΤΕΣ');
    expect(nameByKilo('7 ΘΑΛΑΣΣΕΣ - Κοκκινόψαρο Α/Κ 3/5 δίχτυ (κιλό)')).toBe('7 ΘΑΛΑΣΣΕΣ - Κοκκινόψαρο Α/Κ 3/5 δίχτυ');
    expect(offerUnitPrice({ name: 'Αγγουρακια Εγχωρια Κιλα', price: 3.21 })).toEqual({ per: 'κιλό', value: 3.21 });
    expect(cardLines('Αγγουρακια Εγχωρια Κιλα')).toEqual({ title: 'Αγγουρακια Εγχωρια', size: 'Το κιλό' });
  });
  it('a product record that contradicts its own name: the name is right', () => {
    const dye = { name: 'Garnier Color Sensation Βαφή Μαλλιών No6.35 Ζεστό Καφέ 40ml.', unitInfo: '1 l' };
    expect(offerUnitPrice({ name: 'COLOR SENSATION 6.35 ΖΕΣΤΟ ΚΑΦΕ', price: 4.31, unitInfo: recordSize(dye) })).toEqual({ per: 'λίτρο', value: 107.75 });
    expect(recordSize({ name: 'Φέτα Δωδώνη 400g', unitInfo: '400 γρ' })).toBe('400 γρ');
    expect(recordSize({ name: 'Φέτα Δωδώνη', unitInfo: '400 γρ' })).toBe('400 γρ');
    expect(recordSize({ name: 'Φέτα Δωδώνη 400g', unitInfo: null })).toBeNull(); // the name guess may be another size
    expect(recordSize(null)).toBeNull();
    expect(recordSize({ name: "Hellmann's Ketchupito Κέτσαπ Top Down 430ml", unitInfo: '460γρ.' })).toBe('460γρ.');
    expect(recordSize({ name: 'Nirvana Παγωτό Pralines & Cream 310γρ./420ml.', unitInfo: '420 ml' })).toBe('420 ml');
    expect(recordSize({ name: 'Absolut Vodka 1lt', unitInfo: '1 kg' })).toBe('1lt');
    expect(recordSize({ name: 'Heinz Seriously Good Μαγιονέζα 480γρ.', unitInfo: '1 l' })).toBe('480γρ');
    expect(recordSize({ name: 'COFFEE ISLAND Κάψουλες Καφέ Espresso Affection 10x5.2g', unitInfo: '700 ml' })).toBe('10x5.2g');
  });
  it('statesSize', () => {
    expect(statesSize('Γάλα 1lt')).toBe(true);
    expect(statesSize('Μπανάνες DOLE Εισαγωγής')).toBe(false);
  });
});

describe('a discount printed on the pack beside the store\'s own (ΑΒ, 2026-12-22)', () => {
  it('leaves it out only when the card has its own badge', () => {
    expect(withoutPackDiscount('ΠΙΝΔΟΣ Μπούτια Κοτόπουλου Νωπό Ελληνικό Έκπτωση 20%', 10)).toBe('ΠΙΝΔΟΣ Μπούτια Κοτόπουλου Νωπό Ελληνικό');
    expect(withoutPackDiscount('Πίνδος Σνίτσελ Κοτόπουλο (-20% Φθηνότερα)', 15)).toBe('Πίνδος Σνίτσελ Κοτόπουλο');
    expect(withoutPackDiscount('Πίνδος Σνίτσελ Κοτόπουλο (-20% Φθηνότερα)', null)).toBe('Πίνδος Σνίτσελ Κοτόπουλο (-20% Φθηνότερα)');
  });
  it('never touches fat, strength or alcohol', () => {
    for (const t of ['ΔΕΛΤΑ Γάλα 3,5%', 'Κύκνος Τοματοπολτός 28% -30%', 'FIX Μπύρα 5% Vol.', 'NUTRI VALLEY GRAN.-30%ΛΙΓ.Ζ.']) expect(withoutPackDiscount(t, 25)).toBe(t);
  });
});

describe('a name with many sizes', () => {
  it('is read at once: the time doubled with every size', () => {
    const start = performance.now();
    cardLines(`${'10g '.repeat(40)}!`, '650 g');
    expect(performance.now() - start).toBeLessThan(200);
    expect(cardLines('Φαρίνα Κόκκινη (500gr) 3τεμ', '3x500gr')).toEqual({ title: 'Φαρίνα Κόκκινη', size: '3×500g' });
  });
});
