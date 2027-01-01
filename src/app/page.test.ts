import { afterEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => ({ total: 90, top: [{ id: 'a' }] as unknown[], essentials: vi.fn(async () => []) }));
vi.mock('@/components/HomeClient', () => ({ default: () => null }));
vi.mock('@/actions/get-deal-counts', () => ({ getDealCounts: async () => ({ total: read.total, bySupermarket: {}, byCategory: {} }) }));
vi.mock('@/actions/get-active-deals', () => ({
  getTopDeals: async () => read.top,
  getEndingSoonDeals: async () => [],
  getWeeklyEssentials: read.essentials,
}));
import Home from './page';

afterEach(() => { read.total = 90; read.top = [{ id: 'a' }]; vi.unstubAllEnvs(); });

describe('the home page when the offers cannot be read', () => {
  it('fails, so that Next keeps the previous page instead of «0 προσφορές»', async () => {
    read.total = 0;
    await expect(Home()).rejects.toThrow('could not be read');
    read.total = 90;
    read.top = [];
    await expect(Home()).rejects.toThrow('could not be read');
  });

  it('a build without a database still passes', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    read.total = 0;
    read.top = [];
    await expect(Home()).resolves.toBeTruthy();
  });

  it('shows the page as usual, also when nothing ends soon', async () => {
    const page = await Home();
    expect(page.props.initial).toMatchObject({ total: 90, topDeals: [{ id: 'a' }], endingSoon: [] });
    // Otherwise Next does not know that the page depends on them, and keeps the old prices.
    expect(read.essentials).toHaveBeenLastCalledWith({ forPage: true });
  });
});
