import { expect, it } from 'vitest';
import { askWhen, READ_MS, SETTLE_MS } from './ask-moment';

const at = (o) => askWhen({ pathname: '/', pages: 1, offerSeen: false, inSheet: false, ...o });

it('does not ask somebody who has just arrived', () => {
  expect(at({}).ms).toBeNull();
  expect(at({ pathname: '/deals', pages: 2 }).ms).toBeNull();
});
it('asks after the first offer, once its panel is closed', () => {
  expect(at({ pathname: '/offer/x', pages: 2, inSheet: true })).toEqual({ offer: true, ms: null });
  expect(at({ pages: 3, offerSeen: true }).ms).toBe(SETTLE_MS);
});
it('leaves time to read for somebody who came straight to an offer', () => {
  expect(at({ pathname: '/offer/x' })).toEqual({ offer: true, ms: READ_MS });
  expect(at({ pathname: '/item/ab/123' }).ms).toBe(READ_MS);
});
it('asks on the third page when no offer was opened', () => {
  expect(at({ pathname: '/search', pages: 3 }).ms).toBe(SETTLE_MS);
});
