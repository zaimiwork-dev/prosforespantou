import { describe, expect, it } from 'vitest';
import { isPaidAtTheTill, isPriceForAll, PAID_AT_THE_TILL, PRICE_FOR_ALL } from './offer-kinds';

describe('whose price an offer is', () => {
  it('points, members’ and e-shop prices are not what everyone pays less', () => {
    for (const t of ['mono', 'strikethrough', null, undefined]) expect(isPriceForAll(t)).toBe(true);
    for (const t of ['points', 'member', 'online']) expect(isPriceForAll(t)).toBe(false);
    for (const t of ['member', 'online']) expect(isPaidAtTheTill(t)).toBe(false);
    for (const t of ['points', 'mono', null, undefined]) expect(isPaidAtTheTill(t)).toBe(true);
  });
  // «not in» alone drops the rows with no type in SQL.
  it('the database rules keep an offer whose type is not known', () => {
    expect(PRICE_FOR_ALL.OR).toContainEqual({ offerType: null });
    expect(PAID_AT_THE_TILL.OR).toContainEqual({ offerType: null });
  });
});
