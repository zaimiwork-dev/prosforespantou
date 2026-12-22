import { describe, expect, it } from 'vitest';
import { nodesFor, placeForDept, placeFromParams, placeKey, placeOffers } from './offer-tree';

const tree = [
  { id: 'fresh', label: 'Φρούτα & Λαχανικά', offers: 53, image: null, subs: [{ id: 'fruit', label: 'Φρούτα', offers: 27, image: null }] },
  { id: 'dairy', label: 'Γάλα, Γιαούρτι & Αυγά', offers: 619, image: null, subs: [
    { id: 'milk', label: 'Γάλα', offers: 136, image: null, subs: [{ id: 'plant', label: 'Φυτικά ροφήματα', offers: 72, image: null }] },
  ] },
];

describe('offer tree', () => {
  it('turns an old aisle into its tree group, and leaves the mixed ones alone', () => {
    expect(placeForDept('Φρούτα & Λαχανικά')).toEqual({ cat: 'fresh' });
    expect(placeForDept('Σαλάτες & Αλοιφές')).toEqual({ cat: 'cheese', sub: 'dips' });
    expect(placeForDept('Πρωινό & Ροφήματα')).toBeNull();
    expect(placeForDept('Άλλο')).toBeNull();
    expect(placeForDept(undefined)).toBeNull();
  });

  it('counts what an aisle tile opens', () => {
    expect(placeOffers(tree, 'Φρούτα & Λαχανικά')).toBe(53);
    expect(placeOffers(tree, 'Είδη Κατοικιδίων')).toBe(0);
    expect(placeOffers(tree, 'Άλλο')).toBeNull();
    expect(placeOffers(null, 'Φρούτα & Λαχανικά')).toBeNull();
  });

  it('reads link parameters, dropping what does not fit', () => {
    expect(placeFromParams('dairy', 'milk', 'plant')).toEqual({ cat: 'dairy', sub: 'milk', leaf: 'plant' });
    expect(placeFromParams('dairy', undefined, 'plant')).toEqual({ cat: 'dairy' });
    expect(placeFromParams('Γάλα')).toBeNull();
    expect(placeFromParams(undefined, 'milk')).toBeNull();
  });

  it('finds the nodes of a branch', () => {
    const n = nodesFor(tree, { cat: 'dairy', sub: 'milk', leaf: 'plant' });
    expect([n.group?.offers, n.sub?.offers, n.leaf?.offers]).toEqual([619, 136, 72]);
    expect(nodesFor(tree, { cat: 'pets' }).group).toBeNull();
    expect(nodesFor(null, { cat: 'dairy' }).group).toBeNull();
    expect(placeKey({ cat: 'dairy', sub: 'milk' })).toBe('dairy/milk/');
    expect(placeKey(null)).toBe('');
  });
});
