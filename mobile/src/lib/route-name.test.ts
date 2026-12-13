import { describe, expect, it } from 'vitest';
import { screenView } from './route-name';

const ID = '3f2b8c1e-1234-4abc-8def-123456789abc';

describe('screenView', () => {
  it('names the plain screens', () => {
    expect(screenView('/')).toEqual({ page: 'home' });
    expect(screenView('/deals')).toEqual({ page: 'deals' });
    expect(screenView('/search')).toEqual({ page: 'search' });
    expect(screenView('/list')).toEqual({ page: 'list' });
    expect(screenView('/aisle')).toEqual({ page: 'aisle' });
    expect(screenView('/browse')).toEqual({ page: 'browse' });
    expect(screenView('/products')).toEqual({ page: 'products' });
    expect(screenView('/settings')).toEqual({ page: 'settings' });
    expect(screenView('/my-stores')).toEqual({ page: 'my-stores' });
  });
  it('ignores route groups and the query string', () => {
    expect(screenView('/(tabs)/deals')).toEqual({ page: 'deals' });
    expect(screenView('/aisle?cat=gala')).toEqual({ page: 'aisle' });
  });
  it('moves an offer id to discountId and drops it from the name', () => {
    expect(screenView(`/offer/${ID}`)).toEqual({ page: 'offer', discountId: ID });
    expect(screenView('/offer/not-a-uuid')).toEqual({ page: 'offer' });
  });
  it('keeps only the chain of an item, never its code', () => {
    expect(screenView('/item/lidl/12345')).toEqual({ page: 'item', supermarket: 'lidl' });
  });
  it('returns null for unknown or missing paths', () => {
    expect(screenView('/+not-found')).toBeNull();
    expect(screenView(undefined)).toBeNull();
  });
});
