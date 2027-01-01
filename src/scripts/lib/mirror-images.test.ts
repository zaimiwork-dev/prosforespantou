import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { resolveStorageConfig, mirrorImages, mirrorPathFor, pictureType, publicUrlFor, BUCKET } from './mirror-images.mjs';

const originalFetch = globalThis.fetch;

function okText() {
  return new Response('', { status: 200 });
}

function missing() {
  return new Response('', { status: 404 });
}

function image() {
  return new Response(new Uint8Array(128), {
    status: 200,
    headers: { 'content-type': 'image/jpeg' },
  });
}

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://ref.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  delete process.env.MIRROR_CONCURRENCY;
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalFetch) globalThis.fetch = originalFetch;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.MIRROR_CONCURRENCY;
});

describe('resolveStorageConfig', () => {
  it('returns null when the service key is missing', () => {
    expect(resolveStorageConfig({ SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
  });

  it('returns null when no URL is available', () => {
    expect(resolveStorageConfig({ SUPABASE_SERVICE_ROLE_KEY: 'k' })).toBeNull();
  });

  it('falls back to NEXT_PUBLIC_SUPABASE_URL', () => {
    const cfg = resolveStorageConfig({
      NEXT_PUBLIC_SUPABASE_URL: 'https://ref.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
    });
    expect(cfg).toEqual({ url: 'https://ref.supabase.co', key: 'k' });
  });

  it('prefers SUPABASE_URL and strips trailing slashes', () => {
    const cfg = resolveStorageConfig({
      SUPABASE_URL: 'https://a.supabase.co//',
      NEXT_PUBLIC_SUPABASE_URL: 'https://b.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'k',
    });
    expect(cfg!.url).toBe('https://a.supabase.co');
  });
});

describe('mirrorPathFor', () => {
  const abUrl = 'https://www.ab.gr/medias/sys_master/products/h2c/hdf/10338798665758.jpg';

  it('is deterministic — same URL, same path across runs', () => {
    expect(mirrorPathFor('ab', abUrl)).toBe(mirrorPathFor('ab', abUrl));
  });

  it('namespaces by chain and keeps the source extension', () => {
    const p = mirrorPathFor('ab', abUrl);
    expect(p).toMatch(/^ab\/[0-9a-f]{20}\.jpg$/);
  });

  it('differs for different source URLs', () => {
    const other = 'https://www.ab.gr/medias/sys_master/ha2/h84/9713221894174.jpg';
    expect(mirrorPathFor('ab', abUrl)).not.toBe(mirrorPathFor('ab', other));
  });

  it('normalizes uppercase extensions and supports png/webp', () => {
    expect(mirrorPathFor('ab', 'https://x.gr/a/B.PNG')).toMatch(/\.png$/);
    expect(mirrorPathFor('ab', 'https://x.gr/a/b.webp')).toMatch(/\.webp$/);
  });

  it('defaults to .jpg for extension-less or unparseable URLs', () => {
    expect(mirrorPathFor('ab', 'https://x.gr/medias/noext')).toMatch(/\.jpg$/);
    expect(mirrorPathFor('ab', 'not a url at all')).toMatch(/^ab\/[0-9a-f]{20}\.jpg$/);
  });
});

describe('publicUrlFor', () => {
  it('builds the public-bucket URL', () => {
    expect(publicUrlFor('https://ref.supabase.co', 'ab/abc.jpg')).toBe(
      `https://ref.supabase.co/storage/v1/object/public/${BUCKET}/ab/abc.jpg`
    );
  });
});

describe('mirrorImages', () => {
  it('mirrors with concurrent workers without exceeding maxNew', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/storage/v1/bucket')) return okText();
      if (init?.method === 'HEAD') return missing();
      if (href.includes('/storage/v1/object/chain-images/')) return okText();
      if (href.startsWith('https://source.test/')) return image();
      throw new Error(`unexpected fetch ${href}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const items = Array.from({ length: 5 }, (_, i) => ({ imageUrl: `https://source.test/${i}.jpg` }));

    const result = await mirrorImages({
      chain: 'test',
      items,
      match: (u: string) => u.includes('source.test'),
      maxNew: 2,
      paceMs: 0,
      concurrency: 4,
    });

    const uploads = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/storage/v1/object/chain-images/')
    );
    expect(result).toMatchObject({ enabled: true, attempted: 5, mirrored: 2, reused: 0, failed: 0, skipped: 3 });
    expect(uploads).toHaveLength(2);
    expect(items.filter((it) => it.imageUrl.includes('/storage/v1/object/public/chain-images/test/'))).toHaveLength(2);
  });

  it('does not count already mirrored HEAD hits against maxNew', async () => {
    const reusedPath = mirrorPathFor('test', 'https://source.test/already.jpg');
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/storage/v1/bucket')) return okText();
      if (init?.method === 'HEAD') return href.includes(reusedPath) ? okText() : missing();
      if (href.includes('/storage/v1/object/chain-images/')) return okText();
      if (href.startsWith('https://source.test/')) return image();
      throw new Error(`unexpected fetch ${href}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const items = [
      { imageUrl: 'https://source.test/already.jpg' },
      { imageUrl: 'https://source.test/new.jpg' },
      { imageUrl: 'https://source.test/deferred.jpg' },
    ];

    const result = await mirrorImages({
      chain: 'test',
      items,
      match: (u: string) => u.includes('source.test'),
      maxNew: 1,
      paceMs: 0,
      concurrency: 3,
    });

    const uploads = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/storage/v1/object/chain-images/')
    );
    expect(result).toMatchObject({ enabled: true, attempted: 3, mirrored: 1, reused: 1, failed: 0, skipped: 1 });
    expect(uploads).toHaveLength(1);
    expect(items[0].imageUrl).toBe(publicUrlFor('https://ref.supabase.co', reusedPath));
  });

  // Discount Markt, 2026-12-24: its server names no type for .webp files.
  it('knows a photo without a type by the file, and still refuses what is no photo', async () => {
    const webp = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#c00', noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).webp().toBuffer();
    const answers: Record<string, Response> = {
      'https://source.test/a.webp': new Response(new Uint8Array(webp)),
      'https://source.test/b.webp': new Response(new TextEncoder().encode(`<html>${'blocked '.repeat(40)}</html>`)),
      'https://source.test/c.webp': new Response(new Uint8Array(webp), { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    };
    const uploads: { url: string; type: string | null }[] = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (init?.method === 'HEAD') return missing();
      if (href.includes('/storage/v1/object/chain-images/')) uploads.push({ url: href, type: new Headers(init?.headers).get('content-type') });
      return answers[href] ?? okText();
    }) as typeof fetch;

    const items = Object.keys(answers).map((imageUrl) => ({ imageUrl }));
    const result = await mirrorImages({ chain: 'test', items, match: (u: string) => u.includes('source.test'), paceMs: 0, concurrency: 1 });

    expect(result).toMatchObject({ attempted: 3, mirrored: 1, failed: 2 });
    // The photo and its small copy.
    const stored = mirrorPathFor('test', 'https://source.test/a.webp');
    expect(uploads).toEqual([`/${stored}`, `/s400/${stored}`].map((end) => ({ url: expect.stringContaining(`chain-images${end}`), type: 'image/webp' })));
    expect(items.map((i) => i.imageUrl.startsWith('https://source.test/'))).toEqual([false, true, true]);
  });
});

describe('mirrorImages: time and refusals', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts no download after its time, and says which photos the store refused', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://storage.test');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'key');
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'HEAD') return new Response(null, { status: 404 });
      return String(url).startsWith('https://store.test') ? new Response('gone', { status: 404 }) : new Response('{}');
    }));
    const items = () => [{ imageUrl: 'https://store.test/a.jpg' }];
    const run = { chain: 'test', match: () => true, paceMs: 0 };
    expect(await mirrorImages({ ...run, items: items(), until: Date.now() - 1 })).toMatchObject({ skipped: 1, failed: 0, refused: [] });
    const own = items();
    expect(await mirrorImages({ ...run, items: own, until: Date.now() + 60000 })).toMatchObject({ skipped: 0, failed: 1, refused: [{ item: own[0], status: 404 }] });
    expect(own[0].imageUrl).toBe('https://store.test/a.jpg');
  });
});

// My Market, 2026-12-25: 394 s to ask for 5,609 photos one by one, all there.
describe('mirrorImages: the list of what is stored', () => {
  beforeEach(() => {
    vi.stubEnv('R2_ACCOUNT_ID', 'account');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'id');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
    vi.stubEnv('R2_BUCKET', 'bucket');
    vi.stubEnv('R2_PUBLIC_URL', 'https://photos.test');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  const src = (i: number) => `https://store.test/${i}.jpg`;
  const publicUrl = (i: number) => `https://photos.test/${mirrorPathFor('test', src(i))}`;
  const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ imageUrl: src(i) }));
  const run = { chain: 'test', match: () => true, paceMs: 0 };

  /** `pages`: the photos each page of the list names; `there`: those the public address answers for. */
  function storage({ pages, there = [], listStatus = 200 }: { pages: number[][]; there?: number[]; listStatus?: number }) {
    const calls = { list: [] as URL[], head: [] as string[], put: [] as string[], store: [] as string[] };
    const answers = new Set(there.map(publicUrl));
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const href = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      const url = new URL(href);
      if (url.searchParams.get('list-type')) {
        calls.list.push(url);
        const page = Number(url.searchParams.get('continuation-token') ?? 0);
        const next = page + 1 < pages.length ? `<NextContinuationToken>${page + 1}</NextContinuationToken>` : '';
        return new Response(pages[page].map((i) => `<Contents><Key>${mirrorPathFor('test', src(i))}</Key></Contents>`).join('') + next, { status: listStatus });
      }
      if (method === 'HEAD') { calls.head.push(href); return answers.has(href) ? okText() : missing(); }
      if (method === 'PUT') { calls.put.push(href); return okText(); }
      calls.store.push(href);
      return image();
    }));
    return calls;
  }
  const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

  it('asks only for the photos that are not on it, and copies only what is missing', async () => {
    const calls = storage({ pages: [range(0, 70), range(70, 118)], there: [118] });
    const items = photos(120);
    expect(await mirrorImages({ ...run, items })).toMatchObject({ attempted: 120, reused: 119, mirrored: 1, failed: 0, skipped: 0 });
    expect(calls.list.map((u) => [u.searchParams.get('prefix'), u.searchParams.get('continuation-token')])).toEqual([['test/', null], ['test/', '1']]);
    expect(calls.head.sort()).toEqual([publicUrl(118), publicUrl(119)].sort());
    expect(calls.store).toEqual([src(119)]);
    expect(calls.put).toHaveLength(1);
    expect(items.map((it) => it.imageUrl)).toEqual(range(0, 120).map(publicUrl));
  });

  it('asks for every photo when the list cannot be read', async () => {
    const calls = storage({ pages: [[]], there: range(0, 120), listStatus: 403 });
    const items = photos(120);
    expect(await mirrorImages({ ...run, items })).toMatchObject({ reused: 120, mirrored: 0, failed: 0, warnings: [] });
    expect(calls.head).toHaveLength(120);
    expect(calls.put).toEqual([]);
    expect(items.map((it) => it.imageUrl)).toEqual(range(0, 120).map(publicUrl));
  });

  it('does not read it for a few photos, nor when the caller says so', async () => {
    const calls = storage({ pages: [range(0, 120)], there: range(0, 120) });
    expect(await mirrorImages({ ...run, items: photos(99) })).toMatchObject({ reused: 99 });
    expect(await mirrorImages({ ...run, items: photos(120), listFrom: Infinity })).toMatchObject({ reused: 120 });
    expect(calls.list).toEqual([]);
    expect(calls.head).toHaveLength(219);
  });
});

describe('pictureType', () => {
  it('reads the first bytes', async () => {
    const dot = sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } });
    expect(pictureType(await dot.clone().jpeg().toBuffer())).toBe('image/jpeg');
    expect(pictureType(await dot.clone().png().toBuffer())).toBe('image/png');
    expect(pictureType(await dot.clone().webp().toBuffer())).toBe('image/webp');
    expect(pictureType(await dot.clone().avif().toBuffer())).toBe('image/avif');
    expect(pictureType(await dot.clone().gif().toBuffer())).toBe('image/gif');
    expect(pictureType(Buffer.from('<!doctype html>'))).toBeNull();
    expect(pictureType(Buffer.alloc(0))).toBeNull();
  });
});
