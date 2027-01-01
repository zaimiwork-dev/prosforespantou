import { beforeEach, describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({
  create: vi.fn(), alerts: vi.fn(), mail: vi.fn(), raw: vi.fn(), update: vi.fn(),
  after: [] as (() => Promise<void>)[],
}));
vi.mock('@/lib/prisma', () => ({ default: {
  store: { upsert: async () => ({ id: 'store' }) },
  leaflet: { findFirst: async () => null },
  discount: { create: h.create, update: h.update },
  alert: { findMany: h.alerts, update: async () => ({}) },
  $executeRaw: h.raw,
} }));
vi.mock('@/lib/session', () => ({ requireAdmin: async () => {} }));
vi.mock('@/lib/email', () => ({ sendAlertEmail: h.mail }));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));
vi.mock('next/server', () => ({ after: (run: () => Promise<void>) => { h.after.push(run); } }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(),
}));

import { discountInputSchema } from '@/lib/validations/discount-input';
import { createDiscount } from './create-discount';
import { setFeatured } from './set-featured';

const ID = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
beforeEach(() => { vi.clearAllMocks(); h.after.length = 0; });

describe('createDiscount', () => {
  it('writes the offer under its own source, so no store import ends it', async () => {
    h.create.mockResolvedValue({ id: ID });
    const res = await createDiscount({ supermarket: 'ab', product_name: 'Φέτα 400 γρ', discounted_price: '5.50' });
    expect(res).toEqual({ success: true, id: ID });
    expect(h.create.mock.calls[0][0].data).toMatchObject({ source: 'manual', supermarket: 'ab', discountedPrice: 5.5 });
  });

  it('waits for the alert emails after the answer', async () => {
    h.create.mockResolvedValue({ id: ID, supermarket: 'ab', productName: 'Φέτα 400 γρ', discountedPrice: 5.5 });
    h.alerts.mockResolvedValue([{ id: 'a', keyword: 'φέτα', supermarkets: [], subscriber: { email: 'a@b.gr', unsubToken: 'u' } }]);
    let sent = false;
    h.mail.mockImplementation(() => new Promise((done) => { setTimeout(() => { sent = true; done({ ok: true }); }, 5); }));
    await createDiscount({ supermarket: 'ab', product_name: 'Φέτα 400 γρ', discounted_price: '5.50' });
    expect(h.after).toHaveLength(1);
    await h.after[0]();
    expect(sent).toBe(true);
  });
});

describe('setFeatured', () => {
  it('does not go through Prisma update, which would say «ελέγχθηκε σήμερα» about the offer', async () => {
    h.raw.mockResolvedValue(1);
    expect(await setFeatured({ discountId: ID, featured: true, durationDays: 7 })).toMatchObject({ success: true });
    expect(h.update).not.toHaveBeenCalled();
    expect(h.raw.mock.calls[0][0].join('?')).not.toContain('updated_at');
    h.raw.mockResolvedValue(0);
    expect(await setFeatured({ discountId: ID, featured: false })).toEqual({ success: false, error: 'Offer not found' });
  });
});

describe('Discount Input Validation Schema', () => {
  it('should accept valid discount input', () => {
    const valid = {
      supermarket: 'ab',
      product_name: 'Feta Cheese 400g',
      category: 'Γαλακτοκομικά',
      discounted_price: 5.50,
      original_price: '7.20',
      valid_from: '2026-12-01', // the default is today: without it the test ends with the year
      valid_until: '2026-12-31',
    };
    
    const result = discountInputSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.discountedPrice).toBe(5.50);
      expect(result.data.originalPrice).toBe(7.20);
    }
  });

  it('a typed day is the whole day in Greece, winter and summer', () => {
    const dates = (valid_from: string, valid_until: string) => {
      const { validFrom, validUntil } = discountInputSchema.parse({ supermarket: 'ab', product_name: 'x', discounted_price: 1, valid_from, valid_until });
      return [validFrom.toISOString(), validUntil.toISOString()];
    };
    expect(dates('2026-12-31', '2026-12-31')).toEqual(['2026-12-30T22:00:00.000Z', '2026-12-31T21:59:59.000Z']);
    expect(dates('2026-07-01', '2026-07-05')).toEqual(['2026-06-30T21:00:00.000Z', '2026-07-05T20:59:59.000Z']);
  });

  it('should reject invalid dates (until before from)', () => {
    const invalid = {
      supermarket: 'ab',
      product_name: 'Test',
      discounted_price: 1,
      valid_from: '2026-02-01',
      valid_until: '2026-01-01',
    };
    
    const result = discountInputSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should require product name', () => {
    const invalid = {
      supermarket: 'ab',
      product_name: '',
      discounted_price: 1,
    };
    
    const result = discountInputSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});
