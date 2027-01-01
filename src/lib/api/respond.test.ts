import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));
import { readJson } from './respond';

const post = (body: string, headers: Record<string, string> = {}) => new Request('https://example.test/api', { method: 'POST', body, headers });

describe('readJson', () => {
  it('reads a body of a normal size', async () => {
    expect(await readJson(post('{"items":[1,2]}'))).toEqual({ items: [1, 2] });
  });
  it('refuses a longer one before any schema looks at it, counted in bytes', async () => {
    expect(await readJson(post(JSON.stringify('γ'.repeat(20_000))))).toBeNull(); // 20,000 letters, 40,000 bytes
    expect(await readJson(post(JSON.stringify('γ'.repeat(20_000))), 64_000)).toHaveLength(20_000);
    expect(await readJson(post('1', { 'content-length': '5000000' }))).toBeNull();
  });
  it('what is no JSON is nothing', async () => {
    for (const body of ['', 'not json', '{']) expect(await readJson(post(body))).toBeNull();
  });
});
