import { afterEach, describe, expect, it, vi } from 'vitest';
import { photosOfRun, planPhotos, savePhotos, speaksFor } from './product-photos.mjs';

type Item = { code: string; name: string; photo: string | null; copy: string; via: string | null; productId: string };
type Product = { name: string; unitInfo: string | null; photo: string };

const AB = 'https://www.ab.gr/medias';
const OURS = 'https://images.prosforespantou.gr';
const item = (over: Partial<Item> = {}): Item => ({ code: '1', name: 'ΦΑΓΕ Total 2% 200g', photo: `${AB}/new.jpg`, copy: `${OURS}/ab/new.jpg`, via: 'catalog', productId: 'p', ...over });
const product = (over: Partial<Product> = {}): Product => ({ name: 'ΦΑΓΕ Total 2% 200g', unitInfo: null, photo: '', ...over });
const plan = (items: Item[], p: Product, over: Record<string, unknown> = {}) =>
  planPhotos({ chain: 'ab', items, products: new Map([['p', p]]), ourFolder: `${OURS}/ab/`, ...over } as Parameters<typeof planPhotos>[0]);

describe('speaksFor: whose photo a product may show', () => {
  it('its barcode, the item it was made from, or the very same name', () => {
    expect(speaksFor(item({ via: 'barcode', name: 'άλλη γραφή' }), product())).toBe(3);
    expect(speaksFor(item(), product({ name: 'Γιαούρτι Total 2%' }))).toBe(2);
    expect(speaksFor(item({ via: 'cache', name: 'φαγε TOTAL 2%  200 γρ.' }), product())).toBe(1);
    expect(speaksFor(item({ via: null }), product())).toBe(1);
  });

  it('never an old name guess, an AI answer or another pack', () => {
    expect(speaksFor(item({ via: 'cache', name: 'ΦΑΓΕ Total 5% 200g' }), product())).toBe(0);
    expect(speaksFor(item({ via: 'inferred', name: 'Γιαούρτι ΦΑΓΕ' }), product())).toBe(0);
    expect(speaksFor(item({ name: 'ΦΑΓΕ Total 2% 1kg' }), product())).toBe(0);
    expect(speaksFor(item({ via: null, name: '' }), product({ name: '' }))).toBe(0);
  });
});

