// A screen's analytics name, from its expo-router pathname. Dynamic segments
// are dropped (no ids in `page`); an offer's id goes to `discountId` and an
// item's chain to `supermarket`, as the website's page_view does.
export type ScreenView = { page: string; discountId?: string; supermarket?: string };

const NAMED: Record<string, string> = {
  '': 'home',
  index: 'home',
  deals: 'deals',
  search: 'search',
  list: 'list',
  aisle: 'aisle',
  browse: 'browse',
  products: 'products',
  settings: 'settings',
  scan: 'scan',
  'my-stores': 'my-stores',
  onboarding: 'onboarding',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function screenView(pathname: string | null | undefined): ScreenView | null {
  if (typeof pathname !== 'string') return null;
  const parts = pathname.split('?')[0].split('/').filter(Boolean);
  // Route groups like (tabs) are not part of the name.
  const segs = parts.filter((p) => !/^\(.*\)$/.test(p));
  const first = segs[0] ?? '';
  if (first === 'offer') {
    const id = segs[1];
    return id && UUID.test(id) ? { page: 'offer', discountId: id } : { page: 'offer' };
  }
  if (first === 'item') {
    const chain = segs[1];
    return chain && /^[a-z0-9_-]{1,32}$/i.test(chain) ? { page: 'item', supermarket: chain.toLowerCase() } : { page: 'item' };
  }
  const page = NAMED[first];
  return page ? { page } : null;
}
