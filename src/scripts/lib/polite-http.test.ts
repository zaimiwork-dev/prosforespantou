import { afterEach, describe, expect, it, vi } from 'vitest';
import { closedNotice, fetchWithBackoff, openPage, SiteClosed } from './polite-http.mjs';

const broken = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode('<html><div class="product">')); c.error(new TypeError('terminated')); },
}), { status: 200 });
const quick = { baseDelayMs: 1, maxDelayMs: 1 };

describe('fetchWithBackoff', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('asks again when the connection breaks in the middle of a page (My Market, 2026-12-25)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const get = vi.fn().mockResolvedValueOnce(broken()).mockResolvedValueOnce(new Response('whole page', { headers: { 'x-total': '81' } }));
    vi.stubGlobal('fetch', get);
    const res = await fetchWithBackoff('https://shop.example/personal-care?page=35', {}, { ...quick, retries: 2 });
    expect(get).toHaveBeenCalledTimes(2);
    expect(res.headers.get('x-total')).toBe('81');
    expect(await res.text()).toBe('whole page');
  });

  it('does not sleep a day because the store says so: the refusal comes back at once', async () => {
    const busy = vi.fn().mockResolvedValue(new Response('later', { status: 429, headers: { 'retry-after': '86400' } }));
    vi.stubGlobal('fetch', busy);
    expect((await fetchWithBackoff('https://shop.example/', {}, quick)).status).toBe(429);
    expect(busy).toHaveBeenCalledTimes(1);
  });

  it('gives up after the last try, and never knocks again after a 403', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => broken()));
    await expect(fetchWithBackoff('https://shop.example/', {}, { ...quick, retries: 1 })).rejects.toThrow('terminated');
    const refused = vi.fn().mockResolvedValue(new Response('no', { status: 403 }));
    vi.stubGlobal('fetch', refused);
    expect((await fetchWithBackoff('https://shop.example/', {}, quick)).status).toBe(403);
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('an answer without a page stays one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const res = await fetchWithBackoff('https://shop.example/', {}, quick);
    expect([res.status, await res.text()]).toEqual([204, '']);
  });
});

describe('a shop that has closed its website', () => {
  // As it stood on sklavenitis.gr on Christmas Day 2026, on every address.
  const CLOSED = `<html><head><title>ΣΚΛΑΒΕΝΙΤΗΣ</title><style>@font-face{src:url(data:font/woff2;base64,${'A'.repeat(9000)})}</style><script>var a = 1;</script></head><body>
    <div class="txt"><p>Αγαπητοί μας Πελάτες,</p><p>Σας ενημερώνουμε ότι η ιστοσελίδα μας δεν λειτουργεί προσωρινά για τεχνικούς λόγους.</p>
    <p>Σας ευχαριστούμε και ζητούμε την κατανόησή σας.</p><svg><style>.st0{}</style></svg></div></body></html>`;

  it('is read as that, with the shop\'s own words', () => {
    expect(closedNotice(CLOSED)).toBe("The store's own website is closed: «Σας ενημερώνουμε ότι η ιστοσελίδα μας δεν λειτουργεί προσωρινά για τεχνικούς λόγους.»");
    expect(() => openPage(CLOSED)).toThrow(SiteClosed);
  });

  it('a page with products is not one, whatever a banner on it says', () => {
    const shop = `<p>Το τηλεφωνικό κέντρο δεν λειτουργεί προσωρινά.</p>${'<div class="product">Σαλάμι Αέρος 200g 2,10€</div>'.repeat(60)}`;
    expect(closedNotice(shop)).toBeNull();
    expect(openPage(shop)).toBe(shop);
    expect(closedNotice('<html><body>Κατηγορίες</body></html>')).toBeNull();
  });
});