describe('planPhotos', () => {
  it('a product without a photo gets its item\'s', () => {
    expect(plan([item()], product())).toEqual([{ id: 'p', was: '', url: `${AB}/new.jpg` }]);
    expect(plan([item({ via: 'cache', name: 'ΦΑΓΕ Total 5% 200g' })], product())).toEqual([]);
    expect(plan([item({ photo: null })], product())).toEqual([]);
    expect(plan([item({ photo: '/medias/new.jpg' })], product())).toEqual([]);
  });

  it('an address on the store\'s own server follows its list', () => {
    expect(plan([item()], product({ photo: `${AB}/gone.jpg` }))).toEqual([{ id: 'p', was: `${AB}/gone.jpg`, url: `${AB}/new.jpg` }]);
    expect(plan([item()], product({ photo: `${AB}/new.jpg` }))).toEqual([]);
  });

  it('leaves our copies and the other stores\' photos alone', () => {
    for (const photo of [`${OURS}/ab/new.jpg`, `${OURS}/ab/other.jpg`, 'https://cdn.mymarket.gr/images/styles/medium/a.jpg']) {
      expect(plan([item()], product({ photo }))).toEqual([]);
    }
  });

  it('a small old copy makes room, the one from today\'s address stays', () => {
    const it0 = item({ photo: 'https://www.sklavenitis.gr/a.jpg', copy: `${OURS}/sklavenitis/sharp.jpg` });
    const at = { chain: 'sklavenitis', ourFolder: `${OURS}/sklavenitis/` };
    expect(plan([it0], product({ photo: `${OURS}/sklavenitis/small.jpg` }), at)).toHaveLength(1);
    expect(plan([it0], product({ photo: `${OURS}/sklavenitis/sharp.jpg` }), at)).toEqual([]);
    expect(plan([it0], product({ photo: `${OURS}/kritikos/a.jpg` }), at)).toEqual([]);
    expect(plan([it0], product({ photo: `${OURS}/sklavenitis/small.jpg` }), { ...at, ourFolder: null })).toEqual([]);
  });

  it('two items on one product: either photo may stay, and the better proof goes first', () => {
    const second = item({ code: '2', photo: `${AB}/second.jpg` });
    expect(plan([item(), second], product({ photo: `${AB}/second.jpg` }))).toEqual([]);
    expect(plan([item(), { ...second, via: 'barcode' }], product())[0].url).toBe(`${AB}/second.jpg`);
    expect(plan([second, item()], product())[0].url).toBe(`${AB}/new.jpg`); // the lower code, whatever the order
  });

  it('three flavours under one name show nothing rather than the wrong one', () => {
    const flavours = ['a', 'b', 'c'].map((f, i) => item({ code: String(i), via: 'cache', photo: `${AB}/${f}.jpg` }));
    expect(plan(flavours, product())).toEqual([]);
    expect(plan(flavours.map((f) => ({ ...f, photo: `${AB}/a.jpg` })), product())).toHaveLength(1);
  });

  it('a thumbnail never replaces a photo', () => {
    const site = 'https://www.market-in.gr/Images/Products';
    const thumb = item({ photo: `${site}/Thumbs/1.jpg` });
    const at = { chain: 'marketin', ourFolder: `${OURS}/marketin/` };
    expect(plan([thumb], product({ photo: `${site}/77_1.jpg` }), at)).toEqual([]);
    expect(plan([thumb], product({ photo: `${site}/Thumbs/old.jpg` }), at)).toHaveLength(1);
    expect(plan([thumb], product(), at)).toHaveLength(1);
  });

  it('a list that is not the store\'s own only fills gaps', () => {
    expect(plan([item()], product({ photo: `${AB}/gone.jpg` }), { onlyEmpty: true })).toEqual([]);
    expect(plan([item()], product(), { onlyEmpty: true })).toHaveLength(1);
  });
});

describe('photosOfRun and savePhotos', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('ask only for products whose photo may change, and write only over what was read', async () => {
    for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) vi.stubEnv(k, 'x');
    vi.stubEnv('R2_PUBLIC_URL', OURS);
    const asked: unknown[][] = [];
    const written: unknown[][] = [];
    const prisma = {
      $queryRawUnsafe: async (_sql: string, ...args: unknown[]) => { asked.push(args); return [{ id: 'p', ...product() }]; },
      $executeRawUnsafe: async (_sql: string, ...args: unknown[]) => { written.push(args); return 1; },
    };
    const run = [{ chainItemcode: 1, name: 'ΦΑΓΕ Total 2% 200g', imageUrl: 'https://www.sklavenitis.gr/images/480x480/jpg/files/products/1/0.jpg' }, { chainItemcode: 2, name: 'χωρίς φωτογραφία', imageUrl: null }];
    const result = await photosOfRun(prisma, { chain: 'sklavenitis', items: run, productOf: () => 'p', viaOf: () => 'catalog' });
    expect(result).toEqual([{ id: 'p', was: '', url: run[0].imageUrl }]);
    const [ids, photos, copies, onItsServer, ourCopies] = asked[0] as string[][];
    expect([ids, photos, onItsServer, ourCopies]).toEqual([['p'], [run[0].imageUrl], ['%sklavenitis.gr%'], `${OURS}/sklavenitis/%`]);
    expect(copies[0]).toMatch(new RegExp(`^${OURS}/sklavenitis/[0-9a-f]{20}\\.jpg$`));
    expect(await savePhotos(prisma, result)).toBe(1);
    expect(written[0]).toEqual([['p'], [''], [run[0].imageUrl]]);
    expect(await savePhotos(prisma, [])).toBe(0);
  });
});
