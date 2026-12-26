import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./polite-http.mjs', () => ({ fetchWithBackoff: vi.fn() }));
const { fetchWithBackoff } = await import('./polite-http.mjs');
const { scrapeAllProducts, FETCH_SIZE } = await import('./lidl-eshop.mjs');

// Lidl's search for one department of `total` products; `served` of them really come.
function site(total: number, served: number) {
  vi.mocked(fetchWithBackoff).mockImplementation((async (url: string) => {
    if (!url.includes('/q/api/search')) return new Response('<html></html>');
    const offset = Number(new URL(url).searchParams.get('offset'));
    const items = Array.from({ length: Math.max(0, Math.min(FETCH_SIZE, served - offset)) }, (_, i) => ({ gridbox: { data: { productId: offset + i + 1 } } }));
    return new Response(JSON.stringify({ numFound: total, items }));
  }) as never);
}
const read = async () => (await scrapeAllProducts({ cats: ['1'], pace: 0 } as never)).stats;

describe('scrapeAllProducts', () => {
  afterEach(() => vi.mocked(fetchWithBackoff).mockReset());

  it('reads a department to its end', async () => {
    site(130, 130);
    expect(await read()).toMatchObject({ unique: 130, incompleteCats: 0, throttledCats: 0 });
  });
  it('says so when the pages stop long before the end: such a list must not end offers', async () => {
    site(267, 96);
    expect(await read()).toMatchObject({ unique: 96, incompleteCats: 1 });
  });
  it('lets a total count one product too many', async () => {
    site(97, 96);
    expect(await read()).toMatchObject({ unique: 96, incompleteCats: 0 });
  });
});
