import { describe, expect, it } from 'vitest';
import { NO_SHELF, shelfId, shelvesOf } from './dm-shelves.mjs';
import { similarDepartments } from './similar-department.mjs';

// Where the other stores keep things.
const shop = ([
  ['ΔΩΔΩΝΗ Φέτα ΠΟΠ 400γρ', 'cheese/white'], ['ΗΠΕΙΡΟΣ Φέτα Βαρελίσια', 'cheese/white'], ['ΝΟΥΝΟΥ Τυρί Κίτρινο σε Φέτες', 'cheese/yellow'], ['Τυρί Γκούντα σε Φέτες', 'cheese/yellow'],
  ['COLGATE Οδοντόβουρτσα', 'care/oral'], ['ΚΡΙΣ ΚΡΙΣ Ψωμί Τοστ Σταρένιο', 'bakery/toast'], ['Κατεψυγμένη Πίτσα Μαργαρίτα', 'frozen/pies'], ['Πίτσα Φούρνου Μαργαρίτα', 'bakery/bread'],
  ['Γλυκό Κουταλιού Κυδώνι', 'sweets/spoon'], ['Χοιρινή Μπριζόλα', 'meat/pork'], ['ΤΕΡΚΕΝΛΗΣ Τσουρέκι', 'bakery/sweet'],
] as [string, string][]).map(([name, department]) => ({ name, department }));
const similar = similarDepartments(shop);
const item = (name: string, more = {}) => ({ name, also: null, page: 1, brand: null, loose: false, baked: false, ...more });
const shelf = (i: ReturnType<typeof item>, own: object[] = [], others: ReturnType<typeof item>[] = []) => shelvesOf([i, ...others], { own, similar })[0];

describe('shelvesOf', () => {
  it('writes a shelf as one word, also for what has none', () => {
    expect(shelfId({ cat: 'cheese', sub: 'yellow' })).toBe('cheese/yellow');
    expect(shelfId({ cat: null, sub: null })).toBe(NO_SHELF);
  });

  it("follows the tab of the store's own brand before the word in the name", () => {
    const own = [{ id: '1', name: 'ΧΩΡΙΑΝΟ τυρί γκούντα σε φέτες 200γρ', maker: 'ΧΩΡΙΑΝΟ', tab: 'Κίτρινα τυριά' }, { id: '2', name: 'ΧΩΡΙΑΝΟ φέτα ΠΟΠ 400γρ', maker: 'ΧΩΡΙΑΝΟ', tab: 'Λευκά τυριά' }];
    expect(shelf(item('ΧΩΡΙΑΝΟ τυρί γκούντα φέτες 400γρ', { brand: 'ΧΩΡΙΑΝΟ' }), own)).toBe('cheese/yellow');
    expect(shelf(item('ΧΩΡΙΑΝΟ φέτα 1κιλ', { brand: 'ΧΩΡΙΑΝΟ' }), own)).toBe('cheese/white');
  });

  it('keeps what is sold by the kilo on a counter, and what the oven bakes out of the freezer', () => {
    expect(shelf(item('Κυδώνια', { loose: true }))).toBe('fresh/fruit');
    expect(shelf(item('Πίτσα 190γρ', { baked: true }))).toMatch(/^bakery\//);
  });

  it('puts nothing without an amount on a food shelf', () => {
    const book = 'ΔΙΟΠΤΡΑ Ένας γίγαντας στο σχολείο';
    expect(shelf(item(book))).toMatch(/^(pasta|canned)\//);
    expect(shelf(item(book, { noAmount: true })) ?? NO_SHELF).toBe(NO_SHELF);
    expect(shelf(item('COLGATE Οδοντόβουρτσα', { noAmount: true }))).toBe('care/oral');
  });

  it('leaves in the freezer what its name puts there', () => {
    const rice = similarDepartments([...shop, { name: "BEN'S Paella 250γρ", department: 'pasta/rice' }, { name: 'Ρύζι για Paella', department: 'pasta/rice' }]);
    expect(shelvesOf([item('Paella 750γρ')], { own: [], similar: rice })[0]).toBe('pasta/rice');
    expect(shelvesOf([item('CULINEA Paella 750γρ', { brand: 'CULINEA' })], { own: [], similar: rice })[0]).toBe('frozen/veg');
  });

  it('has no shelf for slippers and toys', () => {
    expect(shelf(item('Παντόφλες ανδρικές puffer με γούνα'))).toBe(NO_SHELF);
  });

  it('says nothing when nobody knows', () => {
    expect(shelvesOf([item('XYZQ')], { own: [], similar })[0]).toBeNull();
  });
});
